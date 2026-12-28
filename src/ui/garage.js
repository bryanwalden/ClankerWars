import {
  WEIGHT_CLASSES,
  CHASSIS_OPTIONS,
  ARMOR_OPTIONS,
  WEAPON_OPTIONS,
  UTILITY_OPTIONS,
  SRIMECH_OPTIONS,
  WHEEL_STYLE_OPTIONS,
  TOOTH_OPTIONS,
  DECAL_OPTIONS,
  ARENA_THEMES,
  GAME_MODES,
  CHASSIS_SWATCHES,
  ACCENT_SWATCHES,
  PART_ICONS,
  computeBotStats,
  randomizeConfig,
} from '../config/parts.js';
import { RIVAL_PACK } from '../config/rivals.js';

export class GarageUI {
  constructor({
    configs,
    onChange,
    onStartMatch,
    onTestWeapon,
    onTestFlame,
    onToggleMute,
    onOpenShare,
    onOpenRecords,
    onOpenSettings,
    onGarageLightCycle,
    onToggleWireframe,
    onToggleCom,
    onTogglePhotoMode,
    onCapturePng,
    onExportStl,
    onCopyChallenge,
  }) {
    this.configs = configs;
    this.activeSlot = 'p1';
    this.onChange = onChange;
    this.onStartMatch = onStartMatch;
    this.onTestWeapon = onTestWeapon;
    this.onTestFlame = onTestFlame;
    this.onToggleMute = onToggleMute;

    this.screen = document.getElementById('garage-screen');
    this.partsTab = document.getElementById('tab-parts');
    this.tuningTab = document.getElementById('tab-tuning');
    this.rivalsTab = document.getElementById('tab-rivals');
    this.modeSelect = document.getElementById('mode-select');
    this.themeSelect = document.getElementById('theme-select');
    this.diffSelect = document.getElementById('ai-diff-select');
    this.nameInput = document.getElementById('bot-name-input');
    this.chassisSwatches = document.getElementById('chassis-swatches');
    this.accentSwatches = document.getElementById('accent-swatches');
    this.chassisPicker = document.getElementById('chassis-color-picker');
    this.accentPicker = document.getElementById('accent-color-picker');
    this.weatherSlider = document.getElementById('weathering-slider');
    this.weatherOut = document.getElementById('weathering-out');
    this.statBars = document.getElementById('stat-bars');
    this.capBadge = document.getElementById('weight-cap-badge');
    this.pad1El = document.getElementById('garage-pad-1');
    this.muteBtn = document.getElementById('garage-mute-btn');
    this.editP1Btn = document.getElementById('edit-p1');
    this.editP2Btn = document.getElementById('edit-p2');

    this._buildDropdowns();
    this._buildPartSelectors();
    this._buildTuningControls();
    this._buildRivalsList();
    this._buildSwatches(this.chassisSwatches, CHASSIS_SWATCHES, 'chassisColor');
    this._buildSwatches(this.accentSwatches, ACCENT_SWATCHES, 'accentColor');
    this._bindEvents({ onOpenShare, onOpenRecords, onOpenSettings, onGarageLightCycle, onToggleWireframe, onToggleCom, onTogglePhotoMode, onCapturePng, onExportStl, onCopyChallenge });
    this.syncUI();
  }

  _buildDropdowns() {
    this.modeSelect.innerHTML = GAME_MODES.map((m) => `<option value="${m.id}">${m.name}</option>`).join('');
    this.themeSelect.innerHTML = ARENA_THEMES.map((t) => `<option value="${t.id}">ARENA: ${t.shortName}</option>`).join('');
  }

