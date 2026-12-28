function zoneColor(pct, palette) {
  if (palette === 'protanopia' || palette === 'deuteranopia') {
    if (pct > 65) return '#28d7ff';
    if (pct > 32) return '#ffd43b';
    return '#ff5e00';
  }
  if (pct > 65) return '#38ff7a';
  if (pct > 32) return '#ffbe26';
  return '#ff2e44';
}

export function createPaperDollSVG(id) {
  return `<svg class="paper-doll" id="doll-${id}" viewBox="0 0 60 66" aria-hidden="true">
    <rect data-part="weapon" x="14" y="3" width="32" height="10" rx="2" fill="#38ff7a" stroke="#0c1018" stroke-width="1.5"/>
    <polygon data-part="front" points="10,16 50,16 46,27 14,27" fill="#38ff7a" stroke="#0c1018" stroke-width="1.5"/>
    <rect data-part="left" x="4" y="22" width="9" height="28" rx="2" fill="#38ff7a" stroke="#0c1018" stroke-width="1.5"/>
    <rect data-part="right" x="47" y="22" width="9" height="28" rx="2" fill="#38ff7a" stroke="#0c1018" stroke-width="1.5"/>
    <rect data-part="core" x="15" y="28" width="30" height="20" rx="2" fill="#2c3544" stroke="#64748b" stroke-width="1"/>
    <rect data-part="rear" x="12" y="50" width="36" height="12" rx="2" fill="#38ff7a" stroke="#0c1018" stroke-width="1.5"/>
  </svg>`;
}

export function updatePaperDoll(el, sections, palette = 'standard') {
  if (!el || !sections) return;
  for (const key of ['weapon', 'front', 'left', 'right', 'rear']) {
    const node = el.querySelector(`[data-part="${key}"]`);
    if (node) node.setAttribute('fill', zoneColor(sections[key] ?? 100, palette));
  }
}

export function renderRadar(canvas, snapshot, arena) {
  if (!canvas || !snapshot || !arena) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const S = arena.halfSize * 2;
  const toX = (wx) => ((wx / S) + 0.5) * w;
  const toY = (wz) => ((wz / S) + 0.5) * h;

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(8, 12, 18, 0.9)';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(145, 168, 196, 0.25)';
  ctx.lineWidth = 1;
  ctx.strokeRect(1, 1, w - 2, h - 2);

  // Subtle crosshairs
  ctx.beginPath();
  ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2, h);
  ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2);
  ctx.stroke();

  // Opening Pit zone
  const px = toX(arena.pitPos.x);
  const py = toY(arena.pitPos.z);
  const pSize = (arena.pitHalf * 2 / S) * w;
  ctx.fillStyle = arena.pitState === 'OPEN' ? 'rgba(255, 45, 25, 0.78)' : arena.pitState === 'WARNING' ? 'rgba(255, 165, 25, 0.55)' : 'rgba(65, 72, 85, 0.4)';
  ctx.fillRect(px - pSize / 2, py - pSize / 2, pSize, pSize);

  // Killsaws
  for (const saw of arena.killsaws) {
    ctx.fillStyle = saw.state === 'ACTIVE' ? '#ff9c1a' : saw.state === 'WARNING' ? '#ffe066' : 'rgba(160,175,195,0.3)';
    ctx.beginPath();
    ctx.arc(toX(saw.pos.x), toY(saw.pos.z), saw.state === 'ACTIVE' ? 4.5 : 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Flame vents
  for (const v of arena.flameVents) {
    ctx.fillStyle = v.state === 'ACTIVE' ? '#ff4414' : v.state === 'WARNING' ? '#ff9944' : 'rgba(140,80,60,0.35)';
    ctx.beginPath();
    ctx.arc(toX(v.pos.x), toY(v.pos.z), v.state === 'ACTIVE' ? 4.5 : 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Bots with directional triangles
  const drawBot = (b, color) => {
    const bx = toX(b.pos.x);
    const by = toY(b.pos.z);
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(-b.yaw + Math.PI);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4.5, 5);
    ctx.lineTo(-4.5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };
  drawBot(snapshot.p1, '#24d6ff');
  drawBot(snapshot.p2, '#ff2e54');
}

export function renderTelemetryGraph(canvas, timeline = []) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#0b1017';
  ctx.fillRect(0, 0, w, h);

  // Horizontal grid lines
  ctx.strokeStyle = 'rgba(145,168,196,0.14)';
  ctx.lineWidth = 1;
  for (let i = 1; i <= 3; i++) {
    const y = (h * i) / 4;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
  }

  if (timeline.length < 2) {
    ctx.fillStyle = '#6f7f94';
    ctx.font = '12px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('MATCH TELEMETRY UNAVAILABLE', w / 2, h / 2);
    return;
  }

  const drawSeries = (key, color, dashed = false) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = dashed ? 1.4 : 2.2;
    if (dashed) ctx.setLineDash([4, 3]);
    ctx.beginPath();
    timeline.forEach((pt, idx) => {
      const x = (idx / (timeline.length - 1)) * (w - 16) + 8;
      const y = h - 8 - (Math.max(0, Math.min(100, pt[key])) / 100) * (h - 18);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.restore();
  };

  drawSeries('p1Hp', '#24d6ff');
  drawSeries('p2Hp', '#ff2e54');
  drawSeries('p1Rpm', 'rgba(255,170,29,0.65)', true);
  drawSeries('p1Heat', 'rgba(255,95,20,0.55)', true);
}
