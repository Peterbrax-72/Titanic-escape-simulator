import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { std, MAT } from './kit.js';

/* ---------- people: shaped bodies, varied faces and hair, and how they move ---------- */
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const part = (geo, mat, x, y, z, parent) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; };
const skins = [0xd9a67e, 0xc08a66, 0xa26f4c, 0x7d5238, 0xe2b695].map((color) => std({ color, roughness: 0.62, metalness: 0 }));
const STYLES = { you: [0x1b2f52, 0x101a30, 0x3a2418, 1], woman: [0x8c2f39, 0x5a1f28, 0x3a2418, 0.96], child: [0x3f7a5a, 0x39302a, 0x7a5a2a, 0.68], oldman: [0x5b5b60, 0x30302e, 0xd8d8d8, 0.96], crew: [0x1d2a44, 0x161c2b, 0x201610, 1.03], man: [0x7a5a34, 0x33281c, 0x2a1a10, 1] };
const WARDROBE = { woman: [0x8c2f39, 0x2f4a63, 0x5b3a5e, 0x3f5c48], man: [0x7a5a34, 0x4a4f57, 0x5a3f33, 0x36485c], child: [0x3f7a5a, 0x9a6a2c, 0x3d5c86], oldman: [0x5b5b60, 0x4d4436, 0x2f3b47] };
const hairs = [0x1c120c, 0x3a2418, 0x6b4526, 0x9a7040, 0x151515].map((color) => std({ color, roughness: 0.85 }));
const lips = std({ color: 0x9a564c, roughness: 0.5 }), iris = std({ color: 0x2a1c14, roughness: 0.25 }), cork = std({ color: 0xd8d0b8, roughness: 0.9 });
const shirt = std({ color: 0xe8e4da, roughness: 0.85 }), leather = std({ color: 0x17110d, roughness: 0.4, metalness: 0.1 });
let dressed = 0, born = 0;
const worn = std({ vertexColors: true, roughness: 0.72, metalness: 0.04 });

// bakes a part's colours into its points, so each moving part of a person is a single draw
function bake(group) {
  const list = [];
  for (const m of group.children.filter((c) => c.isMesh)) {
    m.updateMatrix();
    const geo = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrix);
    const n = geo.attributes.position.count, col = new Float32Array(n * 3), { r, g, b } = m.material.color;
    for (let i = 0; i < n; i++) col.set([r, g, b], i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    list.push(geo); group.remove(m); m.geometry.dispose();
  }
  group.add(new THREE.Mesh(mergeGeometries(list), worn));
}

// one mesh per material on each joint keeps a crowd cheap to draw
export function weld(group) {
  const sets = new Map();
  for (const m of group.children.filter((c) => c.isMesh)) {
    m.updateMatrix();
    const geo = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrix);
    (sets.get(m.material) || sets.set(m.material, []).get(m.material)).push(geo);
    group.remove(m);
  }
  for (const [mat, list] of sets) group.add(new THREE.Mesh(mergeGeometries(list), mat));
}
// a smooth rounded solid of revolution from [radius, height] pairs
const turned = (pairs, depth = 1, n = 18) => new THREE.LatheGeometry(pairs.map(([r, y]) => new THREE.Vector2(r, y)), n).scale(1, 1, depth);

