// How every car stands, what the card is told of it and which net it gets:
// src/render/carpark.js, with a card that only writes down what it is given.

import test from 'node:test';
import assert from 'node:assert/strict';

import { Carpark, CAR_ROW, MARK_UNIT } from '../../src/render/carpark.js';
import { coach, formOf, NETS } from '../../src/render/coach.js';
import { COACHES, dress, TAXI_PAINT } from '../../src/game/coaches.js';
import { CARRIES, MARKS, MARKED, FLAT, LOST } from '../../src/shaders/cars.js';
import { freshDamage } from '../../src/game/dents.js';

const SORTS = Object.keys(COACHES), nets = SORTS.flatMap((s) => NETS.map((_, l) => coach(s, l)));

/** A card with units, buffers and draws, and everything else a shrug. */
function card() {
  let ids = 0, unit = 0, bound = null, first = 0;
  const on = {}, draws = [], sheets = [], known = {
    TEXTURE0: 1000, ARRAY_BUFFER: 1, FLOAT: 5, SHORT: 6,
    createTexture: () => ({ id: ++ids }), createVertexArray: () => ({ id: ++ids }), createBuffer: () => ({ id: ++ids }),
    activeTexture: (u) => { unit = u - 1000; },
    bindTexture: (_, t) => { on[unit] = t; },
    bindBuffer: (what, b) => { if (what === 1) bound = b; },
    bufferSubData: (_, _o, data, _f, n) => { if (bound) bound.data = data.slice(0, n); },
    texSubImage2D: (_t, _l, _x, _y, w, h, _f, _k, data) => { on[unit].data = data.slice(); on[unit].size = [w, h]; },
    vertexAttribPointer: (at, _n, _t, _z, _s, offset) => { if (at === 4) first = offset / 4 / CAR_ROW; },
    drawElementsInstanced: (_m, count, _t, _o, n) => draws.push({ count, rows: Array.from({ length: n }, (_, i) => bound.data.slice((first + i) * CAR_ROW, (first + i + 1) * CAR_ROW)) }),
    drawArraysInstanced: (_m, _f, n, many) => sheets.push({ n, many }),
  };
  return { gl: new Proxy(known, { get: (o, k) => (k in o ? o[k] : /^[A-Z]/.test(k) ? k : () => {}) }), on, draws, sheets };
}
/** A program that keeps what it is told. */
const program = () => { const said = {}, p = { said }; for (const f of ['int', 'vec4v', 'mat4', 'float']) p[f] = (name, ...v) => { said[name] = v; return p; }; p.use = () => p; return p; };
/** Somebody at a place who sees everything with a negative z. */
const eye = (x = 0, z = 0) => ({ position: [x, 1.7, z], frustum: { containsAabb: (x0, y0, z0) => z0 < 0 } });

function park(cars = [], ready = true) {
  const c = card(), p = new Carpark(c.gl, true);
  if (ready) for (const n of nets) p.keep(n);
  p.parked = () => cars;
  return { ...c, p };
}
let born = 0;
const still = (x, z, more = {}) => freshDamage({ x, y: 0, z, yaw: 0, index: ++born, dead: false, blown: false, flat: false, knock: null, ...dress((born * 0.6180339) % 1), ...more });
const moving = (x, z, more = {}) => freshDamage({ type: 'car', alive: true, health: 300, x, y: 0, z, yaw: 0, pitch: 0, roll: 0, paint: 1, seed: (++born * 0.7548776) % 1, hitFlash: 0, ...more });
/** The numbers of a row by what they are. */
const told = (r) => ({ x: r[0], y: r[1], z: r[2], turned: r[3], nose: r[4], over: r[5], spin: r[6], steer: r[7], up: r[8], dip: r[9], sway: r[10], tyres: r[11], paint: [r[12], r[13], r[14]], seed: r[16], plate: r[17], row: r[18], bits: r[19], burnt: r[20], glow: r[21], broke: r[22], dent: [...r.slice(24, 28)], past: [...r.slice(28, 36)] });
const rows = (draws) => draws.flatMap((d) => d.rows.map(told));
const near = (a, b, by = 1e-5) => Math.abs(a - b) <= by;
const sun = (r, x = 0, z = 0) => [1 / r, 0, 0, 0, 0, 0, 0.01, 0, 0, 1 / r, 0, 0, -x / r, -z / r, 0, 1];

