import * as THREE from 'three';
import { ready as translationReady } from './i18n.js';
import { createWorld } from './scene.js';
import { buildCar, WHEEL_RADIUS } from './carModel.js';
import { Vehicle, COG_DROP } from './vehicle.js';
import { Particles, TireTracks } from './effects.js';
import { GameAudio } from './audio.js';
import { Race, fmt } from './race.js';
import { Rain } from './weather.js';
import { TRACKS, SURF, SURF_PROPS, WATER, baseHeight, groundHeight, surfaceAt, PIT_AREA, setVenue, getVenue, clearRuts, rutDepth } from './world.js';
import { VENUES, VENUE_TRACKS } from './venues/index.js';
import { loadSave, writeSave, resetSave, vehicleParams, CARS, CAREER, CHAMPIONSHIP, POINTS, RIVALS, REWARD, medalFor, stageOf, CHALLENGES } from './progress.js';
import { CAR_DEFS, TIRES, SIZES, buildParams, engineOf } from './builds.js';
import { customTread } from './tires.js';
import { createGarageScene } from './garageScene.js';
import { createGarage } from './garage.js';
import { newDamage } from './vehicle.js';
import { clamp, lerp } from './noise.js';
await translationReady; // translations must be loaded before textures and screens are built

const $ = (id) => document.getElementById(id);
const tick = () => new Promise((r) => setTimeout(r, 16));
const setLoad = (p, text) => { $('loadbar').style.width = `${p}%`; if (text) $('loadtext').textContent = text; };

let save = loadSave();
const QUALITY = {
  low: { terrainSegs: 280, shadows: false, shadowRes: 1024, vegetation: 0.35, pixelRatio: 1, particles: 1000 },
  medium: { terrainSegs: 360, shadows: true, shadowRes: 1024, vegetation: 0.7, pixelRatio: 1.5, particles: 1800 },
  high: { terrainSegs: 430, shadows: true, shadowRes: 2048, vegetation: 1, pixelRatio: 2, particles: 2600 },
};
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
if (!loadSave.__init && isTouch && !localStorage.getItem('torfaera-iceland-save-v1')) save.settings.quality = 'medium';
const Q = QUALITY[save.settings.quality] || QUALITY.high;

// ---------------------------------------------------------------- setup
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, Q.pixelRatio));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = Q.shadows;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
$('game').appendChild(renderer.domElement);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 6000);
const audio = new GameAudio();
audio.setVolume(save.settings.volume);

let world, car, vehicle, particles, tracks, rain, gscene, garage;
let race = null, session = null, mode = 'menu', paused = false;

async function init() {
  setLoad(10, 'Mótar landslagið… (shaping the land)');
  await tick();
  world = createWorld(renderer, Q);
  setLoad(65, 'Smíðar torfærubílinn… (building your 4x4)');
  await tick();
  car = buildCar(COG_DROP, save.car, carOpts(save.car, save.builds[save.car]));
  world.scene.add(car.root);
  vehicle = new Vehicle();
  vehicle.setParams(vehicleParams(save));
  setAudioProfile(save.car, save.builds[save.car]);
  gscene = createGarageScene(renderer);
  garage = createGarage(garageCtx(), gscene);
  particles = new Particles(world.scene, Q.particles);
  tracks = new TireTracks(world.scene);
  rain = new Rain(world.scene, world);
  parkInPit();
  setLoad(85, 'Undirbýr keppnina… (preparing the event)');
  await tick();
  buildMinimapBase();
  prepareCarImage();
  renderer.compile(world.scene, camera);
  setLoad(100);
  $('loading').classList.remove('show');
  showScreen('menu');
  requestAnimationFrame(frame);
}

// ---- real-track venues: swap the whole terrain/scene in and out ----
function loadVenue(id) {
  const v = id ? VENUES[id] : null;
  if ((getVenue() || null) === v) return;
  car.root.parent && car.root.parent.remove(car.root);
  world.scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  setVenue(v);
  world = createWorld(renderer, Q);
  world.scene.add(car.root);
  particles = new Particles(world.scene, Q.particles);
  tracks = new TireTracks(world.scene);
  rain = new Rain(world.scene, world);
  buildMinimapBase();
}
const trackById = (id) => TRACKS[id] || VENUE_TRACKS[id];

// the car being driven right now (a garage test drive can use a car that isn't the race car)
const activeCarId = () => session?.carId || save.car;
// damage is kept per car between runs until it's repaired in the garage
function savedDamage(id = activeCarId()) { return save.damage?.[id]; }
function storeDamage() {
  if (!vehicle) return;
  save.damage = save.damage || {};
  save.damage[activeCarId()] = JSON.parse(JSON.stringify(vehicle.dmg));
  writeSave(save);
}

// how a build looks: paint/decals/flags, tyre tread, wheel style and size, engine parts
function carOpts(id, b) {
  const ct = b.cfg.tire === 'custom' ? customTread(b.cfg.customTire) : null; // custom tyres draw their own paddle/lug geometry
  return { look: b.look, engine: CAR_DEFS[id].engine, tread: ct ? ct.tread : (TIRES[b.cfg.tire] || TIRES.mud).tread, treadSpec: ct, wheel: b.cfg.wheel, wheelR: buildParams(id, b).wheelR, tireWidth: buildParams(id, b).tire.width, parts: b.parts };
}
function rebuildCar(id, b) {
  const parent = car.root.parent;
  parent && parent.remove(car.root);
  car.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  car = buildCar(COG_DROP, id, carOpts(id, b));
  (mode === 'garage' ? gscene.scene : world.scene).add(car.root);
  return car;
}
function setAudioProfile(id, b) { audio.setProfile(CAR_DEFS[id].engine, (b || save.builds[id]).parts.exhaust); }

// ---- garage screen ----
function garageCtx() {
  return {
    save: () => save, writeSave: () => writeSave(save), feed, chime: () => audio.chime(),
    rebuildCar, setActiveCar: (id) => { save.car = id; writeSave(save); showCarImage(); },
    setAudioProfile: (engineId, exhaust) => audio.setProfile(engineId, exhaust),
    audioInit: () => audio.init(), starter: (cb) => audio.starter(cb), audioUpdate: (s) => audio.update(s),
    renderWorkshop, testDrive: (id, build) => { exitGarageScene(); startSession({ type: 'test', carId: id, build }); },
    leave: () => { exitGarageScene(); quitToMenu(); },
  };
}
// what the tyres sound like: the surface most wheels are on, how fast they slip, and the wheel speed
function tyreSound(v) {
  const count = {}; let slipSpeed = 0, n = 0, wheelSpeed = 0;
  for (const w of v.wheels) if (w.contact) { count[w.surf] = (count[w.surf] || 0) + 1; slipSpeed += Math.abs(w.slipVel || 0); wheelSpeed += Math.abs(w.spinVel * v.p.wheelR); n++; }
  let surf = -1, best = 0;
  for (const k in count) if (count[k] > best) { best = count[k]; surf = +k; }
  return { surf, slipSpeed: n ? slipSpeed / n : 0, wheelSpeed: n ? wheelSpeed / n : 0, paddle: /paddle/.test(v.p.tire?.id || '') };
}
let garageKeepEdit = false;
function enterGarage() {
  audio.init();
  showScreen('garage');
  mode = 'garage';
  car.root.parent && car.root.parent.remove(car.root);
  gscene.scene.add(car.root);
  gscene.resize();
  garage.open(garageKeepEdit && garage.carId ? garage.carId : save.car, garageKeepEdit);
  garageKeepEdit = false;
}
function exitGarageScene() {
  garage.close();
  car.root.parent && car.root.parent.remove(car.root);
  world.scene.add(car.root);
  mode = 'menu';
}
window.addEventListener('beforeunload', () => { if (mode !== 'menu') storeDamage(); });

function parkInPit() {
  vehicle.setDamage(savedDamage());
  vehicle.reset(PIT_AREA.x + 6, PIT_AREA.z - 4, 0.6, 0.3);
  for (let i = 0; i < 240; i++) vehicle.step(1 / 120, NO_INPUT);
}

// the uploaded reference picture: strip its white background for the menus
const carImages = {};
function prepareCarImage() {
  for (const [id, info] of Object.entries(CARS)) loadCarImage(id, info.img, id === 'austurbygg');
}
function showCarImage() {
  const url = carImages[save.car];
  // pictures with a dark backdrop (Túttan Racing) get their edges faded into the menu instead
  for (const el of [$('menuCar')]) { el.style.display = url ? '' : 'none'; if (url) el.src = url; el.classList.toggle('soft-edge', save.car !== 'austurbygg'); }
}
function loadCarImage(id, src, stripWhite) {
  const img = new Image();
  img.onerror = () => { carImages[id] = null; showCarImage(); };
  img.onload = () => {
    if (!stripWhite) { carImages[id] = src; showCarImage(); return; }
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height);
    const W = c.width, H = c.height, px = d.data;
    const seen = new Uint8Array(W * H);
    const stack = [];
    for (let x = 0; x < W; x++) { stack.push(x, (H - 1) * W + x); }
    for (let y = 0; y < H; y++) { stack.push(y * W, y * W + W - 1); }
    const white = (i) => px[i * 4] > 232 && px[i * 4 + 1] > 232 && px[i * 4 + 2] > 232;
    while (stack.length) {
      const i = stack.pop();
      if (seen[i] || !white(i)) continue;
      seen[i] = 1; px[i * 4 + 3] = 0;
      const x = i % W;
      if (x > 0) stack.push(i - 1); if (x < W - 1) stack.push(i + 1);
      if (i >= W) stack.push(i - W); if (i < W * (H - 1)) stack.push(i + W);
    }
    g.putImageData(d, 0, 0);
    carImages[id] = c.toDataURL('image/png');
    showCarImage();
  };
  img.src = src;
}

function selectCar(id, build) {
  if (!CARS[id]) return;
  rebuildCar(id, build || save.builds[id]);
  vehicle.setParams(build ? buildParams(id, build) : vehicleParams(save, null, id));
  vehicle.setDamage(savedDamage(id));
  setAudioProfile(id, build);
  showCarImage();
}

