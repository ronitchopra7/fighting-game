// Ordered WebSocket delivery lets us omit sequence numbers and unchanged controls.
const styles=[null,"Brawler","Blade","Vanguard","Arcanist"];
export function controls(p) {
  const bytes=new Uint8Array(5);
  bytes[0]=(p.x+1) | ((p.z+1)<<2) | (p.release?16:0);
  bytes[1]=p.buttons;
  bytes[2]=Number(p.attack) | (Number(p.block)<<1) | (Number(p.jumpHeld)<<2);
  if (p.style) bytes[2]|=Math.max(0,styles.indexOf(p.style))<<3;
  new DataView(bytes.buffer).setInt16(3,Math.round(32767*Math.atan2(Math.sin(p.yaw),Math.cos(p.yaw))/Math.PI));
  return bytes;
}

export function readControls(bytes,sequence) {
  return {sequence,...(bytes[0]&16?{release:true}:{}),...(styles[bytes[2]>>3]?{style:styles[bytes[2]>>3]}:{}),x:(bytes[0]&3)-1,z:((bytes[0]>>2)&3)-1,buttons:bytes[1],
    attack:!!(bytes[2]&1),block:!!(bytes[2]&2),jumpHeld:!!(bytes[2]&4),
    yaw:new DataView(bytes.buffer,bytes.byteOffset,5).getInt16(3)*Math.PI/32767};
}

// Once reactions finish their elapsed times no longer affect rendering.
const round=n=>Math.round(n*1000)/1000;
const quantize=(key,n)=>round(key==="fall" || key==="hitAge" ? Math.min(n,2) : n);
export function broadcastFrame(state,previous) {
  const players=state.players.map(player=>{
    const old=previous?.players.find(p=>p.id===player.id);
    const patch={id:player.id};
    for (const [key,value] of Object.entries(player)) {
      if (Array.isArray(value)) {
        if (!old || value.some((v,i)=>round(v)!==round(old[key][i]))) patch[key]=value.map(round);
      } else {
        const numeric=typeof value==="number";
        const next=numeric ? quantize(key,value) : value;
        if (!old || next!==(numeric ? quantize(key,old[key]) : old[key])) patch[key]=next;
      }
    }
    return patch;
  });
  return JSON.stringify({room:state.room,time:state.time,players,events:state.events.filter(e=>e.id>(previous?.lastId??0))});
}

export function receiveFrame(previous,data) {
  const state=JSON.parse(data);
  if (previous) {
    state.players=state.players.map(p=>({...previous.players.find(old=>old.id===p.id),...p}));
    // Keep effects through slow render frames and deduplicate resyncs.
    const last=previous.events.at(-1)?.id??0;
    state.events=previous.events.filter(e=>state.time-e.time<1.1).concat(state.events.filter(e=>e.id>last));
  }
  return state;
}
