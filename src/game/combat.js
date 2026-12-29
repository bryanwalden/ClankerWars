import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { computeBotStats } from '../config/parts.js';
import { buildBotVisuals } from './botBuilder.js';
import { computeJudgesScorecard } from './modes.js';
import { ARENA_CEILING } from './arena.js';

const MATCH_DURATION = 180;

export function applyPitRepair(carry, choice) {
  const next = structuredClone(carry);
  if (choice === 'wedge') {
    next.hp = Math.min(next.maxHp, Math.round(next.hp + next.maxHp * 0.38));
    next.sections.front = 100;
  } else if (choice === 'tires') {
    next.sections.left = 100;
    next.sections.right = 100;
    next.leftShredded = false;
    next.rightShredded = false;
  } else if (choice === 'fuel') {
    next.fuel = next.fuelMax;
    next.sections.rear = 100;
  } else if (choice === 'spinner') {
    next.sections.weapon = 100;
    next.weaponUnbalanced = false;
    next.toothLost = false;
  }
  return next;
}

export class CombatEngine {
  constructor({ scene, arena, sparkEngine, fireEngine, audio, cameraRig, inputManager, onCallout, onKO, onAnnounce, maxAnisotropy = 4 }) {
    this.scene = scene;
    this.arena = arena;
    this.sparkEngine = sparkEngine;
    this.fireEngine = fireEngine;
    this.audio = audio;
    this.cameraRig = cameraRig;
    this.inputManager = inputManager;
    this.onCallout = onCallout;
    this.onKO = onKO;
    this.onAnnounce = onAnnounce;
    this.maxAnisotropy = maxAnisotropy;
    this.lowStimulus = false;

    this.world = null;
    this.bots = {};
    this.reserveConfigs = { p1: null, p2: null };
    this.combatGroup = new THREE.Group();
    this.scene.add(this.combatGroup);

    this.mode = '1P_AI';
    this.palette = 'standard';
    this.matchTimer = MATCH_DURATION;
    this.matchElapsed = 0;
    this.overtime = false;
    this.pairCooldown = 0;
    this.hitStopTimer = 0;
    this.koTriggered = false;
    this.snagTimer = 0;
    this.physicsMs = 0;
    this.workerEnabled = false;
    this.worker = null;
    this.workerReady = false;
    this.backendName = 'cannon-es';
    this.timeline = [];
    this._sampleAccum = 0;

    this.stats = this._emptyStats();
    this._fwd = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._up = new THREE.Vector3();
    this._nozzleWorld = new THREE.Vector3();
    this._weaponWorld = new THREE.Vector3();
    this._weaponWorld2 = new THREE.Vector3();
    this._thrusterWorld = new THREE.Vector3();
    this._otherVec = new THREE.Vector3();
    this._pivotA = new THREE.Vector3();
    this._pivotB = new THREE.Vector3();
    this._localPt = new THREE.Vector3();
    this._clampedWorld = new THREE.Vector3();
    this._invQuat = new THREE.Quaternion();
    this._vortices = [];
  }

  _emptyStats() {
    return {
      sparksTotal: 0, maxHit: 0, flameDamage: 0, critHits: 0,
      p1DmgDealt: 0, p2DmgDealt: 0, p1Hits: 0, p2Hits: 0,
      p1ControlSec: 0, p2ControlSec: 0, p1Sparks: 0, p2Sparks: 0,
      comboCount: 0, comboTimer: 0, lastHitId: null,
    };
  }

  setWorkerEnabled(enabled) {
    this.workerEnabled = Boolean(enabled);
    if (this.workerEnabled && !this.worker) {
      try {
        this.worker = new Worker(new URL('./physicsWorker.js', import.meta.url), { type: 'module' });
        this.worker.onmessage = (e) => {
          if (e.data?.type === 'READY') this.workerReady = true;
          else if (e.data?.type === 'STATE') this.physicsMs = e.data.stepMs || this.physicsMs;
        };
        this.worker.postMessage({ type: 'INIT' });
        this.backendName = 'cannon-es + rapier-worker';
      } catch {
        this.backendName = 'cannon-es';
      }
    } else if (!this.workerEnabled) {
      this.backendName = 'cannon-es';
    }
  }

  startMatch(p1Config, p2Config, { mode = '1P_AI', reserveP1 = null, reserveP2 = null, palette = 'standard', keepScars = true, carryP1 = null, carryP2 = null } = {}) {
    this.clearMatch();
    this.mode = mode;
    this.palette = palette;
    this.reserveConfigs = { p1: reserveP1, p2: reserveP2 };

    this.matchTimer = mode === 'SANDBOX' ? 999 : mode === 'SUMO' ? 120 : MATCH_DURATION;
    this.matchElapsed = 0;
    this.overtime = false;
    this.pairCooldown = 0;
    this.hitStopTimer = 0;
    this.koTriggered = false;
    this.snagTimer = 0;
    this.timeline = [];
    this._sampleAccum = 0;
    this.stats = this._emptyStats();

    if (!keepScars) this.arena.scrubArena();
    this.arena.setSandboxMode(mode === 'SANDBOX');

    this.world = new CANNON.World({ gravity: new CANNON.Vec3(0, -23.0, 0) });
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    this.world.defaultContactMaterial.friction = 0.28;
    this.world.defaultContactMaterial.restitution = 0.24;

    const botMat = new CANNON.Material('bot');
    const floorMat = new CANNON.Material('floor');
    const wallMat = new CANNON.Material('wall');
    const ceilingMat = new CANNON.Material('ceiling');
    this.world.addContactMaterial(new CANNON.ContactMaterial(botMat, floorMat, { friction: 0.0, restitution: 0.14 }));
    this.world.addContactMaterial(new CANNON.ContactMaterial(botMat, wallMat, { friction: 0.04, restitution: 0.30 }));
    this.world.addContactMaterial(new CANNON.ContactMaterial(botMat, ceilingMat, { friction: 0.0, restitution: 0.25 }));
    this.world.addContactMaterial(new CANNON.ContactMaterial(botMat, botMat, { friction: 0.16, restitution: 0.32 }));

    this.arena.attachPhysicsBodies(this.world, wallMat, floorMat, ceilingMat);
    this.arena.resetHazards();

    this.bots.p1 = this._createBot('p1', p1Config, botMat, -6.5, -Math.PI / 2);
    this.bots.p2 = this._createBot('p2', p2Config, botMat, 6.5, Math.PI / 2);
    if (carryP1) this.applyCarryOverState('p1', carryP1);
    if (carryP2) this.applyCarryOverState('p2', carryP2);
    this._bindCollisions();

    if (this.workerEnabled && this.worker && this.workerReady) {
      this.worker.postMessage({
        type: 'RESET_MATCH',
        arenaHalf: this.arena.halfSize,
        bots: ['p1', 'p2'].map((id) => {
          const b = this.bots[id];
          return {
            id,
            x: b.body.position.x, y: b.body.position.y, z: b.body.position.z,
            quat: { x: b.body.quaternion.x, y: b.body.quaternion.y, z: b.body.quaternion.z, w: b.body.quaternion.w },
            halfX: b.visual.colliderSpec.halfX, halfY: b.visual.colliderSpec.halfY, halfZ: b.visual.colliderSpec.halfZ,
            mass: b.body.mass,
          };
        }),
      });
    }
    this.audio.setAmbient(true);
  }

  _createBot(id, config, material, spawnX, yaw) {
    const stats = computeBotStats(config);
    const visual = buildBotVisuals(config, { playerTag: id, maxAnisotropy: this.maxAnisotropy });
    this.combatGroup.add(visual.root);

    const spec = visual.colliderSpec;
    const body = new CANNON.Body({
      mass: Math.max(38, stats.weight),
      material,
      linearDamping: 0.03,
      angularDamping: 0.15,
      position: new CANNON.Vec3(spawnX, spec.halfY + 0.06, 0),
    });
    body.addShape(new CANNON.Box(new CANNON.Vec3(spec.halfX, spec.halfY, spec.halfZ)), new CANNON.Vec3(0, 0, 0));
    const wc = visual.weaponCollider;
    if (wc) {
      const weaponShape = new CANNON.Box(new CANNON.Vec3(wc.halfX, wc.halfY, wc.halfZ));
      weaponShape.isWeaponShape = true;
      body.addShape(weaponShape, new CANNON.Vec3(0, wc.pivotLocal.y, wc.pivotLocal.z));
      if (wc.kind === 'horizontalBlade' && wc.boomHalfZ) {
        const boomShape = new CANNON.Box(new CANNON.Vec3(0.32, 0.14, wc.boomHalfZ));
        body.addShape(boomShape, new CANNON.Vec3(0, 0.08, wc.boomMidZ));
      }
    }
    body.quaternion.setFromEuler(0, yaw, 0);
    body.userData = { botId: id };
    this.world.addBody(body);

    const bot = {
      id, config, stats, visual, body,
      hp: stats.maxHp, displayHp: stats.maxHp,
      fuel: stats.fuelMax,
      heat: 0, overheated: false, overheatBeepCd: 0,
      weaponCharge: stats.weapon.type === 'flipper' ? 1.0 : 0.0,
      weaponHeat: 0, // glowing cherry-red hot tips cooling down slowly
      weaponUnbalanced: false,
      toothLost: false,
      sections: { front: 100, left: 100, right: 100, weapon: 100, rear: 100 },
      leftShredded: false, rightShredded: false,
      batteryRunawayTimer: 0,
      flipperAngle: 0, flipperTimer: 0,
      srimechAnim: 0,
      isFlaming: false, isBoosting: false,
      burnTimer: 0, burnCalloutAccum: 0,
      flippedTimer: 0,
      oilFireCooldown: 0,
      sawCalloutCd: 0, ventCalloutCd: 0, wallHitCd: 0, floorHitCd: 0, bumperCd: 0,
      lastAirVy: 0,
      hasSwapped: false,
      inputSource: 'keyboard', padStyle: 'kb', padName: '',
      prevCamDist: 18,
    };

    visual.setHealthColor(1.0, this.palette);
    visual.root.position.copy(body.position);
    visual.root.quaternion.copy(body.quaternion);
    return bot;
  }

