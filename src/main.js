import * as THREE from 'three';
import { loadSavedConfigs, saveConfigs, computeBotStats } from './config/parts.js';
import { checkUrlImport, checkHashGhostChallenge, buildChallengeUrl } from './config/share.js';
import { recordMatchResult, getLeaderboard } from './config/history.js';
import { GameRenderer } from './engine/renderer.js';
import { PerformanceManager } from './engine/perf.js';
import { SparkEngine } from './engine/sparks.js';
import { FireEngine } from './engine/fire.js';
import { SoundEngine } from './engine/audio.js';
import { AnnouncerEngine } from './engine/announcer.js';
import { Arena } from './game/arena.js';
import { buildBotVisuals } from './game/botBuilder.js';
import { exportBotToSTL } from './game/stlExport.js';
import { CameraRig } from './game/camera.js';
import { InputManager } from './game/input.js';
import { BotAI } from './game/ai.js';
import { CombatEngine, applyPitRepair } from './game/combat.js';
import { InstantReplayBuffer } from './game/replay.js';
import { TournamentManager, SurvivalManager } from './game/modes.js';
import { GarageUI } from './ui/garage.js';
import { HudUI } from './ui/hud.js';
import { ModalsUI } from './ui/modals.js';
import { CrowdControlUI } from './ui/crowd.js';
import { TouchControlsUI } from './ui/touch.js';

// Register optional Service Worker for offline repeat visits (HTTP/HTTPS only)
if ('serviceWorker' in navigator && /^https?:/.test(window.location.protocol)) {
  window.addEventListener('load', () => {
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      reg.update().catch(() => {});
    }).catch(() => {});
  });
}

const canvas = document.getElementById('game-canvas');
const configs = loadSavedConfigs();
const imported = checkUrlImport();
if (imported) {
  configs.p1 = imported;
  saveConfigs(configs);
}

const rendererCore = new GameRenderer(canvas, {
  onContextLost: () => {
    saveConfigs(configs);
    document.getElementById('context-lost-banner').hidden = false;
  },
  onContextRestored: () => {
    document.getElementById('context-lost-banner').hidden = true;
  },
});
const perf = new PerformanceManager(rendererCore);
const scene = rendererCore.scene;
const sparkEngine = new SparkEngine(scene);
const fireEngine = new FireEngine(scene);
const audio = new SoundEngine();
const announcer = new AnnouncerEngine();
const arena = new Arena(scene, rendererCore.maxAnisotropy);
const cameraRig = new CameraRig(rendererCore.camera, rendererCore.camP1, rendererCore.camP2, canvas);
const replayBuffer = new InstantReplayBuffer();
const tournament = new TournamentManager();
const survival = new SurvivalManager();
const aiP1 = new BotAI(configs.aiDifficulty);
const aiP2 = new BotAI(configs.aiDifficulty);

// Apply persisted settings & palette
document.documentElement.dataset.palette = configs.settings.colorblindPalette;
perf.setTier(configs.settings.graphicsTier);
perf.setDrsEnabled(configs.settings.drsEnabled);
audio.setMix(configs.settings.audioMix);
arena.setTheme(configs.arenaTheme);

let gameState = 'GARAGE'; // 'GARAGE' | 'INTRO' | 'COUNTDOWN' | 'COMBAT' | 'KO_SLOWMO' | 'REPLAY' | 'COMBAT_PHOTO' | 'PITCREW' | 'VICTORY'
let prevStateBeforePhoto = 'COMBAT';
let isPaused = false;
let photoMode = false;
let showWireframe = false;
let showCom = false;
let lightPresetIdx = 0;
const lightPresets = ['studio', 'arena', 'forge'];

let introTimer = 0;
let countdownTimer = 0;
let lastCountdownStep = -1;
let koSlowmoTimer = 0;
let pendingVictoryData = null;
let lastMatchP1 = null;
let lastMatchP2 = null;
let lastPitState = 'CLOSED';
let lastOvertime = false;

// Best-of-3 & Tournament Between-Round Carry-Over State
let seriesState = { active: false, round: 1, p1Wins: 0, p2Wins: 0, carryP1: null, carryP2: null };

let garageBot = null;
let garageTestWeaponTimer = 0;
let garageTestFlameTimer = 0;
let garageFlipTimer = 0;
let garageSparkAccum = 0;
let activeGarageSlot = 'p1';

const hud = new HudUI({
  onPause: () => togglePause(),
  onToggleMute: () => {
    audio.unlock();
    const m = audio.toggleMute();
    announcer.setMuted(m);
    garage.setMuted(m);
    return m;
  },
  onCycleSplit: () => {
    const order = ['shared', 'splitV', 'splitH'];
    const next = order[(order.indexOf(configs.settings.splitScreen) + 1) % order.length];
    configs.settings.splitScreen = next;
    applySettings(configs.settings);
    hud.showToast(`CAMERA: ${next.toUpperCase()}`);
  },
});

