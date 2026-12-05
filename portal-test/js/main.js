// Portal Test Room — a 3D portal feel test. Three.js + a tiny custom box collider.
import * as THREE from '../vendor/three.module.min.js';
import LEVEL1 from './levels/level1.js?v=2';
import LEVEL2 from './levels/level2.js?v=2';

const V3 = THREE.Vector3;
const params = new URLSearchParams(location.search);
const DEBUG = params.has('debug');
const IS_TOUCH = matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window && navigator.maxTouchPoints > 0);
const IS_MOBILE = IS_TOUCH && Math.min(screen.width, screen.height) < 900;
if (IS_TOUCH) document.body.classList.add('touch');

const QUALITY = {
  high: { levels: 2, dpr: 2, samples: 4, label: 'HQ' },
  low: { levels: 1, dpr: 1.5, samples: 0, label: 'LQ' },
};
let quality = params.get('q') || localStorage.getItem('portal3d-q') || (IS_MOBILE ? 'low' : 'high');
if (!QUALITY[quality]) quality = 'high';

// ---------------------------------------------------------------- constants
const GRAV = 15, JUMP_V = 6.2, WALK = 4.6, AIR_ACC = 9, GROUND_ACC = 45, MAX_FALL = 38;
const P_HALF = new V3(0.3, 0.875, 0.3), EYE = 0.72, STEP = 0.55;
const C_HALF = new V3(0.35, 0.35, 0.35);
const HW = 0.6, HH = 1.05; // portal oval half width / half height
const SHOT_SPEED = 70;
const EPS = 1e-4;

// ---------------------------------------------------------------- renderer
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0d1014);
const camera = new THREE.PerspectiveCamera(75, 1, 0.03, 120);
camera.rotation.order = 'YXZ';
camera.layers.set(0);
const vcam = new THREE.PerspectiveCamera(75, 1, 0.03, 120);
vcam.matrixAutoUpdate = false;
vcam.layers.enable(0); vcam.layers.enable(1);

const specCam = new THREE.PerspectiveCamera(70, 1, 0.03, 120); specCam.layers.enable(1);
const drawSize = new THREE.Vector2();
function makeRT() {
  const q = QUALITY[quality];
  return new THREE.WebGLRenderTarget(4, 4, {
    samples: q.samples, colorSpace: THREE.SRGBColorSpace, depthBuffer: true,
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false,
  });
}
let rts = [];
function buildRTs() {
  rts.forEach(r => r.dispose());
  rts = [makeRT(), makeRT(), makeRT(), makeRT()]; // portal0 final, portal1 final, tmpA, tmpB
  resize();
}
function resize() {
  const q = QUALITY[quality];
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.dpr));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
  camera.fov = camera.aspect < 1.4 ? 80 : 72;
  camera.updateProjectionMatrix();
  renderer.getDrawingBufferSize(drawSize);
  rts.forEach(r => r.setSize(drawSize.x, drawSize.y));
  portals.forEach(p => { p.uni.uRes.value.copy(drawSize); });
}
window.addEventListener('resize', resize);

