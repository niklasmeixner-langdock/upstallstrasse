import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { N8AOPass } from 'n8ao';
import './style.css';
import { units, GATE_H } from './plan.js';
import { M, cut } from './materials.js';
import { buildBuildings, setGate } from './buildings.js';
import { buildOverlay, faceLabels } from './overlay.js';
import { buildMap, drawMap, showUnit, showTip, moveTip } from './hud.js';
import { buildSite } from './site.js';

const $ = (id) => document.getElementById(id);
const canvas = $('view'), calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const small = matchMedia('(max-width:640px)').matches || matchMedia('(pointer:coarse)').matches;
const SKY = '#e3e7e8';
const stage = $('stage');

let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); }
catch {
  const p = document.createElement('p'); p.textContent = 'Dieser Browser kann das 3D-Modell nicht darstellen (WebGL fehlt).';
  p.style.cssText = 'position:fixed;inset:45% 32px auto;text-align:center'; document.body.append(p); throw new Error('WebGL nicht verfügbar');
}
renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 2));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();
scene.background = new THREE.Color(SKY); scene.fog = new THREE.Fog(SKY, 50, 108);

{ // Himmel als Umgebungslicht
  const s = new THREE.Scene(), g = new THREE.SphereGeometry(50, 48, 24), n = g.attributes.position, col = [], c = new THREE.Color();
  const zen = new THREE.Color('#dfe6ea'), hor = new THREE.Color('#f6f6f4'), gnd = new THREE.Color('#a9acab'), sun = new THREE.Vector3(-.75, .55, -.5).normalize(), v = new THREE.Vector3();
  for (let i = 0; i < n.count; i++) {
    v.fromBufferAttribute(n, i).normalize(); v.y > 0 ? c.copy(hor).lerp(zen, Math.pow(v.y, .55)) : c.copy(hor).lerp(gnd, Math.min(1, -v.y * 6));
    const k = Math.pow(Math.max(0, v.dot(sun)), 24) * 3; col.push(c.r + k, c.g + k * .93, c.b + k * .8);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); s.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(s, .02).texture; scene.environmentIntensity = 1; pm.dispose();
}
const sun = new THREE.DirectionalLight('#fff8ee', 2.5);
sun.position.set(-70, 58, -62); sun.target.position.set(0, 0, 12); scene.add(sun, sun.target);
sun.castShadow = true; sun.shadow.mapSize.setScalar(small ? 2048 : 4096);
Object.assign(sun.shadow.camera, { left: -78, right: 78, top: 62, bottom: -62, near: 10, far: 230 }); sun.shadow.normalBias = .06; sun.shadow.bias = -.0002; sun.shadow.radius = 2.5;
const lamp = new THREE.PointLight('#ffe9c8', 0, 13, 1.4); scene.add(lamp); // Innenlicht der gewählten Einheit

const camera = new THREE.PerspectiveCamera(26, 1, 2, 700);
const controls = new OrbitControls(camera, canvas);
Object.assign(controls, { enableDamping: !calm, dampingFactor: .07, minDistance: 6, maxDistance: 330, maxPolarAngle: 1.5, rotateSpeed: .55, zoomSpeed: .8, screenSpacePanning: false });

let composer, dirty = 3;
const invalidate = (n = 2) => { dirty = Math.max(dirty, n); };
const tweens = new Set();
function tween(ms, step, delay = 0, done) {
  if (calm) { step(1); done?.(); invalidate(); return { stop() {} }; }
  const t = { t0: performance.now() + delay, ms, step, done, stop() { tweens.delete(t); } }; tweens.add(t); return t;
}
const ease = (t) => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2, out = (t) => 1 - Math.pow(1 - t, 4);

const state = { status: true, roof: true, top: false, sel: null, hover: null, roofK: 1, focus: 0, filter: null };
let roofs, neighbours;

