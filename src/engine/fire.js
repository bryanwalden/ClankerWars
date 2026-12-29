import * as THREE from 'three';
import { createFireParticleTexture, createSmokeParticleTexture } from './textures.js';

const MAX_FLAMES = 1400;
const MAX_SMOKE = 360;
const MAX_OIL_FIRES = 8;
const MAX_REFLECTIONS = 8;

export class FireEngine {
  constructor(scene) {
    this.scene = scene;
    this.elapsed = 0;
    this.activeFlameCount = 0;

    // ─── Layer 1: Additive Volumetric Flame Billboards ─────────────────────────
    this.fActive = new Uint8Array(MAX_FLAMES);
    this.fPos = new Float32Array(MAX_FLAMES * 3);
    this.fVel = new Float32Array(MAX_FLAMES * 3);
    this.fLife = new Float32Array(MAX_FLAMES);
    this.fMaxLife = new Float32Array(MAX_FLAMES);
    this.fSizeStart = new Float32Array(MAX_FLAMES);
    this.fSizeEnd = new Float32Array(MAX_FLAMES);
    this.fRot = new Float32Array(MAX_FLAMES);
    this.fRotSpeed = new Float32Array(MAX_FLAMES);
    this.fSeed = new Float32Array(MAX_FLAMES);
    this.fTemp = new Float32Array(MAX_FLAMES);
    this.fBuoy = new Float32Array(MAX_FLAMES);
    this.fDrag = new Float32Array(MAX_FLAMES);
    this.fCursor = 0;

    const flameBaseGeo = new THREE.PlaneGeometry(1, 1);
    const flameGeo = new THREE.InstancedBufferGeometry();
    flameGeo.index = flameBaseGeo.index;
    flameGeo.attributes.position = flameBaseGeo.attributes.position;
    flameGeo.attributes.uv = flameBaseGeo.attributes.uv;
    flameGeo.instanceCount = MAX_FLAMES;

    this.fPosAttr = new THREE.InstancedBufferAttribute(this.fPos, 3).setUsage(THREE.DynamicDrawUsage);
    this.fLifeNorm = new Float32Array(MAX_FLAMES);
    this.fLifeAttr = new THREE.InstancedBufferAttribute(this.fLifeNorm, 1).setUsage(THREE.DynamicDrawUsage);
    this.fScaleArr = new Float32Array(MAX_FLAMES);
    this.fScaleAttr = new THREE.InstancedBufferAttribute(this.fScaleArr, 1).setUsage(THREE.DynamicDrawUsage);
    this.fRotAttr = new THREE.InstancedBufferAttribute(this.fRot, 1).setUsage(THREE.DynamicDrawUsage);
    this.fSeedAttr = new THREE.InstancedBufferAttribute(this.fSeed, 1).setUsage(THREE.DynamicDrawUsage);
    this.fTempAttr = new THREE.InstancedBufferAttribute(this.fTemp, 1).setUsage(THREE.DynamicDrawUsage);

    flameGeo.setAttribute('aPos', this.fPosAttr);
    flameGeo.setAttribute('aLife', this.fLifeAttr);
    flameGeo.setAttribute('aScale', this.fScaleAttr);
    flameGeo.setAttribute('aRot', this.fRotAttr);
    flameGeo.setAttribute('aSeed', this.fSeedAttr);
    flameGeo.setAttribute('aTemp', this.fTempAttr);

    this.fireUniforms = {
      uTime: { value: 0 },
      uTex: { value: createFireParticleTexture() },
    };

    const flameMat = new THREE.ShaderMaterial({
      uniforms: this.fireUniforms,
      vertexShader: /* glsl */ `
        attribute vec3 aPos;
        attribute float aLife;
        attribute float aScale;
        attribute float aRot;
        attribute float aSeed;
        attribute float aTemp;
        varying vec2 vUv;
        varying float vLife;
        varying float vSeed;
        varying float vTemp;
        void main() {
          vUv = uv; vLife = aLife; vSeed = aSeed; vTemp = aTemp;
          if (aScale <= 0.001) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          float c = cos(aRot); float s = sin(aRot);
          vec2 local = vec2(position.x * c - position.y * s, position.x * s + position.y * c) * aScale;
          vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          gl_Position = projectionMatrix * viewMatrix * vec4(aPos + camRight * local.x + camUp * local.y, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform sampler2D uTex;
        varying vec2 vUv;
        varying float vLife;
        varying float vSeed;
        varying float vTemp;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        void main() {
          vec2 warpUv = vUv;
          float n1 = vnoise(vUv * 4.2 + vec2(vSeed * 13.7, -uTime * 3.8));
          float n2 = vnoise(vUv * 8.1 + vec2(-uTime * 2.5, vSeed * 7.3));
          warpUv += (vec2(n1, n2) - 0.5) * (0.14 + vLife * 0.22);
          vec4 tex = texture2D(uTex, warpUv);
          float radial = max(0.0, 1.0 - length(vUv - 0.5) * 2.15);
          float erosion = smoothstep(vLife * 0.55 - 0.12, vLife * 0.55 + 0.34, tex.a * (0.65 + n1 * 0.55));
          float density = erosion * radial * tex.a;
          if (density < 0.015) discard;
          vec3 col; float alpha;
          if (vTemp > 1.5) {
            if (vLife < 0.35) col = mix(vec3(0.9, 1.55, 2.4), vec3(0.45, 1.1, 2.0), vLife / 0.35);
            else col = mix(vec3(0.45, 1.1, 2.0), vec3(1.2, 0.45, 0.08), (vLife - 0.35) / 0.65);
            alpha = (1.0 - vLife) * 0.85;
          } else {
            if (vLife < 0.13) {
              vec3 nozzle = vTemp < 0.5 ? vec3(0.75, 1.35, 2.35) : vec3(1.85, 1.35, 0.48);
              col = mix(nozzle, vec3(1.75, 1.1, 0.28), vLife / 0.13);
            } else if (vLife < 0.40) col = mix(vec3(1.75, 1.1, 0.28), vec3(1.45, 0.52, 0.06), (vLife - 0.13) / 0.27);
            else if (vLife < 0.74) col = mix(vec3(1.45, 0.52, 0.06), vec3(0.85, 0.16, 0.015), (vLife - 0.40) / 0.34);
            else col = mix(vec3(0.85, 0.16, 0.015), vec3(0.22, 0.03, 0.005), (vLife - 0.74) / 0.26);
            alpha = (0.35 + smoothstep(0.0, 0.07, vLife) * 0.65) * pow(1.0 - vLife, 1.25);
          }
          col += vec3(0.35, 0.24, 0.10) * pow(radial, 2.2) * (1.0 - vLife * 0.75) * 0.45;
          gl_FragColor = vec4(col * density * alpha * 0.40, 1.0);
        }
      `,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      toneMapped: false,
      side: THREE.DoubleSide,
    });

    this.flameMesh = new THREE.Mesh(flameGeo, flameMat);
    this.flameMesh.frustumCulled = false;
    this.flameMesh.renderOrder = 18;
    scene.add(this.flameMesh);

    // ─── Layer 2: Normal-Blended Dark Soot Smoke Plumes ────────────────────────
    this.sActive = new Uint8Array(MAX_SMOKE);
    this.sPos = new Float32Array(MAX_SMOKE * 3);
    this.sVel = new Float32Array(MAX_SMOKE * 3);
    this.sLife = new Float32Array(MAX_SMOKE);
    this.sMaxLife = new Float32Array(MAX_SMOKE);
    this.sSizeStart = new Float32Array(MAX_SMOKE);
    this.sSizeEnd = new Float32Array(MAX_SMOKE);
    this.sRot = new Float32Array(MAX_SMOKE);
    this.sRotSpeed = new Float32Array(MAX_SMOKE);
    this.sScaleArr = new Float32Array(MAX_SMOKE);
    this.sAlphaArr = new Float32Array(MAX_SMOKE);
    this.sCursor = 0;

    const smokeGeo = new THREE.InstancedBufferGeometry();
    smokeGeo.index = flameBaseGeo.index;
    smokeGeo.attributes.position = flameBaseGeo.attributes.position;
    smokeGeo.attributes.uv = flameBaseGeo.attributes.uv;
    smokeGeo.instanceCount = MAX_SMOKE;

    this.sPosAttr = new THREE.InstancedBufferAttribute(this.sPos, 3).setUsage(THREE.DynamicDrawUsage);
    this.sScaleAttr = new THREE.InstancedBufferAttribute(this.sScaleArr, 1).setUsage(THREE.DynamicDrawUsage);
    this.sRotAttr = new THREE.InstancedBufferAttribute(this.sRot, 1).setUsage(THREE.DynamicDrawUsage);
    this.sAlphaAttr = new THREE.InstancedBufferAttribute(this.sAlphaArr, 1).setUsage(THREE.DynamicDrawUsage);
    smokeGeo.setAttribute('aPos', this.sPosAttr);
    smokeGeo.setAttribute('aScale', this.sScaleAttr);
    smokeGeo.setAttribute('aRot', this.sRotAttr);
    smokeGeo.setAttribute('aAlpha', this.sAlphaAttr);

    const smokeMat = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: createSmokeParticleTexture() } },
      vertexShader: /* glsl */ `
        attribute vec3 aPos; attribute float aScale; attribute float aRot; attribute float aAlpha;
        varying vec2 vUv; varying float vAlpha;
        void main() {
          vUv = uv; vAlpha = aAlpha;
          if (aScale <= 0.001) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          float c = cos(aRot); float s = sin(aRot);
          vec2 local = vec2(position.x * c - position.y * s, position.x * s + position.y * c) * aScale;
          vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          gl_Position = projectionMatrix * viewMatrix * vec4(aPos + camRight * local.x + camUp * local.y, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uTex; varying vec2 vUv; varying float vAlpha;
        void main() {
          float a = texture2D(uTex, vUv).a * vAlpha;
          if (a < 0.01) discard;
          gl_FragColor = vec4(0.04, 0.04, 0.048, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.smokeMesh = new THREE.Mesh(smokeGeo, smokeMat);
    this.smokeMesh.frustumCulled = false;
    this.smokeMesh.renderOrder = 16;
    scene.add(this.smokeMesh);

    // ─── Thermal Floor Reflections (distorted orange sheen streaks on steel) ───
    this.reflections = [];
    const reflGeo = new THREE.PlaneGeometry(3.8, 3.8);
    reflGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_REFLECTIONS; i++) {
      const mat = new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uIntensity: { value: 0 }, uColor: { value: new THREE.Color('#ff6e1a') } },
        vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform float uTime; uniform float uIntensity; uniform vec3 uColor; varying vec2 vUv;
          void main() {
            if (uIntensity <= 0.005) discard;
            vec2 d = vUv - 0.5;
            float dist = length(d);
            // Anisotropic diamond-plate streak reflection
            float streak = 0.65 + 0.35 * sin(vUv.x * 46.0 + uTime * 9.0) * cos(vUv.y * 28.0 - uTime * 6.0);
            float falloff = smoothstep(0.5, 0.0, dist);
            gl_FragColor = vec4(uColor * falloff * falloff * streak * uIntensity, 1.0);
          }
        `,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(reflGeo, mat);
      mesh.position.y = 0.017;
      mesh.visible = false;
      mesh.renderOrder = 4;
      scene.add(mesh);
      this.reflections.push({ mesh, mat, timer: 0, duration: 0.25 });
    }
    this._reflCursor = 0;

    // ─── Lingering Oil / Grease Fire Puddles ───────────────────────────────────
    this.oilFires = [];
    const puddleGeo = new THREE.CircleGeometry(1.15, 20);
    puddleGeo.rotateX(-Math.PI / 2);
    const puddleMatBase = new THREE.MeshStandardMaterial({ color: '#0e0b0a', roughness: 0.08, metalness: 0.92, transparent: true, opacity: 0.85 });
    for (let i = 0; i < MAX_OIL_FIRES; i++) {
      const mesh = new THREE.Mesh(puddleGeo, puddleMatBase.clone());
      mesh.position.y = 0.022;
      mesh.visible = false;
      scene.add(mesh);
      this.oilFires.push({ mesh, active: false, x: 0, z: 0, timer: 0, duration: 7.0, radius: 1.15 });
    }
    this._oilCursor = 0;

    // ─── Dynamic Flame-Tip Tracking Point Lights ───────────────────────────────
    this.flameLights = new Map();
    for (const id of ['p1', 'p2', 'garage', 'vent0', 'vent1', 'vent2', 'vent3']) {
      const light = new THREE.PointLight('#ff6a1a', 0, 8.5, 2.0);
      light.position.set(0, -10, 0);
      scene.add(light);
      this.flameLights.set(id, { light, activeThisFrame: false, targetPos: new THREE.Vector3(), power: 1.0, phase: Math.random() * 10 });
    }
    this._emitAccum = new Map();
    this._heatPositions = [];
  }

  _spawnFlame(x, y, z, vx, vy, vz, maxLife, sizeStart, sizeEnd, temp = 1.0, buoy = 2.6, drag = 1.8) {
    const i = this.fCursor;
    this.fCursor = (this.fCursor + 1) % MAX_FLAMES;
    const i3 = i * 3;
    this.fActive[i] = 1;
    this.fPos[i3] = x; this.fPos[i3 + 1] = y; this.fPos[i3 + 2] = z;
    this.fVel[i3] = vx; this.fVel[i3 + 1] = vy; this.fVel[i3 + 2] = vz;
    this.fLife[i] = 0; this.fMaxLife[i] = maxLife;
    this.fSizeStart[i] = sizeStart; this.fSizeEnd[i] = sizeEnd;
    this.fRot[i] = Math.random() * Math.PI * 2;
    this.fRotSpeed[i] = (Math.random() - 0.5) * 4.5;
    this.fSeed[i] = Math.random() * 100;
    this.fTemp[i] = temp; this.fBuoy[i] = buoy; this.fDrag[i] = drag;
    this.fLifeNorm[i] = 0; this.fScaleArr[i] = sizeStart;
  }

  _spawnSmoke(x, y, z, vx, vy, vz, maxLife, sizeStart, sizeEnd) {
    const i = this.sCursor;
    this.sCursor = (this.sCursor + 1) % MAX_SMOKE;
    const i3 = i * 3;
    this.sActive[i] = 1;
    this.sPos[i3] = x; this.sPos[i3 + 1] = y; this.sPos[i3 + 2] = z;
    this.sVel[i3] = vx; this.sVel[i3 + 1] = vy; this.sVel[i3 + 2] = vz;
    this.sLife[i] = 0; this.sMaxLife[i] = maxLife;
    this.sSizeStart[i] = sizeStart; this.sSizeEnd[i] = sizeEnd;
    this.sRot[i] = Math.random() * Math.PI * 2;
    this.sRotSpeed[i] = (Math.random() - 0.5) * 1.4;
    this.sScaleArr[i] = sizeStart; this.sAlphaArr[i] = 0.36;
  }

  _getSteps(key, ratePerSec, dt) {
    const acc = (this._emitAccum.get(key) || 0) + ratePerSec * dt;
    const steps = Math.floor(acc);
    this._emitAccum.set(key, acc - steps);
    return steps;
  }

  stampThermalReflection(pos, intensity = 0.65, colorHex = '#ff6e1a', duration = 0.24) {
    const slot = this.reflections[this._reflCursor];
    this._reflCursor = (this._reflCursor + 1) % MAX_REFLECTIONS;
    slot.mesh.position.set(pos.x, 0.017, pos.z);
    slot.mesh.visible = true;
    slot.mat.uniforms.uColor.value.set(colorHex);
    slot.mat.uniforms.uIntensity.value = intensity;
    slot.duration = duration;
    slot.timer = duration;
  }

  spawnOilFire(x, z, duration = 7.0) {
    const slot = this.oilFires[this._oilCursor];
    this._oilCursor = (this._oilCursor + 1) % MAX_OIL_FIRES;
    slot.active = true;
    slot.x = x; slot.z = z;
    slot.timer = duration; slot.duration = duration;
    slot.mesh.position.set(x, 0.022, z);
    slot.mesh.scale.set(0.85 + Math.random() * 0.45, 1, 0.85 + Math.random() * 0.45);
    slot.mesh.visible = true;
    slot.mesh.material.opacity = 0.88;
  }

  checkOilFireOverlap(x, z) {
    for (const o of this.oilFires) {
      if (!o.active) continue;
      if (Math.hypot(x - o.x, z - o.z) < o.radius + 0.65) return true;
    }
    return false;
  }

  emitFlamethrowerStream(origin, direction, botVelocity, dt, emitterId = 'p1') {
    const count = Math.min(18, Math.max(1, this._getSteps(`fl_${emitterId}`, 210, dt)));
    const bvx = botVelocity ? botVelocity.x * 0.45 : 0;
    const bvy = botVelocity ? botVelocity.y * 0.25 : 0;
    const bvz = botVelocity ? botVelocity.z * 0.45 : 0;

    for (let i = 0; i < count; i++) {
      const spread = 0.14;
      const dx = direction.x + (Math.random() - 0.5) * spread;
      const dy = direction.y + (Math.random() - 0.5) * spread * 0.8 + 0.04;
      const dz = direction.z + (Math.random() - 0.5) * spread;
      const len = Math.hypot(dx, dy, dz) || 1;
      const speed = 10.5 + Math.random() * 4.5;
      const isCoreNozzle = Math.random() < 0.35;
      this._spawnFlame(
        origin.x + (Math.random() - 0.5) * 0.08,
        origin.y + (Math.random() - 0.5) * 0.08,
        origin.z + (Math.random() - 0.5) * 0.08,
        (dx / len) * speed + bvx,
        (dy / len) * speed + bvy,
        (dz / len) * speed + bvz,
        0.34 + Math.random() * 0.24,
        isCoreNozzle ? 0.26 : 0.34,
        isCoreNozzle ? 1.05 : 1.55 + Math.random() * 0.45,
        isCoreNozzle ? 0.0 : 1.0,
        2.8 + Math.random() * 1.4,
        1.9,
      );
    }

    if (Math.random() < dt * 42) {
      const tipDist = 2.6 + Math.random() * 1.4;
      this._spawnSmoke(
        origin.x + direction.x * tipDist + (Math.random() - 0.5) * 0.6,
        Math.max(0.35, origin.y + direction.y * tipDist + 0.2),
        origin.z + direction.z * tipDist + (Math.random() - 0.5) * 0.6,
        direction.x * 1.5 + (Math.random() - 0.5) * 0.9,
        1.9 + Math.random() * 1.4,
        direction.z * 1.5 + (Math.random() - 0.5) * 0.9,
        0.95 + Math.random() * 0.65, 0.65, 1.85 + Math.random() * 0.6,
      );
    }

    const tip = {
      x: origin.x + direction.x * 2.45,
      y: Math.max(0.65, origin.y + direction.y * 2.45 + 0.25),
      z: origin.z + direction.z * 2.45,
    };
    this.stampThermalReflection(tip, 0.24, '#ff6a18', 0.14);

    const slot = this.flameLights.get(emitterId);
    if (slot) {
      slot.activeThisFrame = true;
      slot.targetPos.set(tip.x, tip.y, tip.z);
      slot.power = 1.25;
    }
  }

  emitFlameVentPillar(origin, dt, lightId = 'vent0') {
    const count = Math.min(12, Math.max(1, this._getSteps(`vent_${lightId}`, 115, dt)));
    for (let i = 0; i < count; i++) {
      const rx = (Math.random() - 0.5) * 0.65;
      const rz = (Math.random() - 0.5) * 0.65;
      const isCore = Math.random() < 0.28;
      this._spawnFlame(
        origin.x + rx, origin.y + 0.08 + Math.random() * 0.25, origin.z + rz,
        rx * 0.6 + (Math.random() - 0.5) * 0.8, 5.8 + Math.random() * 3.8, rz * 0.6 + (Math.random() - 0.5) * 0.8,
        0.46 + Math.random() * 0.34, isCore ? 0.55 : 0.72, isCore ? 1.55 : 2.15, isCore ? 0.0 : 1.0, 3.2, 1.1,
      );
    }
    this.stampThermalReflection(origin, 0.28, '#ff5912', 0.16);
    const slot = this.flameLights.get(lightId);
    if (slot) {
      slot.activeThisFrame = true;
      slot.targetPos.set(origin.x, origin.y + 2.15, origin.z);
      slot.power = 1.45;
    }
  }

  emitThrusterJet(origin, direction, dt, key = 'thruster') {
    const count = Math.min(8, Math.max(1, this._getSteps(key, 95, dt)));
    for (let i = 0; i < count; i++) {
      const spd = 7.5 + Math.random() * 3.8;
      this._spawnFlame(
        origin.x + (Math.random() - 0.5) * 0.06, origin.y + (Math.random() - 0.5) * 0.06, origin.z + (Math.random() - 0.5) * 0.06,
        direction.x * spd + (Math.random() - 0.5) * 0.6, direction.y * spd + (Math.random() - 0.5) * 0.5, direction.z * spd + (Math.random() - 0.5) * 0.6,
        0.16 + Math.random() * 0.12, 0.24, 0.62, 2.0, 0.8, 2.4,
      );
    }
  }

  emitDirectionalSmoke(origin, dirVec, dt, key = 'soot') {
    const count = this._getSteps(`sm_${key}`, 22, dt);
    for (let i = 0; i < count; i++) {
      this._spawnSmoke(
        origin.x + (Math.random() - 0.5) * 0.35,
        origin.y + 0.35,
        origin.z + (Math.random() - 0.5) * 0.35,
        (dirVec?.x || 0) * 1.4 + (Math.random() - 0.5) * 0.8,
        1.8 + Math.random() * 1.1,
        (dirVec?.z || 0) * 1.4 + (Math.random() - 0.5) * 0.8,
        1.15 + Math.random() * 0.55, 0.45, 1.65,
      );
    }
  }

  emitDamageFire(origin, dt, key = 'dmg') {
    const count = this._getSteps(`dmg_${key}`, 24, dt);
    for (let i = 0; i < count; i++) {
      this._spawnFlame(
        origin.x + (Math.random() - 0.5) * 0.55, origin.y + 0.25 + Math.random() * 0.2, origin.z + (Math.random() - 0.5) * 0.55,
        (Math.random() - 0.5) * 0.7, 1.8 + Math.random() * 1.4, (Math.random() - 0.5) * 0.7,
        0.38 + Math.random() * 0.28, 0.32, 0.92, 1.0, 2.2, 1.2,
      );
    }
    this.emitDirectionalSmoke(origin, { x: 0, z: 0 }, dt, key);
  }

  emitFireball(origin, count = 26) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const e = (Math.random() - 0.2) * Math.PI;
      const spd = 2.0 + Math.random() * 6.5;
      this._spawnFlame(
        origin.x + (Math.random() - 0.5) * 0.35, Math.max(0.2, origin.y + (Math.random() - 0.5) * 0.35), origin.z + (Math.random() - 0.5) * 0.35,
        Math.cos(a) * Math.cos(e) * spd, Math.abs(Math.sin(e) * spd) + 1.4, Math.sin(a) * Math.cos(e) * spd,
        0.42 + Math.random() * 0.35, 0.45, 1.6 + Math.random() * 0.45, i < 8 ? 0.0 : 1.0, 2.8, 2.2,
      );
    }
    this.stampThermalReflection(origin, 0.38, '#ff6e12', 0.45);
    for (let i = 0; i < 16; i++) {
      this._spawnSmoke(
        origin.x + (Math.random() - 0.5) * 0.8, origin.y + 0.4 + Math.random() * 0.6, origin.z + (Math.random() - 0.5) * 0.8,
        (Math.random() - 0.5) * 2.6, 2.2 + Math.random() * 2.0, (Math.random() - 0.5) * 2.6,
        1.3 + Math.random() * 0.7, 0.9, 2.8,
      );
    }
  }

  getActiveHeatWorldPositions() {
    this._heatPositions.length = 0;
    for (const slot of this.flameLights.values()) {
      if (slot.light.intensity > 3.5 && this._heatPositions.length < 4) {
        this._heatPositions.push({
          x: slot.light.position.x,
          y: slot.light.position.y,
          z: slot.light.position.z,
          radius: 0.16,
          intensity: Math.min(1.0, slot.light.intensity / 20),
        });
      }
    }
    return this._heatPositions;
  }

  reset() {
    this.fActive.fill(0);
    this.fScaleArr.fill(0);
    this.sActive.fill(0);
    this.sScaleArr.fill(0);
    this.activeFlameCount = 0;
    this.fScaleAttr.needsUpdate = true;
    this.sScaleAttr.needsUpdate = true;
    this._emitAccum.clear();
    for (const slot of this.flameLights.values()) { slot.activeThisFrame = false; slot.light.intensity = 0; }
    for (const r of this.reflections) { r.timer = 0; r.mesh.visible = false; }
    for (const o of this.oilFires) { o.active = false; o.timer = 0; o.mesh.visible = false; }
  }

  update(dt) {
    this.elapsed += dt;
    this.fireUniforms.uTime.value = this.elapsed;

    let fDirty = false;
    let liveFlames = 0;
    for (let i = 0; i < MAX_FLAMES; i++) {
      if (!this.fActive[i]) continue;
      fDirty = true;
      const l = this.fLife[i] + dt;
      const ml = this.fMaxLife[i];
      if (l >= ml) { this.fActive[i] = 0; this.fScaleArr[i] = 0; continue; }
      liveFlames++;
      this.fLife[i] = l;
      const t = l / ml;
      this.fLifeNorm[i] = t;
      const i3 = i * 3;
      const drag = Math.exp(-this.fDrag[i] * dt);
      let vx = this.fVel[i3] * drag;
      let vy = this.fVel[i3 + 1] * drag + this.fBuoy[i] * dt;
      let vz = this.fVel[i3 + 2] * drag;
      let px = this.fPos[i3] + vx * dt;
      let py = this.fPos[i3 + 1] + vy * dt;
      let pz = this.fPos[i3 + 2] + vz * dt;
      if (py < 0.16) { py = 0.16; vy = Math.abs(vy) * 0.25 + 0.6; vx *= 1.06; vz *= 1.06; }
      this.fVel[i3] = vx; this.fVel[i3 + 1] = vy; this.fVel[i3 + 2] = vz;
      this.fPos[i3] = px; this.fPos[i3 + 1] = py; this.fPos[i3 + 2] = pz;
      this.fRot[i] += this.fRotSpeed[i] * dt;
      this.fScaleArr[i] = this.fSizeStart[i] + (this.fSizeEnd[i] - this.fSizeStart[i]) * Math.pow(t, 0.72);
    }
    this.activeFlameCount = liveFlames;
    if (fDirty) {
      this.fPosAttr.needsUpdate = true;
      this.fLifeAttr.needsUpdate = true;
      this.fScaleAttr.needsUpdate = true;
      this.fRotAttr.needsUpdate = true;
      this.fSeedAttr.needsUpdate = true;
      this.fTempAttr.needsUpdate = true;
    }

    let sDirty = false;
    for (let i = 0; i < MAX_SMOKE; i++) {
      if (!this.sActive[i]) continue;
      sDirty = true;
      const l = this.sLife[i] + dt;
      const ml = this.sMaxLife[i];
      if (l >= ml) { this.sActive[i] = 0; this.sScaleArr[i] = 0; continue; }
      this.sLife[i] = l;
      const t = l / ml;
      const i3 = i * 3;
      const drag = Math.exp(-0.9 * dt);
      this.sVel[i3] *= drag;
      this.sVel[i3 + 1] = this.sVel[i3 + 1] * drag + 0.65 * dt;
      this.sVel[i3 + 2] *= drag;
      this.sPos[i3] += this.sVel[i3] * dt;
      this.sPos[i3 + 1] += this.sVel[i3 + 1] * dt;
      this.sPos[i3 + 2] += this.sVel[i3 + 2] * dt;
      this.sRot[i] += this.sRotSpeed[i] * dt;
      this.sScaleArr[i] = this.sSizeStart[i] + (this.sSizeEnd[i] - this.sSizeStart[i]) * t;
      this.sAlphaArr[i] = Math.sin(t * Math.PI) * 0.46;
    }
    if (sDirty) {
      this.sPosAttr.needsUpdate = true;
      this.sScaleAttr.needsUpdate = true;
      this.sRotAttr.needsUpdate = true;
      this.sAlphaAttr.needsUpdate = true;
    }

    // Update lingering oil/grease fires
    for (let i = 0; i < this.oilFires.length; i++) {
      const o = this.oilFires[i];
      if (!o.active) continue;
      o.timer -= dt;
      if (o.timer <= 0) {
        o.active = false;
        o.mesh.visible = false;
        continue;
      }
      o.mesh.material.opacity = Math.min(0.88, o.timer * 0.45);
      const count = this._getSteps(`oil_${i}`, 26, dt);
      for (let k = 0; k < count; k++) {
        this._spawnFlame(
          o.x + (Math.random() - 0.5) * 1.1, 0.08, o.z + (Math.random() - 0.5) * 1.1,
          (Math.random() - 0.5) * 0.6, 1.8 + Math.random() * 1.6, (Math.random() - 0.5) * 0.6,
          0.38 + Math.random() * 0.25, 0.36, 1.05, 1.0, 2.4, 1.2,
        );
      }
      if (Math.random() < dt * 8) {
        this.emitDirectionalSmoke({ x: o.x, y: 0.2, z: o.z }, { x: 0.2, z: 0.1 }, dt, `oilS_${i}`);
      }
    }

    // Update thermal floor reflections
    for (const r of this.reflections) {
      if (r.timer > 0) {
        r.timer = Math.max(0, r.timer - dt);
        r.mat.uniforms.uTime.value = this.elapsed;
        r.mat.uniforms.uIntensity.value *= Math.exp(-8 * dt);
        if (r.timer === 0) r.mesh.visible = false;
      }
    }

    // Update dynamic flickering flame-tip PointLights
    const t = this.elapsed;
    for (const slot of this.flameLights.values()) {
      if (slot.activeThisFrame) {
        slot.light.position.lerp(slot.targetPos, Math.min(1, dt * 16));
        const flicker = 0.78 + 0.22 * Math.sin(t * 27.3 + slot.phase) + 0.14 * Math.sin(t * 49.7 + slot.phase * 1.9) + 0.12 * (Math.random() - 0.5);
        slot.light.intensity = Math.max(0, 5.5 * slot.power * flicker);
        slot.activeThisFrame = false;
      } else if (slot.light.intensity > 0.05) {
        slot.light.intensity *= Math.exp(-14.0 * dt);
      } else {
        slot.light.intensity = 0;
      }
    }
  }

  dispose() {
    this.flameMesh.geometry.dispose();
    this.flameMesh.material.dispose();
    this.smokeMesh.geometry.dispose();
    this.smokeMesh.material.dispose();
    this.reflections.forEach((r) => r.mat.dispose());
    this.reflections[0]?.mesh.geometry.dispose();
    this.oilFires.forEach((o) => o.mesh.material.dispose());
    this.oilFires[0]?.mesh.geometry.dispose();
  }
}
