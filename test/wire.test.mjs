import test from "node:test";
import assert from "node:assert/strict";
import { controls, readControls, broadcastFrame, receiveFrame } from "../public/wire.mjs";

test("five-byte controls preserve button combinations, movement and wrapped aim",()=>{
  const p={x:-1,z:1,buttons:127,jumpHeld:true,attack:true,block:false,yaw:7};
  const data=controls(p);
  assert.equal(data.length,5);
  const {yaw,...rest}=readControls(data,5);
  assert.ok(Math.abs(yaw-(7-2*Math.PI))<.0001);
  assert.deepEqual({...rest,yaw:7},{...p,sequence:5});
});

test("deltas retain events through slow frames, drop leavers and recover after a missed update",()=>{
  const player={id:"a",x:1,cooldown:[0,2],action:2};
  const first={time:1,players:[player,{id:"b"}],events:[{id:1,time:1}]};
  const state=receiveFrame(null,broadcastFrame(first));
  const next={time:1.05,players:[{...player,x:2}],events:[...first.events,{id:2,time:1.05}]};
  const delta=broadcastFrame(next,{...first,lastId:1});
  assert.deepEqual(JSON.parse(delta).players,[{id:"a",x:2}]);
  assert.deepEqual(receiveFrame(state,delta),next);
  assert.deepEqual(receiveFrame(state,broadcastFrame(next)),next);
  assert.equal(state.players[0].x,1);
});
