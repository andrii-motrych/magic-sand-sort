/* Procedural Web Audio ASMR Sand & Alchemy Sound Engine
 * Zero external audio files needed — works cleanly in itch.io iframes and offline.
 */
(function (global) {
  'use strict';

  class SandAudio {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.noiseBuffer = null;
      this.activePours = new Map();
    }

    ensureContext() {
      if (this.muted) return null;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
        this._buildNoiseBuffer();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    _buildNoiseBuffer() {
      const ctx = this.ctx;
      const sampleRate = ctx.sampleRate;
      const length = sampleRate * 2;
      const buffer = ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);

      // Granular sand noise: white noise modulated with tiny micro-impulse grains
      let last = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        const sparkle = Math.random() > 0.965 ? (Math.random() * 2 - 1) * 1.6 : 0;
        const val = (white * 0.65 - last * 0.35) + sparkle * 0.45;
        last = white * 0.5;
        data[i] = Math.max(-1, Math.min(1, val));
      }
      this.noiseBuffer = buffer;
    }

    setMuted(muted) {
      this.muted = !!muted;
      if (this.muted) {
        this.stopAllPours();
      }
    }

    // Subtle glass bottle tap / lift clink
    playSelect(pitchScale = 1.0) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;

      const osc = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc2.type = 'triangle';
      const baseFreq = 690 * pitchScale;
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.08, now + 0.09);

      osc2.frequency.setValueAtTime(baseFreq * 2.41, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.14);

      osc.connect(gain);
      osc2.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc2.start(now);
      osc.stop(now + 0.16);
      osc2.stop(now + 0.16);
    }

    // Soft glass set-down thud
    playDeselect() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(210, now + 0.08);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.08, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.09);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.1);
    }

    // Invalid pour wobble thump
    playInvalid() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(195, now);
      osc.frequency.linearRampToValueAtTime(145, now + 0.13);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.12, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.16);
    }

    // Start continuous ASMR granular sand pouring loop (supports multiple concurrent pours)
    startPour(pourId = 'default', fillRatioStart = 0.2, durationSec = 0.55) {
      this.stopPour(pourId);
      const ctx = this.ensureContext();
      if (!ctx || !this.noiseBuffer) return;

      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;

      // Primary fine sand trickle bandpass
      const bp1 = ctx.createBiquadFilter();
      bp1.type = 'bandpass';
      const startFreq = 2400 + fillRatioStart * 1100;
      const endFreq = Math.min(4800, startFreq + 900);
      bp1.frequency.setValueAtTime(startFreq, now);
      bp1.frequency.linearRampToValueAtTime(endFreq, now + durationSec);
      bp1.Q.value = 1.4;

      // Crisp high mineral shimmer shelf
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1800;

      // Subtle glass cavity resonance
      const bp2 = ctx.createBiquadFilter();
      bp2.type = 'peaking';
      bp2.frequency.setValueAtTime(950 + fillRatioStart * 500, now);
      bp2.frequency.linearRampToValueAtTime(1500 + fillRatioStart * 400, now + durationSec);
      bp2.gain.value = 4.5;
      bp2.Q.value = 3.2;

      const gain = ctx.createGain();
      const targetGain = this.activePours.size > 0 ? 0.11 : 0.16;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(targetGain, now + 0.06);

      src.connect(hp);
      hp.connect(bp1);
      bp1.connect(bp2);
      bp2.connect(gain);
      gain.connect(ctx.destination);

      src.start(now, Math.random() * 1.2);
      this.activePours.set(pourId, { src, gain });
    }

    stopPour(pourId = 'default') {
      const entry = this.activePours.get(pourId);
      if (!entry) return;
      this.activePours.delete(pourId);
      const { src, gain } = entry;
      try {
        const now = this.ctx ? this.ctx.currentTime : 0;
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(Math.max(0.001, gain.gain.value), now);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.08);
        src.stop(now + 0.1);
      } catch (_) {
        // Ignore already stopped sources
      }
    }

    stopAllPours() {
      for (const id of Array.from(this.activePours.keys())) {
        this.stopPour(id);
      }
    }

    // Cork pop + magical harp chime when a bottle is filled with one pure sand color
    playBottleComplete() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;

      // 1. Cork pop
      const pop = ctx.createOscillator();
      const popGain = ctx.createGain();
      pop.type = 'sine';
      pop.frequency.setValueAtTime(210, now);
      pop.frequency.exponentialRampToValueAtTime(520, now + 0.055);
      popGain.gain.setValueAtTime(0.001, now);
      popGain.gain.linearRampToValueAtTime(0.16, now + 0.01);
      popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      pop.connect(popGain);
      popGain.connect(ctx.destination);
      pop.start(now);
      pop.stop(now + 0.09);

      // 2. Ascending crystalline pentatonic chime
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        const t = now + 0.05 + idx * 0.06;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.11, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 0.42);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.44);
      });
    }

    // Wax seal unlock chime
    playUnlock() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const notes = [440, 587.33, 880];
      notes.forEach((freq, i) => {
        const t = now + i * 0.055;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.1, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.27);
      });
    }

    // Booster / Magic Sift sparkle
    playMagic() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const notes = [587.33, 739.99, 880, 1174.66, 1479.98];
      notes.forEach((freq, i) => {
        const t = now + i * 0.045;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.085, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 0.34);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.36);
      });
    }

    // Level Victory fanfare
    playWin() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const chord = [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.51];
      chord.forEach((freq, i) => {
        const t = now + i * 0.075;
        const osc = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const g = ctx.createGain();

        osc.type = 'sine';
        osc2.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        osc2.frequency.setValueAtTime(freq * 2, t);

        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.11, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 0.65);

        osc.connect(g);
        osc2.connect(g);
        g.connect(ctx.destination);

        osc.start(t);
        osc2.start(t);
        osc.stop(t + 0.68);
        osc2.stop(t + 0.68);
      });
    }
  }

  global.SandAudio = new SandAudio();
})(window);
