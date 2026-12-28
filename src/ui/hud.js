import * as THREE from 'three';
import { PART_ICONS, getPartBundle } from '../config/parts.js';
import { createPaperDollSVG, updatePaperDoll, renderRadar } from './telemetry.js';

export class HudUI {
  constructor({ onPause, onToggleMute, onCycleSplit }) {
    this.screen = document.getElementById('hud-screen');
    this.timerEl = document.getElementById('hud-timer');
    this.hazardEl = document.getElementById('hud-hazard-badge');
    this.sparksEl = document.getElementById('hud-sparks');
    this.comboEl = document.getElementById('hud-combo');
    this.countdownEl = document.getElementById('countdown-banner');
    this.calloutLayer = document.getElementById('callout-layer');
    this.toastEl = document.getElementById('toast-banner');
    this.radarCanvas = document.getElementById('radar-canvas');
    this.perfHudEl = document.getElementById('perf-hud');
    this.replayPillEl = document.getElementById('replay-pill');
    this.splitDivider = document.getElementById('split-divider');
    this.muteBtn = document.getElementById('hud-mute-btn');
    this.pauseBtn = document.getElementById('hud-pause-btn');
    this.splitBtn = document.getElementById('hud-split-btn');
    this.p1Prompt = document.getElementById('hud-p1-prompt');
    this.p2Prompt = document.getElementById('hud-p2-prompt');

    this.fighters = { p1: this._cacheFighter('p1'), p2: this._cacheFighter('p2') };
    this._projVec = new THREE.Vector3();
    this._toastTimer = null;

    this.muteBtn.addEventListener('click', () => this.setMuted(onToggleMute?.()));
    this.pauseBtn.addEventListener('click', () => onPause?.());
    this.splitBtn.addEventListener('click', () => onCycleSplit?.());
  }

  _cacheFighter(id) {
    return {
      name: document.getElementById(`hud-${id}-name`),
      pad: document.getElementById(`hud-${id}-pad`),
      dollWrap: document.getElementById(`hud-${id}-doll`),
      hpBar: document.getElementById(`hud-${id}-hp-bar`),
      hpLag: document.getElementById(`hud-${id}-hp-lag`),
      hpText: document.getElementById(`hud-${id}-hp-text`),
      wpnLabel: document.getElementById(`hud-${id}-wpn-label`),
      wpnBar: document.getElementById(`hud-${id}-wpn-bar`),
      wpnVal: document.getElementById(`hud-${id}-wpn-val`),
      utilLabel: document.getElementById(`hud-${id}-util-label`),
      utilBar: document.getElementById(`hud-${id}-util-bar`),
      utilVal: document.getElementById(`hud-${id}-util-val`),
      heatRow: document.getElementById(`hud-${id}-heat-row`),
      heatBar: document.getElementById(`hud-${id}-heat-bar`),
      heatVal: document.getElementById(`hud-${id}-heat-val`),
      icons: document.getElementById(`hud-${id}-icons`),
    };
  }

  initMatch(p1Config, p2Config, mode) {
    this._populateIcons('p1', p1Config);
    this._populateIcons('p2', p2Config);
    this.calloutLayer.innerHTML = '';
    this.mode = mode;
    this.setCountdown('');
    this.setReplayActive(false);
  }

  _populateIcons(id, config) {
    const f = this.fighters[id];
    const parts = getPartBundle(config);
    f.name.textContent = config.name;
    f.wpnLabel.textContent = parts.weapon.type === 'flipper' ? 'PSI CHARGE' : 'SPIN RPM';
    f.utilLabel.textContent = parts.utility.utilityType === 'flame' ? 'FLAME FUEL' : 'NITRO BOOST';
    f.dollWrap.innerHTML = createPaperDollSVG(id);
    const items = [parts.chassis, parts.armor, parts.weapon, parts.utility];
    f.icons.innerHTML = items.map((p) => `<span class="hud-part-chip" title="${p.name}">${PART_ICONS[p.id] || ''}<span>${p.shortName}</span></span>`).join('');
  }

