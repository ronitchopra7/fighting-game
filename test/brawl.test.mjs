import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {Match,fighters,TICK,JUMP} from "../public/combat.mjs";
import {View} from "../public/view.mjs";
const asset=name=>JSON.parse(readFileSync(new URL("../public/art/"+name+".json",import.meta.url)));

test("18 bots fight each other and respawn across a minute of play",()=>{
  const match=new Match(asset("arena"));
  match.add("you","You","Brawler");
  match.populate(18);
  const targets=new Set();
  for(let i=0;i<3600;i++){
    match.step();
    if(i%60===0) for(const bot of match.players.values()) {
      if(bot.bot) targets.add(bot.focus);
      assert.ok(Number.isFinite(bot.x+bot.y+bot.z+bot.yaw));
    }
  }
  assert.equal(match.players.size,19);
  assert.ok(targets.size>=10);
  assert.ok([...match.players.values()].some(p=>p.bot && p.spawn>1));
});

test("four shared costume rigs animate all four M1 strikes with finite transforms",()=>{
  const view=Object.assign(Object.create(View.prototype),{models:asset("models"),geometry:new Map()});
  for (const fighter of Object.keys(fighters)) {
    const rig=view.assemble(fighter);
    const copy=view.assemble(fighter);
    for (const [name,bone] of Object.entries(rig.parts)) {
      const mesh=bone.children.find(o=>o.isMesh);
      assert.equal(mesh.geometry,copy.parts[name].children.find(o=>o.isMesh).geometry);
      const {position,color,normal}=mesh.geometry.attributes;
      assert.equal(position.count,color.count);
      assert.ok([position,color,normal].every(a=>a.array.every(Number.isFinite)));
    }
    for(let action=2;action<=5;action++) for(let i=0;i<=30;i++){
      view.pose(rig,{fighter,action,phase:i/30,contact:.4,finish:"Power punch",fall:10},i*TICK);
      rig.root.updateMatrixWorld(true);
      for(const bone of Object.values(rig.parts)) assert.ok(bone.matrixWorld.elements.every(Number.isFinite));
    }
  }
});

test("each idle has its own motion and gives way to combat expressions",()=>{
  const view=Object.assign(Object.create(View.prototype),{models:asset("models"),geometry:new Map()});
  const poses=new Set();
  for(const fighter of Object.keys(fighters)){
    const rig=view.assemble(fighter), copy=view.assemble(fighter);
    for(const [mood,mesh] of Object.entries(rig.faces)){
      assert.equal(mesh,copy.faces[mood]);
      assert.ok(mesh.attributes.position.array.every(Number.isFinite));
    }
    const seen=new Set();
    for(let i=0;i<300;i++){
      view.pose(rig,{fighter,action:0},i*TICK);
      seen.add(rig.mood);
      if(i===90) poses.add(["head","torso","right_arm"].map(k=>rig.parts[k].quaternion.toArray().join()).join());
    }
    assert.deepEqual(seen,new Set(["rest","gesture","blink"]));
    for(const [action,hitAge,mood] of [[2,1,"focus"],[10,1,"ultimate"],[0,.08,"hurt"],[0,1,"rest"]]){
      view.pose(rig,{fighter,action,hitAge,phase:.32},5.6);
      assert.equal(rig.face.geometry===rig.faces[mood],true,fighter+" "+mood);
    }
  }
  assert.equal(poses.size,4);
});

