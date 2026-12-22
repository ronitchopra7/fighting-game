import test from "node:test";
import assert from "node:assert/strict";
import {Match,JUMP,DASH,SLIDE} from "../public/combat.mjs";
import {MovementConfig as cfg,physicsFrame} from "../public/movement.mjs";
import {controls,readControls} from "../public/wire.mjs";

function arena(obstacles=[]){
  const m=new Match({spawns:[[0,0]],floor:0,limit:100,obstacles});
  const p=m.add("you","You","Brawler");
  const step=(i={},count=1)=>{
    for(let j=0;j<count;j++){
      m.input(p.id,{sequence:p.sequence+1,yaw:0,...i,buttons:j?0:i.buttons});
      m.step();
    }
  };
  return {m,p,step};
}
const wall={x:1.4,z:0,width:1,depth:50,height:9};
test("60, 120 and 144 Hz produce identical position and jump samples",()=>{
  function trace(hz){
    const {p,step}=arena();
    let rest=0;
    const samples=[];
    for(let i=0;i<hz*2;i++) rest=physicsFrame(rest,1/hz,()=>{
      const n=samples.length;
      step({z:1,x:n>=40?1:0,buttons:n===8?JUMP:n===40?DASH:0,jumpHeld:n<30});
      samples.push([p.x,p.y,p.z,p.moveState]);
    });
    assert.equal(samples.length,120);
    return samples;
  }
  assert.deepEqual(trace(60),trace(120));
  assert.deepEqual(trace(60),trace(144));
});
test("ground stop, variable height, double jump and landing reset",()=>{
  const {p,m,step}=arena();
  step({z:1},7);assert.equal(p.moveState,"Running");
  step({},5);assert.equal(p.moveState,"Idle");
  step({buttons:JUMP,jumpHeld:true},13);
  const full=p.y;
  step({buttons:JUMP,jumpHeld:true});assert.equal(p.moveState,"DoubleJumping");
  step({buttons:JUMP,jumpHeld:true});assert.equal(m.events.filter(e=>e.type==="doubleJump").length,1);
  step({},55);assert.ok(p.grounded && p.canDouble);
  step({buttons:JUMP},13);assert.ok(p.y<full*.65);
});
test("coyote time preserves the air jump, landing consumes a buffered jump once",()=>{
  for(const delay of [4,9]){
    const {p,step}=arena([{x:0,z:0,height:3,width:3,depth:1}]);
    p.y=3;
    while(p.grounded) step({z:1});
    step({z:1},delay);
    step({buttons:JUMP,jumpHeld:true});
    assert.equal(p.moveState,delay===4?"Jumping":"DoubleJumping");
  }
  const {p,step,m}=arena();
  Object.assign(p,{grounded:false,y:.38,vy:-4,canDouble:false});
  step({buttons:JUMP,jumpHeld:true},6);
  assert.equal(p.moveState,"Jumping");
  assert.equal(m.events.find(e=>e.type==="land").time,m.events.find(e=>e.type==="jump").time);
});
test("wall run, wall slide, directional kick and refreshed double jump",()=>{
  const {p,step}=arena([wall]);
  Object.assign(p,{x:.5,y:4,grounded:false,canDouble:false});
  step({z:1},10);assert.equal(p.moveState,"WallRunning");
  step({x:-1});assert.equal(p.moveState,"WallSliding");
  step({x:-1,buttons:JUMP,jumpHeld:true});assert.ok(p.vx<0 && p.vy>0 && p.canDouble);
  step({buttons:JUMP,jumpHeld:true});assert.equal(p.moveState,"DoubleJumping");
});
test("mantle reaches the top without clipping through the obstacle",()=>{
  const {p,step}=arena([{x:0,z:1.4,width:3,depth:1,height:1.5}]);
  let vault=false;
  for(let n=0;n<35;n++){
    step({buttons:n===0?JUMP:0,jumpHeld:true,z:1});
    vault ||= p.moveState==="Vaulting";
    if(p.z>.54) assert.ok(p.y>=1.5);
    if(vault && p.grounded) break;
  }
  assert.ok(vault && p.grounded && p.y===1.5 && p.z>.54);
});
test("eight directions, deceleration, two independent dash charges and dash jumping",()=>{
  for(const x of [-1,0,1]) for(const z of [-1,0,1]){
    const {p,step}=arena();
    step({buttons:DASH,x,z});
    const speed=Math.hypot(p.vx,p.vz);
    step({},8);
    assert.ok(speed>Math.hypot(p.vx,p.vz));
    if(x) assert.equal(Math.sign(p.x),-x);
    if(z || !x) assert.equal(Math.sign(p.z),Math.sign(z||1));
    if(x&&z) assert.ok(Math.abs(Math.abs(p.x)-Math.abs(p.z))<1e-6);
  }
  const {p,m,step}=arena();
  step({buttons:DASH,x:1},14);
  step({buttons:JUMP,jumpHeld:true},4);
  assert.ok(p.y>0 && p.vx< -7);
  step({buttons:DASH,x:-1},20);
  const count=()=>m.snapshot().players[0].dashCharges;
  assert.equal(count(),0);
  step({buttons:DASH});assert.equal(p.action,0);
  while(m.time<p.dashTimers[0]) step();
  assert.equal(count(),1);
  while(m.time<p.dashTimers[1]) step();
  assert.equal(count(),2);
});
test("slide lowers hurtbox, carries into jumps and cancels into dash",()=>{
  for(const buttons of [DASH,JUMP]){
    const {m,p,step}=arena();
    step({z:1},8);
    const q=m.add("enemy","Enemy","Blade");
    q.y=1.64;q.z=p.z+1.5;q.yaw=Math.PI;p.invulnerable=0;
    assert.ok(m.targets(q,q,3,1).includes(p));
    const packet=readControls(controls({buttons:SLIDE,z:1,x:0,yaw:0}),30);
    step({z:1,buttons:packet.buttons});
    assert.equal(p.moveState,"Sliding");
    assert.ok(!m.targets(q,q,3,1).includes(p));
    step({buttons,jumpHeld:true,z:1});
    assert.equal(p.moveState,buttons===DASH?"Dashing":"Jumping");
    if(buttons===JUMP) assert.ok(p.runZ>cfg.slideJumpSpeed);
  }
});

