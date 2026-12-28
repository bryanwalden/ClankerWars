const CONTROLS_KEY = 'clanker_wars_controls_v1';
const DEADZONE = 0.16;

export const DEFAULT_BINDINGS = {
  p1: {
    forward: 'KeyW',
    backward: 'KeyS',
    left: 'KeyA',
    right: 'KeyD',
    strafeLeft: 'KeyQ',
    strafeRight: 'KeyE',
    primary: 'Space',
    secondary: 'ShiftLeft',
    srimech: 'KeyF',
    tagSwap: 'KeyG',
  },
  p2: {
    forward: 'ArrowUp',
    backward: 'ArrowDown',
    left: 'ArrowLeft',
    right: 'ArrowRight',
    strafeLeft: 'Comma',
    strafeRight: 'Period',
    primary: 'Enter',
    secondary: 'ControlRight',
    srimech: 'Slash',
    tagSwap: 'Quote',
  },
};

function applyCurve(val, exp = 1.45) {
  if (Math.abs(val) < DEADZONE) return 0;
  const norm = (Math.abs(val) - DEADZONE) / (1 - DEADZONE);
  return Math.sign(val) * Math.pow(Math.min(1, norm), exp);
}

export function loadBindings() {
  try {
    const raw = window.localStorage.getItem(CONTROLS_KEY);
    if (!raw) return structuredClone(DEFAULT_BINDINGS);
    const p = JSON.parse(raw);
    return {
      p1: { ...DEFAULT_BINDINGS.p1, ...(p?.p1 || {}) },
      p2: { ...DEFAULT_BINDINGS.p2, ...(p?.p2 || {}) },
    };
  } catch {
    return structuredClone(DEFAULT_BINDINGS);
  }
}

export function saveBindings(b) {
  try { window.localStorage.setItem(CONTROLS_KEY, JSON.stringify(b)); } catch {}
}

export class InputManager {
  constructor({ onGamepadChange, onPausePressed, onDropIn, onControllerDisconnect } = {}) {
    this.keys = new Set();
    this.bindings = loadBindings();
    this.prevPrimary = { p1: false, p2: false };
    this.prevSrimech = { p1: false, p2: false };
    this.prevTag = { p1: false, p2: false };
    this.prevStart = [false, false, false, false];
    this.primaryBuffer = { p1: 0, p2: 0 };
    this.smoothSteer = { p1: 0, p2: 0 };
    this.combatActive = false;
    this.analogCurve = 1.45;
    this.keyboardAssist = true;
    this.captureCallback = null;
    this.touchState = { throttle: 0, steer: 0, primary: false, secondary: false, srimech: false };

    this.onGamepadChange = onGamepadChange;
    this.onPausePressed = onPausePressed;
    this.onDropIn = onDropIn;
    this.onControllerDisconnect = onControllerDisconnect;
    this.padInfo = [];

    this._onKeyDown = (e) => {
      if (this.captureCallback) {
        e.preventDefault();
        const cb = this.captureCallback;
        this.captureCallback = null;
        cb(e.code);
        return;
      }
      this.keys.add(e.code);
      if (this.combatActive) {
        if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(e.code)) {
          e.preventDefault();
        }
      }
    };
    this._onKeyUp = (e) => this.keys.delete(e.code);
    this._onBlur = () => this.keys.clear();