export function person(style) {
  const [base, t, h, size] = STYLES[style], id = born++;
  // passengers own more than one coat colour between them
  const c = WARDROBE[style] ? WARDROBE[style][id % WARDROBE[style].length] : base;
  const coat = std({ color: c, roughness: 0.88 }), legs = std({ color: t, roughness: 0.92 });
  const hero = style === 'you', skin = skins[hero ? 1 : id % skins.length];
  const hair = style === 'oldman' ? std({ color: h, roughness: 0.8 }) : hero ? hairs[1] : hairs[id % hairs.length];
  const lady = style === 'woman', g = new THREE.Group(), torso = new THREE.Group(), head = new THREE.Group(), limbs = [];
  torso.position.y = 0.82; g.add(torso);
  const ball = (r, mat, x, y, z, to, sx = 1, sy = 1, sz = 1, w = 14, hh = 10) => part(new THREE.SphereGeometry(r, w, hh).scale(sx, sy, sz), mat, x, y, z, to);

  // trunk: hips, waist, chest and sloping shoulders in one line
  const waist = lady ? 0.15 : 0.17, chest = lady ? 0.205 : 0.235;
  part(turned([[0.001, -0.06], [0.14, -0.04], [0.19, 0.05], [waist + 0.015, 0.14]], 0.74), legs, 0, 0, 0, torso);
  part(turned([[waist + 0.015, 0.11], [waist, 0.2], [chest - 0.015, 0.36], [chest, 0.47], [chest - 0.02, 0.55], [0.15, 0.61], [0.07, 0.645], [0.001, 0.65]], 0.7), coat, 0, 0, 0, torso);
  for (const s of [-1, 1]) ball(0.074, coat, s * (chest - 0.025), 0.555, 0, torso, 1.45, 0.72, 0.95);
  part(new THREE.TorusGeometry(waist + 0.018, 0.011, 6, 24).rotateX(Math.PI / 2).scale(1, 1, 0.74), leather, 0, 0.125, 0, torso);
  part(box(0.045, 0.035, 0.012, 0, 0, 0), MAT.brass, 0, 0.125, -(waist + 0.022) * 0.76, torso);
  // neck, shirt front and collar
  part(new THREE.CylinderGeometry(0.058, 0.068, 0.14, 14), skin, 0, 0.69, 0, torso);
  const front = new THREE.Shape(); front.moveTo(-0.055, 0.14); front.lineTo(0.055, 0.14); front.lineTo(0, -0.04);
  part(new THREE.ShapeGeometry(front).rotateY(Math.PI), shirt, 0, 0.5, -0.172, torso).rotation.x = 0.12;
  for (const s of [-1, 1]) part(box(0.07, 0.028, 0.02, 0, 0, 0), shirt, s * 0.04, 0.645, -0.075, torso).rotation.set(-0.35, s * 0.35, s * 0.45);

  // head: its own joint so people can look around
  head.position.set(0, 0.75, 0); torso.add(head);
  const skull = new THREE.SphereGeometry(0.138, 24, 18), at = skull.attributes.position;
  const jaw = lady || style === 'child' ? 0.3 : 0.2;
  for (let i = 0; i < at.count; i++) {
    const y = at.getY(i) / 0.138, low = Math.max(0, -y - 0.1);
    at.setXYZ(i, at.getX(i) * (0.92 - low * jaw), at.getY(i) * 1.12, at.getZ(i) * (0.98 - low * 0.12) - low * 0.01);
  }
  skull.computeVertexNormals();
  part(skull, skin, 0, 0.09, 0, head);
  for (const x of [-0.046, 0.046]) {
    ball(0.019, MAT.white, x, 0.1, -0.12, head, 1.15, 0.72, 0.55, 10, 8);
    ball(0.0095, iris, x, 0.1, -0.131, head, 1, 1, 0.6, 8, 6);
    part(new THREE.CapsuleGeometry(0.006, 0.04, 2, 6).rotateZ(Math.PI / 2 + Math.sign(x) * 0.1), hair, x, 0.132, -0.128, head);
  }
  part(new THREE.CylinderGeometry(0.008, 0.02, 0.065, 8).rotateX(-0.28), skin, 0, 0.077, -0.138, head);
  ball(0.017, skin, 0, 0.05, -0.138, head, 1.15, 0.8, 0.9, 10, 8);
  part(new THREE.CapsuleGeometry(0.008, 0.032, 2, 8).rotateZ(Math.PI / 2), lips, 0, 0.012, -0.124, head);
  for (const x of [-0.128, 0.128]) ball(0.03, skin, x, 0.085, 0.004, head, 0.45, 1, 0.7, 10, 8);
  // hair: a cap that follows the skull, then the cut
  const bald = style === 'oldman' && id % 2 === 0;
  const cap = (r, from, len, tilt) => part(new THREE.SphereGeometry(r, 24, 14, 0, Math.PI * 2, from, len).scale(0.96, 1.12, 1.02).rotateX(tilt), hair, 0, 0.094, 0.006, head);
  if (bald) part(new THREE.TorusGeometry(0.118, 0.026, 8, 24, Math.PI * 1.25).rotateX(Math.PI / 2).rotateY(Math.PI * 1.12), hair, 0, 0.08, 0.012, head);
  else cap(0.148, 0, Math.PI * 0.46, 0.42);
  if (lady) {
    cap(0.15, 0, Math.PI * 0.55, 0.62);
    if (id % 2) ball(0.075, hair, 0, 0.13, 0.15, head);
    else for (const x of [-0.085, 0, 0.085]) part(new THREE.CapsuleGeometry(0.052, 0.17, 3, 10), hair, x, -0.01, 0.095 - Math.abs(x) * 0.2, head);
  }
  if (style === 'child') for (let i = 0; i < 5; i++) ball(0.045, hair, (i - 2) * 0.042, 0.215 - Math.abs(i - 2) * 0.012, -0.055, head, 1, 0.8, 1, 8, 6);
  if (style === 'oldman') { part(new THREE.CapsuleGeometry(0.016, 0.055, 3, 8).rotateZ(Math.PI / 2), hair, 0, 0.032, -0.132, head); ball(0.06, hair, 0, -0.042, -0.072, head, 1.2, 0.9, 0.7); }
  let skirt = null;
  if (lady) { skirt = part(turned([[0.155, 0.12], [0.2, -0.05], [0.29, -0.3], [0.37, -0.53]], 0.86, 24), coat, 0, 0.82, 0, g); coat.side = THREE.DoubleSide; }
  if (style === 'crew') {
    part(turned([[0.14, 0], [0.165, 0.055], [0.15, 0.085], [0.001, 0.095]], 1, 22), coat, 0, 0.19, 0.008, head);
    part(new THREE.CylinderGeometry(0.11, 0.11, 0.014, 20, 1, false, Math.PI / 2, Math.PI), leather, 0, 0.19, -0.09, head);
    part(box(0.05, 0.035, 0.012, 0, 0, 0), MAT.brass, 0, 0.235, -0.15, head);
    for (const s of [-1, 1]) part(box(0.11, 0.018, 0.065, 0, 0, 0), MAT.brass, s * 0.24, 0.6, 0, torso).rotation.z = -s * 0.25;
  }
  if (style === 'man' && id % 3 === 0 || style === 'oldman' && bald) { part(turned([[0.15, 0], [0.145, 0.04], [0.1, 0.07], [0.001, 0.082]], 1.06, 20), legs, 0, 0.19, 0.01, head); part(new THREE.CylinderGeometry(0.105, 0.105, 0.016, 16, 1, false, Math.PI / 2, Math.PI), legs, 0, 0.193, -0.09, head); }

  if (!hero && style !== 'crew' && dressed++ % 2 === 0) {
    // cork lifejacket, the kind issued aboard
    for (const z of [-0.18, 0.18]) {
      for (const x of [-0.12, 0, 0.12]) for (const y of [0.24, 0.39]) part(new THREE.CapsuleGeometry(0.042, 0.055, 3, 8).scale(1.2, 1, 0.65), cork, x, y, z, torso);
      part(box(0.39, 0.03, 0.03, 0, 0, 0), MAT.dark, 0, 0.315, z, torso);
    }
    for (const x of [-0.13, 0.13]) part(box(0.05, 0.035, 0.36, 0, 0, 0), cork, x, 0.625, 0, torso);
  } else {
    for (let i = 0; i < 4; i++) ball(0.015, MAT.brass, 0, 0.19 + i * 0.09, -(waist + i * 0.02) * 0.72 - 0.008, torso, 1, 1, 0.6, 8, 6);
    for (const s of [-1, 1]) part(box(0.085, 0.014, 0.014, 0, 0, 0), legs, s * 0.11, 0.41, -0.158, torso).rotation.y = s * 0.45;
  }

  for (const [x, y, len, mat, arm, phase] of [[-0.275, 0.55, 0.28, coat, true, 1], [0.275, 0.56, 0.28, coat, true, -1], [-0.12, 0.82, 0.37, legs, false, -1], [0.12, 0.82, 0.37, legs, false, 1]]) {
    const joint = new THREE.Group(), knee = new THREE.Group(); joint.position.set(x, y, 0); knee.position.y = -len; (arm ? torso : g).add(joint); joint.add(knee);
    if (arm) {
      part(turned([[0.001, -len], [0.052, -len], [0.06, -len * 0.5], [0.074, -0.04], [0.062, 0.025], [0.001, 0.045]], 1, 14), mat, 0, 0, 0, joint);
      ball(0.053, mat, 0, 0, 0, knee);
      part(turned([[0.001, -len + 0.035], [0.042, -len + 0.035], [0.047, -len * 0.55], [0.053, -0.03], [0.001, 0.02]], 1, 14), mat, 0, 0, 0, knee);
      part(new THREE.CylinderGeometry(0.046, 0.048, 0.03, 14), shirt, 0, -len + 0.035, 0, knee);
      ball(0.044, skin, 0, -len - 0.02, 0, knee, 0.85, 1.2, 0.6);
      for (let f = -1.5; f <= 1.5; f++) part(new THREE.CapsuleGeometry(0.0095, 0.04, 2, 6), skin, f * 0.018, -len - 0.072, -0.006, knee);
      part(new THREE.CapsuleGeometry(0.012, 0.035, 2, 6).rotateZ(Math.sign(x) * 0.6), skin, -Math.sign(x) * 0.045, -len - 0.025, -0.012, knee);
    } else {
      part(turned([[0.001, -len], [0.07, -len], [0.08, -len * 0.65], [0.104, -0.08], [0.095, 0.02], [0.001, 0.06]], 1, 14), mat, 0, 0, 0, joint);
      ball(0.07, mat, 0, 0, 0, knee);
      part(turned([[0.001, -len + 0.01], [0.056, -len + 0.01], [0.06, -len * 0.75], [0.078, -len * 0.3], [0.07, 0], [0.001, 0.03]], 1, 14), mat, 0, 0, 0, knee);
      part(new THREE.CylinderGeometry(0.062, 0.072, 0.09, 14), leather, 0, -len + 0.035, 0, knee);
      part(new THREE.CapsuleGeometry(0.066, 0.13, 4, 12).rotateX(Math.PI / 2).scale(1, 0.72, 1), leather, 0, -len - 0.022, -0.052, knee);
      part(box(0.125, 0.018, 0.24, 0, 0, 0), MAT.dark, 0, -len - 0.065, -0.05, knee);
    }
    bake(knee); bake(joint);
    limbs.push({ joint, knee, len, x, y, phase, leg: !arm });
  }
  bake(head); bake(torso);
  g.scale.setScalar(size);
  return { g, torso, head, limbs, skirt, act: null, t: id * 1.7, gait: 0, pace: 0, clock: id * 2.3, habit: hero ? 0 : id % 4 };
}

