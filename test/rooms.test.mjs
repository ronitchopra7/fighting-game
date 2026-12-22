import test from "node:test";
import assert from "node:assert/strict";
import {Room} from "../rooms.mjs";
import {fighters} from "../public/combat.mjs";

const seat=id=>({id,name:id,fighter:"Brawler"});
const tick=(room,n)=>{for(let i=0;i<n;i++) room.step();};
function knockOut(room,id){
  const target=room.players.get(id);
  target.invulnerable=0;
  target.health=1;
  room.hit(room.players.get("A"),target,fighters.Brawler.moves[0]);
  room.step();
}
test("three KOs eliminate, reconnect keeps stocks, next round resets all seats",()=>{
  const room=new Room({spawns:[[0,0],[0,8],[8,8],[8,0]],floor:0,limit:100,obstacles:[]},"private","ABCDEF");
  for(const id of ["A","B","C"]) room.admit(seat(id));
  room.hostCommand("A","start");
  tick(room,180);
  const b=room.players.get("B");
  for(let lives=2;lives>=0;lives--){
    knockOut(room,"B");
    assert.equal(room.snapshot().players.find(p=>p.id==="B").stocks,lives);
    tick(room,170);
    assert.equal(b.health>0,lives>0);
  }
  room.admit(seat("B"));
  room.admit(seat("D"));
  tick(room,200);
  assert.equal(b.health,0);
  assert.equal(room.players.get("D").health,0);
  assert.equal(room.result,null);
  room.remove("C");
  room.step();
  assert.equal(room.result.winner,"A");
  tick(room,365);
  assert.equal(room.round,2);
  assert.ok(room.snapshot().players.every(p=>p.health===100 && p.stocks===3 && !p.waiting));
});

test("duel ends only on the last stock and both fighters rematch",()=>{
  const room=new Room({spawns:[[0,0],[0,8]],floor:0,limit:100,obstacles:[]},"duel");
  room.admit(seat("A"));
  tick(room,400);
  assert.equal(room.result,null);
  room.admit(seat("B"));
  tick(room,180);
  for(let i=0;i<2;i++){
    knockOut(room,"B");
    tick(room,170);
    assert.equal(room.result,null);
  }
  knockOut(room,"B");
  assert.equal(room.result.winner,"A");
  tick(room,170);
  assert.equal(room.players.get("B").health,0);
  tick(room,30);
  assert.equal(room.started,false);
  assert.ok(room.startAt>room.time);
  tick(room,165);
  assert.equal(room.started,true);
  assert.deepEqual(room.snapshot().players.map(p=>p.stocks),[3,3]);
});

test("countdown resets on joins and disconnects and ignores early inputs",()=>{
  const room=new Room({spawns:[[0,0],[0,8],[8,0]],floor:0,limit:100,obstacles:[]},"quick");
  room.admit(seat("A"));
  room.admit(seat("B"));
  tick(room,120);
  room.admit(seat("C"));
  tick(room,120);
  assert.equal(room.started,false);
  room.remove("C");
  room.remove("B");
  tick(room,200);
  assert.equal(room.startAt,null);
  room.admit(seat("B"));
  const a=room.players.get("A");
  const command={sequence:1,x:1,attack:true,yaw:0};
  tick(room,179);
  room.input("A",command);
  const x=a.x;
  tick(room,1);
  assert.equal(room.started,true);
  tick(room,2);
  assert.equal(a.x,x);
  assert.equal(a.cast,null);
  room.input("A",{...command,sequence:2});
  room.step();
  assert.ok(a.cast);
  room.admit(seat("D"));
  assert.equal(room.players.get("D").waiting,true);
});

test("reserved seats must connect before countdown starts",()=>{
  const room=new Room({spawns:[[0,0],[0,8]],floor:0,limit:100,obstacles:[]},"private");
  for(const id of ["A","B"]){
    room.admit(seat(id));
    room.seats.set(id,{stream:{}});
  }
  room.seats.set("C",{stream:null});
  room.hostCommand("A","start");
  tick(room,200);
  assert.equal(room.startAt,null);
  room.seats.delete("C");
  room.hostCommand("A","start");
  tick(room,100);
  room.seats.get("B").stream=null;
  tick(room,100);
  assert.equal(room.startAt,null);
  room.seats.get("B").stream={};
  room.hostCommand("A","start");
  tick(room,180);
  assert.ok(room.started);
});

for(const kind of ["private","privateDuel"]){
  test(kind+" waits for its creator, permits cancellation and transfers control",()=>{
    const room=new Room({spawns:[[0,0],[0,8]],floor:0,limit:100,obstacles:[]},kind,"ABCDEF");
    const creator={...seat("A"),token:"host",stream:{}};
    room.reserve(creator);
    room.reserve({...seat("B"),token:"guest",stream:{}});
    room.admit(seat("B"));
    room.admit(creator);
    room.hostCommand("B","start");
    tick(room,400);
    assert.equal(room.started,false);
    assert.equal(room.snapshot().room.hostId,"A");
    room.hostCommand("A","start");
    room.hostCommand("B","cancel");
    tick(room,100);
    assert.ok(room.startAt>room.time);
    room.hostCommand("A","cancel");
    tick(room,200);
    assert.equal(room.started,false);
    room.hostCommand("A","start");
    tick(room,180);
    assert.equal(room.started,true);
    room.seats.delete("host");
    room.remove("A");
    tick(room,200);
    assert.equal(room.hostId,"B");
    room.reserve({...seat("C"),token:"third",stream:{}});
    room.admit(seat("C"));
    tick(room,200);
    assert.equal(room.started,false);
    room.hostCommand("B","start");
    tick(room,180);
    assert.equal(room.started,true);
  });
}
