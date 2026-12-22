// Normalized soft clipping adds upper harmonics without raising the waveform peak.
function saturation(drive){
  return Float32Array.from({length:2049},(_,i)=>
    Math.tanh(drive*(i/1024-1))/Math.tanh(drive));
}
const steel=saturation(18);
const arcaneNotes=[261.6256,329.6276,391.9954,523.2511]; // C4 E4 G4 C5
const dashNote=195.9977; // G3 resolves up to the opening C4
// Leave quieter samples linear. Round off peaks above the knee after compression.
const ceiling=Float32Array.from({length:4097},(_,i)=>{
  const x=i/2048-1;
  return Math.abs(x)<=.72?x:Math.sign(x)*(.72+.23*Math.tanh((Math.abs(x)-.72)/.23));
});

// All voices share one compressor and a reusable noise buffer. Audio starts on a gesture.
export class SoundEngine {
  constructor(){
    this.activeActionAudio=new Map();
    this.volume=.8;
    this.muted=false;
  }

  enable(){
    // A blocked device must not prevent the input handler from starting a match.
    try{
      if(this.ctx?.state==="closed") this.discardContext();
      if(!this.ctx) this.initialize();
      if(this.ctx && ["suspended","interrupted"].includes(this.ctx.state)){
        this.ctx.resume()?.catch(()=>{});
      }
    }catch{
      this.discardContext();
    }
  }

  discardContext(){
    const previous=this.ctx;
    this.activeActionAudio.clear();
    this.ctx=this.bus=this.send=this.buffer=null;
    try{ previous?.close?.()?.catch(()=>{}); }catch{ /* Already unavailable. */ }
  }

