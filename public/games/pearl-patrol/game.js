'use strict';

(() => {
  const { BIOMES, UPGRADES, SKINS, EXPEDITION_PER_BIOME, EXPEDITION_TOTAL } = window.PearlData;
  const AudioFX = window.PearlAudio;

  const $ = (id) => document.getElementById(id);
  const canvas = $('map');
  const ctx = canvas.getContext('2d', { alpha: false });
  const dlg = $('modal');

  const LOGICAL_W = 800;
  const LOGICAL_H = 560;
  const CENTER_X = 400;
  const CENTER_Y = 280;
  const STEP = 56;
  const GRID_MIN_X = -6;
  const GRID_MAX_X = 6;
  const GRID_MIN_Y = -4;
  const GRID_MAX_Y = 4;

  const X = (x) => CENTER_X + STEP * x;
  const Y = (y) => CENTER_Y - STEP * y;
  const eq = (a, b) => a && b && a[0] === b[0] && a[1] === b[1];
  const rand = (n) => Math.floor(Math.random() * n);
  const randRange = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const coordStr = ([x, y]) => '(' + x + ', ' + y + ')';

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isLikelyChromebook = /\bCrOS\b/i.test(navigator.userAgent) || ((navigator.hardwareConcurrency || 4) <= 4 && !/iPhone|iPad/i.test(navigator.userAgent));

  // Persistent profile
  const STORAGE_KEY = 'pearlPatrol.v2.profile';
  const defaultProfile = () => ({
    totalPearls: 0,
    skin: 'gold',
    quality: 'auto',
    bestExpedition: 0,
    bestRush: 0,
    seenUpgrades: []
  });

  function loadProfile() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      const v1Exp = Number(localStorage.getItem('pearlPatrol.v1.expedition') || 0);
      const v1Rush = Number(localStorage.getItem('pearlPatrol.v1.rush') || 0);
      return {
        ...defaultProfile(),
        ...parsed,
        bestExpedition: Math.max(Number(parsed.bestExpedition || 0), v1Exp),
        bestRush: Math.max(Number(parsed.bestRush || 0), v1Rush),
        seenUpgrades: Array.isArray(parsed.seenUpgrades) ? parsed.seenUpgrades : []
      };
    } catch {
      return defaultProfile();
    }
  }

  function saveProfile() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
    } catch {}
  }

  let profile = loadProfile();

  function hasUpgrade(id) {
    const up = UPGRADES.find((u) => u.id === id);
    return up ? profile.totalPearls >= up.unlockPearls : false;
  }

  function isSkinUnlocked(skinId) {
    const skin = SKINS.find((s) => s.id === skinId);
    return skin ? profile.totalPearls >= skin.unlockPearls : false;
  }

  function getActiveSkin() {
    return SKINS.find((s) => s.id === profile.skin && isSkinUnlocked(s.id)) || SKINS[0];
  }

  function newlyUnlockedUpgrades() {
    return UPGRADES.filter((u) => profile.totalPearls >= u.unlockPearls && !profile.seenUpgrades.includes(u.id));
  }

  // Offscreen static caches (Chromebook 60fps foundation)
  const bgCache = document.createElement('canvas');
  const gridCache = document.createElement('canvas');
  let renderScale = 1;
  let cachedBiomeIdx = -1;
  let cachedScale = -1;

  // Performance governor
  let perfTier = isLikelyChromebook ? 'balanced' : 'high';
  let fpsSamples = [];
  let displayFps = 60;
  let lastFrameTime = performance.now();
  let lastFpsChipUpdate = 0;

  function computeDesiredScale() {
    const dpr = window.devicePixelRatio || 1;
    if (profile.quality === 'eco' || perfTier === 'eco') return Math.min(dpr, 1);
    if (profile.quality === 'high') return Math.min(dpr, 2);
    return isLikelyChromebook ? Math.min(dpr, 1.5) : Math.min(dpr, 2);
  }

  function syncCanvasResolution(force = false) {
    const desired = computeDesiredScale();
    if (!force && Math.abs(desired - renderScale) < 0.05) return;
    renderScale = desired;
    const pw = Math.round(LOGICAL_W * renderScale);
    const ph = Math.round(LOGICAL_H * renderScale);
    canvas.width = pw;
    canvas.height = ph;
    bgCache.width = pw;
    bgCache.height = ph;
    gridCache.width = pw;
    gridCache.height = ph;
    cachedBiomeIdx = -1;
    cachedScale = -1;
    rebuildStaticCaches();
  }

  // Core game state
  let timed = false;
  let biomeIdx = 0;
  let zoneBase = 0;
  let zoneStartFound = 0;
  let found = 0;
  let points = 0;
  let combo = 0;
  let bestStreakRun = 0;
  let perfect = 0;
  let misses = 0;
  let hintUsed = false;
  let hintStart = 0;
  let locked = false;
  let activeTimer = false;
  let remainingMs = 60000;
  let timerUntil = 0;
  let pausedAt = 0;
  let lastRushWholeSec = 60;
  let quadOrder = [0, 1, 2, 3];
  let lastGoal = null;
  let goal = [3, 2];
  let goalRarity = 'normal';
  let shells = [];
  let aim = [0, 0];
  let aimVisible = false;
  let hoverCoord = null;

  let touchDrag = {
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    curX: 0,
    curY: 0,
    moved: false,
    coord: null
  };

  // Research Submersible (DSV) state
  const sub = {
    x: 0,
    y: 0,
    px: X(0),
    py: Y(0),
    facing: 1,
    tilt: 0,
    propAngle: 0,
    armExtend: 0,
    speed: 0,
    shake: 0,
    celebratingUntil: 0
  };

  let travelState = null;

  // World entities
  let fishList = [];
  let jellies = [];
  let specialCritter = null;
  let distantWhale = null;
  let kelpStalks = [];
  let bubbles = [];
  let marineSnow = [];
  let smokePuffs = [];
  let particles = [];
  let rings = [];
  let popups = [];

  let rafId = 0;
  let worldTime = 0;
  let isTabHidden = false;

  // Deterministic pseudo-random for consistent seabed geology per biome
  function seeded(seed) {
    let s = seed % 2147483647;
    if (s <= 0) s += 2147483646;
    return () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
  }

  // =========================================================================
  // PHOTOREALISTIC STATIC OCEAN & BATHYMETRIC CHART CACHES
  // =========================================================================

  function rebuildStaticCaches() {
    if (cachedBiomeIdx === biomeIdx && cachedScale === renderScale) return;
    cachedBiomeIdx = biomeIdx;
    cachedScale = renderScale;
    renderPhotorealisticBackdrop(BIOMES[biomeIdx]);
    renderNauticalChartGrid(BIOMES[biomeIdx]);
  }

  function renderPhotorealisticBackdrop(biome) {
    const c = bgCache.getContext('2d');
    const rng = seeded((biomeIdx + 1) * 9137);
    c.save();
    c.setTransform(renderScale, 0, 0, renderScale, 0, 0);

    // 1. Realistic light-absorbing water column
    const waterGrad = c.createLinearGradient(0, 0, 0, LOGICAL_H);
    waterGrad.addColorStop(0, biome.oceanStops[0]);
    waterGrad.addColorStop(0.24, biome.oceanStops[1]);
    waterGrad.addColorStop(0.64, biome.oceanStops[2]);
    waterGrad.addColorStop(1, biome.oceanStops[3]);
    c.fillStyle = waterGrad;
    c.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // 2. Snell's Window surface refraction glow (realistic underwater sky dome)
    const zenith = c.createRadialGradient(LOGICAL_W * 0.44, -40, 20, LOGICAL_W * 0.44, 55, 500);
    zenith.addColorStop(0, biome.zenithGlow);
    zenith.addColorStop(0.55, biome.rayColor);
    zenith.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = zenith;
    c.fillRect(0, 0, LOGICAL_W, 380);

    // 3. Subtle bathymetric depth-chart topographic contours on ocean floor
    c.strokeStyle = biome.contourColor;
    c.lineWidth = 1.1;
    for (let ring = 0; ring < 5; ring++) {
      c.beginPath();
      const base = 350 + ring * 38;
      c.moveTo(0, base + Math.sin(ring) * 14);
      for (let x = 0; x <= LOGICAL_W; x += 40) {
        const dy = Math.sin(x * 0.009 + ring * 1.4) * 18 + Math.cos(x * 0.022 - ring) * 8;
        c.lineTo(x, base + dy);
      }
      c.stroke();
    }

    // 4. Distant submerged seamount ridge (heavily blurred/hazed by water column)
    c.fillStyle = biome.farRidge;
    c.beginPath();
    c.moveTo(0, 400);
    for (let x = 0; x <= LOGICAL_W; x += 25) {
      const h = biome.id === 'kelp'
        ? 365 + Math.sin(x * 0.0075) * 65 + Math.cos(x * 0.025) * 18
        : biome.id === 'abyss'
          ? 340 + Math.abs(Math.sin(x * 0.011)) * 105 + Math.sin(x * 0.04) * 20
          : 410 + Math.sin(x * 0.008 + 1.2) * 42 + Math.cos(x * 0.021) * 16;
      c.lineTo(x, h);
    }
    c.lineTo(LOGICAL_W, LOGICAL_H);
    c.lineTo(0, LOGICAL_H);
    c.closePath();
    c.fill();

    // Atmospheric water haze veil between far ridge and midground
    const haze = c.createLinearGradient(0, 260, 0, 520);
    haze.addColorStop(0, 'rgba(0,0,0,0)');
    haze.addColorStop(0.55, biome.fogColor);
    haze.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = haze;
    c.fillRect(0, 260, LOGICAL_W, 260);

    // 5. Biome-specific realistic underwater architecture
    if (biome.id === 'crystals') {
      // Limestone cave ceiling overhang & stalactite ribs
      const ceilG = c.createLinearGradient(0, 0, 0, 125);
      ceilG.addColorStop(0, '#020814');
      ceilG.addColorStop(1, biome.farRidge);
      c.fillStyle = ceilG;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(0, 118);
      c.quadraticCurveTo(60, 62, 132, 74);
      c.quadraticCurveTo(220, 22, 345, 42);
      c.quadraticCurveTo(475, 16, 610, 56);
      c.quadraticCurveTo(720, 32, 800, 110);
      c.lineTo(800, 0);
      c.closePath();
      c.fill();
      drawRealisticMineralCluster(c, 58, 524, '#5ecdf0', 1.0);
      drawRealisticMineralCluster(c, 744, 526, '#7ea8e8', 1.05);
      drawRealisticMineralCluster(c, 152, 545, '#4ac9c0', 0.65);
    } else if (biome.id === 'ruins') {
      // Realistic sunken wooden shipwreck ribs & tilted mast silhouette
      drawShipwreckSilhouette(c, biome);
    } else if (biome.id === 'abyss') {
      // Realistic basalt black-smoker chimneys
      drawBlackSmoker(c, 112, 548, 42, 82);
      drawBlackSmoker(c, 690, 546, 46, 92);
      drawBlackSmoker(c, 258, 556, 28, 48);
    }

    // 6. Sculpted midground rocky reef terrace
    c.fillStyle = biome.midRidge;
    c.beginPath();
    c.moveTo(0, 462);
    for (let x = 0; x <= LOGICAL_W; x += 20) {
      const y = 472 + Math.sin(x * 0.012 + 2.4) * 22 + Math.cos(x * 0.036) * 8;
      c.lineTo(x, y);
    }
    c.lineTo(LOGICAL_W, LOGICAL_H);
    c.lineTo(0, LOGICAL_H);
    c.closePath();
    c.fill();

    // 7. Foreground realistic sandy/silt seafloor with multi-stop depth shading
    const sandGrad = c.createLinearGradient(0, 485, 0, LOGICAL_H);
    sandGrad.addColorStop(0, biome.sandTop);
    sandGrad.addColorStop(0.45, biome.sandMid);
    sandGrad.addColorStop(1, biome.sandDeep);
    c.fillStyle = sandGrad;
    c.beginPath();
    c.moveTo(0, 496);
    c.bezierCurveTo(130, 502, 220, 542, 370, 536);
    c.bezierCurveTo(510, 530, 640, 542, 800, 492);
    c.lineTo(800, LOGICAL_H);
    c.lineTo(0, LOGICAL_H);
    c.closePath();
    c.fill();

    // Soft sandy ripple dunes & natural silt grain specks
    c.strokeStyle = 'rgba(210, 245, 250, 0.08)';
    c.lineWidth = 1.6;
    for (let i = 0; i < 6; i++) {
      const ry = 514 + i * 8;
      c.beginPath();
      c.moveTo(30 + i * 35, ry);
      c.quadraticCurveTo(220 + i * 40, ry - 5, 420 + i * 25, ry + 2);
      c.quadraticCurveTo(600, ry + 7, 770 - i * 20, ry - 3);
      c.stroke();
    }

    // Subtle organic sediment grain
    for (let i = 0; i < 240; i++) {
      const gx = rng() * LOGICAL_W;
      const gy = 496 + rng() * 64;
      c.fillStyle = rng() > 0.5 ? 'rgba(220,248,255,0.06)' : 'rgba(0,8,18,0.12)';
      c.fillRect(gx, gy, 1.5, 1.5);
    }

    // Natural shaded reef boulders & gorgonian sea fans in outer corners
    drawNaturalBoulder(c, 34, 544, 58, 28, biome);
    drawNaturalBoulder(c, 764, 542, 64, 30, biome);
    drawGorgonianFan(c, 26, 532, 0.92, biome.coralPalette[0], rng);
    drawGorgonianFan(c, 768, 536, 0.9, biome.coralPalette[1], rng);
    drawGorgonianFan(c, 134, 554, 0.52, biome.coralPalette[2], rng);
    drawGorgonianFan(c, 650, 554, 0.54, biome.coralPalette[3], rng);

    c.restore();
  }

  function drawNaturalBoulder(c, x, y, rx, ry, biome) {
    const g = c.createRadialGradient(x - rx * 0.25, y - ry * 0.45, 4, x, y, rx * 1.1);
    g.addColorStop(0, biome.sandTop);
    g.addColorStop(0.65, biome.midRidge);
    g.addColorStop(1, biome.sandDeep);
    c.fillStyle = g;
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, Math.PI, 0, false);
    c.lineTo(x + rx, y + 18);
    c.lineTo(x - rx, y + 18);
    c.closePath();
    c.fill();
  }

  function drawGorgonianFan(c, x, y, scale, color, rng) {
    c.save();
    c.translate(x, y);
    c.scale(scale, scale);
    c.strokeStyle = color;
    c.lineCap = 'round';
    c.globalAlpha = 0.78;

    const branch = (bx, by, len, ang, width, depth) => {
      if (depth <= 0 || len < 7) return;
      const ex = bx + Math.sin(ang) * len;
      const ey = by - Math.cos(ang) * len;
      c.lineWidth = width;
      c.beginPath();
      c.moveTo(bx, by);
      c.quadraticCurveTo(bx + Math.sin(ang + 0.15) * len * 0.5, by - Math.cos(ang) * len * 0.5, ex, ey);
      c.stroke();
      branch(ex, ey, len * 0.72, ang - 0.34 + (rng() - 0.5) * 0.14, width * 0.68, depth - 1);
      branch(ex, ey, len * 0.68, ang + 0.32 + (rng() - 0.5) * 0.14, width * 0.68, depth - 1);
    };

    branch(0, 0, 34, 0.04, 5.2, 4);
    c.restore();
  }

  function drawRealisticMineralCluster(c, x, y, color, s) {
    c.save();
    c.translate(x, y);
    c.scale(s, s);
    const glow = c.createRadialGradient(0, -34, 6, 0, -34, 72);
    glow.addColorStop(0, color + '36');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = glow;
    c.beginPath();
    c.arc(0, -34, 72, 0, Math.PI * 2);
    c.fill();

    const shards = [
      { dx: -15, h: 46, w: 11, ang: -0.25 },
      { dx: 0, h: 68, w: 13, ang: 0.04 },
      { dx: 16, h: 49, w: 10, ang: 0.28 }
    ];
    for (const sh of shards) {
      c.save();
      c.translate(sh.dx, 0);
      c.rotate(sh.ang);
      const g = c.createLinearGradient(-sh.w / 2, -sh.h, sh.w / 2, 0);
      g.addColorStop(0, '#d8f9ff');
      g.addColorStop(0.32, color);
      g.addColorStop(1, '#081a33');
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(-sh.w / 2, 0);
      c.lineTo(-sh.w * 0.35, -sh.h * 0.8);
      c.lineTo(0, -sh.h);
      c.lineTo(sh.w * 0.42, -sh.h * 0.75);
      c.lineTo(sh.w / 2, 0);
      c.closePath();
      c.fill();
      c.restore();
    }
    c.restore();
  }

  function drawShipwreckSilhouette(c, biome) {
    c.save();
    c.globalAlpha = 0.52;
    c.fillStyle = biome.midRidge;
    c.strokeStyle = '#1b4352';
    c.lineWidth = 3;

    // Tilted broken wooden hull ribs on left
    c.beginPath();
    c.moveTo(18, 520);
    c.quadraticCurveTo(75, 428, 185, 466);
    c.lineTo(165, 525);
    c.closePath();
    c.fill();

    // Rib timbers
    for (let i = 0; i < 5; i++) {
      const rx = 44 + i * 26;
      c.beginPath();
      c.moveTo(rx, 505);
      c.quadraticCurveTo(rx - 8, 442 + i * 5, rx + 8, 412 + i * 7);
      c.stroke();
    }

    // Leaning weathered mast & yardarm on right
    c.strokeStyle = '#153644';
    c.lineWidth = 7;
    c.beginPath();
    c.moveTo(696, 520);
    c.lineTo(732, 318);
    c.stroke();
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(678, 366);
    c.lineTo(766, 384);
    c.stroke();
    c.restore();
  }

  function drawBlackSmoker(c, x, y, w, h) {
    const glow = c.createRadialGradient(x, y - h + 6, 3, x, y - h + 6, 52);
    glow.addColorStop(0, 'rgba(245, 118, 48, 0.42)');
    glow.addColorStop(0.55, 'rgba(200, 72, 28, 0.14)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = glow;
    c.beginPath();
    c.arc(x, y - h + 6, 52, 0, Math.PI * 2);
    c.fill();

    const rockG = c.createLinearGradient(x - w * 0.6, y - h, x + w * 0.6, y);
    rockG.addColorStop(0, '#2a2428');
    rockG.addColorStop(0.5, '#151924');
    rockG.addColorStop(1, '#070a12');
    c.fillStyle = rockG;
    c.beginPath();
    c.moveTo(x - w * 0.72, y);
    c.lineTo(x - w * 0.42, y - h * 0.55);
    c.lineTo(x - w * 0.28, y - h);
    c.lineTo(x + w * 0.26, y - h);
    c.lineTo(x + w * 0.46, y - h * 0.48);
    c.lineTo(x + w * 0.72, y);
    c.closePath();
    c.fill();

    // Molten mineral orifice glow
    c.fillStyle = '#f28c4b';
    c.beginPath();
    c.ellipse(x, y - h + 2, w * 0.24, 3.4, 0, 0, Math.PI * 2);
    c.fill();
  }

  function renderNauticalChartGrid(biome) {
    const c = gridCache.getContext('2d');
    c.save();
    c.setTransform(renderScale, 0, 0, renderScale, 0, 0);
    c.clearRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Fine nautical bathymetric chart grid lines
    c.strokeStyle = 'rgba(182, 232, 245, 0.21)';
    c.lineWidth = 1.15;
    c.beginPath();
    for (let i = GRID_MIN_X; i <= GRID_MAX_X; i++) {
      const px = X(i);
      c.moveTo(px, 36);
      c.lineTo(px, 524);
    }
    for (let j = GRID_MIN_Y; j <= GRID_MAX_Y; j++) {
      const py = Y(j);
      c.moveTo(44, py);
      c.lineTo(756, py);
    }
    c.stroke();

    // Subtle nautical intersection cross-ticks
    c.strokeStyle = 'rgba(205, 242, 252, 0.34)';
    c.lineWidth = 1.1;
    c.beginPath();
    for (let i = GRID_MIN_X; i <= GRID_MAX_X; i++) {
      for (let j = GRID_MIN_Y; j <= GRID_MAX_Y; j++) {
        if (i === 0 || j === 0) continue;
        const px = X(i), py = Y(j);
        c.moveTo(px - 3, py); c.lineTo(px + 3, py);
        c.moveTo(px, py - 3); c.lineTo(px, py + 3);
      }
    }
    c.stroke();

    // Subtle viewport telemetry corner brackets (nautical ROV HUD framing)
    c.strokeStyle = 'rgba(155, 224, 240, 0.28)';
    c.lineWidth = 1.5;
    const b = 14;
    c.beginPath();
    c.moveTo(14, 14 + b); c.lineTo(14, 14); c.lineTo(14 + b, 14);
    c.moveTo(LOGICAL_W - 14 - b, 14); c.lineTo(LOGICAL_W - 14, 14); c.lineTo(LOGICAL_W - 14, 14 + b);
    c.moveTo(14, LOGICAL_H - 14 - b); c.lineTo(14, LOGICAL_H - 14); c.lineTo(14 + b, LOGICAL_H - 14);
    c.moveTo(LOGICAL_W - 14 - b, LOGICAL_H - 14); c.lineTo(LOGICAL_W - 14, LOGICAL_H - 14); c.lineTo(LOGICAL_W - 14, LOGICAL_H - 14 - b);
    c.stroke();

    // X-axis (warm brass/gold nautical vector)
    c.strokeStyle = '#f6cc68';
    c.lineWidth = 2.8;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(28, CENTER_Y);
    c.lineTo(772, CENTER_Y);
    c.moveTo(762, CENTER_Y - 5.5);
    c.lineTo(772, CENTER_Y);
    c.lineTo(762, CENTER_Y + 5.5);
    c.stroke();

    // Y-axis (bioluminescent cyan nautical vector)
    c.strokeStyle = '#5eead4';
    c.beginPath();
    c.moveTo(CENTER_X, 542);
    c.lineTo(CENTER_X, 18);
    c.moveTo(CENTER_X - 5.5, 28);
    c.lineTo(CENTER_X, 18);
    c.lineTo(CENTER_X + 5.5, 28);
    c.stroke();

    // Crisp high-contrast axis numerals
    c.font = '700 18.5px DM, system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    c.lineJoin = 'round';
    c.lineWidth = 4.4;
    c.strokeStyle = 'rgba(3, 18, 32, 0.92)';

    const drawTick = (tx, ty, text, fill) => {
      c.strokeText(text, tx, ty);
      c.fillStyle = fill;
      c.fillText(text, tx, ty);
    };

    for (let i = GRID_MIN_X; i <= GRID_MAX_X; i++) {
      if (i !== 0) drawTick(X(i), CENTER_Y + 23, String(i), '#fae39c');
    }
    for (let j = GRID_MIN_Y; j <= GRID_MAX_Y; j++) {
      if (j !== 0) drawTick(CENTER_X - 19, Y(j) + 6.5, String(j), '#8ff7e8');
    }

    c.font = '700 19.5px DM, system-ui, sans-serif';
    drawTick(784, CENTER_Y + 6.5, 'x', '#f6cc68');
    drawTick(CENTER_X + 19, 24, 'y', '#5eead4');
    drawTick(CENTER_X - 17, CENTER_Y + 23, '0', '#ffffff');

    // Subtle nautical depth/pressure watermark at bottom-left of chart
    c.font = '700 11px DM, system-ui, sans-serif';
    c.textAlign = 'left';
    c.fillStyle = 'rgba(190, 232, 244, 0.48)';
    c.fillText(`DEPTH ${biome.depth}  •  ${biome.pressure}  •  ${biome.temp}`, 26, LOGICAL_H - 18);

    c.restore();
  }

  // =========================================================================
  // REALISTIC WILDLIFE, KELP & MARINE SNOW SPAWNING
  // =========================================================================

  function populateBiomeWorld() {
    const biome = BIOMES[biomeIdx];
    const w = biome.wildlife;

    kelpStalks = [
      { x: 18, baseY: 554, h: 175, w: 14, color: biome.floraColors[0], phase: 0.2 },
      { x: 46, baseY: 558, h: 126, w: 11, color: biome.floraColors[1], phase: 1.4 },
      { x: 92, baseY: 562, h: 86, w: 10, color: biome.floraColors[2], phase: 2.5 },
      { x: 782, baseY: 552, h: 172, w: 14, color: biome.floraColors[0], phase: 0.9 },
      { x: 748, baseY: 556, h: 120, w: 11, color: biome.floraColors[1], phase: 2.1 },
      { x: 696, baseY: 560, h: 84, w: 10, color: biome.floraColors[2], phase: 3.6 }
    ];
    if (biome.id === 'kelp') {
      kelpStalks.push(
        { x: 138, baseY: 562, h: 240, w: 13, color: biome.floraColors[1], phase: 0.6 },
        { x: 656, baseY: 560, h: 225, w: 13, color: biome.floraColors[0], phase: 2.8 }
      );
    }

    // Realistic countershaded schooling fish with depth parallax
    fishList = [];
    for (let i = 0; i < w.fishCount; i++) {
      const depthLayer = i % 3 === 0 ? 0.55 : i % 3 === 1 ? 0.8 : 1.0; // far, mid, near
      const dir = i % 2 === 0 ? 1 : -1;
      const band = i % 3;
      const baseY = band === 0 ? randRange(75, 195) : band === 1 ? randRange(215, 345) : randRange(365, 470);
      fishList.push({
        x: randRange(35, LOGICAL_W - 35),
        y: baseY,
        baseY,
        dir,
        depth: depthLayer,
        speed: randRange(18, 36) * depthLayer * (biome.id === 'abyss' ? 0.72 : 1),
        size: randRange(0.7, 1.05) * depthLayer,
        phase: randRange(0, Math.PI * 2),
        backColor: w.fishBack,
        bellyColor: w.fishBelly,
        finColor: w.fishFin,
        glow: biome.id === 'crystals' || biome.id === 'abyss',
        vxBoost: 0,
        vyBoost: 0
      });
    }

    // Translucent deep-sea jellyfish
    jellies = [];
    for (let i = 0; i < w.jellies; i++) {
      jellies.push({
        x: randRange(90, LOGICAL_W - 90),
        y: randRange(110, 430),
        size: randRange(14, 22),
        phase: randRange(0, Math.PI * 2),
        driftX: randRange(-7, 7),
        tint: i % 2 === 0 ? [122, 225, 255] : [188, 165, 255]
      });
    }

    // Signature realistic marine animal
    if (w.special === 'turtle' || w.special === 'manta' || w.special === 'angler') {
      specialCritter = {
        type: w.special,
        x: w.special === 'angler' ? 670 : 140,
        y: w.special === 'angler' ? 405 : 155,
        dir: w.special === 'angler' ? -1 : 1,
        speed: w.special === 'manta' ? 24 : w.special === 'turtle' ? 19 : 14,
        phase: 0
      };
    } else {
      specialCritter = null;
    }

    // Distant passing deep-water whale silhouette in open pelagic canyons
    distantWhale = w.whaleChance
      ? { x: -160, y: randRange(125, 240), dir: 1, speed: 9.5, phase: 0 }
      : null;

    // Ambient cavitation bubbles
    if (!bubbles.length) {
      for (let i = 0; i < 24; i++) {
        bubbles.push({
          x: randRange(20, LOGICAL_W - 20),
          y: randRange(20, LOGICAL_H),
          r: randRange(1.4, 4.4),
          vy: randRange(16, 40),
          wobble: randRange(0, Math.PI * 2)
        });
      }
    }

    // Suspended underwater marine snow / organic detritus (with depth-of-field bokeh radii!)
    marineSnow = [];
    for (let i = 0; i < 38; i++) {
      const bokeh = i < 7;
      marineSnow.push({
        x: randRange(0, LOGICAL_W),
        y: randRange(18, LOGICAL_H - 20),
        r: bokeh ? randRange(3.2, 5.5) : randRange(0.9, 2.0),
        bokeh,
        vx: randRange(-6, 10),
        vy: randRange(2, 9),
        phase: randRange(0, Math.PI * 2)
      });
    }

    // Hydrothermal black-smoker plumes for Zone 5
    smokePuffs = [];
    if (biome.id === 'abyss') {
      const vents = [112, 690, 258];
      for (let i = 0; i < 18; i++) {
        const vx = vents[i % vents.length];
        smokePuffs.push({
          originX: vx,
          x: vx + randRange(-8, 8),
          y: randRange(320, 475),
          r: randRange(10, 26),
          vy: randRange(14, 28),
          alpha: randRange(0.08, 0.22)
        });
      }
    }
  }

  // =========================================================================
  // VOLUMETRIC LIGHTING, CAUSTICS, WILDLIFE, CLAMS & RESEARCH SUBMERSIBLE
  // =========================================================================

  function renderUnderwaterAtmosphere(t, biome) {
    const eco = perfTier === 'eco' || profile.quality === 'eco' || reducedMotion;
    ctx.save();

    // 1. Soft volumetric Snell's Window light shafts
    const rayCount = eco ? 3 : 5;
    for (let i = 0; i < rayCount; i++) {
      const sway = reducedMotion ? 0 : Math.sin(t * 0.38 + i * 1.4) * 22;
      const cx = 85 + i * 165 + sway;
      const spread = 46 + (i % 2) * 28;
      const g = ctx.createLinearGradient(cx, 0, cx - 125, LOGICAL_H * 0.88);
      g.addColorStop(0, biome.rayColor);
      g.addColorStop(0.65, biome.rayColor.replace(/[\d.]+\)$/, '0.04)'));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(cx - spread * 0.5, 0);
      ctx.lineTo(cx + spread * 0.65, 0);
      ctx.lineTo(cx - 125 + spread * 1.8, LOGICAL_H * 0.88);
      ctx.lineTo(cx - 125 - spread * 0.8, LOGICAL_H * 0.88);
      ctx.closePath();
      ctx.fill();
    }

    // 2. Realistic shimmering refractive surface wave band
    ctx.fillStyle = biome.zenithGlow;
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (let x = 0; x <= LOGICAL_W; x += 28) {
      const w1 = reducedMotion ? 8 : Math.sin(x * 0.017 + t * 1.65) * 4.5 + Math.cos(x * 0.031 - t * 1.05) * 3 + 9;
      ctx.lineTo(x, w1);
    }
    ctx.lineTo(LOGICAL_W, 0);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;

    // 3. Dual-layer organic caustic light network on the seabed & lower water
    if (!eco) {
      ctx.strokeStyle = biome.causticColor;
      ctx.lineWidth = 1.8;
      for (let layer = 0; layer < 2; layer++) {
        ctx.beginPath();
        const baseY = 505 + layer * 18;
        for (let x = 0; x <= LOGICAL_W; x += 18) {
          const y = baseY + Math.sin(x * 0.032 + t * (1.5 + layer * 0.6) + layer * 2) * 5.5 +
            Math.cos(x * 0.055 - t * 1.2) * 3;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }

    // 4. Rising black-smoker thermal plumes in Hadal Trench
    if (biome.id === 'abyss') {
      for (const sm of smokePuffs) {
        if (!reducedMotion) {
          sm.y -= sm.vy * 0.016;
          sm.x += Math.sin(t + sm.y * 0.02) * 0.35 + 0.12;
          sm.r += 0.08;
          if (sm.y < 290) {
            sm.y = 468;
            sm.x = sm.originX + randRange(-6, 6);
            sm.r = randRange(8, 15);
          }
        }
        const g = ctx.createRadialGradient(sm.x, sm.y, 2, sm.x, sm.y, sm.r);
        g.addColorStop(0, `rgba(22, 24, 30, ${sm.alpha})`);
        g.addColorStop(1, 'rgba(10, 12, 18, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(sm.x, sm.y, sm.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  function renderKelp(t) {
    for (const k of kelpStalks) {
      const sway = reducedMotion ? 0 : Math.sin(t * 1.1 + k.phase) * 15;
      ctx.save();
      ctx.strokeStyle = k.color;
      ctx.fillStyle = k.color;
      ctx.lineWidth = 3.6;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.moveTo(k.x, k.baseY);
      ctx.bezierCurveTo(k.x + sway * 0.3, k.baseY - k.h * 0.35, k.x + sway * 0.7, k.baseY - k.h * 0.7, k.x + sway, k.baseY - k.h);
      ctx.stroke();

      const steps = perfTier === 'eco' ? 3 : 6;
      for (let i = 1; i <= steps; i++) {
        const f = i / (steps + 0.5);
        const lx = k.x + sway * f * f;
        const ly = k.baseY - k.h * f;
        const side = i % 2 === 0 ? 1 : -1;
        const frondSway = reducedMotion ? 0 : Math.sin(t * 1.8 + k.phase + i) * 0.14;
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(side * 0.42 + frondSway);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(side * k.w * 1.1, -6, side * k.w * 2.1, 2);
        ctx.quadraticCurveTo(side * k.w * 0.9, 6, 0, 0);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }
  }

  function updateAndRenderWildlife(dt, t) {
    const eco = perfTier === 'eco' || profile.quality === 'eco';

    // 0. Distant passing humpback whale silhouette in deep water fog
    if (distantWhale && !eco) {
      if (!reducedMotion) {
        distantWhale.phase += dt * 0.9;
        distantWhale.x += distantWhale.dir * distantWhale.speed * dt;
        distantWhale.y += Math.sin(distantWhale.phase) * 3 * dt;
        if (distantWhale.x > LOGICAL_W + 220) {
          distantWhale.x = -220;
          distantWhale.y = randRange(120, 240);
        }
      }
      drawDistantWhale(distantWhale);
    }

    // 1. Centerpiece realistic marine creature
    if (specialCritter) {
      const sc = specialCritter;
      if (!reducedMotion) {
        sc.phase += dt * 1.85;
        sc.x += sc.dir * sc.speed * dt;
        sc.y += Math.sin(sc.phase * 0.7) * 7 * dt;
        if (sc.dir > 0 && sc.x > LOGICAL_W + 100) {
          sc.dir = -1;
          sc.y = randRange(105, 420);
        } else if (sc.dir < 0 && sc.x < -100) {
          sc.dir = 1;
          sc.y = randRange(105, 420);
        }
      }
      drawRealisticCritter(sc);
    }

    // 2. Countershaded schooling fish
    const maxFish = eco ? Math.min(6, fishList.length) : fishList.length;
    for (let i = 0; i < maxFish; i++) {
      const f = fishList[i];
      if (!reducedMotion) {
        f.phase += dt * (4.2 + f.speed * 0.06);
        const dx = f.x - sub.px;
        const dy = f.y - sub.py;
        const d2 = dx * dx + dy * dy;
        if (d2 < 6800 && sub.speed > 35) {
          const d = Math.max(12, Math.sqrt(d2));
          f.vxBoost += (dx / d) * 145 * dt;
          f.vyBoost += (dy / d) * 145 * dt;
        }
        f.vxBoost *= Math.pow(0.18, dt);
        f.vyBoost *= Math.pow(0.18, dt);

        f.x += (f.dir * f.speed + f.vxBoost) * dt;
        f.y = f.baseY + Math.sin(f.phase * 0.42) * 8 + f.vyBoost * 0.25;
        if (f.dir > 0 && f.x > LOGICAL_W + 45) f.x = -45;
        if (f.dir < 0 && f.x < -45) f.x = LOGICAL_W + 45;
      }
      drawRealisticFish(f);
    }

    // 3. Translucent moon / crystal jellyfish
    const maxJellies = eco ? Math.min(2, jellies.length) : jellies.length;
    for (let i = 0; i < maxJellies; i++) {
      const j = jellies[i];
      if (!reducedMotion) {
        j.phase += dt * 1.65;
        const pulse = Math.max(0, Math.sin(j.phase));
        j.y -= (5 + pulse * 13) * dt;
        j.x += (j.driftX + Math.sin(j.phase * 0.45) * 6) * dt;
        if (j.y < -52) {
          j.y = LOGICAL_H + 40;
          j.x = randRange(70, LOGICAL_W - 70);
        }
        if (j.x < 30) j.x = LOGICAL_W - 30;
        if (j.x > LOGICAL_W - 30) j.x = 30;
      }
      drawRealisticJellyfish(j, t);
    }
  }

  function drawDistantWhale(w) {
    ctx.save();
    ctx.translate(w.x, w.y);
    ctx.scale(w.dir, 1);
    ctx.globalAlpha = 0.14;
    ctx.fillStyle = '#031524';
    const fluke = reducedMotion ? 0 : Math.sin(w.phase * 1.3) * 7;

    // Streamlined whale body
    ctx.beginPath();
    ctx.moveTo(78, 2);
    ctx.quadraticCurveTo(46, -19, -8, -14);
    ctx.quadraticCurveTo(-54, -9, -86, -2 + fluke * 0.4);
    ctx.lineTo(-108, -16 + fluke);
    ctx.quadraticCurveTo(-96, -2 + fluke * 0.4, -106, 13 + fluke);
    ctx.lineTo(-85, 4 + fluke * 0.4);
    ctx.quadraticCurveTo(-36, 14, 24, 15);
    ctx.quadraticCurveTo(64, 14, 78, 2);
    ctx.closePath();
    ctx.fill();

    // Long sweeping pectoral fin
    ctx.beginPath();
    ctx.moveTo(26, 9);
    ctx.quadraticCurveTo(6, 32, -16, 30);
    ctx.quadraticCurveTo(4, 18, 12, 8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawRealisticFish(f) {
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.scale(f.dir * f.size, f.size);
    ctx.globalAlpha = 0.25 + f.depth * 0.34;
    const wag = reducedMotion ? 0 : Math.sin(f.phase) * 3.4;

    // Forked caudal fin
    ctx.fillStyle = f.finColor;
    ctx.globalAlpha *= 0.85;
    ctx.beginPath();
    ctx.moveTo(-12, 0);
    ctx.lineTo(-23, -7.5 + wag * 0.7);
    ctx.lineTo(-17, wag * 0.25);
    ctx.lineTo(-23, 7.5 + wag * 0.7);
    ctx.closePath();
    ctx.fill();

    // Dorsal & pectoral fins
    ctx.beginPath();
    ctx.moveTo(-4, -5.5);
    ctx.quadraticCurveTo(2, -11, 7, -4.5);
    ctx.closePath();
    ctx.fill();

    // Countershaded streamlined body (darker dorsal back -> silvery belly)
    const bodyG = ctx.createLinearGradient(0, -8, 0, 8);
    bodyG.addColorStop(0, f.backColor);
    bodyG.addColorStop(0.52, f.bellyColor);
    bodyG.addColorStop(1, '#ffffff');
    ctx.fillStyle = bodyG;
    ctx.beginPath();
    ctx.moveTo(-14, 0);
    ctx.bezierCurveTo(-6, -8.5, 8, -8, 15, 0);
    ctx.bezierCurveTo(8, 7.5, -6, 7.5, -14, 0);
    ctx.closePath();
    ctx.fill();

    // Subtle metallic lateral line glint
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(-9, -1);
    ctx.quadraticCurveTo(2, -2.5, 11, -0.5);
    ctx.stroke();

    // Realistic dark iris
    ctx.fillStyle = '#061522';
    ctx.beginPath();
    ctx.arc(9.5, -1.3, 1.5, 0, Math.PI * 2);
    ctx.fill();

    if (f.glow) {
      const gg = ctx.createRadialGradient(5, 0, 1, 5, 0, 14);
      gg.addColorStop(0, 'rgba(130, 232, 255, 0.28)');
      gg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gg;
      ctx.beginPath();
      ctx.arc(5, 0, 14, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawRealisticCritter(sc) {
    ctx.save();
    ctx.translate(sc.x, sc.y);
    ctx.scale(sc.dir, 1);

    if (sc.type === 'turtle') {
      ctx.globalAlpha = 0.46;
      const stroke = reducedMotion ? 0 : Math.sin(sc.phase * 1.25);
      // Long hydrofoil front flipper
      ctx.fillStyle = '#337d75';
      ctx.save();
      ctx.translate(8, 5);
      ctx.rotate(stroke * 0.48);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(10, 14, -4, 24);
      ctx.quadraticCurveTo(-8, 12, -5, 1);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      // Rear flipper
      ctx.save();
      ctx.translate(-17, 5);
      ctx.rotate(-stroke * 0.28);
      ctx.beginPath();
      ctx.ellipse(-4, 4, 8, 3.4, -0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      // Head
      ctx.fillStyle = '#3f8c80';
      ctx.beginPath();
      ctx.ellipse(25, -1, 8.5, 5, 0.08, 0, Math.PI * 2);
      ctx.fill();
      // Shaded olive-bronze carapace
      const shellG = ctx.createLinearGradient(0, -13, 0, 12);
      shellG.addColorStop(0, '#5a8f72');
      shellG.addColorStop(0.6, '#265c54');
      shellG.addColorStop(1, '#153a38');
      ctx.fillStyle = shellG;
      ctx.beginPath();
      ctx.ellipse(0, 0, 21, 11.5, -0.05, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(180, 232, 210, 0.35)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    } else if (sc.type === 'manta') {
      ctx.globalAlpha = 0.38;
      const wing = reducedMotion ? 0 : Math.sin(sc.phase * 1.1) * 14;
      const mg = ctx.createLinearGradient(0, -32, 0, 32);
      mg.addColorStop(0, '#133a4f');
      mg.addColorStop(0.5, '#29657c');
      mg.addColorStop(1, '#0e2b3d');
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.moveTo(28, -4);
      ctx.quadraticCurveTo(22, -8, 14, -10);
      ctx.quadraticCurveTo(0, -38 + wing, -14, -12);
      ctx.lineTo(-26, -3);
      ctx.lineTo(-56, 0);
      ctx.lineTo(-26, 3);
      ctx.lineTo(-14, 12);
      ctx.quadraticCurveTo(0, 38 - wing, 14, 10);
      ctx.quadraticCurveTo(22, 8, 28, 4);
      ctx.lineTo(22, 0);
      ctx.closePath();
      ctx.fill();
      // Subtle pale ventral gill edge
      ctx.strokeStyle = 'rgba(195, 240, 248, 0.35)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    } else if (sc.type === 'angler') {
      ctx.globalAlpha = 0.56;
      const bob = reducedMotion ? 0 : Math.sin(sc.phase * 1.9) * 3;
      // Esca filament + bioluminescent lure illuminating face
      ctx.strokeStyle = 'rgba(145, 220, 255, 0.55)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(9, -8);
      ctx.bezierCurveTo(22, -26, 30, -18, 32, -7 + bob);
      ctx.stroke();

      const lg = ctx.createRadialGradient(32, -6 + bob, 1, 32, -6 + bob, 28);
      lg.addColorStop(0, '#ffffff');
      lg.addColorStop(0.25, 'rgba(140, 240, 255, 0.72)');
      lg.addColorStop(0.6, 'rgba(72, 185, 235, 0.18)');
      lg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(32, -6 + bob, 28, 0, Math.PI * 2);
      ctx.fill();

      const ag = ctx.createRadialGradient(14, -4, 3, 0, 0, 26);
      ag.addColorStop(0, '#2a4d66');
      ag.addColorStop(1, '#091524');
      ctx.fillStyle = ag;
      ctx.beginPath();
      ctx.ellipse(0, 0, 20, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-17, 0);
      ctx.lineTo(-30, -9);
      ctx.lineTo(-27, 0);
      ctx.lineTo(-30, 9);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawRealisticJellyfish(j, t) {
    ctx.save();
    ctx.translate(j.x, j.y);
    const [r, g, b] = j.tint;
    const pulse = reducedMotion ? 0 : Math.sin(j.phase);
    const rx = j.size * (1 + pulse * 0.14);
    const ry = j.size * 0.72 * (1 - pulse * 0.1);

    // Subtle bioluminescent water scatter
    const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, j.size * 2.3);
    halo.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.24)`);
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, j.size * 2.3, 0, Math.PI * 2);
    ctx.fill();

    // Gossamer oral arms & tentacles
    ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.38)`;
    ctx.lineWidth = 1.25;
    for (let k = -2; k <= 2; k++) {
      const tx = k * (rx * 0.28);
      const len = j.size * (1.8 + (k === 0 ? 0.55 : 0));
      const wave = reducedMotion ? 0 : Math.sin(t * 2.6 + j.phase + k * 0.8) * 5.5;
      ctx.beginPath();
      ctx.moveTo(tx, 2);
      ctx.bezierCurveTo(tx + wave, len * 0.4, tx - wave * 0.7, len * 0.75, tx + wave * 0.5, len);
      ctx.stroke();
    }

    // Translucent glass-like umbrella bell
    const bellG = ctx.createRadialGradient(-rx * 0.2, -ry * 0.5, 2, 0, 0, rx);
    bellG.addColorStop(0, `rgba(255, 255, 255, 0.48)`);
    bellG.addColorStop(0.45, `rgba(${r}, ${g}, ${b}, 0.34)`);
    bellG.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0.14)`);
    ctx.fillStyle = bellG;
    ctx.beginPath();
    ctx.arc(0, 2, rx, Math.PI, 0, false);
    ctx.quadraticCurveTo(0, ry * 0.35, -rx, 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(230, 250, 255, 0.42)`;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.restore();
  }

  function updateAndRenderMarineSnow(dt, t, biome) {
    const eco = perfTier === 'eco' || profile.quality === 'eco';
    const bCount = eco ? Math.min(10, bubbles.length) : bubbles.length;
    const floodlight = hasUpgrade('floodlight');

    ctx.save();
    // Rising cavitation bubbles
    for (let i = 0; i < bCount; i++) {
      const b = bubbles[i];
      if (!reducedMotion) {
        b.y -= b.vy * dt;
        b.x += Math.sin(t * 1.4 + b.wobble) * 9 * dt;
        if (b.y < -12) {
          b.y = LOGICAL_H + 10;
          b.x = randRange(20, LOGICAL_W - 20);
        }
      }
      ctx.strokeStyle = 'rgba(218, 250, 255, 0.34)';
      ctx.fillStyle = 'rgba(205, 248, 255, 0.08)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Marine snow & depth-of-field bokeh silt (glints inside ROV headlight cone!)
    const sCount = eco ? Math.min(14, marineSnow.length) : marineSnow.length;
    const current = biome.difficulty.currentStrength * 16;
    for (let i = 0; i < sCount; i++) {
      const m = marineSnow[i];
      if (!reducedMotion) {
        m.x += (m.vx + current) * dt;
        m.y += (m.vy + Math.sin(t + m.phase) * 3) * dt;
        if (m.x > LOGICAL_W + 10) m.x = -10;
        if (m.x < -10) m.x = LOGICAL_W + 10;
        if (m.y > LOGICAL_H - 12) m.y = 18;
      }

      // Check if illuminated by the submersible's LED floodlight cone
      const dx = (m.x - sub.px) * sub.facing;
      const dy = Math.abs(m.y - sub.py);
      const beamLen = floodlight ? 235 : 145;
      const inBeam = dx > 18 && dx < beamLen && dy < (16 + dx * (floodlight ? 0.32 : 0.22));

      const baseA = m.bokeh ? 0.09 : 0.22;
      const alpha = inBeam ? Math.min(0.75, baseA + 0.42 * (1 - dx / beamLen)) : baseA;
      ctx.fillStyle = inBeam
        ? `rgba(245, 252, 232, ${alpha})`
        : `rgba(195, 238, 248, ${alpha})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function renderSonarHint(t) {
    if (!hintUsed) return;
    const [gx, gy] = goal;
    const tx = X(gx);
    const ty = Y(gy);
    const deepScan = hasUpgrade('sonar');
    const elapsed = (performance.now() - hintStart) / 1000;

    ctx.save();
    // Active multibeam sonar sweep ring
    const waveR = (elapsed * 210) % 440;
    const waveAlpha = Math.max(0, 0.48 * (1 - waveR / 440));
    ctx.strokeStyle = `rgba(94, 234, 212, ${waveAlpha})`;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(CENTER_X, CENTER_Y, waveR, 0, Math.PI * 2);
    ctx.stroke();

    // Gold X-axis vector leg
    if (gx !== 0) {
      ctx.strokeStyle = '#f6cc68';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.setLineDash([10, 7]);
      ctx.lineDashOffset = reducedMotion ? 0 : -t * 26;
      ctx.beginPath();
      ctx.moveTo(CENTER_X, CENTER_Y);
      ctx.lineTo(tx, CENTER_Y);
      ctx.stroke();
    }

    // Aqua Y-axis vector leg
    if (gy !== 0) {
      ctx.strokeStyle = '#5eead4';
      ctx.lineWidth = 4.6;
      ctx.lineCap = 'round';
      ctx.setLineDash([9, 7]);
      ctx.lineDashOffset = reducedMotion ? 0 : -t * 26;
      ctx.beginPath();
      ctx.moveTo(tx, CENTER_Y);
      ctx.lineTo(tx, ty);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Multibeam Sonar upgrade unit ticks
    if (deepScan) {
      const sx = Math.sign(gx);
      for (let i = 1; i <= Math.abs(gx); i++) {
        ctx.fillStyle = '#fae8a5';
        ctx.beginPath();
        ctx.arc(X(sx * i), CENTER_Y, 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
      const sy = Math.sign(gy);
      for (let j = 1; j <= Math.abs(gy); j++) {
        ctx.fillStyle = '#a2fff0';
        ctx.beginPath();
        ctx.arc(tx, Y(sy * j), 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Target sonar lock brackets
    const pulse = 25 + (reducedMotion ? 0 : Math.sin(t * 5.2) * 3.5);
    ctx.strokeStyle = '#f8e68a';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(tx, ty, pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function renderDiveTrail() {
    if (!travelState) return;
    const [gx, gy] = travelState.target;
    ctx.save();
    ctx.lineCap = 'round';
    if (gx !== 0) {
      const endX = travelState.turned ? X(gx) : sub.px;
      ctx.strokeStyle = 'rgba(246, 204, 104, 0.78)';
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(CENTER_X, CENTER_Y);
      ctx.lineTo(endX, CENTER_Y);
      ctx.stroke();
    }
    if (travelState.turned && gy !== 0) {
      ctx.strokeStyle = 'rgba(94, 234, 212, 0.82)';
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(X(gx), CENTER_Y);
      ctx.lineTo(X(gx), sub.py);
      ctx.stroke();
    }

    if (gx !== 0 && gy !== 0 && travelState.turned) {
      const cx = X(gx);
      const cy = CENTER_Y + (gy > 0 ? 18 : -18);
      ctx.fillStyle = 'rgba(5, 22, 38, 0.9)';
      ctx.strokeStyle = '#f6cc68';
      ctx.lineWidth = 1.4;
      roundRect(ctx, cx - 26, cy - 11, 52, 22, 7);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fae8a5';
      ctx.font = '700 12px DM, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`(${gx}, 0)`, cx, cy + 0.5);
    }
    ctx.restore();
  }

  // Realistic natural bivalve oysters / giant Tridacna clams with lustrous pearls
  function renderShells(t, biome) {
    for (const sh of shells) {
      if (sh.collected && sh.openAmount >= 1) continue;
      const px = X(sh.x);
      const py = Y(sh.y);
      const bob = reducedMotion ? 0 : Math.sin(t * 2.1 + sh.phase) * 1.8;
      const isHovered = (hoverCoord && hoverCoord[0] === sh.x && hoverCoord[1] === sh.y) ||
        (aimVisible && aim[0] === sh.x && aim[1] === sh.y) ||
        (touchDrag.active && touchDrag.coord && touchDrag.coord[0] === sh.x && touchDrag.coord[1] === sh.y);

      const scale = (isHovered ? 0.94 : 0.82) * (1 - sh.openAmount * 0.18);

      ctx.save();
      ctx.translate(px, py + bob);

      // Soft ambient water shadow beneath shell
      ctx.fillStyle = 'rgba(2, 12, 24, 0.42)';
      ctx.beginPath();
      ctx.ellipse(0, 16, 22, 7, 0, 0, Math.PI * 2);
      ctx.fill();

      // Subtle bioluminescent / spotlight nacre aura
      const haloR = isHovered ? 35 : 27;
      const halo = ctx.createRadialGradient(0, 0, 3, 0, 0, haloR);
      halo.addColorStop(0, sh.rarity === 'gold'
        ? 'rgba(246, 208, 112, 0.38)'
        : sh.rarity === 'rainbow'
          ? 'rgba(134, 215, 255, 0.42)'
          : biome.shellGlow);
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, haloR, 0, Math.PI * 2);
      ctx.fill();

      ctx.scale(scale, scale);
      ctx.globalAlpha = Math.max(0, 1 - sh.openAmount * 0.88);

      // Realistic calcareous fluted upper valve
      const shellG = ctx.createLinearGradient(-16, -24, 16, 14);
      if (sh.rarity === 'gold') {
        shellG.addColorStop(0, '#f7e5b2');
        shellG.addColorStop(0.45, '#c99a55');
        shellG.addColorStop(1, '#5e4222');
      } else if (sh.rarity === 'rainbow') {
        shellG.addColorStop(0, '#d8e8f2');
        shellG.addColorStop(0.45, '#597c9c');
        shellG.addColorStop(1, '#1e304a');
      } else {
        shellG.addColorStop(0, '#efe8dc');
        shellG.addColorStop(0.48, '#b5aba0');
        shellG.addColorStop(1, '#4f5561');
      }

      // Upper fluted shell valve (tilts open on collection)
      ctx.save();
      ctx.translate(0, -sh.openAmount * 9);
      ctx.fillStyle = shellG;
      ctx.strokeStyle = '#1b2633';
      ctx.lineWidth = 2.2;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-11, 12);
      ctx.quadraticCurveTo(-30, -2, -23, -10);
      ctx.quadraticCurveTo(-20, -17, -13, -15);
      ctx.quadraticCurveTo(-8, -23, 0, -19);
      ctx.quadraticCurveTo(8, -23, 13, -15);
      ctx.quadraticCurveTo(20, -17, 23, -10);
      ctx.quadraticCurveTo(30, -2, 11, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Natural radial growth ridges with highlight/shadow pairs
      ctx.strokeStyle = 'rgba(255, 250, 240, 0.35)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-9, 9); ctx.lineTo(-19, -8);
      ctx.moveTo(-4, 8); ctx.lineTo(-12, -13);
      ctx.moveTo(0, 8); ctx.lineTo(0, -17);
      ctx.moveTo(4, 8); ctx.lineTo(12, -13);
      ctx.moveTo(9, 9); ctx.lineTo(19, -8);
      ctx.stroke();
      ctx.restore();

      // Lower cupped valve
      ctx.fillStyle = shellG;
      ctx.strokeStyle = '#1b2633';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-22, 6);
      ctx.quadraticCurveTo(0, -6, 22, 6);
      ctx.quadraticCurveTo(20, 23, 0, 19);
      ctx.quadraticCurveTo(-20, 23, -22, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Iridescent nacre mantle interior
      const nacreG = ctx.createLinearGradient(-20, 4, 20, 12);
      if (sh.rarity === 'gold') {
        nacreG.addColorStop(0, '#594225');
        nacreG.addColorStop(0.5, '#8c693a');
        nacreG.addColorStop(1, '#4a351c');
      } else if (sh.rarity === 'rainbow') {
        nacreG.addColorStop(0, '#21425c');
        nacreG.addColorStop(0.5, '#467a8a');
        nacreG.addColorStop(1, '#312c5e');
      } else {
        nacreG.addColorStop(0, '#29485e');
        nacreG.addColorStop(0.5, '#597a8c');
        nacreG.addColorStop(1, '#384663');
      }
      ctx.fillStyle = nacreG;
      ctx.strokeStyle = 'rgba(218, 240, 248, 0.55)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(0, 7, 19.5, 6.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Photorealistic lustrous pearl inside
      const shimmer = 1 + (reducedMotion ? 0 : Math.sin(t * 3.2 + sh.phase) * 0.035);
      drawRealisticPearl(ctx, 0, 3 - sh.openAmount * 14, 9.6 * shimmer, sh.rarity);

      ctx.restore();
    }
  }

  function drawRealisticPearl(c, x, y, r, rarity = 'normal') {
    c.save();
    c.translate(x, y);
    const pg = c.createRadialGradient(-r * 0.34, -r * 0.36, r * 0.08, 0, 0, r * 1.15);
    if (rarity === 'gold') {
      // South Sea Golden Pearl
      pg.addColorStop(0, '#ffffff');
      pg.addColorStop(0.28, '#fff2c2');
      pg.addColorStop(0.68, '#d9a43d');
      pg.addColorStop(0.92, '#8c5d19');
      pg.addColorStop(1, '#e6cb8a');
    } else if (rarity === 'rainbow') {
      // Black Tahitian Peacock Iridescent Pearl
      pg.addColorStop(0, '#ffffff');
      pg.addColorStop(0.24, '#b8f5ee');
      pg.addColorStop(0.56, '#4c7a8f');
      pg.addColorStop(0.84, '#2a2a4d');
      pg.addColorStop(1, '#8be6dc');
    } else {
      // Natural Akoya White-Silver Pearl with subtle rose/aqua orient
      pg.addColorStop(0, '#ffffff');
      pg.addColorStop(0.32, '#f7f4ee');
      pg.addColorStop(0.68, '#c7d9e0');
      pg.addColorStop(0.9, '#7a95a8');
      pg.addColorStop(1, '#e0f2f5');
    }
    c.fillStyle = pg;
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.fill();

    // Soft Fresnel rim bounce
    c.strokeStyle = 'rgba(225, 252, 255, 0.55)';
    c.lineWidth = 0.9;
    c.stroke();

    // Crisp studio specular reflection
    c.fillStyle = 'rgba(255, 255, 255, 0.92)';
    c.beginPath();
    c.ellipse(-r * 0.33, -r * 0.34, r * 0.28, r * 0.19, -0.55, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  // Realistic Deep-Sea Research Submersible (DSV Triton / Alvin inspired)
  function renderSubmersible(t) {
    const skin = getActiveSkin();
    const turbo = hasUpgrade('thrusters');
    const floodlight = hasUpgrade('floodlight');
    const deepSonar = hasUpgrade('sonar');
    const magnet = hasUpgrade('magnet');

    const bob = reducedMotion || travelState ? 0 : Math.sin(t * 2.2) * 2.2;
    const shakeX = sub.shake > 0 ? Math.sin(t * 56) * sub.shake * 4.5 : 0;
    const celebrateBob = performance.now() < sub.celebratingUntil
      ? Math.sin((sub.celebratingUntil - performance.now()) * 0.02) * 4
      : 0;

    ctx.save();
    ctx.translate(sub.px + shakeX, sub.py + bob + celebrateBob);

    // Subtle streak illumination halo
    if (combo >= 3) {
      const ag = ctx.createRadialGradient(0, 0, 10, 0, 0, 44);
      ag.addColorStop(0, 'rgba(246, 204, 104, 0.22)');
      ag.addColorStop(1, 'rgba(246, 204, 104, 0)');
      ctx.fillStyle = ag;
      ctx.beginPath();
      ctx.arc(0, 0, 44, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.scale(sub.facing * 0.86, 0.86);
    ctx.rotate(sub.tilt);

    // 1. Realistic volumetric 6500K LED floodlight beam (wide dual-array when upgraded!)
    const beamLen = floodlight ? 235 : 145;
    const beamH = floodlight ? 68 : 36;
    const beamG = ctx.createLinearGradient(26, -4, 26 + beamLen, -4);
    beamG.addColorStop(0, floodlight ? 'rgba(235, 250, 255, 0.34)' : 'rgba(235, 248, 252, 0.24)');
    beamG.addColorStop(0.55, floodlight ? 'rgba(155, 232, 242, 0.13)' : 'rgba(155, 225, 238, 0.07)');
    beamG.addColorStop(1, 'rgba(155, 225, 238, 0)');
    ctx.fillStyle = beamG;
    ctx.beginPath();
    ctx.moveTo(26, -10);
    ctx.lineTo(26 + beamLen, -beamH);
    ctx.lineTo(26 + beamLen, beamH * 0.88);
    ctx.lineTo(26, 8);
    ctx.closePath();
    ctx.fill();

    // 2. Lower titanium landing skids & articulated robotic specimen arm
    ctx.strokeStyle = '#14202b';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Skid struts & runner
    ctx.beginPath();
    ctx.moveTo(-18, 13); ctx.lineTo(-22, 21);
    ctx.moveTo(10, 14); ctx.lineTo(14, 21);
    ctx.moveTo(-27, 21); ctx.lineTo(20, 21);
    ctx.stroke();
    ctx.strokeStyle = skin.trim;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-26, 20.5); ctx.lineTo(19, 20.5);
    ctx.stroke();

    // Articulated hydraulic specimen manipulator arm (extends when scooping a pearl!)
    const ext = sub.armExtend;
    const elbowX = 16 + ext * 10;
    const elbowY = 17 - ext * 4;
    const wristX = 25 + ext * 18;
    const wristY = 14 - ext * 8;
    ctx.strokeStyle = magnet ? '#f2cc6e' : '#8aa2b3';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(9, 13);
    ctx.lineTo(elbowX, elbowY);
    ctx.lineTo(wristX, wristY);
    ctx.stroke();
    // Dual pincer claw
    const pinch = 0.35 + (1 - ext) * 0.25;
    ctx.strokeStyle = '#dcebf2';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(wristX, wristY);
    ctx.lineTo(wristX + 5, wristY - 4 * pinch);
    ctx.moveTo(wristX, wristY);
    ctx.lineTo(wristX + 5, wristY + 4 * pinch);
    ctx.stroke();

    // 3. Conning sail / optical mast + optional Multibeam Sonar dome
    const sailG = ctx.createLinearGradient(-12, -26, 4, -10);
    sailG.addColorStop(0, skin.hullTop);
    sailG.addColorStop(1, skin.hullBot);
    ctx.fillStyle = sailG;
    ctx.strokeStyle = '#0f1c29';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-14, -12);
    ctx.lineTo(-10, -25);
    ctx.lineTo(4, -25);
    ctx.lineTo(8, -12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Mast beacon LED (soft rhythmic amber navigation strobe)
    const strobe = 0.45 + 0.55 * Math.sin(t * 4.5);
    ctx.fillStyle = `rgba(255, 132, 66, ${strobe})`;
    ctx.beginPath();
    ctx.arc(-3, -27.5, 2.6, 0, Math.PI * 2);
    ctx.fill();

    if (deepSonar) {
      // Dorsal multibeam sonar transducer pod
      ctx.fillStyle = '#4adbd0';
      ctx.strokeStyle = '#0f1c29';
      ctx.lineWidth = 1.4;
      roundRect(ctx, -22, -22, 9, 6, 3);
      ctx.fill();
      ctx.stroke();
    }

    // 4. Shrouded rear azimuth thruster + spinning bronze/steel blades
    ctx.fillStyle = skin.chassis;
    ctx.strokeStyle = '#0c1722';
    ctx.lineWidth = 1.8;
    roundRect(ctx, -38, -9, 12, 18, 3);
    ctx.fill();
    ctx.stroke();

    // Spinning blades inside thruster shroud
    const bladeH = Math.max(2.5, Math.abs(Math.cos(sub.propAngle)) * 7.5);
    ctx.fillStyle = skin.accent;
    ctx.fillRect(-35, -bladeH, 3, bladeH * 2);

    // Optional Turbo Vectored Thruster Shrouds (top & bottom nacelles)
    if (turbo) {
      ctx.fillStyle = '#253847';
      roundRect(ctx, -31, -21, 15, 7, 3);
      ctx.fill();
      ctx.stroke();
      roundRect(ctx, -31, 13, 15, 7, 3);
      ctx.fill();
      ctx.stroke();
      // Subtle cyan cavitation wash when moving
      if (travelState) {
        ctx.fillStyle = 'rgba(145, 245, 255, 0.55)';
        ctx.fillRect(-40, -19, 8, 3);
        ctx.fillRect(-40, 15, 8, 3);
      }
    }

    // 5. Realistic cylindrical composite pressure hull (3D lighting gradient)
    const hullG = ctx.createLinearGradient(0, -16, 0, 17);
    hullG.addColorStop(0, skin.hullTop);
    hullG.addColorStop(0.38, skin.hullMid);
    hullG.addColorStop(0.76, skin.hullBot);
    hullG.addColorStop(1, '#121d28');
    ctx.fillStyle = hullG;
    ctx.strokeStyle = '#0d1924';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-28, -9);
    ctx.quadraticCurveTo(-18, -16, 12, -16);
    ctx.quadraticCurveTo(26, -15, 29, -3);
    ctx.lineTo(29, 4);
    ctx.quadraticCurveTo(26, 15, 10, 16);
    ctx.lineTo(-22, 14);
    ctx.quadraticCurveTo(-30, 10, -28, -9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Metallic hull specular reflection & structural panel seam
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-20, -11);
    ctx.quadraticCurveTo(-2, -13.5, 13, -12);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(10, 22, 34, 0.42)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-6, -15); ctx.lineTo(-6, 14);
    ctx.moveTo(-18, -13); ctx.lineTo(-18, 12);
    ctx.stroke();

    // Accent racing / research stripe
    ctx.fillStyle = skin.accent;
    ctx.fillRect(-23, 0, 18, 3.2);

    // 6. Hemispherical Acrylic Pressure Dome (Bow Viewport with Interior Warm Instrument Glow!)
    ctx.save();
    ctx.beginPath();
    ctx.arc(16, 0, 12.5, -Math.PI * 0.56, Math.PI * 0.56, false);
    ctx.quadraticCurveTo(10, 0, 16 - Math.cos(Math.PI * 0.56) * 12.5, -Math.sin(Math.PI * 0.56) * 12.5);
    ctx.closePath();

    const domeG = ctx.createRadialGradient(19, -4, 1.5, 16, 1, 13);
    domeG.addColorStop(0, '#dffaff');
    domeG.addColorStop(0.32, '#4ba8c4');
    domeG.addColorStop(0.75, '#123854');
    domeG.addColorStop(1, '#091b2e');
    ctx.fillStyle = domeG;
    ctx.fill();

    // Subtle warm cockpit console light inside dome
    ctx.fillStyle = 'rgba(255, 210, 125, 0.36)';
    ctx.beginPath();
    ctx.arc(15, 3, 4.2, 0, Math.PI * 2);
    ctx.fill();

    // Curved acrylic glass highlight
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(16.5, 0, 9.2, -0.95, -0.15);
    ctx.stroke();

    // Titanium viewport collar ring
    ctx.strokeStyle = '#1b2c3b';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(16, 0, 12.5, -Math.PI * 0.56, Math.PI * 0.56, false);
    ctx.stroke();
    ctx.restore();

    // 7. Overhead LED Light Bar housing
    ctx.fillStyle = '#effcff';
    ctx.strokeStyle = '#10202e';
    ctx.lineWidth = 1.4;
    roundRect(ctx, 21, floodlight ? -14 : -11, 6, floodlight ? 8 : 5, 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  function renderAbyssLighting(biome) {
    if (biome.ambientDarkness <= 0.01) return;
    const floodlight = hasUpgrade('floodlight');
    ctx.save();
    const darkAlpha = biome.ambientDarkness;
    const spotR = floodlight ? 255 : 175;
    const lx = sub.px + sub.facing * (floodlight ? 105 : 64);
    const ly = sub.py;

    const vg = ctx.createRadialGradient(lx, ly, spotR * 0.22, lx, ly, Math.max(LOGICAL_W, LOGICAL_H) * 0.75);
    vg.addColorStop(0, 'rgba(0, 5, 14, 0)');
    vg.addColorStop(0.45, `rgba(1, 8, 18, ${darkAlpha * 0.48})`);
    vg.addColorStop(1, `rgba(1, 5, 14, ${darkAlpha})`);
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
    ctx.restore();
  }

  function renderReticleAndTouchLoupe(t) {
    if (aimVisible && !locked && !touchDrag.active) {
      const ax = X(aim[0]);
      const ay = Y(aim[1]);
      drawCrosshairGuides(aim[0], aim[1], 0.36);
      ctx.save();
      ctx.translate(ax, ay);
      const pulse = reducedMotion ? 0 : Math.sin(t * 5.2) * 1.8;
      ctx.fillStyle = 'rgba(246, 204, 104, 0.1)';
      ctx.strokeStyle = '#f6cc68';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, 23 + pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, -32); ctx.lineTo(0, -16);
      ctx.moveTo(0, 32); ctx.lineTo(0, 16);
      ctx.moveTo(-32, 0); ctx.lineTo(-16, 0);
      ctx.moveTo(32, 0); ctx.lineTo(16, 0);
      ctx.stroke();
      ctx.restore();
    }

    if (hoverCoord && !locked && !touchDrag.active) {
      const [hx, hy] = hoverCoord;
      ctx.save();
      ctx.strokeStyle = 'rgba(246, 204, 104, 0.55)';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(X(hx), Y(hy), 24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // iPhone Touch-and-Drag Precision Loupe (elevated above finger)
    if (touchDrag.active && touchDrag.coord && !locked) {
      const [tx, ty] = touchDrag.coord;
      const px = X(tx);
      const py = Y(ty);
      drawCrosshairGuides(tx, ty, 0.65);

      ctx.save();
      ctx.strokeStyle = '#f6cc68';
      ctx.fillStyle = 'rgba(246, 204, 104, 0.14)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(px, py, 25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const pillX = clamp(px, 72, LOGICAL_W - 72);
      const pillY = py < 95 ? py + 58 : py - 58;

      ctx.strokeStyle = 'rgba(246, 204, 104, 0.72)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(px, py + (py < 95 ? 25 : -25));
      ctx.lineTo(pillX, pillY + (py < 95 ? -18 : 18));
      ctx.stroke();

      ctx.fillStyle = 'rgba(5, 20, 34, 0.94)';
      ctx.strokeStyle = '#f6cc68';
      ctx.lineWidth = 2.2;
      roundRect(ctx, pillX - 54, pillY - 19, 108, 38, 12);
      ctx.fill();
      ctx.stroke();

      ctx.font = '700 19px DM, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`(${tx}, ${ty})`, pillX, pillY + 1);
      ctx.restore();
    }
  }

  function drawCrosshairGuides(gx, gy, alpha) {
    const px = X(gx);
    const py = Y(gy);
    ctx.save();
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = `rgba(246, 204, 104, ${alpha})`;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px, CENTER_Y);
    ctx.stroke();
    ctx.strokeStyle = `rgba(94, 234, 212, ${alpha})`;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(CENTER_X, py);
    ctx.stroke();
    ctx.restore();
  }

  // =========================================================================
  // REALISTIC CAVITATION, SILT & PEARL RECOVERY EFFECTS
  // =========================================================================

  function spawnWakeBubble(x, y, turbo = false) {
    if (particles.length > 90) return;
    particles.push({
      kind: 'bubble',
      x: x + randRange(-4, 4),
      y: y + randRange(-4, 4),
      vx: -sub.facing * randRange(24, 62),
      vy: randRange(-22, -4),
      r: randRange(1.6, turbo ? 4.4 : 3.2),
      life: 0,
      maxLife: randRange(0.45, 0.9),
      color: turbo ? 'rgba(210, 248, 255, 0.85)' : 'rgba(195, 242, 250, 0.72)'
    });
  }

  function spawnTreasureBurst(px, py, rarity, reward, bonusLabel) {
    const eco = perfTier === 'eco' || profile.quality === 'eco';
    const magnet = hasUpgrade('magnet');
    const count = eco ? 12 : magnet ? 30 : 22;

    // Subtle acoustic pressure wave rings
    rings.push({ x: px, y: py, r: 12, maxR: magnet ? 92 : 70, life: 0, maxLife: 0.68, color: rarity === 'gold' ? 'rgba(246, 214, 128, 0.85)' : 'rgba(120, 240, 232, 0.8)' });
    rings.push({ x: px, y: py, r: 6, maxR: magnet ? 60 : 44, life: -0.09, maxLife: 0.56, color: 'rgba(235, 252, 255, 0.75)' });

    // Rising cavitation micro-bubbles + shimmering nacre silt glints
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + randRange(-0.2, 0.2);
      const spd = randRange(32, magnet ? 145 : 110);
      const isBubble = i % 2 === 0;
      particles.push({
        kind: isBubble ? 'bubble' : 'glint',
        x: px + randRange(-6, 6),
        y: py + randRange(-4, 4),
        vx: Math.cos(ang) * spd * (isBubble ? 0.6 : 1),
        vy: Math.sin(ang) * spd - (isBubble ? 38 : 16),
        r: isBubble ? randRange(1.8, 4.6) : randRange(2.2, 4.5),
        life: 0,
        maxLife: randRange(0.55, 1.05),
        color: rarity === 'gold'
          ? 'rgba(255, 236, 168, 0.92)'
          : rarity === 'rainbow'
            ? 'rgba(155, 245, 240, 0.92)'
            : 'rgba(225, 250, 255, 0.9)'
      });
    }

    // Rising photorealistic pearl
    popups.push({
      kind: 'pearl',
      x: px,
      y: py - 8,
      vy: -50,
      life: 0,
      maxLife: 0.9,
      rarity
    });

    // Crisp nautical telemetry score readout
    popups.push({
      kind: 'text',
      x: px,
      y: py - 34,
      vy: -34,
      life: 0,
      maxLife: 1.05,
      text: `+${reward} PTS`,
      sub: bonusLabel,
      color: rarity === 'gold' ? '#fae39c' : '#8ff7e8'
    });
  }

  function spawnMissRipple(px, py) {
    rings.push({ x: px, y: py, r: 10, maxR: 44, life: 0, maxLife: 0.45, color: 'rgba(242, 138, 122, 0.8)' });
  }

  function updateAndRenderEffects(dt) {
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.life += dt;
      if (r.life < 0) continue;
      if (r.life >= r.maxLife) {
        rings.splice(i, 1);
        continue;
      }
      const p = r.life / r.maxLife;
      const eased = 1 - Math.pow(1 - p, 3);
      ctx.save();
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = 1 - p;
      ctx.lineWidth = 2.6 * (1 - p * 0.6);
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r + (r.maxR - r.r) * eased, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        particles.splice(i, 1);
        continue;
      }
      const prog = p.life / p.maxLife;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'bubble') {
        p.vx *= Math.pow(0.35, dt);
        p.vy -= 22 * dt;
      } else {
        p.vx *= Math.pow(0.18, dt);
        p.vy = p.vy * Math.pow(0.24, dt) + 20 * dt;
      }

      ctx.save();
      ctx.globalAlpha = 1 - prog;
      if (p.kind === 'bubble') {
        ctx.strokeStyle = p.color;
        ctx.fillStyle = 'rgba(215, 250, 255, 0.14)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (1 - prog * 0.55), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    for (let i = popups.length - 1; i >= 0; i--) {
      const pop = popups[i];
      pop.life += dt;
      if (pop.life >= pop.maxLife) {
        popups.splice(i, 1);
        continue;
      }
      const prog = pop.life / pop.maxLife;
      pop.y += pop.vy * dt;
      pop.vy *= Math.pow(0.35, dt);

      ctx.save();
      ctx.globalAlpha = prog < 0.72 ? 1 : 1 - (prog - 0.72) / 0.28;
      if (pop.kind === 'pearl') {
        drawRealisticPearl(ctx, pop.x, pop.y, 13, pop.rarity);
      } else {
        ctx.font = '700 20px DM, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 4.2;
        ctx.strokeStyle = 'rgba(4, 18, 32, 0.92)';
        ctx.strokeText(pop.text, pop.x, pop.y);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
        if (pop.sub) {
          ctx.font = '700 11.5px DM, system-ui, sans-serif';
          ctx.strokeText(pop.sub, pop.x, pop.y + 17);
          ctx.fillStyle = '#fae8a5';
          ctx.fillText(pop.sub, pop.x, pop.y + 17);
        }
      }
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
  // SUBMERSIBLE TRAVEL & EDUCATIONAL COORDINATE GAMEPLAY
  // =========================================================================

  function updateTravel(now, dt) {
    if (!travelState || dlg.open) return;

    const st = travelState;
    const elapsed = now - st.start;
    const [gx, gy] = st.target;
    const turbo = hasUpgrade('thrusters');
    const prevPx = sub.px;
    const prevPy = sub.py;

    if (elapsed <= st.xLegDur) {
      const p = st.xLegDur > 0 ? clamp(elapsed / st.xLegDur, 0, 1) : 1;
      sub.x = gx * easeInOutCubic(p);
      sub.y = 0;
      sub.facing = gx < 0 ? -1 : gx > 0 ? 1 : sub.facing;
      sub.tilt = Math.sin(p * Math.PI) * 0.05;
      sub.armExtend = 0;
    } else if (elapsed <= st.xLegDur + st.yLegDur) {
      if (!st.turned) {
        st.turned = true;
        if (gx !== 0 && gy !== 0) {
          AudioFX.playTurn();
          spawnWakeBubble(sub.px, sub.py, turbo);
        }
      }
      const p = st.yLegDur > 0 ? clamp((elapsed - st.xLegDur) / st.yLegDur, 0, 1) : 1;
      sub.x = gx;
      sub.y = gy * easeInOutCubic(p);
      sub.tilt = Math.sin(p * Math.PI) * (gy > 0 ? -0.18 : 0.18);
      // Extend manipulator arm as the DSV nears the target bivalve
      sub.armExtend = p > 0.65 ? (p - 0.65) / 0.35 : 0;
    } else {
      sub.x = gx;
      sub.y = gy;
      sub.tilt *= Math.pow(0.05, dt);
      sub.armExtend = Math.min(1, sub.armExtend + dt * 5);

      if (!st.collected) {
        st.collected = true;
        const targetShell = shells.find((s) => s.x === gx && s.y === gy);
        if (targetShell) targetShell.collected = true;
        sub.celebratingUntil = now + 450;
        spawnTreasureBurst(X(gx), Y(gy), st.rarity, st.reward, st.bonusLabel);
        AudioFX.playCollect(combo, st.rarity !== 'normal');
      }

      const targetShell = shells.find((s) => s.x === gx && s.y === gy);
      if (targetShell && targetShell.openAmount < 1) {
        targetShell.openAmount = Math.min(1, targetShell.openAmount + dt * 4.2);
      }
    }

    sub.px = X(sub.x);
    sub.py = Y(sub.y);
    const moveDist = Math.hypot(sub.px - prevPx, sub.py - prevPy);
    sub.speed = dt > 0 ? moveDist / dt : 0;

    if (sub.speed > 32 && Math.random() < (turbo ? 0.52 : 0.3)) {
      spawnWakeBubble(sub.px - sub.facing * 26, sub.py + 2, turbo);
    }

    if (elapsed >= st.xLegDur + st.yLegDur + st.holdDur) {
      travelState = null;
      sub.speed = 0;
      sub.tilt = 0;
      sub.armExtend = 0;
      onPearlSequenceComplete();
    }
  }

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function onPearlSequenceComplete() {
    if (!timed && found >= EXPEDITION_TOTAL) {
      finishRun();
      return;
    }
    if (!timed && found > 0 && found % EXPEDITION_PER_BIOME === 0) {
      const nextIdx = Math.min(BIOMES.length - 1, Math.floor(found / EXPEDITION_PER_BIOME));
      const nextBiome = BIOMES[nextIdx];
      const unlocked = newlyUnlockedUpgrades();
      const skinReward = SKINS.find((s) => s.unlockPearls === profile.totalPearls);
      AudioFX.playUnlock();
      openZoneClearedDialog(nextBiome, unlocked, skinReward);
      return;
    }
    nextTarget();
  }

  function applyBiomeTheme(idx, playTransition = false) {
    const prev = biomeIdx;
    biomeIdx = clamp(idx, 0, BIOMES.length - 1);
    const biome = BIOMES[biomeIdx];
    document.documentElement.style.setProperty('--bg-top', biome.bodyTop);
    document.documentElement.style.setProperty('--bg-deep', biome.bodyDeep);
    document.documentElement.style.setProperty('--accent', biome.accent);

    $('zone').textContent = biome.name;
    $('depth').textContent = `${biome.depth} • ${biome.pressure}`;
    $('hazardChip').textContent = biome.badge;
    $('hazardChip').classList.toggle('warn', biomeIdx >= 2);
    if (!timed) {
      $('stage').textContent = `Zone ${biomeIdx + 1} of ${BIOMES.length}`;
    }

    AudioFX.setBiome(biomeIdx);
    if (prev !== biomeIdx || cachedBiomeIdx !== biomeIdx || !fishList.length) {
      rebuildStaticCaches();
      populateBiomeWorld();
      if (playTransition) AudioFX.playBiomeDive();
    }
  }

  function jumpToBiome(idx, playTransition = false) {
    zoneBase = clamp(idx, 0, BIOMES.length - 1);
    zoneStartFound = found;
    applyBiomeTheme(zoneBase, playTransition);
    nextTarget();
  }

  function nextTarget() {
    const targetBiome = Math.min(BIOMES.length - 1, zoneBase + Math.floor((found - zoneStartFound) / EXPEDITION_PER_BIOME));
    applyBiomeTheme(targetBiome, found > 0 && targetBiome !== biomeIdx);

    const biome = BIOMES[biomeIdx];
    const diff = biome.difficulty;

    hintUsed = false;
    misses = 0;
    locked = false;
    travelState = null;
    aim = [0, 0];
    aimVisible = false;
    sub.x = 0;
    sub.y = 0;
    sub.px = X(0);
    sub.py = Y(0);
    sub.facing = 1;
    sub.tilt = 0;
    sub.armExtend = 0;
    sub.speed = 0;

    $('ping').disabled = false;
    updateAimReadout();

    const pool = [];
    for (let x = GRID_MIN_X; x <= GRID_MAX_X; x++) {
      for (let y = GRID_MIN_Y; y <= GRID_MAX_Y; y++) {
        if (x === 0 && y === 0) continue;
        if (x === 0 || y === 0) {
          if (diff.allowAxisTarget) pool.push([x, y]);
          continue;
        }
        if (!diff.allowNearAxis && (Math.abs(x) < 2 || Math.abs(y) < 2 || Math.abs(x) > 5)) continue;
        pool.push([x, y]);
      }
    }

    if (found % 4 === 0) {
      quadOrder = [0, 1, 2, 3];
      for (let i = 3; i > 0; i--) {
        const j = rand(i + 1);
        [quadOrder[i], quadOrder[j]] = [quadOrder[j], quadOrder[i]];
      }
      if (!timed && found === 0) {
        const idx0 = quadOrder.indexOf(0);
        [quadOrder[0], quadOrder[idx0]] = [quadOrder[idx0], quadOrder[0]];
      }
    }

    const quad = quadOrder[found % 4];
    const wantAxisTarget = diff.allowAxisTarget && found > 0 && (found % 4 === 3);

    let chosen = null;
    let guard = 0;
    do {
      guard++;
      if (wantAxisTarget) {
        const onX = Math.random() < 0.5;
        const val = (Math.random() < 0.5 ? 1 : -1) * (1 + rand(onX ? 5 : 4));
        chosen = onX ? [val, 0] : [0, val];
      } else {
        const nonAxis = pool.filter(([a, b]) => a !== 0 && b !== 0);
        const [a, b] = nonAxis[rand(nonAxis.length)];
        chosen = [Math.abs(a) * (quad & 1 ? -1 : 1), Math.abs(b) * (quad & 2 ? -1 : 1)];
      }
    } while (lastGoal && eq(chosen, lastGoal) && guard < 30);

    if (!timed && found === 0) chosen = [3, 2];

    goal = chosen;
    lastGoal = chosen;

    if (!timed && (found + 1) % EXPEDITION_PER_BIOME === 0) {
      goalRarity = 'gold';
    } else if (combo >= 4) {
      goalRarity = 'rainbow';
    } else if (combo >= 2 && Math.random() < 0.35) {
      goalRarity = 'gold';
    } else {
      goalRarity = 'normal';
    }

    const [gx, gy] = goal;
    const coordsList = [goal];
    const pushUnique = (pt) => {
      if (!pt) return;
      const [px, py] = pt;
      if (px < GRID_MIN_X || px > GRID_MAX_X || py < GRID_MIN_Y || py > GRID_MAX_Y) return;
      if (px === 0 && py === 0) return;
      if (!coordsList.some((q) => eq(q, pt))) coordsList.push(pt);
    };

    if (gx === 0 || gy === 0) {
      pushUnique([-gx, -gy]);
      pushUnique([gy, gx]);
      pushUnique([-gy, -gx]);
      if (gx === 0) {
        pushUnique([1, gy]);
        pushUnique([-1, gy]);
      } else {
        pushUnique([gx, 1]);
        pushUnique([gx, -1]);
      }
    } else {
      pushUnique([-gx, gy]);
      pushUnique([gx, -gy]);
      pushUnique([-gx, -gy]);
      if (diff.allowSwapTrap && Math.abs(gx) <= GRID_MAX_Y && Math.abs(gy) <= GRID_MAX_X) {
        pushUnique([gy, gx]);
        pushUnique([-gy, gx]);
      }
      if (diff.tightNeighbors > 0) {
        const neighbors = [
          [gx + 1, gy],
          [gx - 1, gy],
          [gx, gy + 1],
          [gx, gy - 1]
        ].sort(() => Math.random() - 0.5);
        for (let k = 0; k < Math.min(diff.tightNeighbors, neighbors.length); k++) {
          pushUnique(neighbors[k]);
        }
      }
    }

    let fillGuard = 0;
    while (coordsList.length < diff.shellCount && fillGuard < 100) {
      fillGuard++;
      pushUnique(pool[rand(pool.length)]);
    }

    coordsList.sort((a, b) => a[0] - b[0] || a[1] - b[1]);

    // All bivalves share round rarity so students always rely on coordinate plotting
    shells = coordsList.map(([sx, sy], idx) => ({
      x: sx,
      y: sy,
      rarity: goalRarity,
      openAmount: 0,
      collected: false,
      phase: idx * 0.9
    }));

    $('pair').innerHTML = `(<span class="x">${gx}</span>, <span class="y">${gy}</span>)`;

    if (found === 0 && !timed) {
      $('message').textContent = 'Start at the submersible (0, 0). Move across along X, then up or down along Y, and tap the bivalve.';
    } else if (gx === 0 || gy === 0) {
      $('message').textContent = `Axis waypoint! One coordinate is 0 — navigate to ${coordStr(goal)} carefully.`;
    } else if (goalRarity === 'gold') {
      $('message').textContent = `South Sea Gold colony in ${biome.shortName}! Plot ${coordStr(goal)} for a bonus.`;
    } else if (goalRarity === 'rainbow') {
      $('message').textContent = `Rare Tahitian Black Pearl reef! Plot ${coordStr(goal)} to log the specimen.`;
    } else {
      $('message').textContent = `Locate the next specimen in ${biome.shortName}. Plot X across, then Y up/down.`;
    }

    canvas.setAttribute('aria-label', `Target waypoint ${coordStr(goal)} in ${biome.name}. Arrow keys or touch drag to aim, Enter or release to dive.`);
    updateHUD();
  }

  function triggerSonar() {
    if (locked || dlg.open) return;
    const [gx, gy] = goal;
    hintUsed = true;
    hintStart = performance.now();
    $('ping').disabled = true;

    const xPart = gx === 0 ? 'stay at x = 0' : `go ${Math.abs(gx)} ${gx < 0 ? 'left' : 'right'}`;
    const yPart = gy === 0 ? 'stay at y = 0' : `go ${Math.abs(gy)} ${gy < 0 ? 'down' : 'up'}`;
    $('message').textContent = `Sonar lock: from (0, 0), ${xPart}, then ${yPart}. Tap that bivalve.`;
    AudioFX.playSonar(hasUpgrade('sonar'));
  }

  function attemptDive(pt) {
    if (dlg.open || locked || checkRushExpired()) return;
    AudioFX.unlock();

    const [px, py] = pt;
    const [gx, gy] = goal;

    if (!eq(pt, goal)) {
      combo = 0;
      misses++;
      sub.shake = 1;
      aim = [px, py];
      aimVisible = true;
      updateAimReadout();
      updateHUD();
      spawnMissRipple(X(px), Y(py));
      AudioFX.playMiss();

      const moveText = (diff, pos, neg) => `${Math.abs(diff)} ${diff > 0 ? pos : neg}`;
      if (px === gy && py === gx && px !== py) {
        $('message').textContent = `You chose ${coordStr(pt)} — X and Y were swapped! Move across to x = ${gx} first, then to y = ${gy}.`;
      } else if (px !== gx) {
        $('message').textContent = `You chose ${coordStr(pt)}. Move ${moveText(gx - px, 'right', 'left')} to reach x = ${gx}.`;
      } else {
        $('message').textContent = `X = ${gx} is right! Now move ${moveText(gy - py, 'up', 'down')} to reach y = ${gy}.`;
      }

      if (misses >= 2 && !hintUsed) triggerSonar();
      return;
    }

    locked = true;
    aimVisible = false;
    touchDrag.active = false;
    $('ping').disabled = true;

    const clean = misses === 0 && !hintUsed;
    const deepSonar = hasUpgrade('sonar');
    const magnet = hasUpgrade('magnet');

    if (clean) {
      combo++;
      perfect++;
      bestStreakRun = Math.max(bestStreakRun, combo);
    } else if (hintUsed && misses === 0 && deepSonar) {
      combo = Math.max(1, Math.floor(combo / 2));
    } else {
      combo = 0;
    }

    let baseReward = clean ? 100 : (hintUsed && deepSonar ? 80 : 60);
    let streakBonus = clean ? Math.min(5, Math.max(0, combo - 1)) * 20 : 0;
    if (magnet && streakBonus > 0) streakBonus = Math.round(streakBonus * 1.25);
    const rarityBonus = goalRarity === 'rainbow' ? 75 : goalRarity === 'gold' ? 50 : 0;
    const reward = baseReward + streakBonus + rarityBonus;

    found++;
    points += reward;
    profile.totalPearls++;
    if (timed) profile.bestRush = Math.max(profile.bestRush, points);
    else profile.bestExpedition = Math.max(profile.bestExpedition, points);
    saveProfile();
    updateHUD();

    const bonusLabel = goalRarity === 'rainbow'
      ? 'TAHITIAN BLACK PEARL'
      : goalRarity === 'gold'
        ? 'SOUTH SEA GOLD'
        : combo >= 3
          ? `${combo}× STREAK`
          : clean
            ? 'FIRST-TRY LOCK'
            : '';

    $('message').textContent = `Specimen recovered! +${reward} points.${bonusLabel ? ' • ' + bonusLabel : ''}`;

    const turbo = hasUpgrade('thrusters');
    const speedFactor = reducedMotion ? 0.1 : (turbo ? 0.68 : 1);
    const xSteps = Math.abs(gx);
    const ySteps = Math.abs(gy);
    const totalSteps = Math.max(1, xSteps + ySteps);
    const baseTravel = timed ? 430 : 540;
    const xLegDur = xSteps === 0 ? 0 : Math.round(baseTravel * (xSteps / totalSteps) * speedFactor);
    const yLegDur = ySteps === 0 ? 0 : Math.round(baseTravel * (ySteps / totalSteps) * speedFactor);
    const holdDur = reducedMotion ? 260 : (timed ? 340 : 480);

    AudioFX.playDiveStart(turbo);
    travelState = {
      start: performance.now(),
      xLegDur,
      yLegDur,
      holdDur,
      turned: xSteps === 0,
      collected: false,
      target: [gx, gy],
      rarity: goalRarity,
      reward,
      bonusLabel
    };
  }

  function checkRushExpired() {
    if (!activeTimer) return false;
    remainingMs = Math.max(0, timerUntil - performance.now());
    const wholeSec = Math.ceil(remainingMs / 1000);
    if (wholeSec !== lastRushWholeSec) {
      lastRushWholeSec = wholeSec;
      if (wholeSec <= 10 && wholeSec > 0) AudioFX.playTick(wholeSec <= 3);
    }
    if (remainingMs <= 0) {
      finishRun();
      return true;
    }
    return false;
  }

  function resetRun(isRush) {
    timed = !!isRush;
    zoneBase = 0;
    zoneStartFound = 0;
    found = 0;
    points = 0;
    combo = 0;
    bestStreakRun = 0;
    perfect = 0;
    remainingMs = 60000;
    lastRushWholeSec = 60;
    activeTimer = false;
    lastGoal = null;
    travelState = null;
    particles = [];
    rings = [];
    popups = [];

    $('dive').setAttribute('aria-pressed', String(!timed));
    $('rush').setAttribute('aria-pressed', String(timed));
    $('meter').max = timed ? 60 : EXPEDITION_TOTAL;

    applyBiomeTheme(0, false);
    nextTarget();

    if (timed) {
      openDialog(
        '60s Bathymetric Rush',
        'Survey all five ocean depth zones in 60 seconds! Every 3 specimens recovered descends into a deeper zone.',
        'Start 60s Rush',
        () => {
          AudioFX.unlock();
          activeTimer = true;
          timerUntil = performance.now() + remainingMs;
        },
        'Expedition',
        () => resetRun(false)
      );
    }
  }

  function finishRun() {
    activeTimer = false;
    locked = true;
    travelState = null;
    updateHUD();
    AudioFX.playUnlock();

    const pText = found === 1 ? '1 pearl' : `${found} pearls`;
    openDialog(
      timed ? 'Survey Complete!' : 'All Five Ocean Zones Mapped!',
      `${pText} recovered • ${points.toLocaleString()} pts • ${perfect} first-try locks • Best streak ${bestStreakRun}×. Total Vault: ${profile.totalPearls} pearls.`,
      'New Dive',
      () => resetRun(timed),
      timed ? 'Expedition' : 'Try 60s Rush',
      () => resetRun(!timed)
    );
  }

  // =========================================================================
  // HUD, HANGAR & SETTINGS MODALS
  // =========================================================================

  function updateHUD() {
    $('score').textContent = points.toLocaleString();
    $('streak').textContent = `${combo}×`;
    $('vault').textContent = profile.totalPearls.toLocaleString();
    $('count').textContent = timed ? `${Math.ceil(remainingMs / 1000)}s` : `${found}/${EXPEDITION_TOTAL}`;
    $('meter').value = timed ? remainingMs / 1000 : found;

    if (timed) {
      $('stage').textContent = `Rush • ${found} ${found === 1 ? 'pearl' : 'pearls'}`;
    } else {
      $('stage').textContent = `Zone ${biomeIdx + 1} of ${BIOMES.length}`;
    }

    const bestVal = timed ? profile.bestRush : profile.bestExpedition;
    $('best').textContent = `Best ${bestVal.toLocaleString()}`;

    const activeUps = UPGRADES.filter((u) => hasUpgrade(u.id));
    $('upgradeStrip').innerHTML = activeUps.length
      ? activeUps.map((u) => `<span class="up-pill">${u.name}</span>`).join('')
      : '<span class="tag">Collect 3 pearls to unlock Azimuth Thrusters</span>';

    $('hangarBadge').hidden = newlyUnlockedUpgrades().length === 0;
  }

  function updateAimReadout() {
    const el = $('aimCoord');
    if (el) el.textContent = coordStr(aim);
  }

  function openDialog(title, copy, okLabel, okAction, extraLabel = '', extraAction = null, bodyBuilder = null) {
    pausedAt = performance.now();
    if (activeTimer) remainingMs = Math.max(0, timerUntil - pausedAt);
    AudioFX.setPaused(true);

    $('title').textContent = title;
    $('copy').textContent = copy;
    const body = $('modalBody');
    body.innerHTML = '';
    if (bodyBuilder) bodyBuilder(body);

    $('ok').textContent = okLabel;
    $('extra').hidden = !extraLabel;
    $('extra').textContent = extraLabel || '';

    const wrap = (fn) => () => {
      AudioFX.playClick();
      dlg.close();
      AudioFX.setPaused(false);
      if (fn) fn();
    };
    $('ok').onclick = wrap(okAction);
    $('extra').onclick = wrap(extraAction);

    if (!dlg.open) dlg.showModal();
    $('ok').focus();
  }

  function resumeGame() {
    const now = performance.now();
    if (activeTimer) timerUntil = now + remainingMs;
    if (travelState) travelState.start += now - pausedAt;
  }

  function openZoneClearedDialog(nextBiome, unlockedUps, skinReward) {
    openDialog(
      `Zone ${biomeIdx + 1} Surveyed!`,
      `Descending to ${nextBiome.depth} (${nextBiome.pressure}) — entering ${nextBiome.name}. ${nextBiome.tagline}`,
      `Descend to ${nextBiome.shortName}`,
      () => nextTarget(),
      'DSV Hangar',
      () => openHangarModal(() => nextTarget()),
      (body) => {
        if (unlockedUps.length) {
          unlockedUps.forEach((u) => {
            if (!profile.seenUpgrades.includes(u.id)) profile.seenUpgrades.push(u.id);
          });
          saveProfile();
          updateHUD();
          const sec = document.createElement('div');
          sec.className = 'hangar-section';
          sec.innerHTML = `<h3>Submersible Upgrade Unlocked</h3><div class="upgrade-grid">${unlockedUps.map((u) => `
            <div class="upgrade-card unlocked">
              <div class="u-head"><span>${u.name}</span><span class="u-tag">${u.short}</span></div>
              <div class="u-desc">${u.description}</div>
            </div>`).join('')}</div>`;
          body.appendChild(sec);
        }
        if (skinReward) {
          const sec = document.createElement('div');
          sec.className = 'hangar-section';
          sec.innerHTML = '<h3>New Hull Livery Unlocked</h3><div class="skin-row"></div>';
          const row = sec.querySelector('.skin-row');
          for (const skin of SKINS.filter((s) => isSkinUnlocked(s.id))) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'skin-btn' + (profile.skin === skin.id ? ' active' : '');
            btn.innerHTML = `<span class="swatch" style="background:${skin.swatch}"></span>${skin.name}`;
            btn.onclick = () => {
              profile.skin = skin.id;
              saveProfile();
              AudioFX.playClick();
              row.querySelectorAll('.skin-btn').forEach((b) => b.classList.remove('active'));
              btn.classList.add('active');
            };
            row.appendChild(btn);
          }
          body.appendChild(sec);
        }
      }
    );
  }

  function openHangarModal(onCloseCallback = null) {
    UPGRADES.forEach((u) => {
      if (hasUpgrade(u.id) && !profile.seenUpgrades.includes(u.id)) profile.seenUpgrades.push(u.id);
    });
    saveProfile();
    updateHUD();

    openDialog(
      'Research Submersible Bay',
      `Specimen Vault: ${profile.totalPearls} lifetime pearls. Hardware installs automatically on your DSV as you log recoveries.`,
      onCloseCallback ? 'Continue Dive' : 'Return to Chart',
      () => {
        if (onCloseCallback) onCloseCallback();
        else resumeGame();
      },
      '',
      null,
      (body) => {
        const upSec = document.createElement('div');
        upSec.className = 'hangar-section';
        upSec.innerHTML = `<h3>Submersible Equipment</h3><div class="upgrade-grid">${UPGRADES.map((u) => {
          const ok = hasUpgrade(u.id);
          return `<div class="upgrade-card ${ok ? 'unlocked' : 'locked'}">
            <div class="u-head"><span>${u.name}</span><span class="u-tag">${ok ? 'INSTALLED' : u.unlockPearls + ' pearls'}</span></div>
            <div class="u-desc">${u.description}</div>
          </div>`;
        }).join('')}</div>`;
        body.appendChild(upSec);

        const skinSec = document.createElement('div');
        skinSec.className = 'hangar-section';
        skinSec.innerHTML = '<h3>Hull Liveries</h3><div class="skin-row"></div>';
        const row = skinSec.querySelector('.skin-row');
        for (const skin of SKINS) {
          const ok = isSkinUnlocked(skin.id);
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.disabled = !ok;
          btn.className = 'skin-btn' + (profile.skin === skin.id ? ' active' : '');
          btn.innerHTML = `<span class="swatch" style="background:${skin.swatch}"></span>${skin.name}${ok ? '' : ` (${skin.unlockPearls})`}`;
          btn.onclick = () => {
            profile.skin = skin.id;
            saveProfile();
            AudioFX.playClick();
            row.querySelectorAll('.skin-btn').forEach((b) => b.classList.remove('active'));
            btn.classList.add('active');
          };
          row.appendChild(btn);
        }
        body.appendChild(skinSec);
      }
    );
  }

  function openPauseOrHelp(isHelp = false) {
    if (dlg.open || checkRushExpired()) return;
    if (isHelp) {
      openDialog(
        'Navigation Briefing',
        'Your research submersible launches from origin (0, 0). Plot X first: positive moves east (right), negative moves west (left). Then plot Y: positive ascends (up), negative descends (down). Tap a bivalve, drag on touchscreens for the magnified crosshair, or use arrows + Enter.',
        'Roger That',
        resumeGame,
        'Restart Dive',
        () => resetRun(timed)
      );
      return;
    }

    openDialog(
      'Dive Paused',
      `${found} ${found === 1 ? 'pearl' : 'pearls'} • ${points.toLocaleString()} pts • ${BIOMES[biomeIdx].name} (${BIOMES[biomeIdx].depth}).`,
      'Resume',
      resumeGame,
      'Restart',
      () => resetRun(timed),
      (body) => {
        const qSec = document.createElement('div');
        qSec.className = 'hangar-section';
        qSec.innerHTML = '<h3>Graphics & Chromebook Performance</h3><div class="quality-row"></div>';
        const qRow = qSec.querySelector('.quality-row');
        [
          { id: 'auto', label: 'Auto (Smart)' },
          { id: 'high', label: 'High Visuals' },
          { id: 'eco', label: 'Chromebook Eco' }
        ].forEach((opt) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.textContent = opt.label;
          btn.setAttribute('aria-pressed', String(profile.quality === opt.id));
          btn.onclick = () => {
            profile.quality = opt.id;
            perfTier = opt.id === 'eco' ? 'eco' : opt.id === 'high' ? 'high' : (isLikelyChromebook ? 'balanced' : 'high');
            saveProfile();
            syncCanvasResolution(true);
            AudioFX.playClick();
            qRow.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
          };
          qRow.appendChild(btn);
        });
        body.appendChild(qSec);

        const bSec = document.createElement('div');
        bSec.className = 'hangar-section';
        bSec.innerHTML = '<h3>Explore Ocean Depth Zone</h3><div class="biome-row"></div>';
        const bRow = bSec.querySelector('.biome-row');
        BIOMES.forEach((b, idx) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'biome-pill' + (idx === biomeIdx ? ' active' : '');
          btn.textContent = b.shortName;
          btn.onclick = () => {
            AudioFX.playClick();
            jumpToBiome(idx, true);
            bRow.querySelectorAll('.biome-pill').forEach((x) => x.classList.remove('active'));
            btn.classList.add('active');
          };
          bRow.appendChild(btn);
        });
        body.appendChild(bSec);
      }
    );
  }

  // =========================================================================
  // INPUT HANDLING: MOUSE, IPHONE TOUCH LOUPE, TOUCH D-PAD, KEYBOARD
  // =========================================================================

  function clientToLogical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      lx: ((clientX - rect.left) / rect.width) * LOGICAL_W,
      ly: ((clientY - rect.top) / rect.height) * LOGICAL_H
    };
  }

  function logicalToGrid(lx, ly, snapToShell = false) {
    if (snapToShell) {
      let bestShell = null;
      let bestDist = 36;
      for (const sh of shells) {
        if (sh.collected) continue;
        const d = Math.hypot(lx - X(sh.x), ly - Y(sh.y));
        if (d < bestDist) {
          bestDist = d;
          bestShell = sh;
        }
      }
      if (bestShell) return [bestShell.x, bestShell.y];
    }
    const gx = Math.round((lx - CENTER_X) / STEP);
    const gy = Math.round((CENTER_Y - ly) / STEP);
    if (gx < GRID_MIN_X || gx > GRID_MAX_X || gy < GRID_MIN_Y || gy > GRID_MAX_Y) return null;
    return [gx, gy];
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (dlg.open || locked) return;
    AudioFX.unlock();
    canvas.focus({ preventScroll: true });

    const { lx, ly } = clientToLogical(e.clientX, e.clientY);

    if (e.pointerType === 'touch') {
      e.preventDefault();
      canvas.setPointerCapture?.(e.pointerId);
      const coord = logicalToGrid(lx, ly, true);
      touchDrag = {
        active: true,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        curX: e.clientX,
        curY: e.clientY,
        moved: false,
        coord
      };
      if (coord) {
        aim = coord;
        updateAimReadout();
      }
      return;
    }

    const coord = logicalToGrid(lx, ly, true);
    if (coord) attemptDive(coord);
  });

  canvas.addEventListener('pointermove', (e) => {
    const { lx, ly } = clientToLogical(e.clientX, e.clientY);

    if (touchDrag.active && e.pointerId === touchDrag.pointerId) {
      e.preventDefault();
      touchDrag.curX = e.clientX;
      touchDrag.curY = e.clientY;
      if (Math.hypot(e.clientX - touchDrag.startX, e.clientY - touchDrag.startY) > 10) {
        touchDrag.moved = true;
      }
      const nextCoord = logicalToGrid(lx, ly, false);
      if (nextCoord && (!touchDrag.coord || !eq(nextCoord, touchDrag.coord))) {
        AudioFX.playMove();
      }
      touchDrag.coord = nextCoord;
      if (nextCoord) {
        aim = nextCoord;
        updateAimReadout();
      }
      return;
    }

    if (e.pointerType !== 'touch') hoverCoord = logicalToGrid(lx, ly, true);
  });

  function endTouchDrag(e, cancelled = false) {
    if (!touchDrag.active || (e && e.pointerId !== touchDrag.pointerId)) return;
    const chosen = touchDrag.coord;
    touchDrag.active = false;
    touchDrag.pointerId = null;
    if (!cancelled && chosen) attemptDive(chosen);
  }

  canvas.addEventListener('pointerup', (e) => endTouchDrag(e, false));
  canvas.addEventListener('pointercancel', (e) => endTouchDrag(e, true));
  canvas.addEventListener('pointerleave', () => { hoverCoord = null; });

  function stepAim(dx, dy) {
    if (dlg.open || locked) return;
    AudioFX.unlock();
    aim = [
      clamp(aim[0] + dx, GRID_MIN_X, GRID_MAX_X),
      clamp(aim[1] + dy, GRID_MIN_Y, GRID_MAX_Y)
    ];
    aimVisible = true;
    updateAimReadout();
    AudioFX.playMove();
    canvas.setAttribute('aria-label', `Target ${coordStr(goal)}. Cursor ${coordStr(aim)}.`);
  }

  document.querySelectorAll('.dpad-btn').forEach((btn) => {
    const [dx, dy] = btn.dataset.dir.split(',').map(Number);
    let holdTimer = null;
    const startStep = (e) => {
      e.preventDefault();
      stepAim(dx, dy);
      clearInterval(holdTimer);
      holdTimer = setInterval(() => stepAim(dx, dy), 160);
    };
    const stopStep = () => clearInterval(holdTimer);
    btn.addEventListener('pointerdown', startStep);
    btn.addEventListener('pointerup', stopStep);
    btn.addEventListener('pointerleave', stopStep);
    btn.addEventListener('pointercancel', stopStep);
  });

  $('touchDive').addEventListener('click', () => {
    AudioFX.unlock();
    attemptDive(aim);
  });

  $('padToggle').addEventListener('click', () => {
    AudioFX.unlock();
    AudioFX.playClick();
    const pad = $('touchPad');
    const shown = pad.classList.toggle('visible');
    $('padToggle').setAttribute('aria-pressed', String(shown));
    if (shown) {
      aimVisible = true;
      updateAimReadout();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (dlg.open || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') {
      openPauseOrHelp(false);
      return;
    }
    if (e.key === 'h' || e.key === 'H') {
      e.preventDefault();
      triggerSonar();
      return;
    }
    if (locked) return;
    const dirs = {
      ArrowUp: [0, 1],
      ArrowDown: [0, -1],
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0]
    }[e.key];
    if (dirs) {
      e.preventDefault();
      canvas.focus({ preventScroll: true });
      stepAim(dirs[0], dirs[1]);
    }
    if ((e.key === 'Enter' || e.key === ' ') && document.activeElement === canvas) {
      e.preventDefault();
      if (!e.repeat) attemptDive(aim);
    }
  });

  $('audio').addEventListener('click', () => {
    const on = AudioFX.setSfx(!AudioFX.sfxEnabled);
    $('audio').setAttribute('aria-pressed', String(on));
    $('wave').setAttribute('d', on ? 'M17 8q4 4 0 8m3-11q6 7 0 14' : 'M17 10l5 5m0-5-5 5');
    if (on) AudioFX.playClick();
  });

  $('music').addEventListener('click', () => {
    const on = AudioFX.setMusic(!AudioFX.musicEnabled);
    $('music').setAttribute('aria-pressed', String(on));
    $('musicSlash').setAttribute('visibility', on ? 'hidden' : 'visible');
  });

  $('hangarBtn').addEventListener('click', () => openHangarModal());
  $('openHangar').addEventListener('click', () => openHangarModal());
  $('ping').addEventListener('click', triggerSonar);
  $('help').addEventListener('click', () => openPauseOrHelp(true));
  $('pause').addEventListener('click', () => openPauseOrHelp(false));

  function switchMode(isRush) {
    if (dlg.open || isRush === timed || checkRushExpired()) return;
    if (found === 0 && !activeTimer && misses === 0) {
      resetRun(isRush);
      return;
    }
    openDialog(
      'Switch Survey Mode?',
      'This ends the current dive. Your Specimen Vault, DSV equipment, and best score stay saved.',
      'Switch Modes',
      () => resetRun(isRush),
      'Keep Diving',
      resumeGame
    );
  }

  $('dive').addEventListener('click', () => switchMode(false));
  $('rush').addEventListener('click', () => switchMode(true));

  dlg.addEventListener('cancel', (e) => e.preventDefault());

  document.addEventListener('visibilitychange', () => {
    isTabHidden = document.hidden;
    AudioFX.setPaused(isTabHidden || dlg.open);
    if (isTabHidden) {
      cancelAnimationFrame(rafId);
      if (activeTimer && !dlg.open) openPauseOrHelp(false);
    } else {
      lastFrameTime = performance.now();
      rafId = requestAnimationFrame(frame);
    }
  });

  window.addEventListener('resize', () => syncCanvasResolution(false));

  // =========================================================================
  // MAIN 60FPS ANIMATION LOOP & ADAPTIVE CHROMEBOOK PERFORMANCE GOVERNOR
  // =========================================================================

  function frame(now) {
    if (isTabHidden) return;
    rafId = requestAnimationFrame(frame);

    const rawDt = now - lastFrameTime;
    lastFrameTime = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt / 1000));
    worldTime += dt;

    if (rawDt > 0 && rawDt < 250) {
      fpsSamples.push(rawDt);
      if (fpsSamples.length > 45) fpsSamples.shift();
      if (now - lastFpsChipUpdate > 650 && fpsSamples.length >= 12) {
        lastFpsChipUpdate = now;
        const avgMs = fpsSamples.reduce((a, b) => a + b, 0) / fpsSamples.length;
        displayFps = Math.min(60, Math.round(1000 / avgMs));
        if (profile.quality === 'auto') {
          if (avgMs > 25 && perfTier !== 'eco') {
            perfTier = 'eco';
            syncCanvasResolution(false);
          } else if (avgMs < 18.5 && perfTier === 'eco' && !isLikelyChromebook) {
            perfTier = 'balanced';
            syncCanvasResolution(false);
          }
        }
        const tierTag = profile.quality === 'eco' || perfTier === 'eco' ? ' • ECO' : '';
        $('perfChip').textContent = `${displayFps} FPS${tierTag}`;
      }
    }

    if (activeTimer && !dlg.open && !checkRushExpired()) {
      $('count').textContent = `${Math.ceil(remainingMs / 1000)}s`;
      $('meter').value = remainingMs / 1000;
    }

    if (sub.shake > 0) sub.shake = Math.max(0, sub.shake - dt * 3.8);

    sub.propAngle += dt * (travelState ? (hasUpgrade('thrusters') ? 28 : 20) : 7);
    if (!travelState && !reducedMotion && Math.random() < 0.035) {
      spawnWakeBubble(sub.px - sub.facing * 26, sub.py + 2, false);
    }

    updateTravel(now, dt);

    const biome = BIOMES[biomeIdx];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(bgCache, 0, 0);

    ctx.setTransform(renderScale, 0, 0, renderScale, 0, 0);
    renderUnderwaterAtmosphere(worldTime, biome);
    renderKelp(worldTime);
    updateAndRenderWildlife(dt, worldTime);
    updateAndRenderMarineSnow(dt, worldTime, biome);
    renderAbyssLighting(biome);

    // Crisp bathymetric coordinate chart above atmospheric vignette
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(gridCache, 0, 0);
    ctx.setTransform(renderScale, 0, 0, renderScale, 0, 0);

    renderSonarHint(worldTime);
    renderDiveTrail();
    renderShells(worldTime, biome);
    renderSubmersible(worldTime);
    renderReticleAndTouchLoupe(worldTime);
    updateAndRenderEffects(dt);
  }

  // QA diagnostic interface
  window.__PEARL_PATROL_DEBUG__ = {
    getState: () => ({
      timed,
      biomeIdx,
      biomeName: BIOMES[biomeIdx].name,
      found,
      points,
      combo,
      goal: [...goal],
      shells: shells.map((s) => [s.x, s.y]),
      aim: [...aim],
      totalPearls: profile.totalPearls,
      unlockedUpgrades: UPGRADES.filter((u) => hasUpgrade(u.id)).map((u) => u.id),
      skin: profile.skin,
      perfTier,
      quality: profile.quality,
      fps: displayFps,
      sfxEnabled: AudioFX.sfxEnabled,
      musicEnabled: AudioFX.musicEnabled
    }),
    setBiomeForPreview: (idx) => jumpToBiome(idx, false),
    grantPearlsForPreview: (n) => {
      profile.totalPearls = Math.max(profile.totalPearls, n);
      saveProfile();
      updateHUD();
    }
  };

  syncCanvasResolution(true);
  applyBiomeTheme(0, false);
  resetRun(false);
  lastFrameTime = performance.now();
  rafId = requestAnimationFrame(frame);
})();