const crowdUI = new CrowdControlUI({
  onTriggerHazard: (type) => {
    audio.unlock();
    const label = arena.triggerCrowdHazard(type, audio);
    announcer.announce('crowd', null, { cooldownMs: 1200 });
    return label;
  },
});

const inputManager = new InputManager({
  onGamepadChange: (padInfo, msg) => {
    garage.updateGamepads(padInfo);
    if (msg && gameState !== 'GARAGE') hud.showToast(msg);
  },
  onPausePressed: () => {
    if (gameState === 'COMBAT' || gameState === 'COUNTDOWN') togglePause();
    else if (gameState === 'INTRO') skipIntro();
  },
  onDropIn: () => {
    if (configs.mode === '1P_AI' && gameState === 'COMBAT') {
      configs.mode = '2P_LOCAL';
      hud.mode = '2P_LOCAL';
      hud.showToast('PLAYER 2 DROPPED IN!');
    }
  },
  onControllerDisconnect: (name) => {
    if (gameState === 'COMBAT') {
      openPause(`Controller disconnected (${String(name).slice(0, 24)}). Reconnect or press Resume to use keyboard.`);
    }
  },
});

const touchUI = new TouchControlsUI(inputManager);

function applyLowStimulus(enabled) {
  const on = Boolean(enabled);
  rendererCore.setLowStimulus(on);
  sparkEngine.lowStimulus = on;
  cameraRig.shakeScale = on ? 0.3 : 1.0;
  arena.lowStimulus = on;
  combatEngine.lowStimulus = on;
}

const combatEngine = new CombatEngine({
  scene, arena, sparkEngine, fireEngine, audio, cameraRig, inputManager,
  maxAnisotropy: rendererCore.maxAnisotropy,
  onCallout: (pos, text, kind) => hud.spawnCallout(pos, text, kind, rendererCore.camera),
  onAnnounce: (key) => announcer.announce(key),
  onKO: (summary) => {
    pendingVictoryData = summary;
    announcer.announce('knockout', null, { priority: true });
    inputManager.setCombatActive(false);
    touchUI.setCombatActive(false);
    audio.silenceLoops();

    // Check if Best-of-3 series continues with Pit Crew Repairs!
    if (configs.mode === 'BO3' && seriesState.active) {
      if (summary.winnerId === 'p1') seriesState.p1Wins++;
      else if (summary.winnerId === 'p2') seriesState.p2Wins++;
      if (seriesState.p1Wins < 2 && seriesState.p2Wins < 2) {
        seriesState.carryP1 = combatEngine.exportCarryOverState('p1');
        seriesState.carryP2 = combatEngine.exportCarryOverState('p2');
        seriesState.round++;
        gameState = 'PITCREW';
        announcer.announce('repair', null, { priority: true });
        modals.openPitCrew({
          roundNum: seriesState.round,
          p1Name: lastMatchP1.name,
          p2Name: lastMatchP2.name,
          p1Carry: seriesState.carryP1,
          p2Carry: seriesState.carryP2,
          p2IsHuman: false,
          onComplete: (repairs) => {
            seriesState.carryP1 = applyPitRepair(seriesState.carryP1, repairs.p1);
            seriesState.carryP2 = applyPitRepair(seriesState.carryP2, repairs.p2);
            enterMatch(lastMatchP1, lastMatchP2, { carryP1: seriesState.carryP1, carryP2: seriesState.carryP2 });
          },
        });
        return;
      }
      seriesState.active = false;
      summary.reason = `BO3 SERIES (${seriesState.p1Wins}-${seriesState.p2Wins})`;
    }

    recordMatchResult(summary, lastMatchP1?.name || configs.p1.name, lastMatchP2?.name || configs.p2.name);
    if (configs.mode === 'TOURNAMENT' && tournament.active) {
      const side = summary.winnerId === 'p2' ? 'b' : 'a';
      const res = tournament.recordMatchWinner(side);
      pendingVictoryData._tourneyRes = res;
      seriesState.carryP1 = combatEngine.exportCarryOverState('p1');
    }

    if (configs.settings.slowMoFinisher) {
      gameState = 'KO_SLOWMO';
      koSlowmoTimer = 1.45;
    } else {
      openVictoryModal(pendingVictoryData);
    }
  },
});

combatEngine.setWorkerEnabled(configs.settings.workerPhysics);
inputManager.analogCurve = configs.settings.analogCurve;
inputManager.keyboardAssist = configs.settings.keyboardAssist;
hud.setBroadcastMode(configs.settings.broadcastHud);
announcer.setEnabled(configs.settings.announcerEnabled);
touchUI.setMode(configs.settings.touchControls);
applyLowStimulus(configs.settings.lowStimulus);

