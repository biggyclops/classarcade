'use strict';

window.AngrySlopeAudio = (() => {
  let ctx = null;
  let sfxGain = null;
  let musicGain = null;
  let sfxOn = false;
  let musicOn = false;
  let musicTimer = null;
  let step = 0;

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
      sfxGain = ctx.createGain();
      sfxGain.gain.value = 0.72;
      sfxGain.connect(ctx.destination);
      musicGain = ctx.createGain();
      musicGain.gain.value = 0.16;
      musicGain.connect(ctx.destination);
    } catch {
      ctx = null;
    }
    return ctx;
  }

  function unlock() {
    const c = ensure();
    if (c && c.state === 'suspended') c.resume().catch(() => {});
  }

  function setSfx(on) {
    sfxOn = !!on;
    if (sfxOn) unlock();
    return sfxOn;
  }

  function setMusic(on) {
    musicOn = !!on;
    if (musicOn) {
      unlock();
      if (!musicTimer) musicTimer = setInterval(tickMusic, 290);
    } else if (musicTimer) {
      clearInterval(musicTimer);
      musicTimer = null;
    }
    return musicOn;
  }

  function tone(freq, dur = 0.16, opts = {}) {
    if (!sfxOn) return;
    const c = ensure();
    if (!c || c.state !== 'running') return;
    const { type = 'triangle', delay = 0, vol = 0.15, endFreq = null, cutoff = null } = opts;
    const t = c.currentTime + delay;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(25, endFreq), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    if (cutoff) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = cutoff;
      osc.connect(f).connect(g).connect(sfxGain);
    } else {
      osc.connect(g).connect(sfxGain);
    }
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function noise(dur = 0.2, vol = 0.14, freq = 600, q = 1, delay = 0) {
    if (!sfxOn) return;
    const c = ensure();
    if (!c || c.state !== 'running') return;
    const len = Math.max(1, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource();
    src.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    const t = c.currentTime + delay;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(sfxGain);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  // Cheerful rhythmic plucked barnyard-banjo / marimba loop
  function tickMusic() {
    if (!musicOn || document.hidden) return;
    const c = ensure();
    if (!c || c.state !== 'running') return;
    const melody = [392, 493.88, 587.33, 493.88, 659.25, 587.33, 493.88, 440, 392, 329.63, 392, 493.88, 587.33, 0, 523.25, 493.88];
    const bass = [196, 0, 146.83, 0, 164.81, 0, 146.83, 0];
    const n = melody[step % melody.length];
    const b = bass[step % bass.length];
    step++;
    const t = c.currentTime;
    if (n > 0) {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(n, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.11, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      osc.connect(g).connect(musicGain);
      osc.start(t);
      osc.stop(t + 0.24);
    }
    if (b > 0) {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(b, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.16, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      osc.connect(g).connect(musicGain);
      osc.start(t);
      osc.stop(t + 0.27);
    }
  }

  return {
    unlock,
    setSfx,
    setMusic,
    get sfxEnabled() { return sfxOn; },
    get musicEnabled() { return musicOn; },
    playClick: () => tone(580, 0.06, { type: 'sine', vol: 0.09, endFreq: 720 }),
    playLaunch: () => {
      tone(190, 0.2, { type: 'triangle', vol: 0.17, endFreq: 560 });
      noise(0.16, 0.09, 900, 1.2);
    },
    playWood: () => {
      tone(180, 0.11, { type: 'square', vol: 0.09, endFreq: 95, cutoff: 700 });
      noise(0.13, 0.15, 780, 1.5);
    },
    playGlass: () => {
      tone(1850, 0.12, { type: 'sine', vol: 0.1, endFreq: 2450 });
      tone(2340, 0.14, { type: 'triangle', delay: 0.03, vol: 0.08, endFreq: 1620 });
      noise(0.14, 0.11, 3200, 2.2);
    },
    playStone: () => {
      tone(110, 0.15, { type: 'sawtooth', vol: 0.12, endFreq: 55, cutoff: 340 });
      noise(0.18, 0.16, 360, 0.9);
    },
    playRicochet: () => {
      tone(980, 0.22, { type: 'triangle', vol: 0.16, endFreq: 1480 });
      tone(1480, 0.18, { type: 'sine', delay: 0.04, vol: 0.1, endFreq: 1220 });
    },
    playExplosion: () => {
      tone(115, 0.45, { type: 'sawtooth', vol: 0.24, endFreq: 32, cutoff: 260 });
      noise(0.5, 0.26, 260, 0.7);
      noise(0.32, 0.16, 780, 1.1, 0.04);
    },
    playPigPop: () => {
      // Comical oink-pop!
      tone(280, 0.1, { type: 'sawtooth', vol: 0.13, endFreq: 420, cutoff: 950 });
      tone(520, 0.12, { type: 'sine', delay: 0.07, vol: 0.15, endFreq: 860 });
    },
    playWin: () => {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        tone(f, 0.3, { type: 'triangle', delay: i * 0.08, vol: 0.16 });
      });
    },
    playFail: () => {
      [349.23, 311.13, 277.18, 220].forEach((f, i) => {
        tone(f, 0.22, { type: 'triangle', delay: i * 0.09, vol: 0.12 });
      });
    }
  };
})();
