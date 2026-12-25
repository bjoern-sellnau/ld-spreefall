// How everybody moves, src/render/motion.js: looked at through the numbers the
// card is given, which are what one sees, and not through what the mover
// thinks it is doing.

import test from 'node:test';
import assert from 'node:assert/strict';

import { BONES, SHAPES, rigOf } from '../../src/render/rigs.js';
import { Mover, ready, gait } from '../../src/render/motion.js';
import { Soldiers, SOLDIER_STATE as STATE } from '../../src/game/soldiers.js';
import { DEMON } from '../../src/game/demons.js';
import { MACHINE_MUZZLE } from '../../src/render/actors.js';

const DT = 1 / 60;
const flesh = Object.keys(SHAPES).filter((n) => !SHAPES[n].bones);
const SCALE = { ghoul: DEMON.ghoul.scale, brute: DEMON.brute.scale, tyrant: DEMON.tyrant.scale, stalker: DEMON.stalker.scale, grunt: 1.22 };
const rigs = new Map(), rigFor = (name) => { if (!rigs.has(name)) rigs.set(name, ready(rigOf(SHAPES[name].rig))); return rigs.get(name); };
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** One figure, and what the card is told of him. */
class Figure {
  /** `ground` is the one of the game, `over` how far the one that is drawn is over that. */
  constructor(name, { ground = () => 0, over = () => 0, eye = null, ...more } = {}) {
    this.name = name; this.rig = rigFor(name); this.ground = ground; this.over = over; this.eye = eye;
    this.s = { x: 0, y: ground(0, 0), z: 0, yaw: 0, vx: 0, vz: 0, state: STATE.PATROL, alive: true, health: 100, lean: 0, roll: 0, walk: 0, rise: 0, charred: 0, hitFlash: 0,
      seed: 0.37, who: 0.2, scale: SCALE[name] || 1, machine: name === 'machine', demon: DEMON[name] && name !== 'stalker' ? name : null, civilian: SHAPES[name].face !== undefined && name !== 'soldier' && !SCALE[name], canSee: true, ...more };
    this.mover = new Mover(); this.out = new Float32Array(BONES.length * 12); this.t = 0;
  }

  /** On by so long, seen after every step. */
  run(seconds, act = null, see = null) {
    const { s } = this;
    for (let i = Math.round(seconds / DT); i > 0; i--) {
      this.t += DT;
      if (act) act(s, this.t);
      s.x += s.vx * DT; s.z += s.vz * DT;
      if (!s.held && !(s.rise > 0)) s.y = this.ground(s.x, s.z);
      this.mover.step(s, this.rig, { dt: DT, ground: (x, z) => this.ground(x, z) + this.over(x, z), over: this.over(s.x, s.z), size: 1, manner: SHAPES[this.name].manner, eye: this.eye ? this.eye(s) : null, gun: SHAPES[this.name].gun || null }, this.out, 0);
      if (see) see(this);
    }
    return this;
  }

  /** Where a point of the rig is in the world, if that bone has it. */
  at(bone, p) {
    const b = BONES.indexOf(bone) * 12, o = this.out, s = this.s;
    return [0, 4, 8].map((r, a) => o[b + r] * p[0] + o[b + r + 1] * p[1] + o[b + r + 2] * p[2] + o[b + r + 3] + [s.x, s.y, s.z][a]);
  }

  /** And which way something of it points. */
  way(bone, p) {
    const b = BONES.indexOf(bone) * 12, o = this.out, d = [0, 4, 8].map((r) => o[b + r] * p[0] + o[b + r + 1] * p[1] + o[b + r + 2] * p[2]), l = Math.hypot(...d);
    return d.map((v) => v / l);
  }

  joint(bone) { return this.at(bone, this.rig.bones[BONES.indexOf(bone)].a); }

