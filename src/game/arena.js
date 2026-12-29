import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import {
  createThemedFloorTextures,
  createHazardStripeTexture,
  createRustedSteelWallTexture,
  createWallGlassTexture,
  createCrackedGlassTexture,
  createFloorScorchCanvas,
  createSponsorBannerTexture,
  createWallWearCanvas,
} from '../engine/textures.js';

export const ARENA_HALF = 11.0;
export const ARENA_CEILING = 5.6;
const MAX_DEBRIS = 220;

const THEME_LIGHTING = {
  industrial: { bg: '#06080b', hemiSky: '#4e6380', hemiGnd: '#111010', key: '#d6e3f5', rim: '#c46c36', neon: '#cc7a18' },
  scrapyard: { bg: '#0c0805', hemiSky: '#8c6e50', hemiGnd: '#1c100a', key: '#e6caa2', rim: '#a8521d', neon: '#c98212' },
  foundry: { bg: '#0e0503', hemiSky: '#b56e40', hemiGnd: '#1c0903', key: '#ebb894', rim: '#cc2f08', neon: '#d94514' },
  cyber: { bg: '#03060f', hemiSky: '#3b8db0', hemiGnd: '#120820', key: '#99cde0', rim: '#b825b3', neon: '#1ca3cc' },
};

export class Arena {
  constructor(scene, maxAnisotropy = 8) {
    this.scene = scene;
    this.halfSize = ARENA_HALF;
    this.maxAnisotropy = maxAnisotropy;
    this.arenaGroup = new THREE.Group();
    this.garageGroup = new THREE.Group();
    this.sandboxGroup = new THREE.Group();
    this.scene.add(this.arenaGroup);
    this.scene.add(this.garageGroup);
    this.arenaGroup.add(this.sandboxGroup);
    this.sandboxGroup.visible = false;

    this.themeId = 'industrial';
    this.killsaws = [];
    this.flameVents = [];
    this.glassPanels = []; // 16 breakable panels
    this.cornerBumpers = [];
    this.wallButtons = [];
    this.magStrips = [];
    this.oilZones = [];
    this.sweepers = [];
    this.crates = [];
    this.fixtureMats = [];
    this.wallWearCanvases = [];
    this.lowStimulus = false;
    this.hazardStatus = 'HAZARDS ARMED';

    // Camera-to-bot line-of-sight occlusion hiding (zero-allocation scratch state)
    this._occludableMeshes = [];
    this._occludableNearCheck = [];
    this._hiddenByOcclusion = new Set();
    this._raycaster = new THREE.Raycaster();
    this._occCamPos = new THREE.Vector3();
    this._occTarget = new THREE.Vector3();
    this._occDir = new THREE.Vector3();
    this._occRight = new THREE.Vector3();
    this._occProbe = new THREE.Vector3();
    this._occBox = new THREE.Box3();
    this._probeOffsets = [
      [0, 0.35, 0],
      [-1.05, 0.35, 0],
      [1.05, 0.35, 0],
      [0, 0.05, 0],
      [0, 0.85, 0],
    ];

    // Opening Pit state
    this.pitPos = new THREE.Vector3(7.6, 0, 7.6);
    this.pitHalf = 1.75;
    this.pitState = 'CLOSED'; // 'CLOSED' | 'WARNING' | 'OPEN'
    this.pitOpenProgress = 0;

    // Overhead Hammer state
    this.hammerZonePos = new THREE.Vector3(-7.2, 0, -7.2);
    this.hammerZoneRadius = 2.0;
    this.hammerState = 'IDLE'; // 'IDLE' | 'ARMING' | 'SLAM' | 'RETRACT'
    this.hammerTimer = 0;
    this.hammerHitPending = false;

    // Persistent Floor Damage canvas
    this.scorchLayer = createFloorScorchCanvas(this.halfSize * 2);

    this._buildBattleBox(maxAnisotropy);
    this._buildDebrisPool();
    this._buildSandboxProps();
    this._buildGarageStage(maxAnisotropy);
    this.setMode('GARAGE');
    this.setTheme('industrial');
  }

  _registerOccluder(mesh, groupToHide = mesh, nearCamCheck = false) {
    mesh.userData.occludeGroup = groupToHide;
    this._occludableMeshes.push(mesh);
    if (nearCamCheck) {
      mesh.updateWorldMatrix(true, false);
      const box = new THREE.Box3().setFromObject(mesh).expandByScalar(0.55);
      this._occludableNearCheck.push({ box, target: groupToHide });
    }
  }

  clearCameraOcclusion() {
    if (this._hiddenByOcclusion.size === 0) return;
    for (const obj of this._hiddenByOcclusion) obj.visible = true;
    this._hiddenByOcclusion.clear();
  }

  updateCameraOcclusion(views) {
    this.clearCameraOcclusion();
    if (!this.arenaGroup.visible || !views || views.length === 0) return;
    this.arenaGroup.updateMatrixWorld(false);

    const rc = this._raycaster;
    for (let v = 0; v < views.length; v++) {
      const view = views[v];
      if (!view || !view.camera) continue;
      this._occCamPos.copy(view.camera.position);

      for (let n = 0; n < this._occludableNearCheck.length; n++) {
        const entry = this._occludableNearCheck[n];
        if (entry.box.containsPoint(this._occCamPos)) {
          entry.target.visible = false;
          this._hiddenByOcclusion.add(entry.target);
        }
      }

      const targets = view.targets;
      for (let ti = 0; ti < targets.length; ti++) {
        const tp = targets[ti];
        if (!tp) continue;
        const dx = tp.x - this._occCamPos.x;
        const dz = tp.z - this._occCamPos.z;
        const horizLen = Math.hypot(dx, dz) || 1;
        // Horizontal right vector perpendicular to camera->target in XZ
        this._occRight.set(-dz / horizLen, 0, dx / horizLen);

        for (let pi = 0; pi < this._probeOffsets.length; pi++) {
          const [lat, pyOff] = this._probeOffsets[pi];
          this._occProbe.set(
            tp.x + this._occRight.x * lat,
            tp.y + pyOff,
            tp.z + this._occRight.z * lat,
          );
          this._occDir.subVectors(this._occProbe, this._occCamPos);
          const dist = this._occDir.length();
          if (dist <= 0.25) continue;
          this._occDir.divideScalar(dist);

          rc.set(this._occCamPos, this._occDir);
          rc.near = 0.01;
          rc.far = Math.max(0.05, dist - 0.18);
          const hits = rc.intersectObjects(this._occludableMeshes, false);
          for (let hi = 0; hi < hits.length; hi++) {
            const targetObj = hits[hi].object.userData.occludeGroup || hits[hi].object;
            if (targetObj.visible) {
              targetObj.visible = false;
              this._hiddenByOcclusion.add(targetObj);
              if (targetObj.userData.isWallGroup && this.boltsMesh) {
                this.boltsMesh.visible = false;
                this._hiddenByOcclusion.add(this.boltsMesh);
              }
            }
          }
        }
      }
    }
  }