test("all fighters complete the higher double jump with distinct poses and settle on landing",()=>{
  const view=Object.assign(Object.create(View.prototype),{models:asset("models"),geometry:new Map()});
  const midair=new Set();
  for(const fighter of Object.keys(fighters)){
    const rig=view.assemble(fighter);
    const m=new Match({spawns:[[0,0]],floor:0,limit:30,obstacles:[]});
    const actor=m.add("a","A",fighter);
    let peak=0;
    for(let frame=0;frame<126;frame++){
      m.input("a",{sequence:frame,jumpHeld:true,buttons:frame===0||frame===24?JUMP:0});
      m.step();
      const p=m.snapshot().players[0];
      view.pose(rig,p,m.time);
      rig.root.updateMatrixWorld(true);
      for(const bone of Object.values(rig.parts)) assert.ok(bone.matrixWorld.elements.every(Number.isFinite));
      if(frame===23) assert.ok(p.y>1.79 && p.y<1.82);
      if(frame===40) midair.add(rig.parts.torso.quaternion.toArray().join());
      peak=Math.max(peak,p.y);
    }
    assert.ok(peak>4.88 && peak<4.96 && actor.grounded);
    assert.ok(rig.parts.torso.position.y>.67);
  }
  assert.equal(midair.size,4);
});

test("Blade swings the sword across forward on every M1 contact",()=>{
  const view=Object.assign(Object.create(View.prototype),{models:asset("models"),geometry:new Map()});
  const rig=view.assemble("Blade");
  for(let action=2;action<=5;action++){
    const axis=[];
    for(let n=0;n<=30;n++){
      view.pose(rig,{fighter:"Blade",action,phase:n/30,contact:.3,finish:"Power punch"},n*TICK);
      rig.root.updateMatrixWorld(true);
      const m=rig.parts.right_hand.matrixWorld.elements;
      axis.push(m[action===5?9:8]);
      if(n===9) assert.ok(m[10]>.94);
    }
    assert.ok(axis[3]*axis[17]<-.25);
  }
});

test("ultimate follow-through yields immediately to movement or combat",()=>{
  const view=Object.assign(Object.create(View.prototype),{models:asset("models"),geometry:new Map()});
  for(const [fighter,kit] of Object.entries(fighters)){
    const rig=view.assemble(fighter);
    for(const next of [{moveState:"Running"},{action:2},{stunned:true}]){
      const p={fighter,health:80,moveState:"Idle",action:0};
      view.pose(rig,{...p,action:10,kind:kit.ultimate.kind,phase:.99},1);
      view.pose(rig,p,1.04);
      assert.equal(rig.ultimateFrame.kind,kit.ultimate.kind);
      view.pose(rig,{...p,...next},1.06);
      assert.equal(rig.ultimateFrame,null);
    }
  }
});

test("only one deathmatch bot targets the player and the others keep fighting",()=>{
  const m=new Match(asset("arena"));
  const hero=m.add("you","You","Brawler");
  hero.x=hero.z=0;
  m.populate(18);
  let engaged=false;
  for(let i=0;i<3600;i++){
    m.step();
    const threats=[...m.players.values()].filter(b=>b.health && b.focus===hero.id);
    assert.ok(threats.length<=1);
    engaged ||= threats.length===1;
    if(m.time<3) assert.equal(hero.health,100);
  }
  assert.ok(engaged);
  assert.ok([...m.players.values()].some(b=>b.bot && b.kills));
});

test("deathmatch blocks stray damage, stun chains and lingering hits during recovery",()=>{
  const m=new Match(asset("arena"));
  const hero=m.add("you","You","Brawler");
  m.populate(2);
  const [a,b]=[m.players.get("cpu0"),m.players.get("cpu1")];
  const hit=fighters.Brawler.moves[1];
  a.focus=hero.id;a.reactAt=0;
  m.time=4;
  assert.equal(m.hit(b,hero,hit),false);
  assert.equal(m.hit(a,hero,hit),true);
  const end=Math.max(hero.stun,hero.fallEnd);
  const hp=hero.health;
  for(const time of [4.1,end,end+1]){
    m.time=time;
    assert.equal(m.hit(a,hero,hit),false);
    assert.equal(m.hit(b,hero,hit),false);
    assert.equal(hero.health,hp);
  }
  m.time=end+1.11;
  assert.equal(m.hit(a,hero,hit),true);
});
