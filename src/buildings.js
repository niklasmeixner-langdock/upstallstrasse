import * as THREE from 'three';
import { R1, R2, units, EAVE, GATE_H, GATE_W, BAY, EDGE } from './plan.js';
import { box, Batch } from './geo.js';
import { M, cutDepth } from './materials.js';

// Lokales Gebäudesystem: x läuft von 0 (Nordkante) nach -Länge (Süden), z von der Westfront nach Osten.
const T = .14, PANELS = 7, PH = GATE_H / PANELS;

export function buildBuildings(scene) {
  const roofs = [];
  for (const b of [R1, R2]) {
    const g = (b.group = new THREE.Group());
    g.position.set(b.origin[0], 0, b.origin[1]); g.rotation.y = b.rot; scene.add(g);
    const w = new Batch(), r = new Batch();
    const top = (z) => b.roofY(z) - .02, L = b.length;
    if (b === R1) w.add(M.floor, box(-L, 0, 0, b.depth, -.3, 0));
    else w.add(M.floor, box(-L, 0, 0, b.shallow, -.3, 0), box(-L, -b.step, b.shallow, b.depth, -.3, 0));

    // Torfronten
    for (const [z, dir] of b === R1 ? [[0, 1], [b.depth, -1]] : [[0, 1]]) {
      const za = Math.min(z, z + dir * T), zb = Math.max(z, z + dir * T);
      w.add(M.sheet, box(-L, 0, za, zb, GATE_H, EAVE - .02));
      const gates = units.filter((u) => u.b === b && u.front === z && u.gate !== null).map((u) => u.gate).sort((p, q) => p - q);
      let s = 0;
      for (const c of [...gates, null]) {
        const end = c === null ? L : c - GATE_W / 2;
        // R2.22 hat laut Ansicht West eine geschlossene Blechfront
        if (b === R2 && c === null) w.add(M.dark, box(-s - .3, -s, za, zb, 0, GATE_H)), w.add(M.sheet, box(-L, -s - .3, za, zb, 0, GATE_H));
        else w.add(M.dark, box(-end, -s, za, zb, 0, GATE_H));
        s = c === null ? L : c + GATE_W / 2;
      }
      // Sturzprofil, Rinne, Fallrohre
      const o = (d0, d1) => [Math.min(z - dir * d0, z - dir * d1), Math.max(z - dir * d0, z - dir * d1)];
      w.add(M.dark, box(-L, 0, ...o(0, .03), GATE_H, GATE_H + .09), box(-L - .05, .05, ...o(0, .15), EAVE - .13, EAVE + .01));
      for (let a = b === R1 ? 3 : 2; a < L / BAY - 1; a += 3) {
        const x = -(EDGE + a * BAY);
        w.add(M.dark, box(x - .05, x + .05, ...o(.02, .12), 0, EAVE - .1));
      }
    }
    // Giebel und Rückwände
    const gable = (x0, x1, z0, z1, mat = M.sheet) => w.add(mat, box(x0, x1, z0, z1, 0, top));
    if (b === R1) for (const [x0, x1] of [[-T - .04, 0], [-L, -L + T + .04]]) { gable(x0, x1, T, 8.15); gable(x0, x1, 8.15, 16.3 - T); }
    else {
      gable(-T - .04, 0, T, b.shallow); gable(-b.step - T / 2, -b.step + T / 2, b.shallow - T, b.depth);
      gable(-L, -L + T + .04, T, b.depth);
      gable(-b.step, 0, b.shallow - T, b.shallow); gable(-L, -b.step, b.depth - T, b.depth);
      // Südgiebel: Fenster, Tür R2.22, WC-Tür; Ostfenster
      const sx = -L, dz = (z0, z1, y0, y1, mat, d) => w.add(mat, box(sx - d, sx + .02, z0, z1, y0, y1));
      dz(3.66, 4.78, 1, 2.16, M.dark, .025); dz(3.74, 4.7, 1.08, 2.08, M.glass, .035);
      for (const z0 of [6.91, 8.565]) { dz(z0 - .06, z0 + .945, 0, 2.08, M.dark, .025); dz(z0, z0 + .885, .02, 2.01, M.door, .05); dz(z0 + .74, z0 + .82, .98, 1.06, M.dark, .1); }
      w.add(M.dark, box(sx + .54, sx + 1.66, b.depth, b.depth + .025, 1, 2.16)); w.add(M.glass, box(sx + .62, sx + 1.58, b.depth, b.depth + .035, 1.08, 2.08));
      w.add(M.inner, box(-L + T, -L + BAY, 8.2, 8.34, 0, 2.6)); // WC-Trennwand
    }
    // Trennwände; Brandwand in Gebäudemitte
    const axes = b === R1 ? 20 : 22, fw = b === R1 ? 10 : 11;
    for (let i = 1; i < axes; i++) {
      const x = -(EDGE + i * BAY), h = i === fw ? .0875 : T / 2, mat = i === fw ? M.fire : M.inner;
      if (b === R1) { gable(x - h, x + h, T, 8.15, mat); gable(x - h, x + h, 8.15, 16.3 - T, mat); }
      else gable(x - h, x + h, T, (i <= 5 ? b.shallow : b.depth) - T, mat);
    }
    if (b === R1) w.add(M.inner, box(-L + T, -T, 8.15 - T / 2, 8.15 + T / 2, 0, 5.4));
    w.into(g); g.children.forEach((m) => (m.customDepthMaterial = cutDepth));

    // Dach
    const ry1 = (z) => b.roofY(z) + .11, ov = .06;
    const roof = (x0, x1, z0, z1) => r.add(M.roof, box(x0, x1, z0, z1, b.roofY, ry1));
    const verge = (x0, x1, z0, z1) => r.add(M.dark, box(x0, x1, z0, z1, (z) => b.roofY(z) - .1, (z) => b.roofY(z) + .16));
    if (b === R1) {
      for (const [z0, z1] of [[-ov, 8.15], [8.15, 16.3 + ov]]) {
        roof(-L, 0, z0, z1); verge(0, .08, z0, z1); verge(-L - .08, -L, z0, z1);
        const h0 = z0 < 8 ? 7.85 : 8.15; r.add(M.dark, box(-L, 0, h0, h0 + .3, ry1, (z) => b.roofY(z) + .14));
      }
    } else {
      roof(-b.step, 0, -ov, b.shallow); roof(-L, -b.step, -ov, b.depth);
      verge(0, .08, -ov, b.shallow); verge(-L - .08, -L, -ov, b.depth); verge(-b.step, -b.step + .08, b.shallow, b.depth + .08);
      verge(-b.step, .08, b.shallow, b.shallow + .08); verge(-L - .08, -b.step + .08, b.depth, b.depth + .08);
    }
    const rg = new THREE.Group(); r.into(rg); g.add(rg); roofs.push(rg);
  }
  buildGates();
  return { roofs };
}