test('until there is a net of every sort nobody is drawn, and it makes them itself if nobody else does', () => {
  const { p, draws } = park([still(0, -10)], false);
  let frames = 0;
  while (!p.ready && frames < 60) { p.update([], eye(), frames++ / 60); if (!p.ready) assert.equal(p.draw(program()), 0); }
  assert.equal(frames, SORTS.length, 'the coarse one of every sort is made first');
  p.update([], eye(), 1);
  assert.equal(p.draw(program()), 1);
  // The finer ones come after, and a car takes the best there is.
  const count = draws[0].count;
  for (let i = 0; i < 30; i++) p.update([], eye(), 1 + i / 60);
  assert.equal(p.left, 0);
  draws.length = 0; p.draw(program());
  assert.ok(draws[0].count > count * 10);
});

test('parked or driving, those of a sort that are about as far off are one draw, and nobody is drawn who is not seen', () => {
  const cars = [still(0, -14, dress(0.2)), still(3, -15, dress(0.2)), still(6, -16, dress(0.2)), still(0, 12, dress(0.2)), still(0, -5, dress(0.2)), still(0, -900)];
  const v = moving(-4, -15, { seed: 0.2, paint: 1 });
  const { p, draws } = park(cars), prog = program();
  p.update([v, moving(1, -9, { alive: false }), { type: 'bus', alive: true, x: 0, y: 0, z: -9 }], eye(), 0);
  assert.equal(p.stats.cars, 6);
  assert.equal(p.stats.seen, 5);
  assert.equal(p.draw(prog), 2);
  assert.deepEqual(draws.map((d) => d.rows.length), [1, 4], 'the near one first, in the finest net');
  assert.ok(draws[0].count > draws[1].count);
  assert.equal(p.stats.tris, draws.reduce((n, d) => n + d.count / 3 * d.rows.length, 0));
  assert.ok(p.inSight);
  assert.deepEqual(prog.said.uForm[0], formOf(dress(0.2).sort));
  // What it is told of each is that one's own.
  const all = rows(draws), one = all.find((r) => r.x === 3);
  assert.deepEqual([one.z, one.seed, one.plate], [-15, Math.fround(0.2), dress(0.2).plate]);
  assert.ok(one.paint.every((c, i) => near(c, dress(0.2).paint.rgb[i])));
  // The way it is turned is the other way round for the shader.
  cars[0].yaw = 0.7; p.update([v], eye(), 0.1); draws.length = 0; p.draw(prog);
  assert.ok(near(rows(draws).find((r) => r.x === 0 && r.z === -14).turned, -0.7));
  // Without the one that moves nothing is told how it moves.
  p.update([], eye(), 0.2);
  assert.equal(p.inSight, false);
});

test('how fine it is goes by how far off, and it does not change back and forth at the edge', () => {
  const car = still(0, 0, { y: 1.7 }), { p } = park([car]);
  p.reach = [10, 25, 60, 500];
  const at = (d) => { p.update([], eye(0, d), 0); return p.lookOf(car).level; };
  assert.deepEqual([400, 60.5, 59, 26, 24, 11, 9].map(at), [3, 3, 2, 2, 1, 1, 0]);
  assert.deepEqual([10.5, 11.1, 11.3, 10.5, 27.5, 28.5, 66, 68].map(at), [0, 0, 1, 1, 1, 2, 2, 3]);
  at(501);
  assert.equal(p.stats.cars, 0);
});