  /** Of a foot the ball, which it turns about, the back of the heel and the tip of the toes. */
  sole(side) {
    const R = this.rig[side];
    return { ball: this.at('foot' + side, R.ball), heel: this.at('foot' + side, [R.ankle[0], 0, R.ankle[2] + this.rig.heel * 0.8]), tip: this.at('toe' + side, [R.toe[0], 0, R.toe[2]]) };
  }
}

const DEG = 180 / Math.PI, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
/** The same dice every time. */
function dice(seed, run) {
  const real = Math.random;
  Math.random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  try { return run(); } finally { Math.random = real; }
}

test('a foot that is on the ground stays where it is, however fast and whichever way he goes', () => {
  for (const [name, speed, way, state] of [['soldier', 1.5, [0, -1], 0], ['soldier', 2.3, [0, -1], 2], ['soldier', 5.4, [0, -1], 1], ['soldier', 1.6, [1, 0], 2], ['soldier', 1.4, [0, 1], 2],
    ['jacket', 1.5, [0, -1], 0], ['elder', 1.0, [0, -1], 0], ['machine', 2.3, [0, -1], 1], ['ghoul', 6.2, [0, -1], 1], ['brute', 4.4, [0, -1], 1], ['tyrant', 3.1, [0, -1], 1], ['stalker', 8.6, [0, -1], 1]]) {
    const f = new Figure(name, { state, vx: speed * way[0], vz: speed * way[1] }), what = `${name} at ${speed} m/s towards ${way}`;
    let last = null, stays = 0, all = 0, down = 0;
    f.run(1.5).run(4, null, () => {
      const now = ['L', 'R'].map((side) => f.sole(side).ball);
      if (last) now.forEach((p, i) => { all++; if (Math.hypot(p[0] - last[i][0], p[2] - last[i][2]) / DT < 0.01 * f.s.scale) stays++; });
      f.mover.feet.forEach((q) => { down += q.down ? 1 : 0; });
      last = now;
    });
    // As it comes down it goes over the heel first, so the ball rests a little less long than the foot does.
    assert.ok(down / all > 0.2 && stays / all > down / all * 0.70, `${what}: it rests ${(100 * stays / all).toFixed(0)} % of the time and is down ${(100 * down / all).toFixed(0)} %`);
  }
});

test('steps are as long and as many as have been measured of people', () => {
  // Between 0.58 and 0.63 cm for each step a minute, at every pace one walks at.
  for (let v = 1.0; v <= 2.2; v += 0.1) { const g = gait(v), ratio = g.step / (g.rate * 60) * 100; assert.ok(ratio > 0.58 && ratio < 0.63, `${ratio} at ${v} m/s`); }
  // On the ground for three fifths of the time, walking as one does.
  assert.ok(Math.abs(gait(1.4).down - 0.60) < 0.02);
  // Running it is there for 220 ms at 3.5 m/s and for 183 at 5.
  for (const [v, ms] of [[3.5, 220], [5, 183]]) { const g = gait(v), is = g.down / (g.rate / 2) * 1000; assert.ok(Math.abs(is - ms) < 12, `${is} ms at ${v} m/s`); }
  // And that is what the legs do: seen by where a foot comes to rest.
  for (const v of [1.5, 2.0, 5.4]) {
    const f = new Figure('soldier', { vz: -v }), rests = { L: [], R: [] }, last = {};
    f.run(2).run(6, null, () => { for (const side of ['L', 'R']) { const b = f.sole(side).ball, l = last[side]; if (l && Math.hypot(b[0] - l[0], b[2] - l[2]) < 1e-4 && !(rests[side].length && Math.abs(rests[side][rests[side].length - 1] - b[2]) < 0.05)) rests[side].push(b[2]); last[side] = b; } });
    for (const side of ['L', 'R']) for (let i = 1; i < rests[side].length; i++) { const two = rests[side][i - 1] - rests[side][i]; assert.ok(Math.abs(two / 2 - v / gait(v).rate) < 0.03, `${side} at ${v} m/s: ${(two / 2).toFixed(3)} m`); }
    assert.ok(Math.abs(rests.L.length + rests.R.length - 6 * gait(v).rate) < 2.5, `${rests.L.length + rests.R.length} steps at ${v} m/s`);
  }
});

