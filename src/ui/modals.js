import { encodeBotBuild, decodeBotBuild, renderBuildQR } from '../config/share.js';
import { getLeaderboard, clearRecords } from '../config/history.js';
import { renderTelemetryGraph } from './telemetry.js';

export class ModalsUI {
  constructor({ configs, settings, inputManager, audio, perf, onImportBuild, onApplySettings, onStartTourneyBout, onPauseAction, onVictoryAction }) {
    this.configs = configs;
    this.settings = settings;
    this.inputManager = inputManager;
    this.audio = audio;
    this.perf = perf;
    this.onImportBuild = onImportBuild;
    this.onApplySettings = onApplySettings;
    this.onStartTourneyBout = onStartTourneyBout;
    this.onPauseAction = onPauseAction;
    this.onVictoryAction = onVictoryAction;

    this.victoryDialog = document.getElementById('victory-dialog');
    this.pauseDialog = document.getElementById('pause-dialog');
    this.shareDialog = document.getElementById('share-dialog');
    this.settingsDialog = document.getElementById('settings-dialog');
    this.tourneyDialog = document.getElementById('tourney-dialog');
    this.recordsDialog = document.getElementById('records-dialog');
    this.pitcrewDialog = document.getElementById('pitcrew-dialog');
    this._pitTimerId = null;

    this._bindAll();
  }

  _bindAll() {
    this.pauseDialog.addEventListener('close', () => {
      const val = this.pauseDialog.returnValue;
      this.pauseDialog.returnValue = '';
      this.onPauseAction?.(val);
    });

    this.victoryDialog.addEventListener('close', () => {
      const val = this.victoryDialog.returnValue;
      this.victoryDialog.returnValue = '';
      this.onVictoryAction?.(val);
    });

    // Share / QR dialog
    document.getElementById('share-copy-btn').addEventListener('click', () => {
      const ta = document.getElementById('share-code-out');
      navigator.clipboard?.writeText(ta.value).catch(() => {});
      document.getElementById('share-status').textContent = 'Build code copied!';
    });
    document.getElementById('share-import-btn').addEventListener('click', () => {
      const raw = document.getElementById('share-code-in').value;
      try {
        const decoded = decodeBotBuild(raw);
        this.onImportBuild?.(decoded);
        document.getElementById('share-status').textContent = `Imported ${decoded.name}!`;
      } catch (err) {
        document.getElementById('share-status').textContent = `Import failed: ${err.message}`;
      }
    });

    // Settings / Volume Mixer / Remapping
    const bindSlider = (id, path, outId, pct = true) => {
      const el = document.getElementById(id);
      const out = document.getElementById(outId);
      if (!el) return;
      el.addEventListener('input', () => {
        const val = Number(el.value);
        if (out) out.textContent = pct ? `${Math.round(val * 100)}%` : val.toFixed(2);
        if (path.startsWith('mix.')) {
          const k = path.slice(4);
          this.settings.audioMix[k] = val;
          this.audio.setMix(this.settings.audioMix);
        } else {
          this.settings[path] = val;
        }
        this.onApplySettings?.(this.settings);
      });
    };

    bindSlider('mix-master', 'mix.master', 'mix-master-out');
    bindSlider('mix-weapons', 'mix.weapons', 'mix-weapons-out');
    bindSlider('mix-flames', 'mix.flames', 'mix-flames-out');
    bindSlider('mix-crowd', 'mix.uiCrowd', 'mix-crowd-out');
    bindSlider('set-analog-curve', 'analogCurve', 'set-analog-curve-out', false);

    for (const [id, key] of [
      ['set-tier', 'graphicsTier'],
      ['set-split', 'splitScreen'],
      ['set-palette', 'colorblindPalette'],
      ['set-touch', 'touchControls'],
    ]) {
      const el = document.getElementById(id);
      el?.addEventListener('change', () => {
        this.settings[key] = el.value;
        this.onApplySettings?.(this.settings);
      });
    }

    for (const [id, key] of [
      ['set-drs', 'drsEnabled'],
      ['set-worker', 'workerPhysics'],
      ['set-slowmo', 'slowMoFinisher'],
      ['set-kb-assist', 'keyboardAssist'],
      ['set-debug-hud', 'debugHud'],
      ['set-announcer', 'announcerEnabled'],
      ['set-lowstim', 'lowStimulus'],
    ]) {
      const el = document.getElementById(id);
      el?.addEventListener('change', () => {
        this.settings[key] = el.checked;
        this.onApplySettings?.(this.settings);
      });
    }

    document.getElementById('remap-reset-btn').addEventListener('click', () => {
      this.inputManager.resetBindings();
      this._renderRemapRows();
    });

    // Clear records
    document.getElementById('records-clear-btn').addEventListener('click', () => {
      clearRecords();
      this.openRecords();
    });

    // Pause photo snapshot & spark-freeze Photo Mode shortcuts
    document.getElementById('pause-photo-btn')?.addEventListener('click', () => { this.pauseDialog.close('photo'); });
    document.getElementById('pause-snap-btn')?.addEventListener('click', () => this.onPauseAction?.('snapshot'));
    document.getElementById('pause-scrub-btn')?.addEventListener('click', () => this.onPauseAction?.('scrub'));
  }

