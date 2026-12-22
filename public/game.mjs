import { MovementConfig as motion, physicsFrame } from "./movement.mjs";
import { CombatStream } from "./combat.mjs";
import { SoundEngine } from "./sound.mjs";
import { View } from "./view.mjs";
import { actions, defaults, bindable, keyLabel, rebind } from "./keys.mjs";
import { m1Spec, riseStart, Match, DASH, JUMP, SLIDE, FIRST, SECOND, THIRD, FOURTH, ULTIMATE, fighters, clamp, damageLabel, damagePerHit, hitsPerMove, frontPunch } from "./combat.mjs";

const $ = id => document.getElementById(id);
const canvas = $("arena"), audio = new SoundEngine();
const streamEvents=new CombatStream();
const practiceData=$("practice-data");
const keys=new Set(), tags=new Map();
const look={yaw:0,pitch:0,first:false,distance:4.15};
const abilityBits={dash:DASH,slide:SLIDE,jump:JUMP,first:FIRST,second:SECOND,third:THIRD,fourth:FOURTH,ultimate:ULTIMATE};
const dialog=$("bindings");
let attackExpiry=0, buttonExpiry=0;
let bindings=defaults(), recording=null, attackTap=false;
try {
  const saved=JSON.parse(localStorage.getItem("break-signal-keybinds"));
  if (saved) {
    for (const action of Object.keys(actions)) {
      if (bindable(saved[action])) bindings=rebind(bindings,action,saved[action]);
    }
  }
} catch { /* Storage can be disabled by the browser. */ }
const pressed=action=>keys.has(bindings[action]);
let selected="Brawler", map, view, mode, local, connection, current, id, sequence=0, buttons=0, held=false;
let lobbyTimer,waiting=false, spawn=0, sendAt=0, accumulator=0, lastFrame=performance.now();
let feedUntil=0, scoreHtml="", ready=false, roomMessage="";

function status(text,error=false) {
  $("menu-status").textContent=text;
  $("menu-status").classList.toggle("error",error);
}

async function request(path,value,keepalive=false) {
  const res=await fetch("./api/"+path,value ? {method:"POST",keepalive,
    headers:{"Content-Type":"application/json"},body:JSON.stringify(value)} : {cache:"no-store"});
  if (res.status===204) return;
  const data=await res.json();
  if (!res.ok) throw new Error(data.error || "The arena is unavailable.");
  return data;
}

async function online() {
  if (practiceData || mode || waiting) return;
  try {
    const state=await request("status");
    if (state.rules!=="stocks-v5") {
      $("online").textContent="Local play · PvP needs restart";
      return;
    }
    $("online").textContent=state.online+" / "+state.capacity+" in yard";
  } catch { $("online").textContent="PvP offline"; }
}

function profile() {
  const stats=fighters[selected];
  document.querySelector(".tagline").textContent="“"+stats.quote+"”";
  $("profile").textContent=stats.health+" HP   ·   "+stats.walkSpeed+" SPD   ·   "+stats.m1Damage.join("+")+" M1   /   "+stats.form;
}
for (const [key,stats] of Object.entries(fighters)) {
  const button=document.createElement("button");
  button.className="fighter "+key+(key===selected ? " selected" : "");
  button.dataset.fighter=key;
  button.setAttribute("aria-pressed",String(key===selected));
  button.style.setProperty("--card","#"+stats.color.toString(16));
  const name=document.createElement("strong"), role=document.createElement("small");
  name.textContent=stats.name.toUpperCase();
  role.textContent=stats.role;
  button.append(name,role);
  $("roster").append(button);
}
profile();

for (const button of document.querySelectorAll("[data-fighter]")) {
  button.addEventListener("click",() => {
    selected=button.dataset.fighter;
    profile();
    for (const choice of document.querySelectorAll("[data-fighter]")) {
      const active=choice===button;
      choice.classList.toggle("selected",active);
      choice.setAttribute("aria-pressed",String(active));
    }
  });
}

let nextStyle=null, prediction=null;
const change=$("change");
function openSwitch() {
  if(!mode || dialog.open || change.open) return;
  clearInput();
  if(document.pointerLockElement===canvas) document.exitPointerLock();
  change.showModal();
  $("char-command").value="/char ";
  $("char-command").focus();
}
function switchTo(key){
  nextStyle=key;
  change.close();
  lockMouse();
}
for(const [key,stats] of Object.entries(fighters)){
  const button=document.createElement("button");
  button.className="secondary";
  button.textContent=key+" · "+stats.health+" HP";
  button.style.color="#"+stats.color.toString(16);
  button.onclick=()=>switchTo(key);
  $("choices").append(button);
}
$("command").onsubmit=event=>{
  event.preventDefault();
  const value=$("char-command").value.replace(/^\s*\/char\s+/i,"").trim().toLowerCase();
  const match=Object.keys(fighters).find(key=>key.toLowerCase()===value);
  if(match) switchTo(match);
  else $("char-command").select();
};
$("switcher").onclick=openSwitch;
$("hitboxes").onclick=()=>{
  if(!local) return;
  local.debug=!local.debug;
  $("hitboxes").textContent=local.debug?"Hide hitboxes":"Hitboxes";
};
$("resume").onclick=()=>switchTo(null);

function clearInput() {
  keys.clear();
  held=attackTap=false;
  buttons=attackExpiry=buttonExpiry=0;
  prediction=null;
  const player=local?.players.get(id);
  if(player) local.releaseInput(player);
  const socket=connection?.stream;
  if(socket && socket.readyState===WebSocket.OPEN){
    socket.send(connection.wire.controls({x:0,z:0,yaw:look.yaw,release:true}));
    connection.previous=null;
  }
}