test("stun ends on the exact physics tick even after long uptime",()=>{
  for(const time of [0,12,250.125,3600]){
    const {m,p,step}=arena();
    m.time=time;m.interrupt(p,.3);
    step({z:1},17);
    assert.equal(p.moveState,"Stunned");assert.equal(p.z,0);
    step({z:1});assert.equal(p.moveState,"Running");
    assert.equal(m.snapshot().players[0].lockRemaining,0);
  }
});
test("a knockdown replaces light-hit dash lock and interrupts slide on contact",()=>{
  const {p,step,m}=arena();
  step({z:1},8);step({z:1,buttons:SLIDE});
  m.interrupt(p,.52,0,true);
  step({x:1,buttons:DASH});
  const hit=m.snapshot().players[0];
  assert.ok(hit.m1Lock>0 && hit.stunned && p.slideEnd===0);
  m.interrupt(p,.2,.8);step({},18);
  const down=m.snapshot().players[0];
  assert.ok(down.stunned && down.lockRemaining>.49 && !down.m1Lock);
  step({buttons:DASH,x:1});
  assert.equal(p.moveState,"Dashing");
  assert.equal(p.evadeAt,m.time+20);
  assert.equal(m.snapshot().players[0].dashCharges,2);
});

test("dash stops flush against thin walls and wall gravity expires",()=>{
  const {p,step}=arena([{...wall,width:.02,height:30}]);
  step({buttons:DASH,x:-1},16);
  assert.ok(Math.abs(p.x-(wall.x-.01-cfg.radius))<.0001);
  Object.assign(p,{y:19,grounded:false});
  step({z:1},35);assert.equal(p.moveState,"WallRunning");
  step({z:1},45);assert.equal(p.moveState,"Falling");
});

test("ordinary jumps stay upright and double jumps roll once on landing",()=>{
  for(const double of [false,true]){
    const {m,p,step}=arena();
    step({buttons:JUMP,jumpHeld:true,z:1},12);
    if(double) step({buttons:JUMP,jumpHeld:true,z:1});
    for(let j=0;j<130 && !p.grounded;j++) step({jumpHeld:true,z:1});
    assert.ok(p.grounded);
    assert.equal(p.moveState==="Rolling",double);
    step({z:1},30);
    assert.equal(p.moveState,"Running");
    assert.equal(m.events.filter(e=>e.type==="roll").length,Number(double));
    assert.deepEqual(p.dashTimers,[0,0]);
  }
});
test("a high drop rolls along momentum and stops at collision bounds",()=>{
  const {p,step}=arena([wall]);
  Object.assign(p,{grounded:false,y:4,vx:2.6});
  step({},35);
  assert.equal(p.moveState,"Rolling");
  step({},30);
  assert.ok(p.x>0 && p.x<=wall.x-wall.width/2-cfg.radius);
  assert.equal(p.moveState,"Idle");
});
test("buffered jump and hitstun take precedence over landing rolls",()=>{
  for(const stunned of [false,true]){
    const {p,step}=arena();
    Object.assign(p,{y:.1,vy:-14,grounded:false,canDouble:false,stun:stunned?.6:0});
    step({buttons:JUMP,jumpHeld:true});
    assert.equal(p.moveState,stunned?"Stunned":"Jumping");
    assert.equal(p.rollEnd,0);
  }
});
