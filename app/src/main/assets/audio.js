/* Timberline — 100% Offline Procedural Web Audio API Engine */
(function () {
  'use strict';

  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.reverb = null;
      this.reverbGain = null;
      this.noiseBuffer = null;
      this.initialized = false;
      this.muted = false;

      // Ambient nodes
      this.windGain = null;
      this.windFilter = null;
      this.fireGain = null;
      this.fireTimer = null;
      this.cricketsGain = null;
      this.cricketOsc1 = null;
      this.cricketOsc2 = null;
    }

    init() {
      if (this.initialized) {
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;

      this.ctx = new AC({ latencyHint: 'interactive' });
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.85;

      // Soft limiter/compressor to prevent clipping on loud rifle shots
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.knee.value = 18;
      comp.ratio.value = 6;
      comp.attack.value = 0.002;
      comp.release.value = 0.16;

      this.master.connect(comp);
      comp.connect(this.ctx.destination);

      this.noiseBuffer = this._createNoiseBuffer(2.0);
      this.reverb = this.ctx.createConvolver();
      this.reverb.buffer = this._createForestImpulse(2.6);
      this.reverbGain = this.ctx.createGain();
      this.reverbGain.gain.value = 0.65;
      this.reverb.connect(this.reverbGain);
      this.reverbGain.connect(this.master);

      this._startAmbience();
      this.initialized = true;
    }

    resume() {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }

    setMuted(muted) {
      this.muted = !!muted;
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.muted ? 0 : 0.85, this.ctx.currentTime, 0.04);
      }
    }

    _createNoiseBuffer(durationSec) {
      const sr = this.ctx.sampleRate;
      const len = Math.floor(sr * durationSec);
      const buffer = this.ctx.createBuffer(1, len, sr);
      const data = buffer.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        // Slight pink tint for natural fullness
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.950 * b2 + white * 0.048;
        data[i] = Math.max(-1, Math.min(1, white * 0.58 + (b0 + b1 + b2) * 1.4));
      }
      return buffer;
    }

    _createForestImpulse(durationSec) {
      const sr = this.ctx.sampleRate;
      const len = Math.floor(sr * durationSec);
      const buf = this.ctx.createBuffer(2, len, sr);
      for (let ch = 0; ch < 2; ch++) {
        const d = buf.getChannelData(ch);
        let lp = 0;
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          const env = Math.pow(1 - t / durationSec, 2.35) * 0.32;
          // Natural damped canyon/forest slapback ridges
          const ridge1 = Math.exp(-Math.pow((t - 0.29) / 0.055, 2)) * 0.28;
          const ridge2 = Math.exp(-Math.pow((t - 0.64) / 0.085, 2)) * 0.18;
          const ridge3 = Math.exp(-Math.pow((t - 1.18) / 0.14, 2)) * 0.11;
          const raw = (Math.random() * 2 - 1) * (env + ridge1 + ridge2 + ridge3);
          // Progressive darkening over distance
          const cutoff = 0.08 + 0.35 * Math.exp(-t * 1.4);
          lp += (raw - lp) * cutoff;
          d[i] = lp * 2.2;
        }
      }
      return buf;
    }

    _noiseNode(startOffset) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      src.loopStart = 0;
      src.loopEnd = this.noiseBuffer.duration;
      if (startOffset !== undefined) {
        src.start(this.ctx.currentTime, startOffset);
      }
      return src;
    }

    _startAmbience() {
      const t = this.ctx.currentTime;

      // Soft forest wind through pines
      const wind = this._noiseNode(0.1);
      this.windFilter = this.ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 340;
      this.windFilter.Q.value = 0.85;

      const windLfo = this.ctx.createOscillator();
      windLfo.type = 'sine';
      windLfo.frequency.value = 0.11;
      const windLfoGain = this.ctx.createGain();
      windLfoGain.gain.value = 140;
      windLfo.connect(windLfoGain);
      windLfoGain.connect(this.windFilter.frequency);
      windLfo.start(t);

      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0.055;
      wind.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(this.master);

      // Campfire low warm rumble
      const fireBed = this._noiseNode(0.7);
      const fireLp = this.ctx.createBiquadFilter();
      fireLp.type = 'lowpass';
      fireLp.frequency.value = 190;
      this.fireGain = this.ctx.createGain();
      this.fireGain.gain.value = 0.03;
      fireBed.connect(fireLp);
      fireLp.connect(this.fireGain);
      this.fireGain.connect(this.master);

      // Subtle campfire crackles scheduler
      this.fireDistFactor = 0.3;
      this.fireTimer = setInterval(() => {
        if (!this.ctx || this.ctx.state !== 'running' || this.muted) return;
        if (this.fireDistFactor < 0.05) return;
        if (Math.random() < 0.48) {
          this._playFireCrackle(this.fireDistFactor);
        }
      }, 170);

      // Soft twilight/midnight crickets
      this.cricketsGain = this.ctx.createGain();
      this.cricketsGain.gain.value = 0.0;

      const cOsc1 = this.ctx.createOscillator();
      cOsc1.type = 'sine';
      cOsc1.frequency.value = 4180;
      const cOsc2 = this.ctx.createOscillator();
      cOsc2.type = 'triangle';
      cOsc2.frequency.value = 4420;

      const cPulse = this.ctx.createOscillator();
      cPulse.type = 'sine';
      cPulse.frequency.value = 26;
      const cGate = this.ctx.createGain();
      cGate.gain.value = 0.0;
      const cPulseDepth = this.ctx.createGain();
      cPulseDepth.gain.value = 0.5;
      cPulse.connect(cPulseDepth);
      cPulseDepth.connect(cGate.gain);

      const cSlow = this.ctx.createOscillator();
      cSlow.type = 'sine';
      cSlow.frequency.value = 0.42;
      const cSlowGain = this.ctx.createGain();
      cSlowGain.gain.value = 0.012;
      cSlow.connect(cSlowGain);

      const cMix = this.ctx.createGain();
      cMix.gain.value = 0.015;
      cOsc1.connect(cGate);
      cOsc2.connect(cGate);
      cGate.connect(cMix);
      cMix.connect(this.cricketsGain);
      this.cricketsGain.connect(this.master);

      cOsc1.start(t);
      cOsc2.start(t);
      cPulse.start(t);
      cSlow.start(t);
    }

    updateAmbience(fireDistance, nightFactor) {
      if (!this.initialized || !this.ctx) return;
      const now = this.ctx.currentTime;
      const f = Math.max(0, Math.min(1, 1 - (fireDistance - 2.0) / 20.0));
      this.fireDistFactor = f * f;
      if (this.fireGain) {
        this.fireGain.gain.setTargetAtTime(0.004 + this.fireDistFactor * 0.085, now, 0.2);
      }
      if (this.windGain) {
        this.windGain.gain.setTargetAtTime(0.045 + (1 - nightFactor) * 0.025, now, 0.35);
      }
      if (this.cricketsGain) {
        this.cricketsGain.gain.setTargetAtTime(nightFactor * 0.16, now, 0.4);
      }
    }

    _playFireCrackle(vol) {
      const t = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1800 + Math.random() * 2800;
      bp.Q.value = 2.6 + Math.random() * 3;
      const g = this.ctx.createGain();
      const peak = (0.018 + Math.random() * 0.036) * vol;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.018 + Math.random() * 0.035);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.master);
      src.start(t, Math.random() * 1.5, 0.08);
    }

    /* ============ RIFLE SHOT ============ */
    playShot() {
      if (!this.initialized) return;
      const t = this.ctx.currentTime;

      // 1. Heavy low-end chest thump
      const thump = this.ctx.createOscillator();
      thump.type = 'triangle';
      thump.frequency.setValueAtTime(165, t);
      thump.frequency.exponentialRampToValueAtTime(34, t + 0.19);
      const thumpGain = this.ctx.createGain();
      thumpGain.gain.setValueAtTime(0.95, t);
      thumpGain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      thump.connect(thumpGain);
      thumpGain.connect(this.master);
      thump.start(t);
      thump.stop(t + 0.25);

      // 2. Sub-bass punch
      const sub = this.ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(92, t);
      sub.frequency.exponentialRampToValueAtTime(28, t + 0.14);
      const subGain = this.ctx.createGain();
      subGain.gain.setValueAtTime(0.85, t);
      subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      sub.connect(subGain);
      subGain.connect(this.master);
      sub.start(t);
      sub.stop(t + 0.18);

      // 3. Sharp supersonic crack (highpass burst)
      const crack = this.ctx.createBufferSource();
      crack.buffer = this.noiseBuffer;
      const crackHp = this.ctx.createBiquadFilter();
      crackHp.type = 'highpass';
      crackHp.frequency.setValueAtTime(1900, t);
      crackHp.frequency.exponentialRampToValueAtTime(650, t + 0.085);
      const crackGain = this.ctx.createGain();
      crackGain.gain.setValueAtTime(1.05, t);
      crackGain.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
      crack.connect(crackHp);
      crackHp.connect(crackGain);
      crackGain.connect(this.master);
      crack.start(t, Math.random() * 0.5, 0.11);

      // 4. Mid-body bark (sends generously to forest echo)
      const bark = this.ctx.createBufferSource();
      bark.buffer = this.noiseBuffer;
      const barkBp = this.ctx.createBiquadFilter();
      barkBp.type = 'bandpass';
      barkBp.frequency.setValueAtTime(760, t);
      barkBp.frequency.exponentialRampToValueAtTime(220, t + 0.28);
      barkBp.Q.value = 0.7;
      const barkGain = this.ctx.createGain();
      barkGain.gain.setValueAtTime(0.82, t);
      barkGain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
      bark.connect(barkBp);
      barkBp.connect(barkGain);
      barkGain.connect(this.master);
      barkGain.connect(this.reverb);
      bark.start(t, Math.random() * 0.8, 0.38);

      // 5. Rolling mountain tail echo send
      const tail = this.ctx.createBufferSource();
      tail.buffer = this.noiseBuffer;
      const tailLp = this.ctx.createBiquadFilter();
      tailLp.type = 'lowpass';
      tailLp.frequency.setValueAtTime(1600, t);
      tailLp.frequency.exponentialRampToValueAtTime(280, t + 0.65);
      const tailGain = this.ctx.createGain();
      tailGain.gain.setValueAtTime(0.42, t);
      tailGain.gain.exponentialRampToValueAtTime(0.001, t + 0.72);
      tail.connect(tailLp);
      tailLp.connect(tailGain);
      tailGain.connect(this.reverb);
      tail.start(t, Math.random() * 0.4, 0.75);
    }

    playDryFire() {
      if (!this.initialized) return;
      const t = this.ctx.currentTime;
      this._metalClick(t, 1950, 0.24, 0.025);
      this._metalClick(t + 0.012, 820, 0.16, 0.032);
    }

    /* ============ BOLT MICRO-SOUNDS ============ */
    _metalClick(time, freq, vol, dur) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, time);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.55, time + dur);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, time);
      g.gain.linearRampToValueAtTime(vol, time + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
      osc.connect(g);
      g.connect(this.master);
      osc.start(time);
      osc.stop(time + dur + 0.01);

      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = freq * 1.4;
      bp.Q.value = 3.2;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(vol * 0.75, time);
      ng.gain.exponentialRampToValueAtTime(0.0001, time + dur * 0.8);
      n.connect(bp);
      bp.connect(ng);
      ng.connect(this.master);
      n.start(time, Math.random() * 1.2, dur + 0.01);
    }

    _metalSlide(time, startFreq, endFreq, vol, dur) {
      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(startFreq, time);
      bp.frequency.exponentialRampToValueAtTime(endFreq, time + dur);
      bp.Q.value = 4.2;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, time);
      g.gain.linearRampToValueAtTime(vol, time + dur * 0.16);
      g.gain.setValueAtTime(vol * 0.85, time + dur * 0.7);
      g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
      n.connect(bp);
      bp.connect(g);
      g.connect(this.master);
      n.start(time, Math.random(), dur + 0.02);
    }

    playBoltLift() {
      if (!this.initialized) return;
      const t = this.ctx.currentTime;
      this._metalClick(t, 2400, 0.24, 0.028);
      this._metalClick(t + 0.028, 3900, 0.14, 0.02);
      this._metalSlide(t + 0.01, 1600, 2600, 0.11, 0.075);
    }

    playBoltBack() {
      if (!this.initialized) return;
      const t = this.ctx.currentTime;
      this._metalSlide(t, 1400, 2900, 0.22, 0.12);
      this._metalClick(t + 0.095, 1650, 0.21, 0.032);
      this._metalClick(t + 0.115, 740, 0.18, 0.04);
    }

    playShellEject() {
      if (!this.initialized) return;
      const t = this.ctx.currentTime;
      // Subtle airborne eject ping
      this._brassPing(t, 3600 + Math.random() * 400, 0.09, 0.09);
      // Delayed bounce on ground gravel/wood
      const b1 = t + 0.42 + Math.random() * 0.1;
      const f = 4100 + Math.random() * 650;
      this._brassPing(b1, f, 0.11, 0.085);
      this._brassPing(b1 + 0.095, f * 1.04, 0.06, 0.06);
      this._brassPing(b1 + 0.155, f * 0.98, 0.03, 0.04);
    }

    _brassPing(time, freq, vol, dur) {
      const ratios = [1, 1.48, 2.13];
      ratios.forEach((r, idx) => {
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq * r, time);
        const g = this.ctx.createGain();
        const a = vol / (idx + 1);
        g.gain.setValueAtTime(0.0001, time);
        g.gain.linearRampToValueAtTime(a, time + 0.002);
        g.gain.exponentialRampToValueAtTime(0.0001, time + dur / (idx * 0.5 + 1));
        osc.connect(g);
        g.connect(this.master);
        osc.start(time);
        osc.stop(time + dur + 0.02);
      });
    }

    playBoltForward() {
      if (!this.initialized) return;
      const t = this.ctx.currentTime;
      this._metalSlide(t, 2700, 1250, 0.24, 0.13);
      // Brass cartridge chamber seating tick
      this._brassPing(t + 0.075, 2900, 0.08, 0.045);
      this._metalClick(t + 0.11, 980, 0.2, 0.035);
    }

    playBoltLock(heavy) {
      if (!this.initialized) return;
      const t = this.ctx.currentTime;
      const boost = heavy ? 1.32 : 1.0;
      this._metalClick(t, 1200, 0.26 * boost, 0.03);
      this._metalClick(t + 0.026, 480, 0.34 * boost, 0.055);
      this._metalClick(t + 0.03, 3100, 0.18 * boost, 0.022);
    }

    /* ============ RELOAD CARTRIDGE FEED ============ */
    playCartridgeLoad(index) {
      if (!this.initialized) return;
      const t = this.ctx.currentTime;
      const pitchShift = 1 + index * 0.055; // Slight rising tension as magazine fills!
      // Brass case chink against feed lips
      this._brassPing(t, 3300 * pitchShift, 0.12, 0.075);
      // Crisp magazine spring click
      this._metalClick(t + 0.035, 1900 * pitchShift, 0.22, 0.026);
      this._metalClick(t + 0.052, 920 * pitchShift, 0.18, 0.03);
    }

    /* ============ TARGET IMPACTS ============ */
    playSteelGong(distance, sizeFactor) {
      if (!this.initialized) return;
      // Realistic speed-of-sound delay for distant steel gongs!
      const delay = Math.min(0.28, distance / 340);
      const t = this.ctx.currentTime + delay;
      const base = (540 / Math.max(0.65, sizeFactor)) * (0.97 + Math.random() * 0.06);
      const partials = [
        { mult: 1.0, amp: 0.42, decay: 1.9 },
        { mult: 2.01, amp: 0.28, decay: 1.35 },
        { mult: 2.74, amp: 0.18, decay: 0.95 },
        { mult: 3.92, amp: 0.12, decay: 0.6 },
        { mult: 5.18, amp: 0.06, decay: 0.35 }
      ];
      const distAtten = Math.max(0.42, 1.05 - distance / 140);

      // Sharp initial bullet strike transient
      this._metalClick(t, 3600, 0.38 * distAtten, 0.02);

      partials.forEach((p) => {
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(base * p.mult, t);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(p.amp * distAtten, t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, t + p.decay);
        osc.connect(g);
        g.connect(this.master);
        g.connect(this.reverb);
        osc.start(t);
        osc.stop(t + p.decay + 0.05);
      });
    }

    playWoodThud(distance) {
      if (!this.initialized) return;
      const delay = Math.min(0.22, distance / 340);
      const t = this.ctx.currentTime + delay;
      const atten = Math.max(0.4, 1 - distance / 120);

      const knock = this.ctx.createOscillator();
      knock.type = 'triangle';
      knock.frequency.setValueAtTime(195 + Math.random() * 25, t);
      knock.frequency.exponentialRampToValueAtTime(68, t + 0.09);
      const kg = this.ctx.createGain();
      kg.gain.setValueAtTime(0.45 * atten, t);
      kg.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      knock.connect(kg);
      kg.connect(this.master);
      knock.start(t);
      knock.stop(t + 0.12);

      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 540;
      bp.Q.value = 1.6;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.32 * atten, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      n.connect(bp);
      bp.connect(ng);
      ng.connect(this.master);
      n.start(t, Math.random() * 1.1, 0.09);
    }

    playDirtImpact(distance) {
      if (!this.initialized) return;
      const delay = Math.min(0.22, distance / 340);
      const t = this.ctx.currentTime + delay;
      const atten = Math.max(0.25, 0.8 - distance / 110);
      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 420;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.24 * atten, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      n.connect(lp);
      lp.connect(g);
      g.connect(this.master);
      n.start(t, Math.random(), 0.14);
    }

    playUiTick() {
      if (!this.initialized) return;
      this._metalClick(this.ctx.currentTime, 1500, 0.06, 0.015);
    }
  }

  window.AudioEngine = AudioEngine;
})();