// ---------------------------------------------------------------- input
const NO_INPUT = { throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false };
const keys = new Set();
const touch = { left: false, right: false, gas: false, brake: false, hand: false, boost: false };
window.addEventListener('keydown', (e) => {
  if (e.repeat) { if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault(); return; }
  keys.add(e.code);
  audio.init();
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) && e.target.tagName !== 'INPUT') e.preventDefault();
  if (mode === 'garage') { if (e.target.tagName !== 'INPUT') garage.key(e.code, true); return; }
  if (mode === 'menu') return;
  if (e.code === 'Escape' || e.code === 'KeyP') togglePause();
  if (paused) return;
  if (e.code === 'KeyR') resetVehicle();
  if (e.code === 'KeyC') cycleCamera();
  if (e.code === 'KeyV') toggleWipers();
  if (e.code === 'KeyL') toggleLowRange();
});
window.addEventListener('keyup', (e) => { keys.delete(e.code); if (mode === 'garage') garage.key(e.code, false); });
window.addEventListener('blur', () => { keys.clear(); if (mode !== 'menu' && mode !== 'garage' && !paused && mode !== 'results') togglePause(); });
function toggleLowRange() {
  if (mode === 'menu' || mode === 'garage' || paused) return;
  const msg = !vehicle.p.lowRangeOwned ? 'No low-range transfer case (buy it in the Garage)' : (vehicle.lowRange = !vehicle.lowRange) ? '4L · low range engaged' : '4H · high range';
  if (race) race.msg(msg); else feed(msg);
}

function readInput() {
  const k = (c) => keys.has(c);
  let throttle = k('KeyW') || k('ArrowUp') || touch.gas ? 1 : 0;
  let brake = k('KeyS') || k('ArrowDown') || touch.brake ? 1 : 0;
  let steer = (k('KeyA') || k('ArrowLeft') || touch.left ? 1 : 0) - (k('KeyD') || k('ArrowRight') || touch.right ? 1 : 0);
  let handbrake = k('Space') || touch.hand;
  let boost = k('ShiftLeft') || k('ShiftRight') || touch.boost;
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const gp of pads) {
    if (!gp) continue;
    const ax = gp.axes[0] || 0;
    if (Math.abs(ax) > 0.12) steer = -ax;
    if (gp.buttons[7]?.value > 0.05) throttle = gp.buttons[7].value;
    if (gp.buttons[6]?.value > 0.05) brake = gp.buttons[6].value;
    if (gp.buttons[0]?.pressed) handbrake = true;
    if (gp.buttons[1]?.pressed) boost = true;
    const y = gp.buttons[3]?.pressed, x = gp.buttons[2]?.pressed, st = gp.buttons[9]?.pressed;
    if (y && !readInput.y) resetVehicle();
    if (x && !readInput.x) cycleCamera();
    if (st && !readInput.st && mode !== 'menu') togglePause();
    readInput.y = y; readInput.x = x; readInput.st = st;
  }
  return { throttle, brake, steer, handbrake, boost };
}

function bindTouch(id, key, onPress) {
  const el = $(id);
  const on = (e) => { e.preventDefault(); audio.init(); if (key) touch[key] = true; el.classList.add('on'); onPress && onPress(); };
  const off = (e) => { e.preventDefault(); if (key) touch[key] = false; el.classList.remove('on'); };
  el.addEventListener('pointerdown', on);
  el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off); el.addEventListener('pointerleave', off);
}
bindTouch('tLeft', 'left'); bindTouch('tRight', 'right'); bindTouch('tGas', 'gas'); bindTouch('tBrake', 'brake');
bindTouch('tHand', 'hand'); bindTouch('tBoost', 'boost'); bindTouch('tReset', null, () => resetVehicle()); bindTouch('tCam', null, () => cycleCamera());
$('pausebtn').addEventListener('click', () => togglePause());

// camera orbit by dragging
const orbit = { yaw: 0, pitch: 0, dragging: false, lastX: 0, lastY: 0, idle: 0 };
renderer.domElement.addEventListener('pointerdown', (e) => { audio.init(); orbit.dragging = true; orbit.lastX = e.clientX; orbit.lastY = e.clientY; renderer.domElement.setPointerCapture(e.pointerId); });
renderer.domElement.addEventListener('pointermove', (e) => {
  if (!orbit.dragging) return;
  const s = save.settings.camSens;
  orbit.yaw -= (e.clientX - orbit.lastX) * 0.006 * s;
  orbit.pitch = clamp(orbit.pitch + (e.clientY - orbit.lastY) * 0.004 * s, -0.25, 1.0);
  orbit.lastX = e.clientX; orbit.lastY = e.clientY; orbit.idle = 0;
});
const endDrag = () => { orbit.dragging = false; };
renderer.domElement.addEventListener('pointerup', endDrag);
renderer.domElement.addEventListener('pointercancel', endDrag);
renderer.domElement.addEventListener('wheel', (e) => { camZoom = clamp(camZoom + e.deltaY * 0.001, 0.6, 1.8); }, { passive: true });

// ---------------------------------------------------------------- screens / UI
const SCREENS = ['menu', 'play', 'career', 'champ', 'garage', 'settings', 'hud', 'pause', 'results', 'venues'];
function showScreen(name) {
  for (const s of SCREENS) $(s).classList.toggle('show', s === name || (name === 'pause' && s === 'hud'));
  const driving = name === 'hud' || name === 'pause';
  const touchMode = save.settings.touch === 'on' || (save.settings.touch === 'auto' && isTouch);
  $('touch').classList.toggle('show', name === 'hud' && touchMode);
  $('pausebtn').style.display = name === 'hud' && touchMode ? 'block' : 'none';
  if (!driving && name !== 'results') { mode = 'menu'; menuView = name; }
  const m = `${save.money.toLocaleString('is-IS')} kr.`;
  $('menuMoney').textContent = `${m}  ·  ${CARS[save.car]?.name || ''} · ${engineOf(save.car).name}`; $('careerMoney').textContent = m; $('garageMoney').textContent = m;
  if (name === 'play') renderPlay();
  if (name === 'career') { renderCareer(); renderChallenges(); }
  if (name === 'champ') renderChamp();
  if (name === 'settings') renderSettings();
  if (name === 'venues') renderVenues();
}
let menuView = 'menu';
document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => {
  audio.init();
  const go = b.dataset.go;
  if (go === 'free') startSession({ type: 'free' });
  else if (go === 'garage') enterGarage();
  else showScreen(go);
}));

function careerUnlocked(ev) { return !ev.req || !!save.career[ev.req] && save.career[ev.req] !== 'finish'; }
function trackUnlocked(id) { const ev = CAREER.find((e) => e.track === id); return !ev || careerUnlocked(ev); }
const KIND = { time: 'Time Trial', hill: 'Hill Climb', obstacle: 'Obstacle Challenge' };
const medalHtml = (m) => (m ? `<i class="medal ${m}"></i>` : '');

function trackCard(t, extra, disabled, label) {
  const best = save.best[t.id];
  return `<button class="card" ${disabled ? 'disabled' : ''} data-track="${t.id}">
    <div class="chip" style="display:inline-block;margin-bottom:8px">${label || KIND[t.kind]}</div>
    <h3>${t.name}</h3><p>${t.sub}</p>
    <div class="meta">${disabled ? '🔒 Unlock in Career' : `<span>${Math.round(t.length)} m</span><span>Best ${fmt(best)}</span>${medalHtml(best != null ? medalFor(t, best) : null)}`}${extra || ''}</div>
  </button>`;
}

function renderPlay() {
  $('playGrid').innerHTML = CHAMPIONSHIP.map((id, i) => trackCard(TRACKS[id], '', !trackUnlocked(id), `Stage ${i + 1} · ${KIND[TRACKS[id].kind]}`)).join('');
  $('playGrid').querySelectorAll('[data-track]').forEach((b) => b.addEventListener('click', () => startSession({ type: 'quick', trackId: b.dataset.track })));
}

function renderCareer() {
  $('careerGrid').innerHTML = CAREER.map((ev, i) => {
    const t = TRACKS[ev.track], unlocked = careerUnlocked(ev), res = save.career[ev.id];
    const [g, s, b] = t.medals;
    return `<button class="card" ${unlocked ? '' : 'disabled'} data-ev="${ev.id}">
      <div class="chip" style="display:inline-block;margin-bottom:8px">${KIND[t.kind]}</div>
      <h3>Stage ${ev.stage} — ${t.name}</h3><p>${t.sub}</p>
      <div class="meta">${unlocked ? `<span>${medalHtml('gold')} ${fmt(g)}</span><span>${medalHtml('silver')} ${fmt(s)}</span><span>${medalHtml('bronze')} ${fmt(b)}</span>` : '🔒 Win a medal in the previous round'}</div>
      ${res ? `<div class="meta">Your result: ${medalHtml(res)} ${res.toUpperCase()}</div>` : ''}
    </button>`;
  }).join('');
  $('careerGrid').querySelectorAll('[data-ev]').forEach((b) => b.addEventListener('click', () => {
    const ev = CAREER.find((e) => e.id === b.dataset.ev);
    startSession({ type: 'career', trackId: ev.track, eventId: ev.id });
  }));
}

function champStandings(ch) {
  const scores = ch.scores || {};
  return Object.entries(ch.points).map(([name, pts]) => ({ name, pts, score: scores[name] || 0, me: name === 'YOU' }))
    .sort((a, b) => b.pts - a.pts || b.score - a.score);
}
function renderChamp() {
  const ch = save.champ;
  const body = $('champBody');
  const stageRow = (id, i) => {
    const t = TRACKS[id], res = ch?.results?.[i];
    const state = !ch ? '' : i < ch.round ? 'done' : i === ch.round ? 'next' : 'locked';
    return `<tr class="${state === 'next' ? 'me' : ''}"><td>${i + 1}</td><td>${t.name}<div style="color:var(--muted);font-size:14px">${KIND[t.kind]} · ${t.sub.split('·')[1] || ''}</div></td>
      <td>${state === 'done' ? `${medalHtml(res?.medal)} P${res?.pos ?? '-'} · score ${res?.score ?? 0}` : state === 'next' ? '▶ Next' : state === 'locked' ? '🔒' : ''}</td></tr>`;
  };
  const stages = `<table><tr><th>Stage</th><th>Track</th><th>${ch ? 'Your result' : ''}</th></tr>${CHAMPIONSHIP.map(stageRow).join('')}</table>`;
  if (!ch) {
    body.innerHTML = `<p style="margin-top:0;font-size:18px;color:var(--muted)">Eight stages against Iceland's best torfæru drivers, from the beginner course to the grand final. Each stage is scored on completion, time and penalties (1000 for finishing + up to 1000 for pace; a DNF scores by gates cleared). Championship points by stage position: ${POINTS.join(', ')}. Stages unlock one after another.</p>
      ${stages}
      <div class="row" style="margin-top:18px"><button class="big-btn" id="champStart">Start championship</button></div>`;
    $('champStart').onclick = () => {
      const zero = Object.fromEntries([['YOU', 0], ...RIVALS.map((r) => [r, 0])]);
      save.champ = { round: 0, points: { ...zero }, scores: { ...zero }, results: [] };
      writeSave(save); renderChamp();
    };
    return;
  }
  const done = ch.round >= CHAMPIONSHIP.length;
  const rows = champStandings(ch).map((r, i) => `<tr class="${r.me ? 'me' : ''}"><td>${i + 1}</td><td>${r.me ? `Þú · ${CARS[save.car]?.name || 'You'}` : r.name}</td><td>${r.pts}</td><td>${r.score}</td></tr>`).join('');
  body.innerHTML = `<div class="garage-wrap">
      <div><h3 style="font-size:20px;margin-bottom:8px">Stages</h3>${stages}</div>
      <div><h3 style="font-size:20px;margin-bottom:8px">Championship leaderboard</h3>
        <table><tr><th>#</th><th>Driver</th><th>Points</th><th>Total score</th></tr>${rows}</table></div>
    </div>
    <div class="row" style="margin-top:18px">
      ${done ? `<div class="rug" style="font-size:24px;color:var(--gold)">Championship complete!</div>` : `<button class="big-btn" id="champGo">Stage ${ch.round + 1}: ${TRACKS[CHAMPIONSHIP[ch.round]].name} ›</button>`}
      <button class="big-btn alt" id="champReset">${done ? 'New championship' : 'Abandon'}</button>
    </div>`;
  if (!done) $('champGo').onclick = () => startSession({ type: 'champ', trackId: CHAMPIONSHIP[ch.round] });
  $('champReset').onclick = () => { if (done || confirm('Abandon this championship?')) { save.champ = null; writeSave(save); renderChamp(); } };
}

