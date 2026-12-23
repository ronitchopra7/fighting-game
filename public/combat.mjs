import { MovementConfig as motion, resetMovement, advanceMovement, beginDash, move, movementState, gradeHeight } from "./movement.mjs";
export const TICK = motion.tick;
export const DASH = 1, JUMP = 2, FIRST = 4, SECOND = 8, THIRD = 16, FOURTH = 32, ULTIMATE = 64, SLIDE = 128;
export const riseStart=.75;
export const duration=15, intro=.8, bodyScale=.9;
const chainWindow=.04, finisherStun=.15, bufferTime=.2, slots=[FIRST,SECOND,THIRD,FOURTH], unit=.32, radius=motion.radius;
const moveSpec=(name,cooldown,damage,blockBreak,startup,active,endLag,kind,range,width,push,lift,ragdoll,stun)=>
  ({name,cooldown,damage,blockBreak,startup,active,endLag,kind,range,width,push,lift,ragdoll,stun});
export const frontPunch=moveSpec("Dash Punch",motion.dashRecharge,4,false,motion.dashDuration,.05,.14,"dashPunch",6,5,5,0,0,.44);
export const hitsPerMove=m=>({flurry:5,snare:5,spin:2})[m.kind]||1;
export const CooldownConfig={
  BASE_COOLDOWN:5.5, DAMAGE_MULTIPLIER:.35, MIN_COOLDOWN:7, MAX_COOLDOWN:14,
  ROUND_STEP:.5, LONG_RANGE:45,
  GUARD_BREAK:1.5, GRAB_COUNTER_ARMOR:2, CONTROL:1, RANGED:.5, MOBILITY:.5,
  // Count each category once. Control includes launchers and sustained holds.
  armored:["grab","counter","charge"],
  control:["upper","slam","flurry","spin","quake","charge","snare","repel"],
  ranged:["wave","bolt","beam"],
  mobility:["meteor","blink","pierce","charge"]
};
export function standardCooldown(m){
  const c=CooldownConfig;
  const totalDamage=m.damage*hitsPerMove(m);
  let seconds=c.BASE_COOLDOWN+totalDamage*c.DAMAGE_MULTIPLIER;
  if(m.blockBreak) seconds+=c.GUARD_BREAK;
  if(c.armored.includes(m.kind)) seconds+=c.GRAB_COUNTER_ARMOR;
  if(c.control.includes(m.kind)) seconds+=c.CONTROL;
  if(c.ranged.includes(m.kind) && m.range>c.LONG_RANGE) seconds+=c.RANGED;
  if(c.mobility.includes(m.kind)) seconds+=c.MOBILITY;
  const bounded=Math.max(c.MIN_COOLDOWN,Math.min(c.MAX_COOLDOWN,seconds));
  return Math.round(bounded/c.ROUND_STEP)*c.ROUND_STEP;
}
function ability(name,...args){
  const move=moveSpec(name,0,...args);
  move.cooldown=standardCooldown(move);
  return move;
}
export function damagePerHit(m,empowered=false) {
  if (!empowered || m.cooldown===0) return m.damage;
  if (m.kind==="m1") return 5;
  if (m.kind==="flurry") return 5;
  const hits=hitsPerMove(m);
  return Math.min(40,Math.max(20,Math.round(m.damage*hits*1.5)))/hits;
}
export function damageLabel(m,empowered=false) {
  return damagePerHit(m,empowered)*hitsPerMove(m)+" DMG";
}
// Startup, active, recovery, and step length in studs. Shared by client prediction and Match.
const swingData={
  Brawler:[[.095,.09,.12,.94],[.105,.09,.115,1],[.13,.10,.13,1.15],[.17,.095,.43,1.32]],
  Blade:[[.10,.10,.11,.88],[.11,.10,.11,.96],[.13,.11,.12,1.14],[.18,.12,.395,1.45]],
  Vanguard:[[.12,.10,.13,.90],[.13,.10,.13,1],[.155,.11,.14,1.22],[.205,.12,.40,1.38]],
  Arcanist:[[.09,.09,.12,.82],[.10,.09,.12,.91],[.12,.105,.135,1.1],[.16,.115,.42,1.24]]
};
export function m1Spec(fighter,index){
  const [startup,active,endLag,step]=swingData[fighter][index];
  const last=index===3;
  const m=moveSpec("Strike",0,fighters[fighter].m1Damage[index],false,startup,active,endLag,
    "m1",fighter==="Blade"?6.85:6,fighter==="Blade"?6.2:5.5,
    last?(fighter==="Arcanist"?69:63):5,last?15:0,last?1.05:0,.52);
  return {...m,step,hitstop:last?.07:.04};
}
const m1Chains={3:[4,4,4],4:[3,3,4,4]};
const kit=(name,role,quote,color,health,walkSpeed,chainLength,moves,ultimate)=>({
  name,role,quote,color,health,walkSpeed,speed:walkSpeed*unit,m1Damage:m1Chains[chainLength],moves,ultimate,form:ultimate.name,
  buffDuration:name==="Vanguard"?12:15
});
// Distances in studs from Roblox/ReplicatedStorage/Combat/CharacterConfigs.luau.
export const fighters={
  Brawler:kit("Brawler","Rushdown","Close the gap. Keep them on the ropes.",0xff873e,100,17,4,[
    ability("Meteor Dash",13,true,.12,.24,.32,"meteor",6,6,75,14,1.2,.4),
    ability("Rising Uppercut",12,false,.14,.08,.08,"upper",7,6,4,55,.8,.4),
    ability("Ground Slam",17,true,.27,.12,.42,"slam",14,0,24,44,.7,.4),
    ability("Flurry Barrage",2,false,.11,.58,.14,"flurry",8,6,28,9,.65,.28)
  ],moveSpec("Titan Surge",0,24,false,0,.28,.18,"titan",9,0,30,9,0,.28)),
  Blade:kit("Blade","Speedster","Step behind their guard and cut through the crowd.",0xff3f69,95,19,4,[
    ability("Crescent Wave",12,false,.14,.5,.18,"wave",50,7,9,0,0,.38),
    ability("Phantom Step",12,false,.09,.1,.12,"blink",35,6,4,0,0,.52),
    ability("Severing Lunge",16,true,.16,.27,.32,"pierce",8,5,60,12,1,.35),
    ability("Tempest Spin",6,false,.14,.38,.13,"spin",12,0,28,7,.75,.54)
  ],moveSpec("Crimson Tempo",0,35,false,.05,.08,.38,"tempo",25,0,76,15,1,.6)),
  Vanguard:kit("Vanguard","Grappler","Catch their strike. Turn it into a throw.",0xffcd5b,125,14,4,[
    ability("Iron Grip",13,true,.17,.4,.2,"grab",7,6,44,18,1.5,.45),
    ability("Earthshatter",13,true,.28,.09,.09,"quake",28,9,5,48,.9,.5),
    ability("Unstoppable Charge",11,false,.16,.62,.18,"charge",7,7,39,16,1,.45),
    ability("Tectonic Counter",17,false,0,1.2,.34,"counter",8,0,12,-65,1.4,.55)
  ],moveSpec("Colossus Stance",0,28,false,0,.22,.3,"colossus",12,0,42,16,0,.28)),
  Arcanist:kit("Arcanist","Zoner","Trap the crowd, then fire down the line.",0x758aff,90,16,4,[
    ability("Arcane Bolt",10,false,.16,.52,.1,"bolt",65,2,4,0,0,.72),
    ability("Gravity Snare",2,false,.2,.1,.22,"snare",12,0,0,0,0,.51),
    ability("Pulse Repel",9,false,0,.12,.25,"repel",11,0,88,20,.9,.4),
    ability("Astral Beam",17,true,.5,.12,.38,"beam",75,5,38,8,0,.5)
  ],moveSpec("Supernova Domain",0,38,true,.8,.15,.5,"nova",30,0,76,55,1.2,.6)),
};
// Practice changes decision timing and tactics only. Every action still goes through controls().
// A launched fighter can still be juggled. On landing only ground-reaching effects connect.
const groundEffects=new Set(["slam","spin","quake","snare","repel","nova","titan","colossus"]);
function canReachDowned(target,t,kind,blast=false){
  return !target.grounded || t>=target.fallEnd || groundEffects.has(kind) || (kind==="bolt" && blast);
}
const brawl={spawnGrace:3,recovery:1.1,reaction:.5,attackGap:1.25};
const sparring={
  Easy:   {pace:.51,delay:.48,hits:1,rest:1.8,guard:0},
  Normal: {pace:.74,delay:.24,hits:2,rest:1.05,guard:3},
  Hard:   {pace:.92,delay:.14,hits:3,rest:.68,guard:2,skills:true},
  Expert: {pace:1,delay:.075,hits:4,rest:.42,guard:1,skills:true,evasive:true}
};
const neutral = { x: 0, z: 0, yaw: 0, buttons: 0, attack: false, block: false };
export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const length = (x, z) => Math.hypot(x, z);