  _bindCollisions() {
    this.bots.p1.body.addEventListener('collide', (e) => {
      if (this.koTriggered) return;
      const impactSpeed = Math.abs(e.contact.getImpactVelocityAlongNormal());
      if (e.body.userData?.botId === 'p2') this._handleBotPairImpact(e.contact, impactSpeed);
      else if (e.body.userData?.isWall && impactSpeed > 11.5) this._handleWallSlam(this.bots.p1, e.contact, impactSpeed);
    });
    this.bots.p2.body.addEventListener('collide', (e) => {
      if (this.koTriggered) return;
      const impactSpeed = Math.abs(e.contact.getImpactVelocityAlongNormal());
      if (e.body.userData?.isWall && impactSpeed > 11.5) this._handleWallSlam(this.bots.p2, e.contact, impactSpeed);
    });
  }

  _panFor(x) { return Math.max(-0.8, Math.min(0.8, x / 11.0)); }

  _emitSparks(pos, normal, intensity, count, tangentVel = null, material = 'steel', ownerId = null) {
    const added = this.sparkEngine.emitImpactBurst(pos, normal, intensity, count, tangentVel, material);
    this.stats.sparksTotal += added;
    if (ownerId === 'p1') this.stats.p1Sparks += added;
    else if (ownerId === 'p2') this.stats.p2Sparks += added;
    this.arena.scorchLayer.stampScorch(pos.x, pos.z, 0.55 + intensity * 0.25, 0.16);
    if (intensity > 1.05) this.arena.spawnDebris(pos, Math.round(4 + intensity * 4));
    return added;
  }

  _damageSection(bot, worldHitPos, amount) {
    this._fwd.set(0, 0, -1).applyQuaternion(bot.visual.root.quaternion);
    this._right.set(1, 0, 0).applyQuaternion(bot.visual.root.quaternion);
    this._otherVec.set(worldHitPos.x - bot.body.position.x, 0, worldHitPos.z - bot.body.position.z).normalize();
    const fDot = this._fwd.dot(this._otherVec);
    const rDot = this._right.dot(this._otherVec);
    if (fDot > 0.45) {
      bot.sections.front = Math.max(0, bot.sections.front - amount * 1.4);
      bot.sections.weapon = Math.max(0, bot.sections.weapon - amount * 0.7);
    } else if (fDot < -0.45) {
      bot.sections.rear = Math.max(0, bot.sections.rear - amount * 1.5);
    } else if (rDot < 0) {
      bot.sections.left = Math.max(0, bot.sections.left - amount * 1.9 * bot.stats.shredVuln);
    } else {
      bot.sections.right = Math.max(0, bot.sections.right - amount * 1.9 * bot.stats.shredVuln);
    }

    // Tire shredding!
    if (bot.sections.left <= 25 && !bot.leftShredded) {
      bot.leftShredded = true;
      bot.visual.shredTires('left');
      this.onCallout?.(bot.body.position, 'LEFT TIRE SHREDDED!', 'warn');
    }
    if (bot.sections.right <= 25 && !bot.rightShredded) {
      bot.rightShredded = true;
      bot.visual.shredTires('right');
      this.onCallout?.(bot.body.position, 'RIGHT TIRE SHREDDED!', 'warn');
    }

    // Weapon unbalancing (shearing off a tooth)
    if (bot.sections.weapon <= 38 && !bot.toothLost && bot.stats.weapon.type === 'spinner') {
      bot.toothLost = true;
      bot.weaponUnbalanced = true;
      bot.visual.shearTooth();
      this.onCallout?.(bot.body.position, 'TOOTH SHEARED!', 'crit');
      this.onAnnounce?.('spindown');
    }

    // Battery thermal runaway on severe rear damage or heavy flame exposure
    if (bot.sections.rear <= 28 && bot.batteryRunawayTimer <= 0 && bot.hp > 0) {
      bot.batteryRunawayTimer = 4.5;
      this.sparkEngine.emitElectricArc(bot.body.position, 3, 1.5);
      this.onCallout?.(bot.body.position, 'BATTERY RUNAWAY!', 'crit');
    }
  }

  _applyDamage(victim, amount, sourceLabel = null, isFlame = false, attackerId = null) {
    if (this.koTriggered || amount <= 0 || this.mode === 'SUMO') return;
    const mul = this.overtime ? 2.0 : 1.0;
    const dmg = amount * mul;
    victim.hp = Math.max(0, victim.hp - dmg);
    victim.visual.setHealthColor(victim.hp / victim.stats.maxHp, this.palette);

    if (isFlame) this.stats.flameDamage += dmg;
    if (dmg > this.stats.maxHit && !isFlame) this.stats.maxHit = Math.round(dmg);
    if (attackerId === 'p1') this.stats.p1DmgDealt += dmg;
    else if (attackerId === 'p2') this.stats.p2DmgDealt += dmg;

    if (victim.hp <= 0 && !this.koTriggered) {
      // In 2v2 Tag Mode, automatically tag in reserve partner if unused!
      if (this.mode === '2V2_TAG' && !victim.hasSwapped && this.reserveConfigs[victim.id]) {
        this._performTagSwap(victim);
        return;
      }
      this._triggerKO(victim, sourceLabel || 'KO BY DESTRUCTION');
    }
  }

  _triggerKO(loser, reason) {
    this.koTriggered = true;
    const winner = loser.id === 'p1' ? this.bots.p2 : this.bots.p1;
    const boomPos = { x: loser.body.position.x, y: Math.max(0.4, loser.body.position.y + 0.4), z: loser.body.position.z };
    const added = this.sparkEngine.emitExplosion(boomPos, 340);
    this.stats.sparksTotal += added;
    this.fireEngine.emitFireball(boomPos, 54);
    this.arena.scorchLayer.stampScorch(boomPos.x, boomPos.z, 2.2, 0.65);
    this.arena.spawnDebris(boomPos, 18);
    this.cameraRig.addShake(1.0);
    this.audio.playImpact(2.0, true, 'steel', this._panFor(boomPos.x));
    this.audio.triggerCrowdSwell(1.25);
    this.inputManager.playRumble('p1', 'crit');
    this.inputManager.playRumble('p2', 'crit');
    this.onCallout?.(boomPos, 'KNOCKOUT!', 'crit');

    const scorecard = computeJudgesScorecard(this.stats);
    this.onKO?.({
      winnerId: winner.id,
      winnerName: winner.config.name,
      loserName: loser.config.name,
      reason,
      scorecard,
      timeline: this.timeline,
      ...this.stats,
      maxHit: Math.round(this.stats.maxHit),
      flameDamage: Math.round(this.stats.flameDamage),
      duration: this.matchElapsed,
    });
  }

  _performTagSwap(bot) {
    const reserve = this.reserveConfigs[bot.id];
    if (!reserve) return;
    bot.hasSwapped = true;
    const pos = bot.body.position.clone();
    const quat = bot.body.quaternion.clone();
    this.combatGroup.remove(bot.visual.root);
    bot.visual.dispose();
    bot.config = reserve;
    bot.stats = computeBotStats(reserve);
    bot.visual = buildBotVisuals(reserve, { playerTag: bot.id, maxAnisotropy: this.maxAnisotropy });
    bot.visual.root.position.copy(pos);
    bot.visual.root.quaternion.copy(quat);
    this.combatGroup.add(bot.visual.root);
    bot.hp = bot.stats.maxHp;
    bot.displayHp = bot.stats.maxHp;
    bot.fuel = bot.stats.fuelMax;
    bot.sections = { front: 100, left: 100, right: 100, weapon: 100, rear: 100 };
    bot.leftShredded = false; bot.rightShredded = false; bot.weaponUnbalanced = false; bot.toothLost = false;
    bot.batteryRunawayTimer = 0; bot.heat = 0; bot.overheated = false;
    this.sparkEngine.emitElectricArc(pos, 3, 1.8);
    this.audio.playServoWhir(this._panFor(pos.x));
    this.onCallout?.(pos, `TAG IN: ${reserve.name}!`, 'info');
  }

  exportCarryOverState(botId) {
    const b = this.bots[botId];
    if (!b) return null;
    return {
      hp: Math.max(Math.round(b.stats.maxHp * 0.2), Math.round(b.hp)),
      maxHp: b.stats.maxHp,
      sections: { ...b.sections },
      leftShredded: b.leftShredded,
      rightShredded: b.rightShredded,
      weaponUnbalanced: b.weaponUnbalanced,
      toothLost: b.toothLost,
      fuel: Math.round(b.fuel),
      fuelMax: b.stats.fuelMax,
    };
  }

  applyCarryOverState(botId, carry) {
    const b = this.bots[botId];
    if (!b || !carry) return;
    b.hp = Math.max(15, Math.min(b.stats.maxHp, carry.hp));
    b.displayHp = b.hp;
    b.fuel = Math.max(10, Math.min(b.stats.fuelMax, carry.fuel ?? b.stats.fuelMax));
    b.sections = { ...b.sections, ...(carry.sections || {}) };
    if (carry.leftShredded) { b.leftShredded = true; b.visual.shredTires('left'); }
    if (carry.rightShredded) { b.rightShredded = true; b.visual.shredTires('right'); }
    if (carry.weaponUnbalanced) { b.weaponUnbalanced = true; b.toothLost = true; b.visual.shearTooth(); }
    b.visual.setHealthColor(b.hp / b.stats.maxHp, this.palette);
  }