// ---- workshop: repair costs scale with how broken each part is ----
const REPAIR = {
  engine: (d) => Math.round(d.engine * 3000),
  susp: (d) => Math.round(d.susp.reduce((a, b) => a + b, 0) * 900),
  tire: (d) => Math.round(d.tire.reduce((a, b) => a + b, 0) * 500 + (d.wear || [0]).reduce((a, b) => a + b, 0) * 700), // repairs + fresh rubber
  body: (d) => Math.round(d.body * 1500 + Object.values(d.zones).reduce((a, b) => a + b, 0) * 300 + Math.min(260, d.scratches) * 2),
};
function renderWorkshop(container, carId, onDone) {
  save.damage = save.damage || {};
  const d = (save.damage[carId] = save.damage[carId] || newDamage());
  const pct = (x) => `${Math.round(x * 100)}%`;
  const corners = (a) => a.map((x, i) => `${['FL', 'FR', 'RL', 'RR'][i]} ${pct(x)}`).join(' · ');
  const rows = [
    ['engine', 'Engine', `${pct(d.engine)} damaged · power −${Math.round(d.engine * 55)}%`],
    ['susp', 'Suspension', corners(d.susp)],
    ['tire', 'Tyres', `damage ${corners(d.tire)} · tread worn ${corners(d.wear || [0, 0, 0, 0])}`],
    ['body', 'Bodywork', `${pct(d.body)} · dents & ${Math.min(260, Math.floor(d.scratches))} scratches`],
  ];
  const total = Object.keys(REPAIR).reduce((a, k) => a + REPAIR[k](d), 0);
  const broke = total > save.money;
  container.innerHTML = `<h4>DAMAGE &amp; REPAIRS</h4>` + rows.map(([k, name, info]) => {
    const cost = REPAIR[k](d);
    return `<div class="upg"><div><b>${name}</b> <span>${info}</span></div>
      <button class="buy" data-fix="${k}" ${!cost || cost > save.money ? 'disabled' : ''}>${cost ? `Repair ${cost.toLocaleString('is-IS')} kr.` : 'OK'}</button><div></div></div>`;
  }).join('') + `<div class="row" style="margin-top:6px">
      <button class="big-btn" data-fixall style="font-size:16px;padding:8px 12px" ${!total || broke ? 'disabled' : ''}>Repair all · ${total.toLocaleString('is-IS')} kr.</button>
      <button class="big-btn alt" data-wash style="font-size:16px;padding:8px 12px" ${d.dirt < 0.02 ? 'disabled' : ''}>Wash (free) · ${pct(d.dirt)} dirty</button>
      ${broke && total ? '<button class="big-btn alt" data-patch style="font-size:16px;padding:8px 12px">Free field patch (halves engine, suspension and tyre damage)</button>' : ''}
    </div>`;
  const done = () => { writeSave(save); if (carId === activeCarId()) vehicle.setDamage(d); audio.chime(); onDone && onDone(); };
  container.querySelectorAll('[data-fix]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.fix, cost = REPAIR[k](d);
    if (cost > save.money) return;
    save.money -= cost;
    if (k === 'engine') d.engine = 0;
    if (k === 'susp') d.susp = [0, 0, 0, 0];
    if (k === 'tire') { d.tire = [0, 0, 0, 0]; d.wear = [0, 0, 0, 0]; }
    if (k === 'body') { d.body = 0; d.scratches = 0; for (const z in d.zones) d.zones[z] = 0; }
    done();
  }));
  const q = (s) => container.querySelector(s);
  if (q('[data-fixall]')) q('[data-fixall]').onclick = () => { if (total > save.money) return; save.money -= total; const dirt = d.dirt; Object.assign(d, newDamage(), { dirt }); done(); };
  q('[data-wash]').onclick = () => { d.dirt = 0; done(); };
  if (q('[data-patch]')) q('[data-patch]').onclick = () => { d.engine *= 0.5; d.susp = d.susp.map((x) => x * 0.5); d.tire = d.tire.map((x) => x * 0.5); done(); };
}

function renderSettings() {
  const s = save.settings;
  $('setQuality').value = s.quality; $('setVolume').value = s.volume; $('setSens').value = s.camSens; $('setUnits').value = s.units; $('setTouch').value = s.touch;
  $('setQuality').onchange = (e) => { s.quality = e.target.value; writeSave(save); if (confirm('Reload now to apply graphics quality?')) location.reload(); };
  $('setVolume').oninput = (e) => { s.volume = +e.target.value; audio.setVolume(s.volume); writeSave(save); };
  $('setSens').oninput = (e) => { s.camSens = +e.target.value; writeSave(save); };
  $('setUnits').onchange = (e) => { s.units = e.target.value; writeSave(save); };
  $('setTouch').onchange = (e) => { s.touch = e.target.value; writeSave(save); };
  $('setShake').value = s.shake; $('setWeather').value = s.weather;
  $('setShake').oninput = (e) => { s.shake = +e.target.value; writeSave(save); };
  $('setWeather').onchange = (e) => { s.weather = e.target.value; writeSave(save); };
  $('resetProgress').onclick = () => { if (confirm('Erase all money, upgrades and career progress?')) { save = resetSave(); selectCar(save.car); parkInPit(); showScreen('settings'); } };
}

// ---------------------------------------------------------------- challenges (bonus money)
function claimChallenge(id) {
  if (save.challenges[id]) return;
  const c = CHALLENGES.find((x) => x.id === id);
  if (!c) return;
  save.challenges[id] = true;
  save.money += c.reward;
  writeSave(save);
  const txt = `Challenge: ${c.name} · +${c.reward.toLocaleString('is-IS')} kr.`;
  if (race) race.msg(txt, 'good'); else feed(txt, 'good');
  audio.chime();
}
let skimRun = 0;
function checkDriveChallenges(dt) {
  if (vehicle.airTime > 2.5) claimChallenge('air');
  skimRun = vehicle.skimming && vehicle.wheels.some((w) => w.contact && w.surf === SURF.WATER) ? skimRun + Math.hypot(vehicle.vel.x, vehicle.vel.z) * dt : 0;
  if (skimRun > 120) claimChallenge('skim');
}
function renderChallenges() {
  $('challenges').innerHTML = CHALLENGES.map((c) => `<div class="card" style="${save.challenges[c.id] ? 'border-bottom-color:var(--gold)' : ''}"><h3 style="font-size:19px">${save.challenges[c.id] ? '✓ ' : ''}${c.name}</h3><p>${c.desc}</p><div class="meta"><span class="money" style="font-size:16px">+${c.reward.toLocaleString('is-IS')} kr.</span>${save.challenges[c.id] ? '<span>Completed</span>' : ''}</div></div>`).join('');
}

// ---------------------------------------------------------------- sessions
function startSession(s) {
  audio.init();
  session = s;
  paused = false;
  if (race) { race.dispose(); race = null; }
  // load the right terrain: a real-track venue or the arena
  const venueId = s.venue || trackById(s.trackId)?.venue || null;
  loadVenue(venueId);
  tracks.clear(); clearRuts(); // every run starts on freshly groomed ground
  particles.count = 0;
  // the car for this run: the race car, or the garage build being test-driven
  const carId = s.carId || save.car;
  s.carId = carId;
  selectCar(carId, s.build);
  vehicle.lowRange = false; vehicle.engTemp = 88; vehicle.brakeTemp = 60;
  car.cockpit.clearGlass();
  s.startDamage = vehicle.damage;
  // weather: "auto" gives Icelandic drizzle about a third of the time
  const wx = save.settings.weather || 'auto';
  const wet = wx === 'rain' || (wx === 'auto' && Math.random() < 0.35);
  rain.set(wet); rain.intensity = wet ? 1 : 0;
  if (s.type === 'free' || s.type === 'test') {
    mode = 'free';
    const v = getVenue();
    if (v) vehicle.reset(v.spawn.x, v.spawn.z, v.spawn.heading, 0.4);
    else vehicle.reset(PIT_AREA.x, PIT_AREA.z + 12, 0, 0.4);
    $('hudTrack').textContent = s.type === 'test' ? `Test drive · ${CAR_DEFS[carId].name}` : v ? `Free practice · ${v.name}` : 'Free roam · Frjáls akstur';
    $('hudTime').textContent = s.type === 'test' ? engineOf(carId).short : v ? v.place : 'Iceland';
  } else {
    mode = 'race';
    const t = trackById(s.trackId);
    const pace = s.type === 'career' && s.eventId === 'c1' ? 1.1 : 1;
    race = new Race(world.scene, t, { rivalPace: pace });
    vehicle.reset(t.start[0], t.start[1], t.startHeading, 0.4);
    $('hudTrack').textContent = t.kind === 'points' ? `${t.name} · points (max 350)` : `${KIND[t.kind]} · ${t.name}`;
  }
  for (let i = 0; i < 60; i++) vehicle.step(1 / 120, NO_INPUT);
  camState.init = false;
  showScreen('hud');
  $('pMenu').textContent = s.type === 'test' ? 'Back to garage' : 'Quit to menu';
}

