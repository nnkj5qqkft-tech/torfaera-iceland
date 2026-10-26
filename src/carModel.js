// 3D model of the player's green Icelandic torfæru 4x4 (built to match the reference image).
// Local frame: +Z forward, +Y up, right side is -X. Origin = centre of mass.
import * as THREE from 'three';
import { makeCanvasTexture, makeFlag, drawIcelandFlag } from './scene.js';
import { buildCockpit } from './cockpit.js';

export const WHEEL_RADIUS = 0.8;
export const WHEEL_WIDTH = 0.62;
export const WHEEL_POS = [ // hub mount (x, z): FL, FR, RL, RR
  [1.22, 1.6], [-1.22, 1.6], [1.22, -1.55], [-1.22, -1.55],
];

function starPath(g, cx, cy, r) {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.42 : r;
    g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  g.closePath();
}

function logo(g, cx, cy, s, color) {
  g.fillStyle = color;
  g.beginPath(); g.moveTo(cx - s * 1.1, cy); g.lineTo(cx - s * 0.35, cy - s * 0.7); g.lineTo(cx + s * 0.05, cy - s * 0.3); g.lineTo(cx + s * 0.45, cy - s * 0.7); g.lineTo(cx + s * 1.1, cy); g.lineTo(cx + s * 0.75, cy); g.lineTo(cx + s * 0.45, cy - s * 0.38); g.lineTo(cx + s * 0.1, cy); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(cx - s * 0.75, cy); g.lineTo(cx - s * 0.35, cy - s * 0.38); g.lineTo(cx - s * 0.05, cy - s * 0.08); g.lineTo(cx - s * 0.12, cy); g.closePath(); g.fill();
}