  async openShare(activeConfig) {
    const code = encodeBotBuild(activeConfig);
    document.getElementById('share-code-out').value = code;
    document.getElementById('share-status').textContent = `Sharing ${activeConfig.name}`;
    try {
      await renderBuildQR(document.getElementById('share-qr-canvas'), activeConfig);
    } catch {
      document.getElementById('share-status').textContent = 'QR render unavailable (code ready to copy)';
    }
    this.shareDialog.showModal();
  }

  openSettings() {
    document.getElementById('mix-master').value = String(this.settings.audioMix.master);
    document.getElementById('mix-master-out').textContent = `${Math.round(this.settings.audioMix.master * 100)}%`;
    document.getElementById('mix-weapons').value = String(this.settings.audioMix.weapons);
    document.getElementById('mix-weapons-out').textContent = `${Math.round(this.settings.audioMix.weapons * 100)}%`;
    document.getElementById('mix-flames').value = String(this.settings.audioMix.flames);
    document.getElementById('mix-flames-out').textContent = `${Math.round(this.settings.audioMix.flames * 100)}%`;
    document.getElementById('mix-crowd').value = String(this.settings.audioMix.uiCrowd);
    document.getElementById('mix-crowd-out').textContent = `${Math.round(this.settings.audioMix.uiCrowd * 100)}%`;
    document.getElementById('set-analog-curve').value = String(this.settings.analogCurve);
    document.getElementById('set-analog-curve-out').textContent = this.settings.analogCurve.toFixed(2);
    document.getElementById('set-tier').value = this.settings.graphicsTier;
    document.getElementById('set-split').value = this.settings.splitScreen;
    document.getElementById('set-palette').value = this.settings.colorblindPalette;
    document.getElementById('set-drs').checked = this.settings.drsEnabled;
    document.getElementById('set-worker').checked = this.settings.workerPhysics;
    document.getElementById('set-slowmo').checked = this.settings.slowMoFinisher;
    document.getElementById('set-kb-assist').checked = this.settings.keyboardAssist;
    document.getElementById('set-debug-hud').checked = this.settings.debugHud;
    document.getElementById('set-announcer').checked = this.settings.announcerEnabled;
    document.getElementById('set-lowstim').checked = this.settings.lowStimulus;
    document.getElementById('set-touch').value = this.settings.touchControls || 'auto';
    this._renderRemapRows();
    this.settingsDialog.showModal();
  }

  _renderRemapRows() {
    const actions = [
      ['forward', 'Drive Fwd'], ['backward', 'Drive Rev'], ['left', 'Steer L'], ['right', 'Steer R'],
      ['primary', 'Weapon'], ['secondary', 'Flame/Boost'], ['srimech', 'Srimech'], ['tagSwap', 'Tag Swap'],
    ];
    for (const pid of ['p1', 'p2']) {
      const container = document.getElementById(`remap-${pid}`);
      container.innerHTML = '';
      for (const [act, label] of actions) {
        const row = document.createElement('div');
        row.className = 'remap-row';
        const lbl = document.createElement('span');
        lbl.textContent = label;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'remap-btn';
        btn.textContent = this.inputManager.bindings[pid][act];
        btn.addEventListener('click', () => {
          btn.textContent = 'PRESS KEY…';
          btn.classList.add('listening');
          this.inputManager.captureNextKey((code) => {
            this.inputManager.setBinding(pid, act, code);
            btn.textContent = code;
            btn.classList.remove('listening');
          });
        });
        row.append(lbl, btn);
        container.appendChild(row);
      }
    }
  }