export function occlusion(map, from, to, padding = 0, walls = false) {
  let nearest = 1;
  const midX=(from[0]+to[0])/2,midZ=(from[2]+to[2])/2;
  const halfX=Math.abs(from[0]-to[0])/2+padding,halfZ=Math.abs(from[2]-to[2])/2+padding;
  for (const o of map.obstacles) {
    if(Math.abs(o.x-midX)>halfX+o.width/2 || Math.abs(o.z-midZ)>halfZ+o.depth/2) continue;
    let start = 0, end = 1;
    const lows = [o.x-o.width/2-padding, -padding, o.z-o.depth/2-padding];
    const highs = [o.x+o.width/2+padding, o.height+padding, o.z+o.depth/2+padding];
    for (let axis = 0; axis < 3 && start <= end; axis++) {
      const delta = to[axis] - from[axis];
      if (Math.abs(delta) < 1e-7) {
        if (from[axis] < lows[axis] || from[axis] > highs[axis]) end = -1;
        continue;
      }
      const a = (lows[axis] - from[axis]) / delta;
      const b = (highs[axis] - from[axis]) / delta;
      start = Math.max(start, Math.min(a,b));
      end = Math.min(end, Math.max(a,b));
    }
    if(o.grade && start<=end){
      // Clip the camera/visibility ray to the actual slope, including its open low end.
      const a=from[1]-gradeHeight(o,from[0],from[2])-padding;
      const b=to[1]-gradeHeight(o,to[0],to[2])-padding;
      if(a>0 && b>0) continue;
      if(a>0) start=Math.max(start,a/(a-b));
      if(b>0) end=Math.min(end,a/(a-b));
    }
    if (start <= end) nearest = Math.min(nearest,start);
  }
  if (walls) {
    const edge = map.limit + .07 - padding;
    for (const axis of [0,2]) {
      if (Math.abs(to[axis]) > edge) {
        const t = (Math.sign(to[axis])*edge - from[axis])/(to[axis]-from[axis]);
        nearest = Math.min(nearest,clamp(t,0,1));
      }
    }
  }
  return nearest;
}

export class Match {
  constructor(map) {
    this.map = map;
    this.players = new Map();
    this.time = 0;
    this.events = [];
    this.zones=[];
    this.eventId = 0;
  }

  add(id,name,fighter,bot = false) {
    const p = { id, name, fighter, bot, kills: 0, deaths: 0, spawn: 0 };
    this.players.set(id,p);
    this.respawn(p);
    return p;
  }

  releaseInput(p){
    p.input={...neutral,yaw:p.yaw};
    p.inputAt=this.time;
    p.queued=p.queueUntil=p.attackUntil=p.jumpUntil=0;
    p.blocking=false;
    p.styleRequest=null;
  }

  detach(p){
    this.cancel(p);
    p.hitBy=null;
    for(const other of this.players.values()){
      if(other.hitBy===p) other.hitBy=null;
      if(other.airTarget===p.id) other.airTarget=null;
      const cast=other.cast;
      if(!cast) continue;
      cast.held.delete(p);
      if(cast.target===p){cast.target=null;cast.done=true;}
      if(Array.isArray(cast.aligned)) cast.aligned=cast.aligned.filter(target=>target!==p);
    }
  }

  remove(id){
    const p=this.players.get(id);
    if(!p) return;
    this.detach(p);
    this.players.delete(id);
    this.zones=this.zones.filter(zone=>zone.p!==p);
  }