const tex = {
  star: () => makeCanvasTexture(256, 256, (g, w, h) => { g.fillStyle = '#f4f4f0'; starPath(g, w / 2, h / 2 + 8, 118); g.fill(); }),
  door: () => makeCanvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = '#f4f4f0'; starPath(g, w / 2, 190, 150); g.fill();
    g.font = '900 78px "Barlow Condensed", Impact, sans-serif'; g.textAlign = 'center'; g.fillText('AUSTURBYGG', w / 2, 450);
  }),
  rear: () => makeCanvasTexture(512, 192, (g, w) => {
    logo(g, w / 2, 70, 60, '#f4f4f0');
    g.fillStyle = '#f4f4f0'; g.font = '900 70px "Barlow Condensed", Impact, sans-serif'; g.textAlign = 'center'; g.fillText('AUSTURBYGG', w / 2, 150);
  }),
  roof: () => makeCanvasTexture(256, 256, (g, w, h) => {
    g.strokeStyle = '#eeeeea'; g.lineWidth = 18; g.beginPath(); g.arc(w / 2, h / 2, 90, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 12; g.strokeRect(w / 2 - 38, h / 2 - 26, 76, 52);
    g.fillStyle = '#eeeeea'; g.fillRect(w / 2 - 125, h / 2 - 6, 40, 12); g.fillRect(w / 2 + 85, h / 2 - 6, 40, 12);
  }),
  sticker: () => makeCanvasTexture(128, 64, (g, w, h) => {
    g.fillStyle = '#c8102e'; g.beginPath(); g.ellipse(w / 2, h / 2, 60, 28, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#fff'; g.lineWidth = 6; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(w / 2, h / 2 + 30, 14 + i * 12, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); }
  }),
  grille: () => makeCanvasTexture(256, 128, (g, w, h) => {
    g.fillStyle = '#26301a'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#0b0d08'; for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) g.fillRect(56 + i * 80, 22 + j * 22, 64, 12);
    g.fillStyle = '#d9dccf'; g.beginPath(); g.arc(26, 64, 18, 0, 7); g.fill(); g.beginPath(); g.arc(230, 64, 18, 0, 7); g.fill();
    g.fillStyle = '#9aa38c'; g.beginPath(); g.arc(26, 64, 10, 0, 7); g.fill(); g.beginPath(); g.arc(230, 64, 10, 0, 7); g.fill();
  }),
  helmet: () => makeCanvasTexture(256, 128, (g, w, h) => {
    g.fillStyle = '#f2f2f2'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#c8102e'; for (let i = 0; i < 9; i++) g.fillRect(i * 29, 0, 14, h);
    g.fillRect(0, 0, w, 18);
  }),
  flagWhite: () => makeCanvasTexture(512, 360, (g, w, h) => {
    g.fillStyle = '#efefec'; g.fillRect(0, 0, w, h);
    logo(g, w / 2, 160, 110, '#1b1f24');
    g.fillStyle = '#1b1f24'; g.font = '900 96px "Barlow Condensed", Impact, sans-serif'; g.textAlign = 'center'; g.fillText('AUSTURBYGG', w / 2, 285);
  }),
  flagRed: () => makeCanvasTexture(512, 360, (g, w, h) => {
    g.fillStyle = '#d7192f'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#fff'; g.lineWidth = 16; g.strokeRect(110, 70, 290, 220);
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(150, 100); g.lineTo(205, 100); g.lineTo(255, 230); g.lineTo(305, 100); g.lineTo(360, 100); g.lineTo(285, 270); g.lineTo(225, 270); g.closePath(); g.fill();
  }),
};

const PINK = '#e3196f', WHITE = '#f6f3f4';
function brynjaText(g, x, y, size, color, align = 'center') {
  g.save(); g.fillStyle = color; g.textAlign = align; g.textBaseline = 'middle';
  g.font = `italic 800 ${size}px "Barlow Condensed", Impact, sans-serif`;
  g.fillText('Brynja', x, y); g.restore();
}
function iceCream(g, x, y, s, color) {
  g.save(); g.strokeStyle = color; g.fillStyle = color; g.lineWidth = s * 0.12;
  g.beginPath(); g.moveTo(x - s * 0.35, y); g.lineTo(x, y + s * 0.9); g.lineTo(x + s * 0.35, y); g.closePath(); g.stroke();
  g.beginPath(); g.arc(x - s * 0.15, y - s * 0.12, s * 0.25, Math.PI, 0); g.arc(x + s * 0.15, y - s * 0.12, s * 0.25, Math.PI, 0); g.stroke();
  g.beginPath(); g.arc(x, y - s * 0.38, s * 0.22, Math.PI, 0); g.stroke(); g.restore();
}
const texPink = {
  hood: () => makeCanvasTexture(512, 256, (g, w, h) => {
    brynjaText(g, w / 2, 120, 150, WHITE);
    g.fillStyle = '#1d2a8a'; g.font = '800 40px "Barlow Condensed", Impact'; g.textAlign = 'center'; g.fillText('TIS-11', w / 2, 220);
  }),
  door: () => makeCanvasTexture(512, 512, (g, w) => {
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#1d2a8a'; g.font = '800 54px "Barlow Condensed", Impact'; g.fillText('ORKAN', w / 2, 70);
    g.font = 'italic 900 120px "Barlow Condensed", Impact'; g.lineWidth = 10; g.strokeStyle = '#ffd400'; g.strokeText('Wiko', w / 2, 200); g.fillStyle = '#e1141b'; g.fillText('Wiko', w / 2, 200);
    g.fillStyle = WHITE; g.font = '900 128px "Barlow Condensed", Impact'; g.fillText('VELDIX', w / 2, 360);
  }),
  rear: () => makeCanvasTexture(512, 192, (g, w, h) => {
    iceCream(g, 70, 70, 70, WHITE);
    brynjaText(g, 230, 100, 100, WHITE);
    g.fillStyle = '#111'; g.font = '900 170px "Black Ops One", Impact'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('9', 440, 104);
  }),
  roof: () => makeCanvasTexture(256, 256, (g, w, h) => {
    g.translate(w / 2, h / 2); g.rotate(Math.PI / 2);
    brynjaText(g, 0, 0, 92, WHITE);
  }),
  sticker: () => makeCanvasTexture(128, 64, (g, w, h) => {
    g.fillStyle = WHITE; g.fillRect(4, 8, w - 8, h - 16);
    g.fillStyle = '#1d2a8a'; g.font = '800 38px "Barlow Condensed", Impact'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('TIS-11', w / 2, h / 2 + 2);
  }),
  grille: () => makeCanvasTexture(256, 128, (g, w, h) => {
    g.fillStyle = '#7a0c3a'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#250510'; for (let i = 0; i < 6; i++) g.fillRect(40 + i * 30, 30, 18, 70);
    g.fillStyle = '#f0e6c8'; g.beginPath(); g.arc(20, 64, 14, 0, 7); g.fill(); g.beginPath(); g.arc(236, 64, 14, 0, 7); g.fill();
  }),
  helmet: () => makeCanvasTexture(256, 128, (g, w, h) => {
    g.fillStyle = PINK; g.fillRect(0, 0, w, h);
    g.fillStyle = WHITE; for (let i = 0; i < 6; i++) g.fillRect(10 + i * 44, 0, 10, h);
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, 14);
  }),
  flagA: () => makeCanvasTexture(512, 360, (g, w, h) => {
    g.fillStyle = PINK; g.fillRect(0, 0, w, h);
    g.strokeStyle = WHITE; g.lineWidth = 34; g.beginPath(); g.arc(w / 2, 140, 70, 0, Math.PI * 2); g.stroke();
    g.fillStyle = WHITE; g.fillRect(w / 2 - 30, 40, 60, 14);
    g.font = '800 92px "Barlow Condensed", Impact'; g.textAlign = 'center'; g.fillText('ORKAN', w / 2, 310);
  }),
  flagB: () => makeCanvasTexture(512, 360, (g, w, h) => {
    g.fillStyle = WHITE; g.fillRect(0, 0, w, h);
    iceCream(g, w / 2, 90, 110, PINK);
    brynjaText(g, w / 2, 285, 120, PINK);
  }),
  sidewall: () => makeCanvasTexture(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#fff'; g.font = '700 30px Georgia, "Times New Roman", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const base of [-Math.PI / 2, Math.PI / 2]) {
      const word = 'Hoosier';
      for (let i = 0; i < word.length; i++) {
        const a = base + (i - (word.length - 1) / 2) * 0.17;
        g.save(); g.translate(w / 2 + Math.cos(a) * 104, h / 2 + Math.sin(a) * 104); g.rotate(a + Math.PI / 2);
        g.fillText(word[i], 0, 0); g.restore();
      }
    }
  }),
};
texPink.star = texPink.hood;

export const LIVERIES = {
  austurbygg: {
    tex: { ...tex, hood: tex.star, flagA: tex.flagWhite, flagB: tex.flagRed },
    body: 0x4a5d27, bodyDark: 0x35441c, accent: 0xc8102e, shock: 0xc8102e, rim: 0x1b1d17, beadlock: 0x3a3a2e,
    tire: 0x3b2a1c, lug: 0x6b4527, suit: 0x8d7148, hoodDecal: [0.55, 0.55], sidewall: false, dmg: 0x3b3a26,
    glove: 0x1a1a1a, harness: 0xc8102e,
  },
  brynja: {
    tex: texPink,
    body: 0xff2a96, bodyDark: 0xc4126a, accent: 0xff4fa8, shock: 0xff2a96, rim: 0xb9bcc0, beadlock: 0x8e9196,
    tire: 0x1c1a19, lug: 0x4a3828, suit: 0x16181a, hoodDecal: [1.25, 0.62], sidewall: true, dmg: 0x6a3a44,
    glove: 0xff2a96, harness: 0x9be22e,
  },
};

