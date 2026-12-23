'use strict';

window.PearlData = (() => {
  const BIOMES = [
    {
      id: 'shallows',
      name: 'Sunlit Coral Shallows',
      shortName: 'Shallows',
      depth: '15m',
      badge: '4 Quadrants',
      tagline: 'Bright tropical reefs and golden sunbeams.',
      accent: '#44e8db',
      bodyTop: '#115878',
      bodyDeep: '#04142b',
      oceanStops: ['#16a3b5', '#0a6a8d', '#073560', '#061a3c'],
      rayColor: 'rgba(150, 255, 240, 0.22)',
      causticColor: 'rgba(148, 255, 246, 0.16)',
      surfaceColor: 'rgba(165, 255, 246, 0.34)',
      farHill: '#0b4a72',
      midHill: '#083258',
      floorColor: '#071b3d',
      floorHighlight: '#13496e',
      coralColors: ['#ff6f8e', '#ffae57', '#e56dd5', '#42e0c8'],
      kelpColors: ['#049c9f', '#19b8a8', '#06758c'],
      ambientDarkness: 0,
      shellGlow: 'rgba(130, 255, 248, 0.24)',
      wildlife: {
        fishColor: '#ffd452',
        fishAccent: '#ff8a3d',
        fishSecondary: '#ff7cb5',
        special: 'turtle',
        jellies: 0,
        fishCount: 10
      },
      scale: [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25],
      padChord: [130.81, 196.0, 246.94],
      difficulty: {
        shellCount: 4,
        allowNearAxis: false,
        allowSwapTrap: false,
        allowAxisTarget: false,
        tightNeighbors: 0,
        currentStrength: 0
      }
    },
    {
      id: 'kelp',
      name: 'Emerald Kelp Forest',
      shortName: 'Kelp Forest',
      depth: '65m',
      badge: 'Full Grid',
      tagline: 'Towering emerald kelp canopies and gliding manta rays.',
      accent: '#5df0b5',
      bodyTop: '#0d5b5b',
      bodyDeep: '#03171d',
      oceanStops: ['#0d8a81', '#075861', '#052f44', '#041426'],
      rayColor: 'rgba(128, 255, 198, 0.18)',
      causticColor: 'rgba(118, 248, 194, 0.13)',
      surfaceColor: 'rgba(138, 255, 214, 0.25)',
      farHill: '#07454d',
      midHill: '#062f3b',
      floorColor: '#051926',
      floorHighlight: '#0c4749',
      coralColors: ['#ff8b59', '#61e6b5', '#ffd166', '#46b8b0'],
      kelpColors: ['#0c8f73', '#1fb588', '#096b5e'],
      ambientDarkness: 0.08,
      shellGlow: 'rgba(122, 255, 210, 0.26)',
      wildlife: {
        fishColor: '#ff9642',
        fishAccent: '#ffe27a',
        fishSecondary: '#86f2d8',
        special: 'manta',
        jellies: 1,
        fishCount: 11
      },
      scale: [293.66, 329.63, 349.23, 440.0, 493.88, 523.25, 587.33, 659.25],
      padChord: [146.83, 220.0, 261.63],
      difficulty: {
        shellCount: 6,
        allowNearAxis: true,
        allowSwapTrap: false,
        allowAxisTarget: false,
        tightNeighbors: 1,
        currentStrength: 0.25
      }
    },
    {
      id: 'crystals',
      name: 'Bioluminescent Caves',
      shortName: 'Crystal Caves',
      depth: '180m',
      badge: 'Swap Traps + Axes',
      tagline: 'Glowing crystal grottos filled with pulsing jellyfish.',
      accent: '#78d8ff',
      bodyTop: '#12386c',
      bodyDeep: '#040c22',
      oceanStops: ['#0d528a', '#083164', '#061a42', '#030b24'],
      rayColor: 'rgba(116, 220, 255, 0.16)',
      causticColor: 'rgba(124, 218, 255, 0.12)',
      surfaceColor: 'rgba(130, 224, 255, 0.18)',
      farHill: '#092554',
      midHill: '#06193d',
      floorColor: '#040d26',
      floorHighlight: '#1c4b85',
      coralColors: ['#60efff', '#a68cff', '#ff79d1', '#54f0c8'],
      kelpColors: ['#1b6ea8', '#3c8bd4', '#164b7d'],
      ambientDarkness: 0.2,
      shellGlow: 'rgba(120, 232, 255, 0.34)',
      wildlife: {
        fishColor: '#7be7ff',
        fishAccent: '#d6a4ff',
        fishSecondary: '#73ffd9',
        special: 'jellies',
        jellies: 4,
        fishCount: 8
      },
      scale: [349.23, 392.0, 440.0, 493.88, 523.25, 587.33, 659.25, 783.99],
      padChord: [174.61, 220.0, 261.63],
      difficulty: {
        shellCount: 8,
        allowNearAxis: true,
        allowSwapTrap: true,
        allowAxisTarget: true,
        tightNeighbors: 2,
        currentStrength: 0.45
      }
    },
    {
      id: 'ruins',
      name: 'Sunken Atlantis Ruins',
      shortName: 'Sunken Ruins',
      depth: '340m',
      badge: 'Dense Reef',
      tagline: 'Ancient marble pillars and drifting golden relics.',
      accent: '#ffd46e',
      bodyTop: '#164962',
      bodyDeep: '#051120',
      oceanStops: ['#125a70', '#0a3852', '#062038', '#030e1e'],
      rayColor: 'rgba(255, 224, 148, 0.16)',
      causticColor: 'rgba(255, 220, 142, 0.12)',
      surfaceColor: 'rgba(162, 235, 240, 0.2)',
      farHill: '#0c354c',
      midHill: '#082538',
      floorColor: '#051221',
      floorHighlight: '#27596e',
      coralColors: ['#ffcf6e', '#5ce0d8', '#ff8c78', '#98d6ff'],
      kelpColors: ['#137a7e', '#2ea89c', '#0d5662'],
      ambientDarkness: 0.28,
      shellGlow: 'rgba(255, 226, 138, 0.34)',
      wildlife: {
        fishColor: '#ffd670',
        fishAccent: '#5cf2e2',
        fishSecondary: '#ffa175',
        special: 'manta',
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
      name: 'Abyssal Midnight Trench',
      shortName: 'Abyssal Trench',
      depth: '620m',
      badge: 'Master Dive',
      tagline: 'Thermal vents, lanternfish, and deep-sea spotlight hunting.',
      accent: '#ff9b54',
      bodyTop: '#0b2242',
      bodyDeep: '#020611',
      oceanStops: ['#092548', '#051630', '#030c1f', '#01040c'],
      rayColor: 'rgba(92, 210, 255, 0.09)',
      causticColor: 'rgba(255, 145, 72, 0.11)',
      surfaceColor: 'rgba(84, 190, 240, 0.1)',
      farHill: '#06152e',
      midHill: '#040e21',
      floorColor: '#020714',
      floorHighlight: '#36211c',
      coralColors: ['#ff7d47', '#4cf2ff', '#ff57a8', '#ffcf5c'],
      kelpColors: ['#124566', '#1e6980', '#0e2f4a'],
      ambientDarkness: 0.44,
      shellGlow: 'rgba(110, 245, 255, 0.44)',
      wildlife: {
        fishColor: '#4cf2ff',
        fishAccent: '#ff964f',
        fishSecondary: '#ff6eb4',
        special: 'angler',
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
      name: 'Turbo Thrusters',
      unlockPearls: 3,
      short: '+35% Dive Speed',
      description: 'Twin hydrodynamic jet pods speed up every dive and leave a golden bubble wake.'
    },
    {
      id: 'floodlight',
      name: 'Twin Floodlights',
      unlockPearls: 6,
      short: 'Wide Abyssal Beam',
      description: 'Dual wide-angle halogen beams illuminate deep trenches and brighten nearby shells.'
    },
    {
      id: 'sonar',
      name: 'Deep-Scan Sonar',
      unlockPearls: 9,
      short: 'Step Hops + 80pt Hint',
      description: 'Marks unit-by-unit X and Y steps on sonar pings and boosts hint-assisted pearls to 80 pts.'
    },
    {
      id: 'magnet',
      name: 'Pearl Magnet Scoop',
      unlockPearls: 12,
      short: '+25% Streak Bonus',
      description: 'Magnetic bow field creates richer pearl bursts and adds +25% bonus points on streaks.'
    }
  ];

  const SKINS = [
    {
      id: 'gold',
      name: 'Sunburst Gold',
      unlockPearls: 0,
      hullTop: '#fff48c',
      hullMid: '#ffc830',
      hullBot: '#e45c22',
      trim: '#8ef5ef',
      fin: '#ff6d3d',
      highlight: '#fff9b8',
      swatch: 'linear-gradient(135deg,#fff48c,#ffae1f,#e45c22)'
    },
    {
      id: 'mint',
      name: 'Kelp Mint',
      unlockPearls: 3,
      hullTop: '#b8ffea',
      hullMid: '#3be3b8',
      hullBot: '#0f7e78',
      trim: '#fff199',
      fin: '#ff8a54',
      highlight: '#dcfff5',
      swatch: 'linear-gradient(135deg,#b8ffea,#3be3b8,#0f7e78)'
    },
    {
      id: 'rose',
      name: 'Coral Rose',
      unlockPearls: 6,
      hullTop: '#ffd6e7',
      hullMid: '#ff70ad',
      hullBot: '#a32878',
      trim: '#9ef9ff',
      fin: '#ffd659',
      highlight: '#ffe8f2',
      swatch: 'linear-gradient(135deg,#ffd6e7,#ff70ad,#a32878)'
    },
    {
      id: 'cobalt',
      name: 'Atlantis Cobalt',
      unlockPearls: 9,
      hullTop: '#b8ecff',
      hullMid: '#37a4ff',
      hullBot: '#154494',
      trim: '#ffe073',
      fin: '#5cf2d6',
      highlight: '#e0f7ff',
      swatch: 'linear-gradient(135deg,#b8ecff,#37a4ff,#154494)'
    },
    {
      id: 'abyss',
      name: 'Biolume Titanium',
      unlockPearls: 12,
      hullTop: '#d7e6f5',
      hullMid: '#567494',
      hullBot: '#1d2d47',
      trim: '#54fff0',
      fin: '#ff7b47',
      highlight: '#96fff6',
      swatch: 'linear-gradient(135deg,#7ef9ff,#4e6e91,#18263d)'
    }
  ];

  const EXPEDITION_PER_BIOME = 3;
  const EXPEDITION_TOTAL = BIOMES.length * EXPEDITION_PER_BIOME; // 15 pearls across 5 biomes

  return {
    BIOMES,
    UPGRADES,
    SKINS,
    EXPEDITION_PER_BIOME,
    EXPEDITION_TOTAL
  };
})();
