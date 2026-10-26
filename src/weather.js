// Icelandic drizzle: rain streaks that follow the camera, plus darker, foggier light while it rains
import * as THREE from 'three';

const COUNT = 1600, BOX = 34, HEIGHT = 22;

export class Rain {
  constructor(scene, world) {
    this.world = world; this.scene = scene;
    this.intensity = 0; this.target = 0;
    const pos = new Float32Array(COUNT * 6);
    this.drops = new Float32Array(COUNT * 3);
    for (let i = 0; i < COUNT; i++) {
      this.drops[i * 3] = (Math.random() - 0.5) * BOX * 2;
      this.drops[i * 3 + 1] = Math.random() * HEIGHT;
      this.drops[i * 3 + 2] = (Math.random() - 0.5) * BOX * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo = geo;
    this.mesh = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xb4c2cc, transparent: true, opacity: 0, depthWrite: false }));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
    this.base = { near: scene.fog.near, far: scene.fog.far, sun: world.sun.intensity, exposure: null };
  }

  set(raining) { this.target = raining ? 1 : 0; }
  get raining() { return this.intensity > 0.3; }

  update(dt, cam, carVel) {
    this.intensity += Math.sign(this.target - this.intensity) * Math.min(Math.abs(this.target - this.intensity), dt * 0.5);
    const k = this.intensity;
    const fog = this.scene.fog;
    fog.near = this.base.near * (1 - k * 0.7);
    fog.far = this.base.far * (1 - k * 0.6);
    this.world.sun.intensity = this.base.sun * (1 - k * 0.55);
    this.mesh.visible = k > 0.01;
    if (!this.mesh.visible) return;
    this.mesh.material.opacity = 0.38 * k;
    const p = this.geo.attributes.position.array;
    const fall = 16 * dt, wx = 2.5 - (carVel ? carVel.x * 0.3 : 0), wz = 1.2 - (carVel ? carVel.z * 0.3 : 0);
    const len = 0.9;
    for (let i = 0; i < COUNT; i++) {
      let x = this.drops[i * 3], y = this.drops[i * 3 + 1], z = this.drops[i * 3 + 2];
      y -= fall; x += 2.5 * dt; z += 1.2 * dt;
      if (y < 0) { y += HEIGHT; x = (Math.random() - 0.5) * BOX * 2; z = (Math.random() - 0.5) * BOX * 2; }
      if (x > BOX) x -= BOX * 2; if (x < -BOX) x += BOX * 2;
      if (z > BOX) z -= BOX * 2; if (z < -BOX) z += BOX * 2;
      this.drops[i * 3] = x; this.drops[i * 3 + 1] = y; this.drops[i * 3 + 2] = z;
      const bx = cam.x + x, by = cam.y - 6 + y, bz = cam.z + z;
      // streak direction includes the car's own motion so rain slants toward the driver
      const vx = wx / 16, vz = wz / 16;
      p[i * 6] = bx; p[i * 6 + 1] = by; p[i * 6 + 2] = bz;
      p[i * 6 + 3] = bx - vx * len; p[i * 6 + 4] = by + len; p[i * 6 + 5] = bz - vz * len;
    }
    this.geo.attributes.position.needsUpdate = true;
  }
}