test('the card can ask where a car was a frame ago', () => {
  const v = moving(0, -20), { p, draws } = park([still(4, -12)]), frame = (t) => { p.update([v], eye(), t); draws.length = 0; p.draw(program()); return rows(draws).find((r) => r.bits & CARRIES.MOVES); };
  const first = frame(0);
  assert.deepEqual(first.past.map((q) => +q.toFixed(4)), [first.x, first.y, first.z, first.turned, first.nose, first.over, first.spin, first.steer].map((q) => +q.toFixed(4)), 'new here, it has not come from anywhere');
  v.z -= 0.2; v.yaw = 0.05;
  const next = frame(1 / 60);
  assert.ok(near(next.past[2], first.z) && near(next.past[3], first.turned) && near(next.past[6], first.spin), 'then where it was');
  assert.ok(near(next.z, -20.2) && near(next.turned, -0.05));
  // A vehicle that is another car now does not fly across the street.
  Object.assign(v, { seed: 0.9111, x: 40, z: -44 });
  const other = frame(2 / 60);
  assert.ok(near(other.past[0], 40) && near(other.past[2], -44));
  // Nor does one that was too far off to be looked after for a while.
  v.x = 9000; p.update([v], eye(), 3 / 60);
  v.x = 10; const back = frame(4 / 60);
  assert.ok(near(back.past[0], 10));
});

test('it stands on its four wheels: on a kerb it leans, uphill its nose is up, and a wheel does not hang into a hole', () => {
  const sort = { ...dress(0.2) }, form = formOf(sort.sort), wide = 2 * (form[1] - 0.12);
  const kerb = still(0, -10, sort), { p, draws } = park([kerb]), look = () => { p.frame += 40; p.update([], eye(), 0); draws.length = 0; p.draw(program()); return rows(draws)[0]; };
  p.ground = (x) => (x > 0 ? 0.12 : 0);
  let r = look();
  assert.ok(near(r.y, 0.06) && near(r.over, Math.atan2(0.12, wide)) && near(r.nose, 0), `${r.y} ${r.over}`);
  // Whoever shoots at it is told, or the hole is where nobody aimed.
  assert.deepEqual(p.stands(kerb).map((v) => +v.toFixed(4)), [0.06, 0, +Math.atan2(0.12, wide).toFixed(4)]);
  assert.deepEqual(p.stands(still(3, -9)), [0, 0, 0], 'and one that nobody has drawn yet stands as the game has it');
  // The other way round the kerb is on its left.
  kerb.yaw = Math.PI; r = look();
  assert.ok(near(r.over, -Math.atan2(0.12, wide)));
  // Along a slope that rises towards negative z, the way it faces.
  kerb.yaw = 0; p.ground = (x, z) => -(z + 10) * 0.1; r = look();
  assert.ok(near(r.nose, Math.atan(0.1), 1e-4) && near(r.over, 0) && near(r.y, 0, 0.02), `${r.nose}`);
  // A crater under one wheel.
  p.ground = (x, z) => (x > 0 && z < -10 ? -5 : 0); r = look();
  assert.ok(r.y > -0.2 && Math.abs(r.nose) < 0.1 && Math.abs(r.over) < 0.15);
  // One that is far off stands where the game has it.
  const far = still(0, -200, { y: 0.4 }), { p: q, draws: d } = park([far]);
  q.ground = () => { throw new Error('nobody asks'); };
  q.update([], eye(), 0); q.draw(program());
  assert.ok(near(rows(d)[0].y, 0.4));
  assert.deepEqual(q.stands(far), [0, 0, 0]);
  // And one that is driving, over a pavement at first and then through the air.
  const { p: m } = park(), v = moving(0, -10, { y: 0.02 });
  m.ground = () => 0.12;
  m.update([v], eye(), 0);
  assert.ok(near(m.stands(v)[0], 0.10), `${m.stands(v)}`);
  v.airborne = true; v.pitch = 0.2; v.roll = -0.1;
  m.update([v], eye(), 0.02);
  assert.deepEqual(m.stands(v), [0, 0.2, -0.1]);
});

