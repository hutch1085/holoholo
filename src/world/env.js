// Sky reflections for glossy materials (vehicle paint, glass, chrome): the current sky gradient is captured into a small
// prefiltered environment map every few seconds. Only materials registered here use it, so terrain/buildings are unchanged.
import * as THREE from 'three';

export const ENV = { tex: null, mats: new Set(), use(m, intensity = 1) { m.envMapIntensity = intensity; this.mats.add(m); if (this.tex) m.envMap = this.tex; return m; } };

export class EnvLight {
  constructor(renderer, sky) {
    this.sky = sky; this.pm = new THREE.PMREMGenerator(renderer); this.t = 0; this.rt = null;
    this.u = { uZ: { value: new THREE.Color() }, uH: { value: new THREE.Color() }, uG: { value: new THREE.Color() }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunC: { value: new THREE.Color() } };
    const m = new THREE.ShaderMaterial({
      uniforms: this.u, side: THREE.BackSide, depthWrite: false,
      vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 uZ; uniform vec3 uH; uniform vec3 uG; uniform vec3 uSunC; uniform vec3 uSun; varying vec3 vD;
        void main(){ vec3 d = normalize(vD); float y = d.y;
          vec3 c = y > 0.0 ? mix(uH, uZ, pow(y, 0.55)) : mix(uH * 0.85, uG, smoothstep(0.0, 0.22, -y));
          c += uSunC * (pow(max(dot(d, uSun), 0.0), 220.0) * 6.0 + pow(max(dot(d, uSun), 0.0), 12.0) * 0.25);
          gl_FragColor = vec4(c, 1.0); }`,
    });
    this.scene = new THREE.Scene(); this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), m));
  }
  update(dt, force = false) {
    this.t -= dt; if (this.t > 0 && !force) return; this.t = 4;
    const S = this.sky, day = 1 - S.night;
    this.u.uZ.value.copy(S.zenith); this.u.uH.value.copy(S.horizon);
    this.u.uG.value.setRGB(0.16, 0.17, 0.14).multiplyScalar(0.15 + 0.85 * day);       // ground bounce below the horizon
    this.u.uSun.value.copy(S.sunDir);
    this.u.uSunC.value.copy(S.sun.color).multiplyScalar(Math.max(0, Math.min(1, S.sunDir.y * 5 + 0.1)) * S.sun.intensity / 3);
    const old = this.rt; this.rt = this.pm.fromScene(this.scene, 0, 0.1, 100, { size: 256 });
    ENV.tex = this.rt.texture;
    for (const m of ENV.mats) { const had = !!m.envMap; m.envMap = ENV.tex; if (!had) m.needsUpdate = true; }
    if (old) old.dispose();
  }
}