function copyChallengeLink(botCfg = configs[activeGarageSlot]) {
  const url = buildChallengeUrl(botCfg, configs.aiDifficulty);
  navigator.clipboard?.writeText(url).catch(() => {});
  hud.showToast(`CHALLENGE LINK COPIED (${botCfg.name})`);
  return url;
}

function rebuildGarageBot(slot = activeGarageSlot) {
  activeGarageSlot = slot;
  if (garageBot) {
    arena.turntable.remove(garageBot.root);
    garageBot.dispose();
  }
  garageBot = buildBotVisuals(configs[slot], {
    playerTag: slot,
    maxAnisotropy: rendererCore.maxAnisotropy,
    showCom,
  });
  garageBot.setWireframe(showWireframe);
  garageBot.root.position.set(0, 0.36, 0);
  arena.turntable.add(garageBot.root);
}

const modals = new ModalsUI({
  configs,
  settings: configs.settings,
  inputManager,
  audio,
  perf,
  onImportBuild: (decoded) => {
    configs[activeGarageSlot] = decoded;
    saveConfigs(configs);
    garage.syncUI();
    rebuildGarageBot(activeGarageSlot);
  },
  onApplySettings: (s) => applySettings(s),
  onStartTourneyBout: () => launchTournamentBout(),
  onPauseAction: (val) => {
    isPaused = false;
    if (val === 'restart') enterMatch(lastMatchP1, lastMatchP2);
    else if (val === 'settings') { isPaused = true; modals.openSettings(); }
    else if (val === 'garage') returnToGarage();
    else if (val === 'photo') enterCombatPhotoMode();
    else if (val === 'snapshot') { rendererCore.captureSnapshotPNG('clanker-wars-combat.png', true); isPaused = true; }
    else if (val === 'scrub') { arena.scrubArena(); isPaused = true; }
    else { inputManager.setCombatActive(gameState === 'COMBAT'); touchUI.setCombatActive(gameState === 'COMBAT'); }
  },
  onVictoryAction: (val) => {
    if (val === 'rematch') enterMatch(lastMatchP1, lastMatchP2);
    else if (val === 'replay') startInstantReplay();
    else if (val === 'challenge') {
      copyChallengeLink(configs.p1);
      modals.victoryDialog.showModal();
    } else if (val === 'next') {
      if (configs.mode === 'SURVIVAL') {
        const w = survival.advance();
        aiP2.setDifficulty(w.difficulty);
        enterMatch(configs.p1, w.rival);
        hud.showToast(`WAVE ${w.wave}: ${w.rival.name}`);
      } else if (configs.mode === 'TOURNAMENT') {
        modals.openTournament(tournament, pendingVictoryData?._tourneyRes?.champion || null);
      }
    } else if (val === 'garage') returnToGarage();
  },
});

function applySettings(s) {
  configs.settings = s;
  saveConfigs(configs);
  document.documentElement.dataset.palette = s.colorblindPalette;
  perf.setTier(s.graphicsTier);
  perf.setDrsEnabled(s.drsEnabled);
  audio.setMix(s.audioMix);
  announcer.setEnabled(s.announcerEnabled);
  inputManager.analogCurve = s.analogCurve;
  inputManager.keyboardAssist = s.keyboardAssist;
  combatEngine.setWorkerEnabled(s.workerPhysics);
  hud.setBroadcastMode(s.broadcastHud);
  touchUI.setMode(s.touchControls);
  applyLowStimulus(s.lowStimulus);
  if (gameState !== 'GARAGE') {
    rendererCore.setViewMode(s.splitScreen);
    hud.updateSplitDivider(s.splitScreen);
  }
}