test('the wheels turn as far as it goes and steer the way it turns, its nose dips when it brakes and it leans out of a bend', () => {
  const v = moving(0, -20, { seed: 0.2 }), { p } = park(), form = formOf(p.lookOf(v).sort), k = p.lookOf(v);
  let t = 0, yaw = 0;
  const go = (speed, turn, seconds) => { for (let i = 0; i < seconds * 60; i++) { t += 1 / 60; yaw += turn / 60; v.yaw = yaw; v.x -= Math.sin(yaw) * speed / 60; v.z -= Math.cos(yaw) * speed / 60; p.update([v], eye(v.x, v.z + 5), t); } };
  p.update([v], eye(), 0);
  const from = k.spin;
  go(10, 0, 1);
  assert.ok(near(k.spin - from, -10 / form[6], 0.01), `${k.spin - from} for ten metres`);
  assert.ok(near(k.steer, 0, 0.002) && near(k.out[1], 0, 0.02));
  // A left turn is a growing yaw: the front wheels go left, the body to the right.
  go(10, 0.5, 1);
  assert.ok(near(k.steer, Math.atan(0.5 * (form[5] - form[4]) / 10), 0.02), `${k.steer}`);
  const bend = k.out[2];
  assert.ok(bend < -0.005 && k.blink > 0 === k.steer > 0.16);
  go(10, -0.5, 1.5);
  assert.ok(k.out[2] > 0.005 && k.steer < -0.05);
  go(10, 0, 1);
  // From ten to nought in a second and a half.
  let low = 0;
  for (let s = 10; s > 0; s -= 10 / 90) { go(s, 0, 1 / 60); low = Math.min(low, k.out[1]); }
  assert.ok(low < -0.012, `its nose goes down by ${low}`);
  assert.ok(k.brake > 0, 'and it shows that behind');
  go(0, 0, 2);
  assert.ok(near(k.out[1], 0, 0.002) && k.brake === 0, 'and then it stands');
  // Backwards they turn the other way.
  const stood = k.spin; go(-3, 0, 1);
  assert.ok(near(k.spin - stood, 3 / form[6], 0.02));
});

test('what it carries: lamps, a driver, brake lights, a sign on the roof', () => {
  const bits = (more) => { const { p, draws } = park(), v = moving(0, -9, more); p.update([v], eye(), 0); p.draw(program()); return rows(draws)[0].bits; };
  assert.equal(bits({}) & (CARRIES.LAMPS | CARRIES.DRIVER | CARRIES.TAXI | CARRIES.BRAKE), 0, 'one that somebody has left');
  assert.equal(bits({ occupied: true }) & (CARRIES.LAMPS | CARRIES.DRIVER), CARRIES.LAMPS | CARRIES.DRIVER);
  assert.equal(bits({ traffic: { stalled: 0 } }) & CARRIES.LAMPS, CARRIES.LAMPS);
  assert.equal(bits({ traffic: { stalled: 3 } }) & CARRIES.LAMPS, 0, 'an EMP puts them out');
  assert.equal(bits({ ai: { brake: true } }) & CARRIES.LAMPS, CARRIES.LAMPS);
  assert.equal(bits({ paint: TAXI_PAINT }) & CARRIES.TAXI, CARRIES.TAXI);
  assert.equal(bits({ occupied: true, health: 0 }) & (CARRIES.LAMPS | CARRIES.DRIVER), 0);
  const { p, draws } = park([still(0, -9)]); p.update([], eye(), 0); p.draw(program());
  assert.equal(rows(draws)[0].bits & CARRIES.MOVES, 0, 'a parked one does not move');
});

