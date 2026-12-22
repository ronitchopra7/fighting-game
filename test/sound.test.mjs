import test from "node:test";
import assert from "node:assert/strict";
import {SoundEngine} from "../public/sound.mjs";

test("procedural voices schedule valid envelopes, stop, and respect the shared mute bus",t=>{
  const sources=[],delays=[],shapers=[],filters=[];
  const param=()=>({
    setValueAtTime(v,time){assert.ok(Number.isFinite(v+time));this.initial=v;},
    linearRampToValueAtTime(v,time){assert.ok(Number.isFinite(v+time));this.ramp=[v,time];},
    exponentialRampToValueAtTime(v,time){assert.ok(v>0 && Number.isFinite(v+time));},
    setTargetAtTime(v){this.value=v;}
  });
  const node=()=>({connect(dest){assert.ok(dest);return dest;},disconnect(){this.detached=true;}});
  function source(){
    const s={...node(),frequency:param(),start(at){assert.ok(at>=ctx.currentTime);this.startAt=at;},stop(at){this.endAt=at;}};
    sources.push(s);
    return s;
  }
  const original=globalThis.window;
  t.after(()=>{if(original===undefined) delete globalThis.window;else globalThis.window=original;});
  globalThis.window={AudioContext:class {
    state="running";currentTime=5;sampleRate=48000;destination=node();
    createGain(){return {...node(),gain:param()};}
    createDynamicsCompressor(){return this.compressor={...node(),threshold:param(),knee:param(),ratio:param(),attack:param(),release:param()};}
    createBuffer(){return {getChannelData:()=>new Float32Array(this.sampleRate)};}
    createOscillator(){return source();}
    createBufferSource(){return source();}
    createBiquadFilter(){
      const filter={...node(),frequency:param(),Q:param()};
      filters.push(filter);return filter;
    }
    createWaveShaper(){const shaper=node();shapers.push(shaper);return shaper;}
    createStereoPanner(){return {...node(),pan:param()};}
    createDelay(){const delay={...node(),delayTime:param()};delays.push(delay);return delay;}
  }};
  const audio=new SoundEngine();
  audio.enable();
  const ctx=audio.ctx;
  audio.enable();
  assert.equal(ctx,audio.ctx);
  assert.deepEqual(["threshold","ratio","attack","release"].map(k=>ctx.compressor[k].value),[-16,8,.002,.10]);
  for(const fighter of ["Blade","Brawler","Vanguard","Arcanist"]){
    for(let action=2;action<=5;action++){
      const start=sources.length;
      audio.playM1Swing(fighter,action-1);
      const swing=sources.slice(start).map(s=>s.frequency.initial).filter(Number.isFinite);
      const n=sources.length;
      audio.playM1Hit(fighter,action-1);
      const pitches=sources.slice(n).map(s=>s.frequency.initial).filter(Number.isFinite);
      if(fighter==="Brawler") assert.deepEqual(pitches,[178]);
      if(fighter==="Blade") assert.deepEqual([...swing,...pitches],[]);
      if(fighter==="Arcanist"){
        const note=440*2**([-9,-5,-2,3][action-2]/12);
        assert.ok(Math.abs(swing[0]-note)<.001);
        assert.deepEqual(pitches,[swing[0],2*swing[0],4*swing[0]]);
      }
      if(fighter==="Vanguard"){
        const ratio=pitches[0]/(action===5?105:120);
        assert.ok(ratio>=.94 && ratio<=1.06);
      }
      assert.ok(sources.length-n>=2);
    }
  }
  assert.equal(shapers.length,5);
  assert.ok(shapers.every(s=>s.curve.length>0 && s.oversample==="2x"));
  assert.equal(delays.length,2);
  assert.ok(delays.every(d=>Math.abs(d.delayTime.value-.045)<.004));
  assert.ok(filters.some(f=>f.Q.value===5 && f.type==="bandpass"));
  assert.ok(filters.some(f=>f.type==="lowpass"));
  for(const type of ["step","guard","parry","break","jump","doubleJump","dash","wallKick","vault","land","slide","roll","ultimate","ko"]){
    const n=sources.length;
    audio.play(type);
    assert.ok(sources.length>n,type);
  }
  for(const kind of ["beam","wave","bolt","slam","quake","nova"]) audio.play("swing",1,6,kind);
  const cue=(time,type,kind,action,who="a")=>{
    ctx.currentTime=5+time;
    const n=sources.length;
    audio.playEvent({time,type,kind,action,who,fighter:"Brawler",life:.1,
      ...(type==="hit"?{attacker:"a",element:"Blade"}:{})},1,time);
    return sources.length-n;
  };
  assert.ok(cue(0,"dash","dashPunch",1)>0);
  const dash=audio.activeActionAudio.get("a").channel;
  assert.ok(cue(.01,"dash","dashPunch",1,"b")>0);
  assert.ok(cue(.20,"swing","dashPunch",1)>0);
  assert.equal(dash.gain.gain.ramp[0],0);
  assert.ok(Math.abs(dash.gain.gain.ramp[1]-5.225)<1e-9);
  assert.equal(audio.activeActionAudio.get("b").channel.gain.gain.ramp,undefined);
  assert.equal(cue(.201,"swing","dashPunch",1),0);
  assert.ok(cue(.202,"hit","dashPunch",1,"target")>0);
  assert.ok(cue(.38,"m1Start","m1",2)>1);
  assert.equal(cue(.39,"m1Start","m1",2),0);
  assert.equal(cue(.48,"swing","m1",2),0);
  assert.ok(cue(.48,"hit","m1",2,"target")>0);
  const beforeDash=sources.length;
  for(const [time,type] of [[.6,"dash"],[.8,"swing"],[.8,"hit"]]){
    ctx.currentTime=5+time;
    audio.playEvent({time,type,kind:"dashPunch",action:1,who:"mage",
      fighter:"Arcanist",attacker:"mage",element:"Arcanist",life:.19},1,time);
  }
  assert.deepEqual(sources.slice(beforeDash).map(s=>s.frequency.initial).filter(Number.isFinite),
    [195.9977,195.9977,195.9977,391.9954,783.9908]);
  audio.resetActions();
  assert.equal(audio.activeActionAudio.size,0);
  for(const s of sources){
    assert.ok(s.endAt>s.startAt);
    s.onended();
    assert.ok(s.detached);
  }
  const n=sources.length;
  audio.mix(.5,true);
  audio.play("hit");
  assert.equal(sources.length,n);
  assert.equal(audio.bus.gain.value,0);
  audio.mix(.5,false);
  assert.equal(audio.bus.gain.value,1.25);
});

test("blocked audio devices and rejected resume calls leave gameplay available",async t=>{
  const original=globalThis.window;
  t.after(()=>{if(original===undefined) delete globalThis.window;else globalThis.window=original;});
  globalThis.window={AudioContext:class {constructor(){throw new Error("blocked");}}};
  const audio=new SoundEngine();
  audio.enable();
  audio.playM1Swing("Blade",1);
  audio.ctx={state:"suspended",resume:()=>Promise.reject(new Error("gesture required"))};
  audio.enable();
  await Promise.resolve();
  audio.playM1Swing("Blade",1);
  assert.equal(audio.activeActionAudio.size,0);
});