  _handleWallSlam(bot, contact, impactSpeed) {
    if (bot.wallHitCd > 0) return;
    bot.wallHitCd = 0.28;
    const dmg = Math.min(10, Math.max(3, (impactSpeed - 10.5) * 0.85));
    const cp = { x: bot.body.position.x + contact.ri.x, y: Math.max(0.35, bot.body.position.y + contact.ri.y), z: bot.body.position.z + contact.ri.z };
    const normal = { x: -contact.ni.x, y: -contact.ni.y, z: -contact.ni.z };
    this.arena.crackWallPanel(cp);
    this.arena.stampWallWear?.(cp);
    const sparks = this._emitSparks(cp, normal, 0.95, 78, null, bot.stats.armorMaterial);
    this.audio.playImpact(Math.min(1.4, impactSpeed * 0.09), false, impactSpeed > 12 ? 'lexan' : 'steel', this._panFor(cp.x));
    this.cameraRig.addShake(0.32);
    this.inputManager.playRumble(bot.id, 'hit');
    this._applyDamage(bot, dmg, 'WALL SLAM KO');
    this.onCallout?.(cp, 'WALL SLAM!', 'warn');
    this.onCallout?.({ x: cp.x, y: cp.y + 0.55, z: cp.z }, `+${sparks} SPARKS`, 'sparks');
  }

  _getBotFrontDot(bot, hitPos) {
    this._fwd.set(0, 0, -1).applyQuaternion(bot.visual.root.quaternion);
    this._otherVec.set(hitPos.x - bot.body.position.x, 0, hitPos.z - bot.body.position.z);
    const len = this._otherVec.length();
    if (len < 0.001) return 1;
    this._otherVec.divideScalar(len);
    return this._fwd.dot(this._otherVec);
  }

  _bumpCombo(attackerId) {
    this.stats.comboCount = this.stats.comboTimer > 0 && this.stats.lastHitId === attackerId ? this.stats.comboCount + 1 : 1;
    this.stats.comboTimer = 3.2;
    this.stats.lastHitId = attackerId;
    if (this.stats.comboCount >= 3) this.audio.triggerCrowdSwell(0.75);
  }

  _applyEqualOppositeImpulse(a, b, nx, nz, restitution = 0.25) {
    const rvx = b.body.velocity.x - a.body.velocity.x;
    const rvz = b.body.velocity.z - a.body.velocity.z;
    const velAlongN = rvx * nx + rvz * nz;
    if (velAlongN >= 0) return;
    const mEff = (a.body.mass * b.body.mass) / (a.body.mass + b.body.mass);
    const j = -(1 + restitution) * velAlongN * mEff;
    b.body.applyImpulse(new CANNON.Vec3(nx * j, 0, nz * j));
    a.body.applyImpulse(new CANNON.Vec3(-nx * j, 0, -nz * j));
  }

  _checkAndSeparateBlade(att, def, applySeparation = true) {
    const wc = att.visual.weaponCollider;
    if (!wc) return null;

    this._pivotA.copy(wc.pivotLocal).applyQuaternion(att.body.quaternion).add(att.body.position);
    this._invQuat.set(def.body.quaternion.x, def.body.quaternion.y, def.body.quaternion.z, def.body.quaternion.w).invert();
    this._localPt.copy(this._pivotA).sub(def.body.position).applyQuaternion(this._invQuat);

    const ds = def.visual.colliderSpec;
    if (Math.abs(this._localPt.y) > wc.halfY + ds.halfY + 0.35) return null;

    const cx = Math.max(-ds.halfX, Math.min(ds.halfX, this._localPt.x));
    const cz = Math.max(-ds.halfZ, Math.min(ds.halfZ, this._localPt.z));
    this._clampedWorld.set(cx, 0, cz).applyQuaternion(def.body.quaternion).add(def.body.position);

    const dx = this._clampedWorld.x - this._pivotA.x;
    const dz = this._clampedWorld.z - this._pivotA.z;
    const dist = Math.hypot(dx, dz);
    const touching = dist <= wc.sweepRadius + 0.05;
    const penetrating = dist < wc.sweepRadius;
    if (!touching) return null;

    let nx, nz;
    if (dist > 0.001) {
      nx = dx / dist;
      nz = dz / dist;
    } else {
      const bx = def.body.position.x - att.body.position.x;
      const bz = def.body.position.z - att.body.position.z;
      const bLen = Math.hypot(bx, bz) || 1;
      nx = bx / bLen;
      nz = bz / bLen;
    }

    const penDepth = Math.max(0, wc.sweepRadius - dist);
    if (penetrating && applySeparation) {
      const push = penDepth + 0.03;
      const invA = 1 / att.body.mass;
      const invD = 1 / def.body.mass;
      const invSum = invA + invD;
      att.body.position.x -= nx * push * (invA / invSum);
      att.body.position.z -= nz * push * (invA / invSum);
      def.body.position.x += nx * push * (invD / invSum);
      def.body.position.z += nz * push * (invD / invSum);
      this._applyEqualOppositeImpulse(att, def, nx, nz, 0.25);
    }

    return {
      touching,
      penetrating,
      penDepth,
      normalX: nx,
      normalZ: nz,
      hitPos: {
        x: this._clampedWorld.x,
        y: Math.max(0.32, this._pivotA.y),
        z: this._clampedWorld.z,
      },
    };
  }

  _separateBladePair(b1, b2) {
    const wc1 = b1.visual.weaponCollider;
    const wc2 = b2.visual.weaponCollider;
    if (!wc1 || !wc2) return null;

    this._pivotA.copy(wc1.pivotLocal).applyQuaternion(b1.body.quaternion).add(b1.body.position);
    this._pivotB.copy(wc2.pivotLocal).applyQuaternion(b2.body.quaternion).add(b2.body.position);
    if (Math.abs(this._pivotA.y - this._pivotB.y) > wc1.halfY + wc2.halfY + 0.35) return null;

    const dx = this._pivotB.x - this._pivotA.x;
    const dz = this._pivotB.z - this._pivotA.z;
    const dist = Math.hypot(dx, dz);
    const minSep = wc1.sweepRadius + wc2.sweepRadius;
    if (dist > minSep + 0.05) return null;

    let nx, nz;
    if (dist > 0.001) {
      nx = dx / dist;
      nz = dz / dist;
    } else {
      const bx = b2.body.position.x - b1.body.position.x;
      const bz = b2.body.position.z - b1.body.position.z;
      const bLen = Math.hypot(bx, bz) || 1;
      nx = bx / bLen;
      nz = bz / bLen;
    }

    if (dist < minSep) {
      const push = (minSep - dist) + 0.03;
      const inv1 = 1 / b1.body.mass;
      const inv2 = 1 / b2.body.mass;
      const invSum = inv1 + inv2;
      b1.body.position.x -= nx * push * (inv1 / invSum);
      b1.body.position.z -= nz * push * (inv1 / invSum);
      b2.body.position.x += nx * push * (inv2 / invSum);
      b2.body.position.z += nz * push * (inv2 / invSum);
      this._applyEqualOppositeImpulse(b1, b2, nx, nz, 0.32);
    }

    return {
      touching: dist <= minSep + 0.05,
      penetrating: dist < minSep,
      normalX: nx,
      normalZ: nz,
      hitPos: {
        x: (this._pivotA.x + this._pivotB.x) * 0.5,
        y: Math.max(0.35, (this._pivotA.y + this._pivotB.y) * 0.5),
        z: (this._pivotA.z + this._pivotB.z) * 0.5,
      },
    };
  }