function home() { // Abstand so, dass das Grundstück in jedes Format passt
  const k = Math.max(1, 1.62 / camera.aspect);
  if (state.top && camera.aspect < .8) return { p: new THREE.Vector3(2.2, 105 / camera.aspect, 13), t: new THREE.Vector3(2, 0, 13) };
  if (!state.top && camera.aspect < .8) return { p: new THREE.Vector3(-128, 104, -40).multiplyScalar(.9 / camera.aspect).add(new THREE.Vector3(2, 0, 11)), t: new THREE.Vector3(2, 0, 11) };
  return state.top ? { p: new THREE.Vector3(2, 138 * k, 12.9), t: new THREE.Vector3(2, 0, 13) }
    : { p: new THREE.Vector3(-112, 76, -80).multiplyScalar(.96 * Math.min(1.9, Math.pow(k, .93))).add(new THREE.Vector3(-3, 0, 13)), t: new THREE.Vector3(-3, 0, 12) };
}
let fly;
function flyTo({ p, t }, ms = 1500, fov = 26) {
  const v0 = camera.fov;
  fly?.stop(); const t0 = controls.target.clone(), s = new THREE.Spherical();
  // Kugelkoordinaten: die Kamera schwenkt um das Modell statt hindurchzufliegen
  const s0 = new THREE.Spherical().setFromVector3(camera.position.clone().sub(t0)), s1 = new THREE.Spherical().setFromVector3(p.clone().sub(t));
  let d = s1.theta - s0.theta; d -= Math.PI * 2 * Math.round(d / (Math.PI * 2));
  fly = tween(ms, (k) => {
    const e = ease(k); controls.target.lerpVectors(t0, t, e);
    s.set(s0.radius * Math.pow(s1.radius / s0.radius, e), s0.phi + (s1.phi - s0.phi) * e, s0.theta + d * e);
    camera.position.setFromSpherical(s).add(controls.target); camera.fov = v0 + (fov - v0) * e; camera.updateProjectionMatrix();
  });
}

function look(u) { // Darstellung einer Einheit aus dem Zustand ableiten
  const v = u.view, on = state.status ? v.k : 0, hot = state.hover === u || state.sel === u, r = state.roofK;
  const pass = !state.filter || state.filter === u.status ? 1 : .1, seen = (1 - state.focus) * pass;
  v.cap.material.opacity = on * r * (hot ? 1 : u.status === 'free' ? .94 : .8) * seen;
  v.edge.material.opacity = on * r * (hot ? 1 : .55) * seen; v.label.material.opacity = on * r * .96 * seen;
  v.g.visible = on * r * seen > .01; v.g.position.y = v.lift;
  v.tile.visible = v.floorNo.visible = r < .99 && state.status; v.tile.material.opacity = (1 - r) * (hot ? 1 : .9) * on * pass; v.floorNo.material.opacity = (1 - r) * on * pass;
  if (v.lamp) { v.lamp.visible = on * r > .01; v.lamp.material.opacity = on * r * pass; u.numberMesh.visible = r > .5; }
}
const lookAll = () => { units.forEach(look); invalidate(); };

function setHover(u) {
  if (state.hover === u) return; const old = state.hover; state.hover = u;
  for (const x of [old, u]) if (x) {
    const from = x.view.lift, to = x === u && !state.sel ? .16 : 0; x.view.tw?.stop();
    x.view.tw = tween(220, (k) => { x.view.lift = from + (to - from) * out(k); look(x); }); look(x);
  }
  canvas.classList.toggle('hit', !!u); drawMap(state); showTip(u && u !== state.sel ? u : null); invalidate();
}
function gate(u, to) {
  if (u.gate === null) return; const from = u.open; u.gt?.stop();
  u.gt = tween(1700, (k) => { setGate(u, from + (to - from) * ease(k)); look(u); renderer.shadowMap.needsUpdate = true; }, to ? 700 : 0);
}
let lampTw, focusTw;
function select(u) {
  if (u === state.sel) return;
  if (state.sel?.status === 'free') gate(state.sel, 0);
  state.sel = u; setHover(null); showUnit(u); drawMap(state); lampTw?.stop();
  if (u) {
    const far = camera.aspect < .8 ? 1.7 : 1, w = (x, y, z) => u.b.group.localToWorld(new THREE.Vector3(x, y, z)), f = u.front, d = u.dir, gx = -(u.gate ?? 0);
    // R2.22 hat kein Tor und wird von Süden gezeigt
    flyTo(u.gate === null ? { t: w(-u.b.length, 1.9, 5.6), p: w(-u.b.length - 13 * far, 3.2, 1) } : { t: w(gx - .4, 2.05, f + d * 1.2), p: w(gx - 4.6 * far, 2.9, f - d * 7.4 * far) }, 1800, u ? 46 : 26);
  } else flyTo(home(), 1500);
  if (u?.status === 'free' && u.gate !== null) {
    gate(u, 1); lamp.position.copy(u.b.group.localToWorld(new THREE.Vector3(-u.gate, 3.3, u.front + u.dir * 4.6))); lamp.intensity = 0;
    lampTw = tween(1200, (k) => { lamp.intensity = 22 * k; }, 900);
  } else { const i = lamp.intensity; lampTw = tween(500, (k) => { lamp.intensity = i * (1 - k); }); }
  const f0 = state.focus, f1 = u ? 1 : 0; focusTw?.stop(); focusTw = tween(700, (k) => { state.focus = f0 + (f1 - f0) * k; lookAll(); }, u ? 500 : 700);
}