function showBindings(store=false) {
  for (const label of document.querySelectorAll("[data-key]")) {
    const names=label.dataset.key.split(" ");
    label.textContent=names.map(action=>keyLabel(bindings[action])).join(names[0]==="first" ? " / " : " ");
  }
  const list=$("binding-list");
  list.replaceChildren();
  for (const [name,[description]] of Object.entries(actions)) {
    const row=document.createElement("button"), control=document.createElement("kbd");
    row.type="button";
    row.className="binding-row";
    row.dataset.action=name;
    control.textContent=name===recording ? "Press input" : keyLabel(bindings[name]);
    row.classList.toggle("listening",name===recording);
    const alt=name==="dash"?"Shift":name==="slide"?"Ctrl":"";
    row.append(alt?description+" ("+alt+")":description,control);
    row.addEventListener("click",() => {
      recording=name;
      $("binding-hint").textContent="Press a key or use a mouse button on the selected row.";
      showBindings();
      [...list.children].find(child=>child.dataset.action===name).focus();
    });
    list.append(row);
  }
  if (store) {
    try { localStorage.setItem("break-signal-keybinds",JSON.stringify(bindings)); }
    catch { /* Keybinds still apply for this session. */ }
  }
}

function commitBinding(code) {
  if (!recording || !bindable(code)) return;
  bindings=rebind(bindings,recording,code);
  recording=null;
  $("binding-hint").textContent="Binding saved. Select another binding or choose Done.";
  showBindings(true);
}

function openBindings() {
  if (document.pointerLockElement===canvas) document.exitPointerLock();
  clearInput();
  recording=null;
  $("binding-hint").textContent="Select a binding to change it. Escape releases the mouse.";
  showBindings();
  dialog.showModal();
}
const guide=$("control-guide");
for(const button of [$("guide"),$("match-guide")]){
  button.addEventListener("click",()=>{
    const rect=button.getBoundingClientRect();
    guide.style.setProperty("--guide-top",Math.round(rect.bottom+6)+"px");
    guide.style.setProperty("--guide-right",Math.max(8,Math.min(innerWidth-362,innerWidth-rect.right))+"px");
  });
}
$("guide-edit").addEventListener("click",()=>{
  guide.hidePopover();
  openBindings();
});
const screenButtons=[$("fullscreen"),$("match-fullscreen"),$("arena-fullscreen")].filter(Boolean);
function syncFullscreen(){
  const active=!!(document.fullscreenElement || document.webkitFullscreenElement);
  for(const button of screenButtons){
    button.textContent=active?"Exit fullscreen":"Fullscreen";
    button.setAttribute("aria-pressed",String(active));
  }
}
async function toggleFullscreen(){
  const root=document.documentElement;
  try{
    if(document.fullscreenElement || document.webkitFullscreenElement)
      await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else await (root.requestFullscreen || root.webkitRequestFullscreen).call(root);
  }catch{
    for(const button of screenButtons) button.textContent="Fullscreen unavailable";
  }
}
for(const button of screenButtons){
  button.title="Fullscreen · Option + Return / Alt + Enter";
  button.setAttribute("aria-keyshortcuts","Alt+Enter");
  button.addEventListener("click",toggleFullscreen);
}
syncFullscreen();
document.addEventListener("fullscreenchange",syncFullscreen);
document.addEventListener("webkitfullscreenchange",syncFullscreen);
$("settings").addEventListener("click",openBindings);
$("match-settings").addEventListener("click",openBindings);
$("done-bindings").addEventListener("click",()=>dialog.close());
$("reset-bindings").addEventListener("click",() => {
  bindings=defaults();
  recording=null;
  $("binding-hint").textContent="Default bindings restored.";
  showBindings(true);
});
dialog.addEventListener("pointerdown",event => {
  if (!recording || event.target.closest("[data-action]")?.dataset.action!==recording) return;
  event.preventDefault();
  commitBinding("Mouse"+event.button);
});
dialog.addEventListener("contextmenu",event=>event.preventDefault());
showBindings();
function menuButtons() {
  for(const key of ["join","duel","rooms","private","privateDuel","room-join","room-back"])
    $(key).disabled=Boolean(practiceData) || !ready || waiting || Boolean(mode);
  $("swarm").disabled=$("practice").disabled=!ready || waiting || Boolean(mode);
  for (const button of document.querySelectorAll("[data-fighter]")) button.disabled=waiting;
}

function enter(kind,playerId,yaw) {
  $("hitboxes").hidden=kind==="pvp";
  $("charge-drill").hidden=$("sparring").hidden=$("reset-drill").hidden=$("lesson").hidden=kind!=="practice";
  $("stocks").hidden=kind!=="pvp";
  $("stocks").textContent="";
  $("countdown").hidden=true;
  $("host-start").hidden=$("join-toast").hidden=true;
  mode=kind;
  id=playerId;
  sequence=0;
  spawn=0;
  $("hitboxes").textContent="Hitboxes";
  streamEvents.reset();
  audio.resetActions();
  streamEvents.connect((event,clock)=>playEvent(event,current.players.find(p=>p.id===id),performance.now(),clock));
  sendAt=0;
  scoreHtml="";
  feedUntil=0;
  roomMessage="";
  look.yaw=yaw;
  look.pitch=0;
  look.first=false;
  accumulator=0;
  previousPositions.clear();
  clearInput();
  $("feed").textContent="";
  $("scoreboard").hidden=true;
  $("menu").hidden=true;
  $("hud").hidden=false;
  $("capture").hidden=false;
  $("match-mode").textContent=kind==="practice" ? "PRACTICE" : "FREE FOR ALL";
  $("fighter-name").textContent=fighters[selected].name.toUpperCase();
  $("first-name").textContent=fighters[selected].moves[0].name;
  $("second-name").textContent=fighters[selected].moves[1].name;
  document.documentElement.style.setProperty("--hud-accent","#"+fighters[selected].color.toString(16));
  document.body.classList.add("in-match");
  menuButtons();
}

function leave() {
  hitTime=-Infinity;
  if (!mode) return;
  showInvite();
  if (connection) {
    const {token,stream}=connection;
    clearTimeout(connection.retryTimer);
    connection=null;
    stream?.close();
    request("leave",{token},true).catch(()=>{});
  }
  if (document.pointerLockElement===canvas) document.exitPointerLock();
  nextStyle=prediction=null;
  mode=null; local=null; current=null; id=null;
  clearInput();
  for (const tag of tags.values()) tag.root.remove();
  tags.clear();
  clearNumbers();
  previousPositions.clear();
  streamEvents.reset();
  audio.resetActions();
  renderSnapshot(null);
  view.reset();
  $("menu").hidden=false;
  $("hud").hidden=true;
  document.body.classList.remove("in-match");
  status("");
  menuButtons();
  online();
}

