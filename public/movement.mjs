// Seconds and browser world units. runSpeed multiplies each kit's existing speed.
export const MovementConfig={
  tick:1/60, maxFrame:.05, fallResetDepth:6, radius:.36, floorTolerance:.025, stepHeight:.38,
  runSpeed:1.22, m1Speed:.30, acceleration:78, friction:96, airAcceleration:28, airFriction:2.6,
  groundResponse:32, airResponse:14, airCarryDrag:3, jumpCutTime:.067,
  rollDuration:.38, rollSpeed:9, rollImpact:11.5,
  gravity:24, ragdollGravity:51, impulseDrag:7,
  jumpSpeed:9.5, doubleJumpSpeed:12.4, jumpCut:.58, coyoteTime:.12, jumpBufferTime:.15,
  dashCharges:2, dashRecharge:1.8, dashSpeed:23.04, dashDuration:.19, dashRecovery:.06,
  dashJumpWindow:.13, dashCarry:9.4, punchStop:1.16,
  wallReach:.13, wallRunDuration:1.2, wallGravity:3, wallSlideSpeed:2.1,
  wallSpeed:6.9, wallKick:8.8, wallLift:10.5, wallLock:.23, wallBlend:13,
  vaultReach:1.08, vaultDuration:.24, vaultRise:.2, vaultDepth:.63,
  slideSpeed:11.5, slideDuration:.52, slideFriction:15, slideHeight:.55, slideCooldown:.8,
  slideThreshold:.76, slideJumpSpeed:9.8, slideJumpLift:1.06,
  dashFov:6, speedFov:4, wallRoll:.105, landingDip:.17, jumpKick:.11,
  ghostInterval:.045, ghostLife:.19
};
const cfg=MovementConfig;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const smooth=v=>v*v*(3-2*v);
// Keep the fractional remainder for the display frame, never for the next physics step.
export function physicsFrame(remainder,dt,step){
  remainder+=Number.isFinite(dt)?clamp(dt,0,cfg.maxFrame):0;
  while(remainder+1e-10>=cfg.tick){
    step();
    remainder-=cfg.tick;
  }
  return Math.max(0,remainder);
}
export function resetMovement(p){
  Object.assign(p,{vx:0,vz:0,moveState:"Idle",moveAt:0,launch:"",launchAt:-10,kickSide:0,jumpUntil:0,coyoteUntil:0,canDouble:true,
    jumpCut:false,double:false,slideEnd:0,slideAt:0,rollEnd:0,cutLeft:0,vault:null,wallRunning:false,wallTime:0,wallAt:0,wallSide:0,
    dashX:0,dashZ:0,dashOffset:0,wallBlend:0,carryUntil:0,dashAt:0,dashTimers:Array(cfg.dashCharges).fill(0)});
}
export function beginDash(p,t,x,z,evade){
  if(!evade){
    const index=p.dashTimers.indexOf(Math.min(...p.dashTimers));
    p.dashTimers[index]=t+cfg.dashRecharge;
    p.dashAt=Math.min(...p.dashTimers);
  }
  p.dashOffset=Math.round(Math.atan2(-x,x||z?z:1)/(Math.PI/4))*Math.PI/4;
  p.dashKind=x && z?"diagonal":x?"side":z<0?"back":"front";
  p.dashX=Math.sin(p.yaw+p.dashOffset);
  p.dashZ=Math.cos(p.yaw+p.dashOffset);
  p.slideEnd=0;p.vault=null;p.carryUntil=0;
}
export function overlaps(o,x,z,r=cfg.radius){
  return Math.abs(x-o.x)<o.width/2+r && Math.abs(z-o.z)<o.depth/2+r;
}
// A single inclined plane under the stair treads keeps dashes and slides smooth.
export function gradeHeight(o,x,z){
  const axis=o.grade.endsWith("x")?(x-o.x)/o.width:(z-o.z)/o.depth;
  return o.height*(.5+(o.grade.startsWith("-")?-axis:axis));
}
function top(o,x,z){
  return o.grade?clamp(gradeHeight(o,x,z),0,o.height):o.height;
}
function canStep(p,o,x,z){
  return p.y+(o.walk && p.grounded?cfg.stepHeight:cfg.floorTolerance)>=top(o,x,z);
}
// Cache padded local obstacle lists for the static courtyard. Long displacements
// still sweep the full map so a teleport or a throw cannot skip a cell.
const terrainCells=new WeakMap();
function nearby(map,p,travel=0){
  if(!map.environment || travel>4) return map.obstacles;
  let cells=terrainCells.get(map.obstacles);
  if(!cells){cells=new Map();terrainCells.set(map.obstacles,cells);}
  const x=Math.floor(p.x/16),z=Math.floor(p.z/16),key=x*1024+z;
  if(!cells.has(key)){
    cells.set(key,map.obstacles.filter(o=>overlaps(o,x*16+8,z*16+8,13)));
  }
  return cells.get(key);
}
export function move(map,p,dx,dz){
  const local=nearby(map,p,Math.max(Math.abs(dx),Math.abs(dz)));
  const edge=map.limit-cfg.radius;
  // Sweep each axis to the contact face, retaining tangential speed even at dash speed.
  let x=clamp(p.x+dx,-edge,edge),z=clamp(p.z+dz,-edge,edge);
  for(const o of local){
    if(Math.abs(p.z-o.z)>=o.depth/2+cfg.radius || canStep(p,o,x,p.z)) continue;
    const half=o.width/2+cfg.radius;
    if(p.x<=o.x-half && x>o.x-half) x=o.x-half-1e-8;
    if(p.x>=o.x+half && x<o.x+half) x=o.x+half+1e-8;
  }
  for(const o of local){
    if(Math.abs(x-o.x)>=o.width/2+cfg.radius || canStep(p,o,x,z)) continue;
    const half=o.depth/2+cfg.radius;
    if(p.z<=o.z-half && z>o.z-half) z=o.z-half-1e-8;
    if(p.z>=o.z+half && z<o.z+half) z=o.z+half+1e-8;
  }
  p.x=x;p.z=z;
}
function surface(map,p){
  let floor=map.pool && overlaps(map.pool,p.x,p.z,0)?map.pool.floor:map.floor;
  for(const o of nearby(map,p)){
    if(overlaps(o,p.x,p.z) && (canStep(p,o,p.x,p.z) || (o.grade && overlaps(o,p.x,p.z,0)))) floor=Math.max(floor,top(o,p.x,p.z));
  }
  return floor;
}
// Outward face normal of the nearest wall the input is pushing into or travelling along.
function wallAt(map,p,x,z){
  let wall,nearest=cfg.wallReach;
  function consider(d,nx,nz,top){
    if(d<-.001 || d>nearest || x*nx+z*nz>.08) return;
    wall={nx,nz,top};nearest=d;
  }
  const edge=map.limit-cfg.radius;
  consider(edge-Math.abs(p.x),-Math.sign(p.x),0,Infinity);
  consider(edge-Math.abs(p.z),0,-Math.sign(p.z),Infinity);
  for(const o of nearby(map,p)){
    const height=top(o,p.x,p.z);
    if(height<=p.y+cfg.floorTolerance) continue;
    const dx=p.x-o.x,dz=p.z-o.z;
    const ax=Math.abs(dx)-o.width/2-cfg.radius,az=Math.abs(dz)-o.depth/2-cfg.radius;
    if(az<=0) consider(ax,Math.sign(dx),0,height);
    if(ax<=0) consider(az,0,Math.sign(dz),height);
  }
  return wall;
}
function jump(match,p,kind,lift){
  p.launch=kind==="jump" && match.time<p.slideEnd?"slideJump":
    kind==="jump" && match.time<p.carryUntil?"dashJump":kind;
  p.launchAt=match.time;
  p.jumpUntil=p.coyoteUntil=p.slideEnd=0;
  p.cutLeft=0;p.jumpCut=true;p.grounded=false;p.vy=lift;
  p.double=kind==="doubleJump";
  match.emit(kind,p);
}
function groundJump(match,p,t){
  const slide=t<p.slideEnd;
  if(slide){
    const scale=Math.max(1,cfg.slideJumpSpeed/Math.max(.01,Math.hypot(p.vx,p.vz)));
    p.vx*=scale;p.vz*=scale;
  }else if(t<p.carryUntil){
    p.vx=p.dashX*cfg.dashCarry;p.vz=p.dashZ*cfg.dashCarry;
  }
  jump(match,p,"jump",cfg.jumpSpeed*(slide?cfg.slideJumpLift:1));
}
function steer(p,x,z,dt){
  // Preserve excess forward speed from slide/dash jumps while allowing lateral steering.
  const target=Math.hypot(x,z);
  if(!p.grounded && target){
    const along=(p.vx*x+p.vz*z)/target;
    const carry=Math.max(0,along-target-cfg.airCarryDrag*dt);
    x+=x*carry/target;z+=z*carry/target;
  }
  const dx=x-p.vx,dz=z-p.vz,d=Math.hypot(dx,dz);
  const accel=p.grounded?(x||z?cfg.acceleration:cfg.friction):(x||z?cfg.airAcceleration:cfg.airFriction);
  const response=p.grounded?cfg.groundResponse:cfg.airResponse;
  const blend=target && d>.08 ? 1-Math.exp(-response*dt) : 1;
  const scale=Math.min(blend,dt*accel/Math.max(.0001,d));
  p.vx+=dx*scale;p.vz+=dz*scale;
}
function vaultStep(map,p,t){
  const v=p.vault,u=clamp((t-v.start)/cfg.vaultDuration,0,1);
  const rise=smooth(Math.min(1,u/.55));
  p.y=v.y+(v.top-v.y)*rise+Math.sin(Math.PI*u)*cfg.vaultRise;
  if(u>=.55){
    const w=smooth((u-.55)/.45);
    move(map,p,v.x+v.dx*w-p.x,v.z+v.dz*w-p.z);
  }
  p.vy=0;
  if(u>=1){
    p.vault=null;p.grounded=surface(map,p)>=v.top-cfg.floorTolerance;
    p.canDouble=p.grounded;p.wallTime=0;
  }
}
export function movementState(p,t){
  if(t<p.stun || t<p.fallEnd || t<p.freeze || !p.health) return "Stunned";
  if(p.action===1) return "Dashing";
  if(p.cast) return "Attacking";
  if(p.vault) return "Vaulting";
  if(t<p.rollEnd) return "Rolling";
  if(t<p.slideEnd) return "Sliding";
  if(p.wallSide) return p.wallRunning?"WallRunning":"WallSliding";
  if(!p.grounded) return p.vy<=0?"Falling":p.double?"DoubleJumping":"Jumping";
  return p.walking?"Running":"Idle";
}
export function advanceMovement(match,p,i,dt,baseSpeed,driveX,driveZ,locked){
  const {map,time:t}=match,cast=p.cast;
  const ox=p.x,oz=p.z,wasGround=p.grounded;
  const sin=Math.sin(p.yaw),cos=Math.cos(p.yaw),mag=Math.max(1,Math.hypot(i.x,i.z));
  const x=(sin*i.z-cos*i.x)/mag,z=(cos*i.z+sin*i.x)/mag;
  const run=baseSpeed*(p.blocking?1:cfg.runSpeed);
  const striking=!locked && cast?.m.kind==="m1";
  const mobile=!locked && !cast && !p.blocking;
  if(!mobile || !p.grounded || p.jumpUntil>=t || i.slide) p.rollEnd=0;
  const rolling=t<p.rollEnd;
  const free=mobile && !rolling;
  if(!free){p.slideEnd=0;p.vault=null;}
  if(locked || (cast && p.action!==1)) p.carryUntil=0;
  if(locked || cast){p.jumpCut=false;p.cutLeft=0;}
  p.wallSide=0;p.wallRunning=false;
  let wall=free && !p.grounded && !p.vault && t>=p.wallAt && (x||z)?wallAt(map,p,x,z):null;
  if(free && i.slide && p.grounded && t>=p.slideAt && (x||z) &&
      Math.hypot(p.vx,p.vz)>=run*cfg.slideThreshold){
    p.slideEnd=t+cfg.slideDuration;p.slideAt=t+cfg.slideCooldown;
    p.vx=x*cfg.slideSpeed;p.vz=z*cfg.slideSpeed;
    match.emit("slide",p);
  }
  if(free && !p.vault && t<=p.jumpUntil+1e-9){
    if(p.grounded || t<=p.coyoteUntil) groundJump(match,p,t);
    else if(wall){
      p.kickSide=Math.sign(wall.nx*cos-wall.nz*sin)||1;
      p.vx=wall.nx*cfg.wallKick;p.vz=wall.nz*cfg.wallKick;
      p.wallAt=t+cfg.wallLock;p.wallTime=0;p.canDouble=true;
      jump(match,p,"wallKick",cfg.wallLift);wall=null;
    }else if(p.canDouble){
      // Prefer a buffered ground jump when already about to touch down.
      const remaining=p.jumpUntil-t;
      if(p.vy>=0 || p.y+p.vy*remaining-.5*cfg.gravity*remaining**2>surface(map,p)){
        p.canDouble=false;jump(match,p,"doubleJump",cfg.doubleJumpSpeed);
      }
    }
  }
  if(wall){
    p.launch="";p.launchAt=-10;
    const into=-(x*wall.nx+z*wall.nz);
    if(i.z>0 && into>.45 && wall.top-p.y<=cfg.vaultReach && (i.jumpHeld || p.vy>0)){
      p.vault={start:t,x:p.x,y:p.y,z:p.z,top:wall.top,dx:-wall.nx*cfg.vaultDepth,dz:-wall.nz*cfg.vaultDepth};
      p.vx=p.vz=0;p.jumpCut=false;match.emit("vault",p);
    }else if(p.wallTime<cfg.wallRunDuration){
      p.wallTime+=dt;
      const tangent=x*wall.nz-z*wall.nx;
      p.wallRunning=Math.abs(tangent)>.35;
      p.wallSide=Math.sign(wall.nx*cos-wall.nz*sin)||1;
      if(p.wallRunning){
        const speed=cfg.wallSpeed*Math.sign(tangent);
        p.vx=wall.nz*speed;p.vz=-wall.nx*speed;
      }
    }
  }
  p.wallBlend+=((p.wallSide?1:0)-p.wallBlend)*(1-Math.exp(-cfg.wallBlend*dt));
  if(p.vault) vaultStep(map,p,t);
  else {
    if(striking){
      const speed=run*cfg.m1Speed;
      const limit=Math.max(1,Math.hypot(p.vx,p.vz)/speed);
      p.vx/=limit;p.vz/=limit;
      steer(p,x*speed,z*speed,dt);
    }else if(locked || cast){
      p.vx=driveX;p.vz=driveZ;
      if(p.action===1){
        const age=t-cast.start;
        if(age<cfg.dashDuration){
          if(p.dashKind==="side" || p.dashKind==="diagonal") p.yaw=i.yaw;
          p.dashX=Math.sin(p.yaw+p.dashOffset);p.dashZ=Math.cos(p.yaw+p.dashOffset);
          // Integrate a linear ease-out over this step so total travel stays constant.
          const a=age/cfg.dashDuration,b=Math.min(1,(age+dt)/cfg.dashDuration);
          let speed=cfg.dashSpeed*cfg.dashDuration*(b-a)*(2-a-b)/dt;
          if(cast.m.kind==="dashPunch") for(const other of match.players.values()){
            if(other===p || !other.health || (other.grounded && other.fallEnd>t) || other.invulnerable>t || Math.abs(other.y-p.y)>1.65) continue;
            const dx=other.x-p.x,dz=other.z-p.z,along=dx*p.dashX+dz*p.dashZ;
            if(along>=0 && Math.abs(dx*p.dashZ-dz*p.dashX)<.9 && match.clear(p,other)===1)
              speed=Math.min(speed,Math.max(0,along-cfg.punchStop)/dt);
          }
          p.vx=p.dashX*speed;p.vz=p.dashZ*speed;
          p.carryUntil=cast.end+cfg.dashJumpWindow;
        }
      }
    }else if(rolling){
      const u=clamp(1-(p.rollEnd-t)/cfg.rollDuration,0,1);
      const exit=x||z?run:0;
      const peak=Math.max(p.rollEntry,cfg.rollSpeed);
      const speed=u<.22 ? p.rollEntry+(peak-p.rollEntry)*smooth(u/.22)
        : peak+(exit-peak)*smooth((u-.22)/.78);
      if(x||z){
        const delta=Math.atan2(x,z)-p.rollYaw;
        p.rollYaw+=Math.atan2(Math.sin(delta),Math.cos(delta))*(1-Math.exp(-9*dt));
      }
      p.yaw=p.rollYaw;
      p.vx=Math.sin(p.yaw)*speed;p.vz=Math.cos(p.yaw)*speed;
    }else if(t<p.slideEnd){
      const drag=Math.exp(-cfg.slideFriction*dt/cfg.slideSpeed);
      p.vx*=drag;p.vz*=drag;
    }else if(!(p.wallSide && p.wallRunning) && t>=p.wallAt) steer(p,x*run,z*run,dt);
    if(p.dummy && p.home && t-p.hitAtTime>1.65 && !locked && p.grounded){
      const dx=p.home.x-p.x,dz=p.home.z-p.z,m=Math.min(4,3/Math.max(.01,Math.hypot(dx,dz)));
      p.vx=dx*m;p.vz=dz*m;
    }
    // Keep the punch step out of steering velocity so it never coasts.
    move(map,p,(p.vx+p.forceX+(striking?driveX:0))*dt,
      (p.vz+p.forceZ+(striking?driveZ:0))*dt);
    const floor=surface(map,p);
    if(p.vy<=0){p.jumpCut=false;p.cutLeft=0;}
    if(p.jumpCut && !i.jumpHeld){
      p.cutLeft=cfg.jumpCutTime;p.jumpCut=false;
    }
    if(p.cutLeft>0){
      const slice=Math.min(dt,p.cutLeft);
      p.vy*=cfg.jumpCut**(slice/cfg.jumpCutTime);
      p.cutLeft-=slice;
    }
    const gravity=p.fallEnd>t?cfg.ragdollGravity:cfg.gravity+(cfg.wallGravity-cfg.gravity)*(free?p.wallBlend:0);
    p.vy-=gravity*dt;
    if(p.wallSide) p.vy=Math.max(-cfg.wallSlideSpeed,p.vy);
    p.y+=p.vy*dt;
    p.grounded=p.y<=floor || (p.grounded && p.vy<=0 && p.y-floor<=cfg.stepHeight);
    if(p.grounded){
      const hardLanding=!wasGround && free && (p.double || -p.vy>=cfg.rollImpact);
      if(!wasGround && p.vy< -2) match.emit("land",p,{y:floor,impact:Math.min(1,-p.vy/12)});
      p.launch="";p.launchAt=-10;
      p.y=floor;p.vy=0;p.canDouble=true;p.double=false;p.jumpCut=false;
      p.wallTime=p.wallSide=p.wallBlend=0;
      if(free && p.jumpUntil+1e-9>=t) groundJump(match,p,t);
      else if(hardLanding){
        const speed=Math.hypot(p.vx,p.vz);
        p.rollYaw=speed>1?Math.atan2(p.vx,p.vz):x||z?Math.atan2(x,z):p.yaw;
        p.rollEntry=speed;
        p.rollEnd=t+cfg.rollDuration;
        p.carryUntil=0;
        match.emit("roll",p,{direction:p.rollYaw});
      }
    }else if(wasGround && p.vy<0){
      p.coyoteUntil=t+cfg.coyoteTime;p.slideEnd=0;
    }
  }
  p.runX=(p.x-ox)/dt;p.runZ=(p.z-oz)/dt;
  p.walking=t>=p.rollEnd && p.grounded && (!cast || (striking && (x!==0 || z!==0))) && !locked && t>=p.slideEnd && Math.hypot(p.runX,p.runZ)>.1;
  const drag=Math.exp(-cfg.impulseDrag*dt);
  p.forceX*=drag;p.forceZ*=drag;

}