  respawn(p) {
    this.detach(p);
    let best = -Infinity, spot, slot = 0;
    for (const [i, point] of this.map.spawns.entries()) {
      let nearest = 100;
      for (const other of this.players.values()) {
        if (other !== p && other.health > 0) nearest = Math.min(nearest,length(other.x-point[0],other.z-point[1]));
      }
      if(!Number.isFinite(nearest)) nearest=0;
      const score = Math.min(nearest,25)-(i === p.slot ? .75 : 0);
      if (score > best) { best = score; spot = point; slot = i; }
    }
    const [x,z] = spot;
    resetMovement(p);
    p.focus=null;
    p.protectedUntil=this.brawl && !p.bot?this.time+brawl.spawnGrace:0;
    Object.assign(p, { x, y: 0, z, slot, yaw: Math.atan2(-x,-z), vy: 0, grounded: true,
      health:fighters[p.fighter].health,charge:0,stun:0,fallAt:-10,fallEnd:0,invulnerable:this.time+1.2,
      respawnAt:0,action:0,cast:null,track:0,blocking:false,parryUntil:0,guardAt:-1,
      dashAt:0,evadeAt:0,dashKind:"",cooldown:[0,0,0,0],cooldownDuration:[0,0,0,0],poweredUntil:0,slowedUntil:0,
      recoverUntil:0,airTarget:null,airUntil:0,m1Lock:0,combos:0,comboUntil:0,queued:0,queueUntil:0,attackUntil:0,hitAtTime:-10,stopUntil:0,freeze:0,
      hitBy:null,forceX:0,forceZ:0,runX:0,runZ:0,impact:0,lean:0,twist:0,walking:false,
      input:{...neutral,yaw:Math.atan2(-x,-z)},inputAt:this.time,sequence:-1,consumedStrike:-1,
      spawn:p.spawn+1,state:"Idle",nextPunch:this.time+1,sparTurn:0,guardUntil:0,observed:-1,swapAt:0,styleRequest:null
    });
  }

  input(id,input) {
    const p = this.players.get(id);
    if (!p || !Number.isSafeInteger(input.sequence) || input.sequence <= p.sequence) return;
    p.sequence = input.sequence;
    if(input.release){this.releaseInput(p);return;}
    p.inputAt = this.time;
    const number = (value, bound) => typeof value === "number" && Number.isFinite(value)
      ? clamp(value,-bound,bound) : 0;
    if (input.style && Object.hasOwn(fighters,input.style)) p.styleRequest=input.style;
    p.input.x = number(input.x,1);
    p.input.z = number(input.z,1);
    p.input.yaw = number(input.yaw,Math.PI);
    p.input.jumpHeld = input.jumpHeld === true;
    if (input.attack===true && !p.input.attack) p.attackUntil=this.time+bufferTime;
    p.input.attack = input.attack === true;
    p.input.block = input.block === true;
    p.input.buttons |= Number.isInteger(input.buttons) ? input.buttons & 255 : 0;

  }

  populate(count) {
    this.brawl=true;
    for(const p of this.players.values()) if(!p.bot) p.protectedUntil=this.time+brawl.spawnGrace;
    const roster=Object.keys(fighters);
    for (let n=0;n<count;n++) {
      const key=roster[n%roster.length];
      const bot=this.add("cpu"+n,fighters[key].name+" "+(n+1),key,true);
      bot.cpu=n;
      const angle=n*2.39996, radius=8+2.5*(n%5);
      bot.x=Math.sin(angle)*radius;
      bot.z=Math.cos(angle)*radius;
      bot.yaw=angle+Math.PI;
    }
  }

  // Keep unrelated splash damage and lingering zones out of the player's recovery.
  canEngage(p,b) {
    return p.cpu===undefined || b.bot ||
      (p.focus===b.id && this.time>=b.protectedUntil && this.time>=p.reactAt);
  }

  brawlInput(p) {
    let target=this.players.get(p.focus);
    if (!target?.health || (!p.cast && this.time>=p.scanAt)) {
      let best=Infinity;
      for (const other of this.players.values()) {
        if (other===p || other.health<=0) continue;
        if (!other.bot && (other.protectedUntil>this.time ||
            [...this.players.values()].some(b=>b!==p && b.bot && b.health && b.focus===other.id))) continue;
        const score=Math.hypot(other.x-p.x,other.z-p.z)*(other===target ? .77 : 1)
          + (other.invulnerable>this.time ? 3 : 0);
        if (score<best) { best=score; target=other; }
      }
      if (!isFinite(best)) {p.focus=null;return neutral;}
      if(p.focus!==target.id && !target.bot){
        p.reactAt=this.time+brawl.reaction;
        p.queued=p.attackUntil=0;
      }
      p.focus=target.id;
      p.scanAt=this.time+.32+.04*(p.cpu%6);
      p.obstacle=occlusion(this.map,[p.x,1,p.z],[target.x,1,target.z],.4)<1;
    }
    const dx=target.x-p.x,dz=target.z-p.z,d=Math.hypot(dx,dz);
    const side=p.cpu%2 ? 1 : -1;
    if(!target.bot && (!this.canEngage(p,target) || this.time<p.nextPunch)){
      p.queued=p.attackUntil=0;
      return {...neutral,yaw:Math.atan2(dx,dz),x:side*.36,z:d<2.7?-.52:0};
    }
    const cycle=(this.time+p.cpu*.73)%4;
    const block=d<2.6 && target.action>=2 && cycle<.8 && !p.action;
    let buttons=0;
    if (!block && !p.action && p.stun<=this.time) {
      if (d>4 && d<7 && p.dashAt<=this.time && !p.obstacle) buttons=DASH;
      const slot=(Math.floor(this.time/4)+p.cpu)%4;
      if (d<(p.fighter==="Arcanist"?12:3.6) && cycle>3 && p.cooldown[slot]<=this.time) buttons=slots[slot];
    }
    if (p.charge>=100 && (target.bot || d<2.8)) buttons|=ULTIMATE;
    if (p.stun>this.time && p.evadeAt<=this.time && cycle>2) buttons=DASH;
    return {...neutral,yaw:Math.atan2(dx,dz),buttons,block,
      attack:!block && d<2.12 && cycle>.42, jumpHeld:p.combos===fighters[p.fighter].m1Damage.length-1 && p.cpu%3===0,
      x:p.obstacle ? side : d<3 && cycle<1 ? side*.65 : 0,
      z:d>1.55 ? .93 : d<1 ? -.38 : 0};
  }