// ---------------------------------------------------------------- textures
function panelTexture(light) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  if (light) {
    g.fillStyle = '#e4e9ed'; g.fillRect(0, 0, 256, 256);
    const grd = g.createLinearGradient(0, 0, 256, 256); grd.addColorStop(0, 'rgba(255,255,255,.35)'); grd.addColorStop(1, 'rgba(160,170,180,.18)');
    g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = '#9ea8b1'; g.lineWidth = 6; g.strokeRect(0, 0, 256, 256);
    g.strokeStyle = '#c4cbd2'; g.lineWidth = 2; g.strokeRect(10, 10, 236, 236);
  } else {
    g.fillStyle = '#3a4048'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '255,255,255' : '0,0,0'},${Math.random() * 0.05})`; g.fillRect(Math.random() * 256, Math.random() * 256, 40 + Math.random() * 60, 1.5); }
    g.strokeStyle = '#22272d'; g.lineWidth = 8; g.strokeRect(0, 0, 256, 256);
    g.strokeStyle = '#4b535c'; g.lineWidth = 2; g.strokeRect(9, 9, 238, 238);
    g.fillStyle = '#596370';
    for (const [x, y] of [[20, 20], [236, 20], [20, 236], [236, 236]]) { g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// ---------------------------------------------------------------- levels (data lives in js/levels/)
const LEVELS = [LEVEL1, LEVEL2];
const boxes = [];                     // solid world boxes of the current level (filled by buildLevel)
const door = { min: new V3(), max: new V3(), base: 0, baseMax: 0, slide: 2.5, L: false, id: -1, t: 0 };
let level = null, levelIdx = 0;

function boxGeometry(list) {
  const pos = [], nor = [], uv = [], idx = [];
  const faces = [
    { n: [1, 0, 0], a: 2, b: 1 }, { n: [-1, 0, 0], a: 2, b: 1 },
    { n: [0, 1, 0], a: 0, b: 2 }, { n: [0, -1, 0], a: 0, b: 2 },
    { n: [0, 0, 1], a: 0, b: 1 }, { n: [0, 0, -1], a: 0, b: 1 },
  ];
  for (const b of list) {
    const mn = [b.min.x, b.min.y, b.min.z], mx = [b.max.x, b.max.y, b.max.z];
    for (const f of faces) {
      const ax = f.n.findIndex(v => v !== 0), s = f.n[ax];
      const base = pos.length / 3;
      const corners = [[0, 0], [1, 0], [1, 1], [0, 1]];
      for (const [ia, ib] of corners) {
        const p = [0, 0, 0];
        p[ax] = s > 0 ? mx[ax] : mn[ax];
        p[f.a] = ia ? mx[f.a] : mn[f.a];
        p[f.b] = ib ? mx[f.b] : mn[f.b];
        pos.push(...p); nor.push(...f.n); uv.push(p[f.a] / 2, p[f.b] / 2);
      }
      // winding: ensure CCW when viewed from the normal side
      const p0 = new V3(...pos.slice(base * 3, base * 3 + 3)), p1 = new V3(...pos.slice(base * 3 + 3, base * 3 + 6)), p2 = new V3(...pos.slice(base * 3 + 6, base * 3 + 9));
      const cr = new V3().subVectors(p1, p0).cross(new V3().subVectors(p2, p0));
      if (cr.dot(new V3(...f.n)) > 0) idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      else idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
const lightMat = new THREE.MeshLambertMaterial({ map: panelTexture(true) });
const darkMat = new THREE.MeshLambertMaterial({ map: panelTexture(false) });
const hemi = new THREE.HemisphereLight(0xf2f6ff, 0x50565e, 1.9); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 1.3); sun.position.set(3, 10, 5); scene.add(sun);
const sun2 = new THREE.DirectionalLight(0xbcd0ff, 0.5); sun2.position.set(-6, 4, -8); scene.add(sun2);

const levelGroup = new THREE.Group(); scene.add(levelGroup);
let levelRes = [];                     // things to dispose when the level changes
const own = o => { levelRes.push(o); return o; };
let doorMesh = null, frameMat = null, buttonPlate = null, trailMesh = null, gooTex = null;
let hintMeshes = [], cpPads = [];
const toBox = a => ({ min: new V3(a[0], a[1], a[2]), max: new V3(a[3], a[4], a[5]) });

function hintTexture(colorHex, icon, w, h) {
  const PPM = 56, cw = Math.round(w * PPM), ch = Math.round(h * PPM);
  const c = document.createElement('canvas'); c.width = cw; c.height = ch; const g = c.getContext('2d');
  const col = '#' + new THREE.Color(colorHex).getHexString();
  g.fillStyle = col; g.globalAlpha = 0.16; g.fillRect(0, 0, cw, ch); g.globalAlpha = 1;
  g.strokeStyle = col; g.lineWidth = 5; g.globalAlpha = 0.9; g.strokeRect(3, 3, cw - 6, ch - 6); g.globalAlpha = 1;
  g.lineWidth = 6; g.lineCap = 'round'; g.lineJoin = 'round';
  g.save(); g.translate(cw / 2, ch / 2);
  if (icon === 'down') {
    const r = 1.15 * PPM; g.setLineDash([14, 10]); g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); g.setLineDash([]);
    for (let k = 0; k < 3; k++) { const y = -0.55 * PPM + k * 0.5 * PPM; g.globalAlpha = 0.45 + 0.27 * k; g.beginPath(); g.moveTo(-0.45 * PPM, y); g.lineTo(0, y + 0.35 * PPM); g.lineTo(0.45 * PPM, y); g.stroke(); }
  } else {
    g.setLineDash([14, 10]); g.beginPath(); g.ellipse(0, 0, HW * 1.3 * PPM, HH * 1.3 * PPM, 0, 0, 7); g.stroke(); g.setLineDash([]);
    g.globalAlpha = 0.8; g.beginPath(); g.moveTo(-0.35 * PPM, 0); g.lineTo(0.35 * PPM, 0); g.moveTo(0, -0.35 * PPM); g.lineTo(0, 0.35 * PPM); g.stroke();
  }
  g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function gooTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#31d63a'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 26; i++) {
    const x = Math.random() * 128, y = Math.random() * 128, r = 8 + Math.random() * 20;
    for (const [ox, oy] of [[0, 0], [128, 0], [-128, 0], [0, 128], [0, -128]]) {
      const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      gr.addColorStop(0, Math.random() < .5 ? 'rgba(190,255,120,.85)' : 'rgba(10,140,40,.7)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
    }
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}
function disposeLevel() {
  for (const o of [...levelGroup.children]) levelGroup.remove(o);
  levelRes.forEach(r => r.dispose && r.dispose()); levelRes = [];
  hintMeshes = []; cpPads = []; doorMesh = frameMat = buttonPlate = trailMesh = gooTex = null;
}
function buildLevel(def) {
  disposeLevel(); level = def;
  boxes.length = 0;
  def.boxes.forEach(a => boxes.push({ min: new V3(a[0], a[1], a[2]), max: new V3(a[3], a[4], a[5]), L: !!a[6], id: boxes.length }));
  const add = o => { levelGroup.add(o); return o; };
  const mesh = (geo, mat) => { const m = new THREE.Mesh(own(geo), mat); m.frustumCulled = false; m.matrixAutoUpdate = false; m.updateMatrix(); return add(m); };
  lightMat.color.setHex(def.lightTint || 0xffffff);
  const lb = def.lightBoost || 1; hemi.intensity = 1.9 * lb; sun.intensity = 1.3 * lb; darkMat.color.setScalar(def.darkBoost || 1);
  mesh(boxGeometry(boxes.filter(b => b.L)), lightMat);
  mesh(boxGeometry(boxes.filter(b => !b.L)), darkMat);
  mesh(boxGeometry(def.strips.map(toBox)), own(new THREE.MeshBasicMaterial({ color: def.stripColor })));
  for (const d of def.decor) mesh(boxGeometry(d.boxes.map(toBox)), own(new THREE.MeshBasicMaterial({ color: d.color })));
  // door
  const D = def.door;
  door.min.fromArray(D.min); door.max.fromArray(D.max); door.base = D.min[1]; door.baseMax = D.max[1]; door.slide = D.slide; door.t = 0;
  const sx = D.max[0] - D.min[0], sy = D.max[1] - D.min[1], sz = D.max[2] - D.min[2];
  doorMesh = add(new THREE.Mesh(own(new THREE.BoxGeometry(sx, sy, sz)), own(new THREE.MeshLambertMaterial({ color: 0x5b6670 }))));
  doorMesh.frustumCulled = false;
  {
    const thinX = sx < sz, stripeGeo = own(new THREE.BoxGeometry(thinX ? sx + 0.02 : sx - 0.1, 0.18, thinX ? sz - 0.1 : sz + 0.02));
    const stripeMat = own(new THREE.MeshLambertMaterial({ color: 0xffc23a }));
    for (const k of [-0.24, 0.24]) { const m = new THREE.Mesh(stripeGeo, stripeMat); m.position.y = k * sy; m.frustumCulled = false; doorMesh.add(m); }
  }
  frameMat = own(new THREE.MeshBasicMaterial({ color: def.frameClosed }));
  mesh(boxGeometry(def.frame.map(toBox)), frameMat);
  // exit pad + light
  const pad = add(new THREE.Mesh(own(new THREE.BoxGeometry(...def.pad.size)), own(new THREE.MeshBasicMaterial({ color: 0x3dff7a }))));
  pad.position.fromArray(def.pad.pos);
  const exitLight = add(new THREE.PointLight(0x5dff8a, 6, 5, 2)); exitLight.position.fromArray(def.pad.light);
  // button
  const Bt = def.button, bcol = new THREE.Color(Bt.color);
  const base = add(new THREE.Mesh(own(new THREE.CylinderGeometry(0.85, 0.9, 0.1, 24)), own(new THREE.MeshLambertMaterial({ color: 0x2b3036 }))));
  base.position.set(Bt.x, Bt.y + 0.05, Bt.z);
  buttonPlate = add(new THREE.Mesh(own(new THREE.CylinderGeometry(0.55, 0.6, 0.16, 24)), own(new THREE.MeshLambertMaterial({ color: bcol, emissive: bcol.clone().multiplyScalar(0.3) }))));
  buttonPlate.position.set(Bt.x, Bt.y + 0.16, Bt.z);
  if (Bt.r > 1) { // big pressure ring so the cube has room to land
    const ring = add(new THREE.Mesh(own(new THREE.RingGeometry(Bt.r * 0.8, Bt.r * 0.9, 40).rotateX(-Math.PI / 2)), own(new THREE.MeshBasicMaterial({ color: Bt.color, transparent: true, opacity: 0.55 }))));
    ring.position.set(Bt.x, Bt.y + 0.02, Bt.z);
  }
  // trail of dots from button toward the door
  trailMesh = add(new THREE.InstancedMesh(own(new THREE.CircleGeometry(0.09, 10).rotateX(-Math.PI / 2)), own(new THREE.MeshBasicMaterial({ color: 0x55606a })), def.trail.length));
  { const mm = new THREE.Matrix4(); def.trail.forEach((t, i) => trailMesh.setMatrixAt(i, mm.makeTranslation(t[0], t[1], t[2]))); }
  // hint decals
  for (const h of def.hints) {
    const n = new V3().fromArray(h.n), u = new V3().fromArray(h.u), r = new V3().crossVectors(u, n).normalize();
    const col = h.color === 'blue' ? 0x2a9dff : 0xff8a1c;
    const mat = own(new THREE.MeshBasicMaterial({ map: own(hintTexture(col, h.icon, h.s[0], h.s[1])), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
    const m = new THREE.Mesh(own(new THREE.PlaneGeometry(h.s[0], h.s[1])), mat);
    m.matrixAutoUpdate = false; m.frustumCulled = false; m.renderOrder = 0.5;
    m.matrix.makeBasis(r, u, n).setPosition(new V3().fromArray(h.c).addScaledVector(n, 0.004)); m.matrixWorldNeedsUpdate = true;
    add(m); hintMeshes.push({ m, mat, h, n, u, r, pi: h.color === 'blue' ? 0 : 1 });
  }
  // goo
  if (def.goo.length) {
    gooTex = own(gooTexture());
    for (const g of def.goo) {
      const w = g.x1 - g.x0, d = g.z1 - g.z0;
      const t = gooTex.clone(); t.needsUpdate = true; t.repeat.set(w / 2.5, d / 2.5); own(t);
      const m = add(new THREE.Mesh(own(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2)), own(new THREE.MeshBasicMaterial({ map: t }))));
      m.position.set((g.x0 + g.x1) / 2, g.y, (g.z0 + g.z1) / 2); m.frustumCulled = false; g.tex = t;
    }
  }
  // checkpoint pads
  def.checkpoints.forEach((cp, i) => {
    if (!cp.pad) { cpPads.push(null); return; }
    const mat = own(new THREE.MeshBasicMaterial({ color: def.accent, transparent: true, opacity: 0.8 }));
    const m = add(new THREE.Mesh(own(new THREE.CylinderGeometry(1.0, 1.0, 0.04, 28)), mat));
    m.position.set(cp.x, cp.y - P_HALF.y + 0.02, cp.z); m.frustumCulled = false;
    const ring = add(new THREE.Mesh(own(new THREE.RingGeometry(1.1, 1.25, 28).rotateX(-Math.PI / 2)), mat)); ring.position.copy(m.position);
    cpPads.push(mat);
  });
  levelGroup.traverse(o => { o.frustumCulled = false; });
}
// sign above the steps
// cube
function cubeTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#6b757e'; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#c3ccd4'; g.fillRect(12, 12, 104, 104);
  g.fillStyle = '#9aa4ad'; g.fillRect(12, 60, 104, 8); g.fillRect(60, 12, 8, 104);
  g.fillStyle = '#ff5fa2'; g.beginPath(); g.arc(64, 64, 22, 0, 7); g.fill();
  g.fillStyle = '#fff'; g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('\u2665', 64, 66);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const cubeMat = new THREE.MeshLambertMaterial({ map: cubeTexture() });
const cubeGeo = new THREE.BoxGeometry(0.7, 0.7, 0.7);
function makeCubeMesh() { const m = new THREE.Mesh(cubeGeo, cubeMat); m.frustumCulled = false; return m; }
const cubeMesh = makeCubeMesh(); scene.add(cubeMesh);
const cubeClone = makeCubeMesh(); cubeClone.matrixAutoUpdate = false; cubeClone.visible = false; scene.add(cubeClone);

// player body (only seen through portals: layer 1)
const bodyMesh = new THREE.Group();
{
  const suit = new THREE.MeshLambertMaterial({ color: 0xf2f2f2 });
  const dark = new THREE.MeshLambertMaterial({ color: 0x30363d });
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.7, 4, 10), suit); torso.position.y = 0.05; bodyMesh.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 10), suit); head.position.y = 0.68; bodyMesh.add(head);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 0.12), new THREE.MeshBasicMaterial({ color: 0x28c2ff })); visor.position.set(0, 0.7, -0.17); bodyMesh.add(visor);
  const legs = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.4, 0.22), dark); legs.position.y = -0.62; bodyMesh.add(legs);
  const gun = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.5), dark); gun.position.set(0.25, 0.15, -0.3); bodyMesh.add(gun);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: 0x88ccff })); tip.position.set(0.25, 0.15, -0.56); bodyMesh.add(tip);
  bodyMesh.traverse(o => { o.layers.set(1); o.frustumCulled = false; });
  scene.add(bodyMesh);
}

// ---------------------------------------------------------------- portals
const portalVS = `varying vec2 vUv; void main(){ vUv = uv*2.0-1.0; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`;
const portalFS = `
uniform sampler2D tView; uniform vec2 uRes; uniform float uHas; uniform vec3 uColor; uniform float uTime; uniform float uOpen;
varying vec2 vUv;
void main(){
  vec2 e = vUv*1.3;
  float r = length(e) / max(uOpen, 0.001);
  float ang = atan(e.y, e.x);
  float edge = 1.0 + 0.010*sin(ang*7.0+uTime*5.0) + 0.007*sin(ang*13.0-uTime*7.0);
  vec4 col;
  if (r < edge) {
    vec3 base;
    if (uHas > 0.5) base = texture2D(tView, gl_FragCoord.xy / uRes).rgb;
    else base = uColor * (0.25 + 0.2*sin(r*14.0 - uTime*4.0 + ang*2.0));
    float rim = smoothstep(edge - 0.10, edge, r);
    col = vec4(mix(base, uColor*1.7, rim), 1.0);
  } else {
    float g = 1.0 - smoothstep(edge, edge + 0.22, r);
    if (g <= 0.01) discard;
    col = vec4(uColor*1.6, g*0.85);
  }
  gl_FragColor = col;
  #include <colorspace_fragment>
}`;
const insideFS = `
uniform sampler2D tView; uniform vec2 uRes; uniform float uHas; uniform vec3 uColor;
void main(){
  vec3 c = uHas > 0.5 ? texture2D(tView, gl_FragCoord.xy / uRes).rgb : uColor*0.3;
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;
function ellipseTube() {
  // open elliptic cylinder from z=+0.01 to z=-0.6 with back cap (outward normals); rendered BackSide
  const seg = 40, pos = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const a = i / seg * Math.PI * 2, x = Math.cos(a) * HW, y = Math.sin(a) * HH;
    pos.push(x, y, 0.012, x, y, -0.6);
  }
  for (let i = 0; i < seg; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const c = pos.length / 3; pos.push(0, 0, -0.6);
  for (let i = 0; i < seg; i++) idx.push(c, i * 2 + 1, i * 2 + 3);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  return g;
}
const tubeGeo = ellipseTube();
const portals = [0, 1].map(i => {
  const color = new THREE.Color(i === 0 ? 0x1f8fff : 0xff7a10);
  const uni = { tView: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uHas: { value: 0 }, uColor: { value: color }, uTime: { value: 0 }, uOpen: { value: 0 } };
  const mat = new THREE.ShaderMaterial({ uniforms: uni, vertexShader: portalVS, fragmentShader: portalFS, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(HW * 2 * 1.3, HH * 2 * 1.3), mat);
  mesh.matrixAutoUpdate = false; mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 1;
  mesh.layers.enable(1);
  scene.add(mesh);
  const tmat = new THREE.ShaderMaterial({ uniforms: uni, vertexShader: `void main(){ gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`, fragmentShader: insideFS, side: THREE.DoubleSide, depthTest: false, depthWrite: false });
  const tube = new THREE.Mesh(tubeGeo, tmat); tube.matrixAutoUpdate = false; tube.visible = false; tube.frustumCulled = false; tube.renderOrder = 1;
  scene.add(tube);
  const light = new THREE.PointLight(color, 0, 4.5, 2); scene.add(light);
  return { i, color, uni, mat, mesh, tube, light, placed: false, pos: new V3(), n: new V3(), up: new V3(), right: new V3(), box: null, m: new THREE.Matrix4(), mi: new THREE.Matrix4(), open: 0 };
});
portals[0].other = portals[1]; portals[1].other = portals[0];
const linked = () => portals[0].placed && portals[1].placed;
const ROT_Y_PI = new THREE.Matrix4().makeRotationY(Math.PI);
function transfer(P, out = new THREE.Matrix4()) { return out.copy(P.other.m).multiply(ROT_Y_PI).multiply(P.mi); }
const _tm = new THREE.Matrix4(), _tm3 = new THREE.Matrix3();

function setPortal(P, pos, n, up) {
  P.pos.copy(pos); P.n.copy(n); P.up.copy(up); P.right.crossVectors(up, n).normalize();
  P.m.makeBasis(P.right, P.up, P.n).setPosition(pos); P.mi.copy(P.m).invert();
  const vis = new THREE.Matrix4().makeBasis(P.right, P.up, P.n).setPosition(pos.clone().addScaledVector(n, 0.006));
  P.mesh.matrix.copy(vis); P.mesh.matrixWorldNeedsUpdate = true; P.mesh.visible = true;
  P.tube.matrix.copy(P.m); P.tube.matrixWorldNeedsUpdate = true;
  P.light.position.copy(pos).addScaledVector(n, 0.5); P.light.intensity = 3;
  P.placed = true; P.open = 0;
}
function clearPortal(P) { P.placed = false; P.mesh.visible = false; P.tube.visible = false; P.light.intensity = 0; P.box = null; }

// ---------------------------------------------------------------- geometry queries
function rayBox(o, d, mn, mx, tmax) {
  let tmin = 0, tm = tmax, axis = -1, sign = 0;
  for (let a = 0; a < 3; a++) {
    const oa = o.getComponent(a), da = d.getComponent(a), lo = mn.getComponent(a), hi = mx.getComponent(a);
    if (Math.abs(da) < 1e-9) { if (oa < lo || oa > hi) return null; continue; }
    let t1 = (lo - oa) / da, t2 = (hi - oa) / da, s = -1;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; s = 1; }
    if (t1 > tmin) { tmin = t1; axis = a; sign = s; }
    if (t2 < tm) tm = t2;
    if (tmin > tm) return null;
  }
  if (axis < 0) return null;
  return { t: tmin, axis, sign };
}
function solids() { return boxes; }
function raycastWorld(o, d, maxT, opts = {}) {
  let best = null;
  const test = (b, kind) => { const h = rayBox(o, d, b.min, b.max, best ? best.t : maxT); if (h) { h.box = b; h.kind = kind; best = h; } };
  for (const b of boxes) test(b, 'world');
  test(door, 'door');
  if (opts.cube && !held) test(cubeBox(), 'cube');
  return best;
}
function pointInBoxes(p, extraIgnore) {
  for (const b of boxes) if (b !== extraIgnore && p.x > b.min.x + EPS && p.x < b.max.x - EPS && p.y > b.min.y + EPS && p.y < b.max.y - EPS && p.z > b.min.z + EPS && p.z < b.max.z - EPS) return true;
  if (p.x > door.min.x && p.x < door.max.x && p.y > door.min.y && p.y < door.max.y && p.z > door.min.z && p.z < door.max.z - 0.0) return true;
  return false;
}

// ---------------------------------------------------------------- portal placement
const AX = [new V3(1, 0, 0), new V3(0, 1, 0), new V3(0, 0, 1)];
function portalFits(P, box, axis, sign, center, up, right) {
  const n = AX[axis].clone().multiplyScalar(sign);
  // inside host face bounds
  for (const [vec, half] of [[right, HW], [up, HH]]) {
    const a = Math.abs(vec.x) > 0.5 ? 0 : Math.abs(vec.y) > 0.5 ? 1 : 2;
    const c = center.getComponent(a);
    if (c - half < box.min.getComponent(a) + 0.04 || c + half > box.max.getComponent(a) - 0.04) return false;
  }
  // nothing solid in front of the rim
  const p = new V3();
  for (let k = 0; k < 12; k++) {
    const a = k / 12 * Math.PI * 2;
    p.copy(center).addScaledVector(right, Math.cos(a) * HW * 1.02).addScaledVector(up, Math.sin(a) * HH * 1.02).addScaledVector(n, 0.05);
    if (pointInBoxes(p)) return false;
  }
  // not overlapping the other portal
  const O = P.other;
  if (O.placed && O.n.dot(n) > 0.99 && Math.abs(new V3().subVectors(center, O.pos).dot(n)) < 0.05) {
    const d = new V3().subVectors(center, O.pos);
    const dr = d.dot(right), du = d.dot(up);
    const oR = Math.abs(O.right.dot(right)) > 0.5 ? HW : HH, oU = Math.abs(O.up.dot(up)) > 0.5 ? HH : HW;
    if (Math.abs(dr) < HW + oR + 0.02 && Math.abs(du) < HH + oU + 0.02) {
      // ellipse-ish test: allow if separated in elliptic metric
      const ex = dr / (HW + oR), ey = du / (HH + oU);
      if (ex * ex + ey * ey < 1.0) return false;
    }
  }
  return true;
}
function tryPlacePortal(P, hit, dir) {
  if (hit.kind !== 'world' || !hit.box.L) return false;
  const axis = hit.axis, sign = hit.sign;
  const n = AX[axis].clone().multiplyScalar(sign);
  let up;
  if (axis === 1) {
    up = Math.abs(dir.x) > Math.abs(dir.z) ? new V3(Math.sign(dir.x) || 1, 0, 0) : new V3(0, 0, Math.sign(dir.z) || 1);
    if (sign < 0) up.negate();
  } else up = new V3(0, 1, 0);
  const right = new V3().crossVectors(up, n).normalize();
  const hp = hit.point.clone(); hp.setComponent(axis, sign > 0 ? hit.box.max.getComponent(axis) : hit.box.min.getComponent(axis));
  // clamp into face bounds first
  for (const [vec, half] of [[right, HW], [up, HH]]) {
    const a = Math.abs(vec.x) > 0.5 ? 0 : Math.abs(vec.y) > 0.5 ? 1 : 2;
    const lo = hit.box.min.getComponent(a) + half + 0.05, hi = hit.box.max.getComponent(a) - half - 0.05;
    if (lo > hi) return false;
    hp.setComponent(a, THREE.MathUtils.clamp(hp.getComponent(a), lo, hi));
  }
  // search nearby for a spot that fits (nudge away from edges, obstacles and the other portal)
  const c = new V3();
  for (let r = 0; r <= 1.6; r += 0.1) {
    const steps = r === 0 ? 1 : Math.ceil(r * 24);
    for (let s = 0; s < steps; s++) {
      const a = s / steps * Math.PI * 2;
      c.copy(hp).addScaledVector(right, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r);
      if (portalFits(P, hit.box, axis, sign, c, up, right)) {
        setPortal(P, c, n, up); P.box = hit.box;
        return true;
      }
    }
  }
  return false;
}

// ---------------------------------------------------------------- portal shots + effects
const shots = [];
const shotGeo = new THREE.SphereGeometry(0.09, 10, 8);
function syncCamera() {
  camera.position.copy(player.pos); camera.position.y += EYE;
  _e.set(player.pitch, player.yaw, player.roll); camera.quaternion.setFromEuler(_e); camera.updateMatrixWorld();
}
function fireShot(i) {
  if (!started || won) return;
  syncCamera();
  const dir = new V3(0, 0, -1).applyQuaternion(camera.quaternion);
  const mesh = new THREE.Mesh(shotGeo, new THREE.MeshBasicMaterial({ color: portals[i].color }));
  mesh.layers.enable(1); mesh.frustumCulled = false;
  const pos = camera.position.clone();
  // visual offset: start from lower-right (gun) and converge
  const right = new V3(1, 0, 0).applyQuaternion(camera.quaternion), down = new V3(0, -1, 0).applyQuaternion(camera.quaternion);
  const vis = right.multiplyScalar(0.22).add(down.multiplyScalar(0.18));
  scene.add(mesh);
  shots.push({ i, pos, dir, mesh, vis, life: 1.5 });
  Sfx.shot(i);
  stats.shots++;
}
function updateShots(dt) {
  for (let k = shots.length - 1; k >= 0; k--) {
    const s = shots[k];
    let remain = SHOT_SPEED * dt; s.life -= dt;
    let done = false;
    for (let pass = 0; pass < 4 && remain > 0 && !done; pass++) {
      const hit = raycastWorld(s.pos, s.dir, remain, { cube: true });
      let pc = null;
      if (linked()) for (const P of portals) {
        const d0 = s.pos.clone().sub(P.pos).dot(P.n), dn = s.dir.dot(P.n);
        if (d0 < -1e-4 || dn >= -1e-6) continue;
        const t = -d0 / dn; if (t > remain) continue;
        const q = s.pos.clone().addScaledVector(s.dir, t).sub(P.pos);
        const x = q.dot(P.right) / HW, y = q.dot(P.up) / HH;
        if (x * x + y * y > 1) continue;
        if (!pc || t < pc.t) pc = { t, P };
      }
      if (pc && (!hit || pc.t <= hit.t + 0.02)) {
        s.pos.addScaledVector(s.dir, pc.t);
        transfer(pc.P, _tm); s.pos.applyMatrix4(_tm); s.dir.applyMatrix3(_tm3.setFromMatrix4(_tm)).normalize();
        s.pos.addScaledVector(s.dir, 0.002);
        remain -= pc.t; s.vis.set(0, 0, 0); stats.shotTeleports++;
        continue;
      }
      if (hit) {
        hit.point = s.pos.clone().addScaledVector(s.dir, hit.t);
        const P = portals[s.i];
        const ok = tryPlacePortal(P, hit, s.dir);
        if (ok) { Sfx.place(s.i); stats.placed++; }
        else { const n = hit.axis >= 0 ? AX[hit.axis].clone().multiplyScalar(hit.sign) : s.dir.clone().negate(); fizzle(hit.point.addScaledVector(n, 0.03), P.color); stats.fizzles++; if (!fizzleHinted && hit.kind === 'world' && !hit.box.L) { fizzleHinted = true; toast('Portals only stick to the white panels'); } }
        done = true; break;
      }
      s.pos.addScaledVector(s.dir, remain); remain = 0;
    }
    s.vis.multiplyScalar(Math.max(0, 1 - dt * 12));
    s.mesh.position.copy(s.pos).add(s.vis);
    if (done || s.life <= 0) { scene.remove(s.mesh); s.mesh.material.dispose(); shots.splice(k, 1); }
  }
}
let fizzleHinted = false;
const fx = [];
function fizzle(pos, color) {
  const N = 26, geo = new THREE.BufferGeometry(), arr = new Float32Array(N * 3), vel = [];
  for (let i = 0; i < N; i++) { arr.set([pos.x, pos.y, pos.z], i * 3); vel.push(new V3(Math.random() - .5, Math.random() - .3, Math.random() - .5).normalize().multiplyScalar(1.5 + Math.random() * 3)); }
  geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  const mat = new THREE.PointsMaterial({ color, size: 0.09, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.layers.enable(1); scene.add(pts);
  fx.push({ pts, vel, life: 0.5 });
  Sfx.fizzle();
}
function updateFx(dt) {
  for (let k = fx.length - 1; k >= 0; k--) {
    const f = fx[k]; f.life -= dt;
    const a = f.pts.geometry.attributes.position;
    for (let i = 0; i < f.vel.length; i++) { f.vel[i].y -= 6 * dt; a.array[i * 3] += f.vel[i].x * dt; a.array[i * 3 + 1] += f.vel[i].y * dt; a.array[i * 3 + 2] += f.vel[i].z * dt; }
    a.needsUpdate = true; f.pts.material.opacity = Math.max(0, f.life / 0.5);
    if (f.life <= 0) { scene.remove(f.pts); f.pts.geometry.dispose(); f.pts.material.dispose(); fx.splice(k, 1); }
  }
}

// ---------------------------------------------------------------- bodies + collision
const player = { pos: new V3(), vel: new V3(), half: P_HALF, onGround: false, cool: 0, yaw: 0, pitch: 0, roll: 0, levelT: 0, isPlayer: true };
const cube = { pos: new V3(), vel: new V3(), half: C_HALF, onGround: false, cool: 0, quat: new THREE.Quaternion() };
let held = false;
function cubeBox() { return { min: cube.pos.clone().sub(C_HALF), max: cube.pos.clone().add(C_HALF), L: false, id: -2 }; }
function overlaps(body, b) {
  return body.pos.x - body.half.x < b.max.x - EPS && body.pos.x + body.half.x > b.min.x + EPS &&
    body.pos.y - body.half.y < b.max.y - EPS && body.pos.y + body.half.y > b.min.y + EPS &&
    body.pos.z - body.half.z < b.max.z - EPS && body.pos.z + body.half.z > b.min.z + EPS;
}
function bodySolids(body) {
  const list = boxes.slice(); list.push(door);
  if (body === player && !held) list.push(cubeBox());
  return list;
}
// point on the body used for the "inside the oval" test: for wall portals, the closest point
// on the body's vertical axis, so a tall player fits through a portal that isn't at waist height
function refPoint(body, pos, P, out) {
  out.copy(pos);
  if (Math.abs(P.n.y) < 0.5) { const lim = Math.max(0, body.half.y - 0.3); out.y += THREE.MathUtils.clamp(P.pos.y - pos.y, -lim, lim); }
  return out;
}
const _rp = new V3(), _rp2 = new V3();
// boxes behind a portal that this body is currently passing through
function portalIgnores(body, dt) {
  const set = new Set();
  if (!linked()) return set;
  for (const P of portals) {
    const rel = new V3().subVectors(body.pos, P.pos);
    const d = rel.dot(P.n);
    const ext = Math.abs(P.n.x) * body.half.x + Math.abs(P.n.y) * body.half.y + Math.abs(P.n.z) * body.half.z;
    const lim = ext + Math.max(0, -body.vel.dot(P.n)) * dt + 0.15;
    if (d < -0.4 || d > lim) continue;
    refPoint(body, body.pos, P, _rp).sub(P.pos);
    const x = _rp.dot(P.right) / HW, y = _rp.dot(P.up) / HH;
    if (x * x + y * y <= 1.0) set.add(P.box);
  }
  return set;
}
function depenetrate(body, list, ign) {
  for (let it = 0; it < 4; it++) {
    let moved = false;
    for (const b of list) {
      if (ign.has(b) || !overlaps(body, b)) continue;
      let best = Infinity, ba = 0, bs = 0;
      for (let a = 0; a < 3; a++) {
        const p = body.pos.getComponent(a), h = body.half.getComponent(a);
        const up = b.max.getComponent(a) - (p - h), dn = (p + h) - b.min.getComponent(a);
        if (up < best) { best = up; ba = a; bs = 1; }
        if (dn < best) { best = dn; ba = a; bs = -1; }
      }
      body.pos.setComponent(ba, body.pos.getComponent(ba) + bs * (best + 2 * EPS));
      if (ba === 1 && bs > 0) { body.onGround = true; if (body.vel.y < 0) body.vel.y = 0; }
      moved = true;
    }
    if (!moved) break;
  }
}
function moveAxis(body, a, delta, list, ign) {
  if (delta === 0) return false;
  body.pos.setComponent(a, body.pos.getComponent(a) + delta);
  let hit = false;
  for (const b of list) {
    if (ign.has(b) || !overlaps(body, b)) continue;
    const h = body.half.getComponent(a);
    if (delta > 0) body.pos.setComponent(a, b.min.getComponent(a) - h - EPS * 2);
    else body.pos.setComponent(a, b.max.getComponent(a) + h + EPS * 2);
    hit = true;
  }
  return hit;
}
function collidesAny(body, list, ign) { for (const b of list) if (!ign.has(b) && overlaps(body, b)) return true; return false; }
function moveBody(body, dt, canStep) {
  const list = bodySolids(body);
  const ign = portalIgnores(body, dt);
  depenetrate(body, list, ign);
  const wasGround = body.onGround;
  body.onGround = false;
  for (const a of [0, 2]) {
    const delta = body.vel.getComponent(a) * dt;
    const save = body.pos.clone();
    if (moveAxis(body, a, delta, list, ign)) {
      if (canStep && wasGround) {
        const p2 = save.clone(); const orig = body.pos.clone();
        body.pos.copy(p2); body.pos.y += STEP;
        if (!collidesAny(body, list, ign) && !moveAxis(body, a, delta, list, ign)) {
          // settle back down
          moveAxis(body, 1, -STEP, list, ign);
          continue;
        }
        body.pos.copy(orig);
      }
      body.vel.setComponent(a, 0);
    }
  }
  const dy = body.vel.y * dt;
  if (moveAxis(body, 1, dy, list, ign)) { if (dy < 0) body.onGround = true; body.vel.y = 0; }
  else if (wasGround && body.vel.y <= 0 && canStep) {
    // stick to ground when walking down small steps
    const save = body.pos.clone();
    if (moveAxis(body, 1, -0.12, list, ign)) body.onGround = true; else body.pos.copy(save);
  }
}
// returns true if the body crossed a portal (and was teleported)
const _e = new THREE.Euler(0, 0, 0, 'YXZ'), _q = new THREE.Quaternion();
function checkCross(body, prev) {
  if (!linked() || body.cool > 0) return false;
  for (const P of portals) {
    const d0 = new V3().subVectors(prev, P.pos).dot(P.n), d1 = new V3().subVectors(body.pos, P.pos).dot(P.n);
    if (!(d0 >= 0 && d1 < 0)) continue;
    const t = d0 / (d0 - d1);
    const q = refPoint(body, prev.clone().lerp(body.pos, t), P, _rp2).sub(P.pos);
    const x = q.dot(P.right) / HW, y = q.dot(P.up) / HH;
    if (x * x + y * y > 1.0) continue;
    teleport(body, P);
    return true;
  }
  return false;
}
function teleport(body, P) {
  const O = P.other;
  transfer(P, _tm);
  body.pos.applyMatrix4(_tm);
  body.vel.applyMatrix3(_tm3.setFromMatrix4(_tm));
  body.cool = 0.12;
  const out = body.vel.dot(O.n);
  if (O.n.y > 0.7) { // popping out of a floor portal: guarantee a hop out and a little nudge
    if (out < 6) body.vel.addScaledVector(O.n, 6 - out);
    // nudge sideways (toward whichever side of the oval we came out on) so we land beside the portal
    const side = new V3().subVectors(body.pos, O.pos).dot(O.up) < -0.05 ? -1 : 1;
    const along = body.vel.dot(O.up) * side;
    if (along < 2.6) body.vel.addScaledVector(O.up, side * (2.6 - along));
  } else if (out < 1.5) body.vel.addScaledVector(O.n, 1.5 - out);
  // make sure we're in front of the exit plane
  const d = new V3().subVectors(body.pos, O.pos).dot(O.n);
  if (d < 0.01) body.pos.addScaledVector(O.n, 0.01 - d);
  if (body.isPlayer) {
    // rotate the view through the portal pair
    _e.set(player.pitch, player.yaw, player.roll); _q.setFromEuler(_e);
    const f = new V3(0, 0, -1).applyQuaternion(_q).applyMatrix3(_tm3);
    const r = new V3(1, 0, 0).applyQuaternion(_q).applyMatrix3(_tm3);
    const u = new V3(0, 1, 0).applyQuaternion(_q).applyMatrix3(_tm3);
    let yaw;
    if (Math.abs(f.y) < 0.97) yaw = Math.atan2(-f.x, -f.z);
    else yaw = f.y < 0 ? Math.atan2(-u.x, -u.z) : Math.atan2(u.x, u.z);
    const pitch = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(f.y, -1, 1)), -1.5, 1.5);
    const r0 = new V3(Math.cos(yaw), 0, -Math.sin(yaw));
    let roll = Math.atan2(new V3().crossVectors(r0, r).dot(f), r0.dot(r));
    if (!isFinite(roll)) roll = 0;
    player.yaw = yaw; player.pitch = pitch; player.roll = THREE.MathUtils.clamp(roll, -Math.PI, Math.PI);
    player.levelT = Math.abs(pitch) > 1.0 ? 0.9 : 0; // after popping out of a floor/ceiling, ease the view back toward the horizon
    Sfx.whoosh(); stats.teleports++;
    stats.lastTeleport = { from: P.i, speed: body.vel.length(), vel: body.vel.toArray(), t: performance.now() };
  } else {
    cube.quat.premultiply(new THREE.Quaternion().setFromRotationMatrix(_tm));
    stats.cubeTeleports++;
  }
}

// ---------------------------------------------------------------- input
const input = { f: 0, r: 0, jump: false, jumpBuf: 0, stickX: 0, stickY: 0 };
const keys = new Set();
let started = false, won = false, pointerLocked = false;
addEventListener('keydown', e => {
  if (e.repeat) { if (e.code === 'Space') e.preventDefault(); return; }
  keys.add(e.code);
  if (e.code === 'Space') { input.jumpBuf = 0.15; e.preventDefault(); }
  if (e.code === 'KeyE' || e.code === 'KeyF') toggleGrab();
  if (e.code === 'KeyQ') fireShot(0);
  if (e.code === 'KeyR' && started) resetRoom();
});
addEventListener('keyup', e => keys.delete(e.code));
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('mousedown', e => {
  if (IS_TOUCH && e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents) return;
  Sfx.init();
  if (!started || won) return;
  if (!pointerLocked && canvas.requestPointerLock) { try { const r = canvas.requestPointerLock({ unadjustedMovement: true }); if (r && r.catch) r.catch(() => canvas.requestPointerLock()); } catch (_) { canvas.requestPointerLock(); } return; }
  if (e.button === 0) fireShot(0); else if (e.button === 2) fireShot(1);
});
document.addEventListener('pointerlockchange', () => { pointerLocked = document.pointerLockElement === canvas; });
document.addEventListener('mousemove', e => {
  if (!pointerLocked) return;
  look(e.movementX * 0.0022, e.movementY * 0.0022);
});
function look(dx, dy) {
  player.yaw -= dx; player.pitch = THREE.MathUtils.clamp(player.pitch - dy, -1.53, 1.53);
}
// touch
const stickEl = document.getElementById('stick'), knobEl = document.getElementById('knob');
const touchState = { stickId: null, sx: 0, sy: 0, look: new Map() };
const STICK_R = 55;
function stickCenter() { const r = stickEl.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
function onTouchStart(e) {
  if (!started || won) return;
  Sfx.init();
  let used = false;
  for (const t of e.changedTouches) {
    if (t.target.closest && t.target.closest('.hbtn')) continue;   // let HUD buttons (Home, Reset, ...) get their normal tap
    used = true;
    const btn = t.target.closest && t.target.closest('.tb');
    if (btn) {
      btn.classList.add('down');
      if (btn.id === 'bBlue') { fireShot(0); touchState.look.set(t.identifier, { x: t.clientX, y: t.clientY, btn }); }
      else if (btn.id === 'bOrange') { fireShot(1); touchState.look.set(t.identifier, { x: t.clientX, y: t.clientY, btn }); }
      else if (btn.id === 'bJump') { input.jumpBuf = 0.15; input.jump = true; touchState.look.set(t.identifier, { x: t.clientX, y: t.clientY, btn, jump: true }); }
      else if (btn.id === 'bGrab') { toggleGrab(); touchState.look.set(t.identifier, { x: t.clientX, y: t.clientY, btn }); }
      continue;
    }
    const W = innerWidth, H = innerHeight;
    if (touchState.stickId === null && t.clientX < W * 0.42 && t.clientY > H * 0.38) {
      touchState.stickId = t.identifier; stickEl.classList.add('active');
      const c = stickCenter(); touchState.sx = c.x; touchState.sy = c.y;
      updateStick(t.clientX, t.clientY);
    } else touchState.look.set(t.identifier, { x: t.clientX, y: t.clientY });
  }
  if (used) e.preventDefault();
}
function updateStick(x, y) {
  let dx = x - touchState.sx, dy = y - touchState.sy; const l = Math.hypot(dx, dy);
  if (l > STICK_R) { dx *= STICK_R / l; dy *= STICK_R / l; }
  knobEl.style.transform = `translate(${dx}px,${dy}px)`;
  input.stickX = dx / STICK_R; input.stickY = dy / STICK_R;
}
function onTouchMove(e) {
  for (const t of e.changedTouches) {
    if (t.identifier === touchState.stickId) { updateStick(t.clientX, t.clientY); continue; }
    const L = touchState.look.get(t.identifier);
    if (L) {
      const dx = t.clientX - L.x, dy = t.clientY - L.y; L.x = t.clientX; L.y = t.clientY;
      const s = 0.0065 * (480 / Math.max(320, Math.min(innerWidth, innerHeight)));
      look(dx * s, dy * s);
    }
  }
  e.preventDefault();
}
function onTouchEnd(e) {
  for (const t of e.changedTouches) {
    if (t.identifier === touchState.stickId) { touchState.stickId = null; input.stickX = input.stickY = 0; knobEl.style.transform = ''; stickEl.classList.remove('active'); }
    const L = touchState.look.get(t.identifier);
    if (L) { if (L.btn) L.btn.classList.remove('down'); if (L.jump) input.jump = false; touchState.look.delete(t.identifier); }
  }
}
document.addEventListener('touchstart', onTouchStart, { passive: false });
document.addEventListener('touchmove', onTouchMove, { passive: false });
document.addEventListener('touchend', onTouchEnd);
document.addEventListener('touchcancel', onTouchEnd);

function toggleGrab() {
  if (!started || won) return;
  if (held) { held = false; Sfx.grab(false); return; }
  syncCamera();
  const o = camera.position, d = new V3(0, 0, -1).applyQuaternion(camera.quaternion);
  const hc = rayBox(o, d, cube.pos.clone().sub(C_HALF).subScalar(0.15), cube.pos.clone().add(C_HALF).addScalar(0.15), 3.0);
  const close = cube.pos.distanceTo(o) < 1.6;
  if (hc || close) {
    const w = raycastWorld(o, d, hc ? hc.t : 3);
    if (!w || close) { held = true; Sfx.grab(true); return; }
  }
  toast('Look at the cube to grab it');
}

// ---------------------------------------------------------------- audio
const Sfx = {
  ctx: null, master: null, noise: null,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    this.ctx = new AC(); this.master = this.ctx.createGain(); this.master.gain.value = 0.5; this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate; const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate); const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
  },
  tone(type, f0, f1, dur, vol, delay = 0) {
    if (!this.ctx) return; const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  },
  noiseBurst(f0, f1, dur, vol, q = 1, type = 'bandpass') {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    const s = this.ctx.createBufferSource(); s.buffer = this.noise;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t); s.stop(t + dur + 0.05);
  },
  shot(i) { const b = i === 0 ? 900 : 620; this.tone('sawtooth', b * 1.6, b * 0.5, 0.18, 0.12); this.tone('sine', b * 2, b, 0.12, 0.1); },
  place(i) { const b = i === 0 ? 520 : 380; this.tone('sine', b, b * 1.5, 0.25, 0.18); this.noiseBurst(3000, 800, 0.25, 0.08, 2); },
  fizzle() { this.noiseBurst(4000, 300, 0.35, 0.22, 3); this.tone('square', 300, 80, 0.25, 0.05); },
  whoosh() { this.noiseBurst(300, 2400, 0.4, 0.3, 1.2); this.tone('sine', 200, 700, 0.3, 0.08); },
  click() { this.tone('square', 1200, 600, 0.06, 0.15); this.tone('sine', 300, 200, 0.12, 0.15); },
  door() { this.noiseBurst(200, 90, 0.8, 0.2, 0.7, 'lowpass'); this.tone('triangle', 90, 60, 0.7, 0.12); },
  goo() { this.tone('sine', 220, 70, 0.3, 0.2); this.noiseBurst(900, 200, 0.3, 0.1, 1, 'lowpass'); },
  grab(on) { this.tone('sine', on ? 300 : 500, on ? 600 : 250, 0.12, 0.12); },
  win() { [523, 659, 784, 1046].forEach((f, k) => this.tone('triangle', f, f, 0.35, 0.18, k * 0.13)); },
};

