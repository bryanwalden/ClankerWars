import * as THREE from 'three';

function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

const SKILL_PROFILES = {
  ROOKIE: { reaction: 0.65, steerGain: 1.5, flameRange: 4.0, pitPush: false, retreat: false, angleProtect: false },
  VETERAN: { reaction: 0.9, steerGain: 2.15, flameRange: 4.8, pitPush: true, retreat: true, angleProtect: true },
  APEX: { reaction: 1.0, steerGain: 2.75, flameRange: 5.2, pitPush: true, retreat: true, angleProtect: true },
};

export class BotAI {
  constructor(difficulty = 'VETERAN') {
    this.difficulty = difficulty;
    this.stuckTimer = 0;
    this.recoverTimer = 0;
    this.recoverDir = 1;
    this.flameBurstTimer = 0;
    this.flameCooldown = 0;
    this.prevFlipperFire = false;
    this.strafePhase = Math.random() * 6;
    this._fwd = new THREE.Vector3();
    this._up = new THREE.Vector3();
  }

  setDifficulty(diff) {
    this.difficulty = SKILL_PROFILES[diff] ? diff : 'VETERAN';
  }

  update(selfBot, enemyBot, arena, dt) {
    const prof = SKILL_PROFILES[this.difficulty] || SKILL_PROFILES.VETERAN;
    const pos = selfBot.body.position;
    const ePos = enemyBot.body.position;
    this.strafePhase += dt * 1.4;
    this.flameCooldown = Math.max(0, this.flameCooldown - dt);

    const speed = Math.hypot(selfBot.body.velocity.x, selfBot.body.velocity.z);
    if (this.recoverTimer > 0) {
      this.recoverTimer -= dt;
      return {
        throttle: -0.9,
        steer: this.recoverDir,
        strafe: 0,
        primary: selfBot.stats.weapon.type === 'spinner',
        primaryPressed: false,
        primaryBuffered: false,
        consumeBuffer: () => {},
        secondary: false,
        srimechPressed: false,
        tagPressed: false,
        inputSource: 'ai',
      };
    }

    if (speed < 0.7 && Math.hypot(ePos.x - pos.x, ePos.z - pos.z) > 2.4) {
      this.stuckTimer += dt;
      if (this.stuckTimer > 1.25) {
        this.stuckTimer = 0;
        this.recoverTimer = 0.6;
        this.recoverDir = Math.random() > 0.5 ? 1 : -1;
      }
    } else {
      this.stuckTimer = Math.max(0, this.stuckTimer - dt * 2);
    }

    let tx = ePos.x - pos.x;
    let tz = ePos.z - pos.z;
    const dist = Math.hypot(tx, tz) || 0.001;
    tx /= dist;
    tz /= dist;

    // 1. Safe Srimech Recovery Timing (don't flip directly into a spinning blade!)
    this._up.set(0, 1, 0).applyQuaternion(selfBot.visual.root.quaternion);
    let srimechPressed = false;
    if (this._up.y < 0.35 && !selfBot.stats.invertible) {
      const safeToFlip = dist > 2.8 || enemyBot.weaponCharge < 0.45;
      if (safeToFlip) srimechPressed = true;
    }

    // 2. Self-Preservation Retreat when low HP and weapon not spooled
    const hpPct = selfBot.hp / selfBot.stats.maxHp;
    const isSpinner = selfBot.stats.weapon.type === 'spinner';
    const retreating = prof.retreat && hpPct < 0.32 && isSpinner && selfBot.weaponCharge < 0.5 && dist < 5.5;
    if (retreating) {
      tx = -tx;
      tz = -tz;
    }

    // 3. Coordinated Pit-Pushing when floor pit is open!
    if (prof.pitPush && arena.pitState === 'OPEN' && selfBot.stats.armor.id === 'wedge') {
      const toPitX = arena.pitPos.x - ePos.x;
      const toPitZ = arena.pitPos.z - ePos.z;
      const pLen = Math.hypot(toPitX, toPitZ) || 1;
      // Steer behind the enemy along pit vector
      const behindX = ePos.x - (toPitX / pLen) * 2.1;
      const behindZ = ePos.z - (toPitZ / pLen) * 2.1;
      if (dist > 2.6) {
        tx = behindX - pos.x;
        tz = behindZ - pos.z;
        const nLen = Math.hypot(tx, tz) || 1;
        tx /= nLen; tz /= nLen;
      }
    }

    // 4. Flanking & Circle-Strafing for fast 2-wheel or omni-wheel bots
    let strafe = 0;
    if ((selfBot.stats.chassis.id === 'twoWheel' || selfBot.stats.canStrafe) && dist < 6.0 && !retreating) {
      const dir = Math.sin(this.strafePhase) >= 0 ? 1 : -1;
      tx += -tz * dir * 0.42;
      tz += tx * dir * 0.42;
      if (selfBot.stats.canStrafe) strafe = dir * 0.75;
    }

    // 5. Avoid active/warning killsaws, flame vents, and open pit (for self!)
    for (const h of [...arena.killsaws, ...arena.flameVents]) {
      if (h.state === 'IDLE') continue;
      const hx = pos.x - h.pos.x;
      const hz = pos.z - h.pos.z;
      const hDist = Math.hypot(hx, hz) || 0.001;
      if (hDist < 3.6) {
        const push = (3.6 - hDist) * 0.95;
        tx += (hx / hDist) * push;
        tz += (hz / hDist) * push;
      }
    }
    if (arena.pitState === 'OPEN') {
      const px = pos.x - arena.pitPos.x;
      const pz = pos.z - arena.pitPos.z;
      const pDist = Math.hypot(px, pz) || 0.001;
      if (pDist < 4.2) {
        tx += (px / pDist) * (4.2 - pDist) * 1.4;
        tz += (pz / pDist) * (4.2 - pDist) * 1.4;
      }
    }

    // Wall avoidance
    if (Math.abs(pos.x) > 9.1) tx -= Math.sign(pos.x) * 0.9;
    if (Math.abs(pos.z) > 9.1) tz -= Math.sign(pos.z) * 0.9;

    this._fwd.set(0, 0, -1).applyQuaternion(selfBot.visual.root.quaternion);
    const botYaw = Math.atan2(this._fwd.x, this._fwd.z);
    const targetYaw = Math.atan2(tx, tz);
    const angleDiff = normalizeAngle(botYaw - targetYaw);

    const steer = Math.max(-1, Math.min(1, angleDiff * prof.steerGain));
    let throttle = prof.reaction * 0.98;
    if (Math.abs(angleDiff) > 1.35) throttle = prof.angleProtect ? -0.25 : 0.15;
    else if (dist < 2.2 && selfBot.stats.utility.utilityType === 'flame') throttle = 0.35; // Pin-and-Burn hold

    // 6. Primary Weapon control
    let primary = false;
    let primaryPressed = false;
    if (!isSpinner) {
      const shouldFlip = dist < 3.2 && Math.abs(angleDiff) < 0.65 && selfBot.weaponCharge >= 1.0;
      primary = shouldFlip;
      primaryPressed = shouldFlip && !this.prevFlipperFire;
      this.prevFlipperFire = shouldFlip;
    } else {
      primary = dist < 13.5 && !retreating;
    }

    // 7. Utility control with Overheat Discipline (bursts flame instead of draining dry)
    let secondary = false;
    if (selfBot.stats.utility.utilityType === 'flame') {
      const fuelPct = selfBot.fuel / selfBot.stats.fuelMax;
      if (this.flameBurstTimer > 0) {
        this.flameBurstTimer -= dt;
        secondary = fuelPct > 0.14 && dist < prof.flameRange && Math.abs(angleDiff) < 0.54;
        if (!secondary || this.flameBurstTimer <= 0) this.flameCooldown = 0.9;
      } else if (this.flameCooldown <= 0 && dist < prof.flameRange - 0.3 && Math.abs(angleDiff) < 0.45 && fuelPct > 0.32) {
        this.flameBurstTimer = 0.95;
        secondary = true;
      }
    } else {
      secondary = dist > 4.2 && dist < 10.5 && Math.abs(angleDiff) < 0.3 && selfBot.fuel > 32;
    }

    return {
      throttle,
      steer,
      strafe,
      primary,
      primaryPressed,
      primaryBuffered: primaryPressed,
      consumeBuffer: () => {},
      secondary,
      srimechPressed,
      tagPressed: false,
      inputSource: 'ai',
    };
  }
}
