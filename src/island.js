// The island chapter and the storm weather.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { std, MAT, rnd } from './kit.js';

export function makeRain(count, spread) {
  const a = new Float32Array(count * 6);
  for (let i = 0; i < count; i++) { const x = (Math.random() - 0.5) * spread, y = Math.random() * spread * 0.6, z = (Math.random() - 0.5) * spread; a.set([x, y, z, x + 0.06, y - 0.7, z], i * 6); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3));
  const rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x9db8cc, transparent: true, opacity: 0.35, depthWrite: false }));
  rain.frustumCulled = false;
  rain.userData.fall = (dt, at) => {
    const top = spread * 0.6;
    for (let i = 0; i < count * 6; i += 6) { let y = a[i + 1] - 17 * dt; if (y < 0) y += top; a[i + 1] = y; a[i + 4] = y - 0.7; }
    g.attributes.position.needsUpdate = true; rain.position.set(at.x, at.y - top * 0.4, at.z);
  };
  return rain;
}

// painted grain so the ground is not one flat colour
function mottled(base, spots, repeat) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'); g.fillStyle = base; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) { g.fillStyle = spots[i % spots.length]; g.globalAlpha = 0.12 + Math.random() * 0.3; const r = 0.6 + Math.random() * Math.random() * 7; g.beginPath(); g.arc(Math.random() * 256, Math.random() * 256, r, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); t.anisotropy = 4;
  return t;
}
const sand = std({ map: mottled('#b59a6e', ['#cfbb90', '#8d744f', '#a8895c', '#dccca6'], 14), roughness: 1 });
const wetSand = std({ color: 0x7a6448, roughness: 0.45, side: THREE.DoubleSide });
const grass = std({ map: mottled('#4c7036', ['#6a9144', '#33501f', '#8a8a46', '#5b4a30'], 11), roughness: 1 });
const bark = std({ map: mottled('#6b4f36', ['#3f2d1e', '#8d6d4c', '#2e2015'], 1), roughness: 1 });
const leaf = std({ color: 0x3a7a38, roughness: 0.75, side: THREE.DoubleSide }), leafOld = std({ color: 0x6c7a2c, roughness: 0.8, side: THREE.DoubleSide });
const bush = std({ color: 0x2f5f2c, roughness: 1, flatShading: true }), nut = std({ color: 0x5a3d1c, roughness: 0.8 });
const rock = std({ color: 0x77716a, roughness: 0.95, flatShading: true });
const rust = std({ color: 0x7a4a32, roughness: 0.8, metalness: 0.3 }), canvasCloth = std({ color: 0xd8d0bb, roughness: 1, side: THREE.DoubleSide });
const flame = new THREE.MeshBasicMaterial({ color: 0xffa030 });

// a drooping frond with leaflets cut into both edges
function frondShape(len) {
  const pts = [], idx = [], n = 22;
  for (let i = 0; i <= n; i++) {
    const t = i / n, w = Math.sin(Math.PI * Math.min(0.97, t * 0.92 + 0.05)) * 0.42 * (i % 2 ? 1 : 0.45), z = t * len, y = Math.sin(t * 2.2) * 0.55 - t * t * 0.95;
    pts.push(-w, y - w * 0.45, z, 0, y, z, w, y - w * 0.45, z);
    if (i < n) { const a = i * 3; idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); g.setIndex(idx);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pts.length / 3 * 2), 2)); g.computeVertexNormals();
  return g;
}
function lumpy(r, detail, rough) {
  const g = new THREE.IcosahedronGeometry(r, detail), at = g.attributes.position;
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i), y = at.getY(i), z = at.getZ(i), k = 1 + (Math.sin(x * 7.3 / r + 1) * Math.sin(y * 5.9 / r) * Math.sin(z * 6.7 / r + 2)) * rough;
    at.setXYZ(i, x * k, y * k, z * k);
  }
  g.computeVertexNormals(); return g;
}

