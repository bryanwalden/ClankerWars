export class TouchControlsUI {
  constructor(inputManager) {
    this.inputManager = inputManager;
    this.root = document.getElementById('touch-controls');
    this.stickBase = document.getElementById('touch-stick-base');
    this.stickKnob = document.getElementById('touch-stick-knob');
    this.btnWeapon = document.getElementById('touch-btn-weapon');
    this.btnFlame = document.getElementById('touch-btn-flame');
    this.btnSrimech = document.getElementById('touch-btn-srimech');
    this.mode = 'auto'; // 'auto' | 'on' | 'off'
    this.inCombat = false;
    this._stickPtr = null;

    this._bind();
    this.refreshVisibility();
  }

  _isTouchDevice() {
    try {
      return window.matchMedia?.('(pointer: coarse)').matches || (navigator.maxTouchPoints || 0) > 0;
    } catch {
      return false;
    }
  }

  setMode(mode) {
    this.mode = ['auto', 'on', 'off'].includes(mode) ? mode : 'auto';
    this.refreshVisibility();
  }

  setCombatActive(active) {
    this.inCombat = Boolean(active);
    this.refreshVisibility();
    if (!active) {
      this.inputManager.setTouchState({ throttle: 0, steer: 0, primary: false, secondary: false, srimech: false });
      this._resetKnob();
    }
  }

  refreshVisibility() {
    if (!this.root) return;
    const shouldShow =
      this.inCombat &&
      (this.mode === 'on' || (this.mode === 'auto' && this._isTouchDevice()));
    this.root.hidden = !shouldShow;
  }

  _resetKnob() {
    if (this.stickKnob) {
      this.stickKnob.style.transform = 'translate(-50%, -50%)';
    }
  }

  _bind() {
    if (!this.stickBase) return;

    const updateStick = (clientX, clientY) => {
      const r = this.stickBase.getBoundingClientRect();
      const cx = r.left + r.width * 0.5;
      const cy = r.top + r.height * 0.5;
      const maxR = Math.max(24, r.width * 0.42);
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      if (this.stickKnob) {
        this.stickKnob.style.transform = `translate(calc(-50% + ${dx.toFixed(1)}px), calc(-50% + ${dy.toFixed(1)}px))`;
      }
      this.inputManager.setTouchState({
        steer: Math.max(-1, Math.min(1, dx / maxR)),
        throttle: Math.max(-1, Math.min(1, -dy / maxR)),
      });
    };

    this.stickBase.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this._stickPtr = e.pointerId;
      this.stickBase.setPointerCapture?.(e.pointerId);
      updateStick(e.clientX, e.clientY);
    });
    this.stickBase.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this._stickPtr) return;
      e.preventDefault();
      updateStick(e.clientX, e.clientY);
    });
    const endStick = (e) => {
      if (e.pointerId !== this._stickPtr) return;
      this._stickPtr = null;
      this._resetKnob();
      this.inputManager.setTouchState({ throttle: 0, steer: 0 });
    };
    this.stickBase.addEventListener('pointerup', endStick);
    this.stickBase.addEventListener('pointercancel', endStick);

    const bindHoldBtn = (el, key) => {
      if (!el) return;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        el.classList.add('active');
        this.inputManager.setTouchState({ [key]: true });
      });
      const release = () => {
        el.classList.remove('active');
        this.inputManager.setTouchState({ [key]: false });
      };
      el.addEventListener('pointerup', release);
      el.addEventListener('pointercancel', release);
      el.addEventListener('pointerleave', release);
    };

    bindHoldBtn(this.btnWeapon, 'primary');
    bindHoldBtn(this.btnFlame, 'secondary');
    bindHoldBtn(this.btnSrimech, 'srimech');
  }
}