function lockMouse() {
  audio.enable();
  if (!canvas.requestPointerLock || document.pointerLockElement===canvas) return;
  try {
    const result=canvas.requestPointerLock();
    result?.catch(()=>{});
  } catch {
    $("capture").querySelector("small").textContent="Mouse capture is unavailable in this browser.";
  }
}

function resetDrill(level="Dummy") {
  const bot=level!=="Dummy";
  $("sparring").value=level;
  local.zones.length=0;
  local.events.length=0;
  clearNumbers();
  audio.resetActions();
  view?.reset();
  previousPositions.clear();
  hitTime=-Infinity;
  $("combo-count").hidden=true;
  const opponent=local.players.get("spar");
  const player=local.players.get("you");
  opponent.difficulty=level;
  opponent.bot=bot;
  opponent.dummy=!bot;
  const {player:start,dummy}=map.practice;
  opponent.home={x:dummy[0],z:dummy[1]};
  opponent.name=bot ? level+" sparring" : "Training dummy";
  for (const fighter of [player,opponent]) {
    local.respawn(fighter);
    [fighter.x,fighter.z]=fighter===player?start:dummy;
    fighter.yaw=fighter===player ? 0 : Math.PI;
    fighter.invulnerable=0;
  }
  tags.get("spar")?.root.remove();
  tags.delete("spar");
  look.yaw=look.pitch=0;
  $("match-mode").textContent=bot?"SPARRING · "+level.toUpperCase():"PRACTICE";
  clearInput();
}
$("charge-drill").onclick=()=>{
  if(mode!=="practice" || !local) return;
  const player=local.players.get(id);
  if(!player?.health) return;
  player.charge=100;
  lockMouse();
};
$("sparring").onchange=()=>{
  resetDrill($("sparring").value);
  $("sparring").blur();
};
$("reset-drill").onclick=()=>resetDrill($("sparring").value);

$("swarm").onclick=()=>{
  if (!ready || mode) return;
  local=new Match(map);
  const player=local.add("you",$("nickname").value.trim().slice(0,18) || "You",selected);
  player.x=player.z=player.yaw=0;
  local.populate(18);
  current=local.snapshot();
  enter("swarm",player.id,0);
  $("match-mode").textContent="18 BOT BRAWL";
  lockMouse();
};

$("practice").addEventListener("click",() => {
  if (!ready || mode) return;
  const name=$("nickname").value.trim().slice(0,18) || "You";
  local=new Match(map);
  const player=local.add("you",name,selected);
  const roster=Object.keys(fighters);
  const opponent=roster[(roster.indexOf(selected)+1)%roster.length];
  local.add("spar","Training dummy",opponent);
  resetDrill();
  current=local.snapshot();
  enter("practice",player.id,player.yaw);
  lockMouse();
});

let copyTimer;
function showInvite(code=""){
  clearTimeout(copyTimer);
  $("invite").hidden=!code;
  $("invite-code").textContent=code;
  $("invite-action").textContent="Copy code";
}

$("invite").onclick=async()=>{
  const session=connection;
  const code=$("invite-code").textContent;
  if(!session || !code) return;
  try{
    await navigator.clipboard.writeText(code);
    if(session!==connection) return;
    $("invite-action").textContent="Copied!";
    clearTimeout(copyTimer);
    copyTimer=setTimeout(()=>{ $("invite-action").textContent="Copy code"; },1800);
  }catch{
    if(session===connection) window.prompt("Copy this room code and send it to your friends",code);
  }
};

function privateMenu(open){
  $("play-options").hidden=open;
  $("room-options").hidden=!open;
  status("");
  if(open) $("room-code").focus();
}
$("rooms").onclick=()=>privateMenu(true);
$("room-back").onclick=()=>privateMenu(false);
$("join").onclick=()=>joinRoom("quick");
for(const kind of ["duel","private","privateDuel"]) $(kind).onclick=()=>joinRoom(kind);
$("room-options").onsubmit=event=>{
  event.preventDefault();
  joinRoom("code",$("room-code").value.trim().toUpperCase());
};

async function joinRoom(kind,code){
  if(kind==="code" && !/^[A-Z2-9]{6}$/.test(code)) return status("Enter the six-character room code.",true);
  if (practiceData || !ready || waiting || mode) return;
  audio.enable();
  waiting=true; menuButtons(); status("Connecting to PvP…");
  try {
    // Practice and the roster must work even if the server predates WebSockets.
    const wire=await import("./wire.mjs").catch(()=>{
      throw new Error("PvP needs the updated server. Restart npm start and reload. Practice is available.");
    });
    if ((await request("status")).rules!=="stocks-v5") {
      throw new Error("This tab is on an older PvP server. Run Start Resonance.command and play in the new tab. It may use a different port.");
    }
    const data=await request("join",{mode:kind,code,fighter:selected,name:$("nickname").value});
    connection={token:data.token,retries:0,wire};
    privateMenu(false);
    enter("pvp",data.id,data.yaw);
    showInvite(data.code);
    $("match-mode").textContent="CONNECTING…";
    connect(connection);
  } catch (error) {
    if(connection) leave();
    status(error instanceof SyntaxError ? "The PvP server is offline. Practice is available." : error.message,true);
  } finally { waiting=false; menuButtons(); }
}

$("leave").addEventListener("click",leave);
$("lock").addEventListener("click",lockMouse);
for(const gesture of ["pointerdown","keydown"])
  document.addEventListener(gesture,()=>audio.enable(),{once:true,capture:true});
