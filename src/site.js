import * as THREE from 'three';
import { site, P } from './plan.js';
import { box, flat, strip, Batch } from './geo.js';
import { M } from './materials.js';

const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const G = -.02; // OK Gelände 31,18 gegenüber OKFFB 31,20

export function buildSite(scene) {
  const b = new Batch();
  const disc = new THREE.CircleGeometry(230, 64).toNonIndexed(); disc.rotateX(-Math.PI / 2); disc.translate(0, -.16, 0);
  const uv = disc.attributes.uv, p = disc.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i), p.getZ(i));
  b.add(M.field, disc);
  b.add(M.asphalt, flat(site.boundary, G));
  site.fire.forEach((f) => b.add(M.fireLane, flat(f, G + .012)));
  const outline = (pts, w, y0, y1, mat) => pts.forEach((q, i) => b.add(mat, strip(q, pts[(i + 1) % pts.length], w, y0, y1)));
  site.green.forEach((g) => { b.add(M.grass, flat(g, G + .07)); outline(g, .1, -.1, G + .09, M.curb); });
  b.add(M.paver, flat(site.fireBay, G + .085)); outline(site.fireBay, .1, -.1, G + .1, M.curb);

  // Stellplätze mit Markierung
  site.spots = [];
  for (const { quad: q, n, disabled } of site.stalls) {
    b.add(M.paver, flat(q, G + .1));
    for (let i = 0; i <= n; i++) {
      const s = lerp(q[0], q[1], i / n), e = lerp(q[3], q[2], i / n);
      b.add(M.paint, strip(s, e, .1, G + .08, G + .112));
      if (i < n) site.spots.push({ c: lerp(lerp(q[0], q[1], (i + .5) / n), lerp(q[3], q[2], (i + .5) / n), .5), a: Math.atan2(e[1] - s[1], e[0] - s[0]) });
    }
    b.add(M.paint, strip(q[3], q[2], .1, G + .08, G + .112));
    if (disabled) site.disabled = site.spots.at(-1);
  }
  // Upstallstraße mit Geh- und Radwegen, Zufahrt
  const band = (x0, x1) => P([[x0 + 1.2, -70], [x1 + 1.2, -70], [x1 - 2.2, 190], [x0 - 2.2, 190]]);
  b.add(M.street, flat(band(13.7, 20.2), -.1));
  b.add(M.paver, flat(band(10.6, 13.5), -.06), flat(band(20.4, 23.6), -.06));
  for (const x of [13.6, 20.3]) { const s = band(x, x); b.add(M.curb, strip(s[0], s[3], .16, -.2, -.04)); }
  const mid = band(16.95, 16.95);
  for (let t = 0; t < 1; t += .025) b.add(M.paint, strip(lerp(mid[0], mid[3], t), lerp(mid[0], mid[3], t + .012), .12, -.12, -.09));
  b.add(M.asphalt, flat(site.drive, -.035));
  scene.add(b.into(new THREE.Group(), false));

  const c = new Batch();
  for (const n of site.neighbours) c.add(M.context, box(n.x0, n.x1, n.z0, n.z1, -.2, n.h));
  const neighbours = c.into(new THREE.Group(), false); scene.add(neighbours);

  arrows(scene); disabledSign(scene); trees(scene); vehicles(scene);
  return { neighbours };
}

function decal(scene, w, h, draw, x, z, rot, y) {
  const c = document.createElement('canvas'); c.width = 256; c.height = Math.round(256 * h / w); draw(c.getContext('2d'), c.width, c.height);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: .8 }));
  m.position.set(x, y, z); m.rotation.y = rot; m.receiveShadow = true; scene.add(m);
}
function arrows(scene) { // Fahrtrichtungen nach Lageplan
  const draw = (g, w, h) => { g.fillStyle = 'rgba(255,255,255,.95)'; g.fillRect(0, h * .42, w * .6, h * .16); g.beginPath(); g.moveTo(w, h / 2); g.lineTo(w * .56, h * .1); g.lineTo(w * .56, h * .9); g.fill(); };
  for (const [x, z, r] of [[-41, 12.2, 0], [-14, 12.4, 0], [14, 12.4, Math.PI], [-14, -13.7, 0], [6, -13.7, Math.PI]]) decal(scene, 3, 1, draw, x, z, r, G + .03);
}
function disabledSign(scene) {
  const s = site.disabled;
  decal(scene, 1.7, 1.7, (g, w) => {
    g.strokeStyle = g.fillStyle = '#f2f4f2'; g.lineCap = g.lineJoin = 'round'; g.scale(w / 100, w / 100); g.lineWidth = 7;
    g.beginPath(); g.arc(46, 14, 7, 0, 7); g.fill();
    g.beginPath(); g.moveTo(46, 28); g.lineTo(48, 56); g.lineTo(70, 56); g.lineTo(80, 82); g.stroke();
    g.beginPath(); g.arc(44, 66, 22, -2.3, 1.1, true); g.stroke();
  }, s.c[0], s.c[1], -s.a - Math.PI / 2, G + .13);
}