// ---------------------------------------------------------------- UI
const toastEl = document.getElementById('toast'); let toastT = 0;
function toast(msg) { toastEl.textContent = msg; toastEl.classList.add('show'); toastT = 2.2; }
const crossL = document.querySelector('#cross .cl'), crossR = document.querySelector('#cross .cr');
const fpsEl = document.getElementById('fps'); if (DEBUG) fpsEl.hidden = false;
const qualBtn = document.getElementById('qual');
function updateQualBtn() { qualBtn.textContent = QUALITY[quality].label; }
updateQualBtn();
qualBtn.addEventListener('click', e => { quality = quality === 'high' ? 'low' : 'high'; localStorage.setItem('portal3d-q', quality); updateQualBtn(); buildRTs(); toast(quality === 'high' ? 'High quality: portals inside portals' : 'Fast mode: smoother on older phones'); e.stopPropagation(); });
const $ = id => document.getElementById(id);
const PKEY = 'portal3d-progress';
function loadProg() { try { return JSON.parse(localStorage.getItem(PKEY)) || {}; } catch (_) { return {}; } }
function saveProg(p) { try { localStorage.setItem(PKEY, JSON.stringify(p)); } catch (_) { } }
let prog = loadProg(); if (!prog.done) prog.done = {};
let inProgress = false;
function renderCards() {
  const box = $('lvls'); box.innerHTML = '';
  LEVELS.forEach((L, i) => {
    const b = document.createElement('button'); b.className = 'lv'; b.style.setProperty('--ac', '#' + new THREE.Color(L.accent).getHexString());
    b.innerHTML = `<b>${L.id}</b><span>${L.name}</span><i>${prog.done[L.id] ? '&#10003;' : ''}</i>`;
    if (i === levelIdx) b.classList.add('cur');
    b.addEventListener('click', () => { Sfx.init(); playLevel(i); });
    box.appendChild(b);
  });
  $('goal').textContent = level.blurb;
  $('resume').hidden = !inProgress;
}
function loadLevel(i) {
  levelIdx = Math.max(0, Math.min(LEVELS.length - 1, i));
  buildLevel(LEVELS[levelIdx]); resetRoom();
  prog.last = LEVELS[levelIdx].id; saveProg(prog);
  $('lvl').textContent = `Level ${level.id} · ${level.name}`;
  document.documentElement.style.setProperty('--accent', '#' + new THREE.Color(level.accent).getHexString());
}
function playLevel(i) { loadLevel(i); start(); toast(level.intro); toastT = 5; }
function openMenu() {
  started = false; if (document.pointerLockElement) document.exitPointerLock();
  $('win').hidden = true; renderCards(); $('start').hidden = false;
}
$('reset').addEventListener('click', e => { e.stopPropagation(); resetRoom(); });
$('menu').addEventListener('click', e => { e.stopPropagation(); openMenu(); });
$('resume').addEventListener('click', () => { Sfx.init(); start(); });
$('again').addEventListener('click', () => { Sfx.init(); resetRoom(); start(); });
$('next').addEventListener('click', () => { Sfx.init(); playLevel(levelIdx + 1); });
$('lsel').addEventListener('click', () => { openMenu(); });
function start() {
  $('start').hidden = true; $('win').hidden = true;
  started = true; won = false; inProgress = true;
  if (!IS_TOUCH && canvas.requestPointerLock) { try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => { }); } catch (_) { } }
}
function resetRoom() {
  const S = level.spawn;
  player.pos.set(S.x, S.y, S.z); player.vel.set(0, 0, 0); player.yaw = S.yaw; player.pitch = S.pitch; player.roll = 0; player.cool = 0;
  cube.pos.set(level.cube.x, level.cube.y, level.cube.z); cube.vel.set(0, 0, 0); cube.quat.identity(); held = false;
  portals.forEach(clearPortal);
  door.t = 0; buttonDown = false; won = false; cpIndex = 0; fade.t = -1; fadeEl.style.opacity = 0;
  cpPads.forEach(m => m && m.color.setHex(level.accent));
  Object.assign(stats, { teleports: 0, cubeTeleports: 0, shotTeleports: 0, lastTeleport: null, maxSpeed: 0, won: false, respawns: 0, checkpoints: 0 });
  shots.forEach(s => scene.remove(s.mesh)); shots.length = 0;
  $('win').hidden = true;
}
// respawn = quick fade out, jump to the last checkpoint, fade back in (no death screen)
let cpIndex = 0;
const fadeEl = $('fade'), fade = { t: -1 };
function respawnPoint() { return level.checkpoints.length ? level.checkpoints[cpIndex] : level.spawn; }
function respawn() {
  if (fade.t >= 0 || won) return;
  fade.t = 0; stats.respawns++; Sfx.goo();
}
function updateFade(dt) {
  if (fade.t < 0) return;
  const before = fade.t; fade.t += dt;
  const OUT = 0.18, IN = 0.35;
  if (fade.t < OUT) fadeEl.style.opacity = fade.t / OUT;
  else {
    if (before < OUT) {
      const R = respawnPoint();
      player.pos.set(R.x, R.y, R.z); player.vel.set(0, 0, 0); player.yaw = R.yaw || 0; player.pitch = 0; player.roll = 0; player.cool = 0.2; held = false;
    }
    const k = (fade.t - OUT - 0.05) / IN; fadeEl.style.opacity = Math.max(0, 1 - k);
    if (k >= 1) { fade.t = -1; fadeEl.style.opacity = 0; }
  }
}
function resetCube() { cube.pos.set(level.cube.x, level.cube.y, level.cube.z); cube.vel.set(0, 0, 0); cube.quat.identity(); held = false; fizzle(cube.pos.clone(), new THREE.Color(0x4cff5a)); }