const garage = new GarageUI({
  configs,
  onChange: (updatedConfigs, slot, rebuild = true) => {
    saveConfigs(updatedConfigs);
    arena.setTheme(updatedConfigs.arenaTheme);
    aiP1.setDifficulty(updatedConfigs.aiDifficulty);
    aiP2.setDifficulty(updatedConfigs.aiDifficulty);
    garage.updateGamepads(inputManager.getConnectedPads());
    if (rebuild || slot !== activeGarageSlot) rebuildGarageBot(slot);
  },
  onStartMatch: () => {
    audio.unlock();
    if (configs.mode === 'TOURNAMENT') {
      seriesState.carryP1 = null;
      tournament.createBracket(4, configs.p1, configs.p2, false);
      modals.openTournament(tournament);
    } else if (configs.mode === 'BO3') {
      seriesState = { active: true, round: 1, p1Wins: 0, p2Wins: 0, carryP1: null, carryP2: null };
      enterMatch(configs.p1, configs.p2);
    } else if (configs.mode === 'SURVIVAL') {
      survival.start();
      const w = survival.getWaveConfig();
      aiP2.setDifficulty(w.difficulty);
      enterMatch(configs.p1, w.rival);
      hud.showToast(`SURVIVAL WAVE ${w.wave}`);
    } else {
      seriesState.active = false;
      enterMatch(configs.p1, configs.p2);
    }
  },
  onTestWeapon: () => {
    audio.unlock();
    if (!garageBot) return;
    if (configs[activeGarageSlot].weapon === 'flipper') {
      garageFlipTimer = 0.42;
      audio.playFlipperSnap();
      const tip = garageBot.weaponTipLocalPos.clone().applyMatrix4(garageBot.root.matrixWorld);
      sparkEngine.emitImpactBurst(tip, { x: 0, y: 1, z: 0 }, 1.25, 110, null, 'aluminum');
    } else {
      garageTestWeaponTimer = 2.6;
    }
  },
  onTestFlame: () => { audio.unlock(); garageTestFlameTimer = 2.4; },
  onToggleMute: () => { audio.unlock(); const m = audio.toggleMute(); announcer.setMuted(m); hud.setMuted(m); return m; },
  onOpenShare: (cfg) => modals.openShare(cfg),
  onOpenRecords: () => modals.openRecords(),
  onOpenSettings: () => modals.openSettings(),
  onGarageLightCycle: () => {
    lightPresetIdx = (lightPresetIdx + 1) % lightPresets.length;
    const p = lightPresets[lightPresetIdx];
    arena.setGarageLighting(p);
    return p;
  },
  onToggleWireframe: () => { showWireframe = !showWireframe; garageBot?.setWireframe(showWireframe); return showWireframe; },
  onToggleCom: () => { showCom = !showCom; if (garageBot) garageBot.comMarker.visible = showCom; return showCom; },
  onTogglePhotoMode: (on) => setPhotoMode(on),
  onCapturePng: () => rendererCore.captureSnapshotPNG(`clanker-wars-${configs[activeGarageSlot].name.toLowerCase().replace(/\s+/g, '-')}.png`, true),
  onExportStl: () => {
    if (!garageBot) return;
    exportBotToSTL(garageBot, configs[activeGarageSlot].name);
    hud.showToast('EXPORTED 3D-PRINTABLE .STL');
  },
  onCopyChallenge: () => copyChallengeLink(configs[activeGarageSlot]),
});

// ─── Photo / Clip Mode (Spark Freeze + Free Orbit + DoF + Watermark PNG) ───
function enterCombatPhotoMode() {
  prevStateBeforePhoto = gameState;
  gameState = 'COMBAT_PHOTO';
  isPaused = false;
  hud.hide();
  document.getElementById('photo-bar').hidden = false;
  const p1 = combatEngine.bots.p1?.body.position || { x: 0, y: 0.5, z: 0 };
  const p2 = combatEngine.bots.p2?.body.position || { x: 0, y: 0.5, z: 0 };
  cameraRig.enterPhotoOrbit({ x: (p1.x + p2.x) * 0.5, y: Math.max(0.4, (p1.y + p2.y) * 0.5), z: (p1.z + p2.z) * 0.5 });
  const dofSlider = document.getElementById('photo-dof-slider');
  rendererCore.setViewMode('shared');
  rendererCore.setPhotoDof(true, Number(dofSlider?.value ?? 0.55));
}

function exitCombatPhotoMode() {
  rendererCore.setPhotoDof(false);
  document.getElementById('photo-bar').hidden = true;
  hud.show();
  gameState = prevStateBeforePhoto === 'REPLAY' ? 'REPLAY' : 'COMBAT';
  rendererCore.setViewMode(configs.settings.splitScreen);
  inputManager.setCombatActive(gameState === 'COMBAT');
  touchUI.setCombatActive(gameState === 'COMBAT');
}

document.getElementById('photo-dof-slider')?.addEventListener('input', (e) => {
  rendererCore.setPhotoDof(true, Number(e.target.value));
});
document.getElementById('photo-save-png-btn')?.addEventListener('click', () => {
  rendererCore.captureSnapshotPNG('clanker-wars-photo.png', true);
});
document.getElementById('photo-exit-btn')?.addEventListener('click', () => exitCombatPhotoMode());

function setPhotoMode(on) {
  photoMode = on;
  document.getElementById('garage-screen').hidden = on;
  document.getElementById('exit-photo-btn').hidden = !on;
}
document.getElementById('exit-photo-btn').addEventListener('click', () => setPhotoMode(false));