function updateSound(volume,muted){
  audio.mix(volume,muted);
  for(const id of ["audio","match-audio"]){
    $(id).textContent=muted?"Sound off":"Sound on";
    $(id).setAttribute("aria-pressed",String(muted));
  }
  $("volume").value=String(Math.round(volume*100));
}
for(const id of ["audio","match-audio"]) $(id).addEventListener("click",()=>{
  audio.enable();
  updateSound(audio.volume||.8,!audio.muted);
});
$("volume").addEventListener("input",event=>{
  audio.enable();
  const level=Number(event.target.value)/100;
  updateSound(level,level===0);
});
document.addEventListener("pointerlockchange",() => {
  if (!mode) return;
  const captured=document.pointerLockElement===canvas;
  $("capture").hidden=captured;
  clearTimeout(copyTimer);
  $("invite-action").textContent=captured?"Esc to copy":"Copy code";
  if (!captured) clearInput();
});
document.addEventListener("pointerlockerror",() => {
  if (mode) $("capture").querySelector("small").textContent="Click again to capture the mouse";
});
document.addEventListener("wheel",event=>{
  if(guide.contains(event.target) || !mode || look.first || dialog.open || change.open || event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?500:1);
  look.distance=clamp(look.distance+delta*.005,3.5,7.5);
},{passive:false});
document.addEventListener("mousemove",event => {
  if (!mode || document.pointerLockElement!==canvas) return;
  look.yaw-=event.movementX*.0027;
  look.yaw=Math.atan2(Math.sin(look.yaw),Math.cos(look.yaw));
  look.pitch=clamp(look.pitch-event.movementY*.0025,-.76,.69);
});
function actionFor(code){
  return Object.keys(actions).find(name=>bindings[name]===code) ||
    ({ShiftLeft:"dash",ShiftRight:"dash",ControlLeft:"slide",ControlRight:"slide"})[code];
}
function press(code) {
  if (keys.has(code)) return;
  const action=actionFor(code);
  if (!action) return;
  keys.add(code);
  if (action==="camera") look.first=!look.first;
  if (action==="attack") { held=true; attackTap=true; attackExpiry=performance.now()+200; }
  if (abilityBits[action]) {
    buttonExpiry=performance.now()+200;
    buttons|=abilityBits[action];
  }
}

function release(code) {
  keys.delete(code);
  if (code===bindings.attack) held=false;
}

canvas.addEventListener("pointerdown",event => {
  if (!mode || dialog.open) return;
  if (document.pointerLockElement!==canvas) { lockMouse(); return; }
  event.preventDefault();
  press("Mouse"+event.button);
});
document.addEventListener("pointerup",event=>release("Mouse"+event.button));
canvas.addEventListener("contextmenu",event=>event.preventDefault());
window.addEventListener("blur",clearInput);
document.addEventListener("pointercancel",clearInput);
document.addEventListener("visibilitychange",()=>{
  lastFrame=performance.now();
  if(document.hidden){
    clearInput();
    audio.resetActions();
    clearNumbers();
  }
});
window.addEventListener("pagehide",() => {
  clearInput();
  clearInterval(lobbyTimer);
  if (connection) leave();
});
window.addEventListener("pageshow",event=>{
  if(event.persisted && ready && !practiceData) lobbyTimer=setInterval(online,5500);
});

document.addEventListener("keydown",event => {
  if(document.hidden) return;
  if(event.altKey && event.code==="Enter" && !recording){
    event.preventDefault();
    if(!event.repeat) toggleFullscreen();
    return;
  }
  if(change.open || event.target===$("sparring")) return;
  if(mode && !dialog.open && event.code==="Slash" && !event.repeat){
    event.preventDefault();
    openSwitch();
    return;
  }
  if (dialog.open) {
    if (recording) {
      event.preventDefault();
      if (event.code==="Escape") {
        recording=null;
        $("binding-hint").textContent="Select a binding to change it.";
        showBindings();
      } else if (!event.repeat) commitBinding(event.code);
    }
    return;
  }
  if (!mode || !actionFor(event.code)) return;
  if (event.target instanceof HTMLButtonElement && ["Enter","Space"].includes(event.code) &&
      document.pointerLockElement!==canvas) return;
  event.preventDefault();
  if (!event.repeat) press(event.code);
});
document.addEventListener("keyup",event => {
  if (keys.has(event.code)) event.preventDefault();
  release(event.code);
});

function packet() {
  // Hand off each edge once. Match owns the queue after dispatch, including in offline play.
  const now=performance.now();
  if(now>buttonExpiry) buttons=0;
  if(now>attackExpiry) attackTap=false;
  const command={sequence:++sequence, x:Number(pressed("right"))-Number(pressed("left")),
    z:Number(pressed("forward"))-Number(pressed("back")), yaw:look.yaw, buttons,
    jumpHeld:pressed("jump"), block:pressed("guard"), attack:held || attackTap};
  if(nextStyle){command.style=nextStyle;nextStyle=null;}
  buttons=0;
  attackTap=false;
  return command;
}

$("host-start").onclick=()=>{
  const socket=connection?.stream;
  const room=current?.room;
  if(socket?.readyState!==WebSocket.OPEN || room?.hostId!==id || room.started) return;
  socket.send(room.startAt===null?"start":"cancel");
};

let toastUntil=0;
function showArrivals(previous){
  if(!current.room?.code) return;
  const newcomers=current.players.filter(p=>p.id!==id && !previous?.players.some(old=>old.id===p.id));
  if(!previous && current.room.hostId!==id) return;
  const promoted=previous && previous.room.hostId!==id && current.room.hostId===id;
  if(!newcomers.length && !promoted) return;
  const toast=$("join-toast");
  toast.textContent=promoted?"You’re now the host":newcomers.map(p=>p.name).join(", ")+" joined the room";
  toast.hidden=false;
  toastUntil=lastFrame+3000;
}

function connect(session) {
  if (connection!==session) return;
  const url=new URL("./api/play",location.href);
  url.protocol=location.protocol==="https:" ? "wss:" : "ws:";
  const stream=session.stream=new WebSocket(url);
  session.previous=null;
  stream.onopen=()=>stream.send(session.token);
  stream.onmessage=event=>{
    if (connection!==session || stream!==session.stream) return;
    const previous=current;
    const previousRoom=previous?.room;
    current=session.wire.receiveFrame(current,event.data);
    showArrivals(previous);
    if(current.room?.started!==previousRoom?.started || current.room?.result && !previousRoom?.result){
      buttons=attackExpiry=buttonExpiry=0;
      attackTap=false;
      prediction=null;
      session.previous=null;
    }
    session.retries=0;
    roomMessage="";
  };
  stream.onclose=event=>{
    if (connection!==session || stream!==session.stream) return;
    if (event.code===1008 || ++session.retries>6) {
      leave();
      status("Disconnected. Enter PvP again to rejoin.",true);
      return;
    }
    roomMessage="Connection interrupted. Reconnecting…";
    session.retryTimer=setTimeout(()=>connect(session),Math.min(2000,250*session.retries));
  };
}