  _handleBotPairImpact(contact, impactSpeed) {
    if (this.pairCooldown > 0) return;
    const b1 = this.bots.p1;
    const b2 = this.bots.p2;
    const cp = {
      x: (b1.body.position.x + b2.body.position.x) * 0.5,
      y: Math.max(0.38, (b1.body.position.y + b2.body.position.y) * 0.5 + 0.15),
      z: (b1.body.position.z + b2.body.position.z) * 0.5,
    };
    const normal = { x: contact.ni.x, y: Math.max(0.15, Math.abs(contact.ni.y)), z: contact.ni.z };
    const d1 = this._getBotFrontDot(b1, b2.body.position);
    const d2 = this._getBotFrontDot(b2, b1.body.position);

    const b1IsI = contact.bi === b1.body;
    const b1HitWeapon = b1IsI ? Boolean(contact.si?.isWeaponShape) : Boolean(contact.sj?.isWeaponShape);
    const b2HitWeapon = b1IsI ? Boolean(contact.sj?.isWeaponShape) : Boolean(contact.si?.isWeaponShape);

    // Pin & Shove Leverage: wedge slides under higher-clearance bot and lifts its wheels
    if ((b1.stats.armor.id === 'wedge' && d1 > 0.65 && b2.stats.chassis.id !== 'twoWheel') || (b2.stats.armor.id === 'wedge' && d2 > 0.65 && b1.stats.chassis.id !== 'twoWheel')) {
      const lifted = b1.stats.armor.id === 'wedge' && d1 > 0.65 ? b2 : b1;
      lifted.body.velocity.y = Math.max(lifted.body.velocity.y, 2.2);
    }

    // Spiked entanglement snag briefly
    if ((b1.stats.armor.id === 'spiked' || b2.stats.armor.id === 'spiked') && Math.random() < 0.18 && this.snagTimer <= 0) {
      this.snagTimer = 0.55;
      this.onCallout?.(cp, 'SNAG!', 'info');
    }

    const w1Active = b1.stats.weapon.type === 'spinner' && b1.weaponCharge > 0.35 && (b1HitWeapon || d1 > 0.42);
    const w2Active = b2.stats.weapon.type === 'spinner' && b2.weaponCharge > 0.35 && (b2HitWeapon || d2 > 0.42);

    if (w1Active && w2Active && (b1HitWeapon || b2HitWeapon || d1 > 0.42 && d2 > 0.42)) {
      this._triggerWeaponClash(cp, normal, b1, b2);
      this.onAnnounce?.('clash');
      return;
    }
    if (w1Active || w2Active) {
      this.pairCooldown = 0.36;
      const att = w1Active ? b1 : b2;
      const def = w1Active ? b2 : b1;
      const contactInfo = this._checkAndSeparateBlade(att, def, true);
      const hitPt = contactInfo ? contactInfo.hitPos : cp;
      this._resolveWeaponStrike(att, def, hitPt, w1Active ? d2 : d1);
      return;
    }

    if (impactSpeed > 4.0 || b1.isBoosting || b2.isBoosting) {
      this.pairCooldown = 0.34;
      const base = Math.min(13, Math.max(3, impactSpeed * 0.65));
      const dmgTo2 = base * (b1.isBoosting ? b1.stats.ramBonus : 1) * (d1 > 0.35 ? b1.stats.contactBonus : 1) * (d2 > 0.5 ? 1 - b2.stats.frontDeflect : 1);
      const dmgTo1 = base * (b2.isBoosting ? b2.stats.ramBonus : 1) * (d2 > 0.35 ? b2.stats.contactBonus : 1) * (d1 > 0.5 ? 1 - b1.stats.frontDeflect : 1);
      const sparks = this._emitSparks(cp, normal, 0.95 + (b1.isBoosting || b2.isBoosting ? 0.5 : 0), 92, null, b1.stats.armorMaterial);
      this.audio.playImpact(0.85, false, b1.stats.armorMaterial === 'titanium' ? 'titanium' : 'steel', this._panFor(cp.x));
      this.cameraRig.addShake(0.28);
      if (b1.isBoosting && d1 > 0.35) {
        this._applyDamage(b2, dmgTo2 + 4, 'RAM KO', false, 'p1');
        b2.visual.applyHullDent(new THREE.Vector3(cp.x, cp.y, cp.z), 0.14);
        this.onCallout?.(cp, 'NITRO RAM!', 'crit');
      } else if (b2.isBoosting && d2 > 0.35) {
        this._applyDamage(b1, dmgTo1 + 4, 'RAM KO', false, 'p2');
        b1.visual.applyHullDent(new THREE.Vector3(cp.x, cp.y, cp.z), 0.14);
        this.onCallout?.(cp, 'NITRO RAM!', 'crit');
      } else {
        this._applyDamage(b2, dmgTo2 * 0.55, null, false, 'p1');
        this._applyDamage(b1, dmgTo1 * 0.55, null, false, 'p2');
      }
      this.onCallout?.({ x: cp.x, y: cp.y + 0.5, z: cp.z }, `+${sparks} SPARKS`, 'sparks');
    }
  }

  _triggerWeaponClash(cp, normal, b1, b2) {
    this.pairCooldown = 0.38;
    const sep = this._separateBladePair(b1, b2);
    const hitPt = sep ? sep.hitPos : cp;
    const mat = b1.stats.sparkMaterial === 'titanium' || b2.stats.sparkMaterial === 'titanium' ? 'titanium' : b1.stats.sparkMaterial;
    const sparks = this._emitSparks(hitPt, normal, 1.9, 230, { x: 0, y: 6.5, z: 0 }, mat);
    this.cameraRig.addShake(0.72);
    this.audio.playImpact(1.75, true, mat === 'titanium' ? 'titanium' : 'steel', this._panFor(hitPt.x));
    this.audio.triggerCrowdSwell(0.9);
    this.inputManager.playRumble('p1', 'crit');
    this.inputManager.playRumble('p2', 'crit');
    this.hitStopTimer = 0.045;

    let nx, nz;
    if (sep) {
      nx = sep.normalX;
      nz = sep.normalZ;
    } else {
      const rx = b2.body.position.x - b1.body.position.x;
      const rz = b2.body.position.z - b1.body.position.z;
      const rLen = Math.hypot(rx, rz) || 1;
      nx = rx / rLen;
      nz = rz / rLen;
    }

    // Exact equal-and-opposite Newton's 3rd Law clash impulses
    const mEff = (b1.body.mass * b2.body.mass) / (b1.body.mass + b2.body.mass);
    const jClash = 14.5 * mEff;
    const jUp = 2.6 * mEff;
    b1.body.applyImpulse(new CANNON.Vec3(-nx * jClash, jUp, -nz * jClash));
    b2.body.applyImpulse(new CANNON.Vec3(nx * jClash, jUp, nz * jClash));
    b1.weaponCharge = Math.max(0.38, b1.weaponCharge - 0.14);
    b2.weaponCharge = Math.max(0.38, b2.weaponCharge - 0.14);
    b1.weaponHeat = Math.min(1, b1.weaponHeat + 0.45);
    b2.weaponHeat = Math.min(1, b2.weaponHeat + 0.45);
    this.arena.scorchLayer.stampGouge(hitPt.x, hitPt.z, Math.atan2(nz, nx), 1.4);
    this.onCallout?.(hitPt, 'WEAPON CLASH!', 'clash');
    this.onCallout?.({ x: hitPt.x, y: hitPt.y + 0.65, z: hitPt.z }, `+${sparks} SPARKS`, 'sparks');
  }

  _resolveWeaponStrike(attacker, defender, hitPos, defFrontDot) {
    const w = attacker.stats.weapon;
    const rpmNorm = attacker.weaponCharge;
    let dmg = attacker.stats.effectiveDamage * (0.35 + 0.65 * Math.pow(rpmNorm, 1.4));
    let isCrit = false;
    let isGlancing = false;

    // Guarantee zero blade penetration at contact before applying strike forces
    const sep = this._checkAndSeparateBlade(attacker, defender, true);
    let nx, nz;
    if (sep) {
      nx = sep.normalX;
      nz = sep.normalZ;
      hitPos = sep.hitPos;
    } else {
      const dx = defender.body.position.x - attacker.body.position.x;
      const dz = defender.body.position.z - attacker.body.position.z;
      const len = Math.hypot(dx, dz) || 1;
      nx = dx / len;
      nz = dz / len;
    }

    const attDot = this._getBotFrontDot(attacker, defender.body.position);
    if (attDot < 0.58) {
      isGlancing = true;
      dmg *= 0.55;
    }

    if (defFrontDot > 0.52) dmg *= 1.0 - defender.stats.frontDeflect;
    else if (defFrontDot < -0.52 && defender.stats.rearDeflect > 0) dmg *= 1.0 - defender.stats.rearDeflect;
    else if (!isGlancing) {
      dmg *= 1.25 * (1 - defender.stats.sideDeflect);
      isCrit = true;
      this.stats.critHits++;
    }

    const power = (0.55 + rpmNorm * 0.72) * (isGlancing ? 0.55 : 1.0);
    // Cancel any remaining closing velocity with equal-and-opposite impulse
    this._applyEqualOppositeImpulse(attacker, defender, nx, nz, 0.25);

    // Exact Newton's 3rd Law equal-and-opposite impulse (+J on defender, -J on attacker)
    const mEff = (attacker.body.mass * defender.body.mass) / (attacker.body.mass + defender.body.mass);
    const jSep = w.launchForce.knock * power * mEff * 1.45;
    const jTan = (w.id === 'horizontalBlade' ? w.launchForce.knock * 0.45 : 0) * power * mEff;
    const jUp = w.launchForce.up * power * mEff * 1.15;
    const jx = nx * jSep + (-nz) * jTan;
    const jz = nz * jSep + nx * jTan;
    const jy = jUp;

    defender.body.applyImpulse(new CANNON.Vec3(jx, jy, jz));
    attacker.body.applyImpulse(new CANNON.Vec3(-jx, -jy, -jz));

    const defRatio = mEff / defender.body.mass;
    const attRatio = mEff / attacker.body.mass;
    const spinDir = Math.random() > 0.5 ? 1 : -1;
    defender.body.angularVelocity.x += spinDir * 7.5 * power * defRatio;
    defender.body.angularVelocity.z += (Math.random() - 0.5) * 6.5 * power * defRatio;
    attacker.body.angularVelocity.x -= spinDir * 4.5 * power * attRatio;
    attacker.body.angularVelocity.y -= (w.id === 'horizontalBlade' ? 3.5 : 1.2) * power * attRatio;

    attacker.weaponCharge = Math.max(0.28, attacker.weaponCharge - 0.16);
    attacker.weaponHeat = Math.min(1, attacker.weaponHeat + 0.36);

    // Permanent frame denting & localized section damage
    defender.visual.applyHullDent(new THREE.Vector3(hitPos.x, hitPos.y, hitPos.z), Math.min(0.24, 0.08 + power * 0.1));
    this._damageSection(defender, hitPos, dmg);

    // Oil leak puncture chance on hard rear/side strikes
    if (dmg > 17 && Math.random() < 0.28) {
      this.fireEngine.spawnOilFire(defender.body.position.x, defender.body.position.z, 7.5);
    }

    const sparkCount = Math.round((95 + rpmNorm * 85 + (isCrit ? 45 : 0)) * attacker.stats.sparkMul);
    const sparks = this._emitSparks(hitPos, { x: nx, y: 0.75, z: nz }, 1.15 + rpmNorm * 0.65, sparkCount, { x: -nz * 6, y: w.launchForce.up * 0.45, z: nx * 6 }, attacker.stats.sparkMaterial, attacker.id);
    if (attacker.id === 'p1') this.stats.p1Hits++; else this.stats.p2Hits++;
    this._bumpCombo(attacker.id);

    this.cameraRig.addShake(isCrit ? 0.58 : 0.4);
    this.audio.playImpact(1.25 + rpmNorm * 0.5, false, attacker.stats.sparkMaterial === 'titanium' ? 'titanium' : 'steel', this._panFor(hitPos.x));
    this.inputManager.playRumble(attacker.id, isCrit ? 'crit' : 'hit');
    this.inputManager.playRumble(defender.id, 'crit');
    if (isCrit) this.hitStopTimer = 0.036;

    this._applyDamage(defender, dmg, `${w.shortName} KO`, false, attacker.id);
    if (isCrit) this.onCallout?.(hitPos, `CRITICAL IMPACT!${this.stats.comboCount >= 2 ? ` x${this.stats.comboCount}` : ''}`, 'crit');
    else if (isGlancing) this.onCallout?.(hitPos, 'GLANCING BLOW', 'info');
    else if (rpmNorm > 0.7) this.onCallout?.(hitPos, 'HEAVY HIT!', 'warn');
    this.onCallout?.({ x: hitPos.x, y: hitPos.y + 0.6, z: hitPos.z }, `+${sparks} SPARKS`, 'sparks');
  }

