// Real sun shadows near the player: one shadow map from the sun (or nothing at night), a box that follows the
// spot where the player's own shadow falls, nudged ahead along the view, snapped to whole shadow texels so the
// edges don't crawl as you ride. The box grows as you climb in the helicopter and the shadows fade out above the
// rooftops; they fade with the light at dusk and under squalls. The outer band of the box fades to unshadowed,
// so there is no hard line where shadows stop.
import * as THREE from 'three';

{
  const K = 'shadowmap_pars_fragment', R = 'return mix( 1.0, shadow, shadowIntensity );';
  const src = THREE.ShaderChunk[K];
  if (src.includes(R)) {
    THREE.ShaderChunk[K] = src.split(R).join(`vec2 shEdge = abs( shadowCoord.xy - 0.5 ) * 2.0;
			return mix( 1.0, shadow, shadowIntensity * ( 1.0 - smoothstep( 0.68, 0.97, max( shEdge.x, shEdge.y ) ) ) );`);
  }
}

// flag a model's lit, opaque meshes to cast and receive (glows, sprites and see-through parts are left out)
export function shadowize(root, cast = true, receive = true, minR = 0.1) {
  root.traverse((o) => {
    if (!o.isMesh || o.isSprite) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (!mats.every((m) => m && (m.isMeshLambertMaterial || m.isMeshStandardMaterial || m.isMeshPhongMaterial) && !m.transparent)) return;
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    const big = o.geometry.boundingSphere.radius * Math.max(o.scale.x, o.scale.y, o.scale.z) >= minR;   // gloves, bolts, lamps: not worth a shadow draw
    o.castShadow = cast && big; o.receiveShadow = receive;
  });
  return root;
}

const smooth = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class SunShadows {
  constructor(world) {
    this.w = world;
    const r = world.renderer, sun = world.sky.sun, s = sun.shadow;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false;
    sun.castShadow = true;
    s.mapSize.set(2048, 2048); s.radius = 1.6; s.bias = -0.00002; s.normalBias = 0.05;
    s.camera.near = 1; s.camera.far = 3000; s.camera.up.set(0, 0, 1);   // never parallel to a sun that's above the horizon
    world.scene.add(sun.target);
    this.base = 70; this.maxHalf = 220; this.fadeAgl = [160, 320]; this.half = 0; this.D = 1500; this.k = 0; this.strength = 0.82; this.enabled = true;
    this.c = new THREE.Vector3(); this.f = new THREE.Vector3(); this.L = new THREE.Vector3(); this.Rt = new THREE.Vector3(); this.Up = new THREE.Vector3();
    this.setQuality(2);
  }
  setQuality(q) {
    const size = [1024, 1536, 2048, 2048][q];
    this.base = [42, 52, 66, 84][q]; this.maxHalf = [110, 150, 220, 300][q]; this.fadeAgl = [[110, 220], [150, 280], [200, 380], [260, 480]][q];
    const s = this.w.sky.sun.shadow;
    if (s.mapSize.x !== size) { s.mapSize.set(size, size); if (s.map) { s.map.dispose(); s.map = null; } }
    this.half = 0;
  }
  // the Settings switch (and the phone auto-fallback): off means no shadow pass and no shadow lookups at all
  setEnabled(on) {
    on = !!on; if (on === this.enabled) return; this.enabled = on;
    const W = this.w, sun = W.sky.sun; W.renderer.shadowMap.enabled = on; sun.castShadow = on;
    if (!on && sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  }
  setHalf(h) {
    if (h === this.half) return;
    this.half = h; const cam = this.w.sky.sun.shadow.camera;
    cam.left = -h; cam.bottom = -h; cam.right = h; cam.top = h; cam.far = this.D + h + 900; cam.updateProjectionMatrix();
  }
  update(dt, focus) {
    if (!this.enabled) return;
    const W = this.w, sky = W.sky, sun = sky.sun, s = sun.shadow, SM = W.renderer.shadowMap;
    const L = this.L.copy(sun.position).normalize();      // the sky has just pointed the light (sun, or moon at night)
    const gy = Math.max(0, W.heights.h(focus.x, focus.z, false)), agl = Math.max(0, focus.y - gy);
    // daylight only, gone near the horizon, softened by squalls and storms, and faded out high above the ground
    // (the sun's own height, not the light's: after dark the light swings to the moon, which must not pop shadows in)
    const k = (1 - sky.night) * smooth(sky.sunDir.y, 0.035, 0.15) * (1 - 0.85 * Math.max(sky.storm || 0, (sky.wet || 0) * 0.8)) *
      (1 - smooth(agl, this.fadeAgl[0], this.fadeAgl[1]));
    this.k = k; s.intensity = this.strength * k;
    if (k < 0.01) { SM.needsUpdate = false; return; }
    // the box widens with height (quantised in √2 steps so texels don't swim while climbing)
    const want = Math.min(this.maxHalf, this.base + agl * 0.9), step = Math.pow(2, Math.round(Math.log2(want / this.base) * 2) / 2);
    this.setHalf(Math.min(this.maxHalf, this.base * step));
    const h = this.half;
    // centre: where the player's shadow lands (it's off to one side when flying), pushed ahead along the view
    const c = this.c.set(focus.x, gy, focus.z);
    if (agl > 0.5) { const t = Math.min(agl, 400) / Math.max(L.y, 0.2); c.x -= L.x * t; c.z -= L.z * t; }
    W.camera.getWorldDirection(this.f); this.f.y = 0;
    if (this.f.lengthSq() > 1e-4) c.addScaledVector(this.f.normalize(), h * 0.32);
    // snap to whole texels on the light's own axes (the same basis the shadow camera's lookAt builds)
    const Rt = this.Rt.crossVectors(s.camera.up, L).normalize(), Up = this.Up.crossVectors(L, Rt), tex = 2 * h / s.mapSize.x;
    const a = c.dot(Rt), b = c.dot(Up);
    c.addScaledVector(Rt, Math.round(a / tex) * tex - a).addScaledVector(Up, Math.round(b / tex) * tex - b);
    sun.position.copy(c).addScaledVector(L, this.D); sun.target.position.copy(c);
    sun.updateMatrixWorld(); sun.target.updateMatrixWorld();
    SM.needsUpdate = true;
  }
}