function resetVehicle() {
  if (mode === 'menu' || paused) return;
  if (race && race.state === 'running') {
    const g = race.lastGatePos;
    race.addResetPenalty();
    vehicle.reset(g.x, g.z, g.heading);
  } else if (race) {
    vehicle.reset(race.track.start[0], race.track.start[1], race.track.startHeading);
  } else {
    const f = vehicle.forward;
    vehicle.reset(vehicle.pos.x, vehicle.pos.z, Math.atan2(f.x, f.z));
  }
  for (let i = 0; i < 4; i++) tracks.break(i);
  camState.init = false;
}

function togglePause() {
  if (mode === 'menu' || mode === 'results') return;
  paused = !paused;
  showScreen(paused ? 'pause' : 'hud');
}
$('pResume').onclick = () => togglePause();
$('pRestart').onclick = () => { paused = false; storeDamage(); startSession(session); }; // damage stays: no free repairs by restarting
$('pReset').onclick = () => { paused = false; showScreen('hud'); resetVehicle(); };
$('pMenu').onclick = () => quitToMenu();

function quitToMenu() {
  if (mode !== 'menu') storeDamage();
  const wasTest = session?.type === 'test';
  paused = false;
  if (race) { race.dispose(); race = null; }
  session = null;
  tracks.clear();
  rain.set(false);
  loadVenue(null);
  selectCar(save.car); // back to the saved race build
  parkInPit();
  if (wasTest) { garageKeepEdit = true; enterGarage(); return; }
  showScreen('menu');
}

function finishRace() {
  const t = race.track, r = race;
  mode = 'results';
  let money = 0, medal = r.medal, newBest = false;
  if (r.pointsMode) {
    money = medal ? REWARD[medal] || REWARD.finish : 150;
    if (save.best[t.id] == null || r.points > save.best[t.id]) { save.best[t.id] = r.points; newBest = true; }
  } else if (r.completed) {
    money = REWARD[medal] || REWARD.finish;
    if (save.best[t.id] == null || r.total < save.best[t.id]) { save.best[t.id] = +r.total.toFixed(2); newBest = true; }
  } else money = 150;
  const board = r.leaderboard(`Þú · ${CARS[activeCarId()]?.name || 'You'}`);
  const pos = board.findIndex((x) => x.player) + 1;
  let extra = '';
  if (session.type === 'career') {
    const order = { finish: 0, bronze: 1, silver: 2, gold: 3 };
    const prev = save.career[session.eventId];
    if (medal && (!prev || order[medal] > order[prev])) save.career[session.eventId] = medal;
    const idx = CAREER.findIndex((e) => e.id === session.eventId);
    const next = CAREER[idx + 1];
    if (medal && medal !== 'finish' && next) extra = `<div style="color:var(--green);font-size:20px;text-align:center;margin-bottom:10px">Unlocked: Stage ${next.stage} — ${TRACKS[next.track].name}</div>`;
    if (medal && medal !== 'finish' && !next) extra = `<div class="rug" style="color:var(--gold);font-size:24px;text-align:center;margin-bottom:10px">ÍSLANDSMEISTARI! Career complete</div>`;
  }
  if (session.type === 'champ') {
    const ch = save.champ;
    ch.scores = ch.scores || {}; ch.results = ch.results || [];
    board.forEach((row, i) => {
      const key = row.player ? 'YOU' : row.name;
      ch.points[key] = (ch.points[key] || 0) + (row.time == null ? 0 : POINTS[i] || 0);
      ch.scores[key] = (ch.scores[key] || 0) + row.score;
    });
    ch.results[ch.round] = { track: t.id, score: r.score, pos, medal };
    ch.round++;
    if (ch.round >= CHAMPIONSHIP.length) {
      const st = champStandings(ch);
      const place = st.findIndex((x) => x.me) + 1;
      const bonus = [8000, 5000, 3000][place - 1] || 0;
      money += bonus;
      extra = `<div class="rug" style="color:var(--gold);font-size:24px;text-align:center;margin-bottom:10px">Championship finished: P${place}${bonus ? ` · bonus ${bonus.toLocaleString('is-IS')} kr.` : ''}</div>`;
    }
  }
  save.money += money;
  storeDamage();
  if (r.completed && !r.pointsMode) {
    if (medal === 'gold') claimChallenge('gold');
    if (r.penalty === 0) claimChallenge('clean');
    if (t.id === 't2' && r.total < 4.5) claimChallenge('hill45');
    if (t.id === 't8') claimChallenge('crater');
    if (vehicle.damage - (session.startDamage || 0) < 0.02) claimChallenge('nodmg');
  }
  if (session.type === 'champ' && save.champ.round >= CHAMPIONSHIP.length && champStandings(save.champ)[0].me) claimChallenge('champ');

  const medalColors = { gold: '#f3c300', silver: '#c9ced3', bronze: '#c47a3a', finish: '#555' };
  const rows = board.map((row, i) => `<tr class="${row.player ? 'me' : ''}"><td>${i + 1}</td><td>${row.name}</td><td>${row.time == null ? `DNF · ${row.gatesPassed}/${r.gates.length} gates` : fmt(row.time)}</td><td>${row.score}</td>${session.type === 'champ' ? `<td>+${row.time == null ? 0 : POINTS[i] || 0}</td>` : ''}</tr>`).join('');
  const par = Math.round(t.medals[2] * 1.35);
  if (r.pointsMode) return showPointsResults(r, board, pos, money, newBest, medal);
  const isLastChamp = session.type === 'champ' && save.champ.round >= CHAMPIONSHIP.length;
  $('resBody').innerHTML = `
    <div class="res-head">
      ${medal ? `<div class="bigmedal" style="background:${medalColors[medal]}"></div>` : ''}
      <h2 style="font-size:30px">${r.completed ? (medal === 'finish' ? 'FINISHED' : `${medal.toUpperCase()} MEDAL`) : 'TIME UP — DNF'}</h2>
      <div class="res-time">${r.completed ? fmt(r.total) : `${r.gatesPassed}/${r.gates.length}`}</div>
      <div class="rug" style="font-size:26px;color:var(--green);margin:-4px 0 8px">SCORE ${r.score}</div>
      <div class="res-sum"><span>${r.completed ? `Finish 1000 + pace ${r.score - 1000} (par ${fmt(par)})` : `DNF: ${r.gatesPassed} gates cleared`}</span><span>Drive ${fmt(r.time)}</span><span>Penalties +${r.penalty}s</span><span>Missed gates ${r.missed}</span><span>Markers hit ${r.poleHits}</span><span>Position P${pos}</span>${newBest ? '<span style="color:var(--gold)">New best!</span>' : ''}</div>
      <div class="money" style="margin-bottom:6px">+${money.toLocaleString('is-IS')} kr.</div>
      <div style="color:${vehicle.damage > 0.3 ? '#ff8a6a' : 'var(--muted)'};font-size:16px;margin-bottom:12px">Truck condition: ${Math.round(vehicle.damage * 100)}% damaged${vehicle.damage > 0.02 ? ` · repairs in the Garage: ${Object.keys(REPAIR).reduce((a, k) => a + REPAIR[k](vehicle.dmg), 0).toLocaleString('is-IS')} kr.` : ''}</div>
    </div>
    ${extra}
    <table><tr><th>#</th><th>Driver</th><th>Time</th><th>Score</th>${session.type === 'champ' ? '<th>Pts</th>' : ''}</tr>${rows}</table>
    <div class="row" style="margin-top:18px;justify-content:center">
      ${session.type === 'champ' ? (isLastChamp ? '' : `<button class="big-btn" id="rNext">Next stage ›</button>`) : `<button class="big-btn" id="rRetry">Retry</button>`}
      ${session.type === 'champ' ? '<button class="big-btn alt" id="rStand">Standings</button>' : ''}
      ${session.type === 'career' ? '<button class="big-btn alt" id="rCareer">Career</button>' : ''}
      <button class="big-btn alt" id="rGarage">Garage</button>
      <button class="big-btn alt" id="rMenu">Menu</button>
    </div>`;
  const on = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
  on('rRetry', () => startSession(session));
  on('rNext', () => startSession({ type: 'champ', trackId: CHAMPIONSHIP[save.champ.round] }));
  on('rCareer', () => { quitToMenu(); showScreen('career'); });
  on('rStand', () => { quitToMenu(); showScreen('champ'); });
  on('rGarage', () => { quitToMenu(); enterGarage(); });
  on('rMenu', () => quitToMenu());
  setTimeout(() => { if (mode === 'results') showScreen('results'); }, 1600);
}

function showPointsResults(r, board, pos, money, newBest, medal) {
  const t = r.track;
  const medalColors = { gold: '#f3c300', silver: '#c9ced3', bronze: '#c47a3a', finish: '#555' };
  const reached = r.next > 0 ? t.points[r.next - 1] : 0;
  const rows = board.map((row, i) => `<tr class="${row.player ? 'me' : ''}"><td>${i + 1}</td><td>${row.name}</td><td>${row.score} pts</td><td>${row.time == null ? '—' : fmt(row.time)}</td></tr>`).join('');
  $('resBody').innerHTML = `
    <div class="res-head">
      ${medal ? `<div class="bigmedal" style="background:${medalColors[medal]}"></div>` : ''}
      <h2 style="font-size:30px">${r.completed ? 'TOP REACHED' : r.time >= r.timeLimit ? 'TIME UP' : 'RUN OVER'}</h2>
      <div class="res-time">${r.points} pts</div>
      <div class="res-sum"><span>Distance ${reached} / 350</span><span>Markers −${r.poleHits * 20}</span><span>Reversing −${r.reverses * 40}</span><span>Stops −${r.stops * 10}</span>${r.resets ? `<span>Recoveries −${r.resets * 40}</span>` : ''}<span>Time ${fmt(r.time)}</span><span>Position P${pos}</span>${newBest ? '<span style="color:var(--gold)">New best!</span>' : ''}</div>
      <div class="money" style="margin-bottom:6px">+${money.toLocaleString('is-IS')} kr.</div>
      <div style="color:var(--muted);font-size:14px;margin-bottom:10px">Approximate recreation of ${t.name} — scoring follows the AKÍS Formula Offroad rules (distance points up to 350, marker −20, reversing −40, stopping −10).</div>
    </div>
    <table><tr><th>#</th><th>Driver</th><th>Points</th><th>Time</th></tr>${rows}</table>
    <div class="row" style="margin-top:18px;justify-content:center">
      <button class="big-btn" id="rRetry">Retry</button><button class="big-btn alt" id="rVenue">Real tracks</button><button class="big-btn alt" id="rMenu">Menu</button>
    </div>`;
  $('rRetry').onclick = () => startSession(session);
  $('rVenue').onclick = () => { quitToMenu(); showScreen('venues'); };
  $('rMenu').onclick = () => quitToMenu();
  setTimeout(() => { if (mode === 'results') showScreen('results'); }, 1600);
}

