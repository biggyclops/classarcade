# Pearl Patrol — Upgrade Documentation

Branch: `helium/pearl-patrol-upgrades`  
Scope: `public/games/pearl-patrol/` (plus 1-line catalog description sync in `src/generated-games.json`)

## Design Direction: Realistic Oceanographic Research Submersible

To set Pearl Patrol apart visually and mechanically from other arcade-styled games in ClassArcade, the game has been reimagined as a **realistic deep-sea bathymetric exploration simulator** inspired by real oceanographic research submersibles (*DSV Alvin* / *Triton 36000/2*):

- **Photorealistic water column & Snell's Window lighting** with depth-accurate light absorption, bathymetric depth-chart contour lines, textured sandy/rocky seabed geology, and underwater atmospheric haze.
- **Triton/Alvin-inspired Research Submersible (DSV)** featuring a cylindrical composite pressure hull, hemispherical acrylic bow viewport with interior console glow, landing skids, shrouded azimuth thruster, 6500K LED floodlight beam, and an **articulated hydraulic specimen arm** that extends to recover pearls.
- **Natural calcareous bivalve clams & photorealistic Fresnel-shaded pearls** (Natural Akoya, South Sea Gold, and Tahitian Black Peacock varieties) replacing cartoon pink clam sprites.
- **Countershaded realistic marine wildlife** with depth parallax, including schooling reef fish, a sweeping green sea turtle, oceanic manta rays, translucent deep-sea moon jellyfish, a glowing hadal anglerfish, and a distant deep-water humpback whale silhouette.
- **Submersible Navigation Console HUD** with live depth/pressure/temperature telemetry (`18m • 2.8 ATM • 24.6°C` down to `1,420m • 143 ATM • 1.9°C`), compass-pearl header emblem, and brushed dark-titanium bezel framing.

## Educational Coordinate-Plane Mechanics Preserved

- **Four-quadrant Cartesian bathymetric chart**: exact integer lattice `x ∈ [-6, 6]`, `y ∈ [-4, 4]` centered at `(0, 0)`.
- **Color-coded nautical axes**: warm gold X-axis (`X ↔ Across`) and aqua-cyan Y-axis (`Y ↕ Up/down`) with high-contrast dark-stroked numerals guaranteed legible across all five depth zones.
- **Origin-anchored orthogonal navigation**: every dive launches from `(0, 0)`, traverses horizontally to `(x, 0)` (displaying a `(x, 0)` corner checkpoint badge), then moves vertically to `(x, y)`.
- **Diagnostic mathematical feedback**: wrong picks report the chosen ordered pair, explicitly catch swapped-axis `(y, x)` errors, provide directional step guidance, and auto-trigger active Sonar Ping after two misses.
- **Both modes preserved**: **Expedition** (15 specimens across 5 depth zones) and **60s Rush** (descending deeper every 3 recoveries).

## All 10 Upgrade Areas

1. **Underwater Graphics & Lighting**: Offscreen-cached multi-layer ocean depth gradients, Snell's Window surface refraction, dual-layer caustic wave shimmer, bathymetric contours, sediment grain, gorgonian fans, sunken shipwreck ribs, black-smoker vents, and volumetric LED floodlight beams with illuminated marine snow.
2. **Animated Fish & Marine Wildlife**: Countershaded schooling fish with depth parallax & thruster scatter reactions, sea turtle, oceanic manta ray, translucent moon jellyfish, glowing anglerfish, and distant humpback whale silhouette.
3. **Submarine Movement & Animations**: Eased X-then-Y transit, pitch banking, spinning shrouded thruster blades, cavitation wake bubbles, bump-shake feedback on miss, and an extending hydraulic specimen claw on arrival.
4. **Treasure Collection Effects**: Natural bivalve valve parting, rising photorealistic pearl, acoustic pressure rings, cavitation micro-bubbles, shimmering nacre glints, and telemetry score pop-ups. Bonus rounds dress all bivalves uniformly so students always locate targets via coordinate math.
5. **Sound Effects & Hydrophone Music (`audio.js`)**: Procedural Web Audio API soundscape featuring a looped brown-noise deep-ocean hydrophone bed, occasional distant whale calls in deep canyons, biome-adaptive ambient scales, metallic active-sonar echoes, thruster spool-up, hydraulic claw scoop, and Rush countdown ticks. Independent SFX and Music toggles with clean iOS Safari unlock.
6. **Five Realistic Underwater Depth Zones (`biomes.js`)**:
   - **Sunlit Coral Shelf** (`18m • 2.8 ATM`)
   - **Monterey Kelp Canyon** (`68m • 7.8 ATM`)
   - **Twilight Mesophotic Cavern** (`195m • 20.5 ATM`)
   - **Sunken Shipwreck Shoal** (`360m • 37.0 ATM`)
   - **Hadal Hydrothermal Trench** (`1,420m • 143 ATM`)
7. **Unlockable Submersible Equipment & Liveries**: Persistent `localStorage` Specimen Vault (`pearlPatrol.v2.profile`, migrating v1 high scores) unlocking **Vectored Azimuth Thrusters** (3 pearls), **Deep-Sea LED Light Bar** (6 pearls), **Multibeam Bathymetric Sonar** (9 pearls), **Precision Specimen Sampler** (12 pearls), and 5 hull liveries (`Research Amber`, `NOAA White`, `Expedition Copper`, `Pelagic Navy`, `Hadal Titanium`).
8. **Increasing Difficulty**: Scales smoothly from **4** → **6** → **8** → **10** → **12** bivalves, progressively introducing near-axis points, swapped `(y, x)` traps, axis-aligned `(0, y)`/`(x, 0)` waypoints, tight off-by-one neighbor clusters, and hadal darkness illuminated by the DSV's LED beam.
9. **Chromebook Performance**: Offscreen `bgCache` & `gridCache`, automatic Chromebook DPR capping (`<= 1.5`), adaptive rolling-FPS governor, capped particle pools (`<= 90`), RAF pause on `document.hidden`, manual **Auto / High Visuals / Chromebook Eco** selector, and `prefers-reduced-motion` support.
10. **iPhone Touch Controls**: Zero-scroll `390×844` portrait layout with safe-area insets, `touch-action: none` canvas, **Touch-and-Drag Precision Loupe** elevated above the thumb with dashed X/Y projection guides, and a built-in **Touch D-Pad + Dive** bar.

## Browser QA Verification

Verified via Playwright + `@axe-core/playwright` in Google Chrome:
- **Zero console errors, zero `pageerror`, zero 404 requests.**
- **WCAG 2.1 AA**: `0` Axe accessibility violations.
- **Chromebook (`1366×768`)**: exact zero-scroll fit (`scrollW=1366, scrollH=768`).
- **iPhone (`390×844`, `hasTouch: true`)**: exact zero-scroll fit (`scrollW=390, scrollH=844`), touch-drag loupe dive and D-Pad stepping verified.
- **Production Build**: `npm run build` passes cleanly with zero modifications to other games.