test('it burns, then it is a shell on its rims, and flat if something has driven over it', () => {
  const car = still(0, -9), { p, draws } = park([car]); let t = 0;
  const run = (seconds) => { for (let i = 0; i < seconds * 20; i++) p.update([], eye(), t += 0.05); draws.length = 0; p.draw(program()); return rows(draws)[0]; };
  let r = run(1);
  assert.deepEqual([r.burnt, r.glow, r.tyres], [0, 0, 1]);
  car.dead = true; r = run(1);
  assert.ok(r.burnt > 0.1 && r.burnt < 0.3 && r.glow === 1 && r.tyres === 1, 'the paint goes first');
  r = run(20);
  assert.ok(near(r.burnt, 0.55), 'and it does not get further than that until it goes up');
  car.blown = true; car.broke = 255; r = run(3);
  assert.ok(r.burnt === 1 && r.tyres === 0 && r.y < -0.05 && r.broke === 255, 'no tyres, so it is lower');
  car.flat = true; r = run(0.1);
  assert.equal(r.broke, 255 + FLAT);
  // One that was wrecked before you came is a wreck at once.
  const old = still(0, -9, { dead: true, blown: true }), { p: q, draws: d } = park([old]);
  q.update([], eye(), 0); q.draw(program());
  assert.equal(rows(d)[0].burnt, 1);
  // A new game.
  Object.assign(car, { dead: false, blown: false, flat: false, broke: 0 });
  r = run(0.1);
  assert.deepEqual([r.burnt, r.glow, r.tyres, r.broke], [0, 0, 1, 0]);
});

test('the wheel that was blown off is missing, and the car hangs over that corner', () => {
  const every = Object.values(CARRIES).reduce((a, b) => a | b, 0);
  assert.ok(every < LOST && Object.values(CARRIES).every((b) => Number.isInteger(Math.log2(b))), 'nothing else is where that is written');
  for (const lost of [-1, 0, 1, 2, 3]) {
    const car = still(0, -9, { lost }), { p, draws } = park([car]); let t = 0;
    const run = (seconds) => { for (let i = 0; i < seconds * 20; i++) p.update([], eye(), t += 0.05); draws.length = 0; p.draw(program()); return rows(draws)[0]; };
    const whole = run(1);
    assert.ok(whole.bits < LOST && whole.dip === 0 && whole.sway === 0);
    car.dead = true;
    assert.ok(run(5).bits < LOST, 'as long as it only burns it has them all');
    car.blown = true;
    const r = run(4);
    assert.equal(Math.floor(r.bits / LOST), lost + 1);
    assert.equal(r.bits % LOST, whole.bits % LOST, 'and the rest it carries is what it was');
    // Nose up is over nought, and so is the right side: coach.js has them one to four, right and left in front, right and left behind.
    if (lost < 0) assert.ok(r.dip === 0 && r.sway === 0);
    else assert.ok(Math.sign(r.dip) === (lost < 2 ? -1 : 1) && Math.sign(r.sway) === (lost & 1 ? 1 : -1), `${lost}: ${r.dip} ${r.sway}`);
    Object.assign(car, { dead: false, blown: false });
    assert.ok(run(0.1).bits < LOST);
  }
  // One that drove goes the same way, once it has gone up and not before.
  const v = moving(0, -9, { seed: 0.1 }), { p, draws } = park([]), lost = dress(0.1).lost;
  assert.ok(lost >= 0);
  const at = (time) => { draws.length = 0; p.update([v], eye(), time); p.draw(program()); return rows(draws)[0]; };
  assert.ok(at(0).bits < LOST);
  Object.assign(v, { health: 0, dying: 2 });
  assert.ok(at(0.1).bits < LOST, 'burning');
  v.blown = true;
  assert.equal(Math.floor(at(0.2).bits / LOST), lost + 1);
});