  _buildBattleBox(maxAnisotropy) {
    const floorTex = createThemedFloorTextures('industrial', maxAnisotropy);
    const hazardTex = createHazardStripeTexture(maxAnisotropy);
    const rustedWallTex = createRustedSteelWallTexture(maxAnisotropy);
    const glassTex = createWallGlassTexture();
    const S = this.halfSize * 2;

    this.floorMat = new THREE.MeshStandardMaterial({
      map: floorTex.map,
      bumpMap: floorTex.bumpMap,
      bumpScale: 0.068,
      roughnessMap: floorTex.roughnessMap,
      metalness: 0.78,
      roughness: 0.62,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(S, S), this.floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.arenaGroup.add(floor);

    // Persistent scorches & gouges overlay
    const scarOverlay = new THREE.Mesh(
      new THREE.PlaneGeometry(S, S),
      new THREE.MeshBasicMaterial({ map: this.scorchLayer.texture, transparent: true, depthWrite: false }),
    );
    scarOverlay.rotation.x = -Math.PI / 2;
    scarOverlay.position.y = 0.011;
    this.arenaGroup.add(scarOverlay);

    // Subtle worn center combat ring decals
    this.ringMat = new THREE.MeshBasicMaterial({ color: '#cc7a18', transparent: true, opacity: 0.14 });
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.65, 2.86, 48).rotateX(-Math.PI / 2), this.ringMat);
    ring.position.y = 0.015;
    this.arenaGroup.add(ring);

    const outerRing = new THREE.Mesh(
      new THREE.RingGeometry(6.8, 6.94, 64).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#6e7c8e', transparent: true, opacity: 0.08 }),
    );
    outerRing.position.y = 0.012;
    this.arenaGroup.add(outerRing);

    // Starting boxes (subtle floor chalk lines)
    const makeStartBox = (x, color) => {
      const box = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.04 }));
      box.rotation.x = -Math.PI / 2; box.position.set(x, 0.013, 0);
      this.arenaGroup.add(box);
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(3.2, 0.02, 3.2)), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.18 }));
      edges.position.set(x, 0.02, 0);
      this.arenaGroup.add(edges);
    };
    makeStartBox(-6.5, '#24d6ff');
    makeStartBox(6.5, '#ff2e54');

    // Perimeter Caution Curb + Rusted Steel Kick-Plate + Chain-Link Wire-Mesh Fence
    const darkFrameMat = new THREE.MeshStandardMaterial({ color: '#14181f', metalness: 0.82, roughness: 0.52 });
    const rustedWallMat = new THREE.MeshStandardMaterial({ map: rustedWallTex, metalness: 0.74, roughness: 0.72 });
    const kickMat = new THREE.MeshStandardMaterial({ map: hazardTex, metalness: 0.42, roughness: 0.62 });
    const warehouseBackdropMat = new THREE.MeshStandardMaterial({ color: '#090c11', roughness: 0.94, metalness: 0.25, side: THREE.DoubleSide });

    const wallSides = [
      { pos: [0, 0, -this.halfSize], rotY: 0 },
      { pos: [0, 0, this.halfSize], rotY: Math.PI },
      { pos: [-this.halfSize, 0, 0], rotY: Math.PI / 2 },
      { pos: [this.halfSize, 0, 0], rotY: -Math.PI / 2 },
    ];
    this.beaconMat = new THREE.MeshStandardMaterial({ color: '#cc7a18', emissive: '#ff6a00', emissiveIntensity: 0.45 });

    // Instanced structural wall/floor bolts (single GPU draw call!)
    const boltGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.08, 6);
    const boltMat = new THREE.MeshStandardMaterial({ color: '#5b6675', metalness: 0.9, roughness: 0.35 });
    const boltCount = 80;
    const boltsMesh = new THREE.InstancedMesh(boltGeo, boltMat, boltCount);
    this.boltsMesh = boltsMesh;
    const dummy = new THREE.Object3D();
    let bi = 0;

    wallSides.forEach((side, sideIdx) => {
      const g = new THREE.Group();
      g.userData.isWallGroup = true;
      g.position.set(...side.pos);
      g.rotation.y = side.rotY;

      // Low yellow/black caution curb at floor level
      const curb = new THREE.Mesh(new THREE.BoxGeometry(S + 0.4, 0.24, 0.44), kickMat);
      curb.position.set(0, 0.12, 0); curb.receiveShadow = true; curb.castShadow = true;
      g.add(curb); this._registerOccluder(curb, g);

      // Solid rusted steel lower barrier wall
      const lowerWall = new THREE.Mesh(new THREE.BoxGeometry(S + 0.4, 0.84, 0.40), rustedWallMat);
      lowerWall.position.set(0, 0.66, 0); lowerWall.receiveShadow = true; lowerWall.castShadow = true;
      g.add(lowerWall); this._registerOccluder(lowerWall, g);

      // Horizontal steel mid-rail separating barrier wall & chain-link fence
      const midRail = new THREE.Mesh(new THREE.BoxGeometry(S + 0.5, 0.12, 0.44), darkFrameMat);
      midRail.position.set(0, 1.10, 0);
      g.add(midRail); this._registerOccluder(midRail, g);

      // 4 individual breakable dark chain-link wire-mesh fence panels per wall
      const panelW = S / 4;
      for (let pi = 0; pi < 4; pi++) {
        const mat = new THREE.MeshStandardMaterial({
          color: '#8d98a6',
          map: glassTex,
          transparent: true,
          opacity: 0.86,
          roughness: 0.52,
          metalness: 0.72,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(panelW - 0.1, 3.05), mat);
        panel.position.set(-S / 2 + panelW * (pi + 0.5), 2.66, -0.04);
        g.add(panel); this._registerOccluder(panel, g);
        this.glassPanels.push({ sideIdx, panelIdx: pi, mesh: panel, mat, crackLevel: 0 });
      }

      const rail = new THREE.Mesh(new THREE.BoxGeometry(S + 0.8, 0.28, 0.48), darkFrameMat);
      rail.position.set(0, 4.22, 0); g.add(rail); this._registerOccluder(rail, g);

      // Accumulating spark-burn wear overlay panel
      const wear = createWallWearCanvas();
      this.wallWearCanvases.push(wear);
      const wearPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(S, 3.05),
        new THREE.MeshBasicMaterial({ map: wear.texture, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
      );
      wearPlane.position.set(0, 2.66, -0.02);
      g.add(wearPlane); this._registerOccluder(wearPlane, g);

      // Keep the camera-facing front wall (+Z, sideIdx === 1) clear of banners and backdrop planes
      if (sideIdx !== 1) {
        // Fictional bot-part Sponsor Banners along upper perimeter walls (muted matte metal)
        const bannerPositions = sideIdx === 0 ? [-5.5, 5.5] : [0];
        bannerPositions.forEach((bx, bIdx) => {
          const bannerTex = createSponsorBannerTexture(sideIdx * 2 + bIdx);
          const banner = new THREE.Mesh(
            new THREE.PlaneGeometry(6.2, 1.48),
            new THREE.MeshStandardMaterial({ map: bannerTex, color: '#7c8591', roughness: 0.78, metalness: 0.2, side: THREE.DoubleSide }),
          );
          banner.position.set(bx, 5.15, -0.18);
          g.add(banner); this._registerOccluder(banner, g);
        });

        // Dark matte outer warehouse enclosure wall behind the fence
        const backWall = new THREE.Mesh(new THREE.PlaneGeometry(S + 14, 14), warehouseBackdropMat);
        backWall.position.set(0, 5.5, -4.8);
        g.add(backWall); this._registerOccluder(backWall, g);
      }

      const postStep = S / 6;
      for (let i = 0; i <= 6; i++) {
        const x = -this.halfSize + i * postStep;
        const beam = new THREE.Mesh(new THREE.BoxGeometry(0.18, 4.25, 0.26), darkFrameMat);
        beam.position.set(x, 2.12, -0.16); beam.castShadow = true; g.add(beam);
        this._registerOccluder(beam, g);
        if (bi < boltCount) {
          dummy.position.set(side.pos[0] + (sideIdx < 2 ? x : 0), 4.24, side.pos[2] + (sideIdx >= 2 ? x : 0));
          dummy.updateMatrix();
          boltsMesh.setMatrixAt(bi++, dummy.matrix);
        }
      }
      this.arenaGroup.add(g);
    });
    boltsMesh.instanceMatrix.needsUpdate = true;
    this.arenaGroup.add(boltsMesh);

    // Corner Bumper Towers + Pneumatic Corner Bumpers
    const cornerCoords = [
      [-this.halfSize + 0.65, -this.halfSize + 0.65, Math.PI / 4],
      [this.halfSize - 0.65, -this.halfSize + 0.65, -Math.PI / 4],
      [-this.halfSize + 0.65, this.halfSize - 0.65, (3 * Math.PI) / 4],
      [this.halfSize - 0.65, this.halfSize - 0.65, (-3 * Math.PI) / 4],
    ];
    for (const [cx, cz, ang] of cornerCoords) {
      const towerGroup = new THREE.Group();
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.72, 4.4, 8), darkFrameMat);
      tower.position.set(cx > 0 ? this.halfSize : -this.halfSize, 2.2, cz > 0 ? this.halfSize : -this.halfSize);
      tower.castShadow = true; towerGroup.add(tower);
      const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.26, 12), this.beaconMat);
      beacon.position.set(tower.position.x, 4.55, tower.position.z); towerGroup.add(beacon);
      this.arenaGroup.add(towerGroup);
      this._registerOccluder(tower, towerGroup);
      this._registerOccluder(beacon, towerGroup);

      const bumperMesh = new THREE.Mesh(
        new THREE.BoxGeometry(2.1, 0.62, 0.34),
        new THREE.MeshStandardMaterial({ color: '#9c4614', emissive: '#5a1e04', emissiveIntensity: 0.18, roughness: 0.48, metalness: 0.65 }),
      );
      bumperMesh.position.set(cx, 0.36, cz);
      bumperMesh.rotation.y = ang;
      this.arenaGroup.add(bumperMesh);
      this._registerOccluder(bumperMesh, bumperMesh);
      this.cornerBumpers.push({ mesh: bumperMesh, basePos: bumperMesh.position.clone(), normal: new THREE.Vector3(-Math.sign(cx), 0, -Math.sign(cz)).normalize(), kick: 0 });
    }

    // ─── Interactive Wall Buttons (trigger flame vents / killsaws / pit) ─────
    const btnDefs = [
      { pos: new THREE.Vector3(0, 0.45, -this.halfSize + 0.35), action: 'ventBarrage', color: '#ff5218' },
      { pos: new THREE.Vector3(0, 0.45, this.halfSize - 0.35), action: 'sawBarrage', color: '#24d6ff' },
    ];
    for (const def of btnDefs) {
      const mat = new THREE.MeshStandardMaterial({ color: def.color, emissive: def.color, emissiveIntensity: 0.55 });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.55, 0.28), mat);
      mesh.position.copy(def.pos);
      this.arenaGroup.add(mesh);
      this._registerOccluder(mesh, mesh);
      this.wallButtons.push({ mesh, mat, pos: def.pos, action: def.action, cooldown: 0 });
    }

    // ─── Magnetic Floor Strips (ferrous steel armor slowdown) ────────────────
    for (const sz of [-2.8, 2.8]) {
      const mat = new THREE.MeshBasicMaterial({ color: '#1c6fa3', transparent: true, opacity: 0.10 });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 1.3), mat);
      mesh.rotation.x = -Math.PI / 2; mesh.position.set(0, 0.014, sz);
      this.arenaGroup.add(mesh);
      this.magStrips.push({ mesh, mat, z: sz, halfW: 3.6, halfD: 0.65, active: true });
    }

    // ─── Variable Surface Traction Oil Slick Zones ─────────────────────────────
    for (const [ox, oz] of [[-3.4, 6.2], [3.4, -6.2]]) {
      const slick = new THREE.Mesh(
        new THREE.CircleGeometry(1.85, 22),
        new THREE.MeshStandardMaterial({ color: '#0d0f14', roughness: 0.06, metalness: 0.94, transparent: true, opacity: 0.72 }),
      );
      slick.rotation.x = -Math.PI / 2; slick.position.set(ox, 0.014, oz);
      this.arenaGroup.add(slick);
      this.oilZones.push({ x: ox, z: oz, radius: 1.85 });
    }

    // ─── Opening Floor Pit (7.6, 0, 7.6) ─────────────────────────────────────
    const pitGroup = new THREE.Group();
    pitGroup.position.copy(this.pitPos);
    const pitShaft = new THREE.Mesh(
      new THREE.BoxGeometry(this.pitHalf * 2, 3.6, this.pitHalf * 2),
      new THREE.MeshBasicMaterial({ color: '#050608', side: THREE.BackSide }),
    );
    pitShaft.position.y = -1.8;
    pitGroup.add(pitShaft);
    const pitGlow = new THREE.Mesh(
      new THREE.RingGeometry(1.6, 1.92, 4).rotateZ(Math.PI / 4).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#cc2f10', transparent: true, opacity: 0.14 }),
    );
    pitGlow.position.y = 0.025;
    pitGroup.add(pitGlow);
    this.pitGlowMat = pitGlow.material;
    this.pitDoor = new THREE.Mesh(
      new THREE.BoxGeometry(this.pitHalf * 2, 0.14, this.pitHalf * 2),
      new THREE.MeshStandardMaterial({ map: hazardTex, metalness: 0.5, roughness: 0.55 }),
    );
    this.pitDoor.position.y = -0.05;
    pitGroup.add(this.pitDoor);
    this.arenaGroup.add(pitGroup);

    // ─── Overhead Hammer Drop (Pulverizer) at (-7.2, 0, -7.2) ────────────────
    const hGroup = new THREE.Group();
    hGroup.position.copy(this.hammerZonePos);
    const hZone = new THREE.Mesh(
      new THREE.RingGeometry(1.4, 2.0, 28).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#b52222', transparent: true, opacity: 0.18 }),
    );
    hZone.position.y = 0.02;
    this.hammerZoneMat = hZone.material;
    hGroup.add(hZone);

    this.hammerPivot = new THREE.Group();
    this.hammerPivot.position.set(-2.3, 3.2, -2.3);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 4.2), darkFrameMat);
    arm.position.set(1.5, 0, 1.5); arm.rotation.y = Math.PI / 4;
    const head = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.95, 1.15), new THREE.MeshStandardMaterial({ color: '#b8321c', metalness: 0.8, roughness: 0.35 }));
    head.position.set(2.3, -0.1, 2.3); head.castShadow = true;
    this.hammerPivot.add(arm, head);
    this.hammerPivot.rotation.z = -0.85;
    hGroup.add(this.hammerPivot);
    this.arenaGroup.add(hGroup);
    this._registerOccluder(arm, this.hammerPivot);
    this._registerOccluder(head, this.hammerPivot);

    // ─── Overhead Warehouse Rafters, Stadium LED Banks & Moody Lighting ──────
    for (const tx of [-5.8, 5.8]) {
      const truss = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, S + 6), darkFrameMat);
      truss.position.set(tx, 7.6, 0); this.arenaGroup.add(truss);
      this._registerOccluder(truss, truss, true);
    }
    for (const rz of [-7.2, 0, 7.2]) {
      const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(S + 8, 0.34, 0.38), darkFrameMat);
      crossBeam.position.set(0, 7.85, rz); this.arenaGroup.add(crossBeam);
      this._registerOccluder(crossBeam, crossBeam, true);
      // Angled steel rafters rising into dark warehouse ceiling
      for (const side of [-1, 1]) {
        const rafter = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.24, 0.26), darkFrameMat);
        rafter.position.set(side * 6.2, 8.35, rz);
        rafter.rotation.z = side * -0.14;
        this.arenaGroup.add(rafter);
        this._registerOccluder(rafter, rafter, true);
      }
    }
    for (const lx of [-5.4, 0, 5.4]) {
      for (const lz of [-7.2, 7.2]) {
        const fixtureGroup = new THREE.Group();
        const housing = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.22, 0.62), darkFrameMat);
        housing.position.set(lx, 7.46, lz); fixtureGroup.add(housing);
        const fMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.35, 1.45, 1.65), toneMapped: false });
        const face = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.08, 0.45), fMat);
        face.position.set(lx, 7.35, lz); fixtureGroup.add(face);
        this.arenaGroup.add(fixtureGroup);
        this._registerOccluder(housing, fixtureGroup, true);
        this._registerOccluder(face, fixtureGroup, true);
        this.fixtureMats.push({ mat: fMat, phase: lx * 1.7 + lz * 0.9 });
      }
    }

    for (const sx of [-6, 6]) {
      const spot = new THREE.SpotLight(sx < 0 ? '#a8d4f0' : '#f0c496', 14, 28, Math.PI / 6.5, 0.75, 1.4);
      spot.position.set(sx, 7.2, 0);
      this.arenaGroup.add(spot, spot.target);
      this.sweepers.push({ spot, phase: sx < 0 ? 0 : Math.PI });
    }

    this.arenaHemi = new THREE.HemisphereLight('#4e6380', '#111010', 0.20);
    this.arenaGroup.add(this.arenaHemi);
    this.arenaKey = new THREE.DirectionalLight('#d6e3f5', 0.74);
    this.arenaKey.position.set(11, 20, 12);
    this.arenaKey.castShadow = true;
    this.arenaKey.shadow.bias = -0.0005;
    this.arenaKey.shadow.mapSize.set(2048, 2048);
    this.arenaKey.shadow.camera.left = -15; this.arenaKey.shadow.camera.right = 15;
    this.arenaKey.shadow.camera.top = 15; this.arenaKey.shadow.camera.bottom = -15;
    this.arenaGroup.add(this.arenaKey);
    this.arenaRim = new THREE.DirectionalLight('#c46c36', 0.24);
    this.arenaRim.position.set(-14, 10, -14);
    this.arenaGroup.add(this.arenaRim);

    // ─── Working Hazard 1: 4 Ground Killsaws ─────────────────────────────────
    const bladeSteelMat = new THREE.MeshStandardMaterial({ color: '#cdd6e3', emissive: '#ff4800', emissiveIntensity: 0.08, metalness: 0.95, roughness: 0.22 });
    [
      { x: -5.0, z: 0, rotY: 0 },
      { x: 5.0, z: 0, rotY: 0 },
      { x: 0, z: -5.0, rotY: Math.PI / 2 },
      { x: 0, z: 5.0, rotY: Math.PI / 2 },
    ].forEach((sp, idx) => {
      const group = new THREE.Group();
      group.position.set(sp.x, 0, sp.z); group.rotation.y = sp.rotY;
      group.add(new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 2.35), new THREE.MeshStandardMaterial({ color: '#0d0f13', metalness: 0.8, roughness: 0.6 })).translateY(0.01));
      const ledMat = new THREE.MeshStandardMaterial({ color: '#2c1f14', emissive: '#ff4400', emissiveIntensity: 0.15 });
      for (const sx of [-0.28, 0.28]) {
        const trim = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.045, 2.45), ledMat);
        trim.position.set(sx, 0.015, 0); group.add(trim);
      }
      const sawPivot = new THREE.Group(); sawPivot.position.y = -0.45;
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.76, 0.075, 24), bladeSteelMat.clone());
      disc.rotation.z = Math.PI / 2; sawPivot.add(disc);
      for (let t = 0; t < 12; t++) {
        const a = (t / 12) * Math.PI * 2;
        const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.2, 0.16), disc.material);
        tooth.position.set(0, Math.cos(a) * 0.72, Math.sin(a) * 0.72); tooth.rotation.x = a + 0.4;
        sawPivot.add(tooth);
      }
      group.add(sawPivot); this.arenaGroup.add(group);
      this.killsaws.push({ pos: new THREE.Vector3(sp.x, 0.25, sp.z), sawPivot, bladeMat: disc.material, ledMat, state: 'IDLE', timer: 3.5 + idx * 2.2, rise: 0, radius: 1.25 });
    });

    // ─── Working Hazard 2: 4 Floor Flame Vents ───────────────────────────────
    [{ x: -6.4, z: -6.4 }, { x: 6.4, z: -6.4 }, { x: -6.4, z: 6.4 }, { x: 6.4, z: 6.4 }].forEach((vp, idx) => {
      const group = new THREE.Group();
      group.position.set(vp.x, 0.015, vp.z);
      group.add(new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.15, 0.06, 16), darkFrameMat));
      group.add(new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.82, 0.07, 12), new THREE.MeshStandardMaterial({ color: '#141110', metalness: 0.9, roughness: 0.5 })));
      const ringMat = new THREE.MeshStandardMaterial({ color: '#3a1a0e', emissive: '#ff5200', emissiveIntensity: 0.15 });
      const warnRing = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.06, 8, 24).rotateX(Math.PI / 2), ringMat);
      warnRing.position.y = 0.04; group.add(warnRing);
      this.arenaGroup.add(group);
      this.flameVents.push({ pos: new THREE.Vector3(vp.x, 0.08, vp.z), ringMat, lightId: `vent${idx}`, state: 'IDLE', timer: 4.5 + idx * 2.5, radius: 1.55 });
    });
  }

  _buildDebrisPool() {
    const geo = new THREE.BoxGeometry(0.09, 0.04, 0.11);
    const mat = new THREE.MeshStandardMaterial({ color: '#3a414d', metalness: 0.85, roughness: 0.52 });
    this.debrisMesh = new THREE.InstancedMesh(geo, mat, MAX_DEBRIS);
    this.debrisMesh.frustumCulled = false;
    this.debrisData = [];
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MAX_DEBRIS; i++) {
      this.debrisMesh.setMatrixAt(i, zero);
      this.debrisData.push({ active: false, px: 0, py: -10, pz: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0 });
    }
    this.debrisCursor = 0;
    this.arenaGroup.add(this.debrisMesh);
    this._debObj = new THREE.Object3D();
  }

  spawnDebris(pos, count = 6) {
    for (let i = 0; i < count; i++) {
      const idx = this.debrisCursor;
      this.debrisCursor = (this.debrisCursor + 1) % MAX_DEBRIS;
      const d = this.debrisData[idx];
      d.active = true;
      d.px = pos.x + (Math.random() - 0.5) * 0.4;
      d.py = Math.max(0.25, pos.y + 0.15);
      d.pz = pos.z + (Math.random() - 0.5) * 0.4;
      d.vx = (Math.random() - 0.5) * 9.5;
      d.vy = 2.5 + Math.random() * 6.0;
      d.vz = (Math.random() - 0.5) * 9.5;
      d.rx = Math.random() * 6;
      d.ry = Math.random() * 6;
    }
  }

  _updateDebris(dt) {
    let dirty = false;
    for (let i = 0; i < MAX_DEBRIS; i++) {
      const d = this.debrisData[i];
      if (!d.active) continue;
      if (d.py > 0.045 || Math.abs(d.vx) > 0.08 || Math.abs(d.vz) > 0.08) {
        dirty = true;
        d.vy -= 21 * dt;
        d.px += d.vx * dt;
        d.py += d.vy * dt;
        d.pz += d.vz * dt;
        d.rx += dt * 7; d.ry += dt * 5;
        if (d.py <= 0.04) {
          d.py = 0.04; d.vy = -d.vy * 0.3; d.vx *= 0.65; d.vz *= 0.65;
        }
        d.px = Math.max(-this.halfSize + 0.4, Math.min(this.halfSize - 0.4, d.px));
        d.pz = Math.max(-this.halfSize + 0.4, Math.min(this.halfSize - 0.4, d.pz));
        this._debObj.position.set(d.px, d.py, d.pz);
        this._debObj.rotation.set(d.rx, d.ry, 0);
        this._debObj.scale.setScalar(0.8 + (i % 4) * 0.25);
        this._debObj.updateMatrix();
        this.debrisMesh.setMatrixAt(i, this._debObj.matrix);
      }
    }
    if (dirty) this.debrisMesh.instanceMatrix.needsUpdate = true;
  }

  _buildSandboxProps() {
    // Destructible scrap crates + swinging pendulum + damage pressure plate
    const crateGeo = new THREE.BoxGeometry(1.1, 1.1, 1.1);
    const crateMat = new THREE.MeshStandardMaterial({ color: '#9a6b38', roughness: 0.78, metalness: 0.15 });
    for (const [cx, cz] of [[0, -2.5], [2.2, 1.5], [-2.2, 3.2], [4.2, -3.5]]) {
      const m = new THREE.Mesh(crateGeo, crateMat.clone());
      m.position.set(cx, 0.55, cz); m.castShadow = true;
      this.sandboxGroup.add(m);
      this.crates.push({ mesh: m, home: new THREE.Vector3(cx, 0.55, cz), hp: 40, broken: false });
    }
    this.pendulumPivot = new THREE.Group();
    this.pendulumPivot.position.set(0, 6.2, 0);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 5.2, 8), new THREE.MeshStandardMaterial({ color: '#454e5e', metalness: 0.9, roughness: 0.3 }));
    rod.position.y = -2.6;
    const bob = new THREE.Mesh(new THREE.SphereGeometry(0.65, 16, 16), new THREE.MeshStandardMaterial({ color: '#ff5d14', emissive: '#ff2b00', emissiveIntensity: 0.3, metalness: 0.75, roughness: 0.25 }));
    bob.position.y = -5.1;
    this.pendulumPivot.add(rod, bob);
    this.sandboxGroup.add(this.pendulumPivot);

    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(3.6, 3.6).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#8aff36', transparent: true, opacity: 0.28 }),
    );
    plate.position.set(0, 0.02, 0);
    this.sandboxGroup.add(plate);
  }

  _buildGarageStage(maxAnisotropy) {
    const floorTex = createThemedFloorTextures('industrial', maxAnisotropy);
    const hazardTex = createHazardStripeTexture(maxAnisotropy);
    const studioFloor = new THREE.Mesh(
      new THREE.CircleGeometry(18, 48).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: floorTex.map, bumpMap: floorTex.bumpMap, bumpScale: 0.035, roughnessMap: floorTex.roughnessMap, metalness: 0.76, roughness: 0.56 }),
    );
    studioFloor.position.y = -0.36; studioFloor.receiveShadow = true;
    this.garageGroup.add(studioFloor);

    this.turntable = new THREE.Group();
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(2.85, 3.15, 0.34, 48), new THREE.MeshStandardMaterial({ color: '#1b2028', metalness: 0.86, roughness: 0.42 }));
    deck.position.y = -0.17; deck.receiveShadow = true;
    this.turntable.add(deck);
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(2.86, 0.045, 10, 64).rotateX(Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#d98a18', emissive: '#ff6e12', emissiveIntensity: 0.55 }),
    );
    rim.position.y = -0.02; this.turntable.add(rim);
    const apron = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.32, 0.14, 48, 1, true), new THREE.MeshStandardMaterial({ map: hazardTex, side: THREE.DoubleSide, roughness: 0.65 }));
    apron.position.y = -0.28; this.turntable.add(apron);
    this.garageGroup.add(this.turntable);

    this.garageHemi = new THREE.HemisphereLight('#6f88a8', '#121010', 0.18);
    this.garageKey = new THREE.SpotLight('#eef3fa', 24, 28, Math.PI / 4, 0.55, 1.4);
    this.garageKey.position.set(4.5, 8.5, 5.5); this.garageKey.castShadow = true;
    this.garageCyanRim = new THREE.DirectionalLight('#289ec4', 0.24); this.garageCyanRim.position.set(-6, 4, -5);
    this.garageWarmRim = new THREE.DirectionalLight('#c46224', 0.22); this.garageWarmRim.position.set(6, 3, -4);
    this.garageGroup.add(this.garageHemi, this.garageKey, this.garageCyanRim, this.garageWarmRim);
  }

  setGarageLighting(preset = 'studio') {
    if (preset === 'arena') {
      this.garageKey.color.set('#dcebff'); this.garageKey.intensity = 30;
      this.garageCyanRim.color.set('#6482b8'); this.garageWarmRim.color.set('#bf7a32');
    } else if (preset === 'forge') {
      this.garageKey.color.set('#ffd0aa'); this.garageKey.intensity = 22;
      this.garageCyanRim.color.set('#bf3610'); this.garageWarmRim.color.set('#c46818');
    } else {
      this.garageKey.color.set('#eef3fa'); this.garageKey.intensity = 24;
      this.garageCyanRim.color.set('#289ec4'); this.garageWarmRim.color.set('#c46224');
    }
  }

  setTheme(themeId) {
    const id = THEME_LIGHTING[themeId] ? themeId : 'industrial';
    this.themeId = id;
    const t = THEME_LIGHTING[id];
    const tex = createThemedFloorTextures(id, this.maxAnisotropy);
    this.floorMat.map = tex.map;
    this.floorMat.bumpMap = tex.bumpMap;
    this.floorMat.roughnessMap = tex.roughnessMap;
    this.floorMat.needsUpdate = true;
    this.scene.background.set(t.bg);
    if (this.scene.fog) this.scene.fog.color.set(t.bg);
    this.arenaHemi.color.set(t.hemiSky);
    this.arenaHemi.groundColor.set(t.hemiGnd);
    this.arenaKey.color.set(t.key);
    this.arenaRim.color.set(t.rim);
    this.ringMat.color.set(t.neon);
    this.beaconMat.color.set(t.neon);
    this.beaconMat.emissive.set(t.neon);
  }

  setSandboxMode(active) {
    this.sandboxGroup.visible = active;
    if (active) {
      for (const c of this.crates) {
        c.broken = false; c.hp = 40; c.mesh.visible = true; c.mesh.position.copy(c.home);
      }
    }
  }

  crackWallPanel(hitPos) {
    // Pick nearest polycarbonate panel to wall impact
    let best = null;
    let bestDist = Infinity;
    for (const p of this.glassPanels) {
      const wp = new THREE.Vector3();
      p.mesh.getWorldPosition(wp);
      const d = Math.hypot(hitPos.x - wp.x, hitPos.z - wp.z);
      if (d < bestDist) { bestDist = d; best = p; }
    }
    if (best && best.crackLevel < 3) {
      best.crackLevel++;
      best.mat.map = createCrackedGlassTexture(best.crackLevel);
      best.mat.opacity = 0.90 + best.crackLevel * 0.03;
      best.mat.needsUpdate = true;
    }
  }

  stampWallWear(hitPos) {
    // Map world position onto nearest of the 4 BattleBox walls
    const S = this.halfSize;
    const dists = [
      Math.abs(hitPos.z + S), // 0: north (-Z)
      Math.abs(hitPos.z - S), // 1: south (+Z)
      Math.abs(hitPos.x + S), // 2: west (-X)
      Math.abs(hitPos.x - S), // 3: east (+X)
    ];
    const side = dists.indexOf(Math.min(...dists));
    const wear = this.wallWearCanvases[side];
    if (!wear) return;
    const u = side < 2 ? (hitPos.x / (S * 2)) + 0.5 : (hitPos.z / (S * 2)) + 0.5;
    const v = Math.max(0.06, Math.min(0.88, (hitPos.y - 0.5) / 3.25));
    wear.stampWallBurn(u, v, 14 + Math.random() * 16);
  }

  scrubArena() {
    this.scorchLayer.clear();
    for (const w of this.wallWearCanvases) w.clear();
    const cleanGlass = createWallGlassTexture();
    for (const p of this.glassPanels) {
      p.crackLevel = 0;
      p.mat.map = cleanGlass;
      p.mat.opacity = 0.86;
      p.mat.needsUpdate = true;
    }
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MAX_DEBRIS; i++) {
      this.debrisData[i].active = false;
      this.debrisMesh.setMatrixAt(i, zero);
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;
  }

  triggerButtonAction(action, audio) {
    if (action === 'ventBarrage') {
      for (const v of this.flameVents) { v.state = 'ACTIVE'; v.timer = 4.5; }
      audio?.playHazardSiren('vent');
    } else if (action === 'sawBarrage') {
      for (const s of this.killsaws) { s.state = 'ACTIVE'; s.timer = 5.0; }
      audio?.playHazardSiren('saw');
    }
  }

  triggerCrowdHazard(type, audio) {
    if (type === 'vents') {
      this.triggerButtonAction('ventBarrage', audio);
      return 'FLAME VENTS FIRED!';
    }
    if (type === 'saws') {
      this.triggerButtonAction('sawBarrage', audio);
      return 'KILLSAWS ACTIVATED!';
    }
    if (type === 'pit') {
      this.pitState = 'WARNING';
      audio?.playHazardSiren('pit');
      window.setTimeout(() => { if (this.pitState === 'WARNING') this.pitState = 'OPEN'; }, 1200);
      return 'CORNER PIT DROPPING!';
    }
    if (type === 'hammer') {
      this.hammerState = 'ARMING';
      this.hammerTimer = 0.35;
      audio?.playHazardSiren('hammer');
      return 'HAMMER INCOMING!';
    }
    return 'HAZARD TRIGGERED!';
  }

  attachPhysicsBodies(world, wallMaterial, floorMaterial, ceilingMaterial = wallMaterial) {
    const floorBody = new CANNON.Body({ type: CANNON.Body.STATIC, material: floorMaterial, shape: new CANNON.Plane() });
    floorBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    world.addBody(floorBody);
    this.floorBody = floorBody;

    const wallThickness = 4.0;
    const wallHeight = 12.0;
    const S = this.halfSize;
    for (const def of [
      { pos: [0, 5.0, -(S + wallThickness / 2)], half: [S + wallThickness, wallHeight / 2, wallThickness / 2] },
      { pos: [0, 5.0, S + wallThickness / 2], half: [S + wallThickness, wallHeight / 2, wallThickness / 2] },
      { pos: [-(S + wallThickness / 2), 5.0, 0], half: [wallThickness / 2, wallHeight / 2, S + wallThickness] },
      { pos: [S + wallThickness / 2, 5.0, 0], half: [wallThickness / 2, wallHeight / 2, S + wallThickness] },
    ]) {
      const body = new CANNON.Body({ type: CANNON.Body.STATIC, material: wallMaterial, shape: new CANNON.Box(new CANNON.Vec3(...def.half)), position: new CANNON.Vec3(...def.pos) });
      body.userData = { isWall: true };
      world.addBody(body);
    }

    const ceilingHalfY = 2.0;
    const ceiling = new CANNON.Body({
      type: CANNON.Body.STATIC,
      material: ceilingMaterial,
      shape: new CANNON.Box(new CANNON.Vec3(S + wallThickness, ceilingHalfY, S + wallThickness)),
      position: new CANNON.Vec3(0, ARENA_CEILING + ceilingHalfY, 0),
    });
    ceiling.userData = { isCeiling: true };
    world.addBody(ceiling);
  }

  setMode(mode) {
    const inGarage = mode === 'GARAGE';
    this.garageGroup.visible = inGarage;
    this.arenaGroup.visible = !inGarage;
  }

  resetHazards() {
    this.pitState = 'CLOSED';
    this.pitOpenProgress = 0;
    this.pitDoor.position.set(0, -0.05, 0);
    this.hammerState = 'IDLE';
    this.hammerTimer = 0;
    this.hammerHitPending = false;
    this.killsaws.forEach((s, idx) => {
      s.state = 'IDLE'; s.timer = 3.5 + idx * 2.1; s.rise = 0; s.sawPivot.position.y = -0.45;
      s.bladeMat.emissiveIntensity = 0.08; s.ledMat.emissiveIntensity = 0.15;
    });
    this.flameVents.forEach((v, idx) => {
      v.state = 'IDLE'; v.timer = 4.5 + idx * 2.4; v.ringMat.emissiveIntensity = 0.15;
    });
    for (const b of this.wallButtons) b.cooldown = 0;
  }

  updateHazards(dt, combatActive, fireEngine, audio, { matchTimer = 180, mode = '1P_AI', botPositions = [], overtime = false } = {}) {
    const t = performance.now() * 0.001;
    const rateMul = overtime ? 1.8 : 1.0;

    // Sweeping Arena Spotlights & gently flickering overhead fluorescents
    for (const sw of this.sweepers) {
      sw.spot.target.position.set(Math.sin(t * 0.7 + sw.phase) * 7.5, 0, Math.cos(t * 0.52 + sw.phase) * 6.5);
    }
    for (const fm of this.fixtureMats) {
      if (this.lowStimulus) {
        fm.mat.color.setRGB(1.25, 1.35, 1.55);
      } else {
        const flick = Math.sin(t * 31 + fm.phase) * Math.sin(t * 7.3 + fm.phase * 2) > 0.92 ? 0.55 : 0.95 + 0.08 * Math.sin(t * 3.1 + fm.phase);
        fm.mat.color.setRGB(1.35 * flick, 1.45 * flick, 1.65 * flick);
      }
    }
    if (this.sandboxGroup.visible) {
      this.pendulumPivot.rotation.z = Math.sin(t * 1.9) * 0.68;
    }

    // Opening Floor Pit logic (opens in final 60s or immediately in Sumo!)
    const shouldOpenPit = mode === 'SUMO' || (combatActive && matchTimer <= 60);
    if (shouldOpenPit && this.pitState === 'CLOSED') {
      this.pitState = mode === 'SUMO' ? 'OPEN' : 'WARNING';
      audio?.playHazardSiren('pit');
      window.setTimeout(() => { if (this.pitState === 'WARNING') this.pitState = 'OPEN'; }, 2000);
    }
    const targetOpen = this.pitState === 'OPEN' ? 1 : 0;
    this.pitOpenProgress += (targetOpen - this.pitOpenProgress) * Math.min(1, dt * 2.6);
    this.pitDoor.position.x = this.pitOpenProgress * (this.pitHalf * 2.15);
    this.pitGlowMat.opacity = this.pitState === 'WARNING' ? 0.28 + Math.abs(Math.sin(t * 14)) * 0.42 : this.pitState === 'OPEN' ? 0.68 : 0.12;

    // Overhead Hammer Drop logic
    let botInHammer = false;
    for (const bp of botPositions) {
      if (Math.hypot(bp.x - this.hammerZonePos.x, bp.z - this.hammerZonePos.z) < this.hammerZoneRadius) botInHammer = true;
    }
    if (combatActive) {
      if (this.hammerState === 'IDLE' && botInHammer) {
        this.hammerState = 'ARMING'; this.hammerTimer = 0.65;
        audio?.playHazardSiren('hammer');
      } else if (this.hammerState === 'ARMING') {
        this.hammerTimer -= dt;
        this.hammerPivot.rotation.z = -0.85 - (0.65 - this.hammerTimer) * 0.3;
        if (this.hammerTimer <= 0) { this.hammerState = 'SLAM'; this.hammerTimer = 0.22; this.hammerHitPending = true; }
      } else if (this.hammerState === 'SLAM') {
        this.hammerTimer -= dt;
        this.hammerPivot.rotation.z = 0.14;
        if (this.hammerTimer <= 0) { this.hammerState = 'RETRACT'; this.hammerTimer = 2.6; }
      } else if (this.hammerState === 'RETRACT') {
        this.hammerTimer -= dt;
        this.hammerPivot.rotation.z += (-0.85 - this.hammerPivot.rotation.z) * Math.min(1, dt * 2.4);
        if (this.hammerTimer <= 0) this.hammerState = 'IDLE';
      }
      this.hammerZoneMat.opacity = this.hammerState === 'ARMING' ? 0.36 + Math.sin(t * 32) * 0.22 : 0.16;
    }

    // Wall button cooldowns + corner bumper animations
    for (const b of this.wallButtons) {
      b.cooldown = Math.max(0, b.cooldown - dt);
      b.mat.emissiveIntensity = b.cooldown > 0 ? 0.15 : 0.55;
    }
    for (const cb of this.cornerBumpers) {
      cb.kick = Math.max(0, cb.kick - dt * 5.0);
      cb.mesh.position.copy(cb.basePos).addScaledVector(cb.normal, cb.kick * 0.38);
    }

    // Magnetic strips pulse
    const magOn = Math.sin(t * 0.55) > -0.2;
    for (const ms of this.magStrips) {
      ms.active = magOn;
      ms.mat.opacity = magOn ? 0.11 + Math.sin(t * 8) * 0.03 : 0.03;
    }

    // Killsaws & Flame Vents
    let anySawActive = false;
    let anyVentActive = false;
    let anyWarning = false;
    for (const saw of this.killsaws) {
      if (combatActive) {
        saw.timer -= dt * rateMul;
        if (saw.state === 'IDLE' && saw.timer <= 0) { saw.state = 'WARNING'; saw.timer = 1.6; audio?.playHazardSiren('saw'); }
        else if (saw.state === 'WARNING' && saw.timer <= 0) { saw.state = 'ACTIVE'; saw.timer = 4.2; }
        else if (saw.state === 'ACTIVE' && saw.timer <= 0) { saw.state = 'IDLE'; saw.timer = 7.5 + Math.random() * 3.0; }
      }
      if (saw.state === 'WARNING') { anyWarning = true; saw.ledMat.emissiveIntensity = 0.45 + Math.sin(t * 22) * 0.3 + 0.3; saw.rise = Math.max(0, saw.rise - dt * 1.4); }
      else if (saw.state === 'ACTIVE') { anySawActive = true; saw.rise = Math.min(1, saw.rise + dt * 4.5); saw.sawPivot.rotation.x += dt * 34; saw.bladeMat.emissiveIntensity = 0.45; saw.ledMat.emissiveIntensity = 0.95; }
      else { saw.rise = Math.max(0, saw.rise - dt * 2.2); saw.sawPivot.rotation.x += dt * 1.5; saw.bladeMat.emissiveIntensity = 0.08; saw.ledMat.emissiveIntensity = 0.15; }
      saw.sawPivot.position.y = -0.46 + saw.rise * 0.56;
    }

    for (const vent of this.flameVents) {
      if (combatActive) {
        vent.timer -= dt * rateMul;
        if (vent.state === 'IDLE' && vent.timer <= 0) { vent.state = 'WARNING'; vent.timer = 1.5; audio?.playHazardSiren('vent'); }
        else if (vent.state === 'WARNING' && vent.timer <= 0) { vent.state = 'ACTIVE'; vent.timer = 3.4; }
        else if (vent.state === 'ACTIVE' && vent.timer <= 0) { vent.state = 'IDLE'; vent.timer = 8.5 + Math.random() * 3.5; }
      }
      if (vent.state === 'WARNING') { anyWarning = true; vent.ringMat.emissiveIntensity = 0.45 + Math.sin(t * 20) * 0.3; }
      else if (vent.state === 'ACTIVE') { anyVentActive = true; vent.ringMat.emissiveIntensity = 1.0; fireEngine.emitFlameVentPillar(vent.pos, dt, vent.lightId); }
      else { vent.ringMat.emissiveIntensity = 0.15; }
    }

    this._updateDebris(dt);
    audio?.setFlameState('vent', anyVentActive ? 0.8 : 0);

    if (overtime) this.hazardStatus = 'SUDDEN DEATH 2X';
    else if (this.pitState === 'OPEN') this.hazardStatus = 'PIT OPEN!';
    else if (anySawActive && anyVentActive) this.hazardStatus = 'ALL HAZARDS LIVE';
    else if (anySawActive) this.hazardStatus = 'KILLSAWS ACTIVE';
    else if (anyVentActive) this.hazardStatus = 'FLAME VENTS HOT';
    else if (anyWarning || this.pitState === 'WARNING') this.hazardStatus = 'HAZARD WARNING';
    else this.hazardStatus = 'HAZARDS ARMED';
  }
}