function buildGates() {
  const geo = box(-GATE_W / 2, GATE_W / 2, -.025, .025, 0, PH - .004);
  const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) / PH);
  for (const b of [R1, R2]) {
    const us = units.filter((u) => u.b === b && u.gate !== null);
    const im = new THREE.InstancedMesh(geo, M.gate, us.length * PANELS);
    im.castShadow = im.receiveShadow = true; im.frustumCulled = false; im.customDepthMaterial = cutDepth; b.group.add(im);
    us.forEach((u, k) => { u.gateMesh = im; u.gateBase = k * PANELS; setGate(u, 0); });
  }
}
const o = new THREE.Object3D();
// Paneele laufen in der Schiene hoch und unter die Decke
export function setGate(u, t) {
  u.open = t;
  const z = u.front + u.dir * .1, R = .32, arc = R * Math.PI / 2, v = GATE_H - .02;
  const at = (s) => s <= v ? [0, s] : s <= v + arc ? [R * (1 - Math.cos((s - v) / R)), v + R * Math.sin((s - v) / R)] : [R + (s - v - arc), v + R];
  for (let i = 0; i < PANELS; i++) {
    const s = i * PH + t * (GATE_H + .05), a = at(s), c = at(s + PH);
    o.position.set(-u.gate, a[1], z + u.dir * a[0]);
    o.rotation.set(Math.atan2(u.dir * (c[0] - a[0]), c[1] - a[1]), 0, 0);
    o.updateMatrix(); u.gateMesh.setMatrixAt(u.gateBase + i, o.matrix);
    if (i === 5) u.numberPose = o.matrix.clone();
  }
  u.gateMesh.instanceMatrix.needsUpdate = true;
  if (u.numberMesh) { u.numberMesh.matrix.copy(u.numberPose); u.numberMesh.matrixWorldNeedsUpdate = true; }
}
