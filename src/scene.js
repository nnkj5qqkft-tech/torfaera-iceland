// Renderer, sky, terrain meshes, water, rocks, vegetation and event dressing
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { baseHeight, surfaceAt, SURF, WATER, rocks, superR, lavaMask, PIT_AREA, distToRiver, TRACKS, getVenue } from './world.js';
import { makeSimplex, mulberry32, smoothstep, clamp } from './noise.js';

export const SUN_DIR = new THREE.Vector3(-0.55, 0.42, 0.72).normalize();
const FOG_COLOR = new THREE.Color(0.66, 0.71, 0.75);

export function makeCanvasTexture(w, h, draw, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function drawIcelandFlag(g, w, h) {
  g.fillStyle = '#02529C'; g.fillRect(0, 0, w, h);
  const u = h / 18;
  g.fillStyle = '#fff'; g.fillRect(7 * u, 0, 4 * u, h); g.fillRect(0, 7 * u, w, 4 * u);
  g.fillStyle = '#DC1E35'; g.fillRect(8 * u, 0, 2 * u, h); g.fillRect(0, 8 * u, w, 2 * u);
}

function detailTexture() {
  const tex = makeCanvasTexture(256, 256, (g, w, h) => {
    const img = g.createImageData(w, h);
    const n = makeSimplex(5);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      // tileable-ish grain: mix of noise octaves on a torus would be ideal; random grain hides seams
      const v = 0.78 + 0.12 * n(x * 0.05, y * 0.05) + 0.1 * (Math.random() - 0.5) + 0.06 * n(x * 0.2, y * 0.2);
      const c = clamp(v, 0, 1) * 255;
      const i = (y * w + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = c; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function skyMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sunDir: { value: SUN_DIR }, time: { value: 0 } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
    fragmentShader: `
      uniform vec3 sunDir; uniform float time; varying vec3 vDir;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<6;i++){ v+=a*noise(p); p*=2.03; a*=.5; } return v; }
      void main(){
        vec3 d = normalize(vDir);
        float y = d.y;
        vec3 horizon = vec3(0.70,0.74,0.78);
        vec3 zenith = vec3(0.30,0.40,0.53);
        vec3 col = mix(horizon, zenith, pow(clamp(y,0.,1.),0.55));
        float s = max(dot(d, sunDir), 0.);
        col += vec3(1.0,0.86,0.62) * pow(s, 6.) * 0.25;
        if (y > 0.0) {
          vec2 uv = d.xz / (y + 0.12) * 1.3;
          float c = fbm(uv * 0.7 + vec2(time*0.006, time*0.002));
          float cov = smoothstep(0.38, 0.78, c);
          float shade = fbm(uv * 1.5 + 7.0 + time*0.004);
          vec3 cc = mix(vec3(0.92,0.92,0.93), vec3(0.38,0.41,0.46), smoothstep(0.35, 0.85, shade));
          cc += vec3(1.0,0.8,0.55) * pow(s, 10.) * 0.5 * (1.0 - cov*0.5);
          col = mix(col, cc, cov * smoothstep(0.0, 0.2, y));
        } else {
          col = mix(horizon, vec3(0.45,0.48,0.5), clamp(-y*4.,0.,1.));
        }
        col += vec3(1.0,0.95,0.8) * pow(s, 400.) * 1.5;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

function terrainColor(x, z, h, slope, n, out) {
  let r, g, b;
  const s = surfaceAt(x, z, h);
  const v = n(x * 0.08, z * 0.08) * 0.5 + 0.5;
  if (h > 60) { // mountains
    const rockC = [0.2 + v * 0.06, 0.19 + v * 0.05, 0.19 + v * 0.05];
    const mossC = [0.27, 0.33, 0.17];
    const lowFac = 1 - smoothstep(20, 90, h);
    const steep = smoothstep(0.55, 0.85, slope);
    r = rockC[0] + (mossC[0] - rockC[0]) * lowFac * (1 - steep);
    g = rockC[1] + (mossC[1] - rockC[1]) * lowFac * (1 - steep);
    b = rockC[2] + (mossC[2] - rockC[2]) * lowFac * (1 - steep);
    const snow = smoothstep(115, 160, h + n(x * 0.01, z * 0.01) * 40) * (1 - smoothstep(0.75, 0.95, slope));
    r += (0.93 - r) * snow; g += (0.95 - g) * snow; b += (0.98 - b) * snow;
  } else if (s === SURF.WATER) {
    r = 0.16; g = 0.15; b = 0.13;
  } else if (s === SURF.MUD) {
    r = 0.24 + v * 0.05; g = 0.17 + v * 0.03; b = 0.1;
  } else if (s === SURF.DIRT) {
    const v2 = n(x * 0.3, z * 0.3) * 0.5 + 0.5;
    r = 0.25 + v * 0.06 + v2 * 0.04; g = 0.18 + v * 0.04 + v2 * 0.03; b = 0.12 + v * 0.02;
  } else if (s === SURF.GRAVEL) {
    r = 0.30 + v * 0.06; g = 0.22 + v * 0.04; b = 0.18;
  } else if (s === SURF.MOSS) {
    const lav = lavaMask(x, z);
    r = 0.30 + v * 0.12; g = 0.37 + v * 0.1; b = 0.15 + v * 0.03;
    if (lav > 0.3) { r -= 0.05; g -= 0.03; b += 0.0; }
  } else {
    r = 0.11 + v * 0.05; g = 0.11 + v * 0.045; b = 0.115 + v * 0.045;
    const moss = smoothstep(0.1, 0.3, n(x * 0.02 + 40, z * 0.02));
    r += (0.28 - r) * moss * 0.6; g += (0.34 - g) * moss * 0.6; b += (0.15 - b) * moss * 0.6;
  }
  if (h > 2.0 && h < 60 && s !== SURF.WATER && s !== SURF.MUD && slope > 0.5 && s !== SURF.GRAVEL && s !== SURF.DIRT) {
    const k = smoothstep(0.5, 0.8, slope);
    r += (0.2 - r) * k; g += (0.19 - g) * k; b += (0.18 - b) * k;
  }
  out[0] = r; out[1] = g; out[2] = b;
}

function buildTerrain(size, segs, lowerInside, detail) {
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const n = makeSimplex(91);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    let h = baseHeight(x, z);
    if (lowerInside && Math.abs(x) < lowerInside && Math.abs(z) < lowerInside) h -= 25;
    pos.setY(i, h);
  }
  geo.computeVertexNormals();
  const nor = geo.attributes.normal;
  const colors = new Float32Array(pos.count * 3);
  const c = [0, 0, 0];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), h = pos.getY(i);
    terrainColor(x, z, h, 1 - nor.getY(i), n, c);
    colors[i * 3] = c[0]; colors[i * 3 + 1] = c[1]; colors[i * 3 + 2] = c[2];
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  // world-space UVs for the grain texture
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / 6, pos.getZ(i) / 6);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, map: detail });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

function waterMesh() {
  const normalTex = makeCanvasTexture(256, 256, (g, w, h) => {
    const img = g.createImageData(w, h);
    const n = makeSimplex(3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const f = (a, b) => n(a * 0.06, b * 0.06) * 0.6 + n(a * 0.15, b * 0.15) * 0.4;
      const dx = f(x + 1, y) - f(x - 1, y), dy = f(x, y + 1) - f(x, y - 1);
      const i = (y * w + x) * 4;
      img.data[i] = 128 + dx * 200; img.data[i + 1] = 128 + dy * 200; img.data[i + 2] = 255; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, false);
  normalTex.wrapS = normalTex.wrapT = THREE.RepeatWrapping;
  normalTex.repeat.set(90, 90);
  const geo = new THREE.PlaneGeometry(1400, 1400, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0.32, 0.42, 0.44), roughness: 0.08, metalness: 0.15,
    transparent: true, opacity: 0.86, normalMap: normalTex, normalScale: new THREE.Vector2(0.6, 0.6),
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.y = WATER;
  m.receiveShadow = true;
  return { mesh: m, normalTex };
}

function rockMeshes() {
  const group = new THREE.Group();
  const n = makeSimplex(17);
  const variants = [];
  for (let v = 0; v < 5; v++) {
    const geo = new THREE.IcosahedronGeometry(1, 2);
    const p = geo.attributes.position;
    const cols = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const k = 0.9 + 0.1 * n(x * 1.7 + v * 10, z * 1.7 + y * 1.3) - 0.04 * Math.abs(n(y * 3, x * 3 + v));
      p.setXYZ(i, x * k, y * k, z * k);
    }
    geo.computeVertexNormals();
    variants.push(geo);
  }
  const mats = [
    new THREE.MeshStandardMaterial({ color: 0x2a2826, roughness: 0.92, flatShading: true }),
    new THREE.MeshStandardMaterial({ color: 0x3d4a26, roughness: 1.0, flatShading: true }),
  ];
  const buckets = new Map();
  rocks.forEach((r) => {
    const key = r.variant + (r.moss ? 10 : 0);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(r);
  });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), pp = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  for (const [key, list] of buckets) {
    const im = new THREE.InstancedMesh(variants[key % 10], mats[key >= 10 ? 1 : 0], list.length);
    list.forEach((r, i) => {
      q.setFromAxisAngle(up, -r.rot);
      s.set(r.rx, r.ry, r.rz);
      pp.set(r.x, r.y, r.z);
      m4.compose(pp, q, s);
      im.setMatrixAt(i, m4);
    });
    im.castShadow = true; im.receiveShadow = true;
    group.add(im);
  }
  // moss caps on the mossy rocks
  const mossRocks = rocks.filter((r) => r.moss);
  if (mossRocks.length) {
    const cap = new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.42);
    const im = new THREE.InstancedMesh(cap, new THREE.MeshStandardMaterial({ color: 0x5f7a2c, roughness: 1, flatShading: true }), mossRocks.length);
    mossRocks.forEach((r, i) => {
      q.setFromAxisAngle(up, -r.rot);
      s.set(r.rx * 0.93, r.ry * 0.95, r.rz * 0.93);
      pp.set(r.x, r.y + 0.03, r.z);
      m4.compose(pp, q, s);
      im.setMatrixAt(i, m4);
    });
    im.receiveShadow = true;
    group.add(im);
  }
  return group;
}

function vegetation(quality) {
  const group = new THREE.Group();
  const rnd = mulberry32(99);
  // grass tufts: a few thin blades
  const blades = [];
  for (let i = 0; i < 5; i++) {
    const b = new THREE.ConeGeometry(0.04, 0.45 + i * 0.05, 3, 1, true);
    b.translate(0, 0.22, 0);
    b.rotateZ((i - 2) * 0.22);
    b.rotateY(i * 1.3);
    blades.push(b);
  }
  const tuft = mergeGeometries(blades);
  const count = Math.floor(9000 * quality);
  const grass = new THREE.InstancedMesh(tuft, new THREE.MeshLambertMaterial({ color: 0x8c9a45 }), count);
  const lupGeo = new THREE.ConeGeometry(0.09, 0.6, 5);
  lupGeo.translate(0, 0.45, 0);
  const lupCount = Math.floor(2500 * quality);
  const lupine = new THREE.InstancedMesh(lupGeo, new THREE.MeshLambertMaterial({ color: 0x6a4bc4 }), lupCount);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();
  const col = new THREE.Color();
  let gi = 0, li = 0, tries = 0;
  const n = makeSimplex(4);
  while ((gi < count || li < lupCount) && tries++ < 200000) {
    const x = (rnd() - 0.5) * 540, z = (rnd() - 0.5) * 540;
    if (superR(x, z) > 268) continue;
    const h = baseHeight(x, z);
    const surf = surfaceAt(x, z, h);
    if (surf === SURF.WATER || surf === SURF.MUD || surf === SURF.GRAVEL) continue;
    if (Math.hypot(x - PIT_AREA.x, z - PIT_AREA.z) < 40) continue;
    const isLupine = n(x * 0.015, z * 0.015) > 0.45;
    if (isLupine && li < lupCount) {
      for (let k = 0; k < 4 && li < lupCount; k++) {
        const xx = x + (rnd() - 0.5) * 2, zz = z + (rnd() - 0.5) * 2;
        e.set((rnd() - 0.5) * 0.3, 0, (rnd() - 0.5) * 0.3); q.setFromEuler(e);
        const sc = 0.7 + rnd() * 0.7;
        s.set(sc, sc, sc); p.set(xx, baseHeight(xx, zz) - 0.05, zz);
        m4.compose(p, q, s); lupine.setMatrixAt(li, m4);
        col.setHSL(0.72 + rnd() * 0.05, 0.5, 0.45 + rnd() * 0.15); lupine.setColorAt(li, col);
        li++;
      }
    } else if (gi < count && (surf === SURF.MOSS || rnd() < 0.35)) {
      e.set(0, rnd() * 6.28, 0); q.setFromEuler(e);
      const sc = 0.7 + rnd() * 0.9;
      s.set(sc, sc * (0.7 + rnd() * 0.6), sc); p.set(x, h - 0.03, z);
      m4.compose(p, q, s); grass.setMatrixAt(gi, m4);
      col.setHSL(0.17 + rnd() * 0.06, 0.45, 0.32 + rnd() * 0.15); grass.setColorAt(gi, col);
      gi++;
    }
  }
  grass.count = gi; lupine.count = li;
  group.add(grass, lupine);
  return group;
}

export function makeFlag(texture, w = 1.8, h = 1.3) {
  const geo = new THREE.PlaneGeometry(w, h, 12, 6);
  geo.translate(w / 2, 0, 0);
  const mat = new THREE.MeshStandardMaterial({ map: texture, side: THREE.DoubleSide, roughness: 0.85 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  const base = geo.attributes.position.array.slice();
  mesh.userData.wave = (t, strength = 1) => {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = base[i * 3], y = base[i * 3 + 1];
      const k = x / w;
      p.setZ(i, Math.sin(x * 3.2 - t * 7 + y * 0.8) * 0.16 * k * strength + Math.sin(x * 5.1 - t * 11) * 0.04 * k * strength);
      p.setY(i, y - k * k * 0.12 * (1.2 - strength * 0.4));
    }
    p.needsUpdate = true;
    geo.computeVertexNormals();
  };
  return mesh;
}

export function bannerTexture(text, bg = '#111', fg = '#fff', accent = '#c8102e', w = 1024, h = 192) {
  return makeCanvasTexture(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = accent; g.fillRect(0, 0, w, 14); g.fillRect(0, h - 14, w, 14);
    g.fillStyle = fg;
    g.font = `900 ${Math.floor(h * 0.52)}px "Black Ops One", Impact, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 4);
  });
}

function props(flags) {
  const group = new THREE.Group();
  const iceTex = makeCanvasTexture(250, 180, (g, w, h) => drawIcelandFlag(g, w, h));
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 0.6, roughness: 0.4 });
  const addFlagPole = (x, z, tex = iceTex, height = 7) => {
    const y = baseHeight(x, z);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, height, 6), poleMat);
    pole.position.set(x, y + height / 2, z); pole.castShadow = true;
    group.add(pole);
    const f = makeFlag(tex);
    f.position.set(x, y + height - 0.7, z);
    f.rotation.y = Math.atan2(SUN_DIR.x, SUN_DIR.z) + 1.2;
    group.add(f); flags.push(f);
  };
  // flag line around the pit
  for (let i = 0; i < 14; i++) {
    const a = Math.PI * 0.15 + (i / 13) * Math.PI * 0.7;
    addFlagPole(PIT_AREA.x + Math.cos(a + Math.PI) * 46, PIT_AREA.z + Math.sin(a + Math.PI) * 46 + 4);
  }
  [[-8, 140], [8, 140], [-70, 200], [70, 200], [-25, 196], [25, 196], [95, -125], [255, -100], [-120, -100], [60, 10], [-20, 15]].forEach(([x, z]) => addFlagPole(x, z));
  // Icelandic flags flanking every stage's start and finish line
  for (const t of Object.values(TRACKS)) {
    const fin = t.gates[t.gates.length - 1], h = t.gateDirs[t.gates.length - 1];
    const off = (t.gateHalf || 4.6) + 2.5;
    for (const sd of [-1, 1]) addFlagPole(fin[0] - Math.cos(h) * off * sd, fin[1] + Math.sin(h) * off * sd, iceTex, 6);
    const sh = t.startHeading;
    for (const sd of [-1, 1]) addFlagPole(t.start[0] - Math.cos(sh) * 5 * sd - Math.sin(sh) * 2, t.start[1] + Math.sin(sh) * 5 * sd - Math.cos(sh) * 2, iceTex, 5);
  }

  // start arch
  const archTex = bannerTexture('TORFÆRA ÍSLAND', '#14171a', '#fff', '#c8102e');
  const archY = baseHeight(0, -112);
  const postGeo = new THREE.BoxGeometry(0.6, 6.5, 0.6);
  const postMat = new THREE.MeshStandardMaterial({ color: 0x1a1d20, roughness: 0.6 });
  [-11, 11].forEach((x) => {
    const p = new THREE.Mesh(postGeo, postMat); p.position.set(x, archY + 3.25, -112); p.castShadow = true; group.add(p);
  });
  const arch = new THREE.Mesh(new THREE.BoxGeometry(22.6, 2.2, 0.3), [postMat, postMat, postMat, postMat, new THREE.MeshStandardMaterial({ map: archTex }), new THREE.MeshStandardMaterial({ map: archTex })]);
  arch.position.set(0, archY + 6.4, -112); arch.castShadow = true;
  arch.material[5].map = archTex;
  group.add(arch);

  // advertising fences
  const fenceTexts = [['AUSTURBYGG', '#f2f2f2', '#111', '#1d1d1d'], ['TORFÆRUKEPPNI', '#c8102e', '#fff', '#111'], ['ÍSLANDSMEISTARAMÓT', '#02529C', '#fff', '#DC1E35'], ['AUSTURBYGG', '#2c3a1e', '#fff', '#c8102e']];
  const fenceMats = fenceTexts.map(([t, bg, fg, ac]) => new THREE.MeshStandardMaterial({ map: bannerTexture(t, bg, fg, ac, 1024, 160), roughness: 0.8 }));
  const addFence = (x, z, rot, k) => {
    const y = baseHeight(x, z);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.1), fenceMats[k % fenceMats.length]);
    m.material.side = THREE.DoubleSide;
    m.position.set(x, y + 0.75, z); m.rotation.y = rot; m.castShadow = true;
    group.add(m);
  };
  for (let i = 0; i < 9; i++) addFence(-30 + i * 7.5, -186 + Math.sin(i) * 0.3, 0, i);
  for (let i = 0; i < 5; i++) addFence(-80 + i * 0.4, 135 + i * 7.4, Math.PI / 2, i + 1);
  for (let i = 0; i < 5; i++) addFence(80, 132 + i * 7.4, -Math.PI / 2, i + 2);
  for (let i = 0; i < 6; i++) addFence(-46 + i * 7.5, -160, 0.05, i + 3);

  // spectators
  const rnd = mulberry32(5);
  const people = [];
  const crowd = (cx, cz, rx, rz, count) => {
    for (let i = 0; i < count; i++) {
      const x = cx + (rnd() - 0.5) * rx, z = cz + (rnd() - 0.5) * rz;
      people.push([x, baseHeight(x, z), z]);
    }
  };
  crowd(-62, -180, 50, 26, 160); crowd(62, -184, 44, 22, 130); crowd(-90, 165, 12, 40, 70); crowd(90, 165, 12, 40, 70); crowd(-40, 26, 20, 6, 30);
  const bodyGeo = new THREE.CylinderGeometry(0.22, 0.26, 1.2, 6); bodyGeo.translate(0, 0.6, 0);
  const headGeo = new THREE.SphereGeometry(0.15, 6, 5); headGeo.translate(0, 1.38, 0);
  const bodies = new THREE.InstancedMesh(bodyGeo, new THREE.MeshLambertMaterial(), people.length);
  const heads = new THREE.InstancedMesh(headGeo, new THREE.MeshLambertMaterial({ color: 0xe0b89a }), people.length);
  const m4 = new THREE.Matrix4(), c = new THREE.Color();
  const jackets = [0xc8102e, 0x02529c, 0xf2c200, 0x2c3a1e, 0x111111, 0xff6a00, 0xdddddd, 0x4466aa];
  people.forEach(([x, y, z], i) => {
    m4.makeTranslation(x, y, z); bodies.setMatrixAt(i, m4); heads.setMatrixAt(i, m4);
    c.setHex(jackets[Math.floor(rnd() * jackets.length)]); bodies.setColorAt(i, c);
  });
  bodies.castShadow = true;
  group.add(bodies, heads);

  // parked support trucks and a commentary tower in the pit
  const truckMat = [0x8a1c1c, 0x1c3d8a, 0xdddddd, 0x2e2e2e, 0x3f5a2a].map((h) => new THREE.MeshStandardMaterial({ color: h, roughness: 0.5, metalness: 0.3 }));
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.9 });
  for (let i = 0; i < 6; i++) {
    const x = -34 + i * 13.5, z = -168 + (i % 2) * 3, y = baseHeight(x, z);
    const truck = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.6, 5.4), truckMat[i % truckMat.length]); body.position.y = 1.5; truck.add(body);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.0, 2.6), truckMat[i % truckMat.length]); cab.position.set(0, 2.7, -0.6); truck.add(cab);
    for (const [wx, wz] of [[-1.1, 1.7], [1.1, 1.7], [-1.1, -1.7], [1.1, -1.7]]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.4, 14), tireMat); w.rotation.z = Math.PI / 2; w.position.set(wx, 0.55, wz); truck.add(w);
    }
    truck.position.set(x, y, z); truck.rotation.y = 0.15 * (i - 3);
    truck.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    group.add(truck);
  }
  const tower = new THREE.Group();
  const tLegMat = new THREE.MeshStandardMaterial({ color: 0x444444, metalness: 0.7, roughness: 0.4 });
  for (const [lx, lz] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]]) {
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.2, 7, 0.2), tLegMat); l.position.set(lx, 3.5, lz); tower.add(l);
  }
  const booth = new THREE.Mesh(new THREE.BoxGeometry(4, 2.4, 4), new THREE.MeshStandardMaterial({ color: 0xeeeeee })); booth.position.y = 8.2; tower.add(booth);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(4, 0.9), new THREE.MeshStandardMaterial({ map: bannerTexture('TÍMATAKA', '#c8102e', '#fff', '#111') })); sign.position.set(0, 9.9, 2.01); tower.add(sign);
  tower.position.set(32, baseHeight(32, -150), -150); tower.rotation.y = -0.6;
  tower.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  group.add(tower);
  return group;
}

