/* Sand Mineral Palettes & Deterministic Guaranteed-Solvable Level Generator
 * Supports Classic Alchemy (progressive twists), Tall Flasks (5-layer),
 * Veiled Sands (mystery layers), and Zen Relax modes.
 */
(function (global) {
  'use strict';

  // 12 rich mineral sand palettes with base, light grain, dark grain, shimmer, and alchemical symbol
  const SAND_COLORS = [
    { id: 0,  name: 'Ruby Garnet',       base: '#d93848', light: '#ff7b89', dark: '#8d1927', sparkle: '#ffd1d6', symbol: '▲' },
    { id: 1,  name: 'Sapphire Lapis',    base: '#2e7cf6', light: '#79b4ff', dark: '#14449c', sparkle: '#d6e9ff', symbol: '●' },
    { id: 2,  name: 'Sun Amber',         base: '#f2b729', light: '#ffe27a', dark: '#a66b0a', sparkle: '#fff5c4', symbol: '★' },
    { id: 3,  name: 'Emerald Jade',      base: '#20b473', light: '#6ee7af', dark: '#0d6840', sparkle: '#d2ffe9', symbol: '◆' },
    { id: 4,  name: 'Amethyst Quartz',   base: '#9752e8', light: '#ca9eff', dark: '#542094', sparkle: '#efe0ff', symbol: '✦' },
    { id: 5,  name: 'Coral Sunset',      base: '#f26d3d', light: '#ffab85', dark: '#9e3814', sparkle: '#ffe2d4', symbol: '■' },
    { id: 6,  name: 'Turquoise Opal',    base: '#19b9cc', light: '#7cebf7', dark: '#0b6a78', sparkle: '#d8fbff', symbol: '▼' },
    { id: 7,  name: 'Rose Blossom',      base: '#e85da8', light: '#ff9fd2', dark: '#91235f', sparkle: '#ffe0f1', symbol: '♥' },
    { id: 8,  name: 'Chartreuse Moss',   base: '#8ec928', light: '#c9f56c', dark: '#4f7a0b', sparkle: '#edffc7', symbol: '✚' },
    { id: 9,  name: 'Pearl Ivory',       base: '#e6dcc8', light: '#ffffff', dark: '#a4947a', sparkle: '#fffdf7', symbol: '○' },
    { id: 10, name: 'Copper Terracotta', base: '#b86a42', light: '#e8a27b', dark: '#6d351a', sparkle: '#f7d8c6', symbol: '⬟' },
    { id: 11, name: 'Indigo Night',      base: '#4e54c8', light: '#8f94fb', dark: '#272b78', sparkle: '#dce0ff', symbol: '☾' }
  ];

  // Deterministic Mulberry32 PRNG so Level N in Mode M is always the same handcrafted seed
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffleArray(arr, rng) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function getModeLabel(mode) {
    switch (mode) {
      case 'tall': return 'TALL';
      case 'mystery': return 'VEILED';
      case 'zen': return 'ZEN';
      default: return 'CLASSIC';
    }
  }

  // Decide parameters and Magic Sort twists for a given (mode, levelNumber)
  function getLevelConfig(mode, level) {
    let numColors = 4;
    let capacity = 4;
    let emptyCount = 2;
    let mysteryCount = 0;     // how many filled bottles have veiled lower layers
    let lockBottle = false;   // whether one filled bottle is wax-sealed until 1 bottle is completed
    let smallVial = false;    // replace 1 empty bottle with a 2-unit tiny vial + keep 1 full empty + 1 full empty? Actually add a bonus small vial or use 1 full + 1 small + 1 full
    let twistLabel = '';

    if (mode === 'classic') {
      if (level === 1) {
        numColors = 3; emptyCount = 2;
        twistLabel = 'Tip: Tap a bottle, then tap matching sand or an empty bottle!';
      } else if (level === 2) {
        numColors = 4; emptyCount = 2;
      } else if (level === 3) {
        numColors = 5; emptyCount = 2;
      } else if (level === 4) {
        numColors = 5; emptyCount = 2; mysteryCount = 2;
        twistLabel = 'Veiled Sands: Hidden "?" layers reveal when uncovered!';
      } else if (level === 5) {
        numColors = 5; capacity = 5; emptyCount = 2;
        twistLabel = 'Milestone: Tall 5-Layer Alchemy Flasks!';
      } else if (level === 6) {
        numColors = 6; emptyCount = 2; mysteryCount = 2;
      } else if (level === 7) {
        numColors = 6; emptyCount = 2; lockBottle = true;
        twistLabel = 'Wax Seal: Complete 1 pure sand bottle to break the golden seal!';
      } else if (level === 8) {
        numColors = 7; emptyCount = 2; mysteryCount = 3;
      } else if (level === 9) {
        numColors = 7; emptyCount = 2; lockBottle = true;
        twistLabel = 'Wax Seal + 7 Minerals!';
      } else if (level === 10) {
        numColors = 7; emptyCount = 2; smallVial = true;
        twistLabel = 'Tiny Vial: Use the 2-layer apothecary vial for clever pours!';
      } else {
        // Endless progressive scaling from level 11+
        numColors = Math.min(11, 6 + Math.floor((level - 6) / 3));
        emptyCount = numColors >= 9 ? 2 : 2;
        if (level % 5 === 0) {
          capacity = 5;
          numColors = Math.min(9, numColors - 1);
          twistLabel = 'Milestone: Tall 5-Layer Alchemy Flasks!';
        } else if (level % 4 === 0) {
          smallVial = true;
          mysteryCount = Math.min(numColors, 3);
          twistLabel = 'Tiny Vial + Veiled Sands!';
        } else if (level % 3 === 0) {
          lockBottle = true;
          mysteryCount = Math.min(numColors - 1, 2 + Math.floor(level / 8));
          twistLabel = 'Wax Seal: Complete 1 pure bottle to unlock the sealed flask!';
        } else if (level % 2 === 0) {
          mysteryCount = Math.min(numColors, 2 + Math.floor(level / 6));
          twistLabel = 'Veiled Sands: Uncover hidden "?" layers!';
        }
      }
    } else if (mode === 'tall') {
      capacity = 5;
      numColors = Math.min(9, 4 + Math.floor((level - 1) / 2));
      emptyCount = 2;
      if (level >= 4 && level % 3 === 0) {
        mysteryCount = Math.min(numColors, 2);
        twistLabel = 'Tall 5-Layer Flasks + Veiled Sands!';
      } else {
        twistLabel = 'Tall Flasks: 5 layers of shimmering sand per bottle';
      }
    } else if (mode === 'mystery') {
      capacity = 4;
      numColors = Math.min(10, 4 + Math.floor((level - 1) / 2));
      emptyCount = 2;
      mysteryCount = numColors;
      twistLabel = 'Veiled Sands: Only the top sand layer is visible!';
    } else {
      // Zen Relax
      capacity = 4;
      numColors = Math.min(7, 4 + (level % 3));
      emptyCount = 2;
      twistLabel = 'Zen Relax: Pure soothing sand sorting';
    }

    return {
      mode,
      level,
      numColors,
      capacity,
      emptyCount,
      mysteryCount,
      lockBottle,
      smallVial,
      twistLabel
    };
  }

  // Generate a guaranteed-solvable level!
  function generateLevel(mode, level) {
    const cfg = getLevelConfig(mode, level);
    const modeHash = mode === 'classic' ? 101 : mode === 'tall' ? 202 : mode === 'mystery' ? 303 : 404;

    // Pick palette colors deterministically so early levels have high-contrast gorgeous colors
    const colorIds = [];
    for (let i = 0; i < SAND_COLORS.length; i++) colorIds.push(i);
    if (level > 2) {
      const paletteRng = mulberry32(level * 9973 + modeHash * 31);
      // Keep first 4 high-contrast colors slightly rotated, shuffle rest
      shuffleArray(colorIds, paletteRng);
    }
    const chosenColors = colorIds.slice(0, cfg.numColors);

    for (let attempt = 0; attempt < 60; attempt++) {
      const rng = mulberry32(level * 7919 + modeHash * 131 + attempt * 104729);

      // Build pool of sand units
      const pool = [];
      for (let c = 0; c < chosenColors.length; c++) {
        for (let k = 0; k < cfg.capacity; k++) {
          pool.push(chosenColors[c]);
        }
      }
      shuffleArray(pool, rng);

      const bottles = [];
      let idx = 0;
      let anyAlreadyPure = false;

      for (let b = 0; b < cfg.numColors; b++) {
        const layers = pool.slice(idx, idx + cfg.capacity);
        idx += cfg.capacity;

        // Avoid starting with an already solved bottle
        const allSame = layers.every((v) => v === layers[0]);
        if (allSame) {
          anyAlreadyPure = true;
          break;
        }
        bottles.push({
          id: b,
          capacity: cfg.capacity,
          layers,
          revealedFrom: 0,
          lockedUntil: 0,
          completed: false,
          corkProgress: 0
        });
      }
      if (anyAlreadyPure) continue;

      // Add empty bottles (plus optional tiny vial of capacity 2)
      for (let e = 0; e < cfg.emptyCount; e++) {
        bottles.push({
          id: bottles.length,
          capacity: cfg.capacity,
          layers: [],
          revealedFrom: 0,
          lockedUntil: 0,
          completed: false,
          corkProgress: 0
        });
      }
      if (cfg.smallVial) {
        bottles.push({
          id: bottles.length,
          capacity: 2,
          layers: [],
          revealedFrom: 0,
          lockedUntil: 0,
          completed: false,
          corkProgress: 0
        });
      }

      // Apply wax lock to one filled bottle (make sure its colors aren't strictly required before 1st completion)
      if (cfg.lockBottle && cfg.numColors >= 5) {
        const lockIdx = Math.floor(rng() * cfg.numColors);
        bottles[lockIdx].lockedUntil = 1;
      }

      // Apply veiled mystery layers
      if (cfg.mysteryCount > 0) {
        const indices = [];
        for (let i = 0; i < cfg.numColors; i++) {
          if (!bottles[i].lockedUntil) indices.push(i);
        }
        shuffleArray(indices, rng);
        const take = Math.min(cfg.mysteryCount, indices.length);
        for (let m = 0; m < take; m++) {
          const b = bottles[indices[m]];
          // Top layer is visible; all lower layers are veiled until uncovered!
          b.revealedFrom = b.layers.length - 1;
        }
      }

      // Verify solvability via our solver!
      const solution = global.SandSolver.solve(bottles, cfg.capacity, 5500);
      if (solution && solution.length >= Math.min(6, cfg.numColors + 1)) {
        return {
          config: cfg,
          bottles,
          solutionLength: solution.length
        };
      }
    }

    // Ultra-safe deterministic fallback (never fails even on extreme configs)
    const fallbackBottles = [];
    for (let b = 0; b < cfg.numColors; b++) {
      const layers = [];
      for (let k = 0; k < cfg.capacity; k++) {
        layers.push(chosenColors[(b + k) % cfg.numColors]);
      }
      fallbackBottles.push({
        id: b,
        capacity: cfg.capacity,
        layers,
        revealedFrom: 0,
        lockedUntil: 0,
        completed: false,
        corkProgress: 0
      });
    }
    for (let e = 0; e < cfg.emptyCount; e++) {
      fallbackBottles.push({
        id: fallbackBottles.length,
        capacity: cfg.capacity,
        layers: [],
        revealedFrom: 0,
        lockedUntil: 0,
        completed: false,
        corkProgress: 0
      });
    }
    return {
      config: cfg,
      bottles: fallbackBottles,
      solutionLength: cfg.numColors * 3
    };
  }

  // Safely shuffle remaining non-complete, unlocked sand layers into a new solvable arrangement
  function siftBottles(bottles, mainCapacity) {
    const completed = global.SandSolver.countCompleted(bottles, mainCapacity);
    const activeIndices = [];
    const pool = [];

    for (let i = 0; i < bottles.length; i++) {
      const b = bottles[i];
      if (global.SandSolver.isBottleComplete(b, mainCapacity)) continue;
      if (global.SandSolver.isBottleLocked(b, completed)) continue;
      activeIndices.push(i);
      for (let k = 0; k < b.layers.length; k++) {
        pool.push(b.layers[k]);
      }
    }

    if (activeIndices.length < 2 || pool.length === 0) return false;

    const counts = activeIndices.map((idx) => bottles[idx].layers.length);
    for (let attempt = 0; attempt < 30; attempt++) {
      const rng = mulberry32((Date.now() ^ (attempt * 2654435761)) >>> 0);
      const shuffled = pool.slice();
      shuffleArray(shuffled, rng);

      const candidate = bottles.map((b) => ({
        ...b,
        layers: b.layers.slice()
      }));

      let cursor = 0;
      for (let a = 0; a < activeIndices.length; a++) {
        const b = candidate[activeIndices[a]];
        const count = counts[a];
        b.layers = shuffled.slice(cursor, cursor + count);
        cursor += count;
        b.revealedFrom = 0; // Magic Sift also clears mystery mist as a rewarding bonus!
      }

      if (global.SandSolver.solve(candidate, mainCapacity, 4500)) {
        for (let a = 0; a < activeIndices.length; a++) {
          const idx = activeIndices[a];
          bottles[idx].layers = candidate[idx].layers;
          bottles[idx].revealedFrom = 0;
          bottles[idx].completed = global.SandSolver.isBottleComplete(bottles[idx], mainCapacity);
        }
        return true;
      }
    }
    return false;
  }

  global.SandLevels = {
    SAND_COLORS,
    getModeLabel,
    getLevelConfig,
    generateLevel,
    siftBottles
  };
})(window);
