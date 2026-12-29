import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// Supports both shared full-frame camera and dynamic split-screen inside one HDR target
class MultiViewRenderPass extends Pass {
  constructor(scene, mainCam, camP1, camP2) {
    super();
    this.scene = scene;
    this.mainCam = mainCam;
    this.camP1 = camP1;
    this.camP2 = camP2;
    this.viewMode = 'shared'; // 'shared' | 'splitV' | 'splitH'
    this.needsSwap = false;
  }

  render(renderer, writeBuffer, readBuffer) {
    const target = this.renderToScreen ? null : readBuffer;
    const size = new THREE.Vector2();
    if (target) {
      size.set(target.width, target.height);
    } else {
      renderer.getDrawingBufferSize(size);
    }
    const w = size.x;
    const h = size.y;

    renderer.setRenderTarget(target);
    renderer.setScissorTest(true);
    renderer.autoClear = true;

    if (this.viewMode === 'splitV') {
      const halfW = Math.floor(w * 0.5);
      this.camP1.aspect = halfW / Math.max(1, h);
      this.camP1.updateProjectionMatrix();
      this.camP2.aspect = (w - halfW) / Math.max(1, h);
      this.camP2.updateProjectionMatrix();

      renderer.setViewport(0, 0, halfW, h);
      renderer.setScissor(0, 0, halfW, h);
      renderer.clear(true, true, true);
      renderer.render(this.scene, this.camP1);

      renderer.setViewport(halfW, 0, w - halfW, h);
      renderer.setScissor(halfW, 0, w - halfW, h);
      renderer.clear(true, true, true);
      renderer.render(this.scene, this.camP2);
    } else if (this.viewMode === 'splitH') {
      const halfH = Math.floor(h * 0.5);
      this.camP1.aspect = w / Math.max(1, h - halfH);
      this.camP1.updateProjectionMatrix();
      this.camP2.aspect = w / Math.max(1, halfH);
      this.camP2.updateProjectionMatrix();

      // P1 on top half, P2 on bottom half
      renderer.setViewport(0, halfH, w, h - halfH);
      renderer.setScissor(0, halfH, w, h - halfH);
      renderer.clear(true, true, true);
      renderer.render(this.scene, this.camP1);

      renderer.setViewport(0, 0, w, halfH);
      renderer.setScissor(0, 0, w, halfH);
      renderer.clear(true, true, true);
      renderer.render(this.scene, this.camP2);
    } else {
      renderer.setViewport(0, 0, w, h);
      renderer.setScissor(0, 0, w, h);
      renderer.clear(true, true, true);
      renderer.render(this.scene, this.mainCam);
    }

    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, w, h);
  }
}