// ---- REAL TRACKS screen (only venues that are actually built are listed) ----
function renderVenues() {
  $('venueBody').innerHTML = Object.values(VENUES).map((v) => `
    <div class="card" style="cursor:default">
      <div class="chip" style="display:inline-block;margin-bottom:8px;border-color:var(--gold);color:var(--gold)">APPROXIMATE RECREATION</div>
      <h3 style="font-size:28px">${v.name} · ${v.place}</h3>
      <p>Terrain from the EU-DEM 25 m elevation model and ravines traced from satellite imagery of the real venue. Track lines, gates and markers are estimated from 2026 competition footage — not a verified layout. Research notes: <code>${v.research}</code></p>
      ${Object.values(v.tracks).map((t) => `<div class="upg" style="margin-top:10px"><div><b>${t.name}</b> <span>${t.sub}</span><br><span>Points track: 50 per gate up to 350 · ${t.timeLimit}s limit · best ${save.best[t.id] != null ? save.best[t.id] + ' pts' : '—'}</span></div><button class="buy" data-vtrack="${t.id}">Race ›</button><div></div></div>`).join('')}
      <div class="row" style="margin-top:10px"><button class="big-btn alt" data-vfree="${v.id}" style="font-size:18px;padding:8px 14px">Free practice at ${v.name}</button></div>
    </div>`).join('');
  $('venueBody').querySelectorAll('[data-vtrack]').forEach((b) => b.onclick = () => startSession({ type: 'venue', trackId: b.dataset.vtrack }));
  $('venueBody').querySelectorAll('[data-vfree]').forEach((b) => b.onclick = () => startSession({ type: 'free', venue: b.dataset.vfree }));
}

// ---------------------------------------------------------------- camera
const CAMS = ['cockpit', 'chase', 'hood', 'far', 'tv'];
const CAM_NAMES = { cockpit: 'Cockpit', chase: 'Chase', hood: 'Hood', far: 'Far chase', tv: 'TV' };
let camIndex = Math.max(0, CAMS.indexOf(save.settings.camera || 'chase')), camZoom = 1;
const camState = { init: false, pos: new THREE.Vector3(), look: new THREE.Vector3(), heading: 0, shake: 0, tvPos: new THREE.Vector3() };
function cycleCamera() {
  camIndex = (camIndex + 1) % CAMS.length;
  camState.init = false;
  save.settings.camera = CAMS[camIndex]; writeSave(save);
  const label = `Camera: ${CAM_NAMES[CAMS[camIndex]]}`;
  if (race) race.msg(label); else feed(label);
}
function toggleWipers() {
  const st = car.cockpit.state;
  st.wipersOn = !st.wipersOn;
  if (!st.wipersOn) car.cockpit.startWipe();
  const label = st.wipersOn ? 'Wipers: on' : 'Wipers: auto';
  if (race) race.msg(label); else feed(label);
}

// driver's head: a spring-damper that lags behind the chassis, plus terrain shake
const head = { off: new THREE.Vector3(), vel: new THREE.Vector3(), prevVel: new THREE.Vector3(), q: new THREE.Quaternion(), rough: 0, lastComp: [0, 0, 0, 0], init: false };
const _acc = new THREE.Vector3(), _qi = new THREE.Quaternion(), _qt = new THREE.Quaternion(), _yAxis = new THREE.Vector3(0, 1, 0), _xAxis = new THREE.Vector3(1, 0, 0), _zAxis = new THREE.Vector3(0, 0, 1);
function updateHead(dt) {
  const v = vehicle;
  let r = 0;
  for (let i = 0; i < 4; i++) { r += Math.abs(v.wheels[i].comp - head.lastComp[i]); head.lastComp[i] = v.wheels[i].comp; }
  head.rough = lerp(head.rough, r / Math.max(dt, 1e-3), 1 - Math.exp(-dt * 10));
  if (!head.init) { head.prevVel.copy(v.vel); head.off.set(0, 0, 0); head.vel.set(0, 0, 0); head.init = true; return; }
  _acc.copy(v.vel).sub(head.prevVel).multiplyScalar(1 / Math.max(dt, 1e-3));
  head.prevVel.copy(v.vel);
  _acc.applyQuaternion(_qi.copy(v.quat).invert());
  _acc.clampLength(0, 60);
  const steps = Math.ceil(dt / 0.008), h = dt / steps;
  for (let s = 0; s < steps; s++) {
    head.vel.addScaledVector(_acc, -0.28 * h).addScaledVector(head.off, -150 * h).addScaledVector(head.vel, -19 * h);
    head.off.addScaledVector(head.vel, h);
  }
  head.off.x = clamp(head.off.x, -0.06, 0.06); head.off.y = clamp(head.off.y, -0.05, 0.04); head.off.z = clamp(head.off.z, -0.07, 0.05);
}

const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
function updateCamera(dt) {
  const cam = mode === 'menu' ? 'menu' : CAMS[camIndex];
  const p = car.root.position;
  const fwd = vehicle.forward.clone();
  if (!orbit.dragging) { orbit.idle += dt; if (orbit.idle > 1.6) { orbit.yaw *= Math.exp(-dt * 2.5); orbit.pitch *= Math.exp(-dt * 2.5); } }
  camera.near = cam === 'cockpit' ? 0.03 : cam === 'hood' ? 0.05 : 0.1;
  car.setInterior(cam === 'cockpit');
  if (cam !== 'cockpit' && cam !== 'hood') head.init = false;
  let fov = 62;

  if (cam === 'menu') {
    const t = performance.now() / 1000;
    const garage = menuView === 'garage';
    const a = garage ? -2.1 + Math.sin(t * 0.25) * 0.5 : t * 0.08 + 0.6;
    const d = garage ? 7.2 : 9.5;
    const target = garage ? _v.set(p.x, p.y + 0.6, p.z) : _v.set(p.x, p.y + 0.9, p.z);
    camera.position.set(p.x + Math.sin(a) * d, p.y + (garage ? 1.6 : 2.6), p.z + Math.cos(a) * d);
    if (garage) { // keep car on the left side of the screen under the panel
      camera.position.x += 0; target.x += 0;
    }
    camera.lookAt(target);
    fov = garage ? 50 : 55;
  } else if (cam === 'cockpit' || cam === 'hood') {
    const inside = cam === 'cockpit';
    const k = save.settings.shake ?? 0.6;
    updateHead(dt);
    // eye point: driver's eye level inside the helmet (cockpit) or above the hood
    const local = inside ? _v.set(0.1, 1.39 + COG_DROP, -0.34).addScaledVector(head.off, k + 0.3) : _v.set(0, 1.25 + COG_DROP, 0.55).addScaledVector(head.off, 0.3);
    const shakeAmp = Math.min(0.012, head.rough * 0.0009) * k * (inside ? 1 : 0.6) + camState.shake * 0.03 * k;
    local.x += (Math.random() - 0.5) * shakeAmp; local.y += (Math.random() - 0.5) * shakeAmp;
    camera.position.copy(local).applyQuaternion(car.root.quaternion).add(p);
    // look forward from the seat; camera looks down -Z so turn it around, then tilt to see the hood
    _qt.copy(car.root.quaternion);
    _q.setFromAxisAngle(_yAxis, Math.PI + orbit.yaw); _qt.multiply(_q);
    _q.setFromAxisAngle(_xAxis, (inside ? -0.15 : -0.1) - orbit.pitch * 0.5 + head.off.z * 0.6 * k + (Math.random() - 0.5) * shakeAmp * 0.6); _qt.multiply(_q);
    _q.setFromAxisAngle(_zAxis, head.off.x * 0.8 * k); _qt.multiply(_q);
    // a little rotational smoothing keeps it comfortable without detaching from the car
    if (!camState.init) { head.q.copy(_qt); camState.init = true; }
    head.q.slerp(_qt, 1 - Math.exp(-dt * 28));
    camera.quaternion.copy(head.q);
    fov = inside ? 74 + Math.min(6, vehicle.speed * 0.12) : 70;
  } else if (cam === 'tv') {
    const far = camState.tvPos.distanceTo(p);
    if (!camState.init || far > 60) {
      const ahead = p.clone().addScaledVector(new THREE.Vector3(vehicle.vel.x, 0, vehicle.vel.z).normalize(), 35).add(new THREE.Vector3(-fwd.z, 0, fwd.x).multiplyScalar(14 * (Math.random() < 0.5 ? -1 : 1)));
      if (!isFinite(ahead.x)) ahead.copy(p).add(new THREE.Vector3(12, 0, 12));
      ahead.y = Math.max(groundHeight(ahead.x, ahead.z), WATER) + 2.2;
      camState.tvPos.copy(ahead);
      camState.init = true;
    }
    camera.position.copy(camState.tvPos);
    camera.lookAt(p.x, p.y + 0.8, p.z);
    fov = clamp(30 * (25 / Math.max(10, far)) + 18, 20, 55);
  } else {
    const dist = (cam === 'far' ? 15 : 9.5) * camZoom, height = (cam === 'far' ? 6 : 3.4) * camZoom;
    let h = Math.atan2(fwd.x, fwd.z);
    const hv = Math.hypot(vehicle.vel.x, vehicle.vel.z);
    if (hv > 3 && vehicle.forwardSpeed > 0) h = Math.atan2(vehicle.vel.x, vehicle.vel.z) * 0.35 + h * 0.65; // follow drift a little
    if (!camState.init) { camState.heading = h; }
    let dh = h - camState.heading; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI;
    camState.heading += dh * (1 - Math.exp(-dt * 3.2));
    const yaw = camState.heading + orbit.yaw;
    const pitch = orbit.pitch;
    const want = _v.set(p.x - Math.sin(yaw) * dist * Math.cos(pitch), p.y + height + Math.sin(pitch) * dist, p.z - Math.cos(yaw) * dist * Math.cos(pitch));
    const gy = Math.max(groundHeight(want.x, want.z), WATER) + 0.8;
    if (want.y < gy) want.y = gy;
    if (!camState.init) { camState.pos.copy(want); camState.look.copy(p); camState.init = true; }
    camState.pos.lerp(want, 1 - Math.exp(-dt * 7));
    camState.look.lerp(_v.set(p.x, p.y + 1.1, p.z), 1 - Math.exp(-dt * 12));
    camera.position.copy(camState.pos);
    camera.lookAt(camState.look);
    fov = 62 + Math.min(14, vehicle.speed * 0.3) + (vehicle.boosting ? 6 : 0);
  }
  if (camState.shake > 0) {
    camState.shake = Math.max(0, camState.shake - dt * 2.5);
    const s = camState.shake * (cam === 'cockpit' || cam === 'hood' ? 0 : 0.25);
    camera.position.x += (Math.random() - 0.5) * s; camera.position.y += (Math.random() - 0.5) * s;
  }
  camera.fov = lerp(camera.fov, fov, 1 - Math.exp(-dt * 4));
  camera.updateProjectionMatrix();
}

