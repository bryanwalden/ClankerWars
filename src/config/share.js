import QRCode from 'qrcode';
import { sanitizeConfig, DEFAULT_CONFIGS } from './parts.js';

function toBase64Url(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64) {
  const norm = b64.replace(/-/g, '+').replace(/_/g, '/');
  const padded = norm + '==='.slice((norm.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function packConfig(config) {
  const clean = sanitizeConfig(config, DEFAULT_CONFIGS.p1);
  return {
    n: clean.name,
    wc: clean.weightClass,
    c: clean.chassis,
    a: clean.armor,
    w: clean.weapon,
    u: clean.utility,
    sr: clean.srimech,
    ws: clean.wheelStyle,
    tg: clean.toothGeom,
    at: [clean.armorThickness.front, clean.armorThickness.side, clean.armorThickness.rear],
    pb: clean.powerBalance,
    d: clean.decal,
    dn: clean.decalNumber,
    dt: clean.decalText,
    cc: clean.chassisColor,
    ac: clean.accentColor,
    wt: clean.weathering,
  };
}

function unpackConfig(p) {
  const at = Array.isArray(p.at) ? p.at : [5, 5, 5];
  return sanitizeConfig(
    {
      name: p.n,
      weightClass: p.wc,
      chassis: p.c,
      armor: p.a,
      weapon: p.w,
      utility: p.u,
      srimech: p.sr,
      wheelStyle: p.ws,
      toothGeom: p.tg,
      armorThickness: { front: at[0], side: at[1], rear: at[2] },
      powerBalance: p.pb,
      decal: p.d,
      decalNumber: p.dn,
      decalText: p.dt,
      chassisColor: p.cc,
      accentColor: p.ac,
      weathering: p.wt,
    },
    DEFAULT_CONFIGS.p1,
  );
}

export function encodeBotBuild(config) {
  return `CW1-${toBase64Url(JSON.stringify(packConfig(config)))}`;
}

export function decodeBotBuild(input) {
  if (typeof input !== 'string') throw new Error('Invalid build code');
  let raw = input.trim();
  const urlMatch = raw.match(/[?&]build=([A-Za-z0-9\-_]+)/);
  if (urlMatch) raw = urlMatch[1];
  if (!raw.startsWith('CW1-')) throw new Error('Missing CW1- build prefix');
  return unpackConfig(JSON.parse(fromBase64Url(raw.slice(4))));
}

// ─── Async Ghost Challenge Codec (#vs=VS1-...) ───────────────────────────────
export function encodeGhostChallenge(config, aiDifficulty = 'VETERAN') {
  const diff = ['ROOKIE', 'VETERAN', 'APEX'].includes(aiDifficulty) ? aiDifficulty : 'VETERAN';
  const payload = { ...packConfig(config), ai: diff };
  return `VS1-${toBase64Url(JSON.stringify(payload))}`;
}

export function decodeGhostChallenge(input) {
  if (typeof input !== 'string') throw new Error('Invalid challenge code');
  let raw = input.trim();
  const hashMatch = raw.match(/#?vs=([A-Za-z0-9\-_]+)/);
  if (hashMatch) raw = hashMatch[1];
  if (!raw.startsWith('VS1-')) throw new Error('Missing VS1- challenge prefix');
  const p = JSON.parse(fromBase64Url(raw.slice(4)));
  const aiDifficulty = ['ROOKIE', 'VETERAN', 'APEX'].includes(p.ai) ? p.ai : 'VETERAN';
  return { config: unpackConfig(p), aiDifficulty };
}

export function buildChallengeUrl(config, aiDifficulty = 'VETERAN') {
  const code = encodeGhostChallenge(config, aiDifficulty);
  if (typeof window !== 'undefined' && /^https?:/.test(window.location.protocol)) {
    return `${window.location.origin}${window.location.pathname}#vs=${code}`;
  }
  return `#vs=${code}`;
}

export function checkHashGhostChallenge() {
  if (typeof window === 'undefined') return null;
  try {
    const hash = window.location.hash || '';
    if (!hash.includes('vs=')) return null;
    return decodeGhostChallenge(hash);
  } catch {
    return null;
  }
}

export async function renderBuildQR(canvas, config) {
  const code = encodeBotBuild(config);
  const canShareUrl = typeof window !== 'undefined' && /^https?:/.test(window.location.protocol);
  const payload = canShareUrl ? `${window.location.origin}${window.location.pathname}?build=${code}` : code;
  await QRCode.toCanvas(canvas, payload, {
    width: 196,
    margin: 2,
    color: { dark: '#0b0e14', light: '#f4f7fb' },
  });
  return { code, payload };
}

export function checkUrlImport() {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const build = params.get('build');
    if (!build) return null;
    return decodeBotBuild(build);
  } catch {
    return null;
  }
}