  _buildPartSelectors() {
    const groups = [
      { key: 'chassis', title: 'CHASSIS BASE', list: CHASSIS_OPTIONS },
      { key: 'armor', title: 'ARMOR TYPE', list: ARMOR_OPTIONS },
      { key: 'weapon', title: 'PRIMARY WEAPON', list: WEAPON_OPTIONS },
      { key: 'utility', title: 'SECONDARY / UTILITY', list: UTILITY_OPTIONS },
      { key: 'srimech', title: 'SELF-RIGHTER (SRIMECH)', list: SRIMECH_OPTIONS },
      { key: 'wheelStyle', title: 'WHEEL / TREAD STYLE', list: WHEEL_STYLE_OPTIONS },
      { key: 'toothGeom', title: 'WEAPON TOOTH GEOMETRY', list: TOOTH_OPTIONS },
    ];
    this.partsTab.innerHTML = '';
    for (const g of groups) {
      const fieldset = document.createElement('fieldset');
      fieldset.className = 'part-fieldset';
      const legend = document.createElement('legend');
      legend.className = 'part-legend';
      legend.textContent = g.title;
      fieldset.appendChild(legend);
      const grid = document.createElement('div');
      grid.className = 'part-grid';
      for (const item of g.list) {
        const label = document.createElement('label');
        label.className = 'part-option';
        label.title = item.desc;
        const input = document.createElement('input');
        input.type = 'radio';
        input.className = 'part-radio';
        input.name = `part-${g.key}`;
        input.value = item.id;
        input.dataset.category = g.key;
        const iconWrap = document.createElement('span');
        iconWrap.className = 'part-svg';
        iconWrap.innerHTML = PART_ICONS[item.id] || '';
        const meta = document.createElement('span');
        meta.className = 'part-meta';
        meta.innerHTML = `<span class="part-name">${item.shortName}</span><span class="part-sub">${item.weight >= 0 ? '+' : ''}${item.weight}kg</span>`;
        label.append(input, iconWrap, meta);
        grid.appendChild(label);
      }
      fieldset.appendChild(grid);
      this.partsTab.appendChild(fieldset);
    }
  }

  _buildTuningControls() {
    this.tuningTab.innerHTML = `
      <fieldset class="part-fieldset">
        <legend class="part-legend">WEIGHT-CLASS RULESET</legend>
        <div class="part-grid" id="wc-grid">
          ${WEIGHT_CLASSES.map((wc) => `<label class="part-option"><input type="radio" class="part-radio" name="part-weightClass" value="${wc.id}" data-category="weightClass"><span class="part-meta"><span class="part-name">${wc.shortName}</span><span class="part-sub">CAP ${wc.capKg}kg</span></span></label>`).join('')}
        </div>
      </fieldset>
      <div class="panel-card">
        <h3 class="section-heading">ARMOR THICKNESS (1–10)</h3>
        <div class="slider-row"><label for="thick-front">FRONT PLATE</label><output id="thick-front-out">5</output></div>
        <input id="thick-front" class="steel-slider" type="range" min="1" max="10" step="1" value="5">
        <div class="slider-row"><label for="thick-side">SIDE PLATES</label><output id="thick-side-out">5</output></div>
        <input id="thick-side" class="steel-slider" type="range" min="1" max="10" step="1" value="5">
        <div class="slider-row"><label for="thick-rear">REAR PLATE</label><output id="thick-rear-out">5</output></div>
        <input id="thick-rear" class="steel-slider" type="range" min="1" max="10" step="1" value="5">
      </div>
      <div class="panel-card">
        <h3 class="section-heading">PROPANE vs. LiPo BATTERY</h3>
        <div class="slider-row"><label for="power-balance">PROPANE ◀</label><output id="power-balance-out">50/50</output><label for="power-balance">▶ LiPo</label></div>
        <input id="power-balance" class="steel-slider" type="range" min="0" max="100" step="5" value="50">
      </div>
      <div class="panel-card">
        <h3 class="section-heading">DECALS &amp; STENCILS</h3>
        <label class="field-row"><span>EMBLEM</span><select id="decal-select" class="steel-select">${DECAL_OPTIONS.map((d) => `<option value="${d.id}">${d.shortName}</option>`).join('')}</select></label>
        <label class="field-row"><span>NUMBER</span><input id="decal-num" class="bot-name-input" maxlength="3" style="max-inline-size:80px"></label>
        <label class="field-row"><span>TEXT PLATE</span><input id="decal-text" class="bot-name-input" maxlength="10" style="max-inline-size:130px"></label>
      </div>
    `;
  }