// ---------------------------------------------------------------- effects
const trackColor = { [SURF.MUD]: [[0.12, 0.08, 0.05], 0.7], [SURF.SAND]: [[0.04, 0.04, 0.045], 0.45], [SURF.MOSS]: [[0.12, 0.14, 0.06], 0.45], [SURF.GRAVEL]: [[0.12, 0.09, 0.07], 0.45], [SURF.DIRT]: [[0.1, 0.07, 0.04], 0.55] };
const wheelWorld = new THREE.Vector3(), tmpA = new THREE.Vector3(), trackPt = new THREE.Vector3(), roostF = new THREE.Vector3();
let lastSplash = 0, bogTimer = 0;
function updateEffects(dt) {
  const v = vehicle;
  const speed = v.speed;
  const ay = car.root.quaternion;
  for (let i = 0; i < 4; i++) {
    const w = v.wheels[i];
    if (!w.contact) { tracks.break(i); continue; }
    const cp = w.contactPoint;
    const props = SURF_PROPS[w.surf];
    // tyre tracks on soft ground
    const tc = trackColor[w.surf];
    if (tc) {
      const prev = w.lastTrack;
      const d = Math.hypot(cp.x - prev.x, cp.z - prev.z);
      if (d > 0.45) {
        // drawn on the surface; deeper ruts (dug or pressed in) show darker and wider
        trackPt.set(cp.x, Math.max(cp.y, baseHeight(cp.x, cp.z)), cp.z);
        const deep = clamp(rutDepth(cp.x, cp.z) / 0.25, 0, 1);
        const col = tc[0].map((c) => c * (1 - 0.55 * deep));
        if (d < 3) tracks.add(i, prev, trackPt, w.normal, (0.5 + 0.25 * deep) * (vehicle.p.tire?.width || 1), col, Math.min(0.95, tc[1] + 0.35 * deep));
        else tracks.break(i);
        prev.copy(trackPt);
      }
    } else tracks.break(i);
    // dust / mud / spray
    const rate = (w.slip * 40 + speed * 1.4) * dt * (w.surf === SURF.ROCK ? 0.15 : w.surf === SURF.MOSS ? 0.35 : 1);
    let n = Math.floor(rate) + (Math.random() < rate % 1 ? 1 : 0);
    const back = vehicle.forward.multiplyScalar(-1);
    for (let k = 0; k < n; k++) {
      const c = props.dust, j = 0.85 + Math.random() * 0.3;
      if (w.surf === SURF.MUD || (w.slip > 0.4 && w.surf !== SURF.ROCK)) { // thrown clumps
        const sp = 3 + w.slip * 7 + speed * 0.2;
        particles.emit(cp.x, cp.y + 0.3, cp.z, back.x * sp + (Math.random() - 0.5) * 2, 2 + Math.random() * 4, back.z * sp + (Math.random() - 0.5) * 2, c[0] * j, c[1] * j, c[2] * j, 0.12 + Math.random() * 0.15, 0.9, { grav: 9, drag: 0.6, grow: 0, alpha: 1 });
      }
      if (w.surf !== SURF.MUD) {
        if (Math.random() < 0.45) particles.emit(cp.x + (Math.random() - 0.5) * 1.5, cp.y + 0.3, cp.z + (Math.random() - 0.5) * 1.5, back.x * 2 + (Math.random() - 0.5) * 2, 0.8 + Math.random() * 1.5, back.z * 2 + (Math.random() - 0.5) * 2, c[0] * j * 1.4 + 0.1, c[1] * j * 1.4 + 0.1, c[2] * j * 1.4 + 0.1, 0.8 + Math.random() * 0.8, 1.0 + Math.random() * 0.8, { grav: -0.3, drag: 1.6, grow: 3, alpha: 0.18 });
      }
    }
    // roost: a spinning tyre throws the surface backwards, in proportion to how fast it slips.
    // Paddles throw a tall rooster tail of sand; spinning on rock burns rubber into smoke.
    const sv = Math.abs(w.slipVel || 0);
    if (sv > 1.5 && w.surf !== SURF.WATER && !w.inWater) {
      const tid = v.p.tire?.id, paddle = tid === 'paddle' || tid === 'multipaddle';
      const dir = Math.sign(w.spinVel) || 1;
      roostF.copy(v.forward).multiplyScalar(-dir);
      const c = props.dust;
      if (w.surf === SURF.ROCK) {
        const m = sv * dt * 2.2;
        for (let k = 0; k < Math.floor(m) + (Math.random() < m % 1 ? 1 : 0); k++) {
          const gsh = 0.62 + Math.random() * 0.15;
          particles.emit(cp.x, cp.y + 0.15, cp.z, roostF.x * 1.5 + (Math.random() - 0.5), 0.6 + Math.random(), roostF.z * 1.5 + (Math.random() - 0.5), gsh, gsh, gsh, 0.5 + Math.random() * 0.4, 1.6 + Math.random(), { grav: -0.4, drag: 1.2, grow: 2.6, alpha: Math.min(0.45, 0.12 + sv * 0.02) });
        }
      } else {
        const loft = paddle && (w.surf === SURF.SAND || w.surf === SURF.GRAVEL) ? 0.6 : w.surf === SURF.MUD ? 0.35 : 0.3;
        const m = sv * dt * (paddle && w.surf === SURF.SAND ? 9 : 4.5);
        for (let k = 0; k < Math.floor(m) + (Math.random() < m % 1 ? 1 : 0); k++) {
          const sp = sv * (0.45 + Math.random() * 0.35) + 1.5, j = 0.8 + Math.random() * 0.35;
          let r = c[0] * j, g = c[1] * j, b = c[2] * j, size = 0.07 + Math.random() * 0.08;
          if (w.surf === SURF.MOSS && Math.random() < 0.5) { r = 0.22; g = 0.3 + Math.random() * 0.1; b = 0.1; size = 0.14 + Math.random() * 0.1; } // torn turf
          if (w.surf === SURF.GRAVEL) size = 0.05 + Math.random() * 0.05;                                                                     // small stones
          if (w.surf === SURF.MUD) size = 0.1 + Math.random() * 0.14;                                                                          // clods
          particles.emit(cp.x + (Math.random() - 0.5) * 0.4, cp.y + 0.2, cp.z + (Math.random() - 0.5) * 0.4,
            roostF.x * sp + v.vel.x * 0.5 + (Math.random() - 0.5) * 2, sv * loft + 1.5 + Math.random() * 2, roostF.z * sp + v.vel.z * 0.5 + (Math.random() - 0.5) * 2,
            r, g, b, size, 0.9 + Math.random() * 0.6, { grav: 9.8, drag: 0.35, grow: 0, alpha: 1 });
        }
      }
    }
    // water
    if (w.inWater || (v.skimming && w.surf === SURF.WATER)) {
      const m = Math.floor((v.skimming ? 10 : speed * 1.6) * dt * 10 * 0.6);
      for (let k = 0; k < m; k++) {
        const sp = v.skimming ? 6 + Math.random() * 6 : 1 + Math.random() * 3;
        particles.emit(cp.x, WATER + 0.1, cp.z, back.x * sp + (Math.random() - 0.5) * 3, (v.skimming ? 5 : 2) + Math.random() * 4, back.z * sp + (Math.random() - 0.5) * 3, 0.85, 0.92, 0.98, 0.2 + Math.random() * 0.35, 1.0 + Math.random() * 0.6, { grav: 9, drag: 0.8, grow: 1.4, alpha: 0.75 });
      }
    }
  }
  // windshield: mud, water and dust thrown up by the front wheels
  const glass = car.cockpit;
  for (let i = 0; i < 2; i++) {
    const w = v.wheels[i];
    if (!w.contact) continue;
    const spin = w.slip * 10;
    let rate = 0, type = null;
    if (w.surf === SURF.MUD) { rate = (speed * 0.35 + spin) * 0.8; type = 'mud'; }
    else if (w.inWater || w.surf === SURF.WATER) { rate = speed * (v.skimming ? 1.6 : 0.8); type = 'water'; }
    else if ((w.surf === SURF.SAND || w.surf === SURF.GRAVEL || w.surf === SURF.DIRT) && speed > 7) { rate = (speed - 7) * 0.03 + spin * 0.05; type = 'dust'; }
    const n = rate * dt;
    if (type && Math.random() < n % 1) glass.add(type, 1);
    if (type && n >= 1) glass.add(type, Math.floor(n));
  }
  if (rain.raining) { const n = rain.intensity * (3 + speed * 0.5) * dt; if (Math.random() < n) glass.add('water', 1, { low: 0 }); }
  // big splash entering water
  const t = performance.now() / 1000;
  if (v.splash > 6 && t - lastSplash > 0.6) {
    lastSplash = t;
    audio.splash(v.splash);
    glass.add('water', Math.min(60, Math.floor(v.splash * 3)), { big: true, low: 0.2 });
    if (v.wheels.some((w) => w.surf === SURF.MUD)) glass.add('mud', 8, { big: true });
    for (let k = 0; k < 70; k++) {
      const a = Math.random() * Math.PI * 2, s = 2 + Math.random() * 6;
      particles.emit(v.pos.x + Math.cos(a) * 1.5, WATER + 0.2, v.pos.z + Math.sin(a) * 2, Math.cos(a) * s + v.vel.x * 0.4, 4 + Math.random() * 7, Math.sin(a) * s + v.vel.z * 0.4, 0.88, 0.94, 1, 0.3 + Math.random() * 0.5, 1.4, { grav: 9.8, drag: 0.5, grow: 1.5, alpha: 0.8 });
    }
  }
  // exhaust and damage smoke
  if (v.throttle > 0.3 && Math.random() < 0.5) {
    tmpA.set(-0.9, -0.25, -1.7).applyQuaternion(ay).add(v.pos);
    particles.emit(tmpA.x, tmpA.y, tmpA.z, (Math.random() - 0.5), 0.5, (Math.random() - 0.5), 0.25, 0.25, 0.25, 0.25, 0.8, { grav: -0.5, grow: 1.2, alpha: 0.25 });
  }
  const eng = v.dmg.engine;
  if (eng > 0.3 && Math.random() < eng * 0.9) { // damaged engine smokes from under the hood
    tmpA.set(0, 0.7, 1.5).applyQuaternion(ay).add(v.pos);
    const g = 0.15 + (1 - eng) * 0.45;
    particles.emit(tmpA.x, tmpA.y, tmpA.z, (Math.random() - 0.5) * 0.6, 1.5, (Math.random() - 0.5) * 0.6, g, g, g, 0.4, 1.8, { grav: -1, grow: 1.6, alpha: 0.4 });
  }
  // physics events
  // dirt builds up in mud and dust, and washes off in water and rain
  let dirtRate = 0;
  for (const w of v.wheels) {
    if (!w.contact) continue;
    if (w.surf === SURF.MUD) dirtRate += speed * 0.0016 + w.slip * 0.006;
    else if (w.surf === SURF.SAND || w.surf === SURF.DIRT || w.surf === SURF.GRAVEL) dirtRate += speed * 0.00012;
    if (w.inWater && speed > 1) dirtRate -= 0.02;
  }
  if (rain.raining) dirtRate -= 0.002;
  // bogged down: tyres dug in, throttle on, truck not moving
  const dug = v.wheels.filter((w) => w.contact && w.sink > 0.15).length;
  bogTimer = dug >= 2 && v.throttle > 0.4 && Math.abs(v.forwardSpeed) < 0.6 ? bogTimer + dt : 0;
  if (bogTimer > 2.5 && performance.now() - (damageMsgAt.bog || 0) > 8000) {
    damageMsgAt.bog = performance.now();
    const txt = 'Bogged down! Ease off the throttle, rock it back and forth — or lower tyre pressure';
    if (race) race.msg(txt, 'bad'); else feed(txt, 'bad');
  }
  v.dmg.dirt = clamp(v.dmg.dirt + dirtRate * dt, 0, 1);
  for (const e of v.events) {
    if (e.type === 'damage') {
      if (e.amount >= 0.025) {
        const name = e.part === 'engine' ? 'Engine' : e.part === 'body' ? 'Bodywork' : PART_NAMES[e.part === 'susp' ? 'susp' : 'tire'][e.idx];
        const key = e.part + e.idx, now = performance.now();
        if (!damageMsgAt[key] || now - damageMsgAt[key] > 1500) {
          damageMsgAt[key] = now;
          const txt = `${name} damaged · ${Math.round(e.value * 100)}%`;
          if (race) race.msg(txt, 'bad'); else feed(txt, 'bad');
          $('dmgpanel').classList.remove('hit'); void $('dmgpanel').offsetWidth; $('dmgpanel').classList.add('hit');
        }
      }
      continue;
    }
    if (e.type === 'rollover') {
      const now = performance.now();
      if (!damageMsgAt.roll || now - damageMsgAt.roll > 4000) { damageMsgAt.roll = now; if (race) race.msg('VELTA! Rollover', 'bad'); else feed('VELTA! Rollover', 'bad'); }
      continue;
    }
    if (e.type === 'impact' && e.surf === SURF.ROCK && e.strength > 4) { // sparks off volcanic rock
      for (let k = 0; k < 14; k++) particles.emit(e.pos.x, e.pos.y + 0.1, e.pos.z, (Math.random() - 0.5) * 7, 1 + Math.random() * 4, (Math.random() - 0.5) * 7, 1, 0.65 + Math.random() * 0.3, 0.2, 0.07, 0.35 + Math.random() * 0.3, { grav: 9, drag: 0.5, grow: -0.05, alpha: 1 });
    }
    if (e.type === 'impact') {
      audio.impact(e.strength); camState.shake = Math.min(1, camState.shake + e.strength * 0.05);
      const c = SURF_PROPS[e.surf]?.dust || [0.3, 0.3, 0.3];
      for (let k = 0; k < 18; k++) particles.emit(e.pos.x, e.pos.y + 0.2, e.pos.z, (Math.random() - 0.5) * 5, Math.random() * 4, (Math.random() - 0.5) * 5, c[0] * 1.5 + 0.1, c[1] * 1.5 + 0.1, c[2] * 1.5 + 0.1, 0.5, 1.4, { grav: 1, grow: 2, alpha: 0.5 });
    } else if (e.type === 'shift') {
      audio.shift(e.up);
    } else if (e.type === 'puncture') {
      const txt = `Puncture! ${PART_NAMES.tire[e.idx]} is going flat`;
      if (race) race.msg(txt, 'bad'); else feed(txt, 'bad');
    } else if (e.type === 'overheat') {
      const txt = 'Engine overheating! Ease off — better cooling helps';
      if (race) race.msg(txt, 'bad'); else feed(txt, 'bad');
    } else if (e.type === 'land') {
      audio.impact(e.strength * 0.7); camState.shake = Math.min(1, camState.shake + e.strength * 0.03);
      if (v.wheels.some((w) => w.contact && w.surf === SURF.MUD)) car.cockpit.add('mud', 6, { big: true });
    } else if (e.type === 'bump') {
      audio.clunk(e.strength, CAMS[camIndex] === 'cockpit');
      camState.shake = Math.min(1, camState.shake + e.strength * 0.012);
    }
  }
  v.events.length = 0;
  particles.update(dt, window.innerHeight);
}

