'use strict';

window.PearlData = (() => {
  const BIOMES = [
    {
      id: 'shallows',
      name: 'Sunlit Coral Shelf',
      shortName: 'Coral Shelf',
      depth: '18m',
      pressure: '2.8 ATM',
      temp: '24.6°C',
      badge: '4 Quadrants',
      tagline: 'Clear sunlit continental shelf with swaying reef ridges and sea turtles.',
      accent: '#5ce1e6',
      bodyTop: '#0d3f54',
      bodyDeep: '#04111d',
      // Realistic underwater light-absorption water column
      oceanStops: ['#2ea6b8', '#15728c', '#0b4461', '#062036'],
      zenithGlow: 'rgba(218, 255, 252, 0.34)',
      rayColor: 'rgba(210, 252, 248, 0.16)',
      causticColor: 'rgba(195, 252, 248, 0.17)',
      fogColor: 'rgba(12, 74, 102, 0.42)',
      farRidge: '#0e4c68',
      midRidge: '#0a3852',
      sandTop: '#24586c',
      sandMid: '#153a4e',
      sandDeep: '#091f30',
      contourColor: 'rgba(150, 232, 242, 0.12)',
      floraColors: ['#1b6b64', '#268072', '#135152'],
      coralPalette: ['#b85c68', '#c87f52', '#7d5a87', '#358e88'],
      ambientDarkness: 0.04,
      shellGlow: 'rgba(165, 248, 242, 0.22)',
      wildlife: {
        fishBack: '#266b85',
        fishBelly: '#cbeff5',
        fishFin: '#e5b869',
        special: 'turtle',
        whaleChance: false,
        jellies: 0,
        fishCount: 12
      },
      scale: [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25],
      padChord: [130.81, 196.0, 246.94],
      difficulty: {
        shellCount: 4,
        allowNearAxis: false,
        allowSwapTrap: false,
        allowAxisTarget: false,
        tightNeighbors: 0,
        currentStrength: 0.15
      }
    },
    {
      id: 'kelp',
      name: 'Monterey Kelp Canyon',
      shortName: 'Kelp Canyon',
      depth: '68m',
      pressure: '7.8 ATM',
      temp: '13.2°C',
      badge: 'Full Grid',
      tagline: 'Cold Pacific giant-kelp cathedral patrolled by oceanic manta rays.',
      accent: '#63d9b4',
      bodyTop: '#0b3b3d',
      bodyDeep: '#031015',
      oceanStops: ['#1c7370', '#0f4e54', '#08303b', '#041621'],
      zenithGlow: 'rgba(195, 248, 224, 0.24)',
      rayColor: 'rgba(170, 238, 210, 0.13)',
      causticColor: 'rgba(148, 232, 200, 0.12)',
      fogColor: 'rgba(9, 54, 62, 0.48)',
      farRidge: '#0b3d44',
      midRidge: '#072a33',
      sandTop: '#1a4a4e',
      sandMid: '#0f3038',
      sandDeep: '#061921',
      contourColor: 'rgba(130, 222, 198, 0.11)',
      floraColors: ['#2a6b48', '#3c8553', '#1c4d3a'],
      coralPalette: ['#b86a42', '#4c8f78', '#a3894c', '#2e6f73'],
      ambientDarkness: 0.12,
      shellGlow: 'rgba(145, 240, 212, 0.24)',
      wildlife: {
        fishBack: '#2d5c6b',
        fishBelly: '#cde6ec',
        fishFin: '#d68249',
        special: 'manta',
        whaleChance: true,
        jellies: 1,
        fishCount: 13
      },
      scale: [293.66, 329.63, 349.23, 440.0, 493.88, 523.25, 587.33, 659.25],
      padChord: [146.83, 220.0, 261.63],
      difficulty: {
        shellCount: 6,
        allowNearAxis: true,
        allowSwapTrap: false,
        allowAxisTarget: false,
        tightNeighbors: 1,
        currentStrength: 0.35
      }
    },
    {
      id: 'crystals',
      name: 'Twilight Mesophotic Cavern',
      shortName: 'Twilight Cave',
      depth: '195m',
      pressure: '20.5 ATM',
      temp: '8.4°C',
      badge: 'Swap Traps + Axes',
      tagline: 'Limestone sea caves lit by mineral veins and translucent moon jellies.',
      accent: '#7ac7ff',
      bodyTop: '#0d294a',
      bodyDeep: '#030a18',
      oceanStops: ['#12446e', '#0a2b50', '#061936', '#030b1c'],
      zenithGlow: 'rgba(155, 220, 255, 0.16)',
      rayColor: 'rgba(130, 206, 255, 0.10)',
      causticColor: 'rgba(128, 208, 255, 0.09)',
      fogColor: 'rgba(7, 28, 56, 0.52)',
      farRidge: '#0a2444',
      midRidge: '#061830',
      sandTop: '#163554',
      sandMid: '#0c2038',
      sandDeep: '#040e1f',
      contourColor: 'rgba(130, 204, 255, 0.11)',
      floraColors: ['#1b4d70', '#2b6b8f', '#143854'],
      coralPalette: ['#4eaac4', '#727db8', '#a3659b', '#3b8c8a'],
      ambientDarkness: 0.24,
      shellGlow: 'rgba(136, 224, 255, 0.30)',
      wildlife: {
        fishBack: '#396d94',
        fishBelly: '#c8ecff',
        fishFin: '#7bd8ff',
        special: 'jellies',
        whaleChance: true,
        jellies: 4,
        fishCount: 9
      },
      scale: [349.23, 392.0, 440.0, 493.88, 523.25, 587.33, 659.25, 783.99],
      padChord: [174.61, 220.0, 261.63],
      difficulty: {
        shellCount: 8,
        allowNearAxis: true,
        allowSwapTrap: true,
        allowAxisTarget: true,
        tightNeighbors: 2,
        currentStrength: 0.5
      }
    },
    {
      id: 'ruins',
      name: 'Sunken Shipwreck Shoal',
      shortName: 'Wreck Shoal',
      depth: '360m',
      pressure: '37.0 ATM',
      temp: '5.1°C',
      badge: 'Dense Reef',
      tagline: 'Weathered timber ribs and encrusted bronze relics on a deep silt plateau.',
      accent: '#e6c27a',
      bodyTop: '#133344',
      bodyDeep: '#040c16',
      oceanStops: ['#164759', '#0c2e3f', '#071c2b', '#030d17'],
      zenithGlow: 'rgba(218, 228, 210, 0.14)',
      rayColor: 'rgba(210, 222, 198, 0.09)',
      causticColor: 'rgba(220, 206, 160, 0.08)',
      fogColor: 'rgba(8, 32, 46, 0.56)',
      farRidge: '#0d2c3b',
      midRidge: '#081f2b',
      sandTop: '#243c44',
      sandMid: '#15272e',
      sandDeep: '#08131a',
      contourColor: 'rgba(218, 198, 146, 0.11)',
      floraColors: ['#1c5957', '#2b7369', '#123e40'],
      coralPalette: ['#9e7d4f', '#4e8a85', '#8c5a4f', '#5c7c94'],
      ambientDarkness: 0.34,
      shellGlow: 'rgba(236, 212, 148, 0.28)',
      wildlife: {
        fishBack: '#476870',
        fishBelly: '#d8e4df',
        fishFin: '#d4ae6a',
        special: 'manta',
        whaleChance: true,
        jellies: 2,
        fishCount: 10
      },
      scale: [220.0, 261.63, 293.66, 329.63, 392.0, 440.0, 493.88, 523.25],
      padChord: [110.0, 164.81, 220.0],
      difficulty: {
        shellCount: 10,
        allowNearAxis: true,
        allowSwapTrap: true,
        allowAxisTarget: true,
        tightNeighbors: 3,
        currentStrength: 0.65
      }
    },
    {
      id: 'abyss',
      name: 'Hadal Hydrothermal Trench',
      shortName: 'Hadal Trench',
      depth: '1,420m',
      pressure: '143 ATM',
      temp: '1.9°C',
      badge: 'Master Dive',
      tagline: 'Black-smoker volcanic chimneys, deep-sea anglerfish, and LED spotlight navigation.',
      accent: '#f09459',
      bodyTop: '#0a1c30',
      bodyDeep: '#02050c',
      oceanStops: ['#081d33', '#051224', '#030a17', '#01040a'],
      zenithGlow: 'rgba(92, 168, 210, 0.06)',
      rayColor: 'rgba(95, 175, 220, 0.05)',
      causticColor: 'rgba(235, 128, 68, 0.08)',
      fogColor: 'rgba(3, 10, 22, 0.65)',
      farRidge: '#071526',
      midRidge: '#050d1a',
      sandTop: '#1c1d24',
      sandMid: '#101218',
      sandDeep: '#05070d',
      contourColor: 'rgba(130, 190, 220, 0.10)',
      floraColors: ['#1b3b4d', '#244d5e', '#102433'],
      coralPalette: ['#ba603b', '#3b8da3', '#8c4c6b', '#b88b48'],
      ambientDarkness: 0.46,
      shellGlow: 'rgba(140, 232, 245, 0.36)',
      wildlife: {
        fishBack: '#26435c',
        fishBelly: '#8cc9dc',
        fishFin: '#e08951',
        special: 'angler',
        whaleChance: false,
        jellies: 3,
        fishCount: 7
      },
      scale: [164.81, 196.0, 246.94, 293.66, 329.63, 392.0, 493.88, 587.33],
      padChord: [82.41, 123.47, 164.81],
      difficulty: {
        shellCount: 12,
        allowNearAxis: true,
        allowSwapTrap: true,
        allowAxisTarget: true,
        tightNeighbors: 4,
        currentStrength: 0.85
      }
    }
  ];

  const UPGRADES = [
    {
      id: 'thrusters',
      name: 'Vectored Azimuth Thrusters',
      unlockPearls: 3,
      short: '+35% Transit Speed',
      description: 'Shrouded twin-duct thrusters accelerate ROV dives and stream fine cavitation wakes.'
    },
    {
      id: 'floodlight',
      name: 'Deep-Sea LED Light Bar',
      unlockPearls: 6,
      short: 'Wide Volumetric Beam',
      description: 'High-lumen 6500K dual LED arrays pierce abyssal silt and illuminate distant bivalves.'
    },
    {
      id: 'sonar',
      name: 'Multibeam Bathymetric Sonar',
      unlockPearls: 9,
      short: 'Step Ticks + 80pt Ping',
      description: 'Projects unit-by-unit X and Y telemetry markers on sonar sweeps and boosts ping recoveries to 80 pts.'
    },
    {
      id: 'magnet',
      name: 'Precision Specimen Sampler',
      unlockPearls: 12,
      short: '+25% Streak Bonus',
      description: 'Upgraded articulated claw & suction sampler amplifies nacre recovery effects and adds +25% streak bonus.'
    }
  ];

  const SKINS = [
    {
      id: 'gold',
      name: 'Research Amber',
      unlockPearls: 0,
      hullTop: '#f3d478',
      hullMid: '#d9982c',
      hullBot: '#7c4814',
      chassis: '#2e3f4f',
      trim: '#d9e6ed',
      accent: '#ff7043',
      swatch: 'linear-gradient(135deg,#f3d478,#d9982c,#7c4814)'
    },
    {
      id: 'mint',
      name: 'NOAA White',
      unlockPearls: 3,
      hullTop: '#eef6f8',
      hullMid: '#b5cdd6',
      hullBot: '#567382',
      chassis: '#243a47',
      trim: '#46c9bf',
      accent: '#e8683a',
      swatch: 'linear-gradient(135deg,#eef6f8,#8ec7cc,#3a6170)'
    },
    {
      id: 'rose',
      name: 'Expedition Copper',
      unlockPearls: 6,
      hullTop: '#f2c2a2',
      hullMid: '#c4714c',
      hullBot: '#612d21',
      chassis: '#2b333d',
      trim: '#9fd8de',
      accent: '#f0c76e',
      swatch: 'linear-gradient(135deg,#f2c2a2,#c4714c,#612d21)'
    },
    {
      id: 'cobalt',
      name: 'Pelagic Navy',
      unlockPearls: 9,
      hullTop: '#9fc5de',
      hullMid: '#3c6e96',
      hullBot: '#18334f',
      chassis: '#1f2d3b',
      trim: '#ebd07f',
      accent: '#5be0d2',
      swatch: 'linear-gradient(135deg,#9fc5de,#3c6e96,#18334f)'
    },
    {
      id: 'abyss',
      name: 'Hadal Titanium',
      unlockPearls: 12,
      hullTop: '#b7c6d4',
      hullMid: '#5c6e7f',
      hullBot: '#212b36',
      chassis: '#151c24',
      trim: '#5ce8e0',
      accent: '#f0864b',
      swatch: 'linear-gradient(135deg,#b7c6d4,#5c6e7f,#1c2630)'
    }
  ];

  const EXPEDITION_PER_BIOME = 3;
  const EXPEDITION_TOTAL = BIOMES.length * EXPEDITION_PER_BIOME;

  return {
    BIOMES,
    UPGRADES,
    SKINS,
    EXPEDITION_PER_BIOME,
    EXPEDITION_TOTAL
  };
})();
