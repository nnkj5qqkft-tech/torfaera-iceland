// A single competition run: gates, marker poles, timing, penalties and results
import * as THREE from 'three';
import { baseHeight, groundHeight, WATER } from './world.js';
import { makeCanvasTexture } from './scene.js';
import { medalFor, RIVALS, stageScore, stageOf } from './progress.js';

const MISS_PENALTY = 30, POLE_PENALTY = 5, RESET_PENALTY = 10;
const GATE_HALF = 4.6; // default half-width; tracks can make gates narrower

function stripeTex(c1, c2) {
  return makeCanvasTexture(32, 128, (g, w, h) => {
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? c2 : c1; g.fillRect(0, i * 16, w, 16); }
  });
}
function numberTex(n, finish) {
  return makeCanvasTexture(256, 256, (g, w, h) => {
    if (finish) {
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.fillStyle = (x + y) % 2 ? '#111' : '#fff'; g.fillRect(x * 32, y * 32, 32, 32); }
      g.fillStyle = 'rgba(200,16,46,0.92)'; g.fillRect(0, 80, w, 96);
      g.fillStyle = '#fff'; g.font = '900 78px "Black Ops One", Impact'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('MARK', w / 2, 130);
    } else {
      g.fillStyle = '#f3c300'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#111'; g.lineWidth = 18; g.strokeRect(9, 9, w - 18, h - 18);
      g.fillStyle = '#111'; g.font = '900 150px "Black Ops One", Impact'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(n), w / 2, h / 2 + 8);
    }
  });
}

export class Race {
  constructor(scene, track, opts = {}) {
    this.scene = scene; this.track = track; this.kind = track.kind;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.gates = [];
    this.poles = [];
    this.next = 0; this.time = 0; this.penalty = 0; this.missed = 0; this.poleHits = 0; this.resets = 0;
    this.state = 'countdown'; this.countdown = 3.5;
    this.timeLimit = track.timeLimit || 0;
    this.messages = [];
    this.lastGatePos = { x: track.start[0], z: track.start[1], heading: track.startHeading };
    this.gateHalf = track.gateHalf || GATE_HALF;
    this.buildGates();
    // rivals for the leaderboard (seeded per run)
    // harder stages: faster rivals, but they also crash out more often
    const g = track.medals[0], d = Math.max(0, stageOf(track.id));
    const pace = (opts.rivalPace || 1) * (1.12 - d * 0.022);
    // points tracks (real torfæra scoring): distance points 0..350 minus penalty points
    this.pointsMode = track.kind === 'points';
    this.penaltyPts = 0; this.stops = 0; this.reverses = 0; this.stillTime = 0; this.revDist = 0; this.wasReversing = false;
    if (this.pointsMode) {
      this.rivals = RIVALS.map((name, i) => {
        const pts = Math.max(0, Math.min(350, Math.round((350 - i * 25 - Math.random() * 120) / 10) * 10));
        return { name, time: pts >= 350 ? +(18 + i * 3 + Math.random() * 20).toFixed(2) : null, gatesPassed: Math.round(pts / 50), score: pts };
      });
      return;
    }
    this.rivals = RIVALS.map((name, i) => {
      const dnf = Math.random() < 0.03 + d * 0.025;
      const time = dnf ? null : +(g * pace * (0.94 + i * 0.065 + Math.random() * 0.08)).toFixed(2);
      const gatesPassed = dnf ? Math.floor(Math.random() * track.gates.length * 0.8) : track.gates.length;
      return { name, time, gatesPassed, score: stageScore(track, !dnf, time, gatesPassed) };
    });
  }