  botInput(p) {
    if (p.cpu!==undefined) return this.brawlInput(p);
    const enemy = [...this.players.values()].find(other => other !== p && other.health > 0);
    if (!enemy) return { ...neutral, yaw:p.yaw };
    const dx = enemy.x-p.x, dz = enemy.z-p.z, distance = length(dx,dz);
    const yaw = Math.atan2(dx,dz);
    const ai=sparring[p.difficulty]??sparring.Easy;
    const t=this.time,side=Math.sin(t*2.6)>0?1:-1;
    const input={...neutral,yaw};
    if(p.action) return input;
    if(t<Math.max(p.stun,p.fallEnd)){
      if(ai.evasive && t>=p.evadeAt && t>=p.m1Lock && t-p.hitAtTime>=ai.delay){
        input.buttons=DASH;input.x=side;
      }
      return input;
    }
    if(this.clear(p,enemy,.35)<1) return {...input,x:side*.82,z:.28};
    const cast=enemy.cast;
    if(ai.guard && cast && enemy.action>=2 && enemy.track!==p.observed && t>=cast.start+ai.delay){
      p.observed=enemy.track;
      if(distance<3 && t<cast.close && enemy.track%ai.guard===0){
        if(cast.m.blockBreak && ai.evasive && t>=p.dashAt) return {...input,x:side,buttons:DASH};
        if(!cast.m.blockBreak) p.guardUntil=t+.25;
      }
    }
    if(t<p.guardUntil) return {...input,block:true};
    if(t<p.nextPunch) return {...input,x:side*.3*ai.pace,z:distance>1.85?ai.pace:0};
    if(ai.skills && distance>3.5 && distance<6 && t>=p.dashAt) return {...input,buttons:DASH,z:1};
    if(distance>1.85) return {...input,z:ai.pace,x:side*(ai.pace-.5)*.34};
    if(ai.evasive && p.charge>=100 && t>=p.poweredUntil) return {...input,buttons:ULTIMATE};
    const chain=t<p.comboUntil?p.combos:0;
    if(ai.skills && chain===3){
      const order={Brawler:[3,1,0,2],Blade:[1,3,2,0],Vanguard:[0,1,2],Arcanist:[0,3,2,1]}[p.fighter];
      const slot=order.find(n=>p.cooldown[n]<=t);
      if(slot!==undefined){
        p.sparTurn=0;
        p.nextPunch=t+ai.rest;
        return {...input,buttons:slots[slot]};
      }
    }
    p.sparTurn++;
    p.nextPunch=t+(ai.skills ? (chain===3?ai.rest:ai.delay) : (p.sparTurn%ai.hits===0?ai.rest:ai.delay));
    return {...input,attack:true};
  }

  state(p) {
    if (!p.health) return "Dead";
    if (p.fallEnd>this.time) return "Ragdolled";
    if (p.stun>this.time) return "Stunned";
    return p.action===10?"UsingUltimate":p.action===1?"Dashing":p.cast?"Attacking":p.blocking?"Blocking":"Idle";
  }

  emit(type,p,extra={}) {
    const c=p.cast;
    this.events.push({id:++this.eventId,type,time:this.time,who:p.id,x:p.x,y:p.y,z:p.z,
      yaw:p.yaw,action:p.action,fighter:p.fighter,move:c?.m.name||"",kind:c?.m.kind||"",...extra});
  }

  cancel(p) {
    if (p.cast) for (const b of p.cast.held) if (b.hitBy===p) b.hitBy=null;
    p.cast=null;
    p.action=0;
  }

  start(p,action,m) {
    const t=this.time;
    // Lock the damage at cast time, even when the buff expires mid-combo.
    if (p.poweredUntil>t && m.damage) m={...m,damage:damagePerHit(m,true)};
    p.launch="";p.launchAt=-10;
    if(p.cpu!==undefined && this.players.get(p.focus)?.bot===false)
      p.nextPunch=t+brawl.attackGap;
    p.action=action;
    p.track++;
    p.cast={m,start:t,open:t+m.startup,close:t+m.startup+m.active,end:t+m.startup+m.active+m.endLag,
      origin:{x:p.x,y:p.y,z:p.z,yaw:p.yaw},seen:new Set(),held:new Set(),count:0,
      scale:p.fighter==="Vanguard" && p.poweredUntil>t?1.3:1};
    if(action===10){
      const grace=m.kind==="nova"?.2:0;
      p.invulnerable=Math.max(p.invulnerable,p.cast.end+grace);
    }
    if (m.kind==="m1") this.emit("m1Start",p,{life:m.startup});
    if (action>=6) p.combos=p.comboUntil=0;
    if (m.kind==="slam") {p.vy=p.grounded?4.3:-6;p.grounded=false;}
    if (action>=6) this.emit(action===10?"ultimate":"windup",p,{life:m.startup,r:m.range*unit});
  }

  interrupt(p,stun,fall=0,light=false) {
    this.cancel(p);
    p.blocking=false;
    p.hitBy=p.airTarget=p.vault=null;
    p.wallRunning=false;
    p.rollEnd=p.cutLeft=p.slideEnd=p.wallSide=p.wallBlend=p.carryUntil=p.jumpUntil=p.wallAt=0;
    p.launch="";p.launchAt=-10;
    p.jumpCut=p.walking=false;
    p.vx=p.vz=0;
    p.recoverUntil=0;
    p.m1Lock=light?this.time+stun:0;
    p.comboUntil=p.combos=p.queued=p.attackUntil=0;
    p.stun=Math.max(p.stun,this.time+stun);
    if (fall>0) {
      p.fallAt=this.time;
      p.fallEnd=Math.max(p.fallEnd,this.time+fall);
    }
    if(this.brawl && !p.bot) p.protectedUntil=Math.max(p.protectedUntil,Math.max(p.stun,p.fallEnd)+brawl.recovery);
  }

