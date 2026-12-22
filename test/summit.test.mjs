import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {Match, DASH, JUMP, SLIDE, occlusion} from "../public/combat.mjs";
import {overlaps} from "../public/movement.mjs";
const load=name=>JSON.parse(readFileSync(new URL("../public/art/"+name+".json",import.meta.url)));
const arena=load("arena");
function route(x,z,yaw,y=0){
  const m=new Match(arena),p=m.add("you","You","Blade");
  Object.assign(p,{x,y,z,yaw});
  function tick(buttons=0){
    m.input(p.id,{sequence:p.sequence+1,yaw,z:1,buttons,jumpHeld:true});
    m.step();
    assert.ok(Number.isFinite(p.x+p.y+p.z));
  }
  return {m,p,tick};
}
test("Summit Court spawns have clear footing and the training lane is open",()=>{
  for(const [x,z] of [...arena.spawns,arena.practice.player,arena.practice.dummy]){
    assert.ok(!arena.obstacles.some(o=>overlaps(o,x,z)));
  }
  assert.equal(occlusion(arena,[0,1,-1],[0,1,.75]),1);
});
test("all ramps and stairs work in both directions at run, dash and slide speeds",()=>{
  for(const o of arena.obstacles.filter(o=>o.grade)){
    for(const sign of [1,-1]) for(const button of [0,DASH,SLIDE]){
      const axis=o.grade.endsWith("x")?"x":"z";
      const dir=(o.grade.startsWith("-")?-1:1)*sign;
      const yaw=axis==="x"?dir*Math.PI/2:dir===1?0:Math.PI;
      const length=axis==="x"?o.width:o.depth;
      const start=o[axis]-dir*(length/2+1);
      const {p,tick}=route(axis==="x"?start:o.x,axis==="z"?start:o.z,yaw,sign===1?0:o.height);
      for(let n=0;n<360 && (p[axis]-start)*dir<length+2;n++){
        tick(n===12?button:0);
        assert.ok(p.grounded,JSON.stringify([o.grade,o.x,o.z,sign,p.x,p.y,p.z]));
      }
      assert.ok((p[axis]-start)*dir>=length+2,"blocked "+JSON.stringify([o,sign,button,p.x,p.y,p.z]));
      assert.equal(p.y,sign===1?o.height:0);
    }
  }
});
test("water, bridges and stepping stones can be crossed without clipping or jumping",()=>{
  for(const z of [0,10,20]){
    const {p,tick}=route(77,z,Math.PI/2);
    const elevations=new Set();
    for(let i=0;i<245;i++){tick(i===75?DASH:0);elevations.add(p.y);}
    assert.ok(p.x>97 && p.grounded);
    assert.ok(elevations.has(z===0?.17:z===10?arena.pool.floor:.09));
  }
});
test("sightlines above ramps stay open and shrine masonry blocks low rays",()=>{
  assert.equal(occlusion(arena,[0,1,56],[0,7,80],.2),1);
  assert.ok(occlusion(arena,[0,1,56],[0,1,80])<.3);
  assert.ok(occlusion(arena,[23,3,100],[32,3,100])<1);
});
test("parkour lanes allow wall running, kicking and vaulting",()=>{
  const run=route(59.1,13,0);
  run.tick(JUMP);run.tick();
  assert.equal(run.p.moveState,"WallRunning");
  run.tick(JUMP);assert.ok(run.p.vx<0 && run.p.vy>0);
  const garden=route(36,16,Math.PI/2);
  let vaulted=false;
  for(let i=0;i<65;i++){
    garden.tick(i===0?JUMP:0);
    vaulted ||= garden.p.moveState==="Vaulting";
  }
  assert.ok(vaulted && garden.p.x>38);
});

test("ragdoll motion can climb stairs and fall off the overlook without sinking",()=>{
  const {m,p,tick}=route(0,55,0);
  m.interrupt(p,.2,1);
  p.forceZ=20;
  for(let i=0;i<40;i++) tick();
  assert.ok(p.z>57 && p.y>0 && p.grounded);
  Object.assign(p,{x:21,z:103,y:6,forceZ:32});
  m.interrupt(p,.2,1);
  for(let i=0;i<55;i++) tick();
  assert.ok(p.z>104.5 && p.y===0 && p.grounded);
});
test("raised masonry has one exposed top and walls clear the gold rings",()=>{
  const deck=load("models").arena.find(part=>part.name==="deck").surfaces;
  const heights=new Set();
  for(const o of arena.obstacles){
    if(["wall","stone","ledge","terrace","shrine"].includes(o.kind)) heights.add(o.height);
    if(o.kind!=="wall") continue;
    for(const x of [-46,46]) for(const z of [-24,24]){
      assert.ok(Math.hypot(Math.max(0,Math.abs(o.x-x)-o.width/2),
        Math.max(0,Math.abs(o.z-z)-o.depth/2))>=8);
    }
  }
  const v=deck.basalt;
  for(let i=0;i<v.length;i+=9){
    if(v[i+1]===v[i+4] && v[i+1]===v[i+7]) assert.ok(!heights.has(v[i+1]));
  }
});