// ---------------------------------------------------------------- game update
let buttonDown = false;
const stats = { teleports: 0, cubeTeleports: 0, shots: 0, placed: 0, fizzles: 0, shotTeleports: 0, lastTeleport: null, maxSpeed: 0, renders: 0 };
function stepPlayer(dt) {
  // input
  let f = 0, r = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) f += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) f -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) r += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) r -= 1;
  f += -input.stickY; r += input.stickX;
  if (window.__autoInput) { f += window.__autoInput.f || 0; r += window.__autoInput.r || 0; }
  const len = Math.hypot(f, r); if (len > 1) { f /= len; r /= len; }
  if (!started || won) { f = r = 0; }
  const sy = Math.sin(player.yaw), cy = Math.cos(player.yaw);
  const wx = (-sy * f + cy * r) * WALK, wz = (-cy * f - sy * r) * WALK;
  const v = player.vel;
  if (player.onGround) {
    const ax = wx - v.x, az = wz - v.z, al = Math.hypot(ax, az), maxd = GROUND_ACC * dt;
    if (al > maxd) { v.x += ax / al * maxd; v.z += az / al * maxd; } else { v.x = wx; v.z = wz; }
  } else {
    const hs = Math.hypot(v.x, v.z);
    let nx = v.x + wx / WALK * AIR_ACC * dt, nz = v.z + wz / WALK * AIR_ACC * dt;
    const cap = Math.max(hs, WALK), nl = Math.hypot(nx, nz);
    if (nl > cap) { nx *= cap / nl; nz *= cap / nl; }
    if (len < 0.1 && hs <= WALK + 0.1) { const k = Math.max(0, 1 - dt * (level.airBrake || 1.5)); nx *= k; nz *= k; }
    v.x = nx; v.z = nz;
  }
  if ((input.jumpBuf > 0 || input.jump) && player.onGround && started && !won) { v.y = JUMP_V; player.onGround = false; input.jumpBuf = 0; }
  input.jumpBuf = Math.max(0, input.jumpBuf - dt);
  v.y = Math.max(v.y - GRAV * dt, -MAX_FALL);
  const prev = player.pos.clone();
  moveBody(player, dt, true);
  player.cool = Math.max(0, player.cool - dt);
  checkCross(player, prev);
  if (player.pos.y < level.killY) respawn();
}
function stepCube(dt) {
  const prev = cube.pos.clone();
  if (held) {
    const d = new V3(0, 0, -1).applyQuaternion(camera.quaternion);
    let dist = 1.7;
    const w = raycastWorld(camera.position, d, dist + 0.5);
    let target = camera.position.clone().addScaledVector(d, dist);
    // let the held cube go through portals: if the hold ray crosses a portal, don't stop at its wall
    let throughPortal = false;
    if (linked()) for (const P of portals) {
      const d0 = camera.position.clone().sub(P.pos).dot(P.n), dn = d.dot(P.n);
      if (d0 < 0 || dn >= 0) continue; const t = -d0 / dn; if (t > dist + 0.5) continue;
      const q = camera.position.clone().addScaledVector(d, t).sub(P.pos); const x = q.dot(P.right) / HW, y = q.dot(P.up) / HH;
      if (x * x + y * y < 0.8) throughPortal = true;
    }
    if (w && !throughPortal && w.t < dist + 0.5) target = camera.position.clone().addScaledVector(d, Math.max(0.6, w.t - 0.55));
    if (target.y < C_HALF.y) target.y = C_HALF.y;
    const delta = target.sub(cube.pos);
    cube.vel.copy(delta).multiplyScalar(14);
    if (cube.vel.length() > 14) cube.vel.setLength(14);
    if (delta.length() > 2.6) { held = false; }
    // face the player
    _q.setFromAxisAngle(new V3(0, 1, 0), player.yaw); cube.quat.slerp(_q, Math.min(1, dt * 10));
  } else {
    cube.vel.y = Math.max(cube.vel.y - GRAV * dt, -MAX_FALL);
    if (cube.onGround) { const k = Math.max(0, 1 - dt * 8); cube.vel.x *= k; cube.vel.z *= k; }
  }
  moveBody(cube, dt, false);
  cube.cool = Math.max(0, cube.cool - dt);
  if (checkCross(cube, prev) && held) held = false;
  if (cube.onGround && !held) {
    // settle upright
    _e.setFromQuaternion(cube.quat, 'YXZ'); _q.setFromEuler(new THREE.Euler(0, _e.y, 0, 'YXZ')); cube.quat.slerp(_q, Math.min(1, dt * 8));
  }
  if (cube.pos.y < level.killY) resetCube();
}
function updateWorld(dt) {
  // button (L1: cube or player; L2: cube only)
  const Bt = level.button;
  const onBtn = (p, half) => Math.abs(p.x - Bt.x) < Bt.r && Math.abs(p.z - Bt.z) < Bt.r && p.y - half.y - Bt.y < 0.45 && p.y - half.y - Bt.y > -0.3;
  const pressed = (!held && onBtn(cube.pos, C_HALF)) || (!Bt.cubeOnly && onBtn(player.pos, P_HALF));
  if (pressed !== buttonDown) { buttonDown = pressed; Sfx.click(); if (pressed) setTimeout(() => Sfx.door(), 120); }
  buttonPlate.position.y = THREE.MathUtils.lerp(buttonPlate.position.y, Bt.y + (pressed ? 0.09 : 0.16), Math.min(1, dt * 15));
  const bc = pressed ? 0x30d060 : Bt.color;
  buttonPlate.material.color.setHex(bc); buttonPlate.material.emissive.setHex(bc).multiplyScalar(pressed ? 0.35 : 0.3);
  trailMesh.material.color.setHex(pressed ? 0x3dff7a : 0x55606a);
  // door
  const target = pressed ? 1 : 0;
  door.t += Math.sign(target - door.t) * Math.min(Math.abs(target - door.t), dt * 2.2);
  const setDoor = () => { door.min.y = door.base + door.t * door.slide; door.max.y = door.baseMax + door.t * door.slide; };
  setDoor();
  if (overlaps(player, door) && target === 0) { door.t = Math.min(1, door.t + dt * 2.2 * 2); setDoor(); } // don't crush the player
  doorMesh.position.set((door.min.x + door.max.x) / 2, (door.min.y + door.max.y) / 2, (door.min.z + door.max.z) / 2);
  frameMat.color.setHex(door.t > 0.9 ? level.frameOpen : level.frameClosed);
  // goo: player fades back to the checkpoint, cube goes home
  for (const g of level.goo) {
    const inX = (p) => p.x > g.x0 && p.x < g.x1 && p.z > g.z0 && p.z < g.z1;
    if (fade.t < 0 && inX(player.pos) && player.pos.y - P_HALF.y < g.y + 0.12) respawn();
    if (inX(cube.pos) && cube.pos.y - C_HALF.y < g.y + 0.12) resetCube();
    g.tex.offset.set((time * 0.03) % 1, (time * 0.05) % 1);
  }
  // checkpoints
  level.checkpoints.forEach((cp, i) => {
    if (!cp.pad || i <= cpIndex) return;
    const Z = cp.zone, hit = Z ? (player.onGround && player.pos.x > Z[0] && player.pos.z > Z[1] && player.pos.x < Z[2] && player.pos.z < Z[3] && Math.abs(player.pos.y - cp.y) < 1.5)
      : (Math.hypot(player.pos.x - cp.x, player.pos.z - cp.z) < cp.r && Math.abs(player.pos.y - cp.y) < 1.5);
    if (hit) {
      cpIndex = i; stats.checkpoints++; Sfx.place(0); if (cpPads[i]) cpPads[i].color.setHex(0x3dff7a); if (cp.msg) { toast(cp.msg); toastT = 5; }
    }
  });
  // hint panels pulse; they dim once the matching portal sits on them
  for (const h of hintMeshes) {
    const P = portals[h.pi];
    let dim = 1;
    if (P.placed && P.n.dot(h.n) > 0.9) {
      const d = new V3().subVectors(P.pos, new V3().fromArray(h.h.c));
      if (Math.abs(d.dot(h.r)) < h.h.s[0] / 2 + 0.2 && Math.abs(d.dot(h.u)) < h.h.s[1] / 2 + 0.2) dim = 0.15;
    }
    h.mat.opacity = dim * (0.6 + 0.4 * Math.sin(time * 3 + h.pi * 1.7));
  }
  // win
  const W = level.win.min;
  if (started && !won && player.pos.x > W[0] && player.pos.y > W[1] && player.pos.z > W[2] && player.pos.x < W[3] && player.pos.y < W[4] && player.pos.z < W[5]) {
    won = true; inProgress = false; Sfx.win(); stats.won = true;
    prog.done[level.id] = true; saveProg(prog);
    if (document.pointerLockElement) document.exitPointerLock();
    const last = levelIdx >= LEVELS.length - 1;
    $('wtitle').innerHTML = last ? '&#127881; You finished every level!' : `&#127881; Level ${level.id} complete!`;
    $('wsub').textContent = last ? 'Amazing portal flying!' : `Next: Level ${LEVELS[levelIdx + 1].id} \u2013 ${LEVELS[levelIdx + 1].name}`;
    $('next').hidden = last;
    setTimeout(() => { $('win').hidden = false; }, 300);
  }
}

