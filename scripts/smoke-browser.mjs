import {registerHooks} from "node:module";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const read=f=>readFileSync(f,"utf8");
const offline=process.argv[2]==="offline", legacy=process.argv[2]==="legacy";
let backup;
const html=read(offline?"dist/Resonance.html":"public/index.html");
const map=offline?JSON.parse(html.match(/<script type="importmap">(.*?)<\/script>/s)[1]).imports:null;
const allowed=["wire.mjs","game.mjs","keys.mjs","combat.mjs","movement.mjs","sound.mjs","view.mjs","vendor/three.module.min.mjs"];
registerHooks({
 resolve(name){const path=name.replace(/^(\.\/|break-signal\/)/,'');assert.ok(allowed.includes(path),name);return {shortCircuit:true,url:"res://game/"+path}},
 load(url){let f=new URL(url).pathname.slice(1);
 let embedded=offline?map['break-signal/'+f]:legacy && ["movement.mjs","sound.mjs"].includes(f)?backup["./"+f]:null;
 let source=embedded?Buffer.from(embedded.split(',')[1],'base64').toString():read("public/"+f);
 if(legacy && ["movement.mjs","sound.mjs"].includes(f)) assert.equal(source,read("public/"+f));
 source=source.replace('new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:"high-performance"})','({shadowMap:{},setPixelRatio(){},setSize(){},render(scene,camera){globalThis.rendered=true;globalThis.aspect=camera.aspect}})');
 return {shortCircuit:true,format:"module",source}}
});
const element=()=>({close(){this.open=false},showModal(){this.open=true},blur(){},focus(){},value:"",remove(){},getContext:()=>new Proxy({},{get:()=>()=>{}}),children:[],clientWidth:1300,clientHeight:800,dataset:{},classList:{add(){},remove(){},toggle(){}},style:{setProperty(){}},append(...a){this.children.push(...a)},setAttribute(){},replaceChildren(){},addEventListener(k,fn){this[k]=fn}});
const ids=Object.fromEntries([...html.matchAll(/ id="([^"]+)"/g)].map(m=>[m[1],element()]));
if(offline) ids["practice-data"].textContent=html.match(/<script id="practice-data" type="application\/json">(.*?)<\/script>/s)[1];
let frame;
Object.assign(globalThis,{document:{getElementById:k=>ids[k],body:element(),documentElement:element(),createElement:element,querySelector:element,querySelectorAll:()=>[],addEventListener(k,fn){this[k]=fn}},HTMLButtonElement:class {},window:{devicePixelRatio:1,addEventListener(k,fn){this[k]=fn}},matchMedia:()=>({matches:false}),requestAnimationFrame:fn=>frame=fn,setInterval(){},fetch:async path=>({ok:true,json:()=>path.includes('api')?{}:JSON.parse(read('public/'+path))})});
if(!offline) ids["movement-fallback"].textContent=html.match(/<script id="movement-fallback"[^>]*>(.*?)<\/script>/s)[1];
document.head={append(el){assert.equal(el.type,"importmap");backup=JSON.parse(el.textContent).imports;}};
const originalFetch=globalThis.fetch;
globalThis.fetch=async path=>["./movement.mjs","./sound.mjs"].includes(path)?
  {ok:!legacy,headers:{get:()=>"text/javascript"}}:originalFetch(path);
const boot=html.match(/<script id="game-boot">(.*?)<\/script>/s)[1];
await new Function("location",boot.replace("start().catch","return start().catch"))({protocol:offline?"file:":"http:"});
assert.equal(!!backup,legacy);
document.documentElement.requestFullscreen=()=>{document.fullscreenElement=document.documentElement;document.fullscreenchange()};
document.exitFullscreen=()=>{document.fullscreenElement=null;document.fullscreenchange()};
await ids["arena-fullscreen"].click();
assert.equal(ids["arena-fullscreen"].textContent,"Exit fullscreen");
document.keydown({altKey:true,code:"Enter",preventDefault(){}});
assert.equal(ids.fullscreen.textContent,"Fullscreen");
assert.equal(document.fullscreenElement,null);
assert.equal(ids.roster.children.length,4);
assert.equal(ids.swarm.disabled,false);
frame(performance.now());
assert.ok(globalThis.rendered);
let time=performance.now();
const advance=n=>{for(let i=0;i<n;i++) frame(time+=16.67)};
const tap=code=>{
  document.keydown({code,preventDefault(){}});
  advance(2);
  document.keyup({code,preventDefault(){}});
};
const guide=ids["control-guide"];
guide.contains=node=>node===guide;
guide.hidePopover=()=>{guide.open=false};
globalThis.innerWidth=1300;
for(const key of ["guide","match-guide"]){
  ids[key].getBoundingClientRect=()=>({bottom:52,right:1150});
  ids[key].click();
  assert.ok(html.includes('id="'+key+'" type="button" popovertarget="control-guide"'));
}
guide.open=true;
ids["guide-edit"].click();
assert.equal(guide.open,false);
assert.equal(ids.bindings.open,true);
ids["done-bindings"].click();
if(offline){
  for(const key of ["join","duel","rooms"]) assert.equal(ids[key].hidden,true);
}else{
  ids.rooms.onclick();
  assert.equal(ids["room-options"].hidden,false);
  ids["room-code"].value="bad";
  ids["room-options"].onsubmit({preventDefault(){}});
  assert.match(ids["menu-status"].textContent,/six-character/);
  ids["room-back"].onclick();
  assert.equal(ids["play-options"].hidden,false);
}
ids.practice.click();
document.wheel({target:guide,preventDefault(){assert.fail("guide scrolling changed zoom")}});
let zoomHandled=false;
document.wheel({deltaY:120,deltaMode:0,preventDefault(){zoomHandled=true;}});
assert.ok(zoomHandled);
advance(3);
assert.equal(ids["fighter-name"].textContent,"BRAWLER");
assert.equal(ids["fourth-damage"].textContent,"10 DMG");
assert.equal(ids["dash-damage"].textContent,"4 DMG");
for(const [width,height] of [[1280,720],[1440,900],[2560,1080],[1300,800]]){
  ids.arena.clientWidth=globalThis.innerWidth=width;
  ids.arena.clientHeight=globalThis.innerHeight=height;
  window.resize();
  advance(2);
  assert.equal(globalThis.aspect,width/height);
}
for(const release of [()=>window.blur(),()=>document.pointerlockchange(),()=>{
  document.hidden=true;
  document.visibilitychange();
  document.hidden=false;
  document.visibilitychange();
}]){
  document.keydown({code:"KeyF",preventDefault(){}});
  advance(3);
  assert.equal(ids["guard-text"].textContent,"BLOCKING");
  release();
  advance(3);
  assert.equal(ids["guard-text"].textContent,"IDLE");
}
for(const level of ["Easy","Normal","Hard","Expert","Dummy"]){
  ids.sparring.value=level;
  ids.sparring.onchange();
  advance(3);
  ids["reset-drill"].onclick();
  assert.equal(ids.sparring.value,level);
  assert.equal(ids["match-mode"].textContent,level==="Dummy"?"PRACTICE":"SPARRING · "+level.toUpperCase());
}
ids.hitboxes.onclick();
tap("Digit1");
advance(22);
assert.match(ids["first-status"].textContent,/s$/);
assert.equal(ids["hit-total"].textContent,"1 HIT");
assert.equal(ids["hit-damage"].textContent,"13 DMG");
advance(60);
ids.switcher.onclick();
ids["char-command"].value="/char Blade";
ids.command.onsubmit({preventDefault(){}});
advance(4);
assert.equal(ids["fighter-name"].textContent,"BLADE");
assert.equal(ids["fourth-name"].textContent,"Tempest Spin");
tap("KeyV");
advance(30);
ids["charge-drill"].onclick();
advance(2);
tap("KeyG");
assert.equal(ids.cinema.hidden,false);
assert.equal(ids["cinema-title"].textContent,"Crimson Tempo");
advance(45);
assert.equal(ids["ult-damage"].textContent,"35 DMG");
assert.equal(ids["form"].textContent,"Crimson Tempo");
tap("KeyV");
document.keydown({code:"KeyD",preventDefault(){}});
advance(10);
tap("ControlLeft");
assert.equal(ids["guard-text"].textContent,"SLIDING");
tap("Space");
advance(6);
tap("Space");
assert.equal(ids["guard-text"].textContent,"DOUBLE JUMPING");
tap("ShiftLeft");
assert.equal(ids["dash-name"].textContent,"Dash · 1/2");
advance(18);
tap("KeyQ");
assert.equal(ids["dash-name"].textContent,"Dash · 0/2");
document.keyup({code:"KeyD",preventDefault(){}});
advance(120);
assert.equal(ids["dash-name"].textContent,"Dash · 2/2");
ids.leave.click();
advance(2);
for(const [fighter,title] of [["Brawler","Titan Surge"],["Vanguard","Colossus Stance"],["Arcanist","Supernova Domain"]]){
  ids.practice.click();
  advance(3);
  ids.switcher.onclick();
  ids["char-command"].value="/char "+fighter;
  ids.command.onsubmit({preventDefault(){}});
  advance(5);
  ids["charge-drill"].onclick();
  advance(2);
  tap("KeyG");
  assert.equal(ids.cinema.hidden,false);
  assert.equal(ids["cinema-title"].textContent,title);
  advance(32);
  assert.equal(ids.cinema.hidden,false);
  advance(90);
  assert.equal(ids.cinema.hidden,true);
  ids.leave.click();
  advance(2);
}
ids.swarm.onclick();
assert.equal(ids.menu.hidden,true);
advance(360);
ids.leave.click();
advance(2);
assert.equal(ids.menu.hidden,false);
if(!offline && !legacy){
  const {Match}=await import("./combat.mjs");
  const {broadcastFrame}=await import("./wire.mjs");
  const match=new Match(JSON.parse(read("public/art/arena.json")));
  const a=match.add("a","A","Blade");
  match.add("b","B","Brawler");
  let socket;
  globalThis.location={href:"http://localhost:4173/"};
  globalThis.WebSocket=class {
    static OPEN=1;
    constructor(){socket=this;this.readyState=1;}
    send(message){this.last=message;}
    close(){this.readyState=3;}
  };
  globalThis.fetch=async path=>({ok:true,json:()=>path.endsWith("status")?
    {rules:"stocks-v5"}:{id:"a",yaw:0,code:"ABC234",token:"seat"}});
  ids.rooms.onclick();
  await ids.privateDuel.onclick();
  assert.ok(socket,ids["menu-status"].textContent);
  function publish(stocks,result=null,seconds=0){
    match.step();
    const state=match.snapshot();
    state.room={kind:"privateDuel",code:"ABC234",round:1,result,hostId:"a",ready:true,started:seconds===0,startAt:seconds===null?null:match.time+seconds};
    state.players[0].stocks=stocks;
    state.players[1].stocks=3;
    socket.onmessage({data:broadcastFrame(state)});
    advance(3);
  }
  publish(3,null,null);
  assert.equal(ids["host-start"].hidden,false);
  assert.equal(ids["join-toast"].textContent,"B joined the room");
  assert.equal(ids["join-toast"].hidden,false);
  ids["host-start"].onclick();
  assert.equal(socket.last,"start");
  publish(3,null,3);
  ids["host-start"].onclick();
  assert.equal(socket.last,"cancel");
  for(const seconds of [3,2,1,0]){
    publish(3,null,seconds);
    assert.equal(ids.countdown.hidden,false);
    assert.equal(ids.countdown.textContent,seconds?String(seconds):"FIGHT!");
  }
  assert.match(ids["match-mode"].textContent,/1V1/);
  assert.equal(ids.invite.hidden,false);
  assert.equal(ids["invite-code"].textContent,"ABC234");
  let copied;
  Object.defineProperty(globalThis,"navigator",{configurable:true,value:{clipboard:{
    async writeText(code){copied=code;}
  }}});
  await ids.invite.onclick();
  assert.equal(copied,"ABC234");
  assert.equal(ids["invite-action"].textContent,"Copied!");
  navigator.clipboard=undefined;
  window.prompt=(_,code)=>{copied=code;};
  copied="";
  await ids.invite.onclick();
  assert.equal(copied,"ABC234");
  assert.match(ids.stocks.textContent,/3 \/ 3/);
  a.health=0;a.respawnAt=10;
  publish(0);
  assert.match(ids.respawn.textContent,/Eliminated/);
  publish(0,{winner:"B",until:6});
  assert.match(ids.respawn.textContent,/B wins/);
  ids.leave.click();
  assert.equal(ids.invite.hidden,true);
  assert.equal(ids["invite-code"].textContent,"");
}
console.log(offline?'Offline':legacy?'Missing movement module':'Server','4 fighters, practice, ability, switch, camera, brawl and exit OK');
