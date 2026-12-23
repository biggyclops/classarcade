'use strict';

window.PearlAudio = (() => {
  let ctx = null;
  let masterGain = null;
  let sfxGain = null;
  let musicGain = null;
  let sfxEnabled = false;
  let musicEnabled = false;
  let musicTimer = null;
  let musicStep = 0;
  let biomeIndex = 0;
  let paused = false;
  let padNodes = [];

  function ensureContext() {
    if (ctx) return ctx;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      ctx = new AudioCtx();
      masterGain = ctx.createGain();
      masterGain.gain.value = 0.85;
      masterGain.connect(ctx.destination);

      sfxGain = ctx.createGain();
      sfxGain.gain.value = 0.72;
      sfxGain.connect(masterGain);

      musicGain = ctx.createGain();
      musicGain.gain.value = 0.22;
      musicGain.connect(masterGain);
    } catch {
      ctx = null;
    }
    return ctx;
  }

  function unlock() {
    const c = ensureContext();
    if (!c) return;
    if (c.state === 'suspended') {
      c.resume().catch(() => {});
    }
  }

  function setSfx(on) {
    sfxEnabled = !!on;
    if (sfxEnabled) unlock();
    return sfxEnabled;
  }

  function setMusic(on) {
    musicEnabled = !!on;
    if (musicEnabled) {
      unlock();
      startMusicLoop();
    } else {
      stopMusicLoop();
    }
    return musicEnabled;
  }

  function setBiome(idx) {
    biomeIndex = Math.max(0, Math.min((window.PearlData?.BIOMES.length || 5) - 1, idx));
    if (musicEnabled && !paused) {
      refreshPad();
    }
  }

  function setPaused(isPaused) {
    paused = !!isPaused;
    if (!musicGain || !ctx) return;
    const now = ctx.currentTime;
    musicGain.gain.cancelScheduledValues(now);
    musicGain.gain.setTargetAtTime(musicEnabled && !paused ? 0.22 : 0.0001, now, 0.14);
  }

  function tone(freq, duration = 0.18, options = {}) {
    if (!sfxEnabled) return;
    const c = ensureContext();
    if (!c || c.state !== 'running') return;
    const {
      type = 'sine',
      delay = 0,
      volume = 0.14,
      endFreq = null,
      attack = 0.008,
      filterFreq = null
    } = options;

    const t = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + duration);
    }

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(volume, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    if (filterFreq) {
      const filter = c.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(filterFreq, t);
      osc.connect(filter).connect(gain).connect(sfxGain);
    } else {
      osc.connect(gain).connect(sfxGain);
    }

    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  function noiseBurst(duration = 0.24, volume = 0.08, cutoff = 520, delay = 0) {
    if (!sfxEnabled) return;
    const c = ensureContext();
    if (!c || c.state !== 'running') return;
    const sampleRate = c.sampleRate;
    const length = Math.max(1, Math.floor(sampleRate * duration));
    const buffer = c.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    }
    const src = c.createBufferSource();
    src.buffer = buffer;
    const filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = cutoff;
    filter.Q.value = 1.4;
    const gain = c.createGain();
    const t = c.currentTime + delay;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(filter).connect(gain).connect(sfxGain);
    src.start(t);
    src.stop(t + duration + 0.02);
  }

  function stopPad() {
    if (!padNodes.length) return;
    const c = ctx;
    for (const node of padNodes) {
      try {
        if (node.gain && c) {
          node.gain.gain.setTargetAtTime(0.0001, c.currentTime, 0.25);
        }
        if (node.osc && c) {
          node.osc.stop(c.currentTime + 0.6);
        }
      } catch {}
    }
    padNodes = [];
  }

  function refreshPad() {
    stopPad();
    if (!musicEnabled || paused) return;
    const c = ensureContext();
    if (!c || c.state !== 'running') return;
    const biome = window.PearlData?.BIOMES[biomeIndex];
    const chord = biome?.padChord || [130.81, 196.0, 246.94];
    const t = c.currentTime;

    chord.forEach((freq, i) => {
      const osc = c.createOscillator();
      const filter = c.createBiquadFilter();
      const gain = c.createGain();
      osc.type = i === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(420 + i * 90, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(i === 0 ? 0.12 : 0.055, t + 1.2);
      osc.connect(filter).connect(gain).connect(musicGain);
      osc.start(t);
      padNodes.push({ osc, gain });
    });
  }

  function scheduleMusicNote() {
    if (!musicEnabled || paused) return;
    const c = ensureContext();
    if (!c || c.state !== 'running') return;
    if (!padNodes.length) refreshPad();

    const biome = window.PearlData?.BIOMES[biomeIndex];
    const scale = biome?.scale || [261.63, 293.66, 329.63, 392.0, 440.0, 523.25];
    const pattern = [0, 2, 4, 5, 3, 4, 2, 6, 4, 1, 5, 7, 4, 2, 3, 0];
    const idx = pattern[musicStep % pattern.length];
    const rest = musicStep % 4 === 3 && Math.random() < 0.35;
    musicStep++;
    if (rest) return;

    const freq = scale[idx % scale.length];
    const t = c.currentTime;
    const osc = c.createOscillator();
    const filter = c.createBiquadFilter();
    const gain = c.createGain();
    osc.type = biomeIndex >= 2 ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(biomeIndex === 4 ? 900 : 1450, t);

    const dur = 0.62;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.11, t + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(filter).connect(gain).connect(musicGain);
    osc.start(t);
    osc.stop(t + dur + 0.04);

    // Subtle soft echo on deeper biomes
    if (biomeIndex >= 2) {
      const echo = c.createOscillator();
      const eGain = c.createGain();
      echo.type = 'sine';
      echo.frequency.setValueAtTime(freq * 2, t + 0.24);
      eGain.gain.setValueAtTime(0.0001, t + 0.24);
      eGain.gain.linearRampToValueAtTime(0.035, t + 0.27);
      eGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.78);
      echo.connect(eGain).connect(musicGain);
      echo.start(t + 0.24);
      echo.stop(t + 0.8);
    }
  }

  function startMusicLoop() {
    if (musicTimer) return;
    setPaused(paused);
    refreshPad();
    musicTimer = setInterval(scheduleMusicNote, 560);
  }

  function stopMusicLoop() {
    if (musicTimer) {
      clearInterval(musicTimer);
      musicTimer = null;
    }
    stopPad();
  }

  // Gameplay SFX
  function playClick() {
    tone(660, 0.07, { type: 'sine', volume: 0.09, endFreq: 820 });
  }

  function playMove() {
    tone(440, 0.055, { type: 'triangle', volume: 0.06, endFreq: 520 });
  }

  function playSonar(deepScan = false) {
    tone(1180, 0.52, { type: 'sine', volume: 0.16, endFreq: 1120 });
    tone(2360, 0.24, { type: 'sine', volume: 0.05, delay: 0.02 });
    tone(1160, 0.36, { type: 'sine', volume: 0.07, delay: 0.26, endFreq: 1090 });
    if (deepScan) {
      tone(1568, 0.3, { type: 'triangle', volume: 0.08, delay: 0.14 });
    }
  }

  function playDiveStart(turbo = false) {
    tone(turbo ? 165 : 130, 0.26, {
      type: 'triangle',
      volume: 0.11,
      endFreq: turbo ? 260 : 190,
      filterFreq: 680
    });
    noiseBurst(turbo ? 0.28 : 0.22, turbo ? 0.075 : 0.055, turbo ? 760 : 520);
  }

  function playTurn() {
    tone(360, 0.09, { type: 'sine', volume: 0.07, endFreq: 490 });
    tone(520, 0.08, { type: 'sine', volume: 0.05, delay: 0.04, endFreq: 640 });
  }

  function playCollect(combo = 1, rare = false) {
    const shift = Math.min(6, Math.max(0, combo - 1));
    const mult = Math.pow(1.05946, shift);
    const notes = rare
      ? [523.25, 659.25, 783.99, 987.77, 1174.66]
      : [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      tone(n * mult, rare ? 0.36 : 0.24, {
        type: i === notes.length - 1 ? 'triangle' : 'sine',
        delay: i * 0.065,
        volume: rare ? 0.15 : 0.13
      });
    });
    // Bubble sparkle
    tone(1480 * mult, 0.11, { type: 'sine', delay: 0.18, volume: 0.06, endFreq: 1920 * mult });
  }

  function playMiss() {
    tone(230, 0.15, { type: 'triangle', volume: 0.12, endFreq: 175, filterFreq: 600 });
    tone(170, 0.22, { type: 'sine', delay: 0.09, volume: 0.1, endFreq: 130 });
  }

  function playUnlock() {
    const notes = [440, 554.37, 659.25, 880, 1108.73];
    notes.forEach((n, i) => {
      tone(n, 0.32, { type: 'triangle', delay: i * 0.075, volume: 0.15 });
    });
  }

  function playBiomeDive() {
    noiseBurst(0.45, 0.07, 420);
    tone(220, 0.38, { type: 'sine', volume: 0.1, endFreq: 330 });
    tone(330, 0.42, { type: 'triangle', delay: 0.12, volume: 0.1, endFreq: 440 });
  }

  function playTick(urgent = false) {
    tone(urgent ? 940 : 720, 0.05, { type: 'sine', volume: urgent ? 0.09 : 0.05 });
  }

  return {
    unlock,
    setSfx,
    setMusic,
    setBiome,
    setPaused,
    get sfxEnabled() { return sfxEnabled; },
    get musicEnabled() { return musicEnabled; },
    playClick,
    playMove,
    playSonar,
    playDiveStart,
    playTurn,
    playCollect,
    playMiss,
    playUnlock,
    playBiomeDive,
    playTick
  };
})();
