import { WebSocketServer, WebSocket } from "ws";
import { broadcastFrame, readControls } from "./public/wire.mjs";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import {Room,newCode} from "./rooms.mjs";
import { TICK, fighters } from "./public/combat.mjs";

const contentTypes = {
  ogg:"audio/ogg",
  html:"text/html; charset=utf-8", mjs:"text/javascript; charset=utf-8",
  css:"text/css; charset=utf-8", json:"application/json; charset=utf-8",
  png:"image/png", txt:"text/plain; charset=utf-8",
};
const files = [
  "art/impact/impactPunch_heavy_001.ogg", "art/impact/License.txt",
  "wire.mjs", "index.html", "game.mjs", "combat.mjs","movement.mjs", "keys.mjs", "sound.mjs","view.mjs", "style.css", "favicon.png",
  "art/arena.json", "art/models.json", "vendor/three.module.min.mjs", "vendor/THREE-LICENSE.txt",
];
const arena = JSON.parse(readFileSync(new URL("./public/art/arena.json",import.meta.url)));
const LIMIT = 10;

function json(res, status, data) {
  res.writeHead(status, { "Content-Type":contentTypes.json, "Cache-Control":"no-store" });
  res.end(JSON.stringify(data));
}

async function body(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= 2048) chunks.push(chunk);
  }
  if (size > 2048) throw new Error("Request too large");
  return JSON.parse(Buffer.concat(chunks).toString());
}