// ---------------------------------------------------------------- HUD
const feedEl = $('feed');
function feed(text, cls = '') {
  const d = document.createElement('div');
  d.textContent = text; d.className = cls;
  feedEl.appendChild(d);
  setTimeout(() => d.remove(), cls.includes('count') ? 1000 : 2200);
  while (feedEl.children.length > 4) feedEl.firstChild.remove();
}

const gctx = $('gauges').getContext('2d');
function dial(cx, cy, r, value, max, label, ticks, redFrom, center, sub) {
  const g = gctx, a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
  g.beginPath(); g.arc(cx, cy, r + 10, 0, Math.PI * 2); g.fillStyle = 'rgba(14,16,17,0.82)'; g.fill();
  g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,0.12)'; g.stroke();
  if (redFrom) { g.beginPath(); g.arc(cx, cy, r - 8, a0 + (a1 - a0) * (redFrom / max), a1); g.strokeStyle = '#d7192f'; g.lineWidth = 10; g.stroke(); }
  g.fillStyle = '#ddd'; g.strokeStyle = '#ddd'; g.font = '600 22px "Barlow Condensed"'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i <= ticks; i++) {
    const a = a0 + ((a1 - a0) * i) / ticks;
    g.lineWidth = 3; g.beginPath(); g.moveTo(cx + Math.cos(a) * (r - 4), cy + Math.sin(a) * (r - 4)); g.lineTo(cx + Math.cos(a) * (r - 20), cy + Math.sin(a) * (r - 20)); g.stroke();
    g.fillText(String(Math.round((max * i) / ticks / (label === 'RPM' ? 1000 : 1))), cx + Math.cos(a) * (r - 38), cy + Math.sin(a) * (r - 38));
  }
  const a = a0 + (a1 - a0) * clamp(value / max, 0, 1);
  g.lineWidth = 6; g.strokeStyle = '#8bbf3f';
  g.beginPath(); g.arc(cx, cy, r - 2, a0, a); g.stroke();
  g.lineWidth = 5; g.strokeStyle = '#ff3b3b';
  g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * (r - 14), cy + Math.sin(a) * (r - 14)); g.stroke();
  g.beginPath(); g.arc(cx, cy, 10, 0, Math.PI * 2); g.fillStyle = '#222'; g.fill();
  g.fillStyle = '#fff'; g.font = '400 56px "Black Ops One"'; g.fillText(center, cx, cy + 62);
  g.fillStyle = '#9aa197'; g.font = '600 22px "Barlow Condensed"'; g.fillText(sub, cx, cy + 100);
}
function drawGauges() {
  gctx.clearRect(0, 0, 660, 360);
  const v = vehicle;
  const mph = save.settings.units === 'mph';
  const spd = Math.abs(v.forwardSpeed) * (mph ? 2.237 : 3.6);
  dial(165, 180, 150, v.rpm, 8000, 'RPM', 8, 6800, v.reverse ? 'R' : (v.speed < 0.5 && !v.throttle ? 'N' : String(v.gear)), 'GEAR · RPM×1000');
  dial(495, 180, 150, spd, mph ? 100 : 160, 'SPD', 8, 0, String(Math.round(spd)), mph ? 'MPH' : 'KM/H');
}

const minimap = $('minimap'), mctx = minimap.getContext('2d');
const MAP_R = 290;
let mapBase;
function buildMinimapBase() {
  const N = 190;
  mapBase = document.createElement('canvas'); mapBase.width = mapBase.height = N;
  const g = mapBase.getContext('2d');
  const img = g.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const wx = (x / N) * 2 * MAP_R - MAP_R, wz = MAP_R - (y / N) * 2 * MAP_R;
    const h = baseHeight(wx, wz);
    const s = surfaceAt(wx, wz, h);
    let c = s === SURF.WATER ? [40, 80, 110] : s === SURF.MUD ? [70, 50, 32] : s === SURF.DIRT ? [92, 66, 44] : s === SURF.MOSS ? [70, 90, 40] : s === SURF.GRAVEL ? [90, 70, 55] : [38, 38, 40];
    const shade = clamp(0.75 + h * 0.012, 0.5, 1.6);
    if (h > 40) c = [120, 120, 125];
    const i = (y * N + x) * 4;
    img.data[i] = c[0] * shade; img.data[i + 1] = c[1] * shade; img.data[i + 2] = c[2] * shade; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}
function drawMinimap() {
  const S = minimap.width, g = mctx;
  const toX = (x) => ((x + MAP_R) / (2 * MAP_R)) * S, toY = (z) => ((MAP_R - z) / (2 * MAP_R)) * S;
  g.save();
  g.clearRect(0, 0, S, S);
  g.beginPath(); g.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); g.clip();
  g.imageSmoothingEnabled = true;
  g.drawImage(mapBase, 0, 0, S, S);
  if (race) {
    const t = race.track;
    g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 3; g.setLineDash([8, 6]);
    g.beginPath(); g.moveTo(toX(t.start[0]), toY(t.start[1]));
    t.gates.forEach(([x, z]) => g.lineTo(toX(x), toY(z)));
    g.stroke(); g.setLineDash([]);
    race.gates.forEach((gt, i) => {
      g.beginPath(); g.arc(toX(gt.x), toY(gt.z), i === race.next ? 9 : 5, 0, Math.PI * 2);
      g.fillStyle = gt.passed ? '#8bbf3f' : gt.missed ? '#d7192f' : i === race.next ? (gt.finish ? '#f3c300' : '#7dff4a') : '#f3c300';
      g.fill();
    });
  }
  const p = vehicle.pos, f = vehicle.forward;
  const a = Math.atan2(f.x, f.z);
  g.translate(toX(p.x), toY(p.z)); g.rotate(a);
  g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(0, -14); g.lineTo(9, 10); g.lineTo(0, 5); g.lineTo(-9, 10); g.closePath(); g.fill(); g.stroke();
  g.restore();
}