  buildGates() {
    const t = this.track;
    const poleGeo = new THREE.CylinderGeometry(0.09, 0.11, 2.6, 8); poleGeo.translate(0, 1.3, 0);
    const redMat = new THREE.MeshStandardMaterial({ map: stripeTex('#d7192f', '#ffffff'), roughness: 0.6 });
    const blueMat = new THREE.MeshStandardMaterial({ map: stripeTex('#02529C', '#ffffff'), roughness: 0.6 });
    const arrowGeo = new THREE.ConeGeometry(0.8, 1.6, 4); arrowGeo.rotateX(Math.PI);
    this.arrow = new THREE.Mesh(arrowGeo, new THREE.MeshBasicMaterial({ color: 0x7dff4a, transparent: true, opacity: 0.85 }));
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 60, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0x7dff4a, transparent: true, opacity: 0.18, depthWrite: false }));
    this.group.add(this.arrow, this.beam);
    t.gates.forEach(([x, z], i) => {
      const h = t.gateDirs[i];
      const dir = new THREE.Vector2(Math.sin(h), Math.cos(h));
      const right = new THREE.Vector2(-dir.y, dir.x); // perpendicular
      const finish = i === t.gates.length - 1;
      const gate = { x, z, dir, right, finish, passed: false, missed: false, poles: [] };
      for (const s of [-1, 1]) {
        const px = x + right.x * this.gateHalf * s, pz = z + right.y * this.gateHalf * s;
        const y = Math.max(baseHeight(px, pz), WATER - 0.4);
        const pole = new THREE.Mesh(poleGeo, s < 0 ? redMat : blueMat);
        pole.position.set(px, y, pz); pole.castShadow = true;
        this.group.add(pole);
        const p = { mesh: pole, x: px, z: pz, y, hit: false, fall: 0, axis: new THREE.Vector3() };
        gate.poles.push(p); this.poles.push(p);
      }
      // number board on top of the left pole, finish banner across the gate
      const board = new THREE.Mesh(new THREE.PlaneGeometry(finish ? 2.2 : 1.0, finish ? 2.2 : 1.0), new THREE.MeshStandardMaterial({ map: numberTex(t.points ? t.points[i] : i + 1, finish), side: THREE.DoubleSide }));
      if (finish) {
        const banner = new THREE.Mesh(new THREE.PlaneGeometry(this.gateHalf * 2, 1.0), new THREE.MeshStandardMaterial({ map: numberTex(0, true), side: THREE.DoubleSide }));
        banner.material.map.repeat.set(4, 1); banner.material.map.wrapS = THREE.RepeatWrapping;
        const gy = Math.max(gate.poles[0].y, gate.poles[1].y);
        banner.position.set(x, gy + 2.3, z); banner.rotation.y = Math.atan2(dir.x, dir.y);
        this.group.add(banner);
      } else {
        const p0 = gate.poles[0];
        board.position.set(p0.x, p0.y + 3.1, p0.z); board.rotation.y = Math.atan2(dir.x, dir.y);
        this.group.add(board);
        p0.board = board;
      }
      this.gates.push(gate);
    });
    // marked obstacles: black/yellow posts lining the corridor between gates (touching = penalty)
    if (t.corridor) {
      const markGeo = new THREE.CylinderGeometry(0.08, 0.1, 1.6, 8); markGeo.translate(0, 0.8, 0);
      const markMat = new THREE.MeshStandardMaterial({ map: stripeTex('#111111', '#f3c300'), roughness: 0.6 });
      const pts = [t.start, ...t.gates];
      for (let i = 1; i < pts.length - 1; i++) {
        const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
        const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
        for (const f of L > 18 ? [0.33, 0.66] : [0.5]) {
          for (const s of [-1, 1]) {
            const px = ax + (bx - ax) * f - uz * t.corridor * s, pz = az + (bz - az) * f + ux * t.corridor * s;
            const y = Math.max(baseHeight(px, pz), WATER - 0.3);
            const m = new THREE.Mesh(markGeo, markMat);
            m.position.set(px, y, pz); m.castShadow = true;
            this.group.add(m);
            this.poles.push({ mesh: m, x: px, z: pz, y, hit: false, fall: 0, axis: new THREE.Vector3(), marker: true });
          }
        }
      }
    }
  }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  }

  msg(text, cls = '') { this.messages.push({ text, cls }); }

  addResetPenalty() {
    if (this.state !== 'running') return;
    this.resets++;
    if (this.pointsMode) { this.penaltyPts += 40; this.msg('Recovery −40 pts', 'bad'); return; }
    this.penalty += RESET_PENALTY; this.msg(`Reset +${RESET_PENALTY}s`, 'bad');
  }

  update(dt, car, prevPos, audio) {
    const t = performance.now() / 1000;
    if (this.state === 'countdown') {
      const before = Math.ceil(this.countdown);
      this.countdown -= dt;
      const after = Math.ceil(this.countdown);
      if (after !== before && after > 0 && after <= 3) { audio.beep(660, 0.18); this.msg(String(after), 'count'); }
      if (this.countdown <= 0) { this.state = 'running'; audio.beep(1320, 0.4, 0.3); this.msg('ÁFRAM!', 'count go'); }
    } else if (this.state === 'running') {
      this.time += dt;
      if (this.pointsMode) this.checkDriving(dt, car);
      this.checkGates(car, prevPos, audio);
      this.checkPoles(car, audio);
      if (this.timeLimit && this.time >= this.timeLimit) this.finish(false);
    }
    // next gate marker
    const g = this.gates[this.next];
    if (g && this.state !== 'finished') {
      const y = Math.max(baseHeight(g.x, g.z), WATER);
      this.arrow.visible = this.beam.visible = true;
      this.arrow.position.set(g.x, y + 5 + Math.sin(t * 3) * 0.4, g.z);
      this.arrow.rotation.y = t * 1.5;
      this.beam.position.set(g.x, y + 30, g.z);
      this.arrow.material.color.setHex(g.finish ? 0xffd23f : 0x7dff4a);
      this.beam.material.color.copy(this.arrow.material.color);
    } else { this.arrow.visible = this.beam.visible = false; }
    // falling poles
    for (const p of this.poles) if (p.hit && p.fall < Math.PI / 2 - 0.1) {
      p.fall = Math.min(Math.PI / 2 - 0.1, p.fall + dt * 4);
      p.mesh.quaternion.setFromAxisAngle(p.axis, p.fall);
    }
  }

  checkGates(car, prev, audio) {
    for (let j = this.next; j < Math.min(this.gates.length, this.next + 4); j++) {
      const g = this.gates[j];
      const s0 = (prev.x - g.x) * g.dir.x + (prev.z - g.z) * g.dir.y;
      const s1 = (car.x - g.x) * g.dir.x + (car.z - g.z) * g.dir.y;
      if (s0 < 0 && s1 >= 0) {
        const k = s0 / (s0 - s1);
        const cx = prev.x + (car.x - prev.x) * k, cz = prev.z + (car.z - prev.z) * k;
        const lat = Math.abs((cx - g.x) * g.right.x + (cz - g.z) * g.right.y);
        if (lat <= this.gateHalf + 1.2) {
          for (let m = this.next; m < j; m++) {
            this.gates[m].missed = true; this.missed++;
            if (this.kind !== 'hill' && !this.pointsMode) { this.penalty += MISS_PENALTY; this.msg(`Missed gate ${m + 1}  +${MISS_PENALTY}s`, 'bad'); }
          }
          g.passed = true;
          this.next = j + 1;
          // recovery point: a few metres before this gate, facing the course, so there's room for a run-up
          this.lastGatePos = { x: g.x - g.dir.x * 7, z: g.z - g.dir.y * 7, heading: Math.atan2(g.dir.x, g.dir.y) };
          if (g.finish) { this.finish(true); audio.chime(); }
          else { audio.chime(); this.msg(this.pointsMode ? `${this.track.points[j]} pts` : `Gate ${j + 1}/${this.gates.length}  ${fmt(this.time)}`, 'good'); }
          return;
        }
      }
    }
  }

  checkPoles(car, audio) {
    const fwd = car.fwd;
    for (const p of this.poles) {
      if (p.hit) continue;
      const dx = p.x - car.x, dz = p.z - car.z;
      if (dx * dx + dz * dz > 16) continue;
      if (Math.abs(car.y - (p.y + 1)) > 3) continue;
      const lz = dx * fwd.x + dz * fwd.z, lx = dx * fwd.z - dz * fwd.x;
      if (Math.abs(lz) < 2.7 && Math.abs(lx) < 1.75) {
        p.hit = true; this.poleHits++;
        p.axis.set(fwd.z, 0, -fwd.x).normalize();
        if (this.pointsMode) { this.penaltyPts += 20; this.msg('Touched a marker −20 pts', 'bad'); }
        else if (this.kind !== 'hill') { this.penalty += POLE_PENALTY; this.msg(`Hit marker  +${POLE_PENALTY}s`, 'bad'); }
        audio.impact(4);
      }
    }
  }

  // AKÍS penalties on points tracks: stopping −10, reversing −40 (each time it happens)
  checkDriving(dt, car) {
    if (this.time < 1.5) return;
    if (car.speed < 0.25) { this.stillTime += dt; if (this.stillTime > 1.2 && !this.stopped) { this.stopped = true; this.stops++; this.penaltyPts += 10; this.msg('Stopped −10 pts', 'bad'); } }
    else { this.stillTime = 0; if (car.speed > 1) this.stopped = false; }
    const rev = car.reversing && car.speed > 0.8;
    if (rev) this.revDist += car.speed * dt; else if (car.speed > 1) this.revDist = 0;
    if (rev && this.revDist > 1 && !this.wasReversing) { this.wasReversing = true; this.reverses++; this.penaltyPts += 40; this.msg('Reversing −40 pts', 'bad'); }
    if (!rev && car.speed > 1) this.wasReversing = false;
  }

  livePoints() {
    const last = this.next > 0 ? this.track.points[this.next - 1] : 0;
    return Math.max(0, last - this.penaltyPts);
  }

  finish(completed) {
    if (this.pointsMode) {
      this.state = 'finished';
      this.completed = completed;
      this.gatesPassed = this.gates.filter((g) => g.passed).length;
      this.points = this.livePoints();
      this.score = this.points;
      this.total = completed ? this.time : null;
      const [g, s, b] = this.track.medalsPts;
      this.medal = this.points >= g ? 'gold' : this.points >= s ? 'silver' : this.points >= b ? 'bronze' : completed ? 'finish' : null;
      return;
    }
    this.state = 'finished';
    this.completed = completed;
    this.total = completed ? this.time + this.penalty : null;
    this.gatesPassed = this.gates.filter((g) => g.passed).length;
    this.medal = completed ? medalFor(this.track, this.total) : null;
    this.score = stageScore(this.track, completed, this.total, this.gatesPassed);
  }

  leaderboard(playerName = 'Þú (You)') {
    const rows = this.rivals.map((r) => ({ ...r, player: false }));
    rows.push({ name: playerName, time: this.total, gatesPassed: this.gatesPassed, score: this.score, player: true });
    rows.sort((a, b) => b.score - a.score || (a.time ?? 1e9) - (b.time ?? 1e9));
    return rows;
  }
}

export function fmt(t) {
  if (t == null || !isFinite(t)) return '--:--.--';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}