/* ---------- falling, sitting on the deck and getting back up ---------- */
// h: hip height, z: hips moved back, t: trunk (+ leans back), al/bl: left thigh and knee, ar/br: right,
// xl/xr: arms (+ forward), el/er: elbows, head: chin (- tucks in)
const STAND = { h: 0.82, z: 0, t: 0, al: 0, bl: -0.02, ar: 0, br: -0.02, xl: 0.04, xr: 0.04, el: 0.16, er: 0.16, head: 0 };
const FLOOR = { h: 0.2, z: 0.2, t: 0.22, al: 2.25, bl: -1.95, ar: 2.05, br: -1.7, xl: 0.75, xr: 0.6, el: 0.7, er: 0.85, head: -0.35 };
const KNEEL = { h: 0.46, z: 0.04, t: -0.5, al: 1.45, bl: -1.55, ar: -0.1, br: -1.5, xl: 1.0, xr: 0.85, el: 0.5, er: 0.6, head: 0.25 };
const BENT = { h: 0.67, z: 0.08, t: -0.75, al: 0.75, bl: -1.05, ar: 0.2, br: -0.55, xl: 0.95, xr: 0.7, el: 0.35, er: 0.4, head: 0.4 };
// each step: [seconds to get there, pose, falls under its own weight]
const getUp = [[0.55, KNEEL], [0.45, BENT], [0.55, STAND]];
const MOVES = {
  // knocked backwards: reel, land on your seat, roll onto your back, sit up, kneel, push off
  back: (hold) => [
    [0.18, { h: 0.75, z: 0.1, t: 0.35, al: 0.35, bl: -0.45, ar: -0.2, br: -0.3, xl: 1.4, xr: 1.0, el: 0.6, er: 0.9, head: -0.2 }],
    [0.3, { h: 0.2, z: 0.32, t: 0.55, al: 1.6, bl: -0.6, ar: 1.35, br: -1.0, xl: -0.7, xr: -0.55, el: 0.2, er: 0.25, head: -0.45 }, true],
    [0.28, { h: 0.17, z: 0.36, t: 1.45, al: 1.62, bl: -0.2, ar: 1.85, br: -1.2, xl: 0.25, xr: 0.6, el: 0.35, er: 0.6, head: -0.15 }, true],
    [hold, {}],
    [0.6, FLOOR], ...getUp],
  // tripped while running: down on the knees, catch yourself on your hands, push back up
  front: (hold) => [
    [0.18, { h: 0.73, t: -0.55, al: -0.35, bl: -0.7, ar: 0.6, br: -0.8, xl: 1.3, xr: 1.7, el: 0.4, er: 0.2, head: 0.3 }],
    [0.22, { h: 0.45, t: -0.85, al: 0.35, bl: -1.9, ar: 0.55, br: -2.0, xl: 1.7, xr: 1.9, el: 0.3, er: 0.3 }, true],
    [0.18, { h: 0.42, z: 0.15, t: -1.42, al: 0.02, bl: -1.55, ar: 0.1, br: -1.6, xl: 1.42, xr: 1.45, el: 0.05, er: 0.05, head: 0.9 }, true],
    [hold, { head: 0.3 }],
    ...getUp],
  // thrown off balance by the ship, but kept on your feet
  stagger: () => [
    [0.22, { h: 0.74, t: -0.28, al: 0.5, bl: -0.8, ar: -0.35, br: -0.35, xl: 0.9, xr: 1.3, el: 0.6, er: 0.4 }],
    [0.3, { t: 0.18, al: -0.2, bl: -0.35, ar: 0.4, br: -0.55, xl: 1.2, xr: 0.7 }],
    [0.4, STAND]],
  rise: () => getUp,
};
const read = (p) => {
  const [a, b, c, d] = p.limbs;
  return { h: p.torso.position.y, z: p.torso.position.z, t: p.torso.rotation.x, head: p.head.rotation.x, xl: a.joint.rotation.x, el: a.knee.rotation.x, xr: b.joint.rotation.x, er: b.knee.rotation.x, al: c.joint.rotation.x, bl: c.knee.rotation.x, ar: d.joint.rotation.x, br: d.knee.rotation.x };
};
function pose(p, q) {
  p.torso.position.set(0, q.h, q.z); p.torso.rotation.set(q.t, 0, 0); p.head.rotation.set(q.head, 0, 0);
  const [a, b, c, d] = p.limbs;
  for (const [l, j, n, out] of [[a, q.xl, q.el, -0.12], [b, q.xr, q.er, 0.12], [c, q.al, q.bl, 0], [d, q.ar, q.br, 0]]) {
    l.joint.rotation.set(j, 0, out); l.knee.rotation.set(n, 0, 0);
    if (l.leg) l.joint.position.set(l.x, q.h, q.z);
  }
  if (p.skirt) {
    const lean = (q.al + q.ar) / 2;
    p.skirt.position.set(0, q.h, q.z); p.skirt.rotation.x = lean * 0.85;
    // gathered up so the hem never sinks through the deck
    p.skirt.scale.y = Math.max(0.35, Math.min(1, (q.h + 0.03) / (0.53 * Math.max(0.15, Math.cos(p.skirt.rotation.x)))));
  }
}
// starts a move and returns how long the person is out of action
export function act(p, name, hold = 0.5) {
  const steps = MOVES[name](hold);
  let prev = read(p);
  p.act = { i: 0, t: 0, steps: steps.map(([dur, q, drop]) => { const from = prev; prev = { ...from, ...q }; return { dur, from, to: prev, drop }; }) };
  return steps.reduce((sum, s) => sum + s[0], 0);
}
function play(p, dt) {
  const a = p.act;
  a.t += dt;
  while (a.i < a.steps.length && a.t >= a.steps[a.i].dur) a.t -= a.steps[a.i++].dur;
  if (a.i >= a.steps.length) { p.act = null; pose(p, STAND); return; }
  const { dur, from, to, drop } = a.steps[a.i], k = a.t / dur, e = drop ? k * k : k * k * (3 - 2 * k), q = {};
  for (const key in to) q[key] = from[key] + (to[key] - from[key]) * e;
  pose(p, q);
}