test('over a kerb, not through it, and his hips do not jump', () => {
  for (const [what, ground, speed, most] of [['up', (x, z) => (z < -2.2 ? 0.14 : 0), 1.5, 0.075], ['down', (x, z) => (z < -2.2 ? 0 : 0.14), 1.5, 0.045], ['up, running', (x, z) => (z < -6.2 ? 0.14 : 0), 5.4, 0.05]]) {
    for (const name of ['jacket', 'soldier', 'machine']) {
      const f = new Figure(name, { ground, vz: -speed });
      let worst = 0, jump = 0, last = null;
      f.run(0.5).run(3.5, null, () => {
        for (const side of ['L', 'R']) for (const p of Object.values(f.sole(side))) worst = Math.max(worst, ground(p[0], p[2]) - p[1]);
        const h = f.joint('pelvis')[1];
        if (last !== null) jump = Math.max(jump, Math.abs(h - last));
        last = h;
      });
      assert.ok(worst < most, `${name} ${what}: ${worst.toFixed(3)} m into it`);
      assert.ok(jump < 0.045, `${name} ${what}: ${jump.toFixed(3)} m in a frame`);
    }
  }
});

test('he stands on the street one sees, which is not quite the one the game goes by', () => dice(5, () => {
  const soles = (f) => ['L', 'R'].map((side) => Math.min(...Object.values(f.sole(side)).map((p) => p[1])));
  /** How low and how high his lower sole gets as he walks. */
  const walks = (name, high) => { const all = []; new Figure(name, { over: () => high, vz: -1.5 }).run(1).run(4, null, (g) => { all.push(Math.min(...soles(g)) - high); }); return [Math.min(...all), Math.max(...all)]; };
  for (const name of ['soldier', 'woman', 'machine', 'brute']) {
    const k = SCALE[name] || 1, plain = new Figure(name).run(2), tall = plain.joint('pelvis')[1], [low, up] = walks(name, 0);
    for (const high of [-0.25, -0.09, 0.12]) {
      const f = new Figure(name, { over: () => high }).run(2), what = `${name}, ${high} m`;
      for (const y of soles(f)) assert.ok(Math.abs(y - high) < 0.015 * k, `${what}: a sole is at ${y.toFixed(3)}`);
      assert.ok(Math.abs(f.joint('pelvis')[1] - high - tall) < 0.03 * k, `${what}: his hips are ${(f.joint('pelvis')[1] - high).toFixed(3)} up, and ${tall.toFixed(3)} elsewhere`);
      // What he holds stays where his hands are.
      const gun = (g) => g.mover.muzzleOf(g.s)[1];
      if (SHAPES[name].gun) assert.ok(Math.abs(gun(f) - high - gun(plain)) < 0.03, `${what}: the end of it is ${(gun(f) - high).toFixed(3)} up, and ${gun(plain).toFixed(3)} elsewhere`);
      // Walking too, and no deeper in it or higher over it than anywhere else.
      const [l, u] = walks(name, high);
      assert.ok(Math.abs(l - low) < 0.012 * k && Math.abs(u - up) < 0.012 * k, `${what}: walking his lower sole is at ${l.toFixed(3)} to ${u.toFixed(3)}, and at ${low.toFixed(3)} to ${up.toFixed(3)} elsewhere`);
      // And there he falls, and does not hang in the air over it.
      const dead = new Figure(name, { over: () => high }).run(1).run(5, (s) => { s.state = STATE.DYING; s.health = 0; });
      const lies = dead.joint('pelvis')[1] - high;
      assert.ok(lies > 0 && lies < 0.35 * k, `${what}: he lies ${lies.toFixed(2)} m up`);
    }
    // It is not known at once, and he comes down to it without a jerk; the same when it gives way.
    for (const [from, to, step] of [[0, -0.09, 0.02], [0, -0.45, 0.10]]) {
      let now = from, last = null, jump = 0;
      const f = new Figure(name, { over: () => now }).run(1.5);
      now = to;
      f.run(1, null, () => { const y = f.joint('pelvis')[1]; if (last !== null) jump = Math.max(jump, Math.abs(y - last)); last = y; });
      for (const y of soles(f)) assert.ok(Math.abs(y - to) < 0.015 * k, `${name}: a sole is at ${y.toFixed(3)} and the street at ${to}`);
      assert.ok(jump < step * k, `${name}: ${jump.toFixed(3)} m in a frame`);
    }
  }
}));

