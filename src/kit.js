import * as THREE from 'three';
/* ---------- textures painted in code, so the game ships with no image files ---------- */
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function tex(draw, rx = 1, ry = 1, size = 256) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry); t.anisotropy = 4; return t;
}
function grain(g, s, n, a) {
  for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,255,255'},${rnd() * a})`; g.fillRect(rnd() * s, rnd() * s, 2, 2); }
}
const planks = (base) => tex((g, s) => {
  g.fillStyle = base; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 8; i++) {
    g.fillStyle = `rgba(0,0,0,${rnd() * 0.25})`; g.fillRect(i * 32, 0, 32, s);
    g.fillStyle = '#1b0f08'; g.fillRect(i * 32, 0, 2, s); g.fillRect(i * 32, rnd() * s, 32, 2);
  }
  grain(g, s, 2500, 0.18);
});
const carpet = tex((g, s) => {
  g.fillStyle = '#5a1620'; g.fillRect(0, 0, s, s); g.strokeStyle = '#b08a45'; g.lineWidth = 3;
  for (let x = 0; x <= s; x += 64) for (let y = 0; y <= s; y += 64) {
    g.beginPath(); g.moveTo(x, y - 22); g.lineTo(x + 22, y); g.lineTo(x, y + 22); g.lineTo(x - 22, y); g.closePath(); g.stroke();
  }
  grain(g, s, 3000, 0.15);
});
const panel = (top, bottom, trim) => tex((g, s) => {
  g.fillStyle = top; g.fillRect(0, 0, s, s);
  g.fillStyle = bottom; g.fillRect(0, s * 0.62, s, s * 0.38);
  g.fillStyle = trim; g.fillRect(0, s * 0.6, s, 8); g.fillRect(0, 6, s, 6); g.fillRect(0, s - 14, s, 14);
  g.strokeStyle = 'rgba(0,0,0,.3)'; g.lineWidth = 3;
  for (let x = 16; x < s; x += 128) { g.strokeRect(x, 28, 96, s * 0.5); g.strokeRect(x, s * 0.67, 96, s * 0.23); }
  grain(g, s, 1800, 0.1);
});
const steel = tex((g, s) => {
  g.fillStyle = '#52616a'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(120,62,30,${rnd() * 0.18})`; g.beginPath(); g.arc(rnd() * s, rnd() * s, rnd() * 24, 0, 7); g.fill(); }
  g.fillStyle = '#2b343a';
  for (let x = 0; x < s; x += 128) { g.fillRect(x, 0, 4, s); g.fillRect(0, x, s, 4); }
  for (let x = 12; x < s; x += 20) for (const y of [12, 140]) { g.fillStyle = '#8c9ca6'; g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); g.beginPath(); g.arc(y, x, 4, 0, 7); g.fill(); }
  grain(g, s, 3000, 0.2);
});

const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0.05, ...o });
const MAT = {
  wood: std({ map: planks('#6b4527') }), deckWood: std({ map: planks('#a08561') }), carpet: std({ map: carpet }),
  plate: std({ map: steel, metalness: 0.45, roughness: 0.55 }),
  third: std({ map: panel('#d8d2bf', '#7d5a3a', '#3c2716') }),
  saloon: std({ map: panel('#e9e2cd', '#4a2413', '#b8914a') }),
  rail: std({ color: 0xd9dee0, roughness: 0.4, metalness: 0.5 }),
  ceil: std({ color: 0xbdb6a4 }), dark: std({ color: 0x12161a }), brass: std({ color: 0xc99a45, metalness: 0.85, roughness: 0.3 }),
  crate: std({ map: planks('#8a6234') }), cloth: std({ color: 0xe8e4da }), white: std({ color: 0xe4e6e2, roughness: 0.55 }),
  red: std({ color: 0x8e2620 }), buff: std({ color: 0xc78a45, roughness: 0.6 }), ice: std({ color: 0xcfe6f2, roughness: 0.25, flatShading: true, emissive: 0x12303f }),
  lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.3, 1.2) }),
  go: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 2.6, 1.3) }),
};

/* ---------- water ---------- */
const waterU = { time: { value: 0 }, deck: { value: 0 } };
const water = new THREE.Mesh(new THREE.PlaneGeometry(500, 500, 250, 250), new THREE.ShaderMaterial({
  uniforms: waterU, transparent: true, side: THREE.DoubleSide, depthWrite: false,
  vertexShader: `uniform float time; varying vec3 w;
    void main(){ vec4 p = modelMatrix*vec4(position,1.);
      p.y += sin(p.x*1.7+time*1.9)*.035 + sin(p.z*2.3-time*1.4)*.03 + sin((p.x+p.z)*.6+time)*.05;
      w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }`,
  fragmentShader: `uniform float time, deck; varying vec3 w;
    void main(){
      vec2 p=w.xz;
      vec3 n=normalize(vec3(
        cos(p.x*3.1+time*2.)*.09+cos((p.x+p.y)*5.3-time*3.)*.05+cos(p.x*.7+time)*.07, 1.,
        cos(p.y*2.7-time*1.7)*.09+cos((p.x-p.y)*4.7+time*2.3)*.05));
      vec3 v=normalize(cameraPosition-w); float f=pow(1.-abs(dot(n,v)),3.);
      vec3 c=mix(vec3(.006,.06,.07), vec3(.10,.27,.32), f);
      vec3 r=reflect(-v,n);
      c+=vec3(1.,.75,.4)*pow(max(dot(r,normalize(vec3(.3,.8,.5))),0.),90.)*(1.-deck);
      c+=vec3(.55,.72,1.)*pow(max(dot(r,normalize(vec3(-.5,.35,-.8))),0.),140.)*deck*2.;
      float fog=1.-exp(-pow(length(cameraPosition-w)*mix(.035,.008,deck),2.));
      c=mix(c, vec3(.008,.018,.03), fog);
      gl_FragColor=vec4(c, .72+.25*f);
      #include <colorspace_fragment>
    }`,
}));
water.rotation.x = -Math.PI / 2;
function makeFan(R, blades, wall) {
  const root = new THREE.Group(), rotor = new THREE.Group();
  const add = (geo, mat, parent = root) => { const m = new THREE.Mesh(geo, mat); parent.add(m); return m; };
  const shape = new THREE.Shape();
  shape.moveTo(0.1, -0.05); shape.bezierCurveTo(R * 0.45, -R * 0.26, R, -R * 0.2, R, 0); shape.bezierCurveTo(R, R * 0.2, R * 0.45, R * 0.14, 0.1, 0.05);
  for (let i = 0; i < blades; i++) {
    const arm = new THREE.Group(); arm.rotation.z = (i / blades) * Math.PI * 2; rotor.add(arm);
    add(new THREE.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: false }), wall ? MAT.brass : MAT.wood, arm).rotation.x = 0.22;
  }
  add(new THREE.CylinderGeometry(0.13, 0.13, 0.14, 20).rotateX(Math.PI / 2), MAT.brass, rotor);
  if (wall) {
    add(new THREE.CylinderGeometry(0.16, 0.2, 0.22, 20).rotateX(Math.PI / 2).translate(0, 0, -0.12), MAT.dark);
    for (const k of [1.1, 0.75, 0.4]) add(new THREE.TorusGeometry(R * k, 0.014, 6, 40).translate(0, 0, 0.14), MAT.brass);
    for (let i = 0; i < 8; i++) add(new THREE.BoxGeometry(R * 2.2, 0.015, 0.015).rotateZ(i * Math.PI / 8).translate(0, 0, 0.14), MAT.brass);
    root.add(rotor);
  } else {
    add(new THREE.CylinderGeometry(0.025, 0.025, 0.3, 8).translate(0, -0.15, 0), MAT.brass);
    add(new THREE.CylinderGeometry(0.17, 0.11, 0.18, 20).translate(0, -0.34, 0), MAT.brass);
    const flat = new THREE.Group(); flat.rotation.x = -Math.PI / 2; flat.position.y = -0.4; flat.add(rotor); root.add(flat);
  }
  return { root, rotor, speed: wall ? 14 : 7 };
}

export { rnd, std, MAT, water, waterU, makeFan };
export const reseed = () => (seed = 7);
