// Soft contact shadow under the player's vehicle: grounds the bike on the road and the helicopter when landing.
import * as THREE from 'three';

const SIZE = { bike: [0.95, 2.4, 0.55], heli: [3.0, 10.5, 0.5], boat: [2.9, 8.0, 0.12] };   // width, length, opacity
export class ContactShadow {
  constructor(scene) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    const gr = x.createRadialGradient(32, 32, 2, 32, 32, 31); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.65)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    this.mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, color: 0x000000, opacity: 0.5, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, fog: true });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), this.mat); this.mesh.renderOrder = 1; this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.n = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.qy = new THREE.Quaternion(); this.up = new THREE.Vector3(0, 1, 0);
  }
  update(v, world) {
    const S = SIZE[v.kind]; if (!S || !v.obj || !v.obj.visible) { this.mesh.visible = false; return; }
    const H = world.heights, x = v.pos.x, z = v.pos.z;
    const land = H.h(x, z), gy = Math.max(land, v.kind === 'boat' ? v.pos.y : 0.02), agl = Math.max(0, v.pos.y - gy);
    // the helicopter's shadow stays on the ground much higher up: it is how you judge where you'll set down (a landing
    // that looked inside the ring from above came down 160 ft short, in a tree)
    const fade = 1 - Math.min(1, Math.max(0, (agl - 1.5) / (v.kind === 'heli' ? 160 : 40)));
    this.mesh.visible = fade > 0.02;
    if (!this.mesh.visible) return;
    const e = 1.2, onLand = land > 0.05;
    if (onLand) this.n.set(H.h(x - e, z) - H.h(x + e, z), 2 * e, H.h(x, z - e) - H.h(x, z + e)).normalize(); else this.n.set(0, 1, 0);
    this.q.setFromUnitVectors(this.up, this.n); this.qy.setFromAxisAngle(this.up, v.yaw);
    this.mesh.quaternion.copy(this.q).multiply(this.qy);
    const grow = 1 + Math.min(agl, v.kind === 'heli' ? 45 : 1e9) * 0.03; this.mesh.scale.set(S[0] * grow, 1, S[1] * grow);
    this.mesh.position.set(x, gy + 0.04, z);
    this.mat.opacity = S[2] * fade / Math.sqrt(grow);
  }
}