  controls(p,i) {
    const t=this.time;
    if (p.cast && t+1e-9>=p.cast.end) {
      // Only a completed final swing pays recovery. This is not an incoming hit
      // and must not grant brawl protection or spend an evasive dash.
      if(p.action===5 && p.cast.m.kind==="m1"){
        p.stun=p.m1Lock=p.recoverUntil=t+finisherStun;
        p.combos=p.comboUntil=0;
      }
      this.cancel(p);
    }
    const locked=p.fallEnd>t||p.stun>t;
    if (!p.cast && !locked) p.yaw=i.yaw;
    if (p.styleRequest) {
      const key=p.styleRequest;
      p.styleRequest=null;
      if (!locked && !p.cast && !p.blocking && key!==p.fighter && t>=p.swapAt && p.poweredUntil<=t &&
          !this.zones.some(z=>z.p===p)) {
        p.health=fighters[key].health*p.health/fighters[p.fighter].health;
        p.fighter=key;
        p.vault=p.airTarget=null;
        p.wallRunning=false;
        p.rollEnd=p.slideEnd=p.wallSide=p.wallBlend=p.carryUntil=0;
        p.swapAt=t+2;
        p.charge=p.combos=p.comboUntil=p.queued=p.attackUntil=0;
        this.emit("switch",p);
      } else this.emit("denied",p);
    }
    if (i.buttons&JUMP) p.jumpUntil=(p.bot?t:p.inputAt)+motion.jumpBufferTime;
    i.slide=!!(i.buttons&SLIDE);
    i.buttons&=~(SLIDE|JUMP);
    if (i.buttons) {
      p.queued=i.buttons;
      p.queueUntil=(p.bot?t:p.inputAt)+bufferTime;
      p.direction=[i.x,i.z];
    }
    if (t>p.queueUntil+1e-8) p.queued=0;
    const stats=fighters[p.fighter],buttons=p.queued;
    const slot=slots.findIndex(bit=>buttons&bit);
    const wantsStrike=(i.attack && (p.bot || p.sequence!==p.consumedStrike)) || p.attackUntil>=t-1e-8;
    if (p.cast) {
      const c=p.cast;
      if (c.m.kind!=="m1" || t<c.close || locked || i.block) return;
      const chain=p.action!==5 && !buttons && wantsStrike && c.end-t<=chainWindow;
      const skill=p.combos>=3 && c.end-t<=.15 && slot>=0 && p.cooldown[slot]<=t &&
        !(buttons&(DASH|ULTIMATE));
      if(!chain && !skill) return;
      this.cancel(p);
      p.yaw=i.yaw;
    }
    if (locked && t<p.m1Lock) return;
    if (locked && !(p.queued&DASH)) return;
    if (locked && p.evadeAt>t) return;
    if (!locked && i.block) {
      if (!p.blocking) {
        p.parryUntil=t-p.guardAt>=.45?t+.15:0;
        p.guardAt=t;
      }
      p.blocking=true;
      return;
    }
    p.blocking=false;
    const air=this.airLink(p);
    const jumping=air && !p.airJumped && (p.jumpUntil>=t || i.jumpHeld);
    if (!locked && air && (jumping || i.attack || p.attackUntil>=t-1e-8)) {
      if (jumping) {p.airJumped=true;p.jumpUntil=0;}
      p.vy=clamp((air.y-p.y)*5+air.vy*.35,3,13);
      p.grounded=false;
      p.yaw=Math.atan2(air.x-p.x,air.z-p.z);
    }
    if (buttons&DASH) {
      if ((locked?p.evadeAt:p.dashAt)>t) return;
      if (locked) {
        p.fallEnd=p.stun=p.m1Lock=0;
        p.hitBy=null;
        p.forceX=p.forceZ=0;
        p.evadeAt=t+20;
        p.invulnerable=t+.3;
      }
      p.yaw=i.yaw;
      beginDash(p,t,...p.direction,locked);
      this.start(p,1,!locked && p.dashKind==="front"?frontPunch:
        {kind:"dash",startup:0,active:motion.dashDuration,endLag:motion.dashRecovery});
      this.emit("dash",p,{life:motion.dashDuration,escape:locked,direction:Math.atan2(p.dashX,p.dashZ)});
    } else if (buttons&ULTIMATE && p.charge>=100 && p.poweredUntil<=t) {
      p.charge=0;
      this.start(p,10,stats.ultimate);
    } else if (slot>=0 && p.cooldown[slot]<=t) {
      const spec=stats.moves[slot];
      const m=spec.kind==="beam" && p.combos && p.comboUntil-t>.5 ? {...spec,startup:.26}:spec;
      p.cooldown[slot]=t+m.cooldown;
      // A fighter switch preserves the original timer for this slot.
      p.cooldownDuration[slot]=m.cooldown;
      this.start(p,6+slot,m);
    } else if (wantsStrike) {
      p.consumedStrike=p.sequence;
      p.combos=t>p.comboUntil?1:p.combos%stats.m1Damage.length+1;
      p.comboUntil=t+1;
      const last=p.combos===stats.m1Damage.length;
      this.start(p,last?5:p.combos+1,m1Spec(p.fighter,p.combos-1));
      p.attackUntil=0;
    } else return;
    p.queued=0;
  }

  airLink(p) {
    const b=this.players.get(p.airTarget);
    return b && b.health && this.time<p.airUntil && b.invulnerable<=this.time &&
      Math.max(b.stun,b.fallEnd)>this.time && length(b.x-p.x,b.z-p.z)<8*unit &&
      Math.abs(b.y-p.y)<4 && this.clear(p,b)===1 ? b:null;
  }

  advance(p,dt) {
    // Avoid an extra locked frame when a deadline falls exactly on a tick.
    for(const key of ["stun","fallEnd","m1Lock","recoverUntil","freeze","evadeAt"]){
      if(p[key]>this.time && p[key]-this.time<1e-9) p[key]=this.time;
    }
    for(let slot=0;slot<slots.length;slot++){
      if(p.cooldown[slot]-this.time<1e-9) p.cooldown[slot]=0;
    }
    if (!p.health) {
      if (this.time>=p.respawnAt) this.respawn(p);
      return;
    }
    // Retain buffered inputs and integrate only the unfrozen fraction of the last tick.
    if(p.stopUntil>this.time-dt){
      dt=this.time-p.stopUntil;
      if(dt<=1e-9) return;
    }
    const i=p.bot?this.botInput(p):this.time-p.inputAt<.34?{...p.input}:{...neutral,yaw:p.yaw};
    p.input.buttons=0;
    this.controls(p,i);
    const c=p.cast, t=this.time;
    const locked=t<p.stun || t<p.fallEnd || t<p.freeze;
    const speed=(p.fighter==="Brawler" && p.poweredUntil>t?22*unit:fighters[p.fighter].speed)
      *(p.blocking?.38:1)*(t<p.slowedUntil?.42:1);
    let drive=0;
    if(c?.m.kind==="m1"){
      const progress=clamp((t-c.start)/c.m.startup,0,1);
      const end=clamp(progress+dt/c.m.startup,0,1);
      const ease=u=>u*u*(3-2*u);
      drive=c.m.step*(ease(end)-ease(progress))/dt;
    }
    else if(c && t>=c.open && t<c.close) drive=({meteor:72,pierce:94,charge:52})[c.m.kind]||0;
    advanceMovement(this,p,i,dt,speed,Math.sin(p.yaw)*drive*unit,Math.cos(p.yaw)*drive*unit,locked);
  }

