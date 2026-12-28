import * as THREE from 'three';

export class CameraRig {
  constructor(camera, camP1, camP2, domElement) {
    this.camera = camera;
    this.camP1 = camP1;
    this.camP2 = camP2;
    this.domElement = domElement;

    this.orbitYaw = 0.62;
    this.orbitPitch = 0.34;
    this.orbitDist = 5.4;
    this.isDragging = false;
    this.lastX = 0;
    this.lastY = 0;
    this.autoRotate = true;
    this.enabledOrbit = true;

    this.currentPos = new THREE.Vector3(0, 12, 18);
    this.currentLook = new THREE.Vector3(0, 0.5, 0);
    this.p1Pos = new THREE.Vector3(-10, 4, 0);
    this.p2Pos = new THREE.Vector3(10, 4, 0);
    this.shakeTrauma = 0;
    this.shakeScale = 1.0;
    this.photoFocus = new THREE.Vector3(0, 0.5, 0);

    this._desiredPos = new THREE.Vector3();
    this._desiredLook = new THREE.Vector3();
    this._fwd = new THREE.Vector3();

    this._onPointerDown = (e) => {
      if (!this.enabledOrbit || e.target !== this.domElement) return;
      this.isDragging = true;
      this.autoRotate = false;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    };
    this._onPointerMove = (e) => {
      if (!this.isDragging) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.orbitYaw -= dx * 0.008;
      this.orbitPitch = Math.max(0.12, Math.min(1.18, this.orbitPitch + dy * 0.006));
    };
    this._onPointerUp = () => { this.isDragging = false; };
    this._onWheel = (e) => {
      if (!this.enabledOrbit || e.target !== this.domElement) return;
      this.orbitDist = Math.max(3.1, Math.min(8.8, this.orbitDist + e.deltaY * 0.004));
    };

    window.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('wheel', this._onWheel, { passive: true });
  }

  addShake(amount) {
    this.shakeTrauma = Math.min(1.0, this.shakeTrauma + amount);
  }

  updateGarage(dt) {
    this.enabledOrbit = true;
    if (this.autoRotate && !this.isDragging) this.orbitYaw += dt * 0.32;
    const cosP = Math.cos(this.orbitPitch);
    this._desiredPos.set(
      Math.sin(this.orbitYaw) * cosP * this.orbitDist,
      Math.sin(this.orbitPitch) * this.orbitDist + 0.5,
      Math.cos(this.orbitYaw) * cosP * this.orbitDist,
    );
    this._desiredLook.set(0, 0.25, 0);
    this.currentPos.lerp(this._desiredPos, Math.min(1, dt * 8));
    this.currentLook.lerp(this._desiredLook, Math.min(1, dt * 8));
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }

  updateReplay(dt, focusPos, elapsed) {
    this.enabledOrbit = false;
    const a = elapsed * 0.55;
    this._desiredLook.set(focusPos.x, focusPos.y + 0.2, focusPos.z);
    this._desiredPos.set(focusPos.x + Math.cos(a) * 6.4, 2.35, focusPos.z + Math.sin(a) * 6.4);
    this.currentPos.lerp(this._desiredPos, Math.min(1, dt * 5));
    this.currentLook.lerp(this._desiredLook, Math.min(1, dt * 8));
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }

  // 3-second dramatic Tale of the Tape walk-out camera panning across P1 -> P2
  updateIntro(dt, elapsed, b1, b2) {
    this.enabledOrbit = false;
    const p1 = b1.body.position;
    const p2 = b2.body.position;
    if (elapsed < 1.5) {
      const k = elapsed / 1.5;
      this._desiredLook.set(p1.x, 0.55, p1.z);
      this._desiredPos.set(p1.x + 2.8 + k * 2.1, 2.5 + k * 0.6, p1.z + 5.2 - k * 1.4);
    } else {
      const k = Math.min(1, (elapsed - 1.5) / 1.5);
      this._desiredLook.set(p2.x, 0.55, p2.z);
      this._desiredPos.set(p2.x - 2.8 - k * 2.1, 2.5 + k * 0.6, p2.z + 5.2 - k * 1.4);
    }
    this.currentPos.lerp(this._desiredPos, Math.min(1, dt * 5.5));
    this.currentLook.lerp(this._desiredLook, Math.min(1, dt * 7.0));
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }

