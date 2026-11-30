'use strict';

class CircuitAudio {
  constructor(){
    this.muted=false;
  }

  start(){
    if(!this.ctx){
      const Audio=window.AudioContext||window.webkitAudioContext;
      if(!Audio) return;
      this.ctx=new Audio();
      const c=this.ctx;
      this.master=c.createGain();this.master.gain.value=this.muted?0:.4;
      this.master.connect(c.destination);
      this.engine=c.createOscillator();this.engine.type='sawtooth';
      this.filter=c.createBiquadFilter();this.filter.type='lowpass';
      this.motor=c.createGain();this.motor.gain.value=0;
      this.engine.connect(this.filter).connect(this.motor).connect(this.master);
      this.engine.start();
      this.noise=c.createBuffer(1,c.sampleRate*2,c.sampleRate);
      const samples=this.noise.getChannelData(0);
      for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
      this.skid=this.noiseVoice('bandpass',1350);
      this.turbo=this.noiseVoice('highpass',630);
    }
    if(this.ctx.state==='suspended') this.ctx.resume().catch(()=>{});
  }

  noiseVoice(type, frequency){
    const c=this.ctx, voice=c.createBufferSource(),filter=c.createBiquadFilter(),gain=c.createGain();
    voice.buffer=this.noise;voice.loop=true;
    filter.type=type;filter.frequency.value=frequency;
    filter.Q.value=type==='bandpass'?2.5:.7;
    gain.gain.value=0;
    voice.connect(filter).connect(gain).connect(this.master);
    voice.start();
    return gain;
  }

  mute(muted){
    this.muted=muted;
    if(this.ctx) this.master.gain.setTargetAtTime(muted?0:.4,this.ctx.currentTime,.035);
  }

  update(speed,drift,nitro,active){
    if(!this.ctx) return;
    const t=this.ctx.currentTime;
    this.engine.frequency.setTargetAtTime(35+speed*.49,t,.06);
    this.filter.frequency.setTargetAtTime(105+speed*2.3,t,.06);
    this.motor.gain.setTargetAtTime(active?.12+speed*.00032:0,t,.08);
    this.skid.gain.setTargetAtTime(active&&drift?.25:0,t,.06);
    this.turbo.gain.setTargetAtTime(active&&nitro?.18:0,t,.05);
  }

  cue(freq,duration=.13){
    if(!this.ctx) return;
    const c=this.ctx,t=c.currentTime,tone=c.createOscillator(),gain=c.createGain();
    tone.type='triangle';tone.frequency.value=freq;
    gain.gain.setValueAtTime(.28,t);gain.gain.exponentialRampToValueAtTime(.001,t+duration);
    tone.connect(gain).connect(this.master);tone.start(t);tone.stop(t+duration);
  }

  impact(){
    if(!this.ctx) return;
    const c=this.ctx,t=c.currentTime,voice=c.createBufferSource(),filter=c.createBiquadFilter(),gain=c.createGain();
    voice.buffer=this.noise;filter.type='lowpass';
    filter.frequency.setValueAtTime(750,t);filter.frequency.exponentialRampToValueAtTime(70,t+.33);
    gain.gain.setValueAtTime(.85,t);gain.gain.exponentialRampToValueAtTime(.001,t+.38);
    voice.connect(filter).connect(gain).connect(this.master);voice.start(t);voice.stop(t+.39);
  }
}

window.CircuitAudio=CircuitAudio;
