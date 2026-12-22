import { duplexPair } from "node:stream";
import WebSocket from "ws";
import { controls, receiveFrame } from "../public/wire.mjs";
import assert from "node:assert/strict";
import { Readable, Writable } from "node:stream";
import test from "node:test";
import { defaults, rebind, keyLabel } from "../public/keys.mjs";
import hostedServer, { createGameServer } from "../server.mjs";

const commands=(sequence,overrides={})=>({sequence,x:0,z:0,yaw:0,buttons:0,attack:false,block:false,...overrides});
test("keybind changes swap duplicates and preserve Escape",()=>{
  const keys=defaults();
  const updated=rebind(keys,"camera","KeyQ");
  assert.equal(updated.camera,"KeyQ");
  assert.equal(updated.dash,"KeyV");
  assert.equal(rebind(updated,"camera","Escape"),updated);
  assert.equal(keyLabel(updated.camera),"Q");
});

class Response extends Writable {
  constructor() {
    super();
    this.headers={};
    this.chunks=[];
    this.status=0;
  }
  setHeader(key,value) { this.headers[key]=value; }
  writeHead(status,headers={}) {
    this.status=status;
    this.headersSent=true;
    Object.assign(this.headers,headers);
  }
  _write(chunk,encoding,callback) { this.chunks.push(chunk.toString()); callback(); }
  get text() { return this.chunks.join(""); }
}

function send(server,method,url,data) {
  const req=Readable.from(data ? [Buffer.from(JSON.stringify(data))] : []);
  Object.assign(req,{method,url,headers:{host:"127.0.0.1:4173"}});
  const res=new Response();
  server.emit("request",req,res);
  return res;
}
function done(res) { return new Promise(resolve=>res.once("finish",()=>resolve(res))); }

test("ten WebSocket players share movement and an eleventh waits for a seat",{timeout:8000},async()=>{
  const server=createGameServer();
  const clients=[], pipes=[];
  const seats=[];
  const join=()=>done(send(server,"POST","/api/join",{fighter:"Brawler",name:"Tester"}));
  try {
    const shell=await done(send(server,"GET","/"));
    assert.equal(shell.status,200);
    assert.match(shell.text,/Resonance/);
    assert.equal((await done(send(server,"GET","/favicon.png"))).status,200);
    for(let i=0;i<10;i++) seats.push(JSON.parse((await join()).text));
    assert.equal((await join()).status,409);
    const snapshots=[];
    let bytes=0,frames=0;
    await Promise.all(seats.map(({token},i)=>new Promise((resolve,reject)=>{
      const client=new WebSocket("ws://127.0.0.1:4173/api/play",{
        origin:"http://127.0.0.1:4173",
        createConnection(){
          const [browser,host]=duplexPair();
          pipes.push(browser,host);
          server.emit("connection",host);
          return browser;
        }
      });
      clients.push(client);
      client.on("error",reject);
      client.on("open",()=>client.send(token));
      client.on("message",data=>{
        if(snapshots[i]) { bytes+=data.length; frames++; }
        snapshots[i]=receiveFrame(snapshots[i],data);
        resolve();
      });
    })));
    const initial=snapshots[0].players;
    assert.equal(initial.length,10);
    assert.equal(new Set(initial.map(p=>[p.x,p.z].join())).size,10);
    assert.equal(initial[0].health,100);
    for(let n=0;n<100 && !snapshots.every(s=>s.room.started);n++)
      await new Promise(resolve=>setTimeout(resolve,50));
    assert.ok(snapshots.every(s=>s.room.started));
    clients.forEach((client,i)=>client.send(controls(commands(1,{z:1,yaw:seats[i].yaw}))));
    await new Promise(resolve=>setTimeout(resolve,260));
    for(const state of snapshots) {
      assert.equal(state.players.length,10);
      for(const player of state.players) {
        const start=initial.find(p=>p.id===player.id);
        assert.ok(Math.hypot(player.x-start.x,player.z-start.z)>.2);
        assert.equal(player.health,100);
      }
    }
    console.log("Mean movement update bytes per client",Math.round(bytes/frames));
    await done(send(server,"POST","/api/leave",{token:seats[0].token}));
    assert.equal((await join()).status,201);
  } finally {
    for (const client of clients) client.terminate();
    for (const pipe of pipes) pipe.destroy();
    server.emit("close");
  }
});


test("private codes isolate rooms, enforce duel capacity and expire on last leave",async t=>{
  const server=createGameServer();
  t.after(()=>server.emit("close"));
  const join=async(mode,code,status=201)=>{
    const res=await done(send(server,"POST","/api/join",{mode,code,fighter:"Blade"}));
    assert.equal(res.status,status);
    return JSON.parse(res.text);
  };
  const a=await join("privateDuel");
  assert.match(a.code,/^[A-Z2-9]{6}$/);
  const b=await join("code",a.code.toLowerCase());
  assert.equal(b.code,a.code);
  await join("code",a.code,409);
  const c=await join("private");
  assert.notEqual(a.code,c.code);
  assert.equal((await join("quick")).code,"");
  for(const {token} of [a,b]) await done(send(server,"POST","/api/leave",{token}));
  await join("code",a.code,404);
  await join("code","quick",404);
  await join("code",c.code);
});

test("public duel matchmaking pairs two players and isolates the next challenger",{timeout:5000},async t=>{
  const server=createGameServer(),pipes=[],clients=[],states=[];
  t.after(()=>{
    for(const client of clients) client.terminate();
    for(const pipe of pipes) pipe.destroy();
    server.emit("close");
  });
  for(const mode of ["duel","duel","duel","quick"]){
    const seat=await done(send(server,"POST","/api/join",{mode,fighter:"Blade"}));
    const {token}=JSON.parse(seat.text);
    const index=clients.length;
    const client=new WebSocket("ws://127.0.0.1:4173/api/play",{
      origin:"http://127.0.0.1:4173",
      createConnection(){
        const [browser,host]=duplexPair();
        pipes.push(browser,host);
        server.emit("connection",host);
        return browser;
      }
    });
    clients.push(client);
    await new Promise((resolve,reject)=>{
      client.on("error",reject);
      client.on("open",()=>client.send(token));
      client.on("message",data=>{
        states[index]=receiveFrame(states[index],data);
        resolve();
      });
    });
  }
  assert.deepEqual(states.map(s=>s.players.length),[2,2,1,1]);
  assert.deepEqual(states[0].players.map(p=>p.id),states[1].players.map(p=>p.id));
  assert.equal(states[0].players[0].stocks,3);
  assert.equal(states[3].room.kind,"quick");
});

test("hosted entry serves the menu and lobby without binding a local port",async()=>{
  assert.equal(hostedServer.listening,false);
  assert.ok(hostedServer.listenerCount("upgrade")>0);
  const page=await done(send(hostedServer,"GET","/"));
  assert.equal(page.status,200);
  assert.match(page.text,/Resonance/);
  const status=await done(send(hostedServer,"GET","/api/status"));
  assert.equal(status.status,200);
  assert.equal(JSON.parse(status.text).rules,"stocks-v5");
});
