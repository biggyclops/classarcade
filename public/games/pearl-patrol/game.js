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

  // Persistent profile: upgrades, skins, lifetime pearls, best scores, quality setting
  const STORAGE_KEY = 'pearlPatrol.v2.profile';
  const defaultProfile = () => ({
    totalPearls: 0,
    skin: 'gold',
    quality: 'auto', // 'auto' | 'high' | 'eco'
    bestExpedition: 0,
    bestRush: 0,
    seenUpgrades: []
  });

  function loadProfile() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      // Migrate legacy v1 best scores if present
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

  // Upgrade helpers
  function hasUpgrade(id) {
    const up = UPGRADES.find((u) => u.id === id);
    return up ? profile.totalPearls >= up.unlockPearls : false;
  }

  function isSkinUnlocked(skinId) {
    const skin = SKINS.find((s) => s.id === skinId);
    return skin ? profile.totalPearls >= skin.unlockPearls : false;
  }

  function getActiveSkin() {
    const found = SKINS.find((s) => s.id === profile.skin && isSkinUnlocked(s.id));
    return found || SKINS[0];
  }

  function newlyUnlockedUpgrades() {
    return UPGRADES.filter((u) => profile.totalPearls >= u.unlockPearls && !profile.seenUpgrades.includes(u.id));
  }

  // Offscreen static caches (key Chromebook optimization)
  const bgCache = document.createElement('canvas');
  const gridCache = document.createElement('canvas');
  let renderScale = 1;
  let cachedBiomeIdx = -1;
  let cachedScale = -1;

  // Performance governor state
  let perfTier = isLikelyChromebook ? 'balanced' : 'high'; // 'high' | 'balanced' | 'eco'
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
  let goalRarity = 'normal'; // 'normal' | 'gold' | 'rainbow'
  let shells = []; // [{x, y, rarity, openAmount, collected, phase}]
  let aim = [0, 0];
  let aimVisible = false;
  let hoverCoord = null;

  // Touch drag precision loupe state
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

  // Submarine state
  const sub = {
    x: 0,
    y: 0,
    px: X(0),
    py: Y(0),
    facing: 1,
    tilt: 0,
    propAngle: 0,
    speed: 0,
    shake: 0,
    glanceX: null,
    glanceY: null,
    glanceUntil: 0,
    celebratingUntil: 0
  };

  // Dive travel state
  let travelState = null; // { start, xLegDur, yLegDur, holdDur, turned, collected, target }

  // World dynamic entities
  let fishList = [];
  let jellies = [];
  let specialCritter = null;
  let kelpStalks = [];
  let bubbles = [];
  let motes = [];
  let particles = [];
  let rings = [];
  let popups = [];

  let rafId = 0;
  let worldTime = 0;
  let isTabHidden = false;

  // =========================================================================
  // STATIC CACHE RENDERERS (BIOME BACKDROP + CRISP COORDINATE GRID)
  // =========================================================================

  function rebuildStaticCaches() {
    if (cachedBiomeIdx === biomeIdx && cachedScale === renderScale) return;
    cachedBiomeIdx = biomeIdx;
    cachedScale = renderScale;
    renderBiomeBackdropCache(BIOMES[biomeIdx]);
    renderCoordinateGridCache();
  }

  function renderBiomeBackdropCache(biome) {
    const c = bgCache.getContext('2d');
    c.save();
    c.setTransform(renderScale, 0, 0, renderScale, 0, 0);

    // 1. Multi-stop ocean depth gradient
    const grad = c.createLinearGradient(0, 0, 0, LOGICAL_H);
    grad.addColorStop(0, biome.oceanStops[0]);
    grad.addColorStop(0.28, biome.oceanStops[1]);
    grad.addColorStop(0.68, biome.oceanStops[2]);
    grad.addColorStop(1, biome.oceanStops[3]);
    c.fillStyle = grad;
    c.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Subtle upper water glow
    const topGlow = c.createRadialGradient(LOGICAL_W * 0.45, -30, 20, LOGICAL_W * 0.45, 70, 460);
    topGlow.addColorStop(0, biome.surfaceColor);
    topGlow.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = topGlow;
    c.fillRect(0, 0, LOGICAL_W, 340);

    // 2. Distant silhouettes unique to each biome
    c.fillStyle = biome.farHill;
    c.globalAlpha = 0.62;
    c.beginPath();
    if (biome.id === 'shallows') {
      c.moveTo(0, 430);
      c.lineTo(75, 360);
      c.lineTo(145, 425);
      c.lineTo(230, 385);
      c.lineTo(315, 465);
      c.lineTo(445, 480);
      c.lineTo(590, 395);
      c.lineTo(680, 435);
      c.lineTo(800, 355);
      c.lineTo(800, 560);
      c.lineTo(0, 560);
    } else if (biome.id === 'kelp') {
      c.moveTo(0, 330);
      c.lineTo(110, 355);
      c.lineTo(175, 455);
      c.lineTo(340, 490);
      c.lineTo(560, 470);
      c.lineTo(655, 370);
      c.lineTo(800, 320);
      c.lineTo(800, 560);
      c.lineTo(0, 560);
    } else if (biome.id === 'crystals') {
      // Cavern ceiling stalactites
      c.moveTo(0, 0);
      c.lineTo(0, 120);
      c.lineTo(65, 42);
      c.lineTo(125, 86);
      c.lineTo(210, 28);
      c.lineTo(330, 54);
      c.lineTo(485, 22);
      c.lineTo(615, 72);
      c.lineTo(710, 38);
      c.lineTo(800, 118);
      c.lineTo(800, 0);
      c.closePath();
      c.fill();
      c.beginPath();
      c.moveTo(0, 405);
      c.lineTo(95, 345);
      c.lineTo(185, 455);
      c.lineTo(350, 495);
      c.lineTo(530, 468);
      c.lineTo(670, 365);
      c.lineTo(800, 415);
      c.lineTo(800, 560);
      c.lineTo(0, 560);
    } else if (biome.id === 'ruins') {
      // Distant sunken citadel silhouette
      c.moveTo(0, 445);
      c.lineTo(90, 420);
      c.lineTo(160, 460);
      c.lineTo(420, 485);
      c.lineTo(640, 435);
      c.lineTo(800, 405);
      c.lineTo(800, 560);
      c.lineTo(0, 560);
      c.closePath();
      c.fill();
      // Broken Doric columns & arch in background
      c.fillStyle = biome.midHill;
      c.globalAlpha = 0.65;
      drawRuinColumn(c, 74, 510, 28, 175, true);
      drawRuinColumn(c, 124, 515, 24, 130, false);
      drawRuinColumn(c, 675, 512, 26, 165, true);
      drawRuinColumn(c, 732, 505, 28, 195, false);
      // Distant broken arch lintel
      c.fillRect(62, 332, 82, 16);
      c.fillRect(664, 346, 86, 15);
      c.beginPath();
    } else {
      // Abyssal trench jagged walls
      c.moveTo(0, 290);
      c.lineTo(80, 380);
      c.lineTo(145, 465);
      c.lineTo(290, 512);
      c.lineTo(500, 518);
      c.lineTo(655, 458);
      c.lineTo(725, 360);
      c.lineTo(800, 275);
      c.lineTo(800, 560);
      c.lineTo(0, 560);
    }
    c.closePath();
    c.fill();

    // 3. Midground features (crystals / volcanic chimneys / coral ridges)
    c.globalAlpha = 1;
    if (biome.id === 'crystals') {
      drawCrystalCluster(c, 62, 515, '#5cf0ff', 1.05);
      drawCrystalCluster(c, 738, 520, '#a68cff', 1.1);
      drawCrystalCluster(c, 160, 540, '#62ffd4', 0.65);
      drawCrystalCluster(c, 625, 542, '#ff80d5', 0.72);
    } else if (biome.id === 'abyss') {
      // Hydrothermal chimneys with glowing magma rim
      drawThermalVent(c, 118, 548, 34, 62);
      drawThermalVent(c, 682, 548, 38, 70);
      drawThermalVent(c, 268, 554, 24, 40);
    }

    // 4. Foreground seafloor contour
    c.fillStyle = biome.floorColor;
    c.beginPath();
    c.moveTo(0, 492);
    c.quadraticCurveTo(85, 502, 130, 534);
    c.quadraticCurveTo(210, 526, 280, 548);
    c.quadraticCurveTo(395, 530, 495, 549);
    c.quadraticCurveTo(610, 522, 685, 536);
    c.quadraticCurveTo(750, 504, 800, 488);
    c.lineTo(800, 560);
    c.lineTo(0, 560);
    c.closePath();
    c.fill();

    // Rim highlight on seafloor
    c.strokeStyle = biome.floorHighlight;
    c.lineWidth = 2.5;
    c.beginPath();
    c.moveTo(0, 493);
    c.quadraticCurveTo(85, 503, 130, 535);
    c.quadraticCurveTo(210, 527, 280, 549);
    c.quadraticCurveTo(395, 531, 495, 550);
    c.quadraticCurveTo(610, 523, 685, 537);
    c.quadraticCurveTo(750, 505, 800, 489);
    c.stroke();

    // Static coral accents along outer bottom corners (keeps center grid clean)
    drawCoralFan(c, 28, 534, 0.95, biome.coralColors[0]);
    drawCoralFan(c, 766, 538, 0.92, biome.coralColors[1]);
    drawCoralFan(c, 146, 558, 0.52, biome.coralColors[2]);
    drawCoralFan(c, 622, 556, 0.54, biome.coralColors[3]);

    c.restore();
  }

  function drawRuinColumn(c, x, baseY, w, h, brokenTop) {
    c.fillRect(x - w / 2, baseY - h, w, h);
    // Fluted lines
    c.fillStyle = 'rgba(180,230,245,0.12)';
    c.fillRect(x - w * 0.25, baseY - h + 8, 3, h - 16);
    c.fillRect(x + w * 0.1, baseY - h + 8, 3, h - 16);
    c.fillStyle = BIOMES[biomeIdx].midHill;
    // Pedestal base
    c.fillRect(x - w * 0.72, baseY - 14, w * 1.44, 14);
    if (!brokenTop) {
      c.fillRect(x - w * 0.7, baseY - h - 10, w * 1.4, 10);
    }
  }

  function drawCrystalCluster(c, x, y, color, s) {
    c.save();
    c.translate(x, y);
    c.scale(s, s);
    // Soft glow behind crystal
    const glow = c.createRadialGradient(0, -34, 6, 0, -34, 68);
    glow.addColorStop(0, color + '55');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = glow;
    c.beginPath();
    c.arc(0, -34, 68, 0, Math.PI * 2);
    c.fill();

    const shards = [
      { dx: -16, h: 48, w: 12, ang: -0.26 },
      { dx: 0, h: 74, w: 15, ang: 0.04 },
      { dx: 18, h: 52, w: 11, ang: 0.3 }
    ];
    for (const sh of shards) {
      c.save();
      c.translate(sh.dx, 0);
      c.rotate(sh.ang);
      const g = c.createLinearGradient(0, -sh.h, 0, 0);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.28, color);
      g.addColorStop(1, '#09234a');
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(-sh.w / 2, 0);
      c.lineTo(-sh.w * 0.35, -sh.h * 0.78);
      c.lineTo(0, -sh.h);
      c.lineTo(sh.w * 0.42, -sh.h * 0.74);
      c.lineTo(sh.w / 2, 0);
      c.closePath();
      c.fill();
      c.restore();
    }
    c.restore();
  }

  function drawThermalVent(c, x, y, w, h) {
    const glow = c.createRadialGradient(x, y - h, 4, x, y - h, 56);
    glow.addColorStop(0, 'rgba(255, 132, 54, 0.52)');
    glow.addColorStop(0.5, 'rgba(255, 86, 36, 0.16)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = glow;
    c.beginPath();
    c.arc(x, y - h, 56, 0, Math.PI * 2);
    c.fill();

    c.fillStyle = '#0e1829';
    c.beginPath();
    c.moveTo(x - w * 0.75, y);
    c.lineTo(x - w * 0.34, y - h);
    c.lineTo(x + w * 0.34, y - h);
    c.lineTo(x + w * 0.75, y);
    c.closePath();
    c.fill();

    c.fillStyle = '#ff8a42';
    c.beginPath();
    c.ellipse(x, y - h + 2, w * 0.28, 4, 0, 0, Math.PI * 2);
    c.fill();
  }

  function drawCoralFan(c, x, y, scale, color) {
    c.save();
    c.translate(x, y);
    c.scale(scale, scale);
    c.strokeStyle = color;
    c.lineCap = 'round';
    c.lineWidth = 8.5;
    c.beginPath();
    c.moveTo(0, 0);
    c.bezierCurveTo(-11, -38, 15, -42, 0, -86);
    c.moveTo(-4, -22);
    c.quadraticCurveTo(-28, -28, -21, -52);
    c.moveTo(3, -40);
    c.quadraticCurveTo(30, -50, 19, -70);
    c.moveTo(4, -56);
    c.quadraticCurveTo(-16, -64, -12, -78);
    c.stroke();
    c.lineWidth = 5;
    c.beginPath();
    c.moveTo(0, -10);
    c.quadraticCurveTo(26, -18, 24, -39);
    c.moveTo(-21, -38);
    c.lineTo(-34, -50);
    c.stroke();
    c.restore();
  }

  function renderCoordinateGridCache() {
    const c = gridCache.getContext('2d');
    c.save();
    c.setTransform(renderScale, 0, 0, renderScale, 0, 0);
    c.clearRect(0, 0, LOGICAL_W, LOGICAL_H);

    // Subtle grid lines
    c.strokeStyle = 'rgba(168, 236, 255, 0.26)';
    c.lineWidth = 1.35;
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

    // Subtle lattice intersection dots
    c.fillStyle = 'rgba(205, 246, 255, 0.26)';
    for (let i = GRID_MIN_X; i <= GRID_MAX_X; i++) {
      for (let j = GRID_MIN_Y; j <= GRID_MAX_Y; j++) {
        if (i === 0 || j === 0) continue;
        c.beginPath();
        c.arc(X(i), Y(j), 1.6, 0, Math.PI * 2);
        c.fill();
      }
    }

    // X-axis (gold)
    c.strokeStyle = '#ffdc78';
    c.lineWidth = 3;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(28, CENTER_Y);
    c.lineTo(772, CENTER_Y);
    c.moveTo(762, CENTER_Y - 6);
    c.lineTo(772, CENTER_Y);
    c.lineTo(762, CENTER_Y + 6);
    c.stroke();

    // Y-axis (aqua)
    c.strokeStyle = '#61fae1';
    c.beginPath();
    c.moveTo(CENTER_X, 542);
    c.lineTo(CENTER_X, 18);
    c.moveTo(CENTER_X - 6, 28);
    c.lineTo(CENTER_X, 18);
    c.lineTo(CENTER_X + 6, 28);
    c.stroke();

    // Crisp integer axis labels with thick dark stroke for WCAG readability
    c.font = '700 19px DM, system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    c.lineJoin = 'round';
    c.lineWidth = 4.5;
    c.strokeStyle = '#04243d';

    const drawTick = (tx, ty, text, fill) => {
      c.strokeText(text, tx, ty);
      c.fillStyle = fill;
      c.fillText(text, tx, ty);
    };

    for (let i = GRID_MIN_X; i <= GRID_MAX_X; i++) {
      if (i !== 0) drawTick(X(i), CENTER_Y + 24, String(i), '#ffe993');
    }
    for (let j = GRID_MIN_Y; j <= GRID_MAX_Y; j++) {
      if (j !== 0) drawTick(CENTER_X - 20, Y(j) + 7, String(j), '#90ffeb');
    }

    c.font = '700 20px DM, system-ui, sans-serif';
    drawTick(784, CENTER_Y + 7, 'x', '#ffda67');
    drawTick(CENTER_X + 20, 24, 'y', '#61fae1');
    drawTick(CENTER_X - 18, CENTER_Y + 24, '0', '#ffffff');

    c.restore();
  }

  // =========================================================================
  // WILDLIFE, KELP & AMBIENT OCEAN SPAWNING
  // =========================================================================

  function populateBiomeWorld() {
    const biome = BIOMES[biomeIdx];
    const w = biome.wildlife;

    // Animated swaying kelp stalks along left & right borders
    kelpStalks = [
      { x: 18, baseY: 552, h: 170, w: 18, color: biome.kelpColors[0], phase: 0.2 },
      { x: 48, baseY: 558, h: 122, w: 14, color: biome.kelpColors[1], phase: 1.4 },
      { x: 96, baseY: 564, h: 86, w: 12, color: biome.kelpColors[2], phase: 2.5 },
      { x: 782, baseY: 550, h: 165, w: 17, color: biome.kelpColors[0], phase: 0.9 },
      { x: 748, baseY: 556, h: 118, w: 14, color: biome.kelpColors[1], phase: 2.1 },
      { x: 694, baseY: 562, h: 84, w: 12, color: biome.kelpColors[2], phase: 3.6 }
    ];
    if (biome.id === 'kelp') {
      kelpStalks.push(
        { x: 142, baseY: 562, h: 215, w: 15, color: biome.kelpColors[1], phase: 0.6 },
        { x: 652, baseY: 560, h: 205, w: 15, color: biome.kelpColors[0], phase: 2.8 }
      );
    }

    // Fish schools
    fishList = [];
    for (let i = 0; i < w.fishCount; i++) {
      const dir = i % 2 === 0 ? 1 : -1;
      const band = i % 3;
      const baseY = band === 0 ? randRange(75, 195) : band === 1 ? randRange(215, 345) : randRange(365, 470);
      fishList.push({
        x: randRange(40, LOGICAL_W - 40),
        y: baseY,
        baseY,
        dir,
        speed: randRange(18, 38) * (biome.id === 'abyss' ? 0.72 : 1),
        size: randRange(0.55, 1.05),
        phase: randRange(0, Math.PI * 2),
        color: i % 3 === 0 ? w.fishSecondary : w.fishColor,
        accent: w.fishAccent,
        glow: biome.id === 'crystals' || biome.id === 'abyss',
        vxBoost: 0,
        vyBoost: 0
      });
    }

    // Bioluminescent jellyfish
    jellies = [];
    for (let i = 0; i < w.jellies; i++) {
      jellies.push({
        x: randRange(90, LOGICAL_W - 90),
        y: randRange(110, 430),
        size: randRange(13, 21),
        phase: randRange(0, Math.PI * 2),
        driftX: randRange(-9, 9),
        hue: i % 2 === 0 ? '#68f2ff' : '#d58cff'
      });
    }

    // Signature biome marine creature (Sea Turtle / Manta Ray / Anglerfish)
    if (w.special === 'turtle' || w.special === 'manta' || w.special === 'angler') {
      specialCritter = {
        type: w.special,
        x: w.special === 'angler' ? 680 : 120,
        y: w.special === 'angler' ? 415 : 150,
        dir: w.special === 'angler' ? -1 : 1,
        speed: w.special === 'manta' ? 28 : w.special === 'turtle' ? 22 : 16,
        phase: 0
      };
    } else {
      specialCritter = null;
    }

    // Ambient bubbles
    if (!bubbles.length) {
      for (let i = 0; i < 28; i++) {
        bubbles.push({
          x: randRange(20, LOGICAL_W - 20),
          y: randRange(20, LOGICAL_H),
          r: randRange(1.8, 5.5),
          vy: randRange(18, 44),
          wobble: randRange(0, Math.PI * 2)
        });
      }
    }

    // Floating marine snow / bioluminescent plankton motes
    motes = [];
    for (let i = 0; i < 26; i++) {
      motes.push({
        x: randRange(0, LOGICAL_W),
        y: randRange(20, LOGICAL_H - 30),
        r: randRange(1, 2.4),
        vx: randRange(-8, 12),
        vy: randRange(-5, 5),
        phase: randRange(0, Math.PI * 2)
      });
    }
  }

  // =========================================================================
  // DYNAMIC RENDERERS (LIGHTING, WILDLIFE, SHELLS, SUBMARINE, FX, LOUPE)
  // =========================================================================

  function renderLightShaftsAndCaustics(t, biome) {
    const eco = perfTier === 'eco' || profile.quality === 'eco' || reducedMotion;

    // 1. Animated volumetric god-rays
    ctx.save();
    const rayCount = eco ? 3 : 5;
    for (let i = 0; i < rayCount; i++) {
      const sway = reducedMotion ? 0 : Math.sin(t * 0.45 + i * 1.35) * 18;
      const topX = 95 + i * 158 + sway;
      const topW = 36 + (i % 2) * 32;
      const botX = topX - 150 + sway * 0.6;
      const botW = topW * 2.5;
      const g = ctx.createLinearGradient(topX, 0, botX, LOGICAL_H * 0.92);
      g.addColorStop(0, biome.rayColor);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(topX, 0);
      ctx.lineTo(topX + topW, 0);
      ctx.lineTo(botX + botW, LOGICAL_H * 0.92);
      ctx.lineTo(botX, LOGICAL_H * 0.92);
      ctx.closePath();
      ctx.fill();
    }

    // 2. Animated undulating water surface wave ribbon
    ctx.fillStyle = biome.surfaceColor;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (let x = 0; x <= LOGICAL_W; x += 40) {
      const wave = reducedMotion ? 10 : Math.sin(x * 0.015 + t * 1.8) * 6 + Math.cos(x * 0.028 - t * 1.1) * 4 + 12;
      ctx.lineTo(x, wave);
    }
    ctx.lineTo(LOGICAL_W, 0);
    ctx.closePath();
    ctx.fill();

    // 3. Subtle caustic shimmer ribbons on seafloor (skipped in eco mode)
    if (!eco) {
      ctx.strokeStyle = biome.causticColor;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const cx = ((i * 220 + t * 24) % (LOGICAL_W + 140)) - 70;
        const cy = 516 + Math.sin(t * 1.4 + i) * 6;
        ctx.moveTo(cx - 42, cy);
        ctx.quadraticCurveTo(cx, cy - 9, cx + 42, cy + 2);
      }
      ctx.stroke();
    }

    // 4. Hydrothermal rising heat plumes in Abyssal Trench
    if (biome.id === 'abyss' && !eco) {
      for (const vx of [118, 682, 268]) {
        const pulse = 0.55 + 0.45 * Math.sin(t * 2.5 + vx);
        const g = ctx.createRadialGradient(vx, 470, 4, vx, 430, 68);
        g.addColorStop(0, `rgba(255, 132, 62, ${0.14 * pulse})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(vx, 445, 68, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function renderKelp(t) {
    for (const k of kelpStalks) {
      const sway = reducedMotion ? 0 : Math.sin(t * 1.25 + k.phase) * 14;
      ctx.save();
      ctx.strokeStyle = k.color;
      ctx.fillStyle = k.color;
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.78;
      ctx.beginPath();
      ctx.moveTo(k.x, k.baseY);
      ctx.quadraticCurveTo(k.x + sway * 0.5, k.baseY - k.h * 0.55, k.x + sway, k.baseY - k.h);
      ctx.stroke();

      // Frond leaves along the stalk
      const steps = perfTier === 'eco' ? 3 : 5;
      for (let i = 1; i <= steps; i++) {
        const f = i / (steps + 0.6);
        const lx = k.x + sway * f * f;
        const ly = k.baseY - k.h * f;
        const side = i % 2 === 0 ? 1 : -1;
        ctx.beginPath();
        ctx.ellipse(lx + side * (k.w * 0.65), ly, k.w * 0.8, 5.2, side * 0.35, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function updateAndRenderWildlife(dt, t, biome) {
    const eco = perfTier === 'eco' || profile.quality === 'eco';
    const maxFish = eco ? Math.min(5, fishList.length) : fishList.length;

    // 1. Centerpiece marine creature (Sea Turtle / Manta Ray / Anglerfish)
    if (specialCritter) {
      const sc = specialCritter;
      if (!reducedMotion) {
        sc.phase += dt * 2.1;
        sc.x += sc.dir * sc.speed * dt;
        sc.y += Math.sin(sc.phase * 0.7) * 8 * dt;
        if (sc.dir > 0 && sc.x > LOGICAL_W + 90) {
          sc.dir = -1;
          sc.y = randRange(110, 420);
        } else if (sc.dir < 0 && sc.x < -90) {
          sc.dir = 1;
          sc.y = randRange(110, 420);
        }
      }
      drawSpecialCritter(sc);
    }

    // 2. Schooling fish
    for (let i = 0; i < maxFish; i++) {
      const f = fishList[i];
      if (!reducedMotion) {
        f.phase += dt * (4.5 + f.speed * 0.06);
        // Gentle scatter away from fast-moving submarine
        const dx = f.x - sub.px;
        const dy = f.y - sub.py;
        const d2 = dx * dx + dy * dy;
        if (d2 < 6400 && sub.speed > 40) {
          const d = Math.max(12, Math.sqrt(d2));
          f.vxBoost += (dx / d) * 140 * dt;
          f.vyBoost += (dy / d) * 140 * dt;
        }
        f.vxBoost *= Math.pow(0.18, dt);
        f.vyBoost *= Math.pow(0.18, dt);

        f.x += (f.dir * f.speed + f.vxBoost) * dt;
        f.y = f.baseY + Math.sin(f.phase * 0.45) * 9 + f.vyBoost * 0.25;
        if (f.dir > 0 && f.x > LOGICAL_W + 40) f.x = -40;
        if (f.dir < 0 && f.x < -40) f.x = LOGICAL_W + 40;
      }
      drawFish(f, biome);
    }

    // 3. Bioluminescent jellyfish
    const maxJellies = eco ? Math.min(2, jellies.length) : jellies.length;
    for (let i = 0; i < maxJellies; i++) {
      const j = jellies[i];
      if (!reducedMotion) {
        j.phase += dt * 1.9;
        const pulse = Math.max(0, Math.sin(j.phase));
        j.y -= (6 + pulse * 14) * dt;
        j.x += (j.driftX + Math.sin(j.phase * 0.5) * 8) * dt;
        if (j.y < -45) {
          j.y = LOGICAL_H + 35;
          j.x = randRange(70, LOGICAL_W - 70);
        }
        if (j.x < 30) j.x = LOGICAL_W - 30;
        if (j.x > LOGICAL_W - 30) j.x = 30;
      }
      drawJellyfish(j, t);
    }
  }

  function drawFish(f) {
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.scale(f.dir * f.size, f.size);
    ctx.globalAlpha = f.glow ? 0.62 : 0.44;
    const wag = reducedMotion ? 0 : Math.sin(f.phase) * 3.8;

    // Tail fin
    ctx.fillStyle = f.accent;
    ctx.beginPath();
    ctx.moveTo(-11, 0);
    ctx.lineTo(-21, -7 + wag * 0.7);
    ctx.lineTo(-18, wag * 0.3);
    ctx.lineTo(-21, 7 + wag * 0.7);
    ctx.closePath();
    ctx.fill();

    // Body
    ctx.fillStyle = f.color;
    ctx.beginPath();
    ctx.moveTo(-13, 0);
    ctx.quadraticCurveTo(0, -10.5, 13, 0);
    ctx.quadraticCurveTo(0, 10.5, -13, 0);
    ctx.fill();

    // Subtle stripe + eye
    ctx.fillStyle = f.accent;
    ctx.fillRect(-3, -6, 2.5, 12);
    ctx.fillStyle = '#04162c';
    ctx.beginPath();
    ctx.arc(7, -1.8, 1.8, 0, Math.PI * 2);
    ctx.fill();

    if (f.glow) {
      ctx.fillStyle = 'rgba(130, 255, 250, 0.3)';
      ctx.beginPath();
      ctx.arc(4, 0, 14, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawSpecialCritter(sc) {
    ctx.save();
    ctx.translate(sc.x, sc.y);
    ctx.scale(sc.dir, 1);

    if (sc.type === 'turtle') {
      ctx.globalAlpha = 0.42;
      const flap = reducedMotion ? 0 : Math.sin(sc.phase * 1.4) * 0.42;
      // Flippers
      ctx.fillStyle = '#2fd1b2';
      ctx.save();
      ctx.translate(6, 7);
      ctx.rotate(flap);
      ctx.beginPath();
      ctx.ellipse(2, 9, 13, 5, 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.translate(-14, 6);
      ctx.rotate(-flap * 0.6);
      ctx.beginPath();
      ctx.ellipse(-2, 6, 8, 3.5, -0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      // Head
      ctx.beginPath();
      ctx.ellipse(24, -1, 8, 5.5, 0.08, 0, Math.PI * 2);
      ctx.fill();
      // Domed shell
      ctx.fillStyle = '#188885';
      ctx.beginPath();
      ctx.ellipse(0, 0, 20, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#7bf5d8';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    } else if (sc.type === 'manta') {
      ctx.globalAlpha = 0.36;
      const flap = reducedMotion ? 0 : Math.sin(sc.phase * 1.15) * 11;
      ctx.fillStyle = '#1c6d87';
      ctx.beginPath();
      ctx.moveTo(26, 0);
      ctx.quadraticCurveTo(4, -28 + flap, -18, -8);
      ctx.lineTo(-42, 0);
      ctx.lineTo(-18, 8);
      ctx.quadraticCurveTo(4, 28 - flap, 26, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#8ef5ea';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    } else if (sc.type === 'angler') {
      ctx.globalAlpha = 0.52;
      const bob = reducedMotion ? 0 : Math.sin(sc.phase * 2) * 3;
      // Lure stem & glowing orb
      ctx.strokeStyle = '#74d6ff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(10, -8);
      ctx.quadraticCurveTo(24, -22, 30, -8 + bob);
      ctx.stroke();
      const lg = ctx.createRadialGradient(30, -6 + bob, 1, 30, -6 + bob, 22);
      lg.addColorStop(0, '#fff7a8');
      lg.addColorStop(0.35, 'rgba(92, 245, 255, 0.65)');
      lg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(30, -6 + bob, 22, 0, Math.PI * 2);
      ctx.fill();
      // Body silhouette
      ctx.fillStyle = '#132b4f';
      ctx.beginPath();
      ctx.ellipse(0, 0, 19, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      // Tail
      ctx.beginPath();
      ctx.moveTo(-17, 0);
      ctx.lineTo(-28, -9);
      ctx.lineTo(-28, 9);
      ctx.closePath();
      ctx.fill();
      // Eye
      ctx.fillStyle = '#ffcf5c';
      ctx.beginPath();
      ctx.arc(9, -3, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawJellyfish(j, t) {
    ctx.save();
    ctx.translate(j.x, j.y);
    const squish = reducedMotion ? 0 : Math.sin(j.phase) * 0.14;
    const rx = j.size * (1 + squish);
    const ry = j.size * 0.72 * (1 - squish * 0.8);

    // Glow halo
    const g = ctx.createRadialGradient(0, 0, 2, 0, 0, j.size * 2.2);
    g.addColorStop(0, j.hue + '45');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, j.size * 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Trailing tentacles
    ctx.strokeStyle = j.hue;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1.6;
    for (let k = -1.5; k <= 1.5; k += 1) {
      const tx = k * (rx * 0.36);
      ctx.beginPath();
      ctx.moveTo(tx, 2);
      const wave = reducedMotion ? 0 : Math.sin(t * 3 + j.phase + k) * 5;
      ctx.quadraticCurveTo(tx + wave, j.size * 0.9, tx - wave * 0.6, j.size * 1.85);
      ctx.stroke();
    }

    // Translucent bell
    ctx.globalAlpha = 0.56;
    ctx.fillStyle = j.hue;
    ctx.beginPath();
    ctx.arc(0, 2, rx, Math.PI, 0, false);
    ctx.quadraticCurveTo(0, ry * 0.45, -rx, 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = 0.4;
    ctx.beginPath();
    ctx.ellipse(-rx * 0.25, -ry * 0.45, rx * 0.24, ry * 0.15, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function updateAndRenderAmbientParticles(dt, t, biome) {
    const eco = perfTier === 'eco' || profile.quality === 'eco';
    const bCount = eco ? Math.min(12, bubbles.length) : bubbles.length;

    ctx.save();
    // Rising ambient bubbles
    for (let i = 0; i < bCount; i++) {
      const b = bubbles[i];
      if (!reducedMotion) {
        b.y -= b.vy * dt;
        b.x += Math.sin(t * 1.6 + b.wobble) * 10 * dt;
        if (b.y < -12) {
          b.y = LOGICAL_H + 10;
          b.x = randRange(20, LOGICAL_W - 20);
        }
      }
      ctx.strokeStyle = 'rgba(205, 255, 255, 0.34)';
      ctx.fillStyle = 'rgba(170, 255, 255, 0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Drifting plankton / marine snow motes
    if (!eco) {
      const current = biome.difficulty.currentStrength * 18;
      for (const m of motes) {
        if (!reducedMotion) {
          m.x += (m.vx + current) * dt;
          m.y += (m.vy + Math.sin(t + m.phase) * 4) * dt;
          if (m.x > LOGICAL_W + 8) m.x = -8;
          if (m.x < -8) m.x = LOGICAL_W + 8;
          if (m.y > LOGICAL_H - 18) m.y = 24;
          if (m.y < 18) m.y = LOGICAL_H - 22;
        }
        const alpha = 0.2 + 0.25 * Math.sin(t * 2 + m.phase);
        ctx.fillStyle = biome.id === 'ruins'
          ? `rgba(255, 224, 138, ${alpha})`
          : biome.id === 'abyss'
            ? `rgba(110, 245, 255, ${alpha + 0.12})`
            : `rgba(200, 255, 250, ${alpha})`;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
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
    // Expanding sonar sweep wave from origin
    const waveR = ((elapsed * 220) % 420);
    const waveAlpha = Math.max(0, 0.45 * (1 - waveR / 420));
    ctx.strokeStyle = `rgba(114, 255, 232, ${waveAlpha})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(CENTER_X, CENTER_Y, waveR, 0, Math.PI * 2);
    ctx.stroke();

    // Dashed gold X-axis leg: (0,0) -> (gx,0)
    if (gx !== 0) {
      ctx.strokeStyle = '#ffdf62';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.setLineDash([10, 7]);
      ctx.lineDashOffset = reducedMotion ? 0 : -t * 28;
      ctx.beginPath();
      ctx.moveTo(CENTER_X, CENTER_Y);
      ctx.lineTo(tx, CENTER_Y);
      ctx.stroke();
    }

    // Dashed aqua Y-axis leg: (gx,0) -> (gx,gy)
    if (gy !== 0) {
      ctx.strokeStyle = '#64ffdc';
      ctx.lineWidth = 5.5;
      ctx.lineCap = 'round';
      ctx.setLineDash([9, 7]);
      ctx.lineDashOffset = reducedMotion ? 0 : -t * 28;
      ctx.beginPath();
      ctx.moveTo(tx, CENTER_Y);
      ctx.lineTo(tx, ty);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Deep-Scan Sonar upgrade: show unit-by-unit hop dots along X and Y!
    if (deepScan) {
      const sx = Math.sign(gx);
      for (let i = 1; i <= Math.abs(gx); i++) {
        ctx.fillStyle = '#fff39c';
        ctx.beginPath();
        ctx.arc(X(sx * i), CENTER_Y, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      const sy = Math.sign(gy);
      for (let j = 1; j <= Math.abs(gy); j++) {
        ctx.fillStyle = '#a5fff1';
        ctx.beginPath();
        ctx.arc(tx, Y(sy * j), 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Pulsing target beacon ring
    const pulse = 26 + (reducedMotion ? 0 : Math.sin(t * 5.5) * 4);
    ctx.strokeStyle = '#fcff98';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(tx, ty, pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function renderDiveTrail() {
    if (!travelState) return;
    const [gx, gy] = travelState.target;
    const curX = sub.px;
    const curY = sub.py;

    ctx.save();
    ctx.lineCap = 'round';
    // Gold horizontal leg trace
    if (gx !== 0) {
      const endX = travelState.turned ? X(gx) : curX;
      ctx.strokeStyle = 'rgba(255, 222, 102, 0.72)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(CENTER_X, CENTER_Y);
      ctx.lineTo(endX, CENTER_Y);
      ctx.stroke();
    }
    // Aqua vertical leg trace
    if (travelState.turned && gy !== 0) {
      ctx.strokeStyle = 'rgba(97, 250, 225, 0.78)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(X(gx), CENTER_Y);
      ctx.lineTo(X(gx), curY);
      ctx.stroke();
    }

    // Corner checkpoint badge (x, 0) during travel to reinforce X-then-Y order!
    if (gx !== 0 && gy !== 0 && travelState.turned) {
      const cx = X(gx);
      const cy = CENTER_Y + (gy > 0 ? 18 : -18);
      ctx.fillStyle = 'rgba(6, 28, 52, 0.88)';
      ctx.strokeStyle = '#ffda67';
      ctx.lineWidth = 1.5;
      roundRect(ctx, cx - 26, cy - 11, 52, 22, 9);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff5b5';
      ctx.font = '700 12px DM, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`(${gx}, 0)`, cx, cy + 0.5);
    }
    ctx.restore();
  }

  function renderShells(t, biome) {
    for (const sh of shells) {
      if (sh.collected && sh.openAmount >= 1) continue;
      const px = X(sh.x);
      const py = Y(sh.y);
      const bob = reducedMotion ? 0 : Math.sin(t * 2.4 + sh.phase) * 2.4;
      const isHovered = (hoverCoord && hoverCoord[0] === sh.x && hoverCoord[1] === sh.y) ||
        (aimVisible && aim[0] === sh.x && aim[1] === sh.y) ||
        (touchDrag.active && touchDrag.coord && touchDrag.coord[0] === sh.x && touchDrag.coord[1] === sh.y);

      const scale = (isHovered ? 0.92 : 0.8) * (1 - sh.openAmount * 0.25);

      ctx.save();
      ctx.translate(px, py + bob);

      // Soft bioluminescent shell halo (brighter in deep biomes & on hover)
      const haloR = isHovered ? 34 : 26;
      const halo = ctx.createRadialGradient(0, 0, 4, 0, 0, haloR);
      halo.addColorStop(0, sh.rarity === 'gold'
        ? 'rgba(255, 224, 102, 0.42)'
        : sh.rarity === 'rainbow'
          ? 'rgba(182, 138, 255, 0.45)'
          : biome.shellGlow);
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, haloR, 0, Math.PI * 2);
      ctx.fill();

      ctx.scale(scale, scale);
      ctx.globalAlpha = Math.max(0, 1 - sh.openAmount * 0.9);

      // Top scalloped shell lid
      const shellGrad = ctx.createLinearGradient(0, -24, 0, 16);
      if (sh.rarity === 'gold') {
        shellGrad.addColorStop(0, '#fff7bd');
        shellGrad.addColorStop(0.45, '#ffcb47');
        shellGrad.addColorStop(1, '#c76818');
      } else if (sh.rarity === 'rainbow') {
        shellGrad.addColorStop(0, '#e3fffe');
        shellGrad.addColorStop(0.5, '#b68aff');
        shellGrad.addColorStop(1, '#4f38b8');
      } else {
        shellGrad.addColorStop(0, '#ffdae1');
        shellGrad.addColorStop(0.42, '#ff84bc');
        shellGrad.addColorStop(1, '#c03cb6');
      }

      ctx.save();
      ctx.translate(0, -sh.openAmount * 8);
      ctx.fillStyle = shellGrad;
      ctx.strokeStyle = sh.rarity === 'gold' ? '#63310c' : '#551655';
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-12, 14);
      ctx.quadraticCurveTo(-32, -1, -22, -9);
      ctx.quadraticCurveTo(-21, -16, -14, -15);
      ctx.quadraticCurveTo(-9, -24, 0, -20);
      ctx.quadraticCurveTo(9, -24, 14, -15);
      ctx.quadraticCurveTo(21, -16, 22, -9);
      ctx.quadraticCurveTo(32, -1, 12, 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Shell ribs
      ctx.strokeStyle = sh.rarity === 'gold' ? '#f59c2a' : sh.rarity === 'rainbow' ? '#d4b8ff' : '#f65aaa';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-10, 10); ctx.lineTo(-20, -7);
      ctx.moveTo(-5, 9); ctx.lineTo(-13, -13);
      ctx.moveTo(0, 9); ctx.lineTo(0, -17);
      ctx.moveTo(5, 9); ctx.lineTo(13, -13);
      ctx.moveTo(10, 10); ctx.lineTo(20, -7);
      ctx.stroke();
      ctx.restore();

      // Lower shell cup
      ctx.fillStyle = shellGrad;
      ctx.strokeStyle = sh.rarity === 'gold' ? '#63310c' : '#591860';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-22, 6);
      ctx.quadraticCurveTo(0, -7, 22, 6);
      ctx.quadraticCurveTo(21, 24, 0, 20);
      ctx.quadraticCurveTo(-21, 24, -22, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner shadow
      ctx.fillStyle = sh.rarity === 'gold' ? '#6e3711' : '#702480';
      ctx.strokeStyle = '#ffbade';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(0, 7, 20, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Gleaming Pearl inside
      const shimmer = 1 + (reducedMotion ? 0 : Math.sin(t * 4 + sh.phase) * 0.05);
      drawPearl(ctx, 0, 3 - sh.openAmount * 14, 9.8 * shimmer, sh.rarity);

      ctx.restore();
    }
  }

  function drawPearl(c, x, y, r, rarity = 'normal') {
    c.save();
    c.translate(x, y);
    const pg = c.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r * 1.15);
    if (rarity === 'gold') {
      pg.addColorStop(0, '#ffffff');
      pg.addColorStop(0.35, '#fff6a8');
      pg.addColorStop(0.75, '#ffbf2e');
      pg.addColorStop(1, '#d67315');
    } else if (rarity === 'rainbow') {
      pg.addColorStop(0, '#ffffff');
      pg.addColorStop(0.35, '#c6fffb');
      pg.addColorStop(0.7, '#ff9ef5');
      pg.addColorStop(1, '#7968ff');
    } else {
      pg.addColorStop(0, '#ffffff');
      pg.addColorStop(0.42, '#fff8f1');
      pg.addColorStop(0.74, '#98fffe');
      pg.addColorStop(1, '#a084ed');
    }
    c.fillStyle = pg;
    c.strokeStyle = rarity === 'gold' ? '#fff3a8' : '#cdfbff';
    c.lineWidth = 1.2;
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.fill();
    c.stroke();

    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(-r * 0.32, -r * 0.36, r * 0.24, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  function renderSubmarine(t) {
    const skin = getActiveSkin();
    const turbo = hasUpgrade('thrusters');
    const floodlight = hasUpgrade('floodlight');
    const deepSonar = hasUpgrade('sonar');
    const magnet = hasUpgrade('magnet');

    const bob = reducedMotion || travelState ? 0 : Math.sin(t * 2.6) * 2.8;
    const shakeX = sub.shake > 0 ? Math.sin(t * 58) * sub.shake * 5 : 0;
    const celebrateBob = performance.now() < sub.celebratingUntil
      ? Math.sin((sub.celebratingUntil - performance.now()) * 0.024) * 5
      : 0;

    ctx.save();
    ctx.translate(sub.px + shakeX, sub.py + bob + celebrateBob);

    // Streak aura glow when combo >= 3
    if (combo >= 3) {
      const auraR = 42 + Math.sin(t * 6) * 4;
      const ag = ctx.createRadialGradient(0, 0, 12, 0, 0, auraR);
      ag.addColorStop(0, 'rgba(255, 224, 102, 0.28)');
      ag.addColorStop(1, 'rgba(255, 224, 102, 0)');
      ctx.fillStyle = ag;
      ctx.beginPath();
      ctx.arc(0, 0, auraR, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.scale(sub.facing * 0.84, 0.84);
    ctx.rotate(sub.tilt);

    // 1. Volumetric Headlight Cone (wider dual beam with Floodlight upgrade!)
    const beamLen = floodlight ? 215 : 128;
    const beamHalfH = floodlight ? 64 : 34;
    const beamGrad = ctx.createLinearGradient(28, 0, 28 + beamLen, 0);
    beamGrad.addColorStop(0, floodlight ? 'rgba(255, 248, 178, 0.34)' : 'rgba(255, 244, 175, 0.22)');
    beamGrad.addColorStop(0.65, floodlight ? 'rgba(176, 255, 245, 0.14)' : 'rgba(255, 244, 175, 0.06)');
    beamGrad.addColorStop(1, 'rgba(255, 244, 175, 0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(28, -6);
    ctx.lineTo(28 + beamLen, -beamHalfH);
    ctx.lineTo(28 + beamLen, beamHalfH);
    ctx.lineTo(28, 6);
    ctx.closePath();
    ctx.fill();

    // 2. Magnet Scoop golden energy arc in front of bow
    if (magnet) {
      const mp = 0.45 + 0.35 * Math.sin(t * 5);
      ctx.strokeStyle = `rgba(255, 224, 102, ${mp})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(32, 0, 14, -0.85, 0.85);
      ctx.stroke();
      ctx.strokeStyle = `rgba(110, 255, 240, ${mp * 0.7})`;
      ctx.beginPath();
      ctx.arc(36, 0, 19, -0.7, 0.7);
      ctx.stroke();
    }

    ctx.strokeStyle = '#102947';
    ctx.lineWidth = 2.6;
    ctx.lineJoin = 'round';

    // 3. Periscope (bobs subtly)
    const periY = reducedMotion ? 0 : Math.sin(t * 2.1) * 1.4;
    ctx.fillStyle = skin.trim;
    ctx.beginPath();
    ctx.moveTo(-12, -12);
    ctx.lineTo(-12, -27 + periY);
    ctx.quadraticCurveTo(-12, -32 + periY, -6, -32 + periY);
    ctx.lineTo(6, -32 + periY);
    ctx.lineTo(6, -25 + periY);
    ctx.lineTo(-4, -25 + periY);
    ctx.lineTo(-4, -12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Periscope red/coral lens cap
    ctx.fillStyle = skin.fin;
    ctx.fillRect(4, -34 + periY, 7, 11);
    ctx.strokeRect(4, -34 + periY, 7, 11);

    // Deep-Scan Sonar dorsal dish if unlocked
    if (deepSonar) {
      ctx.fillStyle = '#6cf7ef';
      ctx.beginPath();
      ctx.arc(-18, -22, 6, Math.PI * 0.25, Math.PI * 1.45);
      ctx.lineTo(-18, -22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // 4. Bottom dive fin
    ctx.fillStyle = skin.trim;
    ctx.beginPath();
    ctx.moveTo(-11, 15);
    ctx.lineTo(-16, 24);
    ctx.lineTo(15, 24);
    ctx.lineTo(11, 15);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 5. Turbo Thruster pods if unlocked
    if (turbo) {
      ctx.fillStyle = '#315475';
      roundRect(ctx, -31, -24, 18, 8, 4);
      ctx.fill();
      ctx.stroke();
      roundRect(ctx, -31, 16, 18, 8, 4);
      ctx.fill();
      ctx.stroke();
      // Glowing jet flame when moving
      const jetLen = travelState ? 18 + Math.sin(t * 42) * 5 : 6;
      ctx.fillStyle = '#ffda67';
      ctx.beginPath();
      ctx.moveTo(-31, -22);
      ctx.lineTo(-31 - jetLen, -20);
      ctx.lineTo(-31, -18);
      ctx.moveTo(-31, 18);
      ctx.lineTo(-31 - jetLen, 20);
      ctx.lineTo(-31, 22);
      ctx.fill();
    }

    // 6. Propeller shaft + animated spinning blades
    ctx.fillStyle = skin.trim;
    ctx.fillRect(-35, -5, 14, 10);
    ctx.strokeRect(-35, -5, 14, 10);

    const bladeScale = Math.cos(sub.propAngle);
    ctx.fillStyle = skin.fin;
    ctx.beginPath();
    ctx.ellipse(-36, -9 * Math.abs(bladeScale) - 3, 4.5, 9 * Math.max(0.32, Math.abs(bladeScale)), -0.15, 0, Math.PI * 2);
    ctx.ellipse(-36, 9 * Math.abs(bladeScale) + 3, 4.5, 9 * Math.max(0.32, Math.abs(bladeScale)), 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 7. Main Submarine Hull
    const hullGrad = ctx.createLinearGradient(0, -19, 0, 20);
    hullGrad.addColorStop(0, skin.hullTop);
    hullGrad.addColorStop(0.42, skin.hullMid);
    hullGrad.addColorStop(1, skin.hullBot);
    ctx.fillStyle = hullGrad;
    roundRect(ctx, -28, -19, 60, 39, 19);
    ctx.fill();
    ctx.stroke();

    // Hull specular highlight
    ctx.strokeStyle = skin.highlight;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-22, -6);
    ctx.quadraticCurveTo(-20, -14, -11, -14);
    ctx.lineTo(7, -14);
    ctx.stroke();

    // Rivet vents
    ctx.strokeStyle = '#102947';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-18, 1); ctx.lineTo(-11, 1);
    ctx.moveTo(-18, 6); ctx.lineTo(-11, 6);
    ctx.stroke();

    // 8. Cabin Porthole Window
    ctx.fillStyle = '#497292';
    ctx.beginPath();
    ctx.arc(10, 0, 14.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const winGrad = ctx.createLinearGradient(0, -11, 16, 11);
    winGrad.addColorStop(0, '#c8ffff');
    winGrad.addColorStop(0.48, '#28d2f0');
    winGrad.addColorStop(0.52, '#0ea2db');
    winGrad.addColorStop(1, '#114876');
    ctx.fillStyle = winGrad;
    ctx.beginPath();
    ctx.arc(10, 0, 10.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(4.5, -4.5);
    ctx.quadraticCurveTo(7, -8, 11.5, -7);
    ctx.stroke();

    // 9. Nose Headlamp Lamp Housing
    ctx.fillStyle = floodlight ? '#fffbc4' : '#ffffbe';
    ctx.strokeStyle = '#102947';
    ctx.lineWidth = 2.2;
    roundRect(ctx, 28, floodlight ? -8 : -6, 7, floodlight ? 16 : 12, 3);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  function renderAbyssLighting(biome) {
    if (biome.ambientDarkness <= 0.01) return;
    const floodlight = hasUpgrade('floodlight');
    ctx.save();

    // Soft atmospheric vignette keeping the coordinate plane legible while creating deep-sea drama
    const darkAlpha = biome.ambientDarkness;
    const subSpotR = floodlight ? 235 : 165;
    const lx = sub.px + sub.facing * (floodlight ? 95 : 58);
    const ly = sub.py;

    const vg = ctx.createRadialGradient(lx, ly, subSpotR * 0.25, lx, ly, Math.max(LOGICAL_W, LOGICAL_H) * 0.72);
    vg.addColorStop(0, 'rgba(0, 6, 18, 0)');
    vg.addColorStop(0.42, `rgba(1, 8, 22, ${darkAlpha * 0.45})`);
    vg.addColorStop(1, `rgba(1, 6, 18, ${darkAlpha})`);
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
    ctx.restore();
  }

  function renderReticleAndTouchLoupe(t) {
    // Keyboard / D-pad aim reticle
    if (aimVisible && !locked && !touchDrag.active) {
      const ax = X(aim[0]);
      const ay = Y(aim[1]);
      drawCrosshairGuides(aim[0], aim[1], 0.35);
      ctx.save();
      ctx.translate(ax, ay);
      const pulse = reducedMotion ? 0 : Math.sin(t * 6) * 2;
      ctx.fillStyle = 'rgba(255, 239, 132, 0.12)';
      ctx.strokeStyle = '#ffdf5d';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 24 + pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(0, -33); ctx.lineTo(0, -17);
      ctx.moveTo(0, 33); ctx.lineTo(0, 17);
      ctx.moveTo(-33, 0); ctx.lineTo(-17, 0);
      ctx.moveTo(33, 0); ctx.lineTo(17, 0);
      ctx.stroke();
      ctx.restore();
    }

    // Mouse hover subtle coordinate hint ring (non-intrusive)
    if (hoverCoord && !locked && !touchDrag.active) {
      const [hx, hy] = hoverCoord;
      const px = X(hx);
      const py = Y(hy);
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 232, 128, 0.52)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(px, py, 24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // iPhone Touch-and-Drag Precision Loupe (offset ABOVE finger so thumb never obscures target!)
    if (touchDrag.active && touchDrag.coord && !locked) {
      const [tx, ty] = touchDrag.coord;
      const px = X(tx);
      const py = Y(ty);
      drawCrosshairGuides(tx, ty, 0.65);

      ctx.save();
      // Target lock ring on exact lattice point
      ctx.strokeStyle = '#ffdf5d';
      ctx.fillStyle = 'rgba(255, 236, 130, 0.16)';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(px, py, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Elevated coordinate badge above the finger/target
      const pillX = clamp(px, 72, LOGICAL_W - 72);
      const pillY = py < 95 ? py + 58 : py - 58;

      // Connector stem
      ctx.strokeStyle = 'rgba(255, 224, 102, 0.72)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px, py + (py < 95 ? 26 : -26));
      ctx.lineTo(pillX, pillY + (py < 95 ? -18 : 18));
      ctx.stroke();

      // Magnifier pill
      ctx.fillStyle = 'rgba(6, 26, 49, 0.94)';
      ctx.strokeStyle = '#ffda67';
      ctx.lineWidth = 2.4;
      roundRect(ctx, pillX - 54, pillY - 19, 108, 38, 19);
      ctx.fill();
      ctx.stroke();

      ctx.font = '700 20px DM, system-ui, sans-serif';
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
    ctx.lineWidth = 2;
    // Vertical line down to X-axis (gold)
    ctx.strokeStyle = `rgba(255, 218, 103, ${alpha})`;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px, CENTER_Y);
    ctx.stroke();
    // Horizontal line across to Y-axis (aqua)
    ctx.strokeStyle = `rgba(97, 250, 225, ${alpha})`;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(CENTER_X, py);
    ctx.stroke();
    ctx.restore();
  }

  // =========================================================================
  // PARTICLE & TREASURE COLLECTION EFFECTS
  // =========================================================================

  function spawnWakeBubble(x, y, turbo = false) {
    if (particles.length > 90) return;
    particles.push({
      kind: 'bubble',
      x: x + randRange(-5, 5),
      y: y + randRange(-5, 5),
      vx: -sub.facing * randRange(22, 55),
      vy: randRange(-26, -6),
      r: randRange(2.2, turbo ? 5.6 : 4.2),
      life: 0,
      maxLife: randRange(0.45, 0.85),
      color: turbo ? '#ffe68c' : '#b8ffff'
    });
  }

  function spawnTreasureBurst(px, py, rarity, reward, bonusLabel) {
    const eco = perfTier === 'eco' || profile.quality === 'eco';
    const magnet = hasUpgrade('magnet');
    const sparkCount = eco ? 10 : magnet ? 28 : 20;

    // Concentric shockwave rings
    rings.push({ x: px, y: py, r: 12, maxR: magnet ? 94 : 72, life: 0, maxLife: 0.65, color: rarity === 'gold' ? '#ffe066' : '#7efcf2' });
    rings.push({ x: px, y: py, r: 6, maxR: magnet ? 66 : 48, life: -0.08, maxLife: 0.55, color: '#ffffff' });

    // Star sparkles & pearl dust
    const colors = rarity === 'gold'
      ? ['#ffffff', '#fff29c', '#ffbf36', '#ff8c38']
      : rarity === 'rainbow'
        ? ['#ffffff', '#82fff5', '#ff94eb', '#ffe573', '#9d8cff']
        : ['#ffffff', '#88fff5', '#ffdf6b', '#ff94cb'];

    for (let i = 0; i < sparkCount; i++) {
      const ang = (Math.PI * 2 * i) / sparkCount + randRange(-0.18, 0.18);
      const spd = randRange(45, magnet ? 175 : 135);
      particles.push({
        kind: i % 3 === 0 ? 'star' : 'spark',
        x: px,
        y: py,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 24,
        r: randRange(3, 6.5),
        life: 0,
        maxLife: randRange(0.55, 0.95),
        color: colors[i % colors.length],
        rot: randRange(0, Math.PI)
      });
    }

    // Rising celebratory pearl & score callout
    popups.push({
      kind: 'pearl',
      x: px,
      y: py - 10,
      vy: -56,
      life: 0,
      maxLife: 0.85,
      rarity
    });

    popups.push({
      kind: 'text',
      x: px,
      y: py - 34,
      vy: -38,
      life: 0,
      maxLife: 1.05,
      text: `+${reward}`,
      sub: bonusLabel,
      color: rarity === 'gold' ? '#ffe57a' : '#94fff6'
    });
  }

  function spawnMissRipple(px, py) {
    rings.push({ x: px, y: py, r: 10, maxR: 46, life: 0, maxLife: 0.45, color: '#ff8a7a' });
  }

  function updateAndRenderEffects(dt) {
    // Rings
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
      ctx.lineWidth = 3.2 * (1 - p * 0.65);
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r + (r.maxR - r.r) * eased, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Particles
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
        p.vy -= 18 * dt;
      } else {
        p.vx *= Math.pow(0.22, dt);
        p.vy = p.vy * Math.pow(0.25, dt) + 32 * dt;
      }

      ctx.save();
      ctx.globalAlpha = 1 - prog;
      if (p.kind === 'bubble') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === 'star') {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot + prog * 3);
        ctx.fillStyle = p.color;
        drawFourPointStar(ctx, p.r * (1 - prog * 0.4));
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * 0.55 * (1 - prog * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Popups (rising collected pearl + floating score text)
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
        drawPearl(ctx, pop.x, pop.y, 13.5, pop.rarity);
      } else {
        ctx.font = '700 22px DM, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 4.5;
        ctx.strokeStyle = '#051f38';
        ctx.strokeText(pop.text, pop.x, pop.y);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
        if (pop.sub) {
          ctx.font = '700 12px DM, system-ui, sans-serif';
          ctx.strokeText(pop.sub, pop.x, pop.y + 18);
          ctx.fillStyle = '#fff3a8';
          ctx.fillText(pop.sub, pop.x, pop.y + 18);
        }
      }
      ctx.restore();
    }
  }

  function drawFourPointStar(c, r) {
    c.beginPath();
    c.moveTo(0, -r);
    c.quadraticCurveTo(0, 0, r, 0);
    c.quadraticCurveTo(0, 0, 0, r);
    c.quadraticCurveTo(0, 0, -r, 0);
    c.quadraticCurveTo(0, 0, 0, -r);
    c.fill();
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
  // SUBMARINE TRAVEL & GAMEPLAY LOGIC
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
      const eased = easeInOutCubic(p);
      sub.x = gx * eased;
      sub.y = 0;
      sub.facing = gx < 0 ? -1 : gx > 0 ? 1 : sub.facing;
      sub.tilt = Math.sin(p * Math.PI) * 0.06;
    } else if (elapsed <= st.xLegDur + st.yLegDur) {
      if (!st.turned) {
        st.turned = true;
        if (gx !== 0 && gy !== 0) {
          AudioFX.playTurn();
          spawnWakeBubble(sub.px, sub.py, turbo);
        }
      }
      const p = st.yLegDur > 0 ? clamp((elapsed - st.xLegDur) / st.yLegDur, 0, 1) : 1;
      const eased = easeInOutCubic(p);
      sub.x = gx;
      sub.y = gy * eased;
      // Pitch nose up when ascending (+y), down when diving (-y)
      sub.tilt = Math.sin(p * Math.PI) * (gy > 0 ? -0.22 : 0.22);
    } else {
      sub.x = gx;
      sub.y = gy;
      sub.tilt *= Math.pow(0.05, dt);

      if (!st.collected) {
        st.collected = true;
        const targetShell = shells.find((s) => s.x === gx && s.y === gy);
        if (targetShell) {
          targetShell.collected = true;
        }
        sub.celebratingUntil = now + 450;
        spawnTreasureBurst(X(gx), Y(gy), st.rarity, st.reward, st.bonusLabel);
        AudioFX.playCollect(combo, st.rarity !== 'normal');
      }

      // Animate opening clam lid
      const targetShell = shells.find((s) => s.x === gx && s.y === gy);
      if (targetShell && targetShell.openAmount < 1) {
        targetShell.openAmount = Math.min(1, targetShell.openAmount + dt * 4.5);
      }
    }

    sub.px = X(sub.x);
    sub.py = Y(sub.y);
    const moveDist = Math.hypot(sub.px - prevPx, sub.py - prevPy);
    sub.speed = dt > 0 ? moveDist / dt : 0;

    if (sub.speed > 35 && Math.random() < (turbo ? 0.55 : 0.32)) {
      spawnWakeBubble(sub.px - sub.facing * 24, sub.py + 2, turbo);
    }

    if (elapsed >= st.xLegDur + st.yLegDur + st.holdDur) {
      travelState = null;
      sub.speed = 0;
      sub.tilt = 0;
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
    $('depth').textContent = biome.depth;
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
    sub.speed = 0;

    $('ping').disabled = false;
    updateAimReadout();

    // Build candidate pool respecting biome difficulty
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

    // Balance quadrants cleanly every 4 targets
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

    if (!timed && found === 0) {
      chosen = [3, 2];
    }

    goal = chosen;
    lastGoal = chosen;

    // Determine pearl rarity (special celebration on zone finales or 3x+ streak!)
    if (!timed && (found + 1) % EXPEDITION_PER_BIOME === 0) {
      goalRarity = 'gold';
    } else if (combo >= 4) {
      goalRarity = 'rainbow';
    } else if (combo >= 2 && Math.random() < 0.35) {
      goalRarity = 'gold';
    } else {
      goalRarity = 'normal';
    }

    // Construct pedagogically rich distractors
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
      // Axis-coordinate distractors: mirror on same axis + swapped onto the OTHER axis!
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
      // Quadrant mirrors
      pushUnique([-gx, gy]);
      pushUnique([gx, -gy]);
      pushUnique([-gx, -gy]);

      // Swapped-axis misconception trap (y, x)
      if (diff.allowSwapTrap && Math.abs(gx) <= GRID_MAX_Y && Math.abs(gy) <= GRID_MAX_X) {
        pushUnique([gy, gx]);
        pushUnique([-gy, gx]);
      }

      // Tight off-by-one neighbors on harder zones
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
      const pt = pool[rand(pool.length)];
      pushUnique(pt);
    }

    coordsList.sort((a, b) => a[0] - b[0] || a[1] - b[1]);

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
      $('message').textContent = 'Start at the sub (0, 0). Move across along X, then up or down along Y, and tap the shell.';
    } else if (gx === 0 || gy === 0) {
      $('message').textContent = `Axis challenge! One coordinate is 0 — plot ${coordStr(goal)} carefully.`;
    } else if (goalRarity === 'gold') {
      $('message').textContent = `Golden pearl spotted in ${biome.shortName}! Plot ${coordStr(goal)} for a bonus.`;
    } else if (goalRarity === 'rainbow') {
      $('message').textContent = `Streak glowing! Plot ${coordStr(goal)} to capture a Rainbow Pearl.`;
    } else {
      $('message').textContent = `Find the next pearl in ${biome.shortName}. Move across along X, then up or down along Y.`;
    }

    canvas.setAttribute('aria-label', `Target ${coordStr(goal)} in ${biome.name}. Arrow keys or touch drag to aim, Enter or release to dive.`);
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
    $('message').textContent = `Sonar lock: from (0, 0), ${xPart}, then ${yPart}. Tap that shell.`;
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

      if (misses >= 2 && !hintUsed) {
        triggerSonar();
      }
      return;
    }

    // Correct coordinate!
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
    if (magnet && streakBonus > 0) {
      streakBonus = Math.round(streakBonus * 1.25);
    }
    const rarityBonus = goalRarity === 'rainbow' ? 75 : goalRarity === 'gold' ? 50 : 0;
    const reward = baseReward + streakBonus + rarityBonus;

    found++;
    points += reward;
    profile.totalPearls++;
    if (timed) {
      profile.bestRush = Math.max(profile.bestRush, points);
    } else {
      profile.bestExpedition = Math.max(profile.bestExpedition, points);
    }
    saveProfile();
    updateHUD();

    const bonusLabel = goalRarity === 'rainbow'
      ? 'RAINBOW PEARL!'
      : goalRarity === 'gold'
        ? 'GOLDEN PEARL!'
        : combo >= 3
          ? `${combo}× STREAK!`
          : clean
            ? 'FIRST TRY!'
            : '';

    $('message').textContent = `Pearl recovered! +${reward} points.${bonusLabel ? ' ' + bonusLabel : ''}`;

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
      if (wholeSec <= 10 && wholeSec > 0) {
        AudioFX.playTick(wholeSec <= 3);
      }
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
        '60s Reef Rush',
        'Dive through all five underwater zones as fast as you can! Every 3 pearls unlocks a deeper biome with higher difficulty.',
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
      timed ? 'Time’s up!' : 'All five zones explored!',
      `${pText} recovered • ${points.toLocaleString()} points • ${perfect} first-try hits • Best streak ${bestStreakRun}×. Total Vault: ${profile.totalPearls} pearls.`,
      'Play again',
      () => resetRun(timed),
      timed ? 'Expedition' : 'Try 60s Rush',
      () => resetRun(!timed)
    );
  }

  // =========================================================================
  // HUD, MODALS, SUBMARINE HANGAR & SETTINGS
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

    // Upgrade pills strip
    const activeUps = UPGRADES.filter((u) => hasUpgrade(u.id));
    $('upgradeStrip').innerHTML = activeUps.length
      ? activeUps.map((u) => `<span class="up-pill">${u.name}</span>`).join('')
      : '<span class="tag">Collect 3 pearls for Turbo Thrusters</span>';

    // New upgrade badge
    const fresh = newlyUnlockedUpgrades();
    $('hangarBadge').hidden = fresh.length === 0;
  }

  function updateAimReadout() {
    const el = $('aimCoord');
    if (el) el.textContent = coordStr(aim);
  }

  function openDialog(title, copy, okLabel, okAction, extraLabel = '', extraAction = null, bodyBuilder = null) {
    pausedAt = performance.now();
    if (activeTimer) {
      remainingMs = Math.max(0, timerUntil - pausedAt);
    }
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
    if (activeTimer) {
      timerUntil = now + remainingMs;
    }
    if (travelState) {
      travelState.start += now - pausedAt;
    }
  }

  function openZoneClearedDialog(nextBiome, unlockedUps, skinReward) {
    const copy = `You reached ${nextBiome.depth} — entering ${nextBiome.name}! ${nextBiome.tagline}`;
    openDialog(
      `Zone ${biomeIdx + 1} Cleared!`,
      copy,
      `Dive to ${nextBiome.shortName}`,
      () => nextTarget(),
      'Sub Hangar',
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
          sec.innerHTML = `<h3>Upgrade Unlocked!</h3><div class="upgrade-grid">${unlockedUps.map((u) => `
            <div class="upgrade-card unlocked">
              <div class="u-head"><span>${u.name}</span><span class="u-tag">${u.short}</span></div>
              <div class="u-desc">${u.description}</div>
            </div>`).join('')}</div>`;
          body.appendChild(sec);
        }
        if (skinReward) {
          const sec = document.createElement('div');
          sec.className = 'hangar-section';
          sec.innerHTML = `<h3>New Hull Paint Unlocked</h3><div class="skin-row"></div>`;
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
    // Mark all currently unlocked upgrades as seen
    UPGRADES.forEach((u) => {
      if (hasUpgrade(u.id) && !profile.seenUpgrades.includes(u.id)) {
        profile.seenUpgrades.push(u.id);
      }
    });
    saveProfile();
    updateHUD();

    openDialog(
      'Submarine Hangar',
      `Vault: ${profile.totalPearls} lifetime pearls. Upgrades activate automatically as you collect pearls across dives.`,
      onCloseCallback ? 'Continue Dive' : 'Back to Dive',
      () => {
        if (onCloseCallback) onCloseCallback();
        else resumeGame();
      },
      '',
      null,
      (body) => {
        // Upgrades grid
        const upSec = document.createElement('div');
        upSec.className = 'hangar-section';
        upSec.innerHTML = `<h3>Hardware Upgrades</h3><div class="upgrade-grid">${UPGRADES.map((u) => {
          const ok = hasUpgrade(u.id);
          return `<div class="upgrade-card ${ok ? 'unlocked' : 'locked'}">
            <div class="u-head"><span>${u.name}</span><span class="u-tag">${ok ? 'ACTIVE' : u.unlockPearls + ' pearls'}</span></div>
            <div class="u-desc">${u.description}</div>
          </div>`;
        }).join('')}</div>`;
        body.appendChild(upSec);

        // Hull skins
        const skinSec = document.createElement('div');
        skinSec.className = 'hangar-section';
        skinSec.innerHTML = '<h3>Hull Finishes</h3><div class="skin-row"></div>';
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
        'How to Play Pearl Patrol',
        'Start at the center origin (0, 0). Read X first: positive moves right, negative moves left. Then read Y: positive moves up, negative moves down. Tap a shell, drag on touchscreens for the magnified crosshair, or use arrows + Enter. First-try streaks award bonus points and unlock submarine upgrades!',
        'Got it',
        resumeGame,
        'Restart Dive',
        () => resetRun(timed)
      );
      return;
    }

    openDialog(
      'Dive Paused',
      `${found} ${found === 1 ? 'pearl' : 'pearls'} • ${points.toLocaleString()} points in ${BIOMES[biomeIdx].name}.`,
      'Resume',
      resumeGame,
      'Restart',
      () => resetRun(timed),
      (body) => {
        // Graphics / Chromebook Eco selector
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

        // Quick Biome Preview Jump (helpful for teachers/students exploring biomes)
        const bSec = document.createElement('div');
        bSec.className = 'hangar-section';
        bSec.innerHTML = '<h3>Explore Underwater Zone</h3><div class="biome-row"></div>';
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
    // Generous magnetic shell snapping on tap for small iPhone screens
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

    // Desktop mouse/stylus click dives immediately
    const coord = logicalToGrid(lx, ly, true);
    if (coord) {
      attemptDive(coord);
    }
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

    if (e.pointerType !== 'touch') {
      hoverCoord = logicalToGrid(lx, ly, true);
    }
  });

  function endTouchDrag(e, cancelled = false) {
    if (!touchDrag.active || (e && e.pointerId !== touchDrag.pointerId)) return;
    const chosen = touchDrag.coord;
    touchDrag.active = false;
    touchDrag.pointerId = null;
    if (!cancelled && chosen) {
      attemptDive(chosen);
    }
  }

  canvas.addEventListener('pointerup', (e) => endTouchDrag(e, false));
  canvas.addEventListener('pointercancel', (e) => endTouchDrag(e, true));
  canvas.addEventListener('pointerleave', () => { hoverCoord = null; });

  // Touch D-pad buttons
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

  // Keyboard navigation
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

  // Header & HUD button bindings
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
    if (on && !AudioFX.sfxEnabled) {
      // Enable SFX quietly alongside music only if desired? Keep independent!
      AudioFX.unlock();
    }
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
      'Switch Modes?',
      'This ends the current dive. Your Vault pearls, upgrades, and best score stay saved.',
      'Switch Modes',
      () => resetRun(isRush),
      'Keep Playing',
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

    // Track rolling FPS & adapt automatically for Chromebooks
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

    // Update timers & submarine kinematics
    if (activeTimer && !dlg.open && !checkRushExpired()) {
      $('count').textContent = `${Math.ceil(remainingMs / 1000)}s`;
      $('meter').value = remainingMs / 1000;
    }

    if (sub.shake > 0) {
      sub.shake = Math.max(0, sub.shake - dt * 3.8);
    }

    sub.propAngle += dt * (travelState ? (hasUpgrade('thrusters') ? 26 : 19) : 6.5);
    if (!travelState && !reducedMotion && Math.random() < 0.04) {
      spawnWakeBubble(sub.px - sub.facing * 24, sub.py + 2, false);
    }

    updateTravel(now, dt);

    // Render frame
    const biome = BIOMES[biomeIdx];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(bgCache, 0, 0);

    ctx.setTransform(renderScale, 0, 0, renderScale, 0, 0);
    renderLightShaftsAndCaustics(worldTime, biome);
    renderKelp(worldTime);
    updateAndRenderWildlife(dt, worldTime, biome);
    updateAndRenderAmbientParticles(dt, worldTime, biome);

    // Abyssal atmospheric spotlight layer sits beneath grid so axes & numbers stay 100% legible!
    renderAbyssLighting(biome);

    // Crisp cached coordinate plane
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(gridCache, 0, 0);
    ctx.setTransform(renderScale, 0, 0, renderScale, 0, 0);

    // Gameplay layer
    renderSonarHint(worldTime);
    renderDiveTrail();
    renderShells(worldTime, biome);
    renderSubmarine(worldTime);
    renderReticleAndTouchLoupe(worldTime);
    updateAndRenderEffects(dt);
  }

  // QA / diagnostic read-only inspection interface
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
    setBiomeForPreview: (idx) => {
      jumpToBiome(idx, false);
    },
    grantPearlsForPreview: (n) => {
      profile.totalPearls = Math.max(profile.totalPearls, n);
      saveProfile();
      updateHUD();
    }
  };

  // Boot
  syncCanvasResolution(true);
  applyBiomeTheme(0, false);
  resetRun(false);
  lastFrameTime = performance.now();
  rafId = requestAnimationFrame(frame);
})();