function launchTournamentBout() {
  const match = tournament.getCurrentMatch();
  if (!match) return;
  if (seriesState.carryP1) {
    modals.openPitCrew({
      roundNum: tournament.currentRound + 1,
      p1Name: match.a.config.name,
      p2Name: match.b.config.name,
      p1Carry: seriesState.carryP1,
      p2Carry: { hp: computeBotStats(match.b.config).maxHp, maxHp: computeBotStats(match.b.config).maxHp, fuel: 100, fuelMax: 100, sections: { front: 100, left: 100, right: 100, weapon: 100, rear: 100 } },
      p2IsHuman: false,
      onComplete: (repairs) => {
        const repP1 = applyPitRepair(seriesState.carryP1, repairs.p1);
        enterMatch(match.a.config, match.b.config, { carryP1: repP1 });
      },
    });
  } else {
    enterMatch(match.a.config, match.b.config);
  }
}

function openPause(disconnectMsg = null) {
  if (gameState !== 'COMBAT' && gameState !== 'COUNTDOWN') return;
  isPaused = true;
  inputManager.setCombatActive(false);
  touchUI.setCombatActive(false);
  audio.silenceLoops();
  modals.openPause(disconnectMsg);
}

function togglePause() {
  if (gameState === 'COMBAT_PHOTO') { exitCombatPhotoMode(); return; }
  if (photoMode) { setPhotoMode(false); return; }
  if (modals.pauseDialog.open) { modals.pauseDialog.close('resume'); return; }
  openPause();
}

function getRecordString(botName) {
  const { bots } = getLeaderboard();
  const row = bots.find((b) => b.name === botName.toUpperCase());
  return row ? `${row.wins}-${row.losses} (${row.kos} KO)` : '0-0 (NEW)';
}

function startCountdown() {
  hud.hideTaleOfTheTape();
  gameState = 'COUNTDOWN';
  countdownTimer = 2.85;
  lastCountdownStep = 4;
  if (configs.mode === 'BO3' && seriesState.round === 2) announcer.announce('round2');
  else if (configs.mode === 'BO3' && seriesState.round === 3) announcer.announce('finalRound');
}

function skipIntro() {
  if (gameState !== 'INTRO') return;
  startCountdown();
}

function enterMatch(p1Cfg, p2Cfg, { carryP1 = null, carryP2 = null } = {}) {
  lastMatchP1 = structuredClone(p1Cfg);
  lastMatchP2 = structuredClone(p2Cfg);
  isPaused = false;
  pendingVictoryData = null;
  lastPitState = 'CLOSED';
  lastOvertime = false;
  replayBuffer.clear();
  crowdUI.reset();
  garage.hide();
  hud.show();
  sparkEngine.reset();
  fireEngine.reset();
  arena.setMode('COMBAT');
  arena.setTheme(configs.arenaTheme);
  rendererCore.setPhotoDof(false);
  rendererCore.setViewMode(configs.settings.splitScreen);
  hud.updateSplitDivider(configs.settings.splitScreen);
  combatEngine.startMatch(p1Cfg, p2Cfg, {
    mode: configs.mode,
    reserveP1: configs.p1b,
    reserveP2: configs.p2b,
    palette: configs.settings.colorblindPalette,
    keepScars: true,
    carryP1,
    carryP2,
  });
  hud.initMatch(p1Cfg, p2Cfg, configs.mode);
  cameraRig.snapToCombat();

  // Tale of the Tape 3-second intro!
  const s1 = computeBotStats(p1Cfg);
  const s2 = computeBotStats(p2Cfg);
  hud.showTaleOfTheTape(
    { name: p1Cfg.name, weight: s1.weight, weapon: s1.weapon.name, isFlipper: s1.weapon.type === 'flipper', peak: s1.weapon.maxRpm, record: getRecordString(p1Cfg.name) },
    { name: p2Cfg.name, weight: s2.weight, weapon: s2.weapon.name, isFlipper: s2.weapon.type === 'flipper', peak: s2.weapon.maxRpm, record: getRecordString(p2Cfg.name) },
  );
  introTimer = 0;
  gameState = 'INTRO';
  inputManager.setCombatActive(true);
  touchUI.setCombatActive(true);
}

function returnToGarage() {
  isPaused = false;
  pendingVictoryData = null;
  seriesState.active = false;
  replayBuffer.clear();
  crowdUI.reset();
  hud.hideTaleOfTheTape();
  document.getElementById('photo-bar').hidden = true;
  rendererCore.setPhotoDof(false);
  inputManager.setCombatActive(false);
  touchUI.setCombatActive(false);
  combatEngine.clearMatch();
  sparkEngine.reset();
  fireEngine.reset();
  rendererCore.setViewMode('shared');
  arena.setMode('GARAGE');
  hud.hide();
  garage.show();
  rebuildGarageBot(activeGarageSlot);
  garage.updateGamepads(inputManager.getConnectedPads());
  gameState = 'GARAGE';
  audio.silenceLoops();
}

