/* Canvas 2D Granular Sand Physics, Textures & Alchemy Bottle Renderer */
(function (global) {
  'use strict';

  const TAU = Math.PI * 2;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function easeOutBack(t) {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }

  // Build offscreen granular sand texture canvases for every mineral color + mystery veil
  function buildSandPatterns(ctx, colors) {
    const patterns = {};

    colors.forEach((col) => {
      const c = document.createElement('canvas');
      c.width = 72;
      c.height = 72;
      const g = c.getContext('2d');

      // Base mineral body
      g.fillStyle = col.base;
      g.fillRect(0, 0, 72, 72);

      // Subtle stratified sand bands
      for (let y = 0; y < 72; y += 3) {
        g.fillStyle = y % 6 === 0 ? 'rgba(255,255,255,0.055)' : 'rgba(0,0,0,0.055)';
        g.fillRect(0, y, 72, 1.5);
      }

      // Deterministic pseudo-random fine sand grains
      let seed = (col.id + 1) * 13379;
      const rand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };

      // Dark mineral grains
      g.fillStyle = col.dark;
      for (let i = 0; i < 380; i++) {
        const x = rand() * 72;
        const y = rand() * 72;
        const r = 0.65 + rand() * 1.15;
        g.globalAlpha = 0.24 + rand() * 0.34;
        g.fillRect(x, y, r, r);
      }

      // Light quartz grains
      g.fillStyle = col.light;
      for (let i = 0; i < 340; i++) {
        const x = rand() * 72;
        const y = rand() * 72;
        const r = 0.6 + rand() * 1.1;
        g.globalAlpha = 0.25 + rand() * 0.38;
        g.fillRect(x, y, r, r);
      }

      // Occasional tiny mica sparkles
      g.fillStyle = col.sparkle;
      for (let i = 0; i < 42; i++) {
        const x = rand() * 72;
        const y = rand() * 72;
        g.globalAlpha = 0.55 + rand() * 0.4;
        g.fillRect(x, y, 1.3, 1.3);
      }

      g.globalAlpha = 1;
      patterns[col.id] = ctx.createPattern(c, 'repeat');
    });

    // Mystery veiled sand pattern (deep shadowy starlit obsidian dust)
    const mc = document.createElement('canvas');
    mc.width = 64;
    mc.height = 64;
    const mg = mc.getContext('2d');
    mg.fillStyle = '#33284f';
    mg.fillRect(0, 0, 64, 64);
    let mseed = 987654;
    const mrand = () => {
      mseed = (mseed * 1664525 + 1013904223) >>> 0;
      return mseed / 4294967296;
    };
    for (let i = 0; i < 240; i++) {
      mg.fillStyle = i % 3 === 0 ? '#6e57a8' : '#1d1533';
      mg.globalAlpha = 0.35 + mrand() * 0.35;
      mg.fillRect(mrand() * 64, mrand() * 64, 1.2, 1.2);
    }
    mg.globalAlpha = 1;
    patterns.mystery = ctx.createPattern(mc, 'repeat');

    return patterns;
  }

  class SandRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.width = 800;
      this.height = 600;

      this.patterns = buildSandPatterns(this.ctx, global.SandLevels.SAND_COLORS);

      // Ambient floating stardust motes in background
      this.ambientMotes = [];
      for (let i = 0; i < 36; i++) {
        this.ambientMotes.push({
          x: Math.random(),
          y: Math.random(),
          r: 0.9 + Math.random() * 1.9,
          vy: 0.008 + Math.random() * 0.018,
          phase: Math.random() * TAU,
          alpha: 0.14 + Math.random() * 0.35
        });
      }

      // Live granular falling sand stream particles & celebration sparkles
      this.grains = [];
      this.sparkles = [];
    }

    resize(w, h) {
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.width = Math.max(300, w);
      this.height = Math.max(300, h);
      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }

    // Compute clean, balanced shelf layout for any bottle count (4..14) on desktop or portrait mobile
    computeLayout(bottles, mainCapacity) {
      const count = bottles.length;
      const W = this.width;
      const H = this.height;
      const isPortrait = H > W * 1.05;

      let rows = 1;
      if (isPortrait) {
        if (count >= 6) rows = 2;
        if (count >= 12) rows = 3;
      } else {
        if (count >= 8) rows = 2;
      }

      const rowCounts = [];
      if (rows === 1) {
        rowCounts.push(count);
      } else if (rows === 2) {
        const top = Math.ceil(count / 2);
        rowCounts.push(top, count - top);
      } else {
        const r1 = Math.ceil(count / 3);
        const r2 = Math.ceil((count - r1) / 2);
        rowCounts.push(r1, r2, count - r1 - r2);
      }

      const maxPerRow = Math.max(...rowCounts);
      const padX = Math.max(22, W * 0.055);
      const usableW = W - padX * 2;
      const usableH = H - 36;

      // Leave vertical room above bottles for lifting & pouring arcs
      const rowHeight = usableH / rows;
      const maxBottleHByRow = Math.min(rowHeight * 0.68, mainCapacity === 5 ? 220 : 196);
      const maxBottleWByRow = (usableW / maxPerRow) * 0.72;

      const aspect = mainCapacity === 5 ? 0.34 : 0.37;
      let bottleW = Math.min(maxBottleWByRow, maxBottleHByRow * aspect, 76);
      bottleW = Math.max(36, bottleW);
      const bottleH = bottleW / aspect;

      const gapX = Math.min(bottleW * 0.56, Math.max(12, (usableW - maxPerRow * bottleW) / Math.max(1, maxPerRow)));

      const rects = [];
      const shelves = [];
      let idx = 0;

      const totalBlockH = rows * rowHeight;
      const startY = (H - totalBlockH) * 0.5;

      for (let r = 0; r < rows; r++) {
        const n = rowCounts[r];
        const rowTotalW = n * bottleW + (n - 1) * gapX;
        const leftX = (W - rowTotalW) * 0.5;
        const shelfY = rows === 1
          ? Math.max(bottleH + 88, H * 0.68)
          : startY + (r + 1) * rowHeight - Math.max(14, rowHeight * 0.11);

        shelves.push({
          x: Math.max(16, leftX - 24),
          y: shelfY,
          w: Math.min(W - 32, rowTotalW + 48)
        });

        for (let c = 0; c < n; c++) {
          const b = bottles[idx];
          // Tiny auxiliary vial (capacity 2) is shorter so players immediately spot it!
          const heightScale = b.capacity < mainCapacity ? 0.64 : 1.0;
          const bH = bottleH * heightScale;
          const cx = leftX + c * (bottleW + gapX) + bottleW * 0.5;
          const cy = shelfY - bH * 0.5;

          rects.push({
            id: b.id,
            index: idx,
            cx,
            cy,
            baseY: shelfY,
            w: bottleW,
            h: bH,
            neckW: bottleW * 0.52,
            neckH: bottleH * 0.14
          });
          idx++;
        }
      }

      return { rects, shelves, bottleW, bottleH };
    }

    // Emit live falling sand grains along the pour stream + landing dust puffs
    emitPourGrains(mouthX, mouthY, targetX, targetY, colorId, intensity = 1) {
      const col = global.SandLevels.SAND_COLORS[colorId];
      if (!col) return;

      const spawnCount = Math.max(2, Math.round(5 * intensity));
      for (let i = 0; i < spawnCount; i++) {
        const spread = (Math.random() - 0.5) * 4.5;
        this.grains.push({
          x: mouthX + spread,
          y: mouthY + Math.random() * 4,
          vx: (targetX - mouthX) * 1.1 + (Math.random() - 0.5) * 18,
          vy: 140 + Math.random() * 140,
          targetY: targetY + (Math.random() - 0.5) * 5,
          size: 1.4 + Math.random() * 1.8,
          color: Math.random() > 0.35 ? col.base : (Math.random() > 0.5 ? col.light : col.dark),
          alpha: 0.92,
          bounced: false
        });
      }

      // Soft impact sand-dust sparkles inside destination bottle
      if (Math.random() < 0.65) {
        this.sparkles.push({
          x: targetX + (Math.random() - 0.5) * 14,
          y: targetY - 2,
          vx: (Math.random() - 0.5) * 34,
          vy: -18 - Math.random() * 30,
          size: 1.5 + Math.random() * 2.2,
          life: 0,
          maxLife: 0.32 + Math.random() * 0.25,
          color: Math.random() > 0.4 ? col.sparkle : col.light,
          kind: 'dust'
        });
      }
    }

    // Burst golden & mineral sparkles (on cork completion, veil reveal, unlock, or magic sift)
    emitBurst(x, y, colorHex = '#ffe28a', count = 24) {
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * TAU;
        const speed = 35 + Math.random() * 140;
        this.sparkles.push({
          x: x + (Math.random() - 0.5) * 14,
          y: y + (Math.random() - 0.5) * 14,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 45,
          size: 2.2 + Math.random() * 3.5,
          life: 0,
          maxLife: 0.55 + Math.random() * 0.45,
          color: i % 3 === 0 ? '#fff5cc' : colorHex,
          kind: 'star'
        });
      }
    }

    updateParticles(dt) {
      // Ambient background motes
      for (let i = 0; i < this.ambientMotes.length; i++) {
        const m = this.ambientMotes[i];
        m.y -= m.vy * dt;
        m.phase += dt * 1.4;
        if (m.y < -0.05) {
          m.y = 1.05;
          m.x = Math.random();
        }
      }

      // Falling sand grains
      for (let i = this.grains.length - 1; i >= 0; i--) {
        const p = this.grains[i];
        p.vy += 680 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.y >= p.targetY) {
          if (!p.bounced && Math.random() < 0.35) {
            p.bounced = true;
            p.y = p.targetY;
            p.vy = -(22 + Math.random() * 35);
            p.vx = (Math.random() - 0.5) * 48;
            p.alpha *= 0.65;
          } else {
            this.grains.splice(i, 1);
          }
        } else if (p.y > this.height + 20) {
          this.grains.splice(i, 1);
        }
      }

      // Sparkles & dust puffs
      for (let i = this.sparkles.length - 1; i >= 0; i--) {
        const s = this.sparkles[i];
        s.life += dt;
        if (s.life >= s.maxLife) {
          this.sparkles.splice(i, 1);
          continue;
        }
        s.vy += (s.kind === 'star' ? 120 : 65) * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.vx *= Math.pow(0.25, dt);
      }
    }

    // Build the inner glass bottle silhouette path centered around (0, 0)
    _traceBottlePath(ctx, w, h, neckW, neckH, inset = 0) {
      const halfW = w * 0.5 - inset;
      const halfNeck = neckW * 0.5 - inset * 0.7;
      const topY = -h * 0.5 + inset;
      const botY = h * 0.5 - inset;
      const shoulderTopY = topY + neckH;
      const shoulderBotY = shoulderTopY + Math.min(20, h * 0.11);
      const bottomR = Math.min(halfW * 0.85, 22);

      ctx.beginPath();
      ctx.moveTo(-halfNeck, topY);
      ctx.lineTo(halfNeck, topY);
      ctx.lineTo(halfNeck, shoulderTopY);
      ctx.bezierCurveTo(
        halfNeck, shoulderTopY + (shoulderBotY - shoulderTopY) * 0.55,
        halfW, shoulderTopY + (shoulderBotY - shoulderTopY) * 0.35,
        halfW, shoulderBotY
      );
      ctx.lineTo(halfW, botY - bottomR);
      ctx.quadraticCurveTo(halfW, botY, halfW - bottomR, botY);
      ctx.lineTo(-halfW + bottomR, botY);
      ctx.quadraticCurveTo(-halfW, botY, -halfW, botY - bottomR);
      ctx.lineTo(-halfW, shoulderBotY);
      ctx.bezierCurveTo(
        -halfW, shoulderTopY + (shoulderBotY - shoulderTopY) * 0.35,
        -halfNeck, shoulderTopY + (shoulderBotY - shoulderTopY) * 0.55,
        -halfNeck, shoulderTopY
      );
      ctx.closePath();
    }

    // Draw one alchemy bottle with granular sand layers, mound physics, cork, lock, symbols
    _drawBottle(ctx, bottle, rect, opts) {
      const {
        x, y, angle, scale,
        selected, hovered,
        hintRole, // 'from' | 'to' | null
        isLocked,
        showSymbols,
        pourDrainUnits,   // float units currently draining from top of this bottle
        pourFillUnits,    // float units currently filling into this bottle
        pourFillColor,    // colorId filling in
        pourMoundPeak,    // 0..1 active conical sand mound height
        shakeOffset,
        time
      } = opts;

      const w = rect.w * scale;
      const h = rect.h * scale;
      const neckW = rect.neckW * scale;
      const neckH = rect.neckH * scale;

      ctx.save();
      ctx.translate(x + shakeOffset, y);
      ctx.rotate(angle);

      // Soft mystical aura under selected / hinted / completed bottles
      if (selected || hintRole || bottle.completed) {
        const glowColor = hintRole
          ? 'rgba(255, 224, 118, 0.34)'
          : selected
            ? 'rgba(245, 205, 106, 0.28)'
            : 'rgba(130, 238, 180, 0.16)';
        const pulse = 1 + Math.sin(time * 5) * 0.06;
        const grad = ctx.createRadialGradient(0, 0, w * 0.15, 0, 0, Math.max(w, h) * 0.62 * pulse);
        grad.addColorStop(0, glowColor);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(0, 0, w * 0.95 * pulse, h * 0.66 * pulse, 0, 0, TAU);
        ctx.fill();
      }

      // Back glass body tint
      this._traceBottlePath(ctx, w, h, neckW, neckH, 0);
      const backGrad = ctx.createLinearGradient(-w * 0.5, 0, w * 0.5, 0);
      backGrad.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
      backGrad.addColorStop(0.28, 'rgba(255, 255, 255, 0.04)');
      backGrad.addColorStop(0.75, 'rgba(18, 12, 36, 0.28)');
      backGrad.addColorStop(1, 'rgba(255, 255, 255, 0.12)');
      ctx.fillStyle = backGrad;
      ctx.fill();

      // Clip interior for granular sand layers!
      ctx.save();
      this._traceBottlePath(ctx, w, h, neckW, neckH, 3.2);
      ctx.clip();

      const bodyTopY = -h * 0.5 + neckH + Math.min(20, h * 0.11) + 2;
      const bodyBotY = h * 0.5 - 4;
      const fillableH = bodyBotY - bodyTopY;
      const unitH = fillableH / bottle.capacity;

      // Build renderable sand units
      const layers = bottle.layers;
      const totalExisting = layers.length;

      // Draw each existing sand layer bottom-to-top
      for (let i = 0; i < totalExisting; i++) {
        // Compute layer height (top layer shrinks smoothly while draining)
        let layerUnits = 1;
        if (pourDrainUnits > 0) {
          const unitsAbove = totalExisting - 1 - i;
          if (pourDrainUnits >= unitsAbove + 1) continue; // completely drained
          if (pourDrainUnits > unitsAbove) {
            layerUnits = 1 - (pourDrainUnits - unitsAbove);
          }
        }
        if (layerUnits <= 0.01) continue;

        const yBottom = bodyBotY - i * unitH;
        const yTop = yBottom - layerUnits * unitH;

        const isVeiled = i < (bottle.revealedFrom || 0);
        const col = global.SandLevels.SAND_COLORS[layers[i]];
        const isTopVisualLayer =
          (pourDrainUnits > 0
            ? i === Math.floor(Math.max(0, totalExisting - pourDrainUnits - 0.001))
            : i === totalExisting - 1) && pourFillUnits <= 0.001;

        // Subtle deterministic organic sand dune contour along layer top!
        const waveAmp = isTopVisualLayer ? 3.2 : 2.2;
        const seedPhase = (bottle.id * 3.7 + i * 2.1);
        // When pouring/tilted, sand top slopes gently with gravity!
        const tiltSlope = Math.sin(angle) * (w * 0.36);

        ctx.beginPath();
        ctx.moveTo(-w * 0.65, yBottom + 3);
        ctx.lineTo(w * 0.65, yBottom + 3);

        const rightTopY = yTop + tiltSlope + Math.sin(seedPhase + 1.5) * waveAmp * 0.5;
        const leftTopY = yTop - tiltSlope + Math.sin(seedPhase) * waveAmp * 0.5;
        const midCrestY = yTop - waveAmp * (isTopVisualLayer ? 0.85 : 0.45);

        ctx.lineTo(w * 0.65, rightTopY);
        ctx.quadraticCurveTo(0, midCrestY, -w * 0.65, leftTopY);
        ctx.closePath();

        // Fill with rich granular sand texture pattern
        ctx.fillStyle = isVeiled ? this.patterns.mystery : (this.patterns[col.id] || col.base);
        ctx.fill();

        // Cylindrical 3D shading across the sand column so it looks round inside the bottle
        const cylGrad = ctx.createLinearGradient(-w * 0.5, 0, w * 0.5, 0);
        cylGrad.addColorStop(0, 'rgba(0, 0, 0, 0.24)');
        cylGrad.addColorStop(0.22, 'rgba(255, 255, 255, 0.14)');
        cylGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.02)');
        cylGrad.addColorStop(1, 'rgba(0, 0, 0, 0.32)');
        ctx.fillStyle = cylGrad;
        ctx.fill();

        // Crisp lit sand crest highlight along the top ridge of this layer
        ctx.beginPath();
        ctx.moveTo(-w * 0.55, leftTopY + 0.5);
        ctx.quadraticCurveTo(0, midCrestY + 0.5, w * 0.55, rightTopY + 0.5);
        ctx.strokeStyle = isVeiled ? 'rgba(182, 156, 255, 0.45)' : col.light;
        ctx.globalAlpha = isTopVisualLayer ? 0.72 : 0.42;
        ctx.lineWidth = isTopVisualLayer ? 2.1 : 1.3;
        ctx.stroke();
        ctx.globalAlpha = 1;

        // Subtle dark grain seam between different sand colors
        if (i > 0 && (layers[i] !== layers[i - 1] || isVeiled)) {
          ctx.beginPath();
          ctx.moveTo(-w * 0.55, yBottom);
          ctx.lineTo(w * 0.55, yBottom);
          ctx.strokeStyle = 'rgba(0, 0, 0, 0.25)';
          ctx.lineWidth = 1.1;
          ctx.stroke();
        }

        // Question mark on veiled layers, or optional colorblind alchemical symbol
        const centerY = (yTop + yBottom) * 0.5 + 1;
        if (isVeiled) {
          ctx.fillStyle = 'rgba(245, 214, 132, 0.9)';
          ctx.font = `800 ${Math.round(Math.min(18, unitH * 0.54))}px "Trebuchet MS", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('?', 0, centerY);
        } else if (showSymbols && layerUnits > 0.55) {
          ctx.fillStyle = 'rgba(20, 12, 34, 0.65)';
          ctx.font = `700 ${Math.round(Math.min(15, unitH * 0.46))}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(col.symbol, 0, centerY + 1);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
          ctx.fillText(col.symbol, 0, centerY);
        }
      }

      // Draw incoming pouring sand WITH LIVE CONICAL MOUND / ANGLE OF REPOSE!
      if (pourFillUnits > 0.005 && pourFillColor !== null && pourFillColor !== undefined) {
        const col = global.SandLevels.SAND_COLORS[pourFillColor];
        const baseLevelY = bodyBotY - totalExisting * unitH;
        const fillH = pourFillUnits * unitH;
        const yTop = baseLevelY - fillH;
        // Conical mound peak in center of bottle while grains fall!
        const peakH = Math.min(unitH * 0.58, 14) * pourMoundPeak;

        ctx.beginPath();
        ctx.moveTo(-w * 0.65, baseLevelY + 3);
        ctx.lineTo(w * 0.65, baseLevelY + 3);
        ctx.lineTo(w * 0.65, yTop + peakH * 0.35);
        // Smooth conical sand dune rising in the center!
        ctx.quadraticCurveTo(w * 0.18, yTop - peakH * 0.15, 0, yTop - peakH);
        ctx.quadraticCurveTo(-w * 0.18, yTop - peakH * 0.15, -w * 0.65, yTop + peakH * 0.35);
        ctx.closePath();

        ctx.fillStyle = this.patterns[col.id] || col.base;
        ctx.fill();

        const cylGrad = ctx.createLinearGradient(-w * 0.5, 0, w * 0.5, 0);
        cylGrad.addColorStop(0, 'rgba(0, 0, 0, 0.24)');
        cylGrad.addColorStop(0.24, 'rgba(255, 255, 255, 0.16)');
        cylGrad.addColorStop(1, 'rgba(0, 0, 0, 0.32)');
        ctx.fillStyle = cylGrad;
        ctx.fill();

        // Bright sunlit ridge along the rising sand mound
        ctx.beginPath();
        ctx.moveTo(-w * 0.52, yTop + peakH * 0.32);
        ctx.quadraticCurveTo(0, yTop - peakH, w * 0.52, yTop + peakH * 0.32);
        ctx.strokeStyle = col.sparkle;
        ctx.globalAlpha = 0.8;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      ctx.restore(); // end interior sand clip

      // Thick glass bottom base highlight
      ctx.save();
      this._traceBottlePath(ctx, w, h, neckW, neckH, 0);
      ctx.clip();
      const baseGlass = ctx.createLinearGradient(0, h * 0.5 - 12, 0, h * 0.5);
      baseGlass.addColorStop(0, 'rgba(255, 255, 255, 0)');
      baseGlass.addColorStop(0.6, 'rgba(255, 255, 255, 0.18)');
      baseGlass.addColorStop(1, 'rgba(255, 255, 255, 0.36)');
      ctx.fillStyle = baseGlass;
      ctx.fillRect(-w * 0.5, h * 0.5 - 12, w, 12);
      ctx.restore();

      // Front glass specular reflections
      const shoulderY = -h * 0.5 + neckH + Math.min(20, h * 0.11);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.36)';
      ctx.lineWidth = Math.max(2, w * 0.055);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-w * 0.33, shoulderY + 6);
      ctx.lineTo(-w * 0.33, h * 0.5 - 18);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = Math.max(1.2, w * 0.03);
      ctx.beginPath();
      ctx.moveTo(w * 0.35, shoulderY + 12);
      ctx.lineTo(w * 0.35, h * 0.5 - 24);
      ctx.stroke();

      // Outer glass contour outline
      this._traceBottlePath(ctx, w, h, neckW, neckH, 0);
      if (hintRole) {
        ctx.strokeStyle = '#ffe588';
        ctx.lineWidth = 2.8;
      } else if (selected) {
        ctx.strokeStyle = '#f8d47a';
        ctx.lineWidth = 2.6;
      } else if (hovered) {
        ctx.strokeStyle = 'rgba(255, 232, 175, 0.85)';
        ctx.lineWidth = 2.2;
      } else if (bottle.completed) {
        ctx.strokeStyle = 'rgba(246, 212, 126, 0.78)';
        ctx.lineWidth = 2.1;
      } else {
        ctx.strokeStyle = 'rgba(232, 224, 245, 0.58)';
        ctx.lineWidth = 1.9;
      }
      ctx.stroke();

      // Flared glass lip rim at the bottle mouth
      const rimW = neckW * 1.24;
      const rimH = Math.max(5.5, h * 0.034);
      const rimY = -h * 0.5 - rimH * 0.35;
      ctx.fillStyle = 'rgba(242, 236, 255, 0.25)';
      ctx.strokeStyle = selected || hintRole ? '#ffe28a' : 'rgba(238, 232, 250, 0.72)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(-rimW * 0.5, rimY, rimW, rimH, rimH * 0.5);
      ctx.fill();
      ctx.stroke();

      // Tiny vial subtle badge ("2") so players recognize its 2-layer capacity
      if (bottle.capacity === 2) {
        ctx.fillStyle = 'rgba(245, 205, 106, 0.75)';
        ctx.font = '700 10px "Trebuchet MS", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('2×', 0, h * 0.5 + 14);
      }

      // Cork + Golden Wax Seal when bottle is completed!
      if (bottle.corkProgress > 0.01) {
        const p = easeOutBack(clamp(bottle.corkProgress, 0, 1));
        const corkTopW = neckW * 0.92;
        const corkBotW = neckW * 0.72;
        const corkH = Math.max(13, neckH * 0.72);
        const targetCorkY = -h * 0.5 - corkH * 0.45;
        const corkY = lerp(targetCorkY - 26, targetCorkY, p);

        ctx.save();
        ctx.globalAlpha = clamp(bottle.corkProgress * 1.8, 0, 1);
        ctx.beginPath();
        ctx.moveTo(-corkTopW * 0.5, corkY);
        ctx.lineTo(corkTopW * 0.5, corkY);
        ctx.lineTo(corkBotW * 0.5, corkY + corkH);
        ctx.lineTo(-corkBotW * 0.5, corkY + corkH);
        ctx.closePath();

        const corkGrad = ctx.createLinearGradient(-corkTopW * 0.5, 0, corkTopW * 0.5, 0);
        corkGrad.addColorStop(0, '#996030');
        corkGrad.addColorStop(0.35, '#d6995c');
        corkGrad.addColorStop(1, '#75441c');
        ctx.fillStyle = corkGrad;
        ctx.fill();
        ctx.strokeStyle = '#f5d493';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        // Tiny gold star seal on cork
        ctx.fillStyle = '#ffe999';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('★', 0, corkY + corkH * 0.5);
        ctx.restore();
      }

      // Wax-Locked Bottle Chains & Seal Overlay
      if (isLocked) {
        ctx.save();
        // Diagonal enchanted crimson-gold wax ribbon
        ctx.strokeStyle = '#c4344e';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(-w * 0.46, -h * 0.14);
        ctx.lineTo(w * 0.46, h * 0.12);
        ctx.moveTo(w * 0.46, -h * 0.14);
        ctx.lineTo(-w * 0.46, h * 0.12);
        ctx.stroke();

        ctx.strokeStyle = '#f7cb66';
        ctx.lineWidth = 1.4;
        ctx.stroke();

        // Central golden wax emblem
        ctx.fillStyle = '#a81e39';
        ctx.beginPath();
        ctx.arc(0, -h * 0.01, Math.min(16, w * 0.28), 0, TAU);
        ctx.fill();
        ctx.strokeStyle = '#ffe08a';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Lock icon inside wax seal
        ctx.fillStyle = '#fff1c1';
        ctx.font = `800 ${Math.round(Math.min(13, w * 0.22))}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('🔒', 0, -h * 0.01 + 0.5);
        ctx.restore();
      }

      ctx.restore();
    }

    // Draw carved wooden/brass apothecary shelves
    _drawShelves(ctx, shelves) {
      for (let i = 0; i < shelves.length; i++) {
        const s = shelves[i];
        const shelfH = 12;

        // Soft drop shadow beneath shelf
        const shadow = ctx.createLinearGradient(0, s.y + shelfH, 0, s.y + shelfH + 22);
        shadow.addColorStop(0, 'rgba(0, 0, 0, 0.45)');
        shadow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = shadow;
        ctx.fillRect(s.x + 6, s.y + shelfH, s.w - 12, 22);

        // Shelf plank gradient
        const plank = ctx.createLinearGradient(0, s.y, 0, s.y + shelfH);
        plank.addColorStop(0, '#543c66');
        plank.addColorStop(0.25, '#3a274c');
        plank.addColorStop(1, '#201530');
        ctx.fillStyle = plank;
        ctx.beginPath();
        ctx.roundRect(s.x, s.y, s.w, shelfH, 6);
        ctx.fill();

        // Warm gold filigree trim along top edge
        ctx.strokeStyle = 'rgba(245, 205, 106, 0.42)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(s.x + 8, s.y + 1);
        ctx.lineTo(s.x + s.w - 8, s.y + 1);
        ctx.stroke();
      }
    }

    // Draw the continuous granular sand stream + falling particles between tilted source and dest
    _drawPourStream(ctx, pour, layout, bottles, time) {
      if (!pour || pour.phase !== 'pour') return;
      const col = global.SandLevels.SAND_COLORS[pour.colorId];
      if (!col) return;

      const streamStart = pour.mouthPos;
      const streamEnd = pour.landPos;
      if (!streamStart || !streamEnd) return;

      // Tapered granular core stream
      ctx.save();
      const grad = ctx.createLinearGradient(streamStart.x, streamStart.y, streamEnd.x, streamEnd.y);
      grad.addColorStop(0, col.light);
      grad.addColorStop(0.45, col.base);
      grad.addColorStop(1, col.dark);

      // Gentle fluttering granular stream width
      const streamW = Math.max(4.5, layout.bottleW * 0.115) * (0.9 + Math.sin(time * 42) * 0.1);
      ctx.strokeStyle = grad;
      ctx.lineWidth = streamW;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(streamStart.x, streamStart.y);
      const midX = lerp(streamStart.x, streamEnd.x, 0.5) + Math.sin(time * 35) * 1.1;
      const midY = lerp(streamStart.y, streamEnd.y, 0.5);
      ctx.quadraticCurveTo(midX, midY, streamEnd.x, streamEnd.y);
      ctx.stroke();

      // Inner sunlit sand highlight thread
      ctx.strokeStyle = col.sparkle;
      ctx.globalAlpha = 0.52;
      ctx.lineWidth = Math.max(1.5, streamW * 0.28);
      ctx.setLineDash([4, 5]);
      ctx.lineDashOffset = -(time * 210);
      ctx.beginPath();
      ctx.moveTo(streamStart.x, streamStart.y);
      ctx.quadraticCurveTo(midX, midY, streamEnd.x, streamEnd.y);
      ctx.stroke();
      ctx.restore();
    }

    // Draw enchanted arc between hinted source and destination bottle
    _drawHintArc(ctx, hint, layout, time) {
      if (!hint) return;
      const rFrom = layout.rects[hint.from];
      const rTo = layout.rects[hint.to];
      if (!rFrom || !rTo) return;

      const x1 = rFrom.cx;
      const y1 = rFrom.cy - rFrom.h * 0.56;
      const x2 = rTo.cx;
      const y2 = rTo.cy - rTo.h * 0.56;
      const midX = (x1 + x2) * 0.5;
      const midY = Math.min(y1, y2) - Math.min(72, Math.hypot(x2 - x1, y2 - y1) * 0.28 + 26);

      ctx.save();
      ctx.strokeStyle = '#ffe588';
      ctx.lineWidth = 2.6;
      ctx.setLineDash([7, 7]);
      ctx.lineDashOffset = -(time * 42);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo(midX, midY, x2, y2);
      ctx.stroke();

      // Arrowhead at destination
      ctx.setLineDash([]);
      ctx.fillStyle = '#ffe588';
      ctx.beginPath();
      ctx.arc(x2, y2, 4.5, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    // Main render entry point called every animation frame
    render(state) {
      const ctx = this.ctx;
      const W = this.width;
      const H = this.height;
      const { bottles, layout, mainCapacity, selectedIndex, hoveredIndex, pours, hint, showSymbols, completedCount, shakes, time } = state;
      const activePours = pours || [];

      ctx.clearRect(0, 0, W, H);

      // Subtle ambient apothecary spotlight + floating stardust motes
      const bgGlow = ctx.createRadialGradient(W * 0.5, H * 0.42, 20, W * 0.5, H * 0.42, Math.max(W, H) * 0.65);
      bgGlow.addColorStop(0, 'rgba(130, 92, 214, 0.14)');
      bgGlow.addColorStop(0.6, 'rgba(42, 28, 72, 0.04)');
      bgGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = bgGlow;
      ctx.fillRect(0, 0, W, H);

      for (let i = 0; i < this.ambientMotes.length; i++) {
        const m = this.ambientMotes[i];
        const mx = m.x * W + Math.sin(m.phase) * 8;
        const my = m.y * H;
        ctx.fillStyle = '#ffe9a8';
        ctx.globalAlpha = m.alpha * (0.6 + 0.4 * Math.sin(m.phase * 1.5));
        ctx.beginPath();
        ctx.arc(mx, my, m.r, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Draw apothecary wooden shelves
      this._drawShelves(ctx, layout.shelves);

      // Index active pouring sources & receiving destinations
      const pouringSrcSet = new Set();
      const receivingMap = new Map();
      for (let p = 0; p < activePours.length; p++) {
        const pour = activePours[p];
        pouringSrcSet.add(pour.fromIndex);
        if (pour.phase === 'pour') {
          receivingMap.set(pour.toIndex, pour);
        }
      }

      // Draw all stationary & receiving bottles first, then active airborne pouring bottles on top!
      for (let i = 0; i < bottles.length; i++) {
        if (pouringSrcSet.has(i)) continue;
        const b = bottles[i];
        const r = layout.rects[i];
        const isSelected = i === selectedIndex;
        const incoming = receivingMap.get(i);
        const liftY = isSelected
          ? -20
          : (i === hoveredIndex && !incoming && !global.SandSolver.isBottleLocked(b, completedCount) && !b.completed ? -5 : 0);

        let pourFillUnits = 0;
        let pourFillColor = null;
        let pourMoundPeak = 0;
        if (incoming) {
          pourFillUnits = incoming.amount * incoming.pourProgress;
          pourFillColor = incoming.colorId;
          // Mound peaks smoothly in middle of pour and settles flat at end
          pourMoundPeak = Math.sin(incoming.pourProgress * Math.PI);
        }

        const shakeOffset = shakes[i] ? Math.sin(shakes[i] * 48) * 6.5 * shakes[i] : 0;

        this._drawBottle(ctx, b, r, {
          x: r.cx,
          y: r.cy + liftY,
          angle: 0,
          scale: 1,
          selected: isSelected,
          hovered: i === hoveredIndex && !incoming,
          hintRole: hint ? (hint.from === i ? 'from' : hint.to === i ? 'to' : null) : null,
          isLocked: global.SandSolver.isBottleLocked(b, completedCount),
          showSymbols,
          pourDrainUnits: 0,
          pourFillUnits,
          pourFillColor,
          pourMoundPeak,
          shakeOffset,
          time
        });
      }

      // Draw all active falling sand streams BEHIND tilted pouring bottle mouths
      for (let p = 0; p < activePours.length; p++) {
        const pour = activePours[p];
        if (pour.phase === 'pour') {
          this._drawPourStream(ctx, pour, layout, bottles, time);
        }
      }

      // Draw individual falling sand grains
      for (let i = 0; i < this.grains.length; i++) {
        const p = this.grains[i];
        ctx.fillStyle = p.color;
        ctx.globalAlpha = p.alpha;
        ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
      }
      ctx.globalAlpha = 1;

      // Draw all active airborne pouring source bottles on top
      for (let p = 0; p < activePours.length; p++) {
        const pour = activePours[p];
        const b = bottles[pour.fromIndex];
        const r = layout.rects[pour.fromIndex];
        // Note: once committed (return phase), src.layers has already been popped, so drainUnits is 0!
        const drainUnits = pour.phase === 'pour' ? pour.amount * pour.pourProgress : 0;

        this._drawBottle(ctx, b, r, {
          x: pour.curX,
          y: pour.curY,
          angle: pour.curAngle,
          scale: 1,
          selected: true,
          hovered: false,
          hintRole: null,
          isLocked: false,
          showSymbols,
          pourDrainUnits: drainUnits,
          pourFillUnits: 0,
          pourFillColor: null,
          pourMoundPeak: 0,
          shakeOffset: 0,
          time
        });
      }

      // Draw hint connecting arc on top of bottles
      if (hint) {
        this._drawHintArc(ctx, hint, layout, time);
      }

      // Draw celebration sparkles & sand-dust puffs
      for (let i = 0; i < this.sparkles.length; i++) {
        const s = this.sparkles[i];
        const t = s.life / s.maxLife;
        const alpha = (1 - t) * (s.kind === 'star' ? 0.95 : 0.72);
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = s.color;
        if (s.kind === 'star') {
          const r = s.size * (1 - t * 0.4);
          ctx.beginPath();
          ctx.moveTo(0, -r * 1.4);
          ctx.lineTo(r * 0.45, -r * 0.45);
          ctx.lineTo(r * 1.4, 0);
          ctx.lineTo(r * 0.45, r * 0.45);
          ctx.lineTo(0, r * 1.4);
          ctx.lineTo(-r * 0.45, r * 0.45);
          ctx.lineTo(-r * 1.4, 0);
          ctx.lineTo(-r * 0.45, -r * 0.45);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, s.size * (1 - t * 0.35), 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      }
    }
  }

  global.SandRenderer = SandRenderer;
  global.SandEase = { easeInOutCubic, lerp, clamp };
})(window);
