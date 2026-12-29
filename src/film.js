// The opening cutscene: how the voyage turned into an escape. Built from the same parts as the game.
import * as THREE from 'three';
import { std, MAT, water, waterU } from './kit.js';
import { makeSky, makePour, makeSpray } from './sky.js';
import { makeRain } from './island.js';

export function makeFilm({ person, animate, weld, tone, rumble, play, env }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x03070d);
  scene.fog = new THREE.FogExp2(0x050c15, 0.0042);
  scene.environment = env; scene.environmentIntensity = 0.3;
  const add = (geo, mat, x, y, z, to = scene) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); to.add(m); return m; };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const moonLight = new THREE.DirectionalLight(0xa9c4ff, 1.5); moonLight.position.set(30, 50, 60);
  scene.add(new THREE.HemisphereLight(0x5d7fa8, 0x10141c, 0.9), moonLight);
  const storm = makeSky(); scene.add(storm.mesh);
  /* the liner: bow toward +x, waterline at y = 0 */
  const ship = new THREE.Group(), hull = new THREE.Group(); scene.add(ship); ship.add(hull);
  const black = std({ color: 0x14161b, roughness: 0.45, metalness: 0.5 }), red = std({ color: 0x6e1f1a, roughness: 0.6 }), white = std({ color: 0xa9aea9, roughness: 0.7 });
  const buff = std({ color: 0xc98f4a, roughness: 0.5 }), deck = std({ color: 0x7a5a38 }), glow = new THREE.MeshBasicMaterial({ color: 0xffd58a });
  const outline = (k) => {
    const s = new THREE.Shape();
    s.moveTo(-40, -6 * k); s.lineTo(20, -6 * k); s.quadraticCurveTo(38, -5 * k, 47, 0); s.quadraticCurveTo(38, 5 * k, 20, 6 * k); s.lineTo(-40, 6 * k); s.quadraticCurveTo(-48, 5 * k, -48, 0); s.quadraticCurveTo(-48, -5 * k, -40, -6 * k);
    return s;
  };
  const slab = (k, from, to, mat) => add(new THREE.ExtrudeGeometry(outline(k), { depth: to - from, bevelEnabled: false, curveSegments: 24 }).rotateX(-Math.PI / 2), mat, 0, from, 0, hull);
  slab(0.97, -2, 0.9, red); slab(1, 0.9, 6.2, black); slab(1.005, 6.2, 6.6, white); slab(0.97, 6.6, 6.75, deck);
  add(box(58, 2.2, 9), white, -4, 7.85, 0, hull); add(box(50, 1.6, 8), white, -5, 9.75, 0, hull); add(box(6, 2.4, 9.4), white, 22, 10, 0, hull);
  for (let x = -40; x <= 34; x += 1.35) for (const [y, z] of [[2.2, 6.02], [3.7, 6.02], [5.2, 6.02]]) if (x < 19 && Math.random() < 0.85) for (const side of [-1, 1]) add(box(0.34, 0.34, 0.06), glow, x, y, z * side, hull);
  for (let x = -31; x <= 23; x += 1.6) for (const side of [-1, 1]) add(box(0.8, 0.55, 0.06), glow, x, 7.9, 4.52 * side, hull);
  for (let x = -28; x <= 18; x += 7) for (const side of [-1, 1]) add(new THREE.CapsuleGeometry(0.6, 2.4, 4, 10).rotateZ(Math.PI / 2), white, x, 11.2, 4.4 * side, hull);
  for (const x of [16, 3, -10, -23]) {
    const f = new THREE.Group(); f.position.set(x, 10.4, 0); f.rotation.z = 0.12; hull.add(f);
    add(new THREE.CylinderGeometry(2, 2.1, 8, 24), buff, 0, 4, 0, f); add(new THREE.CylinderGeometry(2.02, 2.02, 2, 24), black, 0, 8.6, 0, f);
    weld(f);
  }
  for (const x of [31, -38]) { add(new THREE.CylinderGeometry(0.16, 0.3, 22, 10), deck, x, 17, 0, hull); add(box(0.1, 0.1, 9), deck, x, 25, 0, hull); }
  const nest = new THREE.Group(); nest.position.set(31, 19.4, 0); hull.add(nest);
  add(new THREE.CylinderGeometry(1.1, 0.95, 1.05, 24, 1, true), std({ color: 0xbfc3bd, side: THREE.DoubleSide }), 0.3, 0.3, 0, nest); add(new THREE.CylinderGeometry(1, 1, 0.1, 24), deck, 0.3, -0.2, 0, nest);
  const lookout = person('crew'); lookout.g.position.set(0.55, -0.2, 0); lookout.g.rotation.y = -Math.PI / 2; nest.add(lookout.g);
  const bell = add(new THREE.CylinderGeometry(0.1, 0.22, 0.3, 14), MAT.brass, 1.15, 1.5, 0.5, nest);
  for (const g of [hull]) weld(g);
  const nestLamp = new THREE.PointLight(0xffc57a, 14, 9, 1.6); nestLamp.position.set(29.6, 22, 1.5); hull.add(nestLamp);

  // smoke drifting back from the funnels
  const smoke = [], smokeMat = new THREE.MeshBasicMaterial({ color: 0x222a33, transparent: true, opacity: 0.22, depthWrite: false });
  for (let i = 0; i < 48; i++) { const m = add(new THREE.SphereGeometry(1.4, 10, 8), smokeMat, 0, 0, 0, ship); m.userData = { n: i % 4, age: i / 48 }; smoke.push(m); }

  /* the other vessel: a darkened freighter driving out of the storm */
  const berg = new THREE.Group(); scene.add(berg);
  const hullDark = std({ color: 0x2a2320, roughness: 0.7, metalness: 0.4 }), rusty = std({ color: 0x5a3324, roughness: 0.8 });
  add(box(34, 7, 10), hullDark, 0, 2.5, 0, berg); add(box(34.2, 1.6, 10.2), rusty, 0, -0.2, 0, berg);
  add(new THREE.CylinderGeometry(0.1, 7, 9, 4).rotateY(Math.PI / 4).rotateZ(Math.PI / 2), hullDark, -21.5, 2.5, 0, berg).scale.set(1, 0.75, 1);
  add(box(7, 6, 8), std({ color: 0x7c776c }), 10, 9, 0, berg); add(new THREE.CylinderGeometry(1.4, 1.5, 4, 16), rusty, 11, 13.5, 0, berg);
  for (const x of [-10, 0]) add(box(0.3, 9, 0.3), rusty, x, 10, 0, berg);
  const port = new THREE.MeshBasicMaterial({ color: 0xff3020 }), lamp = new THREE.MeshBasicMaterial({ color: 0xffe2a0 });
  add(new THREE.SphereGeometry(0.4, 8, 8), port, -16, 7, 5.1, berg); add(new THREE.SphereGeometry(0.4, 8, 8), lamp, -10, 15, 0, berg);
  for (let x = 7.5; x <= 12.5; x += 1.6) for (const z of [-4.05, 4.05]) add(box(0.8, 0.8, 0.1), lamp, x, 9.5, z, berg);
  weld(berg);
  const hot = new THREE.MeshBasicMaterial({ color: 0xffa24a });
  const chips = Array.from({ length: 50 }, () => { const m = add(new THREE.IcosahedronGeometry(0.1 + Math.random() * 0.22, 0), hot, 0, -50, 0); m.userData.v = new THREE.Vector3(); return m; });

  /* the storm */
  const rain = makeRain(3500, 90); scene.add(rain);
  const flashLight = new THREE.DirectionalLight(0xcfe0ff, 0); flashLight.position.set(-20, 60, 30); scene.add(flashLight);
  const name = document.createElement('canvas'); name.width = 1024; name.height = 128;
  const pen = name.getContext('2d'); pen.fillStyle = '#f2e6c4'; pen.font = '700 82px Georgia, serif'; pen.textAlign = 'center'; pen.fillText('SS MERIDIAN', 512, 92);
  const plate = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(name), transparent: true });
  for (const side of [1, -1]) add(new THREE.PlaneGeometry(18, 2.25), plate, 10, 4.5, 6.2 * side, hull).rotation.y = side > 0 ? 0 : Math.PI;

  /* a flooding passageway below decks, set well away from the sea */
  const below = new THREE.Group(); below.position.y = 300; scene.add(below);
  add(box(6, 0.3, 22), MAT.plate, 0, -0.15, -6, below);
  for (const x of [-3, 3]) add(box(0.3, 4, 22), MAT.third, x, 2, -6, below);
  add(box(6, 0.3, 22), MAT.third, 0, 4.1, -6, below); add(box(6, 4, 0.3), MAT.third, 0, 2, -17, below);
  add(box(1.6, 2.8, 0.1), MAT.wood, 0, 1.4, -16.8, below);
  for (const [x, z] of [[-2.2, -4], [2.1, -9], [-2, -12]]) add(new THREE.CylinderGeometry(0.4, 0.4, 0.9, 16), MAT.crate, x, 0.45, z, below);
  const lamps = [-2, -8, -14].map((z) => { add(new THREE.SphereGeometry(0.16, 12, 10), MAT.lamp, 0, 3.75, z, below); const l = new THREE.PointLight(0xffc27a, 9, 14, 1.5); l.position.set(0, 3.4, z); below.add(l); return l; });
  const flood = add(new THREE.PlaneGeometry(5.7, 22).rotateX(-Math.PI / 2), std({ color: 0x1d6c74, transparent: true, opacity: 0.78, roughness: 0.08, metalness: 0.4 }), 0, 0, -6, below);
  // two breaches in the passage walls, pouring onto the deck
  const jets = [[-2.84, -4.5, 1, 2.3, 1.7], [2.84, -10, -1, 2.6, 1.3]].map(([x, z, face, top, reach]) => {
    const p = makePour(); p.mesh.position.set(x, 0, z); p.mesh.rotation.y = face * Math.PI / 2; p.u.reach.value = reach; below.add(p.mesh);
    return { ...p, top, hit: x + face * (reach + 0.04), z };
  });
  const spray = makeSpray(500); below.add(spray.points);
  let splashIn = 0, last = 0;

  /* distress rockets */
  const flares = Array.from({ length: 3 }, (_, n) => {
    const a = new Float32Array(120 * 3), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3));
    const p = new THREE.Points(g, new THREE.PointsMaterial({ color: n === 1 ? 0xff8a6a : 0xfff0c0, size: 1.1, fog: false })); p.frustumCulled = false; p.visible = false; scene.add(p);
    const dirs = Array.from({ length: 120 }, () => new THREE.Vector3().randomDirection().multiplyScalar(6 + Math.random() * 7));
    return { p, dirs, at: new THREE.Vector3(-20 + n * 22, 42 + (n % 2) * 8, -8), t: 0.4 + n * 1.5 };
  });

  const boats = [];
  for (let i = 0; i < 4; i++) { const b = add(new THREE.CapsuleGeometry(0.9, 3, 4, 12).rotateZ(Math.PI / 2).scale(1, 0.55, 1), white, -30 + i * 17, 0.3, 16 + (i % 2) * 7); b.visible = false; boats.push(b);
    for (const x of [-1.8, 1.8]) { const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 8, 5), white); rope.position.set(x, 4.4, 0); b.add(rope); } }

  const look = new THREE.Vector3(), once = new Set();
  const cue = (key, fn) => { if (!once.has(key)) { once.add(key); fn(); } };
  const aim = (cam, x, y, z, tx, ty, tz) => { cam.position.set(x, y, z); cam.lookAt(look.set(tx, ty, tz)); };
  const ease = (k) => k * k * (3 - 2 * k);

  // each shot: seconds, its line, the caption, and what moves
  const shots = [
    { len: 7, run(u, k, cam) {
      ship.position.set(-30 + u * 3, 0, 0); hull.rotation.set(0, 0, 0); berg.visible = false;
      aim(cam, 62 - k * 30, 9 + k * 6, 55 + k * 8, ship.position.x + 4, 8, 0);
    } },
    { len: 6, run(u, k, cam) {
      ship.position.set(-6 + u * 2.6, 0, 0); berg.visible = true; berg.position.set(108 - u * 3, 0, 6);
      aim(cam, ship.position.x + 25.5, 22.4 + Math.sin(u * 9) * 0.04, 3.4 - k * 1.2, ship.position.x + 42, 18.5 - k * 5, 0.4);
      if (u > 0.3) { bell.rotation.x = Math.sin(u * 14) * Math.max(0, 1 - (u - 0.3) / 1.8) * 0.6; for (const n of [0, 1, 2]) cue('bell' + n + Math.floor(n * 0), () => setTimeout(() => tone(880, 0.6, 'triangle', 0.3, 860), n * 420)); }
      animate(lookout, 0.016, false); lookout.limbs[0].joint.rotation.x = 1.7; lookout.limbs[0].knee.rotation.x = 0.1;
    } },
    { len: 6, run(u, k, cam) {
      ship.position.set(12 + u * 2.4, 0, -u * 0.5); hull.rotation.y = ease(k) * 0.07; berg.position.set(100 - u * 2.5, 0, 9);
      aim(cam, ship.position.x + 18, 31 - k * 4, -30 + k * 4, ship.position.x + 56, 3, 6);
    } },
    { len: 6.5, run(u, k, cam) {
      ship.position.set(16 + u * 3.4, 0, 0); hull.rotation.set(Math.sin(u * 3) * 0.02 * (u > 1.6 ? 1 : 0), 0.02, 0); berg.position.set(84 - u * 1.5, 0, 16 - Math.min(u, 1.6) * 3); berg.rotation.y = 0.18;
      const hit = u - 1.6, shake = hit > 0 && hit < 3.5 ? (1 - hit / 3.5) * 0.7 : 0;
      aim(cam, 30 + k * 8 + (Math.random() - 0.5) * shake, 27 - k * 4 + (Math.random() - 0.5) * shake, 46 - k * 4, 62, 3, 7);
      if (hit > 0) {
        cue('crash', () => {
          rumble(1, 1800);
          tone(70, 3.5, 'sawtooth', 0.55, 24); tone(900, 2.4, 'sawtooth', 0.06, 160); setTimeout(() => tone(46, 2.5, 'square', 0.2, 20), 500);
          for (const c of chips) { c.position.set(60 + Math.random() * 6, 4 + Math.random() * 8, 7 + Math.random() * 3); c.userData.v.set(-2 - Math.random() * 7, Math.random() * 5, (Math.random() - 0.3) * 4); }
        });
      }
    } },
    { len: 6, run(u, k, cam) {
      aim(cam, 0.9 - k * 0.8, 300 + 2.1 - k * 0.25, 4.4 - k * 2, -0.5, 300 + 1.1, -9);
      flood.position.y = 0.05 + k * 1.15 + Math.sin(u * 5) * 0.025;
      const dt = Math.max(0, Math.min(0.1, u - last)); last = u;
      for (const p of jets) {
        p.set(p.top, flood.position.y); p.u.time.value = u; p.u.spread.value = 1 + u * 0.9;
      }
      if ((splashIn -= dt) < 0) { splashIn = 0.07; for (const p of jets) spray.burst(p.hit, flood.position.y, p.z, 6, 0.9); }
      spray.step(dt, null, 0, 0, flood.position.y);
      lamps.forEach((l, i) => (l.intensity = Math.sin(u * 23 + i * 2) > 0.75 ? 2 : 9));
      cue('pour', () => tone(120, 5, 'sawtooth', 0.12, 60));
    } },
    { len: 8, line: 'film_cta', after: 2, text: 'Now save yourself and the rest.', run(u, k, cam) {
      ship.position.set(0, -ease(k) * 1.6, 0); hull.rotation.set(0.02, 0, -0.035 - ease(k) * 0.085); berg.visible = false;
      boats.forEach((b, i) => {
        // swung out close to the hull, lowered on their falls, then pulling away
        const down = ease(Math.min(1, u / 3.6));
        b.visible = true; b.position.set(-22 + i * 13, 0.3 + 8 * (1 - down), 7.6 + (i % 2) * 1.6 + Math.max(0, u - 3.6) * 0.8);
        b.children.forEach((r) => (r.visible = down < 1));
      });
      aim(cam, 66 - k * 20, 14 + k * 9, 70 - k * 6, -2, 13, 0);
      for (const f of flares) {
        const age = u - f.t; f.p.visible = age > 0 && age < 2.8;
        if (!f.p.visible) continue;
        cue('flare' + f.t, () => tone(300, 0.5, 'square', 0.1, 1400));
        const a = f.p.geometry.attributes.position.array;
        f.dirs.forEach((d, i) => { const r = 1 - Math.exp(-age * 2.2); a.set([f.at.x + d.x * r, f.at.y + d.y * r - age * age * 1.2, f.at.z + d.z * r], i * 3); });
        f.p.geometry.attributes.position.needsUpdate = true;
      }
    } },
  ];

  let n = 0, u = 0, src = null;
  const home = water.parent;
  scene.add(water);
  waterU.deck.value = 1; waterU.dawn.value = waterU.shore.value = 0;
  return {
    scene,
    // returns false once the last shot has finished
    step(dt, cam, show) {
      const shot = shots[n];
      if (!shot) return false;
      u += dt;
      rain.userData.fall(dt, cam.position); rain.visible = n !== 4;
      flashLight.intensity = Math.sin(performance.now() / 370) > 0.985 || Math.sin(performance.now() / 1130) > 0.995 ? 4 : 0;
      const spoken = shot.line && u >= shot.after;
      if (spoken && !once.has(shot.line)) { src = play(shot.line); if (src) once.add(shot.line); }
      water.position.y = Math.sin(performance.now() / 700) * 0.35;
      storm.mesh.position.copy(cam.position); storm.u.time.value = performance.now() / 1000;
      storm.u.flash.value = waterU.flash.value = flashLight.intensity ? 1 : 0;
      hull.position.y = Math.sin(performance.now() / 900) * 0.5;
      shot.run(u, Math.min(1, u / shot.len), cam);
      for (const m of smoke) {
        const age = (m.userData.age + performance.now() / 6000) % 1, x = [16, 3, -10, -23][m.userData.n];
        m.position.set(x - 1 - age * 34, 20 + age * 7, Math.sin(age * 9 + m.userData.n) * 1.5); m.scale.setScalar(0.5 + age * 3); m.visible = n !== 1 && n !== 4 && age < 0.85;
      }
      for (const c of chips) if (c.position.y > -20) { c.userData.v.y -= 9 * dt; c.position.addScaledVector(c.userData.v, dt); c.rotation.x += dt * 4; }
      show(spoken ? shot.text : '', Math.max(0, 1 - u / 0.6, 1 - (shot.len - u) / 0.6));
      if (u >= shot.len) { n++; u = 0; }
      return true;
    },
    end() {
      try { src?.stop(); } catch {}
      home.add(water);
      scene.traverse((o) => { if (o !== water) o.geometry?.dispose(); });
    },
  };
}
