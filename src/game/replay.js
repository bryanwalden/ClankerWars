const MAX_FRAMES = 240; // ~4-5s dramatic circular KO buffer

export class InstantReplayBuffer {
  constructor() {
    this.frames = [];
    this.playing = false;
    this.cursor = 0;
    this.timeAccum = 0;
    this.playbackRate = 0.36;
  }

  clear() {
    this.frames.length = 0;
    this.playing = false;
    this.cursor = 0;
    this.timeAccum = 0;
  }

  record(combatEngine) {
    if (!combatEngine.bots.p1 || !combatEngine.bots.p2 || this.playing) return;
    const snapBot = (b) => ({
      px: b.body.position.x,
      py: b.body.position.y,
      pz: b.body.position.z,
      qx: b.body.quaternion.x,
      qy: b.body.quaternion.y,
      qz: b.body.quaternion.z,
      qw: b.body.quaternion.w,
      wx: b.visual.weaponPivot.rotation.x,
      wy: b.visual.weaponPivot.rotation.y,
      fa: b.flipperAngle,
      glow: b.visual.weaponGlowMat.emissiveIntensity,
      flaming: b.isFlaming,
    });
    this.frames.push({ p1: snapBot(combatEngine.bots.p1), p2: snapBot(combatEngine.bots.p2) });
    if (this.frames.length > MAX_FRAMES) this.frames.shift();
  }

  startPlayback() {
    if (this.frames.length < 15) return false;
    this.playing = true;
    this.cursor = 0;
    this.timeAccum = 0;
    return true;
  }

  stopPlayback() {
    this.playing = false;
  }

  step(dt, combatEngine) {
    if (!this.playing || !combatEngine.bots.p1 || !combatEngine.bots.p2) return null;
    this.timeAccum += dt * this.playbackRate * 60;
    while (this.timeAccum >= 1) {
      this.timeAccum -= 1;
      this.cursor++;
    }
    if (this.cursor >= this.frames.length) {
      this.playing = false;
      return { done: true, focusPos: null };
    }
    const frame = this.frames[this.cursor];
    for (const id of ['p1', 'p2']) {
      const s = frame[id];
      const bot = combatEngine.bots[id];
      bot.visual.root.position.set(s.px, s.py, s.pz);
      bot.visual.root.quaternion.set(s.qx, s.qy, s.qz, s.qw);
      bot.visual.weaponPivot.rotation.x = s.wx;
      bot.visual.weaponPivot.rotation.y = s.wy;
      if (bot.visual.flipperArm) bot.visual.flipperArm.rotation.x = s.fa;
      bot.visual.weaponGlowMat.emissiveIntensity = s.glow;
      bot.visual.root.updateMatrixWorld(true);
    }
    return {
      done: false,
      progress: this.cursor / this.frames.length,
      focusPos: {
        x: (frame.p1.px + frame.p2.px) * 0.5,
        y: Math.max(0.4, (frame.p1.py + frame.p2.py) * 0.5),
        z: (frame.p1.pz + frame.p2.pz) * 0.5,
      },
    };
  }
}
