// Advanced garage: select Tímaur/Túttan, inspect, tune, customise, repair, test drive and save builds.
// Edits are made to a working copy; anything not yet paid for is a *preview* (shown in 3D and in the
// stats) until bought. SAVE BUILD stores the working copy for races.
import { Vehicle, SUSP } from './vehicle.js';
import { CAR_DEFS, CAR_IDS, PARTS, TIRES, WHEELS, PAINTS, PAINT_COST, engineOf, buildHp, rpmRange, shockRange, diffLocks, buildParams, factorySettings, tireFit } from './builds.js';
import { sizesOf, sizeOf, sizeVal, psiRange, psiOf, suitability, validSize, RULES_NOTE, gameRadius, customSpec, CUSTOM_LIMITS } from './tires.js';
import { engineCurve, HP_TO_W } from './engines.js';
import { PIT_AREA, baseHeight, SURF, setVenue, getVenue, clearRuts } from './world.js';

const clone = (o) => JSON.parse(JSON.stringify(o));
const clamp01 = (v) => (v > 0 ? (v < 1 ? v : 1) : 0);
const kr = (n) => `${Math.round(n).toLocaleString('is-IS')} kr.`;
const $ = (id) => document.getElementById(id);
const VISUAL_PARTS = ['intake', 'exhaust', 'tune', 'cooling'];
const SPOT = { x: PIT_AREA.x - 14, z: PIT_AREA.z + 6 }; // flat ground used for the garage physics preview