export function buildIsland(L, world, block) {
  const put = (geo, mat, x, y, z, to = world) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); to.add(m); return m; };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  // greenery and stones are gathered per material and drawn in one go
  const heap = new Map(), at = new THREE.Object3D();
  const gather = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => {
    at.position.set(x, y, z); at.rotation.set(rx, ry, rz, 'YXZ'); at.scale.set(sx, sy, sz); at.updateMatrix();
    const g = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(at.matrix);
    // grouped by patch of ground as well, so what is behind you is skipped
    g.computeBoundingBox();
    const b = g.boundingBox, key = `${mat.id}:${Math.floor((b.min.x + b.max.x) / 60)}:${Math.floor((b.min.z + b.max.z) / 60)}`;
    (heap.get(key) || heap.set(key, { mat, list: [] }).get(key)).list.push(g);
  };
  put(box(L.w, 1.2, L.d), sand, L.w / 2, -0.6, L.d / 2);
  // the beach slopes away under the water on every side: dry above the line, dark and wet below
  const ring = (out, y) => [[-out, y, -out], [L.w + out, y, -out], [L.w + out, y, L.d + out], [-out, y, L.d + out]];
  for (const [from, to, mat] of [[ring(0, 0.001), ring(1.5, -0.3), sand], [ring(1.5, -0.3), ring(5.5, -1.25), wetSand], [ring(5.5, -1.25), ring(13.5, -3.1), wetSand], [ring(13.5, -3.1), ring(60, -12), wetSand]]) {
    const pts = [], uv = [];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      for (const p of [from[i], from[j], to[j], from[i], to[j], to[i]]) { pts.push(...p); uv.push(p[0] / L.w, p[2] / L.d); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
    put(g, mat, 0, 0, 0);
  }
  put(box(L.w - 8, 0.04, L.d - 26), grass, L.w / 2, 0.0, (L.d - 26) / 2 + 3);
  // the path north to the old station
  for (let z = 16; z < 70; z += 2) put(box(2.4, 0.02, 2.1), sand, 45 + Math.max(0, 52 - z) * 0.62, 0.035, z);
  const clear = [[45, 62, 9], [68, 18, 10], [45, 82, 8]];
  const open = (x, z) => clear.every(([cx, cz, r]) => Math.hypot(x - cx, z - cz) > r) && Math.abs(x - (45 + Math.max(0, 52 - z) * 0.62)) > 3;
  const frond = frondShape(2.6), coconut = new THREE.SphereGeometry(0.13, 8, 6), tuft = new THREE.ConeGeometry(0.035, 0.45, 3), shrub = lumpy(0.55, 1, 0.35);
  for (let i = 0; i < 130; i++) {
    const x = 4 + rnd() * (L.w - 8), z = 4 + rnd() * (L.d - 22);
    if (!open(x, z)) continue;
    const h = 3 + rnd() * 3, turn = [];
    for (let k = 0; k < 6; k++) turn.push(rnd());
    // the trunk leans and curves toward its crown
    const lx = (turn[0] - 0.5) * 1.3, lz = (turn[1] - 0.5) * 1.3;
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(x, 0, z), new THREE.Vector3(x, h * 0.55, z), new THREE.Vector3(x + lx, h, z + lz));
    for (let k = 0; k < 7; k++) {
      const a = curve.getPoint(k / 7), b = curve.getPoint((k + 1) / 7), d = b.clone().sub(a);
      const g = new THREE.CylinderGeometry(0.15 - k * 0.008, 0.19 - k * 0.008, d.length() + 0.03, 8);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
      gather(g, bark, 0, 0, 0);
    }
    for (let k = 0; k < 9; k++) gather(frond, k > 6 ? leafOld : leaf, x + lx, h + (k % 3) * 0.07, z + lz, (k > 6 ? 0.55 : -0.3 + (k % 3) * 0.22), k * 0.7 + turn[k % 6], 0, 0.85 + turn[(k + 2) % 6] * 0.35);
    for (let k = 0; k < 3; k++) gather(coconut, nut, x + lx + Math.sin(k * 2.1) * 0.17, h - 0.14, z + lz + Math.cos(k * 2.1) * 0.17);
    block(x - 0.3, z - 0.3, 0.6, 0.6);
  }
  for (let i = 0; i < 40; i++) {
    const x = 3 + rnd() * (L.w - 6), z = 3 + rnd() * (L.d - 8), r = 0.4 + rnd() * 1.1;
    if (!open(x, z)) continue;
    gather(lumpy(r, 1, 0.3), rock, x, r * 0.3, z, rnd() * 3, rnd() * 3, 0, 1, 0.75, 1);
    block(x - r * 0.7, z - r * 0.7, r * 1.4, r * 1.4);
  }
  // ground cover: nothing here gets in your way
  for (let i = 0; i < 1500; i++) {
    const x = 5 + Math.random() * (L.w - 10), z = 4 + Math.random() * (L.d - 28);
    if (!open(x, z)) continue;
    if (i % 9 === 0) gather(shrub, bush, x, 0.12, z, 0, Math.random() * 6, 0, 0.5 + Math.random() * 0.8, 0.35 + Math.random() * 0.4);
    else for (let k = 0; k < 4; k++) gather(tuft, k % 2 ? leaf : leafOld, x + (Math.random() - 0.5) * 0.3, 0.17, z + (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.7, Math.random() * 6, (Math.random() - 0.5) * 0.7);
  }
  for (const { mat, list } of heap.values()) { world.add(new THREE.Mesh(mergeGeometries(list), mat)); list.forEach((g) => g.dispose()); }
  // wreckage and lifeboats on the beach
  for (const [x, z, a] of [[30, 82, 0.4], [60, 84, -0.3], [72, 78, 1.1]]) {
    put(new THREE.CapsuleGeometry(1, 3.4, 4, 12).rotateZ(Math.PI / 2).scale(1, 0.5, 1), MAT.white, x, 0.35, z).rotation.y = a;
    block(x - 2, z - 1, 4, 2);
  }
  // the abandoned station: a tin hut with an open door facing south, and its mast
  for (const [x, z, w, d] of [[63, 11, 10, 0.4], [63, 11, 0.4, 8], [72.6, 11, 0.4, 8], [63, 18.6, 3.6, 0.4], [69.4, 18.6, 3.6, 0.4]]) { put(box(w, 3, d), rust, x + w / 2, 1.5, z + d / 2); block(x, z, w, d); }
  put(box(10.8, 0.25, 8.8), rust, 68, 3.1, 15).rotation.z = 0.05;
  put(box(2.4, 0.9, 0.9), MAT.wood, 68, 0.45, 12.4); put(box(1.1, 0.6, 0.5), MAT.dark, 68, 1.2, 12.3); put(new THREE.SphereGeometry(0.08, 8, 6), MAT.go, 68.35, 1.35, 12.6);
  block(66.8, 11.9, 2.4, 0.9);
  for (let y = 0; y < 14; y += 1) for (const s of [-1, 1]) put(box(0.08, 1.02, 0.08), MAT.dark, 75 + s * (0.8 - y * 0.05), y + 0.5, 13);
  for (let y = 1; y < 14; y += 1.5) put(box(1.7 - y * 0.1, 0.06, 0.06), MAT.dark, 75, y, 13);
  block(74, 12.4, 2, 1.2);
  const beacon = put(new THREE.SphereGeometry(0.28, 12, 10), new THREE.MeshBasicMaterial({ color: 0x551111 }), 75, 14.3, 13);

  // the camp appears once it is set up
  const camp = new THREE.Group(); camp.visible = false; camp.position.set(45, 0, 60); world.add(camp);
  for (const [x, z] of [[-4, -1], [4, -1.5]]) put(new THREE.ConeGeometry(2, 2.2, 4, 1, true).rotateY(Math.PI / 4), canvasCloth, x, 1.1, z, camp);
  for (let i = 0; i < 5; i++) put(new THREE.CylinderGeometry(0.1, 0.1, 1.2, 6).rotateZ(1.2), bark, 0, 0.2, 2, camp).rotation.y = i * 1.26;
  const fire = put(new THREE.ConeGeometry(0.35, 0.9, 8), flame, 0, 0.55, 2, camp);
  const glow = new THREE.PointLight(0xff9a40, 25, 18, 1.5); glow.position.set(0, 1.4, 2); camp.add(glow);
  return { camp, fire, beacon };
}

export function rescueShip(world) {
  const ship = new THREE.Group(); world.add(ship);
  const put = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); ship.add(m); return m; };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  put(box(30, 4, 8), std({ color: 0x8c1f1f, roughness: 0.6 }), 0, 1, 0); put(box(16, 3, 6), MAT.white, -2, 4.5, 0);
  put(new THREE.CylinderGeometry(1.3, 1.4, 4, 18), MAT.buff, -4, 8, 0); put(new THREE.ConeGeometry(4, 8, 4).rotateZ(-Math.PI / 2), std({ color: 0x8c1f1f }), 19, 1, 0).scale.set(1, 0.5, 1);
  for (let x = -9; x <= 5; x += 2) put(box(0.9, 0.7, 6.1), new THREE.MeshBasicMaterial({ color: 0xffe6a8 }), x, 4.8, 0);
  return ship;
}