function tube(group, a, b, r, mat) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const d = B.clone().sub(A);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 8), mat);
  m.position.copy(A).add(B).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  m.castShadow = true;
  group.add(m);
  return m;
}

function box(group, w, h, l, x, y, z, mat, rx = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), mat);
  m.position.set(x, y, z); m.rotation.x = rx;
  m.castShadow = true; m.receiveShadow = true;
  group.add(m);
  return m;
}

function decal(group, texture, w, h, pos, rot) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: texture, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.position.set(...pos); m.rotation.set(...rot);
  group.add(m);
  return m;
}

// tread: 'mud' | 'bogger' | 'paddle' | 'multipaddle' | 'rock' | 'at';  style: 'beadlock' | 'forged' | 'chrome'
function buildWheel(mats, sidewallTex, tread = 'mud', style = 'beadlock', spec = null) {
  const g = new THREE.Group();
  const spin = new THREE.Group();
  g.add(spin);
  const R = WHEEL_RADIUS, W = WHEEL_WIDTH;
  const core = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.1, R - 0.1, W, 28, 1), mats.tire);
  core.rotation.z = Math.PI / 2;
  spin.add(core);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1), ax = new THREE.Vector3(1, 0, 0);
  const ring = (geo, count, rows, rad, rowOffset, stagger) => {
    const im = new THREE.InstancedMesh(geo, mats.lug, count * rows);
    let n = 0;
    for (let r = 0; r < rows; r++) for (let i = 0; i < count; i++) {
      const a = ((i + (stagger && r % 2 ? 0.5 : 0)) / count) * Math.PI * 2;
      q.setFromAxisAngle(ax, a);
      p.set(rowOffset[r], Math.cos(a) * rad, Math.sin(a) * rad);
      m4.compose(p, q, sc); im.setMatrixAt(n++, m4);
    }
    im.castShadow = true;
    spin.add(im);
  };
  if (tread === 'paddle' && spec) { // custom design: paddle count and height as chosen (height scaled like the tyre)
    const ph = spec.paddleIn * 0.0254 * 1.575 * 2.2;
    ring(new THREE.BoxGeometry(W * 0.98, ph, 0.07), spec.paddles, 1, R - 0.12 + ph / 2, [0], false);
  } else if (tread === 'mud' && spec) {
    const lh = 0.06 + (spec.lugDepth / 32) * 0.1;
    ring(new THREE.BoxGeometry(W * 0.48, lh, 0.2), 22, 2, R - 0.12 + lh / 2, [-W * 0.26, W * 0.26], true);
  } else if (tread === 'paddle') ring(new THREE.BoxGeometry(W * 0.98, 0.18, 0.07), 18, 1, R - 0.03, [0], false);     // scoops across the tread
  else if (tread === 'multipaddle') ring(new THREE.BoxGeometry(W * 0.96, 0.12, 0.05), 28, 1, R - 0.05, [0], false); // many smaller paddles
  else if (tread === 'bogger') ring(new THREE.BoxGeometry(W * 0.5, 0.17, 0.26), 17, 2, R - 0.04, [-W * 0.25, W * 0.25], true); // huge staggered TSL lugs
  else if (tread === 'rock') ring(new THREE.BoxGeometry(W * 0.28, 0.1, 0.15), 30, 3, R - 0.06, [-W * 0.32, 0, W * 0.32], true);
  else if (tread === 'at') ring(new THREE.BoxGeometry(W * 0.3, 0.05, 0.12), 36, 3, R - 0.085, [-W * 0.31, 0, W * 0.31], true);
  else ring(new THREE.BoxGeometry(W * 0.48, 0.13, 0.2), 22, 2, R - 0.06, [-W * 0.26, W * 0.26], true);  // chunky mud lugs
  for (const side of [-1, 1]) {
    if (tread !== 'at') { // shoulder blocks
      const sh = new THREE.Mesh(new THREE.TorusGeometry(R - 0.16, tread === 'paddle' || tread === 'multipaddle' ? 0.04 : 0.07, 6, 22), mats.lug);
      sh.rotation.y = Math.PI / 2; sh.position.x = side * W * 0.47;
      spin.add(sh);
    }
    const rimMat = style === 'chrome' ? mats.chrome : mats.rim;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.04, 24), rimMat);
    rim.rotation.z = Math.PI / 2; rim.position.x = side * (W / 2 + 0.005);
    spin.add(rim);
    if (style === 'forged') { // spokes with dark gaps
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.02, 10), mats.black);
        hole.rotation.z = Math.PI / 2; hole.position.set(side * (W / 2 + 0.02), Math.cos(a) * 0.27, Math.sin(a) * 0.27);
        spin.add(hole);
      }
    }
    const bl = new THREE.Mesh(new THREE.TorusGeometry(0.44, style === 'chrome' ? 0.03 : 0.035, 6, 24), style === 'chrome' ? mats.chrome : mats.beadlock);
    bl.rotation.y = Math.PI / 2; bl.position.x = side * (W / 2 + 0.02);
    spin.add(bl);
    if (style !== 'chrome') {
      for (let k = 0; k < 12; k++) {
        const bolt = new THREE.Mesh(new THREE.SphereGeometry(0.025, 4, 3), mats.chrome);
        const a = (k / 12) * Math.PI * 2;
        bolt.position.set(side * (W / 2 + 0.05), Math.cos(a) * 0.44, Math.sin(a) * 0.44);
        spin.add(bolt);
      }
    }
    if (sidewallTex) {
      const sw = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshStandardMaterial({ map: sidewallTex, transparent: true, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 }));
      sw.rotation.y = side * Math.PI / 2; sw.position.x = side * (W / 2 + 0.003);
      spin.add(sw);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.08, 12), style === 'chrome' ? mats.chrome : mats.hub);
    hub.rotation.z = Math.PI / 2; hub.position.x = side * (W / 2 + 0.04);
    spin.add(hub);
  }
  core.castShadow = true;
  return { group: g, spin };
}