  openTournament(tournament, champion = null) {
    const body = document.getElementById('tourney-bracket');
    body.innerHTML = '';
    tournament.rounds.forEach((round, rIdx) => {
      const col = document.createElement('div');
      col.className = 'bracket-round';
      const title = document.createElement('h3');
      title.className = 'mini-label';
      title.textContent = rIdx === tournament.rounds.length - 1 ? 'FINAL' : `ROUND ${rIdx + 1}`;
      col.appendChild(title);
      for (const m of round) {
        const card = document.createElement('div');
        card.className = 'bracket-match';
        const aName = m.a ? m.a.name : 'TBD';
        const bName = m.b ? m.b.name : 'TBD';
        card.innerHTML = `<span class="${m.winner && m.winner === m.a ? 'b-win' : ''}">${aName}</span><span class="b-vs">VS</span><span class="${m.winner && m.winner === m.b ? 'b-win' : ''}">${bName}</span>`;
        col.appendChild(card);
      }
      body.appendChild(col);
    });
    const nextBtn = document.getElementById('tourney-start-btn');
    const champEl = document.getElementById('tourney-champ');
    if (champion) {
      champEl.textContent = `CHAMPION: ${champion.name}!`;
      champEl.hidden = false;
      nextBtn.hidden = true;
    } else {
      champEl.hidden = true;
      nextBtn.hidden = false;
      nextBtn.onclick = () => {
        this.tourneyDialog.close();
        this.onStartTourneyBout?.();
      };
    }
    this.tourneyDialog.showModal();
  }

  openRecords() {
    const { bots, recent } = getLeaderboard();
    const tbody = document.getElementById('records-tbody');
    tbody.innerHTML = bots.length
      ? bots
          .map(
            (b) => `<tr><td>${b.name}</td><td>${b.wins}</td><td>${b.losses}</td><td>${b.kos}</td><td>${b.sparks.toLocaleString()}</td><td>${b.fastestWinSec !== null ? `${b.fastestWinSec}s` : '—'}</td></tr>`,
          )
          .join('')
      : `<tr><td colspan="6" style="text-align:center;color:#6f7f94">NO MATCHES RECORDED YET</td></tr>`;
    const rList = document.getElementById('records-recent');
    rList.innerHTML = recent.slice(0, 6).map((r) => `<li><strong>${r.winner}</strong> def. ${r.winner === r.p1 ? r.p2 : r.p1} (${r.reason} · ${r.duration}s)</li>`).join('');
    this.recordsDialog.showModal();
  }

  openPause(disconnectMsg = null) {
    const banner = document.getElementById('pause-disconnect-msg');
    if (banner) {
      banner.hidden = !disconnectMsg;
      if (disconnectMsg) banner.textContent = disconnectMsg;
    }
    if (!this.pauseDialog.open) this.pauseDialog.showModal();
  }

