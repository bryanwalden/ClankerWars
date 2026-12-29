import * as THREE from 'three';

const weatheredCache = new Map();
const themedFloorCache = new Map();
const crackedGlassCache = new Map();
let hazardStripeCache = null;
let wallGlassCache = null;
let rustedWallCache = null;
let fireSpriteCache = null;
let smokeSpriteCache = null;
let arenaAtlasCache = null;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function configureTexture(canvas, { color = false, repeatX = 1, repeatY = 1, maxAnisotropy = 4 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAnisotropy;
  if (color) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ─── Texture Atlas Packing (diamond plate + hazard + scratches + stencil) ────
export function createArenaAtlas(maxAnisotropy = 8) {
  if (arenaAtlasCache) return arenaAtlasCache;
  const size = 1024;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(2026);

  // Q1 (0,0): Diamond plate steel tile
  ctx.fillStyle = '#252930';
  ctx.fillRect(0, 0, 512, 512);
  for (let gy = 0; gy < 512; gy += 32) {
    for (let gx = 0; gx < 512; gx += 32) {
      const ang = (((gx + gy) / 32) % 2 === 0 ? 1 : -1) * (Math.PI / 4);
      ctx.save();
      ctx.translate(gx + 16, gy + 16);
      ctx.rotate(ang);
      ctx.fillStyle = 'rgba(135,148,166,0.28)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 9.5, 2.7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  // Q2 (512,0): Hazard caution stripes
  ctx.fillStyle = '#181a1e';
  ctx.fillRect(512, 0, 512, 512);
  ctx.fillStyle = '#d99a0f';
  for (let x = -512; x < 1024; x += 96) {
    ctx.beginPath();
    ctx.moveTo(512 + Math.max(0, x), 512);
    ctx.lineTo(512 + Math.min(512, x + 48), 512);
    ctx.lineTo(512 + Math.min(512, x + 190), 0);
    ctx.lineTo(512 + Math.max(0, x + 142), 0);
    ctx.closePath();
    ctx.fill();
  }
  // Q3 (0,512): Scratched steel plate overlay
  ctx.fillStyle = '#1e2228';
  ctx.fillRect(0, 512, 512, 512);
  for (let i = 0; i < 160; i++) {
    ctx.strokeStyle = `rgba(195,208,224,${0.12 + rng() * 0.25})`;
    ctx.lineWidth = 1 + rng() * 1.5;
    const x = rng() * 480;
    const y = 512 + rng() * 480;
    const a = rng() * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * (20 + rng() * 90), y + Math.sin(a) * (20 + rng() * 90));
    ctx.stroke();
  }
  // Q4 (512,512): Warning stencil stamp
  ctx.fillStyle = '#15181e';
  ctx.fillRect(512, 512, 512, 512);
  ctx.strokeStyle = '#ff9c1a';
  ctx.lineWidth = 10;
  ctx.strokeRect(540, 540, 456, 456);
  ctx.fillStyle = '#ff9c1a';
  ctx.font = 'bold 64px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('DANGER', 768, 760);
  ctx.font = 'bold 40px monospace';
  ctx.fillText('CLANKER ZONE', 768, 830);

  const texture = configureTexture(canvas, { color: true, maxAnisotropy });
  arenaAtlasCache = {
    texture,
    regions: {
      diamond: [0, 0.5, 0.5, 0.5],
      hazard: [0.5, 0.5, 0.5, 0.5],
      scratches: [0, 0, 0.5, 0.5],
      stencil: [0.5, 0, 0.5, 0.5],
    },
  };
  return arenaAtlasCache;
}

const THEME_PALETTES = {
  industrial: { base: [22, 25, 30], tread: 'rgba(150,164,182,0.26)', seam: '#090b0e', rust: true, grid: null, seed: 1337 },
  scrapyard: { base: [36, 28, 21], tread: 'rgba(155,118,82,0.26)', seam: '#140d07', rust: true, grid: null, seed: 2441 },
  foundry: { base: [24, 17, 15], tread: 'rgba(190,104,58,0.25)', seam: '#140602', rust: true, grid: 'rgba(255,95,25,0.18)', seed: 3557 },
  cyber: { base: [11, 16, 25], tread: 'rgba(56,170,210,0.2)', seam: '#05070e', rust: false, grid: 'rgba(36,214,255,0.24)', seed: 4663 },
};

export function createThemedFloorTextures(themeId = 'industrial', maxAnisotropy = 8) {
  const key = THEME_PALETTES[themeId] ? themeId : 'industrial';
  if (themedFloorCache.has(key)) return themedFloorCache.get(key);

  const pal = THEME_PALETTES[key];
  const size = 1024;
  const rng = mulberry32(pal.seed);

  const colorCanvas = makeCanvas(size, size);
  const bumpCanvas = makeCanvas(size, size);
  const roughCanvas = makeCanvas(size, size);

  const cCtx = colorCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');

  cCtx.fillStyle = `rgb(${pal.base[0]},${pal.base[1]},${pal.base[2]})`;
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#555555';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = key === 'cyber' ? '#585858' : '#969696';
  rCtx.fillRect(0, 0, size, size);

  const plateSize = size / 4;
  for (let py = 0; py < 4; py++) {
    for (let px = 0; px < 4; px++) {
      const jitter = Math.floor(rng() * 14) - 6;
      cCtx.fillStyle = `rgb(${pal.base[0] + jitter}, ${pal.base[1] + jitter}, ${pal.base[2] + jitter})`;
      cCtx.fillRect(px * plateSize + 3, py * plateSize + 3, plateSize - 6, plateSize - 6);

      cCtx.strokeStyle = pal.seam;
      cCtx.lineWidth = 4;
      cCtx.strokeRect(px * plateSize + 1, py * plateSize + 1, plateSize - 2, plateSize - 2);
      bCtx.strokeStyle = '#181818';
      bCtx.lineWidth = 5;
      bCtx.strokeRect(px * plateSize + 1, py * plateSize + 1, plateSize - 2, plateSize - 2);
      rCtx.strokeStyle = '#c8c8c8';
      rCtx.lineWidth = 5;
      rCtx.strokeRect(px * plateSize + 1, py * plateSize + 1, plateSize - 2, plateSize - 2);

      if (pal.grid) {
        cCtx.strokeStyle = pal.grid;
        cCtx.lineWidth = 3;
        cCtx.strokeRect(px * plateSize + 12, py * plateSize + 12, plateSize - 24, plateSize - 24);
      }

      const inset = 16;
      for (const [bx, by] of [
        [px * plateSize + inset, py * plateSize + inset],
        [(px + 1) * plateSize - inset, py * plateSize + inset],
        [px * plateSize + inset, (py + 1) * plateSize - inset],
        [(px + 1) * plateSize - inset, (py + 1) * plateSize - inset],
      ]) {
        cCtx.fillStyle = '#556070';
        cCtx.beginPath();
        cCtx.arc(bx, by, 4, 0, Math.PI * 2);
        cCtx.fill();
        bCtx.fillStyle = '#dadada';
        bCtx.beginPath();
        bCtx.arc(bx, by, 4.2, 0, Math.PI * 2);
        bCtx.fill();
      }
    }
  }

  // Alternating diamond-plate lugs
  const step = 32;
  for (let gy = 0; gy < size; gy += step) {
    for (let gx = 0; gx < size; gx += step) {
      const parity = ((gx / step) + (gy / step)) % 2 === 0;
      const angle = parity ? Math.PI / 4 : -Math.PI / 4;
      const cx = gx + step * 0.5;
      const cy = gy + step * 0.5;
      cCtx.save();
      cCtx.translate(cx, cy);
      cCtx.rotate(angle);
      cCtx.fillStyle = pal.tread;
      cCtx.beginPath();
      cCtx.ellipse(0, 0, 9.5, 2.7, 0, 0, Math.PI * 2);
      cCtx.fill();
      cCtx.restore();

      bCtx.save();
      bCtx.translate(cx, cy);
      bCtx.rotate(angle);
      bCtx.fillStyle = '#e4e4e4';
      bCtx.beginPath();
      bCtx.ellipse(0, 0, 9.5, 2.8, 0, 0, Math.PI * 2);
      bCtx.fill();
      bCtx.restore();

      rCtx.save();
      rCtx.translate(cx, cy);
      rCtx.rotate(angle);
      rCtx.fillStyle = '#282828';
      rCtx.beginPath();
      rCtx.ellipse(0, 0, 9.5, 2.8, 0, 0, Math.PI * 2);
      rCtx.fill();
      rCtx.restore();
    }
  }

  // Scorch, grime, oil & rust patches
  for (let i = 0; i < (pal.rust ? 28 : 14); i++) {
    const sx = rng() * size;
    const sy = rng() * size;
    const rad = 36 + rng() * 110;
    const isRust = pal.rust && rng() < (key === 'industrial' ? 0.36 : 0.65);
    const grad = cCtx.createRadialGradient(sx, sy, 4, sx, sy, rad);
    grad.addColorStop(0, isRust ? 'rgba(98, 44, 18, 0.34)' : 'rgba(6, 5, 5, 0.56)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    cCtx.fillStyle = grad;
    cCtx.beginPath();
    cCtx.arc(sx, sy, rad, 0, Math.PI * 2);
    cCtx.fill();
    if (!isRust) {
      rCtx.fillStyle = 'rgba(42, 42, 42, 0.32)';
      rCtx.beginPath();
      rCtx.arc(sx, sy, rad * 0.55, 0, Math.PI * 2);
      rCtx.fill();
    }
  }

  // Gouge scratches
  for (let i = 0; i < 95; i++) {
    const x1 = rng() * size;
    const y1 = rng() * size;
    const ang = rng() * Math.PI * 2;
    const len = 18 + rng() * 120;
    cCtx.strokeStyle = `rgba(185, 196, 212, ${0.14 + rng() * 0.24})`;
    cCtx.lineWidth = 0.8 + rng() * 1.8;
    cCtx.beginPath();
    cCtx.moveTo(x1, y1);
    cCtx.lineTo(x1 + Math.cos(ang) * len, y1 + Math.sin(ang) * len);
    cCtx.stroke();
    rCtx.strokeStyle = '#242424';
    rCtx.lineWidth = 2.0;
    rCtx.beginPath();
    rCtx.moveTo(x1, y1);
    rCtx.lineTo(x1 + Math.cos(ang) * len, y1 + Math.sin(ang) * len);
    rCtx.stroke();
  }

  const bundle = {
    map: configureTexture(colorCanvas, { color: true, repeatX: 6, repeatY: 6, maxAnisotropy }),
    bumpMap: configureTexture(bumpCanvas, { repeatX: 6, repeatY: 6, maxAnisotropy }),
    roughnessMap: configureTexture(roughCanvas, { repeatX: 6, repeatY: 6, maxAnisotropy }),
  };
  themedFloorCache.set(key, bundle);
  return bundle;
}

export function createArenaFloorTextures(maxAnisotropy = 8) {
  return createThemedFloorTextures('industrial', maxAnisotropy);
}

export function createHazardStripeTexture(maxAnisotropy = 4) {
  if (hazardStripeCache) return hazardStripeCache;
  const w = 512;
  const h = 128;
  const rng = mulberry32(4201);
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#181a1e';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#be8814';
  const stripeW = 46;
  for (let x = -h; x < w + h; x += stripeW * 2) {
    ctx.beginPath();
    ctx.moveTo(x, h);
    ctx.lineTo(x + stripeW, h);
    ctx.lineTo(x + stripeW + h, 0);
    ctx.lineTo(x + h, 0);
    ctx.closePath();
    ctx.fill();
  }
  for (let i = 0; i < 460; i++) {
    ctx.fillStyle = rng() > 0.3 ? 'rgba(14,16,20,0.44)' : 'rgba(180,185,190,0.14)';
    const r = 1 + rng() * 5;
    ctx.fillRect(rng() * w, rng() * h, r, r * (0.4 + rng()));
  }
  hazardStripeCache = configureTexture(canvas, { color: true, repeatX: 5, repeatY: 1, maxAnisotropy });
  return hazardStripeCache;
}

export function createWeatheredMetalTextures(weatheringLevel = 30, maxAnisotropy = 4) {
  const bucket = Math.max(0, Math.min(100, Math.round(weatheringLevel / 10) * 10));
  if (weatheredCache.has(bucket)) return weatheredCache.get(bucket);

  const wFactor = bucket / 100;
  const size = 256;
  const rng = mulberry32(9000 + bucket * 31);
  const colorCanvas = makeCanvas(size, size);
  const bumpCanvas = makeCanvas(size, size);
  const roughCanvas = makeCanvas(size, size);
  const cCtx = colorCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');

  cCtx.fillStyle = '#bcc4ce';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  const baseRough = Math.round(92 + wFactor * 64);
  rCtx.fillStyle = `rgb(${baseRough},${baseRough},${baseRough})`;
  rCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 160; i++) {
    const y = rng() * size;
    cCtx.strokeStyle = rng() > 0.5 ? 'rgba(255,255,255,0.09)' : 'rgba(90,98,110,0.09)';
    cCtx.beginPath();
    cCtx.moveTo(0, y);
    cCtx.lineTo(size, y);
    cCtx.stroke();
  }
  cCtx.strokeStyle = 'rgba(20,24,30,0.48)';
  cCtx.lineWidth = 3;
  cCtx.strokeRect(2, 2, size - 4, size - 4);
  bCtx.strokeStyle = '#404040';
  bCtx.lineWidth = 3;
  bCtx.strokeRect(2, 2, size - 4, size - 4);

  for (const p of [16, 64, 128, 192, 240]) {
    for (const [rx, ry] of [[p, 12], [p, size - 12], [12, p], [size - 12, p]]) {
      cCtx.fillStyle = 'rgba(60,65,72,0.4)';
      cCtx.beginPath();
      cCtx.arc(rx, ry, 2.4, 0, Math.PI * 2);
      cCtx.fill();
      bCtx.fillStyle = '#d2d2d2';
      bCtx.beginPath();
      bCtx.arc(rx, ry, 2.6, 0, Math.PI * 2);
      bCtx.fill();
    }
  }

  for (let i = 0; i < Math.floor(wFactor * 36); i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 12 + rng() * 44;
    const isRust = rng() < 0.35;
    const grad = cCtx.createRadialGradient(x, y, 2, x, y, r);
    grad.addColorStop(0, isRust ? `rgba(118,62,32,${0.24 + wFactor * 0.25})` : `rgba(26,26,30,${0.22 + wFactor * 0.3})`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    cCtx.fillStyle = grad;
    cCtx.beginPath();
    cCtx.arc(x, y, r, 0, Math.PI * 2);
    cCtx.fill();
  }

  for (let i = 0; i < Math.floor(8 + wFactor * 75); i++) {
    const x = rng() * size;
    const y = rng() * size;
    const a = rng() * Math.PI * 2;
    const l = 8 + rng() * 52;
    cCtx.strokeStyle = `rgba(250,252,255,${0.28 + wFactor * 0.45})`;
    cCtx.lineWidth = 0.8 + rng() * 1.4;
    cCtx.beginPath();
    cCtx.moveTo(x, y);
    cCtx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    cCtx.stroke();
    rCtx.strokeStyle = '#262626';
    rCtx.lineWidth = 1.6;
    rCtx.beginPath();
    rCtx.moveTo(x, y);
    rCtx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    rCtx.stroke();
  }

  const bundle = {
    map: configureTexture(colorCanvas, { color: true, maxAnisotropy }),
    bumpMap: configureTexture(bumpCanvas, { maxAnisotropy }),
    roughnessMap: configureTexture(roughCanvas, { maxAnisotropy }),
  };
  weatheredCache.set(bucket, bundle);
  return bundle;
}

export function createRustedSteelWallTexture(maxAnisotropy = 4) {
  if (rustedWallCache) return rustedWallCache;
  const w = 512;
  const h = 256;
  const rng = mulberry32(6109);
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#1b1f25';
  ctx.fillRect(0, 0, w, h);

  // Vertical corrugated panel ribs & seams
  for (let x = 0; x < w; x += 64) {
    ctx.fillStyle = 'rgba(10, 12, 16, 0.52)';
    ctx.fillRect(x, 0, 4, h);
    ctx.fillStyle = 'rgba(95, 106, 120, 0.14)';
    ctx.fillRect(x + 4, 0, 3, h);
    ctx.fillStyle = 'rgba(14, 17, 22, 0.25)';
    ctx.fillRect(x + 30, 0, 6, h);
    // Rivet rows
    for (let y = 18; y < h; y += 36) {
      ctx.fillStyle = 'rgba(115, 124, 138, 0.35)';
      ctx.beginPath();
      ctx.arc(x + 12, y, 2.2, 0, Math.PI * 2);
      ctx.arc(x + 56, y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Subtle weathered rust streaks
  for (let i = 0; i < 42; i++) {
    const sx = rng() * w;
    const sy = rng() * h * 0.65;
    const sw = 6 + rng() * 24;
    const sh = 40 + rng() * 140;
    const grad = ctx.createLinearGradient(sx, sy, sx, sy + sh);
    grad.addColorStop(0, 'rgba(92, 42, 18, 0.35)');
    grad.addColorStop(1, 'rgba(92, 42, 18, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(sx, sy, sw, sh);
  }

  // Grime gradient along bottom edge
  const grime = ctx.createLinearGradient(0, h * 0.55, 0, h);
  grime.addColorStop(0, 'rgba(6, 7, 9, 0)');
  grime.addColorStop(1, 'rgba(6, 7, 9, 0.72)');
  ctx.fillStyle = grime;
  ctx.fillRect(0, h * 0.55, w, h * 0.45);

  rustedWallCache = configureTexture(canvas, { color: true, repeatX: 4, repeatY: 1, maxAnisotropy });
  return rustedWallCache;
}

function drawChainLinkMesh(ctx, size) {
  ctx.fillStyle = 'rgba(10,13,18,0.16)';
  ctx.fillRect(0, 0, size, size);
  const step = 16;
  // Dark shadow wire pass
  ctx.strokeStyle = 'rgba(18,22,28,0.82)';
  ctx.lineWidth = 2.6;
  for (let i = -size; i < size * 2; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i, size);
    ctx.lineTo(i + size, 0);
    ctx.stroke();
  }
  // Metallic steel wire core
  ctx.strokeStyle = 'rgba(112,122,136,0.78)';
  ctx.lineWidth = 1.5;
  for (let i = -size; i < size * 2; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i, size);
    ctx.lineTo(i + size, 0);
    ctx.stroke();
  }
  // Fine specular glint edge
  ctx.strokeStyle = 'rgba(185,196,210,0.28)';
  ctx.lineWidth = 0.7;
  for (let i = -size; i < size * 2; i += step) {
    ctx.beginPath();
    ctx.moveTo(i - 0.6, 0);
    ctx.lineTo(i + size - 0.6, size);
    ctx.stroke();
  }
}

export function createWallGlassTexture() {
  if (wallGlassCache) return wallGlassCache;
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  drawChainLinkMesh(ctx, size);
  wallGlassCache = configureTexture(canvas, { color: true, repeatX: 3.5, repeatY: 2.2 });
  return wallGlassCache;
}

export function createCrackedGlassTexture(crackLevel = 1) {
  const lvl = Math.max(1, Math.min(3, crackLevel));
  if (crackedGlassCache.has(lvl)) return crackedGlassCache.get(lvl);

  const size = 256;
  const rng = mulberry32(8800 + lvl * 17);
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  drawChainLinkMesh(ctx, size);

  // Spiderweb impact fractures
  const cx = 128 + (rng() - 0.5) * 40;
  const cy = 155 + (rng() - 0.5) * 35;
  ctx.strokeStyle = `rgba(220,235,248,${0.52 + lvl * 0.12})`;
  const rays = 6 + lvl * 5;
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * Math.PI * 2 + (rng() - 0.5) * 0.25;
    let px = cx;
    let py = cy;
    ctx.lineWidth = 1.2 + (i % 3 === 0 ? 1.0 : 0);
    ctx.beginPath();
    ctx.moveTo(px, py);
    for (let s = 0; s < 3 + lvl; s++) {
      const seg = 18 + rng() * 24;
      const j = (rng() - 0.5) * 0.35;
      px += Math.cos(a + j) * seg;
      py += Math.sin(a + j) * seg;
      ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  for (let r = 1; r <= lvl + 1; r++) {
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 24, 0, Math.PI * 2);
    ctx.stroke();
  }

  const tex = configureTexture(canvas, { color: true, repeatX: 3.5, repeatY: 2.2 });
  crackedGlassCache.set(lvl, tex);
  return tex;
}

// ─── Decal & Stencil Generator ───────────────────────────────────────────────
export function createBotDecalTexture({ decal = 'hazard', decalNumber = '01', decalText = '', accentColor = '#ffaa1d' } = {}) {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  if (decal !== 'none') {
    ctx.save();
    ctx.translate(128, 108);
    ctx.strokeStyle = accentColor;
    ctx.fillStyle = accentColor;
    ctx.lineWidth = 8;
    ctx.lineJoin = 'round';
    if (decal === 'hazard') {
      ctx.beginPath();
      ctx.moveTo(0, -56);
      ctx.lineTo(58, 42);
      ctx.lineTo(-58, 42);
      ctx.closePath();
      ctx.stroke();
      ctx.font = 'bold 58px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('!', 0, 30);
    } else if (decal === 'skull') {
      ctx.beginPath();
      ctx.arc(0, -10, 40, Math.PI, 0);
      ctx.lineTo(30, 34);
      ctx.lineTo(-30, 34);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#0c0f14';
      ctx.beginPath();
      ctx.arc(-14, -8, 10, 0, Math.PI * 2);
      ctx.arc(14, -8, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-10, 14, 4, 16);
      ctx.fillRect(-2, 14, 4, 16);
      ctx.fillRect(6, 14, 4, 16);
    } else if (decal === 'bolt') {
      ctx.beginPath();
      ctx.moveTo(10, -58);
      ctx.lineTo(-28, 4);
      ctx.lineTo(4, 4);
      ctx.lineTo(-10, 56);
      ctx.lineTo(30, -10);
      ctx.lineTo(-4, -10);
      ctx.closePath();
      ctx.fill();
    } else if (decal === 'chevron') {
      for (const oy of [-32, -4, 24]) {
        ctx.beginPath();
        ctx.moveTo(-48, oy + 20);
        ctx.lineTo(0, oy - 12);
        ctx.lineTo(48, oy + 20);
        ctx.stroke();
      }
    } else if (decal === 'flame') {
      ctx.beginPath();
      ctx.moveTo(0, -58);
      ctx.bezierCurveTo(46, -12, 48, 36, 0, 52);
      ctx.bezierCurveTo(-48, 36, -46, -12, 0, -58);
      ctx.fill();
      ctx.fillStyle = '#fff5cc';
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.bezierCurveTo(20, 8, 18, 32, 0, 42);
      ctx.bezierCurveTo(-18, 32, -20, 8, 0, -14);
      ctx.fill();
    }
    ctx.restore();
  }

  // Racing number plate
  if (decalNumber) {
    ctx.fillStyle = 'rgba(10, 12, 16, 0.85)';
    ctx.fillRect(66, 168, 124, 52);
    ctx.strokeStyle = '#e8eff7';
    ctx.lineWidth = 3;
    ctx.strokeRect(66, 168, 124, 52);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 38px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(decalNumber).slice(0, 3), 128, 195);
  }
  if (decalText) {
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(decalText).slice(0, 10), 128, 240);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ─── Persistent Floor Damage Canvas ──────────────────────────────────────────
export function createFloorScorchCanvas(arenaSize = 22) {
  const size = 1024;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;

  const toPx = (worldCoord) => ((worldCoord / arenaSize) + 0.5) * size;

  return {
    canvas,
    ctx,
    texture,
    stampScorch(x, z, radiusWorld = 0.8, alpha = 0.42) {
      const px = toPx(x);
      const pz = toPx(z);
      const r = (radiusWorld / arenaSize) * size;
      const g = ctx.createRadialGradient(px, pz, r * 0.1, px, pz, r);
      g.addColorStop(0, `rgba(6, 5, 5, ${alpha})`);
      g.addColorStop(0.55, `rgba(28, 14, 8, ${alpha * 0.55})`);
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, pz, r, 0, Math.PI * 2);
      ctx.fill();
      texture.needsUpdate = true;
    },
    stampGouge(x, z, angle = 0, lenWorld = 1.1) {
      const px = toPx(x);
      const pz = toPx(z);
      const half = ((lenWorld * 0.5) / arenaSize) * size;
      ctx.save();
      ctx.translate(px, pz);
      ctx.rotate(angle);
      ctx.strokeStyle = 'rgba(205, 218, 232, 0.36)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-half, 0);
      ctx.lineTo(half, 0);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(10, 10, 12, 0.52)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-half, 2.5);
      ctx.lineTo(half, 2.5);
      ctx.stroke();
      ctx.restore();
      texture.needsUpdate = true;
    },
    clear() {
      ctx.clearRect(0, 0, size, size);
      texture.needsUpdate = true;
    },
  };
}

export function createFireParticleTexture() {
  if (fireSpriteCache) return fireSpriteCache;
  const size = 128;
  const rng = mulberry32(5505);
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  const cx = size * 0.5;
  const cy = size * 0.5;
  const baseGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, size * 0.46);
  baseGrad.addColorStop(0, 'rgba(255,255,255,0.95)');
  baseGrad.addColorStop(0.35, 'rgba(255,245,225,0.72)');
  baseGrad.addColorStop(0.7, 'rgba(255,220,180,0.22)');
  baseGrad.addColorStop(1, 'rgba(255,180,120,0)');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 12; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = 6 + rng() * 24;
    const rad = 18 + rng() * 22;
    const g = ctx.createRadialGradient(cx + Math.cos(ang) * dist, cy + Math.sin(ang) * dist, 2, cx + Math.cos(ang) * dist, cy + Math.sin(ang) * dist, rad);
    g.addColorStop(0, 'rgba(255,255,255,0.42)');
    g.addColorStop(0.55, 'rgba(255,235,205,0.18)');
    g.addColorStop(1, 'rgba(255,200,140,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(ang) * dist, cy + Math.sin(ang) * dist, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  fireSpriteCache = new THREE.CanvasTexture(canvas);
  fireSpriteCache.needsUpdate = true;
  return fireSpriteCache;
}

export function createSmokeParticleTexture() {
  if (smokeSpriteCache) return smokeSpriteCache;
  const size = 128;
  const rng = mulberry32(6606);
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  const cx = size * 0.5;
  const cy = size * 0.5;
  for (let i = 0; i < 14; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = rng() * 24;
    const rad = 20 + rng() * 28;
    const g = ctx.createRadialGradient(cx + Math.cos(ang) * dist, cy + Math.sin(ang) * dist, 2, cx + Math.cos(ang) * dist, cy + Math.sin(ang) * dist, rad);
    g.addColorStop(0, 'rgba(220,220,225,0.28)');
    g.addColorStop(0.6, 'rgba(180,180,190,0.12)');
    g.addColorStop(1, 'rgba(120,120,130,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(ang) * dist, cy + Math.sin(ang) * dist, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  smokeSpriteCache = new THREE.CanvasTexture(canvas);
  smokeSpriteCache.needsUpdate = true;
  return smokeSpriteCache;
}

// ─── Procedural BattleBox Sponsor Banners (zero external image weight) ───────
const SPONSOR_DEFS = [
  { brand: 'TITAN-FORGE', sub: 'AR500 ARMOR PLATE', bg: '#181e28', stripe: '#ff9c1a', accent: '#ffe184' },
  { brand: 'VOLTCORE', sub: 'HIGH-DRAIN LiPo CELLS', bg: '#0c1b2e', stripe: '#24d6ff', accent: '#99f0ff' },
  { brand: 'PYROJET', sub: 'PRESSURIZED PROPANE', bg: '#26110a', stripe: '#ff5218', accent: '#ffba66' },
  { brand: 'GYROSPIN', sub: 'BRUSHLESS DRIVE MOTORS', bg: '#1a1b24', stripe: '#8aff36', accent: '#d9ffaa' },
  { brand: 'SCRAPKING', sub: 'HYDRAULIC FLIP SYSTEMS', bg: '#241b12', stripe: '#eab308', accent: '#fef08a' },
  { brand: 'CLANKTECH', sub: 'PRECISION BALLISTICS', bg: '#161224', stripe: '#ff2e54', accent: '#ffb3c2' },
];
const sponsorCache = new Map();

export function createSponsorBannerTexture(index = 0) {
  const idx = ((index % SPONSOR_DEFS.length) + SPONSOR_DEFS.length) % SPONSOR_DEFS.length;
  if (sponsorCache.has(idx)) return sponsorCache.get(idx);

  const s = SPONSOR_DEFS[idx];
  const w = 512;
  const h = 128;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = s.bg;
  ctx.fillRect(0, 0, w, h);

  // Diagonal accent bar on left
  ctx.fillStyle = s.stripe;
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(96, 0); ctx.lineTo(54, h); ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = s.stripe;
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, w - 6, h - 6);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 48px Impact, "Arial Narrow", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(s.brand, w * 0.54, h * 0.44);

  ctx.fillStyle = s.accent;
  ctx.font = '700 20px monospace';
  ctx.fillText(s.sub, w * 0.54, h * 0.78);

  // Industrial grime overlay so banners sit naturally in the dark warehouse
  ctx.fillStyle = 'rgba(8, 11, 16, 0.36)';
  ctx.fillRect(0, 0, w, h);

  const tex = configureTexture(canvas, { color: true, repeatX: 1, repeatY: 1 });
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  sponsorCache.set(idx, tex);
  return tex;
}

// ─── Accumulating Polycarbonate Wall Spark-Burn Wear Canvas ──────────────────
export function createWallWearCanvas() {
  const w = 512;
  const h = 128;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;

  return {
    canvas,
    ctx,
    texture,
    stampWallBurn(u, v = 0.25, radius = 16) {
      const px = Math.max(0, Math.min(w, u * w));
      const py = Math.max(0, Math.min(h, (1 - v) * h));
      const g = ctx.createRadialGradient(px, py, 2, px, py, radius);
      g.addColorStop(0, 'rgba(18, 12, 8, 0.42)');
      g.addColorStop(0.55, 'rgba(110, 62, 24, 0.16)');
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, radius, 0, Math.PI * 2);
      ctx.fill();
      // Faint scratch arcs
      ctx.strokeStyle = 'rgba(235, 245, 255, 0.26)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(px - radius * 0.7, py + (Math.random() - 0.5) * 6);
      ctx.lineTo(px + radius * 0.7, py + (Math.random() - 0.5) * 6);
      ctx.stroke();
      texture.needsUpdate = true;
    },
    clear() {
      ctx.clearRect(0, 0, w, h);
      texture.needsUpdate = true;
    },
  };
}