// Lightweight rising UV-refraction heat shimmer over flames & hot drums
const HeatHazeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uH0: { value: new THREE.Vector4(0.5, 0.5, 0.14, 0) },
    uH1: { value: new THREE.Vector4(0.5, 0.5, 0.14, 0) },
    uH2: { value: new THREE.Vector4(0.5, 0.5, 0.14, 0) },
    uH3: { value: new THREE.Vector4(0.5, 0.5, 0.14, 0) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform vec4 uH0;
    uniform vec4 uH1;
    uniform vec4 uH2;
    uniform vec4 uH3;
    varying vec2 vUv;

    vec2 hazeOffset(vec4 src, vec2 uv) {
      if (src.w <= 0.001) return vec2(0.0);
      vec2 d = uv - src.xy;
      // Elongated upward plume distortion above the heat source
      d.y -= src.z * 0.45;
      float dist = length(vec2(d.x, d.y * 0.65));
      float mask = smoothstep(src.z, 0.0, dist);
      float w1 = sin(uv.y * 65.0 - uTime * 11.5 + uv.x * 18.0);
      float w2 = cos(uv.x * 48.0 - uTime * 7.2);
      return vec2(w1, w2 * 0.4) * mask * src.w * 0.0042;
    }

    void main() {
      vec2 off = hazeOffset(uH0, vUv) + hazeOffset(uH1, vUv) + hazeOffset(uH2, vUv) + hazeOffset(uH3, vUv);
      gl_FragColor = texture2D(tDiffuse, clamp(vUv + off, vec2(0.001), vec2(0.999)));
    }
  `,
};

// Subtle radial Depth-of-Field + vignette active only in Photo / Clip Mode
const PhotoDofShader = {
  uniforms: {
    tDiffuse: { value: null },
    uBlur: { value: 0.65 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uBlur;
    varying vec2 vUv;
    void main() {
      vec2 d = vUv - 0.5;
      float r = length(d * vec2(1.1, 1.0));
      float blurMask = smoothstep(0.24, 0.72, r) * uBlur;
      vec2 stepUv = vec2(0.0045, 0.0065) * blurMask;
      vec4 col = texture2D(tDiffuse, vUv) * 0.28;
      col += texture2D(tDiffuse, vUv + vec2(stepUv.x, 0.0)) * 0.12;
      col += texture2D(tDiffuse, vUv - vec2(stepUv.x, 0.0)) * 0.12;
      col += texture2D(tDiffuse, vUv + vec2(0.0, stepUv.y)) * 0.12;
      col += texture2D(tDiffuse, vUv - vec2(0.0, stepUv.y)) * 0.12;
      col += texture2D(tDiffuse, vUv + stepUv) * 0.06;
      col += texture2D(tDiffuse, vUv - stepUv) * 0.06;
      col += texture2D(tDiffuse, vUv + vec2(stepUv.x, -stepUv.y)) * 0.06;
      col += texture2D(tDiffuse, vUv + vec2(-stepUv.x, stepUv.y)) * 0.06;
      float vig = 1.0 - smoothstep(0.45, 0.95, r) * 0.28;
      gl_FragColor = vec4(col.rgb * vig, 1.0);
    }
  `,
};

export class GameRenderer {
  constructor(canvas, { onContextLost, onContextRestored } = {}) {
    this.canvas = canvas;
    this.baseDprCap = 1.75;
    this.drsScale = 1.0;
    this.baseBloomStrength = 0.20;
    this.lowStimulus = false;

    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    const dpr = Math.min(window.devicePixelRatio || 1, this.baseDprCap);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.78;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#06080b');
    this.scene.fog = new THREE.FogExp2('#06080b', 0.024);

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 140);
    this.camP1 = new THREE.PerspectiveCamera(58, width * 0.5 / height, 0.1, 120);
    this.camP2 = new THREE.PerspectiveCamera(58, width * 0.5 / height, 0.1, 120);
    this.camera.position.set(0, 12, 18);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = envRT.texture;
    this.scene.environmentIntensity = 0.14;
    this._envRT = envRT;
    roomEnv.dispose();
    pmrem.dispose();

    const renderTarget = new THREE.WebGLRenderTarget(
      Math.max(1, Math.floor(width * dpr)),
      Math.max(1, Math.floor(height * dpr)),
      {
        type: THREE.HalfFloatType,
        samples: this.renderer.capabilities.isWebGL2 ? 4 : 0,
      },
    );

    this.composer = new EffectComposer(this.renderer, renderTarget);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(width, height);

