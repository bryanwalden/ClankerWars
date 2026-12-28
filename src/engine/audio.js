export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.weaponsBus = null;
    this.flamesBus = null;
    this.uiCrowdBus = null;
    this.noiseBuffer = null;
    this.muted = false;
    this.initialized = false;
    this.mix = { master: 0.78, weapons: 0.85, flames: 0.8, uiCrowd: 0.7 };

    this.motors = { p1: null, p2: null, garage: null };
    this.flames = { p1: null, p2: null, garage: null, vent: null };
    this.ambientGain = null;
    this._sputterPhase = 0;
  }

  unlock() {
    if (this.initialized) {
      if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.mix.master * 0.55;
      this.master.connect(this.ctx.destination);

      this.weaponsBus = this.ctx.createGain();
      this.weaponsBus.gain.value = this.mix.weapons;
      this.weaponsBus.connect(this.master);

      this.flamesBus = this.ctx.createGain();
      this.flamesBus.gain.value = this.mix.flames;
      this.flamesBus.connect(this.master);

      this.uiCrowdBus = this.ctx.createGain();
      this.uiCrowdBus.gain.value = this.mix.uiCrowd;
      this.uiCrowdBus.connect(this.master);

      // Shared procedural noise buffer
      const length = this.ctx.sampleRate * 2;
      this.noiseBuffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.08 * white) / 1.08;
        lastOut = data[i];
        data[i] *= 2.6;
      }

      // Per-bot weapon motor loops with stereo panning
      for (const key of ['p1', 'p2', 'garage']) {
        const osc = this.ctx.createOscillator();
        const sub = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();
        const pan = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
        osc.type = 'sawtooth';
        sub.type = 'triangle';
        osc.frequency.value = 60;
        sub.frequency.value = 30;
        filter.type = 'bandpass';
        filter.frequency.value = 260;
        filter.Q.value = 1.6;
        gain.gain.value = 0;
        osc.connect(filter);
        sub.connect(filter);
        filter.connect(gain);
        if (pan) { gain.connect(pan); pan.connect(this.weaponsBus); }
        else gain.connect(this.weaponsBus);
        osc.start();
        sub.start();
        this.motors[key] = { osc, sub, filter, gain, pan };
      }

      // Per-bot & arena vent flamethrower roar loops
      for (const key of ['p1', 'p2', 'garage', 'vent']) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        src.loop = true;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = key === 'vent' ? 380 : 620;
        filter.Q.value = 1.4;
        const gain = this.ctx.createGain();
        gain.gain.value = 0;
        const pan = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
        src.connect(filter);
        filter.connect(gain);
        if (pan) { gain.connect(pan); pan.connect(this.flamesBus); }
        else gain.connect(this.flamesBus);
        src.start();
        this.flames[key] = { src, filter, gain, pan };
      }

      // Ambient Arena Ventilation & Fluorescent Hum
      const ambSrc = this.ctx.createBufferSource();
      ambSrc.buffer = this.noiseBuffer;
      ambSrc.loop = true;
      const ambLp = this.ctx.createBiquadFilter();
      ambLp.type = 'lowpass';
      ambLp.frequency.value = 160;
      const ambOsc = this.ctx.createOscillator();
      ambOsc.type = 'sine';
      ambOsc.frequency.value = 60;
      const ambOscGain = this.ctx.createGain();
      ambOscGain.gain.value = 0.018;
      this.ambientGain = this.ctx.createGain();
      this.ambientGain.gain.value = 0;
      ambSrc.connect(ambLp);
      ambLp.connect(this.ambientGain);
      ambOsc.connect(ambOscGain);
      ambOscGain.connect(this.ambientGain);
      this.ambientGain.connect(this.flamesBus);
      ambSrc.start();
      ambOsc.start();

      this.initialized = true;
    } catch {
      // Safe fallback
    }
  }

  setMix(mix) {
    this.mix = { ...this.mix, ...mix };
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.muted ? 0 : this.mix.master * 0.55, now, 0.04);
    this.weaponsBus.gain.setTargetAtTime(this.mix.weapons, now, 0.04);
    this.flamesBus.gain.setTargetAtTime(this.mix.flames, now, 0.04);
    this.uiCrowdBus.gain.setTargetAtTime(this.mix.uiCrowd, now, 0.04);
  }

  setAmbient(active) {
    if (!this.initialized || !this.ambientGain) return;
    this.ambientGain.gain.setTargetAtTime(active ? 0.065 : 0, this.ctx.currentTime, 0.25);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : this.mix.master * 0.55, this.ctx.currentTime, 0.03);
    }
    return this.muted;
  }

  setMotorState(key, rpmNorm, active = true, panVal = 0, dopplerRatio = 1.0) {
    if (!this.initialized || !this.motors[key]) return;
    const m = this.motors[key];
    const now = this.ctx.currentTime;
    const targetGain = active && rpmNorm > 0.08 ? Math.min(0.12, rpmNorm * 0.11) : 0;
    const freq = (52 + rpmNorm * 195) * Math.max(0.82, Math.min(1.22, dopplerRatio));
    m.osc.frequency.setTargetAtTime(freq, now, 0.06);
    m.sub.frequency.setTargetAtTime(freq * 0.5, now, 0.06);
    m.filter.frequency.setTargetAtTime(220 + rpmNorm * 950, now, 0.06);
    m.gain.gain.setTargetAtTime(targetGain, now, 0.07);
    if (m.pan) m.pan.pan.setTargetAtTime(Math.max(-0.85, Math.min(0.85, panVal)), now, 0.05);
  }

  setFlameState(key, level, panVal = 0, lowFuelSputter = false) {
    if (!this.initialized || !this.flames[key]) return;
    const f = this.flames[key];
    const now = this.ctx.currentTime;
    let effective = level;
    if (lowFuelSputter && level > 0.1) {
      this._sputterPhase += 0.45;
      effective *= Math.sin(this._sputterPhase * 7.2) > -0.25 ? 1.0 : 0.18;
    }
    f.gain.gain.setTargetAtTime(Math.max(0, Math.min(0.36, effective * 0.34)), now, 0.04);
    f.filter.frequency.setTargetAtTime(340 + effective * 560, now, 0.05);
    if (f.pan) f.pan.pan.setTargetAtTime(Math.max(-0.85, Math.min(0.85, panVal)), now, 0.05);
  }

  silenceLoops() {
    if (!this.initialized) return;
    const now = this.ctx.currentTime;
    for (const m of Object.values(this.motors)) m?.gain.gain.setTargetAtTime(0, now, 0.05);
    for (const f of Object.values(this.flames)) f?.gain.gain.setTargetAtTime(0, now, 0.05);
    this.ambientGain?.gain.setTargetAtTime(0, now, 0.08);
  }

  playImpact(intensity = 1.0, isWeaponClash = false, surfaceType = 'steel', panVal = 0) {
    if (!this.initialized || this.muted) return;
    try {
      const now = this.ctx.currentTime;
      const clamped = Math.min(2.0, Math.max(0.25, intensity));
      const dest = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
      if (dest) {
        dest.pan.value = Math.max(-0.85, Math.min(0.85, panVal));
        dest.connect(this.weaponsBus);
      }
      const out = dest || this.weaponsBus;

      // Dedicated sub-bass thump for weight
      const punch = this.ctx.createOscillator();
      const punchGain = this.ctx.createGain();
      punch.type = 'sine';
      punch.frequency.setValueAtTime(surfaceType === 'lexan' ? 110 : 94 * Math.min(1.4, clamped) + 42, now);
      punch.frequency.exponentialRampToValueAtTime(28, now + 0.19);
      punchGain.gain.setValueAtTime(0.42 * Math.min(1.2, clamped), now);
      punchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
      punch.connect(punchGain);
      punchGain.connect(out);
      punch.start(now);
      punch.stop(now + 0.22);

      // Surface-specific metallic/lexan/rubber harmonic resonances
      const freqs =
        isWeaponClash
          ? [760, 1340, 2240]
          : surfaceType === 'titanium'
            ? [980, 1820, 2940]
            : surfaceType === 'lexan'
              ? [180, 310]
              : surfaceType === 'rubber'
                ? [130, 210]
                : [340, 620, 1120];
      for (const f of freqs) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = isWeaponClash || surfaceType === 'titanium' ? 'triangle' : 'square';
        osc.frequency.setValueAtTime(f * (0.92 + Math.random() * 0.16), now);
        osc.frequency.exponentialRampToValueAtTime(f * 0.62, now + (surfaceType === 'titanium' ? 0.34 : 0.18));
        g.gain.setValueAtTime((surfaceType === 'rubber' ? 0.03 : isWeaponClash ? 0.08 : 0.05) * clamped, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + (surfaceType === 'titanium' ? 0.36 : 0.2));
        osc.connect(g);
        g.connect(out);
        osc.start(now);
        osc.stop(now + 0.38);
      }

      if (this.noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = surfaceType === 'lexan' ? 680 : isWeaponClash ? 2600 : 1200;
        bp.Q.value = 1.2;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.24 * clamped, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        src.connect(bp);
        bp.connect(g);
        g.connect(out);
        src.start(now);
        src.stop(now + 0.18);
      }
    } catch {
      // Safe fallback
    }
  }

  playFlipperSnap(panVal = 0) {
    if (!this.initialized || this.muted) return;
    const now = this.ctx.currentTime;
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 950;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.28, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      src.connect(hp);
      hp.connect(g);
      g.connect(this.weaponsBus);
      src.start(now);
      src.stop(now + 0.22);
    }
    this.playServoWhir(panVal);
    this.playImpact(0.72, false, 'steel', panVal);
  }

  playServoWhir(panVal = 0) {
    if (!this.initialized || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(1280, now + 0.18);
    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    const pan = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    osc.connect(g);
    if (pan) { pan.pan.value = panVal; g.connect(pan); pan.connect(this.weaponsBus); }
    else g.connect(this.weaponsBus);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  playHazardSiren(type = 'saw') {
    if (!this.initialized || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    if (type === 'pit') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.linearRampToValueAtTime(620, now + 0.45);
      g.gain.setValueAtTime(0.11, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
      osc.start(now);
      osc.stop(now + 0.62);
    } else if (type === 'hammer') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(840, now);
      osc.frequency.setValueAtTime(520, now + 0.12);
      g.gain.setValueAtTime(0.08, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.start(now);
      osc.stop(now + 0.3);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(type === 'vent' ? 440 : 560, now);
      osc.frequency.setValueAtTime(type === 'vent' ? 680 : 760, now + 0.09);
      g.gain.setValueAtTime(0.08, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.start(now);
      osc.stop(now + 0.26);
    }
    osc.connect(g);
    g.connect(this.flamesBus);
  }

  playHazardWarning() {
    this.playHazardSiren('saw');
  }

  playOverheatPing() {
    if (!this.initialized || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1480, now);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g);
    g.connect(this.uiCrowdBus);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  triggerCrowdSwell(intensity = 0.7) {
    if (!this.initialized || this.muted || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(750, now);
    bp.frequency.linearRampToValueAtTime(1180, now + 0.35);
    bp.Q.value = 0.8;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(Math.min(0.24, intensity * 0.2), now + 0.28);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.5);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.uiCrowdBus);
    src.start(now);
    src.stop(now + 1.55);
  }

  playCountdownBeep(isFight = false) {
    if (!this.initialized || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = isFight ? 'sawtooth' : 'square';
    osc.frequency.setValueAtTime(isFight ? 880 : 440, now);
    if (isFight) osc.frequency.exponentialRampToValueAtTime(1320, now + 0.28);
    g.gain.setValueAtTime(isFight ? 0.16 : 0.1, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (isFight ? 0.48 : 0.18));
    osc.connect(g);
    g.connect(this.uiCrowdBus);
    osc.start(now);
    osc.stop(now + (isFight ? 0.5 : 0.2));
  }

  playVictoryHorn() {
    if (!this.initialized || this.muted) return;
    const now = this.ctx.currentTime;
    for (const [delay, freq] of [[0, 330], [0.14, 440], [0.28, 660]]) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now + delay);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1400;
      g.gain.setValueAtTime(0.12, now + delay);
      g.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.52);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.uiCrowdBus);
      osc.start(now + delay);
      osc.stop(now + delay + 0.55);
    }
    this.triggerCrowdSwell(1.1);
  }
}