let roofTw;
function setRoof(on) {
  state.roof = on; $('t-roof').setAttribute('aria-pressed', on); const from = state.roofK, to = on ? 1 : 0; roofTw?.stop();
  M.roof.transparent = true; M.roof.needsUpdate = true;
  roofTw = tween(1100, (k) => {
    const v = state.roofK = from + (to - from) * k;
    roofs.forEach((r) => { r.position.y = (1 - ease(v)) * 6; r.visible = v > .01; r.children.forEach((m) => { m.castShadow = v > .55; if (m.material === M.dark) m.visible = v > .4; }); });
    cut.value = .7 + 5 * ease(v) + (v === 1 ? 14 : 0);
    M.roof.opacity = Math.min(1, v * 1.6); renderer.shadowMap.needsUpdate = true; lookAll();
  }, 0, () => { M.roof.transparent = state.roofK < 1; M.roof.needsUpdate = true; });
}

// Zeiger und Tastatur
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(); let down = null;
function pick(e) {
  const r = canvas.getBoundingClientRect(); ptr.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(ptr, camera);
  let best = null, dist = 1e9;
  for (const u of units) if (!state.filter || u.status === state.filter) for (const m of [state.roof ? u.view.cap : u.view.tile, u.view.hit]) { const h = m && ray.intersectObject(m, false)[0]; if (h && h.distance < dist) { dist = h.distance; best = u; } }
  return best;
}
canvas.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; canvas.classList.add('drag'); fly?.stop(); });
addEventListener('pointerup', (e) => {
  canvas.classList.remove('drag'); const d = down; down = null;
  if (!d || e.target !== canvas || Math.hypot(e.clientX - d[0], e.clientY - d[1]) > 5) return; const u = pick(e); if (u) select(u);
});
addEventListener('pointercancel', () => { down = null; canvas.classList.remove('drag'); });
canvas.addEventListener('pointermove', (e) => {
  if (down || e.pointerType === 'touch') return; const u = pick(e); setHover(u);
});
canvas.addEventListener('pointerleave', () => setHover(null));
canvas.addEventListener('wheel', () => fly?.stop(), { passive: true });
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') select(null);
  if (document.activeElement === canvas && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
    e.preventDefault(); step(e.key === 'ArrowRight' ? 1 : -1);
  }
});
function step(d) { // blättert nur durch die gefilterten Einheiten
  const n = units.length; let i = state.sel ? units.indexOf(state.sel) : d > 0 ? -1 : n;
  do i = (i + d + n) % n; while (state.filter && units[i].status !== state.filter);
  select(units[i]);
}
function setFilter(s) {
  state.filter = s;
  for (const k of ['all', 'free', 'taken']) $('f-' + k).setAttribute('aria-pressed', (state.filter ?? 'all') === k);
  drawMap(state); lookAll();
}
$('u-prev').onclick = () => step(-1); $('u-next').onclick = () => step(1);
$('f-all').onclick = () => setFilter(null); $('f-free').onclick = () => setFilter('free'); $('f-taken').onclick = () => setFilter('taken');
$('u-close').onclick = () => select(null);
$('t-status').onclick = (e) => { state.status = !state.status; e.currentTarget.setAttribute('aria-pressed', state.status); lookAll(); };
$('t-roof').onclick = () => setRoof(!state.roof);
$('t-top').onclick = (e) => { state.top = !state.top; e.currentTarget.setAttribute('aria-pressed', state.top); if (state.sel) select(null); else flyTo(home(), 1400); };
controls.addEventListener('change', () => invalidate());