  clear(a,b,pad=0) {
    return occlusion(this.map,[a.x,a.y+.85,a.z],[b.x,b.y+.85,b.z],pad,true);
  }

  targets(p,a,range,width=0,cone=false,kind=p.cast?.m.kind,blast=false) {
    if (this.debug && !p.bot) this.emit("debug",p,{x:a.x,y:a.y,z:a.z,yaw:a.yaw,r:range,width,cone});
    const list=[],sin=Math.sin(a.yaw),cos=Math.cos(a.yaw);
    for (const b of this.players.values()) {
      if (p===b || !b.health || b.invulnerable>this.time || !this.canEngage(p,b)) continue;
      if(!canReachDowned(b,this.time,kind,blast)) continue;
      const crouch=(this.time<b.slideEnd || this.time<b.rollEnd)?.85*(1-motion.slideHeight):0;
      const dx=b.x-a.x,dz=b.z-a.z,dy=b.y-a.y-crouch,along=dx*sin+dz*cos;
      if (width) {
        if (Math.abs(dy)>(p.cast?.m.kind==="m1" && b===this.airLink(p)?4:1.8-crouch) || along<-.1 || along>range+radius || Math.abs(dx*cos-dz*sin)>width/2+radius) continue;
      } else if (Math.hypot(dx,dy,dz)>range || (cone && along<length(dx,dz)*.5)) continue;
      if (this.clear(a,b)===1) list.push(b);
    }
    return list.sort((b,c)=>length(b.x-a.x,b.z-a.z)-length(c.x-a.x,c.z-a.z));
  }

  hitstop(p,duration){
    const until=this.time+duration;
    const extra=until-Math.max(this.time,p.stopUntil);
    if(extra<=0) return;
    p.stopUntil=until;
    if(p.cast){
      for(const key of ["start","open","close","end"]) p.cast[key]+=extra;
    }
  }

  hit(p,b,m,opt={}) {
    const t=this.time;
    if (!b.health || t<b.invulnerable || !p.health) return false;
    if(!canReachDowned(b,t,m.kind,opt.blast)) return false;
    // A confirmed grab still resolves its throw unless the victim escaped.
    const throwing=opt.committed && (m.kind==="grab" || m.kind==="charge");
    if(!throwing && !this.canEngage(p,b)) return false;
    const counter=b.cast;
    if (!opt.committed && !opt.ranged && counter?.m.kind==="counter" && this.canEngage(b,p) && t<counter.close && !counter.used) {
      counter.used=true;counter.close=t;counter.end=t+counter.m.endLag;
      this.emit("parry",b,{attacker:p.id});
      this.hit(b,p,counter.m,{committed:true});
      return false;
    }
    const guard=b.blocking && !opt.committed;
    const blocked=guard && !m.blockBreak;
    if (blocked && t<=b.parryUntil) {
      b.parryUntil=0;
      if(t>=p.invulnerable) this.interrupt(p,.48);
      this.emit("parry",b,{attacker:p.id});
      return false;
    }
    const armored=!guard && ((b.cast?.m.kind==="charge" && t<b.cast.close) ||
      (b.fighter==="Vanguard" && t<b.poweredUntil && m.kind==="m1" && !m.ragdoll));
    const damage=Math.min(b.health,blocked?m.damage*.2:opt.damage??m.damage);
    const dir=opt.origin?Math.atan2(b.x-opt.origin.x,b.z-opt.origin.z):p.yaw;
    if (!blocked && !armored) {
      const stun=guard?1.5:(opt.stun??m.stun), fall=opt.fall??m.ragdoll;
      if (stun || fall) this.interrupt(b,stun,fall,m.kind==="m1" && !fall);
      const push=(opt.push??m.push)*unit, lift=(opt.lift??m.lift)*unit;
      b.forceX=Math.sin(dir)*push;b.forceZ=Math.cos(dir)*push;
      if (lift) {b.vy=lift;b.grounded=false;}
      if (m.kind==="upper" || m.kind==="quake") {
        p.airTarget=b.id;p.airJumped=false;p.airUntil=t+.85;
      } else if (m.kind==="m1" && this.airLink(p)===b) {
        if (m.ragdoll) {
          b.vy=-24;b.forceX*=.12;b.forceZ*=.12;p.airTarget=null;
        } else {
          p.vy=4.6;b.vy=clamp(4.6+(p.y-b.y)*3,2,9);
          p.grounded=b.grounded=false;b.fallEnd=t;p.airUntil=t+.58;
        }
      }
      if (m.kind==="tempo") b.freeze=p.freeze=t+.08;
    }
    if(m.kind==="m1" && !blocked && m.hitstop){
      this.hitstop(p,m.hitstop);
      this.hitstop(b,m.hitstop);
    }
    if (!b.dummy) b.health=Math.max(0,b.health-damage);
    p.charge=Math.min(100,p.charge+damage);b.charge=Math.min(100,b.charge+damage*.65);
    b.hitAtTime=t;b.impact=blocked?.15:Math.min(1,.35+damage*.04);
    b.lean=Math.cos(dir-b.yaw);b.twist=Math.sin(dir-b.yaw);
    const action=m.kind==="counter"?9:p.action;
    this.emit(blocked?"guard":guard?"break":"hit",b,{damage,attacker:p.id,action,direction:dir,
      element:p.fighter,kind:m.kind,move:m.name});
    if (!b.health) {
      this.detach(b);
      this.releaseInput(b);
      resetMovement(b);
      b.stopUntil=b.freeze=b.stun=b.fallEnd=b.m1Lock=b.recoverUntil=0;
      b.walking=false;
      b.deaths++;p.kills++;b.respawnAt=t+2.6;
      this.emit("ko",b,{attacker:p.id});
    }
    return !blocked && !armored;
  }
  travel(a,distance,pad=.05) {
    const dx=Math.sin(a.yaw)*distance,dz=Math.cos(a.yaw)*distance;
    const f=this.clear(a,{x:a.x+dx,y:a.y,z:a.z+dz},pad);
    return {x:a.x+dx*f,y:a.y,z:a.z+dz*f,yaw:a.yaw};
  }

