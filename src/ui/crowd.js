const COOLDOWN_SEC = 12;

export class CrowdControlUI {
  constructor({ onTriggerHazard }) {
    this.onTriggerHazard = onTriggerHazard;
    this.toggleBtn = document.getElementById('hud-crowd-btn');
    this.panel = document.getElementById('crowd-panel');
    this.banner = document.getElementById('crowd-banner');
    this.cdBar = document.getElementById('crowd-cd-bar');
    this.cdLabel = document.getElementById('crowd-cd-label');

    this.cooldown = 0;
    this.bannerTimer = null;
    this.open = false;

    this.toggleBtn?.addEventListener('click', () => this.setOpen(!this.open));
    this.panel?.querySelectorAll('[data-hazard]').forEach((btn) => {
      btn.addEventListener('click', () => this.trigger(btn.dataset.hazard));
    });
  }

  setOpen(open) {
    this.open = Boolean(open);
    if (this.panel) this.panel.hidden = !this.open;
    this.toggleBtn?.classList.toggle('active', this.open);
  }

  reset() {
    this.cooldown = 0;
    this.setOpen(false);
    if (this.banner) this.banner.hidden = true;
    this._syncCooldown();
  }

  trigger(type) {
    if (this.cooldown > 0) return false;
    this.cooldown = COOLDOWN_SEC;
    const label = this.onTriggerHazard?.(type) || 'HAZARD TRIGGERED!';
    if (this.banner) {
      this.banner.textContent = `CROWD INTERFERENCE: ${label}`;
      this.banner.hidden = false;
      window.clearTimeout(this.bannerTimer);
      this.bannerTimer = window.setTimeout(() => { this.banner.hidden = true; }, 2600);
    }
    this._syncCooldown();
    return true;
  }

  handleKey(code) {
    if (!this.open) return false;
    if (code === 'Digit1') return this.trigger('vents');
    if (code === 'Digit2') return this.trigger('pit');
    if (code === 'Digit3') return this.trigger('saws');
    if (code === 'Digit4') return this.trigger('hammer');
    return false;
  }

  update(dt) {
    if (this.cooldown > 0) {
      this.cooldown = Math.max(0, this.cooldown - dt);
      this._syncCooldown();
    }
  }

  _syncCooldown() {
    const ready = this.cooldown <= 0;
    const pct = ready ? 100 : Math.round(((COOLDOWN_SEC - this.cooldown) / COOLDOWN_SEC) * 100);
    if (this.cdBar) this.cdBar.style.setProperty('--pct', `${pct}%`);
    if (this.cdLabel) this.cdLabel.textContent = ready ? 'READY — VOTE [1-4]' : `COOLDOWN ${Math.ceil(this.cooldown)}s`;
    this.panel?.querySelectorAll('[data-hazard]').forEach((btn) => { btn.disabled = !ready; });
  }
}
