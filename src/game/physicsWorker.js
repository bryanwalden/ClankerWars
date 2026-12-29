import RAPIER from '@dimforge/rapier3d-compat';

let world = null;
let bodies = {};
let initialized = false;

async function ensureInit() {
  if (initialized) return;
  await RAPIER.init();
  initialized = true;
}

self.onmessage = async (event) => {
  const msg = event.data;
  if (!msg) return;

  if (msg.type === 'INIT') {
    await ensureInit();
    self.postMessage({ type: 'READY' });
    return;
  }

  if (msg.type === 'RESET_MATCH') {
    await ensureInit();
    if (world) world.free();
    world = new RAPIER.World({ x: 0.0, y: -23.0, z: 0.0 });
    const S = msg.arenaHalf || 11.0;

    // Floor + 4 thick overlapping BattleBox walls + solid zero-friction ceiling
    world.createCollider(RAPIER.ColliderDesc.cuboid(S + 4, 0.5, S + 4).setTranslation(0, -0.5, 0).setFriction(0.0));
    world.createCollider(RAPIER.ColliderDesc.cuboid(S + 4, 6.0, 2.0).setTranslation(0, 5.0, -(S + 2)).setFriction(0.04));
    world.createCollider(RAPIER.ColliderDesc.cuboid(S + 4, 6.0, 2.0).setTranslation(0, 5.0, S + 2).setFriction(0.04));
    world.createCollider(RAPIER.ColliderDesc.cuboid(2.0, 6.0, S + 4).setTranslation(-(S + 2), 5.0, 0).setFriction(0.04));
    world.createCollider(RAPIER.ColliderDesc.cuboid(2.0, 6.0, S + 4).setTranslation(S + 2, 5.0, 0).setFriction(0.04));
    world.createCollider(RAPIER.ColliderDesc.cuboid(S + 4, 2.0, S + 4).setTranslation(0, 7.6, 0).setFriction(0.0));

    bodies = {};
    for (const cfg of msg.bots) {
      const desc = RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(cfg.x, cfg.y, cfg.z)
        .setRotation(cfg.quat)
        .setLinearDamping(0.04)
        .setAngularDamping(0.2);
      const rb = world.createRigidBody(desc);
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(cfg.halfX, cfg.halfY, cfg.halfZ)
          .setMass(cfg.mass)
          .setRestitution(0.28)
          .setFriction(0.02),
        rb,
      );
      bodies[cfg.id] = rb;
    }
    self.postMessage({ type: 'MATCH_READY' });
    return;
  }

  if (msg.type === 'STEP' && world) {
    const t0 = performance.now();
    for (const id of ['p1', 'p2']) {
      const rb = bodies[id];
      const u = msg.sync?.[id];
      if (!rb || !u) continue;
      if (u.setVel) rb.setLinvel(u.setVel, true);
      if (u.setAngVel) rb.setAngvel(u.setAngVel, true);
      if (u.impulse) rb.applyImpulse(u.impulse, true);
    }
    world.timestep = Math.min(0.033, msg.dt || 1 / 60);
    world.step();

    const out = {};
    for (const id of ['p1', 'p2']) {
      const rb = bodies[id];
      if (!rb) continue;
      out[id] = {
        p: rb.translation(),
        q: rb.rotation(),
        v: rb.linvel(),
        av: rb.angvel(),
      };
    }
    self.postMessage({ type: 'STATE', bodies: out, stepMs: performance.now() - t0 });
  }
};
