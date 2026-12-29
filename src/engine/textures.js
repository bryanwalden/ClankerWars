import * as THREE from 'three';

const weatheredCache = new Map();
const themedFloorCache = new Map();
const crackedGlassCache = new Map();
let hazardStripeCache = null;
let wallGlassCache = null;
let rustedWallCache = null;
let darkFrameCache = null;
let machinedSteelCache = null;
const tireTreadCache = new Map();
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

function heightCanvasToNormalMap(heightCanvas, strength = 2.4, { repeatX = 1, repeatY = 1, maxAnisotropy = 4 } = {}) {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d');
  const srcData = srcCtx.getImageData(0, 0, w, h).data;

  const outCanvas = makeCanvas(w, h);
  const outCtx = outCanvas.getContext('2d');
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;

  const sample = (x, y) => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return srcData[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Wrapping Sobel kernel
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);

      const nx = -dx * strength;
      const ny = -dy * strength;
      const nz = 1.0;
      const invLen = 1.0 / (Math.hypot(nx, ny, nz) || 1.0);

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  outCtx.putImageData(outImg, 0, 0);
  return configureTexture(outCanvas, { color: false, repeatX, repeatY, maxAnisotropy });
}

export function createWeatheredMetalTextures(weatheringLevel = 30, maxAnisotropy = 4) {
  const bucket = Math.max(0, Math.min(100, Math.round(weatheringLevel / 10) * 10));
  if (weatheredCache.has(bucket)) return weatheredCache.get(bucket);

  const wFactor = bucket / 100;
  const size = 512;
  const rng = mulberry32(9000 + bucket * 31);

  const colorCanvas = makeCanvas(size, size);
  const bumpCanvas = makeCanvas(size, size);
  const roughCanvas = makeCanvas(size, size);
  const metalCanvas = makeCanvas(size, size);

  const cCtx = colorCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');
  const mCtx = metalCanvas.getContext('2d');

  // Base rolled steel plate
  cCtx.fillStyle = '#aeb6c0';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  const baseRough = Math.round(115 + wFactor * 55);
  rCtx.fillStyle = `rgb(${baseRough},${baseRough},${baseRough})`;
  rCtx.fillRect(0, 0, size, size);
  const baseMetal = Math.round(192 - wFactor * 26);
  mCtx.fillStyle = `rgb(${baseMetal},${baseMetal},${baseMetal})`;
  mCtx.fillRect(0, 0, size, size);

  // Subtle mottled mill-scale grain
  for (let i = 0; i < 420; i++) {
    const gx = rng() * size;
    const gy = rng() * size;
    const gr = 6 + rng() * 24;
    const v = rng() > 0.5 ? 255 : 0;
    const g = cCtx.createRadialGradient(gx, gy, 1, gx, gy, gr);
    g.addColorStop(0, `rgba(${v},${v},${v},${0.035 + rng() * 0.04})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    cCtx.fillStyle = g;
    cCtx.beginPath(); cCtx.arc(gx, gy, gr, 0, Math.PI * 2); cCtx.fill();

    const rv = Math.round(baseRough + (rng() - 0.5) * 34);
    rCtx.fillStyle = `rgba(${rv},${rv},${rv},0.28)`;
    rCtx.beginPath(); rCtx.arc(gx, gy, gr * 0.85, 0, Math.PI * 2); rCtx.fill();
  }

  // Fine directional steel brushing
  for (let i = 0; i < 420; i++) {
    const y = rng() * size;
    const x1 = rng() * size;
    const len = 40 + rng() * 220;
    const bright = rng() > 0.5;
    cCtx.strokeStyle = bright ? 'rgba(240,246,255,0.08)' : 'rgba(55,62,72,0.09)';
    cCtx.lineWidth = 0.8 + rng() * 0.8;
    cCtx.beginPath(); cCtx.moveTo(x1, y); cCtx.lineTo(x1 + len, y); cCtx.stroke();
    bCtx.strokeStyle = bright ? 'rgba(155,155,155,0.22)' : 'rgba(105,105,105,0.22)';
    bCtx.lineWidth = 1;
    bCtx.beginPath(); bCtx.moveTo(x1, y); bCtx.lineTo(x1 + len, y); bCtx.stroke();
  }

  // Multi-panel AR500 armor plate divisions with beveled seams, AO grime, edge wear & TIG welds
  const panels = [
    [4, 4, size - 8, size - 8],
    [4, 4, 250, 250],
    [258, 4, 250, 250],
    [4, 258, 250, 250],
    [258, 258, 250, 250],
  ];
  for (const [px, py, pw, ph] of panels) {
    // Soft AO crevice shadow around plate border
    cCtx.strokeStyle = 'rgba(14,17,22,0.42)';
    cCtx.lineWidth = 12;
    cCtx.strokeRect(px, py, pw, ph);

    // Paint chipping / bare-steel edge wear along bevel
    for (let i = 0; i < 24; i++) {
      const horiz = rng() > 0.5;
      const sx = horiz ? px + rng() * pw : (rng() > 0.5 ? px : px + pw);
      const sy = horiz ? (rng() > 0.5 ? py : py + ph) : py + rng() * ph;
      const w = horiz ? 8 + rng() * 34 : 3 + rng() * 6;
      const h = horiz ? 3 + rng() * 6 : 8 + rng() * 34;
      cCtx.fillStyle = `rgba(220,228,238,${0.18 + wFactor * 0.25})`;
      cCtx.fillRect(sx - w * 0.5, sy - h * 0.5, w, h);
      rCtx.fillStyle = 'rgb(58,58,58)';
      rCtx.fillRect(sx - w * 0.5, sy - h * 0.5, w, h);
      mCtx.fillStyle = 'rgb(245,245,245)';
      mCtx.fillRect(sx - w * 0.5, sy - h * 0.5, w, h);
    }

    // Crisp recessed seam & bevel highlight
    cCtx.strokeStyle = 'rgba(18,22,28,0.72)';
    cCtx.lineWidth = 3;
    cCtx.strokeRect(px, py, pw, ph);
    cCtx.strokeStyle = 'rgba(235,242,250,0.22)';
    cCtx.lineWidth = 1.5;
    cCtx.strokeRect(px + 2.5, py + 2.5, pw - 5, ph - 5);

    bCtx.strokeStyle = '#262626';
    bCtx.lineWidth = 4;
    bCtx.strokeRect(px, py, pw, ph);
    bCtx.strokeStyle = '#b4b4b4';
    bCtx.lineWidth = 1.6;
    bCtx.strokeRect(px + 3, py + 3, pw - 6, ph - 6);
  }

  // Rippled TIG weld beads along inner cross joins
  const drawWeld = (x1, y1, x2, y2) => {
    const steps = 38;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const wx = x1 + (x2 - x1) * t;
      const wy = y1 + (y2 - y1) * t;
      cCtx.fillStyle = i % 2 === 0 ? 'rgba(72,78,88,0.7)' : 'rgba(150,158,170,0.65)';
      cCtx.beginPath(); cCtx.arc(wx, wy, 3.6, 0, Math.PI * 2); cCtx.fill();
      bCtx.fillStyle = i % 2 === 0 ? '#a8a8a8' : '#e6e6e6';
      bCtx.beginPath(); bCtx.arc(wx, wy, 3.8, 0, Math.PI * 2); bCtx.fill();
      rCtx.fillStyle = 'rgb(75,75,75)';
      rCtx.beginPath(); rCtx.arc(wx, wy, 3.8, 0, Math.PI * 2); rCtx.fill();
    }
  };
  drawWeld(256, 16, 256, 240);
  drawWeld(256, 272, 256, 496);
  drawWeld(16, 256, 240, 256);
  drawWeld(272, 256, 496, 256);

  // Detailed hex bolts / recessed rivet heads around panel perimeters
  const boltCoords = [];
  for (const offset of [28, 92, 164, 228, 284, 348, 420, 484]) {
    boltCoords.push([offset, 20], [offset, 492], [20, offset], [492, offset]);
    boltCoords.push([offset, 240], [offset, 272], [240, offset], [272, offset]);
  }
  for (const [bx, by] of boltCoords) {
    // Dark socket collar + AO halo
    cCtx.fillStyle = 'rgba(15,18,22,0.58)';
    cCtx.beginPath(); cCtx.arc(bx, by, 7.2, 0, Math.PI * 2); cCtx.fill();
    bCtx.fillStyle = '#323232';
    bCtx.beginPath(); bCtx.arc(bx, by, 7.4, 0, Math.PI * 2); bCtx.fill();
    // Raised machined hex head
    cCtx.fillStyle = '#9aa4b2';
    cCtx.beginPath();
    for (let s = 0; s < 6; s++) {
      const a = (s / 6) * Math.PI * 2;
      const hx = bx + Math.cos(a) * 5.0;
      const hy = by + Math.sin(a) * 5.0;
      if (s === 0) cCtx.moveTo(hx, hy); else cCtx.lineTo(hx, hy);
    }
    cCtx.closePath(); cCtx.fill();
    bCtx.fillStyle = '#f2f2f2';
    bCtx.beginPath(); bCtx.arc(bx, by, 5.2, 0, Math.PI * 2); bCtx.fill();
    // Center Allen recess
    cCtx.fillStyle = 'rgba(18,20,26,0.75)';
    cCtx.beginPath(); cCtx.arc(bx, by, 1.9, 0, Math.PI * 2); cCtx.fill();
    bCtx.fillStyle = '#484848';
    bCtx.beginPath(); bCtx.arc(bx, by, 2.0, 0, Math.PI * 2); bCtx.fill();
    rCtx.fillStyle = 'rgb(64,64,64)';
    rCtx.beginPath(); rCtx.arc(bx, by, 5.2, 0, Math.PI * 2); rCtx.fill();
    mCtx.fillStyle = 'rgb(245,245,245)';
    mCtx.beginPath(); mCtx.arc(bx, by, 5.2, 0, Math.PI * 2); mCtx.fill();

    // Subtle rust/oil streak weeping from bolts at higher weathering
    if (wFactor > 0.15 && rng() < 0.25 + wFactor * 0.4) {
      const sh = 14 + rng() * 38;
      const sg = cCtx.createLinearGradient(bx, by, bx, by + sh);
      sg.addColorStop(0, rng() < 0.5 ? `rgba(98,48,22,${0.22 + wFactor * 0.25})` : `rgba(18,18,22,${0.22 + wFactor * 0.25})`);
      sg.addColorStop(1, 'rgba(0,0,0,0)');
      cCtx.fillStyle = sg;
      cCtx.fillRect(bx - 3, by + 3, 6, sh);
    }
  }

  // Carbon scorch blooms & rust patches scaled by weathering
  for (let i = 0; i < Math.floor(8 + wFactor * 42); i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 18 + rng() * 78;
    const isRust = rng() < 0.38;
    const grad = cCtx.createRadialGradient(x, y, 2, x, y, r);
    grad.addColorStop(0, isRust ? `rgba(108,52,24,${0.20 + wFactor * 0.26})` : `rgba(16,15,18,${0.24 + wFactor * 0.34})`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    cCtx.fillStyle = grad;
    cCtx.beginPath(); cCtx.arc(x, y, r, 0, Math.PI * 2); cCtx.fill();

    const rv = isRust ? 225 : 195;
    const rg = rCtx.createRadialGradient(x, y, 2, x, y, r);
    rg.addColorStop(0, `rgba(${rv},${rv},${rv},${0.25 + wFactor * 0.3})`);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    rCtx.fillStyle = rg;
    rCtx.beginPath(); rCtx.arc(x, y, r, 0, Math.PI * 2); rCtx.fill();

    const mv = isRust ? 70 : 120;
    const mg = mCtx.createRadialGradient(x, y, 2, x, y, r);
    mg.addColorStop(0, `rgba(${mv},${mv},${mv},${0.22 + wFactor * 0.28})`);
    mg.addColorStop(1, 'rgba(0,0,0,0)');
    mCtx.fillStyle = mg;
    mCtx.beginPath(); mCtx.arc(x, y, r, 0, Math.PI * 2); mCtx.fill();
  }

  // Deep angled blade gouges & bare-steel battle scratches
  for (let i = 0; i < Math.floor(14 + wFactor * 95); i++) {
    const x = rng() * size;
    const y = rng() * size;
    const a = rng() * Math.PI * 2;
    const l = 14 + rng() * 96;
    const x2 = x + Math.cos(a) * l;
    const y2 = y + Math.sin(a) * l;
    const deep = rng() < 0.32;
    if (deep) {
      cCtx.strokeStyle = 'rgba(20,22,26,0.58)';
      cCtx.lineWidth = 2.6 + rng() * 1.6;
      cCtx.beginPath(); cCtx.moveTo(x, y + 1.2); cCtx.lineTo(x2, y2 + 1.2); cCtx.stroke();
      bCtx.strokeStyle = '#1f1f1f';
      bCtx.lineWidth = 3.2;
      bCtx.beginPath(); bCtx.moveTo(x, y); bCtx.lineTo(x2, y2); bCtx.stroke();
    }
    cCtx.strokeStyle = `rgba(232,240,250,${0.26 + wFactor * 0.42})`;
    cCtx.lineWidth = 0.8 + rng() * 1.5;
    cCtx.beginPath(); cCtx.moveTo(x, y); cCtx.lineTo(x2, y2); cCtx.stroke();
    rCtx.strokeStyle = 'rgb(44,44,44)';
    rCtx.lineWidth = 2.0;
    rCtx.beginPath(); rCtx.moveTo(x, y); rCtx.lineTo(x2, y2); rCtx.stroke();
    mCtx.strokeStyle = 'rgb(250,250,250)';
    mCtx.lineWidth = 2.0;
    mCtx.beginPath(); mCtx.moveTo(x, y); mCtx.lineTo(x2, y2); mCtx.stroke();
  }

  const bundle = {
    map: configureTexture(colorCanvas, { color: true, maxAnisotropy }),
    normalMap: heightCanvasToNormalMap(bumpCanvas, 2.6, { maxAnisotropy }),
    bumpMap: configureTexture(bumpCanvas, { maxAnisotropy }),
    roughnessMap: configureTexture(roughCanvas, { maxAnisotropy }),
    metalnessMap: configureTexture(metalCanvas, { maxAnisotropy }),
  };
  weatheredCache.set(bucket, bundle);
  return bundle;
}

export function createDarkFrameTextures(maxAnisotropy = 4) {
  if (darkFrameCache) return darkFrameCache;
  const size = 512;
  const rng = mulberry32(4117);
  const colorCanvas = makeCanvas(size, size);
  const bumpCanvas = makeCanvas(size, size);
  const roughCanvas = makeCanvas(size, size);
  const cCtx = colorCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');

  cCtx.fillStyle = '#232933';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#929292';
  rCtx.fillRect(0, 0, size, size);

  // Forged/cast micro-grain noise
  for (let i = 0; i < 650; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 3 + rng() * 14;
    const bright = rng() > 0.5;
    cCtx.fillStyle = bright ? 'rgba(92,102,118,0.08)' : 'rgba(8,10,14,0.12)';
    cCtx.beginPath(); cCtx.arc(x, y, r, 0, Math.PI * 2); cCtx.fill();
    bCtx.fillStyle = bright ? 'rgba(155,155,155,0.2)' : 'rgba(105,105,105,0.2)';
    bCtx.beginPath(); bCtx.arc(x, y, r * 0.7, 0, Math.PI * 2); bCtx.fill();
    rCtx.fillStyle = bright ? 'rgba(180,180,180,0.22)' : 'rgba(95,95,95,0.22)';
    rCtx.beginPath(); rCtx.arc(x, y, r, 0, Math.PI * 2); rCtx.fill();
  }

  // Structural ribs & recessed channels
  for (let y = 32; y < size; y += 64) {
    cCtx.fillStyle = 'rgba(10,12,16,0.45)';
    cCtx.fillRect(0, y, size, 8);
    cCtx.fillStyle = 'rgba(110,122,140,0.18)';
    cCtx.fillRect(0, y + 8, size, 3);
    bCtx.fillStyle = '#383838';
    bCtx.fillRect(0, y, size, 8);
    bCtx.fillStyle = '#bdbdbd';
    bCtx.fillRect(0, y + 8, size, 4);
  }

  // Countersunk fastener holes
  for (let y = 16; y < size; y += 64) {
    for (let x = 32; x < size; x += 64) {
      cCtx.fillStyle = 'rgba(8,10,14,0.65)';
      cCtx.beginPath(); cCtx.arc(x, y, 5.5, 0, Math.PI * 2); cCtx.fill();
      bCtx.fillStyle = '#262626';
      bCtx.beginPath(); bCtx.arc(x, y, 6.0, 0, Math.PI * 2); bCtx.fill();
      cCtx.fillStyle = '#4e5868';
      cCtx.beginPath(); cCtx.arc(x, y, 3.2, 0, Math.PI * 2); cCtx.fill();
      bCtx.fillStyle = '#c8c8c8';
      bCtx.beginPath(); bCtx.arc(x, y, 3.2, 0, Math.PI * 2); bCtx.fill();
    }
  }

  // Subtle edge scuffs
  for (let i = 0; i < 65; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const a = rng() * Math.PI * 2;
    const l = 12 + rng() * 48;
    cCtx.strokeStyle = 'rgba(145,158,176,0.22)';
    cCtx.lineWidth = 1.1;
    cCtx.beginPath(); cCtx.moveTo(x, y); cCtx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); cCtx.stroke();
    rCtx.strokeStyle = 'rgb(60,60,60)';
    rCtx.lineWidth = 1.5;
    rCtx.beginPath(); rCtx.moveTo(x, y); rCtx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); rCtx.stroke();
  }

  darkFrameCache = {
    map: configureTexture(colorCanvas, { color: true, repeatX: 2, repeatY: 2, maxAnisotropy }),
    normalMap: heightCanvasToNormalMap(bumpCanvas, 2.2, { repeatX: 2, repeatY: 2, maxAnisotropy }),
    roughnessMap: configureTexture(roughCanvas, { repeatX: 2, repeatY: 2, maxAnisotropy }),
  };
  return darkFrameCache;
}

export function createMachinedSteelTextures(maxAnisotropy = 4) {
  if (machinedSteelCache) return machinedSteelCache;
  const size = 512;
  const rng = mulberry32(5189);
  const colorCanvas = makeCanvas(size, size);
  const bumpCanvas = makeCanvas(size, size);
  const roughCanvas = makeCanvas(size, size);
  const cCtx = colorCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');

  cCtx.fillStyle = '#9ba5b3';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#626262';
  rCtx.fillRect(0, 0, size, size);

  // Dense parallel CNC grinding / lathe striations
  for (let y = 0; y < size; y += 2) {
    const shade = (rng() - 0.5) * 32;
    cCtx.strokeStyle = shade > 0 ? `rgba(235,242,252,${shade / 160})` : `rgba(38,44,54,${-shade / 150})`;
    cCtx.lineWidth = 1.1;
    cCtx.beginPath(); cCtx.moveTo(0, y); cCtx.lineTo(size, y); cCtx.stroke();

    const bv = Math.round(128 + shade * 1.4);
    bCtx.strokeStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.lineWidth = 1.1;
    bCtx.beginPath(); bCtx.moveTo(0, y); bCtx.lineTo(size, y); bCtx.stroke();

    const rv = Math.round(96 + shade * 0.8);
    rCtx.strokeStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.lineWidth = 1.1;
    rCtx.beginPath(); rCtx.moveTo(0, y); rCtx.lineTo(size, y); rCtx.stroke();
  }

  // Subtle heat-tempered straw/blue sheen streaks
  for (let i = 0; i < 6; i++) {
    const gy = rng() * size;
    const h = 24 + rng() * 48;
    const g = cCtx.createLinearGradient(0, gy - h, 0, gy + h);
    const col = i % 2 === 0 ? 'rgba(196,158,92,0.12)' : 'rgba(92,130,185,0.10)';
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.5, col);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    cCtx.fillStyle = g;
    cCtx.fillRect(0, gy - h, size, h * 2);
  }

  // Sharp contact wear scratches
  for (let i = 0; i < 95; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const a = (rng() - 0.5) * 0.65;
    const l = 25 + rng() * 140;
    cCtx.strokeStyle = 'rgba(248,252,255,0.38)';
    cCtx.lineWidth = 0.7 + rng() * 1.1;
    cCtx.beginPath(); cCtx.moveTo(x, y); cCtx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); cCtx.stroke();
    bCtx.strokeStyle = '#4a4a4a';
    bCtx.lineWidth = 1.2;
    bCtx.beginPath(); bCtx.moveTo(x, y); bCtx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); bCtx.stroke();
    rCtx.strokeStyle = '#2e2e2e';
    rCtx.lineWidth = 1.5;
    rCtx.beginPath(); rCtx.moveTo(x, y); rCtx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); rCtx.stroke();
  }

  machinedSteelCache = {
    map: configureTexture(colorCanvas, { color: true, maxAnisotropy }),
    normalMap: heightCanvasToNormalMap(bumpCanvas, 1.9, { maxAnisotropy }),
    roughnessMap: configureTexture(roughCanvas, { maxAnisotropy }),
  };
  return machinedSteelCache;
}

export function createTireTreadTextures(wheelStyle = 'foamFilled', maxAnisotropy = 4) {
  const key = wheelStyle || 'foamFilled';
  if (tireTreadCache.has(key)) return tireTreadCache.get(key);

  const w = 512;
  const h = 256;
  const rng = mulberry32(key === 'steelCleat' ? 7301 : 7351);
  const colorCanvas = makeCanvas(w, h);
  const bumpCanvas = makeCanvas(w, h);
  const roughCanvas = makeCanvas(w, h);
  const cCtx = colorCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');

  if (key === 'steelCleat') {
    cCtx.fillStyle = '#282d35';
    cCtx.fillRect(0, 0, w, h);
    bCtx.fillStyle = '#383838';
    bCtx.fillRect(0, 0, w, h);
    rCtx.fillStyle = '#a8a8a8';
    rCtx.fillRect(0, 0, w, h);

    // Cast-iron tank track links with raised steel grouser cleats & hinge pins
    for (let x = 0; x < w; x += 64) {
      cCtx.fillStyle = '#3a424e';
      cCtx.fillRect(x + 4, 8, 56, h - 16);
      bCtx.fillStyle = '#929292';
      bCtx.fillRect(x + 4, 8, 56, h - 16);

      // Raised grouser cleats
      cCtx.fillStyle = '#6c7788';
      cCtx.fillRect(x + 12, 14, 18, h - 28);
      cCtx.fillRect(x + 38, 14, 14, h - 28);
      bCtx.fillStyle = '#f0f0f0';
      bCtx.fillRect(x + 12, 14, 18, h - 28);
      bCtx.fillRect(x + 38, 14, 14, h - 28);
      rCtx.fillStyle = '#4c4c4c';
      rCtx.fillRect(x + 12, 14, 18, h - 28);

      // Hinge pin recesses
      cCtx.fillStyle = '#14171c';
      cCtx.fillRect(x, 0, 5, h);
      bCtx.fillStyle = '#1c1c1c';
      bCtx.fillRect(x, 0, 5, h);
    }
    const bundle = {
      map: configureTexture(colorCanvas, { color: true, repeatX: 2, repeatY: 2, maxAnisotropy }),
      normalMap: heightCanvasToNormalMap(bumpCanvas, 3.2, { repeatX: 2, repeatY: 2, maxAnisotropy }),
      roughnessMap: configureTexture(roughCanvas, { repeatX: 2, repeatY: 2, maxAnisotropy }),
    };
    tireTreadCache.set(key, bundle);
    return bundle;
  }

  // Deep chevron off-road rubber tread lugs
  cCtx.fillStyle = '#14171c';
  cCtx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#242424';
  bCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#dedede';
  rCtx.fillRect(0, 0, w, h);

  // Vulcanized rubber micro-grain
  for (let i = 0; i < 650; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const v = 18 + Math.floor(rng() * 20);
    cCtx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
    cCtx.fillRect(x, y, 3, 2);
  }

  const step = 48;
  for (let x = -64; x < w + 64; x += step) {
    // Upper chevron lug
    cCtx.fillStyle = '#252a32';
    cCtx.beginPath();
    cCtx.moveTo(x, 12); cCtx.lineTo(x + 26, 12); cCtx.lineTo(x + 50, h * 0.46); cCtx.lineTo(x + 24, h * 0.46);
    cCtx.closePath(); cCtx.fill();
    bCtx.fillStyle = '#ececec';
    bCtx.beginPath();
    bCtx.moveTo(x, 12); bCtx.lineTo(x + 26, 12); bCtx.lineTo(x + 50, h * 0.46); bCtx.lineTo(x + 24, h * 0.46);
    bCtx.closePath(); bCtx.fill();
    rCtx.fillStyle = '#b4b4b4';
    rCtx.beginPath();
    rCtx.moveTo(x, 12); rCtx.lineTo(x + 26, 12); rCtx.lineTo(x + 50, h * 0.46); rCtx.lineTo(x + 24, h * 0.46);
    rCtx.closePath(); rCtx.fill();

    // Lower chevron lug
    cCtx.beginPath();
    cCtx.moveTo(x + 24, h * 0.54); cCtx.lineTo(x + 50, h * 0.54); cCtx.lineTo(x + 26, h - 12); cCtx.lineTo(x, h - 12);
    cCtx.closePath(); cCtx.fill();
    bCtx.beginPath();
    bCtx.moveTo(x + 24, h * 0.54); bCtx.lineTo(x + 50, h * 0.54); bCtx.lineTo(x + 26, h - 12); bCtx.lineTo(x, h - 12);
    bCtx.closePath(); bCtx.fill();
    rCtx.beginPath();
    rCtx.moveTo(x + 24, h * 0.54); rCtx.lineTo(x + 50, h * 0.54); rCtx.lineTo(x + 26, h - 12); rCtx.lineTo(x, h - 12);
    rCtx.closePath(); rCtx.fill();
  }

  // Subtle dusty arena scuffing on lug surfaces
  for (let i = 0; i < 160; i++) {
    cCtx.fillStyle = `rgba(92,96,102,${0.08 + rng() * 0.14})`;
    cCtx.fillRect(rng() * w, rng() * h, 4 + rng() * 14, 2 + rng() * 5);
  }

  const bundle = {
    map: configureTexture(colorCanvas, { color: true, repeatX: 3, repeatY: 1, maxAnisotropy }),
    normalMap: heightCanvasToNormalMap(bumpCanvas, 3.0, { repeatX: 3, repeatY: 1, maxAnisotropy }),
    roughnessMap: configureTexture(roughCanvas, { repeatX: 3, repeatY: 1, maxAnisotropy }),
  };
  tireTreadCache.set(key, bundle);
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