// walk, run, idle and sit, blended so nobody snaps from one pose to the next
// air: your upward speed while off the ground, otherwise leave it out
export function animate(p, dt, moving, sitting = false, air) {
  const g = p.g, k = dt ? 1 - Math.exp(-14 * dt) : 1;
  let speed = 0;
  if (dt && p.last) speed = Math.hypot(g.position.x - p.last.x, g.position.z - p.last.z) / dt;
  if (speed > 15) speed = 0;
  p.last ||= new THREE.Vector3(); p.last.copy(g.position);
  if (p.act && sitting !== true) { p.pace = p.gait = 0; play(p, dt); return; }
  p.act = null;
  // slumped on the deck with their knees drawn up
  if (sitting === 'floor') { const sob = Math.sin((p.clock += dt) * 1.4); pose(p, { ...FLOOR, t: FLOOR.t + sob * 0.03, head: FLOOR.head + sob * 0.05 }); return; }
  p.torso.position.z = 0;
  for (const l of p.limbs) l.joint.position.set(l.x, l.leg ? 0.82 : l.y, 0);
  if (p.skirt) { p.skirt.position.set(0, 0.82, 0); p.skirt.rotation.x = 0; p.skirt.scale.y = 1; }
  p.pace += (speed - p.pace) * Math.min(1, dt * 6);
  p.clock += dt;
  // legs only work when the person is really getting somewhere, never running on the spot
  if (!p.anchor) p.anchor = g.position.clone();
  if (Math.hypot(g.position.x - p.anchor.x, g.position.z - p.anchor.z) > 0.3) { p.anchor.copy(g.position); p.stall = 0; }
  else p.stall = (p.stall || 0) + dt;
  const go = moving && !sitting && (air !== undefined || (p.stall || 0) < 0.4), run = go ? Math.max(0, Math.min(1, (p.pace - 2.6) / 2.2)) : 0;
  p.gait += ((go ? 1 : 0) - p.gait) * (dt ? Math.min(1, dt * 8) : 1);
  if (go) p.t += dt * (7.2 + run * 3.6 + Math.min(p.pace, 3) * 0.35);
  const w = p.gait, s = Math.sin(p.t), breath = Math.sin(p.clock * 1.9);
  p.torso.position.y = 0.82 + (sitting ? 0 : w * Math.abs(Math.cos(p.t)) * (0.022 + run * 0.035) - w * 0.012 + (1 - w) * breath * 0.004);
  p.torso.rotation.set(sitting ? 0 : air !== undefined ? -0.14 : -w * (0.05 + run * 0.22), sitting ? 0 : s * w * (0.09 + run * 0.07), sitting ? 0 : Math.cos(p.t) * w * 0.025);
  // glance about when standing still, keep the eyes forward when hurrying
  const look = (1 - w) * Math.sin(p.clock * 0.53 + p.habit) * Math.sin(p.clock * 0.31) * 0.9;
  p.head.rotation.set(sitting ? 0 : w * (0.03 + run * 0.14) + breath * 0.012, sitting ? 0 : look - p.torso.rotation.y * 0.8, 0);
  const worry = p.habit === 2 ? Math.max(0, Math.sin(p.clock * 0.4) - 0.55) * 2.2 : 0;
  for (const l of p.limbs) {
    let a, b, z = 0;
    const side = Math.sign(l.x), swing = Math.sin(p.t) * l.phase, lift = Math.max(0, Math.cos(p.t) * l.phase);
    if (sitting) { a = l.leg ? 1.4 : 0.5 + breath * 0.02; b = l.leg ? -1.4 : 0.7; }
    else if (air !== undefined) {
      // spring with the knees drawn up and arms swung forward, then reach for the deck
      const up = Math.max(0, Math.min(1, air / 4 + 0.35)), lead = l.phase > 0 === l.leg;
      if (l.leg) { a = lead ? 0.3 + up * 0.75 : 0.1 + up * 0.15; b = -(lead ? 0.4 + up * 1.05 : 0.25 + up * 0.85); }
      else { a = 0.45 + up * 0.55; b = 0.45 + up * 0.25; z = side * (0.45 - up * 0.3); }
    }
    else if (l.leg) { a = w * (swing * (0.55 + run * 0.35) + run * 0.12); b = -w * (lift * (1.05 + run * 0.7) + 0.06 + run * 0.1) - (1 - w) * 0.02; }
    else {
      a = w * (swing * (0.4 + run * 0.35) - run * 0.15) + (1 - w) * (0.04 + breath * 0.015);
      b = w * (0.3 + run * 0.95 + Math.max(0, swing) * 0.2) + (1 - w) * 0.16;
      z = side * (0.07 + (1 - w) * breath * 0.008);
      // some folk fidget: a hand to the face, or hands held together
      if (w < 0.5 && l.x < 0 && worry) { a += worry * 0.95; b += worry * 1.9; z -= worry * 0.12 * side; }
      if (w < 0.5 && p.habit === 3) { a += 0.28; b += 0.75; z = -side * 0.12; }
    }
    const j = l.joint.rotation, n = l.knee.rotation;
    j.set(j.x + (a - j.x) * k, 0, z); n.set(n.x + (b - n.x) * k, 0, 0);
  }
}
