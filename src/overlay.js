import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { units, GATE_H, GATE_W } from './plan.js';
import { box } from './geo.js';

const COLOR = { free: '#1d7049', taken: '#a5342b' };

function atlas() {
  const c = document.createElement('canvas'); c.width = c.height = 2048; const g = c.getContext('2d');
  g.font = '700 108px "Hanken Grotesk Variable"'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
  units.forEach((u, i) => { u.cell = i; g.fillText(u.label, (i % 8) * 256 + 128, Math.floor(i / 8) * 128 + 70); });
  const t = new THREE.CanvasTexture(c); t.anisotropy = 16; t.colorSpace = THREE.SRGBColorSpace; return t;
}
function numberPlane(u, w) {
  const g = new THREE.PlaneGeometry(w, w / 2), uv = g.attributes.uv, cx = u.cell % 8, cy = Math.floor(u.cell / 8);
  for (let i = 0; i < 4; i++) uv.setXY(i, (cx + uv.getX(i)) / 8, 1 - (cy + 1 - uv.getY(i)) / 16);
  return g;
}

export function buildOverlay() {
  const map = atlas();
  const gateInk = new THREE.MeshStandardMaterial({ map, color: '#2d363b', transparent: true, depthWrite: false, roughness: .7 });
  for (const u of units) {
    const b = u.b, gap = .1, x0 = -u.s1 + gap, x1 = -u.s0 - gap;
    let z0 = u.front + u.dir * .12, z1 = u.front + u.dir * (u.depth - .14); if (z0 > z1) [z0, z1] = [z1, z0];
    const xm = (x0 + x1) / 2, zm = (z0 + z1) / 2, off = .2;
    const cap = new THREE.Mesh(box(x0, x1, z0, z1, (z) => b.roofY(z) + off, (z) => b.roofY(z) + off + .05),
      new THREE.MeshStandardMaterial({ transparent: true, opacity: 0, roughness: .8, depthWrite: false }));
    const h0 = (z) => b.roofY(z) + off - .02, h1 = (z) => b.roofY(z) + off + .07, e = .07;
    const edge = new THREE.Mesh(mergeGeometries([box(x0, x0 + e, z0, z1, h0, h1), box(x1 - e, x1, z0, z1, h0, h1), box(x0 + e, x1 - e, z0, z0 + e, h0, h1), box(x0 + e, x1 - e, z1 - e, z1, h0, h1)]),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    cap.renderOrder = 2; edge.renderOrder = 3;
    // Nummer liegt auf der geneigten Fläche
    const label = new THREE.Mesh(numberPlane(u, 3.5), new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0, depthWrite: false }));
    label.renderOrder = 4; label.position.set(xm, b.roofY(zm) + off + .08, zm);
    label.userData.slope = Math.atan2(b.roofY(z1) - b.roofY(z0), z1 - z0);
    const g = new THREE.Group(); g.add(cap, edge, label); b.group.add(g);
    // Grundfläche für die Ansicht ohne Dach
    const tile = new THREE.Mesh(box(x0 + .06, x1 - .06, z0 + .06, z1 - .06, .005, .03), new THREE.MeshStandardMaterial({ transparent: true, opacity: 0, roughness: .8, depthWrite: false }));
    tile.receiveShadow = true; tile.visible = false; b.group.add(tile);
    const floorNo = new THREE.Mesh(numberPlane(u, 3.1), label.material.clone()); floorNo.renderOrder = 4; floorNo.position.set(xm, .8, zm); floorNo.userData.slope = 0; b.group.add(floorNo);
    u.view = { g, cap, edge, label, tile, floorNo, k: 0, lift: 0 };
    cap.userData.unit = tile.userData.unit = u;
    if (u.gate !== null) {
      const f = u.front, d = u.dir;
      // Torlicht: Statusleiste über dem Tor
      const lamp = new THREE.Mesh(box(-u.gate - GATE_W / 2, -u.gate + GATE_W / 2, Math.min(f - d * .035, f), Math.max(f - d * .035, f), GATE_H + .09, GATE_H + .17), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0 }));
      b.group.add(lamp); u.view.lamp = lamp;
      const n = new THREE.Mesh(numberPlane(u, 1.35), gateInk); n.matrixAutoUpdate = false; n.receiveShadow = true;
      n.geometry.translate(.72, 0, 0); if (d > 0) n.geometry.rotateY(Math.PI);
      n.geometry.translate(0, .2, -d * .034); n.matrix.copy(u.numberPose); b.group.add(n); u.numberMesh = n;
      // Klickfläche vor dem Tor
      const hit = new THREE.Mesh(box(-u.s1, -u.s0, Math.min(f, f - d * .2), Math.max(f, f - d * .2), 0, 4.3), new THREE.MeshBasicMaterial());
      hit.visible = false; hit.userData.unit = u; b.group.add(hit); u.view.hit = hit;
    }
    paint(u);
  }
}

export function paint(u) {
  const c = new THREE.Color(COLOR[u.status]), v = u.view;
  v.cap.material.color.copy(c); v.cap.material.emissive.copy(c).multiplyScalar(.05);
  v.edge.material.color.set('#ffffff'); v.tile.material.color.copy(c);
  v.lamp?.material.color.copy(c);
}
const tilt = new THREE.Quaternion(), turn = new THREE.Quaternion(), e = new THREE.Euler();
let last = null;
// Nummern drehen sich zur Kameraseite, damit sie nie auf dem Kopf stehen
export function faceLabels(camera) {
  const m = camera.matrixWorld.elements, ux = m[4], uz = m[6], above = m[9] > .97;
  const turnZ = above && Math.abs(ux) > Math.abs(uz) ? (ux > 0 ? -Math.PI / 2 : Math.PI / 2) : uz < 0 ? 0 : Math.PI;
  if (turnZ === last) return; last = turnZ;
  for (const u of units) for (const l of [u.view.label, u.view.floorNo]) {
    tilt.setFromEuler(e.set(-l.userData.slope, 0, 0)); turn.setFromEuler(e.set(-Math.PI / 2, 0, turnZ));
    l.quaternion.copy(tilt).multiply(turn);
  }
}