test('a hole is where the shot went in, a car has so many and there are so many cars with any', () => {
  const a = still(0, -9), { p, on, draws } = park([a]);
  p.update([], eye(), 0); p.draw(program());
  assert.equal(rows(draws)[0].row, -1);
  p.mark(a, 3, 0.5, 0.7, 0.012);
  p.update([], eye(), 0.1); draws.length = 0; p.draw(program());
  assert.equal(rows(draws)[0].row, 0);
  assert.deepEqual(on[MARK_UNIT].size, [MARKS, MARKED]);
  assert.deepEqual([...on[MARK_UNIT].data.slice(0, 4)].map((v) => +v.toFixed(3)), [0.5, 0.7, 3, 0.012]);
  // The oldest go when there is no room for more.
  for (let i = 0; i < MARKS; i++) p.mark(a, 0, i, 0.5, 0.1);
  assert.equal(p.marks[0], MARKS - 1);
  assert.equal(p.marks[4], 0);
  const others = Array.from({ length: MARKED }, () => still(5, -9));
  for (const o of others) p.mark(o, 1, 0, 0.5, 0.1);
  assert.equal(p.lookOf(a).row, -1, 'its row is somebody else\'s now');
  assert.equal(p.lookOf(others[MARKED - 1]).row, 0);
  assert.equal(p.marks[2], 1);
  assert.ok(p.marks.slice(4, MARKS * 4).every((v) => v === 0), 'without what was in it');
  p.mend(others[3]);
  assert.equal(p.lookOf(others[3]).row, -1);
  p.clear();
  assert.ok(p.marks.every((v) => v === 0) && p.rows.every((r) => r === null));
});

test('a blow rocks it, and it comes to rest', () => {
  const car = still(0, -9), { p } = park([car]), k = p.lookOf(car);
  p.update([], eye(), 0);
  car.knock = [0.3, 0.2, 0.7]; let most = 0, t = 0;
  for (let i = 0; i < 40; i++) { p.update([], eye(), t += 1 / 60); most = Math.max(most, Math.abs(k.out[2])); }
  assert.equal(car.knock, null);
  assert.ok(most > 0.01 && most <= 0.12, `${most}`);
  for (let i = 0; i < 200; i++) p.update([], eye(), t += 1 / 60);
  assert.ok(Math.abs(k.out[2]) < 0.002);
  // However hard, it stays on its wheels.
  car.knock = [9, 9, 9];
  for (let i = 0; i < 20; i++) { p.update([], eye(), t += 1 / 60); assert.ok(k.out.every((v) => Math.abs(v) <= 0.12), `${k.out}`); }
});

test('into a map of the shadows go those who stand in it, seen or not, and coarser the further it reaches', () => {
  const cars = [still(0, -6, dress(0.2)), still(0, 7, dress(0.2)), still(0, -70, dress(0.2)), still(60, 0, dress(0.2))], { p, draws } = park(cars), sort = dress(0.2).sort;
  p.reach = [9, 26, 80, 600];
  p.update([], eye(), 0);
  const count = (l) => coach(sort, l).count, cast = (r, which) => { draws.length = 0; const n = p.shade(program(), sun(r), which); assert.equal(n, draws.length); return draws.map((d) => [d.count, d.rows.map((q) => q[2]).sort((a, b) => a - b)]); };
  assert.deepEqual(cast(11, 2), [[count(0), [-6, 7]]], 'right round you as they are');
  assert.deepEqual(cast(90, 0), [[count(2), [-70, -6, 0, 7]]], 'in the wide one no finer than one needs');
  assert.deepEqual(cast(90, 1), [[count(3), [-70, -6, 0, 7]]]);
  assert.deepEqual(cast(3, 2), []);
  // Half a car's length out of it still throws a shadow into it.
  assert.deepEqual(cast(5, 2).map((q) => q[1]), [[-6, 7]]);
  assert.equal(park([]).p.shade(program(), sun(11), 0), 0);
});

test('there is a dark place under every car one sees near by, but not under one in the air', () => {
  const v = moving(2, -12), { p, sheets } = park([still(0, -9), still(0, 9), still(0, -200)]);
  p.update([v], eye(), 0);
  assert.equal(p.darken(program()), 1);
  assert.deepEqual(sheets, [{ n: 4, many: 2 }]);
  const d = p.dark.data, form = formOf(p.lookOf(v).sort);
  assert.deepEqual([d[0], d[2]], [2, -12]);
  assert.ok(near(d[6], form[1]) && near(d[7], form[0]), 'as wide and as long as it is');
  v.airborne = true; p.update([v], eye(), 0.1); sheets.length = 0; p.darken(program());
  assert.deepEqual(sheets, [{ n: 4, many: 1 }]);
  p.parked = () => []; p.update([], eye(), 0.2);
  assert.equal(p.darken(program()), 0);
});