  _fireFlipper(bot, otherBot) {
    if (bot.weaponCharge < 0.98) return;
    bot.weaponCharge = 0;
    bot.flipperTimer = 0.34;
    this.audio.playFlipperSnap(this._panFor(bot.body.position.x));
    this._fwd.set(0, 0, -1).applyQuaternion(bot.visual.root.quaternion);
    const tipPos = { x: bot.body.position.x + this._fwd.x * 1.45, y: Math.max(0.25, bot.body.position.y + 0.1), z: bot.body.position.z + this._fwd.z * 1.45 };

    // Kinetic dust ring (equal-and-opposite recoil fires when contacting opponent)
    this.sparkEngine.emitShockwaveDust(tipPos, 4.8);

    this._up.set(0, 1, 0).applyQuaternion(bot.visual.root.quaternion);
    if (this._up.y < 0.45 && bot.body.position.y < 1.35) {
      bot.body.applyImpulse(new CANNON.Vec3(0, bot.body.mass * 8.5, 0));
      bot.body.angularVelocity.set((Math.random() - 0.5) * 6, 0, (Math.random() - 0.5) * 6);
    }

    const dx = otherBot.body.position.x - bot.body.position.x;
    const dz = otherBot.body.position.z - bot.body.position.z;
    const dist = Math.hypot(dx, dz);
    const align = this._fwd.dot(new THREE.Vector3(dx / (dist || 1), 0, dz / (dist || 1)));
    if (dist < 3.5 && align > 0.35) {
      const mEff = (bot.body.mass * otherBot.body.mass) / (bot.body.mass + otherBot.body.mass);
      const jH = 11.5 * mEff * bot.stats.impulseScale;
      const jU = 22.0 * mEff * bot.stats.impulseScale;
      otherBot.body.applyImpulse(new CANNON.Vec3(this._fwd.x * jH, jU, this._fwd.z * jH));
      bot.body.applyImpulse(new CANNON.Vec3(-this._fwd.x * jH, -jU * 0.35, -this._fwd.z * jH));
      this.onAnnounce?.('launch');
      otherBot.body.angularVelocity.x += (Math.random() - 0.5) * 14;
      otherBot.body.angularVelocity.z += (Math.random() - 0.5) * 14;
      const sparks = this._emitSparks(tipPos, { x: 0, y: 1, z: 0 }, 1.45, 125, null, 'aluminum', bot.id);
      this.cameraRig.addShake(0.55);
      this.inputManager.playRumble(bot.id, 'crit');
      this.inputManager.playRumble(otherBot.id, 'crit');
      this.stats.critHits++;
      if (bot.id === 'p1') this.stats.p1Hits++; else this.stats.p2Hits++;
      this._bumpCombo(bot.id);
      this._applyDamage(otherBot, bot.stats.effectiveDamage, 'MEGA FLIP KO', false, bot.id);
      this.onCallout?.(tipPos, 'MEGA FLIP!', 'crit');
      this.onCallout?.({ x: tipPos.x, y: tipPos.y + 0.65, z: tipPos.z }, `+${sparks} SPARKS`, 'sparks');
    } else {
      this.sparkEngine.emitGrindStream(tipPos, { x: 0, y: 1, z: 0 }, 18, 0.75, 'aluminum');
    }
  }

  _checkWeaponReachContacts() {
    if (this.pairCooldown > 0 || this.koTriggered || !this.bots.p1 || !this.bots.p2) return;
    const b1 = this.bots.p1;
    const b2 = this.bots.p2;
    const w1Active = b1.stats.weapon.type === 'spinner' && b1.weaponCharge > 0.35;
    const w2Active = b2.stats.weapon.type === 'spinner' && b2.weaponCharge > 0.35;
    if (!w1Active && !w2Active) return;

    if (w1Active && w2Active) {
      const clash = this._separateBladePair(b1, b2);
      if (clash && clash.touching) {
        this._triggerWeaponClash(clash.hitPos, { x: clash.normalX, y: 0.45, z: clash.normalZ }, b1, b2);
        this.onAnnounce?.('clash');
        return;
      }
    }
    if (w1Active) {
      const hit1 = this._checkAndSeparateBlade(b1, b2, false);
      if (hit1 && hit1.touching) {
        this.pairCooldown = 0.36;
        this._resolveWeaponStrike(b1, b2, hit1.hitPos, this._getBotFrontDot(b2, b1.body.position));
        return;
      }
    }
    if (w2Active) {
      const hit2 = this._checkAndSeparateBlade(b2, b1, false);
      if (hit2 && hit2.touching) {
        this.pairCooldown = 0.36;
        this._resolveWeaponStrike(b2, b1, hit2.hitPos, this._getBotFrontDot(b1, b2.body.position));
      }
    }
  }

