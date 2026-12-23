# Pearl Patrol — Upgrade Documentation

Branch: `helium/pearl-patrol-upgrades`  
Scope: `public/games/pearl-patrol/` (plus catalog description sync in `src/generated-games.json`)

## Educational Coordinate-Plane Mechanics Preserved

All core algebra/coordinate-plane pedagogy remains intact and strengthened:

- **Four-quadrant Cartesian plane**: exact integer lattice `x ∈ [-6, 6]`, `y ∈ [-4, 4]` centered at `(0, 0)`.
- **Color-coded axes & ordered pair notation**: gold X-axis (`X ↔ Across`) and aqua Y-axis (`Y ↕ Up/down`) with thick dark-stroked numerals for WCAG 2.1 AA legibility across all five environments.
- **Origin-anchored orthogonal dive trace**: every round starts at `(0, 0)` and animates horizontally to `(x, 0)` (showing a temporary `(x, 0)` corner checkpoint badge) before moving vertically to `(x, y)`.
- **Targeted mathematical feedback**: wrong taps identify the tapped ordered pair, detect swapped-axis errors `(y, x)`, give exact left/right or up/down guidance, and auto-trigger Sonar Hint after two misses.
- **Both modes preserved**: **Expedition** (15 pearls across 5 biomes, 3 per zone) and **60s Rush** (timed challenge diving deeper every 3 pearls).

## Summary of Improvements

### 1. Underwater Graphics & Lighting
- Replaced static SVG + CSS `hue-rotate` filters with a layered DPR-aware HTML5 `<canvas>` renderer (`game.js`).
- Added animated volumetric god-rays, undulating water surface wave ribbons, seafloor caustic shimmer, multi-plane depth silhouettes, coral fans, glowing cavern crystals, sunken marble pillars, and hydrothermal vents.
- Added a dynamic volumetric submarine headlamp beam and deep-sea atmospheric lighting in darker biomes while keeping the cached coordinate grid 100% sharp above the ambient vignette.

### 2. Animated Fish & Marine Wildlife
- Added procedural schooling fish with sinusoidal tail-wag animations and submarine scatter reactions.
- Added biome-specific centerpiece wildlife: **Green Sea Turtle** (Shallows), **Gliding Manta Ray** (Kelp Forest & Sunken Ruins), **Pulsing Bioluminescent Jellyfish** (Crystal Caves & Abyssal Trench), and **Glowing Deep-Sea Anglerfish** (Abyssal Trench).
- Added animated swaying kelp stalks, rising ambient bubbles, and drifting marine snow/plankton motes.

### 3. Submarine Movement & Animations
- Procedural submarine sprite with idle buoyancy bobbing, spinning propeller blades scaled to velocity, animated periscope, glowing cabin porthole, and exhaust bubble wakes.
- Smooth cubic-eased orthogonal travel along X then Y with pitch tilting on ascent/descent, turning bubble puffs, miss bump-shake feedback, and celebratory collection bob.
- Equipped upgrades and hull paints render visibly directly on the submarine.

### 4. Treasure Collection Effects
- Animated clam opening, rising gleaming pearls, concentric aqua/gold shockwave rings, 4-point star sparkles, bubble bursts, and floating score pop-ups (`+100`, `+140 STREAK!`, `GOLDEN PEARL!`, `RAINBOW PEARL!`).
- Bonus Golden and Rainbow rounds style all shells on the board uniformly so students always locate targets via coordinate math rather than color cues.