// ---------------------------------------------------------------- rendering
const _frustum = new THREE.Frustum(), _pv = new THREE.Matrix4(), _sphere = new THREE.Sphere();
function portalVisibleFrom(P, cam, projView) {
  const toCam = new V3().subVectors(cam.position, P.pos);
  if (toCam.dot(P.n) < -0.05) return false;
  _frustum.setFromProjectionMatrix(projView);
  _sphere.set(P.pos, HH * 1.3);
  return _frustum.intersectsSphere(_sphere);
}
const _plane = new THREE.Plane(), _v4 = new THREE.Vector4(), _qv = new THREE.Vector4();
function setOblique(cam, point, normal) {
  _plane.setFromNormalAndCoplanarPoint(normal, point).applyMatrix4(cam.matrixWorldInverse);
  _v4.set(_plane.normal.x, _plane.normal.y, _plane.normal.z, _plane.constant);
  const e = cam.projectionMatrix.elements;
  _qv.x = (Math.sign(_v4.x) + e[8]) / e[0];
  _qv.y = (Math.sign(_v4.y) + e[9]) / e[5];
  _qv.z = -1.0;
  _qv.w = (1.0 + e[10]) / e[14];
  _v4.multiplyScalar(2.0 / _v4.dot(_qv));
  e[2] = _v4.x; e[6] = _v4.y; e[10] = _v4.z + 1.0; e[14] = _v4.w;
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
}
const _M = new THREE.Matrix4(), _mw = new THREE.Matrix4(), _chain = [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()];
function renderPortalViews(camera) {
  for (const P of portals) { P.uni.uHas.value = 0; P.tube.visible = false; }
  if (!linked()) return;
  const levels = QUALITY[quality].levels;
  _pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  for (const P of portals) {
    if (!portalVisibleFrom(P, camera, _pv)) continue;
    const O = P.other;
    transfer(P, _M);
    _mw.copy(camera.matrixWorld);
    for (let k = 0; k < levels; k++) { _mw.premultiply(_M); _chain[k].copy(_mw); }
    O.mesh.visible = false;
    const clipPoint = O.pos.clone().addScaledVector(O.n, 0.001);
    for (let k = levels; k >= 1; k--) {
      vcam.matrix.copy(_chain[k - 1]); vcam.updateMatrixWorld(true);
      vcam.projectionMatrix.copy(camera.projectionMatrix);
      setOblique(vcam, clipPoint, O.n);
      const target = k === 1 ? rts[P.i] : rts[2 + (k % 2)];
      if (k === levels) P.uni.uHas.value = 0; else { P.uni.uHas.value = 1; P.uni.tView.value = rts[2 + ((k + 1) % 2)].texture; }
      renderer.setRenderTarget(target);
      renderer.render(scene, vcam); stats.renders++;
    }
    O.mesh.visible = true;
    P.uni.uHas.value = 1; P.uni.tView.value = rts[P.i].texture;
    // camera right up against this portal: draw the inside tube so the near plane never shows the wall
    const rel = new V3().subVectors(camera.position, P.pos), d = rel.dot(P.n);
    const x = rel.dot(P.right) / HW, y = rel.dot(P.up) / HH;
    if (d > -0.02 && d < 0.6 && x * x + y * y < 0.95) P.tube.visible = true;
  }
  renderer.setRenderTarget(null);
}
renderer.info.autoReset = false;

