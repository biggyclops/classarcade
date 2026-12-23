'use strict';

window.AngrySlopeData = (() => {
  const WORLDS = [
    {
      id: 'meadow',
      name: 'Barnyard Meadows',
      concept: 'Slope m = rise / run',
      skyTop: '#2a85c9',
      skyMid: '#7bcbf0',
      skyBot: '#e3f5cb',
      farHill: '#4c9646',
      nearHill: '#63b349',
      groundTop: '#5ca83b',
      groundMid: '#8a5d32',
      groundBot: '#4f3319',
      accent: '#ff7043'
    },
    {
      id: 'quarry',
      name: 'Sunset Stone Quarry',
      concept: 'Slope-Intercept y = mx + b',
      skyTop: '#3e3d75',
      skyMid: '#c46b5c',
      skyBot: '#f5be78',
      farHill: '#6b4952',
      nearHill: '#543c44',
      groundTop: '#7a7052',
      groundMid: '#5c4b3c',
      groundBot: '#332820',
      accent: '#ffca47'
    },
    {
      id: 'ironpeak',
      name: 'Iron Peak Citadel',
      concept: 'Parallel & Perpendicular Slopes',
      skyTop: '#162947',
      skyMid: '#2d517a',
      skyBot: '#8cb3cf',
      farHill: '#243a54',
      nearHill: '#1d2f45',
      groundTop: '#4c6670',
      groundMid: '#37424d',
      groundBot: '#1d242b',
      accent: '#5ce1e6'
    }
  ];

  const BIRDS = {
    red: {
      id: 'red',
      name: 'Red Striker',
      color: '#e5392c',
      light: '#ff8a6b',
      belly: '#ffebd2',
      desc: 'Balanced striker. Smashes wood & glass, pops pigs behind walls, and ricochets cleanly off bumpers.',
      pierce: 2,
      blast: 0,
      damage: 2
    },
    chuck: {
      id: 'chuck',
      name: 'Volt Dash',
      color: '#f5be2e',
      light: '#fff08a',
      belly: '#fff9de',
      desc: 'High-velocity piercer. Slices straight through up to 4 wood/glass blocks along y = mx + b!',
      pierce: 4,
      blast: 0,
      damage: 2
    },
    bomb: {
      id: 'bomb',
      name: 'Boomer Bomb',
      color: '#2e3640',
      light: '#647282',
      belly: '#a3aeb8',
      desc: 'Detonates on solid impact with a heavy shockwave that shatters stone walls and nearby pigs!',
      pierce: 1,
      blast: 2.35,
      damage: 4
    }
  };

  // Grid spans x: [0..14], y: [0..9] (y=0 is solid ground).
  // Blocks: { x, y, w, h, mat: 'wood'|'glass'|'stone'|'tnt'|'bumper' } (bottom-left at x,y? No — center cx, cy in grid units!)
  // Using center (cx, cy) and full width (w) & height (h) in grid units makes physics & level design super exact!
  const LEVELS = [
    // ================= WORLD 1: PURE SLOPE m (fixed tower b) =================
    {
      id: 1,
      world: 0,
      title: 'Timber Outpost',
      mode: 'slope',
      lockB: true,
      defaultB: 1,
      defaultRise: 1,
      defaultRun: 3,
      birds: ['red', 'red', 'chuck'],
      hint: 'Start at (0, 1) and aim for the cheeky pig at (6, 4). Rise = 4 - 1 = 3, Run = 6 -> simplify to 1/2!',
      solution: 'm = 1/2 (from (0, 1) through (6, 4))',
      blocks: [
        { cx: 6.0, cy: 0.75, w: 0.45, h: 1.5, mat: 'wood' },
        { cx: 8.6, cy: 0.75, w: 0.45, h: 1.5, mat: 'wood' },
        { cx: 7.3, cy: 1.72, w: 3.2, h: 0.44, mat: 'wood' },
        { cx: 6.0, cy: 2.6, w: 0.45, h: 1.32, mat: 'glass' },
        { cx: 8.6, cy: 2.6, w: 0.45, h: 1.32, mat: 'wood' },
        { cx: 7.3, cy: 3.46, w: 3.2, h: 0.4, mat: 'wood' }
      ],
      pigs: [
        { cx: 6.0, cy: 4.0, kind: 'minion' },
        { cx: 7.3, cy: 2.28, kind: 'minion' }
      ]
    },
    {
      id: 2,
      world: 0,
      title: 'Glass Greenhouse',
      mode: 'slope',
      lockB: true,
      defaultB: 0,
      defaultRise: 1,
      defaultRun: 4,
      birds: ['chuck', 'red', 'red'],
      hint: 'Both pigs line up from (0, 0) through (3, 2) and (6, 4)! Try slope m = 2/3 with Volt Dash to skewer both!',
      solution: 'm = 2/3 (y = (2/3)x hits (3,2), (6,4), and (9,6))',
      blocks: [
        { cx: 3.0, cy: 0.75, w: 0.45, h: 1.5, mat: 'wood' },
        { cx: 3.0, cy: 1.7, w: 1.8, h: 0.4, mat: 'glass' },
        { cx: 6.0, cy: 1.5, w: 0.45, h: 3.0, mat: 'wood' },
        { cx: 8.4, cy: 1.5, w: 0.45, h: 3.0, mat: 'wood' },
        { cx: 7.2, cy: 3.2, w: 3.0, h: 0.42, mat: 'glass' },
        { cx: 9.0, cy: 4.5, w: 0.85, h: 0.85, mat: 'tnt' },
        { cx: 9.0, cy: 1.9, w: 0.5, h: 3.8, mat: 'wood' }
      ],
      pigs: [
        { cx: 3.0, cy: 2.25, kind: 'minion' },
        { cx: 6.0, cy: 3.8, kind: 'minion' },
        { cx: 7.6, cy: 0.4, kind: 'minion' }
      ]
    },
    {
      id: 3,
      world: 0,
      title: 'High Tower Dive',
      mode: 'slope',
      lockB: true,
      defaultB: 7,
      defaultRise: 0,
      defaultRun: 1,
      birds: ['red', 'bomb', 'red'],
      hint: 'Launch tower is up at (0, 7)! Use a NEGATIVE slope: down 4, right 8 -> m = -1/2 hits the TNT crate at (8, 3)!',
      solution: 'm = -1/2 (y = -1/2 x + 7 strikes TNT at (8, 3))',
      blocks: [
        { cx: 6.4, cy: 1.2, w: 0.48, h: 2.4, mat: 'wood' },
        { cx: 9.6, cy: 1.2, w: 0.48, h: 2.4, mat: 'wood' },
        { cx: 8.0, cy: 2.6, w: 3.8, h: 0.42, mat: 'wood' },
        { cx: 8.0, cy: 3.25, w: 0.85, h: 0.85, mat: 'tnt' },
        { cx: 6.6, cy: 3.65, w: 0.42, h: 1.7, mat: 'glass' },
        { cx: 9.4, cy: 3.65, w: 0.42, h: 1.7, mat: 'glass' },
        { cx: 8.0, cy: 4.7, w: 3.4, h: 0.4, mat: 'wood' }
      ],
      pigs: [
        { cx: 8.0, cy: 0.42, kind: 'foreman' },
        { cx: 7.0, cy: 5.3, kind: 'minion' },
        { cx: 9.0, cy: 5.3, kind: 'minion' }
      ]
    },
    {
      id: 4,
      world: 0,
      title: 'Twin Silo Collapse',
      mode: 'slope',
      lockB: true,
      defaultB: 2,
      defaultRise: 0,
      defaultRun: 1,
      birds: ['chuck', 'bomb', 'red', 'red'],
      hint: 'From (0, 2), steep slope m = 1/2 hits the upper TNT at (8, 6), while negative slope m = -1/6 sweeps the ground floor!',
      solution: 'm = 1/2 hits TNT at (8, 6); m = 1/4 hits mid-floor at (8, 4)',
      blocks: [
        { cx: 6.4, cy: 1.25, w: 0.45, h: 2.5, mat: 'wood' },
        { cx: 9.6, cy: 1.25, w: 0.45, h: 2.5, mat: 'wood' },
        { cx: 8.0, cy: 2.7, w: 3.8, h: 0.42, mat: 'wood' },
        { cx: 6.6, cy: 3.9, w: 0.45, h: 2.0, mat: 'wood' },
        { cx: 9.4, cy: 3.9, w: 0.45, h: 2.0, mat: 'wood' },
        { cx: 8.0, cy: 5.1, w: 3.5, h: 0.42, mat: 'wood' },
        { cx: 8.0, cy: 5.75, w: 0.85, h: 0.85, mat: 'tnt' },
        { cx: 11.4, cy: 1.25, w: 0.45, h: 2.5, mat: 'glass' },
        { cx: 11.4, cy: 2.7, w: 1.8, h: 0.4, mat: 'wood' }
      ],
      pigs: [
        { cx: 8.0, cy: 0.42, kind: 'minion' },
        { cx: 8.0, cy: 3.3, kind: 'foreman' },
        { cx: 11.4, cy: 3.3, kind: 'minion' }
      ]
    },

    // ================= WORLD 2: SLOPE-INTERCEPT y = mx + b =================
    {
      id: 5,
      world: 1,
      title: 'Over the Stone Wall',
      mode: 'intercept',
      lockB: false,
      defaultB: 2,
      defaultRise: 0,
      defaultRun: 1,
      birds: ['red', 'chuck', 'bomb'],
      hint: 'A heavy stone wall blocks low shots! Raise y-intercept to b = 6 and dive with slope m = -1/3 through the glass window into the TNT at (9, 3)!',
      solution: 'y = (-1/3)x + 6 clears the stone wall and hits TNT at (9, 3)',
      blocks: [
        // Front protective stone wall at x=5, height 3.4
        { cx: 5.0, cy: 1.7, w: 0.8, h: 3.4, mat: 'stone' },
        // Inner fort
        { cx: 7.4, cy: 1.2, w: 0.45, h: 2.4, mat: 'wood' },
        { cx: 10.6, cy: 1.2, w: 0.45, h: 2.4, mat: 'wood' },
        { cx: 9.0, cy: 2.6, w: 3.8, h: 0.42, mat: 'wood' },
        { cx: 7.5, cy: 3.6, w: 0.35, h: 1.6, mat: 'glass' },
        { cx: 9.0, cy: 3.25, w: 0.85, h: 0.85, mat: 'tnt' },
        { cx: 10.5, cy: 3.6, w: 0.45, h: 1.6, mat: 'wood' },
        { cx: 9.0, cy: 4.6, w: 3.5, h: 0.42, mat: 'wood' }
      ],
      pigs: [
        { cx: 9.0, cy: 0.42, kind: 'foreman' },
        { cx: 9.0, cy: 5.2, kind: 'minion' }
      ]
    },
    {
      id: 6,
      world: 1,
      title: 'Double-Decker Keep',
      mode: 'intercept',
      lockB: false,
      defaultB: 1,
      defaultRise: 0,
      defaultRun: 1,
      birds: ['chuck', 'bomb', 'red'],
      hint: 'Try a zero-slope horizontal sweep (m = 0, b = 5) across the upper glass gallery, or diagonal y = (1/2)x + 1 into the lower core!',
      solution: 'y = 5 (m = 0, b = 5) sweeps the top deck; y = (1/2)x + 1 hits (8, 5)',
      blocks: [
        { cx: 6.2, cy: 1.2, w: 0.45, h: 2.4, mat: 'wood' },
        { cx: 10.2, cy: 1.2, w: 0.45, h: 2.4, mat: 'wood' },
        { cx: 8.2, cy: 2.6, w: 4.6, h: 0.42, mat: 'stone' },
        { cx: 6.4, cy: 3.9, w: 0.38, h: 2.2, mat: 'glass' },
        { cx: 10.0, cy: 3.9, w: 0.38, h: 2.2, mat: 'glass' },
        { cx: 8.2, cy: 5.2, w: 4.2, h: 0.42, mat: 'wood' },
        { cx: 8.2, cy: 1.0, w: 0.85, h: 0.85, mat: 'tnt' }
      ],
      pigs: [
        { cx: 7.2, cy: 3.22, kind: 'minion' },
        { cx: 9.2, cy: 3.22, kind: 'minion' },
        { cx: 8.2, cy: 5.8, kind: 'foreman' }
      ]
    },
    {
      id: 7,
      world: 1,
      title: 'Bridge Sabotage',
      mode: 'intercept',
      lockB: false,
      defaultB: 4,
      defaultRise: 0,
      defaultRun: 1,
      birds: ['bomb', 'red', 'chuck'],
      hint: 'Both TNT bridge piers sit at (6, 1) and (11, 1)! Adjust b and negative slope m (like y = (-1/2)x + 4) to drop the whole trestle!',
      solution: 'y = (-1/2)x + 4 hits left pier TNT (6, 1); y = (-1/3)x + 5 hits right pier',
      blocks: [
        // Left & right TNT piers supporting a huge upper bridge
        { cx: 6.0, cy: 0.6, w: 0.85, h: 0.85, mat: 'tnt' },
        { cx: 6.0, cy: 1.8, w: 0.5, h: 1.6, mat: 'wood' },
        { cx: 11.0, cy: 0.6, w: 0.85, h: 0.85, mat: 'tnt' },
        { cx: 11.0, cy: 1.8, w: 0.5, h: 1.6, mat: 'wood' },
        // Bridge deck
        { cx: 8.5, cy: 2.82, w: 6.2, h: 0.44, mat: 'wood' },
        { cx: 7.2, cy: 3.9, w: 0.45, h: 1.7, mat: 'wood' },
        { cx: 9.8, cy: 3.9, w: 0.45, h: 1.7, mat: 'wood' },
        { cx: 8.5, cy: 4.95, w: 3.4, h: 0.42, mat: 'wood' }
      ],
      pigs: [
        { cx: 8.5, cy: 0.42, kind: 'minion' },
        { cx: 8.5, cy: 3.44, kind: 'foreman' },
        { cx: 7.4, cy: 5.56, kind: 'minion' },
        { cx: 9.6, cy: 5.56, kind: 'minion' }
      ]
    },
    {
      id: 8,
      world: 1,
      title: "Foreman's Citadel",
      mode: 'intercept',
      lockB: false,
      defaultB: 3,
      defaultRise: 0,
      defaultRun: 1,
      birds: ['chuck', 'bomb', 'red', 'bomb'],
      hint: 'Thread Volt Dash at y = (-1/2)x + 8 into the high TNT at (10, 3), or use Boomer Bomb at y = (1/4)x + 2 against the stone gate!',
      solution: 'y = (-1/2)x + 8 strikes upper TNT at (10, 3)',
      blocks: [
        { cx: 6.0, cy: 1.4, w: 0.72, h: 2.8, mat: 'stone' },
        { cx: 11.4, cy: 1.4, w: 0.72, h: 2.8, mat: 'stone' },
        { cx: 8.7, cy: 3.0, w: 6.2, h: 0.44, mat: 'wood' },
        { cx: 7.2, cy: 4.1, w: 0.42, h: 1.8, mat: 'glass' },
        { cx: 10.2, cy: 4.1, w: 0.42, h: 1.8, mat: 'wood' },
        { cx: 8.7, cy: 5.2, w: 3.8, h: 0.44, mat: 'wood' },
        { cx: 10.0, cy: 3.65, w: 0.85, h: 0.85, mat: 'tnt' },
        { cx: 7.5, cy: 0.8, w: 0.85, h: 0.85, mat: 'tnt' }
      ],
      pigs: [
        { cx: 9.2, cy: 0.42, kind: 'foreman' },
        { cx: 8.4, cy: 3.62, kind: 'minion' },
        { cx: 8.7, cy: 5.85, kind: 'king' }
      ]
    },

    // ================= WORLD 3: PARALLEL & PERPENDICULAR SLOPES =================
    {
      id: 9,
      world: 2,
      title: 'Parallel Stone Chute',
      mode: 'ricochet',
      lockB: false,
      defaultB: 1,
      defaultRise: 0,
      defaultRun: 1,
      birds: ['chuck', 'red', 'bomb'],
      guideLine: { m: 0.5, b: 3.2, label: 'Chute slope m = 1/2' },
      hint: 'Parallel lines have the SAME slope! Match the stone chute slope m = 1/2 and set b = 2 to thread cleanly into the TNT at (8, 6)!',
      solution: 'Parallel slope m = 1/2, b = 2 -> y = (1/2)x + 2 threads right into (8, 6)',
      blocks: [
        // Parallel upper & lower stone chute barriers along m = 1/2
        { cx: 4.0, cy: 5.4, w: 1.6, h: 0.55, mat: 'stone' },
        { cx: 6.0, cy: 6.4, w: 1.6, h: 0.55, mat: 'stone' },
        { cx: 4.0, cy: 2.2, w: 1.6, h: 0.55, mat: 'stone' },
        { cx: 6.0, cy: 3.2, w: 1.6, h: 0.55, mat: 'stone' },
        // Target fort behind chute
        { cx: 8.0, cy: 2.6, w: 0.5, h: 5.2, mat: 'wood' },
        { cx: 11.2, cy: 2.6, w: 0.5, h: 5.2, mat: 'wood' },
        { cx: 9.6, cy: 5.4, w: 3.8, h: 0.44, mat: 'wood' },
        { cx: 8.4, cy: 6.05, w: 0.85, h: 0.85, mat: 'tnt' }
      ],
      pigs: [
        { cx: 9.6, cy: 0.42, kind: 'foreman' },
        { cx: 10.2, cy: 6.02, kind: 'minion' }
      ]
    },
    {
      id: 10,
      world: 2,
      title: 'Perpendicular Ricochet',
      mode: 'ricochet',
      lockB: false,
      defaultB: 4,
      defaultRise: 1,
      defaultRun: 3,
      birds: ['red', 'red', 'bomb'],
      hint: 'A Steel ⊥ Bumper hangs at (6, 7)! Hit it with slope m = 1/2 (b = 4) and your bird ricochets at perpendicular slope m⊥ = -2 straight into the TNT at (8, 3)!',
      solution: 'y = (1/2)x + 4 hits ⊥ bumper (6, 7) -> reflects at m⊥ = -2 into (8, 3)',
      blocks: [
        // Tall indestructible stone shield blocking direct shots
        { cx: 5.8, cy: 2.4, w: 0.9, h: 4.8, mat: 'stone' },
        // Overhead Perpendicular Steel Deflector Bumper at (6, 7)
        { cx: 6.0, cy: 7.0, w: 1.6, h: 0.55, mat: 'bumper' },
        // Protected pig bunker behind shield
        { cx: 7.0, cy: 1.2, w: 0.45, h: 2.4, mat: 'wood' },
        { cx: 10.4, cy: 1.2, w: 0.45, h: 2.4, mat: 'wood' },
        { cx: 8.7, cy: 2.6, w: 4.0, h: 0.42, mat: 'wood' },
        { cx: 8.0, cy: 3.25, w: 0.85, h: 0.85, mat: 'tnt' },
        { cx: 9.5, cy: 3.6, w: 0.42, h: 1.6, mat: 'glass' }
      ],
      pigs: [
        { cx: 8.7, cy: 0.42, kind: 'foreman' },
        { cx: 9.6, cy: 4.8, kind: 'minion' }
      ]
    },
    {
      id: 11,
      world: 2,
      title: 'Twin Deflector Vault',
      mode: 'ricochet',
      lockB: false,
      defaultB: 2,
      defaultRise: 1,
      defaultRun: 2,
      birds: ['red', 'chuck', 'bomb', 'red'],
      hint: 'Hit the ⊥ Bumper at (5, 7) with slope m = 1 (b = 2) -> bounces perpendicular at m⊥ = -1 right down onto the vault TNT at (9, 3)!',
      solution: 'y = 1x + 2 hits ⊥ bumper (5, 7) -> reflects at m⊥ = -1 into (9, 3)',
      blocks: [
        { cx: 5.5, cy: 2.5, w: 0.9, h: 5.0, mat: 'stone' },
        { cx: 5.0, cy: 7.0, w: 1.6, h: 0.55, mat: 'bumper' },
        { cx: 7.4, cy: 1.2, w: 0.45, h: 2.4, mat: 'wood' },
        { cx: 10.8, cy: 1.2, w: 0.45, h: 2.4, mat: 'wood' },
        { cx: 9.1, cy: 2.6, w: 4.0, h: 0.42, mat: 'wood' },
        { cx: 9.0, cy: 3.25, w: 0.85, h: 0.85, mat: 'tnt' },
        { cx: 12.2, cy: 1.2, w: 0.45, h: 2.4, mat: 'glass' },
        { cx: 11.5, cy: 2.6, w: 2.0, h: 0.42, mat: 'wood' }
      ],
      pigs: [
        { cx: 9.0, cy: 0.42, kind: 'foreman' },
        { cx: 11.6, cy: 0.42, kind: 'minion' },
        { cx: 11.5, cy: 3.22, kind: 'foreman' }
      ]
    },
    {
      id: 12,
      world: 2,
      title: "King Pig's Grand Castle",
      mode: 'ricochet',
      lockB: false,
      defaultB: 5,
      defaultRise: 0,
      defaultRun: 1,
      birds: ['red', 'bomb', 'chuck', 'bomb'],
      hint: 'Bank off the ⊥ Bumper at (6, 8) using m = 1/2, b = 5 -> m⊥ = -2 dives straight into the royal TNT at (8, 4)! Then mop up any survivors!',
      solution: 'y = (1/2)x + 5 -> ⊥ bumper (6, 8) -> m⊥ = -2 strikes royal TNT (8, 4)',
      blocks: [
        // Outer rampart
        { cx: 5.4, cy: 2.2, w: 0.9, h: 4.4, mat: 'stone' },
        // Overhead royal ⊥ bumper at (6, 8)
        { cx: 6.0, cy: 8.0, w: 1.7, h: 0.55, mat: 'bumper' },
        // Royal 2-story castle
        { cx: 7.0, cy: 1.6, w: 0.5, h: 3.2, mat: 'wood' },
        { cx: 11.4, cy: 1.6, w: 0.5, h: 3.2, mat: 'wood' },
        { cx: 9.2, cy: 3.4, w: 5.2, h: 0.44, mat: 'wood' },
        { cx: 8.0, cy: 4.05, w: 0.85, h: 0.85, mat: 'tnt' },
        { cx: 10.4, cy: 4.05, w: 0.85, h: 0.85, mat: 'tnt' },
        { cx: 7.4, cy: 5.1, w: 0.42, h: 1.7, mat: 'glass' },
        { cx: 11.0, cy: 5.1, w: 0.42, h: 1.7, mat: 'glass' },
        { cx: 9.2, cy: 6.15, w: 4.2, h: 0.44, mat: 'wood' }
      ],
      pigs: [
        { cx: 8.2, cy: 0.42, kind: 'foreman' },
        { cx: 10.2, cy: 0.42, kind: 'foreman' },
        { cx: 9.2, cy: 4.1, kind: 'king' },
        { cx: 9.2, cy: 6.75, kind: 'minion' }
      ]
    }
  ];

  return { WORLDS, BIRDS, LEVELS };
})();