function send(now) {
  const session=connection;
  if(!current?.room?.started || current.room.result) return;
  const socket=session?.stream;
  if (socket?.readyState!==WebSocket.OPEN || socket.bufferedAmount>256 || now<sendAt) return;
  sendAt=now+1000/30-1;
  const command=packet();
  const bytes=session.wire.controls(command);
  const me=current?.players.find(p=>p.id===id);
  // Predict the windup only. Damage, movement and meter always come from Match.
  if(me?.state==="Idle" && !command.block && !prediction){
    const stats=fighters[me.fighter];
    const slot=[FIRST,SECOND,THIRD,FOURTH].findIndex(bit=>bit&command.buttons);
    const action=command.buttons&ULTIMATE && me.charge>=100?10:
      slot>=0 && me.cooldown[slot]===0?6+slot:command.attack?2+me.combo%4:0;
    if(action){
      const m=action===10?stats.ultimate:action>=6?stats.moves[slot]:m1Spec(me.fighter,action-2);
      const startup=m.startup;
      const duration=startup+m.active+m.endLag;
      prediction={at:now,track:me.track,action,kind:m?.kind||"m1",startup,duration};
    }
  }
  const heldInput=command.x || command.z || command.attack || command.block || command.jumpHeld;
  // Refresh held inputs before the simulation's 340 ms stale-input cutoff.
  if (!command.buttons && session.previous && bytes.every((v,i)=>v===session.previous[i]) &&
      (!heldInput || now-session.sent<150)) return;
  socket.send(bytes);
  session.previous=bytes;
  session.sent=now;
}

function hudText(id,value){
  const label=$(id);
  if(label.textContent!==value) label.textContent=value;
}

function setCooldown(card,label,time,ready,locked=false) {
  $(card).classList.toggle("cooling",time>0);
  hudText(label,locked?"Locked":time>0?(Math.max(1,Math.ceil(time*10-1e-8))/10).toFixed(1)+"s":ready);
}

