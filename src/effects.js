// Particles (dust, mud, water, smoke) and tyre tracks
import * as THREE from 'three';

export class Particles {
  constructor(scene, max = 2500) {
    this.max = max;
    this.count = 0;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.grow = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.grav = new Float32Array(max);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo = geo;
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { scale: { value: 600 }, fogColor: { value: scene.fog.color }, fogNear: { value: scene.fog.near }, fogFar: { value: scene.fog.far } },
      vertexShader: `
        attribute float size; attribute float alpha; attribute vec3 color;
        varying vec3 vColor; varying float vAlpha; varying float vDepth; uniform float scale;
        void main(){ vColor = color; vAlpha = alpha;
          vec4 mv = modelViewMatrix * vec4(position,1.0); vDepth = -mv.z;
          gl_PointSize = size * scale / max(-mv.z, 0.1); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `
        varying vec3 vColor; varying float vAlpha; varying float vDepth;
        uniform vec3 fogColor; uniform float fogNear; uniform float fogFar;
        void main(){ vec2 c = gl_PointCoord - 0.5; float d = dot(c,c);
          if (d > 0.25) discard;
          float a = vAlpha * smoothstep(0.25, 0.05, d);
          float fog = smoothstep(fogNear, fogFar, vDepth);
          gl_FragColor = vec4(mix(vColor, fogColor, fog), a); }`,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.mat = mat;
  }

  emit(x, y, z, vx, vy, vz, r, g, b, size, life, opts = {}) {
    let i = this.count;
    if (i >= this.max) { i = Math.floor(Math.random() * this.max); } else this.count++;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.col[i * 3] = r; this.col[i * 3 + 1] = g; this.col[i * 3 + 2] = b;
    this.size[i] = size; this.life[i] = life; this.maxLife[i] = life;
    this.grow[i] = opts.grow ?? 1.2; this.drag[i] = opts.drag ?? 1.5; this.grav[i] = opts.grav ?? 2;
    this.alpha[i] = opts.alpha ?? 0.8;
    this.baseAlpha = this.baseAlpha || new Float32Array(this.max);
    this.baseAlpha[i] = opts.alpha ?? 0.8;
  }

  update(dt, viewportHeight) {
    this.mat.uniforms.scale.value = viewportHeight * 0.9;
    for (let i = 0; i < this.count; i++) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) { // swap-remove
        const j = --this.count;
        if (i !== j) {
          for (let k = 0; k < 3; k++) { this.pos[i * 3 + k] = this.pos[j * 3 + k]; this.vel[i * 3 + k] = this.vel[j * 3 + k]; this.col[i * 3 + k] = this.col[j * 3 + k]; }
          this.size[i] = this.size[j]; this.life[i] = this.life[j]; this.maxLife[i] = this.maxLife[j];
          this.grow[i] = this.grow[j]; this.drag[i] = this.drag[j]; this.grav[i] = this.grav[j]; this.baseAlpha[i] = this.baseAlpha[j];
        }
        i--; continue;
      }
      const d = Math.exp(-this.drag[i] * dt);
      this.vel[i * 3] *= d; this.vel[i * 3 + 2] *= d;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * d - this.grav[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.size[i] += this.grow[i] * dt;
      const t = this.life[i] / this.maxLife[i];
      this.alpha[i] = this.baseAlpha[i] * Math.min(1, t * 2.5);
    }
    this.geo.setDrawRange(0, this.count);
    for (const k of ['position', 'color', 'size', 'alpha']) this.geo.attributes[k].needsUpdate = true;
  }
}

export class TireTracks {
  constructor(scene, max = 1600) {
    this.max = max; this.idx = 0;
    const pos = new Float32Array(max * 4 * 3);
    const col = new Float32Array(max * 4 * 4);
    const index = [];
    for (let i = 0; i < max; i++) { const b = i * 4; index.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setIndex(index);
    this.geo = geo;
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    scene.add(mesh);
    this.mesh = mesh;
    this.last = [];
  }

  // add a segment from a to b (both THREE.Vector3 on the ground) with width w
  add(id, a, b, normal, w, color, alpha) {
    const dx = b.x - a.x, dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.01) return;
    const sx = (-dz / len) * w * 0.5, sz = (dx / len) * w * 0.5;
    const i = this.idx; this.idx = (this.idx + 1) % this.max;
    const p = this.geo.attributes.position.array, c = this.geo.attributes.color.array;
    const lift = 0.04;
    const prev = this.last[id];
    const set = (v, x, y, z) => { p[(i * 4 + v) * 3] = x; p[(i * 4 + v) * 3 + 1] = y + lift; p[(i * 4 + v) * 3 + 2] = z; };
    if (prev) { set(0, prev[0], prev[1], prev[2]); set(1, prev[3], prev[4], prev[5]); }
    else { set(0, a.x + sx, a.y, a.z + sz); set(1, a.x - sx, a.y, a.z - sz); }
    set(2, b.x + sx, b.y, b.z + sz); set(3, b.x - sx, b.y, b.z - sz);
    this.last[id] = [b.x + sx, b.y, b.z + sz, b.x - sx, b.y, b.z - sz];
    for (let v = 0; v < 4; v++) { c.set([color[0], color[1], color[2], alpha], (i * 4 + v) * 4); }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
  }
  break(id) { this.last[id] = null; }
  clear() {
    this.geo.attributes.color.array.fill(0);
    this.geo.attributes.color.needsUpdate = true;
    this.last = [];
  }
}