  _updateBotControlsAndWeapons(bot, otherBot, input, dt) {
    bot.inputSource = input.inputSource;
    bot.padStyle = input.padStyle || 'kb';
    bot.padName = input.padName || '';
    bot.sawCalloutCd = Math.max(0, bot.sawCalloutCd - dt);
    bot.ventCalloutCd = Math.max(0, bot.ventCalloutCd - dt);
    bot.wallHitCd = Math.max(0, bot.wallHitCd - dt);
    bot.floorHitCd = Math.max(0, bot.floorHitCd - dt);
    bot.bumperCd = Math.max(0, bot.bumperCd - dt);
    bot.oilFireCooldown = Math.max(0, bot.oilFireCooldown - dt);
    bot.overheatBeepCd = Math.max(0, bot.overheatBeepCd - dt);

    // 2v2 Tag-Team manual swap hotkey
    if (this.mode === '2V2_TAG' && input.tagPressed && !bot.hasSwapped && this.reserveConfigs[bot.id]) {
      this._performTagSwap(bot);
    }

    const body = bot.body;
    const stats = bot.stats;
    this._fwd.set(0, 0, -1).applyQuaternion(bot.visual.root.quaternion);
    this._right.set(1, 0, 0).applyQuaternion(bot.visual.root.quaternion);
    this._up.set(0, 1, 0).applyQuaternion(bot.visual.root.quaternion);

    const isInverted = this._up.y < -0.3;
    const canDriveInverted = stats.invertible && isInverted;
    const isGrounded = body.position.y < 1.18 && (this._up.y > 0.35 || canDriveInverted);

    // Variable surface traction (oil slicks) & magnetic lane slowdown
    let gripMul = 1.0;
    for (const oz of this.arena.oilZones) {
      if (Math.hypot(body.position.x - oz.x, body.position.z - oz.z) < oz.radius) { gripMul = 0.28; break; }
    }
    let magDrag = 1.0;
    if (stats.ferrous) {
      for (const ms of this.arena.magStrips) {
        if (ms.active && Math.abs(body.position.x) < ms.halfW && Math.abs(body.position.z - ms.z) < ms.halfD) {
          magDrag = 0.78;
          break;
        }
      }
    }
    // Tire shred traction loss + rim spark emission
    if (bot.leftShredded || bot.rightShredded) {
      gripMul *= 0.62;
      if (Math.hypot(body.velocity.x, body.velocity.z) > 3.5 && Math.random() < dt * 16) {
        this.sparkEngine.emitGrindStream({ x: body.position.x, y: 0.14, z: body.position.z }, { x: -body.velocity.x * 0.2, y: 1.0, z: -body.velocity.z * 0.2 }, 3, 0.8, 'aluminum');
      }
    }

    // Center-zone control metric for Judge's Decision
    if (Math.hypot(body.position.x, body.position.z) < 4.5) {
      if (bot.id === 'p1') this.stats.p1ControlSec += dt;
      else this.stats.p2ControlSec += dt;
    }

    // ─── Drive Physics + Gyroscopic Torque + Inverted Driving Mode ───────────
    if (isGrounded) {
      const steerSign = canDriveInverted ? -1 : 1; // auto-remap steering when upside down!
      const fx = this._fwd.x, fz = this._fwd.z, fLen = Math.hypot(fx, fz) || 1;
      const nfx = fx / fLen, nfz = fz / fLen;
      const rx = this._right.x, rz = this._right.z, rLen = Math.hypot(rx, rz) || 1;
      const nrx = rx / rLen, nrz = rz / rLen;

      const fwdSpeed = body.velocity.x * nfx + body.velocity.z * nfz;
      const sideSpeed = body.velocity.x * nrx + body.velocity.z * nrz;
      const speedCap = stats.topSpeed * (bot.isBoosting ? 1.38 : 1.0) * magDrag;

      // Weapon unbalance wobble vibration
      const wobble = bot.weaponUnbalanced && bot.weaponCharge > 0.3 ? Math.sin(this.matchElapsed * 42) * 1.4 : 0;

      if (Math.abs(input.throttle) > 0.05) {
        const target = input.throttle * speedCap;
        const accel = (stats.traction * 34.0 * gripMul) * (bot.isBoosting ? 1.45 : 1.0);
        const dv = Math.max(-accel * dt, Math.min(accel * dt, target - fwdSpeed));
        body.velocity.x += nfx * dv;
        body.velocity.z += nfz * dv;
      } else {
        const damp = Math.exp(-5.5 * gripMul * dt);
        body.velocity.x -= nfx * fwdSpeed * (1 - damp);
        body.velocity.z -= nfz * fwdSpeed * (1 - damp);
      }

      // Omni-Wheel Strafe support
      if (stats.canStrafe && Math.abs(input.strafe) > 0.05) {
        body.velocity.x += nrx * input.strafe * 18.0 * dt;
        body.velocity.z += nrz * input.strafe * 18.0 * dt;
      } else {
        const sideDamp = Math.exp(-9.5 * stats.traction * gripMul * dt);
        body.velocity.x -= nrx * sideSpeed * (1 - sideDamp);
        body.velocity.z -= nrz * sideSpeed * (1 - sideDamp);
      }

      // Gentle Low-Stimulus / Kid-Friendly Bumper Steering Assist (nudges toward opponent & away from walls)
      let steerCmd = input.steer;
      if (this.lowStimulus && input.inputSource !== 'ai' && input.throttle > 0.15) {
        const dx = otherBot.body.position.x - body.position.x;
        const dz = otherBot.body.position.z - body.position.z;
        const targetYaw = Math.atan2(dx, dz);
        const curYaw = Math.atan2(nfx, nfz);
        let diff = curYaw - targetYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        steerCmd = Math.max(-1, Math.min(1, steerCmd + Math.max(-0.45, Math.min(0.45, diff * 0.5))));
        if (Math.abs(body.position.x) > 9.4 || Math.abs(body.position.z) > 9.4) {
          body.velocity.x *= 0.94;
          body.velocity.z *= 0.94;
        }
      }

      // Gyroscopic torque resists sharp turns & tilts chassis on vertical discs
      const gyroResist = stats.weapon.type === 'spinner' ? 1.0 - bot.weaponCharge * stats.gyroMul * 0.14 : 1.0;
      const targetYaw = -steerCmd * steerSign * stats.turnRate * gyroResist + wobble * 0.35;
      body.angularVelocity.y += (targetYaw - body.angularVelocity.y) * Math.min(1, dt * 24.0);
      if (stats.gyroMul > 0.4 && Math.abs(input.steer) > 0.25 && bot.weaponCharge > 0.5) {
        body.angularVelocity.z += input.steer * bot.weaponCharge * stats.gyroMul * dt * 2.1;
      }

      if (this._up.y > 0.52) {
        body.angularVelocity.x -= body.angularVelocity.x * Math.min(0.8, dt * 12);
        body.angularVelocity.z -= body.angularVelocity.z * Math.min(0.8, dt * 12);
      }
      for (const w of bot.visual.wheelMeshes) w.rotation.x -= fwdSpeed * dt * 3.8;
    }

    // Srimech manual or automatic recovery (ground-only so airborne bots never boost into ceiling!)
    const autoRightLimit = this.lowStimulus ? 0.6 : stats.srimechTime;
    const nearFloor = body.position.y < 1.35 && Math.abs(body.velocity.y) < 3.5;
    if (this._up.y < 0.35 && !stats.invertible && nearFloor) {
      bot.flippedTimer += dt;
      if (input.srimechPressed || bot.flippedTimer > autoRightLimit) {
        bot.flippedTimer = 0;
        bot.srimechAnim = 0.42;
        body.applyImpulse(new CANNON.Vec3(0, body.mass * 9.8, 0));
        body.angularVelocity.set(4.6, 0, (Math.random() > 0.5 ? 1 : -1) * 5.2);
        this.audio.playServoWhir(this._panFor(body.position.x));
        this.onCallout?.({ x: body.position.x, y: 1.0, z: body.position.z }, 'SRIMECH!', 'info');
      }
    } else bot.flippedTimer = Math.max(0, bot.flippedTimer - dt * 2);

    if (bot.visual.srimechArm) {
      if (bot.srimechAnim > 0) {
        bot.srimechAnim = Math.max(0, bot.srimechAnim - dt);
        bot.visual.srimechArm.rotation.x = 0.55;
      } else {
        bot.visual.srimechArm.rotation.x += (-1.25 - bot.visual.srimechArm.rotation.x) * Math.min(1, dt * 8);
      }
    }

    // Floor Slam detection
    if (body.position.y > 1.2) bot.lastAirVy = Math.min(bot.lastAirVy, body.velocity.y);
    else if (bot.lastAirVy < -8.0 && bot.floorHitCd <= 0) {
      const fallDmg = Math.min(10, (Math.abs(bot.lastAirVy) - 6.5) * 1.0);
      const fp = { x: body.position.x, y: 0.25, z: body.position.z };
      this._emitSparks(fp, { x: 0, y: 1, z: 0 }, 0.9, 64, null, bot.stats.armorMaterial);
      this.sparkEngine.emitShockwaveDust(fp, 4.4);
      this.audio.playImpact(0.95, false, 'steel', this._panFor(fp.x));
      this.cameraRig.addShake(0.28);
      this._applyDamage(bot, fallDmg, 'FLOOR SLAM KO');
      this.onCallout?.(fp, 'HARD LANDING!', 'warn');
      bot.lastAirVy = 0; bot.floorHitCd = 0.5;
    } else if (body.position.y < 0.72) bot.lastAirVy = 0;

    // ─── Primary Weapon Control + Doppler Audio + Spin-Up Ring ───────────────
    const camDist = this.cameraRig.camera.position.distanceTo(bot.visual.root.position);
    const doppler = 1.0 + Math.max(-0.15, Math.min(0.15, (bot.prevCamDist - camDist) * 0.22));
    bot.prevCamDist = camDist;

    const w = stats.weapon;
    bot.weaponHeat = Math.max(0, bot.weaponHeat - dt * 0.14);
    const maxRpmCap = bot.weaponUnbalanced ? 0.78 : 1.0;

    if (w.type === 'flipper') {
      bot.weaponCharge = Math.min(1, bot.weaponCharge + dt / stats.spinUpTime);
      if (input.primaryBuffered && bot.weaponCharge >= 0.98) {
        input.consumeBuffer?.();
        this._fireFlipper(bot, otherBot);
      }
      if (bot.flipperTimer > 0) {
        bot.flipperTimer = Math.max(0, bot.flipperTimer - dt);
        const p = bot.flipperTimer / 0.34;
        bot.flipperAngle = p > 0.55 ? ((1 - p) / 0.45) * 1.15 : (p / 0.55) * 1.15;
      } else bot.flipperAngle *= Math.exp(-14 * dt);
      if (bot.visual.flipperArm) bot.visual.flipperArm.rotation.x = bot.flipperAngle;
      bot.visual.weaponGlowMat.emissiveIntensity = bot.weaponCharge >= 0.99 ? 0.45 : 0.06;
      this.audio.setMotorState(bot.id, 0, false);
    } else {
      if (input.primary && !bot.overheated) {
        bot.weaponCharge = Math.min(maxRpmCap, bot.weaponCharge + dt / stats.spinUpTime);
        bot.heat = Math.min(100, bot.heat + dt * 9.5);
      } else {
        bot.weaponCharge = Math.max(0, bot.weaponCharge - dt * 0.12);
        bot.heat = Math.max(0, bot.heat - dt * 16.0);
      }
      const spinSpeed = bot.weaponCharge * 42.0;
      if (bot.visual.weaponSpinAxis === 'y') bot.visual.weaponPivot.rotation.y += spinSpeed * dt;
      else bot.visual.weaponPivot.rotation.x += spinSpeed * dt;

      // Glowing cherry-red hot weapon tips from friction heat OR high RPM
      const glow = Math.max(bot.weaponHeat * 1.15, bot.weaponCharge > 0.55 ? Math.pow((bot.weaponCharge - 0.55) / 0.45, 1.5) * 0.65 : 0.04);
      bot.visual.weaponGlowMat.emissiveIntensity = glow;
      this.audio.setMotorState(bot.id, bot.weaponCharge, true, this._panFor(body.position.x), doppler);

      // Register vortex force around high-RPM spinning blade to whip loose sparks!
      if (bot.weaponCharge > 0.35) {
        this._weaponWorld.copy(bot.visual.weaponTipLocalPos).applyMatrix4(bot.visual.root.matrixWorld);
        this._vortices.push({ x: this._weaponWorld.x, z: this._weaponWorld.z, radius: 2.6, strength: bot.weaponCharge * 22.0 });
      }
    }

    // Update world-space weapon spin-up ring
    bot.visual.spinRingMesh.visible = true;
    bot.visual.spinRingMat.uniforms.uProgress.value = bot.weaponCharge;

    // ─── Secondary / Utility + Overheat Thermal Gauge + Afterburners ─────────
    bot.isFlaming = false;
    bot.isBoosting = false;
    if (bot.heat >= 99 && !bot.overheated) {
      bot.overheated = true;
      this.inputManager.playRumble(bot.id, 'overheat');
      this.onCallout?.(body.position, 'OVERHEAT!', 'flame');
      this.onAnnounce?.('spindown');
    } else if (bot.overheated && bot.heat <= 35) {
      bot.overheated = false;
    }
    if (bot.heat > 78 && bot.overheatBeepCd <= 0) {
      bot.overheatBeepCd = 0.65;
      this.audio.playOverheatPing();
    }

    if (stats.utility.utilityType === 'flame') {
      if (input.secondary && bot.fuel > 2 && !bot.overheated) {
        bot.isFlaming = true;
        bot.fuel = Math.max(0, bot.fuel - 28 * dt);
        bot.heat = Math.min(100, bot.heat + dt * 22.0);
        this._nozzleWorld.copy(bot.visual.flameNozzleLocalPos).applyMatrix4(bot.visual.root.matrixWorld);
        this.fireEngine.emitFlamethrowerStream(this._nozzleWorld, this._fwd, body.velocity, dt, bot.id);
        const tx = otherBot.body.position.x - this._nozzleWorld.x;
        const tz = otherBot.body.position.z - this._nozzleWorld.z;
        const dist = Math.hypot(tx, tz);
        if (dist < 4.9 && (tx * this._fwd.x + tz * this._fwd.z) / (dist || 1) > 0.84) {
          this._applyDamage(otherBot, 15 * dt, 'ROASTED KO', true, bot.id);
          otherBot.burnTimer = 1.4;
          otherBot.burnCalloutAccum += dt;
          if (otherBot.burnCalloutAccum > 1.0) {
            otherBot.burnCalloutAccum = 0;
            this.onCallout?.({ x: otherBot.body.position.x, y: otherBot.body.position.y + 0.9, z: otherBot.body.position.z }, 'FLAME ROAST!', 'flame');
          }
        }
      } else {
        bot.fuel = Math.min(stats.fuelMax, bot.fuel + stats.fuelRegen * dt);
        bot.heat = Math.max(0, bot.heat - dt * 18.0);
      }
      this.audio.setFlameState(bot.id, bot.isFlaming ? 1.0 : 0.0, this._panFor(body.position.x), bot.fuel / stats.fuelMax < 0.15);
    } else {
      if (input.secondary && bot.fuel > 4) {
        bot.isBoosting = true;
        bot.fuel = Math.max(0, bot.fuel - 44 * dt);
        const backDir = { x: -this._fwd.x, y: -this._fwd.y, z: -this._fwd.z };
        for (const tp of bot.visual.thrusterLocalPositions) {
          this._thrusterWorld.copy(tp).applyMatrix4(bot.visual.root.matrixWorld);
          this.fireEngine.emitThrusterJet(this._thrusterWorld, backDir, dt, `${bot.id}_thr`);
        }
      } else {
        bot.fuel = Math.min(stats.fuelMax, bot.fuel + stats.fuelRegen * dt);
      }
      bot.visual.setAfterburner(bot.isBoosting, this.matchElapsed);
      this.audio.setFlameState(bot.id, bot.isBoosting ? 0.35 : 0.0, this._panFor(body.position.x));
    }

    // Battery Thermal Runaway pops & arcs
    if (bot.batteryRunawayTimer > 0) {
      bot.batteryRunawayTimer -= dt;
      this.fireEngine.emitDamageFire(body.position, dt, `${bot.id}_runaway`);
      this._applyDamage(bot, 3.5 * dt, 'BATTERY FIRE KO');
      if (Math.random() < dt * 3.5) this.sparkEngine.emitElectricArc(body.position, 1, 1.1);
    }

    // Active burn effect / critical smoke trail
    if (bot.burnTimer > 0) {
      bot.burnTimer = Math.max(0, bot.burnTimer - dt);
      this.fireEngine.emitDamageFire(body.position, dt, `${bot.id}_burn`);
    } else if (bot.hp / stats.maxHp < 0.32 && bot.hp > 0) {
      this.fireEngine.emitDamageFire(body.position, dt, `${bot.id}_crit`);
      if (Math.random() < dt * 10) this.sparkEngine.emitGrindStream({ x: body.position.x, y: body.position.y + 0.35, z: body.position.z }, { x: (Math.random() - 0.5) * 1.2, y: 1.4, z: (Math.random() - 0.5) * 1.2 }, 3);
    }

    // Oil puddle underside ignition
    if (this.fireEngine.checkOilFireOverlap(body.position.x, body.position.z) && bot.oilFireCooldown <= 0) {
      bot.burnTimer = 1.6;
      bot.oilFireCooldown = 0.7;
      this._applyDamage(bot, 6, 'OIL FIRE KO', true);
    }

    bot.displayHp += (bot.hp - bot.displayHp) * Math.min(1, dt * 6);
  }