// ---- engines (visible with the hood open) ----
function textPlate(text, bg, fg, w = 256, h = 64) {
  return makeCanvasTexture(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = fg; g.font = `800 ${h * 0.6}px "Barlow Condensed", Impact, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 2);
  });
}
function buildEngine(type, mats, parts = {}) {
  const e = new THREE.Group();
  const sbc = type === 'sbc350';
  const blockMat = new THREE.MeshStandardMaterial({ color: sbc ? 0xd4571c : 0x1f3f8f, roughness: 0.55, metalness: 0.3 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x2a2b2c, roughness: 0.6, metalness: 0.6 });
  const alu = new THREE.MeshStandardMaterial({ color: 0xb8bcc0, roughness: 0.35, metalness: 0.85 });
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; e.add(m); return m; };
  add(new THREE.BoxGeometry(0.42, 0.26, 0.7), blockMat, 0, 0, 0);                 // block
  add(new THREE.BoxGeometry(0.36, 0.1, 0.62), darkMetal, 0, -0.17, 0);            // oil pan
  for (const s of [1, -1]) {                                                     // heads + valve covers in a V
    add(new THREE.BoxGeometry(0.17, 0.12, 0.66), blockMat, s * 0.2, 0.14, 0, 0, 0, s * 0.55);
    const vc = add(new THREE.BoxGeometry(0.15, 0.06, 0.62), sbc ? mats.chrome : new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.4, metalness: 0.4 }), s * 0.26, 0.21, 0, 0, 0, s * 0.55);
    if (!sbc) { const lbl = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.07), new THREE.MeshBasicMaterial({ map: textPlate('7.3L GODZILLA', '#111', '#e8e8e8', 384, 64), transparent: true })); lbl.position.set(0, 0.032, 0); lbl.rotation.x = -Math.PI / 2; lbl.rotation.z = Math.PI / 2; vc.add(lbl); }
    // exhaust headers: chrome when upgraded
    const hdr = parts.exhaust >= 1 ? mats.chrome : new THREE.MeshStandardMaterial({ color: 0x6b4a32, roughness: 0.8, metalness: 0.5 });
    for (let k = 0; k < 4; k++) {
      const z = -0.24 + k * 0.16;
      add(new THREE.CylinderGeometry(0.025, 0.025, 0.28, 8), hdr, s * 0.33, 0.0, z, 0, 0, s * 1.1);
    }
    add(new THREE.CylinderGeometry(0.045, 0.045, 0.6, 10), hdr, s * 0.38, -0.12, 0, Math.PI / 2, 0, 0);
  }
  if (sbc) {
    // carburettor + round air cleaner (tunnel ram with two carbs when fully upgraded)
    if (parts.intake >= 2) {
      add(new THREE.BoxGeometry(0.22, 0.2, 0.42), alu, 0, 0.3, 0);
      for (const z of [-0.12, 0.12]) { add(new THREE.BoxGeometry(0.14, 0.08, 0.14), alu, 0, 0.44, z); add(new THREE.CylinderGeometry(0.11, 0.11, 0.05, 20), mats.chrome, 0, 0.5, z); }
    } else {
      add(new THREE.BoxGeometry(0.24, 0.1, 0.4), alu, 0, 0.2, 0);
      add(new THREE.BoxGeometry(0.14, 0.08, 0.14), alu, 0, 0.29, 0);
      const ac = add(new THREE.CylinderGeometry(parts.intake >= 1 ? 0.16 : 0.2, parts.intake >= 1 ? 0.16 : 0.2, 0.07, 28), mats.chrome, 0, 0.36, 0);
      if (parts.intake >= 1) ac.material = new THREE.MeshStandardMaterial({ color: 0xc8102e, roughness: 0.3, metalness: 0.4 });
    }
    // distributor with spark plug wires
    add(new THREE.CylinderGeometry(0.05, 0.04, 0.14, 12), new THREE.MeshStandardMaterial({ color: parts.tune >= 2 ? 0xd7192f : 0x1a1a1a, roughness: 0.4 }), 0, 0.22, -0.38);
    const wireMat = new THREE.MeshStandardMaterial({ color: parts.tune >= 1 ? 0xd7192f : 0x222222, roughness: 0.6 });
    for (const sd of [1, -1]) for (let k = 0; k < 4; k++) add(new THREE.CylinderGeometry(0.008, 0.008, 0.36, 4), wireMat, sd * 0.16, 0.2, -0.2 + k * 0.08, 0.9, 0, sd * 1.1);
  } else {
    // modern intake manifold, throttle body and cold-air tube to the airbox
    add(new THREE.BoxGeometry(0.3, 0.12, 0.56), new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.5 }), 0, 0.22, 0);
    const tb = add(new THREE.CylinderGeometry(parts.intake >= 2 ? 0.075 : 0.06, parts.intake >= 2 ? 0.075 : 0.06, 0.14, 16), alu, 0, 0.24, 0.34, Math.PI / 2, 0, 0);
    add(new THREE.CylinderGeometry(0.06, 0.06, 0.3, 12), parts.intake >= 1 ? new THREE.MeshStandardMaterial({ color: 0x02529c, roughness: 0.4 }) : darkMetal, 0.12, 0.26, 0.52, Math.PI / 2, 0, -0.5);
    add(new THREE.BoxGeometry(0.2, 0.16, 0.2), darkMetal, 0.3, 0.26, 0.66);
    for (const sd of [1, -1]) for (let k = 0; k < 4; k++) add(new THREE.BoxGeometry(0.04, 0.06, 0.04), new THREE.MeshStandardMaterial({ color: parts.tune >= 1 ? 0xd7192f : 0x333333 }), sd * 0.24, 0.27, -0.24 + k * 0.16, 0, 0, sd * 0.55);
    const ecu = add(new THREE.BoxGeometry(0.16, 0.04, 0.12), alu, -0.34, 0.22, -0.3);
    ecu.material = new THREE.MeshStandardMaterial({ color: parts.tune >= 1 ? 0x8bbf3f : 0x777777, roughness: 0.4, metalness: 0.6 });
    void tb;
  }
  // front: water pump, pulleys, belt, alternator
  add(new THREE.CylinderGeometry(0.09, 0.09, 0.05, 16), alu, 0, 0.02, 0.38, Math.PI / 2, 0, 0);
  add(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 12), alu, 0.18, 0.12, 0.38, Math.PI / 2, 0, 0);
  add(new THREE.BoxGeometry(0.36, 0.02, 0.02), new THREE.MeshStandardMaterial({ color: 0x111111 }), 0.09, 0.07, 0.4, 0, 0, 0.5);
  // radiator + fan (aluminium race radiator when upgraded)
  const radMat = parts.cooling >= 1 ? alu : new THREE.MeshStandardMaterial({ color: 0x1d1d1d, roughness: 0.6, metalness: 0.4 });
  add(new THREE.BoxGeometry(1.1, 0.34, 0.06), radMat, 0, 0.08, 0.6);
  const fan = add(new THREE.CylinderGeometry(0.16, 0.16, 0.03, parts.cooling >= 2 ? 10 : 6), darkMetal, 0, 0.08, 0.53, Math.PI / 2, 0, 0);
  if (parts.cooling >= 2) add(new THREE.BoxGeometry(0.3, 0.12, 0.04), alu, 0.32, -0.05, 0.6); // oil cooler
  // engine name plate
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.08), new THREE.MeshBasicMaterial({ map: textPlate(sbc ? 'CHEVROLET 350' : 'FORD 7.3L', sbc ? '#d4571c' : '#1f3f8f', '#fff') }));
  plate.position.set(0, 0.0, -0.355); plate.rotation.y = Math.PI; e.add(plate);
  e.userData.fan = fan;
  return e;
}

// opts: { look, engine, tread, wheel, size, parts } — see builds.js
export function buildCar(cog = 0, liveryId = 'austurbygg', opts = {}) {
  const base = LIVERIES[liveryId] || LIVERIES.austurbygg, T = base.tex;
  const look = opts.look || {};
  const LV = { ...base, body: look.paint ? new THREE.Color(look.paint).getHex() : base.body, accent: look.accent ? new THREE.Color(look.accent).getHex() : base.accent, rim: look.rim ? new THREE.Color(look.rim).getHex() : base.rim };
  if (look.accent && liveryId === 'austurbygg') LV.shock = LV.accent;
  const mats = {
    green: new THREE.MeshStandardMaterial({ color: LV.body, roughness: 0.55, metalness: 0.15 }),
    greenDark: new THREE.MeshStandardMaterial({ color: LV.bodyDark, roughness: 0.65, metalness: 0.1 }),
    black: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.45, metalness: 0.5 }),
    red: new THREE.MeshStandardMaterial({ color: LV.accent, roughness: 0.4, metalness: 0.2 }),
    shock: new THREE.MeshStandardMaterial({ color: LV.shock, roughness: 0.35, metalness: 0.3 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.2, metalness: 0.9 }),
    tire: new THREE.MeshStandardMaterial({ color: LV.tire, roughness: 1 }),
    lug: new THREE.MeshStandardMaterial({ color: LV.lug, roughness: 1 }),
    rim: new THREE.MeshStandardMaterial({ color: LV.rim, roughness: 0.35, metalness: 0.7 }),
    beadlock: new THREE.MeshStandardMaterial({ color: LV.beadlock, roughness: 0.4, metalness: 0.7 }),
    hub: new THREE.MeshStandardMaterial({ color: 0x55594a, roughness: 0.5, metalness: 0.5 }),
    pipe: new THREE.MeshStandardMaterial({ color: 0x3b2c22, roughness: 0.8, metalness: 0.4 }),
    tan: new THREE.MeshStandardMaterial({ color: LV.suit, roughness: 0.9 }),
    seat: new THREE.MeshStandardMaterial({ color: 0x1d1f22, roughness: 0.8 }),
  };
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = cog;
  root.add(body);
  const sponsor = []; // sponsor graphics that the 'decals' option can hide

  // ---- body panels ----
  box(body, 1.78, 0.5, 2.5, 0, 0.12, -0.25, mats.green);                 // main tub
  // engine bay: side walls, floor and an opening hood (pivots at the windshield end)
  for (const s of [1, -1]) box(body, 0.05, 0.4, 1.45, s * 0.79, 0.35, 1.45, mats.green);
  box(body, 1.55, 0.04, 1.4, 0, -0.02, 1.45, mats.black);
  const hoodPivot = new THREE.Group();
  hoodPivot.position.set(0, 0.57, 0.73);
  body.add(hoodPivot);
  const hood = box(hoodPivot, 1.62, 0.06, 1.45, 0, -0.03, 0.725, mats.green, 0.06);
  const engine = buildEngine(opts.engine || 'sbc350', mats, opts.parts || {});
  engine.position.set(0, 0.2, 1.42);
  engine.scale.setScalar(0.95);
  body.add(engine);
  box(body, 1.66, 0.3, 0.2, 0, 0.12, 2.12, mats.greenDark);              // grille surround
  decal(body, T.grille(), 1.5, 0.5, [0, 0.33, 2.19], [0, 0, 0]);
  const bumperF = box(body, 1.9, 0.22, 0.3, 0, -0.05, 2.25, mats.black);  // front bumper
  box(body, 0.5, 0.18, 0.22, 0, -0.08, 2.42, mats.black);                // winch
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.025, 6, 10), mats.chrome);
  hook.position.set(0, -0.2, 2.5); body.add(hook);
  box(body, 1.84, 0.62, 1.3, 0, 0.38, -1.55, mats.green);                // rear deck
  box(body, 1.84, 0.08, 1.3, 0, 0.72, -1.55, mats.greenDark);
  const bumperR = box(body, 1.8, 0.2, 0.15, 0, -0.05, -2.25, mats.black); // rear bumper
  // side door panels (raised) and fenders
  const doors = {};
  for (const s of [1, -1]) {
    doors[s] = box(body, 0.06, 0.55, 1.5, s * 0.9, 0.48, -0.2, mats.green);
    box(body, 0.1, 0.08, 1.1, s * 0.86, 0.62, 0.95, mats.greenDark);
    box(body, 0.32, 0.06, 0.95, s * 1.05, 0.45, 1.55, mats.greenDark, -0.1); // front fender lip
    box(body, 0.3, 0.06, 1.0, s * 1.05, 0.66, -1.55, mats.greenDark);         // rear fender lip
    sponsor.push(decal(body, T.door(), 1.0, 1.0, [s * 0.935, 0.42, -0.2], [0, s * Math.PI / 2, 0]));
    sponsor.push(decal(body, T.rear(), 1.05, 0.4, [s * 0.925, 0.52, -1.55], [0, s * Math.PI / 2, 0]));
    sponsor.push(decal(body, T.sticker(), 0.36, 0.18, [s * 0.82, 0.45, 1.3], [0, s * Math.PI / 2, 0]));
    if (look.number) { // racing number roundel on the front flanks
      const numTex = makeCanvasTexture(256, 256, (g, w, h) => {
        g.fillStyle = '#f4f4f0'; g.beginPath(); g.arc(w / 2, h / 2, 120, 0, Math.PI * 2); g.fill();
        g.lineWidth = 12; g.strokeStyle = '#111'; g.stroke();
        g.fillStyle = '#111'; g.font = '400 150px "Black Ops One", Impact'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(look.number).slice(0, 3), w / 2, h / 2 + 8);
      });
      decal(body, numTex, 0.36, 0.36, [s * 0.82, 0.36, 1.75], [0, s * Math.PI / 2, 0]);
    }
    tube(body, [s * 0.88, -0.22, 1.2], [s * 0.9, -0.25, -1.6], 0.07, mats.pipe); // side pipe
  }
  sponsor.push(decal(hoodPivot, T.hood(), LV.hoodDecal[0], LV.hoodDecal[1], [0, 0.015, 0.77], [-Math.PI / 2 + 0.06, 0, 0]));
  sponsor.push(decal(body, T.rear(), 1.2, 0.45, [0, 0.4, -2.21], [0, Math.PI, 0]));
  box(hoodPivot, 0.75, 0.12, 0.5, 0, 0.05, 0.47, mats.red);              // hood scoop
  box(hoodPivot, 0.3, 0.13, 0.3, 0.2, 0.11, 0.47, mats.chrome);
  // front tube hoops over the hood
  for (const s of [1, -1]) {
    tube(body, [s * 0.75, 0.55, 2.15], [s * 0.75, 0.95, 1.7], 0.045, mats.black);
    tube(body, [s * 0.75, 0.95, 1.7], [s * 0.7, 0.95, 1.05], 0.045, mats.black);
    tube(body, [s * 0.7, 0.95, 1.05], [s * 0.7, 0.6, 0.85], 0.045, mats.black);
  }
  tube(body, [0.75, 0.95, 1.7], [-0.75, 0.95, 1.7], 0.045, mats.black);

  // ---- roll cage ----
  const cage = [
    [[0.82, 0.62, 0.7], [0.72, 1.7, 0.1]], [[-0.82, 0.62, 0.7], [-0.72, 1.7, 0.1]],
    [[0.82, 0.72, -0.85], [0.75, 1.72, -0.8]], [[-0.82, 0.72, -0.85], [-0.75, 1.72, -0.8]],
    [[0.72, 1.7, 0.1], [0.75, 1.72, -0.8]], [[-0.72, 1.7, 0.1], [-0.75, 1.72, -0.8]],
    [[0.72, 1.7, 0.1], [-0.72, 1.7, 0.1]], [[0.75, 1.72, -0.8], [-0.75, 1.72, -0.8]],
    [[0.75, 1.72, -0.8], [0.8, 0.78, -2.0]], [[-0.75, 1.72, -0.8], [-0.8, 0.78, -2.0]],
    [[0.75, 1.72, -0.8], [-0.82, 0.72, -0.85]],
  ];
  cage.forEach(([a, b]) => tube(body, a, b, 0.055, mats.black));
  const roof = box(body, 1.6, 0.07, 1.05, 0, 1.78, -0.35, mats.green);
  roof.rotation.x = 0.02;
  sponsor.push(decal(body, T.roof(), 0.95, 0.95, [0, 1.82, -0.35], [-Math.PI / 2, 0, 0]));

  // ---- cockpit and driver ----
  box(body, 0.6, 0.12, 0.6, 0.1, 0.42, -0.45, mats.seat);
  box(body, 0.6, 0.85, 0.12, 0.1, 0.85, -0.75, mats.seat, -0.15);
  const cockpit = buildCockpit(body, mats, LV, tube);
  const driver = new THREE.Group();
  box(driver, 0.5, 0.62, 0.3, 0, 0.82, -0.52, mats.tan, -0.2);           // torso
  tube(driver, [0.12, 0.5, -0.35], [0.14, 0.5, 0.35], 0.08, mats.tan);   // legs
  tube(driver, [-0.12, 0.5, -0.35], [-0.1, 0.5, 0.35], 0.08, mats.tan);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 14), new THREE.MeshStandardMaterial({ map: T.helmet(), roughness: 0.3, metalness: 0.1 }));
  helmet.position.set(0, 1.35, -0.42); helmet.scale.set(1, 1.05, 1.1); helmet.castShadow = true;
  helmet.rotation.y = Math.PI / 2;
  driver.add(helmet);
  const visor = new THREE.Mesh(new THREE.SphereGeometry(0.205, 14, 8, -0.9, 1.8, 1.15, 0.6), new THREE.MeshStandardMaterial({ color: 0x1a1208, roughness: 0.1, metalness: 0.6 }));
  visor.position.copy(helmet.position); visor.scale.copy(helmet.scale);
  driver.add(visor);
  driver.position.x = 0.1;
  body.add(driver);

  // ---- rear flags ----
  const flags = [];
  const pole = (x, z, h, flagTex) => {
    tube(body, [x, 0.75, z], [x, 0.75 + h, z], 0.025, mats.chrome);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), new THREE.MeshStandardMaterial({ color: 0xc9a227, metalness: 0.8, roughness: 0.3 }));
    knob.position.set(x, 0.75 + h, z); body.add(knob);
    const f = makeFlag(flagTex, 1.1, 0.8);
    f.position.set(x, 0.75 + h - 0.45, z);
    f.rotation.y = Math.PI / 2; // flag streams backwards (towards -Z)
    body.add(f); flags.push(f);
  };
  // flags: the team's own, a pair of Icelandic flags, or none
  if (look.flags !== 'none') {
    const ice = look.flags === 'iceland' ? makeCanvasTexture(250, 180, (g, w, h) => drawIcelandFlag(g, w, h)) : null;
    pole(0.62, -1.85, 2.4, ice || T.flagA());
    pole(-0.7, -2.05, 1.9, ice || T.flagB());
  }

  // ---- wheels, shocks, arms ----
  const wheels = [];
  const sidewall = LV.sidewall ? T.sidewall() : null;
  WHEEL_POS.forEach(([x, z], i) => {
    const w = buildWheel(mats, sidewall, opts.tread || 'mud', opts.wheel || 'beadlock', opts.treadSpec);
    const rs = (opts.wheelR || WHEEL_RADIUS) / WHEEL_RADIUS;
    w.spin.scale.set(rs * Math.min(1.35, Math.max(0.85, opts.tireWidth || 1)), rs, rs); // tread width from the tyre section
    root.add(w.group);
    const shockBody = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 1, 10), mats.shock);
    const shockRod = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 6), mats.chrome);
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.022, 4, 10), LV.sidewall ? mats.chrome : mats.shock);
    shockBody.castShadow = true;
    root.add(shockBody, shockRod);
    const coils = [];
    for (let k = 0; k < 6; k++) { const c = coil.clone(); c.rotation.x = Math.PI / 2; root.add(c); coils.push(c); }
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 6), mats.black);
    arm.castShadow = true;
    root.add(arm);
    wheels.push({ ...w, shockBody, shockRod, coils, arm, mount: new THREE.Vector3(Math.sign(x) * 0.78, 0.65 + cog, z + (i < 2 ? -0.15 : 0.15)), armRoot: new THREE.Vector3(Math.sign(x) * 0.35, -0.15 + cog, z) });
  });

  root.traverse((o) => { if (o.isMesh) o.castShadow = true; });

  const up = new THREE.Vector3(0, 1, 0), tmp = new THREE.Vector3(), dir = new THREE.Vector3();
  function placeBetween(mesh, a, b, scaleXZ = 1) {
    dir.copy(b).sub(a);
    const len = dir.length();
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(up, dir.multiplyScalar(1 / Math.max(len, 1e-4)));
    mesh.scale.set(scaleXZ, len, scaleXZ);
  }

  // hubs: local hub positions; steer: per wheel angle; spin: per wheel angle
  function updateWheels(hubs, steer, spin, tireDmg) {
    for (let i = 0; i < 4; i++) {
      const w = wheels[i], h = hubs[i];
      w.group.position.copy(h);
      // a damaged tyre/rim wobbles as it turns
      w.group.rotation.set(0, steer[i], tireDmg ? Math.sin(spin[i]) * 0.08 * tireDmg[i] : 0);
      w.spin.rotation.x = spin[i];
      tmp.copy(h); tmp.y += 0.05; tmp.x -= Math.sign(h.x) * 0.38;
      // shock: body part from mount, rod down to the hub knuckle
      const mid = w.mount.clone().lerp(tmp, 0.55);
      placeBetween(w.shockBody, w.mount, mid);
      placeBetween(w.shockRod, mid, tmp);
      for (let k = 0; k < w.coils.length; k++) {
        w.coils[k].position.copy(w.mount).lerp(tmp, 0.12 + k * 0.11);
        w.coils[k].quaternion.copy(w.shockBody.quaternion);
        w.coils[k].rotateX(Math.PI / 2);
      }
      placeBetween(w.arm, w.armRoot, tmp);
    }
  }

  // in the cockpit view the camera sits inside the helmet, so hide the head
  function setInterior(on) { helmet.visible = visor.visible = !on; }

  // ---- damage & dirt visuals ----
  // The bodywork is painted from a canvas so scratches (bare metal), dents and mud can be added to it.
  const wearCanvas = document.createElement('canvas');
  wearCanvas.width = wearCanvas.height = 512;
  const wearTex = new THREE.CanvasTexture(wearCanvas);
  wearTex.colorSpace = THREE.SRGBColorSpace;
  mats.green.map = wearTex; mats.green.color.set(0xffffff);
  mats.greenDark.map = wearTex; mats.greenDark.color.setScalar(0.62);
  mats.green.needsUpdate = mats.greenDark.needsUpdate = true;
  const tireBase = new THREE.Color(LV.tire), lugBase = new THREE.Color(LV.lug), mudCol = new THREE.Color(0x4a3420);
  for (const m of [hood, bumperF, bumperR, roof, doors[1], doors[-1]]) m.userData.base = { p: m.position.clone(), r: m.rotation.clone() };
  let wearKey = '';
  function drawWear(d) {
    const g = wearCanvas.getContext('2d'), W = 512;
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    g.fillStyle = '#' + new THREE.Color(LV.body).getHexString(); g.fillRect(0, 0, W, W);
    // fine paint grain
    for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(0,0,0,${0.03 + rnd() * 0.04})`; g.fillRect(rnd() * W, rnd() * W, 2 + rnd() * 6, 2 + rnd() * 6); }
    // dents: dark creases with a light edge
    const dents = Math.round((d.zones.front + d.zones.rear + d.zones.left + d.zones.right + d.zones.roof) * 14);
    for (let i = 0; i < dents; i++) {
      const x = rnd() * W, y = rnd() * W, r = 14 + rnd() * 30;
      g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 7; g.beginPath(); g.arc(x, y, r, 0.2, 2.6); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 3; g.beginPath(); g.arc(x, y - 3, r, 0.3, 2.4); g.stroke();
    }
    // scratches: thin streaks of bare grey metal
    const n = Math.min(260, Math.floor(d.scratches));
    for (let i = 0; i < n; i++) {
      const x = rnd() * W, y = rnd() * W, len = 12 + rnd() * 60, a = (rnd() - 0.5) * 0.7;
      g.strokeStyle = `rgba(232,232,224,${0.6 + rnd() * 0.4})`; g.lineWidth = 1.5 + rnd() * 2.5;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); g.stroke();
    }
    // mud and dust, heavier towards the bottom of every panel
    const blobs = Math.floor(d.dirt * 260);
    for (let i = 0; i < blobs; i++) {
      const x = rnd() * W, y = W * (1 - Math.pow(rnd(), 1.8)), r = 4 + rnd() * 22;
      g.fillStyle = `rgba(${105 + rnd() * 35 | 0},${74 + rnd() * 22 | 0},${44 + rnd() * 14 | 0},${0.55 + rnd() * 0.4})`;
      g.beginPath(); g.ellipse(x, y, r, r * (0.5 + rnd() * 0.6), rnd() * 3, 0, Math.PI * 2); g.fill();
    }
    wearTex.needsUpdate = true;
  }
  function setPart(m, dx, dy, dz, rx, ry, rz) {
    const b = m.userData.base;
    m.position.set(b.p.x + dx, b.p.y + dy, b.p.z + dz);
    m.rotation.set(b.r.x + rx, b.r.y + ry, b.r.z + rz);
  }
  // hood opening (0 closed .. 1 open) for engine inspection
  let hoodOpen = 0;
  // the hood lifts clear of the tube hoops (they'd block a hinged hood)
  function setHoodOpen(t) { hoodOpen = t; hoodPivot.position.y = 0.57 + t * 0.62; hoodPivot.position.z = 0.73 - t * 0.15; hoodPivot.rotation.x = -t * 0.14; }
  // engine rocking on its mounts and the fan spinning, driven by rpm
  function engineShake(rpm, time, lope) {
    const idleRock = rpm > 0 ? Math.sin(time * (rpm / 60) * 0.5) * 0.004 * (lope || 1) : 0;
    engine.rotation.z = idleRock + (rpm > 0 ? Math.sin(time * 23) * 0.002 : 0);
    if (engine.userData.fan) engine.userData.fan.rotation.y += (rpm / 60) * 0.016 * Math.PI * 2;
  }
  function updateDamage(d) {
    const dirt = look.mud === 'clean' ? 0 : look.mud === 'muddy' ? Math.max(d.dirt, 0.55) : d.dirt;
    d = { ...d, dirt };
    const key = `${Math.floor(d.scratches / 4)}|${Math.round(d.dirt * 25)}|${Object.values(d.zones).map((z) => Math.round(z * 10)).join(',')}`;
    if (key !== wearKey) { wearKey = key; drawWear(d); }
    const z = d.zones;
    setPart(hood, 0, -z.front * 0.07, -z.front * 0.05, z.front * 0.14, 0, z.front * 0.05);
    setPart(bumperF, 0, -z.front * 0.04, -z.front * 0.16, 0, z.front * 0.12, z.front * 0.22);
    setPart(bumperR, 0, -z.rear * 0.04, z.rear * 0.14, 0, -z.rear * 0.1, -z.rear * 0.2);
    setPart(roof, 0, -z.roof * 0.16, 0, z.roof * 0.05, 0, z.roof * 0.09);
    setPart(doors[1], -z.left * 0.06, 0, 0, 0, z.left * 0.08, 0);
    setPart(doors[-1], z.right * 0.06, 0, 0, 0, -z.right * 0.08, 0);
    // tyres: dirty with the body, and caked when mud is packed into the tread (d.tyreMud, 0..1)
    const caked = look.mud === 'clean' ? 0 : d.tyreMud || 0;
    mats.tire.color.copy(tireBase).lerp(mudCol, Math.min(1, Math.max(d.dirt * 1.3, caked)));
    mats.lug.color.copy(lugBase).lerp(mudCol, Math.min(1, Math.max(d.dirt * 1.1, caked * 0.9)));
  }

  for (const m of sponsor) m.visible = look.decals !== false;
  return { root, body, wheels, flags, updateWheels, mats, livery: LV, cockpit, setInterior, updateDamage, setHoodOpen, engineShake, engine, get hoodOpen() { return hoodOpen; } };
}