let last = performance.now(), fpsAcc = 0, fpsN = 0, time = 0;
function frame(now) {
  const rawDt = Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now;   // (rAF's first timestamp can be older than 'last': never run time backwards)
  const dt = window.__fixedDt || rawDt;
  time += dt;
  // physics substeps
  const n = Math.max(1, Math.ceil(dt / (1 / 120)));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    stepPlayer(h);
    camera.position.copy(player.pos); camera.position.y += EYE;
    _e.set(player.pitch, player.yaw, player.roll); camera.quaternion.setFromEuler(_e); camera.updateMatrixWorld();
    stepCube(h);
  }
  stats.maxSpeed = Math.max(stats.maxSpeed, player.vel.length());
  player.roll *= Math.exp(-dt * 5); if (Math.abs(player.roll) < 1e-3) player.roll = 0;
  if (player.levelT > 0) { player.levelT -= dt; const tgt = THREE.MathUtils.clamp(player.pitch, -0.45, 0.45); player.pitch += (tgt - player.pitch) * Math.min(1, dt * 3.5); }
  updateShots(dt); updateFx(dt); updateWorld(dt); updateFade(dt);
  // visuals
  camera.position.copy(player.pos); camera.position.y += EYE;
  _e.set(player.pitch, player.yaw, player.roll); camera.quaternion.setFromEuler(_e);
  camera.updateMatrixWorld();
  bodyMesh.position.copy(player.pos); bodyMesh.rotation.set(0, player.yaw, 0);
  cubeMesh.position.copy(cube.pos); cubeMesh.quaternion.copy(cube.quat);
  cubeClone.visible = false;
  if (linked()) for (const P of portals) {
    const rel = new V3().subVectors(cube.pos, P.pos), d = rel.dot(P.n);
    const x = rel.dot(P.right) / (HW + 0.5), y = rel.dot(P.up) / (HH + 0.5);
    if (d > -0.1 && d < 0.62 && x * x + y * y < 1) {
      cubeMesh.updateMatrix(); transfer(P, _tm); cubeClone.matrix.multiplyMatrices(_tm, cubeMesh.matrix); cubeClone.matrixWorldNeedsUpdate = true; cubeClone.visible = true;
    }
  }
  for (const P of portals) {
    P.uni.uTime.value = time;
    if (P.placed) { P.open = Math.min(1, P.open + dt * 6); P.uni.uOpen.value = 0.15 + 0.85 * (1 - Math.pow(1 - P.open, 3)); }
  }
  crossL.classList.toggle('on', portals[0].placed); crossR.classList.toggle('on', portals[1].placed);
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) toastEl.classList.remove('show'); }
  const viewCam = window.__spec ? specCam : camera;
  if (window.__spec) { specCam.position.fromArray(window.__spec.pos); specCam.lookAt(new V3().fromArray(window.__spec.look)); specCam.aspect = camera.aspect; specCam.updateProjectionMatrix(); specCam.updateMatrixWorld(); }
  renderer.info.reset();
  renderPortalViews(viewCam);
  renderer.render(scene, viewCam);
  if (DEBUG) { fpsAcc += rawDt; fpsN++; if (fpsAcc > 0.5) { fpsEl.textContent = `${Math.round(fpsN / fpsAcc)} fps · ${quality} · ${renderer.info.render.calls} draws`; fpsAcc = 0; fpsN = 0; } }
  requestAnimationFrame(frame);
}