test('who comes up out of the ground comes up on his feet', () => {
  for (const name of ['soldier', 'ghoul', 'machine']) {
    const f = new Figure(name, { rise: 1, state: STATE.ADVANCE }), k = f.s.scale;
    f.run(1.4, (s) => { s.rise = Math.max(0, s.rise - DT); s.y = -1.9 * s.rise * s.rise; }, () => {
      const feet = ['footL', 'footR'].map((b) => f.joint(b)[1]), head = f.joint('head')[1];
      assert.ok(head - Math.max(...feet) > 0.95 * k, `${name}: his head is ${(head - Math.max(...feet)).toFixed(2)} m over his feet`);
      assert.ok(Math.abs(Math.min(...feet) - f.s.y) < 0.2 * k, `${name}: his feet are ${(Math.min(...feet) - f.s.y).toFixed(2)} m off where he is`);
    });
  }
});

test('who falls ends up lying on the ground, all of him on it and nothing in it', () => dice(11, () => {
  let up = 0, all = 0;
  for (const name of ['soldier', 'woman', 'machine', 'brute', 'grunt']) for (let k = 0; k < 24; k++) {
    const a = k / 24 * Math.PI * 2, v = 0.4 + (k % 5) * 0.6, f = new Figure(name, { vz: k % 3 ? -2.3 : 0 }), size = f.s.scale;
    f.run(0.7).run(5, (s) => { if (s.state !== STATE.DYING) { s.state = STATE.DYING; s.health = 0; s.vx = Math.sin(a) * v; s.vz = Math.cos(a) * v; } s.vx *= 0.94; s.vz *= 0.94; });
    const was = f.joint('pelvis'), what = `${name} pushed ${v.toFixed(1)} m/s towards ${(a * DEG).toFixed(0)}`;
    f.run(0.5);
    assert.ok(far(was, f.joint('pelvis')) < 0.02 * size, `${what} still moves`);
    let hi = 0;
    BONES.forEach((bone, i) => {
      if (bone === 'tail' && !f.rig.tail) return;
      const y = f.joint(bone)[1] / size;
      assert.ok(y > 0, `${what}: ${bone} is at ${y.toFixed(3)}`);
      if (bone !== 'gun' && bone !== 'tail') hi = Math.max(hi, y);
      // No joint has come apart.
      const from = f.rig.bones[i].parent;
      if (from && bone !== 'gun') assert.ok(far(f.joint(bone), f.at(from, f.rig.bones[i].a)) < 0.01 * size, `${what}: ${bone} is off ${from}`);
    });
    assert.ok(f.at('head', f.rig.top)[1] / size < 0.42, `${what}: his head is ${(f.at('head', f.rig.top)[1] / size).toFixed(2)} m up`);
    all++; if (hi > 0.24) up++;
  }
  // Whoever burns through as he falls goes on falling, and whoever burns at once stays on his feet.
  const falls = new Figure('soldier').run(1).run(3, (s) => { s.state = STATE.DYING; s.health = 0; s.charred = Math.min(1, s.charred + DT * 3); });
  assert.ok(falls.joint('pelvis')[1] < 0.3, `he stopped ${falls.joint('pelvis')[1].toFixed(2)} m up`);
  const stands = new Figure('soldier').run(1).run(3, (s) => { s.state = STATE.DYING; s.health = 0; s.charred = 1; });
  assert.ok(stands.joint('pelvis')[1] > 0.8, `he is ${stands.joint('pelvis')[1].toFixed(2)} m up`);
  // Somebody may lie there with a knee up, but not everybody.
  assert.ok(up / all < 0.06, `${up} of ${all} have something up`);
}));

