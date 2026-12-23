import * as THREE from 'three';

// Dunst radial um das Grundstück statt nach Kameratiefe: das Modell läuft sauber in den Hintergrund aus.
// Pro Fragment gerechnet, damit auch sehr große Polygone (Straße, Wiese) stimmen.
THREE.ShaderChunk.fog_pars_vertex = `#ifdef USE_FOG
  varying vec2 vFogXZ;
#endif`;
THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG
  vec4 fogW = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    fogW = instanceMatrix * fogW;
  #endif
  vFogXZ = (modelMatrix * fogW).xz - vec2(2.0, 12.0);
#endif`;
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
  uniform vec3 fogColor; varying vec2 vFogXZ; uniform float fogNear; uniform float fogFar;
#endif`;
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, smoothstep(fogNear, fogFar, length(vFogXZ)));
#endif`;

const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
let seed = 7;
export const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

function tex(c, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// 1D-Höhenprofil -> Farb- und Normalmap
function profile(fn, vertical, N, strength, shade) {
  const w = vertical ? N : 4, h = vertical ? 4 : N;
  const [cn, gn] = cv(w, h), [cc, gc] = cv(w, h);
  for (let i = 0; i < N; i++) {
    const d = (fn((i + 1) / N) - fn((i - 1 + N) / N)) * strength * N / 60;
    const n = new THREE.Vector3(vertical ? -d : 0, vertical ? 0 : d, 1).normalize();
    gn.fillStyle = `rgb(${(n.x * .5 + .5) * 255},${(n.y * .5 + .5) * 255},${(n.z * .5 + .5) * 255})`;
    const v = Math.round(255 * (1 - shade * (1 - fn(i / N))));
    gc.fillStyle = `rgb(${v},${v},${v})`;
    const r = vertical ? [i, 0, 1, 4] : [0, i, 4, 1];
    gn.fillRect(...r); gc.fillRect(...r);
  }
  return { map: tex(cc), normalMap: tex(cn, false) };
}
const sm = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
// Trapezblech, 4 Sicken je Meter
const trapez = profile((x) => { const f = ((x * 4) % 1 + 1) % 1; return sm(.14, .26, f) - sm(.74, .86, f); }, true, 512, .7, .16);
// Sektionaltor: Paneel 0,5 m mit drei Sicken und Stoßfuge
const panel = profile((x) => {
  const f = (x + 1) % 1, j = sm(0, .035, f) * (1 - sm(.965, 1, f));
  const g = (c) => 1 - .5 * (1 - Math.min(1, Math.abs(f - c) / .03));
  return j * g(.25) * g(.5) * g(.75);
}, false, 256, .4, .32);

function speckle(size, base, amp, dots) {
  const [c, g] = cv(size, size), im = g.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const n = (rnd() + rnd() - 1) * amp;
    for (let k = 0; k < 3; k++) im.data[i * 4 + k] = base[k] + n * (k === 1 ? 1 : .9);
    im.data[i * 4 + 3] = 255;
  }
  g.putImageData(im, 0, 0); dots?.(g, size);
  return tex(c);
}
const asphaltT = speckle(512, [160, 166, 169], 8); asphaltT.repeat.set(.25, .25);
const grassT = speckle(512, [182, 189, 178], 8); grassT.repeat.set(.22, .22);
const fieldT = speckle(512, [205, 209, 207], 5); fieldT.repeat.set(.2, .2);
const paverT = speckle(512, [196, 200, 199], 5, (g, s) => {
  for (let y = 0; y < 8; y++) for (let x = -1; x < 4; x++) {
    const o = y % 2 ? s / 8 : 0;
    g.strokeStyle = 'rgba(120,126,126,.35)'; g.lineWidth = 3; g.strokeRect(x * s / 4 + o, y * s / 8, s / 4, s / 8);
  }
}); paverT.repeat.set(1.1, 1.1);

// großflächige Variation gegen sichtbare Kachelung
function macro(m, amt, scale = .11) {
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position,1.)).xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vW;
      float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      { float n = vn(vW*${scale.toFixed(3)})*.5 + vn(vW*${(scale * 3.7).toFixed(3)}+9.)*.3 + vn(vW*${(scale * 13).toFixed(3)})*.2;
        diffuseColor.rgb *= 1. + (n-.5)*${amt.toFixed(2)}; }`);
  };
  m.customProgramCacheKey = () => 'macro' + amt + scale;
  return m;
}
const S = (o) => new THREE.MeshStandardMaterial(o);
export const M = {
  sheet: S({ color: '#dfe3e4', roughness: .5, metalness: .25, ...trapez }),
  roof: S({ color: '#ccd1d2', roughness: .46, metalness: .4, ...trapez, side: THREE.DoubleSide }),
  dark: S({ color: '#667074', roughness: .55, metalness: .25 }),
  gate: S({ color: '#f3f4f3', roughness: .5, metalness: .08, ...panel }),
  inner: S({ color: '#eeefed', roughness: .85 }),
  fire: S({ color: '#cfcfcb', roughness: .95 }),
  floor: S({ color: '#cfd1d0', roughness: .8 }),
  door: S({ color: '#f3f4f3', roughness: .5 }),
  glass: S({ color: '#69777d', roughness: .08, metalness: .2, envMapIntensity: 1 }),
  asphalt: macro(S({ map: asphaltT, roughness: .95 }), .06),
  fireLane: macro(S({ map: asphaltT, color: '#f3f5f5', roughness: .95 }), .06),
  street: macro(S({ map: asphaltT, color: '#eef0f1', roughness: .95 }), .06),
  grass: macro(S({ map: grassT, roughness: 1 }), .1, .16),
  field: macro(S({ map: fieldT, roughness: 1 }), .05, .05),
  paver: macro(S({ map: paverT, roughness: .95 }), .05),
  curb: S({ color: '#dfe1df', roughness: .9 }),
  paint: S({ color: '#fbfbfa', roughness: .8 }),
  context: S({ color: '#e6e9e9', roughness: .9, transparent: true }),
  bark: S({ color: '#b3b0a9', roughness: 1 }),
  crown: S({ color: '#a9b3aa', roughness: 1, transparent: true, opacity: .6, depthWrite: false }),
  tyre: S({ color: '#7c8486', roughness: .9 }),
};

// Schnittansicht: alles oberhalb von cut wird auf die Schnitthöhe gedrückt, die Wände bleiben massiv.
export const cut = { value: 20 };
const cuttable = (m) => {
  m.onBeforeCompile = (s) => {
    s.uniforms.uCut = cut;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uCut;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        transformed.y = min(transformed.y, uCut - instanceMatrix[3][1]);
      #else
        transformed.y = min(transformed.y, uCut);
      #endif`);
  };
  m.customProgramCacheKey = () => 'cut';
  return m;
};
['sheet', 'dark', 'gate', 'inner', 'fire', 'door', 'glass'].forEach((k) => cuttable(M[k]));
export const cutDepth = cuttable(new THREE.MeshDepthMaterial());
