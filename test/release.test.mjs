import test from "node:test";
import assert from "node:assert/strict";
import {Match,fighters,DASH} from "../public/combat.mjs";
import {controls,readControls} from "../public/wire.mjs";

function arena(){
  const m=new Match({spawns:[[0,0],[0,6]],floor:0,limit:100,obstacles:[]});
  const a=m.add("a","A","Vanguard"),b=m.add("b","B","Blade");
  return {m,a,b};
}

test("focus release clears held and buffered input and rejects older presses",()=>{
  const {m,a}=arena();
  const held={sequence:1,x:1,z:1,block:true,jumpHeld:true,buttons:DASH,attack:true};
  m.input(a.id,held);
  a.queued=DASH;a.jumpUntil=1;a.blocking=true;
  m.input(a.id,readControls(controls({...held,release:true}),2));
  m.input(a.id,held);
  m.step();
  assert.equal(a.state,"Idle");
  assert.ok(!a.queued && !a.jumpUntil && !a.attackUntil && !a.blocking);
  assert.ok(!a.input.x && !a.input.z && !a.input.jumpHeld && !a.input.attack && !a.input.buttons);
});

for(const reason of ["disconnect","respawn","interrupt"]){
  test("Iron Grip releases on "+reason,()=>{
    const {m,a,b}=arena();
    m.start(a,6,fighters.Vanguard.moves[0]);
    a.cast.held.add(b);
    b.hitBy=a;
    if(reason==="disconnect") m.remove(a.id);
    if(reason==="respawn") m.respawn(a);
    if(reason==="interrupt"){
      Object.assign(a,{wallRunning:true,vault:{},rollEnd:10,slideEnd:10});
      m.interrupt(a,.2,.3);
      assert.ok(!a.wallRunning && !a.vault && !a.rollEnd && !a.slideEnd);
      for(let i=0;i<30;i++) m.step();
      assert.equal(a.state,"Idle");
    }
    assert.equal(b.hitBy,null);
    assert.equal(a.cast,null);
  });
}

test("bounds recovery preserves combat resources, input ordering and dummy home",()=>{
  const {m,a,b}=arena();
  Object.assign(a,{vx:NaN,health:33,charge:46,sequence:20,invulnerable:0});
  a.cooldown[0]=6;
  Object.assign(b,{y:-100,home:{x:8,z:9}});
  m.step(NaN);
  assert.equal(m.time,0);
  m.step();
  assert.ok(Number.isFinite(a.x+a.y+a.z+a.vx));
  assert.deepEqual([a.health,a.charge,a.sequence,a.invulnerable,a.cooldown[0]],[33,46,20,0,6]);
  assert.deepEqual([b.x,b.z],[8,9]);
});
