import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {Match,DASH,TICK} from "../public/combat.mjs";
import {ImpactCamera,CombatStream} from "../public/combat.mjs";
import {broadcastFrame,receiveFrame} from "../public/wire.mjs";
const arena=JSON.parse(readFileSync(new URL("../public/art/arena.json",import.meta.url)));
function duel() {
  const m=new Match(arena);
  const a=m.add("a","A","Brawler"), b=m.add("b","B","Brawler");
  Object.assign(a,{x:0,z:0,yaw:0,invulnerable:0});
  Object.assign(b,{x:0,z:1.6,yaw:Math.PI,invulnerable:0});
  return {m,a,b};
}
test("state priority cancels a dash and blocks input until recovery",()=>{
  const {m,a}=duel();
  m.input("a",{sequence:0,block:true});
  m.step();
  assert.equal(a.state,"Blocking");
  m.input("a",{sequence:1,buttons:DASH});
  m.step();
  assert.equal(a.state,"Dashing");
  m.interrupt(a,.25);
  m.step();
  assert.equal(a.state,"Stunned");
  assert.equal(a.cast,null);
  m.interrupt(a,0,1);
  m.input("a",{sequence:2,attack:true});
  for(let n=0;n<56;n++) m.step();
  assert.equal(a.state,"Ragdolled");
  assert.equal(a.action,0);
  for(let n=0;n<8;n++) m.step();
  assert.equal(a.state,"Idle");
  assert.equal(m.events.some(e=>e.type==="swing"),false);
});

test("server contact crosses the visible marker once and replicates the hit",()=>{
  const {m,a,b}=duel();
  m.input(a.id,{sequence:1,attack:true});
  m.step();
  assert.equal(a.state,"Attacking");
  while(m.time+TICK<a.cast.open) m.step();
  assert.equal(b.health,100);
  const before=m.snapshot().players[0];
  assert.ok(before.phase<before.contact);
  m.step();
  const state=receiveFrame(null,broadcastFrame(m.snapshot()));
  assert.ok(state.players[0].phase>=state.players[0].contact);
  assert.equal(state.players[1].state,"Stunned");
  const hit=state.events.find(e=>e.type==="hit");
  assert.equal(hit.attacker,"a");
  assert.equal(hit.element,"Brawler");
  assert.equal(hit.z,b.z);
  for(let n=0;n<30;n++) m.step();
  assert.equal(b.health,97);
  assert.equal(m.events.filter(e=>e.type==="hit").length,1);
});

test("remote FX wait for pose time, personal confirmations bypass delay and cleanup clears pending FX",()=>{
  const feed=new CombatStream(),seen=[];
  feed.connect(e=>seen.push(e.id));
  const state={time:2,events:[{id:1,time:1.98,who:"b"},{id:2,time:2,who:"c",attacker:"a"}]};
  feed.update(state,1.95,"a");
  assert.deepEqual(seen,[2]);
  feed.update(state,2,"a");
  feed.update(state,2,"a");
  assert.deepEqual(seen,[2,1]);
  feed.reset();
  feed.update(state,2,"a");
  assert.deepEqual(seen,[2,1]);
});

test("camera impulses are local, bounded under a crowd and decay to rest",()=>{
  const camera=new ImpactCamera();
  const event={type:"hit",action:5,who:"a",attacker:"b"};
  camera.push(event,"c");
  assert.deepEqual(camera.sample(TICK),[0,0,0]);
  for(let i=0;i<30;i++) camera.push(event,"a");
  const [x,y,roll]=camera.sample(TICK);
  assert.ok(Math.hypot(x,y)>0 && Math.hypot(x,y)<.116 && Math.abs(roll)<=.025);
  assert.deepEqual(camera.sample(.3),[0,0,0]);
});
