import { MovementConfig as motion } from "./movement.mjs";
import * as THREE from "./vendor/three.module.min.mjs";
import { bodyScale, riseStart, fighters, occlusion, ImpactCamera } from "./combat.mjs";
const vector = (x,y,z) => new THREE.Vector3(x,y,z);
const tau = Math.PI*2;

// Strike on the simulation contact frame, continue rotating through the target,
// then recover the hands before the shoulders settle back into guard.
function boxingBeat(p) {
  if (p.action<2 || p.action>5 || (p.action===5 && p.finish!=="Power punch")) return null;
  const smooth=THREE.MathUtils.smoothstep;
  const phase=p.phase || 0, contact=p.contact || .38;
  const load=phase/contact, recovery=(phase-contact)/(1-contact);
  const hook=p.action===4, heavy=p.action===5;
  // Stagger hip, shoulder and fist. The rear shoulder is already loaded
  // when the next hand takes over at the boundary between punches.
  const coil=smooth(load,0,.38)*(1-smooth(load,.38,.91));
  const drive=smooth(load,.08,.93)*(1-smooth(recovery,.12,1));
  const extend=smooth(load,heavy ? .36 : .23,1.04)*(1-smooth(recovery,.04,hook ? .95 : .86));
  const turn=smooth(recovery,-.16,.29)*(1-smooth(recovery,.29,.98));
  const carry=(heavy ? 0 : smooth(recovery,.36,1))-
    (p.action===2 ? 0 : 1-smooth(load,.12,.79));
  return {extend,turn,coil,drive,carry};
}
// Blade travels through forward at contact. Angles describe the edge in fighter space.
const cuts=[
  [1.28,.64,-1.36,-.42],     // descending forehand
  [-1.42,-.44,1.26,.75],    // rising return
  [1.62,.12,-1.61,.06],     // level sweep
  [.31,1.48,-.29,-1.12]     // overhead finisher
];
function swordBeat(p){
  if(p.fighter!=="Blade" || !cuts[p.action-2]) return null;
  const [sx,sy,ex,ey]=cuts[p.action-2];
  const smooth=THREE.MathUtils.smoothstep,contact=p.contact||.34;
  const load=p.phase/contact,release=(p.phase-contact)/(1-contact);
  const wind=1-smooth(load,.32,1);
  const follow=smooth(release,0,.42);
  const recover=smooth(release,.46,1);
  const arc=1-recover;
  return {yaw:(sx*wind+ex*follow)*arc,pitch:(sy*wind+ey*follow)*arc,
    reach:smooth(load,.1,1)*(1-smooth(release,.04,.85)),recover,side:Math.sign(sx)};
}

// Finish the flourish during idle only. The simulation can accept inputs at its normal time.
function ultimatePose(rig,p,t){
  if(p.action===10){
    const duration=p.strikeDuration||.5;
    const tail={titan:.54,tempo:.48,colossus:.62,nova:.35}[p.kind]||0;
    rig.flourish={kind:p.kind,spawn:p.spawn,end:t+(1-p.phase)*duration,tail,split:duration/(duration+tail)};
  }
  const f=rig.flourish;
  if(!f) return p;
  if(p.action!==10 && (p.action || p.spawn!==f.spawn || p.moveState!=="Idle" ||
      p.blocking || p.stunned || !p.health || t>=f.end+f.tail)){
    rig.flourish=null;return p;
  }
  const phase=p.action===10?p.phase*f.split:f.split+(1-f.split)*Math.max(0,t-f.end)/f.tail;
  return {...p,action:10,phase,kind:f.kind,contact:f.kind==="nova"?.8/1.8:.1};
}

const ease = (rate,dt) => 1-Math.exp(-rate*dt);
const turn = (from,to) => Math.atan2(Math.sin(to-from),Math.cos(to-from));
const sparkShape = new THREE.BoxGeometry(.075,.075,.075);
const ringShape = new THREE.RingGeometry(.88,1,40);
const swipeShape = new THREE.RingGeometry(.75,1,30,1,.16,2.65);
const footShape = new THREE.CircleGeometry(.49,32);

const orbShape=new THREE.SphereGeometry(1,22,15);
const rockShape=new THREE.OctahedronGeometry(1);
const dashExtension=p=>p.kind==="dashPunch"?
  THREE.MathUtils.smoothstep(p.phase,.19,p.contact)*(1-THREE.MathUtils.smoothstep(p.phase,p.contact+.07,.98)):0;
const barShape=new THREE.BoxGeometry(1,1,1);

