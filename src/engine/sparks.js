import * as THREE from 'three';

const MAX_SPARKS = 2600;
const MAX_SHOCKWAVES = 8;
const MAX_DUST_RINGS = 8;
const MAX_FLASH_LIGHTS = 4;
const MAX_ARCS = 14;
const ARC_SEGMENTS = 10;

// 0 = steel, 1 = titanium, 2 = magnesium, 3 = aluminum
const MAT_MAP = { steel: 0, titanium: 1, magnesium: 2, aluminum: 3 };

function createSparkNeedleGeometry() {
  const positions = new Float32Array([
    0, 0, 0.5,
    0.008, 0, 0.05,
    0, 0.008, 0.05,
    -0.008, 0, 0.05,
    0, -0.008, 0.05,
    0, 0, -0.5,
  ]);
  const indices = [
    0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1,
    5, 2, 1, 5, 3, 2, 5, 4, 3, 5, 1, 4,
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export class SparkEngine {
  constructor(scene) {
    this.scene = scene;
    this.totalSparksSpawned = 0;
    this.activeCount = 0;
    this.lowStimulus = false;

    this.active = new Uint8Array(MAX_SPARKS);
    this.matType = new Uint8Array(MAX_SPARKS);
    this.px = new Float32Array(MAX_SPARKS);
    this.py = new Float32Array(MAX_SPARKS);
    this.pz = new Float32Array(MAX_SPARKS);
    this.vx = new Float32Array(MAX_SPARKS);
    this.vy = new Float32Array(MAX_SPARKS);
    this.vz = new Float32Array(MAX_SPARKS);
    this.life = new Float32Array(MAX_SPARKS);
    this.maxLife = new Float32Array(MAX_SPARKS);
    this.drag = new Float32Array(MAX_SPARKS);
    this.bounce = new Float32Array(MAX_SPARKS);
    this.thickness = new Float32Array(MAX_SPARKS);
    this.stretchMul = new Float32Array(MAX_SPARKS);
    this.heatBoost = new Float32Array(MAX_SPARKS);
    this.cursor = 0;

    this.colorData = new Float32Array(MAX_SPARKS * 3);
    this.alphaData = new Float32Array(MAX_SPARKS);

    const geometry = createSparkNeedleGeometry();
    this.colorAttr = new THREE.InstancedBufferAttribute(this.colorData, 3).setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr = new THREE.InstancedBufferAttribute(this.alphaData, 1).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aColor', this.colorAttr);
    geometry.setAttribute('aAlpha', this.alphaAttr);

    const material = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aAlpha;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vPosZ;
        void main() {
          vColor = aColor;
          vAlpha = aAlpha;
          vPosZ = position.z;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vAlpha;
        varying float vPosZ;
        void main() {
          if (vAlpha <= 0.005) discard;
          float distFromHead = clamp(0.5 - vPosZ, 0.0, 1.0);
          float tailFade = pow(1.0 - distFromHead, 0.72);
          float core = pow(max(0.0, 1.0 - abs(vPosZ * 2.0)), 1.65);
          vec3 col = vColor * tailFade + vec3(0.45, 0.38, 0.22) * core * vAlpha;
          gl_FragColor = vec4(col * vAlpha, 1.0);
        }
      `,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      toneMapped: false,
      side: THREE.DoubleSide,
    });

    this.mesh = new THREE.InstancedMesh(geometry, material, MAX_SPARKS);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;

    this._zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MAX_SPARKS; i++) this.mesh.setMatrixAt(i, this._zeroMatrix);
    this.mesh.instanceMatrix.needsUpdate = true;
    scene.add(this.mesh);

    // Pooled impact strobe point lights
    this.flashLights = [];
    for (let i = 0; i < MAX_FLASH_LIGHTS; i++) {
      const light = new THREE.PointLight('#ffca78', 0, 9.5, 2.0);
      light.position.set(0, -10, 0);
      scene.add(light);
      this.flashLights.push({ light, timer: 0, duration: 0.12, peak: 7 });
    }
    this._flashCursor = 0;

    // Pooled additive shockwave rings (thin crisp pulse)
    this.shockwaves = [];
    const ringGeo = new THREE.RingGeometry(0.48, 0.56, 36);
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_SHOCKWAVES; i++) {
      const ringMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(1.2, 0.58, 0.16),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.visible = false;
      ring.renderOrder = 19;
      scene.add(ring);
      this.shockwaves.push({ mesh: ring, mat: ringMat, timer: 0, duration: 0.20, maxScale: 2.4 });
    }
    this._ringCursor = 0;

    // Pooled expanding feathered metallic floor dust rings
    this.dustRings = [];
    const dustGeo = new THREE.PlaneGeometry(2.4, 2.4);
    dustGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_DUST_RINGS; i++) {
      const dustMat = new THREE.ShaderMaterial({
        uniforms: { uOpacity: { value: 0 } },
        vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform float uOpacity;
          varying vec2 vUv;
          void main() {
            float r = length(vUv - 0.5) * 2.0;
            float ring = exp(-pow((r - 0.68) / 0.18, 2.0));
            float a = ring * uOpacity * smoothstep(1.0, 0.85, r);
            if (a < 0.005) discard;
            gl_FragColor = vec4(0.18, 0.19, 0.21, a);
          }
        `,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(dustGeo, dustMat);
      mesh.visible = false;
      mesh.renderOrder = 12;
      scene.add(mesh);
      this.dustRings.push({ mesh, mat: dustMat, timer: 0, duration: 0.45, maxScale: 3.0 });
    }
    this._dustCursor = 0;

    // Pooled jagged cyan-white Arc-Welding Electrical Flashes
    this.arcs = [];
    for (let i = 0; i < MAX_ARCS; i++) {
      const arr = new Float32Array(ARC_SEGMENTS * 2 * 3);
      const arcGeo = new THREE.BufferGeometry();
      arcGeo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      const arcMat = new THREE.LineBasicMaterial({
        color: new THREE.Color(0.8, 1.8, 2.6),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const line = new THREE.LineSegments(arcGeo, arcMat);
      line.visible = false;
      line.frustumCulled = false;
      line.renderOrder = 22;
      scene.add(line);
      this.arcs.push({ line, arr, attr: arcGeo.attributes.position, mat: arcMat, timer: 0, duration: 0.14 });
    }
    this._arcCursor = 0;

    this._dummyPos = new THREE.Vector3();
    this._dummyQuat = new THREE.Quaternion();
    this._dummyScale = new THREE.Vector3();
    this._dummyDir = new THREE.Vector3();
    this._dummyMat = new THREE.Matrix4();
    this._zAxis = new THREE.Vector3(0, 0, 1);
  }

  _spawnOne(x, y, z, vx, vy, vz, maxLife, drag, bounce, thickness, stretchMul, matId) {
    const idx = this.cursor;
    this.cursor = (this.cursor + 1) % MAX_SPARKS;
    this.active[idx] = 1;
    this.matType[idx] = matId;
    this.px[idx] = x;
    this.py[idx] = y;
    this.pz[idx] = z;
    this.vx[idx] = vx;
    this.vy[idx] = vy;
    this.vz[idx] = vz;
    this.life[idx] = 0;
    this.maxLife[idx] = maxLife;
    this.drag[idx] = drag;
    this.bounce[idx] = bounce;
    this.thickness[idx] = thickness;
    this.stretchMul[idx] = stretchMul;
    this.heatBoost[idx] = 0;
    this.totalSparksSpawned++;
  }

  triggerFlash(pos, intensity = 7, colorHex = '#ffca78', duration = 0.12) {
    const slot = this.flashLights[this._flashCursor];
    this._flashCursor = (this._flashCursor + 1) % MAX_FLASH_LIGHTS;
    const eff = this.lowStimulus ? intensity * 0.22 : intensity;
    slot.light.position.set(pos.x, Math.max(0.35, pos.y), pos.z);
    slot.light.color.set(colorHex);
    slot.peak = eff;
    slot.duration = duration;
    slot.timer = duration;
    slot.light.intensity = eff;
  }

  triggerShockwave(pos, maxScale = 2.4, colorRgb = [1.2, 0.58, 0.16], duration = 0.20) {
    const slot = this.shockwaves[this._ringCursor];
    this._ringCursor = (this._ringCursor + 1) % MAX_SHOCKWAVES;
    slot.mesh.position.set(pos.x, Math.max(0.08, pos.y * 0.45), pos.z);
    slot.mesh.scale.set(0.3, 1, 0.3);
    slot.mesh.visible = true;
    slot.mat.color.setRGB(colorRgb[0], colorRgb[1], colorRgb[2]);
    slot.mat.opacity = 0.42;
    slot.maxScale = Math.min(2.6, maxScale);
    slot.duration = duration;
    slot.timer = duration;
  }

  emitShockwaveDust(pos, maxScale = 3.0) {
    const slot = this.dustRings[this._dustCursor];
    this._dustCursor = (this._dustCursor + 1) % MAX_DUST_RINGS;
    slot.mesh.position.set(pos.x, 0.04, pos.z);
    slot.mesh.scale.set(0.35, 1, 0.35);
    slot.mesh.visible = true;
    slot.mat.uniforms.uOpacity.value = 0.24;
    slot.maxScale = Math.min(3.2, maxScale);
    slot.duration = 0.45;
    slot.timer = 0.45;
  }

  emitElectricArc(pos, count = 2, radius = 1.3) {
    for (let a = 0; a < count; a++) {
      const slot = this.arcs[this._arcCursor];
      this._arcCursor = (this._arcCursor + 1) % MAX_ARCS;
      const arr = slot.arr;
      let cx = pos.x + (Math.random() - 0.5) * 0.35;
      let cy = Math.max(0.25, pos.y + (Math.random() - 0.5) * 0.3);
      let cz = pos.z + (Math.random() - 0.5) * 0.35;
      const dirX = (Math.random() - 0.5) * 2;
      const dirY = (Math.random() - 0.25) * 1.4;
      const dirZ = (Math.random() - 0.5) * 2;
      const dLen = Math.hypot(dirX, dirY, dirZ) || 1;
      for (let s = 0; s < ARC_SEGMENTS; s++) {
        const s6 = s * 6;
        arr[s6] = cx;
        arr[s6 + 1] = cy;
        arr[s6 + 2] = cz;
        const step = radius / ARC_SEGMENTS;
        cx += (dirX / dLen) * step + (Math.random() - 0.5) * 0.34;
        cy = Math.max(0.08, cy + (dirY / dLen) * step + (Math.random() - 0.5) * 0.28);
        cz += (dirZ / dLen) * step + (Math.random() - 0.5) * 0.34;
        arr[s6 + 3] = cx;
        arr[s6 + 4] = cy;
        arr[s6 + 5] = cz;
      }
      slot.attr.needsUpdate = true;
      slot.line.visible = true;
      slot.mat.opacity = 1.0;
      slot.duration = 0.09 + Math.random() * 0.08;
      slot.timer = slot.duration;
    }
    this.triggerFlash(pos, 7, '#70ecff', 0.09);
  }

  emitImpactBurst(pos, normal = { x: 0, y: 1, z: 0 }, intensity = 1.0, count = 120, tangentVel = null, material = 'steel') {
    const clampedCount = Math.min(180, count);
    const matId = MAT_MAP[material] ?? 0;
    const nx = normal.x;
    const ny = normal.y;
    const nz = normal.z;
    const speedScale = 0.75 + intensity * 0.55;

    for (let i = 0; i < clampedCount; i++) {
      const isHeavySlag = i % 10 >= 7;
      const spread = isHeavySlag ? 0.95 : 1.35;
      let dx = nx * (0.45 + Math.random() * 0.75) + (Math.random() - 0.5) * 2.0 * spread;
      let dy = Math.abs(ny) * 0.35 + (Math.random() * 0.95 + 0.15);
      let dz = nz * (0.45 + Math.random() * 0.75) + (Math.random() - 0.5) * 2.0 * spread;
      if (tangentVel && Math.random() < 0.55) {
        dx += tangentVel.x * (0.5 + Math.random() * 0.8);
        dy += tangentVel.y * (0.3 + Math.random() * 0.6);
        dz += tangentVel.z * (0.5 + Math.random() * 0.8);
      }
      const len = Math.hypot(dx, dy, dz) || 1;
      const spd = (isHeavySlag ? 4.5 + Math.random() * 11.0 : 9.0 + Math.random() * 21.0) * speedScale;
      // Blend occasional bright titanium/magnesium core sparks into steel clashes for hyper-richness
      const useMat = i % 8 === 0 && matId === 0 ? 1 : matId;
      this._spawnOne(
        pos.x + (Math.random() - 0.5) * 0.25,
        Math.max(0.08, pos.y + (Math.random() - 0.5) * 0.22),
        pos.z + (Math.random() - 0.5) * 0.25,
        (dx / len) * spd,
        (dy / len) * spd,
        (dz / len) * spd,
        isHeavySlag ? 0.55 + Math.random() * 0.62 : 0.22 + Math.random() * 0.52,
        isHeavySlag ? 0.65 + Math.random() * 0.55 : 1.45 + Math.random() * 1.1,
        isHeavySlag ? 0.52 + Math.random() * 0.18 : 0.42 + Math.random() * 0.24,
        isHeavySlag ? 0.85 + Math.random() * 0.35 : 0.45 + Math.random() * 0.35,
        isHeavySlag ? 0.82 : 1.15 + Math.random() * 0.5,
        useMat,
      );
    }

    const flashColor = matId === 1 ? '#cceeff' : matId === 2 ? '#ffffff' : matId === 3 ? '#ff9966' : intensity > 1.25 ? '#fff0d0' : '#ffb862';
    this.triggerFlash(pos, Math.min(9, 3.5 + intensity * 4.0), flashColor, intensity > 1.25 ? 0.14 : 0.095);

    if (intensity >= 1.1) {
      this.triggerShockwave(
        pos,
        Math.min(2.4, 1.4 + intensity * 0.6),
        matId === 1 ? [0.9, 1.3, 1.9] : [1.1, 0.55, 0.15],
        0.20,
      );
      this.emitShockwaveDust(pos, 2.2 + intensity * 0.7);
    }
    return clampedCount;
  }

  emitGrindStream(pos, dir, count = 10, spread = 0.75, material = 'steel') {
    const matId = MAT_MAP[material] ?? 0;
    for (let i = 0; i < count; i++) {
      const dx = dir.x + (Math.random() - 0.5) * spread;
      const dy = dir.y + Math.random() * 0.55 + 0.08;
      const dz = dir.z + (Math.random() - 0.5) * spread;
      const len = Math.hypot(dx, dy, dz) || 1;
      const spd = 7.0 + Math.random() * 14.5;
      this._spawnOne(
        pos.x + (Math.random() - 0.5) * 0.14,
        Math.max(0.06, pos.y + (Math.random() - 0.5) * 0.14),
        pos.z + (Math.random() - 0.5) * 0.14,
        (dx / len) * spd,
        (dy / len) * spd,
        (dz / len) * spd,
        0.24 + Math.random() * 0.45,
        1.15 + Math.random() * 0.9,
        0.46 + Math.random() * 0.22,
        0.45 + Math.random() * 0.32,
        1.05 + Math.random() * 0.45,
        matId,
      );
    }
    return count;
  }

  emitExplosion(pos, count = 150) {
    this.emitImpactBurst(pos, { x: 0, y: 1, z: 0 }, 1.35, count, null, 'magnesium');
    this.emitElectricArc(pos, 3, 1.8);
    this.emitShockwaveDust(pos, 3.0);
    this.triggerShockwave(pos, 2.6, [1.3, 0.65, 0.2], 0.38);
    this.triggerFlash(pos, 10, '#ffae52', 0.28);
    return count;
  }

  reset() {
    this.active.fill(0);
    this.activeCount = 0;
    this.totalSparksSpawned = 0;
    for (let i = 0; i < MAX_SPARKS; i++) {
      this.mesh.setMatrixAt(i, this._zeroMatrix);
      this.alphaData[i] = 0;
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.alphaAttr.needsUpdate = true;
    for (const fl of this.flashLights) { fl.timer = 0; fl.light.intensity = 0; }
    for (const sw of this.shockwaves) { sw.timer = 0; sw.mesh.visible = false; }
    for (const dr of this.dustRings) { dr.timer = 0; dr.mesh.visible = false; }
    for (const ar of this.arcs) { ar.timer = 0; ar.line.visible = false; }
  }

  update(dt, arenaHalfSize = 10.9, vortices = null) {
    const gravity = -20.0;
    const dummyPos = this._dummyPos;
    const dummyDir = this._dummyDir;
    const dummyQuat = this._dummyQuat;
    const dummyScale = this._dummyScale;
    const dummyMat = this._dummyMat;
    const zAxis = this._zAxis;
    const vCount = vortices ? vortices.length : 0;

    let anyMatrixUpdate = false;
    let live = 0;

    for (let i = 0; i < MAX_SPARKS; i++) {
      if (!this.active[i]) continue;
      anyMatrixUpdate = true;

      const l = this.life[i] + dt;
      const ml = this.maxLife[i];
      if (l >= ml) {
        this.active[i] = 0;
        this.alphaData[i] = 0;
        this.mesh.setMatrixAt(i, this._zeroMatrix);
        continue;
      }
      live++;
      this.life[i] = l;

      let vx = this.vx[i];
      let vy = this.vy[i];
      let vz = this.vz[i];
      let px = this.px[i];
      let py = this.py[i];
      let pz = this.pz[i];

      // Swirling air vortex eddies around high-RPM spinning weapons & killsaws
      for (let v = 0; v < vCount; v++) {
        const vor = vortices[v];
        const dx = px - vor.x;
        const dz = pz - vor.z;
        const dSq = dx * dx + dz * dz;
        const rad = vor.radius;
        if (dSq < rad * rad && dSq > 0.04 && py < 2.2) {
          const d = Math.sqrt(dSq);
          const falloff = (1 - d / rad) * vor.strength * dt;
          vx += (-dz / d) * falloff;
          vz += (dx / d) * falloff;
          vy += falloff * 0.35;
        }
      }

      const damping = Math.exp(-this.drag[i] * dt);
      vx *= damping;
      vz *= damping;
      vy = vy * damping + gravity * dt;

      px += vx * dt;
      py += vy * dt;
      pz += vz * dt;

      let boost = Math.max(0, this.heatBoost[i] - dt * 5.0);

      if (py <= 0.035 && vy < 0) {
        py = 0.035;
        const speedImpact = Math.abs(vy);
        vy = speedImpact * this.bounce[i];
        vx = vx * 0.84 + (Math.random() - 0.5) * 2.8;
        vz = vz * 0.84 + (Math.random() - 0.5) * 2.8;
        if (speedImpact > 2.2) boost = Math.min(1.0, speedImpact * 0.12);
      }

      if (px > arenaHalfSize) { px = arenaHalfSize; vx = -Math.abs(vx) * 0.58; boost = 0.7; }
      else if (px < -arenaHalfSize) { px = -arenaHalfSize; vx = Math.abs(vx) * 0.58; boost = 0.7; }
      if (pz > arenaHalfSize) { pz = arenaHalfSize; vz = -Math.abs(vz) * 0.58; boost = 0.7; }
      else if (pz < -arenaHalfSize) { pz = -arenaHalfSize; vz = Math.abs(vz) * 0.58; boost = 0.7; }

      this.px[i] = px; this.py[i] = py; this.pz[i] = pz;
      this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
      this.heatBoost[i] = boost;

      const speed = Math.hypot(vx, vy, vz);
      const t = l / ml;
      dummyPos.set(px, py, pz);
      if (speed > 0.05) {
        dummyDir.set(vx / speed, vy / speed, vz / speed);
        dummyQuat.setFromUnitVectors(zAxis, dummyDir);
      } else {
        dummyQuat.identity();
      }
      const length = Math.max(0.06, Math.min(1.15, speed * 0.042 * this.stretchMul[i]));
      const width = this.thickness[i] * (1.0 - t * 0.55);
      dummyScale.set(width, width, length);
      dummyMat.compose(dummyPos, dummyQuat, dummyScale);
      this.mesh.setMatrixAt(i, dummyMat);

      // Material-Specific Spark Blackbody Ramps (clamped HDR so overlaps stay crisp)
      const effT = Math.max(0, t - boost * 0.25);
      const mt = this.matType[i];
      let r, g, b;
      if (mt === 1) {
        // Titanium: crisp electric white-blue -> cool silver-cyan
        if (effT < 0.35) { const k = effT / 0.35; r = 1.9 - k * 0.8; g = 2.2 - k * 0.5; b = 2.5 - k * 0.25; }
        else { const k = (effT - 0.35) / 0.65; r = 1.1 * (1 - k); g = 1.7 * (1 - k); b = 2.25 * (1 - k * 0.85); }
      } else if (mt === 2) {
        // Magnesium: crisp white flare -> warm pearl
        const k = effT;
        r = 2.4 * (1 - k * 0.55);
        g = 2.25 * (1 - k * 0.65);
        b = 1.95 * (1 - k * 0.82);
      } else if (mt === 3) {
        // Aluminum: glowing reddish embers
        const k = effT;
        r = 1.55 * (1 - k * 0.72);
        g = 0.48 * (1 - k * 0.9);
        b = 0.08 * (1 - k);
      } else {
        // Hardened Steel: classic molten white-hot -> gold-orange -> dark crimson
        if (effT < 0.18) { const k = effT / 0.18; r = 2.2 - k * 0.35; g = 1.85 - k * 0.9; b = 1.25 - k * 1.07; }
        else if (effT < 0.50) { const k = (effT - 0.18) / 0.32; r = 1.85 - k * 0.7; b = 0.18 - k * 0.15; g = 0.95 - k * 0.65; }
        else if (effT < 0.82) { const k = (effT - 0.50) / 0.32; r = 1.15 - k * 0.7; g = 0.30 - k * 0.25; b = 0.03 - k * 0.025; }
        else { const k = (effT - 0.82) / 0.18; r = 0.45 * (1 - k); g = 0.05 * (1 - k); b = 0.005 * (1 - k); }
      }

      const cIdx = i * 3;
      this.colorData[cIdx] = r;
      this.colorData[cIdx + 1] = g;
      this.colorData[cIdx + 2] = b;
      this.alphaData[i] = t > 0.72 ? (1.0 - t) / 0.28 : 1.0;
    }

    this.activeCount = live;
    if (anyMatrixUpdate) {
      this.mesh.instanceMatrix.needsUpdate = true;
      this.colorAttr.needsUpdate = true;
      this.alphaAttr.needsUpdate = true;
    }

    for (const fl of this.flashLights) {
      if (fl.timer > 0) {
        fl.timer = Math.max(0, fl.timer - dt);
        const k = fl.timer / fl.duration;
        fl.light.intensity = fl.peak * k * k;
      } else if (fl.light.intensity !== 0) fl.light.intensity = 0;
    }

    for (const sw of this.shockwaves) {
      if (sw.timer > 0) {
        sw.timer = Math.max(0, sw.timer - dt);
        const p = 1.0 - sw.timer / sw.duration;
        sw.mesh.scale.set(0.25 + p * sw.maxScale, 1, 0.25 + p * sw.maxScale);
        sw.mat.opacity = (1 - p) * (1 - p) * 0.42;
        if (sw.timer === 0) sw.mesh.visible = false;
      }
    }

    for (const dr of this.dustRings) {
      if (dr.timer > 0) {
        dr.timer = Math.max(0, dr.timer - dt);
        const p = 1.0 - dr.timer / dr.duration;
        dr.mesh.scale.set(0.35 + p * dr.maxScale, 1, 0.35 + p * dr.maxScale);
        dr.mat.uniforms.uOpacity.value = Math.sin((1 - p) * Math.PI * 0.5) * 0.24;
        if (dr.timer === 0) dr.mesh.visible = false;
      }
    }

    for (const ar of this.arcs) {
      if (ar.timer > 0) {
        ar.timer = Math.max(0, ar.timer - dt);
        ar.mat.opacity = ar.timer / ar.duration;
        if (ar.timer === 0) ar.line.visible = false;
      }
    }
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.shockwaves.forEach((sw) => sw.mat.dispose());
    this.shockwaves[0]?.mesh.geometry.dispose();
    this.dustRings.forEach((dr) => dr.mat.dispose());
    this.dustRings[0]?.mesh.geometry.dispose();
    this.arcs.forEach((ar) => { ar.line.geometry.dispose(); ar.mat.dispose(); });
  }
}
