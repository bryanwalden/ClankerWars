import * as THREE from 'three';
import {
  createWeatheredMetalTextures,
  createDarkFrameTextures,
  createMachinedSteelTextures,
  createTireTreadTextures,
  createBotDecalTexture,
} from '../engine/textures.js';
import { computeBotStats } from '../config/parts.js';

function createWedgeGeometry(width, height, length) {
  const hw = width * 0.5;
  const hl = length * 0.5;
  const geo = new THREE.BufferGeometry();
  const vertices = new Float32Array([
    -hw, 0, -hl, -hw, 0, hl, -hw, height, hl,
    hw, 0, hl, hw, 0, -hl, hw, height, hl,
    -hw, 0, -hl, hw, 0, -hl, hw, 0, hl,
    -hw, 0, -hl, hw, 0, hl, -hw, 0, hl,
    -hw, 0, hl, hw, 0, hl, hw, height, hl,
    -hw, 0, hl, hw, height, hl, -hw, height, hl,
    -hw, 0, -hl, -hw, height, hl, hw, height, hl,
    -hw, 0, -hl, hw, height, hl, hw, 0, -hl,
  ]);
  geo.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  const uvs = new Float32Array((vertices.length / 3) * 2);
  for (let i = 0; i < vertices.length; i += 3) {
    const vi = (i / 3) * 2;
    uvs[vi] = (vertices[i] + hw) / Math.max(0.01, width);
    uvs[vi + 1] = (vertices[i + 2] + hl) / Math.max(0.01, length);
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

function makeSpinRingMaterial(colorHex) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uProgress: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
    },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uProgress;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv - 0.5;
        float r = length(p);
        float ring = smoothstep(0.445, 0.46, r) * (1.0 - smoothstep(0.485, 0.50, r));
        if (ring < 0.02) discard;
        float angle = (atan(p.y, p.x) + 3.14159265) / 6.2831853;
        float fill = step(angle, uProgress);
        vec3 col = mix(vec3(0.12, 0.15, 0.20), mix(uColor * 0.75, vec3(0.95, 0.62, 0.18), uProgress), fill);
        float alpha = mix(0.06, 0.34, fill) * ring;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}

function makeAfterburnerMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uIntensity: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uIntensity; varying vec2 vUv;
      void main() {
        if (uIntensity <= 0.01) discard;
        float flicker = 0.82 + 0.18 * sin(uTime * 55.0 + vUv.y * 12.0);
        float core = pow(1.0 - vUv.y, 1.25);
        vec3 col = mix(vec3(0.85, 1.55, 2.4), vec3(1.8, 0.72, 0.12), vUv.y);
        gl_FragColor = vec4(col * core * flicker * uIntensity, core * uIntensity * 0.65);
      }
    `,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}

export function buildBotVisuals(config, { playerTag = 'p1', maxAnisotropy = 4, showCom = false } = {}) {
  const root = new THREE.Group();
  const stats = computeBotStats(config);
  const weathered = createWeatheredMetalTextures(config.weathering ?? 30, maxAnisotropy);
  const darkFrame = createDarkFrameTextures(maxAnisotropy);
  const machined = createMachinedSteelTextures(maxAnisotropy);
  const ws = config.wheelStyle || 'foamFilled';
  const tireTex = createTireTreadTextures(ws, maxAnisotropy);
  const wNorm = (config.weathering ?? 30) / 100;
  const thick = config.armorThickness || { front: 5, side: 5, rear: 5 };
  const sideScale = 1.0 + (thick.side - 5) * 0.025;
  const frontScale = 1.0 + (thick.front - 5) * 0.025;
  const rearScale = 1.0 + (thick.rear - 5) * 0.025;

  const armorMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(config.chassisColor || '#76808c'),
    map: weathered.map,
    normalMap: weathered.normalMap,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: weathered.roughnessMap,
    metalnessMap: weathered.metalnessMap,
    metalness: 0.92,
    roughness: 0.95,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(config.accentColor || '#d99a18'),
    map: weathered.map,
    normalMap: weathered.normalMap,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughnessMap: weathered.roughnessMap,
    metalnessMap: weathered.metalnessMap,
    metalness: 0.85,
    roughness: 0.90,
  });

  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: darkFrame.map,
    normalMap: darkFrame.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: darkFrame.roughnessMap,
    roughness: 0.88,
    metalness: 0.84,
  });
  const brightSteelMat = new THREE.MeshStandardMaterial({
    color: '#c8d2df',
    map: machined.map,
    normalMap: machined.normalMap,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughnessMap: machined.roughnessMap,
    roughness: 0.78,
    metalness: 0.92,
  });

  // Wheel/tread appearance varies by wheelStyle
  const tireMat = new THREE.MeshStandardMaterial({
    color: ws === 'omniWheel' ? '#c8d6ea' : '#e6ebf2',
    map: tireTex.map,
    normalMap: tireTex.normalMap,
    normalScale: new THREE.Vector2(1.25, 1.25),
    roughnessMap: tireTex.roughnessMap,
    roughness: ws === 'steelCleat' ? 0.72 : 0.96,
    metalness: ws === 'steelCleat' ? 0.85 : 0.08,
  });

  const weaponGlowMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(config.accentColor || '#d99a18'),
    map: machined.map,
    normalMap: machined.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: machined.roughnessMap,
    emissive: new THREE.Color('#ff5510'),
    emissiveIntensity: 0.04,
    roughness: 0.74,
    metalness: 0.90,
  });

  const idColor = playerTag === 'p1' ? '#24d6ff' : '#ff2e54';
  const ledMat = new THREE.MeshStandardMaterial({
    color: idColor,
    emissive: idColor,
    emissiveIntensity: 0.45,
    roughness: 0.25,
    metalness: 0.15,
  });

  const wheelMeshes = [];
  const leftTires = [];
  const rightTires = [];
  const treadMeshes = [];
  const dentableMeshes = [];
  const toothMeshes = [];
  const afterburnerCones = [];
  const materials = [armorMat, accentMat, darkSteelMat, brightSteelMat, tireMat, weaponGlowMat];

  const markDentable = (mesh) => {
    mesh.userData.dentable = true;
    mesh.userData.origPos = new Float32Array(mesh.geometry.attributes.position.array);
    dentableMeshes.push(mesh);
  };

  const baseBody = new THREE.Group();
  root.add(baseBody);

  // ─── 1. CHASSIS BASE (Front = -Z) ─────────────────────────────────────────
  let bodyWidth = 1.65;
  let bodyLength = 2.0;
  let bodyHalfY = 0.35;

  if (config.chassis === 'tracked') {
    bodyWidth = 1.85;
    bodyLength = 2.2;
    bodyHalfY = 0.32;
    const core = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.48, 2.05), darkSteelMat);
    core.position.set(0, 0.08, 0);
    core.castShadow = true; core.receiveShadow = true;
    markDentable(core);
    baseBody.add(core);

    for (const side of [-1, 1]) {
      const tx = side * 0.78;
      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 2.1), armorMat);
      pod.position.set(tx, -0.02, 0); pod.castShadow = true;
      markDentable(pod);
      baseBody.add(pod);

      const bandMid = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.48, 1.65), tireMat);
      bandMid.position.set(tx, -0.08, 0); bandMid.castShadow = true;
      baseBody.add(bandMid);
      (side < 0 ? leftTires : rightTires).push(bandMid);

      for (const endZ of [-0.82, 0.82]) {
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.47, 16), tireMat);
        cap.rotation.z = Math.PI / 2; cap.position.set(tx, -0.08, endZ);
        baseBody.add(cap);
        (side < 0 ? leftTires : rightTires).push(cap);
      }
      for (let w = 0; w < 5; w++) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.51, 12), brightSteelMat);
        wheel.rotation.z = Math.PI / 2; wheel.position.set(tx, -0.09, -0.78 + w * 0.39);
        baseBody.add(wheel); wheelMeshes.push(wheel);
      }
      for (let g = -0.72; g <= 0.72; g += 0.24) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.04, 0.05), ws === 'steelCleat' ? brightSteelMat : darkSteelMat);
        bar.position.set(tx, 0.18, g);
        baseBody.add(bar); treadMeshes.push(bar);
      }
    }
  } else if (config.chassis === 'fourWheel') {
    bodyWidth = 1.68;
    bodyLength = 1.98;
    bodyHalfY = 0.35;
    const core = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.44, 1.88), darkSteelMat);
    core.position.set(0, 0.06, 0); core.castShadow = true; core.receiveShadow = true;
    markDentable(core);
    baseBody.add(core);

    for (const [wx, wz] of [[-0.86, -0.68], [0.86, -0.68], [-0.86, 0.68], [0.86, 0.68]]) {
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.28, 20), tireMat);
      tire.rotation.z = Math.PI / 2; tire.position.set(wx, -0.04, wz); tire.castShadow = true;
      baseBody.add(tire); wheelMeshes.push(tire);
      (wx < 0 ? leftTires : rightTires).push(tire);

      if (ws === 'omniWheel') {
        for (let r = 0; r < 6; r++) {
          const a = (r / 6) * Math.PI * 2;
          const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 6), brightSteelMat);
          roller.position.set(wx, -0.04 + Math.sin(a) * 0.3, wz + Math.cos(a) * 0.3);
          baseBody.add(roller);
        }
      }
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.31, 8), accentMat);
      hub.rotation.z = Math.PI / 2; hub.position.set(wx, -0.04, wz);
      baseBody.add(hub); wheelMeshes.push(hub);
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.34, 6), brightSteelMat);
      bolt.rotation.z = Math.PI / 2; bolt.position.set(wx, -0.04, wz);
      baseBody.add(bolt);
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.14), darkSteelMat);
      strut.position.set(wx * 0.8, 0.04, wz);
      baseBody.add(strut);
    }
  } else {
    bodyWidth = 1.62;
    bodyLength = 1.85;
    bodyHalfY = 0.37;
    const core = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.36, 1.72), darkSteelMat);
    core.position.set(0, 0.02, 0.04); core.castShadow = true; core.receiveShadow = true;
    markDentable(core);
    baseBody.add(core);
    for (const side of [-1, 1]) {
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.28, 22), tireMat);
      tire.rotation.z = Math.PI / 2; tire.position.set(side * 0.84, 0.04, 0.38); tire.castShadow = true;
      baseBody.add(tire); wheelMeshes.push(tire);
      (side < 0 ? leftTires : rightTires).push(tire);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.31, 6), accentMat);
      rim.rotation.z = Math.PI / 2; rim.position.set(side * 0.84, 0.04, 0.38);
      baseBody.add(rim); wheelMeshes.push(rim);
      const skid = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.56), brightSteelMat);
      skid.position.set(side * 0.55, -0.22, -0.78); skid.rotation.x = 0.16;
      baseBody.add(skid);
    }
  }

  // ─── 2. ARMOR TYPE (scaled by custom thickness sliders & dentable) ─────────
  const armorGroup = new THREE.Group();
  root.add(armorGroup);

  if (config.armor === 'wedge') {
    const frontWedge = new THREE.Mesh(createWedgeGeometry(1.56 * sideScale, 0.52 * frontScale, 0.92 * frontScale), armorMat);
    frontWedge.position.set(0, -0.18, -0.68); frontWedge.castShadow = true;
    markDentable(frontWedge);
    armorGroup.add(frontWedge);
    const topDeck = new THREE.Mesh(new THREE.BoxGeometry(1.42 * sideScale, 0.14, 1.12 * rearScale), armorMat);
    topDeck.position.set(0, 0.34, 0.32); topDeck.castShadow = true;
    markDentable(topDeck);
    armorGroup.add(topDeck);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.05, 1.05), accentMat);
    stripe.position.set(0, 0.41, 0.32);
    armorGroup.add(stripe);
    for (const side of [-1, 1]) {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.1 * sideScale, 0.38, 1.48), armorMat);
      skirt.position.set(side * 0.72 * sideScale, 0.14, 0.1); skirt.rotation.z = side * -0.25; skirt.castShadow = true;
      markDentable(skirt);
      armorGroup.add(skirt);
    }
  } else if (config.armor === 'boxy') {
    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.52 * sideScale, 0.46, 1.92 * Math.max(frontScale, rearScale)), armorMat);
    hull.position.set(0, 0.24, 0.02); hull.castShadow = true;
    markDentable(hull);
    armorGroup.add(hull);
    for (const side of [-1, 1]) {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.12 * sideScale, 0.34, 1.56), accentMat);
      plate.position.set(side * 0.78 * sideScale, 0.22, 0.04); plate.castShadow = true;
      markDentable(plate);
      armorGroup.add(plate);
    }
    const barGeo = new THREE.BoxGeometry(1.2, 0.08, 0.08);
    const frontBar = new THREE.Mesh(barGeo, darkSteelMat); frontBar.position.set(0, 0.62, -0.52); armorGroup.add(frontBar);
    const backBar = new THREE.Mesh(barGeo, darkSteelMat); backBar.position.set(0, 0.62, 0.62); armorGroup.add(backBar);
    for (const sx of [-0.56, 0.56]) {
      const sideRail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.22), darkSteelMat);
      sideRail.position.set(sx, 0.62, 0.05); armorGroup.add(sideRail);
      for (const sz of [-0.52, 0.62]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.08), darkSteelMat);
        post.position.set(sx, 0.52, sz); armorGroup.add(post);
      }
    }
  } else {
    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.44 * sideScale, 0.42, 1.84 * frontScale), armorMat);
    hull.position.set(0, 0.2, 0.04); hull.castShadow = true;
    markDentable(hull);
    armorGroup.add(hull);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(1.5 * sideScale, 0.14, 1.9), accentMat);
    trim.position.set(0, 0.14, 0.04); armorGroup.add(trim);
    const spikeGeo = new THREE.ConeGeometry(0.085, 0.42, 6);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const sp = new THREE.Mesh(spikeGeo, brightSteelMat);
        sp.rotation.z = side * -Math.PI * 0.5;
        sp.position.set(side * 0.94 * sideScale, 0.16, -0.68 + i * 0.36); sp.castShadow = true;
        armorGroup.add(sp);
      }
    }
    for (let i = 0; i < 4; i++) {
      const sp = new THREE.Mesh(spikeGeo, brightSteelMat);
      sp.rotation.x = Math.PI * 0.5;
      sp.position.set(-0.54 + i * 0.36, 0.16, 1.16 * rearScale); sp.castShadow = true;
      armorGroup.add(sp);
    }
  }

  // ─── Decal & Stencil Plate on top deck ─────────────────────────────────────
  if (config.decal !== 'none' || config.decalNumber || config.decalText) {
    const decalTex = createBotDecalTexture({
      decal: config.decal || 'hazard',
      decalNumber: config.decalNumber || '',
      decalText: config.decalText || '',
      accentColor: config.accentColor || '#ffaa1d',
    });
    const decalMat = new THREE.MeshBasicMaterial({ map: decalTex, transparent: true, depthWrite: false });
    const decalPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.86), decalMat);
    decalPlane.rotation.x = -Math.PI / 2;
    decalPlane.position.set(0, config.armor === 'boxy' ? 0.48 : 0.43, 0.25);
    root.add(decalPlane);
  }

  // ─── Srimech Slot Visual ───────────────────────────────────────────────────
  let srimechArm = null;
  if (config.srimech === 'rearHoop') {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.06, 8, 20, Math.PI), brightSteelMat);
    hoop.position.set(0, 0.4, 0.62);
    root.add(hoop);
  } else if (config.srimech === 'hingedRollbar') {
    srimechArm = new THREE.Group();
    srimechArm.position.set(0, 0.46, 0.35);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.68, 0.14), accentMat);
    bar.position.set(0, 0.34, 0);
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.1, 0.24), brightSteelMat);
    pad.position.set(0, 0.68, 0);
    srimechArm.add(bar, pad);
    srimechArm.rotation.x = -1.25; // Folded back until firing
    root.add(srimechArm);
  } else if (config.srimech === 'invertible') {
    for (const sx of [-0.55, 0.55]) {
      const skid = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 1.35), brightSteelMat);
      skid.position.set(sx, 0.56, 0.08);
      root.add(skid);
    }
  }

  // Compact diegetic Player Health LED indicator pips (shifted green -> yellow -> red during combat)
  const ledTop = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.035, 0.055), ledMat);
  ledTop.position.set(0, 0.47, 0.72);
  root.add(ledTop);
  for (const side of [-1, 1]) {
    const ledSide = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.04, 0.32), ledMat);
    ledSide.position.set(side * 0.77 * sideScale, 0.37, 0.18);
    root.add(ledSide);
  }

  // Compute exact frontmost -Z extent of chassis + armor so spinning weapons never self-intersect
  const chassisFrontZ = config.chassis === 'fourWheel' ? 1.0 : 1.06;
  const armorFrontZ = config.armor === 'wedge'
    ? 0.68 + 0.46 * frontScale
    : config.armor === 'boxy'
      ? Math.max(0.94, 0.96 * Math.max(frontScale, rearScale) - 0.02)
      : Math.max(0.91, 0.92 * frontScale - 0.04);
  const frontExtentZ = Math.max(chassisFrontZ, armorFrontZ);
  const clearanceGap = 0.14;

  // ─── 3. PRIMARY WEAPON + TOOTH GEOMETRY (Guaranteed Standoff Clearance) ─────
  const weaponMount = new THREE.Group();
  root.add(weaponMount);
  let weaponPivot = new THREE.Group();
  let flipperArm = null;
  let weaponSpinAxis = 'x';
  let weaponTipLocalPos = new THREE.Vector3(0, 0.25, -(frontExtentZ + 0.65));
  let weaponCollider = null;
  const toothGeom = config.toothGeom || 'doubleTooth';
  const toothCount = toothGeom === 'singleTooth' ? 1 : toothGeom === 'sawToothed' ? 8 : 2;

  if (config.weapon === 'verticalDisc') {
    weaponSpinAxis = 'x';
    const sweepRadius = 0.60;
    const pivotY = 0.34;
    const pivotZ = -(frontExtentZ + sweepRadius + clearanceGap);
    const zStart = -(frontExtentZ - 0.35);
    const forkLen = Math.abs(pivotZ - zStart);
    const forkMidZ = (pivotZ + zStart) * 0.5;
    for (const sx of [-0.24, 0.24]) {
      const fork = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.26, forkLen), darkSteelMat);
      fork.position.set(sx, 0.20, forkMidZ); fork.castShadow = true;
      weaponMount.add(fork);
      const bearing = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.16, 14), darkSteelMat);
      bearing.rotation.z = Math.PI / 2;
      bearing.position.set(sx, pivotY, pivotZ);
      weaponMount.add(bearing);
    }
    const crossBrace = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.22, 0.16), darkSteelMat);
    crossBrace.position.set(0, 0.18, -(frontExtentZ + 0.04));
    weaponMount.add(crossBrace);

    weaponPivot.position.set(0, pivotY, pivotZ);
    weaponMount.add(weaponPivot);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.15, 28), brightSteelMat);
    disc.rotation.z = Math.PI / 2; disc.castShadow = true;
    weaponPivot.add(disc);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.045, 10, 28), weaponGlowMat);
    rim.rotation.y = Math.PI / 2; weaponPivot.add(rim);
    for (let i = 0; i < toothCount; i++) {
      const a = (i / toothCount) * Math.PI * 2;
      const tooth = new THREE.Mesh(
        new THREE.BoxGeometry(0.20, toothGeom === 'singleTooth' ? 0.24 : toothGeom === 'sawToothed' ? 0.16 : 0.20, toothGeom === 'singleTooth' ? 0.22 : 0.14),
        weaponGlowMat,
      );
      tooth.position.set(0, Math.cos(a) * 0.46, Math.sin(a) * 0.46);
      tooth.rotation.x = a + 0.35;
      weaponPivot.add(tooth);
      toothMeshes.push(tooth);
    }
    weaponTipLocalPos.set(0, pivotY, pivotZ - sweepRadius);
    weaponCollider = {
      kind: 'verticalDisc',
      pivotLocal: new THREE.Vector3(0, pivotY, pivotZ),
      sweepRadius,
      halfX: 0.28,
      halfY: 0.50,
      halfZ: sweepRadius,
      frontReachZ: Math.abs(pivotZ) + sweepRadius,
    };
  } else if (config.weapon === 'horizontalBlade') {
    weaponSpinAxis = 'y';
    const sweepRadius = 0.92;
    const pivotY = 0.28;
    const pivotZ = -(frontExtentZ + sweepRadius + clearanceGap);
    const zBack = -(frontExtentZ - 0.25);
    const boomLen = Math.hypot(0.42 - 0.16, pivotZ - zBack);
    const boomAngle = Math.atan2(0.42 - 0.16, Math.abs(pivotZ - zBack));
    const boomMidZ = (pivotZ + zBack) * 0.5;

    // Low-slung armored A-frame outrigger boom (well below blade spin plane)
    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.10, boomLen), darkSteelMat);
      arm.position.set(side * 0.29, 0.06, boomMidZ);
      arm.rotation.y = side * boomAngle;
      arm.castShadow = true;
      weaponMount.add(arm);
    }
    const keel = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.10, Math.abs(pivotZ - zBack)), darkSteelMat);
    keel.position.set(0, 0.06, boomMidZ);
    keel.castShadow = true;
    weaponMount.add(keel);

    const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.26, 16), darkSteelMat);
    spindle.position.set(0, 0.15, pivotZ); spindle.castShadow = true;
    weaponMount.add(spindle);

    weaponPivot.position.set(0, pivotY, pivotZ); weaponMount.add(weaponPivot);
    const barLen = toothGeom === 'singleTooth' ? 1.48 : 1.64;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(barLen, 0.10, 0.24), brightSteelMat);
    bar.castShadow = true; weaponPivot.add(bar);
    const tipOffsetX = barLen * 0.5 - 0.14;
    const tips = toothGeom === 'singleTooth' ? [tipOffsetX] : [-tipOffsetX, tipOffsetX];
    for (const sx of tips) {
      const tip = new THREE.Mesh(new THREE.BoxGeometry(toothGeom === 'singleTooth' ? 0.52 : 0.32, 0.13, 0.34), weaponGlowMat);
      tip.position.set(sx, 0, sx > 0 ? 0.05 : -0.05); tip.castShadow = true;
      weaponPivot.add(tip);
      toothMeshes.push(tip);
    }
    weaponTipLocalPos.set(0, pivotY, pivotZ - sweepRadius);
    weaponCollider = {
      kind: 'horizontalBlade',
      pivotLocal: new THREE.Vector3(0, pivotY, pivotZ),
      sweepRadius,
      halfX: sweepRadius * 0.94,
      halfY: 0.14,
      halfZ: sweepRadius * 0.94,
      boomMidZ: -(frontExtentZ + Math.abs(pivotZ)) * 0.5,
      boomHalfZ: Math.max(0.25, (Math.abs(pivotZ) - frontExtentZ) * 0.5),
      frontReachZ: Math.abs(pivotZ) + sweepRadius,
    };
  } else if (config.weapon === 'drumSpinner') {
    weaponSpinAxis = 'x';
    const sweepRadius = 0.44;
    const pivotY = 0.20;
    const pivotZ = -(frontExtentZ + sweepRadius + clearanceGap);
    const zStart = -(frontExtentZ - 0.35);
    const cheekLen = Math.abs(pivotZ - zStart);
    const cheekMidZ = (pivotZ + zStart) * 0.5;
    for (const sx of [-0.62, 0.62]) {
      const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.30, cheekLen), darkSteelMat);
      cheek.position.set(sx, 0.18, cheekMidZ); cheek.castShadow = true; weaponMount.add(cheek);
    }
    const crossBrace = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.20, 0.16), darkSteelMat);
    crossBrace.position.set(0, 0.16, -(frontExtentZ + 0.04));
    weaponMount.add(crossBrace);

    weaponPivot.position.set(0, pivotY, pivotZ); weaponMount.add(weaponPivot);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 1.00, 20), brightSteelMat);
    drum.rotation.z = Math.PI / 2; drum.castShadow = true; weaponPivot.add(drum);
    const ribs = toothGeom === 'singleTooth' ? 1 : toothGeom === 'sawToothed' ? 10 : 4;
    for (let i = 0; i < ribs; i++) {
      const a = (i / ribs) * Math.PI * 2;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(1.02, toothGeom === 'singleTooth' ? 0.16 : 0.10, 0.13), weaponGlowMat);
      rib.position.set(0, Math.cos(a) * 0.34, Math.sin(a) * 0.34);
      rib.rotation.x = a; weaponPivot.add(rib);
      toothMeshes.push(rib);
    }
    weaponTipLocalPos.set(0, pivotY, pivotZ - sweepRadius);
    weaponCollider = {
      kind: 'drumSpinner',
      pivotLocal: new THREE.Vector3(0, pivotY, pivotZ),
      sweepRadius,
      halfX: 0.68,
      halfY: 0.38,
      halfZ: sweepRadius,
      frontReachZ: Math.abs(pivotZ) + sweepRadius,
    };
  } else {
    weaponSpinAxis = 'flipper';
    flipperArm = new THREE.Group();
    flipperArm.position.set(0, 0.16, -0.22); weaponMount.add(flipperArm);
    const spatula = new THREE.Mesh(createWedgeGeometry(1.36, 0.28, 1.38), brightSteelMat);
    spatula.position.set(0, -0.26, -0.68); spatula.castShadow = true; flipperArm.add(spatula);
    const accentLip = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.08, 0.2), weaponGlowMat);
    accentLip.position.set(0, -0.22, -1.32); flipperArm.add(accentLip);
    for (const sx of [-0.36, 0.36]) {
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.45, 10), darkSteelMat);
      cyl.position.set(sx, 0.0, -0.82); cyl.rotation.x = 0.55; weaponMount.add(cyl);
    }
    weaponTipLocalPos.set(0, 0.05, -1.55);
  }

  // ─── 4. SECONDARY / UTILITY + AFTERBURNER CONES ────────────────────────────
  let flameNozzleLocalPos = new THREE.Vector3(0, 0.65, -0.85);
  const thrusterLocalPositions = [];
  const makeCone = (x, y, z, scale = 1.0) => {
    const mat = makeAfterburnerMaterial();
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.16 * scale, 1.15 * scale, 10, 1, true), mat);
    cone.rotation.x = Math.PI / 2;
    cone.position.set(x, y, z + 0.55 * scale);
    cone.visible = false;
    root.add(cone);
    afterburnerCones.push({ mesh: cone, mat });
  };

  if (config.utility === 'flameNozzle') {
    const turret = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 0.52), darkSteelMat);
    turret.position.set(0, 0.54, 0.05); turret.castShadow = true; root.add(turret);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 0.95, 12), new THREE.MeshStandardMaterial({ color: '#b88a44', metalness: 0.9, roughness: 0.3 }));
    barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.58, -0.58); barrel.castShadow = true; root.add(barrel);
    const pilot = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 10), new THREE.MeshBasicMaterial({ color: '#4cb8ff' }));
    pilot.position.set(0, 0.58, -1.08); root.add(pilot);
    for (const sx of [-0.36, 0.36]) {
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.68, 12), accentMat);
      tank.rotation.x = Math.PI / 2; tank.position.set(sx, 0.54, 0.52); root.add(tank);
    }
    flameNozzleLocalPos.set(0, 0.58, -1.14);
  } else if (config.utility === 'spikedRam') {
    for (const sx of [-0.42, 0.42]) {
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.42, 12), darkSteelMat);
      nozzle.rotation.x = Math.PI / 2; nozzle.position.set(sx, 0.26, 1.12); root.add(nozzle);
      const glowCone = new THREE.Mesh(new THREE.CircleGeometry(0.12, 12), new THREE.MeshStandardMaterial({ color: '#141a24', emissive: '#1a4266', emissiveIntensity: 0.35, roughness: 0.6, metalness: 0.7 }));
      glowCone.position.set(sx, 0.26, 1.34); root.add(glowCone);
      thrusterLocalPositions.push(new THREE.Vector3(sx, 0.26, 1.36));
      makeCone(sx, 0.26, 1.35, 1.1);
      if (config.weapon !== 'flipper') {
        const ramSpike = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.24, 6), brightSteelMat);
        ramSpike.rotation.x = -Math.PI / 2;
        ramSpike.position.set(Math.sign(sx) * 0.76, 0.10, -(frontExtentZ - 0.06));
        ramSpike.castShadow = true; root.add(ramSpike);
      } else {
        const ramSpike = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.62, 6), brightSteelMat);
        ramSpike.rotation.x = -Math.PI / 2; ramSpike.position.set(sx * 1.4, 0.16, -1.24); ramSpike.castShadow = true; root.add(ramSpike);
      }
    }
  } else {
    const rearWedge = new THREE.Mesh(createWedgeGeometry(1.58 * sideScale, 0.54, 0.72 * rearScale), armorMat);
    rearWedge.rotation.y = Math.PI; rearWedge.position.set(0, -0.18, 1.18); rearWedge.castShadow = true;
    markDentable(rearWedge);
    root.add(rearWedge);
    for (const sx of [-0.36, 0.36]) {
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 0.32, 10), darkSteelMat);
      nozzle.rotation.x = Math.PI / 2; nozzle.position.set(sx, 0.34, 1.05); root.add(nozzle);
      thrusterLocalPositions.push(new THREE.Vector3(sx, 0.34, 1.24));
      makeCone(sx, 0.34, 1.24, 0.85);
    }
  }

  // ─── World-Space Weapon Spin-Up Ring beneath bot ───────────────────────────
  const spinRingMat = makeSpinRingMaterial(idColor);
  const spinRingMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 3.0), spinRingMat);
  spinRingMesh.rotation.x = -Math.PI / 2;
  spinRingMesh.position.y = -bodyHalfY + 0.04;
  spinRingMesh.visible = false;
  root.add(spinRingMesh);

  // ─── Garage Center-of-Mass 3D Visualizer Sphere ────────────────────────────
  const comMarker = new THREE.Group();
  const comSphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 16, 16),
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#4dff88'), depthTest: false, transparent: true, opacity: 0.9 }),
  );
  const comRing = new THREE.Mesh(
    new THREE.RingGeometry(0.24, 0.28, 24),
    new THREE.MeshBasicMaterial({ color: '#8aff36', side: THREE.DoubleSide, depthTest: false, transparent: true, opacity: 0.85 }),
  );
  comRing.rotation.x = Math.PI / 2;
  comMarker.add(comSphere, comRing);
  comMarker.position.set(stats.com.x, stats.com.y + 0.22, stats.com.z);
  comMarker.visible = showCom;
  comMarker.renderOrder = 30;
  root.add(comMarker);

  const weaponReach = weaponCollider ? weaponCollider.frontReachZ : 1.65;
  const weaponRadius = weaponCollider ? weaponCollider.sweepRadius : 0.68;

  return {
    root,
    weaponPivot,
    weaponSpinAxis,
    weaponGlowMat,
    weaponTipLocalPos,
    weaponReach,
    weaponRadius,
    weaponCollider,
    flipperArm,
    srimechArm,
    wheelMeshes,
    leftTires,
    rightTires,
    treadMeshes,
    toothMeshes,
    dentableMeshes,
    afterburnerCones,
    flameNozzleLocalPos,
    thrusterLocalPositions,
    ledMaterials: [ledMat],
    spinRingMesh,
    spinRingMat,
    comMarker,
    damageEmitterPos: new THREE.Vector3(0, 0.52, 0),
    colliderSpec: { halfX: bodyWidth * 0.52, halfY: bodyHalfY, halfZ: bodyLength * 0.56 },
    setHealthColor(hpPct, palette = 'standard') {
      const col = new THREE.Color();
      if (palette === 'protanopia' || palette === 'deuteranopia') {
        if (hpPct > 0.55) col.set('#28d7ff');
        else if (hpPct > 0.28) col.set('#ffd43b');
        else col.set('#ff6b00');
      } else {
        if (hpPct > 0.55) col.set('#38ff7a');
        else if (hpPct > 0.28) col.set('#ffc926');
        else col.set('#ff2b3b');
      }
      ledMat.color.copy(col);
      ledMat.emissive.copy(col);
    },
    setAfterburner(active, time) {
      for (const c of afterburnerCones) {
        c.mesh.visible = active;
        if (active) {
          c.mat.uniforms.uTime.value = time;
          c.mat.uniforms.uIntensity.value = 1.05;
        }
      }
    },
    shredTires(side) {
      const list = side === 'left' ? leftTires : rightTires;
      for (const m of list) m.visible = false;
    },
    shearTooth() {
      if (toothMeshes.length > 0) {
        const last = toothMeshes.pop();
        last.visible = false;
        return true;
      }
      return false;
    },
    applyHullDent(worldPoint, strength = 0.14) {
      const local = root.worldToLocal(worldPoint.clone());
      for (const mesh of dentableMeshes) {
        const pos = mesh.geometry.attributes.position;
        const arr = pos.array;
        let touched = false;
        for (let i = 0; i < arr.length; i += 3) {
          const dx = arr[i] + mesh.position.x - local.x;
          const dy = arr[i + 1] + mesh.position.y - local.y;
          const dz = arr[i + 2] + mesh.position.z - local.z;
          const d = Math.hypot(dx, dy, dz);
          if (d < 0.72) {
            const amt = (1 - d / 0.72) * strength;
            const nLen = Math.hypot(arr[i], arr[i + 1], arr[i + 2]) || 1;
            arr[i] -= (arr[i] / nLen) * amt;
            arr[i + 1] -= (arr[i + 1] / nLen) * amt * 0.4;
            arr[i + 2] -= (arr[i + 2] / nLen) * amt;
            touched = true;
          }
        }
        if (touched) {
          pos.needsUpdate = true;
          mesh.geometry.computeVertexNormals();
        }
      }
    },
    setWireframe(enabled) {
      for (const m of materials) m.wireframe = enabled;
    },
    dispose() {
      root.traverse((obj) => {
        if (obj.isMesh) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material?.dispose();
        }
      });
    },
  };
}
