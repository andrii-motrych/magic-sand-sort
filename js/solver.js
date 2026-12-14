/* Fast Heuristic Puzzle Solver & Rule Engine for Magic Sand Sort
 * Used for:
 *  1) Shared pouring & win-condition rules
 *  2) Guaranteeing every generated level is 100% solvable
 *  3) Powering the Magic Hint booster & Deadlock detector
 */
(function (global) {
  'use strict';

  function isBottleComplete(bottle, mainCapacity) {
    if (bottle.capacity !== mainCapacity) return false;
    if (bottle.layers.length !== mainCapacity) return false;
    const first = bottle.layers[0];
    for (let i = 1; i < bottle.layers.length; i++) {
      if (bottle.layers[i] !== first) return false;
    }
    return true;
  }

  function countCompleted(bottles, mainCapacity) {
    let n = 0;
    for (let i = 0; i < bottles.length; i++) {
      if (isBottleComplete(bottles[i], mainCapacity)) n++;
    }
    return n;
  }

  function isBottleLocked(bottle, completedCount) {
    return (bottle.lockedUntil || 0) > completedCount;
  }

  function isSingleColor(bottle) {
    if (bottle.layers.length === 0) return true;
    const c = bottle.layers[0];
    for (let i = 1; i < bottle.layers.length; i++) {
      if (bottle.layers[i] !== c) return false;
    }
    return true;
  }

  function topRunLength(bottle) {
    const len = bottle.layers.length;
    if (len === 0) return 0;
    const top = bottle.layers[len - 1];
    let count = 1;
    for (let i = len - 2; i >= 0; i--) {
      if (bottle.layers[i] === top) count++;
      else break;
    }
    return count;
  }

  // Returns how many sand units can be poured from src -> dst (0 if invalid)
  function getPourAmount(src, dst, mainCapacity, completedCount) {
    if (!src || !dst || src === dst) return 0;
    if (isBottleLocked(src, completedCount) || isBottleLocked(dst, completedCount)) return 0;
    if (src.layers.length === 0) return 0;
    if (isBottleComplete(src, mainCapacity)) return 0;
    const freeSpace = dst.capacity - dst.layers.length;
    if (freeSpace <= 0) return 0;

    const srcTop = src.layers[src.layers.length - 1];
    if (dst.layers.length > 0) {
      const dstTop = dst.layers[dst.layers.length - 1];
      if (dstTop !== srcTop) return 0;
    }

    const run = topRunLength(src);
    return Math.min(run, freeSpace);
  }

  function isWon(bottles, mainCapacity) {
    for (let i = 0; i < bottles.length; i++) {
      const b = bottles[i];
      if (b.layers.length === 0) continue;
      if (!isBottleComplete(b, mainCapacity)) return false;
    }
    return true;
  }

  function hasAnyValidMove(bottles, mainCapacity) {
    const completed = countCompleted(bottles, mainCapacity);
    for (let i = 0; i < bottles.length; i++) {
      for (let j = 0; j < bottles.length; j++) {
        if (i === j) continue;
        if (getPourAmount(bottles[i], bottles[j], mainCapacity, completed) > 0) {
          return true;
        }
      }
    }
    return false;
  }

  // Canonical state key so symmetric empty/identical bottles collapse in search
  function canonicalKey(bottles) {
    const parts = new Array(bottles.length);
    for (let i = 0; i < bottles.length; i++) {
      const b = bottles[i];
      parts[i] = b.capacity + ':' + (b.lockedUntil || 0) + ':' + b.layers.join(',');
    }
    parts.sort();
    return parts.join('|');
  }

  // Heuristic score (higher is closer to solved)
  function scoreState(bottles, mainCapacity) {
    let score = 0;
    for (let i = 0; i < bottles.length; i++) {
      const b = bottles[i];
      const len = b.layers.length;
      if (len === 0) {
        score += 12;
        continue;
      }
      if (isBottleComplete(b, mainCapacity)) {
        score += 120;
        continue;
      }
      // Reward contiguous same-color runs from bottom upward
      let bottomRun = 1;
      const base = b.layers[0];
      for (let k = 1; k < len; k++) {
        if (b.layers[k] === base) bottomRun++;
        else break;
      }
      if (b.capacity === mainCapacity) {
        score += bottomRun * bottomRun * 6;
      }
      // Reward adjacent matching pairs, penalize color transitions
      for (let k = 1; k < len; k++) {
        if (b.layers[k] === b.layers[k - 1]) score += 7;
        else score -= 9;
      }
    }
    return score;
  }

  function cloneLite(bottles) {
    return bottles.map((b) => ({
      capacity: b.capacity,
      lockedUntil: b.lockedUntil || 0,
      layers: b.layers.slice()
    }));
  }

  // Fast greedy-guided DFS / Best-First solver.
  // Returns array of { from, to } moves, or null if no solution within node budget.
  function solve(bottles, mainCapacity, maxNodes = 6500) {
    const start = cloneLite(bottles);
    if (isWon(start, mainCapacity)) return [];

    const visited = new Set();
    visited.add(canonicalKey(start));

    // Simple binary max-heap priority queue on heuristic score
    const heap = [];
    const push = (node) => {
      heap.push(node);
      let idx = heap.length - 1;
      while (idx > 0) {
        const p = (idx - 1) >> 1;
        if (heap[p].priority >= heap[idx].priority) break;
        const tmp = heap[p];
        heap[p] = heap[idx];
        heap[idx] = tmp;
        idx = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop();
      if (heap.length > 0) {
        heap[0] = last;
        let idx = 0;
        const n = heap.length;
        while (true) {
          let best = idx;
          const l = (idx << 1) + 1;
          const r = l + 1;
          if (l < n && heap[l].priority > heap[best].priority) best = l;
          if (r < n && heap[r].priority > heap[best].priority) best = r;
          if (best === idx) break;
          const tmp = heap[idx];
          heap[idx] = heap[best];
          heap[best] = tmp;
          idx = best;
        }
      }
      return top;
    };

    push({
      state: start,
      path: [],
      priority: scoreState(start, mainCapacity)
    });

    let expanded = 0;
    while (heap.length > 0 && expanded < maxNodes) {
      const current = pop();
      expanded++;

      const state = current.state;
      const completed = countCompleted(state, mainCapacity);
      const len = state.length;

      for (let i = 0; i < len; i++) {
        const src = state[i];
        if (src.layers.length === 0) continue;
        if (isBottleLocked(src, completed)) continue;
        if (isBottleComplete(src, mainCapacity)) continue;

        const srcPure = isSingleColor(src);
        let usedEmptyCap = 0; // bitmask of empty bottle capacities already tried from src

        for (let j = 0; j < len; j++) {
          if (i === j) continue;
          const dst = state[j];
          const amt = getPourAmount(src, dst, mainCapacity, completed);
          if (amt <= 0) continue;

          // Pruning: never pour a pure bottle into an empty bottle of same-or-larger capacity
          if (dst.layers.length === 0) {
            if (srcPure && src.capacity >= dst.capacity) continue;
            const capBit = 1 << dst.capacity;
            if (usedEmptyCap & capBit) continue;
            usedEmptyCap |= capBit;
          }

          // Pruning: avoid partial pours into non-empty when it splits a pure source unnecessarily
          const run = topRunLength(src);
          if (dst.layers.length > 0 && amt < run && srcPure && dst.capacity === mainCapacity) {
            // Only useful if it completes dst
            if (dst.layers.length + amt !== mainCapacity) continue;
          }

          const nextState = cloneLite(state);
          const color = nextState[i].layers[nextState[i].layers.length - 1];
          for (let k = 0; k < amt; k++) {
            nextState[i].layers.pop();
            nextState[j].layers.push(color);
          }

          if (isWon(nextState, mainCapacity)) {
            return current.path.concat([{ from: i, to: j }]);
          }

          const key = canonicalKey(nextState);
          if (visited.has(key)) continue;
          visited.add(key);

          // Small move-depth penalty keeps solutions crisp and natural
          const depth = current.path.length + 1;
          const prio = scoreState(nextState, mainCapacity) - depth * 1.6;

          push({
            state: nextState,
            path: current.path.concat([{ from: i, to: j }]),
            priority: prio
          });
        }
      }
    }

    return null;
  }

  global.SandSolver = {
    isBottleComplete,
    countCompleted,
    isBottleLocked,
    isSingleColor,
    topRunLength,
    getPourAmount,
    isWon,
    hasAnyValidMove,
    solve
  };
})(window);
