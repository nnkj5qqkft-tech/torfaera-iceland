// Driver's cockpit: dashboard with live gauges, steering wheel with gloved hands,
// windshield that collects mud / water / dust, and wipers that clear it.
// Everything is built in the car body's local frame (+Z forward, +Y up, driver's left is +X).
import * as THREE from 'three';
import { makeCanvasTexture } from './scene.js';

const WS = { w: 1.46, h: 1.2, center: [0, 1.16, 0.4], tilt: -0.507 }; // windshield between the A-pillars
const DIRT_W = 512, DIRT_H = 420;
const WIPERS = [{ x: -0.58 }, { x: 0.06 }];
const WIPER_LEN = 0.64, WIPER_REST = 0.12, WIPER_END = 2.75, WIPE_TIME = 1.0;

export function buildCockpit(body, mats, LV, tube) {
  const group = new THREE.Group();
  body.add(group);
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1b1d1c, roughness: 0.85, metalness: 0.2 });
  const gloveMat = new THREE.MeshStandardMaterial({ color: LV.glove, roughness: 0.8 });
  const suitMat = mats.tan;

  // ---- dashboard ----
  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.2, 0.34), mats.greenDark);
  dash.position.set(0, 0.73, 0.58); dash.castShadow = true;
  group.add(dash);
  const dashFace = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.16, 0.04), darkMat);
  dashFace.position.set(0, 0.74, 0.4);
  group.add(dashFace);
  const gaugeCanvas = document.createElement('canvas');
  gaugeCanvas.width = 512; gaugeCanvas.height = 160;
  const gaugeTex = new THREE.CanvasTexture(gaugeCanvas);
  gaugeTex.colorSpace = THREE.SRGBColorSpace;
  const gauges = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.175), new THREE.MeshBasicMaterial({ map: gaugeTex, toneMapped: false }));
  gauges.position.set(0.1, 0.79, 0.385);
  gauges.rotation.set(0.3, Math.PI, 0);
  group.add(gauges);
  // switch panel and a few cockpit details
  const switches = makeCanvasTexture(256, 96, (g, w, h) => {
    g.fillStyle = '#151615'; g.fillRect(0, 0, w, h);
    const labels = ['IGN', 'FAN', 'PUMP', 'LIGHT', 'WIPE'];
    labels.forEach((l, i) => {
      const x = 26 + i * 50;
      g.fillStyle = i === 0 ? '#d7192f' : '#777'; g.fillRect(x - 6, 20, 12, 30);
      g.fillStyle = '#ccc'; g.font = '600 15px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.fillText(l, x, 78);
    });
  });
  const swPanel = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.13), new THREE.MeshStandardMaterial({ map: switches, roughness: 0.7 }));
  swPanel.position.set(-0.42, 0.78, 0.385); swPanel.rotation.set(0.3, Math.PI, 0);
  group.add(swPanel);
  const extinguisher = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.38, 10), new THREE.MeshStandardMaterial({ color: 0xc8102e, roughness: 0.4, metalness: 0.3 }));
  extinguisher.rotation.x = Math.PI / 2; extinguisher.position.set(-0.32, 0.42, -0.25);
  group.add(extinguisher);
  const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, 0.025), darkMat);
  mirror.position.set(-0.12, 1.665, 0.06);
  group.add(mirror);
  const mirrorGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.165, 0.04), new THREE.MeshStandardMaterial({ color: 0x9fb0bd, roughness: 0.05, metalness: 1 }));
  mirrorGlass.position.set(-0.12, 1.665, 0.046); mirrorGlass.rotation.y = Math.PI;
  group.add(mirrorGlass);
  tube(group, [0.1, 0.95, 0.22], [0.1, 0.72, 0.6], 0.028, mats.black); // steering column
  // harness straps on the seat
  for (const sx of [-0.12, 0.12]) tube(group, [0.1 + sx, 1.12, -0.7], [0.1 + sx * 0.6, 0.6, -0.36], 0.025, new THREE.MeshStandardMaterial({ color: LV.harness, roughness: 0.9 }));

  // ---- steering wheel (turns with the real steering) ----
  const steering = new THREE.Group();
  steering.position.set(0.1, 0.95, 0.22);
  steering.rotation.x = -0.55;
  group.add(steering);
  const spinner = new THREE.Group();
  steering.add(spinner);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.026, 8, 28), new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 0.9 }));
  spinner.add(rim);
  const marker = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.04, 0.034), new THREE.MeshStandardMaterial({ color: 0xffd400, roughness: 0.6 }));
  marker.position.set(0, 0.19, 0); spinner.add(marker);
  for (const a of [0, Math.PI * 0.5, Math.PI]) { // 3 spokes: left, bottom, right
    const sp = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.03, 0.012), new THREE.MeshStandardMaterial({ color: 0x8a8f94, metalness: 0.8, roughness: 0.3 }));
    sp.position.set(Math.cos(a + Math.PI) * 0.095, -Math.sin(a) * 0.095, 0.01);
    sp.rotation.z = -a;
    spinner.add(sp);
  }
  const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.05, 12), mats.black);
  boss.rotation.x = Math.PI / 2; boss.position.z = 0.02; spinner.add(boss);
  // gloves gripping the rim at "9 and 3"
  const gloves = [1, -1].map((s) => {
    const glove = new THREE.Group();
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.036, 14, 10), gloveMat);
    palm.scale.set(0.9, 1.3, 0.8);
    glove.add(palm);
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.04, 3, 6), gloveMat);
    thumb.position.set(-s * 0.03, 0.03, -0.03); thumb.rotation.z = s * 0.8;
    glove.add(thumb);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.04, 0.06, 12), gloveMat);
    cuff.position.set(s * 0.045, -0.02, -0.04); cuff.rotation.z = s * 1.1;
    glove.add(cuff);
    glove.position.set(s * 0.19, 0, -0.025);
    spinner.add(glove);
    return glove;
  });
  // arms reach from the shoulders to the gloves every frame
  const shoulders = [new THREE.Vector3(0.31, 1.07, -0.48), new THREE.Vector3(-0.11, 1.07, -0.48)];
  const armGeo = new THREE.CylinderGeometry(0.052, 0.06, 1, 10);
  const arms = shoulders.map(() => { const m = new THREE.Mesh(armGeo, suitMat); m.castShadow = true; group.add(m); return m; });
  const elbows = shoulders.map(() => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), suitMat); group.add(m); return m; });
  const fore = shoulders.map(() => { const m = new THREE.Mesh(armGeo, suitMat); m.castShadow = true; group.add(m); return m; });

  // ---- windshield with dirt layer and wipers ----
  const ws = new THREE.Group();
  ws.position.set(...WS.center);
  ws.rotation.x = WS.tilt;
  group.add(ws);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(WS.w, WS.h), new THREE.MeshStandardMaterial({
    color: 0xb8c8d4, transparent: true, opacity: 0.07, roughness: 0.04, metalness: 0.4, side: THREE.DoubleSide, depthWrite: false,
  }));
  glass.renderOrder = 2;
  ws.add(glass);
  const dirtCanvas = document.createElement('canvas');
  dirtCanvas.width = DIRT_W; dirtCanvas.height = DIRT_H;
  const dctx = dirtCanvas.getContext('2d');
  const dirtTex = new THREE.CanvasTexture(dirtCanvas);
  dirtTex.colorSpace = THREE.SRGBColorSpace;
  const dirt = new THREE.Mesh(new THREE.PlaneGeometry(WS.w, WS.h), new THREE.MeshBasicMaterial({
    map: dirtTex, transparent: true, depthWrite: false, side: THREE.DoubleSide, color: 0xd8d8d8,
  }));
  dirt.position.z = 0.004;
  dirt.renderOrder = 3;
  ws.add(dirt);
  tube(ws, [-WS.w / 2, -WS.h / 2, 0], [WS.w / 2, -WS.h / 2, 0], 0.03, mats.black); // lower frame
  const wipers = WIPERS.map((wp) => {
    const pivot = new THREE.Group();
    pivot.position.set(wp.x, -WS.h / 2 + 0.05, 0.03);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(WIPER_LEN, 0.018, 0.018), mats.black);
    arm.position.x = WIPER_LEN / 2;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(WIPER_LEN * 0.92, 0.012, 0.03), darkMat);
    blade.position.set(WIPER_LEN / 2, 0, -0.012);
    pivot.add(arm, blade);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.03, 8), mats.black);
    hub.rotation.x = Math.PI / 2; pivot.add(hub);
    pivot.rotation.z = WIPER_REST;
    ws.add(pivot);
    return { pivot, angle: WIPER_REST, px: ((wp.x + WS.w / 2) / WS.w) * DIRT_W, py: ((WS.h / 2 - (-WS.h / 2 + 0.05)) / WS.h) * DIRT_H };
  });
  const lenPx = (WIPER_LEN / WS.h) * DIRT_H;

  const splats = [];
  let dirty = true, wipeT = -1, sinceRedraw = 0;
  const state = { wipersOn: false, autoTimer: 0 };

  function add(type, n = 1, opts = {}) {
    for (let i = 0; i < n; i++) {
      if (splats.length > 320) splats.splice(Math.floor(Math.random() * 60), 1);
      const low = opts.low ?? 0.5;
      const x = Math.random() * DIRT_W;
      const y = DIRT_H * (1 - Math.pow(Math.random(), 1 + low * 1.5)); // bias toward the bottom
      if (type === 'water') splats.push({ type, x, y, r: 3 + Math.random() * (opts.big ? 14 : 7), a: 0.9, vy: 0 });
      else if (type === 'mud') splats.push({ type, x, y, r: 6 + Math.random() * (opts.big ? 34 : 18), a: 0.95, seed: Math.random() * 1000, stretch: 1 });
      else splats.push({ type, x, y: Math.random() * DIRT_H, r: 40 + Math.random() * 70, a: 0.1 + Math.random() * 0.1 });
    }
    dirty = true;
  }

  function coverage() {
    let water = 0, mud = 0, dust = 0;
    for (const s of splats) { if (s.type === 'water') water += s.r * s.a; else if (s.type === 'mud') mud += s.r * s.a; else dust += s.a; }
    return { water, mud, dust };
  }

  function startWipe() { if (wipeT < 0) wipeT = 0; }

  function drawSplat(s) {
    const g = dctx;
    if (s.type === 'water') {
      const grd = g.createRadialGradient(s.x - s.r * 0.3, s.y - s.r * 0.3, 0, s.x, s.y, s.r);
      grd.addColorStop(0, `rgba(255,255,255,${0.55 * s.a})`);
      grd.addColorStop(0.5, `rgba(190,215,230,${0.22 * s.a})`);
      grd.addColorStop(1, `rgba(120,150,170,${0.32 * s.a})`);
      g.fillStyle = grd;
      g.beginPath(); g.ellipse(s.x, s.y, s.r * 0.85, s.r * (1 + Math.min(1.5, Math.abs(s.vy) * 0.02)), 0, 0, Math.PI * 2); g.fill();
    } else if (s.type === 'mud') {
      g.fillStyle = `rgba(${LV.mudTint || '104,76,48'},${s.a})`;
      let sd = s.seed;
      const rnd = () => { sd = (sd * 9301 + 49297) % 233280; return sd / 233280; };
      for (let k = 0; k < 5; k++) {
        const ox = (rnd() - 0.5) * s.r * 1.2 * s.stretch, oy = (rnd() - 0.5) * s.r;
        g.beginPath(); g.ellipse(s.x + ox, s.y + oy, s.r * (0.35 + rnd() * 0.4) * s.stretch, s.r * (0.3 + rnd() * 0.35), 0, 0, Math.PI * 2); g.fill();
      }
      for (let k = 0; k < 4; k++) { // speckles flung outward
        const a = rnd() * Math.PI * 2, d = s.r * (0.9 + rnd() * 0.9);
        g.beginPath(); g.arc(s.x + Math.cos(a) * d * s.stretch, s.y + Math.sin(a) * d, 1.5 + rnd() * 3, 0, Math.PI * 2); g.fill();
      }
    } else {
      const grd = g.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.r);
      grd.addColorStop(0, `rgba(150,130,110,${s.a})`);
      grd.addColorStop(1, 'rgba(150,130,110,0)');
      g.fillStyle = grd;
      g.beginPath(); g.arc(s.x, s.y, s.r, 0, Math.PI * 2); g.fill();
    }
  }

  function redraw() {
    dctx.clearRect(0, 0, DIRT_W, DIRT_H);
    for (const s of splats) if (s.type === 'dust') drawSplat(s);
    for (const s of splats) if (s.type === 'mud') drawSplat(s);
    for (const s of splats) if (s.type === 'water') drawSplat(s);
    dirtTex.needsUpdate = true;
    dirty = false;
  }

  // sweep the canvas sector between two wiper angles
  function wipeSector(w, a0, a1) {
    const lo = Math.min(a0, a1), hi = Math.max(a0, a1);
    for (let i = splats.length - 1; i >= 0; i--) {
      const s = splats[i];
      const dx = s.x - w.px, dy = w.py - s.y;
      const d = Math.hypot(dx, dy);
      if (d > lenPx + s.r * 0.5 || d < 6) continue;
      const a = Math.atan2(dy, dx);
      if (a < lo - 0.05 || a > hi + 0.05) continue;
      if (s.type === 'mud') { s.a *= 0.55; s.stretch = Math.min(2.6, s.stretch * 1.25); if (s.a < 0.08) splats.splice(i, 1); }
      else splats.splice(i, 1);
      dirty = true;
    }
  }

  // ---- per-frame update ----
  const tmpV = new THREE.Vector3(), tmpS = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3();
  function placeBetween(mesh, a, b) {
    dir.copy(b).sub(a);
    const len = dir.length();
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(up, dir.multiplyScalar(1 / Math.max(len, 1e-4)));
    mesh.scale.set(1, len, 1);
  }

  function update(dt, s) {
    // steering wheel: roughly 5:1 ratio, left turn = counter-clockwise for the driver
    spinner.rotation.z = -s.steer * 5.2;
    group.updateMatrixWorld(true);
    for (let i = 0; i < 2; i++) {
      gloves[i].getWorldPosition(tmpV);
      group.worldToLocal(tmpV);
      const sh = shoulders[i];
      // simple elbow: midway, pushed outward and down
      tmpS.copy(sh).lerp(tmpV, 0.5);
      tmpS.x += (i === 0 ? 0.09 : -0.09); tmpS.y -= 0.1;
      elbows[i].position.copy(tmpS);
      placeBetween(arms[i], sh, tmpS);
      placeBetween(fore[i], tmpS, tmpV);
    }

    // water drops run down the glass, or get pushed up by the airflow at speed
    for (let i = splats.length - 1; i >= 0; i--) {
      const p = splats[i];
      if (p.type !== 'water') continue;
      const wind = Math.max(0, s.speed - 9) * 6;
      p.vy = (p.r > 7 ? 20 : 4) - wind;
      p.y += p.vy * dt;
      p.a -= dt * (s.raining ? 0.02 : 0.06);
      if (p.vy !== 0) dirty = true;
      if (p.a <= 0.05 || p.y > DIRT_H + 20 || p.y < -20) splats.splice(i, 1);
    }

    // wipers: automatic when wet or muddy, or continuously when switched on
    state.autoTimer += dt;
    const cov = coverage();
    if (wipeT < 0 && (state.wipersOn || (s.raining && state.autoTimer > 1.2) || cov.water > 160 || cov.mud > 900) && state.autoTimer > 0.4) startWipe();
    if (wipeT >= 0) {
      wipeT += dt / WIPE_TIME;
      const k = wipeT >= 1 ? 0 : (1 - Math.cos(wipeT * Math.PI * 2)) / 2;
      const ang = WIPER_REST + (WIPER_END - WIPER_REST) * k;
      for (const w of wipers) { wipeSector(w, w.angle, ang); w.angle = ang; w.pivot.rotation.z = ang; }
      if (wipeT >= 1) { wipeT = -1; state.autoTimer = 0; }
    }

    sinceRedraw += dt;
    if (dirty && sinceRedraw > 1 / 24) { sinceRedraw = 0; redraw(); }
  }

  let gaugeTimer = 0;
  function updateGauges(dt, v) {
    gaugeTimer += dt;
    if (gaugeTimer < 1 / 15) return;
    gaugeTimer = 0;
    const g = gaugeCanvas.getContext('2d'), W = 512, H = 160;
    g.fillStyle = '#0d0e0d'; g.fillRect(0, 0, W, H);
    // tach
    const cx = 85, cy = 92, r = 62, a0 = Math.PI * 0.8, a1 = Math.PI * 2.2;
    g.lineWidth = 10; g.strokeStyle = '#2a2d2a'; g.beginPath(); g.arc(cx, cy, r, a0, a1); g.stroke();
    const rpmK = Math.min(1, v.rpm / 8000);
    g.strokeStyle = v.rpm > 6800 ? '#ff3030' : '#8bbf3f'; g.beginPath(); g.arc(cx, cy, r, a0, a0 + (a1 - a0) * rpmK); g.stroke();
    g.fillStyle = '#fff'; g.font = '700 40px "Black Ops One", Impact'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(v.reverse ? 'R' : String(v.gear), cx, cy);
    g.font = '600 16px "Barlow Condensed", sans-serif'; g.fillStyle = '#9aa197'; g.fillText('RPM ×1000', cx, cy + 40);
    // speed
    g.fillStyle = '#e8ffe0'; g.font = '700 76px "Black Ops One", Impact'; g.fillText(String(Math.round(v.speedDisplay)), 270, 78);
    g.font = '600 18px "Barlow Condensed", sans-serif'; g.fillStyle = '#9aa197'; g.fillText(v.units, 270, 130);
    // warning lights
    const lamp = (x, y, on, col, label) => {
      g.fillStyle = on ? col : '#262826'; g.beginPath(); g.arc(x, y, 13, 0, Math.PI * 2); g.fill();
      g.fillStyle = on ? '#fff' : '#555'; g.font = '700 13px "Barlow Condensed", sans-serif'; g.fillText(label, x, y + 27);
    };
    lamp(400, 40, true, '#3fbf4a', '4WD');
    lamp(450, 40, v.lockF && v.lockR, '#f3c300', 'LOCK');
    lamp(400, 105, v.boosting, '#2aa4ff', 'NOS');
    lamp(450, 105, v.damage > 0.5, '#ff3030', 'ENG');
    gaugeTex.needsUpdate = true;
  }

  function clearGlass() { splats.length = 0; dirty = true; }

  return { group, update, updateGauges, add, clearGlass, startWipe, state, coverage };
}