  openPitCrew({ roundNum, p1Name, p2Name, p1Carry, p2Carry, p2IsHuman, onComplete }) {
    window.clearInterval(this._pitTimerId);
    const choices = {
      p1: 'wedge',
      p2: !p2IsHuman
        ? (p2Carry.leftShredded || p2Carry.rightShredded ? 'tires' : p2Carry.weaponUnbalanced ? 'spinner' : p2Carry.hp < p2Carry.maxHp * 0.65 ? 'wedge' : 'fuel')
        : 'wedge',
    };
    const repairOpts = [
      { id: 'wedge', label: 'Patch Front Wedge (+38% HP)' },
      { id: 'tires', label: 'Swap Shredded Tires' },
      { id: 'fuel', label: 'Refill Propane / Capacitor' },
      { id: 'spinner', label: 'Re-balance Spinner Tooth' },
    ];

    const renderSide = (id, name, carry, interactive) => {
      const box = document.getElementById(`pitcrew-${id}`);
      if (!box) return;
      const pills = [
        ['HP', Math.round((carry.hp / carry.maxHp) * 100)],
        ['FRONT', Math.round(carry.sections?.front ?? 100)],
        ['L-DRV', Math.round(carry.sections?.left ?? 100)],
        ['R-DRV', Math.round(carry.sections?.right ?? 100)],
        ['WPN', Math.round(carry.sections?.weapon ?? 100)],
        ['FUEL', Math.round(((carry.fuel ?? carry.fuelMax) / Math.max(1, carry.fuelMax)) * 100)],
      ]
        .map(([k, v]) => `<span class="pit-pill ${v < 50 ? 'bad' : ''}">${k} ${v}%</span>`)
        .join('');
      box.innerHTML = `
        <h2 class="section-heading ${id === 'p1' ? 'p1-color' : 'p2-color'}">${name}</h2>
        <div class="pit-sub-pills">${pills}</div>
        <div class="pit-repair-list">
          ${repairOpts
            .map(
              (o) => `<button type="button" class="pit-repair-btn ${choices[id] === o.id ? 'selected' : ''}" data-side="${id}" data-rep="${o.id}" ${interactive ? '' : 'disabled'}>${o.label}</button>`,
            )
            .join('')}
        </div>
      `;
      if (interactive) {
        box.querySelectorAll('.pit-repair-btn').forEach((btn) => {
          btn.addEventListener('click', () => {
            choices[id] = btn.dataset.rep;
            box.querySelectorAll('.pit-repair-btn').forEach((b) => b.classList.toggle('selected', b === btn));
          });
        });
      }
    };

    document.getElementById('pitcrew-kicker').textContent = `BETWEEN ROUNDS — NEXT: ROUND ${roundNum}`;
    renderSide('p1', p1Name, p1Carry, true);
    renderSide('p2', p2Name, p2Carry, p2IsHuman);

    let remain = 15;
    const cdEl = document.getElementById('pitcrew-countdown');
    cdEl.textContent = `${remain}s`;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      window.clearInterval(this._pitTimerId);
      if (this.pitcrewDialog.open) this.pitcrewDialog.close();
      onComplete?.({ p1: choices.p1, p2: choices.p2 });
    };

    document.getElementById('pitcrew-ready-btn').onclick = finish;
    this._pitTimerId = window.setInterval(() => {
      remain--;
      cdEl.textContent = `${Math.max(0, remain)}s`;
      if (remain <= 0) finish();
    }, 1000);
    if (!this.pitcrewDialog.open) this.pitcrewDialog.showModal();
  }

  openVictory(data, mode, hasReplay) {
    document.getElementById('victory-reason').textContent = data.reason;
    document.getElementById('victory-title').textContent = data.winnerId === 'draw' ? 'MATCH DRAW!' : `${data.winnerName} WINS`;
    const mins = Math.floor(data.duration / 60);
    const secs = Math.floor(data.duration % 60);
    document.getElementById('stat-time').textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    document.getElementById('stat-sparks').textContent = data.sparksTotal.toLocaleString();
    document.getElementById('stat-maxhit').textContent = String(data.maxHit);
    document.getElementById('stat-flamedmg').textContent = String(data.flameDamage);
    document.getElementById('stat-crits').textContent = String(data.critHits);

    // Judge's Decision Breakdown Scorecard
    const sc = data.scorecard;
    const scEl = document.getElementById('judge-scorecard');
    if (sc && scEl) {
      scEl.innerHTML = `
        <div><strong>P1</strong><span>DMG ${sc.p1.damage} · AGG ${sc.p1.aggression} · CTRL ${sc.p1.control} · STY ${sc.p1.style} = <b>${sc.p1.total}</b></span></div>
        <div><strong>P2</strong><span>DMG ${sc.p2.damage} · AGG ${sc.p2.aggression} · CTRL ${sc.p2.control} · STY ${sc.p2.style} = <b>${sc.p2.total}</b></span></div>`;
    }

    renderTelemetryGraph(document.getElementById('victory-graph-canvas'), data.timeline || []);
    document.getElementById('victory-replay-btn').hidden = !hasReplay;

    const nextWaveBtn = document.getElementById('victory-next-btn');
    if (mode === 'SURVIVAL' && data.winnerId === 'p1') {
      nextWaveBtn.hidden = false;
      nextWaveBtn.textContent = 'NEXT WAVE';
    } else if (mode === 'TOURNAMENT') {
      nextWaveBtn.hidden = false;
      nextWaveBtn.textContent = 'BRACKET';
    } else {
      nextWaveBtn.hidden = true;
    }

    if (!this.victoryDialog.open) this.victoryDialog.showModal();
  }
}
