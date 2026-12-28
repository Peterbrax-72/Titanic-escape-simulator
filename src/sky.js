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
        gl_FragColor = vec4(mix(night, morning, dawn), 1.);
        #include <colorspace_fragment>
      }`,
  }));
  sky.frustumCulled = false; sky.renderOrder = -1;
  return { mesh: sky, u };
}

/* ---------- spray thrown off a bow ---------- */
export function makeSpray(count = 260) {
  const pos = new Float32Array(count * 3).fill(-99), vel = new Float32Array(count * 3), life = new Float32Array(count);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dot = document.createElement('canvas'); dot.width = dot.height = 32;
  const c = dot.getContext('2d'), fade = c.createRadialGradient(16, 16, 1, 16, 16, 15);
  fade.addColorStop(0, 'rgba(255,255,255,1)'); fade.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = fade; c.fillRect(0, 0, 32, 32);
  const points = new THREE.Points(g, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(dot), color: 0xbcd4e4, size: 0.2, transparent: true, opacity: 0.55, depthWrite: false }));
  points.frustumCulled = false;
  let next = 0, owed = 0;
  return {
    points,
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