  initialize(){
    const Context=window.AudioContext || window.webkitAudioContext;
    if(!Context) return;
    const ctx=this.ctx=new Context();
    const bus=this.bus=ctx.createGain(), limiter=ctx.createDynamicsCompressor();
    limiter.threshold.value=-16;
    limiter.knee.value=6;
    limiter.ratio.value=8;
    limiter.attack.value=.002;
    limiter.release.value=.10;
    const output=ctx.createWaveShaper();
    output.curve=ceiling;
    output.oversample="2x";
    bus.connect(limiter).connect(output).connect(ctx.destination);
    bus.gain.value=this.muted?0:this.volume*2.5;
    this.buffer=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);
    const data=this.buffer.getChannelData(0);
    for(let i=0;i<data.length;i++) data[i]=2*Math.random()-1;
  }

  mix(volume,muted){
    this.volume=Math.min(1,Math.max(0,volume));
    this.muted=muted;
    if(this.bus) this.bus.gain.setTargetAtTime(muted?0:this.volume*2.5,this.ctx.currentTime,.009);
  }

  // Only finisher transients feed this shared, damped stereo return.
  finisherSend(){
    if(this.send) return this.send;
    const ctx=this.ctx,send=this.send=ctx.createGain();
    for(const side of [-1,1]){
      const delay=ctx.createDelay(.1),filter=ctx.createBiquadFilter();
      const feedback=ctx.createGain(),pan=ctx.createStereoPanner();
      delay.delayTime.value=.045+side*.002;
      filter.type="lowpass";
      filter.frequency.value=1750;
      filter.Q.value=.6;
      feedback.gain.value=.20;
      pan.pan.value=side*.76;
      send.connect(delay).connect(filter).connect(feedback);
      feedback.connect(delay);
      feedback.connect(pan).connect(this.bus);
    }
    return send;
  }

  // A shared start time and pitch offset keep each impact's layers in sync.
  layers(volume,comboStep=0,impact=false,channel=null,tuned=false){
    const ctx=this.ctx;
    if(!ctx || ctx.state!=="running" || this.muted || !this.volume || volume<.025) return;
    const at=ctx.currentTime;
    const index=Math.max(0,comboStep-1),last=impact && comboStep===4;
    const pitch=comboStep && !tuned ? .94+Math.random()*.12 : 1;
    const force=comboStep ? [.89,.96,1.04,1.13][index] : 1;
    const tail=comboStep ? [.94,.98,1,1][index] : 1;
    const attack=comboStep ? .0026-index*.0004 : .007;

    const voice=(wave,from,to,duration,level,delay=0,rise=attack,options={})=>{
      const start=at+delay,end=start+duration*tail;
      const amp=ctx.createGain(),peak=level*volume*force;
      const env=amp.gain;
      if(comboStep){
        env.setValueAtTime(.00001,start);
        env.exponentialRampToValueAtTime(peak,start+rise);
        env.exponentialRampToValueAtTime(peak*.44,start+rise+(end-start-rise)*.42);
      }else{
        env.setValueAtTime(0,start);
        env.linearRampToValueAtTime(peak,start+rise);
      }
      env.exponentialRampToValueAtTime(comboStep?.00001:.0001,end);
      amp.connect(channel?.gain??this.bus);
      if(last && options.wet) amp.connect(this.finisherSend());

      const noise=wave==="noise";
      const src=noise?ctx.createBufferSource():ctx.createOscillator();
      const sweep=noise?ctx.createBiquadFilter():src;
      if(noise){
        src.buffer=this.buffer;
        sweep.type=options.filter||"bandpass";
        sweep.Q.value=options.q??.82;
        src.connect(sweep);
      }else src.type=wave;
      sweep.frequency.setValueAtTime(from*pitch,start);
      sweep.frequency.exponentialRampToValueAtTime(to*pitch,end);
      let shaper;
      if(options.curve){
        shaper=ctx.createWaveShaper();
        shaper.curve=options.curve;
        shaper.oversample="2x";
        sweep.connect(shaper).connect(amp);
      }else sweep.connect(amp);
      if(channel) channel.voices++;
      src.onended=()=>{
        if(channel && --channel.voices===0) channel.gain.disconnect();
        src.disconnect();
        if(noise) sweep.disconnect();
        shaper?.disconnect();
        amp.disconnect();
      };
      // Different grains keep repeated cloth, leather and steel attacks distinct.
      if(noise && comboStep) src.start(start,Math.random()*(1-(end-start)-.01));
      else src.start(start);
      src.stop(end+.01);
    };
    const tone=(...args)=>voice("sine",...args);
    const air=(...args)=>voice("noise",...args);
    const noise=(from,to,duration,level,q,filter="bandpass",delay=0)=>
      air(from,to,duration,level,delay,attack,{filter,q,wet:true});
    const body=(from,to,duration,level,curve)=>
      tone(from,to,duration,level,0,attack,{curve});
    return {voice,tone,air,noise,body,index,attack};
  }

  fadeAction(state){
    const channel=state.channel;
    if(!channel) return;
    state.channel=null;
    const now=this.ctx.currentTime;
    channel.gain.gain.setValueAtTime(1,now);
    channel.gain.gain.linearRampToValueAtTime(0,now+.025);
  }

  resetActions(){
    for(const state of this.activeActionAudio.values()) this.fadeAction(state);
    this.activeActionAudio.clear();
  }

  // Only confirmed events enter here. Never schedule a missed windup after contact.
  playEvent(event,volume,clock){
    const {type,kind,time,action}=event;
    const dash=type==="dash",strike=kind==="dashPunch";
    if(type==="swing" && kind==="m1") return; // active marker drives VFX only
    const swing=type==="m1Start" || (strike && type==="swing");
    const hit=type==="hit" && (kind==="m1" || strike);
    if(!dash && !swing && !hit){
      this.play(type,volume,action,kind,event.element||event.fighter);
      return;
    }
    const ctx=this.ctx;
    if(ctx?.state!=="running" || this.muted || !this.volume || volume<.025) return;
    if((dash || swing) && clock-time>=event.life) return;
    for(const [id,handle] of this.activeActionAudio){
      if(clock-handle.last>1) this.activeActionAudio.delete(id);
    }
    const owner=hit?event.attacker:event.who;
    let state=this.activeActionAudio.get(owner);
    if(!state){
      state={last:-Infinity,front:-Infinity};
      this.activeActionAudio.set(owner,state);
    }
    const key=dash?"dash":hit?"hit":"swing";
    // Server time rejects replays. Audio time catches multiple updates in one frame.
    const prev=state[key];
    if(time<state.last || (prev && (time-prev.time<.04 || ctx.currentTime-prev.at<.04))) return;
    state[key]={time,at:ctx.currentTime};
    const chained=time-state.front<=.52;
    state.last=time;
    const fighter=hit?event.element:event.fighter;
    const step=strike?0:action-1; // Dash punches are outside the M1 chain.
    if(hit){
      if(state.channel?.dash) this.fadeAction(state);
      this.playM1Hit(fighter,step,volume,strike || (state.chained && time-state.swing?.time<.35));
      return;
    }
    this.fadeAction(state);
    const channel=state.channel={gain:ctx.createGain(),voices:0,dash};
    channel.gain.connect(this.bus);
    if(dash){
      state.front=strike?time:-Infinity;
      state.chained=false;
      const {air,tone}=this.layers(volume,0,false,channel);
      air(2600,190,.23,.27,0,.021);
      if(fighter==="Arcanist") tone(dashNote,dashNote,.25,.085,0,.009);
      else tone(185,58,.18,.096);
    }else{
      state.chained=strike || chained;
      if(!strike) state.front=-Infinity;
      this.playM1Swing(fighter,step,volume,channel,state.chained);
    }
  }

  // Flurry Barrage and Brawler normals deliberately use the same voices.
  flurry(type,{air,tone}){
    if(type==="swing") air(1250,220,.21,.21);
    else{
      tone(178,56,.19,.29);
      air(3400,740,.087,.31);
    }
  }

  m1Layers(characterId,step,volume,impact,channel){
    const gain=characterId==="Vanguard"?.84:1;
    return this.layers(volume*gain,characterId==="Brawler"?0:(step||1),impact,channel,characterId==="Arcanist");
  }

  playM1Swing(characterId,comboStep,volume=1,channel=null,windBreak=false){
    const layers=this.m1Layers(characterId,comboStep,volume,false,channel);
    if(!layers) return;
    const {noise,tone,index}=layers;
    const depth=[1.04,1,.96,.9][index];
    switch(characterId){
      case "Blade":
        noise(1850*depth,490,.092,.45,.82);
        noise(920,310,.075,.36,.7,"lowpass");
        break;
      case "Vanguard":
        noise(480*depth,130,.13,.79,.94);
        noise(175,66,.155,.57,1.25,"lowpass");
        break;
      case "Arcanist":{
        const note=comboStep?arcaneNotes[index]:dashNote;
        noise(760,2700,.21,.24,2.6);
        tone(note,note,.29,.064,0,.016);
        break;
      }
      default:
        this.flurry("swing",layers);
    }
    if(windBreak){
      noise(characterId==="Blade"?1800:4950,980,.042,.36,1.1);
      if(characterId!=="Arcanist") noise(790,180,.085,.44,.7,"lowpass");
    }
  }

  playM1Hit(characterId,comboStep,volume=1,windBreak=false){
    const layers=this.m1Layers(characterId,comboStep,volume,true);
    if(!layers) return;
    const {body,voice,tone,noise,index,attack}=layers;
    const last=comboStep===4;
    const metal=(hz,life,level)=>voice("triangle",hz,hz*.985,life,level,0,attack,{wet:true});
    switch(characterId){
      case "Blade":
        // Short, broad swishes keep the cut audible without a pitched ring.
        noise(2150,630,last?.13:.081,.59,.83);
        noise(1200,370,last?.16:.09,.43,.76,"bandpass",.008);
        if(last) noise(1600,430,.11,.33,.72,"bandpass",.038);
        break;
      case "Vanguard":
        body(last?105:120,last?22:30,last?.26:.165,last?.49:.395,steel);
        voice("triangle",241,97,.083,.23);
        noise(1060,285,.084,.78,.72);
        metal(340,last?.20:.09,.093);
        metal(510,last?.18:.09,.069);
        if(last) noise(420,72,.32,.84,1.25,"lowpass");
        voice("noise",3250,5400,.011,.105,0,.0012,{filter:"highpass",q:.65});
        break;
      case "Arcanist":{
        const root=comboStep?arcaneNotes[index]:dashNote;
        // Stagger the overtones so the chord blooms after the initial sparkle.
        noise(3200,1600,.145,.32,5);
        tone(root,root,last?.78:.62,.11,0,.008,{wet:true});
        tone(root*2,root*2,last?.64:.46,.046,.018,.022,{wet:true});
        tone(root*4,root*4,last?.46:.32,.016,.045,.026,{wet:true});
        if(last) noise(1600,5700,.35,.19,3.4,"bandpass",.035);
        break;
      }
      default:
        this.flurry("hit",layers);
    }
    if(windBreak) noise(characterId==="Blade"?1750:3800,510,.053,.45,.92);
  }

  play(type,volume=1,action=0,kind="",fighter=""){
    // M1 and dash attack playback requires the authoritative actor and timestamp.
    if((kind==="m1" || kind==="dashPunch") && (type==="swing" || type==="hit")) return;
    const layers=this.layers(volume);
    if(!layers) return;
    if(kind==="flurry" && (type==="swing" || type==="hit")) return this.flurry(type,layers);
    const {tone,air,voice}=layers;
    const bass=fighter==="Vanguard"?.76:1;
    if(type==="hit" || type==="break"){
      const heavy=action===5 || ["slam","quake","nova","counter","meteor"].includes(kind);
      tone((heavy?230:178)*bass,heavy?37:56,heavy?.34:.19,heavy?.39:.29);
      air(3400,740,.087,.31);
      if(fighter==="Blade") voice("triangle",1830,1390,.25,.084);
      if(fighter==="Arcanist") tone(790,1185,.36,.092);
      if(heavy) air(570,85,.36,.38,.012);
      if(type==="break"){
        tone(280,35,.37,.27);
        for(let i=0;i<4;i++) air(4900-i*730,460,.13,.24,i*.027);
      }
    }else if(type==="guard"){
      tone(114,59,.16,.21);air(560,260,.11,.24);
    }else if(type==="parry"){
      air(6100,2200,.075,.22);
      for(const hz of [1150,1725,2875]) tone(hz,hz*.99,.49,.087);
    }else if(type==="step" || type==="land"){
      const force=type==="step"?.45:1;
      tone(128,61,.11,.15*force);air(850,210,.1,.155*force);
    }else if(type==="slide" || type==="roll"){
      air(1850,260,type==="slide"?.51:.29,.24,0,.026);
      air(480,130,.27,.21,.04);
    }else if(type==="dash" || type==="wallKick" || type==="vault"){
      air(2600,190,.23,.27,0,.021);tone(185,58,.18,.096);
    }else if(type==="jump" || type==="doubleJump"){
      air(280,2100,.2,.24,0,.034);
      if(type==="doubleJump") tone(240,725,.25,.1);
    }else if(type==="ultimate"){
      const [delay,hz]={titan:[.36,185],tempo:[.26,1540],colossus:[.47,114],nova:[.8,740]}[kind]||[.4,220];
      tone(43,103,.86,.32,0,.22);
      air(170,2100,.73,.22,0,.21);
      voice(kind==="tempo"?"triangle":"sine",hz,47,.46,.27,delay);
    }else if(type==="windup"){
      tone(94,236,.21,.061);
    }else if(type==="swing"){
      if(["beam","tempo"].includes(kind)){
        voice("triangle",1260,104,.42,.18);air(3200,710,.47,.23);
      }else if(["bolt","wave"].includes(kind)){
        tone(910,193,.3,.15);air(2400,1200,.2,.15);
      }else if(["slam","quake","colossus","nova"].includes(kind)){
        tone(148,32,.53,.37);air(810,86,.48,.43);
      }else air(1250,220,.21,.21);
    }else if(type==="ko") tone(235,46,.44,.18);
  }
}