  strike(p) {
    const c=p.cast,t=this.time;
    if (!c || t<p.stopUntil || t<c.open || c.done || c.m.kind==="dash") return;
    const {m,origin}=c,k=m.kind,first=!c.started,last=t>=c.close;
    if(k==="m1" && last){c.done=true;return;}
    const range=m.range*unit*c.scale,width=m.width*unit*c.scale;
    c.started=true;
    if(k==="dashPunch"){
      if(first) this.emit("swing",p,{r:range,life:m.active});
      const target=this.targets(p,p,range,width)[0];
      if(target) this.hit(p,target,m);
      c.done=!!target || last;
      return;
    }
    if (k==="counter") return;
    if (["spin","flurry","charge"].includes(k)) {
      const anchor=this.travel(p,3.4*unit,radius);
      for (const b of c.aligned||[]) {
        if (!canReachDowned(b,t,k) || t>=Math.max(b.stun,b.fallEnd) || b.invulnerable>t || !b.health ||
            length(b.x-p.x,b.z-p.z)>range+.8 || this.clear(b,anchor,radius)<1) continue;
        move(this.map,b,(anchor.x-b.x)*.28,(anchor.z-b.z)*.28);
      }
    }
    if (first) {
      if (k==="titan" || k==="colossus") {
        p.poweredUntil=t+fighters[p.fighter].buffDuration;
        p.health=Math.min(fighters[p.fighter].health,p.health+(k==="titan"?25:30));
      }
      if (k==="blink") {
        const b=this.targets(p,p,range)[0];
        if (!b) {c.done=true;return;}
        const dest=this.travel(b,-3*unit,radius);
        if (this.clear(p,dest,radius)===1) {
          p.x=dest.x;p.z=dest.z;p.yaw=b.yaw;
        }
      }
      if (k==="snare") {
        const pos=this.travel(p,8*unit,radius);
        this.zones.push({p,pos,next:t,count:0,m,spawn:p.spawn});
        this.emit("swing",p,{...pos,r:range,life:3});
        c.done=true;return;
      }
      const end=this.travel(p,range);
      this.emit("swing",p,{r:range,width,life:m.active,tx:end.x,tz:end.z,...(k==="nova"?origin:{})});
    }

    if (k==="bolt" || k==="wave") {
      const from=c.point??origin;
      const to=this.travel(origin,range*clamp((t-c.open)/m.active,0,1));
      const b=this.targets(p,from,length(to.x-from.x,to.z-from.z),width)[0];
      if (b || last || length(to.x-origin.x,to.z-origin.z)+.001<range*(t-c.open)/m.active) {
        const center=b||to;
        this.emit("burst",p,{x:center.x,y:center.y,z:center.z,r:k==="bolt"?6*unit:1});
        for (const enemy of k==="bolt"?this.targets(p,center,6*unit,0,false,k,true):b?[b]:[]) {
          if (p.cast!==c) break;
          this.hit(p,enemy,m,{ranged:true,blast:k==="bolt",origin:k==="bolt"?center:null});
        }
        if(k==="bolt" && b && p.cast===c) c.end=t+m.endLag;
        c.done=true;
      }
      c.point=to;
      return;
    }
    if (k==="flurry") {
      while(!c.done && c.count<5 && t>=c.open+c.count*.13) {
        const b=c.target||this.targets(p,p,range,width)[0];
        if (!b || !this.players.has(b.id) || length(p.x-b.x,p.z-b.z)>10*unit || this.clear(p,b)<1) {c.done=true;return;}
        c.target=b;c.aligned=[b];
        c.count++;
        this.emit("swing",p,{beat:c.count});
        if (!this.hit(p,b,m,c.count===5?{}:{push:0,lift:0,fall:0})) {c.done=true;return;}
      }
      c.done=c.count===5;return;
    }
    if (k==="spin" && !first && !last) return;
    if (k==="spin" && last) c.seen.clear();
    const radial=["slam","spin","repel","nova","colossus","titan"].includes(k);
    const center=k==="nova"?origin:p;
    const list=k==="grab" && !first?[]:this.targets(p,center,k==="blink"?7*unit:range,
      radial || k==="tempo"?0:width,k==="tempo");
    for (const b of list) {
      if (p.cast!==c) return;
      if (c.seen.has(b)) continue;
      c.seen.add(b);
      if (k==="charge" || k==="grab") {
        if (this.hit(p,b,m,{damage:0,push:0,lift:0,fall:0,stun:c.close-t+.08})) {
          c.held.add(b);if(k==="charge") c.aligned=c.held;b.hitBy=p;
          if (k==="grab") break;
        }
      } else if (k==="spin" && !last) {
        if (this.hit(p,b,m,{push:0,fall:0,lift:0})) (c.aligned??=[]).push(b);
      }
      else this.hit(p,b,m,{origin:radial?center:null,ranged:["nova","beam","quake"].includes(k)});
    }
    if (p.cast!==c) return;
    for (const b of c.held) {
      if (b.hitBy!==p || !this.players.has(b.id)) continue;
      const pos=this.travel(p,3*unit,radius);
      if(k==="grab") {b.x=pos.x;b.z=pos.z;}
      b.y=p.y+.1;b.vy=0;
      if (last) {
        b.hitBy=null;this.hit(p,b,m,{committed:true});
        this.emit("burst",p,{r:1.3});
      }
    }
    if (k==="tempo") {
      const pos=this.travel(p,range,radius);
      p.x=pos.x;p.z=pos.z;c.done=true;
    }
    if (last) c.done=true;
  }