// ---------------------------------------------------------------- test hooks
window.__P = {
  player, cube, portals, door, stats, boxes, LEVELS, fade,
  get level() { return level; }, get levelIdx() { return levelIdx; }, get cpIndex() { return cpIndex; }, get prog() { return prog; },
  input, loadLevel, playLevel, openMenu, respawn, get gooTex() { return gooTex; },
  get held() { return held; }, get won() { return won; }, get started() { return started; }, get quality() { return quality; },
  setView(x, y, z, yaw, pitch) { player.pos.set(x, y, z); player.vel.set(0, 0, 0); player.yaw = yaw; player.pitch = pitch; player.roll = 0; },
  fire(i) { fireShot(i); }, grab() { toggleGrab(); }, start, resetRoom,
  aimAt(x, y, z) { const e = new V3(player.pos.x, player.pos.y + EYE, player.pos.z); const d = new V3(x, y, z).sub(e).normalize(); player.yaw = Math.atan2(-d.x, -d.z); player.pitch = Math.asin(d.y); },
  linked,
};

scene.traverse(o => { o.frustumCulled = false; });
buildRTs();
{
  const q = parseInt(params.get('level'), 10);
  const want = q ? q : (prog.last || 1);
  loadLevel(Math.max(0, LEVELS.findIndex(L => L.id === want)));
  renderCards();
}
requestAnimationFrame(frame);
window.__P.ready = true;
