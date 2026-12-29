import * as THREE from 'three';

/* ---------- the sky: a storm that moves and lights up, and the dawn after it ---------- */
export function makeSky() {
  const u = { time: { value: 0 }, dawn: { value: 0 }, flash: { value: 0 } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 48, 24), new THREE.ShaderMaterial({
    uniforms: u, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); gl_Position = p.xyww; }`,
    fragmentShader: `uniform float time, dawn, flash; varying vec3 d;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<5;i++){ v+=a*noise(p); p=p*2.03+17.; a*=.5; } return v; }
      void main(){
        vec3 n = normalize(d); float h = max(n.y, 0.);
        vec2 uv = n.xz/(h+.18);
        float cl = fbm(uv*1.3 + vec2(time*.025, time*.011));
        float cl2 = fbm(uv*3.1 - vec2(time*.04, 0.));
        // night storm
        vec3 moonDir = normalize(vec3(-.5,.35,-.8));
        float near = pow(max(dot(n, moonDir),0.), 12.);
        vec3 night = mix(vec3(.012,.022,.036), vec3(.004,.009,.02), h);
        float deep = smoothstep(.38,.72, cl*.75+cl2*.25);
        night = mix(night, vec3(.028,.038,.055) + near*vec3(.16,.2,.3), deep);
        night += near*(1.-deep)*vec3(.12,.16,.26) + smoothstep(.9996,.9998,dot(n,moonDir))*(1.-deep)*vec3(1.4,1.5,1.7);
        night += flash*(.25+deep*cl2*1.6)*vec3(.32,.36,.5)*pow(max(dot(n,normalize(vec3(.6,.3,-.7))),0.),2.);
        // sunrise
        vec3 sunDir = normalize(vec3(.55,.2,.82));
        float s = max(dot(n, sunDir), 0.);
        vec3 morning = mix(vec3(.78,.55,.38), vec3(.13,.29,.52), smoothstep(0.,.42,h));
        morning += vec3(1.,.5,.2)*pow(s,6.)*.45 + vec3(1.,.86,.6)*pow(s,90.) + smoothstep(.9993,.9996,s)*vec3(4.,3.,1.8);
        float wisp = smoothstep(.48,.82, cl)*smoothstep(0.,.08,h);
        morning = mix(morning, mix(vec3(.55,.35,.38), vec3(1.,.82,.66), cl2), wisp*.75);
        // below the horizon is deep water, so nothing pale shows up through the sea
        vec3 deepSea = mix(vec3(.004,.012,.022), vec3(.012,.07,.1), dawn);
        gl_FragColor = vec4(mix(mix(night, morning, dawn), deepSea, smoothstep(0.,.12,-n.y)), 1.);
        #include <colorspace_fragment>
      }`,
  }));
  sky.frustumCulled = false; sky.renderOrder = -1;
  return { mesh: sky, u };
}

/* ---------- spray thrown off a bow ---------- */
export function makeSpray(count = 700) {
  const pos = new Float32Array(count * 3).fill(-99), vel = new Float32Array(count * 3), life = new Float32Array(count);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dot = document.createElement('canvas'); dot.width = dot.height = 32;
  const c = dot.getContext('2d'), fade = c.createRadialGradient(16, 16, 1, 16, 16, 15);
  fade.addColorStop(0, 'rgba(255,255,255,1)'); fade.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = fade; c.fillRect(0, 0, 32, 32);
  const points = new THREE.Points(g, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(dot), color: 0xbcd4e4, size: 0.12, transparent: true, opacity: 0.6, depthWrite: false }));
  points.frustumCulled = false;
  let next = 0, owed = 0;
  const put = (x, y, z, vx, vy, vz) => { const i = next = (next + 1) % count; pos.set([x, y, z], i * 3); vel.set([vx, vy, vz], i * 3); life[i] = 0.9; };
  return {
    points,
    // a splash: a crown of drops thrown up and out
    burst(x, y, z, n, power) {
      for (let k = 0; k < n; k++) {
        const a = Math.random() * 6.28, out = (0.3 + Math.random() * 0.9) * power;
        put(x + Math.cos(a) * 0.15, y + 0.05, z + Math.sin(a) * 0.15, Math.cos(a) * out, (0.6 + Math.random() * 1.8) * power, Math.sin(a) * out);
      }
    },
    // from: the boat, or null when nothing is moving fast enough to throw water
    step(dt, from, yaw, speed, level) {
      if (from) for (owed += dt * Math.abs(speed) * 26; owed >= 1; owed--) {
        const i = next = (next + 1) % count, side = i % 2 ? 1 : -1, fx = -Math.sin(yaw), fz = -Math.cos(yaw), bow = (speed > 0 ? 2.4 : -2) - Math.random() * 1.4;
        pos.set([from.x + fx * bow - fz * side * 1.3, level + 0.1, from.z + fz * bow + fx * side * 1.3], i * 3);
        vel.set([-fz * side * (0.8 + Math.random()) + fx * speed * 0.2, 1 + Math.random() * 1.8, fx * side * (0.8 + Math.random()) + fz * speed * 0.2], i * 3);
        life[i] = 0.9;
      }
      for (let i = 0; i < count; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt; vel[i * 3 + 1] -= 6 * dt;
        for (let k = 0; k < 3; k++) pos[i * 3 + k] += vel[i * 3 + k] * dt;
        if (life[i] <= 0 || pos[i * 3 + 1] < level - 0.1) { life[i] = 0; pos[i * 3 + 1] = -99; }
      }
      g.attributes.position.needsUpdate = true;
    },
  };
}

/* ---------- sea water pouring in through the hull ---------- */
const NOISE = `float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
  float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }`;

// A breach at +y `top` in a wall (local z = 0): the stream arcs out along +z, lands at `bottom`
// and runs away across the floor. `spread` is how far it has run; `deep` is 1 once it lands in flood water.
export function makePour() {
  const u = { time: { value: 0 }, top: { value: 2.6 }, bottom: { value: 0 }, reach: { value: 1.15 }, spread: { value: 0.6 }, deep: { value: 0 } };
  const group = new THREE.Group();
  const mat = (vertexShader, fragmentShader) => new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader, fragmentShader });

  // the falling stream: a rounded ribbon that follows the arc the whole way down
  const stream = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 24, 40), mat(
    `uniform float time, top, bottom, reach; varying float t, a; varying vec3 nv, eye;
    void main(){ t = 1. - uv.y; a = uv.x*6.2831853;
      float drop = top - bottom;
      vec2 side = normalize(vec2(reach, 2.*drop*t));              // (up, out), square to the flow
      float shake = 1. + t*(.07*sin(t*9. - time*11. + a*2.) + .05*sin(t*19. - time*17. - a*3.));
      float rx = (.24 + .2*t)*shake, ry = (.085 - .035*t)*shake;
      vec3 p = vec3(cos(a)*rx, top - drop*t*t + side.x*sin(a)*ry, .04 + reach*t + side.y*sin(a)*ry);
      vec4 mv = modelViewMatrix*vec4(p,1.);
      nv = normalMatrix*vec3(cos(a)/rx, side.x*sin(a)/ry, side.y*sin(a)/ry); eye = -mv.xyz;
      gl_Position = projectionMatrix*mv; }`,
    `uniform float time; varying float t, a; varying vec3 nv, eye; ${NOISE}
    void main(){
      float along = sqrt(t + .03)*5. - time*4.2;                  // water speeds up as it falls
      vec2 ring = vec2(cos(a), sin(a))*4.;
      // long streaks drawn out along the flow
      float s = noise(vec2(ring.x*1.3 + ring.y*.8, along*.55))*.6 + noise(vec2(ring.y*3.1 - ring.x*1.7, along*1.3 - time*2.))*.4;
      float rim = pow(1. - abs(dot(normalize(nv), normalize(eye))), 2.);
      float froth = smoothstep(.72, 1., t);
      vec3 c = mix(vec3(.04,.19,.23), vec3(.4,.62,.68), smoothstep(.42,.75,s));
      c = mix(c, vec3(.82,.9,.93), clamp(rim*.55 + froth*(.35 + s*.6) + smoothstep(.72,.9,s)*.5, 0., 1.));
      gl_FragColor = vec4(c, clamp(.62 + rim*.3 + s*.2 + froth*.2, 0., .96)*smoothstep(0., .05, t + .02));
      #include <colorspace_fragment>
    }`));

  // where it lands: churning foam, then a sheet running outwards over the floor
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(12, 9).rotateX(-Math.PI / 2).translate(0, 0, 4.5), mat(
    `varying vec2 q; void main(){ q = position.xz; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    `uniform float time, reach, spread, deep; varying vec2 q; ${NOISE}
    void main(){
      vec2 o = q - vec2(0., reach); float d = length(o*vec2(.85, 1.)), ang = atan(o.y, o.x);
      float ragged = (noise(o*1.7) - .5)*.9 + (noise(o*5.) - .5)*.25;
      float edge = mix(spread, 1.1, deep) + ragged;
      if (d > edge) discard;
      float run = noise(vec2(ang*5., d*2.6 - time*3.4))*.6 + noise(vec2(ang*11. + 7., d*5.5 - time*6.))*.4;
      float wave = sin(d*11. - time*9. + noise(o*2.)*4.)*.5 + .5;
      float churn = (1. - smoothstep(.2, .95, d))*(.45 + .7*noise(o*9. - time*5.));
      float lip = smoothstep(edge - .22, edge - .02, d)*(1. - deep);
      vec3 c = mix(vec3(.02,.13,.17), vec3(.25,.47,.55), smoothstep(.45,.8,run)*.8 + wave*.18);
      float white = clamp(churn + lip*.6 + smoothstep(.7,.92,run)*.45, 0., 1.);
      c = mix(c, vec3(.8,.9,.93), white);
      float body = .66 + white*.3;
      float foam = white*(1. - smoothstep(.6, edge, d));
      gl_FragColor = vec4(c, mix(body*(1. - .25*smoothstep(edge - .1, edge, d)), foam, deep));
      #include <colorspace_fragment>
    }`));
  sheet.renderOrder = 1; stream.renderOrder = 2;

  // the hole torn in the plating
  const hole = new THREE.Mesh(new THREE.CircleGeometry(1, 11), new THREE.MeshBasicMaterial({ color: 0x04080a }));
  hole.scale.set(0.42, 0.17, 1); hole.position.set(0, u.top.value, 0.035);
  stream.frustumCulled = sheet.frustumCulled = false;
  group.add(hole, stream, sheet);
  // height of the breach and of whatever it lands on
  const set = (top, bottom) => { u.top.value = top; u.bottom.value = bottom; hole.position.y = top; sheet.position.y = bottom + 0.04; };
  return { mesh: group, u, set };
}