  _checkArenaHazards(bot, dt) {
    const bp = bot.body.position;

    // 1. Open Floor Pit Ring-Out KO!
    if (this.arena.pitState === 'OPEN') {
      const inPit = Math.abs(bp.x - this.arena.pitPos.x) < this.arena.pitHalf - 0.25 && Math.abs(bp.z - this.arena.pitPos.z) < this.arena.pitHalf - 0.25;
      if (inPit && bp.y < 1.2) {
        bp.y -= 10.5 * dt;
        bot.body.velocity.y = -12;
        if (bp.y < -1.8) {
          this.onCallout?.({ x: bp.x, y: 0.6, z: bp.z }, 'OUT OF THE ARENA!', 'crit');
          this._triggerKO(bot, 'PIT RING-OUT!');
          return;
        }
      }
    }

    // 2. Pneumatic Corner Bumpers
    if (bot.bumperCd <= 0) {
      for (const cb of this.arena.cornerBumpers) {
        if (Math.hypot(bp.x - cb.basePos.x, bp.z - cb.basePos.z) < 1.85) {
          bot.bumperCd = 0.45;
          cb.kick = 1.0;
          bot.body.applyImpulse(new CANNON.Vec3(cb.normal.x * bot.body.mass * 12, 180, cb.normal.z * bot.body.mass * 12));
          this.audio.playImpact(0.85, false, 'rubber', this._panFor(bp.x));
          this.onCallout?.(bp, 'BUMPER LAUNCH!', 'info');
          break;
        }
      }
    }

    // 3. Interactive Wall Buttons
    for (const btn of this.arena.wallButtons) {
      if (btn.cooldown <= 0 && Math.hypot(bp.x - btn.pos.x, bp.z - btn.pos.z) < 1.7) {
        btn.cooldown = 10.0;
        this.arena.triggerButtonAction(btn.action, this.audio);
        this.onCallout?.(btn.pos, btn.action === 'ventBarrage' ? 'FLAME BARRAGE!' : 'SAW BARRAGE!', 'warn');
      }
    }

    // 4. Overhead Hammer Slam
    if (this.arena.hammerHitPending && Math.hypot(bp.x - this.arena.hammerZonePos.x, bp.z - this.arena.hammerZonePos.z) < this.arena.hammerZoneRadius + 0.5) {
      this.arena.hammerHitPending = false;
      this.sparkEngine.emitShockwaveDust(this.arena.hammerZonePos, 5.8);
      this._emitSparks({ x: bp.x, y: 0.45, z: bp.z }, { x: 0, y: 1, z: 0 }, 1.5, 130, null, bot.stats.armorMaterial);
      this.audio.playImpact(1.8, true, 'steel', this._panFor(bp.x));
      this.cameraRig.addShake(0.65);
      this._applyDamage(bot, 20, 'PULVERIZER KO');
      this.onCallout?.(bp, 'HAMMER SLAM!', 'crit');
    }

    // 5. Sandbox Crate hits
    if (this.mode === 'SANDBOX') {
      for (const c of this.arena.crates) {
        if (c.broken) continue;
        if (Math.hypot(bp.x - c.mesh.position.x, bp.z - c.mesh.position.z) < 1.6) {
          c.hp -= 12 + bot.weaponCharge * 25;
          this._emitSparks(c.mesh.position, { x: 0, y: 1, z: 0 }, 0.85, 38, null, 'aluminum');
          if (c.hp <= 0) { c.broken = true; c.mesh.visible = false; this.arena.spawnDebris(c.mesh.position, 14); this.onCallout?.(c.mesh.position, 'CRATE SMASH!', 'info'); }
        }
      }
    }

    // 6. Ground Killsaws (with vortex swirl!)
    for (const saw of this.arena.killsaws) {
      if (saw.state !== 'ACTIVE' || saw.rise < 0.45) continue;
      this._vortices.push({ x: saw.pos.x, z: saw.pos.z, radius: 2.2, strength: 20.0 });
      if (Math.hypot(bp.x - saw.pos.x, bp.z - saw.pos.z) < saw.radius + 0.65 && bp.y < 1.1) {
        this._applyDamage(bot, 22 * dt, 'KILLSAW KO');
        const kickX = (Math.random() - 0.5) * 6, kickZ = (Math.random() - 0.5) * 6;
        bot.body.velocity.x += kickX * dt * 8; bot.body.velocity.z += kickZ * dt * 8;
        bot.body.velocity.y = Math.max(bot.body.velocity.y, 4.2);
        const sp = { x: (bp.x + saw.pos.x) * 0.5, y: 0.35, z: (bp.z + saw.pos.z) * 0.5 };
        this.stats.sparksTotal += this.sparkEngine.emitGrindStream(sp, { x: kickX * 0.4, y: 2.2, z: kickZ * 0.4 }, 12, 1.4, 'steel');
        if (bot.sawCalloutCd <= 0) {
          bot.sawCalloutCd = 1.1;
          this.audio.playImpact(0.95, true, 'steel', this._panFor(sp.x));
          this.cameraRig.addShake(0.3);
          this.onCallout?.(sp, 'KILLSAW SHRED!', 'warn');
        }
      }
    }

    // 7. Floor Flame Vents
    for (const vent of this.arena.flameVents) {
      if (vent.state !== 'ACTIVE') continue;
      if (Math.hypot(bp.x - vent.pos.x, bp.z - vent.pos.z) < vent.radius + 0.45 && bp.y < 3.6) {
        this._applyDamage(bot, 18 * dt, 'FLAME VENT KO', true);
        bot.burnTimer = 1.2;
        if (bot.ventCalloutCd <= 0) {
          bot.ventCalloutCd = 1.25;
          this.onCallout?.({ x: bp.x, y: bp.y + 0.9, z: bp.z }, 'VENT ROAST!', 'flame');
        }
      }
    }
  }