// scenery for a real-track venue: flags, spectators on the rims, recovery trucks, an event banner
function venueProps(v, flags) {
  const group = new THREE.Group();
  const iceTex = makeCanvasTexture(250, 180, (g, w, h) => drawIcelandFlag(g, w, h));
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 0.6, roughness: 0.4 });
  for (const [x, z] of v.flags) {
    const y = baseHeight(x, z);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 7, 6), poleMat);
    pole.position.set(x, y + 3.5, z); pole.castShadow = true; group.add(pole);
    const f = makeFlag(iceTex); f.position.set(x, y + 6.3, z); f.rotation.y = 1.2; group.add(f); flags.push(f);
  }
  const rnd = mulberry32(77);
  const bodyGeo = new THREE.CylinderGeometry(0.22, 0.26, 1.2, 6); bodyGeo.translate(0, 0.6, 0);
  const headGeo = new THREE.SphereGeometry(0.15, 6, 5); headGeo.translate(0, 1.38, 0);
  const people = [];
  for (const [cx, cz, w, d] of v.crowd) for (let i = 0; i < w * d * 0.35; i++) {
    const x = cx + (rnd() - 0.5) * w, z = cz + (rnd() - 0.5) * d; people.push([x, baseHeight(x, z), z]);
  }
  const bodies = new THREE.InstancedMesh(bodyGeo, new THREE.MeshLambertMaterial(), people.length);
  const heads = new THREE.InstancedMesh(headGeo, new THREE.MeshLambertMaterial({ color: 0xe0b89a }), people.length);
  const m4 = new THREE.Matrix4(), c = new THREE.Color();
  const jackets = [0xc8102e, 0x02529c, 0xf3c300, 0x2c3a1e, 0x111111, 0xff6a00, 0xdddddd, 0xc6ff3a];
  people.forEach(([x, y, z], i) => { m4.makeTranslation(x, y, z); bodies.setMatrixAt(i, m4); heads.setMatrixAt(i, m4); c.setHex(jackets[Math.floor(rnd() * jackets.length)]); bodies.setColorAt(i, c); });
  bodies.castShadow = true; group.add(bodies, heads);
  // recovery truck (yellow) and marshal vans (white), as seen on the rim in the footage
  const mats = [0xf3c300, 0xe8e8e8, 0xe8e8e8].map((h) => new THREE.MeshStandardMaterial({ color: h, roughness: 0.5, metalness: 0.3 }));
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.9 });
  v.trucks.forEach(([x, z, rot], i) => {
    const t = new THREE.Group(), y = baseHeight(x, z);
    const b = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.7, 5.6), mats[i % mats.length]); b.position.y = 1.5; t.add(b);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.9, 2.2), mats[i % mats.length]); cab.position.set(0, 2.75, 1.5); t.add(cab);
    for (const [wx, wz] of [[-1.1, 1.8], [1.1, 1.8], [-1.1, -1.8], [1.1, -1.8]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.4, 14), tireMat); w.rotation.z = Math.PI / 2; w.position.set(wx, 0.55, wz); t.add(w); }
    t.position.set(x, y, z); t.rotation.y = rot; t.traverse((o) => { if (o.isMesh) o.castShadow = true; }); group.add(t);
  });
  const ban = new THREE.Mesh(new THREE.PlaneGeometry(10, 1.6), new THREE.MeshStandardMaterial({ map: bannerTexture(`TORFÆRA · ${v.name.toUpperCase()}`, '#14171a', '#fff', '#c8102e'), side: THREE.DoubleSide }));
  const bx = -78, bz = -48; ban.position.set(bx, baseHeight(bx, bz) + 2.6, bz); ban.rotation.y = 0.8; group.add(ban);
  return group;
}