function resize() {
  const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return; camera.aspect = w / h; camera.updateProjectionMatrix();
  renderer.setSize(w, h, false); composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h);
  if (!state.sel && !tweens.size) { const p = home(); camera.position.copy(p.p); controls.target.copy(p.t); }
  invalidate(3);
}
const tipAt = new THREE.Vector3();
function frame(now) {
  requestAnimationFrame(frame);
  for (const t of [...tweens]) { const k = Math.min(1, (now - t.t0) / t.ms); if (k < 0) continue; if (k === 1) tweens.delete(t); t.step(k); if (k === 1) t.done?.(); invalidate(); }
  const c = controls.target; c.x = THREE.MathUtils.clamp(c.x, -55, 58); c.z = THREE.MathUtils.clamp(c.z, -25, 50); c.y = THREE.MathUtils.clamp(c.y, 0, 8);
  controls.update();
  if (dirty <= 0) return; dirty--;
  camera.updateMatrixWorld(); faceLabels(camera);
  // Nachbargebäude ausblenden, sobald die Kamera dahinter steht und sie die Sicht verstellen
  const behind = THREE.MathUtils.smoothstep(-camera.position.z, 18, 60) * THREE.MathUtils.smoothstep(camera.position.x, -215, -185);
  M.context.opacity = 1 - behind; neighbours.visible = behind < .98;
  if (state.hover) {
    const u = state.hover, near = state.focus > .5 && u.gate !== null, z = near ? u.front : u.front + u.dir * u.depth / 2;
    tipAt.set(near ? -u.gate : -(u.s0 + u.s1) / 2, near ? GATE_H + .3 : state.roof ? u.b.roofY(z) + .6 + u.view.lift : .5, z); u.b.group.localToWorld(tipAt).project(camera);
    moveTip((tipAt.x + 1) / 2 * stage.clientWidth, (1 - tipAt.y) / 2 * stage.clientHeight);
  }
  composer.render();
}

async function start() {
  await Promise.all(['700 108px "Hanken Grotesk Variable"'].map((f) => document.fonts.load(f)));
  ({ roofs } = buildBuildings(scene)); buildOverlay(); ({ neighbours } = buildSite(scene));
  buildMap({ hover: setHover, select }); drawMap(state);

  composer = new EffectComposer(renderer);
  const ao = new N8AOPass(scene, camera, stage.clientWidth, stage.clientHeight);
  Object.assign(ao.configuration, { aoRadius: 2.4, distanceFalloff: 1, intensity: 2.2, gammaCorrection: false, halfRes: small, color: new THREE.Color('#39454a') }); ao.setQualityMode(small ? 'Performance' : 'Medium');
  ao.beautyRenderTarget.samples = small ? 2 : 4;
  composer.addPass(ao);
  composer.addPass(new OutputPass());
  lookAll();
  resize(); new ResizeObserver(resize).observe(stage);
  const h = home(); renderer.shadowMap.needsUpdate = true;
  if (!calm) { camera.position.sub(h.t).multiplyScalar(1.05).applyAxisAngle(new THREE.Vector3(0, 1, 0), -.12).add(h.t); flyTo(h, 2400); }
  units.forEach((u) => tween(850, (k) => { u.view.k = out(k); look(u); }, 700 + (u.b.name === 'R2' ? 260 : u.dir < 0 ? 130 : 0) + (u.b.length - u.s0) * 11));
  requestAnimationFrame(frame); requestAnimationFrame(() => canvas.classList.add('on'));
  if (import.meta.env.DEV) window.model = { units, select: (id) => select(units.find((u) => u.id === id) ?? null), camera, controls, invalidate, tweens };
}
start();