export function createGarage(ctx, gs) {
  const G = { carId: null, edit: null, tab: 'select', view: 'orbit', engine: 'off', rpm: 0, thr: 0, rev: false, hood: 0, hoodTarget: 0, statTimer: -1, baseStats: null, stats: null, limiterFlash: 0 };
  const gv = new Vehicle();
  let car = null, settle = 0, t = 0;

  const save = () => ctx.save();
  const saved = () => save().builds[G.carId];
  const eng = () => engineOf(G.carId);

  // ---------------- unpaid previews ----------------
  function unpaid() {
    const s = saved(), e = G.edit, items = [];
    for (const k of Object.keys(PARTS)) {
      const from = s.parts[k], to = e.parts[k];
      if (to > from) {
        let cost = 0; for (let i = from; i < to; i++) cost += PARTS[k].cost[i];
        items.push({ label: `${PARTS[k].name}: ${PARTS[k].levels(eng())[to]}`, cost, buy: () => { s.parts[k] = to; } });
      }
    }
    if (!s.owned.tire.includes(e.cfg.tire)) items.push({ label: `${TIRES[e.cfg.tire].name} tyres`, cost: TIRES[e.cfg.tire].price, buy: () => s.owned.tire.push(e.cfg.tire) });
    if (!s.owned.wheel.includes(e.cfg.wheel)) items.push({ label: `${WHEELS[e.cfg.wheel].name} wheels`, cost: WHEELS[e.cfg.wheel].price, buy: () => s.owned.wheel.push(e.cfg.wheel) });
    const sz = sizeOf(e.cfg.tire, e.cfg.size, e.cfg.customTire);
    if (sz.price > 0 && !s.owned.size.includes(e.cfg.size)) items.push({ label: `${TIRES[e.cfg.tire].name} · ${sz.label}`, cost: sz.price, buy: () => s.owned.size.push(e.cfg.size) });
    // repainting costs money; going back to the factory colour is free
    if (e.look.paint.toLowerCase() !== s.look.paint.toLowerCase() && e.look.paint.toLowerCase() !== CAR_DEFS[G.carId].look.paint.toLowerCase()) items.push({ label: 'New paint', cost: PAINT_COST, buy: () => { s.look.paint = e.look.paint; } });
    return items;
  }
  function buyAll() {
    const items = unpaid(), total = items.reduce((a, b) => a + b.cost, 0);
    if (total > save().money) { ctx.feed(`Not enough money (${kr(total)} needed)`, 'bad'); return; }
    save().money -= total;
    items.forEach((it) => it.buy());
    G.edit.owned = clone(saved().owned);
    ctx.writeSave(); ctx.chime();
    ctx.feed(`Bought & installed · −${kr(total)}`, 'good');
    renderTab();
  }
  const isDirty = () => JSON.stringify({ c: G.edit.cfg, l: G.edit.look, p: G.edit.parts }) !== JSON.stringify({ c: saved().cfg, l: saved().look, p: saved().parts });

  // ---------------- changes ----------------
  function changed(kind) {
    if (kind === 'visual') rebuildVisual();
    applyPhysics();
    G.statTimer = 0.35;
    refreshChrome();
  }
  function rebuildVisual() {
    car = ctx.rebuildCar(G.carId, G.edit);
    car.setHoodOpen(G.hood);
  }
  function applyPhysics() {
    gv.setParams(buildParams(G.carId, G.edit));
    gv.setDamage(save().damage?.[G.carId]);
    gv.reset(SPOT.x, SPOT.z, 0, 0.15);
    settle = 1.2;
    ctx.setAudioProfile(eng().id, G.edit.parts.exhaust);
  }

  // ---------------- tyre surface test (headless, on flat / 45° test ground) ----------------
  function surfaceTest(build) {
    const keepVenue = getVenue(), p = buildParams(G.carId, build), out = [];
    const ground = (surf, slope) => ({ height: (x, z) => 5 + Math.max(0, z * slope), surface: () => surf, buildRocks: () => {} }); // above the water level
    const drive = (surf, slope, secs) => {
      setVenue(ground(surf, slope)); clearRuts();
      const v = new Vehicle(); v.setParams(p); v.reset(0, -20, 0, 0.2);
      const inp = { throttle: 0, brake: 0, steer: 0 };
      for (let i = 0; i < 120; i++) v.step(1 / 120, inp);
      const z0 = v.pos.z, y0 = v.pos.y; let spin = 0, thr = 1;
      for (let i = 0; i < secs * 120; i++) {
        const sp = v.wheels.reduce((a, w) => a + w.wheelspin, 0) / 4; spin += sp;
        thr = sp > 0.35 ? Math.max(0.35, thr - 0.02) : Math.min(1, thr + 0.012); // a driver feathering the throttle
        inp.throttle = thr; v.step(1 / 120, inp);
      }
      return { d: v.pos.z - z0, up: v.pos.y - y0, spin: spin / (secs * 120) };
    };
    for (const [name, surf, climb] of [['Black sand', SURF.SAND, true], ['Mud', SURF.MUD, false], ['Volcanic rock', SURF.ROCK, true], ['Gravel', SURF.GRAVEL, false], ['Grass & moss', SURF.MOSS, false]]) {
      const f = drive(surf, 0, 4), c = climb ? drive(surf, 1, 5) : null;
      out.push({ name, flat: Math.round(f.d), spin: f.spin, climb: c ? Math.round(c.up * 10) / 10 : null });
    }
    setVenue(keepVenue); clearRuts();
    applyPhysics();
    return out;
  }

  // ---------------- stats ----------------
  function computeStats(build) {
    const p = buildParams(G.carId, build), e = eng();
    const curve = engineCurve(e, p.hp);
    // 0-100 km/h measured with the real physics on flat ground
    const v = new Vehicle(); v.setParams(p); v.reset(SPOT.x, SPOT.z, 0, 0.2);
    for (let i = 0; i < 90; i++) v.step(1 / 120, { throttle: 0, brake: 0, steer: 0 });
    let t100 = null;
    for (let i = 0; i < 120 * 9; i++) { v.step(1 / 120, { throttle: 1, brake: 0, steer: 0 }); if (v.speed > 27.78) { t100 = i / 120; break; } }
    const topGearRatio = p.gears[4] * p.finalDrive;
    const vGear = ((p.rpmLimit * 2 * Math.PI) / 60 / topGearRatio) * p.wheelR;
    const vPow = Math.cbrt((p.hp * HP_TO_W * 0.75) / 1.9);
    const grip = (s) => (p.tireMult[s] ?? 1) * p.grip;
    return {
      hp: p.hp, torque: curve.peakTorque, pw: p.hp / (p.mass / 1000), t100, top: Math.min(vGear, vPow) * 3.6,
      gripMud: grip(3), gripRock: grip(2), gripSand: grip(0), travel: p.travel * 100, clearance: (p.clearance + (p.wheelR - 0.8)) * 100,
      brake: p.brake / p.mass / 9.81 * 0.5, armour: (2 - p.durBody - p.durSusp) * 100 / 1, cooling: p.cooling,
    };
  }
  function renderStats() {
    const s = G.stats, b = G.baseStats;
    if (!s || !b) return;
    const row = (label, val, base, fmt, max, lowerBetter) => {
      const d = val - base, better = lowerBetter ? d < -1e-6 : d > 1e-6, worse = lowerBetter ? d > 1e-6 : d < -1e-6;
      const pct = Math.max(4, Math.min(100, (lowerBetter ? max / Math.max(val, 0.01) : val / max) * 100));
      return `<div class="st"><span>${label}</span><div class="b"><div style="width:${pct}%"></div></div><em class="${better ? 'up' : worse ? 'down' : ''}">${fmt(val)}${better ? ' ▲' : worse ? ' ▼' : ''}</em></div>`;
    };
    $('gStats').innerHTML = `<div class="rug" style="font-size:14px;color:var(--muted);margin-bottom:4px">PERFORMANCE ${isDirty() ? '<span style="color:#6fb5ff">· PREVIEW</span>' : ''}</div>
      ${row('Power', s.hp, b.hp, (v) => `${Math.round(v)} HP`, 900)}
      ${row('Torque', s.torque, b.torque, (v) => `${Math.round(v)} Nm`, 1200)}
      ${row('0–100 km/h', s.t100 ?? 9, b.t100 ?? 9, (v) => `${v.toFixed(2)} s`, 1.6, true)}
      ${row('Top speed', s.top, b.top, (v) => `${Math.round(v)} km/h`, 200)}
      ${row('Grip · mud', s.gripMud, b.gripMud, (v) => v.toFixed(2), 1.8)}
      ${row('Grip · rock', s.gripRock, b.gripRock, (v) => v.toFixed(2), 1.8)}
      ${row('Grip · sand', s.gripSand, b.gripSand, (v) => v.toFixed(2), 1.8)}
      ${row('Travel', s.travel, b.travel, (v) => `${Math.round(v)} cm`, 80)}
      ${row('Clearance', s.clearance, b.clearance, (v) => `+${Math.round(v)} cm`, 35)}
      ${row('Braking', s.brake, b.brake, (v) => `${v.toFixed(2)} g`, 0.8)}
      ${row('Protection', s.armour, b.armour, (v) => `${Math.round(v)}%`, 100)}`;
  }

  // ---------------- chrome (title, buttons, buy bar) ----------------
  function refreshChrome() {
    const def = CAR_DEFS[G.carId], e = eng(), hp = buildHp(G.carId, G.edit);
    $('gName').textContent = def.name;
    $('gEngine').innerHTML = `${e.name} · ${hp === e.hp ? `${e.hp} HP` : `${e.hp} HP stock → <span style="color:#8bff6b">${hp} HP tuned</span>`}`;
    $('garageMoney').textContent = kr(save().money);
    const items = unpaid();
    $('gDirty').textContent = items.length ? `${items.length} item(s) in preview — buy to keep` : isDirty() ? 'Unsaved changes' : 'Build saved ✓';
    const bar = $('gBuyBar');
    if (bar) {
      const total = items.reduce((a, b) => a + b.cost, 0);
      bar.style.display = items.length ? 'flex' : 'none';
      bar.innerHTML = `<span>Previewing: ${items.map((i) => i.label).join(', ')}</span><button class="buy" id="gBuyAll" ${total > save().money ? 'disabled' : ''}>Buy · ${kr(total)}</button>`;
      const b = $('gBuyAll'); if (b) b.onclick = buyAll;
    }
    document.querySelectorAll('#gTabs [data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === G.tab));
    document.querySelectorAll('#gViews [data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === G.view));
  }

  // ---------------- panel helpers ----------------
  function partBlock(key) {
    const P = PARTS[key], names = P.levels(eng()), sL = saved().parts[key], eL = G.edit.parts[key];
    return `<h4>${P.name.toUpperCase()}</h4><div class="lvls">${names.map((n, i) => {
      const owned = i <= sL, inst = i === eL;
      let cost = 0; for (let k = sL; k < i; k++) cost += P.cost[k];
      const extra = P.hp ? ` <span style="color:var(--muted)">${P.hp[i] ? `+${Math.round(P.hp[i] * 100)}% power` : ''}</span>` : '';
      return `<div class="lvl ${inst ? (owned ? 'inst' : 'prev') : owned ? 'own' : ''}" data-part="${key}" data-lv="${i}"><i></i><div>${n}${extra}</div><b>${inst ? (owned ? 'Installed' : 'Preview') : owned ? 'Owned' : kr(cost)}</b></div>`;
    }).join('')}</div>`;
  }
  function slider(label, key, min, max, step, fmt, hint, disabled) {
    const v = G.edit.cfg[key];
    return `<div class="gs"><label>${label} <em id="gv_${key}">${fmt(v)}</em></label><input type="range" data-cfg="${key}" min="${min}" max="${max}" step="${step}" value="${v}" ${disabled ? 'disabled' : ''}>${hint ? `<small>${hint}</small>` : ''}</div>`;
  }
  function choice(kind, table, current, ownedList) {
    return Object.entries(table).map(([id, it]) => {
      const key = kind === 'size' ? +id : id, owned = ownedList.includes(key), sel = current === key;
      return `<div class="opt ${sel ? (owned ? 'sel' : 'prev') : ''}" data-choice="${kind}" data-id="${id}"><b>${it.name}</b><span class="tag">${sel ? (owned ? 'Installed' : 'Preview') : owned ? 'Owned' : kr(it.price)}</span><span>${it.desc}</span></div>`;
    }).join('');
  }
  const pct = (v) => `${Math.round(v * 100)}%`;

  // the actual per-corner numbers the physics uses with the current settings
  function suspTable() {
    const p = buildParams(G.carId, G.edit), L = p.travel;
    const k = SUSP.spring * p.stiffness * (0.55 / L) ** 0.35 * (p.mass / 1450), cB = SUSP.bumpDamp * Math.sqrt(p.stiffness) * p.bump, cR = SUSP.reboundDamp * Math.sqrt(p.stiffness) * p.rebound;
    const sag = Math.min(1, ((p.mass * 9.81) / 4 / k) / L);
    return `<h4>PER-CORNER SETUP</h4><table class="spec">
      <tr><td>Spring</td><td>${(k / 1000).toFixed(1)} N/mm, progressive to ${((k * (1 + SUSP.progressive)) / 1000).toFixed(1)} N/mm at full bump</td></tr>
      <tr><td>Compression damping</td><td>${Math.round(cB)} N·s/m (blows off to ${Math.round(SUSP.digressive * 100)}% above ${SUSP.knee} m/s)</td></tr>
      <tr><td>Rebound damping</td><td>${Math.round(cR)} N·s/m, rising to ${Math.round(cR * (1 + SUSP.reboundProg))} deep in the stroke</td></tr>
      <tr><td>Travel</td><td>${Math.round(L * 100)} cm · static sag about ${Math.round(sag * 100)}%</td></tr>
      <tr><td>Bump stops</td><td>last ${Math.round(SUSP.bumpZone * L * 100)} cm, up to ${Math.round((SUSP.bumpStopForce * p.bumpStop) / 1000)} kN + ${Math.round(SUSP.bumpStopMax / 1000)} kN damping</td></tr>
      <tr><td>Max strut force</td><td>${Math.round(p.maxForce / 1000)} kN</td></tr>
      <tr><td>Anti-roll</td><td>${Math.round(SUSP.antiRoll * p.antiRoll)} N/m</td></tr>
      <tr><td>Damage</td><td>only when the wheel hits the solid stop faster than ${SUSP.stopDamageV} m/s, a pinch on rock above ${SUSP.pinchV} m/s, or a ledge hit above ${SUSP.wallDamageV} m/s</td></tr>
    </table>`;
  }

  // custom (fictional) tyre designer: geometry sliders; physics and 3D tread follow from them
  function customBuilder(c) {
    const sp = customSpec(c.customTire), L = CUSTOM_LIMITS;
    const sl = (label, k, step, unit) => `<div class="gs"><label>${label} <em>${sp[k]}${unit}</em></label><input type="range" data-ctire="${k}" min="${L[k][0]}" max="${L[k][1]}" step="${step}" value="${sp[k]}"></div>`;
    return `<h4>CUSTOM TYRE DESIGN <span class="tag" style="color:#ff7ad1;border-color:#ff7ad1">FICTIONAL</span></h4>
      <div class="row"><button class="buy" data-ctype="paddle" style="${sp.type === 'paddle' ? 'border-color:var(--gold)' : ''}">Paddle</button><button class="buy" data-ctype="lug" style="${sp.type === 'lug' ? 'border-color:var(--gold)' : ''}">Lug (mud)</button></div>
      ${sl('Diameter', 'odIn', 0.5, '"')}${sl('Section width', 'widthIn', 0.5, '"')}
      ${sp.type === 'paddle' ? sl('Paddle count', 'paddles', 1, '') + sl('Paddle height', 'paddleIn', 0.05, '"') : sl('Lug depth', 'lugDepth', 1, '/32"')}
      <p class="note">Taller paddles bite deeper in sand and water but skate on rock and grass; more paddles run smoother and grip hard ground better. Deeper lugs clear mud. Weight is estimated from the size.</p>`;
  }

  // ---------------- tabs ----------------
  const TABS = {
    select() {
      return `<h3>VEHICLE SELECT</h3><p class="note">Choose which truck you race with. Each keeps its own engine, parts, settings, paint and damage.</p>
        ${CAR_IDS.map((id) => {
          const d = CAR_DEFS[id], e = engineOf(id), hp = buildHp(id, save().builds[id]);
          return `<div class="carsel ${id === G.carId ? 'sel' : ''}" data-car="${id}"><div class="nm">${d.name}</div><div class="en">${e.name} · ${e.hp} HP${hp !== e.hp ? ` (tuned ${hp} HP)` : ''}</div><p>${d.desc}</p>
            <p style="margin-top:6px">${save().car === id ? '✓ Active for racing' : 'Click to select'}</p></div>`;
        }).join('')}`;
    },
    engine() {
      const e = eng(), hp = buildHp(G.carId, G.edit), curve = engineCurve(e, hp), [lo, hi] = rpmRange(G.carId, G.edit);
      return `<h3>ENGINE</h3>
        <table class="spec">
          <tr><td>Engine</td><td><b>${e.name}</b></td></tr><tr><td>Power</td><td><b>${hp} HP</b> @ ${e.peakHpRpm} rpm ${hp !== e.hp ? `(stock ${e.hp} HP)` : ''}</td></tr>
          <tr><td>Torque</td><td>${Math.round(curve.peakTorque)} Nm (${Math.round(curve.peakTorque * 0.7376)} lb-ft) @ ${e.peakTqRpm} rpm</td></tr>
          <tr><td>Displacement</td><td>${e.displacement}</td></tr><tr><td>Layout</td><td>${e.layout}</td></tr>
          <tr><td>Fuel</td><td>${e.inductionName}</td></tr><tr><td>Block</td><td>${e.block}</td></tr>
          <tr><td>Redline</td><td>${e.redline} rpm · safe max ${hi} rpm</td></tr>
        </table>
        <p class="note">${e.note} Use <b>Engine bay</b> view and <b>START ENGINE</b> to see and hear it.</p>
        <canvas id="gDyno" width="760" height="270"></canvas>
        ${slider('Rev limiter', 'rpmLimit', lo, hi, 50, (v) => `${v} rpm`, `Safe range ${lo}–${hi} rpm (tuning raises the ceiling). Higher revs run hotter.`)}
        ${slider('Throttle map', 'throttleMap', 0, 1, 0.05, (v) => (v < 0.35 ? 'Progressive' : v > 0.65 ? 'Aggressive' : 'Linear'), 'Progressive = easier crawling; aggressive = instant response.')}
        ${partBlock('intake')}${partBlock('exhaust')}${partBlock('tune')}${partBlock('throttle')}${partBlock('cooling')}`;
    },
    suspension() {
      const [a, b] = shockRange(G.edit), fixed = a === b;
      return `<h3>SUSPENSION</h3>
        ${slider('Ride height', 'rideHeight', -0.08, 0.12, 0.01, (v) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)} cm`, 'Higher clears rocks; lower is more stable.')}
        ${slider('Spring stiffness', 'stiffness', a, b, 0.01, pct, fixed ? 'Fixed shocks — buy adjustable coilovers to tune.' : 'Soft = crawling & bumps, stiff = jumps & speed.', fixed)}
        ${slider('Compression damping (bump)', 'bump', a, b, 0.01, pct, fixed ? 'Fixed shocks — buy adjustable coilovers to tune.' : 'Firmer resists bottoming on landings; softer soaks up rocks.', fixed)}
        ${slider('Rebound damping', 'rebound', a, b, 0.01, pct, fixed ? 'Fixed shocks — buy adjustable coilovers to tune.' : 'Controls how fast the wheel extends: more stops the bounce, too much and the tyre leaves the ground over holes.', fixed)}
        ${slider('Bump stops', 'bumpStop', 0.6, 1.6, 0.05, pct, 'Hydraulic stops in the last part of travel: firmer for big jumps, softer for crawling.')}
        ${slider('Anti-roll bar', 'antiRoll', 0, 2, 0.05, (v) => (v < 0.05 ? 'Disconnected' : pct(v)), 'Less = more articulation over rocks; more = flatter at speed but wheels lift on uneven ground.')}
        ${suspTable()}
        ${partBlock('shocks')}${partBlock('travel')}${partBlock('lift')}${partBlock('steering')}`;
    },
    tires() {
      const c = G.edit.cfg, o = saved().owned, T = TIRES[c.tire], sz = sizeOf(c.tire, c.size, c.customTire), cat = G.tireCat || 'All';
      const BADGE = { real: ['VERIFIED SPECS', '#8bbf3f'], unverified: ['SPECS UNVERIFIED', '#f3c300'], generic: ['GAME TYRE', '#9aa3a0'], custom: ['CUSTOM · FICTIONAL', '#ff7ad1'] };
      const badge = (k) => `<span class="tag" style="color:${BADGE[k][1]};border-color:${BADGE[k][1]}">${BADGE[k][0]}</span>`;
      const list = Object.entries(TIRES).filter(([, t]) => cat === 'All' || t.category === cat).map(([id, t]) => {
        const owned = o.tire.includes(id), sel = c.tire === id;
        return `<div class="opt ${sel ? (owned ? 'sel' : 'prev') : ''}" data-choice="tire" data-id="${id}"><b>${t.name}</b> ${badge(t.kind)}
          <span class="tag">${sel ? (owned ? 'Installed' : 'Preview') : owned ? 'Owned' : kr(t.price)}</span><span>${t.category} · ${t.brand}. ${t.desc}</span></div>`;
      }).join('');
      // spec rows: ✓ = from the manufacturer source, est. = game estimate
      const ok = '<b style="color:#8bbf3f" title="From the manufacturer source">✓</b>', est = '<i style="color:#f3c300" title="Game estimate, not a real specification">est.</i>';
      const real = !!sz.verified;
      const w = sizeVal(sz, 'widthIn'), lb = sizeVal(sz, 'weightLb');
      const rows = [
        ['Size', sz.listed ? `${sz.label} · listed as "${sz.listed}"` : sz.label, real],
        ['Overall diameter', `${sz.odIn}"${sz.listed && !sz.widthIn ? ' (read from the listed size)' : ''}`, real && !!sz.widthIn],
        ['Section width', w ? `${w}"` : '—', real && sz.widthIn != null],
        ['Weight', sz.weightNote || (lb ? `${lb} lb (${Math.round(lb * 0.4536)} kg)` : '—'), real && sz.weightLb != null],
        sz.paddles ? ['Paddles', `${sz.paddles}`, real] : null,
        sz.treadWidthIn ? ['Tread width', `${sz.treadWidthIn}"`, real] : null,
        sz.treadDepth ? ['Tread depth', sz.treadDepth, real] : null,
        sz.ply ? ['Ply', typeof sz.ply === 'number' ? `${sz.ply}-ply` : sz.ply, real] : null,
        sz.rim ? ['Rim', sz.rim, real] : null,
        sz.psi ? ['Recommended pressure', sz.psi, real] : null,
        sz.maxLoad ? ['Max load', sz.maxLoad, real] : null,
        sz.note ? ['Note', sz.note, real] : null,
        ['In-game pressure range', `${psiRange(sz)[0]}–${psiRange(sz)[1]} psi`, false],
      ].filter(Boolean);
      const suit = suitability(c.tire, c.size, c.pressure, c.customTire), SN = { SAND: 'Black sand', MUD: 'Mud', WATER: 'Water / skim', GRAVEL: 'Gravel', DIRT: 'Dirt', MOSS: 'Grass & moss', ROCK: 'Volcanic rock' };
      const fit = tireFit(G.edit), d = save().damage?.[G.carId], wear = d?.wear || [0, 0, 0, 0], dmg = d?.tire || [0, 0, 0, 0];
      const sizes = Object.entries(sizesOf(c.tire, c.customTire)).map(([k, z]) => {
        const key = T.generic ? +k : k, owned = z.price === 0 || o.size.includes(key), sel = c.size === key, fz = gameRadius(z.odIn) <= fit.room + 1e-6;
        return `<div class="opt ${sel ? (owned ? 'sel' : 'prev') : ''}" data-choice="size" data-id="${k}"><b>${z.label}</b><span class="tag">${sel ? (owned ? 'Fitted' : 'Preview') : z.price === 0 ? 'Included' : owned ? 'Owned' : kr(z.price)}</span><span>${z.odIn}" ${z.verified ? (z.widthIn ? '(verified size)' : '(read from the listed size)') : '(game size)'} · ${fz ? 'clears the body' : '<b style="color:#ff8a6a">rubs — needs lift</b>'}</span></div>`;
      }).join('');
      const test = G.tireTest;
      return `<h3>TYRES &amp; WHEELS</h3>
        <div class="row" style="flex-wrap:wrap">${['All', 'Paddle', 'Mud-terrain', 'Custom'].map((k) => `<button class="buy" data-tirecat="${k}" style="${cat === k ? 'border-color:var(--gold)' : ''}">${k}</button>`).join('')}</div>
        ${list}
        <h4>${T.name.toUpperCase()} ${badge(T.kind)}</h4>
        <table class="spec">${rows.map(([k, v, ver]) => `<tr><td>${k}</td><td>${v} ${v === '—' ? '' : ver ? ok : est}</td></tr>`).join('')}</table>
        <p class="note">✓ = manufacturer data (see research/tires.md). <i>est.</i> = game estimate. ${T.kind === 'custom' ? '<b>This is a made-up tyre, not a real product.</b> ' : T.kind === 'unverified' ? '<b>No spec sheet could be verified for this tyre.</b> ' : ''}The game does not claim that the real TÍMAUR or TÚTTAN uses this tyre.</p>
        <h4>CLASS RULES</h4>
        <table class="spec"><tr><td>Modified</td><td>${T.legal.modified}</td></tr><tr><td>Unlimited</td><td>${T.legal.unlimited}</td></tr></table>
        <p class="note">${RULES_NOTE}</p>
        <h4>TERRAIN SUITABILITY <small style="color:var(--muted)">(game model at this pressure)</small></h4>
        ${Object.entries(SN).map(([k, n]) => { const v = suit[k]; return `<div class="st"><span>${n}</span><div class="b"><div style="width:${Math.min(100, v / 1.6 * 100)}%;background:${v > 1.1 ? '#8bbf3f' : v < 0.8 ? '#d7192f' : '#f3c300'}"></div></div><em>${v.toFixed(2)}</em></div>`; }).join('')}
        ${c.tire === 'custom' ? customBuilder(c) : ''}
        <h4>SIZE &amp; CLEARANCE</h4>${c.tire === 'custom' ? '' : sizes}
        <p class="note">${fit.rubs ? `<b style="color:#ff8a6a">Rubs at full bump:</b> needs about ${Math.ceil((fit.r - fit.room) / 0.6 * 100)} cm more lift. Steering lock is limited until it clears.` : `Clears the body with ${Math.round(fit.margin * 100)} cm to spare (game geometry).`} Sizes are drawn and simulated relative to the stock 40" tyre.</p>
        ${slider('Tyre pressure', 'pressure', 0, 1, 0.05, (v) => `${psiOf(sz, v).toFixed(1)} psi`, 'Low: bigger footprint, floats on sand and grips rock, but the sidewall flexes, drags on hard ground and pinch-flats on sharp rock. High: firmer, faster, sinks more.')}
        <h4>CONDITION</h4><table class="spec">${['FL', 'FR', 'RL', 'RR'].map((n, i) => `<tr><td>${n}</td><td>tread ${Math.round((1 - wear[i]) * 100)}% · damage ${Math.round(dmg[i] * 100)}%${dmg[i] >= 0.55 ? ' · <b style="color:#ff8a6a">PUNCTURED</b>' : ''}</td></tr>`).join('')}</table>
        <div class="row"><button class="buy" data-tireview>🔍 Inspect wheel in 3D</button><button class="buy" data-tiretest>▶ Surface test</button></div>
        ${test ? `<table class="spec"><tr><td></td><td>Flat, 4 s (feathering the throttle)</td><td>45° climb, 5 s</td></tr>${test.map((r) => `<tr><td>${r.name}</td><td>${r.flat} m · spin ${Math.round(r.spin * 100)}%</td><td>${r.climb == null ? '—' : `${r.climb} m up`}</td></tr>`).join('')}</table><p class="note">Run with this build, tyre, size and pressure on test ground (headless physics).</p>` : ''}
        ${partBlock('compound')}
        <h4>WHEELS</h4>${choice('wheel', WHEELS, c.wheel, o.wheel)}
        <h4>RIM COLOUR</h4><div class="swatches">${['#1b1d17', '#b9bcc0', '#c8102e', '#f3c300', '#02529c', '#ffffff'].map((p) => `<button data-look="rim" data-val="${p}" class="${G.edit.look.rim === p ? 'sel' : ''}" style="background:${p}"></button>`).join('')}</div>`;
    },
    drivetrain() {
      const c = G.edit.cfg, locks = diffLocks(G.edit), low = G.edit.parts.lowrange > 0;
      return `<h3>DRIVETRAIN</h3>
        <h4>DRIVE MODE</h4><div class="row">
          <button class="buy" data-toggle="rwd" data-val="0" style="${!c.rwd ? 'border-color:var(--gold)' : ''}">4WD</button>
          <button class="buy" data-toggle="rwd" data-val="1" style="${c.rwd ? 'border-color:var(--gold)' : ''}">2WD (rear)</button></div>
        ${slider('4WD torque split (front)', 'split', 0.3, 0.6, 0.01, (v) => `${Math.round(v * 100)}% front`, 'More front torque pulls up climbs; more rear is livelier.', c.rwd)}
        ${slider('Final drive', 'finalDrive', 0, 1, 0.05, (v) => `${(9.5 * (1.2 - v * 0.4)).toFixed(2)}:1`, 'Short = acceleration & climbing, long = top speed.')}
        ${partBlock('gearset')}${partBlock('lowrange')}
        <p class="note">${low ? 'Low range installed: press <b>L</b> while driving to switch 4H / 4L (2.6:1).' : 'Buy the low-range transfer case for crawling gears (L key).'}</p>
        ${partBlock('diffs')}
        ${locks.selectable ? `<h4>LOCKERS</h4><div class="row"><button class="buy" data-toggle="lockF" style="${c.lockF ? 'border-color:var(--gold)' : ''}">Front: ${c.lockF ? 'LOCKED' : 'open'}</button><button class="buy" data-toggle="lockR" style="${c.lockR ? 'border-color:var(--gold)' : ''}">Rear: ${c.lockR ? 'LOCKED' : 'open'}</button></div>` : ''}
        ${slider('Limited-slip preload', 'lsd', 0.2, 0.7, 0.05, pct, `Applies to unlocked axles (now: front ${locks.front ? 'locked' : 'LSD'}, rear ${locks.rear ? 'locked' : 'LSD'}).`, locks.front && locks.rear)}`;
    },
    body() {
      const L = G.edit.look;
      const sw = (field, list) => `<div class="swatches">${list.map((p) => `<button data-look="${field}" data-val="${p}" class="${L[field].toLowerCase() === p ? 'sel' : ''}" style="background:${p}" title="${p}"></button>`).join('')}<input type="color" data-lookcolor="${field}" value="${L[field]}" style="width:44px;height:34px;padding:0;border:0;background:none"></div>`;
      return `<h3>BODY &amp; PAINT</h3>
        <h4>PAINT · ${kr(PAINT_COST)} per change</h4>${sw('paint', PAINTS)}
        <p class="note">Default: ${CAR_DEFS[G.carId].look.paint === '#4a5d27' ? 'original military green' : 'Túttan pink'}.</p>
        <h4>ACCENT (scoop &amp; shocks)</h4>${sw('accent', ['#c8102e', '#ff4fa8', '#f3c300', '#02529c', '#111111', '#e8e8e8'])}
        <h4>RACING NUMBER</h4><input id="gNum" maxlength="3" value="${L.number}" placeholder="none" style="font-size:20px;width:90px;padding:4px 8px;background:#1d2120;color:#fff;border:1px solid var(--line)">
        <h4>SPONSOR DECALS</h4><div class="row"><button class="buy" data-lookset="decals" data-val="1" style="${L.decals ? 'border-color:var(--gold)' : ''}">Team graphics</button><button class="buy" data-lookset="decals" data-val="0" style="${!L.decals ? 'border-color:var(--gold)' : ''}">Clean (no decals)</button></div>
        <h4>FLAGS</h4><div class="row">${[['team', 'Team flags'], ['iceland', 'Icelandic flags'], ['none', 'No flags']].map(([v, n]) => `<button class="buy" data-lookset="flags" data-val="${v}" style="${L.flags === v ? 'border-color:var(--gold)' : ''}">${n}</button>`).join('')}</div>
        <h4>MUD &amp; DIRT LOOK</h4><div class="row">${[['auto', 'Real (builds up)'], ['muddy', 'Always muddy'], ['clean', 'Always clean']].map(([v, n]) => `<button class="buy" data-lookset="mud" data-val="${v}" style="${L.mud === v ? 'border-color:var(--gold)' : ''}">${n}</button>`).join('')}</div>`;
    },
    repairs() {
      return `<h3>REPAIRS · BRAKES &amp; DURABILITY</h3><div id="gWork" class="workshop"></div>${partBlock('brakes')}${partBlock('brakeCooling')}${partBlock('chassisArmor')}${partBlock('suspArmor')}`;
    },
  };

  function renderTab() {
    $('gPanel').innerHTML = TABS[G.tab]() + '<div class="buybar" id="gBuyBar" style="display:none"></div>';
    const panel = $('gPanel');
    panel.querySelectorAll('[data-car]').forEach((el) => el.onclick = () => selectCar(el.dataset.car));
    panel.querySelectorAll('[data-part]').forEach((el) => el.onclick = () => {
      G.edit.parts[el.dataset.part] = +el.dataset.lv;
      clampCfg();
      changed(VISUAL_PARTS.includes(el.dataset.part) ? 'visual' : 'physics'); renderTab();
    });
    panel.querySelectorAll('[data-cfg]').forEach((el) => {
      el.oninput = () => {
        const k = el.dataset.cfg; G.edit.cfg[k] = +el.value;
        const lab = $(`gv_${k}`); if (lab) lab.textContent = el.closest('.gs').querySelector('em').textContent;
        changed('physics'); renderTabLabels();
      };
    });
    panel.querySelectorAll('[data-choice]').forEach((el) => el.onclick = () => {
      const kind = el.dataset.choice, c = G.edit.cfg;
      const id = kind === 'size' && TIRES[c.tire].generic ? +el.dataset.id : el.dataset.id;
      c[kind] = id;
      if (kind === 'tire' && !validSize(id, c.size)) c.size = TIRES[id].defaultSize; // each tyre has its own sizes
      G.tireTest = null; changed('visual'); renderTab();
    });
    panel.querySelectorAll('[data-ctire]').forEach((el) => {
      el.oninput = () => { el.closest('.gs').querySelector('em').textContent = el.value + ({ odIn: '"', widthIn: '"', paddleIn: '"', lugDepth: '/32"' }[el.dataset.ctire] || ''); };
      el.onchange = () => { G.edit.cfg.customTire = customSpec({ ...G.edit.cfg.customTire, [el.dataset.ctire]: +el.value }); G.tireTest = null; changed('visual'); renderTab(); };
    });
    panel.querySelectorAll('[data-ctype]').forEach((el) => el.onclick = () => { G.edit.cfg.customTire = customSpec({ ...G.edit.cfg.customTire, type: el.dataset.ctype }); G.tireTest = null; changed('visual'); renderTab(); });
    panel.querySelectorAll('[data-tirecat]').forEach((el) => el.onclick = () => { G.tireCat = el.dataset.tirecat; renderTab(); });
    panel.querySelectorAll('[data-tireview]').forEach((el) => el.onclick = () => setView('wheels'));
    panel.querySelectorAll('[data-tiretest]').forEach((el) => el.onclick = () => { G.tireTest = surfaceTest(G.edit); renderTab(); });
    panel.querySelectorAll('[data-look]').forEach((el) => el.onclick = () => { G.edit.look[el.dataset.look] = el.dataset.val; changed('visual'); renderTab(); });
    panel.querySelectorAll('[data-lookcolor]').forEach((el) => el.onchange = () => { G.edit.look[el.dataset.lookcolor] = el.value; changed('visual'); renderTab(); });
    panel.querySelectorAll('[data-lookset]').forEach((el) => el.onclick = () => {
      const f = el.dataset.lookset; G.edit.look[f] = f === 'decals' ? el.dataset.val === '1' : el.dataset.val; changed('visual'); renderTab();
    });
    panel.querySelectorAll('[data-toggle]').forEach((el) => el.onclick = () => {
      const k = el.dataset.toggle; G.edit.cfg[k] = k === 'rwd' ? el.dataset.val === '1' : !G.edit.cfg[k]; changed('physics'); renderTab();
    });
    const num = $('gNum'); if (num) num.onchange = () => { G.edit.look.number = num.value.replace(/[^0-9]/g, '').slice(0, 3); changed('visual'); renderTab(); };
    if ($('gWork')) ctx.renderWorkshop($('gWork'), G.carId, () => { applyPhysics(); renderTab(); });
    if ($('gDyno')) drawDyno();
    refreshChrome();
  }
  function renderTabLabels() {
    document.querySelectorAll('#gPanel [data-cfg]').forEach((el) => {
      const k = el.dataset.cfg, em = $(`gv_${k}`); if (!em) return;
      const v = G.edit.cfg[k];
      if (k === 'rpmLimit') em.textContent = `${v} rpm`;
      else if (k === 'throttleMap') em.textContent = v < 0.35 ? 'Progressive' : v > 0.65 ? 'Aggressive' : 'Linear';
      else if (k === 'rideHeight') em.textContent = `${v >= 0 ? '+' : ''}${Math.round(v * 100)} cm`;
      else if (k === 'pressure') em.textContent = `${psiOf(sizeOf(G.edit.cfg.tire, G.edit.cfg.size, G.edit.cfg.customTire), v).toFixed(1)} psi`;
      else if (k === 'split') em.textContent = `${Math.round(v * 100)}% front`;
      else if (k === 'antiRoll') em.textContent = v < 0.05 ? 'Disconnected' : pct(v);
      else if (k === 'finalDrive') em.textContent = `${(9.5 * (1.2 - v * 0.4)).toFixed(2)}:1`;
      else em.textContent = pct(v);
    });
    if ($('gDyno')) drawDyno();
  }
  // keep settings inside what the installed parts allow
  function clampCfg() {
    const c = G.edit.cfg, [lo, hi] = rpmRange(G.carId, G.edit), [a, b] = shockRange(G.edit);
    c.rpmLimit = Math.min(hi, Math.max(lo, c.rpmLimit));
    c.stiffness = Math.min(b, Math.max(a, c.stiffness)); c.damping = Math.min(b, Math.max(a, c.damping));
    c.bump = Math.min(b, Math.max(a, c.bump ?? 1)); c.rebound = Math.min(b, Math.max(a, c.rebound ?? 1));
  }

  function drawDyno() {
    const cv = $('gDyno'), g = cv.getContext('2d'), W = cv.width, H = cv.height, e = eng();
    const hp = buildHp(G.carId, G.edit), curve = engineCurve(e, hp), stock = engineCurve(e, e.hp), lim = G.edit.cfg.rpmLimit, [, hi] = rpmRange(G.carId, G.edit);
    g.fillStyle = '#0e1110'; g.fillRect(0, 0, W, H);
    const x = (r) => 40 + ((r - 1000) / (hi + 300 - 1000)) * (W - 60), yHp = (v) => H - 30 - (v / 950) * (H - 50), yT = (v) => H - 30 - (v / 1300) * (H - 50);
    g.strokeStyle = '#222'; g.lineWidth = 1; for (let r = 1000; r <= hi; r += 1000) { g.beginPath(); g.moveTo(x(r), 10); g.lineTo(x(r), H - 30); g.stroke(); g.fillStyle = '#777'; g.font = '18px Barlow Condensed'; g.fillText(`${r / 1000}k`, x(r) - 8, H - 8); }
    const plot = (c, f, col, dash) => { g.setLineDash(dash || []); g.strokeStyle = col; g.lineWidth = 3; g.beginPath(); for (let r = 1000; r <= Math.min(lim, hi); r += 50) { const v = f(c, r); r === 1000 ? g.moveTo(x(r), v) : g.lineTo(x(r), v); } g.stroke(); g.setLineDash([]); };
    const P = (c, r) => yHp((c.torqueAt(r) * r * 2 * Math.PI) / 60 / HP_TO_W), Tq = (c, r) => yT(c.torqueAt(r));
    if (hp !== e.hp) { plot(stock, P, '#5a6b3a', [6, 6]); }
    plot(curve, P, '#8bbf3f'); plot(curve, Tq, '#f3c300');
    g.strokeStyle = '#d7192f'; g.beginPath(); g.moveTo(x(lim), 10); g.lineTo(x(lim), H - 30); g.stroke();
    g.font = '20px Barlow Condensed'; g.fillStyle = '#8bbf3f'; g.fillText(`${hp} HP`, 46, 26); g.fillStyle = '#f3c300'; g.fillText(`${Math.round(curve.peakTorque)} Nm`, 130, 26); g.fillStyle = '#d7192f'; g.fillText(`limiter ${lim}`, x(lim) - 110, 26);
  }

  // ---------------- car selection / save / defaults ----------------
  function selectCar(id) {
    if (id === G.carId) { if (save().car !== id) { ctx.setActiveCar(id); renderTab(); } return; }
    if (isDirty() && !confirm('Discard unsaved changes to this build?')) return;
    ctx.setActiveCar(id);
    load(id);
    ctx.feed(`${CAR_DEFS[id].name} selected · ${engineOf(id).name}`, 'good');
  }
  function saveBuild() {
    const items = unpaid();
    if (items.length) { ctx.feed('Buy or undo the previewed items before saving', 'bad'); return false; }
    // settings and looks come from the working copy; purchases (parts levels, owned items) stay as bought
    const s = saved();
    save().builds[G.carId] = { ...clone(G.edit), owned: clone(s.owned), parts: clone(s.parts) };
    G.edit.owned = clone(s.owned);
    ctx.writeSave(); ctx.chime();
    ctx.feed(`${CAR_DEFS[G.carId].name} build saved`, 'good');
    G.baseStats = G.stats; refreshChrome(); renderStats();
    return true;
  }
  function restoreDefaults() {
    if (!confirm('Restore default settings, paint and decals for this car? Bought parts stay installed.')) return;
    const s = saved();
    G.edit = factorySettings({ ...clone(G.edit), parts: clone(s.parts) }, G.carId);
    // keep owned tyres/wheels/size choices; drop unpaid ones
    if (!s.owned.tire.includes(G.edit.cfg.tire)) G.edit.cfg.tire = s.cfg.tire;
    if (!s.owned.wheel.includes(G.edit.cfg.wheel)) G.edit.cfg.wheel = s.cfg.wheel;
    const zs = sizeOf(G.edit.cfg.tire, G.edit.cfg.size, G.edit.cfg.customTire);
    if (!validSize(G.edit.cfg.tire, G.edit.cfg.size) || (zs.price > 0 && !s.owned.size.includes(G.edit.cfg.size))) G.edit.cfg.size = s.cfg.size;
    changed('visual'); renderTab();
    ctx.feed('Default settings restored — press SAVE BUILD to keep them', 'good');
  }

  function load(id) {
    G.carId = id;
    G.edit = clone(save().builds[id]);
    rebuildVisual();
    applyPhysics();
    G.baseStats = G.stats = computeStats(saved());
    renderTab(); renderStats();
  }

  // ---------------- engine start / rev ----------------
  function toggleEngine() {
    const btn = $('gStart');
    if (G.engine === 'off') {
      G.engine = 'starting'; btn.textContent = '… CRANKING';
      ctx.audioInit();
      ctx.starter(() => { if (G.engine === 'starting') { G.engine = 'on'; G.rpm = eng().idle * 1.6; btn.textContent = '■ STOP ENGINE'; btn.classList.add('on'); $('gRev').disabled = false; } });
    } else { G.engine = 'off'; G.rev = false; btn.textContent = '▶ START ENGINE'; btn.classList.remove('on'); $('gRev').disabled = true; }
  }
  function drawTach() {
    const cv = $('gTach'), g = cv.getContext('2d'), W = cv.width, H = cv.height, lim = G.edit.cfg.rpmLimit;
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#1a1d1c'; g.fillRect(0, 18, W, 20);
    const k = Math.min(1, G.rpm / (lim + 300));
    g.fillStyle = G.rpm > lim - 400 ? '#d7192f' : G.rpm > lim * 0.7 ? '#f3c300' : '#8bbf3f'; g.fillRect(0, 18, W * k, 20);
    g.fillStyle = '#d7192f'; g.fillRect(W * (lim / (lim + 300)), 14, 3, 28);
    g.fillStyle = '#fff'; g.font = '18px Barlow Condensed'; g.fillText(`${Math.round(G.rpm)} rpm${G.limiterFlash > 0 ? '  · LIMITER' : ''}`, 4, 14);
    g.fillText(`${Math.round(gv.engTemp)}°C`, W - 46, 56);
  }

  // ---------------- per frame ----------------
  function update(dt) {
    t += dt;
    gs.update(dt);
    // hood opens for the engine bay view
    G.hood += (G.hoodTarget - G.hood) * Math.min(1, dt * 4);
    if (car) car.setHoodOpen(G.hood);
    // let the preview truck settle on its suspension, then hold it on the turntable
    const p = gv.p;
    if (settle > 0) { const n = Math.min(240, Math.ceil(settle * 120)); for (let i = 0; i < n; i++) gv.step(1 / 120, { throttle: 0, brake: 0, steer: 0 }); settle = 0; gv.events.length = 0; }
    // engine simulation for revving in place
    const e = eng(), lim = p.rpmLimit;
    if (G.engine === 'on') {
      G.thr = clamp01(G.thr + ((G.rev ? 1 : 0) - G.thr) * (1 - Math.exp(-dt / p.throttleTau)));
      const target = e.idle + Math.pow(G.thr, p.throttleExp) * (lim + 150 - e.idle);
      G.rpm += (target - G.rpm) * Math.min(1, dt * (target > G.rpm ? 5 + 6 * (1 - p.throttleTau * 3) : 3.2));
      if (G.rpm >= lim) { G.rpm = lim - 180 - Math.random() * 120; G.limiterFlash = 0.15; }
      gv.engTemp += ((85 + 18 * G.thr * (G.rpm / e.redline) ** 2 / p.cooling) - gv.engTemp) * dt * 0.05;
    } else { G.rpm = Math.max(0, G.rpm - dt * 2500); G.thr = 0; }
    if (!Number.isFinite(G.rpm)) G.rpm = G.engine === 'on' ? e.idle : 0;
    G.limiterFlash -= dt;
    ctx.audioUpdate({ rpm: G.rpm, throttle: G.engine === 'on' ? Math.pow(G.thr, p.throttleExp) : 0, active: G.engine !== 'off' && G.rpm > 100, interior: G.view === 'interior', speed: 0, slip: 0, ground: 0, water: 0, rain: 0 });
    // place the model from the preview physics; rock it with engine torque
    if (car) {
      const h0 = baseHeight(SPOT.x, SPOT.z);
      car.root.position.set(0, gv.pos.y - h0, 0);
      car.root.quaternion.copy(gv.quat);
      const rock = G.engine === 'on' ? (G.thr * 0.018 + Math.sin(t * (G.rpm / 60) * 0.5) * 0.0025 * (G.rpm < 1500 ? 1 : 0.3)) : 0;
      car.body.rotation.z = rock;
      car.updateWheels(gv.wheels.map((w) => w.hubLocal), gv.wheels.map(() => 0), gv.wheels.map(() => 0), gv.dmg.tire);
      car.updateDamage(gv.dmg);
      car.engineShake(G.engine === 'on' ? G.rpm : 0, t, e.id === 'sbc350' ? 1.8 : 0.8);
      car.flags.forEach((f, i) => f.userData.wave(t * 0.6 + i, 0.25));
    }
    drawTach();
    if (G.statTimer > 0) { G.statTimer -= dt; if (G.statTimer <= 0) { G.stats = computeStats(G.edit); renderStats(); } }
  }

  // ---------------- wiring ----------------
  document.querySelectorAll('#gTabs [data-tab]').forEach((b) => b.onclick = () => { G.tab = b.dataset.tab; renderTab(); });
  document.querySelectorAll('#gViews [data-view]').forEach((b) => b.onclick = () => setView(b.dataset.view));
  function setView(v) {
    G.view = v; gs.setView(v); G.hoodTarget = v === 'engine' ? 1 : 0;
    car && car.setInterior(false);
    refreshChrome();
  }
  $('gStart').onclick = toggleEngine;
  const rev = $('gRev');
  const revOn = (ev) => { ev.preventDefault(); if (G.engine === 'on') G.rev = true; };
  const revOff = () => { G.rev = false; };
  rev.addEventListener('pointerdown', revOn); rev.addEventListener('pointerup', revOff); rev.addEventListener('pointerleave', revOff); rev.addEventListener('pointercancel', revOff);
  $('gSave').onclick = saveBuild;
  $('gDefaults').onclick = restoreDefaults;
  $('gTest').onclick = () => ctx.testDrive(G.carId, clone(G.edit));
  $('gBack').onclick = () => leave();
  function leave() {
    if (isDirty()) {
      const items = unpaid();
      if (!items.length && confirm('Save changes to this build before leaving?')) saveBuild();
      else if (items.length && !confirm('Leave without buying the previewed items? Unsaved changes will be discarded.')) return;
    }
    G.engine = 'off'; $('gStart').textContent = '▶ START ENGINE'; $('gStart').classList.remove('on'); $('gRev').disabled = true;
    ctx.leave();
  }

  return {
    open(carId, keepEdit) {
      gs.controls.enabled = true;
      if (keepEdit && G.carId === carId && G.edit) { rebuildVisual(); applyPhysics(); renderTab(); renderStats(); }
      else load(carId);
      setView(G.view || 'orbit'); gs.setView(G.view, true);
    },
    close() { gs.controls.enabled = false; G.engine = 'off'; G.rpm = 0; },
    update,
    key(code, down) { if (code === 'KeyW' || code === 'Space' || code === 'ArrowUp') { if (down && G.engine === 'on') G.rev = true; if (!down) G.rev = false; } if (down && code === 'KeyE') toggleEngine(); },
    get carId() { return G.carId; }, get edit() { return G.edit; },
    // exposed for automated tests
    _G: G, _saveBuild: saveBuild, _buyAll: buyAll, _unpaid: unpaid, _select: selectCar, _computeStats: computeStats,
  };
}