function startInstantReplay() {
  if (!replayBuffer.startPlayback()) {
    openVictoryModal(pendingVictoryData);
    return;
  }
  gameState = 'REPLAY';
  rendererCore.setViewMode('shared');
  hud.updateSplitDivider('shared');
  hud.setReplayActive(true);
}

function openVictoryModal(data) {
  gameState = 'VICTORY';
  hud.setReplayActive(false);
  audio.playVictoryHorn();
  modals.openVictory(data, configs.mode, replayBuffer.frames.length >= 15);
}

// Initialize Garage & auto-detect #vs= Async Ghost Challenge!
rebuildGarageBot('p1');
garage.updateGamepads(inputManager.getConnectedPads());
if (imported) garage.syncUI();

function maybeLaunchHashGhost() {
  const ghost = checkHashGhostChallenge();
  if (!ghost) return false;
  configs.p2 = ghost.config;
  configs.aiDifficulty = ghost.aiDifficulty;
  configs.mode = '1P_AI';
  aiP2.setDifficulty(ghost.aiDifficulty);
  saveConfigs(configs);
  enterMatch(configs.p1, ghost.config);
  hud.showToast(`GHOST CHALLENGE: ${ghost.config.name} (${ghost.aiDifficulty})`);
  return true;
}
window.addEventListener('hashchange', () => maybeLaunchHashGhost());
window.setTimeout(() => maybeLaunchHashGhost(), 60);

document.getElementById('tape-overlay')?.addEventListener('pointerdown', () => skipIntro());
window.addEventListener('pointerdown', () => audio.unlock(), { once: true });
window.addEventListener('keydown', (e) => {
  audio.unlock();
  if (gameState === 'INTRO') {
    skipIntro();
    return;
  }
  if (gameState === 'COMBAT' && crowdUI.handleKey(e.code)) {
    return;
  }
  if (e.code === 'Escape') {
    if (gameState === 'COMBAT_PHOTO') { e.preventDefault(); exitCombatPhotoMode(); return; }
    if (photoMode) { e.preventDefault(); setPhotoMode(false); return; }
    if ((gameState === 'COMBAT' || gameState === 'COUNTDOWN') && !modals.settingsDialog.open && !modals.pitcrewDialog.open) {
      e.preventDefault(); togglePause();
    }
  } else if (e.code === 'KeyR' && !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) {
    if (gameState === 'VICTORY') {
      modals.victoryDialog.close();
      enterMatch(lastMatchP1, lastMatchP2);
    } else if (gameState === 'COMBAT') {
      enterMatch(lastMatchP1, lastMatchP2);
    }
  } else if (e.code === 'KeyH' && gameState === 'COMBAT') {
    configs.settings.broadcastHud = !configs.settings.broadcastHud;
    hud.setBroadcastMode(configs.settings.broadcastHud);
  } else if (e.code === 'F3') {
    e.preventDefault();
    configs.settings.debugHud = !configs.settings.debugHud;
    saveConfigs(configs);
  }
});

const _gFwd = new THREE.Vector3();
const _gPos = new THREE.Vector3();
const _gTip = new THREE.Vector3();
let lastTime = performance.now();
let replayElapsed = 0;