let hitTime=-Infinity,hitTotal=0,hitDamage=0;
function updateHud(me,now) {
  const age=now-hitTime;
  const counter=$("combo-count");
  counter.hidden=age>=2200 || !me.health;
  if(!counter.hidden){
    counter.style.opacity=clamp((2200-age)/200,0,1);
    counter.style.transform="scale("+(1+.18*Math.exp(-Math.max(0,age)/65))+")";
  }
  const radar=$("radar").getContext("2d");
  radar.clearRect(0,0,144,144);
  radar.save();
  radar.translate(72,72);
  radar.rotate(look.yaw);
  // A larger central scale keeps nearby opponents legible on the expanded map.
  const project=d=>Math.sign(d)*Math.log1p(Math.abs(d)/9)*65/Math.log1p(map.limit/9);
  const colors={court:"#dee6d72e",pool:"#4ce4ecaa",shrine:"#ff9e65bf",terrace:"#a3da89a1",
    access:"#ffdeb670",bridge:"#fff3cc"};
  radar.beginPath();radar.arc(0,0,66,0,Math.PI*2);radar.clip();
  for(const zone of map.landmarks){
    const x=me.x-zone.x,z=me.z-zone.z;
    const left=project(x-zone.width/2),top=project(z-zone.depth/2);
    radar.fillStyle=colors[zone.kind];
    radar.fillRect(left,top,project(x+zone.width/2)-left,project(z+zone.depth/2)-top);
  }
  radar.strokeStyle="#fff7db66";
  const west=project(me.x-map.limit),north=project(me.z-map.limit);
  radar.strokeRect(west,north,project(me.x+map.limit)-west,project(me.z+map.limit)-north);
  for (const p of current.players) {
    if (!p.health || p===me) continue;
    const dx=project(me.x-p.x), dz=project(me.z-p.z);
    const scale=Math.min(1,63/Math.max(1,Math.hypot(dx,dz)));
    radar.fillStyle="#"+fighters[p.fighter].color.toString(16);
    radar.beginPath();
    radar.arc(dx*scale,dz*scale,2.4,0,Math.PI*2);
    radar.fill();
  }
  radar.fillStyle="#fff";radar.beginPath();radar.arc(0,0,3.6,0,Math.PI*2);radar.fill();
  radar.restore();
  const stats=fighters[me.fighter];
  const locked=me.state==="Ragdolled" || me.state==="Stunned";
  if(mode==="swarm") $("match-mode").textContent=me.protectedTime>0 && me.health && !locked
    ?"PROTECTED · "+me.protectedTime.toFixed(1)+"s":"18 BOT BRAWL";
  const statusText=me.state==="Idle"?me.moveState:me.state;
  hudText("guard-text",locked?me.state.toUpperCase()+" "+me.lockRemaining.toFixed(2)+"s":
    me.slowed?"SLOWED":statusText.replace(/([a-z])([A-Z])/g,"$1 $2").toUpperCase());
  hudText("fighter-name",me.fighter.toUpperCase());
  if(me.fighter!==selected){
    selected=me.fighter;
    profile();
    for(const button of document.querySelectorAll("[data-fighter]")){
      button.classList.toggle("selected",button.dataset.fighter===selected);
      button.setAttribute("aria-pressed",String(button.dataset.fighter===selected));
    }
  }
  document.documentElement.style.setProperty("--hud-accent","#"+stats.color.toString(16));
  if(mode==="practice"){
    hudText("lesson",me.recovering?"M1 RECOVERY":me.m1Lock>0?"M1 HITSTUN":locked?keyLabel(bindings.dash)+"  ·  Evasive dash":me.move && me.action>=6?me.move:
      me.combo?"Strike "+me.combo+" / 4":"Hold "+keyLabel(bindings.attack)+" to chain strikes  ·  "+keyLabel(bindings.guard)+" to guard");
  }
  $("health").style.width=(100*me.health/stats.health)+"%";
  hudText("health-text",Math.ceil(me.health)+" / "+stats.health);
  hudText("camera-mode",look.first?"FIRST PERSON":"THIRD PERSON");
  const room=current.room;
  let notice=me.health?"":"Respawn in "+Math.max(1,Math.ceil(me.respawn));
  if(room){
    const cue=$("countdown");
    const seconds=room.startAt-current.time;
    const counting=room.startAt!=null && !room.result && (!room.started || seconds>-.65);
    cue.hidden=!counting;
    if(counting){
      const label=room.started?"FIGHT!":String(Math.max(1,Math.ceil(seconds-1e-8)));
      if(cue.textContent!==label){
        cue.textContent=label;
        if(!matchMedia("(prefers-reduced-motion: reduce)").matches) cue.animate?.([{opacity:.4,scale:"1.3"},{opacity:1,scale:"1"}],{duration:160,easing:"ease-out"});
      }
    }
    if(now>=toastUntil) $("join-toast").hidden=true;
    const host=room.hostId===id;
    const start=$("host-start");
    start.hidden=!host || room.started;
    if(!start.hidden){
      start.disabled=!room.ready;
      const captured=document.pointerLockElement===canvas;
      hudText("host-start",(counting?"Cancel countdown":"Start round")+(captured?" · Esc":""));
    }
    if(!room.started && !counting){
      notice=!room.ready?"Waiting for players…":host?"Start when you’re ready":"Waiting for the host…";
    }
    const duel=room.kind==="duel" || room.kind==="privateDuel";
    hudText("match-mode",duel?(room.code?"PRIVATE 1V1":"1V1"):room.code?"PRIVATE":"QUICK PLAY");
    const rival=duel && current.players.find(p=>p.id!==id);
    hudText("stocks","♥ "+me.stocks+" / 3"+(rival?"   VS   "+rival.stocks+" / 3":"")+" · R"+room.round);
    if(!me.stocks) notice=me.waiting?"Spectating · Joining next round":"Eliminated · Spectating";
    if(room.result){
      const win=room.result.winner;
      notice=(win?win+" wins!":"Draw")+(room.code?" · Lobby in ":" · Countdown in ")+Math.max(1,Math.ceil(room.result.until-current.time));
    }
  }
  $("respawn").hidden=!notice;
  hudText("respawn",notice);
  $("reticle").hidden=me.health===0;
  const dash=locked?Math.max(me.m1Lock,me.evade):me.dash;
  const empowered=me.power>0;
  hudText("dash-name",locked?"Evasive":"Dash · "+me.dashCharges+"/"+motion.dashCharges);
  hudText("dash-damage",locked?"":damageLabel(frontPunch,empowered));
  hudText("ult-damage",damageLabel(stats.ultimate));
  const dashReady=!locked && !dash && me.dashCharges<motion.dashCharges
    ?"+"+Math.max(...me.dashTimers).toFixed(1)+"s":"Ready";
  setCooldown("dash-card","dash-status",dash,dashReady,me.m1Lock>0);
  $("dash-card").style.setProperty("--remaining",100*dash/(locked?20:motion.dashRecharge)+"%");
  for(const [index,key] of ["first","second","third","fourth"].entries()){
    const move=stats.moves[index], seconds=me.cooldown[index];
    hudText(key+"-name",move.name);
    hudText(key+"-damage",damageLabel(move,empowered));
    const hits=hitsPerMove(move);
    const ready=seconds>0?"":hits>1?hits+" × "+damagePerHit(move,empowered):
      move.blockBreak?"Guard break":move.cooldown+"s cooldown";
    setCooldown(key+"-card",key+"-status",seconds,ready);
    $(key+"-card").style.setProperty("--remaining",Math.min(100,100*seconds/(me.cooldownDuration?.[index] || move.cooldown))+"%");
  }
  hudText("form",stats.form);
  if(mode==="practice") $("charge-drill").disabled=me.charge>=100 || !me.health;
  hudText("charge",me.power>0 ? me.power.toFixed(1)+"s" : me.charge>=100 ? "READY" : Math.floor(me.charge)+"%");
  $("energy").style.width=(me.power>0 ? me.power*100/stats.buffDuration : me.charge)+"%";
  $("power").classList.toggle("lit",me.power>0 || me.charge>=100);
  if (roomMessage) $("feed").textContent=roomMessage;
  else if (now>feedUntil) {
    $("feed").textContent=mode==="pvp" && !current.room && current.players.length===1 ? "Waiting for challengers" : "";
  }
  $("scoreboard").hidden=!pressed("score");
  if (pressed("score")) {
    const players=[...current.players].sort((a,b)=>b.kills-a.kills || a.deaths-b.deaths);
    const hash=JSON.stringify(players.map(p=>[p.id,p.kills,p.deaths,p.stocks]));
    if (hash!==scoreHtml) {
      scoreHtml=hash;
      const rows=$("score-rows");
      rows.replaceChildren(scoreRow("Fighter","KOs",room?"Lives":"Falls"));
      for (const p of players) rows.append(scoreRow(p.name,p.kills,p.stocks??p.deaths));
    }
  }
}

function scoreRow(...values) {
  const row=document.createElement("div");
  row.className="score-row";
  for (const value of values) {
    const cell=document.createElement("span");
    cell.textContent=value;
    row.append(cell);
  }
  return row;
}

