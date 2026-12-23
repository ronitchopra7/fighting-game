import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as THREE from "../public/vendor/three.module.min.mjs";
import {Match,fighters,DASH,ULTIMATE,TICK,standardCooldown} from "../public/combat.mjs";
import {View} from "../public/view.mjs";
import {controls,readControls} from "../public/wire.mjs";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const map=JSON.parse(read("public/art/arena.json"));
function duel(style="Brawler",range=1.75){
  const m=new Match(map);
  const a=m.add("a","A",style), b=m.add("b","B","Brawler");
  Object.assign(a,{x:0,z:-1,invulnerable:0,yaw:0});
  Object.assign(b,{x:0,z:range-1,invulnerable:0,yaw:Math.PI});
  return {m,a,b};
}
const tick=(m,n)=>{for(let i=0;i<n;i++)m.step();};
const input=(m,p,data)=>m.input(p.id,{sequence:p.sequence+1,yaw:p.yaw,...data});
test("all 20 moves retain Roblox frame data and identity with browser damage and cooldown tuning",()=>{
  const rows=[...read("Roblox/ReplicatedStorage/Combat/CharacterConfigs.luau").matchAll(/move\("([^"]+)",(.+)\)/g)];
  const web=Object.values(fighters).flatMap(f=>[...f.moves,f.ultimate]);
  assert.equal(rows.length,20);
  rows.forEach(([,name,values],i)=>{
    const parsed=values.split(",").map(v=>/^(true|false|")/.test(v)?JSON.parse(v):Number(v));
    assert.equal(web[i].name,name);
    if(i%5===4) assert.equal(web[i].cooldown,0);
    assert.deepEqual(Object.values(web[i]).slice(3,8),parsed.slice(2,7));
  });
});
const view=Object.assign(Object.create(View.prototype),{models:JSON.parse(read("public/art/models.json")),geometry:new Map(),scene:new THREE.Scene(),effects:[]});
for(const [name,stats] of Object.entries(fighters)) {
  for(const [index,move] of [...stats.moves,stats.ultimate].entries()) test(name+" • "+move.name,()=>{
    const {m,a,b}=duel(name);
    const rig=view.assemble(name);
    a.charge=index===4?100:0;
    a.health-=40;
    input(m,a,{buttons:4<<index});
    let last=0;
    for(let i=0;i<230;i++){
      if(move.kind==="counter" && i===6) input(m,b,{attack:true});
      m.step();
      const snap=m.snapshot();
      if (i<100) {
        view.pose(rig,snap.players[0],m.time);
        rig.root.updateMatrixWorld(true);
        for (const joint of Object.values(rig.parts)) assert.ok(joint.matrixWorld.elements.every(Number.isFinite));
      }
      for(const e of snap.events) if(e.id>last){view.event(e,"a");last=e.id;}
      view.updateEffects(TICK);
    }
    const multiplier=({flurry:5,spin:2,snare:5})[move.kind]||1;
    assert.equal(100-b.health,move.damage*multiplier);
    if(index!==4) assert.ok(Math.abs(a.cooldown[index]-TICK-move.cooldown)<.001);
    if(move.kind==="colossus"||move.kind==="titan"){
      assert.equal(a.health,stats.health-40+(move.kind==="titan"?25:30));
      assert.equal(a.poweredUntil,TICK+stats.buffDuration);
    }
    assert.equal(view.effects.length,0);
  });
  test(name+" • four-hit chain and knockdown",()=>{
    const {m,a,b}=duel(name);
    const hits=[];
    for(let i=0;i<100;i++){
      const before=b.health;
      input(m,a,{attack:true});m.step();
      if(before>b.health) hits.push(before-b.health);
    }
    assert.deepEqual(hits,[3,3,4,4]);
    assert.equal(b.health,86);
    assert.equal(b.state,"Ragdolled");
  });
}
test("guard, parry, guard break and evasive cooldown",()=>{
  for(const scenario of ["block","parry","break"]){
    const {m,a,b}=duel();
    for(let i=0;i<24;i++){
      input(m,b,{block:scenario!=="parry"||i>=10});
      if(i===10)input(m,a,scenario==="break"?{buttons:4}:{attack:true});
      m.step();
    }
    if(scenario==="parry"){assert.equal(b.health,100);assert.equal(a.state,"Stunned");}
    if(scenario==="block"){assert.equal(b.health,99.4);assert.equal(b.forceZ,0);}
    if(scenario==="break"){
      assert.equal(b.health,87);assert.ok(b.stun-m.time>1.38);
      input(m,b,{buttons:DASH,x:1});m.step();
      assert.equal(b.state,"Dashing");assert.equal(b.evadeAt,m.time+20);
      assert.ok(b.invulnerable>m.time);
      tick(m,21);m.interrupt(b,.5);
      input(m,b,{buttons:DASH});m.step();assert.equal(b.state,"Stunned");
    }
  }
});
test("escaped grip never throws the target",()=>{
  const {m,a,b}=duel("Vanguard");
  input(m,a,{buttons:4});tick(m,16);assert.equal(b.hitBy,a);
  input(m,b,{buttons:DASH,x:1});tick(m,35);
  assert.equal(b.hitBy,null);assert.equal(b.health,100);
});
test("single input, directional dash, switch and health ratios",()=>{
  const {m,a,b}=duel();
  input(m,a,{attack:true});tick(m,50);assert.equal(b.health,97);
  a.health=50;a.charge=100;
  const packet=controls({x:0,z:0,yaw:0,style:"Vanguard"});
  m.input(a.id,readControls(packet,a.sequence+1));m.step();
  assert.equal(a.fighter,"Vanguard");assert.equal(a.health,62.5);assert.equal(a.charge,0);
  input(m,a,{buttons:DASH,x:1});tick(m,10);assert.ok(a.x<-2);
  assert.equal(m.snapshot().players[0].dashCharges,1);
});
test("wall stops a beam and a projectile",()=>{
  for(const buttons of [4,32]){
    const {m,a,b}=duel("Arcanist",9);
    m.map={...map,obstacles:[{x:0,z:3,width:5,height:5,depth:1}]};
    input(m,a,{buttons});tick(m,70);assert.equal(b.health,100);
  }
});

test("forward dash stops in reach and only punches once at contact",()=>{
  for(const gap of [1.2,3,5.7]){
    const {m,a,b}=duel("Brawler",gap);
    input(m,a,{buttons:DASH,z:gap===3?1:0});
    tick(m,12);
    assert.equal(b.health,100);
    assert.ok(a.z<b.z);
    tick(m,17);
    assert.equal(b.health,96);
    assert.equal(m.events.filter(e=>e.type==="hit").length,1);
    assert.ok(m.events.some(e=>e.type==="swing" && e.kind==="dashPunch"));
    assert.deepEqual(a.dashTimers,[TICK+1.8,0]);
  }
});
test("dash punch respects walls, guard, parry and range",()=>{
  for(const scenario of ["wall","guard","parry","far"]){
    const {m,a,b}=duel("Blade",scenario==="far"?9:3);
    if(scenario==="wall")m.map={...map,obstacles:[{x:0,z:.5,height:3,width:5,depth:.3}]};
    input(m,a,{buttons:DASH});
    for(let i=0;i<24;i++){
      input(m,b,{block:scenario==="guard" || (scenario==="parry" && i>=8)});
      m.step();
    }
    assert.equal(b.health,scenario==="guard"?99.2:100);
    if(scenario==="parry") assert.equal(a.state,"Stunned");
  }
});
test("back, side and evasive dashes stay movement-only",()=>{
  for(const [x,z,escape] of [[0,-1,false],[-1,0,false],[1,0,false],[0,1,true]]){
    const {m,a,b}=duel();
    if(escape)m.interrupt(a,.8,.5);
    input(m,a,{buttons:DASH,x,z});tick(m,32);
    assert.equal(b.health,100);
    assert.ok(!m.events.some(e=>e.type==="swing"));
  }
});
test("HUD damage accounts for repeated strikes and Titan Surge",async()=>{
  const {damageLabel,frontPunch}=await import("../public/combat.mjs");
  assert.equal(damageLabel(frontPunch),"4 DMG");
  assert.equal(damageLabel(fighters.Brawler.moves[3]),"10 DMG");
  assert.equal(damageLabel(fighters.Brawler.moves[3],true),"25 DMG");
  assert.equal(damageLabel(fighters.Arcanist.moves[1]),"10 DMG");
  assert.equal(damageLabel(fighters.Blade.moves[3]),"12 DMG");
  assert.equal(damageLabel(fighters.Arcanist.ultimate),"38 DMG");
  const {m,a,b}=duel();
  a.charge=100;
  input(m,a,{buttons:64});tick(m,32);assert.equal(b.health,76);input(m,a,{buttons:DASH});tick(m,20);
  assert.equal(100-b.health,44);
});

test("each browser kit stays within base and ultimate damage budgets",async()=>{
  const {damageLabel,frontPunch}=await import("../public/combat.mjs");
  for(const kit of Object.values(fighters)){
    const base=[frontPunch,...kit.moves];
    assert.equal(kit.moves.filter(move=>parseFloat(damageLabel(move))>=16).length,1,kit.name);
    assert.equal(frontPunch.damage,4);
    for(const move of kit.moves){
      const total=parseFloat(damageLabel(move));
      assert.ok((total>=9 && total<=13) || (total>=16 && total<=17),move.name);
    }
    const ult=kit.ultimate.damage;
    assert.ok(ult>=20 && ult<=40,kit.form);
    if(!["Brawler","Vanguard"].includes(kit.name)) continue;
    for(const [i,move] of base.entries()){
      const {m,a,b}=duel(kit.name);
      a.poweredUntil=m.time+12;
      input(m,a,{buttons:i===0?DASH:4<<(i-1)});
      tick(m,6);
      if(move.kind==="counter") input(m,b,{attack:true});
      tick(m,110);
      const total=100-b.health;
      assert.ok(total>=20 && total<=40,move.name);
      assert.equal(damageLabel(move,true),total+" DMG");
    }
  }
});

for(const [style,route,expected] of [
  ["Brawler","mmm2jmmm3","m1 m1 m1 upper m1 m1 m1 slam"],
  ["Brawler","mmm41","m1 m1 m1 flurry flurry flurry flurry flurry"],
  ["Blade","mmm2mmm41","m1 m1 m1 blink m1 m1 m1 spin spin"],
  ["Vanguard","mm12","m1 m1 grab quake"],
  ["Vanguard","32","charge quake"],
  ["Arcanist","2mm14","snare m1 m1 bolt beam"],
  ["Arcanist","mm4","m1 m1 beam"],
  ["Brawler","2mmmm","upper m1 m1 m1 m1"]
]) test(style+" buffered route "+route+" respects guard and knockdown",()=>{
  const {m,a,b}=duel(style);
  let i=0,track=-1,seen=0;
  const hits=[];
  for(let frame=0;frame<330;frame++){
    let cmd={};
    if(i<route.length && a.track!==track && (!a.cast || a.cast.end-m.time<.13)){
      const key=route[i++];
      if(key!=="j") track=a.track;
      cmd=key==="m"?{attack:true}:{buttons:key==="j"?2:4<<(Number(key)-1)};
    }
    input(m,a,cmd);
    if(hits.length || b.hitBy) input(m,b,{block:true});
    m.step();
    for(const e of m.events) if(e.id>seen){
      seen=e.id;
      if(e.type==="hit" && e.damage>0) hits.push(e.kind);
    }
    if(hits.at(-1)==="m1" && a.action===5 && b.fallEnd>m.time && route==="2mmmm"){
      assert.ok(b.vy<0);break;
    }
  }
  assert.equal(hits.filter((k,j)=>k!=="snare" || !j).join(" "),expected);
});

test("side dash bends with the camera and keeps its original side",()=>{
  for(const x of [-1,1]){
    const {m,a}=duel();
    input(m,a,{buttons:DASH,x});tick(m,4);
    assert.ok(x*a.runX<0);
    input(m,a,{yaw:Math.PI/2});m.step();
    assert.ok(x*a.runZ>20 && Math.abs(a.runX)<.001);
  }
});

test("M1 recovery cancels on hits three and four with an available skill",()=>{
  for(const [n,left,ready,expected] of [[2,.08,true,false],[3,.09,true,true],[4,.20,true,false],[4,.14,true,true],[4,.12,false,false]]){
    const {m,a}=duel();
    a.combos=n-1;a.comboUntil=1;
    input(m,a,{attack:true});m.step();
    while(a.cast.end-m.time>left) m.step();
    if(!ready) a.cooldown[0]=m.time+1;
    input(m,a,{buttons:4});m.step();
    assert.equal(a.cast.m.kind==="meteor",expected);
  }
});

test("M1 protects the link against dash and stun stays constant after eight impacts",()=>{
  const {m,a,b}=duel();
  input(m,a,{attack:true});tick(m,9);
  const strike=a.cast.m;
  input(m,b,{buttons:DASH,x:1});m.step();
  assert.equal(b.state,"Stunned");
  for(let n=2;n<=10;n++){
    tick(m,16);
    m.hit(a,b,strike);
    assert.ok(Math.abs(b.stun-m.time-.52)<1e-6);
  }
  tick(m,31);assert.equal(b.state,"Stunned");
  input(m,b,{block:true});m.step();assert.equal(b.state,"Blocking");
});

test("tap buffer fires on the first free tick and discards early taps",()=>{
  for(const command of [{buttons:DASH},{buttons:8},{attack:true}]) for(const frames of [10,15]){
    const {m,a}=duel();
    input(m,a,{attack:true});m.step();
    input(m,a,{});m.step();
    while(a.cast.end-m.time>frames*TICK) m.step();
    const end=a.cast.end;
    input(m,a,command);m.step();input(m,a,{});
    while(m.time<end) m.step();
    assert.equal(a.track,frames===10?2:1);
  }
});

test("bots and the practice dummy keep full stun and ragdoll through long combos",()=>{
  for(const dummy of [true,false]){
    const {m,a,b}=duel();
    b.dummy=dummy;
    b.bot=!dummy;
    const upper=fighters.Brawler.moves[1];
    for(let n=0;n<12;n++){
      m.time+=.26;
      m.hit(a,b,{...upper,damage:1});
    }
    assert.equal(b.stun,m.time+upper.stun);
    assert.equal(b.fallEnd,m.time+upper.ragdoll);
  }
});

test("sparring difficulty changes tactics without changing fighter stats",()=>{
  for(const difficulty of ["Easy","Normal","Hard","Expert"]){
    const {m,a,b}=duel();
    b.bot=true;b.difficulty=difficulty;
    a.dummy=true;
    const attacks=[];
    for(let n=0;n<135;n++){
      m.step();
      if(b.track>attacks.length) attacks.push(b.action);
    }
    assert.equal(b.health,100);
    if(difficulty==="Easy") assert.deepEqual(attacks,[2]);
    else if(difficulty==="Normal") assert.deepEqual(attacks,[2,3]);
    else assert.deepEqual(attacks.slice(0,4),[2,3,4,9]);
    m.respawn(b);
    assert.equal(b.difficulty,difficulty);
    b.stun=m.time+1;b.hitAtTime=m.time-.2;
    assert.equal(m.botInput(b).buttons,difficulty==="Expert"?DASH:0);
  }
});

test("grounded knockdown rejects direct hits through get-up but allows area damage",()=>{
  const allowed=["Ground Slam","Titan Surge","Tempest Spin","Earthshatter","Colossus Stance",
    "Gravity Snare","Pulse Repel","Supernova Domain"];
  for(const kit of Object.values(fighters)) for(const move of [...kit.moves,kit.ultimate]){
    const {a,b,m}=duel(kit.name);
    m.interrupt(b,0,1);
    tick(m,51);
    assert.ok(b.grounded && b.fallEnd>m.time);
    const ok=allowed.includes(move.name);
    assert.equal(m.hit(a,b,move),ok,move.name);
    if(!ok){
      assert.equal(b.health,100);
      assert.equal(b.fallEnd,1);
      assert.equal(b.stun,0);
      assert.equal(a.charge,0);
    }
  }
});
test("M1 and dash punch skip downed fighters and become valid after recovery",()=>{
  for(const command of [{attack:true},{buttons:DASH}]){
    const {m,a,b}=duel();
    m.interrupt(b,0,1);
    input(m,a,command);tick(m,25);
    assert.equal(b.health,100);
    assert.equal(m.events.some(e=>e.type==="hit"),false);
    tick(m,37);
    Object.assign(a,{x:b.x,z:b.z-1.5});
    input(m,a,{attack:true});tick(m,10);
    assert.ok(b.health<100);
  }
});
test("Arcane Bolt passes over downed fighters but nearby splash can reach them",()=>{
  const {m,a,b}=duel("Arcanist",1.4);
  const other=m.add("other","Other","Blade");
  Object.assign(other,{x:0,z:b.z+1.4,invulnerable:0});
  const impactZ=other.z;
  m.interrupt(b,0,1);
  input(m,a,{buttons:4});tick(m,20);
  assert.equal(m.events.find(e=>e.type==="burst").z,impactZ);
  assert.equal(b.health,90);
});

test("standard cooldowns include full combo damage and stack distinct utility categories",()=>{
  const expected={Brawler:[12,10.5,14,10],Blade:[10,10,13,10.5],
    Vanguard:[13.5,12.5,13,13.5],Arcanist:[9.5,10,9.5,13.5]};
  for(const [key,values] of Object.entries(expected)){
    assert.deepEqual(fighters[key].moves.map(m=>m.cooldown),values);
  }
  assert.equal(standardCooldown({damage:0}),7);
  assert.equal(standardCooldown({damage:100}),14);
  assert.equal(standardCooldown({damage:10,kind:"bolt",range:45}),9);
  assert.equal(standardCooldown({damage:10,kind:"bolt",range:46}),9.5);
});
test("HUD and cast checks agree at the ability deadline",()=>{
  const {m,a}=duel();
  input(m,a,{buttons:4});m.step();
  tick(m,719);
  const hud=()=>m.snapshot().players.find(p=>p.id===a.id);
  assert.ok(hud().cooldown[0]>0 && hud().cooldown[0]<.05);
  assert.equal(hud().cooldownDuration[0],12);
  m.step();
  assert.equal(hud().cooldown[0],0);
  input(m,a,{buttons:4});m.step();
  assert.ok(Math.abs(hud().cooldown[0]-12)<1e-9);
});

test("a completed M1 string locks only its attacker for nine ticks, even on a miss",()=>{
  for(const style of Object.keys(fighters)){
    const {m,a}=duel(style,12);
    for(let n=0;n<160 && !a.recoverUntil;n++){
      input(m,a,{attack:true});
      m.step();
    }
    assert.equal(a.track,fighters[style].m1Damage.length);
    assert.equal(a.state,"Stunned");
    assert.ok(Math.abs(a.recoverUntil-m.time-.15)<1e-8);
    input(m,a,{buttons:DASH,x:1});
    tick(m,8);
    assert.equal(a.state,"Stunned");
    assert.equal(a.evadeAt,0);
    m.step();
    assert.equal(a.state,"Dashing");
    assert.equal(a.evadeAt,0);
  }
});

test("M1 locks aim, limits strafe and steps forward during windup",()=>{
  for(const fighter of Object.keys(fighters)){
    const {m,a}=duel(fighter,12);
    input(m,a,{attack:true,x:1});m.step();
    input(m,a,{yaw:Math.PI/2,x:1});tick(m,10);
    assert.equal(a.yaw,0);
    assert.equal(a.state,"Attacking");
    assert.ok(a.walking && a.x<0);
    assert.ok(Math.abs(a.runX)<=fighters[fighter].speed*1.22*.30+1e-6);
    assert.ok(Math.abs(a.z+1-a.cast.m.step*.32)<1e-6);
  }
});

test("M1 contact stops both bodies and holds the swing phase until release",()=>{
  for(const [combo,duration] of [[0,.04],[3,.07]]){
    const {m,a,b}=duel();
    a.combos=combo;a.comboUntil=1;
    input(m,a,{attack:true});
    for(let i=0;i<20 && b.health===100;i++) m.step();
    assert.equal(a.stopUntil,b.stopUntil);
    assert.equal(a.stopUntil,m.time+duration);
    const pos=()=>[a.x,a.y,a.z,b.x,b.y,b.z,m.snapshot().players[0].phase];
    const before=pos();
    tick(m,Math.floor(duration/TICK));
    assert.deepEqual(pos(),before);
    assert.ok(m.snapshot().players.every(p=>p.frozen));
    m.step();
    assert.ok(b.z>before[5]);
    assert.ok(m.snapshot().players.every(p=>!p.frozen));
  }
});

test("only a chained strike can shorten the first swing's recovery",()=>{
  const {m,a}=duel("Brawler",12);
  input(m,a,{attack:true});m.step();
  const {close,end}=a.cast;
  while(m.time<end && a.action===2){
    input(m,a,{attack:true});
    m.step();
  }
  assert.equal(a.action,3);
  assert.ok(m.time>=close && m.time>=end-.04 && m.time<end);
});

for(const [name,kit] of Object.entries(fighters)){
  test(name+" protects the entire ultimate, then becomes hittable again",()=>{
    const {m,a,b}=duel(name,16);
    a.charge=100;
    input(m,a,{buttons:ULTIMATE});
    m.step();
    const cast=a.cast;
    const end=cast.end+(name==="Arcanist"?.2:0);
    assert.equal(a.invulnerable,end);
    while(m.time<end){
      const attack=fighters.Vanguard.moves[0];
      assert.equal(m.hit(b,a,attack,{committed:true}),false);
      assert.equal(m.hit(b,a,fighters.Arcanist.moves[3],{ranged:true}),false);
      assert.equal(a.health,kit.health);
      assert.equal(a.stun,0);
      if(m.time+1e-9<cast.end) assert.equal(a.cast,cast);
      m.step();
    }
    assert.ok(m.hit(b,a,fighters.Brawler.moves[1]));
    assert.ok(a.health<kit.health);
  });
}

test("perfect block stops the hit without cancelling the caster's power-up",()=>{
  const {m,a,b}=duel();
  a.charge=100;
  input(m,a,{buttons:ULTIMATE});
  input(m,b,{block:true});
  m.step();
  assert.equal(b.health,100);
  assert.equal(a.stun,0);
  assert.equal(a.action,10);
  assert.ok(m.events.some(e=>e.type==="parry"));
});

test("power-ups push unguarded opponents away on contact",()=>{
  for(const [name,push] of [["Brawler",30],["Vanguard",42],["Blade",76]]){
    const {m,a,b}=duel(name);
    a.charge=100;
    input(m,a,{buttons:ULTIMATE});
    for(let n=0;n<10 && b.health===100;n++) m.step();
    assert.ok(Math.abs(b.forceZ-push*.32)<1e-6,name);
  }
});