test('he goes and looks the way the game says he does', () => {
  // Every figure was drawn with its heading mirrored before this: whoever came
  // at you from the east or the west had his back to you while he shot.
  for (let yaw = -3; yaw < 3.2; yaw += 0.5) {
    const ahead = [-Math.sin(yaw), 0, -Math.cos(yaw)];
    for (const name of ['soldier', 'elder', 'machine', 'brute']) {
      const f = new Figure(name, { yaw, vx: ahead[0] * 1.5, vz: ahead[2] * 1.5 });
      let toes = 0, n = 0, chest = 0;
      f.run(1.5).run(2, null, () => { for (const side of ['L', 'R']) { const s = f.sole(side), d = sub(s.tip, s.heel); toes += dot(d, ahead) / Math.hypot(d[0], d[2]); n++; } chest += dot(f.way('chest', [0, 0, -1]), ahead); });
      assert.ok(toes / n > 0.96 && chest / n * 2 > 0.88, `${name} at ${yaw}: toes ${(toes / n).toFixed(2)}, chest ${(chest / n * 2).toFixed(2)}`);
      // His right hand is on his right.
      assert.ok(dot(sub(f.joint('armR'), f.joint('armL')), [Math.cos(yaw), 0, -Math.sin(yaw)]) > 0.2, `${name} at ${yaw}`);
    }
  }
});

test('he points it at you, and his shots leave the end of it', () => {
  for (const name of ['soldier', 'machine', 'grunt']) for (const up of [-6, 0, 9]) {
    const yaw = 0.6, f = new Figure(name, { state: STATE.FIGHT, yaw, eye: (s) => [s.x - Math.sin(yaw) * 14, 1.7 + up, s.z - Math.cos(yaw) * 14] }).run(2.5);
    const from = f.mover.muzzleOf(f.s), way = f.way('gun', [0, 0, -1]), d = sub(f.eye(f.s), from), off = Math.acos(dot(d, way) / Math.hypot(...d)) * DEG;
    assert.ok(far(from, f.at('gun', SHAPES[name].gun.muzzle)) < 1e-3, name);
    assert.ok(off < 3, `${name} points ${off.toFixed(1)} degrees past you, ${up} m up`);
    // Both hands are on it.
    for (const [side, g] of [['R', 'grip'], ['L', 'fore']]) { const d = far(f.joint('hand' + side), f.at('gun', SHAPES[name].gun[g])) / f.s.scale; assert.ok(d < 0.12, `${name}: ${side} is ${d.toFixed(3)} m off, ${up} m up`); }
  }
  // And a machine has it about where the one of boxes had it, whatever it is doing.
  for (const [state, vz] of [[STATE.FIGHT, 0], [STATE.PATROL, -1.5], [STATE.ADVANCE, -2.3]]) {
    const f = new Figure('machine', { state, vz }).run(2);
    assert.ok(far(f.mover.muzzle, MACHINE_MUZZLE) < 0.16, String(f.mover.muzzle));
  }
});

