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
  let hydroNode = null;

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
      musicGain.gain.value = 0.24;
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
    musicGain.gain.setTargetAtTime(musicEnabled && !paused ? 0.24 : 0.0001, now, 0.16);
  }

  function tone(freq, duration = 0.18, options = {}) {
    if (!sfxEnabled) return;
    const c = ensureContext();
    if (!c || c.state !== 'running') return;
    const {
      type = 'sine',
      delay = 0,
      volume = 0.13,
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
    filter.Q.value = 1.6;
    const gain = c.createGain();
    const t = c.currentTime + delay;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(filter).connect(gain).connect(sfxGain);
    src.start(t);
    src.stop(t + duration + 0.02);
  }

  // Deep-ocean hydrophone current bed (looped brown-filtered noise)
  function startHydrophoneBed() {
    stopHydrophoneBed();
    const c = ensureContext();
    if (!c || c.state !== 'running') return;
    const len = c.sampleRate * 2;
    const buf = c.createBuffer(1, len, c.sampleRate);
    const out = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.025 * white) / 1.025;
      out[i] = last * 2.8;
    }
    const src = c.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 210;
    const gain = c.createGain();
    gain.gain.value = 0.075;
    src.connect(filter).connect(gain).connect(musicGain);
    src.start();
    hydroNode = { src, gain };
  }

  function stopHydrophoneBed() {
    if (!hydroNode) return;
    try {
      hydroNode.src.stop();
    } catch {}
    hydroNode = null;
  }

  function playDistantWhaleCall() {
    if (!musicEnabled || paused) return;
    const c = ensureContext();
    if (!c || c.state !== 'running') return;
    const t = c.currentTime;
    const osc = c.createOscillator();
    const filter = c.createBiquadFilter();
    const gain = c.createGain();
    osc.type = 'sine';
    const base = biomeIndex >= 3 ? 128 : 165;
    osc.frequency.setValueAtTime(base, t);
    osc.frequency.exponentialRampToValueAtTime(base * 1.48, t + 0.85);
    osc.frequency.exponentialRampToValueAtTime(base * 0.86, t + 2.2);
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.055, t + 0.45);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 2.3);
    osc.connect(filter).connect(gain).connect(musicGain);
    osc.start(t);
    osc.stop(t + 2.4);
  }

  function stopPad() {
    if (!padNodes.length) return;
    const c = ctx;
    for (const node of padNodes) {
      try {
        if (node.gain && c) node.gain.gain.setTargetAtTime(0.0001, c.currentTime, 0.25);
        if (node.osc && c) node.osc.stop(c.currentTime + 0.6);
      } catch {}
    }
    padNodes = [];
  }

  function refreshPad() {
    stopPad();
    if (!musicEnabled || paused) return;
    const c = ensureContext();
    if (!c || c.state !== 'running') return;
    if (!hydroNode) startHydrophoneBed();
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
      filter.frequency.setValueAtTime(360 + i * 85, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(i === 0 ? 0.1 : 0.045, t + 1.3);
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

    // Occasional atmospheric distant whale song in deeper canyons
    if (biomeIndex >= 1 && musicStep > 0 && musicStep % 22 === 0 && Math.random() < 0.65) {
      playDistantWhaleCall();
    }

    const biome = window.PearlData?.BIOMES[biomeIndex];
    const scale = biome?.scale || [261.63, 293.66, 329.63, 392.0, 440.0, 523.25];
    const pattern = [0, 2, 4, 5, 3, 4, 2, 6, 4, 1, 5, 7, 4, 2, 3, 0];
    const idx = pattern[musicStep % pattern.length];
    const rest = musicStep % 4 === 3 && Math.random() < 0.4;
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
    filter.frequency.setValueAtTime(biomeIndex === 4 ? 780 : 1250, t);

    const dur = 0.72;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.09, t + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(filter).connect(gain).connect(musicGain);
    osc.start(t);
    osc.stop(t + dur + 0.04);

    // Underwater acoustic reflection echo
    if (biomeIndex >= 1) {
      const echo = c.createOscillator();
      const eGain = c.createGain();
      echo.type = 'sine';
      echo.frequency.setValueAtTime(freq * 2, t + 0.26);
      eGain.gain.setValueAtTime(0.0001, t + 0.26);
      eGain.gain.linearRampToValueAtTime(0.028, t + 0.29);
      eGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.88);
      echo.connect(eGain).connect(musicGain);
      echo.start(t + 0.26);
      echo.stop(t + 0.9);
    }
  }

  function startMusicLoop() {
    if (musicTimer) return;
    setPaused(paused);
    refreshPad();
    musicTimer = setInterval(scheduleMusicNote, 620);
  }

  function stopMusicLoop() {
    if (musicTimer) {
      clearInterval(musicTimer);
      musicTimer = null;
    }
    stopPad();
    stopHydrophoneBed();
  }

  // Realistic submersible & underwater SFX
  function playClick() {
    tone(740, 0.06, { type: 'sine', volume: 0.075, endFreq: 880 });
  }

  function playMove() {
    tone(520, 0.045, { type: 'sine', volume: 0.045, endFreq: 590 });
  }

  function playSonar(deepScan = false) {
    // Authentic metallic active-sonar ping + decaying canyon echoes
    tone(1320, 0.68, { type: 'sine', volume: 0.17, endFreq: 1295, attack: 0.005 });
    tone(2640, 0.28, { type: 'sine', volume: 0.045, delay: 0.01 });
    tone(1312, 0.48, { type: 'sine', volume: 0.065, delay: 0.34, endFreq: 1280 });
    tone(1300, 0.36, { type: 'sine', volume: 0.028, delay: 0.68, endFreq: 1270 });
    if (deepScan) {
      tone(1760, 0.35, { type: 'triangle', volume: 0.06, delay: 0.14 });
    }
  }

  function playDiveStart(turbo = false) {
    // Shrouded azimuth thruster spool-up + cavitation wash
    tone(turbo ? 128 : 96, 0.32, {
      type: 'sawtooth',
      volume: 0.05,
      endFreq: turbo ? 210 : 152,
      filterFreq: 380
    });
    noiseBurst(turbo ? 0.32 : 0.26, turbo ? 0.08 : 0.06, turbo ? 640 : 440);
  }

  function playTurn() {
    // Subtle ballast trim valve / azimuth vector shift
    noiseBurst(0.11, 0.045, 760);
    tone(310, 0.08, { type: 'sine', volume: 0.06, endFreq: 420 });
  }

  function playCollect(combo = 1, rare = false) {
    // Soft hydraulic manipulator scoop + natural pearlescent chime chord
    noiseBurst(0.14, 0.045, 920);
    const shift = Math.min(6, Math.max(0, combo - 1));
    const mult = Math.pow(1.05946, shift);
    const notes = rare
      ? [523.25, 659.25, 783.99, 987.77, 1174.66]
      : [493.88, 659.25, 783.99, 987.77];
    notes.forEach((n, i) => {
      tone(n * mult, rare ? 0.42 : 0.28, {
        type: 'sine',
        delay: 0.04 + i * 0.065,
        volume: rare ? 0.14 : 0.115
      });
    });
  }

  function playMiss() {
    // Muted hull sonar thump (gentle feedback)
    tone(195, 0.16, { type: 'triangle', volume: 0.11, endFreq: 145, filterFreq: 480 });
    tone(142, 0.24, { type: 'sine', delay: 0.09, volume: 0.09, endFreq: 112 });
  }

  function playUnlock() {
    const notes = [440, 554.37, 659.25, 880, 1108.73];
    notes.forEach((n, i) => {
      tone(n, 0.36, { type: 'triangle', delay: i * 0.075, volume: 0.13, filterFreq: 1600 });
    });
  }

  function playBiomeDive() {
    noiseBurst(0.55, 0.08, 320);
    tone(165, 0.45, { type: 'sine', volume: 0.09, endFreq: 220 });
    tone(246.94, 0.48, { type: 'sine', delay: 0.14, volume: 0.085, endFreq: 329.63 });
  }

  function playTick(urgent = false) {
    tone(urgent ? 980 : 740, 0.045, { type: 'sine', volume: urgent ? 0.085 : 0.045 });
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