    this.multiPass = new MultiViewRenderPass(this.scene, this.camera, this.camP1, this.camP2);
    this.composer.addPass(this.multiPass);

    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.20, 0.20, 1.15);
    this.composer.addPass(this.bloomPass);

    this.heatHazePass = new ShaderPass(HeatHazeShader);
    this.composer.addPass(this.heatHazePass);

    this.photoDofPass = new ShaderPass(PhotoDofShader);
    this.photoDofPass.enabled = false;
    this.composer.addPass(this.photoDofPass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    this._projVec = new THREE.Vector3();
    this._onResize = () => this.resize();
    this._onLost = (e) => {
      e.preventDefault();
      onContextLost?.();
    };
    this._onRestored = () => {
      onContextRestored?.();
    };

    window.addEventListener('resize', this._onResize);
    canvas.addEventListener('webglcontextlost', this._onLost);
    canvas.addEventListener('webglcontextrestored', this._onRestored);
  }

  get maxAnisotropy() {
    return Math.min(8, this.renderer.capabilities.getMaxAnisotropy() || 4);
  }

  setViewMode(mode) {
    this.multiPass.viewMode = ['splitV', 'splitH'].includes(mode) ? mode : 'shared';
  }

  applyQualityPreset(preset) {
    this.baseBloomStrength = preset.bloomStrength;
    this.bloomPass.strength = this.lowStimulus ? Math.min(0.10, preset.bloomStrength) : preset.bloomStrength;
    this.bloomPass.threshold = this.lowStimulus ? 1.35 : 1.15;
    this.heatHazePass.enabled = preset.heatHaze && !this.lowStimulus;
    this.renderer.shadowMap.enabled = preset.shadowMap;
    this.baseDprCap = preset.dprCap;
    this.resize();
  }

  setLowStimulus(enabled) {
    this.lowStimulus = Boolean(enabled);
    this.bloomPass.strength = this.lowStimulus ? Math.min(0.10, this.baseBloomStrength) : this.baseBloomStrength;
    this.bloomPass.threshold = this.lowStimulus ? 1.35 : 1.15;
    if (this.lowStimulus) this.heatHazePass.enabled = false;
  }

  setPhotoDof(enabled, blurAmount = 0.65) {
    this.photoDofPass.enabled = Boolean(enabled);
    this.photoDofPass.uniforms.uBlur.value = Math.max(0, Math.min(1.5, blurAmount));
  }

  setDrsScale(scale) {
    this.drsScale = Math.max(0.65, Math.min(1.0, scale));
    this.resize();
  }

  updateHeatHaze(time, worldSources = []) {
    if (!this.heatHazePass.enabled) return;
    this.heatHazePass.uniforms.uTime.value = time;
    const keys = ['uH0', 'uH1', 'uH2', 'uH3'];
    for (let i = 0; i < 4; i++) {
      const u = this.heatHazePass.uniforms[keys[i]].value;
      const src = worldSources[i];
      if (!src || this.multiPass.viewMode !== 'shared') {
        u.w = 0;
        continue;
      }
      this._projVec.set(src.x, src.y, src.z).project(this.camera);
      if (this._projVec.z > 1 || this._projVec.z < -1) {
        u.w = 0;
        continue;
      }
      u.set(this._projVec.x * 0.5 + 0.5, this._projVec.y * 0.5 + 0.5, src.radius || 0.14, src.intensity || 0.8);
    }
  }

  captureSnapshotPNG(filename = 'clanker-wars-snapshot.png', withWatermark = false) {
    this.composer.render();
    let dataUrl;
    if (withWatermark) {
      const out = document.createElement('canvas');
      out.width = this.canvas.width;
      out.height = this.canvas.height;
      const ctx = out.getContext('2d');
      ctx.drawImage(this.canvas, 0, 0);
      // Clean industrial corner watermark plate
      const pad = Math.max(16, Math.round(out.width * 0.018));
      const bw = Math.round(Math.max(210, out.width * 0.19));
      const bh = Math.round(bw * 0.24);
      const bx = out.width - bw - pad;
      const by = out.height - bh - pad;
      ctx.fillStyle = 'rgba(7, 10, 15, 0.78)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = '#ff9c1a';
      ctx.fillRect(bx, by, 6, bh);
      ctx.fillStyle = '#eef2f7';
      ctx.font = `900 ${Math.round(bh * 0.42)}px Impact, "Arial Narrow", sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('CLANKER WARS', bx + 16, by + bh * 0.45);
      ctx.fillStyle = '#ff9c1a';
      ctx.font = `700 ${Math.round(bh * 0.2)}px monospace`;
      ctx.fillText('BATTLEBOX SNAPSHOT', bx + 16, by + bh * 0.8);
      dataUrl = out.toDataURL('image/png');
    } else {
      dataUrl = this.canvas.toDataURL('image/png');
    }
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    return dataUrl;
  }

  resize() {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    const dpr = Math.max(0.6, Math.min(window.devicePixelRatio || 1, this.baseDprCap) * this.drsScale);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(width, height);
    this.bloomPass.resolution.set(width, height);
  }

  render() {
    this.composer.render();
  }

  dispose() {
    window.removeEventListener('resize', this._onResize);
    this.canvas.removeEventListener('webglcontextlost', this._onLost);
    this.canvas.removeEventListener('webglcontextrestored', this._onRestored);
    this.composer.dispose();
    this._envRT?.dispose();
    this.renderer.dispose();
  }
}