test('one hits a head where one sees it, and what is under it is not a head', () => {
  const game = new Soldiers({ groundHeight: () => 0, raycast: () => null });
  let who = null;
  game.headOf = (s, into) => who.mover.headOf(s, into);
  for (const name of flesh) for (const [what, speed, state] of [['stands', 0, STATE.PATROL], ['fights', 0, STATE.FIGHT], ['walks', 2.3, STATE.PATROL], ['runs', 5.4, STATE.ADVANCE]]) {
    const yaw = 0.8, f = who = new Figure(name, { yaw, state, vx: -Math.sin(yaw) * speed, vz: -Math.cos(yaw) * speed }).run(1.2);
    game.active = [f.s];
    for (let k = 0; k < 9; k++) {
      f.run(0.05);
      const head = f.at('head', f.rig.top), chest = f.joint('chest');
      for (const turn of [0, 1.2, 3.1]) {
        const eye = [f.s.x - Math.sin(yaw + turn) * 16, 1.7, f.s.z - Math.cos(yaw + turn) * 16], shoot = (at) => { const d = sub(at, eye), l = Math.hypot(...d); return game.raycast(...eye, d[0] / l, d[1] / l, d[2] / l, 60); };
        const a = shoot(head), b = shoot([chest[0], chest[1] - 0.12 * f.s.scale, chest[2]]);
        assert.ok(a && a.core, `${name} ${what}: a shot at his head, seen from ${turn}, is ${a ? 'one at his body' : 'a miss'}`);
        assert.ok(b && !b.core, `${name} ${what}: a shot at his chest, seen from ${turn}, is ${b ? 'one at his head' : 'a miss'}`);
      }
    }
  }
  // Nobody who can say where it is: then it is where it always was.
  game.headOf = null;
  assert.ok(game.raycast(who.s.x, who.s.y + 1.62 * who.s.scale, who.s.z + 10, 0, 0, -1, 30).core);
});

test('nothing anybody does ends in a number that is none', () => dice(5, () => {
  const acts = {
    'charged at': (s, t) => { s.charging = t > 0.4 ? 1 : 0; s.vz = -9; }, 'stunned': (s, t) => { s.stunLeft = t > 0.3 && t < 1.2 ? 1 : 0; }, 'reeling': (s, t) => { s.staggered = t < 1 ? 1 : 0; },
    'held by the throat': (s, t) => { s.held = true; s.y = 0.4; s.lean = Math.sin(t * 9) * 0.1; }, 'thrown': (s) => { s.held = true; s.y = 1.4; s.lean += 0.13; s.vz = 14; s.z += s.vz * DT; },
    'slipping': (s, t) => { s.state = t < 1.3 ? STATE.SLIPPED : STATE.PATROL; }, 'burnt': (s, t) => { s.charred = Math.min(1, t); s.state = STATE.DYING; s.health = 0; },
    'struck': (s, t) => { s.hitFlash = t % 0.5 < 0.1 ? 1 : 0; s.meleeLeft = 1 - t % 1; s.fireLeft = 1.5 - t % 1.5; }, 'somewhere else at once': (s, t) => { if (Math.abs(t - 1) < DT / 2) s.x += 400; },
    'on the phone': (s) => { s.phoneLeft = 2; }, 'in a time that stands still': null,
  };
  for (const name of flesh) for (const [what, act] of Object.entries(acts)) {
    const f = new Figure(name);
    f.run(2, act, () => { for (let i = 0; i < f.out.length; i++) if (!Number.isFinite(f.out[i])) assert.fail(`${name} ${what}: ${BONES[Math.floor(i / 12)]} at ${f.t.toFixed(2)} s`); });
    if (!act) { const was = f.out.slice(); f.mover.step(f.s, f.rig, { dt: 0, ground: f.ground, size: 1, manner: SHAPES[name].manner, eye: null, gun: SHAPES[name].gun || null }, f.out, 0); was.forEach((v, i) => assert.ok(Math.abs(v - f.out[i]) < 1e-3, `${name} moves while nothing does`)); }
    assert.ok(far(f.joint('pelvis'), [f.s.x, f.s.y, f.s.z]) < 1.9 * f.s.scale, `${name} ${what} is where he is`);
  }
}));
