import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Quader zwischen Grenzen; Unter-/Oberkante dürfen über z verlaufen (Dachneigung). UV in Metern.
export function box(x0, x1, z0, z1, bottom, top) {
  const lo = typeof bottom === 'function' ? bottom : () => bottom, hi = typeof top === 'function' ? top : () => top;
  const g = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) > 0 ? x1 : x0, z = p.getZ(i) > 0 ? z1 : z0;
    p.setXYZ(i, x, p.getY(i) > 0 ? hi(z) : lo(z), z);
  }
  g.clearGroups(); g.computeVertexNormals(); return metricUV(g);
}
export function metricUV(g) {
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const a = Math.abs(n.getX(i)), b = Math.abs(n.getY(i));
    uv.set(b > .5 ? [x, z] : a > .5 ? [z, y] : [x, y], i * 2);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
}
export function flat(pts, y) {
  const s = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
  const g = new THREE.ShapeGeometry(s).toNonIndexed(); g.rotateX(-Math.PI / 2); g.translate(0, y, 0);
  return metricUV(g);
}
// Streifen zwischen zwei Punkten (Bordstein, Markierung)
export function strip(a, b, w, y0, y1) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const g = box(-l / 2 - w / 2, l / 2 + w / 2, -w / 2, w / 2, y0, y1);
  g.rotateY(-Math.atan2(b[1] - a[1], b[0] - a[0])); g.translate((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2);
  return g;
}
export class Batch {
  constructor() { this.m = new Map(); }
  add(mat, ...gs) { if (!this.m.has(mat)) this.m.set(mat, []); this.m.get(mat).push(...gs); }
  into(group, cast = true, receive = true) {
    for (const [mat, gs] of this.m) {
      const mesh = new THREE.Mesh(mergeGeometries(gs), mat);
      mesh.castShadow = cast; mesh.receiveShadow = receive; group.add(mesh);
    }
    return group;
  }
}