// Nur die Bäume aus dem Lageplan, als durchscheinende Kugeln wie im Architekturmodell
function trees(scene) {
  const b = new Batch();
  for (const t of site.trees) {
    const pine = t.k === 'kiefer', h = pine ? 10 : t.r * 2.5, r = pine ? t.r * .7 : t.r * .82, ry = pine ? 1.9 : r;
    const trunk = new THREE.CylinderGeometry(.09, .15, h - ry, 12).toNonIndexed(); trunk.clearGroups(); trunk.translate(t.x, (h - ry) / 2 - .1, t.z);
    const crown = new THREE.SphereGeometry(1, 48, 32), p = crown.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = 1 - .13 * y; p.setXYZ(i, p.getX(i) * r * k, y * ry, p.getZ(i) * r * k); } // unten etwas breiter
    crown.computeVertexNormals(); const c = crown.toNonIndexed(); c.clearGroups(); c.translate(t.x, h - ry, t.z);
    b.add(M.bark, trunk); b.add(M.crown, c);
  }
  scene.add(b.into(new THREE.Group()));
}

function vehicles(scene) {
  const ex = (pts, w, bev, mat) => {
    const s = new THREE.Shape(); pts.forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y));
    const g = new THREE.ExtrudeGeometry(s, { depth: w - bev * 2, bevelSize: bev, bevelThickness: bev, bevelSegments: 3 }); g.translate(0, 0, -w / 2 + bev);
    const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; return m;
  };
  const wheels = (g, xs, r, w) => xs.forEach((x) => [-1, 1].forEach((s) => {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(r, r, .22, 24).rotateX(Math.PI / 2), M.tyre); t.position.set(x, r, s * (w / 2 - .06)); t.castShadow = true;
    const h = new THREE.Mesh(new THREE.CylinderGeometry(r * .58, r * .58, .24, 20).rotateX(Math.PI / 2), M.curb); h.position.copy(t.position); g.add(t, h);
  }));
  const paint = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: .6, metalness: 0 });
  const plate = (g, x, y, z, a, b, c, col) => { const m = new THREE.Mesh(new THREE.BoxGeometry(a, b, c), new THREE.MeshStandardMaterial({ color: col, roughness: .3 })); m.position.set(x, y, z); g.add(m); };
  const car = (c) => {
    const g = new THREE.Group();
    g.add(ex([[-2.05,.34],[2.05,.34],[2.1,.62],[1.95,.8],[1.05,.92],[-1.85,.95],[-2.08,.82]], 1.78, .08, paint(c)));
    g.add(ex([[-1.72,.95],[1.02,.92],[.35,1.38],[-1.25,1.4]], 1.52, .07, M.glass));
    g.add(ex([[-1.24,1.42],[.34,1.4],[.2,1.47],[-1.1,1.48]], 1.46, .04, paint(c)));
    wheels(g, [-1.3, 1.32], .32, 1.78);
    for (const s of [-.62, .62]) { plate(g, 2.14, .66, s, .06, .11, .34, '#ffffff'); plate(g, -2.12, .74, s, .06, .12, .3, '#aeb4b5'); }
    return g;
  };
  const van = () => {
    const g = new THREE.Group(), w = paint('#eef0ef');
    g.add(ex([[-2.85,.42],[2.75,.42],[2.85,.85],[2.62,1.16],[1.95,1.32],[1.3,2.35],[1.0,2.48],[-2.78,2.5],[-2.88,2.3]], 1.98, .08, w));
    g.add(ex([[1.99,1.42],[1.42,2.32],[1.48,2.34],[2.08,1.44]], 1.72, .02, M.glass));
    g.add(ex([[.62,1.4],[1.72,1.4],[1.28,2.08],[.62,2.12]], 2.0, .01, M.glass));
    g.add(ex([[-2.8,.5],[2.7,.5],[2.75,.68],[-2.85,.68]], 2.02, .02, M.dark));
    wheels(g, [-1.75, 1.85], .36, 1.98);
    for (const s of [-.74, .74]) { plate(g, 2.92, .92, s, .07, .2, .3, '#ffffff'); plate(g, -2.95, 1.05, s * 1.12, .05, .5, .14, '#aeb4b5'); plate(g, 1.62, 1.45, s * 1.5, .1, .3, .16, '#8a9396'); }
    return g;
  };
  const put = (g, x, z, r, y = G) => { g.position.set(x, y, z); g.rotation.y = r; scene.add(g); };
  put(van(), -44, 31, 1.62);
  const cs = ['#f2f3f2', '#c9cecf', '#e2e5e5', '#d3d7d8', '#f2f3f2', '#c9cecf'];
  [1, 2, 5, 8, 9, 13].forEach((i, k) => { const s = site.spots[i]; put(car(cs[k]), s.c[0], s.c[1], -s.a + (k % 3 ? Math.PI : 0), G + .1); });
  put(car('#e2e5e5'), ...site.spots[16].c, -site.spots[16].a, G + .1);
}