  update(snapshot, arena, palette = 'standard') {
    if (!snapshot) return;
    const secs = Math.max(0, Math.ceil(snapshot.timer));
    this.timerEl.textContent = this.mode === 'SANDBOX' ? 'FREE' : `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;
    this.hazardEl.textContent = snapshot.hazardStatus;
    this.hazardEl.classList.toggle('hot', snapshot.hazardStatus !== 'HAZARDS ARMED');
    this.sparksEl.textContent = snapshot.sparksTotal.toLocaleString();
    if (snapshot.comboCount >= 2) {
      this.comboEl.hidden = false;
      this.comboEl.textContent = `x${snapshot.comboCount} COMBO`;
    } else {
      this.comboEl.hidden = true;
    }

    for (const id of ['p1', 'p2']) {
      const f = this.fighters[id];
      const d = snapshot[id];
      f.name.textContent = d.name;
      const hpPct = Math.max(0, Math.min(100, (d.hp / d.maxHp) * 100));
      const lagPct = Math.max(hpPct, Math.min(100, (d.displayHp / d.maxHp) * 100));
      f.hpBar.style.setProperty('--hp', `${hpPct.toFixed(1)}%`);
      f.hpLag.style.setProperty('--lag', `${lagPct.toFixed(1)}%`);
      f.hpText.textContent = `${Math.ceil(d.hp)} / ${d.maxHp}`;
      const wPct = Math.round(d.weaponCharge * 100);
      f.wpnBar.style.setProperty('--pct', `${wPct}%`);
      f.wpnVal.textContent = d.weaponType === 'flipper' ? `${wPct}%` : `${Math.round(d.weaponCharge * d.weaponMaxRpm)}`;
      const fPct = Math.round((d.fuel / d.fuelMax) * 100);
      f.utilBar.style.setProperty('--pct', `${fPct}%`);
      f.utilVal.textContent = `${fPct}%`;

      const heat = Math.round(d.heat || 0);
      f.heatBar.style.setProperty('--pct', `${heat}%`);
      f.heatVal.textContent = d.overheated ? 'HOT!' : `${heat}%`;
      f.heatRow.classList.toggle('heat-hot', heat >= 72 || d.overheated);

      updatePaperDoll(f.dollWrap, d.sections, palette);

      if (d.inputSource === 'gamepad') {
        const badge = d.padStyle === 'ps' ? 'PS' : 'XBOX';
        f.pad.textContent = `${badge} ${id === 'p1' ? '1' : '2'}`;
        f.pad.classList.add('connected');
      } else if (d.inputSource === 'ai') {
        f.pad.textContent = 'AI BOT';
        f.pad.classList.remove('connected');
      } else {
        f.pad.textContent = id === 'p1' ? 'KB: WASD' : 'KB: ARROWS';
        f.pad.classList.remove('connected');
      }
    }

    renderRadar(this.radarCanvas, snapshot, arena);

    const fmtPrompt = (id, d) => {
      if (d.inputSource === 'ai') return `${id.toUpperCase()}: AI OPPONENT`;
      if (d.inputSource === 'gamepad') {
        return d.padStyle === 'ps'
          ? `${id.toUpperCase()} [PS]: L-Stick · R2/✕ Weapon · L2/○ Flame · △ Srimech`
          : `${id.toUpperCase()} [XBOX]: L-Stick · RT/A Weapon · LT/B Flame · Y Srimech`;
      }
      return id === 'p1'
        ? `P1 [KB]: WASD · SPACE Weapon · SHIFT Flame/Boost · F Srimech${d.hasTagReserve ? ' · G Tag' : ''}`
        : `P2 [KB]: ARROWS · ENTER Weapon · CTRL Flame/Boost · / Srimech${d.hasTagReserve ? " · ' Tag" : ''}`;
    };
    this.p1Prompt.textContent = fmtPrompt('p1', snapshot.p1);
    this.p2Prompt.textContent = fmtPrompt('p2', snapshot.p2);
  }

  updateSplitDivider(mode) {
    this.splitDivider.hidden = mode === 'shared';
    this.splitDivider.className = `split-divider ${mode === 'splitV' ? 'vertical' : mode === 'splitH' ? 'horizontal' : ''}`;
  }

  updatePerfHud(visible, stats) {
    this.perfHudEl.hidden = !visible;
    if (!visible || !stats) return;
    this.perfHudEl.innerHTML =
      `FPS: <b>${stats.fps}</b> (${stats.frameMs}ms) · TIER: <b>${stats.tier}</b> · DRS: <b>${Math.round(stats.drsScale * 100)}%</b><br>` +
      `DRAWS: ${stats.drawCalls} · TRIS: ${(stats.triangles / 1000).toFixed(1)}k · PHYS: ${stats.physicsMs}ms<br>` +
      `SPARKS: ${stats.activeSparks} · FLAMES: ${stats.activeFlames} · ${stats.backend}`;
  }

  setBroadcastMode(on) {
    this.screen.classList.toggle('broadcast-mode', Boolean(on));
  }

  setReplayActive(on) {
    this.replayPillEl.hidden = !on;
  }

  showTaleOfTheTape(p1, p2) {
    const ov = document.getElementById('tape-overlay');
    const fill = (el, info) => {
      if (!el) return;
      el.innerHTML = `
        <h3>${info.name}</h3>
        <div class="tape-row"><span>WEIGHT</span><strong>${info.weight} kg</strong></div>
        <div class="tape-row"><span>WEAPON</span><strong>${info.weapon}</strong></div>
        <div class="tape-row"><span>PEAK ${info.isFlipper ? 'PSI' : 'RPM'}</span><strong>${info.peak}</strong></div>
        <div class="tape-row"><span>RECORD</span><strong>${info.record}</strong></div>
      `;
    };
    fill(document.getElementById('tape-p1'), p1);
    fill(document.getElementById('tape-p2'), p2);
    if (ov) ov.hidden = false;
  }

  hideTaleOfTheTape() {
    const ov = document.getElementById('tape-overlay');
    if (ov) ov.hidden = true;
  }

  spawnCallout(worldPos, text, kind, camera) {
    if (!camera || !worldPos) return;
    this._projVec.set(worldPos.x, worldPos.y + 0.45, worldPos.z).project(camera);
    const x = Math.max(12, Math.min(88, (this._projVec.x * 0.5 + 0.5) * 100));
    const y = Math.max(16, Math.min(78, (-this._projVec.y * 0.5 + 0.5) * 100));
    const el = document.createElement('div');
    el.className = `impact-callout ${kind || 'info'}`;
    el.textContent = text;
    el.style.insetInlineStart = `${x.toFixed(1)}%`;
    el.style.insetBlockStart = `${y.toFixed(1)}%`;
    this.calloutLayer.appendChild(el);
    window.setTimeout(() => el.remove(), 960);
  }

  setCountdown(text) { this.countdownEl.hidden = !text; if (text) this.countdownEl.textContent = text; }
  showToast(msg) {
    this.toastEl.textContent = msg; this.toastEl.hidden = false;
    window.clearTimeout(this._toastTimer);
    this._toastTimer = window.setTimeout(() => { this.toastEl.hidden = true; }, 3200);
  }
  setMuted(muted) { this.muteBtn.textContent = muted ? 'MUTE' : 'SFX'; }
  show() { this.screen.hidden = false; }
  hide() { this.screen.hidden = true; this.setCountdown(''); this.splitDivider.hidden = true; }
}
