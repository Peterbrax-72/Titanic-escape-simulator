import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { person, animate, weld, act } from './people.js';
import { makeSky, makeSpray, makePour } from './sky.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { LEVELS } from './levels.js';
import { VOICES, LINES, WHO } from './voices.js';
import { makeFilm } from './film.js';
import { MISSIONS, CHOICES, fresh, clone, ending } from './story.js';
import { makeRain, buildIsland, rescueShip } from './island.js';
import { rnd, std, MAT, water, waterU, addRipple, makeFan, reseed } from './kit.js';

const $ = (id) => document.getElementById(id);
const RATES = { easy: 0.007, normal: 0.011, hard: 0.017 };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' }); }
catch (e) { $('menuNote').textContent = 'This computer or browser has 3D graphics (WebGL) turned off.'; throw e; }
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x07131a, 0.02);
const camera = new THREE.PerspectiveCamera(75, 1, 0.08, 900);
camera.rotation.order = 'YXZ';
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// soft studio reflections, so brass, steel and paint catch the light
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
for (const m of Object.values(MAT)) if (m.map) { m.bumpMap = m.map; m.bumpScale = 1.5; }
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
const renderPass = new RenderPass(scene, camera);
composer.addPass(renderPass);
const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.45, 0.5, 0.88);
composer.addPass(bloom);
composer.addPass(new OutputPass());
// cool shadows, warm highlights, a little more bite and darkened corners
composer.addPass(new ShaderPass({
  uniforms: { tDiffuse: { value: null } },
  vertexShader: `varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `uniform sampler2D tDiffuse; varying vec2 v;
    void main(){ vec3 c = texture2D(tDiffuse, v).rgb;
      float l = dot(c, vec3(.299,.587,.114));
      c *= mix(vec3(.95,1.,1.08), vec3(1.05,1.,.94), smoothstep(.15,.75,l));
      c = mix(vec3(l), c, 1.07);
      c = mix(c, c*c*(3.-2.*c), .22);
      c *= 1. - .34*smoothstep(.34,.82, length(v-.5));
      gl_FragColor = vec4(c, 1.); }`,
}));
const opts = { graphics: 'ultra', res: 'ultra', shadows: 'ultra', glow: false, bright: 115, fps: false, difficulty: 'hard',
  volume: 50, voices: 100, effects: 100, ambience: 100,
  mouse: 100, padOn: true, stick: 100, invert: false, rumble: true };
try { Object.assign(opts, JSON.parse(localStorage.getItem('titanic-options-2') || '{}')); } catch {}
// glow now starts off, also for settings saved by earlier versions; turning it on afterwards sticks
if (!opts.glowChosen) { opts.glow = false; opts.glowChosen = true; }
const PRESETS = { low: { res: 'low', shadows: 'off' }, medium: { res: 'medium', shadows: 'medium' }, high: { res: 'high', shadows: 'high' }, ultra: { res: 'ultra', shadows: 'ultra' } };
const SHARP = { low: 0.75, medium: 1, high: 1.5, ultra: 2 }, SHADOW = { off: 0, medium: 1024, high: 2048, ultra: 4096 };
function resize() {
  const w = innerWidth, h = innerHeight, pr = opts.res === 'low' || opts.res === 'medium' ? SHARP[opts.res] : Math.min(devicePixelRatio, SHARP[opts.res]);
  renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
  composer.setPixelRatio(pr); composer.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

const hemi = new THREE.HemisphereLight(0xbdd6e6, 0x4a3220, 1.1);
const moon = new THREE.DirectionalLight(0x9db8ff, 0);
moon.position.set(-20, 30, -30);
const lantern = new THREE.PointLight(0xffd9a0, 3, 12, 1.6);
const pool = Array.from({ length: 8 }, () => { const l = new THREE.PointLight(0xffc27a, 20, 20, 1.6); scene.add(l); return l; });
scene.add(hemi, moon, lantern, water, camera);
const sky = makeSky(), spray = makeSpray(); scene.add(sky.mesh, spray.points);
// one shadow-casting light that travels with the player
const sun = new THREE.DirectionalLight(0xffe2b8, 1.1);
sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03;
Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, near: 1, far: 60 });
scene.add(sun, sun.target);
const shade = (root) => root.traverse((o) => { if (o.isMesh && o.material.isMeshStandardMaterial) { o.castShadow = true; o.receiveShadow = true; } });

/* ---------- people and the four-wheeler ---------- */
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const cyl = (r1, r2, h, x, y, z, n = 18) => new THREE.CylinderGeometry(r1, r2, h, n).translate(x, y, z);
const part = (geo, mat, x, y, z, parent) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; };
// two-bone reach: bends a limb so its end lands on the target, with the elbow or knee toward the pole
const DOWN = new THREE.Vector3(0, -1, 0);
function reach(l, target, pole) {
  const dir = target.clone().sub(l.joint.position), len = clamp(dir.length(), 0.05, l.len * 2 - 0.002); dir.normalize();
  const cos = len / (2 * l.len), bend = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  const upper = dir.clone().multiplyScalar(cos).addScaledVector(bend, Math.sqrt(1 - cos * cos));
  const lower = dir.clone().multiplyScalar(len).addScaledVector(upper, -l.len).normalize();
  l.joint.quaternion.setFromUnitVectors(DOWN, upper);
  l.knee.quaternion.copy(l.joint.quaternion).invert().multiply(new THREE.Quaternion().setFromUnitVectors(DOWN, lower));
}
// seats the rider on the vehicle with hands on the grips and feet on the pegs
function ride(p, v) {
  const { at, grip, peg, lean } = v.seat, g = p.g;
  v.g.updateMatrixWorld(true);
  g.position.set(0, at[0], at[1]).applyMatrix4(v.body.matrixWorld);
  v.body.getWorldQuaternion(g.quaternion);
  p.torso.rotation.set(-lean, 0, 0);
  const back = p.torso.quaternion.clone().invert();
  for (const l of p.limbs) {
    const side = Math.sign(l.x);
    if (l.leg) {
      l.joint.position.x = side * 0.2;
      reach(l, new THREE.Vector3(side * peg[0], peg[1] - at[0], peg[2] - at[1]), new THREE.Vector3(side * 0.7, 0.4, -1));
    } else reach(l, new THREE.Vector3(side * grip[0], grip[1] - at[0], grip[2] - at[1]).sub(p.torso.position).applyQuaternion(back), new THREE.Vector3(side, -0.6, 0.3));
  }
}
const me = person('you'); scene.add(me.g);
me.g.rotation.order = 'YXZ';
const lifebelt = new THREE.Group(); me.torso.add(lifebelt); lifebelt.position.y = -0.82;
for (const z of [-0.2, 0.2]) part(new THREE.BoxGeometry(0.46, 0.38, 0.1), MAT.white, 0, 1.18, z, lifebelt);
me.g.traverse((o) => { if (o.isMesh) o.castShadow = true; });

function makeBoat() {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const hull = new THREE.Shape(); hull.moveTo(0, 3.4); hull.quadraticCurveTo(2.6, 0.5, 1.5, -2.8); hull.lineTo(-1.5, -2.8); hull.quadraticCurveTo(-2.6, 0.5, 0, 3.4);
  const planks = new THREE.ExtrudeGeometry(hull, { depth: 0.5, bevelEnabled: true, bevelSize: 0.15, bevelThickness: 0.15 }).rotateX(-Math.PI / 2);
  part(planks, MAT.white, 0, -0.1, 0, body);
  part(box(2.6, 0.08, 4.4, 0, 0, 0), MAT.wood, 0, 0.62, 0.2, body);
  for (const z of [-0.6, 0.8, 1.9]) part(box(3, 0.1, 0.3, 0, 0, 0), MAT.crate, 0, 0.9, z, body);
  for (const x of [-2.3, 2.3]) part(box(2.2, 0.06, 0.12, 0, 0, 0), MAT.crate, x, 0.95, 0.3, body);
  part(new THREE.SphereGeometry(0.16, 12, 10), MAT.lamp, 0, 1.3, -2.9, body);
  shade(g);
  return { g, body, wheels: [], steer: [] };
}
function makeQuad() {
  const g = new THREE.Group(), body = new THREE.Group(), wheels = [], steer = [];
  const red = std({ color: 0xa82a22, roughness: 0.22, metalness: 0.55 }), tyre = std({ color: 0x17171a, roughness: 0.95 });
  g.add(body);
  part(box(1.0, 0.28, 2.4, 0, 0, 0), red, 0, 0.62, 0.2, body);
  part(new THREE.CapsuleGeometry(0.34, 0.45, 6, 16).rotateX(Math.PI / 2).scale(1.25, 0.6, 1), red, 0, 0.9, -0.72, body);
  part(new THREE.CapsuleGeometry(0.2, 1.1, 4, 12).rotateX(Math.PI / 2).scale(1.4, 0.6, 1), MAT.dark, 0, 0.88, 0.6, body);
  part(cyl(0.035, 0.035, 0.55, 0, 0, 0, 8), MAT.brass, 0, 1.2, -0.62, body).rotation.x = 0.35;
  part(box(0.95, 0.06, 0.06, 0, 0, 0), MAT.dark, 0, 1.38, -0.46, body);
  for (const x of [-0.5, 0.5]) part(box(0.3, 0.05, 0.34, 0, 0, 0), MAT.plate, x, 0.45, -0.1, body);
  for (const x of [-0.24, 0.24]) { part(new THREE.SphereGeometry(0.1, 12, 10), MAT.lamp, x, 0.95, -1.14, body); part(box(0.14, 0.08, 0.05, 0, 0, 0), MAT.red, x, 0.7, 1.43, body); }
  for (const z of [-1.2, 1.5]) part(box(1.1, 0.07, 0.07, 0, 0, 0), MAT.rail, 0, 0.55, z, body);
  for (const x of [-0.72, 0.72]) for (const z of [-0.8, 1.15]) {
    const pivot = new THREE.Group(), w = new THREE.Group(); pivot.position.set(x, 0.42, z); pivot.add(w); g.add(pivot); wheels.push(w); if (z < 0) steer.push(pivot);
    part(new THREE.CylinderGeometry(0.38, 0.38, 0.3, 24).rotateZ(Math.PI / 2), tyre, 0, 0, 0, w);
    // tread blocks and spokes make the spin visible
    for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; part(box(0.34, 0.07, 0.1, 0, 0, 0), tyre, 0, Math.cos(a) * 0.39, Math.sin(a) * 0.39, w).rotation.x = a; }
    part(new THREE.TorusGeometry(0.24, 0.025, 8, 24).rotateY(Math.PI / 2), MAT.rail, Math.sign(x) * 0.16, 0, 0, w);
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; part(box(0.04, 0.24, 0.055, 0, 0, 0), MAT.rail, Math.sign(x) * 0.17, Math.cos(a) * 0.12, Math.sin(a) * 0.12, w).rotation.x = a; }
    part(new THREE.CylinderGeometry(0.07, 0.07, 0.38, 10).rotateZ(Math.PI / 2), MAT.brass, 0, 0, 0, w);
    for (const a of [-0.8, 0, 0.8]) part(box(0.4, 0.06, 0.42, 0, 0, 0), red, x, 0.42 + Math.cos(a) * 0.52, z + Math.sin(a) * 0.52, body).rotation.x = a;
  }
  shade(g);
  return { g, body, wheels, steer };
}

const gloss = (color) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.12 });
const chrome = std({ color: 0xd9dde0, metalness: 1, roughness: 0.18 }), rubber = std({ color: 0x111113, roughness: 0.9, metalness: 0 });
const glass = std({ color: 0xbfe0ee, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.2, depthWrite: false });
const bevel = (depth, r = 0.025) => ({ depth: depth - r * 2, bevelEnabled: true, bevelSize: r, bevelThickness: r, bevelSegments: 3, curveSegments: 20 });
// a flat outline drawn side-on (along the length, then up) and given thickness across the vehicle
function panel(draw, thick, mat, x, to) {
  const sh = new THREE.Shape(); draw(sh);
  return part(new THREE.ExtrudeGeometry(sh, bevel(thick)).translate(0, 0, -thick / 2 + 0.025).rotateY(-Math.PI / 2), mat, x, 0, 0, to);
}
// a mudguard: a curved strip hugging its wheel
function fender(z, y, r, width, mat, x, to) {
  panel((sh) => { sh.absarc(z, y, r + 0.07, 0.12, Math.PI - 0.12, false); sh.absarc(z, y, r, Math.PI - 0.12, 0.12, true); }, width, mat, x, to);
}
// rounded bonnet with a brass radiator, slats and filler cap at its nose
function bonnet(front, back, w, low, high, paint, to) {
  const curve = (sh, half, top) => { sh.moveTo(-half, low); sh.lineTo(-half, top - 0.22); sh.quadraticCurveTo(-half, top, 0, top); sh.quadraticCurveTo(half, top, half, top - 0.22); sh.lineTo(half, low); sh.closePath(); };
  const hood = new THREE.Shape(); curve(hood, w / 2, high);
  part(new THREE.ExtrudeGeometry(hood, bevel(back - front)), paint, 0, 0, front + 0.025, to);
  const rim = new THREE.Shape(); curve(rim, w / 2 + 0.035, high + 0.04);
  part(new THREE.ExtrudeGeometry(rim, bevel(0.09)), MAT.brass, 0, 0, front - 0.06, to);
  const core = new THREE.Shape(); curve(core, w / 2 - 0.07, high - 0.07);
  part(new THREE.ShapeGeometry(core).rotateY(Math.PI), MAT.dark, 0, 0, front - 0.066, to);
  for (let i = -4; i <= 4; i++) part(box(0.014, high - low - 0.2, 0.012, 0, 0, 0), chrome, i * (w - 0.2) / 9, (low + high) / 2 - 0.04, front - 0.072, to);
  part(new THREE.SphereGeometry(0.05, 12, 10), chrome, 0, high + 0.08, front - 0.02, to);
  for (let i = 0; i < 5; i++) for (const x of [-w / 2 - 0.004, w / 2 + 0.004]) part(box(0.008, 0.2, 0.035, 0, 0, 0), MAT.dark, x, low + 0.22, front + 0.2 + i * 0.09, to);
}
function headlamp(x, y, z, r, to) {
  part(new THREE.CylinderGeometry(r, r * 0.6, r * 1.6, 18).rotateX(-Math.PI / 2), chrome, x, y, z, to);
  part(new THREE.SphereGeometry(r * 0.86, 18, 10).scale(1, 1, 0.35), MAT.lamp, x, y, z - r * 0.8, to);
  part(new THREE.TorusGeometry(r, r * 0.12, 8, 20), chrome, x, y, z - r * 0.8, to);
  part(box(0.03, 0.22, 0.03, 0, 0, 0), MAT.dark, x, y - r - 0.08, z, to);
}
// a rubber tyre on a painted rim with slim spokes and a polished hub cap
function spokedWheel(g, x, z, r, steers, wheels, steer, paint) {
  const pivot = new THREE.Group(), w = new THREE.Group(), side = Math.sign(x); pivot.position.set(x, r, z); pivot.add(w); g.add(pivot); wheels.push(w); if (steers) steer.push(pivot);
  part(new THREE.TorusGeometry(r - 0.09, 0.09, 14, 36).rotateY(Math.PI / 2), rubber, 0, 0, 0, w);
  part(new THREE.TorusGeometry(r - 0.17, 0.028, 8, 36).rotateY(Math.PI / 2), paint, side * 0.02, 0, 0, w);
  for (let i = 0; i < 6; i++) part(new THREE.CylinderGeometry(0.018, 0.018, (r - 0.17) * 2, 8).rotateX(i * Math.PI / 6), paint, side * 0.02, 0, 0, w);
  part(new THREE.CylinderGeometry(0.11, 0.11, 0.18, 20).rotateZ(Math.PI / 2), paint, side * 0.02, 0, 0, w);
  part(new THREE.SphereGeometry(0.075, 16, 10).scale(0.6, 1, 1), chrome, side * 0.12, 0, 0, w);
  weld(w);
}
function steeringWheel(y, z, to) {
  const m = part(new THREE.TorusGeometry(0.22, 0.026, 10, 28), MAT.dark, 0, y, z, to); m.rotation.x = -0.75;
  for (let i = 0; i < 3; i++) { const sp = part(box(0.4, 0.02, 0.02, 0, 0, 0), chrome, 0, y, z, to); sp.rotation.set(-0.75, 0, i * Math.PI / 3, 'XYZ'); }
  part(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 8), MAT.dark, 0, y - 0.17, z - 0.16, to).rotation.x = 0.75;
}
function makeCar() {
  const g = new THREE.Group(), body = new THREE.Group(), wheels = [], steer = [];
  const paint = gloss(0x0f4a32), black = gloss(0x0c0c0e), leather = std({ color: 0x5a2416, roughness: 0.48 });
  g.add(body);
  part(box(1.36, 0.12, 2.8, 0, 0, 0), black, 0, 0.5, 0, body);
  // flowing coachwork: a low door line that sweeps up and over the rear seat
  for (const x of [-0.71, 0.71]) {
    panel((sh) => { sh.moveTo(-0.66, 0.54); sh.lineTo(1.3, 0.54); sh.quadraticCurveTo(1.52, 0.58, 1.5, 0.88); sh.quadraticCurveTo(1.48, 1.2, 1.12, 1.16); sh.bezierCurveTo(0.85, 1.12, 0.8, 0.9, 0.5, 0.9); sh.lineTo(-0.32, 0.9); sh.quadraticCurveTo(-0.6, 0.92, -0.66, 1.14); sh.closePath(); }, 0.09, paint, x, body);
    part(box(0.012, 0.022, 1.7, 0, 0, 0), MAT.brass, x + Math.sign(x) * 0.048, 0.76, 0.42, body);
    part(box(0.03, 0.03, 0.13, 0, 0, 0), chrome, x + Math.sign(x) * 0.055, 0.82, 0.2, body);
  }
  part(box(1.34, 0.56, 0.09, 0, 0, 0), paint, 0, 0.84, 1.45, body);
  part(box(1.36, 0.5, 0.07, 0, 0, 0), black, 0, 0.83, -0.66, body);
  for (const [z, high] of [[0.28, 1.0], [1.26, 1.2]]) {
    part(box(1.28, 0.14, 0.42, 0, 0, 0), leather, 0, 0.66, z - 0.04, body);
    for (let i = -3; i <= 3; i++) part(new THREE.CapsuleGeometry(0.085, high - 0.86, 4, 10).scale(1, 1, 0.6), leather, i * 0.175, (high + 0.66) / 2, z + 0.16, body);
  }
  bonnet(-1.52, -0.68, 0.86, 0.56, 1.2, paint, body);
  // windscreen in a brass frame
  part(box(1.34, 0.46, 0.012, 0, 0, 0), glass, 0, 1.48, -0.66, body);
  for (const x of [-0.7, 0.7]) part(new THREE.CylinderGeometry(0.022, 0.022, 0.66, 10), MAT.brass, x, 1.4, -0.66, body);
  for (const y of [1.25, 1.72]) part(new THREE.CylinderGeometry(0.018, 0.018, 1.4, 10).rotateZ(Math.PI / 2), MAT.brass, 0, y, -0.66, body);
  for (const x of [-0.55, 0.55]) headlamp(x, 0.98, -1.5, 0.12, body);
  for (const x of [-0.62, 0.62]) { part(box(0.1, 0.16, 0.08, 0, 0, 0), MAT.brass, x, 1.14, -0.72, body); part(box(0.07, 0.11, 0.09, 0, 0, 0), MAT.lamp, x, 1.14, -0.73, body); }
  for (const x of [-0.45, 0.45]) part(new THREE.SphereGeometry(0.05, 10, 8), MAT.red, x, 0.8, 1.52, body);
  // folded canvas hood behind the back seat
  part(new THREE.CapsuleGeometry(0.11, 1.15, 6, 14).rotateZ(Math.PI / 2), black, 0, 1.2, 1.55, body);
  // sweeping mudguards joined by running boards, and a spare wheel
  for (const x of [-0.84, 0.84]) {
    for (const z of [-1.1, 1.05]) fender(z, 0.42, 0.47, 0.27, black, x, body);
    part(box(0.27, 0.05, 1.12, 0, 0, 0), black, x, 0.43, -0.03, body);
    part(box(0.2, 0.012, 0.9, 0, 0, 0), chrome, x, 0.462, -0.03, body);
  }
  part(new THREE.TorusGeometry(0.3, 0.085, 12, 30), rubber, 0, 0.84, 1.64, body);
  part(new THREE.CylinderGeometry(0.09, 0.09, 0.14, 18).rotateX(Math.PI / 2), chrome, 0, 0.84, 1.64, body);
  steeringWheel(1.04, -0.42, body);
  for (const x of [-0.82, 0.82]) for (const z of [-1.1, 1.05]) spokedWheel(g, x, z, 0.42, z < 0, wheels, steer, paint);
  weld(body); shade(g);
  return { g, body, wheels, steer };
}
function makeBus() {
  const g = new THREE.Group(), body = new THREE.Group(), wheels = [], steer = [];
  const paint = gloss(0x8d1c17), cream = gloss(0xe9dbb4), black = gloss(0x0c0c0e), leather = std({ color: 0x4a2416, roughness: 0.48 });
  g.add(body);
  part(box(1.9, 0.16, 6, 0, 0, 0), black, 0, 0.62, 0.1, body);
  // side panels with arches cut over the rear wheels and a rounded tail
  for (const x of [-1.08, 1.08]) {
    panel((sh) => {
      sh.moveTo(-1.95, 0.6); sh.lineTo(0.7, 0.6); sh.absarc(1.3, 0.55, 0.6, Math.PI, 0.45, true); sh.absarc(2.35, 0.55, 0.6, Math.PI - 0.45, 0, true); sh.lineTo(3.0, 0.6);
      sh.quadraticCurveTo(3.18, 0.9, 3.06, 1.4); sh.lineTo(-1.55, 1.4); sh.quadraticCurveTo(-1.9, 1.38, -1.95, 1.0); sh.closePath();
    }, 0.1, paint, x, body);
    const out = x + Math.sign(x) * 0.055;
    part(box(0.02, 0.13, 4.6, 0, 0, 0), cream, out, 1.3, 0.7, body);
    for (const y of [1.2, 1.4]) part(box(0.022, 0.018, 4.6, 0, 0, 0), MAT.brass, out, y, 0.7, body);
    for (let i = 0; i < 6; i++) part(new THREE.CylinderGeometry(0.02, 0.02, 0.36, 8), chrome, x, 1.62, -1.4 + i * 0.88, body);
    part(new THREE.CylinderGeometry(0.028, 0.028, 4.5, 10).rotateX(Math.PI / 2), MAT.brass, x, 1.8, 0.8, body);
    for (const z of [1.3, 2.35]) fender(z, 0.5, 0.54, 0.34, black, x + Math.sign(x) * 0.1, body);
    fender(-2.1, 0.5, 0.56, 0.36, black, x + Math.sign(x) * 0.08, body);
    part(box(0.34, 0.06, 2.3, 0, 0, 0), black, x + Math.sign(x) * 0.08, 0.48, -0.38, body);
    part(box(0.26, 0.012, 2.1, 0, 0, 0), chrome, x + Math.sign(x) * 0.08, 0.517, -0.38, body);
  }
  part(box(2.1, 0.78, 0.1, 0, 0, 0), paint, 0, 1.0, 3.05, body);
  part(box(2.1, 0.12, 0.02, 0, 0, 0), cream, 0, 1.3, 3.11, body);
  part(box(2.1, 0.78, 0.1, 0, 0, 0), paint, 0, 1.03, -2.9, body);
  bonnet(-3.34, -2.93, 1.15, 0.66, 1.36, paint, body);
  for (let i = 0; i < 4; i++) for (const x of [-0.55, 0.55]) {
    const z = -0.8 + i * 1.05;
    part(box(0.78, 0.14, 0.44, 0, 0, 0), leather, x, 0.86, z, body);
    for (let k = -1.5; k <= 1.5; k++) part(new THREE.CapsuleGeometry(0.095, 0.34, 4, 10).scale(1, 1, 0.55), leather, x + k * 0.19, 1.15, z + 0.27, body);
  }
  part(box(1.0, 0.14, 0.44, 0, 0, 0), leather, 0, 0.98, -2.08, body);
  part(box(1.0, 0.56, 0.12, 0, 0, 0), leather, 0, 1.3, -1.84, body);
  // split windscreen
  part(box(2.02, 0.7, 0.012, 0, 0, 0), glass, 0, 1.9, -2.9, body);
  for (const x of [-1.05, 0, 1.05]) part(new THREE.CylinderGeometry(0.032, 0.032, 0.9, 10), MAT.brass, x, 1.86, -2.9, body);
  for (const y of [1.52, 2.28]) part(new THREE.CylinderGeometry(0.028, 0.028, 2.1, 10).rotateZ(Math.PI / 2), MAT.brass, 0, y, -2.9, body);
  for (const x of [-0.82, 0.82]) headlamp(x, 1.12, -3.12, 0.15, body);
  part(new THREE.CapsuleGeometry(0.06, 2.3, 4, 12).rotateZ(Math.PI / 2), chrome, 0, 0.62, -3.42, body);
  for (const x of [-0.85, 0.85]) part(new THREE.SphereGeometry(0.07, 10, 8), MAT.red, x, 0.85, 3.13, body);
  part(new THREE.CapsuleGeometry(0.16, 1.8, 6, 14).rotateZ(Math.PI / 2), black, 0, 1.52, 3.08, body);
  steeringWheel(1.34, -2.66, body);
  for (const x of [-1.18, 1.18]) for (const z of [-2.1, 1.3, 2.35]) spokedWheel(g, x, z, 0.5, z < -2, wheels, steer, cream);
  weld(body); shade(g);
  return { g, body, wheels, steer };
}
const sitter = (y, z) => ({ at: [y, z], grip: [0.2, y + 1.08, z - 0.55], peg: [0.2, y + 0.3, z - 0.55], lean: 0.12 });
const SPECS = {
  bike: { make: makeBike, name: 'Motorbike', top: 12, cap: 0, turn: 1, tilt: 0.09, wr: 0.42, cam: 5.5, reach: 3.2, slots: [], hull: [[0, 0.5], [0.7, 0.4], [-0.7, 0.4]], seat: { at: [0.16, 0.22], grip: [0.34, 1.3, -0.5], peg: [0.28, 0.48, -0.12], lean: 0.5 } },
  quad: { make: makeQuad, name: 'Four-wheeler', top: 10, cap: 2, turn: 1, tilt: 0.018, wr: 0.42, cam: 5.5, reach: 3.2, slots: [[0, 0.15, 0.55], [0, 0.15, 1.15]], hull: [[0, 0.8], [0.85, 0.65], [-0.95, 0.65]], seat: { at: [0.17, 0.3], grip: [0.42, 1.38, -0.46], peg: [0.48, 0.53, -0.1], lean: 0.45 } },
  car: { make: makeCar, name: 'Motor car', top: 11, cap: 3, turn: 0.85, tilt: 0.014, wr: 0.42, cam: 6.5, reach: 3.6, slots: [[0.38, 0.05, 0.15], [-0.35, 0.05, 1.1], [0.35, 0.05, 1.1]], hull: [[0, 0.95], [1.1, 0.8], [-1.1, 0.8]], seat: sitter(-0.04, 0.1) },
  bus: { make: makeBus, name: 'Bus', top: 8.5, cap: 8, turn: 0.62, tilt: 0.008, wr: 0.5, cam: 9.5, reach: 4.6, slots: [0, 1, 2, 3].flatMap((i) => [[-0.55, 0.25, -0.8 + i * 1.05], [0.55, 0.25, -0.8 + i * 1.05]]), hull: [[0, 1.2], [2.1, 1.15], [-2.1, 1.15]], seat: sitter(0.28, -2.15) },
  boat: { make: makeBoat, name: 'Lifeboat', top: 10, cap: 0, turn: 1, tilt: 0.018, wr: 0.42, cam: 10, reach: 3.2, slots: [], hull: [[0, 1.6], [2.2, 1], [-1.8, 1.4]] },
};
function addRide(kind, x, z, yaw) {
  const spec = SPECS[kind], r = { ...spec.make(), ...spec, kind, bike: kind === 'bike', boat: kind === 'boat', x, z, y: floorAt(x, z), yaw, v: 0, angle: 0, shake: 0, seats: [], solids: [] };
  world.add(r.g); rides.push(r); park(r);
  return r;
}
// a parked vehicle is in the way like anything else; the one you drive is not
function park(r) {
  if (r.boat) return;
  const fx = -Math.sin(r.yaw), fz = -Math.cos(r.yaw);
  r.hull.forEach(([k, size], i) => {
    const w = size * 1.6, o = r.solids[i] ||= (solids.push({ rail: true }), solids[solids.length - 1]);
    Object.assign(o, { x: r.x + fx * k - w / 2, z: r.z + fz * k - w / 2, w, d: w, y0: r.y, y1: r.y + 1.6, off: false });
  });
}
function mount(r) {
  quad = r; seats = r.seats; r.solids.forEach((o) => (o.off = true));
  P.driving = true; P.x = r.x; P.z = r.z; P.y = r.y; P.yaw = r.yaw; r.v = 0;
}
// the nearest part of a vehicle to where you stand
function nearest(r) {
  const fx = -Math.sin(r.yaw), fz = -Math.cos(r.yaw);
  return r.hull.map(([k]) => ({ x: r.x + fx * k, z: r.z + fz * k })).sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z))[0];
}

/* ---------- horn ---------- */
let hornAt = -9;
function honk() {
  if (!P.driving || G.t - hornAt < 0.5) return;
  hornAt = G.t;
  const low = quad.kind === 'bus' ? 0.55 : quad.kind === 'bike' ? 1.35 : 1;
  tone(440 * low, 0.6, 'square', 0.16, 436 * low); tone(349 * low, 0.6, 'square', 0.14, 346 * low);
  const fx = -Math.sin(quad.yaw), fz = -Math.cos(quad.yaw);
  let moved = 0;
  for (const p of [...crowd, ...npcs]) {
    const dx = p.x - quad.x, dz = p.z - quad.z, along = dx * fx + dz * fz, across = dx * -fz + dz * fx;
    if (p.down || Math.abs(p.y - quad.y) > 1 || along < -2 || along > 16 || Math.abs(across) > 5) continue;
    if (Math.hypot(dx, dz) < 7) moved++;
    p.aside = { x: -fz * (Math.sign(across) || 1), z: fx * (Math.sign(across) || 1), t: 1.3 };
  }
  for (const r of helpers) {
    const dx = r.x - quad.x, dz = r.z - quad.z, along = dx * fx + dz * fz;
    if (along > -2 && along < 14 && Math.abs(dx * -fz + dz * fx) < 4) r.yield = 1.3;
  }
  if (moved) speak('giveway', 4);
}
// step smartly out of the lane; try the other side if a wall is there
function giveWay(p, dt) {
  const a = p.aside; if (!a) return false;
  if ((a.t -= dt) <= 0 || p.down) { p.aside = null; return false; }
  const x = p.x + a.x * 4.5 * dt, z = p.z + a.z * 4.5 * dt;
  if (canStand(x, z, p.y, 0.3)) { p.x = x; p.z = z; p.y = floorAt(x, z); p.p.g.rotation.y = Math.atan2(-a.x, -a.z); return true; }
  // try the other side once; boxed in on both, carry on the way they were going
  if (a.turned) p.aside = null; else { a.turned = true; a.x = -a.x; a.z = -a.z; }
  return false;
}
function makeBike() {
  const g = new THREE.Group(), body = new THREE.Group(), wheels = [], steer = [];
  const paint = std({ color: 0x1f4f7a, roughness: 0.22, metalness: 0.6 }), tyre = std({ color: 0x17171a, roughness: 0.95 });
  g.add(body); // everything leans together
  part(new THREE.CapsuleGeometry(0.2, 0.5, 6, 16).rotateX(Math.PI / 2).scale(1.1, 0.85, 1), paint, 0, 0.88, -0.22, body);
  part(new THREE.CapsuleGeometry(0.13, 0.75, 4, 12).rotateX(Math.PI / 2).scale(1.4, 0.7, 1), MAT.dark, 0, 0.88, 0.45, body);
  part(box(0.3, 0.3, 0.55, 0, 0, 0), MAT.plate, 0, 0.55, 0, body);
  part(cyl(0.05, 0.05, 1.0, 0, 0, 0, 8), MAT.rail, 0.2, 0.42, 0.4, body).rotation.x = Math.PI / 2;
  part(box(0.8, 0.06, 0.06, 0, 0, 0), MAT.dark, 0, 1.3, -0.5, body);
  for (const x of [-0.27, 0.27]) part(box(0.2, 0.05, 0.14, 0, 0, 0), MAT.dark, x, 0.4, -0.12, body);
  part(new THREE.SphereGeometry(0.13, 14, 10), MAT.lamp, 0, 1.08, -0.82, body);
  part(box(0.14, 0.08, 0.05, 0, 0, 0), MAT.red, 0, 0.82, 1.02, body);
  for (const z of [-0.85, 0.8]) {
    const pivot = new THREE.Group(), w = new THREE.Group(); pivot.position.set(0, 0.42, z); pivot.add(w); body.add(pivot); wheels.push(w); if (z < 0) steer.push(pivot);
    part(new THREE.TorusGeometry(0.33, 0.09, 12, 28).rotateY(Math.PI / 2), tyre, 0, 0, 0, w);
    for (let i = 0; i < 6; i++) part(box(0.03, 0.56, 0.035, 0, 0, 0), MAT.rail, 0, 0, 0, w).rotation.x = i * Math.PI / 6;
    part(new THREE.CylinderGeometry(0.07, 0.07, 0.2, 10).rotateZ(Math.PI / 2), MAT.brass, 0, 0, 0, w);
    for (const x of [-0.12, 0.12]) part(box(0.04, 0.6, 0.05, 0, 0, 0), MAT.rail, x, z < 0 ? 0.7 : 0.62, z + (z < 0 ? 0.13 : -0.2), body).rotation.x = z < 0 ? 0.45 : -0.7;
  }
  shade(g);
  return { g, body, wheels, steer };
}

/* ---------- level building ---------- */
let bystanders = [], debris = [], lifts = [], npcs = [], escalators = [], L, level = 0, world, solids, ramps, lamps, items, doors, people, fans, quad, rides, ceiling, beacon, seats, trail;
const P = { x: 0, z: 0, y: 0, yaw: 0, pitch: 0, warmth: 100, breath: 100, stamina: 100, key: false, belt: false, driving: false };
const G = { state: 'menu', t: 0, water: -1, rate: RATES.normal, step: 0, saved: 0 };

// off the island the beach carries on down into the sea
const seabed = (out) => (out < 1.5 ? -0.2 * out : out < 5.5 ? -0.3 - (out - 1.5) * 0.2375 : Math.max(-2.6, -1.25 - (out - 5.5) * 0.25));
function floorAt(x, z) {
  if (L.island) { const out = Math.max(-x, x - L.w, -z, z - L.d); if (out > 0) return seabed(out); }
  for (const l of lifts) if (x >= l.x && x <= l.x + l.w && z >= l.z && z <= l.z + l.d) return l.y;
  for (const s of [...L.stairs, ...(L.escalators || [])]) if (x >= s.x && x <= s.x + s.w && z >= s.z && z <= s.z + s.d) return s.from + (s.to - s.from) * (s.z + s.d - z) / s.d;
  for (const p of L.platforms) if (x >= p.x && x <= p.x + p.w && z >= p.z && z <= p.z + p.d) return p.h;
  return 0;
}
// a solid only blocks someone whose feet are within its height range
function solid(x, z, y, R = 0.35) {
  const sea = L.island ? 13 : 0;
  if (x < R - sea || z < R - sea || x > L.w - R + sea || z > L.d - R + sea) return true;
  for (const s of solids) if (!s.off && x > s.x - R && x < s.x + s.w + R && z > s.z - R && z < s.z + s.d + R && y > s.y0 - 1 && y < s.y1 - 0.2) return true;
  return false;
}
const canStand = (x, z, fromY, R) => !solid(x, z, fromY, R) && Math.abs(floorAt(x, z) - fromY) <= 0.45;
// the floor, or the top of whatever low thing you have jumped onto
function support(x, z, y) {
  let top = floorAt(x, z);
  for (const s of solids) if (!s.off && !s.rail && x > s.x - 0.25 && x < s.x + s.w + 0.25 && z > s.z - 0.25 && z < s.z + s.d + 0.25 && s.y1 <= y + 0.25 && s.y1 > top) top = s.y1;
  return top;
}
// on foot: you may hop up or climb down from an object, but never over a balcony edge
// a high enough jump carries you over a guard rail
const vaulting = () => !P.ground && P.y - floorAt(P.x, P.z) > 0.7;
const offShip = (x, z) => !L.sea && !L.island && (x < 0.35 || z < 0.35 || x > L.w - 0.35 || z > L.d - 0.35);
const canWalk = (x, z) => (L.sky && offShip(x, z) && (vaulting() || offShip(P.x, P.z))) || !solid(x, z, P.y) && floorAt(x, z) <= P.y + 0.45 && (vaulting() || floorAt(x, z) >= floorAt(P.x, P.z) - 0.45)
  && !people.some((p) => p.state === 'waiting' && !p.down && Math.abs(p.y - P.y) < 1 && Math.hypot(p.x - x, p.z - z) < 0.55 && Math.hypot(p.x - x, p.z - z) < Math.hypot(p.x - P.x, p.z - P.z));
// the four-wheeler is long, so its nose, middle and tail are all tested
function carFits(x, z, yaw, y) {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  return Math.abs(floorAt(x, z) - y) <= 0.45 && quad.hull.every(([k, r]) => !solid(x + fx * k, z + fz * k, y, r));
}
function knockDown(p, dx, dz, speed) {
  p.down = act(p.p, 'back', 0.6); G.bumps++; rumble(0.7, 220);
  p.p.g.rotation.y = Math.atan2(dx, dz);
  p.slide = { x: dx * speed * 0.8, z: dz * speed * 0.8 };
  tone(110, 0.25, 'triangle', 0.4, 45); speak('ouch', 1, p.style); say('Careful! You knocked someone down. Slow down near people.', 3);
}
// returns true when something is solid enough to stop the car
function carHits() {
  const fx = -Math.sin(quad.yaw), fz = -Math.cos(quad.yaw), speed = Math.abs(quad.v), way = Math.sign(quad.v) || 1;
  const near = (x, z, r) => [0.95, 0, -0.85].some((k) => Math.hypot(x - quad.x - fx * k, z - quad.z - fz * k) < r);
  const ahead = (x, z) => ((x - quad.x) * fx + (z - quad.z) * fz) * way > 0;
  let stop = false;
  for (const p of [...people, ...npcs, ...crowd]) {
    if (p.state === 'aboard' || p.riding || Math.abs(p.y - quad.y) > 1 || !near(p.x, p.z, 1.05) || !ahead(p.x, p.z)) continue;
    if (!p.down && p.state !== 'gaveup' && speed > 3) { const dx = p.x - quad.x, dz = p.z - quad.z, d = Math.hypot(dx, dz) || 1; knockDown(p, dx / d, dz / d, speed); quad.v *= 0.55; }
    else if (p.state !== 'crowd') stop = true;
  }
  for (const o of debris) {
    const q = o.g.position;
    // same box test the car body uses, a little wider, so cargo is struck before it blocks
    const struck = quad.hull.some(([k, r]) => Math.abs(quad.x + fx * k - q.x) < r + 0.6 && Math.abs(quad.z + fz * k - q.z) < r + 0.6);
    if (speed < 0.05 || Math.abs(q.y - quad.y) > 1 || !struck || !ahead(q.x, q.z)) continue;
    const push = Math.max(speed, 1.5);
    o.vx = fx * way * push * 1.15 + (q.x - quad.x) * 1.2; o.vz = fz * way * push * 1.15 + (q.z - quad.z) * 1.2; o.vy = 1 + push * 0.35; o.spin = push * 1.4;
    o.s.off = true; quad.v *= 0.82; tone(130, 0.2, 'square', 0.18, 50);
  }
  return stop;
}
function moveNpcs(dt) {
  for (const n of npcs) {
    const g = n.p.g, gap = Math.hypot(P.x - n.x, P.z - n.z), same = Math.abs(P.y - n.y) < 1.2;
    n.hush = Math.max(0, n.hush - dt);
    let walking = false;
    if (!n.down) {
      // the ones helping themselves pace toward a way out, the encouraged head for it and stay there
      const goal = n.state === 'busy' ? (n.leg ? n.home : n.to) : n.state === 'roused' ? n.to : null;
      if (giveWay(n, dt)) walking = true;
      else if (goal) {
        const dx = goal[0] - n.x, dz = goal[1] - n.z, d = Math.hypot(dx, dz);
        const nx = n.x + dx / (d || 1) * 2.4 * dt, nz = n.z + dz / (d || 1) * 2.4 * dt;
        if (d > 0.5 && canStand(nx, nz, n.y, 0.3)) { n.x = nx; n.z = nz; g.rotation.y = Math.atan2(-dx, -dz); walking = true; }
        else if (n.state === 'busy') n.leg = 1 - n.leg;
        else if (!n.counted) { n.counted = true; G.saved++; say('They made it to safety on their own feet.'); }
        n.y = floorAt(n.x, n.z);
      }
      if (n.state === 'busy' && gap < 2 && same && !n.hush) { tell('busy', n.style); n.hush = 25; }
      if (n.state === 'gaveup' && gap < 2.2 && same && !n.hush) { tell('gaveup', n.style); n.hush = 25; }
      if (n.state === 'rude') {
        g.rotation.y = Math.atan2(n.x - P.x, n.z - P.z);
        if (gap < 2 && same && !n.hush && !P.driving) {
          tell(n.line || 'rude1'); n.hush = 8;
          const x = P.x + (P.x - n.x) / (gap || 1) * 0.6, z = P.z + (P.z - n.z) / (gap || 1) * 0.6;
          if (canWalk(x, z)) { P.x = x; P.z = z; }
        }
      }
    }
    const sitting = n.state === 'gaveup';
    g.position.set(n.x, Math.max(n.y, G.water - (sitting ? 0.7 : 1.3)), n.z);
    animate(n.p, dt, walking, sitting && 'floor');
  }
}
// is there a straight walk from a to b?
function clearLine(ax, az, bx, bz) {
  const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.3);
  let y = floorAt(ax, az);
  for (let i = 1; i <= n; i++) {
    const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n;
    if (!canStand(x, z, y, 0.25)) return false;
    y = floorAt(x, z);
  }
  return true;
}
// breadth-first route on a half-metre grid; companions can open cabin doors, so those do not count
function route(ax, az, bx, bz, R = 0.25) {
  const S = 0.6, shut = R < 0.5 ? doors.filter((d) => d.type === 'wood' && !d.open) : [], seen = new Map(), start = [Math.round(ax / S), Math.round(az / S)];
  shut.forEach((d) => (d.s.off = true));
  const queue = [start]; seen.set(start.join(), null);
  let end = null;
  for (let h = 0; h < queue.length && h < 7000 && !end; h++) {
    const c = queue[h], y = floorAt(c[0] * S, c[1] * S);
    if (Math.hypot(c[0] * S - bx, c[1] * S - bz) < 0.9) { end = c; break; }
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const n = [c[0] + dx, c[1] + dz], key = n.join();
      if (seen.has(key) || !canStand(n[0] * S, n[1] * S, y, R)) continue;
      seen.set(key, c); queue.push(n);
    }
  }
  shut.forEach((d) => (d.s.off = false));
  if (!end) return null;
  const path = [];
  for (let c = end; c; c = seen.get(c.join())) path.unshift([c[0] * S, c[1] * S]);
  return path.slice(1);
}
function summon(d) {
  const inside = (q) => d.type === 'wood' && d.axis === 'z' && Math.sign(q.x - d.cx) === Math.sign(d.cx - L.w / 2) && Math.abs(q.z - d.cz) < 4.5 && Math.abs((q.y || 0) - d.y) < 1;
  const out = people.filter((q) => q.follow && q.state === 'waiting' && inside(q));
  for (const q of out) { q.state = 'following'; q.think = 0; }
  for (const n of npcs.filter((q) => q.state === 'gaveup' && !q.down && inside(q))) { rouse(n, true); out.push(n); }
  if (!out.length) return;
  speak('coming', 3);
  say(out.length > 1 ? `${out.length} people are coming with you.` : `${PEOPLE_NAMES[out[0].id] || 'A passenger'} is coming with you.`, 2.5);
}
function walk(p, tx, tz, speed, dt) {
  const g = p.p.g;
  p.think = (p.think || 0) - dt;
  if (p.think <= 0) { p.think = 0.5 + rnd() * 0.3; p.path = clearLine(p.x, p.z, tx, tz) ? [[tx, tz]] : route(p.x, p.z, tx, tz); p.lost = p.path ? 0 : (p.lost || 0) + 1; }
  if (!p.path?.length) return false;
  const [x, z] = p.path[0], dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
  if (d < 0.3) { p.path.shift(); return true; }
  const m = Math.min(d, speed * dt);
  p.x += dx / d * m; p.z += dz / d * m; p.y = floorAt(p.x, p.z); g.rotation.y = Math.atan2(-dx, -dz);
  for (const door of doors) if (door.type === 'wood' && !door.open && Math.hypot(door.cx - p.x, door.cz - p.z) < 1.6) { door.open = true; door.s.off = true; door.dir = (door.axis === 'z' ? p.x < door.cx : p.z > door.cz) ? 1 : -1; tone(190, 0.4, 'sawtooth', 0.05, 75); summon(door); }
  return true;
}
const STRONG = ['man', 'woman', 'oldman'];
function rouse(n, quiet) {
  npcs.splice(npcs.indexOf(n), 1);
  if (n.state === 'gaveup') n.down = act(n.p, 'rise');
  people.push(Object.assign(n, { id: 'extra' + people.length, follow: true, state: 'following' }));
  if (!quiet) speak('roused', 0, n.style);
}
function comeHere(p) {
  // put them just behind you when they cannot find a way
  for (const a of [0, 0.8, -0.8, 1.6, -1.6, 3.14]) {
    const x = P.x + Math.sin(P.yaw + a) * 1.5, z = P.z + Math.cos(P.yaw + a) * 1.5;
    if (canStand(x, z, floorAt(P.x, P.z), 0.3)) { p.x = x; p.z = z; p.y = floorAt(x, z); p.path = null; p.lost = 0; return; }
  }
}
function whistle() {
  G.called = 9;
  for (const k of [0, 0.22]) setTimeout(() => tone(2100, 0.18, 'square', 0.12, 2600), k * 1000);
  speak('call');
  const mine = people.filter((p) => p.state === 'following');
  for (const p of mine) { p.task = null; p.think = 0; if (Math.hypot(p.x - P.x, p.z - P.z) > 16) comeHere(p); }
  if (mine.length) speak('coming'); else say('Nobody is with you yet.', 2);
}
function companions(dt) {
  G.called = Math.max(0, (G.called || 0) - dt);
  let place = 0;
  for (const p of people) {
    if (p.state !== 'following') continue;
    if (p.down) { p.p.g.position.set(p.x, Math.max(floorAt(p.x, p.z), G.water - 1.3), p.z); animate(p.p, dt, false); continue; }
    const g = p.p.g, gap = Math.hypot(P.x - p.x, P.z - p.z);
    if (P.driving && quad.bike && (p.riding || (gap < 3.5 && !people.some((q) => q.riding)))) {
      p.riding = true; p.task = null; p.x = quad.x + Math.sin(quad.yaw) * 0.75; p.z = quad.z + Math.cos(quad.yaw) * 0.75; p.y = quad.y;
      g.position.set(p.x, quad.y + 0.16, p.z); g.rotation.y = quad.yaw; animate(p.p, dt, false, true); continue;
    }
    if (p.riding) { p.riding = false; comeHere(p); }
    // grown-ups go and fetch others who are close by
    if (!p.task && !G.called && STRONG.includes(p.style)) {
      const free = [...people.filter((q) => q.follow && q.state === 'waiting'), ...npcs.filter((n) => n.state === 'gaveup')]
        .filter((q) => Math.hypot(q.x - P.x, q.z - P.z) < 26 && Math.abs(q.y - p.y) < 1 && !people.some((h) => h.task === q));
      free.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
      if (free[0]) { p.task = free[0]; p.think = 0; p.lost = 0; if (Math.hypot(p.x - P.x, p.z - P.z) < 4) speak('helper', 12); }
    }
    let walking = false;
    const t = p.task;
    if (t) {
      if (t.state === 'following' || p.lost > 2) p.task = null;
      else if (Math.hypot(t.x - p.x, t.z - p.z) < 1.4) {
        p.task = null;
        if (npcs.includes(t)) rouse(t); else { t.state = 'following'; speak(t.id); }
      } else walking = walk(p, t.x, t.z, 4.6, dt);
    } else {
      const want = 1.6 + place++ * 0.7;
      if (gap > want) walking = walk(p, P.x, P.z, gap > 6 ? 7.5 : 4.6, dt);
      // stranded by a jump, a lift or a ride: catch up
      if (p.lost > 3 || gap > 30) comeHere(p);
    }
    g.position.set(p.x, Math.max(floorAt(p.x, p.z), G.water - 1.3), p.z);
    animate(p.p, dt, walking);
  }
}
/* ---------- panic aboard ---------- */
let crowd = [], planks = [], sparks, joltIn = 20, jolt = 0, minute = 0, wail = 0, chatIn = 3;
const alarmLight = new THREE.PointLight(0xff2a14, 0, 28, 1.4); scene.add(alarmLight);
const SPARKS = 90;
function spot(near, far) {
  for (let i = 0; i < 40; i++) {
    const x = 1 + Math.random() * (L.w - 2), z = 1 + Math.random() * (L.d - 2), d = Math.hypot(x - P.x, z - P.z);
    if (d > near && d < far && !solid(x, z, floorAt(x, z), 0.4)) return [x, z];
  }
  return null;
}
function buildChaos() {
  crowd = []; planks = []; joltIn = 20; jolt = 0; wail = 0; sparks = null;
  if (L.sea || L.island) return;
  const styles = ['man', 'woman', 'man', 'woman', 'child', 'oldman', 'crew'];
  [P.x, P.z] = [L.start[0], L.start[1]];
  for (let i = 0; i < (L.sky ? 16 : 11); i++) {
    const at = spot(5, 80); if (!at) continue;
    const style = styles[i % styles.length], p = person(style), y = floorAt(...at);
    p.g.rotation.order = 'YXZ'; p.g.position.set(at[0], y, at[1]); shade(p.g); world.add(p.g);
    crowd.push({ p, style, x: at[0], z: at[1], y, to: at, down: 0, fall: 0, speed: 3 + Math.random() * 2, state: 'crowd' });
  }
  const g = new THREE.BufferGeometry(), a = new Float32Array(SPARKS * 3).fill(-99);
  g.setAttribute('position', new THREE.BufferAttribute(a, 3));
  sparks = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffb347, size: 0.09 }));
  sparks.frustumCulled = false; sparks.userData.v = new Float32Array(SPARKS * 3); world.add(sparks);
}
// a slow rising and falling wail, like a hand-cranked ship's siren
function siren() {
  wail = 6;
  if (!ac) return;
  const t = ac.currentTime, o = ac.createOscillator(), o2 = ac.createOscillator(), soft = ac.createBiquadFilter(), g = ac.createGain();
  o.type = 'sawtooth'; o2.type = 'triangle'; soft.type = 'lowpass'; soft.frequency.value = 1400;
  for (const [osc, k] of [[o, 1], [o2, 1.5]]) {
    osc.frequency.setValueAtTime(220 * k, t);
    for (let i = 0; i < 2; i++) { osc.frequency.linearRampToValueAtTime(620 * k, t + i * 3 + 1.6); osc.frequency.linearRampToValueAtTime(240 * k, t + i * 3 + 3); }
    osc.connect(soft); osc.start(t); osc.stop(t + 6);
  }
  g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.09, t + 0.8); g.gain.setValueAtTime(0.09, t + 4.6); g.gain.linearRampToValueAtTime(0.001, t + 6);
  soft.connect(g); g.connect(ambBus);
}
function lurch() {
  jolt = 1.4; if (quad && P.driving) quad.shake = 0.3; rumble(1, 900);
  tone(46, 1.4, 'sawtooth', 0.18, 20);
  for (const c of crowd) if (!c.down && Math.random() < 0.6) c.down = act(c.p, 'stagger');
  // timbers break loose and crash down around you
  for (let i = 0; i < 2; i++) {
    const at = spot(2.5, 12); if (!at) continue;
    let o = planks.length >= 20 ? planks.shift() : null;
    if (!o) { o = { m: part(box(1.2 + Math.random(), 0.09, 0.2, 0, 0, 0), MAT.wood, 0, 0, 0, world) }; o.m.castShadow = true; }
    o.floor = floorAt(...at); o.v = 0; o.spin = 2 + Math.random() * 4; o.done = false;
    o.m.position.set(at[0], Math.min(o.floor + 7, L.sky ? 20 : L.h - 0.3), at[1]); o.m.rotation.set(Math.random(), Math.random() * 3, Math.random());
    planks.push(o);
  }
  if (sparks) {
    const from = lamps.slice().sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z)).slice(0, 3);
    const a = sparks.geometry.attributes.position.array, v = sparks.userData.v;
    for (let i = 0; i < SPARKS && from.length; i++) {
      const l = from[i % from.length]; a.set([l.x, l.y, l.z], i * 3);
      v.set([(Math.random() - 0.5) * 5, Math.random() * 3, (Math.random() - 0.5) * 5], i * 3);
    }
  }
}
function chaos(dt) {
  if (L.sea || L.island) { alarmLight.intensity = 0; return; }
  if ((joltIn -= dt) < 0) { joltIn = 28 + Math.random() * 20; lurch(); }
  jolt = Math.max(0, jolt - dt);
  const now = Math.floor(G.t / 60);
  if (now > minute) siren();
  minute = now; wail = Math.max(0, wail - dt);
  alarmLight.position.set(P.x, P.y + 4.5, P.z - 3);
  alarmLight.intensity = wail > 0 ? Math.max(0, Math.sin(G.t * 3.9)) * (L.sky ? 6 : 14) : 0;
  // a passenger speaks only when you come right up to them on foot
  chatIn = Math.max(0, chatIn - dt);
  if (!chatIn && !P.driving && !talking) {
    const c = crowd.find((q) => !q.down && Math.abs(q.y - P.y) < 1 && Math.hypot(q.x - P.x, q.z - P.z) < 1.8);
    if (c) {
      const kind = c.style === 'child' ? [3] : c.style === 'woman' ? [1, 6, 8, 10] : c.style === 'crew' ? [4, 9] : [2, 5, 7];
      speak('panic_' + kind[Math.floor(Math.random() * kind.length)]); chatIn = 14;
      c.p.g.rotation.y = Math.atan2(c.x - P.x, c.z - P.z); c.pause = 2.5;
    }
  }
  const speed = P.driving && quad ? Math.abs(quad.v) : 0;
  for (const c of crowd) {
    const g = c.p.g, gap = Math.hypot(c.x - P.x, c.z - P.z), same = Math.abs(c.y - P.y) < 1.2;
    let walking = false;
    c.down = Math.max(0, c.down - dt);
    if (c.pause > 0) c.pause -= dt;
    else if (!c.down) {
      let dx = c.to[0] - c.x, dz = c.to[1] - c.z, pace = c.speed;
      // get out of the way of anything driving at them
      if (giveWay(c, dt)) walking = true;
      else {
      if (speed > 1 && same && gap < 4) { const side = Math.sign((c.x - P.x) * Math.cos(quad.yaw) - (c.z - P.z) * Math.sin(quad.yaw)) || 1; dx = Math.cos(quad.yaw) * side; dz = -Math.sin(quad.yaw) * side; pace = 5.5; }
      else if (!P.driving && same && gap < 1.5 && (P.x - c.x) * dx + (P.z - c.z) * dz > 0) {
        // you are in the way: go round you, on whichever side is nearer their path
        const ux = (c.x - P.x) / (gap || 1), uz = (c.z - P.z) / (gap || 1), side = -uz * dx + ux * dz < 0 ? -1 : 1, out = gap < 0.8 ? 1 : 0.25;
        dx = -uz * side + ux * out; dz = ux * side + uz * out;
      }
      const d = Math.hypot(dx, dz), x = c.x + dx / (d || 1) * pace * dt, z = c.z + dz / (d || 1) * pace * dt;
      if (d > 0.4 && canStand(x, z, c.y, 0.3)) { c.x = x; c.z = z; c.y = floorAt(x, z); g.rotation.y = Math.atan2(-dx, -dz); walking = true; }
      else c.to = spot(0, 80) || c.to;
      // getting nowhere: head somewhere else
      if (c.p.stall > 0.8) { c.to = spot(3, 80) || c.to; c.p.stall = 0.4; }
      // once in a long while somebody running trips, never several at once
      if (walking && pace > 3.5 && Math.random() < dt * 0.002 && !crowd.some((o) => o.down)) c.down = act(c.p, 'front', 0.5);
      }
    }
    g.position.set(c.x, Math.max(c.y, G.water - 1.3), c.z);
    animate(c.p, dt, walking);
  }
  for (const o of planks) {
    if (o.done) continue;
    o.v += 14 * dt; o.m.position.y -= o.v * dt; o.m.rotation.x += o.spin * dt; o.m.rotation.z += o.spin * 0.5 * dt;
    if (o.m.position.y <= o.floor + 0.06) { o.done = true; if (G.water > o.floor) { splash(o.m.position.x, o.m.position.z, 45, 1.5); splashSound(0.3, 0.6); } o.m.position.y = o.floor + 0.06; o.m.rotation.set(0, o.m.rotation.y, 0); tone(90, 0.2, 'triangle', 0.3, 40); }
  }
  if (sparks) {
    const a = sparks.geometry.attributes.position.array, v = sparks.userData.v;
    for (let i = 0; i < SPARKS * 3; i += 3) { v[i + 1] -= 9 * dt; a[i] += v[i] * dt; a[i + 1] += v[i + 1] * dt; a[i + 2] += v[i + 2] * dt; }
    sparks.geometry.attributes.position.needsUpdate = true;
  }
}
function bodies(dt) {
  const all = [...crowd, ...npcs, ...people.filter((p) => p.state === 'following' && !p.riding)];
  for (const p of all) {
    if (!p.slide) continue;
    const x = p.x + p.slide.x * dt, z = p.z + p.slide.z * dt;
    if (canStand(x, z, p.y, 0.3)) { p.x = x; p.z = z; p.y = floorAt(x, z); } else { p.slide.x *= -0.3; p.slide.z *= -0.3; }
    const drag = Math.max(0, 1 - dt * 5); p.slide.x *= drag; p.slide.z *= drag;
    p.p.g.position.x = p.x; p.p.g.position.z = p.z;
    if (Math.hypot(p.slide.x, p.slide.z) < 0.15) p.slide = null;
  }
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const a = all[i], b = all[j], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
    if (d >= 0.55 || Math.abs(a.y - b.y) > 0.8) continue;
    const ux = d ? dx / d : 1, uz = d ? dz / d : 0, k = (0.55 - d) / 2;
    for (const [q, way] of [[a, -1], [b, 1]]) {
      const x = q.x + ux * k * way, z = q.z + uz * k * way;
      if (canStand(x, z, q.y, 0.3)) { q.x = x; q.z = z; q.p.g.position.x = x; q.p.g.position.z = z; }
    }
  }
  // cargo bumps cargo and passes its speed on
  for (const a of debris) {
    if (!a.s.off) continue;
    for (const b of debris) {
      if (a === b) continue;
      const dx = b.g.position.x - a.g.position.x, dz = b.g.position.z - a.g.position.z, d = Math.hypot(dx, dz);
      if (d >= 0.85 || Math.abs(b.g.position.y - a.g.position.y) > 0.9) continue;
      const ux = d ? dx / d : 1, uz = d ? dz / d : 0, hit = ((a.vx || 0) - (b.vx || 0)) * ux + ((a.vz || 0) - (b.vz || 0)) * uz;
      if (hit <= 0) continue;
      if (!b.s.off) { b.s.off = true; b.vx = b.vz = b.vy = b.spin = 0; }
      a.vx -= ux * hit * 0.6; a.vz -= uz * hit * 0.6; b.vx += ux * hit * 0.6; b.vz += uz * hit * 0.6; b.spin += hit * 0.5;
    }
  }
}
let helpers = [], rescuers = [], swimmers = [];
function buildHelpers() {
  helpers = [];
  for (const [kind, x, z] of L.helpers || []) {
    const spec = SPECS[kind], r = { ...spec.make(), ...spec, kind, x, z, y: floorAt(x, z), yaw: 0, v: 0, solids: [], riders: [], path: null, rest: 1 };
    r.driver = person('crew'); shade(r.driver.g); r.g.rotation.order = 'YXZ'; world.add(r.g, r.driver.g); helpers.push(r); park(r); seatHelper(r, 0);
  }
}
function seatHelper(r, dt) {
  r.g.position.set(r.x, r.y, r.z); r.g.rotation.y = r.yaw;
  ride(r.driver, r);
  r.riders.forEach((c, i) => {
    const at = new THREE.Vector3(...r.slots[i]).applyMatrix4(r.g.matrixWorld);
    c.x = at.x; c.z = at.z; c.p.g.position.copy(at); c.p.g.rotation.set(0, r.yaw, 0); animate(c.p, dt, false, true);
  });
}
function helperCars(dt) {
  for (const r of helpers) {
    const fx = -Math.sin(r.yaw), fz = -Math.cos(r.yaw);
    const full = r.riders.length >= Math.min(2, r.cap);
    // drivers give way to you: they pull clear when you are on top of them or sound the horn
    const gap = Math.hypot(r.x - P.x, r.z - P.z);
    r.yield = Math.max(0, (r.yield || 0) - dt);
    if (gap < (P.driving ? (quad.kind === 'bus' ? 5.6 : 4) : 1.9) || r.yield) {
      r.solids.forEach((o) => (o.off = true));
      const away = Math.atan2(r.z - P.z, r.x - P.x);
      for (const turn of [0, 0.9, -0.9, 1.7, -1.7]) {
        const x = r.x + Math.cos(away + turn) * 3.5 * dt, z = r.z + Math.sin(away + turn) * 3.5 * dt;
        if (canStand(x, z, r.y, 0.7)) { r.x = x; r.z = z; r.y = floorAt(x, z); break; }
      }
      r.path = null; r.rest = 0.8; park(r); seatHelper(r, dt);
      const under = !P.driving && r.solids.some((o) => P.x > o.x - 0.36 && P.x < o.x + o.w + 0.36 && P.z > o.z - 0.36 && P.z < o.z + o.d + 0.36);
      r.solids.forEach((o) => (o.off = under));
      continue;
    }
    if (!r.path && (r.rest -= dt) <= 0) {
      r.rest = 2;
      r.solids.forEach((o) => (o.off = true));
      const free = full ? [] : crowd.filter((c) => !c.rode && !c.down && c.y < 0.5).sort((a, b) => Math.hypot(a.x - r.x, a.z - r.z) - Math.hypot(b.x - r.x, b.z - r.z));
      r.fare = full ? null : free[0];
      const bay = L.muster && [L.muster[0] + helpers.indexOf(r) * 2.6, L.muster[1]];
      const to = r.fare ? [r.fare.x, r.fare.z] : r.riders.length ? bay : null;
      if (to) r.path = route(r.x, r.z, ...to, 1.15);
      if (!r.path && r.fare) r.fare.rode = true;
      park(r);
    }
    let speed = 0;
    if (r.path?.length) {
      const [x, z] = r.path[0], dx = x - r.x, dz = z - r.z, d = Math.hypot(dx, dz);
      // wait for anyone in front, on foot or driving
      const inWay = (q) => { const a = (q.x - r.x) * fx + (q.z - r.z) * fz, b = Math.abs((q.x - r.x) * -fz + (q.z - r.z) * fx); return Math.abs((q.y || 0) - r.y) < 1 && a > 0 && a < 3.4 && b < 1.6; };
      // ask bystanders to step aside; stop for you and for the injured, and find another way if it takes too long
      for (const n of npcs) if (inWay(n) && !n.aside) n.aside = { x: -fz, z: fx, t: 0.7 };
      // never roll into you from any side, nor into another driver
      const close = Math.hypot(P.x - r.x, P.z - r.z) < (P.driving ? (quad.kind === 'bus' ? 5.5 : 3.4) : 2.4);
      const blocked = close || inWay(P) || people.some((q) => q.state === 'waiting' && inWay(q)) || helpers.some((o) => o !== r && inWay(o) && helpers.indexOf(o) < helpers.indexOf(r));
      r.held = blocked ? (r.held || 0) + dt : 0;
      if (r.held > 4) { r.path = null; r.rest = 1; r.held = 0; park(r); seatHelper(r, dt); continue; }
      const turn = Math.atan2(Math.sin(Math.atan2(-dx, -dz) - r.yaw), Math.cos(Math.atan2(-dx, -dz) - r.yaw));
      r.v += ((blocked ? 0 : Math.abs(turn) > 0.9 ? 1.5 : 4) - r.v) * Math.min(1, dt * 3);
      speed = r.v;
      r.yaw += clamp(turn, -3 * dt, 3 * dt);
      const step = Math.min(d, speed * dt);
      if (d > 0.01) { r.x += dx / d * step; r.z += dz / d * step; r.y = floorAt(r.x, r.z); }
      if (d < 0.4) r.path.shift();
      for (const c of crowd) if (!c.rode && !c.aside && Math.hypot(c.x - r.x, c.z - r.z) < 1.6) { c.aside = { x: -fz, z: fx, t: 0.5 }; }
      const c = r.fare;
      if (c && Math.hypot(c.x - r.x, c.z - r.z) < 14) c.pause = 0.5;
      if (c && !full && Math.hypot(c.x - r.x, c.z - r.z) < 2.6) { c.rode = true; r.riders.push(c); crowd.splice(crowd.indexOf(c), 1); r.path = null; r.rest = 1.5; }
      park(r);
    } else if (r.path) {
      r.path = null; r.rest = 2;
      if (r.riders.length && L.muster && Math.hypot(r.x - L.muster[0], r.z - L.muster[1]) < 6) {
        // passengers step down at the muster point and wait there
        r.riders.splice(0).forEach((c, i) => { c.x = L.muster[0] + (i - 0.5) * 0.9; c.z = L.muster[1] + 1.2 + Math.random(); c.y = floorAt(c.x, c.z); c.p.g.position.set(c.x, c.y, c.z); animate(c.p, 0, false); c.p.limbs.forEach((l) => { l.joint.rotation.set(0, 0, 0); l.knee.rotation.set(0, 0, 0); }); bystanders.push(c.p); });
      }
    }
    for (const w of r.wheels) w.rotation.x -= speed * dt / r.wr;
    seatHelper(r, dt);
    const pinned = !P.driving && r.solids.some((o) => P.x > o.x - 0.36 && P.x < o.x + o.w + 0.36 && P.z > o.z - 0.36 && P.z < o.z + o.d + 0.36);
    r.solids.forEach((o) => (o.off = pinned));
  }
}

/* boats pulling people out of the water */
const foam = new THREE.MeshBasicMaterial({ color: 0xcfe8ee, transparent: true, opacity: 0.28, depthWrite: false });
function rower() {
  const b = { ...makeBoat(), oars: [], crew: [], saved: [], v: 0, yaw: 0 };
  for (const side of [-1, 1]) {
    const oar = new THREE.Group(); oar.position.set(side * 1.5, 1.0, 0.3); b.body.add(oar);
    part(box(2.6, 0.07, 0.09, side * 1.2, 0, 0), MAT.crate, 0, 0, 0, oar); part(box(0.6, 0.04, 0.32, side * 2.6, 0, 0), MAT.crate, 0, 0, 0, oar);
    b.oars.push(oar);
    const p = person('crew'); p.g.position.set(side * 0.6, 0.3, 0.6); b.body.add(p.g); animate(p, 0, false, true); shade(p.g);
  }
  part(new THREE.CircleGeometry(1.4, 3).rotateX(-Math.PI / 2).scale(0.8, 1, 2.2), foam, 0, 0.12, 4.6, b.body);
  world.add(b.g);
  return b;
}
function place(o) {
  for (let i = 0; i < 30; i++) {
    if (L.sea) { o.x = 6 + Math.random() * (L.w - 12); o.z = 40 + Math.random() * (L.d - 60); }
    else { o.x = 5 + Math.random() * (L.w - 10); o.z = Math.random() < 0.5 ? -7 - Math.random() * 16 : L.d + 7 + Math.random() * 16; }
    if (!(L.bergs || []).some(([x, z, r]) => Math.hypot(o.x - x, o.z - z) < r + 3)) return;
  }
}
function buildRescue() {
  rescuers = []; swimmers = [];
  if (!L.sky || L.island) return;
  for (let i = 0; i < 4; i++) { const b = rower(); place(b); if (!L.sea) b.z = i % 2 ? -12 : L.d + 12; rescuers.push(b); }
  for (let i = 0; i < 16; i++) {
    const p = person(['man', 'woman', 'oldman', 'child'][i % 4]); world.add(p.g);
    const w = { p, x: 0, z: 0, phase: Math.random() * 7 }; place(w); swimmers.push(w);
  }
}
function seaRescue(dt) {
  for (const w of swimmers) {
    w.p.g.position.set(w.x, G.water - 1.22 + Math.sin(G.t * 2 + w.phase) * 0.09, w.z);
    w.p.g.rotation.y = w.phase;
    w.p.limbs.slice(0, 2).forEach((l, i) => l.joint.rotation.set(2.5 + Math.sin(G.t * 5 + w.phase + i * 2) * 0.6, 0, 0));
  }
  for (const b of rescuers) {
    b.x ??= 0;
    const full = b.saved.length >= 4;
    if (!full && !swimmers.includes(b.mark)) b.mark = swimmers.filter((w) => !rescuers.some((o) => o !== b && o.mark === w) && (L.sea || (w.z < 0) === (b.z < 0))).sort((a, c) => Math.hypot(a.x - b.x, a.z - b.z) - Math.hypot(c.x - b.x, c.z - b.z))[0];
    const to = full ? { x: L.sea ? L.w / 2 + (b.x < L.w / 2 ? -9 : 9) : L.w + 25, z: L.sea ? 14 : b.z } : b.mark;
    if (to) {
      let dx = to.x - b.x, dz = to.z - b.z;
      const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
      // give ice, other boats and you a wide berth
      const others = [...(L.bergs || []).map(([x, z, r]) => [x, z, r + 3.5]), ...rescuers.filter((o) => o !== b).map((o) => [o.x, o.z, 5]), ...(quad?.boat ? [[quad.x, quad.z, 6]] : [])];
      for (const [x, z, r] of others) { const ax = b.x - x, az = b.z - z, k = Math.hypot(ax, az); if (k < r) { dx += ax / (k || 1) * 1.6; dz += az / (k || 1) * 1.6; } }
      const want = Math.atan2(-dx, -dz), turn = Math.atan2(Math.sin(want - b.yaw), Math.cos(want - b.yaw));
      b.yaw += clamp(turn, -1.2 * dt, 1.2 * dt);
      const stroke = 0.65 + 0.35 * Math.max(0, Math.sin(G.t * 3));
      b.v += ((d < 2.6 ? 0.4 : 3.2 * stroke) - b.v) * Math.min(1, dt * 1.5);
      b.x -= Math.sin(b.yaw) * b.v * dt; b.z -= Math.cos(b.yaw) * b.v * dt;
      if (!full && b.mark && d < 3.6) {
        const p = person(['woman', 'man', 'child', 'oldman'][b.saved.length]); p.g.position.set(b.saved.length % 2 ? 0.55 : -0.55, 0.3, -1.3 + Math.floor(b.saved.length / 2) * 0.8); b.body.add(p.g); animate(p, 0, false, true); b.saved.push(p);
        place(b.mark); b.mark = null;
      }
      if (full && d < 5) { b.saved.splice(0).forEach((p) => b.body.remove(p.g)); }
    }
    b.g.position.set(b.x, G.water - 0.3, b.z); b.g.rotation.y = b.yaw;
    b.body.rotation.z = Math.sin(G.t * 1.3 + b.x) * 0.04; b.body.rotation.x = Math.sin(G.t * 1.7 + b.z) * 0.025;
    b.oars.forEach((o, i) => { const side = i ? 1 : -1; o.rotation.set(0, Math.sin(G.t * 3) * 0.5 * side, side * (Math.cos(G.t * 3) * 0.16 - 0.14)); });
  }
}
function moveDebris(dt) {
  for (const o of debris) {
    if (!o.s.off) continue;
    const q = o.g.position;
    o.vy -= 14 * dt;
    if (!solid(q.x + o.vx * dt, q.z, q.y, 0.4)) q.x += o.vx * dt; else o.vx *= -0.4;
    if (!solid(q.x, q.z + o.vz * dt, q.y, 0.4)) q.z += o.vz * dt; else o.vz *= -0.4;
    q.y += o.vy * dt; o.g.rotation.x += o.spin * dt; o.g.rotation.z += o.spin * 0.7 * dt;
    const floor = floorAt(q.x, q.z);
    if (q.y <= floor) {
      q.y = floor; o.vy = o.vy < -3 ? -o.vy * 0.3 : 0; o.vx *= 0.85; o.vz *= 0.85; o.spin *= 0.6;
      // only becomes solid again once it is clear of the car and the player
      if (Math.hypot(o.vx, o.vz) < 0.3 && !o.vy && Math.hypot(q.x - P.x, q.z - P.z) > (P.driving ? 2.6 : 1)) {
        o.g.rotation.x = o.g.rotation.z = 0; o.s.off = false; Object.assign(o.s, { x: q.x - 0.42, z: q.z - 0.42, y0: floor, y1: floor + o.high });
      }
    }
  }
}

// rocks, an island with a lit jetty, the sinking ship behind, and the people you saved
const SEA_ROCK = std({ color: 0x4c5358, roughness: 0.95, flatShading: true });
// jagged peaks: push every point of a fine sphere in or out by its own direction, so seams stay closed
function bergGeo(r, seed) {
  const geo = new THREE.IcosahedronGeometry(r, 3), at = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < at.count; i++) {
    v.fromBufferAttribute(at, i); const n = v.clone().normalize();
    const k = 1 + 0.22 * Math.sin(n.x * 5 + seed) * Math.sin(n.z * 4 - seed) + 0.14 * Math.sin((n.x + n.y * 2 - n.z) * 9 + seed) + 0.3 * Math.max(0, n.y) ** 3 * Math.abs(Math.sin(n.x * 7 + n.z * 6));
    at.setXYZ(i, v.x * k, v.y * k * (n.y > 0 ? 1.15 : 0.6), v.z * k);
  }
  geo.computeVertexNormals();
  return geo;
}
function buildSea() {
  const berg = (x, z, r) => {
    const geo = bergGeo(r, rnd() * 9);
    const m = part(geo, SEA_ROCK, x, r * 0.1, z, world); m.rotation.y = rnd() * 6;
    solids.push({ x: x - r * 0.75, z: z - r * 0.75, w: r * 1.5, d: r * 1.5, y0: 0, y1: 99 });
  };
  for (const [x, z, r] of L.bergs) berg(x, z, r);
  const sand = std({ color: 0xc9a86a, roughness: 1 }), leaf = std({ color: 0x2f6b3a }), mid = L.w / 2;
  part(new THREE.CylinderGeometry(20, 27, 3, 40), sand, mid, -0.6, -12, world);
  part(new THREE.ConeGeometry(14, 13, 24), leaf, mid - 6, 6, -18, world);
  for (const [x, z] of [[-14, -2], [-9, 2], [11, 1], [16, -6], [6, -12]]) {
    part(cyl(0.25, 0.4, 5, 0, 0, 0, 8), MAT.wood, mid + x, 3.2, z, world);
    part(new THREE.SphereGeometry(1.7, 10, 8).scale(1, 0.45, 1), leaf, mid + x, 5.9, z, world);
  }
  part(box(4, 0.3, 10, 0, 0, 0), MAT.wood, mid, 0.6, 8, world);
  for (const x of [-1.8, 1.8]) for (const z of [4, 12.5]) { part(cyl(0.1, 0.1, 3, 0, 0, 0, 8), MAT.dark, mid + x, 1.5, z, world); part(new THREE.SphereGeometry(0.25, 10, 8), MAT.lamp, mid + x, 3.1, z, world); lamps.push(new THREE.Vector3(mid + x, 3.1, z)); }
  // the Meridian lies right behind you, going down, with your boat still on its ropes
  const ship = new THREE.Group(); ship.position.set(mid, 0, 258); ship.rotation.z = -0.025; world.add(ship);
  const hull = (depth, deep, y, mat) => {
    const s = new THREE.Shape(); s.moveTo(-34, 0); s.quadraticCurveTo(-30, depth, -18, depth); s.lineTo(22, depth); s.quadraticCurveTo(34, depth * 0.8, 40, 0);
    s.quadraticCurveTo(34, -depth * 0.8, 22, -depth); s.lineTo(-18, -depth); s.quadraticCurveTo(-30, -depth, -34, 0);
    part(new THREE.ExtrudeGeometry(s, { depth: deep, bevelEnabled: false, curveSegments: 10 }).rotateX(-Math.PI / 2), mat, 0, y, 0, ship);
  };
  const port = new THREE.MeshBasicMaterial({ color: 0xd9a95c });
  hull(6, 3.6, -3, MAT.red); hull(6.05, 5.4, 0.6, MAT.dark); hull(6.1, 0.3, 6, MAT.white);
  part(box(46, 2.4, 8.4, 0, 0, 0), MAT.white, 0, 7.5, 0, ship); part(box(40, 0.3, 9, 0, 0, 0), MAT.dark, 0, 8.8, 0, ship);
  for (const x of [-15, -4, 7, 18]) { part(cyl(1.7, 1.9, 7, 0, 0, 0, 20), MAT.buff, x, 12.4, 0, ship); part(cyl(1.75, 1.75, 1.5, 0, 0, 0, 20), MAT.dark, x, 16.6, 0, ship); }
  for (let x = -26; x < 26; x += 1.6) for (const [y, z] of [[2.4, -6.14], [4.4, -6.14], [7.6, -4.24]]) if (Math.abs(x) < 22 || y < 7) part(box(0.32, 0.38, 0.08, 0, 0, 0), port, x, y, z, ship);
  solids.push({ x: mid - 33, z: 252, w: 70, d: 12, y0: -5, y1: 99 });
  // two falls run from the davits down to the boat
  const ropes = [-2.6, 2.4].map((dz) => {
    part(box(0.25, 0.25, 4.4, 0, 0, 0), MAT.dark, quad.x, 7.4, quad.z + dz + 2.2, world);
    return part(cyl(0.035, 0.035, 1, 0, 0, 0, 6), MAT.crate, quad.x, 4, quad.z + dz, world);
  });
  lowering = { t: 0, ropes };
  // the rescued ride with you, up to eight in your boat
  const styles = ['woman', 'child', 'oldman', 'man', 'woman', 'crew', 'child', 'man'];
  for (let i = 0; i < Math.min(8, G.saved); i++) {
    const p = person(styles[i]); p.g.position.set((i % 2 ? 0.7 : -0.7), 0.3, -1.4 + Math.floor(i / 2) * 0.95); quad.body.add(p.g); animate(p, 0, false, true); shade(p.g);
  }
  P.driving = true; P.x = quad.x; P.z = quad.z; P.yaw = quad.yaw; setView(1);
}
function signpost(text, x, y, z, width) {
  const c = document.createElement('canvas'); c.width = 768; c.height = 128;
  const g = c.getContext('2d'); g.fillStyle = '#0b1b24'; g.fillRect(0, 0, 768, 128); g.strokeStyle = '#e0b35c'; g.lineWidth = 8; g.strokeRect(8, 8, 752, 112);
  g.fillStyle = '#f4ead0'; g.textAlign = 'center'; g.textBaseline = 'middle';
  let size = 58; do { g.font = `600 ${size--}px Georgia, serif`; } while (g.measureText(text).width > 710);
  g.fillText(text, 384, 68);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(width, width / 6), new THREE.MeshBasicMaterial({ map })); m.position.set(x, y, z);
  return m;
}
function buildLevel(n) {
  level = n; L = LEVELS[n]; reseed();
  if (world) { scene.remove(world); world.traverse((o) => o.geometry?.dispose()); }
  world = new THREE.Group(); scene.add(world);
  bystanders = []; solids = []; lamps = []; items = []; doors = []; people = []; fans = []; quad = null; ceiling = null; seats = []; trail = [];
  P.key = false; P.driving = false; P.vy = P.vx = P.vz = 0; P.ground = true;
  const batch = new Map();
  const add = (mat, geo) => { (batch.get(mat) || batch.set(mat, []).get(mat)).push(geo); };
  const block = (x, z, w, d, y0 = 0, y1 = 99) => { const s = { x, z, w, d, y0, y1 }; solids.push(s); return s; };
  const wallMat = L.sky ? null : MAT[L.wall];
  const slab = (mat, x, y, z, w, h, d) => {
    // long surfaces are cut into panels so the painted textures keep their size
    for (let i = 0; i < Math.ceil(w / 3); i++) for (let k = 0; k < Math.ceil(d / 3); k++) {
      const sw = Math.min(3, w - i * 3), sd = Math.min(3, d - k * 3);
      add(mat, box(sw, h, sd, x + i * 3 + sw / 2, y, z + k * 3 + sd / 2));
    }
  };

  if (!L.sea && !L.island) slab(MAT[L.floor], 0, -0.15, 0, L.w, 0.3, L.d);
  if (!L.sky) {
    for (const [x, z, w, d] of [[0, -0.5, L.w, 0.5], [0, L.d, L.w, 0.5], [-0.5, 0, 0.5, L.d], [L.w, 0, 0.5, L.d]]) slab(wallMat, x, L.h / 2, z, w, L.h, d);
    ceiling = new THREE.Mesh(new THREE.PlaneGeometry(L.w, L.d).rotateX(Math.PI / 2), MAT.ceil);
    ceiling.position.set(L.w / 2, L.h, L.d / 2); world.add(ceiling);
    for (let x = 6; x < L.w; x += 8) add(MAT.dark, box(0.35, 0.3, L.d, x, L.h - 0.15, L.d / 2));
  } else if (!L.sea && !L.island) {
    for (const [x, z, w, d] of [[0, 0, L.w, 0.1], [0, L.d - 0.1, L.w, 0.1], [0, 0, 0.1, L.d], [L.w - 0.1, 0, 0.1, L.d]]) {
      for (const h of [0.55, 1.1]) add(MAT.rail, box(w, 0.08, d, x + w / 2, h, z + d / 2));
      for (let i = 0; i <= Math.max(w, d); i += 2) add(MAT.rail, box(0.1, 1.1, 0.1, x + Math.min(i, w), 0.55, z + Math.min(i, d)));
    }
  }
  for (const [x, z, w, d] of L.walls) { slab(wallMat, x, 1.7, z, w, 3.4, d); block(x, z, w, d, 0, 3.4); }

  lifts = []; escalators = [];
  for (const l of L.lifts || []) {
    const g = new THREE.Group(); g.position.set(l.x + l.w / 2, l.from, l.z + l.d / 2); world.add(g);
    part(box(l.w - 0.1, 0.16, l.d - 0.1, 0, 0, 0), MAT.plate, 0, 0.02, 0, g);
    for (const x of [-1, 1]) for (const z of [-1, 1]) part(box(0.12, 2.6, 0.12, 0, 0, 0), MAT.brass, x * (l.w / 2 - 0.12), 1.3, z * (l.d / 2 - 0.12), g);
    part(box(l.w, 0.12, l.d, 0, 0, 0), MAT.brass, 0, 2.66, 0, g);
    part(new THREE.SphereGeometry(0.14, 10, 8), MAT.go, 0, 2.5, 0, g);
    for (const x of [l.x, l.x + l.w]) add(MAT.dark, box(0.1, l.to + 3, 0.1, x, (l.to + 3) / 2, l.z + l.d / 2));
    lifts.push({ ...l, g, y: l.from, goal: l.from });
  }
  for (const s of L.escalators || []) {
    const len = Math.hypot(s.d, s.to - s.from), tilt = Math.atan2(s.to - s.from, s.d), steps = [];
    for (let i = 0; i < Math.ceil(len / 0.45); i++) { const m = part(box(s.w - 0.3, 0.14, 0.4, 0, 0, 0), i % 2 ? MAT.plate : MAT.rail, s.x + s.w / 2, 0, 0, world); steps.push(m); }
    for (const x of [s.x + 0.1, s.x + s.w - 0.1]) {
      add(MAT.dark, box(0.18, 0.5, len, 0, 0, 0).rotateX(tilt).translate(x, (s.from + s.to) / 2 + 0.3, s.z + s.d / 2));
      block(x - 0.09, s.z, 0.18, s.d, s.from, s.to + 0.85).rail = true;
      add(MAT.go, box(0.2, 0.08, len, 0, 0, 0).rotateX(tilt).translate(x, (s.from + s.to) / 2 + 0.62, s.z + s.d / 2));
    }
    escalators.push({ ...s, steps, count: steps.length });
  }
  for (const s of L.stairs) {
    const count = Math.ceil((s.to - s.from) / 0.2), run = s.d / count;
    for (let i = 0; i < count; i++) {
      const top = s.from + (i + 1) * (s.to - s.from) / count, z = s.z + s.d - (i + 1) * run;
      add(MAT.wood, box(s.w, 0.25, run + 0.05, s.x + s.w / 2, top - 0.12, z + run / 2));
      add(MAT.brass, box(s.w, 0.04, 0.07, s.x + s.w / 2, top + 0.01, z + run));
    }
    const len = Math.hypot(s.d, s.to - s.from), tilt = Math.atan2(s.to - s.from, s.d);
    for (const x of [s.x + 0.08, s.x + s.w - 0.08]) {
      block(x - 0.08, s.z, 0.16, s.d, s.from, s.to + 0.85).rail = true;
      add(MAT.brass, box(0.12, 0.12, len, 0, 0, 0).rotateX(tilt).translate(x, (s.from + s.to) / 2 + 1, s.z + s.d / 2));
      for (let i = 0; i <= 6; i++) add(MAT.dark, box(0.08, 1, 0.08, x, s.from + (s.to - s.from) * i / 6 + 0.5, s.z + s.d - s.d * i / 6));
    }
    if (s.link) {
      const mid = s.x + s.w / 2;
      for (const x of [s.x, s.x + s.w]) add(MAT.wood, box(0.22, 2.5, 0.22, x, s.to + 1.25, s.z + 0.1));
      add(MAT.wood, box(s.w + 0.22, 0.22, 0.22, mid, s.to + 2.5, s.z + 0.1));
      add(MAT.dark, box(s.w, 2.4, 0.08, mid, s.to + 1.2, s.z + 0.02));
      block(s.x, s.z - 0.3, s.w, 0.35, s.to, s.to + 3);
      world.add(signpost(s.link === 'up' ? `▲ ${LEVELS[n + 1].name}` : `▼ Back to ${LEVELS[n - 1].name}`, mid, s.to + 2.1, s.z + 0.16, Math.min(s.w, 3.4)));
    }
  }
  for (const p of L.platforms) {
    slab(MAT[L.floor], p.x, p.h - 0.15, p.z, p.w, 0.3, p.d);
    for (const x of [p.x + 0.2, p.x + p.w - 0.2]) for (const z of [p.z + 0.2, p.z + p.d - 0.2]) add(MAT.brass, cyl(0.14, 0.18, p.h, x, p.h / 2, z, 10));
    // a handrail on every edge that drops away
    for (const [ax, az, dx, dz, len, ox, oz] of [[p.x, p.z, 1, 0, p.w, 0, -0.3], [p.x, p.z + p.d, 1, 0, p.w, 0, 0.3], [p.x, p.z, 0, 1, p.d, -0.3, 0], [p.x + p.w, p.z, 0, 1, p.d, 0.3, 0]]) {
      for (let i = 0; i < len; i += 1) {
        const x = ax + dx * (i + 0.5), z = az + dz * (i + 0.5);
        if ((L.lifts || []).some((l) => x + ox >= l.x && x + ox <= l.x + l.w && z + oz >= l.z && z + oz <= l.z + l.d) || x + ox <= 0 || z + oz <= 0 || x + ox >= L.w || z + oz >= L.d || Math.abs(floorAt(x + ox, z + oz) - p.h) <= 0.6) continue;
        block(x - (dx ? 0.5 : 0.06), z - (dz ? 0.5 : 0.06), dx ? 1 : 0.12, dz ? 1 : 0.12, p.h, p.h + 0.85).rail = true;
        add(MAT.brass, box(dx ? 1 : 0.09, 0.09, dz ? 1 : 0.09, x, p.h + 1.05, z));
        add(MAT.dark, box(0.07, 1.05, 0.07, x, p.h + 0.52, z));
      }
    }
  }

  for (const [x, z] of L.crates) {
    const y = floorAt(x, z);
    add(MAT.crate, box(2, 1.4, 2, x, y + 0.7, z)); if (rnd() < 0.6) add(MAT.crate, box(1.2, 1, 1.2, x + 0.2, y + 1.9, z - 0.1));
    block(x - 1, z - 1, 2, 2, y, y + 2.4);
  }
  for (const [x, z] of L.tables) {
    const y = floorAt(x, z);
    add(MAT.cloth, cyl(0.9, 1, 0.12, x, y + 0.9, z)); add(MAT.dark, cyl(0.1, 0.3, 0.85, x, y + 0.45, z));
    add(MAT.lamp, new THREE.SphereGeometry(0.07, 8, 6).translate(x, y + 1.15, z));
    block(x - 0.6, z - 0.6, 1.2, 1.2, y, y + 1.2);
  }
  for (const [x, z] of L.funnels || []) {
    add(MAT.buff, cyl(2.2, 2.3, 10, x, 5, z, 32)); add(MAT.dark, cyl(2.23, 2.2, 2.6, x, 11.3, z, 32));
    block(x - 1.8, z - 1.8, 3.6, 3.6);
  }
  for (const [x, z] of L.lamps) {
    const base = floorAt(x, z), y = base + (L.sky ? 2.6 : 3.6);
    if (L.sky) { add(MAT.dark, cyl(0.07, 0.1, 2.6, x, 1.3, z)); block(x - 0.1, z - 0.1, 0.2, 0.2); }
    else add(MAT.dark, cyl(0.02, 0.02, L.h - y, x, (L.h + y) / 2, z, 6));
    add(MAT.lamp, new THREE.SphereGeometry(0.2, 12, 8).translate(x, y, z)); lamps.push(new THREE.Vector3(x, y, z));
  }
  for (const [x, z] of L.fans) {
    const onWall = z < 1 || z > L.d - 1, f = makeFan(onWall ? 0.8 : 1.1, 4, onWall);
    f.root.position.set(x, onWall ? 3 : floorAt(x, z) + 4.3, z); if (z > L.d - 1) f.root.rotation.y = Math.PI;
    if (!onWall) add(MAT.dark, cyl(0.02, 0.02, L.h - f.root.position.y, x, (L.h + f.root.position.y) / 2, z, 6));
    world.add(f.root); fans.push(f);
  }

  debris = [];
  for (const [x, z, kind] of L.loose) {
    const g = new THREE.Group(), y = floorAt(x, z); g.position.set(x, y, z); world.add(g);
    if (kind === 'case') { part(box(0.95, 0.55, 0.6, 0, 0, 0), std({ color: 0x6a3f24, roughness: 0.6 }), 0, 0.28, 0, g); for (const dx of [-0.3, 0.3]) part(box(0.07, 0.57, 0.62, 0, 0, 0), MAT.brass, dx, 0.28, 0, g); }
    else if (kind === 'barrel') { part(cyl(0.34, 0.34, 0.8, 0, 0, 0, 18), MAT.crate, 0, 0.4, 0, g); for (const h of [0.14, 0.66]) part(cyl(0.355, 0.355, 0.06, 0, 0, 0, 18), MAT.dark, 0, h, 0, g); }
    else part(box(0.75, 0.75, 0.75, 0, 0, 0), MAT.crate, 0, 0.38, 0, g);
    const high = kind === 'case' ? 0.55 : 0.78;
    debris.push({ g, high, vx: 0, vy: 0, vz: 0, spin: 0, s: block(x - 0.42, z - 0.42, 0.84, 0.84, y, y + high) });
  }
  for (const d of L.doors) {
    const y = d.y || 0, g = new THREE.Group(), leaf = new THREE.Group();
    const along = d.axis === 'z';
    g.position.set(d.x, y, d.z); g.rotation.y = along ? -Math.PI / 2 : 0; g.add(leaf); world.add(g);
    if (d.type === 'wood') { part(box(d.w, 3.2, 0.14, d.w / 2, 1.6, 0), MAT.wood, 0, 0, 0, leaf); for (const s of [-0.12, 0.12]) part(new THREE.SphereGeometry(0.09, 10, 8), MAT.brass, d.w - 0.35, 1.3, s, leaf); }
    else { for (let i = 0; i <= d.w / 0.25; i++) part(cyl(0.04, 0.04, 3.2, i * 0.25, 1.6, 0, 6), MAT.brass, 0, 0, 0, leaf); for (const h of [0.3, 1.6, 3]) part(box(d.w, 0.1, 0.12, d.w / 2, h, 0), MAT.brass, 0, 0, 0, leaf); }
    doors.push({ ...d, y, leaf, open: false, lift: 0, cx: along ? d.x : d.x + d.w / 2, cz: along ? d.z + d.w / 2 : d.z, s: along ? block(d.x - 0.3, d.z, 0.6, d.w, y, y + 3.4) : block(d.x, d.z - 0.3, d.w, 0.6, y, y + 3.4) });
  }
  for (const it of L.items) {
    const y = floorAt(it.x, it.z), g = new THREE.Group(); g.position.set(it.x, y, it.z); world.add(g);
    if (it.type === 'key') { part(new THREE.TorusGeometry(0.18, 0.05, 8, 20), MAT.go, 0, 1.35, 0, g); part(box(0.08, 0.45, 0.06, 0, 0, 0), MAT.go, 0, 0.95, 0, g); part(box(0.2, 0.08, 0.06, 0, 0, 0), MAT.go, 0.1, 0.8, 0, g); }
    if (it.type === 'belt') part(new THREE.TorusGeometry(0.35, 0.13, 10, 24), MAT.white, 0, 1.1, 0, g);
    if (it.type === 'blanket') for (let i = 0; i < 3; i++) part(box(0.8, 0.15, 0.55, 0, 0, 0), i % 2 ? MAT.cloth : MAT.red, 0, 0.9 + i * 0.16, 0, g);
    let arm; if (it.type === 'lever') { part(box(0.6, 1, 0.5, 0, 0.5, 0), MAT.plate, 0, 0, 0, g); arm = part(box(0.12, 0.9, 0.12, 0, 0.45, 0), MAT.red, 0, 1, 0, g); arm.rotation.z = 0.7; }
    items.push({ ...it, y, g, arm, used: false });
  }
  for (const s of L.people) {
    const p = person(s.style), y = floorAt(s.x, s.z); p.g.position.set(s.x, y, s.z); world.add(p.g);
    shade(p.g); p.g.rotation.order = 'YXZ'; people.push({ ...s, p, y, state: 'waiting', down: 0, fall: 0 });
  }
  npcs = [];
  for (const n of L.npcs || []) {
    const p = person(n.style), y = floorAt(n.x, n.z); p.g.position.set(n.x, y, n.z); p.g.rotation.order = 'YXZ'; shade(p.g); world.add(p.g);
    npcs.push({ ...n, p, y, state: n.kind, down: 0, fall: 0, leg: 0, hush: 0, home: [n.x, n.z] });
  }
  rides = [];
  if (L.boatStart) addRide('boat', ...L.boatStart);
  if (L.quad) addRide('quad', ...L.quad);
  if (L.bike) addRide('bike', ...L.bike);
  for (const r of L.rides || []) addRide(...r);
  for (const r of rides) { quad = r; placeQuad(); }
  quad = rides[0] || null; if (quad) seats = quad.seats;
  lowering = null;
  if (L.sea) buildSea();
  isle = L.island ? buildIsland(L, world, block) : null;
  buildExtras();
  if (L.boat) {
    const [x, z] = L.boat, s = new THREE.Shape(); s.moveTo(-4, 0); s.quadraticCurveTo(0, 2.4, 4, 0); s.quadraticCurveTo(0, -2.4, -4, 0);
    add(MAT.white, new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: true, bevelSize: 0.25, bevelThickness: 0.25 }).rotateX(-Math.PI / 2).translate(x, 0.45, z));
    for (const dx of [-3.6, 3.6]) { add(MAT.dark, box(0.18, 4, 0.18, x + dx, 2, z - 1.6)); add(MAT.dark, box(0.18, 0.18, 1.8, x + dx, 4, z - 0.8)); }
    block(x - 4, z - 1.3, 8, 2.6);
  }
  if (L.sky) {
    const afloat = !L.sea && !L.island;
    if (afloat) add(MAT.dark, box(L.w, 14, L.d - 0.4, L.w / 2, -7.3, L.d / 2));
    for (let x = 3; afloat && x < L.w - 3; x += 1.8) for (const y of [-2, -5]) if (rnd() < 0.6) add(MAT.lamp, box(0.35, 0.35, 0.05, x, y, L.d - 0.2));
  }
  for (const [mat, list] of batch) {
    world.add(new THREE.Mesh(mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g))), mat)); list.forEach((g) => g.dispose());
  }
  shade(world);
  if (ceiling) ceiling.castShadow = false;
  for (const m of world.children) if (m.material === wallMat) m.castShadow = false;
  beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 14, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0x35ffa0, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  world.add(beacon);

  [P.x, P.z, P.yaw] = L.start; P.y = floorAt(P.x, P.z); P.pitch = 0;
  ambience();
  buildChaos();
  buildHelpers(); buildRescue();
  G.step = 0; G.called = 0; G.water = L.sea ? -0.05 : L.island ? -0.55 : -1; showGoal();
}
function ambience() {
  if (L.island) {
    // the storm has blown itself out and the sun is coming up
    scene.environmentIntensity = 0.3; sun.intensity = 1.7; sun.color.set(0xffd9b0);
    scene.background = new THREE.Color(0x8fb4c8); scene.fog.color.set(0xb59a86); scene.fog.density = 0.006;
    hemi.intensity = 1.3; moon.intensity = 0; waterU.deck.value = 1; waterU.dawn.value = waterU.shore.value = 1;
    sky.mesh.visible = true; sky.u.dawn.value = 1; sun.color.set(0xffc890); sun.intensity = 1.45; hemi.intensity = 1.05; $('deckName').textContent = L.name; return;
  }
  scene.environmentIntensity = L.sky ? 0.12 : 0.28; sun.intensity = L.sky ? 0.5 : 1.1; sun.color.set(L.sky ? 0xaac4ff : 0xffe2b8);
  scene.background = new THREE.Color(L.sky ? 0x02060f : 0x0a1217);
  scene.fog.color.copy(scene.background); scene.fog.density = L.sky ? 0.009 : 0.012;
  hemi.intensity = L.sky ? 0.6 : 0.75; moon.intensity = L.sky ? 1.3 : 0; waterU.deck.value = L.sky ? 1 : 0;
  waterU.dawn.value = waterU.shore.value = 0; sky.mesh.visible = !!L.sky; sky.u.dawn.value = 0;
  $('deckName').textContent = L.name;
}

/* ---------- the voyage: missions, supplies and decisions ---------- */
let story = fresh(), savedStory = fresh(), extras = [], isle = null;
const PEOPLE_DONE = (id) => story.done.includes(id);
function mission(id) {
  if (!id || PEOPLE_DONE(id)) return;
  story.done.push(id); tone(660, 0.5, 'sine', 0.22, 1320);
  say(`Mission complete: ${MISSIONS.find((m) => m.id === id).text}`, 5);
}
const LABELS = { supply: 'Supplies', wood: 'Firewood', water: 'Fresh water', battery: 'Battery', manifest: 'Manifest', winch: 'Lifeboat winch', camp: 'Camp', radio: 'Transmitter' };
function buildExtras() {
  extras = [];
  (L.extras || []).forEach((e, i) => {
    const key = `${level}:${i}`, g = new THREE.Group(), y = L.sea ? 0 : floorAt(e.x, e.z), taken = story.taken.includes(key);
    g.position.set(e.x, y, e.z); world.add(g);
    if (e.type === 'supply') { part(box(0.8, 0.55, 0.6, 0, 0, 0), MAT.crate, 0, 0.3, 0, g); part(box(0.45, 0.02, 0.14, 0, 0, 0), MAT.red, 0, 0.59, 0, g); part(box(0.14, 0.021, 0.45, 0, 0, 0), MAT.red, 0, 0.59, 0, g); }
    if (e.type === 'manifest') { part(box(0.45, 0.06, 0.6, 0, 0, 0), MAT.red, 0, 0.95, 0, g); part(box(0.4, 0.02, 0.55, 0, 0, 0), MAT.white, 0, 0.99, 0, g); }
    if (e.type === 'winch') { part(box(0.5, 0.9, 0.5, 0, 0, 0), MAT.plate, 0, 0.45, 0, g); part(new THREE.TorusGeometry(0.38, 0.05, 8, 20), MAT.brass, 0, 1.15, 0, g); }
    if (e.type === 'wood') for (let k = 0; k < 6; k++) part(cyl(0.12, 0.12, 1.3, 0, 0, 0, 7).rotateZ(Math.PI / 2), MAT.wood, 0, 0.12 + Math.floor(k / 3) * 0.22, (k % 3) * 0.24 - 0.24, g);
    if (e.type === 'water') { part(cyl(0.34, 0.34, 0.8, 0, 0, 0, 18), MAT.crate, 0, 0.4, 0, g); part(cyl(0.3, 0.3, 0.02, 0, 0, 0, 18), MAT.go, 0, 0.81, 0, g); }
    if (e.type === 'battery') { part(box(0.6, 0.4, 0.35, 0, 0, 0), MAT.dark, 0, 0.2, 0, g); for (const dx of [-0.18, 0.18]) part(cyl(0.05, 0.05, 0.1, 0, 0, 0, 8), MAT.brass, dx, 0.45, 0, g); }
    let parent = null;
    if (e.type === 'parent') { parent = person('woman'); shade(parent.g); g.add(parent.g); }
    const gone = taken && !['winch', 'camp', 'radio', 'parent'].includes(e.type);
    g.visible = !gone;
    if (taken && e.type === 'camp' && isle) isle.camp.visible = true;
    extras.push({ ...e, key, y, g, used: taken, parent });
  });
}
const take_ = (e) => { e.used = true; story.taken.push(e.key); };
const allDone = (m) => extras.filter((e) => e.m === m).every((e) => e.used);
function updateExtras(dt) {
  for (const e of extras) {
    if (L.sea && !e.used) { e.g.position.y = G.water - 0.15 + Math.sin(G.t * 2 + e.x) * 0.1; e.g.rotation.y += dt * 0.4; }
    if (e.used) continue;
    const d = Math.hypot(P.x - e.x, P.z - e.z), reach = P.driving ? quad.reach + 1 : 1.4;
    if (['supply', 'wood', 'water', 'battery', 'manifest'].includes(e.type) && d < reach && (L.sea || Math.abs(P.y - e.y) < 1.2)) {
      take_(e); e.g.visible = false; tone(520, 0.35, 'sine', 0.2, 1040);
      if (e.type === 'supply') { story.supplies++; say(`Emergency supplies: ${story.supplies}`, 2.5); } else say(`${LABELS[e.type]} collected.`, 2.5);
      if (e.type === 'manifest') tell('manifest');
      if (e.m && allDone(e.m)) mission(e.m);
    }
    if (e.type === 'parent') {
      const child = people.find((p) => p.id === e.child);
      animate(e.parent, dt, false); e.parent.g.rotation.y = Math.atan2(-(P.x - e.x), -(P.z - e.z));
      if (child?.state === 'following' && Math.hypot(child.p.g.position.x - e.x, child.p.g.position.z - e.z) < 3.5 && Math.abs(child.p.g.position.y - e.y) < 1.5) {
        take_(e); child.state = 'saved'; child.x = e.x + 0.8; child.z = e.z; child.y = e.y; child.p.g.position.set(child.x, child.y, child.z); G.saved++;
        tell('mum'); mission(e.m);
      }
    }
  }
}
function useExtra(e) {
  if (e.type === 'winch') { take_(e); tone(90, 1.2, 'sawtooth', 0.2, 60); e.g.children[1].rotation.z = 1.2; if (allDone(e.m)) { tell('winch'); mission(e.m); } else say('One winch wound. Now the other.', 3); }
  if (e.type === 'camp') { take_(e); isle.camp.visible = true; gatherSurvivors(e); tell('camp'); choose_('rations', () => checkGoal()); }
  if (e.type === 'radio') choose_('signal', () => { take_(e); startRescue(); });
}
// the people you brought to safety wait around the fire
function gatherSurvivors(e) {
  const styles = ['woman', 'man', 'child', 'oldman', 'crew'];
  for (let i = 0; i < Math.min(G.saved, 14); i++) {
    const a = i / Math.min(G.saved, 14) * Math.PI * 2, p = person(styles[i % 5]);
    p.g.position.set(e.x + Math.cos(a) * 3.4, 0, e.z + 2 + Math.sin(a) * 3.4); p.g.rotation.y = Math.atan2(Math.cos(a), Math.sin(a));
    animate(p, 0, false); shade(p.g); world.add(p.g); bystanders.push(p);
  }
}
let choosing = null;
function choose_(id, then) {
  const c = CHOICES[id];
  G.state = 'choice'; document.exitPointerLock?.(); for (const k in keys) keys[k] = false;
  $('choiceTitle').textContent = c.title; $('choiceText').textContent = c.text;
  $('choiceList').replaceChildren(...c.options.map(([value, label, after], i) => {
    const b = el('button', label, i ? 'plain' : '');
    b.onclick = () => {
      story.choices[id] = value; choosing = null; G.state = 'play'; screen(null); lock();
      if (id === 'boat' && value === 'wait') { G.saved += 3; P.warmth = Math.max(25, P.warmth - 35); }
      then?.(); if (G.state === 'play') say(after, 5);
    };
    return b;
  }));
  choosing = 0; screen('choice'); $('choiceList').children[0].focus();
}
function choiceKey(e) {
  const k = e.code;
  if (!/^(Arrow|Enter|Space|Key[WS])/.test(k)) return;
  e.preventDefault();
  const list = $('choiceList').children;
  if (k === 'Enter' || k === 'Space') { if (!e.repeat) list[choosing].click(); return; }
  choosing = (choosing + 1) % list.length; list[choosing].focus();
}

/* ---------- rescue at last ---------- */
let vessel = null, rescueT = 0;
function startRescue() {
  G.state = 'rescue'; rescueT = 0; screen('rescue'); document.exitPointerLock?.(); hush(); tell('radio');
  isle.beacon.material.color.set(0x4ee39a);
  vessel = rescueShip(world); me.g.visible = false; beacon.visible = false;
}
function runRescue(dt) {
  rescueT += dt;
  const k = Math.min(1, rescueT / 11), e = k * k * (3 - 2 * k);
  vessel.position.set(150 - e * 108, G.water + 0.2, 112 - e * 8); vessel.rotation.y = Math.PI;
  camera.position.set(38 + k * 8, 7 - k * 2, 66 + k * 5); camera.lookAt(vessel.position.x * 0.55 + 20, 2, 104);
  $('rescueText').textContent = rescueT < 6 ? 'The signal is answered.' : 'A rescue vessel rounds the point.';
  if (Math.floor(rescueT * 2) !== Math.floor((rescueT - dt) * 2) && rescueT > 6 && rescueT < 8) tone(150, 1.6, 'sawtooth', 0.12, 148);
  if (rescueT > 12) end(true);
}

/* ---------- moving between decks ---------- */
// visited decks are kept exactly as you left them
let decks = {};
const capture = () => ({ bystanders, world, solids, lamps, items, doors, people, fans, quad, rides, ceiling, beacon, seats, trail, lifts, escalators, debris, npcs, crowd, planks, sparks, joltIn, jolt, wail, helpers, rescuers, swimmers, extras, isle, step: G.step, called: G.called, water: G.water, at: G.t, key: P.key });
function restore(n) {
  const d = decks[n]; delete decks[n];
  level = n; L = LEVELS[n];
  ({ bystanders, world, solids, lamps, items, doors, people, fans, quad, rides, ceiling, beacon, seats, trail, lifts, escalators, debris, npcs, crowd, planks, sparks, joltIn, jolt, wail, helpers, rescuers, swimmers, extras, isle } = d);
  G.step = d.step; G.called = d.called; P.key = d.key;
  // the sea kept rising while you were away, but never so far that you cannot wade back
  G.water = Math.min(d.water + G.rate * (L.rise ?? 1) * (G.t - d.at), Math.max(d.water, 1));
  P.driving = false; P.vy = P.vx = P.vz = 0; P.ground = true;
  scene.add(world); ambience();
}
function forget() {
  for (const d of Object.values(decks)) d.world.traverse((o) => o.geometry?.dispose());
  decks = {};
}
// a lower deck you never walked (deck select, retry) is shown already cleared
function clearDeck() {
  G.step = L.steps.length;
  for (const p of people) { p.state = 'saved'; p.p.g.visible = false; }
  for (const d of doors) if (d.type === 'gate') { d.open = true; d.s.off = true; }
  showGoal();
}
const cleared = () => G.step >= L.steps.length;
// where this deck's stairs up are used from
function upSpot() {
  if (level > 3) return null;
  const s = L.steps.findLast((q) => q.do === 'zone' || q.do === 'rescue');
  return { x: s.x, z: s.z, r: s.r, y: floorAt(s.x, s.z) };
}
function downSpot() {
  const s = L.stairs.find((q) => q.link === 'down');
  return s && { x: s.x + s.w / 2, z: s.z + 0.9, y: floorAt(s.x + s.w / 2, s.z + 0.9), s };
}
function travel(to) {
  const up = to > level;
  // whoever is still behind you reaches safety when you first leave a cleared deck
  if (up && cleared()) for (const p of people) if (p.state === 'following') { p.state = 'saved'; p.p.g.visible = false; G.saved++; }
  const belt = P.belt;
  hush(); decks[level] = capture(); scene.remove(world); world = null;
  const first = !decks[to], newDeck = to > G.frontier;
  if (!first) restore(to);
  else { buildLevel(to); if (to < G.frontier) clearDeck(); }
  P.belt = belt;
  if (up) {
    const d = downSpot(); P.x = d.x; P.z = d.s.z + 1.5; P.yaw = Math.PI;
  } else {
    const u = upSpot(); P.x = u.x; P.z = u.z; P.yaw = Math.PI;
  }
  P.y = floorAt(P.x, P.z); P.pitch = 0; P.breath = 100;
  if (newDeck) { G.frontier = to; G.savedAtStart = G.saved; savedStory = clone(story); P.warmth = Math.min(100, P.warmth + 40); arrive(); }
  else { queue = []; say(`${L.name}. ${up ? 'Up you go.' : 'You went back down.'}`, 3); }
  $('climb').textContent = `${up ? 'Climbing to' : 'Going back to'} ${L.name}`;
  $('climb').classList.remove('go'); void $('climb').offsetWidth; $('climb').classList.add('go');
  for (let i = 0; i < 4; i++) setTimeout(() => tone(110, 0.09, 'triangle', 0.14, 70), i * 190);
  showGoal();
}
function deckClear() {
  if (level > 3) return;
  say(`Deck clear. Use the stairs (E) to reach ${LEVELS[level + 1].name}, or stay and explore.`, 6); showGoal();
}

/* ---------- objectives ---------- */
const step = () => L.steps[G.step];
function showGoal() {
  const s = step();
  if (!s) { if (level <= 3) $('goal').textContent = `Deck clear. Stairs to ${LEVELS[level + 1].name} (E, on foot)`; return; }
  let extra = '';
  if (s.do === 'collect') { const all = extras.filter((e) => s.kinds.includes(e.type)); extra = ` · ${all.filter((e) => e.used).length}/${all.length}`; }
  if (s.do === 'rescue') extra = ` · ${people.filter((p) => p.state === 'saved').length}/${s.ids.length} safe, ${seats.length}/${quad?.cap ?? 0} aboard`;
  if (s.do === 'gather') extra = ` · ${s.ids.filter((id) => people.find((p) => p.id === id).state === 'following').length}/${s.ids.length} with you`;
  $('goal').textContent = s.text + extra;
}
function goalSpot() {
  const s = step(); if (!s) return upSpot();
  if (s.do === 'collect' || s.do === 'use') {
    const left = extras.filter((e) => !e.used && (s.do === 'use' ? e.type === s.id : s.kinds.includes(e.type)));
    left.sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z));
    return left[0] ? { x: left[0].x, z: left[0].z, y: left[0].y } : null;
  }
  const at = (o) => o && { x: o.x, z: o.z, y: o.y ?? floorAt(o.x, o.z) };
  if (s.do === 'item') return at(items.find((i) => i.type === s.id));
  if (s.do === 'door') { const d = doors.find((i) => i.id === s.id); return { x: d.cx, z: d.cz, y: d.y }; }
  if (s.do === 'help') return at(people.find((p) => p.id === s.id));
  if (s.do === 'drive') return at(quad);
  if (s.do === 'gather') {
    const left = people.filter((p) => s.ids.includes(p.id) && p.state === 'waiting');
    left.sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z)); return at(left[0]);
  }
  if (s.do === 'rescue') {
    const waiting = people.filter((p) => p.state === 'waiting');
    if (P.driving && seats.length >= quad.cap && quad.cap) return at(s);
    if (!waiting.length) return at(seats.length ? (P.driving ? s : quad) : rides.find((r) => r.seats.length) || s);
    waiting.sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z)); return at(waiting[0]);
  }
  return at(s);
}
function checkGoal() {
  const s = step(); if (!s) return;
  const near = Math.hypot(P.x - s.x, P.z - s.z) < s.r && Math.abs(P.y - floorAt(s.x ?? 0, s.z ?? 0)) < 0.6;
  let done = false;
  if (s.do === 'item') done = items.find((i) => i.type === s.id).used;
  if (s.do === 'door') done = doors.find((d) => d.id === s.id).open;
  if (s.do === 'help') done = people.find((p) => p.id === s.id).state === 'following';
  if (s.do === 'drive') done = P.driving;
  if (s.do === 'collect') done = extras.filter((e) => s.kinds.includes(e.type)).every((e) => e.used);
  if (s.do === 'use') done = extras.find((e) => e.type === s.id).used;
  if (s.do === 'gather') done = s.ids.every((id) => people.find((p) => p.id === id).state === 'following');
  if (s.do === 'zone') done = near && people.filter((p) => p.state === 'following').every((p) => Math.hypot(p.p.g.position.x - P.x, p.p.g.position.z - P.z) < 12);
  if (s.do === 'rescue') {
    if (P.driving && seats.length && near) {
      for (const p of seats.splice(0)) { p.state = 'saved'; G.saved++; const i = people.filter((q) => q.state === 'saved').length; p.x = s.x + 1 + i * 1.1; p.z = s.z - s.r + 1.3; p.y = floorAt(p.x, p.z); p.p.g.position.set(p.x, p.y, p.z); }
      tell('thanks'); tone(520, 0.4, 'sine', 0.2, 1040);
    }
    done = s.ids.every((id) => people.find((p) => p.id === id).state === 'saved');
  }
  showGoal();
  if (!done && s.do === 'zone' && near && G.t - (said.wait ?? -9) > 6) { said.wait = G.t; say('Some are still behind. Press Q to whistle them over.'); }
  if (!done) return;
  G.step++; tone(440, 0.3, 'sine', 0.2, 880);
  if (!cleared()) { showGoal(); say(step().text, 4); return; }
  if (level <= 3) deckClear(); else if (!L.island) nextLevel();
}
// only the lifeboat and the island end a deck for good
function nextLevel() {
  G.saved += people.filter((p) => p.state === 'following').length;
  if (level === LEVELS.length - 1) return end(true);
  G.savedAtStart = G.saved; savedStory = clone(story);
  const carry = P.belt;
  hush(); forget(); buildLevel(level + 1); G.frontier = level; P.belt = carry; P.warmth = Math.min(100, P.warmth + 40); P.breath = 100; arrive();
}

/* ---------- captions, sound and character voices ---------- */
let msgT = 0, queue = [];
const say = (text, s = 3) => { $('msg').textContent = text; msgT = s; };
// the story and the controls arrive one caption at a time once the game is running
const INTRO = [
  ['You are Rowan Hale, junior crew of the SS Meridian. She has been rammed in the storm.', 5],
  ['Move with the arrow keys. Look with the mouse. Hold Shift to sprint. Space jumps, even over guard rails.', 5],
  ['Follow the green light and the arrow to your next goal.', 4.5],
  ['Press E at the motorbike to ride it. It saves the long walk.', 4.5],
  ['E opens doors, boards vehicles and helps people. Keys and floats are picked up as you walk over them.', 6],
  ['The ship is breaking up. In a vehicle, press H to sound the horn and clear the way.', 5],
  ['Press Q to whistle everyone to you. Press C to change the camera.', 5],
];
const NOTES = [
  null,
  ['The cargo hold. People are hurt down here. Up and Down drive, Left and Right steer.', 6],
  ['The Grand Staircase. Use the lift and the escalator.', 5],
  ['B Deck cabins. Open the doors and gather everyone.', 6],
  ['The boat deck. Take everyone you can.', 5],
  ['Steer for the island. Mind the rocks. Haul in supplies and anyone in the water.', 6],
  ['Dawn. The storm has passed. Look after your people and call for help.', 6],
];
let ac, rush, hum, engine, engineGain, master, voiceBus, fxBus, ambBus, voice = null, waiting = null;
const clips = {}, said = {};
function initAudio() {
  if (ac) { ac.resume(); return; }
  try {
    ac = new AudioContext(); master = ac.createGain(); master.connect(ac.destination);
    [voiceBus, fxBus, ambBus] = [0, 1, 2].map(() => { const g = ac.createGain(); g.connect(master); return g; });
    volumes();
    const buf = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate), d = buf.getChannelData(0);
    let last = 0; for (let i = 0; i < d.length; i++) { last = (last + (Math.random() * 2 - 1) * 0.04) * 0.99; d[i] = last; }
    const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
    const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500;
    rush = ac.createGain(); rush.gain.value = 0.15; src.connect(f).connect(rush).connect(ambBus); src.start();
    hum = ac.createGain(); hum.gain.value = 0;
    for (const hz of [58, 117]) { const o = ac.createOscillator(); o.type = 'triangle'; o.frequency.value = hz; o.connect(hum); o.start(); }
    hum.connect(ambBus);
    engine = ac.createOscillator(); engine.type = 'sawtooth'; engine.frequency.value = 45; engineGain = ac.createGain(); engineGain.gain.value = 0;
    const soft = ac.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = 420; engine.connect(soft).connect(engineGain).connect(fxBus); engine.start();
    for (const [name, data] of Object.entries(VOICES)) {
      const bytes = Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0));
      ac.decodeAudioData(bytes.buffer).then((b) => { clips[name] = b; }).catch(() => {});
    }
  } catch { ac = null; }
}
function tone(freq, dur, type = 'sine', vol = 0.2, to = freq) {
  if (!ac) return;
  const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
  o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(fxBus); o.start(t); o.stop(t + dur);
}
let chat = [], talking = false, chatTimer = 0;
function pump() {
  if (talking || !chat.length) return;
  const name = chat.shift(), clip = clips[name];
  talking = true;
  say(`${WHO[name]}: “${LINES[name]}”`, clip ? clip.duration + 1.2 : 3);
  const done = () => { talking = false; chatTimer = setTimeout(pump, 220); };
  if (!ac || !clip) { chatTimer = setTimeout(done, 2600); return; }
  voice = ac.createBufferSource(); voice.buffer = clip; voice.connect(voiceBus); voice.onended = done; voice.start();
}
function hush() {
  chat = []; talking = false; clearTimeout(chatTimer);
  if (voice) { voice.onended = null; try { voice.stop(); } catch {} voice = null; }
}
// your replies come on their own after someone speaks to you
const REPLY = { locked: 'yLocked', mary: 'yMary', tom: 'yTom', follow: 'yFollow', seatman: 'ySeat', seatwoman: 'ySeat', seatchild: 'ySeat', ouch: 'ySorry', busy: 'yBusy', gaveup: 'yGaveup', rude1: 'yRude1', rude2: 'yRude2', rude3: 'yRude3', swim: 'ySwim', ann: 'yCabin', rose: 'yCabin', kofi: 'yCabin', land: 'yLand', nia: 'yNia', sam: 'ySam' };
const POOL = {}, last = {};
for (const key in VOICES) (POOL[key.split('_')[0]] ||= []).push(key);
function pick(name, style) {
  if (name.startsWith('panic_')) return name;
  const list = POOL[style === 'woman' && POOL[name + 'W'] ? name + 'W' : name] || [name];
  const free = list.filter((k) => k !== last[name]);
  return (last[name] = (free.length ? free : list)[Math.floor(Math.random() * (free.length || list.length))]);
}
function speak(name, gap = 0, style) {
  if (gap && G.t - (said[name] ?? -1e9) < gap) return;
  // never queue up a long backlog of chatter
  if (chat.length > 3) return;
  said[name] = G.t; chat.push(pick(name, style));
  const back = REPLY[name] || (name.startsWith('panic') && 'yPanic');
  if (back) chat.push(pick(back));
  pump();
}
const tell = (name, style) => speak(name, 0, style);
function arrive() { queue = level === 0 ? INTRO.slice() : [NOTES[level]]; msgT = 0; }

/* ---------- using things ---------- */
const PEOPLE_NAMES = { nia: 'Nia', sam: 'Sam', mary: 'Mary', tom: 'Tom', ann: 'Ann', joe: 'Joe', rose: 'Rose', kofi: 'Kofi', eli: 'Old Eli' };
function swimmer() {
  const w = swimmers.find((q) => Math.hypot(q.x - quad.x, q.z - quad.z) < 6);
  return w ? { kind: 'swim', o: w, x: w.x, z: w.z, y: G.water - 0.6, name: 'Swimmer', act: 'Pull aboard' } : null;
}
function target() {
  if (P.driving) {
    const h = people.find((q) => q.follow && q.state === 'waiting' && !q.down && Math.hypot(q.x - P.x, q.z - P.z) < quad.reach && Math.abs(q.y - P.y) < 1);
    if (h) return { kind: 'help', o: h, x: h.x, z: h.z, y: h.y, name: PEOPLE_NAMES[h.id], act: 'Help up' };
    const p = people.find((q) => q.state === 'waiting' && !q.down && Math.hypot(q.x - P.x, q.z - P.z) < quad.reach && Math.abs(q.y - P.y) < 1);
    return p ? { kind: 'seat', o: p, x: p.x, z: p.z, y: p.y, name: 'Injured passenger', act: seats.length < quad.cap ? 'Take aboard' : 'No seat free' }
      : quad.boat ? swimmer() : { kind: 'off', x: P.x, z: P.z, y: P.y, name: quad.name, act: 'Get off', quiet: true };
  }
  const all = [];
  for (const i of items) if (!i.used && i.type === 'lever') all.push({ kind: 'item', o: i, x: i.x, z: i.z, y: i.y, name: { key: 'Crew key', belt: 'Lifebelt', blanket: 'Blanket', lever: 'Lever' }[i.type], act: { key: 'Take', belt: 'Wear', blanket: 'Wrap up', lever: 'Pull' }[i.type] });
  for (const d of doors) if (d.type === 'wood' || (!d.open && d.id === 'gate')) all.push({ kind: 'door', o: d, x: d.cx, z: d.cz, y: d.y, name: d.type === 'wood' ? 'Door' : 'Gate', act: d.open ? 'Close' : d.type === 'gate' && !P.key ? 'Locked' : d.type === 'gate' ? 'Unlock' : 'Open' });
  for (const p of people) if (p.follow && p.state === 'waiting') all.push({ kind: 'help', o: p, x: p.x, z: p.z, y: p.y, name: PEOPLE_NAMES[p.id], act: 'Help up' });
  for (const n of npcs) if (n.state === 'gaveup' && !n.down) all.push({ kind: 'rouse', o: n, x: n.x, z: n.z, y: n.y, name: 'Sitting passenger', act: 'Encourage' });
  for (const l of lifts) all.push({ kind: 'lift', o: l, x: clamp(P.x, l.x, l.x + l.w), z: clamp(P.z, l.z, l.z + l.d), y: P.y, name: 'Lift', act: l.goal === l.from ? (Math.abs(P.y - l.from) < 1 ? 'Go up' : 'Call') : (Math.abs(P.y - l.to) < 1 ? 'Go down' : 'Call') });
  for (const r of rides) if (!r.boat) all.push({ kind: 'on', o: r, ...nearest(r), y: r.y, name: r.name, act: r.cap ? `Drive · ${r.cap} seats` : 'Ride' });
  if (step()?.do === 'board') all.push({ kind: 'board', x: L.boat[0], z: L.boat[1] + 1.5, y: 0, name: 'Lifeboat', act: 'Board' });
  const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw);
  const ahead = { x: P.x + fx * 1.2, z: P.z + fz * 1.2, y: P.y - 0.3 };
  for (const e of extras) if (!e.used && ['winch', 'camp', 'radio'].includes(e.type) && (e.type === 'winch' || step()?.id === e.type)) all.push({ kind: 'extra', o: e, x: e.x, z: e.z, y: e.y, name: LABELS[e.type], act: { winch: 'Wind', camp: 'Set up', radio: 'Send signal' }[e.type] });
  const up = upSpot(), down = downSpot();
  if (up && (cleared() || level < G.frontier) && Math.hypot(up.x - P.x, up.z - P.z) < up.r && Math.abs(up.y - P.y) < 1) all.push({ kind: 'up', ...ahead, name: LEVELS[level + 1].name, act: 'Climb up' });
  if (down && Math.hypot(down.x - P.x, down.z - P.z) < 1.9 && Math.abs(down.y - P.y) < 1.2) all.push({ kind: 'down', ...ahead, name: LEVELS[level - 1].name, act: 'Go back down' });
  let best = null, score = 3.6;
  for (const t of all) {
    const dx = t.x - P.x, dz = t.z - P.z, d = Math.hypot(dx, dz);
    if (d < score && Math.abs(t.y - P.y) < 1.2 && (d < 2 || (dx * fx + dz * fz) / d > 0.3)) { score = d; best = t; }
  }
  return best;
}
let walkView = 0;
function take(o) {
    o.used = true; tone(520, 0.35, 'sine', 0.2, 1040);
    if (o.type !== 'lever') o.g.visible = false;
    if (o.type === 'key') { P.key = true; say('You have the crew key.'); }
    if (o.type === 'belt') { P.belt = true; say('Lifebelt on. You float and lose heat more slowly.', 4); }
    if (o.type === 'blanket') { P.warmth = Math.min(100, P.warmth + 45); say('Warmer.'); }
    if (o.type === 'lever') { o.arm.rotation.z = -0.7; for (const d of doors) if (d.id === 'hatch') { d.open = true; d.s.off = true; } tell('lever'); tone(70, 1.6, 'sawtooth', 0.3, 45); }
  }
function interact() {
  const t = target(); if (!t || G.state !== 'play') return;
  const o = t.o;
  if (t.kind === 'rouse') rouse(o);
  if (t.kind === 'lift') {
    const inside = P.x >= o.x && P.x <= o.x + o.w && P.z >= o.z && P.z <= o.z + o.d;
    // a caller brings the lift to their own floor, a rider sends it to the other one
    const level0 = Math.abs(P.y - o.from) < Math.abs(P.y - o.to) ? o.from : o.to;
    o.goal = inside ? (o.goal === o.from ? o.to : o.from) : level0;
    if (inside) for (const p of people) if (p.state === 'following' && Math.hypot(p.p.g.position.x - P.x, p.p.g.position.z - P.z) < 7) {
      p.p.g.position.x = p.x = o.x + 0.6 + rnd() * (o.w - 1.2); p.p.g.position.z = p.z = o.z + 0.6 + rnd() * (o.d - 1.2); p.next = Math.max(0, trail.length - 1);
    }
    tone(330, 0.5, 'sine', 0.2, 440);
  }
  if (t.kind === 'door') {
    if (o.type === 'gate' && !P.key) { tell('locked'); return tone(90, 0.15, 'square', 0.2); }
    if (o.open && Math.hypot(o.cx - P.x, o.cz - P.z) < 1.6) return say('Step back from the doorway to close it.', 2);
    o.open = !o.open; o.s.off = o.open; if (o.open) o.dir = (o.axis === 'z' ? P.x < o.cx : P.z > o.cz) ? 1 : -1;
    tone(190, 0.45, 'sawtooth', 0.07, 75); tone(70, 0.2, 'triangle', 0.3, 45);
    if (o.open) summon(o);
  }
  if (t.kind === 'item') take(o);
  if (t.kind === 'help') { o.state = 'following'; tell(o.id); mission(o.m); }
  if (t.kind === 'seat') {
    if (seats.length >= quad.cap) return say('No seat free. Drive to the green light.');
    o.state = 'aboard'; seats.push(o); tell(o.style === 'child' ? 'seatchild' : o.style === 'woman' ? 'seatwoman' : 'seatman');
  }
  if (t.kind === 'on') { mount(o); walkView = view; if (view === 0) setView(1); say(padInUse ? 'RT drives, LT reverses, the left stick steers, A brakes, RB is the horn. X gets off.' : 'Up and Down drive, Left and Right steer, Space brakes, H sounds the horn. E gets off.', 5); showGoal(); }
  if (t.kind === 'off') {
    park(quad);
    const size = Math.max(...quad.hull.map((h) => h[1])), back = Math.max(...quad.hull.map((h) => Math.abs(h[0]))) + size;
    for (const [a, far] of [[Math.PI / 2, size], [-Math.PI / 2, size], [Math.PI, back], [0, back]]) {
      const x = quad.x - Math.sin(quad.yaw + a) * (far + 0.8), z = quad.z - Math.cos(quad.yaw + a) * (far + 0.8);
      if (canStand(x, z, quad.y)) { P.driving = false; P.x = x; P.z = z; quad.v = 0; setView(walkView); return; }
    }
    quad.solids.forEach((o) => (o.off = true));
    say('No room to get off here.');
  }
  if (t.kind === 'board') { if (story.choices.boat) nextLevel(); else choose_('boat', () => nextLevel()); }
  if (t.kind === 'up') travel(level + 1);
  if (t.kind === 'extra') useExtra(o);
  if (t.kind === 'down') travel(level - 1);
  if (t.kind === 'swim') {
    const p = person('man'), i = quad.seats.push(p) - 1; p.g.position.set(i % 2 ? 0.45 : -0.45, 0.3, 1.9 - Math.floor(i / 2) * 0.45); quad.body.add(p.g); animate(p, 0, false, true);
    place(o); G.saved++; speak('swim'); say('Pulled aboard.', 2); if (quad.seats.length >= 6) swimmers = swimmers.filter((q) => q !== o);
  }
}

/* ---------- camera ---------- */
const VIEWS = ['First person', 'Third person', 'Front view', 'Top view'];
let view = 0, camDist = 0, eye = 1.65;
function setView(v) { view = v; $('viewName').textContent = VIEWS[v]; }
function cycleView() { setView((view + 1) % 4); say(VIEWS[view], 1.5); }
function placeCamera(dt) {
  const seat = P.driving ? 0.35 : 0, head = P.y + eye + seat;
  me.g.visible = view !== 0;
  lantern.position.set(P.x, head + 0.4, P.z);
  camera.rotation.set(P.pitch, P.yaw, Math.sin(G.t * 0.7) * 0.006);
  const roof = view === 3;
  if (ceiling) ceiling.visible = !roof;
  if (view === 0) {
    const ahead = P.driving && !quad.boat ? -quad.seat.at[1] : 0;
    return camera.position.set(P.x - Math.sin(quad?.yaw ?? 0) * ahead, head, P.z - Math.cos(quad?.yaw ?? 0) * ahead);
  }
  // watch the boat go down the ship's side
  if (lowering) { camera.position.set(P.x - 11 - lowering.t * 0.5, 5.2, P.z - 9); camera.lookAt(P.x, 3.2, P.z + 3); me.g.visible = true; return; }
  if (view === 3) { camera.position.set(P.x, P.y + 16, P.z + 6); camera.rotation.set(-Math.atan2(15, 6), 0, 0); return; }
  const way = view === 1 ? 1 : -1, pitch = clamp(P.pitch * way - 0.25, -0.8, 0.45);
  const yaw = view === 1 ? P.yaw : P.yaw + Math.PI;
  const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  const far = P.driving ? quad.cam : 3.8;
  let d = 0.2;
  while (d < far && !solid(P.x + dir.x * (d + 0.3), P.z + dir.z * (d + 0.3), P.y, 0.1)) d += 0.1;
  camDist += (d - camDist) * (d < camDist ? 1 : Math.min(1, dt * 6));
  const x = P.x + dir.x * camDist, z = P.z + dir.z * camDist;
  camera.position.set(x, Math.max(G.water + (!P.driving && G.water - P.y > 1.2 && L.sky ? 1.4 : 0.2), floorAt(x, z) + 0.6, Math.min(L.sky ? head + 4 : L.h - 0.4, head + dir.y * camDist)), z);
  camera.lookAt(P.x, head - 0.1, P.z);
}
function placeQuad() {
  const fx = -Math.sin(quad.yaw), fz = -Math.cos(quad.yaw);
  quad.g.position.set(quad.x, quad.y, quad.z); quad.g.rotation.order = 'YXZ'; quad.g.rotation.y = quad.yaw;
  const rise = (k) => { const h = floorAt(quad.x + fx * k, quad.z + fz * k) - quad.y; return Math.abs(h) > 0.8 ? 0 : h; };
  quad.g.rotation.x = Math.atan2(rise(1) - rise(-1), 2);
  if (L.stairs.some((s) => quad.x > s.x && quad.x < s.x + s.w && quad.z > s.z && quad.z < s.z + s.d)) quad.g.position.y += 0.12;
}

/* ---------- input ---------- */
const keys = {};
let winded = false, tapRun = false, tapped = 0;
// tapping forward twice and holding it sprints, as well as Shift
addEventListener('keydown', (e) => { if (e.code === 'ArrowUp' && !e.repeat) { tapRun = performance.now() - tapped < 320; tapped = performance.now(); } });
addEventListener('keyup', (e) => { if (e.code === 'ArrowUp') tapRun = false; });
addEventListener('keydown', (e) => {
  keys[e.code] = true; device(false);
  if (G.state === 'play' && /^(Arrow|Space)/.test(e.code)) e.preventDefault();
  if (!e.repeat && e.code === 'KeyE') interact();
  if (!e.repeat && e.code === 'KeyQ' && G.state === 'play') whistle();
  if (!e.repeat && e.code === 'KeyH' && G.state === 'play') honk();
  if (!e.repeat && e.code === 'KeyC' && G.state === 'play') cycleView();
  if (G.state === 'film') { if (!e.repeat && /^(Space|Enter|Escape)$/.test(e.code)) { e.preventDefault(); skipFilm(); } return; }
  if (G.state === 'choice') return choiceKey(e);
  if (G.state === 'pause' || G.state === 'menu') return menuKey(e);
  if (!e.repeat && (e.code === 'KeyP' || e.code === 'Escape') && G.state === 'play') pause();
});
addEventListener('keyup', (e) => { keys[e.code] = false; if (e.code === 'Space' && G.state === 'play') e.preventDefault(); });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; if (G.state === 'play') pause(); });
let held = false, wasLocked = false;
const lock = () => { try { $('view').requestPointerLock()?.catch?.(() => {}); } catch {} };
$('view').addEventListener('mousedown', () => { held = true; if (G.state === 'play' && !document.pointerLockElement) lock(); });
addEventListener('mouseup', () => (held = false));
addEventListener('mousemove', (e) => { if (G.state === 'play' && (document.pointerLockElement || held)) { const k = 0.0024 * opts.mouse / 100; P.yaw -= e.movementX * k; P.pitch = clamp(P.pitch - e.movementY * k, -1.3, 1.3); } });
document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) wasLocked = true; else if (wasLocked && G.state === 'play') { wasLocked = false; pause(); } });

/* ---------- game flow ---------- */
function screen(id) {
  for (const s of ['over', 'film', 'choice', 'rescue']) $(s).hidden = s !== id;
  $('paused').hidden = id !== 'paused' && id !== 'menu'; $('paused').classList.toggle('title', id === 'menu'); $('menuNote').hidden = id !== 'menu';
  $('hud').hidden = !!id && id !== 'over'; }
function begin(n, again = false) {
  initAudio(); resize(); forget(); G.frontier = n;
  story = again ? clone(savedStory) : fresh(); savedStory = clone(story);
  for (const k in said) delete said[k];
  hush();
  Object.assign(P, { warmth: 100, breath: 100, stamina: 100, belt: false });
  Object.assign(G, { bumps: 0, state: 'play', t: n ? G.t : 0, saved: n ? G.savedAtStart : 0, rate: RATES[opts.difficulty] });
  buildLevel(n); setView(view); screen(null); lock(); arrive();
}
/* ---------- the pause menu ---------- */
const PAGES = [['resume', 'Resume'], ['map', 'Map'], ['brief', 'Brief'], ['stats', 'Stats'], ['settings', 'Settings'], ['controls', 'Controls'], ['deck', 'Restart deck'], ['new', 'Start over'], ['title', 'Quit to title']];
const TITLE = [['start', 'Start game'], ['brief', 'Brief'], ['settings', 'Settings'], ['controls', 'Controls']];
if (window.__TAURI__) { PAGES.push(['quit', 'Quit game']); TITLE.push(['quit', 'Quit game']); }
const pages = () => (G.state === 'menu' ? TITLE : PAGES);
let chosen = 0, inside = false, row = 0, pausedAt = 0, armed = null;
function pause() {
  G.state = 'pause'; pausedAt = performance.now(); ac?.suspend(); for (const k in keys) keys[k] = false;
  chosen = pages().findIndex((p) => p[0] === 'settings'); inside = false; sure = false; deckPick = level; row = 0; armed = null; screen('paused'); drawMenu(); document.exitPointerLock?.();
}
function resume() { G.state = 'play'; screen(null); ac?.resume(); lock(); }
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
function setting(label, value, change) {
  const line = el('div', undefined, 'setting'), less = el('button', '‹'), more = el('button', '›');
  less.setAttribute('aria-label', `Lower ${label}`); more.setAttribute('aria-label', `Raise ${label}`);
  less.onclick = () => change(-1); more.onclick = () => change(1);
  line.change = change; line.append(el('span', label), less, el('b', value), more);
  return line;
}
// a row that does something when selected
function action(label, run) {
  const line = el('div', undefined, 'setting act'), go = el('button', label);
  go.onclick = run; line.run = run; line.change = () => {}; line.append(go);
  return line;
}
const TABS = ['Level', 'Graphics', 'Controller', 'Sound'];
let tab = 0, deckPick = 0, rowCount = 1, sure = false;
function volumes() {
  if (!ac) return;
  master.gain.value = opts.volume / 100; voiceBus.gain.value = opts.voices / 100; fxBus.gain.value = opts.effects / 100; ambBus.gain.value = opts.ambience / 100;
}
function apply() {
  volumes();
  renderer.toneMappingExposure = opts.bright / 100;
  const size = SHADOW[opts.shadows];
  sun.castShadow = size > 0;
  if (size && sun.shadow.mapSize.x !== size) { sun.shadow.mapSize.set(size, size); sun.shadow.map?.dispose(); sun.shadow.map = null; }
  G.rate = RATES[opts.difficulty];
  $('fps').hidden = !opts.fps;
  try { localStorage.setItem('titanic-options-2', JSON.stringify(opts)); } catch {}
  resize();
}
const cap = (t) => t[0].toUpperCase() + t.slice(1);
const nudge = (list, at, by) => list[clamp(list.indexOf(at) + by, 0, list.length - 1)];
function slide(label, key, by, low, high) {
  return setting(label, opts[key] + '%', (d) => { opts[key] = clamp(opts[key] + d * by, low, high); apply(); drawMenu(); });
}
function choice(label, key, list, after) {
  return setting(label, cap(opts[key]), (d) => { opts[key] = nudge(list, opts[key], d); after?.(); apply(); drawMenu(); });
}
function toggle(label, key) {
  return setting(label, opts[key] ? 'On' : 'Off', () => { opts[key] = !opts[key]; apply(); drawMenu(); });
}
function playDeck() {
  if (!sure && G.state !== 'menu') { sure = true; return drawMenu(); }
  sure = false; G.t = 0; G.savedAtStart = 0; view = 0; begin(deckPick);
}
function settings(body) {
  const tabs = el('div', undefined, 'tabs setting');
  TABS.forEach((name, i) => { const b = el('button', name, i === tab ? 'on' : ''); b.onclick = () => { tab = i; row = 0; sure = false; drawMenu(); }; tabs.append(b); });
  tabs.change = (d) => { tab = (tab + d + TABS.length) % TABS.length; sure = false; drawMenu(); };
  const custom = () => { opts.graphics = Object.keys(PRESETS).find((k) => Object.entries(PRESETS[k]).every(([a, b]) => opts[a] === b)) || 'custom'; };
  const rows = [
    () => [
      setting('Deck', LEVELS[deckPick].name, (d) => { deckPick = (deckPick + d + LEVELS.length) % LEVELS.length; sure = false; drawMenu(); }),
      action(sure ? 'Press again: this run will be lost' : 'Play this deck', playDeck),
      choice('Difficulty', 'difficulty', ['easy', 'normal', 'hard']),
      el('p', `${G.state === 'menu' ? '' : `You are on deck ${level + 1} of ${LEVELS.length}. `}Difficulty sets how fast the water rises.`, 'note'),
    ],
    () => [
      choice('Quality', 'graphics', ['low', 'medium', 'high', 'ultra'], () => Object.assign(opts, PRESETS[opts.graphics])),
      choice('Sharpness', 'res', ['low', 'medium', 'high', 'ultra'], custom),
      choice('Shadows', 'shadows', ['off', 'medium', 'high', 'ultra'], custom),
      setting('Glow', opts.glow ? 'On' : 'Off', () => { opts.glow = !opts.glow; custom(); apply(); drawMenu(); }),
      slide('Brightness', 'bright', 10, 75, 175),
      toggle('Show frame rate', 'fps'),
    ],
    () => {
      const pad = gamepad(true), table = el('dl', undefined, 'layout');
      for (const [a, b] of [['Left stick', 'Walk, or steer'], ['Right stick', 'Look around'], ['RT / LT', 'Drive / reverse'], ['A', 'Jump, climb, brake'], ['X', 'Doors, vehicles, people'], ['B', 'Whistle'], ['Y', 'Camera'], ['RB', 'Horn'], ['LB or L3', 'Sprint'], ['Start', 'Pause']]) table.append(el('dt', a), el('dd', b));
      return [
        el('p', pad ? `Connected: ${pad.id.replace(/\s*\(.*\)\s*/, '') || 'gamepad'}` : 'No controller found. Plug one in and press any button on it.', 'status'),
        toggle('Use controller', 'padOn'),
        slide('Stick look speed', 'stick', 20, 40, 200),
        setting('Invert look up and down', opts.invert ? 'On' : 'Off', () => { opts.invert = !opts.invert; apply(); drawMenu(); }),
        toggle('Vibration', 'rumble'),
        action('Test vibration', () => rumble(1, 500)),
        slide('Mouse speed', 'mouse', 20, 40, 220),
        table,
      ];
    },
    () => [
      slide('Master volume', 'volume', 10, 0, 100),
      slide('Voices', 'voices', 10, 0, 100),
      slide('Effects and engines', 'effects', 10, 0, 100),
      slide('Sea and siren', 'ambience', 10, 0, 100),
      action('Play a test sound', () => { ac?.resume(); tone(660, 0.3, 'triangle', 0.3, 880); setTimeout(() => { if (G.state === 'pause') ac?.suspend(); }, 450); }),
    ],
  ][tab]();
  body.append(tabs, ...rows);
  const list = body.querySelectorAll('.setting');
  rowCount = list.length; row = Math.min(row, rowCount - 1);
  if (inside) { list[row].classList.add('on'); list[row].scrollIntoView({ block: 'nearest' }); }
}
function drawMenu() {
  const titled = G.state === 'menu', [id, name_] = pages()[chosen], list = $('pauseList'), body = $('pauseBody');
  $('panel').hidden = id === 'start';
  list.replaceChildren(...pages().map(([key, name], i) => {
    const b = el('button', armed === i ? 'Press again to confirm' : name, i === chosen ? 'on' : '');
    b.onclick = () => choose(i);
    if (key === 'start') b.id = 'play';
    return b;
  }));
  $('pauseTitle').textContent = id === 'resume' ? 'Paused' : name_;
  body.replaceChildren();
  if (id === 'map') {
    const c = el('canvas'); c.width = 900; c.height = 576; body.append(c);
    drawMap(goalSpot(), c.getContext('2d'), 900, 576);
    body.append(el('p', 'White arrow: you · Green ring: your goal · Pink: people waiting · Red: vehicles', 'note'));
  } else if (id === 'brief' && titled) {
    body.append(el('p', 'You are Rowan Hale, a junior crew member of the SS Meridian, a luxury liner rammed during a storm.'), el('p', 'Climb deck by deck, find the missing, reunite families and fill the lifeboats. Cross to the island, make camp and call for rescue. What you do decides how it ends.'));
  } else if (id === 'brief') {
    body.append(el('h3', L.name), el('p', L.island ? 'You reached the island. Make camp, find the old station and call for rescue.' : 'The Meridian is sinking. Climb out, save who you can and take them by lifeboat to the island.'));
    const ol = el('ol');
    L.steps.forEach((s, i) => ol.append(el('li', s.text || 'Cross the open sea to the island', i < G.step ? 'done' : i === G.step ? 'now' : '')));
    body.append(ol);
    const side = MISSIONS.filter((m) => m.deck === level);
    if (side.length) { const more = el('ul'); for (const m of side) more.append(el('li', m.text, story.done.includes(m.id) ? 'done' : '')); body.append(el('h3', 'Missions on this deck'), more); }
  } else if (id === 'stats' || id === 'resume') {
    const rows = [['Deck', `${level + 1} of ${LEVELS.length} · ${L.name}`], ['Time aboard', clock(G.t)], ['People saved', G.saved], ['People knocked down', G.bumps], ['Missions completed', `${story.done.length} of ${MISSIONS.length}`], ['Emergency supplies', story.supplies], ['Following you', people.filter((q) => q.state === 'following').length], ['Difficulty', cap(opts.difficulty)]];
    const table = el('dl'); for (const [a, b] of rows) table.append(el('dt', a), el('dd', String(b))); body.append(table);
    if (id === 'stats') for (const [name, key] of [['Warmth', 'warmth'], ['Breath', 'breath'], ['Stamina', 'stamina']]) {
      const bar = el('div', name, 'meter'), fill = el('i'); fill.style.width = Math.max(0, P[key]) + '%'; fill.id = 'm-' + key; bar.append(el('span')); bar.lastChild.append(fill); body.append(bar);
    }
  } else if (id === 'settings') {
    settings(body);
  } else if (id === 'controls') {
    const table = el('dl');
    for (const [a, b] of [['↑ ↓', 'Walk or drive forward and back'], ['← →', 'Turn, or steer a vehicle'], ['Mouse', 'Look around'], ['Shift', 'Sprint (or tap ↑ twice)'], ['Space', 'Jump, climb rails, brake'], ['E', 'Doors, vehicles, people, lever'], ['Q', 'Whistle your group to you'], ['H', 'Horn'], ['C', 'Change camera'], ['Esc or P', 'Pause'], ['F11', 'Full screen']]) table.append(el('dt', a), el('dd', b));
    body.append(table);
  } else if (id !== 'start') body.append(el('p', { deck: 'Start this deck again. Progress on it is lost.', new: 'Begin the whole voyage again from E Deck.', title: 'Go back to the title screen. This run is not saved.', quit: 'Close the game. This run is not saved.' }[id]));
  const back = titled ? '' : padInUse ? ' · B resume' : ' · Esc resume';
  $('pauseHint').textContent = padInUse ? (inside ? 'D-pad choose and change · A select · B back' : `D-pad choose · A select${back}`) : inside ? '↑ ↓ choose · ← → change · Enter select · Esc back' : `↑ ↓ choose · Enter select${back}`;
}
function choose(i) {
  const id = pages()[i][0], confirm = ['deck', 'new', 'title', 'quit'].includes(id) && G.state !== 'menu';
  chosen = i; inside = false; sure = false;
  if (id === 'resume') return resume();
  if (id === 'start') return playIntro();
  if (confirm && armed !== i) { armed = i; return drawMenu(); }
  armed = null;
  if (id === 'deck') return begin(G.frontier, true);
  if (id === 'new') { view = 0; G.savedAtStart = 0; return begin(0); }
  if (id === 'title') return title();
  if (id === 'quit') return window.__TAURI__.window.getCurrentWindow().close();
  if (id === 'settings') { inside = true; row = 0; deckPick = G.state === 'menu' ? 0 : level; }
  drawMenu();
}
function menuKey(e) {
  const k = e.code;
  if (/^(Arrow|Space|Enter)/.test(k)) e.preventDefault();
  const up = k === 'ArrowUp' || k === 'KeyW', down = k === 'ArrowDown' || k === 'KeyS', side = (k === 'ArrowRight' || k === 'KeyD' ? 1 : 0) - (k === 'ArrowLeft' || k === 'KeyA' ? 1 : 0);
  if (k === 'KeyP') return G.state === 'pause' ? resume() : undefined;
  // the same Esc press that released the mouse must not close the menu again
  if (k === 'Escape' || k === 'Backspace') {
    if (e.repeat || performance.now() - pausedAt < 400) return;
    if (inside) { inside = false; return drawMenu(); }
    if (G.state === 'menu') { chosen = 0; armed = null; return drawMenu(); }
    return resume();
  }
  if (up || down) {
    const d = down ? 1 : -1;
    if (inside) { row = (row + d + rowCount) % rowCount; sure = false; } else { chosen = (chosen + d + pages().length) % pages().length; armed = null; tone(600, 0.04, 'sine', 0.1); }
    return drawMenu();
  }
  const picked = () => $('pauseBody').querySelectorAll('.setting')[row];
  if (side && inside) return picked().change(side);
  if (side > 0 && pages()[chosen][0] === 'settings') return choose(chosen);
  if ((k === 'Enter' || k === 'Space') && !e.repeat && inside) return picked().run?.();
  if ((k === 'Enter' || k === 'Space') && !e.repeat && !inside) choose(chosen);
}
function title() {
  G.state = 'menu'; hush(); if (engineGain) engineGain.gain.value = 0; ac?.resume();
  showcase(); chosen = 0; inside = false; armed = null; sure = false; screen('menu'); drawMenu();
}
function showcase() { forget(); buildLevel(4); G.water = -7; me.g.visible = false; beacon.visible = false; lamps.forEach((l, i) => pool[i]?.position.copy(l)); }

/* ---------- the opening cutscene ---------- */
let film = null, bloomWas = 0;
function playIntro() {
  initAudio(); resize(); hush(); ac?.resume(); lock();
  film = makeFilm({ person, animate, weld, tone, rumble, env: scene.environment, play: (name) => {
    if (!ac || !clips[name]) return null;
    const src = ac.createBufferSource(); src.buffer = clips[name]; src.connect(voiceBus); src.start(); return src;
  } });
  G.state = 'film'; renderPass.scene = film.scene; screen('film');
  renderer.toneMappingExposure = 0.85; bloomWas = bloom.strength; bloom.strength = bloomWas * 0.35;
}
function skipFilm() {
  if (!film) return;
  film.end(); film = null; renderPass.scene = scene;
  renderer.toneMappingExposure = opts.bright / 100; bloom.strength = bloomWas;
  view = 0; G.savedAtStart = 0; begin(0);
}
function runFilm(dt) {
  const going = film.step(dt, camera, (text, fade) => { if ($('filmText').textContent !== text) $('filmText').textContent = text; $('filmFade').style.opacity = fade; });
  if (!going) skipFilm();
}
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function end(won, why) {
  G.state = 'over'; document.exitPointerLock?.();
  if (engineGain) engineGain.gain.value = 0;
  hush();
  const last_ = ending(story, G.saved);
  $('overTitle').textContent = won ? last_.title : 'Lost with the Meridian';
  $('overText').textContent = won ? last_.text : `${why} You had saved ${G.saved}.`;
  $('retry').hidden = won;
  screen('over'); $('hud').hidden = won; speak(won ? 'won' : 'lost');
}

/* ---------- the map ---------- */
const miniMap = $('map').getContext('2d');
function drawMap(spot, map = miniMap, W = 200, H = 128) {
  const k = Math.min(W / L.w, H / L.d), ox = (W - L.w * k) / 2, oz = (H - L.d * k) / 2, big = W / 200;
  const rect = (c, x, z, w, d) => { map.fillStyle = c; map.fillRect(ox + x * k, oz + z * k, Math.max(1, w * k), Math.max(1, d * k)); };
  const dot = (c, x, z, r = 2.5) => { map.fillStyle = c; map.beginPath(); map.arc(ox + x * k, oz + z * k, r * big * 0.8 + r * 0.2, 0, 7); map.fill(); };
  map.clearRect(0, 0, W, H); rect('#12252d', 0, 0, L.w, L.d);
  for (const p of L.platforms) rect('#1f4350', p.x, p.z, p.w, p.d);
  for (const s of L.stairs) for (let z = 0; z < s.d; z += 1.6) rect('#4a7f8f', s.x, s.z + z, s.w, 0.7);
  for (const s of solids) if (!s.off) rect('#8a7450', s.x, s.z, s.w, s.d);
  for (const p of people) if (p.state === 'waiting') dot('#ff8d7a', p.x, p.z);
  for (const r of rides) if (!P.driving || r !== quad) dot('#e04a3a', r.x, r.z, r.kind === 'bus' ? 5 : 3.5);
  if (spot) { map.strokeStyle = '#4ee39a'; map.lineWidth = 2 * big; map.beginPath(); map.arc(ox + spot.x * k, oz + spot.z * k, (5 + Math.sin(G.t * 5)) * big, 0, 7); map.stroke(); }
  map.save(); map.translate(ox + P.x * k, oz + P.z * k); map.rotate(-P.yaw); map.scale(big, big);
  map.fillStyle = '#fff'; map.beginPath(); map.moveTo(0, -6); map.lineTo(4, 4); map.lineTo(-4, 4); map.fill(); map.restore();
}

/* ---------- play ---------- */
let creak = 8, beat = 0, stepT = 0;
const spotV = new THREE.Vector3();
function update(dt) {
  G.t += dt; if (!L.sea && !L.island) G.water += G.rate * (L.rise ?? 1) * dt;
  if (!P.driving) P.yaw += ((keys.ArrowLeft ? 1 : 0) - (keys.ArrowRight ? 1 : 0)) * 2.2 * dt;
  P.yaw -= stick.rx * 2.8 * opts.stick / 100 * dt;
  P.pitch = clamp(P.pitch - stick.ry * 2 * opts.stick / 100 * (opts.invert ? -1 : 1) * dt, -1.3, 1.3);
  const jumping = keys.Space || stick.jump;
  const f = clamp((keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) + (P.driving ? stick.gas || -stick.ly : -stick.ly), -1, 1);
  const s = clamp((keys.KeyD || (P.driving && keys.ArrowRight) ? 1 : 0) - (keys.KeyA || (P.driving && keys.ArrowLeft) ? 1 : 0) + stick.lx, -1, 1);
  let depth = G.water - P.y, moving = false, run = false;
  if (P.driving) {
    const stalled = depth > 0.8, brake = jumping;
    const want = stalled || brake ? 0 : f * (f > 0 ? quad.top : 4);
    const old = quad.v;
    // gather speed gradually, brake hard, and coast when the pedal is released
    quad.v += clamp(want - quad.v, -1, 1) * Math.min(Math.abs(want - quad.v), (brake ? 16 : f ? (f * quad.v < 0 ? 13 : 6.5) : 3.5) * dt);
    quad.angle += (-s * 0.5 - quad.angle) * Math.min(1, dt * 8);
    const yaw = quad.yaw + quad.angle * clamp(quad.v / 2.6, -1.6, 1.6) * 1.9 * quad.turn / (1 + Math.max(0, Math.abs(quad.v) - 5) * 0.08) * dt;
    if (carFits(quad.x, quad.z, yaw, quad.y)) { P.yaw += yaw - quad.yaw; quad.yaw = yaw; }
    const x = quad.x - Math.sin(quad.yaw) * quad.v * dt, z = quad.z - Math.cos(quad.yaw) * quad.v * dt;
    if (carHits()) quad.v = 0;
    else if (carFits(x, z, quad.yaw, quad.y)) { quad.x = x; quad.z = z; }
    // already scraping a post: let the vehicle pull away from it
    else if (!carFits(quad.x, quad.z, quad.yaw, quad.y) && carFits(quad.x + (x - quad.x) * 20, quad.z + (z - quad.z) * 20, quad.yaw, quad.y)) { quad.x = x; quad.z = z; }
    else if (Math.abs(x - quad.x) > Math.abs(z - quad.z) * 0.35 && carFits(x, quad.z, quad.yaw, quad.y)) { quad.x = x; quad.v *= 1 - dt * 1.5; }
    else if (Math.abs(z - quad.z) > Math.abs(x - quad.x) * 0.35 && carFits(quad.x, z, quad.yaw, quad.y)) { quad.z = z; quad.v *= 1 - dt * 1.5; }
    else {
      if (Math.abs(quad.v) > 3) { tone(80, 0.3, 'square', 0.25, 35); quad.shake = 0.35; rumble(0.8, 250); }
      quad.v = Math.abs(quad.v) > 2 ? quad.v * -0.25 : 0;
    }
    quad.y = floorAt(quad.x, quad.z); P.x = quad.x; P.z = quad.z; P.y = quad.y;
    quad.shake = Math.max(0, quad.shake - dt);
    quad.body.rotation.z += (clamp(quad.angle * quad.v * quad.tilt, -0.5, 0.5) - quad.body.rotation.z) * Math.min(1, dt * 6);
    quad.body.rotation.x += ((quad.v - old) / Math.max(dt, 0.001) * 0.006 - quad.body.rotation.x) * Math.min(1, dt * 6);
    quad.body.position.y = Math.sin(G.t * 38) * (Math.min(Math.abs(quad.v), 8) * 0.0016 + quad.shake * 0.12);
    placeQuad();
    if (lowering && quad.boat) {
      const k = Math.min(1, lowering.t / LOWER), h = 5.6 * (1 - k * k * (3 - 2 * k)), before = lowering.t;
      lowering.t += dt; quad.v = 0;
      quad.g.position.y += h; P.y += h; quad.body.rotation.z += Math.sin(G.t * 2.3) * 0.05 * (1 - k);
      for (const r of lowering.ropes) { const top = 7.4, low = quad.g.position.y + 0.9; r.scale.y = Math.max(0.01, top - low); r.position.y = (top + low) / 2; r.visible = k < 1; }
      if (before === 0) tone(90, 2.8, 'sawtooth', 0.12, 55);
      if (lowering.t >= LOWER) { lowering.ropes.forEach((r) => (r.visible = false)); for (let i = -3; i <= 3; i++) for (const side of [-1.4, 1.4]) splash(quad.x + side, quad.z + i * 0.9, 16, 1.6); splashSound(0.6, 1); rumble(0.7, 350); lowering = null; }
    }
    for (const w of quad.wheels) w.rotation.x -= quad.v * dt / quad.wr;
    for (const w of quad.steer) w.rotation.y = quad.angle;
    if (stalled) say('The engine is flooded. Get off and climb.', 1);
  } else {
    moving = !!(f || s);
    if (P.stamina < 1) winded = true; else if (P.stamina > 25) winded = false;
    run = moving && f >= 0 && (keys.ShiftLeft || keys.ShiftRight || stick.run || tapRun) && !winded;
    const wade = depth > 1.1 ? (P.belt ? 0.75 : 0.55) : depth > 0.35 ? 0.75 : 1;
    const sp = (run ? 8.6 : 4.2) * wade * dt / Math.max(1, Math.hypot(f, s));
    const ease = Math.min(1, dt * (P.ground ? 16 : 3));
    P.vx += ((-Math.sin(P.yaw) * f + Math.cos(P.yaw) * s) * sp / dt - P.vx) * ease; P.vz += ((-Math.cos(P.yaw) * f - Math.sin(P.yaw) * s) * sp / dt - P.vz) * ease;
    const dx = P.vx * dt, dz = P.vz * dt;
    if (canWalk(P.x + dx, P.z)) P.x += dx; else P.vx = 0;
    if (canWalk(P.x, P.z + dz)) P.z += dz; else P.vz = 0;
    stepT -= dt;
    if (moving && P.ground && stepT < 0) { stepT = run ? 0.3 : 0.45; tone(depth > 0.1 ? 320 : 95, 0.09, depth > 0.1 ? 'sine' : 'triangle', 0.08, depth > 0.1 ? 90 : 60); }
  }
  P.stamina = clamp(P.stamina + (run ? -15 : 16) * dt, 0, 100);
  if (!P.driving) {
    const floor = L.sky && offShip(P.x, P.z) ? -30 : support(P.x, P.z, P.y);
    if (jumping && P.ground && G.water - floor <= 1.35 && !P.jumpHeld) { P.vy = G.water - floor > 0.5 ? 4.6 : 6.2; P.ground = false; tone(180, 0.15, 'sine', 0.12, 320); }
    P.jumpHeld = jumping;
    // stick to stairs on the way down instead of hopping off each step
    if (P.ground && P.y - floor < 0.4) P.y = floor;
    else {
      P.vy -= 15 * dt; P.y += P.vy * dt; P.ground = false;
      if (P.y <= floor) { if (P.vy < -3) { tone(90, 0.12, 'triangle', 0.25, 50); rumble(0.3, 90); } P.y = floor; P.vy = 0; P.ground = true; }
    }
    if (P.y <= floor) P.ground = true;
  }
  depth = G.water - P.y;
  if (P.y < -1.5 && !L.island) return end(false, 'You went over the rail into the freezing sea.');

  let want = 1.65 + (moving ? Math.sin(G.t * (run ? 13 : 9)) * 0.04 : 0);
  if (depth > 1.35 && !P.driving) want = Math.min(3.2, Math.max(want, P.belt || L.island ? depth + 0.28 : jumping && P.stamina > 0 ? depth + 0.15 : 0));
  if (jumping && depth > 1.35 && !P.belt && !L.island) P.stamina = Math.max(0, P.stamina - 30 * dt);
  eye += (want - eye) * Math.min(1, dt * 8);
  const under = depth > eye;
  P.breath = clamp(P.breath + (under ? -9 : 30) * dt, 0, 100);
  P.warmth -= (depth > 0.2 && !L.island ? Math.min(depth, 1.6) * (P.belt ? 0.8 : 1.5) : 0) * dt;

  me.g.position.set(P.x, P.driving ? P.y + (quad.boat ? 0.35 : 0.12) : P.y + Math.max(0, eye - 1.65), P.z);
  me.g.rotation.x = 0;
  me.g.rotation.y = P.driving ? quad.yaw : P.yaw; lifebelt.visible = P.belt;
  if (!P.driving) me.g.rotation.set(0, P.yaw, 0);
  sprinting = run && !P.driving; moved = moving;
  animate(me, dt, moving, P.driving, !P.ground && !P.driving && depth <= 1.2 ? P.vy : undefined);
  if (P.driving && !quad.boat) ride(me, quad);
  if (!P.driving && depth > 1.2) {
    // out of your depth: lean into it, arms sweeping and legs kicking
    const beat = G.t * (moving ? 6.5 : 3.2);
    me.torso.rotation.x = moving ? -0.75 : -0.15; me.head.rotation.x = moving ? 0.6 : 0.1;
    me.limbs.forEach((l) => {
      l.joint.rotation.x = l.leg ? 0.15 + Math.sin(beat + l.phase * 1.57) * 0.35 : 1.5 + Math.sin(beat) * 1.1;
      l.joint.rotation.z = l.leg ? 0 : Math.sign(l.x) * (0.35 + (Math.cos(beat) + 1) * 0.45);
      l.knee.rotation.x = l.leg ? -0.45 - Math.sin(beat + l.phase * 1.57) * 0.3 : 0.4;
    });
  }
  if (P.driving && !quad.boat) seats.forEach((p, i) => {
    const at = new THREE.Vector3(...quad.slots[i]).applyMatrix4(quad.g.matrixWorld);
    p.x = at.x; p.z = at.z; p.y = quad.y;
    p.p.g.position.copy(at); p.p.g.rotation.y = quad.yaw; animate(p.p, dt, false, true);
  });
    moveNpcs(dt);
  for (const p of [...people, ...npcs]) {
    if (p.state === 'aboard') { p.down = 0; continue; }
    p.down = Math.max(0, p.down - dt);
  }
  companions(dt);
  for (const p of people) if (p.state === 'waiting' || p.state === 'saved') {
    const g = p.p.g; g.position.y = Math.max(floorAt(p.x, p.z), G.water - 1.3);
    animate(p.p, dt, false);
    if (!p.down) g.rotation.y = Math.atan2(g.position.x - P.x, g.position.z - P.z);
    if (p.state === 'waiting' && !p.p.act) p.p.limbs[0].joint.rotation.z = -2.6 + Math.sin(G.t * 6) * 0.35;
  }
  for (const p of bystanders) animate(p, dt, false);

  moveDebris(dt);
  bodies(dt);
  chaos(dt);
  helperCars(dt);
  seaRescue(dt);
  for (const i of items) if (!i.used && i.type !== 'lever' && Math.hypot(i.x - P.x, i.z - P.z) < 1.6 && Math.abs(i.y - P.y) < 1.3) take(i);
  for (const l of lifts) {
    const rider = !P.driving && P.x >= l.x && P.x <= l.x + l.w && P.z >= l.z && P.z <= l.z + l.d && Math.abs(P.y - l.y) < 0.3;
    l.y += clamp(l.goal - l.y, -2 * dt, 2 * dt); l.g.position.y = l.y;
    if (rider) P.y = l.y;
  }
  for (const e of escalators) {
    for (let i = 0; i < e.count; i++) {
      const k = ((i + G.t * 2.2 / 0.45) % e.count) / e.count;
      e.steps[i].position.set(e.x + e.w / 2, e.from + (e.to - e.from) * k, e.z + e.d - e.d * k);
    }
    // carried upward while standing on it
    if (!P.driving && P.ground && P.x > e.x && P.x < e.x + e.w && P.z > e.z + 0.05 && P.z <= e.z + e.d && canWalk(P.x, P.z - 2.4 * dt)) { P.z -= 2.4 * dt; P.y = floorAt(P.x, P.z); }
  }
  sun.position.set(P.x + 6, P.y + 16, P.z + 9); sun.target.position.set(P.x, P.y, P.z);
  placeCamera(dt);
  if (jolt > 0) { camera.position.x += (Math.random() - 0.5) * jolt * 0.09; camera.position.y += (Math.random() - 0.5) * jolt * 0.09; }
  $('under').style.opacity = camera.position.y < G.water ? 1 : 0;
  for (const d of doors) {
    const goal = d.open ? 1 : 0; if (d.lift === goal) continue;
    d.lift = d.open ? Math.min(1, d.lift + dt * 1.8) : Math.max(0, d.lift - dt * 1.8);
    const eased = 1 - (1 - d.lift) ** 3;
    if (d.type === 'wood') d.leaf.position.x = -eased * (d.w - 0.3);
    else d.leaf.scale.x = 1 - eased * 0.91;
  }
  for (const i of items) if (!i.used && i.type !== 'lever') { i.g.rotation.y += dt * 1.4; i.g.position.y = Math.max(i.y, Math.min(G.water - 0.8, i.y + 1.4)) + Math.sin(G.t * 2) * 0.05; }
  let fanNear = 0;
  for (const fan of fans) {
    const wet = G.water > fan.root.position.y - 0.6;
    if (wet) fan.speed *= 1 - dt; else fanNear = Math.max(fanNear, 1 - Math.hypot(fan.root.position.x - P.x, fan.root.position.z - P.z) / 7);
    fan.rotor.rotation.z += fan.speed * dt;
    fan.root.visible = view !== 3 || fan.root.position.y < P.y + 3.5;
  }
  if (hum) { hum.gain.value = fanNear * 0.04; engineGain.gain.value = P.driving && !quad.boat && depth < 0.8 ? 0.12 : 0; engine.frequency.value = 42 + Math.abs(quad?.v || 0) * 9; }

  const near = lamps.slice().sort((a, b) => a.distanceToSquared(camera.position) - b.distanceToSquared(camera.position));
  const flicker = !L.sky && G.t > 40 && Math.sin(G.t * 3.1) * Math.sin(G.t * 7.7) > 0.85 ? 0.4 : 1;
  pool.forEach((l, i) => { l.intensity = near[i] ? 20 * flicker * (jolt > 0 && Math.random() < 0.45 ? 0.15 : 1) : 0; if (near[i]) l.position.copy(near[i]); });

  if (!L.island && (creak -= dt) < 0) { creak = 25 + Math.random() * 20; tone(60 + Math.random() * 40, 1.8, 'sawtooth', 0.06, 35); }
  if ((P.warmth < 30 || P.breath < 40) && (beat -= dt) < 0) { beat = 0.8; tone(55, 0.15, 'sine', 0.5, 35); }
  if (rush) rush.gain.value = under ? 1.2 : 0.12 + clamp(depth / 2, 0, 1) * 0.6;

  // goal marker: a column of light, plus an arrow and distance on screen
  const spot = goalSpot(), el = $('guide');
  beacon.visible = !!spot; el.hidden = !spot;
  if (spot) {
    beacon.position.set(spot.x, spot.y + 7, spot.z);
    const dx = spot.x - P.x, dz = spot.z - P.z;
    $('arrow').style.transform = `rotate(${Math.atan2(dx * Math.cos(P.yaw) - dz * Math.sin(P.yaw), -dx * Math.sin(P.yaw) - dz * Math.cos(P.yaw))}rad)`;
    $('dist').textContent = Math.round(Math.hypot(dx, dz)) + ' m' + (spot.y - P.y > 1 && !L.island ? ' · upstairs' : '');
  }
  const t = target(), use = $('use');
  if (t && !t.quiet) spotV.set(t.x, t.y + 1.45, t.z).project(camera);
  use.hidden = !t || t.quiet || spotV.z > 1;
  if (!use.hidden) {
    use.style.left = clamp((spotV.x + 1) * 50, 12, 88) + '%'; use.style.top = clamp((1 - spotV.y) * 50, 24, 76) + '%';
    $('useName').textContent = t.name; $('useAct').textContent = t.act;
  }
  $('prompt').textContent = depth > 1.35 && !P.belt && !L.island ? `Hold ${padInUse ? 'A' : 'Space'} to tread water` : '';

  if (depth > 0.15) speak('water', 1e9);
  if (under && P.breath < 45) speak('air', 20);
  if (L.sea && P.z < 90) speak('land', 1e9);
  if ((msgT -= dt) < 0) { const next = queue.shift(); if (next) say(...next); else $('msg').textContent = ''; }
  for (const k of ['warmth', 'breath', 'stamina']) $(k).style.width = Math.max(0, P[k]) + '%';
  $('time').textContent = clock(G.t);
  $('waterInfo').textContent = L.island ? `Supplies ${story.supplies}` : L.sea ? `Island ${Math.max(0, Math.round(P.z - 14))} m ahead` : depth < 0 ? `Water ${(-depth).toFixed(1)} m below you` : `Water around you: ${depth.toFixed(1)} m`;
  drawMap(spot);
  updateExtras(dt);
  checkGoal();
  if (G.state === 'play') {
    if (P.warmth <= 0) end(false, 'The freezing water took your strength.');
    else if (P.breath <= 0) end(false, 'You ran out of air.');
  }
}

/* ---------- gamepad ---------- */
const stick = { lx: 0, ly: 0, rx: 0, ry: 0, gas: 0, run: false, jump: false };
let padInUse = false, before = [], repeatAt = 0, heldDir = '';
function gamepad(evenIfOff) {
  if (!opts.padOn && !evenIfOff) return null;
  return [...(navigator.getGamepads?.() || [])].find((g) => g && g.connected) || null;
}
function rumble(strength, ms) {
  if (!opts.rumble || !padInUse) return;
  gamepad()?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength * 0.6 })?.catch?.(() => {});
}
function device(pad) {
  if (padInUse === pad) return;
  padInUse = pad;
  $('useKey').textContent = pad ? 'X' : 'E';
  if (G.state === 'pause' || G.state === 'menu') drawMenu();
}
const press = (code) => menuKey({ code, repeat: false, preventDefault() {} });
const press_ = (code) => choiceKey({ code, repeat: false, preventDefault() {} });
function pollPad(now) {
  const g = gamepad();
  Object.assign(stick, { lx: 0, ly: 0, rx: 0, ry: 0, gas: 0, run: false, jump: false });
  if (!g) { before = []; return; }
  const down = g.buttons.map((b) => b.pressed || b.value > 0.5), was = before, hit = (i) => down[i] && !was[i];
  const axis = (v = 0) => (Math.abs(v) < 0.18 ? 0 : (v - Math.sign(v) * 0.18) / 0.82);
  const lx = axis(g.axes[0]), ly = axis(g.axes[1]), rx = axis(g.axes[2]), ry = axis(g.axes[3]);
  if (down.some(Boolean) || lx || ly || rx || ry) device(true);
  before = down;
  if (G.state === 'play') {
    Object.assign(stick, { lx: clamp(lx + (down[15] ? 1 : 0) - (down[14] ? 1 : 0), -1, 1), ly: clamp(ly + (down[13] ? 1 : 0) - (down[12] ? 1 : 0), -1, 1), rx, ry, gas: (g.buttons[7]?.value || 0) - (g.buttons[6]?.value || 0), run: !!(down[4] || down[10]), jump: !!down[0] });
    if (hit(2)) interact(); else if (hit(1)) whistle(); else if (hit(3)) cycleView(); else if (hit(5)) honk(); else if (hit(9) || hit(8)) pause();
    return;
  }
  if (G.state === 'film') { if (hit(0) || hit(9)) skipFilm(); return; }
  if (G.state === 'choice') { if (hit(12) || hit(13) || (Math.abs(ly) > 0.6 && !heldDir)) press_('ArrowDown'); heldDir = Math.abs(ly) > 0.6 ? 'y' : ''; if (hit(0)) press_('Enter'); return; }
  if (G.state === 'menu' && hit(9)) return playIntro();
  if (G.state === 'over') { if (hit(0) || hit(9)) ($('retry').hidden ? $('again') : $('retry')).click(); return; }
  // in the pause menu: one step per push, repeating while held
  const dir = down[12] || ly < -0.6 ? 'ArrowUp' : down[13] || ly > 0.6 ? 'ArrowDown' : down[14] || lx < -0.6 ? 'ArrowLeft' : down[15] || lx > 0.6 ? 'ArrowRight' : '';
  if (dir && (dir !== heldDir || now > repeatAt)) { repeatAt = now + (dir !== heldDir ? 380 : 140); press(dir); }
  heldDir = dir;
  if (hit(9)) press('KeyP'); else if (hit(0)) press('Enter'); else if (hit(1)) press('Escape');
}
addEventListener('gamepadconnected', () => { if (G.state === 'play') say('Controller connected.', 2.5); if (G.state === 'pause' || G.state === 'menu') drawMenu(); });
addEventListener('gamepaddisconnected', () => { device(false); if (G.state === 'play') pause(); else if (G.state === 'pause' || G.state === 'menu') drawMenu(); });
addEventListener('mousemove', (e) => { if (Math.abs(e.movementX) + Math.abs(e.movementY) > 4) device(false); });

const rain = makeRain(1600, 46); scene.add(rain);
let flashIn = 5, flash = 0;
const LOWER = 3.6;
let lowering = null, sprinting = false, moved = false, wet = false, ringIn = 0, wakeIn = 0, rainIn = 0, pours = [], pourLevel = null;
let hiss = null;
function splashSound(vol, dur) {
  if (!ac) return;
  if (!hiss) { hiss = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const src = ac.createBufferSource(), band = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime;
  src.buffer = hiss; band.type = 'bandpass'; band.Q.value = 0.8; band.frequency.setValueAtTime(1800, t); band.frequency.exponentialRampToValueAtTime(350, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(band).connect(g).connect(ambBus); src.start(t, Math.random() * 0.4, dur);
}
function splash(x, z, n, power) {
  spray.burst(x, G.water, z, n, power); addRipple(x, z, Math.min(1.4, 0.4 + power * 0.4));
}
function buildPours() {
  pours = []; pourLevel = world;
  if (L.sky) return;
  for (const [x, z, turn] of [[L.w * 0.22, 0.02, 0], [L.w * 0.52, L.d - 0.02, Math.PI], [L.w * 0.8, 0.02, 0]]) {
    const p = makePour(); p.mesh.position.set(x, 0, z); p.mesh.rotation.y = turn; world.add(p.mesh);
    pours.push({ ...p, x, z: z + (turn ? -1.19 : 1.19), in: 0, age: 0 });
  }
}
function splashes(dt) {
  if (!L || film) return;
  if (pourLevel !== world) buildPours();
  for (const p of pours) {
    const floor = floorAt(p.x, p.z), base = Math.max(floor, G.water);
    p.mesh.visible = base < 2.3; p.set(2.6, base); p.u.time.value = performance.now() / 1000;
    if (G.state === 'play') p.age += dt;
    p.u.spread.value = Math.min(5.5, 1.1 + p.age * 0.6); p.u.deep.value = G.water > floor ? 1 : 0;
    if (p.mesh.visible && (p.in -= dt) < 0) {
      p.in = 0.09;
      spray.burst(p.x, base, p.z, 4, 0.7);
      if (G.water > floor && Math.random() < 0.6) addRipple(p.x + (Math.random() - 0.5) * 0.6, p.z, 0.8);
    }
  }
  if (G.state !== 'play') return;
  // you: a splash going in, rings as you wade or swim
  const depth = G.water - P.y, inside = !P.driving && depth > 0.04 && P.y < G.water;
  if (inside && !wet) { const hard = P.vy < -2 || !P.ground; splash(P.x, P.z, hard ? 70 : 22, hard ? 1.8 : 0.9); splashSound(hard ? 0.5 : 0.2, hard ? 0.7 : 0.35); }
  wet = inside;
  if (inside && depth < 2.6 && (ringIn -= dt) < 0) {
    ringIn = moved ? (sprinting ? 0.11 : 0.2) : 0.8;
    addRipple(P.x, P.z, moved ? 0.9 : 0.35);
    if (moved) { spray.burst(P.x, G.water, P.z, sprinting ? 14 : 4, sprinting ? 1.1 : 0.6); if (sprinting || Math.random() < 0.4) splashSound(sprinting ? 0.14 : 0.05, 0.25); }
  }
  // the boat's wake, people in the water and anyone wading
  if ((wakeIn -= dt) < 0) {
    wakeIn = 0.14;
    if (quad?.boat && P.driving && Math.abs(quad.v) > 0.5) addRipple(quad.x + Math.sin(quad.yaw) * 2.6, quad.z + Math.cos(quad.yaw) * 2.6, 1.1);
    for (const b of rescuers) if (Math.abs(b.v) > 0.8 && Math.random() < 0.3) addRipple(b.x + Math.sin(b.yaw) * 2.6, b.z + Math.cos(b.yaw) * 2.6, 0.8);
    const w = swimmers[Math.floor(Math.random() * swimmers.length)];
    if (w && Math.hypot(w.x - P.x, w.z - P.z) < 45) { splash(w.x, w.z, 8, 0.6); }
    for (const c of [...crowd, ...npcs, ...people]) if (c.y < G.water - 0.05 && Math.random() < 0.08 && Math.hypot(c.x - P.x, c.z - P.z) < 25) addRipple(c.x, c.z, 0.6);
  }
  // raindrops on the water around you
  if (L.sky && !L.island) for (rainIn -= dt; rainIn < 0; rainIn += 0.06) addRipple(camera.position.x + (Math.random() - 0.5) * 22, camera.position.z + (Math.random() - 0.5) * 22, 0.3, true);
}
function weather(dt) {
  const storm = !film && !!L?.sky && !L.island;
  rain.visible = storm;
  sky.u.time.value = performance.now() / 1000; sky.mesh.position.copy(camera.position);
  const boating = !!quad?.boat && P.driving && G.state === 'play' && Math.abs(quad.v) > 1.5;
  spray.step(dt, boating ? quad.g.position : null, quad?.yaw || 0, quad?.v || 0, G.water || 0);
  if (!storm) { sky.u.flash.value = waterU.flash.value = 0; return; }
  rain.userData.fall(dt, camera.position);
  if ((flashIn -= dt) < 0) { flashIn = 6 + Math.random() * 12; flash = 0.5; setTimeout(() => { if (G.state === 'play') tone(52, 2.6, 'sawtooth', 0.2, 22); }, 500 + Math.random() * 900); }
  flash = Math.max(0, flash - dt);
  const lit = flash > 0.35 || (flash > 0.1 && flash < 0.2);
  hemi.intensity = 0.6 + (lit ? 3.5 : 0); sky.u.flash.value = waterU.flash.value = lit ? 1 : 0;
}
let prev = performance.now(), frames = 0, since = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - prev) / 1000); prev = now;
  frames++; if (now - since > 500) { $('fps').textContent = `${Math.round(frames * 1000 / (now - since))} fps`; frames = 0; since = now; }
  pollPad(now);
  if (G.state === 'play') update(dt);
  if (G.state === 'film') runFilm(dt);
  if (G.state === 'rescue') runRescue(dt);
  weather(dt);
  if (G.state === 'menu') { camera.position.set(14 + Math.sin(now / 5000) * 3, 6, 24); camera.rotation.set(-0.16, -1.45 + Math.sin(now / 9000) * 0.4, 0); }
  waterU.time.value = now / 1000; if (!film) water.position.y = G.water;
  // the sea travels with you, so there is never an edge to it
  water.position.x = Math.round(camera.position.x / 2) * 2; water.position.z = Math.round(camera.position.z / 2) * 2;
  // a wider view while sprinting gives the sense of speed
  const fov = G.state === 'play' && sprinting ? 85 : 75;
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 7); camera.updateProjectionMatrix(); }
  splashes(dt);
  if (opts.glow) composer.render(); else renderer.render(film ? film.scene : scene, camera);
  requestAnimationFrame(frame);
}
$('skip').onclick = skipFilm;
$('again').onclick = () => { view = 0; G.savedAtStart = 0; begin(0); };
$('retry').onclick = () => begin(G.frontier, true);
apply(); title();
requestAnimationFrame(frame);
// F11 switches full screen inside the Windows app
addEventListener('keydown', async (e) => {
  const win = window.__TAURI__?.window.getCurrentWindow();
  if (!win || e.code !== 'F11') return;
  e.preventDefault();
  win.setFullscreen(!(await win.isFullscreen()));
});