function updateTags() {
  const seen=new Set();
  for (const p of current.players) {
    if (p.id===id) continue;
    const point=view.tagPosition(p.id);
    if (!point) continue;
    seen.add(p.id);
    if (!tags.has(p.id)) {
      const root=document.createElement("div"), name=document.createElement("span");
      const meter=document.createElement("i"), amount=document.createElement("b");
      name.textContent=p.name;
      root.className="tag";
      root.style.setProperty("--tag-color","#"+fighters[p.fighter].color.toString(16));
      const status=document.createElement("span");
      status.className="condition";
      meter.append(amount); root.append(status,name,meter);
      $("tags").append(root); tags.set(p.id,{root,amount,status});
    }
    const tag=tags.get(p.id);
    tag.root.style.setProperty("--tag-color","#"+fighters[p.fighter].color.toString(16));
    const condition=p.fall<riseStart ? "DOWN" : p.fall<1 ? "RISING" : p.stunned ? "STUNNED" : p.slowed ? "SLOWED" : p.state.toUpperCase();
    if (tag.status.textContent!==condition) {
      tag.status.textContent=condition;
      tag.status.dataset.state=p.stunned ? "stun" : "ready";
    }
    tag.root.style.left=point[0]+"px";
    tag.root.style.top=point[1]+"px";
    tag.amount.style.width=(100*p.health/fighters[p.fighter].health)+"%";
  }
  for (const [key,tag] of tags) {
    if (seen.has(key)) continue;
    tag.root.remove();
    tags.delete(key);
  }
}

// Recycle a bounded set of labels. Expire on the render clock, including reset.
const activeNumbers=[],numberPool=[];
function releaseNumber(){
  const label=activeNumbers.shift();
  label.remove();
  numberPool.push(label);
}
function clearNumbers(){
  while(activeNumbers.length) releaseNumber();
}
function playEvent(event,me,now,clock) {
  if(event.attacker===id && event.damage>0 && (event.type==="hit" || event.type==="break")){
    if(now-hitTime>=2000) hitTotal=hitDamage=0;
    hitTime=now;
    hitDamage+=event.damage;
    $("hit-total").textContent=++hitTotal+(hitTotal===1?" HIT":" HITS");
    $("hit-damage").textContent=Number(hitDamage.toFixed(1))+" DMG";
  }
  if(event.type==="debug"){view.event(event,id);return;}
  if(event.type==="switch" || event.type==="denied"){
    if(event.who===id){
      $("feed").textContent=event.type==="switch"?"Switched to "+event.fighter:"Switch while idle, outside buffs or active snares";
      feedUntil=now+1900;
    }
    return;
  }
  if(event.who===id && event.kind==="blink" && event.type==="swing") look.yaw=event.yaw;
  if (event.type==="parry" && event.who===id) {
    $("feed").textContent="PERFECT GUARD · DASH READY";
    feedUntil=now+950;
  }
  if (event.type==="ultimate" && (mode!=="swarm" || event.who===id)) {
    $("feed").textContent=fighters[event.fighter].form.toUpperCase();
    feedUntil=now+1200;
  }
  if (event.damage && event.attacker===id) {
    const point=view.tagPosition(event.who);
    if(activeNumbers.length>=20) releaseNumber();
    const number=numberPool.pop()??document.createElement("strong");
    number.expires=now+780;
    activeNumbers.push(number);
    number.className="damage-number";
    number.textContent="−"+Number(event.damage.toFixed(2));
    const lane=activeNumbers.length%3;
    number.style.left=point ? clamp(point[0]+24+lane*9,6,canvas.clientWidth-74)+"px" : "55%";
    number.style.top=point ? clamp(point[1]+24-lane*15,65,canvas.clientHeight-95)+"px" : "43%";
    $("hud").append(number);
  }
  const distance=Math.hypot(me.x-event.x,me.y-event.y,me.z-event.z);
  const personal=event.who===id || event.attacker===id;
  const background=mode==="swarm" && !personal;
  const threat=background && current.players.find(p=>p.id===event.who)?.targetingPlayer;
  if (event.type!=="m1Start" && (!background || threat || (distance<8 && view.effects.length<36))) view.event(event,id);
  const volume=personal ? 1 : background && !threat ? .16 : .48;
  if (distance<17) audio.playEvent(event,(1-distance/17)*volume,clock);
  if (event.who===id && (event.type==="hit" || event.type==="break")) {
    const impact=$("impact");
    impact.classList.remove("flash");
    void impact.offsetWidth;
    impact.classList.add("flash");
    if (event.type==="break") { $("feed").textContent="GUARD BROKEN"; feedUntil=now+1250; }
  }
  if (event.type==="ko") {
    const fallen=current.players.find(p=>p.id===event.who);
    if (!fallen) return;
    $("feed").textContent=event.who===id ? "YOU WERE KNOCKED OUT" : fallen.name+" knocked out";
    feedUntil=now+1500;
  }
}

// Interpolate remote motion and effects together. Personal confirmations use the latest snapshot.
const historyFrames=[];
let playbackTime=0, playbackOwner=null, strike=null;
function renderSnapshot(state,owner,dt) {
  if (!state) {
    strike=null;
    historyFrames.length=0;
    return state;
  }
  const last=historyFrames.at(-1);
  if (!last || owner!==playbackOwner || state.time<last.time || state.time-last.time>.25) {
    strike=null;
    historyFrames.length=0;
    playbackTime=state.time-.065;
    playbackOwner=owner;
  } else {
    playbackTime+=dt;
    if (state.time>last.time) {
      // Gently correct drift without moving the playback clock backwards.
      const drift=state.time-.065-playbackTime;
      playbackTime+=Math.max(-dt*.4,Math.min(.008,drift*.15));
    }
    playbackTime=Math.min(state.time,playbackTime);
  }
  if (historyFrames.length===0 || state.time>last.time) historyFrames.push(state);
  while (historyFrames.length>2 && historyFrames[1].time<=playbackTime) historyFrames.shift();
  if (historyFrames.length<2) return state;
  const [start,end]=historyFrames;
  const mix=Math.max(0,Math.min(1,(playbackTime-start.time)/(end.time-start.time)));
  const players=state.players.map(latest=>{
    // Advance the local punch visually between packets. Only the server can
    // start a strike, confirm contact or deal damage.
    if (latest.id===owner) {
      if (!latest.strikeDuration || latest.frozen) {
        strike=null;
        return latest;
      }
      const same=strike && strike.spawn===latest.spawn && strike.track===latest.track &&
        latest.phase>=strike.serverPhase;
      const phase=same ? Math.min(1,latest.phase+.05/latest.strikeDuration,
        Math.max(latest.phase,strike.phase+dt/latest.strikeDuration)) : latest.phase;
      strike={phase,track:latest.track,spawn:latest.spawn,serverPhase:latest.phase};
      const barrage=latest.kind==="flurry"
        ? latest.barrage+(phase-latest.phase)*latest.strikeDuration/.13 : latest.barrage;
      return {...latest,phase,barrage};
    }
    const a=start.players.find(p=>p.id===latest.id);
    const b=end.players.find(p=>p.id===latest.id);
    if (!a || !b || a.spawn!==latest.spawn || b.spawn!==latest.spawn ||
        Math.hypot(b.x-a.x,b.z-a.z)>4) return latest;
    const pose={...(mix<.5 ? a : b)};
    const angle=b.yaw-a.yaw;
    pose.yaw=a.yaw+Math.atan2(Math.sin(angle),Math.cos(angle))*mix;
    for (const field of ["x","y","z","vy","runX","runZ","intro","respawn"]) {
      pose[field]=a[field]+(b[field]-a[field])*mix;
    }
    if (a.track===b.track && a.action===b.action && a.phase<=b.phase) {
      pose.phase=a.phase+(b.phase-a.phase)*mix;
      pose.barrage=a.barrage+(b.barrage-a.barrage)*mix;
    }
    return pose;
  });
  return {...state,players,interpolated:true,time:Math.max(start.time,playbackTime)};
}

