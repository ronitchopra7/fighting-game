import {randomInt} from "node:crypto";
import {Match,TICK} from "./public/combat.mjs";

const STOCKS=3, INTERMISSION=3, COUNTDOWN=3;
const alphabet="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function newCode(rooms){
  let code;
  do {
    code=Array.from({length:6},()=>alphabet[randomInt(alphabet.length)]).join("");
  } while(rooms.has(code));
  return code;
}

export class Room extends Match {
  constructor(map,kind,code=""){
    super(map);
    this.kind=kind;
    this.code=code;
    this.privateRoom=kind==="private" || kind==="privateDuel";
    this.hostId=null;
    this.capacity=kind==="duel" || kind==="privateDuel"?2:10;
    this.seats=new Map();
    this.round=1;
    this.started=false;
    this.startAt=null;
    this.locked=false;
    this.result=null;
  }

  reserve(session){
    this.seats.set(session.token,session);
    if(this.privateRoom) this.hostId??=session.id;
  }

  ready(){
    if(this.players.size<2 || (this.seats.size && this.players.size!==this.seats.size)) return false;
    for(const seat of this.seats.values()) if(!seat.stream) return false;
    return true;
  }

  hostCommand(id,action){
    if(!this.privateRoom || id!==this.hostId || this.started || !this.players.has(id)) return;
    if(action==="cancel") this.startAt=null;
    if(action==="start" && this.startAt===null && this.ready()) this.startAt=this.time+COUNTDOWN;
  }

  admit(session){
    if(this.privateRoom) this.hostId??=session.id;
    if(!this.started) this.startAt=null;
    if(this.players.has(session.id)) return;
    const p=this.add(session.id,session.name,session.fighter);
    if(this.locked){
      p.waiting=true;
      p.health=0;
      p.state="Dead";
    }
  }

  remove(id){
    super.remove(id);
    if(id===this.hostId) this.hostId=this.players.keys().next().value??this.seats.values().next().value?.id??null;
    if(!this.started) this.startAt=null;
  }

  advance(p,dt){
    if(!p.waiting && p.deaths<STOCKS) super.advance(p,dt);
    else p.state="Dead";
  }

  input(id,command){
    const p=this.players.get(id);
    if(this.started && p && !this.result && !p.waiting && p.deaths<STOCKS) super.input(id,command);
  }

  step(dt=TICK){
    if(this.result){
      this.time+=dt;
      if(this.time>=this.result.until){
        this.zones.length=this.events.length=0;
        this.round++;
        this.result=null;
        this.locked=false;
        this.started=false;
        this.startAt=null;
        for(const p of this.players.values()){
          p.waiting=false;
          p.kills=p.deaths=0;
          this.respawn(p);
        }
      }
      return;
    }
    if(!this.started){
      this.time+=dt;
      if(!this.ready()){
        this.startAt=null;
        return;
      }
      if(this.privateRoom && this.startAt===null) return;
      this.startAt??=this.time-dt+COUNTDOWN;
      if(this.time+1e-9<this.startAt) return;
      this.started=this.locked=true;
      for(const p of this.players.values()){
        this.releaseInput(p);
        p.invulnerable=0;
      }
      return;
    }
    super.step(dt);
    let remaining=0,winner=null;
    for(const p of this.players.values()){
      if(!p.waiting && p.deaths<STOCKS){ remaining++;winner=p; }
    }
    if(remaining<=1){
      this.locked=true;
      this.result={winner:winner?.name??null,until:this.time+INTERMISSION};
    }
  }

  snapshot(){
    const state=super.snapshot();
    for(const p of state.players){
      p.waiting=!!this.players.get(p.id).waiting;
      p.stocks=p.waiting?0:Math.max(0,STOCKS-p.deaths);
    }
    state.room={kind:this.kind,code:this.code,round:this.round,result:this.result,
      hostId:this.hostId,ready:this.ready(),started:this.started,startAt:this.startAt};
    return state;
  }
}