// Bake costume pieces into the joint mesh once, shared by every copy of a fighter.
function tailor(key,data) {
  const positions=[], normals=[], colors=[];
  function add(shape,tint,light=0) {
    const g=shape.index ? shape.toNonIndexed() : shape;
    const c=new THREE.Color(tint).multiplyScalar(1+light);
    const {position,normal}=g.attributes;
    for (let i=0;i<position.count;i++) {
      positions.push(position.getX(i),position.getY(i),position.getZ(i));
      normals.push(normal.getX(i),normal.getY(i),normal.getZ(i));
      colors.push(c.r,c.g,c.b);
    }
  }
  const [coat,lining,skin,hair]={
    Brawler:[0x991631,0xffc459,0xa55d42,0x261c26],
    Blade:[0x1a2944,0xf0f6ff,0xf0af88,0x161627],
    Vanguard:[0x364254,0xb47b49,0x8f503c,0x201d29],
    Arcanist:[0x392897,0xfff2d6,0xc78065,0xeaf0ff]
  }[key];
  const accent={Blade:0x26e8ff,Brawler:0xffc64c,Vanguard:0xff9329,Arcanist:0x35ffdc}[key],ink=0x111729,white=0xfff5df;
  const heavy=key==="Vanguard",mage=key==="Arcanist",blade=key==="Blade",boxer=key==="Brawler";
  const side=data.name.startsWith("left")?-1:1;
  function piece(g,c,x,y,z,roll=0,pitch=0,yaw=0) {
    add(g.rotateY(yaw).rotateX(pitch).rotateZ(roll).translate(x,y,z),c,c===accent?.68:0);
  }
  function stone(c,x,y,z,r) {
    piece(new THREE.OctahedronGeometry(r),c,x,y,z);
  }

  const egg=(c,x,y,z,w,h,d,roll=0,pitch=0,yaw=0)=>
    piece(new THREE.SphereGeometry(1,14,9).scale(w,h,d),c,x,y,z,roll,pitch,yaw);
  // Each cross-section is [height, half width, half depth, fore/aft offset,
  // lateral offset]. Shared vertices wrap the seam for continuous normals.
  function contour(c,rows,steps=18) {
    const points=[],indices=[];
    for(const [y,rx,rz,z=0,x=0] of rows) {
      for(let i=0;i<steps;i++) {
        const a=tau*i/steps;
        points.push(x+rx*Math.sin(a),y,z+rz*Math.cos(a));
      }
    }
    for(let j=1;j<rows.length;j++) for(let i=0;i<steps;i++){
      const a=(j-1)*steps+i,b=(j-1)*steps+(i+1)%steps;
      indices.push(a,b,a+steps,b,b+steps,a+steps);
    }
    // Flat end caps use separate rim vertices so they don't round off the sides.
    for(const end of [0,rows.length-1]){
      const offset=points.length/3;
      points.push(...points.slice(end*steps*3,(end+1)*steps*3));
      for(let i=1;i<steps-1;i++){
        if(end) indices.push(offset,offset+i,offset+i+1);
        else indices.push(offset,offset+i+1,offset+i);
      }
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute("position",new THREE.Float32BufferAttribute(points,3));
    g.setIndex(indices);
    g.computeVertexNormals();
    add(g,c,c===accent?.56:0);
  }
  function stitch(c,r,...points){
    const curve=new THREE.CatmullRomCurve3(points.map(p=>vector(...p)));
    add(new THREE.TubeGeometry(curve,Math.max(6,points.length*3),r,6,false),c,c===accent?.45:0);
  }
  // Classic 2:1 torso-to-limb width. Tiny bevels catch the light without
  // changing the straight outline of the sleeves and trousers.
  function block(c,x,y,z,w,h,d,roll=0,bevel=.012){
    const g=new THREE.BoxGeometry(w,h,d,3,3,3);
    const pos=g.attributes.position,n=g.attributes.normal;
    const r=Math.min(bevel,w*.42,h*.42,d*.42);
    const v=vector(),inner=vector();
    for(let i=0;i<pos.count;i++){
      v.fromBufferAttribute(pos,i);
      for(const [axis,size] of [["x",w],["y",h],["z",d]]){
        const sign=Math.sign(v[axis]);
        inner[axis]=sign*(size/2-r);
        v[axis]=sign*(Math.abs(v[axis])>size*.35?size/2:size/2-r);
      }
      v.sub(inner).normalize();
      n.setXYZ(i,v.x,v.y,v.z);
      v.multiplyScalar(r).add(inner);
      pos.setXYZ(i,v.x,v.y,v.z);
    }
    piece(g,c,x,y,z,roll);
  }
  const dark=0x151927;
  if(data.name==="face"){
    // Draw the features along the curved surface so they read from either side.
    const mood=data.mood;
    const shut=mood==="blink", hurt=mood==="hurt", shout=mood==="ultimate";
    const focused=mood==="focus" || shout, playful=mood==="gesture";
    const point=(x,y,offset=.005)=>[x,y,Math.sqrt(.224**2-x*x)+offset];
    const line=(c,r,...xy)=>stitch(c,r,...xy.map(([x,y])=>point(x,y)));
    for(const s of [-1,1]){
      const x=s*.078, y=heavy?.153:.158;
      const closed=shut || hurt || (playful && (mage || boxer && s===1));
      if(closed){
        line(ink,.007,[x-.032,y],[x,y+(hurt?.013:-.009)],[x+.032,y]);
      }else{
        const h=focused?.014:blade?.011:heavy?.012:mage?.015:.014;
        const tilt=s*(focused?.23:blade?.075:-.035);
        egg(white,...point(x,y,.002),.037,h,.008,tilt,0,s*.35);
        const gaze=x-s*.006+(playful && blade?.009:0);
        egg(ink,...point(gaze,y,.011),.016,h*.98,.006,tilt,0,s*.35);
        egg(accent,...point(gaze,y-.003,.017),.01,h*.65,.003,0,0,s*.35);
        egg(ink,...point(gaze,y,.02),.005,h*.47,.002);
        egg(white,...point(gaze-.005,y+.005,.023),.0038,.004,.002);
        line(ink,.005,[x-s*.033,y+h*.44],[x,y+h*.65],[x+s*.038,y+h*.48+(focused?.009:0)]);
      }
      const arch=(focused?.017:heavy?.006:mage?-.004:.002)*(hurt?-1:1);
      const level=.194+(playful&&s===1?.013:0);
      line(ink,heavy?.01:.0065,[s*.039,level-arch],[s*.087,level+.005],[s*.118,level+arch*.6]);
    }
    if(shout){
      egg(ink,0,.079,.224,.049,.032,.007);
      egg(white,0,.092,.232,.037,.009,.003);
    }else if(hurt || heavy || focused){
      const bend=hurt?.018:heavy?.007:.002;
      line(ink,.0065,[-.051,.073],[0,.073+bend],[.051,.073]);
    }else if(boxer){
      line(ink,.006,[-.057,playful?.101:.088],[-.025,.075],[.042,.077]);
    }else if(blade){
      line(ink,.006,[-.051,.077],[.012,.075],[.065,playful?.096:.084]);
    }else{
      line(ink,.0055,[-.054,.088],[0,.081],[.054,.088]);
      for(const s of [-1,1]) stone(accent,...point(.126*s,.109),.012);
    }
  }else if(data.name==="torso"){
    // A broad shoulder line narrows through the waist. The belt stays square.
    contour(skin,[[.685,.113,.099],[.811,.102,.095,.017]],12);
    contour(coat,[[.029,.258,.154],[.109,.266,.161],[.362,.331,.182],
      [.581,heavy?.411:.374,.194],[.654,.361,.176],[.713,.22,.142],[.739,.155,.135]],12);
    block(ink,0,.064,0,.559,.106,.324,0,.024);
    block(lining,0,.072,.193,.127,.081,.018);
    stone(accent,0,.072,.211,.032);
    for(const f of [-1,1]){
      for(const s of [-1,1]){
        stitch(ink,.027,[s*.23,.67,f*.121],[s*.154,.552,f*.174],[s*.086,.444,f*.185],[0,.321,f*.177]);
        stitch(lining,.009,[s*.23,.67,f*.148],[s*.154,.552,f*.2],[s*.086,.444,f*.211],[0,.321,f*.204]);
        
      }
    }
    piece(new THREE.TorusGeometry(.09,.011,6,heavy?6:28),accent,0,.395,-.209);
    stone(lining,0,.395,-.209,.05);
    // Flared collar backs frame the jaw while leaving room for head turns.
    const trim=blade?lining:ink;
    contour(trim,[[.65,.238,.166],[.689,.271,.191,-.008],[.751,.243,.178,-.021]],16);
    for(const s of [-1,1]){
      const height=blade?.82:heavy?.786:mage?.806:.774;
      contour(mage?coat:trim,[[.663,.088,.14,-.034,s*.186],
        [.715,.072,.155,-.047,s*.206],[height,.043,.108,-.093,s*.218]],10);
      stitch(blade?accent:lining,.009,[s*.254,height-.01,-.056],
        [s*.251,.719,.051],[s*.188,.69,.139],[s*.113,.674,.172]);
    }
    if(blade){
      contour(lining,[[.116,.103,.164,0,-.144],[.42,.165,.177,0,-.169],[.651,.196,.182,0,-.16]],8);
      block(ink,0,.126,0,.588,.079,.368,-.06);
      stitch(lining,.046,[-.21,.706,.117],[-.07,.667,.173],[.11,.694,.167],[.222,.736,.099]);
    }
    if(blade||mage)for(const s of [-1,1]){
      block(blade?lining:coat,s*.203,.186,-.209,.098,.851,.032,s*.21);
      block(accent,s*.288,-.208,-.228,.098,.026,.014,s*.21);
    }
    if(heavy){
      for(const side of [-1,1]){
        block(ink,side*.165,.477,.192,.286,.229,.056,side*.16,.025);
        block(coat,side*.165,.487,.225,.264,.187,.038,side*.16,.019);
        for(let i=0;i<3;i++)block(accent,side*(.12+i*.053),.489,.248,.017,.077,.009,-side*.18);
      }
    }
    if(mage){
      contour(lining,[[.48,.356,.207],[.669,.39,.197],[.742,.19,.157]],10);
      for(const side of [-1,1])stitch(accent,.012,[side*.31,.617,.145],[side*.161,.537,.21],[0,.486,.217]);
      stone(0xbb8bff,0,.54,.222,.069);
    }
  }else if(data.name==="halo"){
      piece(new THREE.TorusGeometry(.355,.011,6,32),accent,0,0,0);
      for(let i=0;i<12;i++)stone(i%3?white:0xc070ff,.355*Math.sin(i*tau/12),.355*Math.cos(i*tau/12),0,i%3?.017:.041);
  }else if(data.name==="tails"){
    for(const side of [-1,1]){
      const tip=side===1?-.45:-.32;
      stitch(ink,.032,[0,0,0],[side*.08,-.06,-.117],[side*.15,tip,-.21]);
      stitch(lining,.034,[side*.15,tip,-.21],[side*.155,tip-.039,-.212]);
    }
  }else if(data.name==="head"){
    contour(skin,[[-.043,.067,.053,.125],[-.028,.117,.115,.082],
      [.009,heavy?.191:.169,.177,.033],[.063,.209,.218,.006],[.128,.224,.224],
      [.322,.224,.224],[.347,.214,.214],[.368,.182,.182]],36);
    egg(hair,0,.336,-.024,.264,.175,.259);
    egg(hair,0,.253,-.097,.242,.148,.171);
    for(const s of [-1,1]){
      egg(hair,s*.204,.296,-.01,.062,.136,.154,-s*.28);
      contour(hair,[[.111,.002,.002,.084,s*.211],[.195,.031,.054,.082,s*.212],
        [.302,.055,.095,.064,s*.202],[.39,.052,.066,.039,s*.169]],14);
      stone(lining,s*.225,.103,.027,.014);
    }
    if(boxer||heavy)contour(heavy?lining:ink,[[.216,.241,.235],[.28,.247,.242]],28);
    // Layered curved locks sweep from the crown down across the forehead.
    for(let i=-4;i<=4;i++){
      const f=i/4,edge=Math.abs(f),x=f*.203,z=Math.sqrt(.237**2-x*x);
      const tip=.258-.064*edge+.023*Math.cos(5*i);
      const lean=blade?-.082:mage?.069:.079;
      contour(hair,[[tip,.002,.002,z,x+lean*.27],
        [tip+.013,.031,.021,z+.007,x+lean*.22],
        [.311,.058,.046,z-.009,x-lean*.29],[.367,.067,.061,z-.043,x-lean*.71],
        [.423,.064,.067,z-.093,x*.87-lean],[.473-.026*edge,.049,.05,z-.171,x*.7-lean],
        [.502-.022*edge,.01,.022,z-.21,x*.5-lean]],14);
    }
    for(let i=-2;i<=2;i++){
      const x=i*.073;
      contour(hair,[[.37,.076,.092,-.09,x],[.444,.079,.086,-.062,x],
        [.489,.048,.057,-.102,x+.033],[.5+.027*Math.cos(i*3),.003,.004,-.164,x+.063]],12);
    }
    if(blade){
      egg(hair,0,.381,-.238,.115,.114,.113);
      stitch(hair,.053,[0,.378,-.246],[.03,.288,-.325],[.078,.127,-.307],[.081,.034,-.317]);
    }
    if(!heavy)contour(hair,[[.36,.033,.038,-.035,-.08],[.475,.043,.036,-.031,-.113],
      [.535,.026,.019,-.017,-.129],[.592,.002,.002,0,-.097]],12);
  }else if(data.name.endsWith("_arm")){
    const w=heavy?.188:boxer?.171:.156;
    contour(blade&&side<0?lining:coat,[[-.264,w*.85,.141],[-.156,w,.166],[-.022,w,.178],[.062,w*.9,.157],[.104,w*.57,.106]],8);
    if(heavy){
      block(lining,0,.024,0,.438,.194,.411,0,.046);
      block(coat,side*.024,.076,0,.452,.155,.43,side*-.16,.048);
      block(lining,side*.214,-.063,0,.056,.127,.355,side*-.2,.023);
    }
    block(ink,0,-.197,0,w*1.98,.119,.319,0,.035);
    block(accent,0,-.175,0,w*2,.019,.323);
  }else if(data.name.endsWith("_hand")){
    const w=heavy?.185:boxer?.17:.144;
    contour(boxer?coat:ink,[[-.315,w*.81,.126],[-.175,w,.154],[-.064,w,.158],[.016,w*.78,.131]],8);
    block(lining,0,-.197,0,w*2,.046,.304,0,.022);
    block(heavy?lining:blade?ink:boxer?coat:skin,0,-.307,.012,w*1.82,.165,.286,0,.045);
    if(boxer){
      for(let i=0;i<3;i++)block(white,0,-.064-i*.045,0,.35,.034,.322,i===1?.09:-.05,.013);
      block(ink,0,-.321,.016,.324,.147,.303,0,.046);
    }
    if(heavy){
      block(coat,0,-.248,0,.403,.314,.373,0,.052);
      for(let i=0;i<3;i++)block(accent,side*.204,-.163-i*.064,0,.018,.026,.251);
    }
    if(blade&&side===1){
      piece(new THREE.CylinderGeometry(.027,.027,.51,12),ink,0,-.284,.095,0,1.72);
      egg(ink,0,-.316,.341,.118,.153,.034,0,.15);
      piece(new THREE.TorusGeometry(.113,.014,5,8),accent,0,-.316,.37,0,.15);
      stitch(accent,.019,[0,-.249,-.149],[.068,-.294,-.23],[.098,-.457,-.26]);
      stitch(white,.027,[0,-.334,.343],[0,-.418,.87],[0,-.433,1.24],[0,-.419,1.47]);
      stitch(accent,.012,[0,-.315,.343],[0,-.389,.87],[0,-.405,1.24],[0,-.395,1.47]);
    }
    if(mage)for(const y of [-.083,-.154])
      piece(new THREE.TorusGeometry(.192,.013,6,8),accent,0,y,0,0,Math.PI/2);
  }else if(data.name.endsWith("_leg")){
    block(dark,0,-.18,0,.315,.36,.323,0,.036);
    block(coat,0,-.318,0,.322,.065,.329);
    block(lining,0,-.296,0,.327,.013,.333);
    block(heavy?coat:ink,0,-.27,.164,.226,.159,.048,0,.022);
    block(heavy?lining:coat,side*.137,-.142,.089,.049,.19,.17,0,.02);
  }else{
    block(dark,0,-.18,0,.315,.36,.323,0,.036);
    block(coat,0,-.242,.037,.319,.2,.428,0,.036);
    block(accent,0,-.164,.037,.32,.024,.426);
    block(heavy?ink:lining,0,-.337,.04,.339,.057,.451,0,.023);
    if(heavy){
      block(lining,0,-.248,.201,.351,.127,.125,0,.032);
      block(coat,0,-.104,.163,.292,.224,.069,0,.027);
      block(accent,0,-.091,.203,.146,.026,.012);
    }else{
      for(let i=0;i<2;i++)block(white,0,-.201-.053*i,.256,.151,.014,.011);
      block(ink,0,-.283,.238,.307,.065,.055,0,.021);
    }
  }
  const mesh=new THREE.BufferGeometry();
  for (const [name,values] of Object.entries({position:positions,normal:normals,color:colors}))
    mesh.setAttribute(name,new THREE.Float32BufferAttribute(values,3));
  return mesh;
}

const idleStyles={
  Brawler:{period:3.35,pace:6.4,blink:2.87},
  Blade:{period:4.85,pace:2.7,blink:4.14},
  Vanguard:{period:5.2,pace:2.14,blink:3.75},
  Arcanist:{period:4.55,pace:2.45,blink:3.47}
};

const gaits={
  Vanguard:{pace:12,lean:.29,shoulder:-.82,elbow:-1.55,swing:.46,spread:.22,bounce:.043},
  Blade:{pace:16,lean:.55,shoulder:.22,elbow:-.68,swing:.43,spread:.23,bounce:.023},
  Brawler:{pace:15,lean:.4,shoulder:-.38,elbow:-1.31,swing:.89,spread:.15,bounce:.057},
  Arcanist:{pace:13,lean:.22,shoulder:-.32,elbow:-.91,swing:.59,spread:.42,bounce:.045}
};

// Rig-local rotations keep the physics capsule and camera upright through aerial tricks.
function animateTravel(rig,p,t,reduced){
  const j=rig.parts,hip=j.torso.position,body=j.torso.rotation;
  const l=j.left_leg.rotation,r=j.right_leg.rotation,lb=j.left_boot.rotation,rb=j.right_boot.rotation;
  const a=j.left_arm.rotation,b=j.right_arm.rotation;
  const smooth=THREE.MathUtils.smoothstep;
  const elapsed=Math.max(0,t-(p.moveAt??t));
  const age=Math.max(0,t-(p.launchAt??-10));
  const side=p.wallSide||p.kickSide||1;
  const mage=p.fighter==="Arcanist",blade=p.fighter==="Blade",heavy=p.fighter==="Vanguard";
  let flip=0;
  if(p.moveState==="Rolling"){
    const u=smooth(elapsed/motion.rollDuration,0,1);
    const tuck=Math.sin(Math.PI*u);
    flip=reduced?0:tau*u;
    hip.y=.65+.16*tuck;
    hip.z=-.21*Math.sin(flip);
    body.set(.32*tuck,0,.24*tuck);
    l.x=-1.78*tuck;r.x=-1.58*tuck;
    lb.x=rb.x=1.55*tuck;
    a.set(-1.74*tuck,0,-.31);b.set(-1.58*tuck,0,.31);
  }else if(p.moveState==="Sliding"){
    const u=elapsed/motion.slideDuration;
    const low=smooth(u,0,.15)*(1-smooth(u,.7,1));
    hip.y=.61-.29*low;
    body.set(-.24-.37*low,.44*low,.14*low);
    l.x=-1.34-.45*low;r.x=-1.14+.18*low;
    lb.x=.16;rb.x=1.2*low;
    a.set(.42+.61*low,0,-.32);b.set(-.65,0,.45+.38*low);
  }else if(p.moveState==="Vaulting"){
    const u=elapsed/motion.vaultDuration;
    const plant=smooth(u,0,.36),over=smooth(u,.34,.95);
    const tuck=Math.sin(Math.PI*Math.min(1,u));
    body.set(.35+.72*tuck,.59*tuck,-.27*tuck);
    hip.y-=.13*tuck;
    a.x=-1.99+1.15*plant+1.35*over;b.x=-1.85+2.6*over;
    a.z=-.39;b.z=.41;
    l.x=-.63-1.47*tuck;r.x=.27-1.65*plant+.9*over;
    lb.x=.5+.74*tuck;rb.x=.92*plant;
  }else if(p.wallSide){
    const running=p.moveState==="WallRunning";
    const cycle=elapsed*16,step=running?Math.sin(cycle):0;
    body.set(running?.36:-.16,-.21*side,.4*side);
    hip.y+=running?.05*Math.cos(cycle*2):.03*Math.sin(elapsed*7);
    l.x=-.64+step*.93;r.x=-.64-step*.93;
    lb.x=.82+.55*Math.cos(cycle)*Number(running);rb.x=1.64-lb.x;
    const brace=side>0?a:b,free=side>0?b:a;
    brace.set(running?-.58:-1.48,0,-side*(1.18+.13*step));
    free.set(-.53+side*step*.93,0,side*.56);
    if(!running){l.z=-.43;r.z=.43;}
  }else if(p.airborne){
    const up=smooth(p.vy,-1,6),fall=1-smooth(p.vy,-8,0);
    const apex=1-up-fall,drive=Math.sin(Math.PI*smooth(age,0,.34));
    const stride=p.launch==="slideJump" || p.launch==="dashJump";
    const lean=blade?.46:heavy?.31:mage?.05:.24;
    body.set(lean*up+.11*fall+(stride?.31:0)*drive,.26*up-.19*fall,.11*drive);
    l.x=-.42-.9*up-.34*drive;r.x=.55*up-.28*apex-.76*fall;
    lb.x=.38+.73*up;rb.x=.35+.81*apex+.48*up;
    a.x=.44*up-.33*fall;b.x=-.49-1.28*drive;
    const spread=.25+(mage?.98:.53)*apex+.6*fall;
    a.z=-spread;b.z=spread;
    j.left_hand.rotation.x=j.right_hand.rotation.x=heavy?-1.18:-.62;
    if(p.launch==="wallKick" && age<.4){
      const push=1-smooth(age,.09,.4);
      body.z=-side*.58*push;body.y=.64*side*push;
      (side>0?l:r).z=-side*1.13*push;
      (side>0?a:b).z=-side*1.46*push;
    }else if(p.launch==="doubleJump" && age<.53){
      const u=smooth(age,.015,.5),tuck=Math.sin(Math.PI*u);
      l.x-=.69*tuck;r.x-=1.72*tuck;lb.x+=.59*tuck;rb.x+=.49*tuck;
      a.x-=1.26*tuck;b.x-=.32*tuck;
      body.y=.45*tuck;
      if(mage){
        a.z=-1.47;b.z=1.47;
        body.y=reduced?.45*tuck:tau*u;
      }else if(heavy){
        body.x+=.55*tuck;a.x=b.x=-1.5*tuck;
        a.z=-.67;b.z=.67;
      }else if(!reduced){
        flip=tau*u;
        hip.y+=.27*(1-Math.cos(flip));
        hip.z=-.27*Math.sin(flip);
        if(blade) body.z-=.56*tuck;
      }
    }
  }else if(p.moveState==="Running"){
    const push=Math.sin(Math.PI*smooth(elapsed,0,.23));
    body.x+=.2*push;hip.y-=.06*push;
    body.z+=.16*(rig.side||0)*rig.walk;
    lb.x+=.34*Math.max(0,-Math.cos(rig.step))*rig.walk;
    rb.x+=.34*Math.max(0,Math.cos(rig.step))*rig.walk;
  }
  if(p.airborne || p.moveState==="Sliding"){
    j.head.rotation.y=-body.y*.42;
    if(mage && p.launch==="doubleJump") j.head.rotation.y=0;
    j.head.rotation.z=-body.z*.46;
  }
  return flip;
}

// Two cuts per ultimate. Each shot interpolates azimuth, distance, height,
// target height, lens angle and bank in the fighter's local frame.
const shots={
  titan:[.36,[1.1,1.65,.76,1.26,36,-.1],[.49,1.12,1.23,1.35,34,0],
    [-.76,2.5,.37,1,48,.06],[-1.24,4.1,1.48,1,54,0]],
  tempo:[.27,[-1.42,2.25,1.16,1,40,-.16],[-.75,1.54,1.32,1.24,35,-.08],
    [1.24,3.4,.6,.87,51,.14],[2.26,4.35,1.66,1,51,0]],
  colossus:[.43,[.82,2.9,.29,.92,46,.05],[.48,1.68,.49,1.21,42,0],
    [-1,3.65,3.92,.32,57,0],[-1.78,4.5,1.14,.96,49,0]],
  nova:[.44,[-1.24,2.4,1.8,1.15,40,-.08],[.54,1.24,1.29,1.34,39,.05],
    [.8,3.6,1.6,1,52,0],[2.46,6.4,5.3,.4,60,-.08]]
};
function directUltimate(camera,rig,map){
  const frame=rig.ultimateFrame,shot=shots[frame.kind];
  if(!shot || frame.phase>=.94) return false;
  const [cut,a,b,c,d]=shot,opening=frame.phase<cut;
  const u=THREE.MathUtils.smoothstep(frame.phase,opening?0:cut,opening?cut:.94);
  const [angle,radius,height,target,fov,bank]=(opening?a:c).map((v,i)=>v+((opening?b:d)[i]-v)*u);
  const focus=rig.root.position.clone();
  focus.y+=target;
  for(const offset of [angle,-angle,Math.PI]){
    const yaw=rig.root.rotation.y+offset;
    const pos=rig.root.position.clone().add(vector(Math.sin(yaw)*radius,height,Math.cos(yaw)*radius));
    const clear=occlusion(map,focus.toArray(),pos.toArray(),.18,true);
    if(clear<.72) continue;
    if(clear<1) pos.lerpVectors(focus,pos,clear-.045);
    camera.position.copy(pos);
    camera.lookAt(focus);
    camera.rotateZ(bank);
    camera.fov=fov;
    rig.root.visible=true;
    return true;
  }
  return false;
}

// Bake seamless cloud density once. Mipmaps soften the distant horizon.
function cloudField(){
  const size=512,data=new Uint8Array(size*size*4);
  let seed=28741;
  const layers=[6,12,24,48,96,192].map(n=>{
    const grid=Float32Array.from({length:n*n},()=>{
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      return seed/4294967296;
    });
    return (x,y)=>{
      const u=x*n/size,v=y*n/size,i=Math.floor(u),j=Math.floor(v);
      const a=u-i,b=v-j,fx=a*a*(3-2*a),fy=b*b*(3-2*b);
      const next=(i+1)%n,r=j*n,t=((j+1)%n)*n;
      return (grid[r+i]*(1-fx)+grid[r+next]*fx)*(1-fy)
        +(grid[t+i]*(1-fx)+grid[t+next]*fx)*fy;
    };
  });
  for(let y=0;y<size;y++) for(let x=0;x<size;x++){
    let density=0,weight=.46;
    for(const layer of layers){density+=weight*layer(x,y);weight*=.55;}
    const i=(y*size+x)*4;
    data[i]=Math.min(255,density*255);
    data[i+1]=layers[2](x,y)*255;
    data[i+2]=layers[4](x,y)*255;
    data[i+3]=255;
  }
  const field=new THREE.DataTexture(data,size,size);
  field.wrapS=field.wrapT=THREE.RepeatWrapping;
  field.generateMipmaps=true;
  field.minFilter=THREE.LinearMipmapLinearFilter;
  field.magFilter=THREE.LinearFilter;
  field.needsUpdate=true;
  return field;
}

export class View {
  constructor(canvas,map,models) {
    this.canvas=canvas;
    this.map=map;
    this.models=models;
    this.scene=new THREE.Scene();
    const env=map.environment;
    this.weatherTime={value:0};
    this.scene.fog=new THREE.FogExp2(env.fog,env.density);
    this.scratch={
      position:vector(),focus:vector(),aim:vector(),forward:vector(),ideal:vector(),target:vector(),
      from:[0,0,0],to:[0,0,0],seen:new Set()
    };
    this.camera=new THREE.PerspectiveCamera(53,1,.18,env.far);
    this.scene.add(this.camera);
    this.renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:"high-performance"});
    this.renderer.shadowMap.enabled=true;
    this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    this.renderer.toneMapping=THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure=env.exposure;
    
    this.materials={};
    this.geometry=new Map();
    this.views=new Map();
    this.effects=[];
    this.impacts=new ImpactCamera();
    this.reducedMotion=matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const [name,[color,glow,metal]] of Object.entries(models.palette)) {
      this.materials[name]=new THREE.MeshStandardMaterial({color,roughness:.82,metalness:metal,
        emissive:glow ? color : 0, emissiveIntensity:glow});
    }
    this.finishSurfaces();
    this.gardenMaterials();
    const arena=this.assemble("arena");
    arena.parts.skyline.traverse(obj=>{obj.castShadow=false;});
    this.scene.add(arena.root);
    this.light();
    this.sky();

    this.menuModels = {};
    for (const key of Object.keys(fighters)) {
      const rig=this.assemble(key);
      this.menuModels[key]=rig;
      this.scene.add(rig.root);
    }
    this.hands = {};
    for (const key of Object.keys(fighters)) {
      const rig=this.assemble(key);
      const group=new THREE.Group();
      const left=rig.parts.left_hand, right=rig.parts.right_hand;
      const boot=rig.parts.right_boot;
      boot.visible=false;
      group.add(left,right,boot);
      group.scale.setScalar(.61);
      group.visible=false;
      this.camera.add(group);
      this.hands[key]={group,left,right,boot};
    }
    this.resize = () => {
      const width=canvas.clientWidth, height=canvas.clientHeight;
      this.camera.aspect=width/Math.max(1,height);
      this.camera.updateProjectionMatrix();
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.6,Math.sqrt((this.pixelBudget ?? 2100000)/Math.max(1,width*height))));
      this.renderer.setSize(width,height,false);
    };
    window.addEventListener("resize",this.resize);
    this.resize();
  }

  finishSurfaces() {
    // Tile a single grain texture across the deck and brushed metal panels.
    const size=256;
    const pixels=new Uint8Array(size*size*4);
    let seed=47;
    for (let i=0;i<size*size;i++) {
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const grain=186+(seed>>>26);
      pixels.set([grain,grain,grain,255],i*4);
    }
    const texture=new THREE.DataTexture(pixels,size,size);
    texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
    texture.generateMipmaps=true;
    texture.minFilter=THREE.LinearMipmapLinearFilter;
    texture.magFilter=THREE.LinearFilter;
    texture.needsUpdate=true;
    for (const key of ["stone","stone2","stone3","steel","edge","mat","reed","grass","moss","granite","basalt","cap"]) {
      Object.assign(this.materials[key],{map:texture,roughnessMap:texture,bumpMap:texture,bumpScale:.018});
    }
  }

  gardenMaterials(){
    const time=this.weatherTime;
    for(const name of ["blossom","azalea","blush","pine","flag"]){
      const mat=this.materials[name];
      const banner=name==="flag";
      mat.customProgramCacheKey=()=>banner?"banner":"canopy";
      mat.onBeforeCompile=shader=>{
        shader.uniforms.breeze=time;
        const strength=banner?"clamp((14.3-position.y)/5.8,0.,1.)":"smoothstep(4.,9.,position.y)";
        shader.vertexShader="uniform float breeze;\n"+shader.vertexShader.replace("#include <begin_vertex>",`
          #include <begin_vertex>
          float w=${strength};
          float phase=position.x*.41+position.z*.32+position.y*.69+breeze*1.5;
          transformed.x+=w*.12*sin(phase);
          transformed.z+=w*(.14*sin(phase*1.7)+.05*cos(position.y*3.+breeze*3.));
        `);
      };
    }
    const water=this.materials.water;
    Object.assign(water,{transparent:true,opacity:.79,roughness:.21,metalness:.08,depthWrite:false});
    water.onBeforeCompile=shader=>{
      shader.uniforms.breeze=time;
      shader.vertexShader="varying vec3 poolPoint;\n"+shader.vertexShader.replace("#include <begin_vertex>",`
        #include <begin_vertex>
        poolPoint=position;
      `);
      shader.uniforms.poolSun={value:vector(...this.map.environment.sunOffset)};
      shader.fragmentShader="uniform vec3 poolSun; uniform float breeze; varying vec3 poolPoint;\n"+shader.fragmentShader.replace("#include <opaque_fragment>",`
        vec2 p=poolPoint.xz;
        float wave=sin(p.x*3.7+p.y*1.5+breeze*1.8)+.65*sin(p.y*6.9-p.x*.8-breeze*2.);
        float lace=sin(11.*p.x+wave*2.+breeze)*cos(17.*p.y+wave);
        float grazing=pow(1.-abs(normalize(cameraPosition-poolPoint).y),3.);
        outgoingLight=mix(outgoingLight,vec3(.44,.84,1.),.45*grazing+.07*wave+.15);
        outgoingLight+=vec3(.48,.74,.8)*smoothstep(.78,.99,lace);
        vec3 reflected=reflect(-normalize(cameraPosition-poolPoint),
          normalize(vec3(.055*wave,1.,.065*lace)));
        float sunGlimmer=pow(max(0.,dot(reflected,normalize(poolSun))),48.);
        outgoingLight+=vec3(1.9,1.43,.82)*sunGlimmer*(.25+smoothstep(.42,.94,lace));
        #include <opaque_fragment>
      `);
    };
  }

  light() {
    const env=this.map.environment;
    this.sunOffset=vector(...env.sunOffset);
    this.scene.add(new THREE.HemisphereLight(env.sky,env.ground,1.95));
    const sun=new THREE.DirectionalLight(env.sun,2.5);
    sun.position.copy(this.sunOffset);
    sun.castShadow=true;
    sun.shadow.mapSize.set(2048,2048);
    sun.shadow.camera.left=-22; sun.shadow.camera.right=22;
    sun.shadow.camera.top=22; sun.shadow.camera.bottom=-22;
    sun.shadow.camera.near=1; sun.shadow.camera.far=105;
    sun.shadow.bias=-.0006;
    sun.shadow.normalBias=.028;
    this.sun=sun;
    this.scene.add(sun,sun.target);
    const rim=new THREE.DirectionalLight(env.fill,.94);
    rim.position.set(8,6,-9);
    this.scene.add(rim);
  }

  sky() {
    const env=this.map.environment;
    const dome=new THREE.Mesh(new THREE.SphereGeometry(env.far*.95,32,20),new THREE.ShaderMaterial({
      side:THREE.BackSide, depthWrite:false,
      uniforms:{clouds:{value:cloudField()},wind:{value:0},horizon:{value:vector(...env.horizon)},zenith:{value:vector(...env.zenith)},
        sunRay:{value:this.sunOffset.clone().normalize()}},
      vertexShader:"varying vec3 dir; void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader:`
        uniform sampler2D clouds;
        uniform float wind;
        uniform vec3 horizon,zenith,sunRay;
        varying vec3 dir;
        void main(){
          vec3 ray=normalize(dir);
          float h=max(0.,ray.y);
          float sun=max(0.,dot(ray,sunRay));
          vec3 peach=mix(horizon,vec3(1.6,.78,.46),pow(sun,6.));
          vec3 sky=mix(peach,vec3(.30,.68,1.12),smoothstep(.015,.34,h));
          sky=mix(sky,zenith,smoothstep(.23,.98,h));
          sky+=vec3(1.,.60,.29)*(pow(sun,10.)*.62+pow(sun,110.)*1.6);
          sky+=vec3(6.,4.5,2.9)*smoothstep(.9989,.9993,sun);

          // High streaks travel more slowly than the lower billows.
          vec2 plane=ray.xz/(h+.16);
          vec2 flow=vec2(wind,wind*.24);
          float veil=texture2D(clouds,plane*vec2(.082,.37)-flow*.042).r;
          sky+=vec3(.39,.36,.34)*smoothstep(.54,.82,veil)*smoothstep(.12,.5,h);
          vec2 uv=plane*.165-flow*.10;
          vec3 field=texture2D(clouds,uv).rgb;
          float density=field.r+.06*(field.g-.5)+.035*(field.b-.5);
          float cover=smoothstep(.46,.58,density+.06*(1.-h))
                     *smoothstep(.025,.18,h)*(1.-smoothstep(.55,.97,h));
          float shade=texture2D(clouds,uv+normalize(sunRay.xz)*.018).r;
          float light=smoothstep(-.14,.18,density-shade);
          vec3 cloud=mix(vec3(.49,.61,.88),vec3(1.85,1.66,1.52),light);
          cloud+=vec3(1.,.53,.23)*(.36+pow(sun,5.)*1.7)*(1.-smoothstep(.53,.68,density));
          cloud+=vec3(1.4,.96,.56)*pow(sun,34.);
          vec3 color=mix(sky,cloud,cover*.93);
          gl_FragColor=vec4(color,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.dome=dome;
    dome.frustumCulled=false;
    dome.renderOrder=10; // Draw behind opaque scenery before transparent effects.
    this.scene.add(dome);
    if (this.reducedMotion) return;
    this.addBlossomWind();
    this.addSwallows();
    const start=performance.now();
    dome.onBeforeRender=()=>{
      const elapsed=(performance.now()-start)*.001;
      dome.material.uniforms.wind.value=elapsed*.035;
      this.weatherTime.value=elapsed;
    };
  }

  addSwallows(){
    // Two small flocks share one mesh and clock, with staggered glides and wingbeats.
    const vertices=[],birds=[];
    for(let i=0;i<16;i++){
      for(const side of [-1,1]){
        for(const [span,forward] of [[0,.27],[.42,.15],[0,-.29],[.42,.15],[.93,-.25],[0,-.29],[0,-.12],[.16,-.56],[0,-.31]]){
          vertices.push(side*span,0,forward);
          birds.push(i);
        }
      }
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute("position",new THREE.Float32BufferAttribute(vertices,3));
    geo.setAttribute("bird",new THREE.Float32BufferAttribute(birds,1));
    const material=new THREE.ShaderMaterial({
      side:THREE.DoubleSide,uniforms:{elapsed:this.weatherTime},
      vertexShader:`
        uniform float elapsed;
        attribute float bird;
        void main(){
          float i=mod(bird,8.), flock=floor(bird/8.);
          float a=elapsed*(.087+.023*flock)+flock*3.3-i*.047;
          float radius=53.+flock*29.+sin(i*2.35)*5.;
          float beat=sin(elapsed*9.+bird*4.)*smoothstep(-.3,.6,sin(elapsed*1.9+bird));
          vec3 p=position;
          p.y+=abs(p.x)*(.23+.57*beat)+p.x*.28;
          p.x+=radius;
          p.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xz;
          p.y+=21.+flock*9.+sin(a*3.+i*.37)*2.6+sin(bird*8.);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        }`,
      fragmentShader:`
        void main(){
          gl_FragColor=vec4(.064,.11,.19,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    const flock=new THREE.Mesh(geo,material);
    flock.frustumCulled=false;
    this.scene.add(flock);
  }

  addBlossomWind() {
    // One static buffer and one draw call. Each petal loops in world space.
    const geometry=new THREE.BufferGeometry();
    const seeds=new Float32Array(this.map.environment.petals*3);
    for (let i=0;i<seeds.length;i++) seeds[i]=Math.random();
    geometry.setAttribute("position",new THREE.BufferAttribute(seeds,3));
    const material=new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,
      uniforms:{elapsed:this.weatherTime,span:{value:this.map.limit*2}},
      vertexShader:`
        uniform float elapsed,span;
        varying float alpha,angle;
        void main(){
          float phase=position.z*95.;
          angle=phase+elapsed*(1.4+position.z);
          vec3 p=vec3((fract(position.x+elapsed*.77/span)-.5)*span,
                      fract(position.y-elapsed*(.047+.033*position.z))*15.,
                      (position.z-.5)*span);
          p.xz+=vec2(sin(angle*.62),cos(angle*.36))*.65;
          vec4 eye=modelViewMatrix*vec4(p,1.);
          float d=-eye.z;
          alpha=smoothstep(2.,6.,d)*(1.-smoothstep(19.,43.,d))
                *smoothstep(0.,.6,p.y)*(1.-smoothstep(12.,15.,p.y));
          gl_Position=projectionMatrix*eye;
          gl_PointSize=clamp(105./max(1.,d),1.,14.);
        }`,
      fragmentShader:`
        varying float alpha,angle;
        void main(){
          vec2 q=gl_PointCoord-.5;
          float s=sin(angle),c=cos(angle);
          q=mat2(c,s,-s,c)*q;
          q.x*=1.4+1.8*abs(c);
          float edge=1.-smoothstep(.28,.5,length(q));
          gl_FragColor=vec4(mix(vec3(.94,.31,.38),vec3(1.,.82,.62),q.y+.5),alpha*edge*.77);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    this.petals=new THREE.Points(geometry,material);
    this.petals.frustumCulled=false;
    this.scene.add(this.petals);
  }

  assemble(key) {
    const root=new THREE.Group(), parts={};
    for (const data of (key==="arena"?this.models.arena:this.models.skeleton??this.models.rook)) {
      const part=parts[data.name]=new THREE.Group();
      part.position.fromArray(data.pivot);
      if (key!=="arena") {
        const side=data.name.startsWith("left")?-1:1;
        if(data.name==="head"){
          part.position.set(0,.792,.026);
          part.scale.setScalar(.84);
        }
        if(data.name.endsWith("_arm")) part.position.set(side*(key==="Vanguard"?.518:key==="Blade"?.437:.472),.601,0);
        if(data.name.endsWith("_hand")){
          part.position.set(0,-.256,0);
          part.scale.setScalar(key==="Brawler"?1.115:key==="Blade"?1:1.065);
        }
        if(data.name.endsWith("_leg")) part.position.set(side*.172,0,0);
        if(data.name.endsWith("_boot")){
          part.position.set(0,-.36,0);
          part.scale.set(1.06,1,1.09);
        }
      }
      (parts[data.parent] || root).add(part);
      if (key!=="arena") {
        const id=key+"/"+data.name;
        if (!this.geometry.has(id)) this.geometry.set(id,tailor(key,data));
        this.costume ??= new THREE.MeshStandardMaterial({vertexColors:true,roughness:.59,metalness:.12});
        const mesh=new THREE.Mesh(this.geometry.get(id),this.costume);
        mesh.castShadow=mesh.receiveShadow=true;
        part.add(mesh);
        continue;
      }
      for (const [color,coords] of Object.entries(data.surfaces)) {
        const id=key+"/"+data.name+"/"+color;
        if (!this.geometry.has(id)) {
          const geometry=new THREE.BufferGeometry();
          geometry.setAttribute("position",new THREE.Float32BufferAttribute(coords,3));
          geometry.computeVertexNormals();

          if (this.materials[color].map) {
            const uv=[];
            const normal=geometry.attributes.normal;
            for (let i=0;i<coords.length;i+=3) {
              const horizontal=Math.abs(normal.getY(i/3))>.6;
              const side=Math.abs(normal.getX(i/3))>.6;
              uv.push(coords[i+(side ? 2 : 0)]*.45,coords[i+(horizontal ? 2 : 1)]*.45);
            }
            geometry.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
          }
          this.geometry.set(id,geometry);
        }
        const mesh=new THREE.Mesh(this.geometry.get(id),this.materials[color]);
        mesh.castShadow=color!=="water";
        mesh.receiveShadow=true;
        part.add(mesh);
      }
    }
    if(key==="arena") return {root,parts};
    const faces={};
    for(const mood of ["rest","blink","focus","hurt","gesture","ultimate"]){
      const id=key+"/face/"+mood;
      if(!this.geometry.has(id)) this.geometry.set(id,tailor(key,{name:"face",mood}));
      faces[mood]=this.geometry.get(id);
    }
    const face=new THREE.Mesh(faces.rest,this.costume);
    parts.head.add(face);
    const build={Brawler:[1,1,1],Blade:[.94,1.05,1],Vanguard:[1.12,1.12,1.12],Arcanist:[.95,1.015,.95]}[key];
    const frame=new THREE.Group();
    frame.scale.set(...build);
    frame.add(parts.torso);
    root.add(frame);
    const accessory=key==="Brawler"?"tails":key==="Arcanist"?"halo":null;
    if(accessory){
      const id=key+"/"+accessory;
      if(!this.geometry.has(id)) this.geometry.set(id,tailor(key,{name:accessory}));
      const ornament=new THREE.Group();
      ornament.add(new THREE.Mesh(this.geometry.get(id),this.costume));
      const halo=accessory==="halo";
      ornament.position.set(0,halo?.869:.24,halo?-.325:-.253);
      (halo?parts.torso:parts.head).add(ornament);
      parts[accessory]=ornament;
    }
    return {root,parts,faces,face};
  }

  pose(rig,p,t) {
    p=ultimatePose(rig,p,t);
    rig.ultimateFrame=p.action===10?p:null;
    const cut=swordBeat(p);
    const j=rig.parts;
    if (!rig.previous) {
      rig.previous=Object.values(j).map(bone=>({bone,rotation:bone.quaternion.clone()}));
    }
    for (const joint of rig.previous) joint.rotation.copy(joint.bone.quaternion);
    j.right_hand.rotation.set(0,0,0);
    const dt=rig.dt ?? 1/60;
    const smooth=THREE.MathUtils.smoothstep;
    const gait=gaits[p.fighter];
    const oldSpeed=rig.walk || 0;
    rig.walk=THREE.MathUtils.lerp(oldSpeed,rig.speed || 0,ease(13,dt));
    rig.step=(rig.step || 0)+dt*(6+(gait.pace-6)*rig.walk);
    const cycle=Math.sin(rig.step)*rig.walk;
    const stride=cycle*.67*(rig.forward ?? 1);
    const lateral=cycle*(rig.side || 0);
    const brake=Math.max(0,rig.walk-(rig.speed || 0));
    const air=rig.air=THREE.MathUtils.lerp(rig.air || 0,p.airborne ? 1 : 0,ease(21,dt));
    const rise=smooth(p.vy || 0,-2,5)*air;
    const descend=air-rise;
    if (rig.wasAirborne && !p.airborne) {
      rig.landed=t;
      rig.landingWeight=.36+.84*smooth(-(rig.lastVy||0),1,12);
    }
    rig.lastVy=p.vy;
    rig.wasAirborne=p.airborne;
    const sinceLand=t-(rig.landed??-1);
    const landing=p.airborne || p.action || p.stunned?0:
      (rig.landingWeight||0)*smooth(sinceLand,0,.06)*(1-smooth(sinceLand,.06,.26));
    const breath=Math.sin(t*3.6);
    rig.bob=.014*breath+gait.bounce*Math.abs(cycle)-.115*landing-.05*brake;
    const phase=p.phase || 0;
    const contact=p.contact || .34;
    const load=phase/Math.max(.001,contact);
    const release=(phase-contact)/Math.max(.001,1-contact);
    const progress=smooth(load,0,1)*(1-smooth(release,0,1));
    const beat=cut?null:boxingBeat(p);
    const punch=beat ? beat.extend : p.action>=6
      ? smooth(load,.19,1.03)*(1-smooth(release,.08,1)) : p.action>=2 ? progress : 0;
    const wind=beat ? beat.coil : smooth(load,0,.48)*(1-smooth(load,.48,1));
    const activeSide=p.action === 3 ? -1 : 1;
    const block=p.blocking ? 1 : 0;
    const dash=p.action === 1;
    j.torso.position.z=0;
    j.torso.position.y=.72+rig.bob;
    j.torso.rotation.set(dash ? .27 : p.stunned ? -.20 : -punch*.12,activeSide*punch*.29,0);
    j.head.rotation.x=-j.torso.rotation.x*.7;
    j.left_arm.rotation.set(-.18-stride-block*.73-punch*(activeSide < 0 ? 1.39 : .4),0, -.12-block*.20);
    j.right_arm.rotation.set(-.18+stride-block*.73-punch*(activeSide > 0 ? 1.39 : .4),0, .12+block*.20);
    j.left_hand.rotation.x=-.38-block*.79+punch*.24;
    j.right_hand.rotation.x=-.38-block*.79+punch*.24;
    j.left_leg.rotation.x=stride+(p.airborne ? -.55 : 0);
    j.right_leg.rotation.x=-stride+(p.airborne ? .31 : 0);
    j.left_boot.rotation.x=Math.max(0,-stride*.8)+(p.airborne ? .3 : 0);
    j.right_boot.rotation.x=Math.max(0,stride*.8)+(p.airborne ? .36 : 0);
    const core=j.torso.rotation;
    const left=j.left_arm.rotation, right=j.right_arm.rotation;
    const spin=phase*phase*(3-2*phase)*tau;
    j.left_leg.rotation.z=-.09+.42*lateral;
    j.right_leg.rotation.z=.09-.42*lateral;
    if (!p.action && !p.stunned) {
      core.x=.09+.22*rig.walk-.25*brake+.19*rise+.36*landing;
      core.y=.13*cycle+.05*breath;
      core.z=.18*(rig.side || 0)*rig.walk;
      left.x=-.52-stride-.38*rise-.12*breath-.48*block;
      right.x=-.55+stride+.36*rise+.09*breath-.48*block;
      left.z-=.71*descend;
      right.z+=.71*descend;
      j.left_hand.rotation.x=-1.17-.23*block+.16*cycle;
      j.right_hand.rotation.x=-1.17-.23*block-.16*cycle;
      const crouch=.53*landing+.23*brake+.12*block;
      j.left_leg.rotation.x=stride-.94*rise-.33*descend-crouch;
      j.right_leg.rotation.x=-stride+.32*rise-.54*descend-crouch;
      j.left_boot.rotation.x=Math.max(0,stride)*1.28+.92*rise+.42*descend+1.55*crouch;
      j.right_boot.rotation.x=Math.max(0,-stride)*1.28+.71*rise+.65*descend+1.55*crouch;
    }
    if (dash) {
      const stride=Math.sin(Math.PI*phase);
      const lean=p.dashX*Math.cos(p.yaw)-p.dashZ*Math.sin(p.yaw);
      core.z=-lean*.55*stride;
      core.x=(p.dashKind==="back" ? -.35 : .5)*stride;
      j.left_leg.rotation.x=-.93*stride;
      j.right_leg.rotation.x=.73*stride;
      left.x=.8*stride;
      right.x=-.76*stride;
      if(p.kind==="dashPunch"){
        const jab=dashExtension(p);
        const coil=Math.sin(Math.PI*smooth(phase,0,.45));
        core.y=.53*coil-.92*jab;
        core.x=.48*stride-.21*jab;
        j.torso.position.y-=.084*coil;
        right.x=-.45+.87*coil-1.34*jab;
        right.y=-.26*jab;
        j.right_hand.rotation.x=-1.42*(1-jab);
        left.x=-.97+.45*jab;
        j.left_hand.rotation.x=-1.31;
        j.left_boot.rotation.x=.65*jab;
      }
    }
    if (p.stunned) {
      core.x=-.23-.065*Math.sin(t*18);
      j.left_arm.rotation.z=-.48;
      j.right_arm.rotation.z=.48;
    }
    if (!cut && p.action>=2 && p.action<=5) {
      left.x=-.49;
      right.x=-.49;
      j.left_hand.rotation.x=j.right_hand.rotation.x=-1.36;
      if (p.action===2) {
        left.x-=1.06*punch;
        j.left_hand.rotation.x+=1.31*punch;
        core.y=.37*punch;
      } else if (p.action===3) {
        core.y=.27*wind-.69*punch;
        right.x-=1.12*punch;
        j.right_hand.rotation.x+=1.32*punch;
        core.x=.16*punch;
      } else if (p.action===4) {
        core.y=-.49*wind+.84*punch;
        left.z=-.12-1.14*smooth(load,.06,.76)*(1-smooth(release,.09,.9));
        left.x-=.83*punch;
        j.left_hand.rotation.x=-1.36-.23*punch;
        core.z=.22*punch;
      } else {
        core.y=.74*wind-.96*punch;
        core.x=.29*punch;
        right.x=-.49+.62*wind-1.19*punch;
        j.right_hand.rotation.x=-1.19*(1-punch);
        left.z=-.12-.73*punch;
      }
    }
    j.head.rotation.y=0;
    if (beat) {
      const {turn,drive,carry}=beat;
      const lead=p.action===2 || p.action===4;
      const side=lead ? 1 : -1;
      const power=p.action===2 ? .48 : p.action===5 ? 1 : .78;
      const arm=lead ? left : right;
      const guard=lead ? right : left;
      const rear=lead ? j.right_leg : j.left_leg;
      const heel=lead ? j.right_boot : j.left_boot;
      const brace=lead ? j.left_leg : j.right_leg;
      const weight=power*(drive+.16*turn);
      core.y=side*(power*(.86*drive+.29*turn-.37*wind)+.29*carry);
      // The hook sweeps across the centerline after impact.
      if (p.action===4) arm.y=-.41*turn;
      core.x+=.16*weight-.07*wind;
      core.z+=side*(.09*weight-.13*wind);
      j.head.rotation.y=-.54*core.y;
      j.torso.position.y-=power*(.09*wind+.04*turn);
      rear.rotation.x+=.33*weight-.32*wind;
      heel.rotation.x+=.22*weight+.52*wind;
      brace.rotation.x-=.24*weight;
      guard.x-=.25*weight;
      arm.x+=.22*wind+.13*turn;
      guard.z-=side*.11*drive;
      arm.z+=side*.31*turn;
      if(p.fighter==="Vanguard"){
        core.y+=side*(.29*turn-.28*wind);
        core.x+=.18*drive;
        arm.z-=side*(.48*wind+.19*drive);
        guard.z-=side*.26*drive;
        j.torso.position.y-=.07*wind;
      }else if(p.fighter==="Arcanist"){
        arm.z-=side*.38*wind;
        guard.x+=.44*drive;
        guard.z-=side*.65*drive;
        core.y*=.75;
        if(p.action===5){
          guard.x=-.48-1.09*drive;
          j.left_hand.rotation.x=-.4+.31*drive;
          core.y*=.32;
        }
      }else if(p.action===5){
        arm.z-=side*.75*wind;
        core.y+=side*(.42*turn-.28*wind);
        core.x+=.19*turn;
      }
    }
    if (!p.action && !p.blocking && !p.stunned && !p.intro) {
      const run=rig.walk*(1-air);
      const phaseSwing=Math.sin(rig.step);
      const pump=phaseSwing*gait.swing;
      const lean=gait.lean*Math.max(.2,rig.forward ?? 1);
      core.x+=run*(lean-.31);
      core.y+=pump*run*.22;
      core.z+=p.fighter==="Arcanist" ? .27*phaseSwing*run : 0;
      j.torso.position.y-=run*(p.fighter==="Blade" ? .085 : .025);
      j.torso.position.x=run*phaseSwing*(p.fighter==="Arcanist" ? .11 : .025);
      left.x=THREE.MathUtils.lerp(left.x,gait.shoulder-pump,run);
      right.x=THREE.MathUtils.lerp(right.x,gait.shoulder+pump,run);
      left.z-=run*gait.spread;
      right.z+=run*gait.spread;
      j.left_hand.rotation.x=THREE.MathUtils.lerp(j.left_hand.rotation.x,gait.elbow-.25*pump,run);
      j.right_hand.rotation.x=THREE.MathUtils.lerp(j.right_hand.rotation.x,gait.elbow+.25*pump,run);
    } else {
      j.torso.position.x=0;
    }
    if (p.action>=6) {
      const k=p.kind, u=Math.sin(Math.PI*phase);
      const hit=contact>.02 ? punch : u;
      const coil=wind;
      const both=(lift,spread)=>{
        left.x=right.x=lift; left.z=-spread;right.z=spread;
        j.left_hand.rotation.x=j.right_hand.rotation.x=-.36;
      };
      switch(k){
        case "charge": case "meteor": case "pierce":
          core.x=.54*u; core.y=-.7*u; right.x=-.32-1.76*u; left.x=.74*u;
          j.right_hand.rotation.x=-.85*(1-u);j.left_leg.rotation.x=-1.12*u;j.right_leg.rotation.x=.8*u;
          break;
        case "upper":
          core.x=.55*coil-.35*hit;core.y=.46*coil-1.04*hit;
          right.x=-.51-2.22*hit;j.right_hand.rotation.x=-1.1+.38*hit;
          j.torso.position.y+=.21*hit-.19*coil;break;
        case "slam": case "quake":
          both(-.51-2.22*coil-.52*hit,.35*u);
          core.x=1.06*hit-.24*coil;j.torso.position.y-=.25*hit;
          j.left_leg.rotation.x-=.68*u; j.right_leg.rotation.x-=.45*u;break;
        case "flurry": {
          const wave=Math.cos(Math.PI*p.barrage);
          left.x=-.59-1.06*Math.max(0,wave);right.x=-.59-1.06*Math.max(0,-wave);
          core.y=.55*wave;core.x=.26; j.right_leg.rotation.x=-1.8*Math.max(0,1-Math.abs(p.barrage-4)*1.55);
          break;
        }
        case "wave":case "blink":
          right.x=-1.54*u;right.z=1.31*u;right.y=.75*coil-1.64*hit;
          core.y=1.18*coil-1.23*hit;core.z=.31*u;left.z=-.87*u;break;
        case "spin":
          core.y=spin;core.z=.31*u;both(-.15,1.5*u);j.torso.position.y+=.2*u;break;
        case "grab": both(-.55-1.12*u,.13);core.x=.31*hit-.23*u;break;
        case "counter": both(-1.19,.25);j.left_hand.rotation.x=j.right_hand.rotation.x=-1.35;core.y=.44;break;
        case "bolt":case "beam":case "snare":
          both(-.61-.91*hit,.64*coil+.11);j.torso.position.y+=.11*u;core.x=-.22*coil+.19*hit;break;
        case "repel":both(-.65,1.32*u);core.x=-.39*u;break;
        case "titan": {
          // Sink, draw the fists together, then drive the elbows apart.
          const gather=smooth(phase,0,.22)*(1-smooth(phase,.25,.49));
          const flare=smooth(phase,.24,.52)*(1-smooth(phase,.66,1));
          core.x=.54*gather-.36*flare;
          j.torso.position.y+=.088*flare-.18*gather;
          both(-.54-.73*gather+.27*flare,.18+.94*flare-.41*gather);
          j.left_hand.rotation.x=j.right_hand.rotation.x=-1.86+.49*flare;
          j.left_leg.rotation.x=j.right_leg.rotation.x=-.93*gather;
          j.left_boot.rotation.x=j.right_boot.rotation.x=1.36*gather;
          const roar=Math.sin(Math.PI*smooth(phase,.46,.92));
          core.y=.52*gather-.29*flare;
          left.x-=.92*roar;right.x-=.92*roar;
          left.z-=.34*roar;right.z+=.34*roar;
          j.left_leg.rotation.z-=.26*flare;j.right_leg.rotation.z+=.26*flare;
          j.head.rotation.y=.25*flare;
          break;
        }
        case "tempo": {
          // Draw across the hip, slash through the dash and turn into recovery.
          const draw=1-smooth(phase,.06,.28);
          const cut=smooth(phase,.065,.3)*(1-smooth(phase,.57,.97));
          const settle=smooth(phase,.23,.45)*(1-smooth(phase,.6,1));
          core.set(.65*draw+.29*cut,.97*draw-1.39*cut,-.33*cut);
          j.torso.position.y-=.14*draw+.12*settle;
          right.set(-.42*draw-1.71*cut,1.11*draw-1.46*cut,-.64*draw+.82*cut);
          left.set(-.61*draw+.81*cut,.21*draw,-1.28*cut);
          j.right_hand.rotation.x=-1.6*draw-.18*cut;
          j.left_leg.rotation.x=-.85*cut;
          j.left_boot.rotation.x=1.19*settle;
          j.right_leg.rotation.x=.79*cut;
          const returnCut=Math.sin(Math.PI*smooth(phase,.44,.89));
          core.y+=.97*returnCut;
          right.x-=.6*returnCut;
          right.y+=1.65*returnCut;
          right.z-=.89*returnCut;
          j.head.rotation.y=-core.y*.72;
          break;
        }
        case "colossus": {
          // Raise a knee, stamp the ground, brace behind both gauntlets.
          const knee=smooth(phase,0,.22)*(1-smooth(phase,.25,.42));
          const stamp=smooth(phase,.24,.45)*(1-smooth(phase,.51,.78));
          const brace=smooth(phase,.32,.62)*(1-smooth(phase,.78,1));
          j.right_leg.rotation.x=-1.56*knee-.63*stamp;
          j.right_boot.rotation.x=1.74*knee+1.05*stamp;
          j.left_leg.rotation.x=-.66*stamp;
          j.left_boot.rotation.x=1.08*stamp;
          j.torso.position.y+=.072*knee-.184*stamp;
          core.set(-.2*knee+.53*stamp,.47*knee-.23*brace,-.18*knee);
          both(-.47-1.71*knee-.52*brace,.23+.8*knee+.53*brace);
          j.left_hand.rotation.x=j.right_hand.rotation.x=-.83-1.11*brace;
          const lock=Math.sin(Math.PI*smooth(phase,.48,.94));
          left.z+=1.02*lock;right.z-=1.02*lock;
          j.left_leg.rotation.z-=.35*brace;j.right_leg.rotation.z+=.35*brace;
          core.x+=.17*lock;
          break;
        }
        case "nova": {
          const ascend=smooth(load,0,.81)*(1-smooth(release,0,.43));
          const cast=smooth(load,.8,1)*(1-smooth(release,.19,.96));
          const gather=Math.sin(Math.PI*smooth(load,0,.77));
          both(-.56-2.25*ascend+.42*cast,.23+.8*gather+1.1*cast);
          j.left_hand.rotation.x=j.right_hand.rotation.x=-.79*(1-ascend);
          j.torso.position.y+=.48*ascend-.13*cast;
          j.left_leg.rotation.x=-.72*ascend;
          j.left_boot.rotation.x=1.23*ascend;
          j.right_leg.rotation.x=.28*ascend;
          const open=Math.sin(Math.PI*smooth(phase,.46,.95));
          core.set(-.32*ascend+.47*cast,.64*gather-.37*open,.12*gather);
          left.z-=.88*open;right.z+=.88*open;
          j.torso.position.y+=.15*open;
          j.head.rotation.y=-core.y*.72;
          break;
        }
      }
    }
    if (!p.action && !block && !p.stunned) {
      const idle=1-rig.walk;
      // Preserve the reference silhouette at rest, blending into the run.
      const moving=1-idle;
      core.x*=moving;core.y*=moving;core.z*=moving;
      j.head.rotation.y=-core.y*.55;
      for(const side of [-1,1]){
        const arm=side<0?left:right;
        const hand=side<0?j.left_hand:j.right_hand;
        const leg=side<0?j.left_leg:j.right_leg;
        arm.x=arm.x*moving+side*.024*breath*idle;
        arm.z=arm.z*moving+side*.012*idle;
        hand.rotation.x*=moving;
        leg.rotation.z*=moving;
      }
    }
    if(cut){
      const {yaw,pitch,reach,side,recover}=cut;
      const heavy=p.action===5;
      core.set(.11+.21*reach+.26*(heavy?release:0)*(1-recover),yaw*.47,-.14*side*reach);
      right.set(-.56-1.19*reach-.71*pitch,.18*yaw,.21+.27*yaw);
      left.set(-.76+.87*reach,0,-.35-.54*reach);
      j.left_hand.rotation.x=-1.16;
      j.head.rotation.y=-core.y*.74;
      j.left_leg.rotation.x=-.46*reach;
      j.left_boot.rotation.x=.68*reach;
      j.right_leg.rotation.x=.22*reach;
      j.torso.position.y=.72-.105*reach;
    }
    const clock=t+(rig.offset||0);
    if(j.halo){
      j.halo.rotation.z=clock*(this.reducedMotion?0:.57);
      j.halo.position.y=.86+(this.reducedMotion?0:.033*Math.sin(clock*2.6));
    }
    if(j.tails) j.tails.rotation.set(.34*rig.walk+.4*punch,0,this.reducedMotion?0:.21*Math.sin(clock*5));
    const profile=idleStyles[p.fighter];
    const cycleTime=clock%profile.period;
    const pulse=(a,b,c,d)=>smooth(cycleTime,a,b)*(1-smooth(cycleTime,c,d));
    const gesture=pulse(.65,1.28,1.78,2.43);
    const resting=!p.action && !block && !p.stunned && !p.airborne && p.health!==0 && !(p.fall<1);
    const idle=resting && p.moveState!=="Sliding"?(1-rig.walk)*(1-air):0;
    const blink=clock%profile.blink;
    const mood=p.health===0 || p.hitAge<.21 || p.fall<1?"hurt":p.action===10?"ultimate":
      p.action || block || p.stunned?"focus":blink>profile.blink-.125?"blink":
      idle>.65 && gesture>.7?"gesture":"rest";
    if(rig.mood!==mood){
      rig.mood=mood;
      rig.face.geometry=rig.faces[mood];
    }
    let nod=0;
    j.head.rotation.z=0;
    if(idle>0){
      const amount=idle*(this.reducedMotion?.25:1);
      const flourish=gesture*amount;
      const wave=Math.sin(clock*profile.pace)*amount;
      const slow=Math.cos(clock*profile.pace*.5)*amount;
      switch(p.fighter){
        case "Brawler": {
          const guard=amount*(.95+.18*Math.sin(clock*5.6));
          const tap=pulse(.86,1.12,1.19,1.43)+pulse(1.43,1.6,1.66,1.93);
          left.x-=.47*guard+.49*flourish;
          right.x-=.36*guard+.42*flourish;
          j.left_hand.rotation.x-=.97*guard+.39*flourish;
          j.right_hand.rotation.x-=1.23*guard+.37*flourish;
          left.z+=.68*tap*amount;right.z-=.68*tap*amount;
          core.y+=.14*slow;
          j.torso.position.x+=.046*slow;
          j.torso.position.y+=.024*wave;
          nod=.115*flourish+.035*wave;
          break;
        }
        case "Blade":
          // Sweep the sword out to the side, inspect the edge and lower it.
          right.x-=.17*amount+.41*flourish;
          right.z+=.075*amount+.34*flourish;
          j.right_hand.rotation.x+=.08*amount+.60*flourish+.055*wave;
          j.right_hand.rotation.y+=1.14*amount-.53*flourish;
          left.x+=.16*amount-.12*wave;
          core.y-=.22*amount+.14*flourish;
          core.z+=.04*slow;
          j.head.rotation.y+=.19*amount+.39*flourish;
          nod=.14*flourish;
          break;
        case "Vanguard": {
          j.left_leg.rotation.z-=.105*amount;j.right_leg.rotation.z+=.105*amount;
          const roll=flourish*Math.sin((cycleTime-.65)*4);
          left.z-=.12*amount+.25*flourish;
          right.z+=.12*amount+.25*flourish;
          left.x-=.15*amount+.4*roll;
          right.x-=.15*amount-.4*roll;
          j.left_hand.rotation.x-=.32*amount+.53*flourish;
          j.right_hand.rotation.x-=.32*amount+.53*flourish;
          core.y+=.14*roll;core.x+=.055*wave;
          j.head.rotation.z+=.21*roll;
          nod=-.1*amount+.12*flourish;
          break;
        }
        case "Arcanist":
          j.torso.position.y+=.066*amount+.061*wave;
          left.z-=.33*amount+.14*slow;right.z+=.26*amount+.24*flourish;
          left.x-=.18*amount+.12*wave;right.x-=.25*amount+.54*flourish;
          j.left_hand.rotation.x-=.28*amount;
          j.right_hand.rotation.x-=.49*amount+.49*flourish;
          j.head.rotation.z=.1*slow;
          j.head.rotation.y=.27*flourish;
          nod=-.16*flourish;
          break;
      }
    }
    const age=p.hitAge ?? 10;
    const recoil=(p.impact || 0)*Math.sin(Math.min(1,age/.38)*Math.PI)*Math.exp(-age*3);
    if (recoil>0) {
      core.x+=p.lean*recoil*.85;
      core.y+=p.twist*recoil*.93;
      core.z-=p.twist*recoil*.52;
      j.torso.position.y-=recoil*.12;
      left.x-=recoil*.61;
      right.x-=recoil*.43;
    }
    if (p.health===0) {
      const collapse=smooth(2.6-p.respawn,0,.42);
      core.x=-1.47*collapse;
      j.torso.position.y=.72-.51*collapse;
      left.z=-collapse;
      right.z=.92*collapse;
    } else if (p.fall<1) {
      const smooth=THREE.MathUtils.smoothstep;
      const drop=smooth(p.fall,0,.3)*(1-smooth(p.fall,riseStart,1));
      const bounce=Math.sin(Math.PI*smooth(p.fall,.3,.52));
      const fold=Math.sin(Math.PI*smooth(p.fall,riseStart,1));
      const sign=p.lean>0 ? 1 : -1;
      core.x=sign*drop*(1.54-.14*bounce)-.36*fold;
      core.z=-p.twist*.32*drop;
      core.y=p.twist*.25*drop;
      j.torso.position.y=.72-.51*drop+.07*bounce-.13*fold;
      left.z=-1.1*drop;
      right.z=.86*drop;
      left.x=-.74*fold;
      right.x=-1.12*fold;
      j.left_leg.rotation.x=-.54*drop-.94*fold;
      j.right_leg.rotation.x=-.23*drop-.51*fold;
      j.left_boot.rotation.x=.72*drop+1.1*fold;
      j.right_boot.rotation.x=.4*drop+.68*fold;
      // Let each limb settle at a different rate after the initial impulse.
      const age=Math.min(1,p.hitAge || 0);
      const swing=Math.exp(-3.7*age)*drop*(this.reducedMotion?0:1);
      left.z-=swing*(.8+.5*Math.sin(18*age));
      right.z+=swing*(.65+.6*Math.sin(21*age));
      j.left_leg.rotation.z-=swing*.58;
      j.right_leg.rotation.z+=swing*.39;
      j.left_boot.rotation.x+=swing*Math.sin(16*age);
      j.right_boot.rotation.x+=swing*Math.sin(20*age+.8);
    }
    const flip=!p.action && !block && !p.stunned && p.health!==0 && !(p.fall<1)
      ?animateTravel(rig,p,t,this.reducedMotion):0;
    if(landing && !block){
      core.x+=.5*landing;
      left.x+=.66*landing;right.x+=.72*landing;
      left.z-=.53*landing;right.z+=.53*landing;
    }
    if(dash && p.kind!=="dashPunch"){
      const burst=Math.sin(Math.PI*smooth(phase,0,1));
      const side=p.dashX*Math.cos(p.yaw)-p.dashZ*Math.sin(p.yaw);
      core.y-=side*.43*burst;
      j.torso.position.y-=.13*burst;
      j.left_leg.rotation.z+=side*.7*burst;
      j.right_leg.rotation.z-=side*.48*burst;
      j.right_boot.rotation.x+=burst*.8;
      left.z-=.56*burst;right.z+=.56*burst;
    }
    j.head.rotation.x=nod-core.x*(p.fall<1 ? .16 : .55);
    core.x+=flip;
    // Blend translations too, especially when a confirmed hit cancels into a skill.
    const blend=ease(cut ? 95 : beat ? 39 : flip || p.moveState==="Vaulting" ? 32 : p.action>=2 ? 27 : 18,dt);
    rig.chest ??= j.torso.position.clone();
    j.torso.position.copy(rig.chest.lerp(j.torso.position,blend));
    for (const {bone,rotation} of rig.previous) bone.quaternion.slerp(rotation,1-blend);
    // Compensate for shoulder interpolation as the blade crosses the hit marker.
    if(cut){
      const weight=1-smooth(Math.abs(phase-contact),.02,.16);
      const grip=rig.grip??=new THREE.Quaternion();
      const target=rig.edge??=new THREE.Euler();
      target.set(-cut.pitch-.09,cut.yaw,-.33*cut.side*cut.reach,"YXZ");
      grip.multiplyQuaternions(j.torso.quaternion,j.right_arm.quaternion).invert()
        .multiply(j.right_hand.quaternion.setFromEuler(target));
      const previous=rig.gripPrevious??=rig.previous.find(entry=>entry.bone===j.right_hand);
      j.right_hand.quaternion.copy(grip).slerp(previous.rotation,(1-blend)*(1-weight));
    }
  }

  sync(state,id,dt,first) {
    const seen=this.scratch?.seen??new Set();
    seen.clear();
    for (const p of state.players) {
      seen.add(p.id);
      const old=this.views.get(p.id);
      if(old && old.key!==p.fighter){
        this.scene.remove(old.root,old.marker);
        old.marker.material.dispose();
        old.material.dispose();
        this.views.delete(p.id);
      }
      if (!this.views.has(p.id)) {
        const rig=this.assemble(p.fighter);
        rig.key=p.fighter;
        // Offset identical fighters so a bot crowd never blinks in unison.
        rig.offset=[...String(p.id)].reduce((seed,c)=>(seed*31+c.charCodeAt(0))%997,0)*.173;
        rig.material=this.costume.clone();
        rig.root.traverse(o=>{if(o.isMesh) o.material=rig.material;});
        rig.marker=new THREE.Mesh(footShape,new THREE.MeshBasicMaterial({color:fighters[p.fighter].color,
          transparent:true,opacity:.20,depthWrite:false}));
        rig.marker.rotation.x=-Math.PI/2;
        this.scene.add(rig.root,rig.marker);
        this.views.set(p.id,rig);
      }
      const rig=this.views.get(p.id);
      const moving=rig.spawn===p.spawn && p.walking && !p.airborne && p.action!==1;
      const dx=moving ? p.runX : 0;
      const dz=moving ? p.runZ : 0;
      const distance=Math.hypot(dx,dz);
      rig.speed=moving ? Math.min(1,distance/fighters[p.fighter].speed) : 0;
      if (distance>.005) {
        rig.forward=(dx*Math.sin(p.yaw)+dz*Math.cos(p.yaw))/distance;
        rig.side=(dx*Math.cos(p.yaw)-dz*Math.sin(p.yaw))/distance;
      }
      const alpha=rig.spawn!==p.spawn || (state.interpolated && p.id!==id) ? 1 : ease(p.id===id?40:21,dt);
      if (rig.spawn!==p.spawn) rig.spawnTime=state.time;
      rig.spawn=p.spawn;
      rig.root.position.lerp((this.scratch?.position??vector()).set(p.x,p.y,p.z),p.frozen?1:alpha);
      rig.root.rotation.y += turn(rig.root.rotation.y,p.yaw)*(p.frozen?1:alpha);
      const scale=p.health>0 ? .84+.16*THREE.MathUtils.smoothstep(state.time-rig.spawnTime,0,.23)
        : THREE.MathUtils.smoothstep(p.respawn,1.62,2.02);
      rig.root.scale.setScalar(scale*bodyScale);
      rig.root.visible=scale>0 && !(first && p.id === id);
      rig.marker.visible=rig.root.visible && !p.airborne;
      rig.marker.position.copy(rig.root.position);
      rig.marker.position.y+=.052;
      const flash=p.hitAge<.1;
      rig.material.emissive.set(flash?0xffffff:fighters[p.fighter].color);
      rig.material.emissiveIntensity=flash?.72*(1-THREE.MathUtils.smoothstep(p.hitAge,.025,.1)): p.power?.25+.12*Math.sin(state.time*9):0;
      rig.marker.scale.setScalar(p.power?1.8:1);
      rig.marker.material.opacity=p.power ? .52+.15*Math.sin(tau*state.time) : .2;
      const far=p.bot && rig.root.position.distanceToSquared(this.camera.position)>225;
      if (far!==rig.far) {
        rig.far=far;
        rig.root.traverse(obj=>{ if (obj.isMesh) obj.castShadow=!far; });
      }
      rig.elapsed=(rig.elapsed || 0)+dt;
      if (!far || rig.elapsed>=1/30) {
        rig.dt=rig.elapsed;
        rig.elapsed=0;
        const stride=Math.floor(rig.step/Math.PI);
        if(!p.frozen || !rig.wasFrozen) this.pose(rig,p,state.time);
        rig.wasFrozen=p.frozen;
        if(p.id===id && moving && !p.frozen && Math.floor(rig.step/Math.PI)!==stride)
          this.sound?.play("step");
        if(!this.reducedMotion && !far && rig.root.visible && !p.frozen && p.fighter==="Arcanist" &&
            p.kind==="m1" && p.phase<.7 && state.time>=(rig.nextRune||0) && this.effects.length<90){
          rig.nextRune=state.time+.033;
          const hand=p.action%2?rig.parts.right_hand:rig.parts.left_hand;
          const mote=new THREE.Mesh(rockShape,new THREE.MeshBasicMaterial({
            color:0x58ffe0,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}));
          mote.position.copy(hand.localToWorld(vector(0,-.27,.06)));
          this.scene.add(mote);
          this.effects.push({mesh:mote,age:0,life:.145,scale:.099,target:.012});
        }
        if(!this.reducedMotion && !far && rig.root.visible && p.action===1 &&
            Math.hypot(p.runX,p.runZ)>5 && state.time>=(rig.nextGhost||0) && this.effects.length<95){
          rig.nextGhost=state.time+motion.ghostInterval;
          const ghost=rig.root.clone();
          const material=new THREE.MeshBasicMaterial({color:fighters[p.fighter].color,
            transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false});
          ghost.traverse(part=>{
            if(part.isMesh){part.material=material;part.castShadow=part.receiveShadow=false;}
          });
          this.scene.add(ghost);
          // Geometry stays shared with the live fighter. Only the tint belongs to this echo.
          ghost.material=material;
          this.effects.push({mesh:ghost,age:0,life:motion.ghostLife,scale:ghost.scale.x,target:ghost.scale.x,opacity:.18});
        }
      }
    }
    for (const [key,rig] of this.views) {
      if (seen.has(key)) continue;
      this.scene.remove(rig.root,rig.marker);
      rig.marker.material.dispose();
      rig.material.dispose();
      this.views.delete(key);
    }
  }

  event(event,me) {
    const {type,x,y,z,yaw,action,fighter,id}=event;
    const color=type === "parry" ? 0x78ffe6 : type === "guard" ? 0x9cf8ff : type === "break" ? 0xffdc81 :
      type==="hit" && event.element ? fighters[event.element].color :
      type === "hit" || type === "ko" ? 0xffb173 : fighters[fighter].color;
    const ring = (shape,life,scale,target,vertical = false) => {
      const material=new THREE.MeshBasicMaterial({color,side:THREE.DoubleSide,transparent:true,
        opacity:.8,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false});
      const mesh=new THREE.Mesh(shape,material);
      mesh.position.set(x,y+(vertical ? 1.03 : .064),z);
      mesh.rotation.x=vertical ? 0 : -Math.PI/2;
      if (vertical) mesh.rotation.y=event.direction ?? yaw;
      mesh.scale.setScalar(scale);
      this.scene.add(mesh);
      mesh.renderOrder=vertical?3:1;
      this.effects.push({mesh,age:0,life,scale,target});
      return mesh;
    };
    if(type==="debug"){
      const mesh=ring(barShape,.085,1,1,true);
      mesh.material.color.set(0xff253f);
      mesh.material.blending=THREE.NormalBlending;
      if(event.width) mesh.translateZ(event.r/2);
      Object.assign(this.effects.at(-1),{opacity:.22,stretch:vector(event.width||2*event.r,
        event.width?2.1:2*event.r,event.width?event.r:2*event.r)});
      return;
    }
    const k=event.kind;
    const shape=(geo,life,start,end,opacity=.65)=>{
      const mesh=ring(geo,life,start,end,true);
      const fx=this.effects.at(-1);
      fx.opacity=opacity;
      return mesh;
    };
    if(["jump","doubleJump","wallKick","vault","slide","roll","land","dash"].includes(type)){
      if(type==="dash" || type==="doubleJump" || type==="wallKick"){
        ring(ringShape,.23,.35,1.27);
        if(type==="doubleJump") this.effects.at(-1).rise=-.55;
      }
      if(this.reducedMotion) return;
      if(event.who===me){
        if(type==="doubleJump") this.motionKick=motion.jumpKick;
        if(type==="land") this.motionKick=-motion.landingDip*event.impact;
      }
      const streak=type==="dash" || type==="slide" || type==="roll";
      for(let n=0;n<6;n++){
        const a=n*tau/6;
        const mesh=shape(streak?barShape:orbShape,.17+n*.018,.09,.01,.38);
        mesh.position.set(x+.34*Math.sin(a),y+(type==="dash"?.26+n*.18:.09),z+.34*Math.cos(a));
        const fx=this.effects.at(-1);
        if(streak){
          mesh.rotation.y=event.direction??yaw;
          fx.stretch=vector(.015,.015,.45+.09*n);
          fx.velocity=vector(-Math.sin(mesh.rotation.y)*3,0,-Math.cos(mesh.rotation.y)*3);
          fx.gravity=0;
        }else{
          fx.velocity=vector(Math.sin(a)*1.65,type==="doubleJump"?-1:.86,Math.cos(a)*1.65);
          fx.gravity=4;
        }
      }
      return;
    }
    if (type==="burst") {
      for(const fx of this.effects) if(fx.projectile===event.who) fx.age=fx.life;
      ring(ringShape,.32,.18,event.r);
      shape(orbShape,.23,.24,event.r,.43);
      return;
    }
    if(type==="ultimate"){
      if(!this.reducedMotion) this.impacts.push(event,me);
      // Visual accents continue through recovery without extending hit windows.
      if(k==="titan"){
        for(let i=0;i<12;i++){
          const angle=i*tau/12;
          const flame=shape(barShape,.52+i%3*.1,1,1,.82);
          flame.position.set(x+Math.sin(angle)*.72,y+.15,z+Math.cos(angle)*.72);
          Object.assign(this.effects.at(-1),{stretch:vector(.042,.75+.17*(i%4),.043),
            velocity:vector(Math.sin(angle)*.35,5+i%3,Math.cos(angle)*.35),delay:.13});
        }
        for(const side of [-1,1]){
          const helix=ring(swipeShape,.83,.42,1.4);
          helix.rotation.z=side*Math.PI/2;
          Object.assign(this.effects.at(-1),{spin:side*8,rise:2.25,delay:.12});
        }
      } else if(k==="colossus"){
        for(let i=0;i<10;i++){
          const angle=i*tau/10;
          const shard=shape(rockShape,.76,1,1,.92);
          shard.position.set(x+Math.sin(angle)*1.22,y+.08,z+Math.cos(angle)*1.22);
          shard.rotation.z=.31*Math.sin(i*2);
          Object.assign(this.effects.at(-1),{stretch:vector(.17,.26+.09*(i%3),.15),
            velocity:vector(Math.sin(angle)*1.6,3.2+i%3,Math.cos(angle)*1.6),delay:.19,gravity:15});
        }
        for(let i=0;i<2;i++){
          ring(ringShape,.53,.35,3.85+i*.8);
          this.effects.at(-1).delay=.19+i*.08;
        }
      } else if(k==="nova"){
        for(const side of [-1,1]){
          const orbit=ring(swipeShape,.8,3.75,.41);
          orbit.rotation.x=-1.24;
          orbit.rotation.z=side*1.57;
          Object.assign(this.effects.at(-1),{spin:side*7,rise:2.82,persist:true});
        }
        const star=shape(orbShape,.79,.08,.76);
        star.position.y=y+2;
        Object.assign(this.effects.at(-1),{rise:1.14,persist:true});
      }
    }
    if (type==="ultimate" || type==="windup") {
      if (k==="nova" || k==="beam"){
        const size=k==="nova"?event.r:.53;
        shape(orbShape,event.life,.09,size,.23);
        this.effects.at(-1).telegraph=true;
        ring(ringShape,event.life,size,size);
        this.effects.at(-1).persist=true;
      } else if(k==="counter") {
        ring(ringShape,1.2,.87,1.27,true);
      } else ring(ringShape,Math.max(.15,event.life),1,.18);
      return;
    }
    if(type==="swing"){
      if(k==="m1" && fighter==="Arcanist" && action===5){
        ring(ringShape,.24,.2,1.4,true).translateZ(.94);
      }
      if(k==="snare"){
        for(let i=0;i<3;i++){
          const r=event.r*(1-i*.22);
          const rune=ring(i===1?swipeShape:ringShape,3,r,r);
          rune.position.y+=.025*i;
          Object.assign(this.effects.at(-1),{persist:true,spin:i===1?3:0});
        }
      } else if(k==="wave"||k==="bolt"){
        const mesh=shape(k==="bolt"?orbShape:swipeShape,event.life,k==="bolt"?.34:1.25,k==="bolt"?.42:1.25);
        if(k==="wave") mesh.rotation.set(-1.35,0,-yaw,"YXZ");
        Object.assign(this.effects.at(-1),{projectile:event.who,from:mesh.position.clone(),to:vector(event.tx,y+1,event.tz),persist:true});
      } else if(k==="beam"||k==="quake"||k==="tempo"){
        const d=Math.hypot(event.tx-x,event.tz-z);
        for(let i=0;i<2;i++){
          const mesh=shape(barShape,.29,1,1,i?.85:.32);
          mesh.position.set((x+event.tx)/2,y+(k==="quake"?.23:1.03),(z+event.tz)/2);
          const w=(event.width||1)*(i?.27:1);
          if(i) mesh.material.color.set(0xffffff);
          this.effects.at(-1).stretch=vector(w,w*.64,d);
        }
        if(k==="tempo"){
          ring(swipeShape,.25,.5,event.r);
          for(let i=1;i<=5;i++){
            const slash=shape(swipeShape,.33,.32,1.8);
            slash.position.set(x+(event.tx-x)*i/5,y+1,z+(event.tz-z)*i/5);
            slash.rotation.z=i%2?.64:-.84;
            Object.assign(this.effects.at(-1),{delay:i*.033,spin:i%2?6:-6});
          }
        }
      } else if(k==="upper"){
        for(let i=-2;i<=2;i++){
          const ray=shape(barShape,.33,1,1);
          ray.position.set(x+Math.sin(yaw)*1.3+i*.19,y+1.3,z+Math.cos(yaw)*1.3);
          Object.assign(this.effects.at(-1),{stretch:vector(.08,2.3,.08),velocity:vector(0,6,0)});
        }
      } else if(["nova","repel","slam","spin","colossus","titan"].includes(k)){
        ring(ringShape,.45,.22,event.r||2.5);
        ring(ringShape,.32,.38,event.r||2).position.y+=.61;
        if(k==="nova") shape(orbShape,.44,.32,event.r,.37);
      } else {
        const group=new THREE.Group();
        group.position.set(x,y+1.16,z);
        group.rotation.y=yaw;
        const mesh=ring(swipeShape,.18,.9,fighter==="Blade"?2.22:1.56);
        mesh.position.set(0,0,.48);
        if(fighter==="Blade" && k==="m1"){
          group.rotateZ([.44,.59,0,1.36][action-2]);
          mesh.rotation.set(Math.PI/2,0,.08);
          this.effects.at(-1).spin=action===3?-4:4;
        }else mesh.rotation.set(-1.18,0,(event.beat||action)%2?1.16:.13);
        group.add(mesh);
        this.scene.add(group);
        this.effects.at(-1).group=group;
      }
      return;
    }

    ring(ringShape,type === "ko" ? .65 : .3,.33,type === "ko" ? 3 : 1.08,true);
    if (type === "ko") ring(ringShape,.72,.52,3.8);
    const count=type === "ko" ? 22 : type === "guard" ? 7 : 12;
    for (let i=0;i<count;i++) {
      const a=event.direction===undefined ? id*2.34+i*2.398 :
        event.direction+Math.sin(id*2.34+i*2.398)*1.16;
      const spark=new THREE.Mesh(sparkShape,new THREE.MeshBasicMaterial({color,transparent:true,
        depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false}));
      spark.position.set(x,y+1.08,z);
      this.scene.add(spark);
      this.effects.push({mesh:spark,age:0,life:.24+(i%5)*.045,scale:1.1,target:.22,
        velocity:vector(Math.sin(a)*(2.6+i%4),1.3+(i%6)*.56,Math.cos(a)*(2.6+i%4))});
    }
    if (!this.reducedMotion) (this.impacts ??= new ImpactCamera()).push(event,me);
  }

  updateEffects(dt) {
    for (let i=this.effects.length-1;i>=0;i--) {
      const effect=this.effects[i];
      let elapsed=dt;
      if(effect.delay>0){
        effect.delay-=dt;
        effect.mesh.visible=false;
        if(effect.delay>0) continue;
        elapsed=-effect.delay;
        effect.mesh.visible=true;
      }
      effect.age+=elapsed;
      if (effect.age>=effect.life) {
        this.scene.remove(effect.group || effect.mesh);
        if (effect.owned) effect.mesh.geometry.dispose();
        effect.mesh.material.dispose();
        this.effects.splice(i,1);
        continue;
      }
      const t=effect.age/effect.life;
      effect.mesh.scale.setScalar(THREE.MathUtils.lerp(effect.scale,effect.target,1-(1-t)**2));
      effect.mesh.material.opacity=(effect.persist?.78:(1-t)**1.6)*(effect.opacity??.86);
      if(effect.stretch) effect.mesh.scale.copy(effect.stretch);
      if(effect.telegraph) {
        effect.mesh.scale.setScalar(effect.target*t);
        effect.mesh.material.opacity=.18;
      }
      if(effect.rise) effect.mesh.position.y+=effect.rise*elapsed/effect.life;
      if(effect.spin) effect.mesh.rotation.z+=elapsed*effect.spin;
      if(effect.to) effect.mesh.position.lerpVectors(effect.from,effect.to,t);
      if (effect.wave) {
        effect.mesh.scale.setScalar(t*effect.target);
        effect.mesh.material.opacity=.62*(1-t**8);
      }
      if (effect.velocity) {
        effect.mesh.position.addScaledVector(effect.velocity,elapsed);
        effect.velocity.y-=(effect.gravity??12)*elapsed;
        if(!effect.stretch) effect.mesh.rotation.x+=elapsed*7;
      }
    }
  }

  draw(state,id,look,dt,t,selected) {
    dt=Math.min(dt,motion.maxFrame);
    // Change resolution only after sustained frame pressure, with headroom for recovery.
    if (state?.players.length>12 && dt>0) {
      this.frameCost=THREE.MathUtils.lerp(this.frameCost ?? dt,dt,ease(2,dt));
      if (t>(this.nextSample ?? 0)) {
        this.nextSample=t+2;
        const old=this.pixelBudget ?? 2100000;
        const factor=this.frameCost>.021 ? .76 : this.frameCost<.0175 ? 1.12 : 1;
        this.pixelBudget=THREE.MathUtils.clamp(old*factor,750000,2100000);
        if (old!==this.pixelBudget) this.resize();
      }
    } else if (this.pixelBudget) {
      this.pixelBudget=this.frameCost=undefined;
      this.resize();
    }
    this.cutscene=null;
    let me=state?.players.find(p=>p.id === id);
    const first=Boolean(look.first && me?.health>0);
    for (const rig of this.views.values()) rig.root.visible=Boolean(me);
    for (const [key,rig] of Object.entries(this.menuModels)) {
      rig.root.visible=!me && key===selected;
      if (!rig.root.visible) continue;
      rig.dt=dt;
      rig.root.position.set(-.32,0,-.22);
      rig.root.rotation.y=2.48+Math.sin(t*.68)*.095;
      this.pose(rig,{fighter:key,action:0},t);
    }
    if (me) {
      this.sync(state,id,dt,first);
      const p=this.views.get(id).root.position;
      const yaw=look.yaw,pitch=look.pitch;
      const {focus,aim,forward,ideal,target,from,to}=this.scratch;
      forward.set(Math.sin(yaw),0,Math.cos(yaw));
      this.crouch=THREE.MathUtils.lerp(this.crouch||0,me.moveState==="Sliding"?.55:0,ease(19,dt));
      focus.copy(p);
      focus.y+=bodyScale*(first ? 1.59 : 1.34)-this.crouch;
      aim.set(forward.x*Math.cos(pitch),Math.sin(pitch),forward.z*Math.cos(pitch));
      this.boom=THREE.MathUtils.lerp(this.boom??4.15,look.distance??4.15,ease(12,dt));
      ideal.copy(focus).addScaledVector(first?forward:aim,first?.075:-this.boom);
      if(!first) ideal.y+=.98+.16*(this.boom-4.15);
      ideal.y=THREE.MathUtils.clamp(ideal.y,.33,Math.max(5.47,focus.y+2));
      // Pull in immediately at a wall, ease out only after clearing it.
      const clip=first?1:occlusion(this.map,focus.toArray(from),ideal.toArray(to),.20,true);
      const limit=clip<1?Math.max(0,clip-.035):1;
      this.armFraction=first?1:Math.min(limit,THREE.MathUtils.lerp(this.armFraction??1,limit,ease(16,dt)));
      if(!first) ideal.lerpVectors(focus,ideal,this.armFraction);
      if (!first && ideal.distanceTo(focus)<.66) this.views.get(id).root.visible=false;
      const [kickX,kickY,roll]=this.impacts.sample(dt);
      ideal.x+=Math.cos(yaw)*kickX;
      ideal.z-=Math.sin(yaw)*kickX;
      this.motionKick=(this.motionKick||0)*Math.exp(-13*dt);
      this.kickOffset=THREE.MathUtils.lerp(this.kickOffset||0,this.motionKick,ease(32,dt));
      ideal.y+=kickY+this.kickOffset;
      this.camera.position.copy(ideal);
      this.camera.lookAt(target.copy(first?ideal:focus).addScaledVector(aim,first?1:3.5));
      const lean=me.moveState==="WallRunning" && !this.reducedMotion?me.wallSide*motion.wallRoll:0;
      this.wallRoll=THREE.MathUtils.lerp(this.wallRoll||0,lean,ease(10,dt));
      this.camera.rotateZ(roll+this.wallRoll);
      const speed=Math.hypot(me.runX,me.runZ);
      const boost=me.action===1?motion.dashFov:motion.speedFov*THREE.MathUtils.smoothstep(speed,5,10);
      const fov=(first?70:57)+(this.reducedMotion?0:boost);
      this.camera.fov=THREE.MathUtils.lerp(this.camera.fov,fov,ease(11,dt));
      const actor=this.views.get(id);
      if(actor.ultimateFrame && !this.reducedMotion && me.health && !me.stunned &&
          actor.ultimateFrame.spawn===me.spawn && directUltimate(this.camera,actor,this.map)){
        this.cutscene=actor.ultimateFrame;
      }
      me=actor.ultimateFrame??me;
      for (const [key,hand] of Object.entries(this.hands)) {
        hand.group.visible=first && !this.cutscene && me.fighter===key;
        if (!hand.group.visible || me.frozen) continue;
        const rig=this.views.get(id);
        const gait=gaits[key];
        const pump=Math.sin(rig.step)*rig.walk*gait.swing;
        const walk=pump*(this.reducedMotion ? .016 : .046);
        hand.group.position.set(Math.cos(rig.step)*rig.walk*.018,rig.bob*.53-.055*rig.air,0);
        hand.group.rotation.z=.09*rig.air+.04*walk;
        const cut=swordBeat(me);
        const beat=cut?null:boxingBeat(me);
        const strike=beat ? beat.extend : me.action===1 ? dashExtension(me)
          : me.action>1 ? Math.sin(Math.PI*me.phase) : 0;
        const both=me.action>=7 || me.blocking;
        hand.left.position.set(-.32, -.205+walk+(both ? .12 : 0),-.43-(me.action===2 || me.action===4 || both ? strike*.35 : 0));
        hand.right.position.set(.32,-.205-walk+(both ? .12 : 0),-.43-(me.action!==2 && me.action!==4 ? strike*.36 : 0));
        if (beat) {
          const lead=me.action===2 || me.action===4;
          const glove=lead ? hand.left : hand.right;
          const sweep=me.action===4 ? .42 : .23;
          glove.position.x+=(lead ? 1 : -1)*(sweep*strike+.16*beat.turn-.08*beat.coil);
          glove.position.y+=.12*strike-.065*beat.coil-.06*beat.turn;
          glove.position.z+=.09*beat.coil-.06*beat.turn;
        }
        if(me.kind==="dashPunch"){
          hand.right.position.x-=strike*.24;
          hand.right.position.y+=strike*.16;
          hand.left.position.y+=strike*.06;
        }
        const arms=this.views.get(id).parts;
        hand.boot.visible=me.kind==="flurry" && me.barrage>3.45 && me.barrage<4.55;
        if(hand.boot.visible){
          hand.boot.position.set(.11,-.36,-.59);
          hand.boot.rotation.set(1.5,Math.PI,0);
        }
        if (me.action>=6) {
          hand.left.position.y+=.14*Math.sin(-arms.left_arm.rotation.x);
          hand.right.position.y+=.14*Math.sin(-arms.right_arm.rotation.x);
          hand.left.position.z+=.18*arms.left_arm.rotation.x;
          hand.right.position.z+=.18*arms.right_arm.rotation.x;
        }
        if(me.action===10){
          const lift=Math.sin(Math.PI*me.phase);
          for(const glove of [hand.left,hand.right]){
            const side=glove===hand.left?-1:1;
            const spread=me.kind==="titan"?-.19*Math.sin(me.phase*tau):
              me.kind==="tempo"?.24*lift:me.kind==="nova"?.13*lift:-.12*lift;
            glove.position.x+=side*spread;
            glove.position.y+=me.kind==="nova"?.52*lift:me.kind==="colossus"?.24*Math.sin(tau*me.phase):.12*lift;
            if(me.kind==="tempo")glove.position.x-=.4*lift;
          }
        }
        if (!me.action && !me.blocking && !this.reducedMotion) {
          const lift=THREE.MathUtils.clamp((me.vy||0)/motion.jumpSpeed,-1,1);
          const reach=me.airborne?.08:me.moveState==="Sliding"?.06:0;
          hand.left.position.x-=reach;hand.right.position.x+=reach;
          hand.left.position.y+=.09*lift-.055*rig.air;
          hand.right.position.y-=.11*lift+.035*rig.air;
          if(me.wallSide) (me.wallSide>0?hand.left:hand.right).position.y+=.14;
          if(me.moveState==="Vaulting") hand.left.position.z=hand.right.position.z=-.64;
          hand.left.position.z-=pump*.089;
          hand.right.position.z+=pump*.089;
        }
        for (const glove of [hand.left,hand.right]) {
          const side=glove===hand.left ? 1 : -1;
          const active=!beat || (me.action===2 || me.action===4)===(side===1);
          const reach=active && !hand.boot.visible ? strike : 0;
          if (beat && !active) glove.position.y+=.045*beat.drive;
          glove.rotation.set(1.29-reach*.45,0,side*(.28-.36*reach));
          if(key==="Blade" && glove===hand.right){
            if(cut){
              glove.position.set(.32+.21*cut.yaw-.22*cut.reach,-.18+.18*cut.pitch,-.49-.24*cut.reach);
              glove.rotation.set(.32+cut.pitch*.83,Math.PI-cut.yaw*.91,.19*cut.side,"YXZ");
            }else glove.rotation.set(.66,Math.PI+.16,-.23,"YXZ");
          }
          glove.lastPosition ??= glove.position.clone();
          glove.lastRotation ??= glove.quaternion.clone();
          const blend=ease(beat ? 48 : 26,dt);
          glove.position.copy(glove.lastPosition.lerp(glove.position,blend));
          glove.quaternion.copy(glove.lastRotation.slerp(glove.quaternion,blend));
        }
      }
    } else {
      for (const hand of Object.values(this.hands)) hand.group.visible=false;
      for (const rig of this.views.values()) rig.marker.visible=false;
      const wide=this.camera.aspect>1.26;
      this.camera.position.set(2.43+Math.sin(t*.25)*.16,1.45,-3.37);
      this.camera.lookAt(wide ? 1.15 : -.32,wide ? .93 : .46,.53);
      this.camera.fov=wide ? 47 : 51;
    }
    this.camera.updateProjectionMatrix();
    this.updateEffects(dt);
    const center=me ? this.views.get(id).root.position : this.scene.position;
    this.sun.target.position.set(Math.round(center.x),Math.round(center.y),Math.round(center.z));
    this.sun.position.copy(this.sun.target.position).add(this.sunOffset);
    // Keep the entire sky inside the far plane even at the arena boundary.
    this.dome.position.copy(this.camera.position);
    this.renderer.render(this.scene,this.camera);
  }

  tagPosition(id) {
    const rig=this.views.get(id);
    if (!rig?.root.visible) return null;
    const world=rig.root.position.clone().add(vector(0,bodyScale*(rig.parts.torso.position.y+1.09),0));
    if (world.distanceTo(this.camera.position)>(this.views.size>12 ? 12 : 23) ||
        occlusion(this.map,this.camera.position.toArray(),world.toArray())<1) return null;
    const point=world.project(this.camera);
    return point.z>1 || Math.abs(point.x)>1.09 || Math.abs(point.y)>1.09 ? null :
      [(point.x*.5+.5)*this.canvas.clientWidth,(.5-point.y*.5)*this.canvas.clientHeight];
  }

  reset() {
    this.armFraction=1;
    this.cutscene=null;
    this.kickOffset=this.motionKick=this.wallRoll=this.crouch=0;
    this.impacts.pulses.length=0;
    for (const effect of this.effects) {
      this.scene.remove(effect.group || effect.mesh);
      if (effect.owned) effect.mesh.geometry.dispose();
      effect.mesh.material.dispose();
    }
    this.effects.length=0;
    this.sync({players:[]},null,0,false);
  }
}
