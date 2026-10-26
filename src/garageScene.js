// The 3D workshop: polished concrete, corrugated walls, tools, tyres, flags and proper lighting.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { makeCanvasTexture, drawIcelandFlag, bannerTexture } from './scene.js';

const VIEWS = {
  orbit: { pos: [6.2, 3.2, 6.8], target: [0, 1.0, 0] },
  front: { pos: [0, 1.6, 7.2], target: [0, 1.0, 0] },
  rear: { pos: [0, 1.9, -7.2], target: [0, 1.1, 0] },
  left: { pos: [7.4, 1.4, 0], target: [0, 1.0, 0] },
  right: { pos: [-7.4, 1.4, 0], target: [0, 1.0, 0] },
  top: { pos: [0.01, 9.5, 0.4], target: [0, 0.6, 0] },
  engine: { pos: [0.35, 2.7, 4.3], target: [0, 0.75, 1.45] },
  wheels: { pos: [2.9, 0.75, 3.2], target: [1.2, 0.8, 1.6] },
  interior: { pos: [1.9, 1.75, -0.5], target: [0, 1.25, 0.2] },
};

export function createGarageScene(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d0f10);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.05, 200);
  camera.position.set(...VIEWS.orbit.pos);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(...VIEWS.orbit.target);
  controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.minDistance = 1.2; controls.maxDistance = 13; controls.maxPolarAngle = Math.PI * 0.495;
  controls.enabled = false;

  // ---- building ----
  const concrete = makeCanvasTexture(1024, 1024, (g, w, h) => {
    g.fillStyle = '#6d6f70'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { const v = 90 + Math.random() * 40; g.fillStyle = `rgba(${v},${v},${v + 2},0.25)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    for (let i = 0; i < 14; i++) { // oil stains
      const x = Math.random() * w, y = Math.random() * h, r = 20 + Math.random() * 70;
      const grd = g.createRadialGradient(x, y, 0, x, y, r); grd.addColorStop(0, 'rgba(25,22,18,0.55)'); grd.addColorStop(1, 'rgba(25,22,18,0)');
      g.fillStyle = grd; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    }
    g.strokeStyle = 'rgba(40,40,40,0.6)'; g.lineWidth = 3; for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(i * w / 4, 0); g.lineTo(i * w / 4, h); g.stroke(); g.beginPath(); g.moveTo(0, i * h / 4); g.lineTo(w, i * h / 4); g.stroke(); }
  });
  concrete.wrapS = concrete.wrapT = THREE.RepeatWrapping; concrete.repeat.set(3, 3);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshStandardMaterial({ map: concrete, roughness: 0.32, metalness: 0.05, envMapIntensity: 0.8 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  scene.add(floor);
  // turntable the car sits on, with yellow safety ring
  const tt = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.6, 0.04, 64), new THREE.MeshStandardMaterial({ color: 0x2a2c2e, roughness: 0.4, metalness: 0.6 }));
  tt.position.y = 0.02; tt.receiveShadow = true; scene.add(tt);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(3.65, 0.05, 8, 80), new THREE.MeshStandardMaterial({ color: 0xf3c300, roughness: 0.5 }));
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.04; scene.add(ring);

  const corrugated = makeCanvasTexture(512, 512, (g, w, h) => {
    for (let x = 0; x < w; x++) { const v = 70 + Math.sin(x / 512 * Math.PI * 2 * 24) * 22; g.fillStyle = `rgb(${v},${v + 4},${v + 6})`; g.fillRect(x, 0, 1, h); }
    for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(80,50,30,0.15)'; g.fillRect(Math.random() * w, Math.random() * h, 4 + Math.random() * 30, 40 + Math.random() * 160); }
  });
  corrugated.wrapS = corrugated.wrapT = THREE.RepeatWrapping; corrugated.repeat.set(4, 1);
  const wallMat = new THREE.MeshStandardMaterial({ map: corrugated, roughness: 0.55, metalness: 0.55 });
  const wall = (w, h, x, z, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wallMat); m.position.set(x, h / 2, z); m.rotation.y = ry; m.receiveShadow = true; scene.add(m); return m; };
  wall(30, 8, 0, -13, 0); wall(30, 8, -13, 0, Math.PI / 2); wall(30, 8, 13, 0, -Math.PI / 2);
  // front: open roller door with Icelandic mountains outside
  const outside = makeCanvasTexture(1024, 512, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#8fa5b8'); sky.addColorStop(0.6, '#d8dee2'); sky.addColorStop(1, '#c9cfc9'); g.fillStyle = sky; g.fillRect(0, 0, w, h);
    g.fillStyle = '#5d646b'; g.beginPath(); g.moveTo(0, h * 0.62);
    for (let x = 0; x <= w; x += 32) g.lineTo(x, h * (0.38 + 0.18 * Math.abs(Math.sin(x * 0.011)) + 0.06 * Math.sin(x * 0.05)));
    g.lineTo(w, h); g.lineTo(0, h); g.fill();
    g.fillStyle = '#eef2f4'; for (let x = 0; x < w; x += 32) { const y = h * (0.38 + 0.18 * Math.abs(Math.sin(x * 0.011))); g.beginPath(); g.moveTo(x - 18, y + 18); g.lineTo(x, y - 2); g.lineTo(x + 18, y + 18); g.fill(); }
    g.fillStyle = '#2e3a22'; g.fillRect(0, h * 0.78, w, h * 0.22);
  });
  const door = new THREE.Mesh(new THREE.PlaneGeometry(14, 6), new THREE.MeshBasicMaterial({ map: outside, toneMapped: false }));
  door.position.set(0, 3, 13); door.rotation.y = Math.PI; scene.add(door);
  for (const x of [-10, 10]) wall(6, 8, x, 13, Math.PI);
  const lintel = new THREE.Mesh(new THREE.PlaneGeometry(14, 2), wallMat); lintel.position.set(0, 7, 13); lintel.rotation.y = Math.PI; scene.add(lintel);
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshStandardMaterial({ color: 0x1a1c1d, roughness: 0.9 }));
  ceiling.rotation.x = Math.PI / 2; ceiling.position.y = 8; scene.add(ceiling);

  // flags and banners
  const iceTex = makeCanvasTexture(500, 360, (g, w, h) => drawIcelandFlag(g, w, h));
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(5, 3.6), new THREE.MeshStandardMaterial({ map: iceTex, roughness: 0.9 }));
  flag.position.set(0, 4.6, -12.9); scene.add(flag);
  const banners = [['TÍMAUR RACING', '#2c3a1e', '#fff', '#c8102e', -8.2], ['TÚTTAN RACING', '#c4126a', '#fff', '#111', 8.2]];
  for (const [t, bg, fg, ac, x] of banners) {
    const b = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.2), new THREE.MeshStandardMaterial({ map: bannerTexture(t, bg, fg, ac), roughness: 0.8 }));
    b.position.set(x, 5.4, -12.9); scene.add(b);
  }
  const side = new THREE.Mesh(new THREE.PlaneGeometry(8, 1.3), new THREE.MeshStandardMaterial({ map: bannerTexture('TORFÆRA ÍSLAND', '#14171a', '#fff', '#c8102e'), roughness: 0.8 }));
  side.position.set(-12.9, 5, 0); side.rotation.y = Math.PI / 2; scene.add(side);
  const side2 = new THREE.Mesh(new THREE.PlaneGeometry(8, 1.3), new THREE.MeshStandardMaterial({ map: bannerTexture('VERKSTÆÐI · WORKSHOP', '#02529C', '#fff', '#DC1E35'), roughness: 0.8 }));
  side2.position.set(12.9, 5, 0); side2.rotation.y = -Math.PI / 2; scene.add(side2);

  // ---- equipment ----
  const red = new THREE.MeshStandardMaterial({ color: 0xb3141f, roughness: 0.35, metalness: 0.5 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x8d9296, roughness: 0.35, metalness: 0.85 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x202224, roughness: 0.6, metalness: 0.4 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1b1a19, roughness: 0.95 });
  const add = (geo, mat, x, y, z, ry = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = true; m.receiveShadow = true; scene.add(m); return m; };
  // tool chests with drawers
  for (const [x, z] of [[-11.6, -9], [-11.6, -6.6]]) {
    add(new THREE.BoxGeometry(1.0, 1.6, 2.2), red, x, 0.8, z, 0);
    for (let k = 0; k < 6; k++) add(new THREE.BoxGeometry(0.02, 0.03, 1.6), steel, x + 0.51, 0.25 + k * 0.24, z);
  }
  // workbench with a vice and parts
  add(new THREE.BoxGeometry(4.2, 0.08, 1.1), new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 0.8 }), 5, 1.0, -12.2);
  for (const x of [3.1, 6.9]) add(new THREE.BoxGeometry(0.08, 1.0, 1.0), steel, x, 0.5, -12.2);
  add(new THREE.BoxGeometry(0.3, 0.2, 0.25), dark, 3.6, 1.15, -12.0);
  for (let k = 0; k < 5; k++) add(new THREE.CylinderGeometry(0.08, 0.08, 0.28, 12), new THREE.MeshStandardMaterial({ color: [0xc8102e, 0x02529c, 0xf3c300, 0x2c8a3a, 0xdddddd][k], roughness: 0.4, metalness: 0.3 }), 5 + k * 0.3, 1.18, -12.4);
  // pegboard with tools
  const peg = makeCanvasTexture(512, 256, (g, w, h) => {
    g.fillStyle = '#c9b18a'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#8a7556'; for (let y = 8; y < h; y += 16) for (let x = 8; x < w; x += 16) g.fillRect(x, y, 3, 3);
    g.fillStyle = '#333'; for (let i = 0; i < 12; i++) { const x = 30 + i * 38; g.fillRect(x, 40, 8, 70 + (i % 3) * 20); g.fillRect(x - 6, 36, 20, 10); }
    g.fillStyle = '#b3141f'; for (let i = 0; i < 6; i++) g.fillRect(40 + i * 70, 170, 46, 16);
  });
  const pegM = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.1), new THREE.MeshStandardMaterial({ map: peg, roughness: 0.9 }));
  pegM.position.set(5, 2.3, -12.95); scene.add(pegM);
  // tyre stacks
  for (const [x, z, n] of [[10.5, -10.5, 4], [11.4, -8.6, 3], [10.2, 8.5, 5]]) {
    for (let k = 0; k < n; k++) { const t = add(new THREE.TorusGeometry(0.62, 0.26, 10, 24), tireMat, x, 0.27 + k * 0.5, z); t.rotation.x = Math.PI / 2; }
  }
  // jack stands, trolley jack, compressor, oil drums, engine hoist
  for (const [x, z] of [[-4.8, 5.6], [-5.6, 5.0]]) { add(new THREE.CylinderGeometry(0.06, 0.25, 0.7, 4), red, x, 0.35, z); add(new THREE.BoxGeometry(0.18, 0.08, 0.18), steel, x, 0.74, z); }
  add(new THREE.BoxGeometry(0.5, 0.2, 1.3), red, -6.5, 0.12, 2.5, 0.4);
  add(new THREE.CylinderGeometry(0.03, 0.03, 1.4, 6), steel, -6.6, 0.55, 3.25, 0.4).rotation.x = 0.7;
  add(new THREE.CylinderGeometry(0.35, 0.35, 1.0, 16), new THREE.MeshStandardMaterial({ color: 0xc8102e, roughness: 0.5, metalness: 0.4 }), -11.3, 0.5, 8.2);
  for (const [x, z, c] of [[-11.5, 10.5, 0x02529c], [-10.6, 10.8, 0x2c3a1e], [-11.6, 11.5, 0x151515]]) add(new THREE.CylinderGeometry(0.42, 0.42, 1.25, 18), new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, metalness: 0.5 }), x, 0.63, z);
  const hoist = new THREE.Group();
  const leg = new THREE.Mesh(new THREE.BoxGeometry(0.15, 2.8, 0.15), red); leg.position.y = 1.4; hoist.add(leg);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 2.4), red); arm.position.set(0, 2.7, 0.9); arm.rotation.x = -0.12; hoist.add(arm);
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.1, 1.8), red); base.position.set(0, 0.05, 0.4); hoist.add(base);
  const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.2, 6), steel); chain.position.set(0, 2.0, 2.0); hoist.add(chain);
  hoist.position.set(8.8, 0, 4.5); hoist.rotation.y = -0.9; hoist.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  scene.add(hoist);

  // ---- lighting ----
  scene.add(new THREE.HemisphereLight(0xdfe8f0, 0x2a2622, 0.55));
  const tubes = [];
  for (const [x, z] of [[-3.5, -3], [3.5, -3], [-3.5, 3], [3.5, 3], [0, -8], [0, 8]]) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, 2.6), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xf4f8ff, emissiveIntensity: 2.2 }));
    t.position.set(x, 7.85, z); scene.add(t); tubes.push(t);
    const pl = new THREE.PointLight(0xf1f4ff, 9, 16, 1.6); pl.position.set(x, 7.4, z); scene.add(pl);
  }
  const key = new THREE.SpotLight(0xfff1dc, 520, 26, 0.55, 0.45, 1.6);
  key.position.set(4.5, 7.5, 5.5); key.target.position.set(0, 0.8, 0); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0003; key.shadow.normalBias = 0.03;
  scene.add(key, key.target);
  const rim = new THREE.SpotLight(0xcfe0ff, 300, 26, 0.6, 0.6, 1.6);
  rim.position.set(-5, 6.5, -6); rim.target.position.set(0, 1, 0); scene.add(rim, rim.target);
  const warm = new THREE.PointLight(0xffd7a0, 6, 10, 1.8); warm.position.set(5, 3.2, -11); scene.add(warm);

  // ---- camera views ----
  let tween = null;
  function setView(name, instant) {
    const v = VIEWS[name] || VIEWS.orbit;
    const to = { pos: new THREE.Vector3(...v.pos), target: new THREE.Vector3(...v.target) };
    if (instant) { camera.position.copy(to.pos); controls.target.copy(to.target); controls.update(); tween = null; return; }
    tween = { from: { pos: camera.position.clone(), target: controls.target.clone() }, to, t: 0 };
  }
  function update(dt) {
    if (tween) {
      tween.t = Math.min(1, tween.t + dt / 0.9);
      const k = tween.t < 0.5 ? 2 * tween.t * tween.t : 1 - Math.pow(-2 * tween.t + 2, 2) / 2;
      camera.position.lerpVectors(tween.from.pos, tween.to.pos, k);
      controls.target.lerpVectors(tween.from.target, tween.to.target, k);
      if (tween.t >= 1) tween = null;
    }
    controls.update();
  }
  function resize() { camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix(); }
  return { scene, camera, controls, setView, update, resize, VIEWS };
}
