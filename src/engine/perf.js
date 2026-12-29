export const QUALITY_PRESETS = {
  LOW: { bloomStrength: 0.45, heatHaze: false, shadowMap: false, dprCap: 1.0, maxSparksRatio: 0.5 },
  MEDIUM: { bloomStrength: 0.58, heatHaze: true, shadowMap: true, dprCap: 1.35, maxSparksRatio: 0.75 },
  HIGH: { bloomStrength: 0.68, heatHaze: true, shadowMap: true, dprCap: 1.75, maxSparksRatio: 1.0 },
  ULTRA: { bloomStrength: 0.78, heatHaze: true, shadowMap: true, dprCap: 2.0, maxSparksRatio: 1.0 },
};

export class PerformanceManager {
  constructor(rendererCore) {
    this.rendererCore = rendererCore;
    this.tier = this._detectGpuTier();
    this.drsEnabled = true;
    this.drsScale = 1.0;
    this.frameMsSmooth = 16.6;
    this.fpsSmooth = 60;
    this.physicsMs = 0;
    this.backend = 'cannon-es';
    this._drsTimer = 0;
    this._warmupFrames = 0;
    this._warmupSum = 0;
  }

  _detectGpuTier() {
    try {
      const gl = this.rendererCore.renderer.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const name = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
      if (/swiftshader|llvmpipe|software/i.test(name)) return 'LOW';
      if (/intel|uhd|iris|radeon\(tm\) graphics/i.test(name)) return 'MEDIUM';
      if (/rtx|rx 7|rx 6|radeon pro|apple m[234]|gtx 16|gtx 10/i.test(name)) return 'ULTRA';
      return 'HIGH';
    } catch {
      return 'MEDIUM';
    }
  }

  setTier(tier) {
    if (!QUALITY_PRESETS[tier]) return;
    this.tier = tier;
    const preset = QUALITY_PRESETS[tier];
    this.rendererCore.applyQualityPreset(preset);
  }

  setDrsEnabled(enabled) {
    this.drsEnabled = Boolean(enabled);
    if (!this.drsEnabled) {
      this.drsScale = 1.0;
      this.rendererCore.setDrsScale(1.0);
    }
  }

  recordFrame(rawDt) {
    const ms = rawDt * 1000;
    this.frameMsSmooth += (ms - this.frameMsSmooth) * 0.1;
    this.fpsSmooth += (1 / Math.max(0.001, rawDt) - this.fpsSmooth) * 0.1;

    // Startup auto-tier sampling across first 35 frames
    if (this._warmupFrames < 35) {
      this._warmupFrames++;
      this._warmupSum += ms;
      if (this._warmupFrames === 35) {
        const avg = this._warmupSum / 35;
        if (avg > 34) this.setTier('LOW');
        else if (avg > 23) this.setTier('MEDIUM');
      }
      return;
    }

    if (!this.drsEnabled) return;
    this._drsTimer += rawDt;
    if (this._drsTimer < 0.75) return;
    this._drsTimer = 0;

    let next = this.drsScale;
    if (this.frameMsSmooth > 21.5 && next > 0.72) {
      next = Math.max(0.72, next - 0.1);
    } else if (this.frameMsSmooth < 15.2 && next < 1.0) {
      next = Math.min(1.0, next + 0.08);
    }
    if (Math.abs(next - this.drsScale) > 0.01) {
      this.drsScale = Number(next.toFixed(2));
      this.rendererCore.setDrsScale(this.drsScale);
    }
  }

  getTelemetry(activeSparks = 0, activeFlames = 0) {
    const info = this.rendererCore.renderer.info;
    return {
      fps: Math.round(this.fpsSmooth),
      frameMs: Number(this.frameMsSmooth.toFixed(1)),
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      drsScale: this.drsScale,
      tier: this.tier,
      physicsMs: Number(this.physicsMs.toFixed(2)),
      activeSparks,
      activeFlames,
      backend: this.backend,
    };
  }
}