    this._onGamepadConnected = (e) => {
      this._refreshPads();
      this.onGamepadChange?.(this.padInfo, `PAD ${e.gamepad.index + 1} CONNECTED: ${e.gamepad.id.slice(0, 22)}`);
    };
    this._onGamepadDisconnected = (e) => {
      this._refreshPads();
      this.onGamepadChange?.(this.padInfo, `PAD ${e.gamepad.index + 1} DISCONNECTED`);
      if (this.combatActive) {
        this.onControllerDisconnect?.(e.gamepad.id);
      }
    };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    window.addEventListener('gamepadconnected', this._onGamepadConnected);
    window.addEventListener('gamepaddisconnected', this._onGamepadDisconnected);
    this._refreshPads();
  }

  captureNextKey(cb) {
    this.captureCallback = cb;
  }

  setBinding(playerId, action, code) {
    if (!this.bindings[playerId]) return;
    this.bindings[playerId][action] = code;
    saveBindings(this.bindings);
  }

  resetBindings() {
    this.bindings = structuredClone(DEFAULT_BINDINGS);
    saveBindings(this.bindings);
  }

  _refreshPads() {
    const raw = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(Boolean) : [];
    this.padInfo = raw.slice(0, 4).map((g) => ({
      index: g.index,
      name: g.id,
      style: /dual|playstation|ps4|ps5|054c/i.test(g.id) ? 'ps' : 'xbox',
    }));
  }

  setCombatActive(active) { this.combatActive = active; }
  setTouchState(patch) { Object.assign(this.touchState, patch); }
  getConnectedPads() { this._refreshPads(); return this.padInfo; }

  playRumble(playerId, pattern = 'hit') {
    try {
      const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(Boolean) : [];
      const pad = playerId === 'p1' ? pads[0] : pads[1];
      const act = pad?.vibrationActuator;
      if (!act?.playEffect) return;
      if (pattern === 'crit') act.playEffect('dual-rumble', { duration: 180, strongMagnitude: 0.95, weakMagnitude: 0.65 });
      else if (pattern === 'hit') act.playEffect('dual-rumble', { duration: 110, strongMagnitude: 0.6, weakMagnitude: 0.35 });
      else if (pattern === 'spin') act.playEffect('dual-rumble', { duration: 60, strongMagnitude: 0.08, weakMagnitude: 0.14 });
      else if (pattern === 'overheat') act.playEffect('dual-rumble', { duration: 140, strongMagnitude: 0.4, weakMagnitude: 0.8 });
    } catch {
      // Feature-detected safe ignore
    }
  }

  pollPlayer(playerId, mode = '1P_AI', dt = 0.016, padSlotOverride = null) {
    const isP1 = playerId === 'p1';
    const b = this.bindings[playerId];
    const rawPads = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(Boolean) : [];
    const padIndex = padSlotOverride !== null ? padSlotOverride : (isP1 ? 0 : 1);
    const pad = rawPads[padIndex] || null;

    // Drop-In detection: pressing Start on Pad 1 during 1P_AI hands control to P2!
    for (let i = 0; i < Math.min(4, rawPads.length); i++) {
      const pressed = Boolean(rawPads[i].buttons?.[9]?.pressed);
      if (pressed && !this.prevStart[i] && this.combatActive) {
        if (i === 1 && mode === '1P_AI') this.onDropIn?.();
        else this.onPausePressed?.();
      }
      this.prevStart[i] = pressed;
    }

    let throttle = 0;
    let steer = 0;
    let strafe = 0;
    let primary = false;
    let secondary = false;
    let srimech = false;
    let tagSwap = false;
    let source = 'keyboard';
    let padStyle = 'kb';
    let padName = '';

    if (this.keys.has(b.forward)) throttle += 1;
    if (this.keys.has(b.backward)) throttle -= 1;
    if (this.keys.has(b.left)) steer -= 1;
    if (this.keys.has(b.right)) steer += 1;
    if (this.keys.has(b.strafeLeft)) strafe -= 1;
    if (this.keys.has(b.strafeRight)) strafe += 1;
    primary = this.keys.has(b.primary) || (!isP1 && this.keys.has('Numpad0'));
    secondary = this.keys.has(b.secondary) || (isP1 && mode === '1P_AI' && this.keys.has('ShiftRight')) || (!isP1 && this.keys.has('ControlLeft'));
    srimech = this.keys.has(b.srimech);
    tagSwap = this.keys.has(b.tagSwap);

    // Optional keyboard counter-steer smoothing
    if (this.keyboardAssist && !pad) {
      this.smoothSteer[playerId] += (steer - this.smoothSteer[playerId]) * Math.min(1, dt * 13);
      steer = Math.abs(steer) > 0.01 || Math.abs(this.smoothSteer[playerId]) > 0.05 ? this.smoothSteer[playerId] : 0;
    }

    if (pad) {
      const gpSteer = applyCurve(pad.axes?.[0] || 0, this.analogCurve);
      const gpThrottle = -applyCurve(pad.axes?.[1] || 0, this.analogCurve);
      const gpStrafe = applyCurve(pad.axes?.[2] || 0, this.analogCurve);
      const dUp = pad.buttons?.[12]?.pressed ? 1 : 0;
      const dDown = pad.buttons?.[13]?.pressed ? -1 : 0;
      const dLeft = pad.buttons?.[14]?.pressed ? -1 : 0;
      const dRight = pad.buttons?.[15]?.pressed ? 1 : 0;
      const gpPrim = Boolean((pad.buttons?.[7]?.value || 0) > 0.25 || pad.buttons?.[0]?.pressed || pad.buttons?.[2]?.pressed);
      const gpSec = Boolean((pad.buttons?.[6]?.value || 0) > 0.25 || pad.buttons?.[1]?.pressed || pad.buttons?.[5]?.pressed);
      const gpSri = Boolean(pad.buttons?.[3]?.pressed);
      const gpTag = Boolean(pad.buttons?.[4]?.pressed);

      if (Math.abs(gpThrottle) > Math.abs(throttle)) throttle = gpThrottle;
      if (dUp || dDown) throttle = dUp + dDown;
      if (Math.abs(gpSteer) > Math.abs(steer)) steer = gpSteer;
      if (dLeft || dRight) steer = dLeft + dRight;
      if (Math.abs(gpStrafe) > Math.abs(strafe)) strafe = gpStrafe;
      primary = primary || gpPrim;
      secondary = secondary || gpSec;
      srimech = srimech || gpSri;
      tagSwap = tagSwap || gpTag;
      source = 'gamepad';
      padStyle = /dual|playstation|ps4|ps5|054c/i.test(pad.id) ? 'ps' : 'xbox';
      padName = pad.id;
    }

    // Merge virtual touch overlay cleanly into Player 1 pipeline
    if (isP1) {
      const ts = this.touchState;
      if (Math.abs(ts.throttle) > Math.abs(throttle)) throttle = ts.throttle;
      if (Math.abs(ts.steer) > Math.abs(steer)) steer = ts.steer;
      if (ts.primary) primary = true;
      if (ts.secondary) secondary = true;
      if (ts.srimech) srimech = true;
    }

    // Input buffering (0.18s window) for crisp flipper firing right off cooldown
    const rawPressed = primary && !this.prevPrimary[playerId];
    this.prevPrimary[playerId] = primary;
    if (rawPressed) this.primaryBuffer[playerId] = 0.18;
    else this.primaryBuffer[playerId] = Math.max(0, this.primaryBuffer[playerId] - dt);

    const srimechPressed = srimech && !this.prevSrimech[playerId];
    this.prevSrimech[playerId] = srimech;
    const tagPressed = tagSwap && !this.prevTag[playerId];
    this.prevTag[playerId] = tagSwap;

    return {
      throttle: Math.max(-1, Math.min(1, throttle)),
      steer: Math.max(-1, Math.min(1, steer)),
      strafe: Math.max(-1, Math.min(1, strafe)),
      primary,
      primaryPressed: rawPressed,
      primaryBuffered: this.primaryBuffer[playerId] > 0,
      consumeBuffer: () => { this.primaryBuffer[playerId] = 0; },
      secondary,
      srimechPressed,
      tagPressed,
      inputSource: source,
      padStyle,
      padName,
    };
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    window.removeEventListener('gamepadconnected', this._onGamepadConnected);
    window.removeEventListener('gamepaddisconnected', this._onGamepadDisconnected);
  }
}