// Keep only the last fixed tick for sub-frame rendering. Never blend across respawns.
const previousPositions=new Map();
let firstPaint=false;
function frame(now) {
  while(activeNumbers.length && activeNumbers[0].expires<=now) releaseNumber();
  const dt=clamp((now-lastFrame)/1000,0,motion.maxFrame);
  lastFrame=now;
  if (local) {
    accumulator=physicsFrame(accumulator,dt,()=>{
      for(const p of local.players.values()){
        let prev=previousPositions.get(p.id);
        if(!prev) previousPositions.set(p.id,prev={});
        prev.x=p.x;prev.y=p.y;prev.z=p.z;prev.spawn=p.spawn;
      }
      local.input(id,packet());
      local.step();
      const dummy=local.players.get("spar");
      if (dummy?.dummy && Math.max(dummy.stun,dummy.fallEnd)<=local.time) {
        const player=local.players.get(id);
        dummy.yaw=Math.atan2(player.x-dummy.x,player.z-dummy.z);
      }
    });
    current=local.snapshot();
    // Sample between fixed physics ticks on high refresh displays.
    current.time+=accumulator;
    for (const p of current.players) {
      const prev=previousPositions.get(p.id);
      if(!p.frozen && prev && prev.spawn===p.spawn && Math.hypot(p.x-prev.x,p.y-prev.y,p.z-prev.z)<1){
        const mix=accumulator/motion.tick;
        p.x=prev.x+(p.x-prev.x)*mix;
        p.y=prev.y+(p.y-prev.y)*mix;
        p.z=prev.z+(p.z-prev.z)*mix;
      }
      if (!p.frozen && p.strikeDuration) p.phase=Math.min(1,p.phase+accumulator/p.strikeDuration);
      if (p.kind==="flurry") p.barrage+=accumulator/.13;
    }
  } else if (mode==="pvp") send(now);
  const me=current?.players.find(p=>p.id===id);
  if (me) {
    if (me.spawn!==spawn) {
      if (spawn || mode==="pvp") { look.yaw=me.yaw; look.pitch=0; }
      hitTime=-Infinity;
      spawn=me.spawn;
    }

    updateHud(me,now);
  }
  const rendered=mode==="pvp" ? renderSnapshot(current,id,dt) : current;
  if(prediction && me && mode==="pvp"){
    const {at,track,action,kind,startup,duration}=prediction;
    const elapsed=(now-at)/1000;
    if(elapsed>.16 || me.track!==track || me.state!=="Idle") prediction=null;
    else if(rendered!==current){
      const index=rendered.players.findIndex(p=>p.id===id);
      rendered.players[index]={...me,action,kind,finish:action===5?"Power punch":"",
        contact:startup/duration,phase:Math.min(startup*.85,elapsed)/duration,barrage:-1};
    }
  }
  if (me) streamEvents.update(current,rendered.time,id);
  const spectator=me?.stocks===0 && rendered.players.find(p=>p.health>0);
  view.draw(rendered,spectator?.id??id,look,dt,now/1000,selected);
  if(!firstPaint){
    firstPaint=true;
    document.body.classList.add("painted");
  }
  const scene=view.cutscene;
  const cinema=$("cinema");
  if(scene && cinema.hidden){
    const stats=fighters[scene.fighter];
    cinema.style.setProperty("--tint","#"+stats.color.toString(16).padStart(6,"0"));
    $("cinema-fighter").textContent=scene.fighter+"  /  Ultimate";
    $("cinema-title").textContent=stats.form;
  }
  cinema.hidden=!scene;
  if (me && !scene) updateTags();
  requestAnimationFrame(frame);
}

try {
  const get = async path => {
    const response=await fetch(path,{signal:AbortSignal.timeout(15000)});
    if (!response.ok) throw new Error("Could not load "+path);
    return response.json();
  };
  let models;
  if (practiceData) {
    ({arena:map,models}=JSON.parse(practiceData.textContent));
    document.body.classList.add("practice-only");
    $("online").textContent="Offline practice";
    for(const key of ["join","rooms","duel"]) $(key).hidden=true;
  } else {
    [map,models]=await Promise.all([get("./art/arena.json"),get("./art/models.json")]);
  }
  view=new View(canvas,map,models);
  view.sound=audio;
  ready=true;
  menuButtons();
  status("");
  requestAnimationFrame(frame);
  if (!practiceData) {
    online();
    lobbyTimer=setInterval(online,5500);
  }
} catch(error) {
  console.error(error);
  $("online").textContent="Startup failed";
  status(error.name==="TimeoutError" ? "Arena download timed out. Reload to retry." :
    "Arena failed to load. "+error.message,true);
}
