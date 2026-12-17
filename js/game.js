/* Main Game Controller for Magic Sand Sort
 * Manages state, smooth pouring animations, boosters, persistence, and UI.
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'magic_sand_sort_save_v1';

  const DEFAULT_SAVE = {
    stardust: 120,
    extraBottleCharges: 2,
    shuffleCharges: 2,
    muted: false,
    showSymbols: false,
    lastMode: 'classic',
    levels: {
      classic: 1,
      tall: 1,
      mystery: 1,
      zen: 1
    }
  };

  function loadSave() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return JSON.parse(JSON.stringify(DEFAULT_SAVE));
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_SAVE,
        ...parsed,
        levels: { ...DEFAULT_SAVE.levels, ...(parsed.levels || {}) }
      };
    } catch (_) {
      return JSON.parse(JSON.stringify(DEFAULT_SAVE));
    }
  }

  function persistSave(save) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
    } catch (_) {
      // Ignore storage failures in strict sandboxed iframes
    }
  }

  class MagicSandGame {
    constructor() {
      this.save = loadSave();
      this.mode = this.save.lastMode || 'classic';
      this.levelNum = this.save.levels[this.mode] || 1;
      this.hasStarted = false;

      // DOM elements
      this.canvas = document.getElementById('game-canvas');
      this.stageWrap = document.getElementById('stage-wrap');
      this.renderer = new global.SandRenderer(this.canvas);

      this.elModeBadge = document.getElementById('mode-badge');
      this.elLevelTitle = document.getElementById('level-title');
      this.elMoves = document.getElementById('moves-count');
      this.elStardust = document.getElementById('stardust-count');
      this.elTwistBanner = document.getElementById('twist-banner');
      this.elTwistText = document.getElementById('twist-text');
      this.elToast = document.getElementById('toast');
      this.elDeadlockBar = document.getElementById('deadlock-bar');

      this.btnUndo = document.getElementById('btn-undo');
      this.btnRestart = document.getElementById('btn-restart');
      this.btnHint = document.getElementById('btn-hint');
      this.btnAddBottle = document.getElementById('btn-add-bottle');
      this.btnShuffle = document.getElementById('btn-shuffle');
      this.btnSymbols = document.getElementById('btn-symbols');
      this.btnSound = document.getElementById('btn-sound');
      this.btnMenu = document.getElementById('btn-menu');

      this.badgeUndo = document.getElementById('badge-undo');
      this.badgeBottle = document.getElementById('badge-bottle');
      this.badgeShuffle = document.getElementById('badge-shuffle');
      this.iconSoundOn = document.getElementById('icon-sound-on');
      this.iconSoundOff = document.getElementById('icon-sound-off');

      this.modalMenu = document.getElementById('modal-menu');
      this.modalWin = document.getElementById('modal-win');
      this.btnPlay = document.getElementById('btn-play');
      this.btnCloseMenu = document.getElementById('btn-close-menu');
      this.btnNextLevel = document.getElementById('btn-next-level');
      this.btnWinMenu = document.getElementById('btn-win-menu');

      // Level runtime state
      this.levelConfig = null;
      this.initialBottlesSnapshot = null;
      this.bottles = [];
      this.mainCapacity = 4;
      this.layout = { rects: [], shelves: [], bottleW: 60, bottleH: 160 };
      this.selectedIndex = -1;
      this.hoveredIndex = -1;
      this.moves = 0;
      this.undosLeft = 5;
      this.addedBottlesThisLevel = 0;
      this.history = [];
      this.pours = [];
      this.nextPourId = 1;
      this.hint = null;
      this.shakes = {};
      this.won = false;
      this.toastTimer = null;

      // Apply saved preferences
      global.SandAudio.setMuted(this.save.muted);
      this._syncPreferenceIcons();

      // Bind events
      this._bindEvents();
      this._handleResize();

      // Preload current level visually behind title menu so canvas looks alive!
      this.loadLevel(this.mode, this.levelNum, false);
      this._updateMenuMeta();

      // Animation loop
      this.lastTime = performance.now();
      this.elapsed = 0;
      requestAnimationFrame((t) => this._tick(t));
    }

    _bindEvents() {
      window.addEventListener('resize', () => this._handleResize());

      // Pointer interactions on canvas
      this.canvas.addEventListener('pointerdown', (e) => {
        if (e.button !== undefined && e.button !== 0) return;
        global.SandAudio.ensureContext();
        const pos = this._eventToCanvas(e);
        this._handleCanvasTap(pos.x, pos.y);
      });

      this.canvas.addEventListener('pointermove', (e) => {
        if (e.pointerType === 'touch') return;
        const pos = this._eventToCanvas(e);
        const hit = this._hitTestBottle(pos.x, pos.y);
        this.hoveredIndex = hit >= 0 && !this._isBottleBusy(hit) ? hit : -1;
        this.canvas.style.cursor = this.hoveredIndex >= 0 ? 'pointer' : 'default';
      });

      this.canvas.addEventListener('pointerleave', () => {
        this.hoveredIndex = -1;
      });

      // Top HUD buttons
      this.btnMenu.addEventListener('click', () => {
        global.SandAudio.playSelect(0.9);
        this._openMenu();
      });

      this.btnSound.addEventListener('click', () => {
        this.save.muted = !this.save.muted;
        global.SandAudio.setMuted(this.save.muted);
        if (!this.save.muted) global.SandAudio.playSelect(1.1);
        persistSave(this.save);
        this._syncPreferenceIcons();
      });

      this.btnSymbols.addEventListener('click', () => {
        this.save.showSymbols = !this.save.showSymbols;
        global.SandAudio.playSelect(1.05);
        persistSave(this.save);
        this._syncPreferenceIcons();
        this.showToast(this.save.showSymbols ? 'Alchemical Symbols ON' : 'Alchemical Symbols OFF');
      });

      // Bottom Boosters
      this.btnUndo.addEventListener('click', () => this.doUndo());
      this.btnRestart.addEventListener('click', () => this.doRestart());
      this.btnHint.addEventListener('click', () => this.doHint());
      this.btnAddBottle.addEventListener('click', () => this.doAddBottle());
      this.btnShuffle.addEventListener('click', () => this.doShuffle());

      // Deadlock quick actions
      document.getElementById('btn-deadlock-undo').addEventListener('click', () => this.doUndo());
      document.getElementById('btn-deadlock-bottle').addEventListener('click', () => this.doAddBottle());
      document.getElementById('btn-deadlock-restart').addEventListener('click', () => this.doRestart());

      // Menu modal mode cards
      const modeCards = document.querySelectorAll('.mode-card');
      modeCards.forEach((card) => {
        card.addEventListener('click', () => {
          global.SandAudio.playSelect(1.0);
          modeCards.forEach((c) => c.classList.remove('active'));
          card.classList.add('active');
          this.pendingMode = card.dataset.mode;
        });
      });
      this.pendingMode = this.mode;

      this.btnPlay.addEventListener('click', () => {
        global.SandAudio.ensureContext();
        global.SandAudio.playMagic();
        const chosenMode = this.pendingMode || this.mode;
        this.save.lastMode = chosenMode;
        persistSave(this.save);
        this.modalMenu.classList.add('hidden');
        this.hasStarted = true;
        if (chosenMode !== this.mode) {
          this.loadLevel(chosenMode, this.save.levels[chosenMode] || 1, true);
        } else {
          this._updateHUD();
        }
      });

      this.btnCloseMenu.addEventListener('click', () => {
        global.SandAudio.playDeselect();
        this.modalMenu.classList.add('hidden');
      });

      // Win modal actions
      this.btnNextLevel.addEventListener('click', () => {
        global.SandAudio.playSelect(1.15);
        this.modalWin.classList.add('hidden');
        this.loadLevel(this.mode, this.save.levels[this.mode], true);
      });

      this.btnWinMenu.addEventListener('click', () => {
        global.SandAudio.playSelect(0.95);
        this.modalWin.classList.add('hidden');
        this._openMenu();
      });

      // Keyboard shortcuts
      window.addEventListener('keydown', (e) => {
        if (!this.modalMenu.classList.contains('hidden')) return;
        if (!this.modalWin.classList.contains('hidden')) {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            this.btnNextLevel.click();
          }
          return;
        }
        const k = e.key.toLowerCase();
        if (k === 'z') this.doUndo();
        else if (k === 'r') this.doRestart();
        else if (k === 'h') this.doHint();
        else if (k === 'b') this.doAddBottle();
        else if (k === 'escape') this._openMenu();
      });
    }

    _syncPreferenceIcons() {
      this.iconSoundOn.classList.toggle('hidden', this.save.muted);
      this.iconSoundOff.classList.toggle('hidden', !this.save.muted);
      this.btnSymbols.classList.toggle('active-toggle', !!this.save.showSymbols);
    }

    _openMenu() {
      this.pendingMode = this.mode;
      document.querySelectorAll('.mode-card').forEach((c) => {
        c.classList.toggle('active', c.dataset.mode === this.mode);
      });
      this._updateMenuMeta();
      this.btnCloseMenu.classList.toggle('hidden', !this.hasStarted);
      this.modalMenu.classList.remove('hidden');
    }

    _updateMenuMeta() {
      ['classic', 'tall', 'mystery', 'zen'].forEach((m) => {
        const el = document.getElementById('meta-' + m);
        if (el) el.textContent = `Level ${this.save.levels[m] || 1}`;
      });
    }

    _handleResize() {
      const rect = this.stageWrap.getBoundingClientRect();
      this.renderer.resize(rect.width, rect.height);
      if (this.bottles.length > 0) {
        this.layout = this.renderer.computeLayout(this.bottles, this.mainCapacity);
        for (let i = 0; i < this.pours.length; i++) {
          this._recomputePourGeometry(this.pours[i]);
        }
      }
    }

    _isBottleBusy(index) {
      for (let i = 0; i < this.pours.length; i++) {
        const p = this.pours[i];
        if (p.fromIndex === index) return true;
        if (p.toIndex === index && p.phase !== 'return') return true;
      }
      return false;
    }

    _isBottleAirborne(index) {
      for (let i = 0; i < this.pours.length; i++) {
        if (this.pours[i].fromIndex === index) return true;
      }
      return false;
    }

    _recomputePourGeometry(p) {
      const srcRect = this.layout.rects[p.fromIndex];
      const dstRect = this.layout.rects[p.toIndex];
      if (!srcRect || !dstRect) return;
      const targetMouthX = dstRect.cx;
      const targetMouthY = dstRect.cy - dstRect.h * 0.5 - 10;
      p.pourX = targetMouthX - (srcRect.h * 0.5) * Math.sin(p.tiltAngle);
      p.pourY = targetMouthY + (srcRect.h * 0.5) * Math.cos(p.tiltAngle);
      if (p.phase === 'pour') {
        p.curX = p.pourX;
        p.curY = p.pourY;
      }
    }

    _eventToCanvas(e) {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top
      };
    }

    _hitTestBottle(px, py) {
      const rects = this.layout.rects;
      for (let i = 0; i < rects.length; i++) {
        const r = rects[i];
        const padX = Math.max(10, r.w * 0.22);
        const padY = 24;
        if (
          px >= r.cx - r.w * 0.5 - padX &&
          px <= r.cx + r.w * 0.5 + padX &&
          py >= r.cy - r.h * 0.5 - padY &&
          py <= r.cy + r.h * 0.5 + 14
        ) {
          return i;
        }
      }
      return -1;
    }

    _cloneBottles(bottles) {
      return bottles.map((b) => ({
        id: b.id,
        capacity: b.capacity,
        layers: b.layers.slice(),
        revealedFrom: b.revealedFrom || 0,
        lockedUntil: b.lockedUntil || 0,
        completed: !!b.completed,
        corkProgress: b.corkProgress || 0
      }));
    }

    loadLevel(mode, levelNum, playBurst = true) {
      global.SandAudio.stopAllPours();
      this.mode = mode;
      this.levelNum = levelNum;

      const generated = global.SandLevels.generateLevel(mode, levelNum);
      this.levelConfig = generated.config;
      this.mainCapacity = generated.config.capacity;
      this.bottles = this._cloneBottles(generated.bottles);
      this.initialBottlesSnapshot = this._cloneBottles(generated.bottles);

      this.selectedIndex = -1;
      this.hoveredIndex = -1;
      this.moves = 0;
      this.undosLeft = 5;
      this.addedBottlesThisLevel = 0;
      this.history = [];
      this.pours = [];
      this.hint = null;
      this.shakes = {};
      this.won = false;

      this.elDeadlockBar.classList.add('hidden');
      this.modalWin.classList.add('hidden');

      this.layout = this.renderer.computeLayout(this.bottles, this.mainCapacity);
      this._updateHUD();

      if (this.levelConfig.twistLabel) {
        this.elTwistText.textContent = this.levelConfig.twistLabel;
        this.elTwistBanner.classList.remove('hidden');
      } else {
        this.elTwistBanner.classList.add('hidden');
      }

      if (playBurst) {
        this.layout.rects.forEach((r) => {
          this.renderer.emitBurst(r.cx, r.cy, '#ffe599', 4);
        });
      }
    }

    _updateHUD() {
      this.elModeBadge.textContent = global.SandLevels.getModeLabel(this.mode);
      this.elLevelTitle.textContent = `Level ${this.levelNum}`;
      this.elMoves.textContent = String(this.moves);
      this.elStardust.textContent = String(this.save.stardust);

      const hasActivePours = this.pours.length > 0;

      // Booster badges
      this.badgeUndo.textContent = this.undosLeft > 0 ? String(this.undosLeft) : '10★';
      this.badgeUndo.classList.toggle('cost', this.undosLeft <= 0);
      this.btnUndo.disabled = this.history.length === 0 || hasActivePours;

      this.badgeBottle.textContent = this.save.extraBottleCharges > 0 ? String(this.save.extraBottleCharges) : '25★';
      this.badgeBottle.classList.toggle('cost', this.save.extraBottleCharges <= 0);
      this.btnAddBottle.disabled = this.addedBottlesThisLevel >= 2 || hasActivePours;

      this.badgeShuffle.textContent = this.save.shuffleCharges > 0 ? String(this.save.shuffleCharges) : '20★';
      this.badgeShuffle.classList.toggle('cost', this.save.shuffleCharges <= 0);
      this.btnShuffle.disabled = hasActivePours || this.won;

      this.btnHint.disabled = hasActivePours || this.won;
      this.btnRestart.disabled = false;
    }

    showToast(msg, durationMs = 2100) {
      this.elToast.textContent = msg;
      this.elToast.classList.remove('hidden');
      clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => {
        this.elToast.classList.add('hidden');
      }, durationMs);
    }

    _triggerShake(index) {
      this.shakes[index] = 1.0;
    }

    _handleCanvasTap(px, py) {
      if (this.won) return;
      if (!this.modalMenu.classList.contains('hidden')) return;

      const idx = this._hitTestBottle(px, py);
      if (idx < 0) {
        if (this.selectedIndex >= 0) {
          this.selectedIndex = -1;
          global.SandAudio.playDeselect();
        }
        return;
      }

      // Non-blocking multi-pour: ignore bottles currently involved in an active pour,
      // while allowing any other two free bottles to select and pour immediately!
      if (this._isBottleAirborne(idx)) {
        return;
      }
      if (this._isBottleBusy(idx)) {
        global.SandAudio.playInvalid();
        this._triggerShake(idx);
        return;
      }

      const tapped = this.bottles[idx];
      const completedCount = global.SandSolver.countCompleted(this.bottles, this.mainCapacity);

      // Cannot interact with wax-locked bottle
      if (global.SandSolver.isBottleLocked(tapped, completedCount)) {
        global.SandAudio.playInvalid();
        this._triggerShake(idx);
        const remaining = tapped.lockedUntil - completedCount;
        this.showToast(`Wax-sealed! Complete ${remaining} pure sand bottle to unlock.`);
        return;
      }

      // If no bottle currently selected -> select tapped bottle if it has sand & is not completed
      if (this.selectedIndex < 0) {
        if (tapped.layers.length === 0) {
          global.SandAudio.playInvalid();
          this._triggerShake(idx);
          return;
        }
        if (tapped.completed) {
          global.SandAudio.playSelect(1.3);
          this._triggerShake(idx);
          return;
        }
        this.selectedIndex = idx;
        global.SandAudio.playSelect(0.95 + (tapped.layers.length / tapped.capacity) * 0.2);
        return;
      }

      // Tapped the already-selected bottle -> deselect
      if (this.selectedIndex === idx) {
        this.selectedIndex = -1;
        global.SandAudio.playDeselect();
        return;
      }

      // Guard in case selectedIndex somehow became busy
      if (this._isBottleBusy(this.selectedIndex)) {
        this.selectedIndex = -1;
        return;
      }

      // Attempt pour from selectedIndex -> idx
      const src = this.bottles[this.selectedIndex];
      const amt = global.SandSolver.getPourAmount(src, tapped, this.mainCapacity, completedCount);
      if (amt > 0) {
        this._startPour(this.selectedIndex, idx, amt);
      } else {
        global.SandAudio.playInvalid();
        this._triggerShake(idx);
        if (tapped.layers.length > 0 && !tapped.completed) {
          this.selectedIndex = idx;
        } else {
          this.selectedIndex = -1;
        }
      }
    }

    _startPour(fromIndex, toIndex, amount) {
      this.hint = null;
      this.elDeadlockBar.classList.add('hidden');

      const srcBottle = this.bottles[fromIndex];
      const srcRect = this.layout.rects[fromIndex];
      const dstRect = this.layout.rects[toIndex];
      const colorId = srcBottle.layers[srcBottle.layers.length - 1];

      // Decide pour side: pour from left if source is left of dest, unless too close to left edge
      let pourFromLeft = srcRect.cx <= dstRect.cx;
      if (pourFromLeft && dstRect.cx - srcRect.h * 0.72 < 14) pourFromLeft = false;
      if (!pourFromLeft && dstRect.cx + srcRect.h * 0.72 > this.renderer.width - 14) pourFromLeft = true;

      const tiltAngle = pourFromLeft ? 1.32 : -1.32; // ~75.6 deg
      const targetMouthX = dstRect.cx;
      const targetMouthY = dstRect.cy - dstRect.h * 0.5 - 10;

      // Exact center (pourX, pourY) so tilted bottle mouth sits right above destination bottle mouth!
      const pourX = targetMouthX - (srcRect.h * 0.5) * Math.sin(tiltAngle);
      const pourY = targetMouthY + (srcRect.h * 0.5) * Math.cos(tiltAngle);

      const pourDuration = 0.34 + amount * 0.13;

      this.pours.push({
        id: this.nextPourId++,
        fromIndex,
        toIndex,
        amount,
        colorId,
        phase: 'move',
        t: 0,
        moveDuration: 0.22,
        pourDuration,
        returnDuration: 0.20,
        startX: srcRect.cx,
        startY: srcRect.cy - 20,
        pourX,
        pourY,
        curX: srcRect.cx,
        curY: srcRect.cy - 20,
        curAngle: 0,
        tiltAngle,
        pourProgress: 0,
        mouthPos: { x: targetMouthX, y: targetMouthY },
        landPos: { x: dstRect.cx, y: dstRect.cy },
        audioStarted: false,
        committed: false
      });

      this.selectedIndex = -1;
      if (this.hoveredIndex === fromIndex || this.hoveredIndex === toIndex) {
        this.hoveredIndex = -1;
      }
      this.moves++;
      this._updateHUD();
    }

    _commitPourState(p) {
      if (!p || p.committed) return;
      p.committed = true;

      // Snapshot exact pre-commit state so concurrent pours undo cleanly one move at a time!
      this.history.push({
        bottles: this._cloneBottles(this.bottles),
        moveDelta: 1
      });
      if (this.history.length > 40) this.history.shift();

      const src = this.bottles[p.fromIndex];
      const dst = this.bottles[p.toIndex];
      const prevCompleted = global.SandSolver.countCompleted(this.bottles, this.mainCapacity);

      for (let k = 0; k < p.amount; k++) {
        src.layers.pop();
        dst.layers.push(p.colorId);
      }

      // Reveal any newly exposed mystery sand layer in source bottle!
      if (src.revealedFrom > 0 && src.layers.length - 1 < src.revealedFrom) {
        src.revealedFrom = Math.max(0, src.layers.length - 1);
        if (src.layers.length > 0) {
          const revealedCol = global.SandLevels.SAND_COLORS[src.layers[src.layers.length - 1]];
          const sr = this.layout.rects[p.fromIndex];
          this.renderer.emitBurst(sr.cx, sr.cy - 10, revealedCol ? revealedCol.light : '#ffe599', 16);
          global.SandAudio.playUnlock();
        }
      }

      // Check destination bottle completion -> pop cork & celebrate!
      if (global.SandSolver.isBottleComplete(dst, this.mainCapacity)) {
        dst.completed = true;
        dst.corkProgress = 0.01;
        const dr = this.layout.rects[p.toIndex];
        const col = global.SandLevels.SAND_COLORS[p.colorId];
        this.renderer.emitBurst(dr.cx, dr.cy - dr.h * 0.45, col ? col.sparkle : '#ffe599', 30);
        global.SandAudio.playBottleComplete();
      }

      // Check if any wax-locked bottle just unlocked!
      const newCompleted = global.SandSolver.countCompleted(this.bottles, this.mainCapacity);
      if (newCompleted > prevCompleted) {
        for (let i = 0; i < this.bottles.length; i++) {
          const b = this.bottles[i];
          if (b.lockedUntil > 0 && b.lockedUntil > prevCompleted && b.lockedUntil <= newCompleted) {
            const br = this.layout.rects[i];
            this.renderer.emitBurst(br.cx, br.cy, '#ff8599', 26);
            this.renderer.emitBurst(br.cx, br.cy, '#ffe588', 22);
            global.SandAudio.playUnlock();
            this.showToast('Golden Wax Seal Broken!');
          }
        }
      }
    }

    _onPourFinished(pourId) {
      const idx = this.pours.findIndex((item) => item.id === pourId);
      if (idx >= 0) this.pours.splice(idx, 1);
      this._updateHUD();

      // Wait until all simultaneous pours settle before triggering Win or Deadlock
      if (this.pours.length > 0) return;

      // Check Win Condition
      if (!this.won && global.SandSolver.isWon(this.bottles, this.mainCapacity)) {
        this._handleWin();
        return;
      }

      // Check Deadlock (no valid pours remaining)
      if (!this.won && !global.SandSolver.hasAnyValidMove(this.bottles, this.mainCapacity)) {
        this.elDeadlockBar.classList.remove('hidden');
      }
    }

    _handleWin() {
      this.won = true;
      global.SandAudio.playWin();

      const reward = 25 + this.levelConfig.numColors * 4 + (this.mainCapacity === 5 ? 10 : 0);
      this.save.stardust += reward;
      this.save.levels[this.mode] = (this.save.levels[this.mode] || 1) + 1;
      persistSave(this.save);
      this._updateHUD();

      // Grand celebration burst across bottles!
      this.layout.rects.forEach((r, idx) => {
        setTimeout(() => {
          const b = this.bottles[idx];
          const col = b.layers.length > 0 ? global.SandLevels.SAND_COLORS[b.layers[0]] : null;
          this.renderer.emitBurst(r.cx, r.cy - r.h * 0.35, col ? col.light : '#ffe599', 22);
        }, idx * 55);
      });

      setTimeout(() => {
        document.getElementById('win-title').textContent = `Level ${this.levelNum} Complete!`;
        document.getElementById('win-subtitle').textContent =
          this.mode === 'tall'
            ? 'Every tall alchemy flask is sealed with pure sand!'
            : this.mode === 'mystery'
              ? 'All veiled sands unveiled and sorted!'
              : 'Every bottle is corked with pure shimmering sand.';
        document.getElementById('win-moves').textContent = String(this.moves);
        document.getElementById('win-reward').textContent = `+${reward} ★`;
        document.getElementById('win-bottles').textContent = String(this.levelConfig.numColors);
        this.modalWin.classList.remove('hidden');
      }, 620);
    }

    // Boosters
    doUndo() {
      if (this.pours.length > 0 || this.history.length === 0 || this.won) return;

      if (this.undosLeft > 0) {
        this.undosLeft--;
      } else if (this.save.stardust >= 10) {
        this.save.stardust -= 10;
        persistSave(this.save);
      } else {
        global.SandAudio.playInvalid();
        this.showToast('Need 10 ★ Stardust for extra Undo!');
        return;
      }

      const prev = this.history.pop();
      this.bottles = this._cloneBottles(prev.bottles);
      this.moves = Math.max(0, this.moves - (prev.moveDelta !== undefined ? prev.moveDelta : 1));
      this.selectedIndex = -1;
      this.hint = null;
      this.elDeadlockBar.classList.add('hidden');
      this.layout = this.renderer.computeLayout(this.bottles, this.mainCapacity);
      global.SandAudio.playSelect(0.85);
      this._updateHUD();
    }

    doRestart() {
      global.SandAudio.stopAllPours();
      this.pours = [];
      global.SandAudio.playMagic();
      this.bottles = this._cloneBottles(this.initialBottlesSnapshot);
      this.selectedIndex = -1;
      this.moves = 0;
      this.undosLeft = 5;
      this.addedBottlesThisLevel = 0;
      this.history = [];
      this.hint = null;
      this.won = false;
      this.elDeadlockBar.classList.add('hidden');
      this.layout = this.renderer.computeLayout(this.bottles, this.mainCapacity);
      this._updateHUD();
      this.showToast('Level Reset');
    }

    doHint() {
      if (this.pours.length > 0 || this.won) return;
      if (this.hint) {
        this.showToast('Follow the golden arc!');
        return;
      }
      const cost = 15;
      if (this.save.stardust < cost) {
        global.SandAudio.playInvalid();
        this.showToast(`Need ${cost} ★ Stardust for a Magic Hint!`);
        return;
      }

      const path = global.SandSolver.solve(this.bottles, this.mainCapacity, 10000);
      if (!path || path.length === 0) {
        global.SandAudio.playInvalid();
        this.showToast('No direct path found — try Undo, +Bottle, or Sift!');
        return;
      }

      this.save.stardust -= cost;
      persistSave(this.save);
      this.hint = path[0];
      this.selectedIndex = -1;
      global.SandAudio.playMagic();
      this._updateHUD();
    }

    doAddBottle() {
      if (this.pours.length > 0 || this.won) return;
      if (this.addedBottlesThisLevel >= 2) {
        global.SandAudio.playInvalid();
        this.showToast('Maximum extra bottles summoned for this level!');
        return;
      }

      if (this.save.extraBottleCharges > 0) {
        this.save.extraBottleCharges--;
      } else if (this.save.stardust >= 25) {
        this.save.stardust -= 25;
      } else {
        global.SandAudio.playInvalid();
        this.showToast('Need 25 ★ Stardust to summon an extra bottle!');
        return;
      }
      persistSave(this.save);

      this.addedBottlesThisLevel++;
      this.bottles.push({
        id: this.bottles.length,
        capacity: this.mainCapacity,
        layers: [],
        revealedFrom: 0,
        lockedUntil: 0,
        completed: false,
        corkProgress: 0
      });
      this.selectedIndex = -1;
      this.hint = null;
      this.elDeadlockBar.classList.add('hidden');
      this.layout = this.renderer.computeLayout(this.bottles, this.mainCapacity);

      const newRect = this.layout.rects[this.bottles.length - 1];
      this.renderer.emitBurst(newRect.cx, newRect.cy, '#ffe588', 28);
      global.SandAudio.playMagic();
      this._updateHUD();
      this.showToast('Summoned an empty alchemy bottle!');
    }

    doShuffle() {
      if (this.pours.length > 0 || this.won) return;
      if (this.save.shuffleCharges <= 0 && this.save.stardust < 20) {
        global.SandAudio.playInvalid();
        this.showToast('Need 20 ★ Stardust for Magic Sift!');
        return;
      }

      // Save undo point before sift
      this.history.push({
        bottles: this._cloneBottles(this.bottles),
        moveDelta: 0
      });

      const ok = global.SandLevels.siftBottles(this.bottles, this.mainCapacity);
      if (!ok) {
        this.history.pop();
        global.SandAudio.playInvalid();
        this.showToast('Nothing left to sift!');
        return;
      }

      if (this.save.shuffleCharges > 0) {
        this.save.shuffleCharges--;
      } else {
        this.save.stardust -= 20;
      }
      persistSave(this.save);

      this.selectedIndex = -1;
      this.hint = null;
      this.elDeadlockBar.classList.add('hidden');
      global.SandAudio.playMagic();
      this.layout.rects.forEach((r, idx) => {
        if (!this.bottles[idx].completed) {
          this.renderer.emitBurst(r.cx, r.cy, '#c8a6ff', 10);
        }
      });
      this._updateHUD();
      this.showToast('Magic Sift rearranged the sands!');
    }

    // Main animation & physics tick
    _tick(now) {
      const dt = Math.min(0.05, (now - this.lastTime) / 1000);
      this.lastTime = now;
      this.elapsed += dt;

      // Update cork animations
      for (let i = 0; i < this.bottles.length; i++) {
        const b = this.bottles[i];
        if (b.completed && b.corkProgress < 1) {
          b.corkProgress = Math.min(1, b.corkProgress + dt * 3.4);
        }
      }

      // Decay invalid-tap shakes
      for (const k in this.shakes) {
        this.shakes[k] -= dt * 3.2;
        if (this.shakes[k] <= 0) delete this.shakes[k];
      }

      // Update all active concurrent pour choreographies
      if (this.pours.length > 0) {
        const snapshot = this.pours.slice();
        for (let i = 0; i < snapshot.length; i++) {
          this._updatePour(snapshot[i], dt);
        }
      }

      // Update falling sand grains & ambient stardust
      this.renderer.updateParticles(dt);

      // Render entire canvas scene
      this.renderer.render({
        bottles: this.bottles,
        layout: this.layout,
        mainCapacity: this.mainCapacity,
        selectedIndex: this.selectedIndex,
        hoveredIndex: this.hoveredIndex,
        pours: this.pours,
        hint: this.hint,
        showSymbols: !!this.save.showSymbols,
        completedCount: global.SandSolver.countCompleted(this.bottles, this.mainCapacity),
        shakes: this.shakes,
        time: this.elapsed
      });

      requestAnimationFrame((t) => this._tick(t));
    }

    _updatePour(p, dt) {
      const { easeInOutCubic, lerp } = global.SandEase;
      const srcRect = this.layout.rects[p.fromIndex];
      const dstRect = this.layout.rects[p.toIndex];
      const dstBottle = this.bottles[p.toIndex];

      p.t += dt;

      if (p.phase === 'move') {
        const u = Math.min(1, p.t / p.moveDuration);
        const e = easeInOutCubic(u);
        p.curX = lerp(p.startX, p.pourX, e);
        // Subtle upward lift arc while traveling
        const arc = Math.sin(u * Math.PI) * 26;
        p.curY = lerp(p.startY, p.pourY, e) - arc;
        p.curAngle = lerp(0, p.tiltAngle * 0.72, e);

        if (u >= 1) {
          p.phase = 'pour';
          p.t = 0;
          if (!p.audioStarted) {
            p.audioStarted = true;
            const fillRatio = dstBottle.layers.length / dstBottle.capacity;
            global.SandAudio.startPour(p.id, fillRatio, p.pourDuration);
          }
        }
      } else if (p.phase === 'pour') {
        const u = Math.min(1, p.t / p.pourDuration);
        p.pourProgress = u;
        // Tilt slightly steeper as more sand drains out!
        p.curAngle = lerp(p.tiltAngle * 0.78, p.tiltAngle * 1.05, easeInOutCubic(u));

        // Exact world mouth position of the tilted source bottle
        const mouthX = p.curX + (srcRect.h * 0.5) * Math.sin(p.curAngle);
        const mouthY = p.curY - (srcRect.h * 0.5) * Math.cos(p.curAngle);

        // Exact rising sand surface inside destination bottle
        const dstBodyTop = dstRect.cy - dstRect.h * 0.5 + dstRect.neckH + Math.min(20, dstRect.h * 0.11) + 2;
        const dstBodyBot = dstRect.cy + dstRect.h * 0.5 - 4;
        const unitH = (dstBodyBot - dstBodyTop) / dstBottle.capacity;
        const currentUnits = dstBottle.layers.length + p.amount * u;
        const surfaceY = dstBodyBot - currentUnits * unitH;

        p.mouthPos = { x: mouthX, y: mouthY };
        p.landPos = { x: dstRect.cx, y: surfaceY };

        // Emit live falling granular sand grains + dust!
        this.renderer.emitPourGrains(mouthX, mouthY, dstRect.cx, surfaceY, p.colorId, 1.15);

        if (u >= 1) {
          global.SandAudio.stopPour(p.id);
          this._commitPourState(p);
          p.phase = 'return';
          p.t = 0;
          p.returnStartX = p.curX;
          p.returnStartY = p.curY;
          p.returnStartAngle = p.curAngle;
        }
      } else if (p.phase === 'return') {
        const u = Math.min(1, p.t / p.returnDuration);
        const e = easeInOutCubic(u);
        p.curX = lerp(p.returnStartX, srcRect.cx, e);
        p.curY = lerp(p.returnStartY, srcRect.cy, e);
        p.curAngle = lerp(p.returnStartAngle, 0, e);

        if (u >= 1) {
          this._onPourFinished(p.id);
        }
      }
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    global.game = new MagicSandGame();
  });
})(window);