### 5. Sound Effects & Background Music (`audio.js`)
- Zero-dependency procedural Web Audio API engine with independent **SFX** and **Music** toggles and clean iOS Safari gesture unlock.
- Biome-adaptive ambient underwater music sequencer (soft pad chord + plucked marimba/harp melody in each zone's unique musical scale, auto-ducking when paused or backgrounded).
- Procedural SFX for thruster dive whoosh, corner turn chime, resonant underwater sonar ping + echoes, combo-pitched pearl arpeggios, friendly miss bloops, unlock fanfares, and Rush countdown ticks.

### 6. Five Underwater Environments (`biomes.js`)
1. **Sunlit Coral Shallows** (`15m`) — tropical corals, golden sunbeams, sea turtle.
2. **Emerald Kelp Forest** (`65m`) — towering swaying kelp canopy, gliding manta ray.
3. **Bioluminescent Caves** (`180m`) — cavern stalactites, glowing crystal clusters, pulsing jellyfish.
4. **Sunken Atlantis Ruins** (`340m`) — weathered Doric columns, drifting golden dust motes.
5. **Abyssal Midnight Trench** (`620m`) — hydrothermal vents, glowing anglerfish, deep-sea spotlight hunting.

### 7. Unlockable Submarine Upgrades & Hangar
- Persistent `localStorage` Vault (`pearlPatrol.v2.profile`, migrating v1 high scores) tracking lifetime pearls, best scores, unlocked hardware, and hull skins:
  - **Turbo Thrusters** (3 pearls): +35% dive speed + twin thruster pods & golden wake.
  - **Twin Floodlights** (6 pearls): wide dual-beam volumetric floodlight for deep biomes.
  - **Deep-Scan Sonar** (9 pearls): unit-by-unit X/Y step dots on sonar pings + 80pt hint recovery.
  - **Pearl Magnet Scoop** (12 pearls): bow magnetic aura + richer collection bursts + 25% streak bonus.
- Five unlockable hull finishes (**Sunburst Gold**, **Kelp Mint**, **Coral Rose**, **Atlantis Cobalt**, **Biolume Titanium**) selectable in the Submarine Hangar modal.

### 8. Increasing Difficulty Curve
- Scales cleanly from **4 shells** (quadrant mirrors in Zone 1) → **6 shells** (near-axis values in Zone 2) → **8 shells** (adds swapped `(y, x)` traps & axis-aligned `(0, y)`/`(x, 0)` targets in Zone 3) → **10 shells** (adds tight off-by-one neighbor clusters in Zone 4) → **12 shells** (full mastery + abyssal spotlight lighting in Zone 5).

### 9. Chromebook Performance Optimizations
- Offscreen static canvas caches (`bgCache`, `gridCache`) prevent redrawing static terrain and coordinate text every frame.
- Automatic Chromebook/low-core DPR capping (`<= 1.5`), adaptive rolling-FPS governor (auto-stepping to Eco tier below ~40 FPS), capped particle pools (`<= 90`), immediate RAF pause on `document.hidden`, and a manual **Auto / High Visuals / Chromebook Eco** selector in Pause settings.
- Full `prefers-reduced-motion` compliance.

### 10. iPhone Touch Controls
- Ergonomic single-screen portrait layout (`390×844` verified with zero horizontal or vertical overflow) with `viewport-fit=cover` safe-area support and `touch-action: none` on the ocean canvas.
- **Touch-and-Drag Precision Loupe**: dragging across the ocean displays an elevated magnified coordinate pill `(x, y)` above the finger with dashed gold X and aqua Y projection guides so thumbs never block shells.
- **Built-in Touch D-Pad + Dive Dock**: tactile directional pad with press-and-hold stepping, live aim readout, and dedicated Dive button.

## Browser QA Verification

Verified in headless Google Chrome via Playwright + `@axe-core/playwright`:
- **Zero runtime `pageerror` or `console.error`**, zero 404 requests.
- **WCAG 2.1 AA**: `0` Axe accessibility violations.
- **Chromebook (`1366×768`)**: `scrollW=1366, scrollH=768` (exact zero-scroll fit), Eco mode toggle verified.
- **iPhone (`390×844`, `hasTouch: true`)**: `scrollW=390, scrollH=844` (exact zero-scroll fit), touch-drag magnifying loupe dive and D-Pad stepping verified.
- **Gameplay & Progression**: Verified initial `(3, 2)` target, directional miss feedback, keyboard (`Arrow` + `Enter`) diving, SFX & Music toggles, all 5 biomes (`4 → 6 → 8 → 10 → 12` shells), Submarine Hangar upgrades/skins, and 60s Rush mode.