function tick(now) {
  requestAnimationFrame(tick);
  const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTime) * 0.001));
  lastTime = now;
  perf.recordFrame(rawDt);

  if (!isPaused) {
    if (gameState === 'GARAGE') {
      if (garageBot) {
        garageBot.root.updateMatrixWorld(true);
        _gFwd.set(0, 0, -1).applyQuaternion(garageBot.root.quaternion);
        if (garageTestWeaponTimer > 0) {
          garageTestWeaponTimer = Math.max(0, garageTestWeaponTimer - rawDt);
          if (garageBot.weaponSpinAxis === 'y') garageBot.weaponPivot.rotation.y += rawDt * 38;
          else garageBot.weaponPivot.rotation.x += rawDt * 38;
          garageBot.weaponGlowMat.emissiveIntensity = 2.4;
          audio.setMotorState('garage', 0.85, true);
          garageSparkAccum += rawDt * 180;
          const n = Math.floor(garageSparkAccum);
          if (n > 0) {
            garageSparkAccum -= n;
            _gTip.copy(garageBot.weaponTipLocalPos).applyMatrix4(garageBot.root.matrixWorld);
            const mat = configs[activeGarageSlot].weapon === 'verticalDisc' ? 'titanium' : configs[activeGarageSlot].weapon === 'drumSpinner' ? 'magnesium' : 'steel';
            sparkEngine.emitGrindStream(_gTip, { x: _gFwd.x * 1.6, y: 1.15, z: _gFwd.z * 1.6 }, n, 1.35, mat);
          }
        } else {
          if (garageBot.weaponSpinAxis === 'y') garageBot.weaponPivot.rotation.y += rawDt * 0.65;
          else if (garageBot.weaponSpinAxis === 'x') garageBot.weaponPivot.rotation.x += rawDt * 0.65;
          garageBot.weaponGlowMat.emissiveIntensity = 0.25;
          audio.setMotorState('garage', 0, false);
        }
        if (garageFlipTimer > 0) {
          garageFlipTimer = Math.max(0, garageFlipTimer - rawDt);
          const p = garageFlipTimer / 0.42;
          if (garageBot.flipperArm) garageBot.flipperArm.rotation.x = p > 0.55 ? ((1 - p) / 0.45) * 1.15 : (p / 0.55) * 1.15;
        } else if (garageBot.flipperArm) garageBot.flipperArm.rotation.x *= Math.exp(-12 * rawDt);
        if (garageTestFlameTimer > 0) {
          garageTestFlameTimer = Math.max(0, garageTestFlameTimer - rawDt);
          if (configs[activeGarageSlot].utility === 'flameNozzle') {
            _gPos.copy(garageBot.flameNozzleLocalPos).applyMatrix4(garageBot.root.matrixWorld);
            fireEngine.emitFlamethrowerStream(_gPos, _gFwd, { x: 0, y: 0, z: 0 }, rawDt, 'garage');
            audio.setFlameState('garage', 0.95);
          } else {
            const backDir = { x: -_gFwd.x, y: -_gFwd.y, z: -_gFwd.z };
            for (const tp of garageBot.thrusterLocalPositions) {
              _gPos.copy(tp).applyMatrix4(garageBot.root.matrixWorld);
              fireEngine.emitThrusterJet(_gPos, backDir, rawDt, 'garage_thr');
            }
            garageBot.setAfterburner(true, now * 0.001);
            audio.setFlameState('garage', 0.35);
          }
        } else {
          garageBot.setAfterburner(false, 0);
          audio.setFlameState('garage', 0);
        }
      }
      sparkEngine.update(rawDt, 8.0);
      fireEngine.update(rawDt);
      cameraRig.updateGarage(rawDt);
    } else if (gameState === 'INTRO') {
      // Tale of the Tape 3-second sweeping spotlight intro with weapons revving in place!
      introTimer += rawDt;
      for (const b of [combatEngine.bots.p1, combatEngine.bots.p2]) {
        if (!b) continue;
        if (b.visual.weaponSpinAxis === 'y') b.visual.weaponPivot.rotation.y += rawDt * 24;
        else if (b.visual.weaponSpinAxis === 'x') b.visual.weaponPivot.rotation.x += rawDt * 24;
        b.visual.weaponGlowMat.emissiveIntensity = 1.1;
      }
      arena.updateHazards(rawDt, false, fireEngine, audio, { mode: configs.mode });
      cameraRig.updateIntro(rawDt, introTimer, combatEngine.bots.p1, combatEngine.bots.p2);
      if (introTimer >= 3.0) startCountdown();
    } else if (gameState === 'COUNTDOWN') {
      countdownTimer -= rawDt;
      const step = Math.ceil(countdownTimer);
      if (step !== lastCountdownStep && step >= 1 && step <= 3) {
        lastCountdownStep = step;
        hud.setCountdown(String(step));
        audio.playCountdownBeep(false);
      }
      if (countdownTimer <= 0) {
        hud.setCountdown('FIGHT!');
        audio.playCountdownBeep(true);
        announcer.announce('fight', null, { priority: true });
        gameState = 'COMBAT';
        window.setTimeout(() => { if (gameState === 'COMBAT') hud.setCountdown(''); }, 700);
      }
      arena.updateHazards(rawDt, false, fireEngine, audio, { mode: configs.mode });
      combatEngine.step(rawDt, null, null, false);
      sparkEngine.update(rawDt, arena.halfSize - 0.15);
      fireEngine.update(rawDt);
      hud.update(combatEngine.getHudSnapshot(), arena, configs.settings.colorblindPalette);
      cameraRig.updateCombat(rawDt, combatEngine.bots.p1, combatEngine.bots.p2);
    } else if (gameState === 'COMBAT') {
      const p1Input = configs.mode === 'AI_VS_AI'
        ? aiP1.update(combatEngine.bots.p1, combatEngine.bots.p2, arena, rawDt)
        : inputManager.pollPlayer('p1', configs.mode, rawDt);
      const p2Input = ['1P_AI', 'BO3', 'AI_VS_AI', 'SURVIVAL'].includes(configs.mode) || (configs.mode === 'TOURNAMENT' && !tournament.getCurrentMatch()?.b?.isHuman)
        ? aiP2.update(combatEngine.bots.p2, combatEngine.bots.p1, arena, rawDt)
        : inputManager.pollPlayer('p2', configs.mode, rawDt);

      crowdUI.update(rawDt);
      arena.updateHazards(rawDt, true, fireEngine, audio, {
        matchTimer: combatEngine.matchTimer,
        mode: configs.mode,
        overtime: combatEngine.overtime,
        botPositions: [combatEngine.bots.p1.body.position, combatEngine.bots.p2.body.position],
      });
      if (arena.pitState === 'OPEN' && lastPitState !== 'OPEN') {
        announcer.announce('pit', null, { priority: true });
      }
      lastPitState = arena.pitState;
      if (combatEngine.overtime && !lastOvertime) {
        announcer.announce('overtime', null, { priority: true });
      }
      lastOvertime = combatEngine.overtime;

      combatEngine.step(rawDt, p1Input, p2Input, true);
      replayBuffer.record(combatEngine);
      sparkEngine.update(rawDt, arena.halfSize - 0.15, combatEngine.getVortices());
      fireEngine.update(rawDt);
      hud.update(combatEngine.getHudSnapshot(), arena, configs.settings.colorblindPalette);
      cameraRig.updateCombat(rawDt, combatEngine.bots.p1, combatEngine.bots.p2);
    } else if (gameState === 'COMBAT_PHOTO') {
      // Mid-air sparks & flames completely frozen while free-orbiting camera!
      cameraRig.updatePhotoOrbit(rawDt);
    } else if (gameState === 'KO_SLOWMO') {
      const slowDt = rawDt * 0.25;
      koSlowmoTimer -= rawDt;
      combatEngine.step(slowDt, null, null, false);
      sparkEngine.update(slowDt, arena.halfSize - 0.15);
      fireEngine.update(slowDt);
      const winnerBot = pendingVictoryData?.winnerId === 'p1' ? combatEngine.bots.p1 : combatEngine.bots.p2;
      cameraRig.updateCombat(rawDt, combatEngine.bots.p1, combatEngine.bots.p2, winnerBot?.body.position || null);
      if (koSlowmoTimer <= 0 && pendingVictoryData) openVictoryModal(pendingVictoryData);
    } else if (gameState === 'REPLAY') {
      replayElapsed += rawDt;
      const st = replayBuffer.step(rawDt, combatEngine);
      sparkEngine.update(rawDt * 0.35, arena.halfSize - 0.15);
      fireEngine.update(rawDt * 0.35);
      if (!st || st.done) openVictoryModal(pendingVictoryData);
      else cameraRig.updateReplay(rawDt, st.focusPos, replayElapsed);
    } else if (gameState === 'VICTORY') {
      sparkEngine.update(rawDt * 0.4, arena.halfSize - 0.15);
      fireEngine.update(rawDt * 0.4);
    }
  }

  rendererCore.updateHeatHaze(now * 0.001, fireEngine.getActiveHeatWorldPositions());
  perf.physicsMs = combatEngine.physicsMs;
  perf.backend = combatEngine.backendName;
  if (gameState !== 'GARAGE' && gameState !== 'COMBAT_PHOTO') {
    hud.updatePerfHud(configs.settings.debugHud, perf.getTelemetry(sparkEngine.activeCount, fireEngine.activeFlameCount));
  }
  if (gameState === 'GARAGE' || !combatEngine.bots.p1 || !combatEngine.bots.p2) {
    arena.clearCameraOcclusion();
  } else {
    const p1Pos = combatEngine.bots.p1.body.position;
    const p2Pos = combatEngine.bots.p2.body.position;
    const views = rendererCore.multiPass.viewMode !== 'shared'
      ? [
        { camera: rendererCore.camP1, targets: [p1Pos] },
        { camera: rendererCore.camP2, targets: [p2Pos] },
      ]
      : [{ camera: rendererCore.camera, targets: [p1Pos, p2Pos] }];
    arena.updateCameraOcclusion(views);
  }
  rendererCore.render();
}

window.__CLANKER_WARS__ = {
  getState: () => ({
    state: gameState,
    paused: isPaused,
    fps: Math.round(perf.fpsSmooth),
    tier: perf.tier,
    mode: configs.mode,
    arenaTheme: configs.arenaTheme,
    lowStimulus: configs.settings.lowStimulus,
    announcerEnabled: configs.settings.announcerEnabled,
    activeSlot: activeGarageSlot,
    configs: { p1: { ...configs.p1 }, p2: { ...configs.p2 } },
    hud: combatEngine.getHudSnapshot(),
    totalSparks: sparkEngine.totalSparksSpawned,
    activeSparks: sparkEngine.activeCount,
    activeFlames: fireEngine.activeFlameCount,
  }),
};

requestAnimationFrame(tick);