  _buildRivalsList() {
    this.rivalsTab.innerHTML = '';
    for (const r of RIVAL_PACK) {
      const card = document.createElement('div');
      card.className = 'rival-card';
      card.style.setProperty('--rival-col', r.config.chassisColor);
      card.innerHTML = `
        <div class="rival-head"><span>${r.config.name}</span><span class="rival-tag">${r.archetype.toUpperCase()}</span></div>
        <p class="rival-desc">${r.tagline}</p>
        <div class="rival-btns">
          <button type="button" class="mini-tool-btn" data-clone="${r.id}">CLONE TO SLOT</button>
          <button type="button" class="mini-tool-btn" data-fight="${r.id}">FIGHT NOW</button>
        </div>
      `;
      card.querySelector('[data-clone]').addEventListener('click', () => {
        this.configs[this.activeSlot] = structuredClone(r.config);
        this._emitChange(true);
      });
      card.querySelector('[data-fight]').addEventListener('click', () => {
        this.configs.p2 = structuredClone(r.config);
        this.configs.mode = '1P_AI';
        this._emitChange(false);
        this.onStartMatch?.();
      });
      this.rivalsTab.appendChild(card);
    }
  }

  _buildSwatches(container, swatches, field) {
    container.innerHTML = '';
    for (const sw of swatches) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'swatch-btn';
      btn.title = sw.name;
      btn.setAttribute('aria-label', `${field} ${sw.name}`);
      btn.style.setProperty('--swatch-color', sw.hex);
      btn.dataset.hex = sw.hex.toLowerCase();
      btn.addEventListener('click', () => {
        this.activeConfig[field] = sw.hex;
        this._emitChange(true);
      });
      container.appendChild(btn);
    }
  }

  _bindEvents(cbs) {
    // Dock Tab Switching
    document.querySelectorAll('.dock-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        const target = tab.dataset.tab;
        document.querySelectorAll('.dock-tab').forEach((t) => {
          const on = t.dataset.tab === target;
          t.classList.toggle('active', on);
          t.setAttribute('aria-selected', String(on));
        });
        this.partsTab.hidden = target !== 'parts';
        this.tuningTab.hidden = target !== 'tuning';
        this.rivalsTab.hidden = target !== 'rivals';
      });
    });

    this.partsTab.addEventListener('change', (e) => {
      if (e.target instanceof HTMLInputElement && e.target.dataset.category) {
        this.activeConfig[e.target.dataset.category] = e.target.value;
        this._emitChange(true);
      }
    });
    this.tuningTab.addEventListener('change', (e) => {
      if (e.target instanceof HTMLInputElement && e.target.dataset.category === 'weightClass') {
        this.activeConfig.weightClass = e.target.value;
        this._emitChange(true);
      }
    });

    const bindThick = (side) => {
      const el = document.getElementById(`thick-${side}`);
      el.addEventListener('input', () => {
        if (!this.activeConfig.armorThickness) this.activeConfig.armorThickness = { front: 5, side: 5, rear: 5 };
        this.activeConfig.armorThickness[side] = Number(el.value);
        this._emitChange(true);
      });
    };
    bindThick('front'); bindThick('side'); bindThick('rear');

    document.getElementById('power-balance').addEventListener('input', (e) => {
      this.activeConfig.powerBalance = Number(e.target.value);
      this._emitChange(false);
    });
    document.getElementById('decal-select').addEventListener('change', (e) => {
      this.activeConfig.decal = e.target.value;
      this._emitChange(true);
    });
    document.getElementById('decal-num').addEventListener('input', (e) => {
      this.activeConfig.decalNumber = e.target.value.toUpperCase().slice(0, 3);
      this._emitChange(true);
    });
    document.getElementById('decal-text').addEventListener('input', (e) => {
      this.activeConfig.decalText = e.target.value.toUpperCase().slice(0, 10);
      this._emitChange(true);
    });

    this.nameInput.addEventListener('input', () => {
      this.activeConfig.name = this.nameInput.value.toUpperCase().slice(0, 18) || (this.activeSlot === 'p1' ? 'IRON VIPER' : 'SAWBREAKER');
      this._emitChange(false);
    });
    this.chassisPicker.addEventListener('input', () => { this.activeConfig.chassisColor = this.chassisPicker.value; this._emitChange(true); });
    this.accentPicker.addEventListener('input', () => { this.activeConfig.accentColor = this.accentPicker.value; this._emitChange(true); });
    this.weatherSlider.addEventListener('input', () => {
      this.activeConfig.weathering = Number(this.weatherSlider.value);
      this._emitChange(true);
    });

    this.modeSelect.addEventListener('change', () => { this.configs.mode = this.modeSelect.value; this._emitChange(false); });
    this.themeSelect.addEventListener('change', () => { this.configs.arenaTheme = this.themeSelect.value; this._emitChange(false); });
    this.diffSelect.addEventListener('change', () => { this.configs.aiDifficulty = this.diffSelect.value; this._emitChange(false); });

    this.editP1Btn.addEventListener('click', () => { this.activeSlot = 'p1'; this.syncUI(); this.onChange?.(this.configs, 'p1', true); });
    this.editP2Btn.addEventListener('click', () => { this.activeSlot = 'p2'; this.syncUI(); this.onChange?.(this.configs, 'p2', true); });

    document.getElementById('btn-test-weapon').addEventListener('click', () => this.onTestWeapon?.());
    document.getElementById('btn-test-flame').addEventListener('click', () => this.onTestFlame?.());
    document.getElementById('btn-randomize').addEventListener('click', () => {
      this.configs[this.activeSlot] = randomizeConfig(this.activeConfig);
      this._emitChange(true);
    });
    document.getElementById('btn-enter-arena').addEventListener('click', () => this.onStartMatch?.());
    this.muteBtn.addEventListener('click', () => this.setMuted(this.onToggleMute?.()));

    document.getElementById('btn-share-qr').addEventListener('click', () => cbs.onOpenShare?.(this.activeConfig));
    document.getElementById('btn-records').addEventListener('click', () => cbs.onOpenRecords?.());
    document.getElementById('btn-settings').addEventListener('click', () => cbs.onOpenSettings?.());

    document.getElementById('cam-light-btn').addEventListener('click', (e) => {
      const lbl = cbs.onGarageLightCycle?.();
      if (lbl) e.target.textContent = `LIGHT: ${lbl.toUpperCase()}`;
    });
    document.getElementById('cam-wire-btn').addEventListener('click', (e) => {
      e.target.classList.toggle('active', Boolean(cbs.onToggleWireframe?.()));
    });
    document.getElementById('cam-com-btn').addEventListener('click', (e) => {
      e.target.classList.toggle('active', Boolean(cbs.onToggleCom?.()));
    });
    document.getElementById('cam-photo-btn').addEventListener('click', () => cbs.onTogglePhotoMode?.(true));
    document.getElementById('cam-snap-btn').addEventListener('click', () => cbs.onCapturePng?.());
    document.getElementById('btn-export-stl')?.addEventListener('click', () => cbs.onExportStl?.());
    document.getElementById('btn-copy-challenge')?.addEventListener('click', (e) => {
      const ok = cbs.onCopyChallenge?.();
      if (ok !== false) {
        const prev = e.target.textContent;
        e.target.textContent = 'LINK COPIED!';
        window.setTimeout(() => { e.target.textContent = prev; }, 1600);
      }
    });
  }

  get activeConfig() { return this.configs[this.activeSlot]; }
  _emitChange(rebuildBot = true) { this.syncUI(); this.onChange?.(this.configs, this.activeSlot, rebuildBot); }

  syncUI() {
    const cfg = this.activeConfig;
    this.modeSelect.value = this.configs.mode;
    this.themeSelect.value = this.configs.arenaTheme;
    this.diffSelect.value = this.configs.aiDifficulty;
    this.editP1Btn.classList.toggle('active', this.activeSlot === 'p1');
    this.editP2Btn.classList.toggle('active', this.activeSlot === 'p2');

    if (document.activeElement !== this.nameInput) this.nameInput.value = cfg.name;
    for (const key of ['chassis', 'armor', 'weapon', 'utility', 'srimech', 'wheelStyle', 'toothGeom']) {
      const r = this.partsTab.querySelector(`input[name="part-${key}"][value="${cfg[key]}"]`);
      if (r) r.checked = true;
    }
    const wcR = this.tuningTab.querySelector(`input[name="part-weightClass"][value="${cfg.weightClass || 'middleweight'}"]`);
    if (wcR) wcR.checked = true;

    const thick = cfg.armorThickness || { front: 5, side: 5, rear: 5 };
    for (const side of ['front', 'side', 'rear']) {
      document.getElementById(`thick-${side}`).value = String(thick[side]);
      document.getElementById(`thick-${side}-out`).textContent = String(thick[side]);
    }
    const pb = cfg.powerBalance ?? 50;
    document.getElementById('power-balance').value = String(pb);
    document.getElementById('power-balance-out').textContent = `${100 - pb}P / ${pb}E`;
    document.getElementById('decal-select').value = cfg.decal || 'hazard';
    if (document.activeElement !== document.getElementById('decal-num')) document.getElementById('decal-num').value = cfg.decalNumber || '';
    if (document.activeElement !== document.getElementById('decal-text')) document.getElementById('decal-text').value = cfg.decalText || '';

    this.chassisPicker.value = cfg.chassisColor;
    this.accentPicker.value = cfg.accentColor;
    this.weatherSlider.value = String(cfg.weathering);
    this.weatherSlider.style.setProperty('--progress', `${cfg.weathering}%`);
    this.weatherOut.textContent = `${cfg.weathering}%`;
    this.chassisSwatches.querySelectorAll('.swatch-btn').forEach((b) => b.classList.toggle('active', b.dataset.hex === cfg.chassisColor.toLowerCase()));
    this.accentSwatches.querySelectorAll('.swatch-btn').forEach((b) => b.classList.toggle('active', b.dataset.hex === cfg.accentColor.toLowerCase()));

    const stats = computeBotStats(cfg);
    this.capBadge.textContent = stats.overWeight ? `OVER ${stats.capKg}kg` : `${stats.weight}/${stats.capKg}kg`;
    this.capBadge.classList.toggle('over', stats.overWeight);

    const rows = [
      { label: 'WEIGHT', pct: stats.ratings.weight, text: `${stats.weight}kg`, start: '#64748b', end: '#cbd5e1' },
      { label: 'TOP SPEED', pct: stats.ratings.speed, text: `${stats.topSpeed}m/s`, start: '#0ea5e9', end: '#38e8ff' },
      { label: stats.weapon.type === 'flipper' ? 'RECHARGE' : 'SPIN-UP', pct: stats.ratings.spinUp, text: `${stats.spinUpTime}s`, start: '#f59e0b', end: '#fde047' },
      { label: 'ARMOR HP', pct: stats.ratings.armor, text: `${stats.maxHp}`, start: '#22c55e', end: '#8aff36' },
      { label: stats.utility.utilityType === 'flame' ? 'FLAME FUEL' : 'NITRO FUEL', pct: stats.ratings.fuel, text: `${stats.fuelMax}`, start: '#f97316', end: '#fb923c' },
      { label: 'FIREPOWER', pct: stats.ratings.firepower, text: `${stats.effectiveDamage}DMG`, start: '#ef4444', end: '#ff9c1a' },
      { label: 'BALANCE', pct: Math.round((stats.com.z + 0.5) * 100), text: stats.com.label, start: '#24d6ff', end: '#8aff36' },
    ];
    this.statBars.innerHTML = rows
      .map((r) => `<div class="stat-row"><span>${r.label}</span><div class="stat-track"><div class="stat-fill" style="--val:${r.pct}%;--bar-start:${r.start};--bar-end:${r.end}"></div></div><span class="stat-value">${r.text}</span></div>`)
      .join('');
  }

  updateGamepads(padInfo) {
    const count = padInfo?.length || 0;
    this.pad1El.textContent = count > 0 ? `PADS: ${count}` : 'PADS: KB';
    this.pad1El.classList.toggle('connected', count > 0);
  }
  setMuted(muted) { this.muteBtn.textContent = muted ? 'MUTE' : 'SFX'; }
  show() { this.screen.hidden = false; this.syncUI(); }
  hide() { this.screen.hidden = true; }
}