export function createGameServer() {
  const rooms=new Map();
  const quick=new Room(arena,"quick");
  rooms.set("quick",quick);
  function drop(session){
    const {room,id,token}=session;
    sessions.delete(token);
    room.seats.delete(token);
    room.remove(id);
    if(!room.seats.size){
      if(room!==quick) rooms.delete(room.key);
      else {
        room.started=room.locked=false;
        room.startAt=room.result=room.previous=null;
        room.events.length=room.zones.length=0;
      }
    }
    session.stream?.terminate();
  }
  const sessions = new Map();
  const sockets=new WebSocketServer({noServer:true,perMessageDeflate:false,maxPayload:128});
  let frame=0, clock=performance.now();
  const timer=setInterval(()=>{
    const now=performance.now();
    // Bound catch-up work after an event loop stall.
    clock=Math.max(clock,now-100);
    const before=frame;
    while (now-clock>=TICK*1000) {
      for(const room of rooms.values()) if(room.players.size) room.step();
      clock+=TICK*1000;
      frame++;
    }
    if (Math.floor(before/3)===Math.floor(frame/3) || !sessions.size) return;
    const time=Date.now();
    for(const match of rooms.values()) publish(match,time);
  }, TICK*1000/2);
  function publish(match,time){
    let state,full,delta;
    for (const session of match.seats.values()) {
      const socket=session.stream;
      if (!socket) {
        if (time-session.lastSeen>18000) {
          drop(session);
        }
        continue;
      }
      if (socket.readyState!==WebSocket.OPEN) continue;
      if (time-session.lastSeen>16000) { socket.terminate(); continue; }
      if (time-session.pingAt>6000) { socket.ping(); session.pingAt=time; }
      if (socket.bufferedAmount>8192) { session.full=true; continue; }
      state??=match.snapshot();
      if (session.full) {
        full??=broadcastFrame(state);
        socket.send(full);
        session.full=false;
      } else {
        delta??=broadcastFrame(state,match.previous);
        socket.send(delta);
      }
    }
    if (state) match.previous={players:state.players,lastId:match.eventId};
  }
  timer.unref();

  const server = createServer(async (req,res) => {
    res.setHeader("X-Content-Type-Options","nosniff");
    res.setHeader("Referrer-Policy","no-referrer");
    try {
      const url = new URL(req.url,"http://relay.local");
      const { pathname } = url;
      if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) {
        return json(res,403,{error:"Join from the game's own page."});
      }
      if (req.method === "GET" && pathname === "/api/status") {
        return json(res,200,{online:quick.players.size,capacity:LIMIT,rules:"stocks-v5"});
      }
      if (req.method === "POST" && pathname === "/api/join") {
        const data=await body(req);
        if (!Object.hasOwn(fighters,data.fighter)) return json(res,400,{error:"Pick a fighter."});
        const kind=data.mode??"quick";
        let room;
        if(kind==="quick") room=quick;
        else if(kind==="code"){
          const code=String(data.code??"").trim().toUpperCase();
          room=rooms.get(code);
          if(!room?.code) return json(res,404,{error:"Room not found. Check the code and server."});
        }else if(["duel","private","privateDuel"].includes(kind)){
          if(kind==="duel") room=[...rooms.values()].find(r=>r.kind==="duel" && !r.started && r.seats.size===1);
          if(!room){
            if(rooms.size>=128) return json(res,503,{error:"All rooms are busy. Try again shortly."});
            const code=kind==="duel"?"":newCode(rooms);
            room=new Room(arena,kind,code);
            room.key=code||randomUUID();
            rooms.set(room.key,room);
          }
        }else return json(res,400,{error:"Unknown game mode."});
        if(room.seats.size>=room.capacity) return json(res,409,{error:"This room is full."});
        const id=randomUUID().slice(0,12), token=randomUUID();
        const name = typeof data.name === "string"
          ? data.name.trim().replace(/[\p{Cc}\p{Cf}]/gu,"").slice(0,18) : "";
        const session={id,token,room,name:name || "Fighter "+(room.seats.size+1),
          fighter:data.fighter,lastSeen:Date.now(),stream:null};
        sessions.set(token,session);
        room.reserve(session);
        return json(res,201,{id,token,yaw:0,code:room.code,mode:room.kind});
      }
      if (req.method==="POST" && pathname==="/api/leave") {
        const {token}=await body(req), session=sessions.get(token);
        if(session) drop(session);
        res.writeHead(204);
        return res.end();
      }
      const name = pathname === "/" ? "index.html" : pathname.slice(1);
      if ((req.method === "GET" || req.method === "HEAD") && files.includes(name)) {
        const data=readFileSync(new URL("./public/"+name,import.meta.url));
        res.writeHead(200,{"Content-Type":contentTypes[name.split(".").at(-1)],"Content-Length":data.length,
          "Cache-Control":name.startsWith("vendor/") ? "public, max-age=86400" : "no-cache"});
        return res.end(req.method === "HEAD" ? undefined : data);
      }
      return json(res,404,{error:"Page not found."});
    } catch {
      if (!res.headersSent && !res.destroyed) json(res,400,{error:"Invalid request."});
    }
  });

  server.on("upgrade",(req,socket,head)=>{
    if (req.url!=="/api/play" || !["http://","https://"].some(s=>req.headers.origin===s+req.headers.host)) {
      socket.destroy();
      return;
    }
    sockets.handleUpgrade(req,socket,head,ws=>{
      let session, budget=90, refill=Date.now();
      const timeout=setTimeout(()=>ws.terminate(),5000);
      ws.on("error",()=>ws.terminate());
      ws.on("close",()=>{
        clearTimeout(timeout);
        if (session?.stream===ws) {
          const player=session.room.players.get(session.id);
          if(player) session.room.releaseInput(player);
          session.stream=null;
          session.lastSeen=Date.now();
        }
      });
      ws.on("pong",()=>{ if (session) session.lastSeen=Date.now(); });
      ws.on("message",(bytes,binary)=>{
        if (!session) {
          session=!binary && sessions.get(bytes.toString());
          if (!session) return ws.close(1008,"Seat expired");
          clearTimeout(timeout);
          session.stream?.terminate();
          session.stream=ws;
          session.room.admit(session);
          session.full=true;
          session.lastSeen=session.pingAt=Date.now();
          return;
        }
        if (session.stream!==ws) return;
        const now=Date.now();
        budget=Math.min(90,budget+(now-refill)*.06)-1;
        refill=now;
        if(!binary && budget>=0){
          const action=bytes.toString();
          if(action==="start" || action==="cancel"){
            session.room.hostCommand(session.id,action);
            return;
          }
        }
        if (!binary || bytes.length!==5 || budget<0) return ws.close(1008,"Invalid input");
        const player=session.room.players.get(session.id);
        if (player) session.room.input(session.id,readControls(bytes,player.sequence+1));
      });
    });
  });
  server.on("close",()=>{
    clearInterval(timer);
    for (const socket of sockets.clients) socket.terminate();
    sockets.close();
  });
  return server;
}

// Function hosts import this server. Only the local launcher binds a port.
const server = createGameServer();
export default server;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const host = process.env.HOST || "127.0.0.1";
  let port = Number(process.env.PORT || 4173);
  server.on("error",error => {
    if (error.code==="EADDRINUSE" && !process.env.PORT && port===4173) {
      port=0;
      server.listen(port,host);
      return;
    }
    console.error("Could not start Resonance on "+host+":"+port+" ("+error.code+").");
    process.exitCode = 1;
  });
  server.once("listening",() => {
    const address = host === "0.0.0.0" ? "localhost" : host;
    const url = "http://"+address+":"+server.address().port;
    console.log("Resonance is live at "+url);
    if (process.env.BREAK_SIGNAL_OPEN === "1" && process.platform === "darwin") {
      execFile("open",[url],error => {
        if (error) console.log("Open "+url+" in your browser.");
      });
    }
  });
  server.listen(port,host);
}