export function createWorld(renderer, quality) {
  const scene = new THREE.Scene();
  scene.background = FOG_COLOR.clone();
  scene.fog = new THREE.Fog(FOG_COLOR, 160, 2600);

  const sky = new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 16), skyMaterial());
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  scene.add(sky);

  const hemi = new THREE.HemisphereLight(0xbfcbd8, 0x3a3530, 1.05);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe2bd, 2.6);
  sun.castShadow = quality.shadows;
  sun.shadow.mapSize.set(quality.shadowRes, quality.shadowRes);
  const sc = sun.shadow.camera;
  sc.left = -45; sc.right = 45; sc.top = 45; sc.bottom = -45; sc.near = 10; sc.far = 400;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);

  const detail = detailTexture();
  detail.anisotropy = renderer.capabilities.getMaxAnisotropy();
  scene.add(buildTerrain(560, quality.terrainSegs, 0, detail));
  const outer = buildTerrain(5000, 250, 278, detail);
  outer.receiveShadow = false;
  scene.add(outer);

  const water = waterMesh();
  scene.add(water.mesh);
  scene.add(rockMeshes());
  scene.add(vegetation(quality.vegetation));

  const flags = [];
  const venue = getVenue();
  scene.add(venue ? venueProps(venue, flags) : props(flags));

  let t = 0;
  function update(dt, focus) {
    t += dt;
    sky.material.uniforms.time.value = t;
    sky.position.copy(focus);
    water.normalTex.offset.set(t * 0.01, t * 0.006);
    sun.position.set(focus.x + SUN_DIR.x * 150, focus.y + SUN_DIR.y * 150, focus.z + SUN_DIR.z * 150);
    sun.target.position.copy(focus);
    for (let i = 0; i < flags.length; i++) {
      const f = flags[i];
      if (f.position.distanceToSquared(focus) < 160 * 160) f.userData.wave(t + i * 0.37, 1);
    }
  }
  return { scene, sun, update, flags, makeFlag };
}