  enterPhotoOrbit(focusPos) {
    this.photoFocus.set(focusPos.x, Math.max(0.35, focusPos.y), focusPos.z);
    const offset = this.camera.position.clone().sub(this.photoFocus);
    this.orbitDist = Math.max(3.2, Math.min(14.0, offset.length() || 6.5));
    this.orbitYaw = Math.atan2(offset.x, offset.z);
    this.orbitPitch = Math.max(0.14, Math.min(1.18, Math.asin(Math.max(-0.9, Math.min(0.9, offset.y / this.orbitDist)))));
    this.autoRotate = false;
    this.enabledOrbit = true;
  }

  updatePhotoOrbit(dt) {
    this.enabledOrbit = true;
    const cosP = Math.cos(this.orbitPitch);
    this._desiredPos.set(
      this.photoFocus.x + Math.sin(this.orbitYaw) * cosP * this.orbitDist,
      Math.max(0.55, this.photoFocus.y + Math.sin(this.orbitPitch) * this.orbitDist),
      this.photoFocus.z + Math.cos(this.orbitYaw) * cosP * this.orbitDist,
    );
    this.currentPos.lerp(this._desiredPos, Math.min(1, dt * 10));
    this.currentLook.lerp(this.photoFocus, Math.min(1, dt * 10));
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }

  updateCombat(dt, b1, b2, focusWinner = null) {
    this.enabledOrbit = false;
    const p1Pos = b1.body.position;
    const p2Pos = b2.body.position;

    if (focusWinner) {
      this._desiredLook.set(focusWinner.x, 0.55, focusWinner.z);
      this._desiredPos.set(focusWinner.x + 5.8, 5.2, focusWinner.z + 7.2);
    } else {
      const mx = (p1Pos.x + p2Pos.x) * 0.5;
      const mz = (p1Pos.z + p2Pos.z) * 0.5;
      const sep = Math.hypot(p1Pos.x - p2Pos.x, p1Pos.z - p2Pos.z);
      const t = Math.max(0, Math.min(1, (sep - 3.5) / 14.5));
      this._desiredLook.set(mx * 0.85, 0.35, mz * 0.85);
      this._desiredPos.set(mx * 0.65, 8.8 + t * 6.8, mz * 0.45 + (11.4 + t * 9.8));
    }
    this.currentPos.lerp(this._desiredPos, Math.min(1, dt * 5.2));
    this.currentLook.lerp(this._desiredLook, Math.min(1, dt * 6.8));

    let sx = 0, sy = 0, sz = 0;
    if (this.shakeTrauma > 0.001) {
      const mag = this.shakeTrauma * this.shakeTrauma * 0.72 * this.shakeScale;
      sx = (Math.random() - 0.5) * 2 * mag;
      sy = (Math.random() - 0.5) * 2 * mag;
      sz = (Math.random() - 0.5) * 2 * mag;
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.1);
    }
    this.camera.position.set(this.currentPos.x + sx, this.currentPos.y + sy, this.currentPos.z + sz);
    this.camera.lookAt(this.currentLook);

    // Individual Split-Screen Chase Cameras
    for (const [cam, bot, storePos] of [[this.camP1, b1, this.p1Pos], [this.camP2, b2, this.p2Pos]]) {
      this._fwd.set(0, 0, -1).applyQuaternion(bot.visual.root.quaternion);
      this._desiredPos.set(
        bot.body.position.x - this._fwd.x * 6.4,
        Math.max(3.1, bot.body.position.y + 3.2),
        bot.body.position.z - this._fwd.z * 6.4,
      );
      storePos.lerp(this._desiredPos, Math.min(1, dt * 6.5));
      cam.position.set(storePos.x + sx * 0.5, storePos.y + sy * 0.5, storePos.z + sz * 0.5);
      cam.lookAt(bot.body.position.x + this._fwd.x * 1.4, bot.body.position.y + 0.3, bot.body.position.z + this._fwd.z * 1.4);
    }
  }

  snapToCombat() {
    this.currentPos.set(0, 13.5, 19.5);
    this.currentLook.set(0, 0.35, 0);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }

  dispose() {
    window.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('wheel', this._onWheel);
  }
}
