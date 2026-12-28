import * as THREE from 'three';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';

export function buildPrintableBotGroup(botVisual) {
  const exportGroup = new THREE.Group();
  const excluded = new Set([
    botVisual.spinRingMesh,
    botVisual.comMarker,
    ...(botVisual.afterburnerCones || []).map((c) => c.mesh),
  ]);

  botVisual.root.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(botVisual.root.matrixWorld).invert();
  const tmpMat = new THREE.Matrix4();
  const tempGeos = [];
  let solidCount = 0;

  botVisual.root.traverse((obj) => {
    if (!obj.isMesh || !obj.visible) return;
    if (excluded.has(obj)) return;
    // Skip transparent decals, glow planes, or anything inside excluded parents
    let p = obj;
    while (p) {
      if (excluded.has(p) || !p.visible) return;
      p = p.parent;
    }
    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    if (mat?.transparent && mat?.depthWrite === false) return;
    if (!obj.geometry?.attributes?.position) return;

    const clonedGeo = obj.geometry.clone();
    tmpMat.multiplyMatrices(invRoot, obj.matrixWorld);
    clonedGeo.applyMatrix4(tmpMat);
    tempGeos.push(clonedGeo);

    const mesh = new THREE.Mesh(clonedGeo);
    exportGroup.add(mesh);
    solidCount++;
  });

  // Add a thin solid trophy plinth connecting wheels/treads into a single printable piece
  const bbox = new THREE.Box3().setFromObject(exportGroup);
  if (solidCount > 0 && Number.isFinite(bbox.min.y)) {
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    bbox.getSize(size);
    bbox.getCenter(center);

    const plinthGeo = new THREE.CylinderGeometry(
      Math.max(size.x, size.z) * 0.58,
      Math.max(size.x, size.z) * 0.62,
      0.12,
      36,
    );
    plinthGeo.translate(center.x, bbox.min.y - 0.04, center.z);
    tempGeos.push(plinthGeo);
    exportGroup.add(new THREE.Mesh(plinthGeo));
  }

  // Scale up (~100mm desk trophy), rotate +90deg X for standard Z-up 3D printer bed alignment, seat Zmin at 0
  exportGroup.scale.setScalar(45);
  exportGroup.rotation.x = Math.PI / 2;
  exportGroup.updateMatrixWorld(true);

  const finalBox = new THREE.Box3().setFromObject(exportGroup);
  if (Number.isFinite(finalBox.min.z)) {
    exportGroup.position.z -= finalBox.min.z;
    exportGroup.updateMatrixWorld(true);
  }

  return {
    group: exportGroup,
    solidCount,
    dispose() {
      tempGeos.forEach((g) => g.dispose());
    },
  };
}

export function exportBotToSTL(botVisual, botName = 'clanker-bot') {
  const { group, solidCount, dispose } = buildPrintableBotGroup(botVisual);
  try {
    const exporter = new STLExporter();
    const dataView = exporter.parse(group, { binary: true });

    if (typeof document !== 'undefined' && typeof Blob !== 'undefined' && typeof URL !== 'undefined') {
      const safeName = String(botName || 'clanker-bot').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'clanker-bot';
      const blob = new Blob([dataView], { type: 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${safeName}-trophy.stl`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    return { dataView, solidCount };
  } finally {
    dispose();
  }
}
