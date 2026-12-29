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
// deck: 1 out on open water, 0 for the flood inside. dawn: morning sea. shore: the island's edges.
const waterU = { time: { value: 0 }, deck: { value: 0 }, dawn: { value: 0 }, flash: { value: 0 }, shore: { value: 0 }, ripples: { value: Array.from({ length: 24 }, () => new THREE.Vector4(0, 0, -99, 0)) } };
// rings spreading from whatever disturbs the water; the last few are kept for raindrops
let ringNext = 0, dropNext = 0;
function addRipple(x, z, strength, drop = false) {
  const i = drop ? 16 + (dropNext = (dropNext + 1) % 8) : (ringNext = (ringNext + 1) % 16);
  waterU.ripples.value[i].set(x, z, waterU.time.value, strength);
}
const water = new THREE.Mesh(new THREE.PlaneGeometry(500, 500, 250, 250), new THREE.ShaderMaterial({
  uniforms: waterU, transparent: true, side: THREE.DoubleSide, depthWrite: false,
  vertexShader: `uniform float time, deck, dawn; varying vec3 w; varying float crest; varying vec2 slope;
    void main(){ vec4 p = modelMatrix*vec4(position,1.);
      p.y += sin(p.x*1.7+time*1.9)*.035 + sin(p.z*2.3-time*1.4)*.03 + sin((p.x+p.z)*.6+time)*.05;
      // the long swell grows with distance, so the sea close by stays at the height you play on
      float big = deck*smoothstep(9.,70.,length(p.xz-cameraPosition.xz))*(1.-dawn*.75);
      crest = 0.; slope = vec2(0.);
      vec4 waves[4]; waves[0]=vec4(.93,.37,26.,.62); waves[1]=vec4(.55,-.83,17.,.34); waves[2]=vec4(-.2,.98,10.,.2); waves[3]=vec4(.99,-.1,6.3,.11);
      for(int i=0;i<4;i++){ float k=6.2832/waves[i].z, a=waves[i].w*big, ph=dot(waves[i].xy,p.xz)*k + time*sqrt(9.8*k);
        float s=sin(ph); p.y += a*(s + .25*s*s - .125); slope += waves[i].xy*a*k*cos(ph)*(1.+.5*s); crest += a*s; }
      crest /= 1.27;
      w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }`,
  fragmentShader: `uniform float time, deck, dawn, flash, shore; uniform vec4 ripples[24]; varying vec3 w; varying float crest; varying vec2 slope;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
    float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
    void main(){
      vec2 p=w.xz; float dist=length(cameraPosition-w);
      float fine=1./(1.+dist*dist*.0012);
      vec2 r2 = vec2(noise(p*1.6+vec2(time*.7,0.)), noise(p*1.6+vec2(9.,-time*.6))) - .5;
      vec2 ring = vec2(0.); float glint = 0.;
      for(int i=0;i<24;i++){
        vec4 r0 = ripples[i]; float age = time - r0.z;
        if(age < 0. || age > 2.4) continue;
        vec2 off = p - r0.xy; float d = length(off), front = d - age*1.5 - .15;
        if(abs(front) > .9) continue;
        float life = 1. - age/2.4, wave = cos(front*11.)*exp(-front*front*7.)*life*life*r0.w;
        ring += off/(d+.001)*wave*.55; glint += max(wave,0.);
      }
      vec3 n=normalize(vec3(
        (cos(p.x*3.1+time*2.)*.07+cos((p.x+p.y)*5.3-time*3.)*.04+cos(p.x*.7+time)*.06+r2.x*.3*deck)*fine - slope.x - ring.x, 1.,
        (cos(p.y*2.7-time*1.7)*.07+cos((p.x-p.y)*4.7+time*2.3)*.04+r2.y*.3*deck)*fine - slope.y - ring.y));
      vec3 v=normalize(cameraPosition-w); float f=pow(1.-clamp(abs(dot(n,v)),0.,1.),4.);
      vec3 r=reflect(-v,n); float up=clamp(abs(r.y),0.,1.);
      vec3 skyNight = mix(vec3(.022,.042,.066), vec3(.006,.014,.03), up);
      vec3 skyDay = mix(vec3(.3,.23,.2), vec3(.05,.18,.36), smoothstep(0.,.4,up));
      vec3 refl = mix(mix(vec3(.10,.27,.32), skyNight*2.2, deck), skyDay, dawn);
      vec3 body = mix(mix(vec3(.006,.06,.07), vec3(.004,.028,.04), deck), vec3(.008,.15,.2), dawn);
      body += max(crest,0.)*mix(vec3(.004,.04,.045), vec3(.02,.09,.1), dawn);
      vec3 c=mix(body, refl, clamp(f*mix(.9,.38,dawn)+.06,0.,1.));
      c+=vec3(1.,.75,.4)*pow(max(dot(r,normalize(vec3(.3,.8,.5))),0.),90.)*(1.-deck);
      c+=vec3(.55,.72,1.)*pow(max(dot(r,normalize(vec3(-.5,.35,-.8))),0.),220.)*deck*(1.-dawn)*.65;
      c+=vec3(1.,.7,.4)*pow(max(dot(r,normalize(vec3(.55,.2,.82))),0.),300.)*dawn*1.1;
      c+=flash*deck*f*vec3(.25,.3,.42);
      c+=mix(vec3(.11,.18,.21), vec3(.35,.4,.4), dawn)*glint;
      // whitecaps on the steep tops
      float froth = noise(p*.9+time*.4)*.6 + noise(p*3.7-time*.7)*.4;
      float foam = smoothstep(.34,.72,crest)*smoothstep(.42,.72,froth)*deck;
      float clear = 0.;
      if(shore>.5){
        vec2 q = abs(p-vec2(45.))-vec2(45.); float off = length(max(q,0.)) + min(max(q.x,q.y),0.) - 2.6;
        clear = (1.-smoothstep(0.,14.,max(off,0.)));
        c = mix(c, vec3(.1,.36,.33), clear*.7);
        float surf = sin(off*2.4 - time*1.8 + noise(p*.35)*4.);
        foam = max(foam, (1.-smoothstep(.0,3.6,off))*smoothstep(.25,.95,surf + froth - .5));
        foam = max(foam, (1.-smoothstep(.05,.55,off + (froth-.5)*.8)));
      }
      c = mix(c, mix(vec3(.2,.27,.34), vec3(.92,.9,.85), dawn), clamp(foam,0.,1.)*.85);
      float fog=1.-exp(-pow(dist*mix(.035,.006,deck),2.));
      c=mix(c, mix(mix(vec3(.008,.018,.03), vec3(.012,.022,.036), deck), vec3(.34,.25,.2), dawn), fog);
      gl_FragColor=vec4(c, mix(.72+.25*f, 1., max(deck*smoothstep(3.,30.,dist), foam)) - clear*.25);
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

export { rnd, std, MAT, water, waterU, makeFan, addRipple };
export const reseed = () => (seed = 7);
