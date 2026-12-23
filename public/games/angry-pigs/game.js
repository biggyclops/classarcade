'use strict';

(() => {
  const { WORLDS, BIRDS, LEVELS } = window.AngryPigsData;
  const AudioFX = window.AngryPigsAudio;

  const $ = (id) => document.getElementById(id);
  const canvas = $('field');
  const ctx = canvas.getContext('2d', { alpha: false });
  const dlg = $('modal');

  const LOGICAL_W = 840;
  const LOGICAL_H = 540;
  const ORIGIN_X = 84;
  const ORIGIN_Y = 476;
  const STEP = 50;
  const MAX_X = 14;
  const MAX_Y = 9;

  const X = (gx) => ORIGIN_X + gx * STEP;
  const Y = (gy) => ORIGIN_Y - gy * STEP;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const randRange = (a, b) => a + Math.random() * (b - a);

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isLikelyChromebook = /\bCrOS\b/i.test(navigator.userAgent);

  // Offscreen static caches for 60fps Chromebook performance
  const bgCache = document.createElement('canvas');
  const gridCache = document.createElement('canvas');
  let renderScale = 1;
  let cachedWorld = -1;

  function syncCanvasResolution() {
    const dpr = window.devicePixelRatio || 1;
    renderScale = isLikelyChromebook ? Math.min(dpr, 1.5) : Math.min(dpr, 2);
    const pw = Math.round(LOGICAL_W * renderScale);
    const ph = Math.round(LOGICAL_H * renderScale);
    if (canvas.width === pw && canvas.height === ph && cachedWorld === currentWorldIdx()) return;
    canvas.width = pw;
    canvas.height = ph;
    bgCache.width = pw;
    bgCache.height = ph;
    gridCache.width = pw;
    gridCache.height = ph;
    cachedWorld = -1;
    rebuildStaticCaches();
  }

  // Persistent progress
  const STORAGE_KEY = 'angryPigs.slope.v1';
  let progress = loadProgress();
  function loadProgress() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      return {
        stars: raw.stars || {},
        bestScore: Number(raw.bestScore || 0)
      };
    } catch {
      return { stars: {}, bestScore: 0 };
    }
  }
  function saveProgress() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    } catch {}
  }

  // Game state
  let levelIdx = 0;
  let rise = 1;
  let run = 3;
  let bVal = 1;
  let visualTowerB = 1;
  let score = 0;
  let showHintTriangle = false;
  let hintUsed = false;
  let quiver = []; // ['red', 'red', 'chuck']
  let selectedBirdIdx = 0;
  let blocks = [];
  let pigs = [];
  let activeBird = null;
  let trailPoints = [];
  let lastTrail = [];
  let particles = [];
  let shockwaves = [];
  let popups = [];
  let coordPing = null; // { gx, gy, until }
  let clouds = [];
  let shakeTime = 0;
  let shakeMag = 0;
  let settleTimer = 0;
  let phase = 'aim'; // 'aim' | 'flying' | 'settling' | 'won' | 'lost'
  let worldTime = 0;
  let lastFrame = performance.now();
  let rafId = 0;

  function currentLevel() {
    return LEVELS[levelIdx];
  }

  function currentWorldIdx() {
    return currentLevel().world;
  }

  function gcd(a, b) {
    a = Math.abs(Math.round(a));
    b = Math.abs(Math.round(b));
    while (b) {
      const t = b;
      b = a % b;
      a = t;
    }
    return a || 1;
  }

  function formatSlopeHTML(r, d) {
    if (r === 0) return '<span class="c-rise">0</span>';
    const g = gcd(r, d);
    const sr = r / g;
    const sd = d / g;
    if (sd === 1) return `<span class="c-rise">${sr}</span>`;
    return `(<span class="c-rise">${sr}</span>/<span class="c-run">${sd}</span>)`;
  }

  function formatSlopePlain(r, d) {
    if (r === 0) return '0';
    const g = gcd(r, d);
    const sr = r / g;
    const sd = d / g;
    return sd === 1 ? String(sr) : `${sr}/${sd}`;
  }

  // =========================================================================
  // STATIC CACHES: SCENIC WORLD BACKDROP + CRISP COORDINATE GRID
  // =========================================================================

  function rebuildStaticCaches() {
    const wIdx = currentWorldIdx();
    if (cachedWorld === wIdx) return;
    cachedWorld = wIdx;
    renderWorldBackdrop(WORLDS[wIdx]);
    renderCoordinateGrid();
  }

  function renderWorldBackdrop(world) {
    const c = bgCache.getContext('2d');
    c.save();
    c.setTransform(renderScale, 0, 0, renderScale, 0, 0);

    // Sky gradient
    const sg = c.createLinearGradient(0, 0, 0, ORIGIN_Y);
    sg.addColorStop(0, world.skyTop);
    sg.addColorStop(0.58, world.skyMid);
    sg.addColorStop(1, world.skyBot);
    c.fillStyle = sg;
    c.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Warm sun / moon disc
    const sunG = c.createRadialGradient(690, 92, 10, 690, 92, 95);
    sunG.addColorStop(0, world.id === 'ironpeak' ? 'rgba(225, 240, 255, 0.72)' : 'rgba(255, 248, 200, 0.85)');
    sunG.addColorStop(0.45, world.id === 'ironpeak' ? 'rgba(150, 198, 240, 0.22)' : 'rgba(255, 224, 145, 0.25)');
    sunG.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = sunG;
    c.beginPath();
    c.arc(690, 92, 95, 0, Math.PI * 2);
    c.fill();

    // Distant hills / peaks
    c.fillStyle = world.farHill;
    c.beginPath();
    if (world.id === 'ironpeak') {
      c.moveTo(0, 420);
      c.lineTo(130, 310);
      c.lineTo(250, 385);
      c.lineTo(410, 275);
      c.lineTo(570, 380);
      c.lineTo(710, 290);
      c.lineTo(840, 370);
    } else {
      c.moveTo(0, 420);
      c.quadraticCurveTo(180, 340, 370, 405);
      c.quadraticCurveTo(580, 330, 840, 395);
    }
    c.lineTo(840, LOGICAL_H);
    c.lineTo(0, LOGICAL_H);
    c.closePath();
    c.fill();

    // Closer rolling hills
    c.fillStyle = world.nearHill;
    c.beginPath();
    c.moveTo(0, 452);
    c.quadraticCurveTo(220, 402, 460, 456);
    c.quadraticCurveTo(660, 414, 840, 444);
    c.lineTo(840, LOGICAL_H);
    c.lineTo(0, LOGICAL_H);
    c.closePath();
    c.fill();

    // Soil & lush grass floor (y = 0 line sits cleanly at ORIGIN_Y!)
    const soilG = c.createLinearGradient(0, ORIGIN_Y, 0, LOGICAL_H);
    soilG.addColorStop(0, world.groundMid);
    soilG.addColorStop(1, world.groundBot);
    c.fillStyle = soilG;
    c.fillRect(0, ORIGIN_Y, LOGICAL_W, LOGICAL_H - ORIGIN_Y);

    // Grass / stone lip along y = 0
    c.fillStyle = world.groundTop;
    c.fillRect(0, ORIGIN_Y - 3, LOGICAL_W, 13);
    c.fillStyle = 'rgba(255,255,255,0.16)';
    c.fillRect(0, ORIGIN_Y - 3, LOGICAL_W, 3);

    c.restore();
  }

  function renderCoordinateGrid() {
    const c = gridCache.getContext('2d');
    c.save();
    c.setTransform(renderScale, 0, 0, renderScale, 0, 0);
    c.clearRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Subtle crisp coordinate grid lines
    c.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    c.lineWidth = 1.1;
    c.beginPath();
    for (let x = 0; x <= MAX_X; x++) {
      const px = X(x);
      c.moveTo(px, Y(MAX_Y));
      c.lineTo(px, Y(0));
    }
    for (let y = 0; y <= MAX_Y; y++) {
      const py = Y(y);
      c.moveTo(X(0), py);
      c.lineTo(X(MAX_X), py);
    }
    c.stroke();

    // Bold X-axis (gold) and Y-axis (aqua)
    c.strokeStyle = '#ffd65c';
    c.lineWidth = 2.8;
    c.beginPath();
    c.moveTo(X(0), Y(0));
    c.lineTo(X(MAX_X) + 18, Y(0));
    c.moveTo(X(MAX_X) + 10, Y(0) - 5);
    c.lineTo(X(MAX_X) + 18, Y(0));
    c.lineTo(X(MAX_X) + 10, Y(0) + 5);
    c.stroke();

    c.strokeStyle = '#5eead4';
    c.beginPath();
    c.moveTo(X(0), Y(0));
    c.lineTo(X(0), Y(MAX_Y) - 14);
    c.moveTo(X(0) - 5, Y(MAX_Y) - 6);
    c.lineTo(X(0), Y(MAX_Y) - 14);
    c.lineTo(X(0) + 5, Y(MAX_Y) - 6);
    c.stroke();

    // High-contrast axis numerals
    c.font = '700 15px DM, system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    c.lineJoin = 'round';
    c.lineWidth = 4;
    c.strokeStyle = 'rgba(20, 14, 8, 0.88)';

    const label = (tx, ty, txt, col) => {
      c.strokeText(txt, tx, ty);
      c.fillStyle = col;
      c.fillText(txt, tx, ty);
    };

    for (let x = 0; x <= MAX_X; x++) {
      label(X(x), Y(0) + 23, String(x), x === 0 ? '#ffffff' : '#ffe896');
    }
    for (let y = 1; y <= MAX_Y; y++) {
      label(X(0) - 22, Y(y) + 5, String(y), '#99fff0');
    }
    label(X(MAX_X) + 28, Y(0) + 5, 'x', '#ffd65c');
    label(X(0) - 22, Y(MAX_Y) - 14, 'y', '#5eead4');

    c.restore();
  }

  // =========================================================================
  // LEVEL LOADING & EQUATION CONTROLS
  // =========================================================================

  function loadLevel(idx) {
    levelIdx = (idx + LEVELS.length) % LEVELS.length;
    const lvl = currentLevel();
    const world = WORLDS[lvl.world];

    document.documentElement.style.setProperty('--bg-top', world.id === 'quarry' ? '#3a2224' : world.id === 'ironpeak' ? '#16283d' : '#1d3524');

    rise = lvl.defaultRise;
    run = lvl.defaultRun;
    bVal = lvl.defaultB;
    visualTowerB = bVal;
    score = 0;
    showHintTriangle = false;
    hintUsed = false;
    phase = 'aim';
    activeBird = null;
    trailPoints = [];
    lastTrail = [];
    particles = [];
    shockwaves = [];
    popups = [];
    coordPing = null;
    quiver = [...lvl.birds];
    selectedBirdIdx = 0;

    // Instantiate physics blocks
    blocks = lvl.blocks.map((b, i) => ({
      id: i,
      cx: b.cx,
      cy: b.cy,
      w: b.w,
      h: b.h,
      mat: b.mat,
      hp: b.mat === 'stone' ? 3 : b.mat === 'wood' ? 2 : b.mat === 'bumper' ? 999 : 1,
      maxHp: b.mat === 'stone' ? 3 : b.mat === 'wood' ? 2 : b.mat === 'bumper' ? 999 : 1,
      vx: 0,
      vy: 0,
      rot: 0,
      vrot: 0,
      alive: true,
      static: b.mat === 'bumper',
      flash: 0
    }));

    // Instantiate expressive pigs
    pigs = lvl.pigs.map((p, i) => ({
      id: i,
      cx: p.cx,
      cy: p.cy,
      r: p.kind === 'king' ? 0.44 : p.kind === 'foreman' ? 0.38 : 0.34,
      kind: p.kind,
      hp: p.kind === 'king' ? 3 : p.kind === 'foreman' ? 2 : 1,
      maxHp: p.kind === 'king' ? 3 : p.kind === 'foreman' ? 2 : 1,
      vx: 0,
      vy: 0,
      rot: 0,
      alive: true,
      blinkPhase: i * 1.9 + Math.random() * 2,
      scaredUntil: 0
    }));

    if (!clouds.length) {
      for (let i = 0; i < 5; i++) {
        clouds.push({ x: randRange(40, LOGICAL_W - 40), y: randRange(40, 165), s: randRange(0.7, 1.25), v: randRange(5, 11) });
      }
    }

    syncCanvasResolution();
    rebuildStaticCaches();
    updateUI();
    $('statusMsg').textContent = lvl.lockB
      ? `Tower fixed at b = ${bVal}. Adjust Rise and Run to find the right slope m!`
      : lvl.mode === 'ricochet'
        ? `World 3: Match parallel chutes or bank off Steel ⊥ Bumpers (m⊥ = -1/m)!`
        : `Adjust both slope m and tower height b (y = mx + b), then hit LAUNCH!`;
  }

  function updateEquationDisplay() {
    const lvl = currentLevel();
    const slopeHtml = formatSlopeHTML(rise, run);
    const bPart = bVal === 0 ? '' : ` + <span class="c-b">${bVal}</span>`;
    if (rise === 0) {
      $('eqDisplay').innerHTML = `y = <span class="c-b">${bVal}</span> <small style="font-size:0.55em;color:#c9bca5">(m = 0)</small>`;
    } else {
      $('eqDisplay').innerHTML = `y = ${slopeHtml}x${bPart}`;
    }

    $('riseVal').textContent = rise > 0 ? `+${rise}` : String(rise);
    $('runVal').textContent = String(run);
    $('bVal').textContent = String(bVal);

    const bBox = $('bBox');
    bBox.classList.toggle('locked', !!lvl.lockB);
    $('bLockLabel').textContent = lvl.lockB ? 'W1' : 'Tower';
    $('bDec').disabled = !!lvl.lockB || bVal <= 0 || phase !== 'aim';
    $('bInc').disabled = !!lvl.lockB || bVal >= 8 || phase !== 'aim';
    $('riseDec').disabled = rise <= -6 || phase !== 'aim';
    $('riseInc').disabled = rise >= 6 || phase !== 'aim';
    $('runDec').disabled = run <= 1 || phase !== 'aim';
    $('runInc').disabled = run >= 6 || phase !== 'aim';
    $('launchBtn').disabled = phase !== 'aim' || quiver.length === 0;

    // Sync typed input placeholder / text gently without clobbering active typing
    if (document.activeElement !== $('eqInput')) {
      const mStr = formatSlopePlain(rise, run);
      $('eqInput').value = rise === 0 ? `y = ${bVal}` : (bVal === 0 ? `y = ${mStr}x` : `y = ${mStr}x + ${bVal}`);
    }
  }

  function renderQuiverUI() {
    const qEl = $('quiver');
    if (!quiver.length) {
      qEl.innerHTML = '<span class="tag">Out of birds</span>';
      return;
    }
    selectedBirdIdx = clamp(selectedBirdIdx, 0, quiver.length - 1);
    qEl.innerHTML = quiver.map((type, idx) => {
      const b = BIRDS[type];
      return `<button type="button" class="bird-chip ${idx === selectedBirdIdx ? 'active' : ''}" data-idx="${idx}" title="${b.desc}">
        <span class="bird-dot" style="background:${b.color}"></span>${b.name.split(' ')[0]}
      </button>`;
    }).join('');
    qEl.querySelectorAll('.bird-chip').forEach((btn) => {
      btn.onclick = () => {
        if (phase !== 'aim') return;
        selectedBirdIdx = Number(btn.dataset.idx);
        AudioFX.playClick();
        renderQuiverUI();
      };
    });
  }

  function updateUI() {
    const lvl = currentLevel();
    const world = WORLDS[lvl.world];
    const alivePigs = pigs.filter((p) => p.alive).length;
    const totalStars = Object.values(progress.stars).reduce((a, b) => a + b, 0);

    $('lvlBadge').textContent = `L${lvl.id} • ${lvl.title}`;
    $('lvlTitle').textContent = `${lvl.id}. ${lvl.title}`;
    $('conceptTag').textContent = `World ${lvl.world + 1} • ${world.concept}`;
    $('worldChip').textContent = `World ${lvl.world + 1} • ${world.name}`;
    $('pigsChip').textContent = `Pigs Left: ${alivePigs}`;
    $('starsTotal').textContent = `★ ${totalStars}/${LEVELS.length * 3}`;
    $('scoreVal').textContent = score.toLocaleString();
    $('birdsVal').textContent = String(quiver.length);
    $('pigsVal').textContent = String(alivePigs);
    $('bestScore').textContent = `Best ${progress.bestScore.toLocaleString()}`;

    renderQuiverUI();
    updateEquationDisplay();
  }

  // Flexible slope/equation parser (e.g. "1/2", "-2/3", "0.5", "y = -1/2x + 7")
  function applyTypedEquation(raw) {
    if (phase !== 'aim') return;
    const lvl = currentLevel();
    const txt = String(raw || '').trim().toLowerCase().replace(/\s+/g, '');
    if (!txt) return;

    let parsedM = null;
    let parsedB = null;

    // Full equation form y = mx + b or mx + b
    const clean = txt.replace(/^y=/, '');
    if (clean.includes('x')) {
      const [mPart, bPart] = clean.split('x');
      if (mPart === '' || mPart === '+') parsedM = [1, 1];
      else if (mPart === '-') parsedM = [-1, 1];
      else parsedM = parseNumberOrFraction(mPart);
      if (bPart) {
        const bNum = Number(bPart);
        if (Number.isFinite(bNum)) parsedB = Math.round(bNum);
      } else {
        parsedB = 0;
      }
    } else {
      // Just a slope fraction/number, or horizontal constant y = b
      if (txt.startsWith('y=')) {
        const val = Number(clean);
        if (Number.isFinite(val)) {
          parsedM = [0, 1];
          parsedB = Math.round(val);
        }
      } else {
        parsedM = parseNumberOrFraction(clean);
      }
    }

    if (parsedM) {
      let [nr, nd] = parsedM;
      if (nd < 0) { nr = -nr; nd = -nd; }
      const g = gcd(nr, nd);
      nr = clamp(Math.round(nr / g), -6, 6);
      nd = clamp(Math.round(nd / g), 1, 6);
      rise = nr;
      run = nd;
    }

    if (parsedB !== null && !lvl.lockB) {
      bVal = clamp(parsedB, 0, 8);
    }

    AudioFX.playClick();
    updateEquationDisplay();
    $('statusMsg').textContent = `Equation set to y = ${formatSlopePlain(rise, run)}x + ${bVal}. Ready to launch!`;
  }

  function parseNumberOrFraction(str) {
    const s = str.replace(/[()]/g, '');
    if (s.includes('/')) {
      const [a, b] = s.split('/').map(Number);
      if (Number.isFinite(a) && Number.isFinite(b) && b !== 0) return [a, b];
      return null;
    }
    const num = Number(s);
    if (!Number.isFinite(num)) return null;
    // Approximate simple decimal to fraction with denominator 1..6
    let best = [Math.round(num), 1];
    let bestErr = Math.abs(num - best[0]);
    for (let d = 1; d <= 6; d++) {
      const n = Math.round(num * d);
      const err = Math.abs(num - n / d);
      if (err < bestErr - 1e-6) {
        bestErr = err;
        best = [n, d];
      }
    }
    return best;
  }

  // =========================================================================
  // LAUNCH & TACTILE 2D PHYSICS SOLVER
  // =========================================================================

  function launchShot() {
    if (phase !== 'aim' || !quiver.length || dlg.open) return;
    AudioFX.unlock();

    const birdType = quiver.splice(selectedBirdIdx, 1)[0];
    const spec = BIRDS[birdType];
    const m = rise / run;
    const len = Math.hypot(1, m);
    const speed = birdType === 'chuck' ? 18.5 : 14.8;

    activeBird = {
      type: birdType,
      spec,
      x: 0,
      y: bVal,
      vx: (1 / len) * speed,
      vy: (m / len) * speed,
      slope: m,
      r: 0.34,
      pierceLeft: spec.pierce,
      lastBumperId: -1,
      hitIds: new Set(),
      alive: true,
      spin: 0
    };

    trailPoints = [{ x: 0, y: bVal }];
    phase = 'flying';
    settleTimer = 0;

    AudioFX.playLaunch();
    spawnFeathers(X(0), Y(bVal), spec.color, 6);
    $('statusMsg').textContent = `Fired ${spec.name} along y = ${formatSlopePlain(rise, run)}x + ${bVal}!`;
    updateUI();
  }

  function triggerExplosion(gx, gy, radius, sourceLabel = 'BOOM!') {
    AudioFX.playExplosion();
    shakeTime = 0.38;
    shakeMag = 10;

    shockwaves.push({ x: X(gx), y: Y(gy), r: 10, maxR: radius * STEP * 1.15, life: 0, maxLife: 0.45, color: '#ffae42' });
    shockwaves.push({ x: X(gx), y: Y(gy), r: 6, maxR: radius * STEP * 0.8, life: -0.05, maxLife: 0.36, color: '#fff3a8' });

    // Fireball & smoke particles
    for (let i = 0; i < 24; i++) {
      const ang = randRange(0, Math.PI * 2);
      const spd = randRange(45, 220);
      particles.push({
        kind: i % 3 === 0 ? 'smoke' : 'fire',
        x: X(gx),
        y: Y(gy),
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 30,
        r: randRange(4, 13),
        rot: 0,
        vrot: 0,
        life: 0,
        maxLife: randRange(0.35, 0.8),
        color: i % 3 === 0 ? '#524942' : (i % 2 === 0 ? '#ff6a2b' : '#ffe066')
      });
    }

    popups.push({ x: X(gx), y: Y(gy) - 18, vy: -42, text: sourceLabel, color: '#ffdf6b', life: 0, maxLife: 0.9 });

    // Apply blast damage & impulse to nearby blocks and pigs!
    for (const b of blocks) {
      if (!b.alive || b.static) continue;
      const dx = b.cx - gx;
      const dy = b.cy - gy;
      const d = Math.hypot(dx, dy);
      if (d <= radius + Math.max(b.w, b.h) * 0.5) {
        const dmg = d < radius * 0.72 ? 4 : 2;
        damageBlock(b, dmg, (dx / Math.max(0.2, d)) * 4.5, (dy / Math.max(0.2, d)) * 4.5 + 2.5);
      }
    }

    for (const p of pigs) {
      if (!p.alive) continue;
      const dx = p.cx - gx;
      const dy = p.cy - gy;
      const d = Math.hypot(dx, dy);
      if (d <= radius + p.r) {
        damagePig(p, 4);
      } else if (d <= radius * 2.1) {
        p.scaredUntil = performance.now() + 1800;
      }
    }
  }

  function damageBlock(b, dmg, pushVx = 0, pushVy = 0) {
    if (!b.alive || b.static) return;
    b.hp -= dmg;
    b.flash = 0.18;
    b.vx += pushVx;
    b.vy += pushVy;

    if (b.mat === 'tnt') {
      b.alive = false;
      score += 250;
      triggerExplosion(b.cx, b.cy, 2.75, 'TNT BLAST! +250');
      updateUI();
      return;
    }

    if (b.hp <= 0) {
      b.alive = false;
      const pts = b.mat === 'stone' ? 150 : b.mat === 'wood' ? 100 : 80;
      score += pts;
      if (b.mat === 'glass') AudioFX.playGlass();
      else if (b.mat === 'stone') AudioFX.playStone();
      else AudioFX.playWood();
      spawnDebris(X(b.cx), Y(b.cy), b.mat, 11);
      popups.push({ x: X(b.cx), y: Y(b.cy) - 10, vy: -32, text: `+${pts}`, color: '#fff3c4', life: 0, maxLife: 0.65 });
      updateUI();
    } else {
      if (b.mat === 'stone') AudioFX.playStone();
      else AudioFX.playWood();
      spawnDebris(X(b.cx), Y(b.cy), b.mat, 4);
    }
  }

  function damagePig(p, dmg) {
    if (!p.alive) return;
    p.hp -= dmg;
    p.scaredUntil = performance.now() + 1500;
    if (p.hp <= 0) {
      p.alive = false;
      const pts = p.kind === 'king' ? 1000 : p.kind === 'foreman' ? 600 : 400;
      score += pts;
      AudioFX.playPigPop();
      shakeTime = Math.max(shakeTime, 0.16);
      shakeMag = Math.max(shakeMag, 4.5);
      // Poof cloud + green star sparks
      for (let i = 0; i < 14; i++) {
        const ang = randRange(0, Math.PI * 2);
        const spd = randRange(35, 130);
        particles.push({
          kind: i % 2 === 0 ? 'smoke' : 'spark',
          x: X(p.cx),
          y: Y(p.cy),
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 20,
          r: randRange(4, 10),
          rot: 0,
          vrot: 0,
          life: 0,
          maxLife: randRange(0.4, 0.75),
          color: i % 2 === 0 ? '#d8f7bd' : '#8cf04a'
        });
      }
      popups.push({ x: X(p.cx), y: Y(p.cy) - 18, vy: -44, text: `POP! +${pts}`, color: '#a8ff6e', life: 0, maxLife: 0.95 });
      updateUI();
    } else {
      AudioFX.playPigPop();
      popups.push({ x: X(p.cx), y: Y(p.cy) - 16, vy: -30, text: 'CRACK!', color: '#ffe078', life: 0, maxLife: 0.6 });
    }
  }

  function spawnDebris(px, py, mat, count) {
    const colors = mat === 'glass'
      ? ['#c4f8ff', '#7ce6fa', '#ffffff']
      : mat === 'stone'
        ? ['#9aa5b0', '#6d7782', '#c8d0d6']
        : ['#e0a158', '#a86728', '#f5cb8c'];
    for (let i = 0; i < count; i++) {
      if (particles.length > 140) break;
      const ang = randRange(0, Math.PI * 2);
      const spd = randRange(45, 185);
      particles.push({
        kind: mat === 'wood' ? 'splinter' : 'shard',
        x: px + randRange(-8, 8),
        y: py + randRange(-8, 8),
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 55,
        r: randRange(3.5, 7.5),
        rot: randRange(0, Math.PI),
        vrot: randRange(-9, 9),
        life: 0,
        maxLife: randRange(0.45, 0.95),
        color: colors[i % colors.length]
      });
    }
  }

  function spawnFeathers(px, py, color, count) {
    for (let i = 0; i < count; i++) {
      const ang = randRange(0, Math.PI * 2);
      const spd = randRange(30, 110);
      particles.push({
        kind: 'feather',
        x: px,
        y: py,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 20,
        r: randRange(3, 5.5),
        rot: randRange(0, Math.PI),
        vrot: randRange(-5, 5),
        life: 0,
        maxLife: randRange(0.45, 0.85),
        color
      });
    }
  }

  function stepPhysics(dt) {
    // 1. Flying projectile along exact slope y = mx + b (or perpendicular m⊥ = -1/m after bumper!)
    if (activeBird && activeBird.alive) {
      const substeps = 4;
      const subDt = dt / substeps;
      for (let s = 0; s < substeps && activeBird.alive; s++) {
        activeBird.x += activeBird.vx * subDt;
        activeBird.y += activeBird.vy * subDt;
        activeBird.spin += subDt * 9;

        const lastPt = trailPoints[trailPoints.length - 1];
        if (!lastPt || Math.hypot(activeBird.x - lastPt.x, activeBird.y - lastPt.y) > 0.28) {
          trailPoints.push({ x: activeBird.x, y: activeBird.y });
        }

        // Scare nearby pigs dynamically!
        for (const p of pigs) {
          if (p.alive && Math.hypot(p.cx - activeBird.x, p.cy - activeBird.y) < 2.2) {
            p.scaredUntil = performance.now() + 700;
          }
        }

        // Check collision with pigs
        for (const p of pigs) {
          if (!p.alive) continue;
          if (Math.hypot(activeBird.x - p.cx, activeBird.y - p.cy) < activeBird.r + p.r) {
            damagePig(p, activeBird.spec.damage + 1);
            if (activeBird.spec.blast > 0) {
              triggerExplosion(activeBird.x, activeBird.y, activeBird.spec.blast, 'BOOMER!');
              activeBird.alive = false;
              break;
            }
          }
        }
        if (!activeBird.alive) break;

        // Check collision with blocks
        for (const b of blocks) {
          if (!b.alive) continue;
          const halfW = b.w / 2 + activeBird.r * 0.72;
          const halfH = b.h / 2 + activeBird.r * 0.72;
          if (Math.abs(activeBird.x - b.cx) <= halfW && Math.abs(activeBird.y - b.cy) <= halfH) {
            // World 3 Steel Perpendicular Deflector Bumper!
            if (b.mat === 'bumper') {
              if (activeBird.lastBumperId === b.id) continue;
              activeBird.lastBumperId = b.id;
              const speed = Math.hypot(activeBird.vx, activeBird.vy);
              const oldM = activeBird.slope;
              let perpM;
              let dirX = 1;
              let dirY;
              if (Math.abs(oldM) < 0.05) {
                dirX = 0;
                dirY = -1;
                perpM = null;
              } else {
                perpM = -1 / oldM;
                const len = Math.hypot(1, perpM);
                dirX = 1 / len;
                dirY = perpM / len;
              }
              activeBird.vx = dirX * speed;
              activeBird.vy = dirY * speed;
              activeBird.slope = perpM ?? -99;
              // Snap gently out of bumper center for clean bounce
              activeBird.x = b.cx + dirX * 0.35;
              activeBird.y = b.cy + dirY * 0.35;

              AudioFX.playRicochet();
              spawnDebris(X(b.cx), Y(b.cy), 'glass', 9);
              const labelM = perpM === null ? 'vertical' : (Math.abs(perpM - Math.round(perpM)) < 0.05 ? String(Math.round(perpM)) : perpM.toFixed(1));
              popups.push({ x: X(b.cx), y: Y(b.cy) - 24, vy: -26, text: `⊥ m = ${labelM}`, color: '#5eead4', life: 0, maxLife: 1.3 });
              $('statusMsg').textContent = `Perpendicular bounce! New slope m⊥ = ${labelM}!`;
              break;
            }

            if (activeBird.hitIds.has(b.id)) continue;
            activeBird.hitIds.add(b.id);

            if (activeBird.spec.blast > 0) {
              triggerExplosion(activeBird.x, activeBird.y, activeBird.spec.blast, 'BOOMER!');
              activeBird.alive = false;
              break;
            }

            const pushX = activeBird.vx * 0.25;
            const pushY = activeBird.vy * 0.15;
            damageBlock(b, activeBird.spec.damage, pushX, pushY);

            // Glass shatters effortlessly without costing pierce for Chuck; otherwise decrement pierce
            if (b.mat !== 'glass' || activeBird.type !== 'chuck') {
              activeBird.pierceLeft--;
            }
            if (activeBird.pierceLeft <= 0 || b.mat === 'stone') {
              spawnFeathers(X(activeBird.x), Y(activeBird.y), activeBird.spec.color, 10);
              activeBird.alive = false;
              break;
            }
          }
        }

        // Ground or off-grid bounds check
        if (activeBird.y <= activeBird.r * 0.6 || activeBird.x > MAX_X + 1.2 || activeBird.y > MAX_Y + 1.5) {
          if (activeBird.y <= activeBird.r * 0.6 && activeBird.spec.blast > 0) {
            triggerExplosion(activeBird.x, 0.3, activeBird.spec.blast, 'BOOMER!');
          } else {
            spawnFeathers(X(activeBird.x), Y(Math.max(0.2, activeBird.y)), activeBird.spec.color, 7);
          }
          activeBird.alive = false;
        }
      }

      if (!activeBird.alive) {
        lastTrail = [...trailPoints];
        activeBird = null;
        phase = 'settling';
        settleTimer = 0.75;
      }
    }

    // 2. Real 2D gravity & support-collapse solver for fort blocks and pigs!
    let anyMoving = false;
    const GRAVITY = -18.5;

    // Sort blocks bottom-to-top so lower supports resolve before upper decks
    const aliveBlocks = blocks.filter((b) => b.alive && !b.static).sort((a, b) => a.cy - b.cy);
    for (const b of aliveBlocks) {
      if (b.flash > 0) b.flash = Math.max(0, b.flash - dt);

      const bottom = b.cy - b.h / 2;
      let supportY = 0;
      let leftSupported = false;
      let rightSupported = false;

      if (bottom <= 0.03) {
        supportY = 0;
        leftSupported = rightSupported = true;
      } else {
        for (const other of blocks) {
          if (!other.alive || other.id === b.id || other.static) continue;
          const oTop = other.cy + other.h / 2;
          if (oTop <= bottom + 0.25 && oTop >= supportY - 0.05) {
            const overlapL = Math.max(b.cx - b.w / 2, other.cx - other.w / 2);
            const overlapR = Math.min(b.cx + b.w / 2, other.cx + other.w / 2);
            if (overlapR - overlapL > 0.14) {
              if (oTop > supportY) supportY = oTop;
              if (overlapL <= b.cx - b.w * 0.1) leftSupported = true;
              if (overlapR >= b.cx + b.w * 0.1) rightSupported = true;
            }
          }
        }
      }

      // Tip horizontally if cantilevered over an empty edge!
      if (b.w > 1.2 && bottom > 0.2) {
        if (leftSupported && !rightSupported) {
          b.vx += 3.2 * dt;
          b.vrot += 2.2 * dt;
        } else if (rightSupported && !leftSupported) {
          b.vx -= 3.2 * dt;
          b.vrot -= 2.2 * dt;
        }
      }

      // Gravity integration
      const targetCy = supportY + b.h / 2;
      if (b.cy > targetCy + 0.02 || b.vy > 0.1) {
        b.vy += GRAVITY * dt;
        b.cy += b.vy * dt;
        b.cx += b.vx * dt;
        b.rot += b.vrot * dt;
        anyMoving = true;

        if (b.cy <= targetCy) {
          const impact = Math.abs(b.vy);
          b.cy = targetCy;
          b.vy = 0;
          b.vx *= 0.4;
          b.vrot *= 0.3;
          b.rot *= 0.45;
          if (impact > 3.8) {
            // Heavy crash damage from collapse!
            damageBlock(b, b.mat === 'glass' ? 2 : 1);
            // Crush any pig directly underneath!
            for (const p of pigs) {
              if (p.alive && Math.abs(p.cx - b.cx) < b.w * 0.55 + p.r && Math.abs(p.cy - (b.cy - b.h / 2)) < 0.75) {
                damagePig(p, 3);
              }
            }
          }
        }
      } else {
        b.cy = targetCy;
        b.vx *= Math.pow(0.05, dt);
        b.rot *= Math.pow(0.08, dt);
        b.vrot = 0;
      }
      b.cx = clamp(b.cx, 1.2, MAX_X + 0.5);
    }

    // Gravity & impact pops for pigs
    for (const p of pigs) {
      if (!p.alive) continue;
      let supportY = 0;
      for (const b of blocks) {
        if (!b.alive || b.static) continue;
        const oTop = b.cy + b.h / 2;
        if (oTop <= p.cy - p.r + 0.25 && Math.abs(p.cx - b.cx) <= b.w / 2 + p.r * 0.45) {
          if (oTop > supportY) supportY = oTop;
        }
      }
      const targetCy = supportY + p.r;
      if (p.cy > targetCy + 0.02 || p.vy > 0.1) {
        p.vy += GRAVITY * dt;
        p.cy += p.vy * dt;
        p.cx += p.vx * dt;
        p.scaredUntil = performance.now() + 500;
        anyMoving = true;
        if (p.cy <= targetCy) {
          const impact = Math.abs(p.vy);
          p.cy = targetCy;
          p.vy = 0;
          p.vx *= 0.5;
          if (impact > 4.2) {
            damagePig(p, impact > 6.5 ? 3 : 2);
          }
        }
      } else {
        p.cy = targetCy;
        p.vx *= Math.pow(0.08, dt);
      }
    }

    // Check win / turn completion once settling completes
    if (phase === 'settling') {
      if (anyMoving) {
        settleTimer = 0.55;
      } else {
        settleTimer -= dt;
        if (settleTimer <= 0) {
          const remainingPigs = pigs.filter((p) => p.alive).length;
          if (remainingPigs === 0) {
            onLevelWon();
          } else if (quiver.length === 0) {
            onLevelLost();
          } else {
            phase = 'aim';
            updateUI();
            $('statusMsg').textContent = `${remainingPigs} ${remainingPigs === 1 ? 'pig' : 'pigs'} left! Adjust your slope equation and launch again.`;
          }
        }
      }
    }
  }

  function onLevelWon() {
    phase = 'won';
    const birdBonus = quiver.length * 500;
    score += birdBonus;
    const lvl = currentLevel();
    const stars = quiver.length >= 2 && !hintUsed ? 3 : quiver.length >= 1 ? 2 : 1;
    progress.stars[lvl.id] = Math.max(progress.stars[lvl.id] || 0, stars);
    progress.bestScore = Math.max(progress.bestScore, score);
    saveProgress();
    updateUI();
    AudioFX.playWin();

    const hasNext = levelIdx < LEVELS.length - 1;
    openModal(
      `Fortress Demolished!`,
      `Level ${lvl.id} (${lvl.title}) cleared! Score: ${score.toLocaleString()} (includes +${birdBonus.toLocaleString()} unused-bird bonus).`,
      hasNext ? 'Next Level' : 'Play Again',
      () => loadLevel(hasNext ? levelIdx + 1 : 0),
      'Replay Level',
      () => loadLevel(levelIdx),
      '★'.repeat(stars) + '☆'.repeat(3 - stars)
    );
  }

  function onLevelLost() {
    phase = 'lost';
    AudioFX.playFail();
    const lvl = currentLevel();
    openModal(
      'Out of Birds!',
      `The cheeky pigs survived! Tip: ${lvl.hint}`,
      'Try Again',
      () => loadLevel(levelIdx),
      'Choose Level',
      () => openLevelSelect()
    );
  }

  // =========================================================================
  // RENDERING: TOWER, SLINGSHOT, BLOCKS, PIGS, BIRDS, FX
  // =========================================================================

  function renderClouds(dt) {
    ctx.save();
    ctx.fillStyle = currentWorldIdx() === 2 ? 'rgba(180, 205, 232, 0.25)' : 'rgba(255, 255, 255, 0.72)';
    for (const cl of clouds) {
      if (!reducedMotion) {
        cl.x += cl.v * dt;
        if (cl.x > LOGICAL_W + 90) cl.x = -90;
      }
      ctx.beginPath();
      ctx.ellipse(cl.x, cl.y, 44 * cl.s, 17 * cl.s, 0, 0, Math.PI * 2);
      ctx.ellipse(cl.x + 26 * cl.s, cl.y - 6 * cl.s, 30 * cl.s, 15 * cl.s, 0, 0, Math.PI * 2);
      ctx.ellipse(cl.x - 24 * cl.s, cl.y - 3 * cl.s, 26 * cl.s, 13 * cl.s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function renderHydraulicTowerAndSlingshot(dt) {
    visualTowerB += (bVal - visualTowerB) * Math.min(1, dt * 12);
    const sx = X(0);
    const sy = Y(visualTowerB);
    const groundY = Y(0);

    ctx.save();
    // Wooden scaffolding tower up the Y-axis to y = b
    if (visualTowerB > 0.08) {
      ctx.strokeStyle = '#472811';
      ctx.fillStyle = '#8c5323';
      ctx.lineWidth = 3;
      ctx.fillRect(sx - 15, sy + 8, 8, groundY - sy - 8);
      ctx.fillRect(sx + 7, sy + 8, 8, groundY - sy - 8);
      ctx.strokeRect(sx - 15, sy + 8, 8, groundY - sy - 8);
      ctx.strokeRect(sx + 7, sy + 8, 8, groundY - sy - 8);

      // Cross-bracing rungs
      ctx.strokeStyle = '#693c17';
      ctx.lineWidth = 2.5;
      for (let py = groundY - 22; py > sy + 14; py -= 34) {
        ctx.beginPath();
        ctx.moveTo(sx - 10, py); ctx.lineTo(sx + 10, py - 24);
        ctx.moveTo(sx + 10, py); ctx.lineTo(sx - 10, py - 24);
        ctx.stroke();
      }
      // Hydraulic platform deck
      ctx.fillStyle = '#b87232';
      ctx.strokeStyle = '#3b200b';
      ctx.lineWidth = 2.5;
      roundRect(ctx, sx - 24, sy + 5, 48, 10, 4);
      ctx.fill();
      ctx.stroke();
    }

    // Slingshot back fork
    ctx.strokeStyle = '#5c3112';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sx, sy + 6);
    ctx.lineTo(sx + 8, sy - 10);
    ctx.stroke();

    // Short directional slope sight & stretched elastic band when aiming!
    if (phase === 'aim' && quiver.length > 0) {
      const m = rise / run;
      const len = Math.hypot(1, m);
      const dx = 1 / len;
      const dy = m / len;
      const pullX = sx - dx * 22;
      const pullY = sy + dy * 22;

      // Elastic band (back)
      ctx.strokeStyle = '#291509';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(sx + 7, sy - 9);
      ctx.lineTo(pullX, pullY);
      ctx.stroke();

      // Short aim preview sight (1.9 units — shows direction without auto-solving the fort!)
      ctx.strokeStyle = 'rgba(255, 232, 120, 0.85)';
      ctx.lineWidth = 3;
      ctx.setLineDash([7, 6]);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(X(dx * 2.1), Y(visualTowerB + dy * 2.1));
      ctx.stroke();
      ctx.setLineDash([]);

      // Optional Rise/Run Triangle Hint!
      if (showHintTriangle) {
        const rx = X(run);
        const ry = Y(bVal + rise);
        // Gold horizontal Run arrow
        ctx.strokeStyle = '#ffd65c';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(X(0), Y(bVal));
        ctx.lineTo(rx, Y(bVal));
        ctx.stroke();
        // Green vertical Rise arrow
        ctx.strokeStyle = '#7ef05c';
        ctx.beginPath();
        ctx.moveTo(rx, Y(bVal));
        ctx.lineTo(rx, ry);
        ctx.stroke();
        // Hypotenuse dashed extension
        ctx.strokeStyle = 'rgba(255,255,255,0.65)';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(X(0), Y(bVal));
        ctx.lineTo(rx, ry);
        ctx.stroke();
        ctx.setLineDash([]);

        // Labels
        ctx.font = '700 13px DM, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = '#140d07';
        const runTxt = `Run +${run}`;
        ctx.strokeText(runTxt, (X(0) + rx) / 2, Y(bVal) + (rise >= 0 ? 18 : -10));
        ctx.fillStyle = '#ffd65c';
        ctx.fillText(runTxt, (X(0) + rx) / 2, Y(bVal) + (rise >= 0 ? 18 : -10));

        const riseTxt = `Rise ${rise >= 0 ? '+' + rise : rise}`;
        ctx.strokeText(riseTxt, rx + 34, (Y(bVal) + ry) / 2 + 4);
        ctx.fillStyle = '#7ef05c';
        ctx.fillText(riseTxt, rx + 34, (Y(bVal) + ry) / 2 + 4);
      }

      // Loaded bird seated in slingshot pouch
      drawBird(pullX, pullY, BIRDS[quiver[selectedBirdIdx]], -Math.atan2(dy, dx));

      // Elastic band (front)
      ctx.strokeStyle = '#3b1e0d';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(sx - 8, sy - 9);
      ctx.lineTo(pullX, pullY);
      ctx.stroke();
    }

    // Slingshot front fork
    ctx.strokeStyle = '#7c451c';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(sx, sy + 6);
    ctx.lineTo(sx - 8, sy - 10);
    ctx.stroke();

    // Guide label for World 3 Parallel Chute
    const lvl = currentLevel();
    if (lvl.guideLine) {
      ctx.fillStyle = 'rgba(20, 26, 36, 0.84)';
      ctx.strokeStyle = '#5eead4';
      ctx.lineWidth = 1.6;
      roundRect(ctx, X(3.6), Y(7.4), 166, 26, 9);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#99fff0';
      ctx.font = '700 12.5px DM, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(lvl.guideLine.label, X(3.6) + 83, Y(7.4) + 17);
    }

    ctx.restore();
  }

  function renderBlocks() {
    for (const b of blocks) {
      if (!b.alive) continue;
      const px = X(b.cx);
      const py = Y(b.cy);
      const pw = b.w * STEP;
      const ph = b.h * STEP;

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(b.rot);

      if (b.mat === 'wood') {
        const g = ctx.createLinearGradient(-pw / 2, -ph / 2, pw / 2, ph / 2);
        g.addColorStop(0, '#e3a55c');
        g.addColorStop(1, '#9c5c24');
        ctx.fillStyle = b.flash > 0 ? '#fff2c2' : g;
        ctx.strokeStyle = '#4a260b';
        ctx.lineWidth = 2.2;
        roundRect(ctx, -pw / 2, -ph / 2, pw, ph, 4);
        ctx.fill();
        ctx.stroke();
        // Wood grain line
        ctx.strokeStyle = 'rgba(74, 38, 11, 0.28)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        if (pw > ph) {
          ctx.moveTo(-pw * 0.38, -2); ctx.lineTo(pw * 0.38, -2);
          ctx.moveTo(-pw * 0.25, 4); ctx.lineTo(pw * 0.3, 4);
        } else {
          ctx.moveTo(-2, -ph * 0.38); ctx.lineTo(-2, ph * 0.38);
        }
        ctx.stroke();
      } else if (b.mat === 'glass') {
        const g = ctx.createLinearGradient(-pw / 2, -ph / 2, pw / 2, ph / 2);
        g.addColorStop(0, 'rgba(210, 250, 255, 0.82)');
        g.addColorStop(1, 'rgba(92, 206, 238, 0.62)');
        ctx.fillStyle = g;
        ctx.strokeStyle = '#3897b8';
        ctx.lineWidth = 2;
        roundRect(ctx, -pw / 2, -ph / 2, pw, ph, 4);
        ctx.fill();
        ctx.stroke();
        // Specular diagonal glint
        ctx.strokeStyle = 'rgba(255,255,255,0.75)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-pw * 0.28, -ph * 0.3);
        ctx.lineTo(pw * 0.28, ph * 0.22);
        ctx.stroke();
      } else if (b.mat === 'stone') {
        const g = ctx.createLinearGradient(0, -ph / 2, 0, ph / 2);
        g.addColorStop(0, '#9ba6b0');
        g.addColorStop(1, '#58626e');
        ctx.fillStyle = b.flash > 0 ? '#e5edf2' : g;
        ctx.strokeStyle = '#2a3138';
        ctx.lineWidth = 2.4;
        roundRect(ctx, -pw / 2, -ph / 2, pw, ph, 5);
        ctx.fill();
        ctx.stroke();
        // Damage crack lines if hp < maxHp
        if (b.hp < b.maxHp) {
          ctx.strokeStyle = '#1f2429';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(-pw * 0.25, -ph * 0.22);
          ctx.lineTo(0, 0);
          ctx.lineTo(pw * 0.22, ph * 0.25);
          ctx.moveTo(0, 0);
          ctx.lineTo(-pw * 0.15, ph * 0.3);
          ctx.stroke();
        }
      } else if (b.mat === 'tnt') {
        const pulse = 1 + (reducedMotion ? 0 : Math.sin(worldTime * 5) * 0.025);
        ctx.scale(pulse, pulse);
        ctx.fillStyle = '#d43a28';
        ctx.strokeStyle = '#4d100a';
        ctx.lineWidth = 2.6;
        roundRect(ctx, -pw / 2, -ph / 2, pw, ph, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#faeccc';
        ctx.fillRect(-pw / 2 + 2, -9, pw - 4, 18);
        ctx.fillStyle = '#a8190d';
        ctx.font = '800 13px DM, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('TNT', 0, 1);
      } else if (b.mat === 'bumper') {
        // World 3 Steel Perpendicular Deflector Plate
        const g = ctx.createLinearGradient(0, -ph / 2, 0, ph / 2);
        g.addColorStop(0, '#99f6ec');
        g.addColorStop(0.3, '#4c7b91');
        g.addColorStop(1, '#203647');
        ctx.fillStyle = g;
        ctx.strokeStyle = '#5eead4';
        ctx.lineWidth = 2.5;
        roundRect(ctx, -pw / 2, -ph / 2, pw, ph, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 13px DM, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`⊥ (${b.cx}, ${b.cy})`, 0, 1);
      }

      ctx.restore();
    }
  }

  function renderPigs(now) {
    for (const p of pigs) {
      if (!p.alive) continue;
      const px = X(p.cx);
      const py = Y(p.cy);
      const pr = p.r * STEP;
      const scared = now < p.scaredUntil;
      const blinking = !scared && Math.sin(worldTime * 1.9 + p.blinkPhase) > 0.96;

      ctx.save();
      ctx.translate(px, py);

      // Ears
      ctx.fillStyle = '#6bc73c';
      ctx.strokeStyle = '#235714';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(-pr * 0.62, -pr * 0.66, pr * 0.28, 0, Math.PI * 2);
      ctx.arc(pr * 0.62, -pr * 0.66, pr * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Plump body
      const pg = ctx.createRadialGradient(-pr * 0.28, -pr * 0.3, pr * 0.1, 0, 0, pr * 1.05);
      pg.addColorStop(0, '#c2f77e');
      pg.addColorStop(0.55, '#6cc73c');
      pg.addColorStop(1, '#337a1d');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.arc(0, 0, pr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Hardhat or Royal Crown
      if (p.kind === 'foreman' && p.hp >= 2) {
        ctx.fillStyle = '#ffd43b';
        ctx.strokeStyle = '#7a5200';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, -pr * 0.35, pr * 0.85, Math.PI, 0);
        ctx.lineTo(pr * 1.02, -pr * 0.32);
        ctx.lineTo(-pr * 1.02, -pr * 0.32);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (p.kind === 'king') {
        ctx.fillStyle = '#ffd447';
        ctx.strokeStyle = '#7d4f00';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-pr * 0.55, -pr * 0.82);
        ctx.lineTo(-pr * 0.42, -pr * 1.42);
        ctx.lineTo(0, -pr * 1.05);
        ctx.lineTo(pr * 0.42, -pr * 1.42);
        ctx.lineTo(pr * 0.55, -pr * 0.82);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Eyes
      if (blinking) {
        ctx.strokeStyle = '#183d0d';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-pr * 0.52, -pr * 0.12); ctx.lineTo(-pr * 0.2, -pr * 0.12);
        ctx.moveTo(pr * 0.2, -pr * 0.12); ctx.lineTo(pr * 0.52, -pr * 0.12);
        ctx.stroke();
      } else {
        const eyeR = scared ? pr * 0.29 : pr * 0.23;
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#1c4710';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(-pr * 0.38, -pr * 0.14, eyeR, 0, Math.PI * 2);
        ctx.arc(pr * 0.38, -pr * 0.14, eyeR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#111';
        ctx.beginPath();
        ctx.arc(-pr * 0.35, -pr * 0.14, scared ? 2.2 : 3, 0, Math.PI * 2);
        ctx.arc(pr * 0.35, -pr * 0.14, scared ? 2.2 : 3, 0, Math.PI * 2);
        ctx.fill();
      }

      // Snout
      ctx.fillStyle = '#9ef065';
      ctx.strokeStyle = '#2d6e1a';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(0, pr * 0.22, pr * 0.44, pr * 0.31, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#1a420e';
      ctx.beginPath();
      ctx.arc(-pr * 0.15, pr * 0.22, pr * 0.09, 0, Math.PI * 2);
      ctx.arc(pr * 0.15, pr * 0.22, pr * 0.09, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  function drawBird(px, py, spec, angle) {
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(angle);
    const r = 16;

    // Tail feathers
    ctx.fillStyle = '#222';
    ctx.beginPath();
    ctx.moveTo(-r + 2, 0);
    ctx.lineTo(-r - 8, -6);
    ctx.lineTo(-r - 5, 0);
    ctx.lineTo(-r - 8, 6);
    ctx.closePath();
    ctx.fill();

    // Body
    const g = ctx.createRadialGradient(-4, -5, 2, 0, 0, r);
    g.addColorStop(0, spec.light);
    g.addColorStop(0.65, spec.color);
    g.addColorStop(1, '#1a1110');
    ctx.fillStyle = g;
    ctx.strokeStyle = '#2b120d';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    if (spec.id === 'chuck') {
      // Aerodynamic triangle-dash silhouette
      ctx.moveTo(r + 3, 2);
      ctx.lineTo(-r + 2, -r + 1);
      ctx.lineTo(-r + 2, r - 1);
      ctx.closePath();
    } else {
      ctx.arc(0, 0, r, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.stroke();

    // Bomb fuse
    if (spec.id === 'bomb') {
      ctx.strokeStyle = '#ffd452';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.quadraticCurveTo(4, -r - 8, 9, -r - 6);
      ctx.stroke();
      ctx.fillStyle = '#ff6a2b';
      ctx.beginPath();
      ctx.arc(9, -r - 6, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Belly & fierce brow + beak
    ctx.fillStyle = spec.belly;
    ctx.beginPath();
    ctx.ellipse(2, 7, 9, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(5, -3, 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(6.5, -3, 2, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#1a120d';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-2, -9);
    ctx.lineTo(10, -5);
    ctx.stroke();

    ctx.fillStyle = '#ffb82e';
    ctx.strokeStyle = '#6b3700';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(12, -1);
    ctx.lineTo(22, 3);
    ctx.lineTo(12, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  function renderTrailsAndFX(dt) {
    // Previous shot trail (faint reference so students can adjust their slope!)
    if (lastTrail.length > 1) {
      ctx.save();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
      for (const pt of lastTrail) {
        ctx.beginPath();
        ctx.arc(X(pt.x), Y(pt.y), 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Active flight trail
    if (trailPoints.length > 1) {
      ctx.save();
      ctx.fillStyle = 'rgba(255, 246, 200, 0.88)';
      for (const pt of trailPoints) {
        ctx.beginPath();
        ctx.arc(X(pt.x), Y(pt.y), 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Active flying bird
    if (activeBird && activeBird.alive) {
      drawBird(X(activeBird.x), Y(activeBird.y), activeBird.spec, Math.atan2(-activeBird.vy, activeBird.vx));
    }

    // Shockwave rings
    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const s = shockwaves[i];
      s.life += dt;
      if (s.life < 0) continue;
      if (s.life >= s.maxLife) { shockwaves.splice(i, 1); continue; }
      const p = s.life / s.maxLife;
      ctx.save();
      ctx.strokeStyle = s.color;
      ctx.globalAlpha = 1 - p;
      ctx.lineWidth = 5 * (1 - p * 0.6);
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r + (s.maxR - s.r) * (1 - Math.pow(1 - p, 3)), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Debris, splinters, sparks & smoke
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) { particles.splice(i, 1); continue; }
      const prog = p.life / p.maxLife;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'smoke' || p.kind === 'fire') {
        p.vy -= 25 * dt;
      } else {
        p.vy += 320 * dt;
      }
      p.rot += p.vrot * dt;

      ctx.save();
      ctx.globalAlpha = 1 - prog;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.kind === 'splinter') {
        ctx.fillRect(-p.r, -2.2, p.r * 2, 4.4);
      } else if (p.kind === 'shard') {
        ctx.beginPath();
        ctx.moveTo(0, -p.r);
        ctx.lineTo(p.r * 0.8, p.r * 0.6);
        ctx.lineTo(-p.r * 0.8, p.r * 0.4);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.r * (p.kind === 'smoke' ? 1 + prog * 0.6 : 1 - prog * 0.4), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Floating score / ricochet popups
    for (let i = popups.length - 1; i >= 0; i--) {
      const pop = popups[i];
      pop.life += dt;
      if (pop.life >= pop.maxLife) { popups.splice(i, 1); continue; }
      const prog = pop.life / pop.maxLife;
      pop.y += pop.vy * dt;
      ctx.save();
      ctx.globalAlpha = prog < 0.7 ? 1 : 1 - (prog - 0.7) / 0.3;
      ctx.font = '800 18px DM, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = '#1c1008';
      ctx.strokeText(pop.text, pop.x, pop.y);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }

    // Coordinate inspector ping when tapping battlefield
    if (coordPing && performance.now() < coordPing.until) {
      const px = X(coordPing.gx);
      const py = Y(coordPing.gy);
      ctx.save();
      ctx.strokeStyle = '#ffd65c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(20, 15, 10, 0.92)';
      roundRect(ctx, px - 36, py - 38, 72, 24, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff9ee';
      ctx.font = '700 13px DM, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`(${coordPing.gx}, ${coordPing.gy})`, px, py - 26);
      ctx.restore();
    }
  }

  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  // =========================================================================
  // MODALS & EVENT BINDINGS
  // =========================================================================

  function openModal(title, copy, okLabel, okFn, extraLabel = '', extraFn = null, starsStr = '', bodyBuilder = null) {
    $('modalTitle').textContent = title;
    $('modalCopy').textContent = copy;
    const sEl = $('modalStars');
    sEl.hidden = !starsStr;
    sEl.textContent = starsStr;
    const body = $('modalBody');
    body.innerHTML = '';
    if (bodyBuilder) bodyBuilder(body);

    $('modalOk').textContent = okLabel;
    $('modalExtra').hidden = !extraLabel;
    $('modalExtra').textContent = extraLabel || '';

    const wrap = (fn) => () => {
      AudioFX.playClick();
      dlg.close();
      if (fn) fn();
    };
    $('modalOk').onclick = wrap(okFn);
    $('modalExtra').onclick = wrap(extraFn);
    if (!dlg.open) dlg.showModal();
    $('modalOk').focus();
  }

  function openLevelSelect() {
    openModal(
      'Select Siege Level',
      'W1 (1–4): Pure Slope m • W2 (5–8): Slope-Intercept y = mx + b • W3 (9–12): Parallel & Perpendicular Ricochets',
      'Close',
      null,
      '',
      null,
      '',
      (body) => {
        const grid = document.createElement('div');
        grid.className = 'level-grid';
        LEVELS.forEach((l, i) => {
          const st = progress.stars[l.id] || 0;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'lvl-btn' + (i === levelIdx ? ' current' : '');
          btn.innerHTML = `<b>L${l.id}</b><span style="font-size:10px;opacity:.85">W${l.world + 1}</span><span class="lvl-stars">${'★'.repeat(st)}${'☆'.repeat(3 - st)}</span>`;
          btn.onclick = () => {
            AudioFX.playClick();
            dlg.close();
            loadLevel(i);
          };
          grid.appendChild(btn);
        });
        body.appendChild(grid);
      }
    );
  }

  // Tap battlefield to inspect exact (x, y) coordinate of any pig, TNT, or bumper!
  canvas.addEventListener('pointerdown', (e) => {
    AudioFX.unlock();
    const rect = canvas.getBoundingClientRect();
    const lx = ((e.clientX - rect.left) / rect.width) * LOGICAL_W;
    const ly = ((e.clientY - rect.top) / rect.height) * LOGICAL_H;
    const gx = clamp(Math.round((lx - ORIGIN_X) / STEP), 0, MAX_X);
    const gy = clamp(Math.round((ORIGIN_Y - ly) / STEP), 0, MAX_Y);
    coordPing = { gx, gy, until: performance.now() + 2000 };
    AudioFX.playClick();
  });

  // Steppers
  $('riseDec').onclick = () => { if (rise > -6 && phase === 'aim') { rise--; AudioFX.playClick(); updateEquationDisplay(); } };
  $('riseInc').onclick = () => { if (rise < 6 && phase === 'aim') { rise++; AudioFX.playClick(); updateEquationDisplay(); } };
  $('runDec').onclick = () => { if (run > 1 && phase === 'aim') { run--; AudioFX.playClick(); updateEquationDisplay(); } };
  $('runInc').onclick = () => { if (run < 6 && phase === 'aim') { run++; AudioFX.playClick(); updateEquationDisplay(); } };
  $('bDec').onclick = () => { if (!currentLevel().lockB && bVal > 0 && phase === 'aim') { bVal--; AudioFX.playClick(); updateEquationDisplay(); } };
  $('bInc').onclick = () => { if (!currentLevel().lockB && bVal < 8 && phase === 'aim') { bVal++; AudioFX.playClick(); updateEquationDisplay(); } };

  $('applyEq').onclick = () => applyTypedEquation($('eqInput').value);
  $('eqInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      applyTypedEquation($('eqInput').value);
      $('eqInput').blur();
    }
  });

  $('launchBtn').onclick = launchShot;
  $('hintBtn').onclick = () => {
    AudioFX.unlock();
    AudioFX.playClick();
    showHintTriangle = !showHintTriangle;
    hintUsed = true;
    $('statusMsg').textContent = showHintTriangle ? currentLevel().hint : 'Rise/Run guide hidden.';
  };

  $('prevLvl').onclick = () => { AudioFX.playClick(); loadLevel(levelIdx - 1); };
  $('nextLvl').onclick = () => { AudioFX.playClick(); loadLevel(levelIdx + 1); };
  $('mapBtn').onclick = openLevelSelect;
  $('resetBtn').onclick = () => { AudioFX.playClick(); loadLevel(levelIdx); };
  $('helpBtn').onclick = () => openModal(
    'How to Play Angry Pigs: Slope Siege',
    'Your slingshot launches from (0, b) along the line y = mx + b! Tap any pig or TNT crate on the grid to inspect its coordinates, calculate slope m = (y₂ - b) / x₂, enter Rise/Run and b, and hit LAUNCH! In World 3, hitting a Steel ⊥ Bumper reflects your bird onto the perpendicular slope m⊥ = -1/m!',
    'Let’s Smash!',
    null
  );

  $('audioBtn').onclick = () => {
    const on = AudioFX.setSfx(!AudioFX.sfxEnabled);
    $('audioBtn').setAttribute('aria-pressed', String(on));
    $('sfxWave').setAttribute('d', on ? 'M17 8q4 4 0 8m3-11q6 7 0 14' : 'M17 10l5 5m0-5-5 5');
    if (on) AudioFX.playClick();
  };

  $('musicBtn').onclick = () => {
    const on = AudioFX.setMusic(!AudioFX.musicEnabled);
    $('musicBtn').setAttribute('aria-pressed', String(on));
    $('musicSlash').setAttribute('visibility', on ? 'hidden' : 'visible');
  };

  document.addEventListener('keydown', (e) => {
    if (dlg.open || document.activeElement === $('eqInput')) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      launchShot();
    } else if (e.key === 'r' || e.key === 'R') {
      loadLevel(levelIdx);
    } else if (e.key === 'h' || e.key === 'H') {
      $('hintBtn').click();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      $('riseInc').click();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      $('riseDec').click();
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancelAnimationFrame(rafId);
    else {
      lastFrame = performance.now();
      rafId = requestAnimationFrame(loop);
    }
  });

  window.addEventListener('resize', syncCanvasResolution);

  // =========================================================================
  // MAIN 60FPS LOOP
  // =========================================================================

  function loop(now) {
    if (document.hidden) return;
    rafId = requestAnimationFrame(loop);

    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
    lastFrame = now;
    worldTime += dt;

    stepPhysics(dt);

    // Camera screen shake on explosions & impacts
    let sx = 0, sy = 0;
    if (shakeTime > 0 && !reducedMotion) {
      shakeTime = Math.max(0, shakeTime - dt);
      sx = (Math.random() - 0.5) * shakeMag * (shakeTime / 0.35);
      sy = (Math.random() - 0.5) * shakeMag * (shakeTime / 0.35);
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(bgCache, 0, 0);

    ctx.setTransform(renderScale, 0, 0, renderScale, sx * renderScale, sy * renderScale);
    renderClouds(dt);

    ctx.setTransform(1, 0, 0, 1, sx * renderScale, sy * renderScale);
    ctx.drawImage(gridCache, 0, 0);

    ctx.setTransform(renderScale, 0, 0, renderScale, sx * renderScale, sy * renderScale);
    renderBlocks();
    renderPigs(now);
    renderHydraulicTowerAndSlingshot(dt);
    renderTrailsAndFX(dt);
  }

  // QA debug hook
  window.__ANGRY_PIGS_DEBUG__ = {
    getState: () => ({
      levelId: currentLevel().id,
      world: currentLevel().world,
      rise,
      run,
      bVal,
      phase,
      score,
      pigsLeft: pigs.filter((p) => p.alive).length,
      birdsLeft: quiver.length,
      blocksAlive: blocks.filter((b) => b.alive).length
    }),
    loadLevel,
    setEquation: (r, d, b) => {
      rise = r;
      run = d;
      if (b !== undefined) bVal = b;
      updateEquationDisplay();
    },
    launch: launchShot
  };

  loadLevel(0);
  lastFrame = performance.now();
  rafId = requestAnimationFrame(loop);
})();