  getVortices() { return this._vortices; }

  step(dt, p1Input, p2Input, combatEnabled = true) {
    if (!this.world) return;
    const t0 = performance.now();
    this._vortices.length = 0;

    let simDt = dt;
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      simDt = dt * 0.18;
    }

    this.pairCooldown = Math.max(0, this.pairCooldown - dt);
    this.stats.comboTimer = Math.max(0, this.stats.comboTimer - dt);

    // Entanglement snag pull
    if (this.snagTimer > 0) {
      this.snagTimer = Math.max(0, this.snagTimer - dt);
      const b1 = this.bots.p1, b2 = this.bots.p2;
      const dx = b2.body.position.x - b1.body.position.x, dz = b2.body.position.z - b1.body.position.z;
      const d = Math.hypot(dx, dz) || 1;
      if (d > 1.8 && d < 3.4) {
        b1.body.velocity.x += (dx / d) * 8 * dt; b1.body.velocity.z += (dz / d) * 8 * dt;
        b2.body.velocity.x -= (dx / d) * 8 * dt; b2.body.velocity.z -= (dz / d) * 8 * dt;
      }
    }

    if (combatEnabled && !this.koTriggered) {
      this.matchElapsed += dt;
      if (this.mode !== 'SANDBOX') {
        this.matchTimer = Math.max(0, this.matchTimer - dt);
      }
      this._updateBotControlsAndWeapons(this.bots.p1, this.bots.p2, p1Input, simDt);
      this._updateBotControlsAndWeapons(this.bots.p2, this.bots.p1, p2Input, simDt);
      this._checkWeaponReachContacts();
      this._checkArenaHazards(this.bots.p1, simDt);
      this._checkArenaHazards(this.bots.p2, simDt);

      // Timeline telemetry sampling every 0.5s for post-match graph
      this._sampleAccum += dt;
      if (this._sampleAccum >= 0.5) {
        this._sampleAccum = 0;
        this.timeline.push({
          t: Number(this.matchElapsed.toFixed(1)),
          p1Hp: Math.round((this.bots.p1.hp / this.bots.p1.stats.maxHp) * 100),
          p2Hp: Math.round((this.bots.p2.hp / this.bots.p2.stats.maxHp) * 100),
          p1Rpm: Math.round(this.bots.p1.weaponCharge * 100),
          p2Rpm: Math.round(this.bots.p2.weaponCharge * 100),
          p1Heat: Math.round(this.bots.p1.heat),
        });
        if (this.timeline.length > 360) this.timeline.shift();
      }

      // Timer Expiry -> Overtime Sudden Death (30s) or Judge's Decision!
      if (this.matchTimer <= 0 && this.mode !== 'SANDBOX') {
        const p1Pct = this.bots.p1.hp / this.bots.p1.stats.maxHp;
        const p2Pct = this.bots.p2.hp / this.bots.p2.stats.maxHp;
        if (!this.overtime && Math.abs(p1Pct - p2Pct) < 0.08 && this.mode !== 'SUMO') {
          this.overtime = true;
          this.matchTimer = 30;
          this.onCallout?.({ x: 0, y: 1.8, z: 0 }, 'OVERTIME: SUDDEN DEATH!', 'crit');
          this.audio.playHazardSiren('pit');
        } else {
          this.koTriggered = true;
          const scorecard = computeJudgesScorecard(this.stats);
          const winnerId = scorecard.winnerId === 'draw' ? (p1Pct >= p2Pct ? 'p1' : 'p2') : scorecard.winnerId;
          this.onKO?.({
            winnerId,
            winnerName: this.bots[winnerId].config.name,
            loserName: this.bots[winnerId === 'p1' ? 'p2' : 'p1'].config.name,
            reason: "JUDGE'S DECISION (TIME)",
            scorecard,
            timeline: this.timeline,
            ...this.stats,
            maxHit: Math.round(this.stats.maxHit),
            flameDamage: Math.round(this.stats.flameDamage),
            duration: this.matchElapsed,
          });
        }
      }
    }

    simDt = Math.min(0.05, simDt);
    this.world.step(1 / 60, simDt, 6);
    if (this.workerEnabled && this.worker && this.workerReady) {
      this.worker.postMessage({
        type: 'STEP',
        dt: simDt,
        sync: {
          p1: { setVel: { x: this.bots.p1.body.velocity.x, y: this.bots.p1.body.velocity.y, z: this.bots.p1.body.velocity.z } },
          p2: { setVel: { x: this.bots.p2.body.velocity.x, y: this.bots.p2.body.velocity.y, z: this.bots.p2.body.velocity.z } },
        },
      });
    }

    // Per-frame blade non-penetration guarantee (runs BEFORE arena clamp & visual copy)
    if (this.bots.p1 && this.bots.p2) {
      this._separateBladePair(this.bots.p1, this.bots.p2);
      this._checkAndSeparateBlade(this.bots.p1, this.bots.p2, true);
      this._checkAndSeparateBlade(this.bots.p2, this.bots.p1, true);
    }

    for (const bot of [this.bots.p1, this.bots.p2]) {
      const v = bot.body.velocity;
      const pos = bot.body.position;
      if (v.y > 18.5) v.y = 18.5;
      const spd = Math.hypot(v.x, v.y, v.z);
      if (spd > 26.0) { const s = 26.0 / spd; v.x *= s; v.y *= s; v.z *= s; }

      // Unconditional impenetrable BattleBox bounds (prevents wall/ceiling tunneling & sticking)
      const spec = bot.visual.colliderSpec;
      const maxXZ = this.arena.halfSize - Math.max(spec.halfX, spec.halfZ) * 0.92;
      const maxY = ARENA_CEILING - Math.max(spec.halfY, 0.55);
      if (pos.x > maxXZ) { pos.x = maxXZ; if (v.x > 0) v.x = -Math.max(1.5, Math.abs(v.x) * 0.35); }
      else if (pos.x < -maxXZ) { pos.x = -maxXZ; if (v.x < 0) v.x = Math.max(1.5, Math.abs(v.x) * 0.35); }
      if (pos.z > maxXZ) { pos.z = maxXZ; if (v.z > 0) v.z = -Math.max(1.5, Math.abs(v.z) * 0.35); }
      else if (pos.z < -maxXZ) { pos.z = -maxXZ; if (v.z < 0) v.z = Math.max(1.5, Math.abs(v.z) * 0.35); }
      if (pos.y > maxY) { pos.y = maxY; v.y = -Math.max(3.5, Math.abs(v.y) * 0.35); }
      const inOpenPit = this.arena.pitState === 'OPEN'
        && Math.abs(pos.x - this.arena.pitPos.x) < this.arena.pitHalf - 0.25
        && Math.abs(pos.z - this.arena.pitPos.z) < this.arena.pitHalf - 0.25;
      const minY = spec.halfY * 0.65;
      if (!inOpenPit && pos.y < minY) { pos.y = minY; if (v.y < 0) v.y = 0; }

      bot.visual.root.position.copy(pos);
      bot.visual.root.quaternion.copy(bot.body.quaternion);
      bot.visual.root.updateMatrixWorld(true);
    }
    if (!this.workerEnabled) this.physicsMs = performance.now() - t0;
  }

  getHudSnapshot() {
    if (!this.bots.p1 || !this.bots.p2) return null;
    return {
      timer: this.matchTimer,
      overtime: this.overtime,
      hazardStatus: this.arena.hazardStatus,
      sparksTotal: this.stats.sparksTotal,
      comboCount: this.stats.comboTimer > 0 ? this.stats.comboCount : 0,
      p1: this._botSnap(this.bots.p1),
      p2: this._botSnap(this.bots.p2),
    };
  }

  _botSnap(bot) {
    this._fwd.set(0, 0, -1).applyQuaternion(bot.visual.root.quaternion);
    return {
      name: bot.config.name,
      hp: bot.hp, displayHp: bot.displayHp, maxHp: bot.stats.maxHp,
      weaponCharge: bot.weaponCharge, weaponType: bot.stats.weapon.type, weaponMaxRpm: bot.stats.weapon.maxRpm,
      fuel: bot.fuel, fuelMax: bot.stats.fuelMax,
      heat: bot.heat, overheated: bot.overheated,
      utilityType: bot.stats.utility.utilityType,
      sections: bot.sections,
      config: bot.config,
      inputSource: bot.inputSource, padStyle: bot.padStyle, padName: bot.padName,
      pos: bot.body.position,
      yaw: Math.atan2(this._fwd.x, this._fwd.z),
      hasTagReserve: this.mode === '2V2_TAG' && !bot.hasSwapped && Boolean(this.reserveConfigs[bot.id]),
    };
  }

  clearMatch() {
    for (const id of ['p1', 'p2']) {
      if (this.bots[id]) {
        this.combatGroup.remove(this.bots[id].visual.root);
        this.bots[id].visual.dispose();
      }
    }
    this.bots = {};
    this.world = null;
    this.audio.silenceLoops();
  }
}