  step(dt=TICK) {
    if(!Number.isFinite(dt)) return;
    dt=clamp(dt,0,motion.maxFrame);
    if(!dt) return;
    this.time+=dt;
    // Recover before any spatial queries. Preserve health, meter and active cooldowns.
    for(const p of this.players.values()){
      if(Number.isFinite(p.x+p.y+p.z+p.vx+p.vy+p.vz+p.forceX+p.forceZ+p.yaw) &&
          Math.abs(p.x)<=this.map.limit && Math.abs(p.z)<=this.map.limit &&
          p.y>=this.map.floor-motion.fallResetDepth) continue;
      const {health,charge,cooldown,cooldownDuration,evadeAt,dashTimers,dashAt,respawnAt,poweredUntil,swapAt,sequence,invulnerable,protectedUntil}=p;
      this.respawn(p);
      Object.assign(p,{health,charge,cooldown,cooldownDuration,evadeAt,dashTimers,dashAt,respawnAt,poweredUntil,swapAt,sequence,invulnerable,protectedUntil});
      if(p.home){
        p.x=p.home.x;p.z=p.home.z;p.yaw=p.input.yaw=Math.PI;
        p.invulnerable=0;
      }
    }
    for (const p of this.players.values()) this.advance(p,dt);
    for (const p of this.players.values()) this.strike(p);
    this.zones=this.zones.filter(z=>{
      if (!this.players.has(z.p.id) || !z.p.health || z.spawn!==z.p.spawn) return false;
      if (this.time>=z.next) {
        for (const b of this.targets(z.p,z.pos,z.m.range*unit,0,false,z.m.kind)) {
          if (this.hit(z.p,b,z.m,{origin:z.pos,push:-3,ranged:true})) b.slowedUntil=this.time+.62;
        }
        z.count++;z.next+=.6;
      }
      return z.count<5;
    });
    for(const p of this.players.values()) {
      p.state=this.state(p);
      const next=movementState(p,this.time);
      if(next!==p.moveState) p.moveAt=this.time;
      p.moveState=next;
      if (!p.health || p.hitBy || p.stopUntil>this.time) continue;
      for(const b of this.players.values()) {
        if (b===p || !b.health || b.hitBy || b.stopUntil>this.time || Math.abs(b.y-p.y)>1.4) continue;
        const x=p.x-b.x,z=p.z-b.z,d=length(x,z);
        if (d<radius*2) {
          const force=(radius*2-d)*.29;
          move(this.map,p,d?x/d*force:force,d?z/d*force:0);
        }
      }
    }
    while (this.events.length && this.time-this.events[0].time>1.1) this.events.shift();
  }

  snapshot() {
    const t=this.time,remaining=at=>Math.max(0,at-t);
    return {time:t,events:this.events.slice(),players:[...this.players.values()].map(p=>{
      const c=p.cast,d=c?c.end-c.start:0;
      return {id:p.id,name:p.name,fighter:p.fighter,spawn:p.spawn,health:p.health,kills:p.kills,deaths:p.deaths,
        state:p.state,track:p.track,x:p.x,y:p.y,z:p.z,yaw:p.yaw,vy:p.vy,runX:p.runX,runZ:p.runZ,
        airborne:!p.grounded,walking:p.walking,blocking:p.blocking,bot:p.bot,dummy:!!p.dummy,
        ...(this.brawl?{targetingPlayer:p.cpu!==undefined && this.players.get(p.focus)?.bot===false,
          protectedTime:remaining(p.protectedUntil)}:{}),
        fall:p.fallEnd>t?(t-p.fallAt)/(p.fallEnd-p.fallAt):2,hitAge:t-p.hitAtTime,impact:p.impact,
        lockRemaining:remaining(Math.max(p.stun,p.fallEnd)),m1Lock:remaining(p.m1Lock),recovering:p.recoverUntil>t,
        lean:p.lean,twist:p.twist,stunned:p.stun>t || p.fallEnd>t,slowed:p.slowedUntil>t,invulnerable:p.invulnerable>t,
        respawn:remaining(p.respawnAt),power:remaining(p.poweredUntil),charge:p.charge,
        moveState:p.moveState,moveAt:p.moveAt,launch:p.launch,launchAt:p.launchAt,kickSide:p.kickSide,wallSide:p.wallSide,dashCharges:p.dashTimers.filter(at=>at<=t).length,
        dashTimers:p.dashTimers.map(remaining),dash:remaining(p.dashAt),evade:remaining(p.evadeAt),cooldown:p.cooldown.map(remaining),
        cooldownDuration:p.cooldownDuration.slice(),
        action:p.action,kind:c?.m.kind||"",move:c?.m.name||"",finish:p.action===5?"Power punch":"",
        combo:p.comboUntil>t?p.combos:0,phase:c?clamp((Math.max(t,p.stopUntil)-c.start)/d,0,1):0,
        contact:c?c.m.startup/d:0,strikeDuration:d,barrage:c?(t-c.open)/.13:-1,
        intro:p.action===10?remaining(c.open):0,dashKind:p.dashKind,dashX:p.dashX??0,dashZ:p.dashZ??0,
        frozen:p.freeze>t || p.stopUntil>t};
    })};
  }
}

// Client-only queue. Remote effects follow interpolated poses. Local feedback
// is immediate upon confirmation. Sequence numbers survive full resyncs.
export class CombatStream {
  listeners=new Set();
  pending=[];
  last=0;
  connect(fn) {
    this.listeners.add(fn);
    return ()=>this.listeners.delete(fn);
  }
  reset() { this.last=0; this.pending.length=0; this.listeners.clear(); }
  update(state,clock,owner) {
    for (const e of state.events) {
      if (e.id<=this.last) continue;
      this.last=e.id;
      this.pending.push(e);
    }
    this.pending=this.pending.filter(e=>{
      if (state.time-e.time>.27) return false;
      if (e.time>clock && e.who!==owner && e.attacker!==owner) return true;
      for (const fn of this.listeners) fn(e,e.who===owner || e.attacker===owner?state.time:clock);
      return false;
    });
  }
}

export class ImpactCamera {
  pulses=[];
  push(event,owner) {
    const received=event.who===owner;
    if (!received && event.attacker!==owner) return;
    const weight={ultimate:.094,guard:.024,parry:.056,hit:event.action===10?.13:event.action>=5?.095:.052,break:.1,ko:.12}[event.type];
    if (!weight) return;
    if (this.pulses.length>=5) this.pulses.shift();
    this.pulses.push({age:0,strength:weight*(received ? 1 : .56)*(event.element==="Vanguard" && event.kind==="m1"?1.35:1),
      side:event.action%2 ? 1 : -1,life:weight>.08 ? .24 : .15});
  }
  sample(dt) {
    let x=0,y=0,roll=0;
    this.pulses=this.pulses.filter(p=>{
      p.age+=dt;
      if (p.age>=p.life) return false;
      const a=p.strength*(1-p.age/p.life)**2;
      x+=p.side*a*Math.sin(83*p.age);
      y+=a*Math.sin(109*p.age);
      roll+=p.side*.21*a*Math.sin(52*p.age);
      return true;
    });
    const limit=Math.max(1,Math.hypot(x,y)/.115,Math.abs(roll)/.025);
    return [x/limit,y/limit,roll/limit];
  }
}