let hudTimer = 0, stuckTime = 0;
function updateHud(dt) {
  drawGauges();
  hudTimer += dt;
  const v = vehicle;
  for (let i = 0; i < 4; i++) {
    const w = v.wheels[i];
    $(`w${i}`).setAttribute('fill', !w.contact ? '#444' : w.slip > 0.45 ? '#f3c300' : '#8bbf3f');
  }
  // right side of the truck (x<0) is drawn on the right of the icon
  $('lockF').classList.toggle('on', v.p.diffFront >= 1);
  $('lockR').classList.toggle('on', v.p.diffRear >= 1);
  $('driveLbl').textContent = `${v.p.split === 0 ? '2WD' : '4WD'}${v.lowRange ? ' · 4L' : ''}`;
  const tc = (x, hot) => (x > hot ? '#ff6a6a' : x > hot - 12 ? '#f3c300' : '#9aa197');
  $('temps').innerHTML = `<span style="color:${tc(v.engTemp, 106)}">ENG ${Math.round(v.engTemp)}°</span> <span style="color:${tc(v.brakeTemp / 5, 90)}">BRK ${Math.round(v.brakeTemp)}°</span>`;
  $('boostbar').firstChild.style.width = `${v.boost * 100}%`;
  // damage indicator: per-component bars, tyre/suspension condition drawn on the wheel icons
  const d = v.dmg, worst = (a) => Math.max(...a);
  const col = (x) => (x < 0.3 ? '#8bbf3f' : x < 0.6 ? '#f3c300' : '#d7192f');
  for (const [id, val] of [['dEng', d.engine], ['dSusp', worst(d.susp)], ['dTire', worst(d.tire)], ['dBody', d.body]]) {
    const bar = $(id).firstChild; bar.style.width = `${Math.max(2, val * 100)}%`; bar.style.background = col(val);
  }
  $('dmgTotal').textContent = `${Math.round(v.damage * 100)}%`;
  for (let i = 0; i < 4; i++) {
    const wd = Math.max(d.susp[i], d.tire[i]);
    $(`w${i}`).setAttribute('stroke', wd < 0.3 ? 'none' : col(wd)); $(`w${i}`).setAttribute('stroke-width', '2.5');
  }
  if (race) {
    $('hudTime').textContent = race.pointsMode ? `${race.livePoints()} pts` : race.state === 'countdown' ? fmt(0) : fmt(race.time + race.penalty);
    const remaining = race.timeLimit ? `  ·  ${Math.max(0, race.timeLimit - race.time).toFixed(0)}s left` : '';
    $('hudGate').textContent = race.pointsMode ? `${fmt(race.time)} · ${Math.max(0, race.timeLimit - race.time).toFixed(0)}s left${race.penaltyPts ? ` · −${race.penaltyPts}` : ''}` : `Gate ${Math.min(race.next + 1, race.gates.length)}/${race.gates.length}${remaining}`;
    $('hudPen').textContent = race.penalty ? `+${race.penalty}s` : '';
    if (hudTimer > 0.25) {
      // provisional position: compare against rivals' pace at this point
      const frac = race.next / race.gates.length;
      const mine = race.time + race.penalty;
      const ahead = race.pointsMode ? race.rivals.filter((r) => r.score > race.livePoints()).length : race.rivals.filter((r) => r.time * Math.max(frac, 0.05) < mine).length;
      $('hudPos').textContent = race.state === 'running' && race.next > 0 ? `P${ahead + 1}/${race.rivals.length + 1}` : '';
    }
    for (const m of race.messages) feed(m.text, m.cls);
    race.messages.length = 0;
  } else {
    $('hudGate').textContent = `${Math.round(v.pos.y)} m a.s.l.`; $('hudPen').textContent = ''; $('hudPos').textContent = '';
  }
  if (hudTimer > 0.1) {
    hudTimer = 0;
    drawMinimap();
    const w = v.wheels.find((x) => x.contact);
    $('surface').textContent = v.skimming && w && w.surf === SURF.WATER ? 'Vatnaakstur! skimming' : w ? SURF_PROPS[w.surf].name : v.airTime > 0.5 ? `Airborne ${v.airTime.toFixed(1)}s` : '';
  }
  // recovery prompt: quickly after a rollover, a bit later when simply stuck
  const flipped = vehicle.up.y < 0.35;
  const stuck = v.speed < 1.2 && (v.throttle > 0 || flipped);
  stuckTime = stuck ? stuckTime + dt : 0;
  const show = flipped ? stuckTime > 1.2 : stuckTime > 2.5;
  if (show) $('stuck').textContent = `${flipped ? 'Rolled over!' : 'Stuck?'} Press R ${isTouch ? '(R button) ' : ''}to recover${race && race.state === 'running' ? (race.pointsMode ? ' (−40 pts)' : ' to the last checkpoint (+10s)') : ''}`;
  $('stuck').style.display = show ? 'block' : 'none';
}

// ---------------------------------------------------------------- main loop
let last = performance.now(), acc = 0;
const STEP = 1 / 120;
const prevPos = new THREE.Vector3();
const damageMsgAt = {};
// whole phrases (not "front-left" + "tyre") so they can be translated in any word order
const PART_NAMES = {
  tire: ['Front-left tyre', 'Front-right tyre', 'Rear-left tyre', 'Rear-right tyre'],
  susp: ['Front-left suspension', 'Front-right suspension', 'Rear-left suspension', 'Rear-right suspension'],
};

function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = Math.max(last, now);
  if (mode === 'garage') { garage.update(dt); renderer.render(gscene.scene, gscene.camera); return; }
  const driving = mode === 'race' || mode === 'free' || mode === 'results';
  if (driving && !paused) checkDriveChallenges(dt);
  if (!paused) {
    const inp = mode === 'menu' || (race && race.state === 'countdown') || (race && race.state === 'finished') ? { ...NO_INPUT } : readInput();
    if (race && race.state === 'countdown') { inp.throttle = 0; inp.hold = true; }
    acc += dt;
    prevPos.copy(vehicle.pos);
    let n = 0;
    while (acc >= STEP && n < 8) { vehicle.step(STEP, inp); acc -= STEP; n++; }
    if (n === 8) acc = 0;
    if (race) {
      const f = vehicle.forward;
      race.update(dt, { x: vehicle.pos.x, y: vehicle.pos.y, z: vehicle.pos.z, fwd: { x: f.x, z: f.z }, speed: vehicle.speed, reversing: vehicle.forwardSpeed < -0.5 }, prevPos, audio);
      if (race.state === 'finished' && mode === 'race') finishRace();
    }
  }
  // sync model
  car.root.position.copy(vehicle.pos);
  car.root.quaternion.copy(vehicle.quat);
  car.updateWheels(vehicle.wheels.map((w) => w.hubLocal), vehicle.wheels.map((w) => w.steer), vehicle.wheels.map((w) => w.spin), vehicle.dmg.tire);
  const t = now / 1000;
  car.flags.forEach((f, i) => f.userData.wave(t * (1 + vehicle.speed * 0.06) + i, 0.6 + Math.min(1, vehicle.speed * 0.05)));
  vehicle.dmg.tyreMud = vehicle.wheels.reduce((a, w) => a + (w.packed || 0), 0) / 4; // mud packed into the tread shows on the tyres
  car.updateDamage(vehicle.dmg);

  if (!paused) updateEffects(dt);
  updateCamera(dt);
  const cam = mode === 'menu' ? 'menu' : CAMS[camIndex];
  vehicle.wet = rain.raining;
  car.cockpit.update(paused ? 0 : dt, { steer: vehicle.steer, speed: vehicle.speed, raining: rain.raining });
  if (cam === 'cockpit') {
    const mph = save.settings.units === 'mph';
    car.cockpit.updateGauges(dt, {
      rpm: vehicle.rpm, gear: vehicle.gear, reverse: vehicle.reverse, speedDisplay: Math.abs(vehicle.forwardSpeed) * (mph ? 2.237 : 3.6), units: mph ? 'MPH' : 'KM/H',
      lockF: vehicle.p.diffFront >= 1, lockR: vehicle.p.diffRear >= 1, boosting: vehicle.boosting, damage: vehicle.engTemp > 106 ? 1 : vehicle.dmg.engine + 0.1,
    });
  }
  rain.update(paused ? 0 : dt, camera.position, vehicle.vel);
  world.update(dt, vehicle.pos);
  if (driving && !paused) updateHud(dt);
  audio.update({
    rpm: vehicle.rpm, throttle: vehicle.throttle || 0, active: driving && !paused, boost: vehicle.boosting,
    speed: vehicle.speed, slip: vehicle.wheels.reduce((a, w) => a + w.slip, 0), ground: vehicle.wheelsOnGround / 4,
    mud: vehicle.wheels.some((w) => w.contact && w.surf === SURF.MUD), water: vehicle.splash || 0,
    interior: cam === 'cockpit', rain: driving ? rain.intensity : 0, rough: head.rough, ...tyreSound(vehicle),
    scrape: vehicle.scraping ? Math.min(1, vehicle.scraping * 0.35) * Math.min(1, vehicle.speed / 4) : 0, scrapeRock: vehicle.wheels.some((w) => w.contact && w.surf === SURF.ROCK),
  });
  renderer.render(world.scene, camera);
}

window.addEventListener('resize', () => {
  gscene && gscene.resize();
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// debugging / testing hook
window.__torfaera = { pump(n = 30) { for (let i = 0; i < n; i++) frame(last + 1000 / 60); }, get garage() { return garage; }, get save() { return save; }, get car() { return car; }, enterGarage, get mode() { return mode; }, audio, get vehicle() { return vehicle; }, get race() { return race; }, get world() { return world; }, get tracks() { return tracks; }, get particles() { return particles; }, startSession, keys, TRACKS, camera, renderer };

init().catch((e) => { console.error(e); $('loadtext').textContent = 'Error: ' + e.message; });
