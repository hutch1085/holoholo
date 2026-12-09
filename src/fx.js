// Billboard particle system (one instanced draw call): dust, spray, wake foam, smoke, fire, sparks, splashes, spouts, confetti.
import * as THREE from 'three';

const MAX = 2400;
const PRESETS = {
  dust: { c: [0.62, 0.52, 0.40], a: 0.55, s0: 0.8, s1: 4.5, life: 1.4, g: -0.3, drag: 1.2 },
  dirt: { c: [0.55, 0.30, 0.18], a: 0.6, s0: 0.7, s1: 3.5, life: 1.2, g: -0.5, drag: 1.4 },
  spray: { c: [0.92, 0.97, 1.0], a: 0.7, s0: 0.5, s1: 2.4, life: 0.9, g: 9.8, drag: 0.6 },
  wake: { c: [0.95, 0.98, 1.0], a: 0.55, s0: 1.4, s1: 6.5, life: 3.2, g: 0, drag: 2.2, flat: 1 },
  splash: { c: [0.9, 0.96, 1.0], a: 0.85, s0: 1.0, s1: 4.5, life: 1.4, g: 9.8, drag: 0.4 },
  smoke: { c: [0.25, 0.25, 0.27], a: 0.6, s0: 2.0, s1: 11, life: 3.5, g: -1.6, drag: 0.6 },
  steam: { c: [0.85, 0.86, 0.88], a: 0.35, s0: 3, s1: 16, life: 4.5, g: -2.2, drag: 0.4 },
  lava: { c: [1.0, 0.48, 0.1], a: 1, s0: 9, s1: 3.5, life: 3.6, g: 9.8, drag: 0.04, add: 1 },
  fountain: { c: [1.0, 0.27, 0.03], a: 1, s0: 11, s1: 5, life: 7.5, g: 9.8, drag: 0.02, add: 1 },   // Halemaʻumaʻu's episodes: the whole arc, up and back down
  spatter: { c: [0.09, 0.075, 0.07], a: 1, s0: 6, s1: 4, life: 7.5, g: 9.8, drag: 0.02 },               // ...and the clots that have cooled black on the way
  mist: { c: [0.96, 0.98, 1.0], a: 0.22, s0: 2.5, s1: 9, life: 2.6, g: -0.9, drag: 0.8 },
  fire: { c: [1.0, 0.55, 0.15], a: 0.9, s0: 2.6, s1: 0.8, life: 0.9, g: -6, drag: 0.5, add: 1 },
  spark: { c: [1.0, 0.8, 0.35], a: 1, s0: 0.25, s1: 0.1, life: 0.7, g: 9.8, drag: 0.2, add: 1 },
  spout: { c: [0.92, 0.95, 0.98], a: 0.6, s0: 1.2, s1: 5, life: 2.2, g: 3.5, drag: 0.8 },
  water: { c: [0.55, 0.78, 0.95], a: 0.75, s0: 0.6, s1: 2.0, life: 1.6, g: 9.8, drag: 0.3 },
  confetti: { c: [1, 1, 1], a: 1, s0: 0.35, s1: 0.35, life: 2.6, g: 3, drag: 1.5 },
  rotor: { c: [0.9, 0.95, 1.0], a: 0.5, s0: 1.2, s1: 7, life: 1.2, g: 0.5, drag: 1.0 },
  glow: { c: [1.0, 0.85, 0.4], a: 0.9, s0: 1.5, s1: 3.0, life: 0.6, g: -1, drag: 0.5, add: 1 },
  flame: { c: [1.0, 0.5, 0.12], a: 1.0, s0: 14, s1: 4, life: 1.4, g: -6, drag: 0.7, add: 1 },          // a brush fire's tongues of flame (among the burnt snags)
  blaze: { c: [1.0, 0.66, 0.24], a: 1.0, s0: 22, s1: 7, life: 1.1, g: -7, drag: 0.6, add: 1 },          // ...and the bright heart of it
  plume: { c: [0.66, 0.63, 0.58], a: 0.85, s0: 16, s1: 80, life: 15, g: -1.4, drag: 0.05 },            // ...and its smoke: a sunlit tan-grey column leaning downwind
};
export class FX {
  constructor() {
    this.p = new Float32Array(MAX * 18); this.n = 0; this.next = 0;
    const geo = new THREE.InstancedBufferGeometry(); const q = new THREE.PlaneGeometry(1, 1);
    geo.index = q.index; geo.attributes.position = q.attributes.position; geo.attributes.uv = q.attributes.uv;
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aExt = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 2), 2).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aPos', this.aPos); geo.setAttribute('aCol', this.aCol); geo.setAttribute('aExt', this.aExt);
    geo.instanceCount = 0; this.geo = geo;
    const mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uLight: { value: new THREE.Color(1, 1, 1) } }]), transparent: true, depthWrite: false, fog: true,
      vertexShader: `
        #include <common>
        #include <fog_pars_vertex>
        #include <logdepthbuf_pars_vertex>
        attribute vec4 aPos; attribute vec4 aCol; attribute vec2 aExt; varying vec4 vCol; varying vec2 vUv; varying float vAdd;
        void main(){
          vUv = uv; vCol = aCol; vAdd = aExt.y;
          vec4 mvPosition;
          if (aExt.x > 0.5) { // flat on water
            vec4 wp = vec4(aPos.xyz + vec3(position.x, 0.0, -position.y) * aPos.w, 1.0);
            mvPosition = viewMatrix * wp;
          } else {
            mvPosition = viewMatrix * vec4(aPos.xyz, 1.0); mvPosition.xy += position.xy * aPos.w;
          }
          gl_Position = projectionMatrix * mvPosition;
          #include <logdepthbuf_vertex>
          #include <fog_vertex>
        }`,
      fragmentShader: `
        #include <common>
        #include <fog_pars_fragment>
        #include <logdepthbuf_pars_fragment>
        uniform vec3 uLight; varying vec4 vCol; varying vec2 vUv; varying float vAdd;
        void main(){
          #include <logdepthbuf_fragment>
          float d = length(vUv - 0.5) * 2.0;
          float a = smoothstep(1.0, 0.0, d); a *= a;
          vec3 c = vCol.rgb * (vAdd > 0.5 ? vec3(1.6) : uLight);
          gl_FragColor = vec4(c, vCol.a * a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    this.mat = mat;
    this.mesh = new THREE.Mesh(geo, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
  }
  emit(type, x, y, z, vx = 0, vy = 0, vz = 0, n = 1, spread = 1, color = null) {
    const P = PRESETS[type];
    for (let i = 0; i < n; i++) {
      const k = this.next; this.next = (this.next + 1) % MAX; if (this.n < MAX) this.n++;
      const o = k * 18, p = this.p;
      p[o] = x + (Math.random() - 0.5) * spread; p[o + 1] = y + (Math.random() - 0.5) * spread * 0.5; p[o + 2] = z + (Math.random() - 0.5) * spread;
      p[o + 3] = vx + (Math.random() - 0.5) * spread * 2; p[o + 4] = vy + Math.random() * spread; p[o + 5] = vz + (Math.random() - 0.5) * spread * 2;
      p[o + 6] = 0; p[o + 7] = P.life * (0.7 + Math.random() * 0.6);
      const c = color || P.c; const v = type === 'confetti' ? 1 : 0.9 + Math.random() * 0.2;
      if (type === 'confetti') { const h = Math.random(); const cc = new THREE.Color().setHSL(h, 0.85, 0.6); p[o + 8] = cc.r; p[o + 9] = cc.g; p[o + 10] = cc.b; }
      else { p[o + 8] = c[0] * v; p[o + 9] = c[1] * v; p[o + 10] = c[2] * v; }
      p[o + 11] = P.a; p[o + 12] = P.s0; p[o + 13] = P.s1; p[o + 14] = (P.flat ? 1 : 0) + (P.add ? 2 : 0); p[o + 15] = P.g; p[o + 16] = P.drag;
    }
  }
  update(dt, light) {
    const p = this.p, ap = this.aPos.array, ac = this.aCol.array, ae = this.aExt.array;
    let w = 0;
    for (let k = 0; k < MAX; k++) {
      const o = k * 18; if (p[o + 7] <= 0) continue;
      p[o + 6] += dt; const t = p[o + 6] / p[o + 7];
      if (t >= 1) { p[o + 7] = 0; continue; }
      const g = p[o + 15], drag = p[o + 16];
      const f = Math.exp(-drag * dt);
      p[o + 3] *= f; p[o + 4] = p[o + 4] * f - g * dt; p[o + 5] *= f;
      p[o] += p[o + 3] * dt; p[o + 1] += p[o + 4] * dt; p[o + 2] += p[o + 5] * dt;
      const fl = p[o + 14];
      if ((fl & 1) === 0 && p[o + 1] < -0.2 && g > 0) { p[o + 7] = 0; continue; }
      ap[w * 4] = p[o]; ap[w * 4 + 1] = p[o + 1]; ap[w * 4 + 2] = p[o + 2]; ap[w * 4 + 3] = p[o + 12] + (p[o + 13] - p[o + 12]) * t;
      ac[w * 4] = p[o + 8]; ac[w * 4 + 1] = p[o + 9]; ac[w * 4 + 2] = p[o + 10]; ac[w * 4 + 3] = p[o + 11] * (1 - t) * Math.min(1, t * 8);
      ae[w * 2] = fl & 1; ae[w * 2 + 1] = (fl & 2) ? 1 : 0;
      w++;
    }
    this.geo.instanceCount = w;
    this.aPos.needsUpdate = this.aCol.needsUpdate = this.aExt.needsUpdate = true;
    this.aPos.addUpdateRange(0, w * 4); this.aCol.addUpdateRange(0, w * 4); this.aExt.addUpdateRange(0, w * 2);
    if (light) this.mat.uniforms.uLight.value.copy(light);
  }
}
