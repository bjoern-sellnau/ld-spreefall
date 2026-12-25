// Which car a car is, what is on its plates, the box the game has for it, and
// where a line meets it: src/game/coaches.js.

import test from 'node:test';
import assert from 'node:assert/strict';

import { COACHES, PAINTS, IVORY, TAXI_PAINT, dress, carOf, plateOf, hullOf, meets, dice } from '../../src/game/coaches.js';
import { coach, COACH_REACH } from '../../src/render/coach.js';
import { zoneOf } from '../../src/game/dents.js';

const SORTS = Object.keys(COACHES);
/** Numbers as src/engine/unpark.js and the vehicles have them, all over from nought to one. */
const seeds = (n) => Array.from({ length: n }, (_, i) => (i * 0.6180339887 + 0.137) % 1);

test('there are as many of each sort and of each colour on the street as the counts say', () => {
  const many = 24000, sorts = {}, paints = {}, sum = (list) => list.reduce((a, q) => a + q.share, 0);
  for (const s of seeds(many)) { const d = dress(s); sorts[d.sort] = (sorts[d.sort] || 0) + 1; paints[d.paint.name] = (paints[d.paint.name] || 0) + 1; assert.equal(d.taxi, false); }
  const of = (list, got, by) => {
    const all = sum(list);
    for (const q of list) assert.ok(Math.abs((got[q.name] || 0) / many - q.share / all) < by, `${q.name}: ${((got[q.name] || 0) / many * 100).toFixed(1)} % and not ${(q.share / all * 100).toFixed(1)}`);
  };
  of(SORTS.map((name) => ({ name, share: COACHES[name].share })), sorts, 0.012);
  of(PAINTS, paints, 0.012);
  assert.ok(Math.abs(sum(PAINTS) - 1) < 1e-9 && Math.abs(sum(SORTS.map((n) => COACHES[n])) - 1) < 1e-9);
});

test('a car is the same one whenever it is asked for, and another number is another car', () => {
  for (const s of seeds(50)) assert.deepEqual(dress(s), dress(s));
  const all = new Set(seeds(400).map((s) => { const d = dress(s); return [d.sort, d.paint.name, d.plate, d.rim.toFixed(4)].join(); }));
  assert.equal(all.size, 400);
  const a = dice(0.25), b = dice(0.25), c = dice(0.2500001), row = [a(), a(), a()];
  assert.deepEqual([b(), b(), b()], row);
  assert.notDeepEqual([c(), c(), c()], row);
  for (const u of row) assert.ok(u >= 0 && u < 1);
});

test('three cars out of four lose a wheel when they go up, any of the four, and always the same one', () => {
  const lost = { '-1': 0, 0: 0, 1: 0, 2: 0, 3: 0 }, many = 8000;
  for (const s of seeds(many)) lost[dress(s).lost]++;
  assert.equal(Object.keys(lost).length, 5);
  for (const w of [0, 1, 2, 3]) assert.ok(Math.abs(lost[w] / many - 0.19) < 0.02, `${w}: ${lost[w]}`);
  assert.equal(dress(0.31).lost, dress(0.31).lost);
});

test('one that drives keeps what it is, one that is parked brings it along, and a taxi is ivory', () => {
  const v = { seed: 0.42, paint: 1 }, d = carOf(v);
  assert.equal(carOf(v), d);
  assert.deepEqual({ ...d }, dress(0.42));
  v.paint = TAXI_PAINT;
  const taxi = carOf(v);
  assert.notEqual(taxi, d);
  assert.equal(taxi.taxi, true);
  // A vehicle is used again for another car, and for one that is no taxi.
  v.seed = 0.43;
  assert.equal(carOf(v).seed, 0.43);
  v.paint = 0;
  assert.equal(carOf(v).taxi, false);
  const parked = { x: 1, z: 2, ...dress(0.9) };
  assert.equal(carOf(parked), parked);
  const sorts = new Set();
  for (const s of seeds(200)) { const t = dress(s, true); assert.equal(t.paint, IVORY); sorts.add(t.sort); }
  assert.ok(sorts.has('estate') && sorts.has('van') && !sorts.has('small'), [...sorts].join());
});

test('a plate is one Berlin could give out, and the number the card gets says the same', () => {
  const texts = new Set();
  for (const s of seeds(6000)) {
    const { text, code } = plateOf(s), [, a, b, n] = /^B-([A-Z])([A-Z]) ([1-9]\d{3})$/.exec(text) || [];
    assert.ok(a, text);
    for (const w of [a, b]) assert.ok(!'IOQ'.includes(w), `${text}: a letter one takes for a figure`);
    assert.ok(!['HJ', 'KZ', 'NS', 'SA', 'SS', 'SD', 'IS'].includes(a + b), text);
    // As the shader takes it apart, and small enough to come through a float whole.
    assert.equal(String.fromCharCode(65 + code % 26, 65 + Math.floor(code / 26) % 26) + (Math.floor(code / 676) + 1000), a + b + n, text);
    assert.ok(Number.isInteger(code) && code >= 0 && Math.fround(code) === code);
    texts.add(text);
  }
  assert.ok(texts.size > 5800, `${texts.size} different ones among 6000`);
});

test('the box of a sort is its own, with the glass where its windows begin', () => {
  for (const name of SORTS) {
    const h = hullOf(name), c = COACHES[name];
    assert.deepEqual([h.L, h.W, h.H], [c.L, c.W, c.H]);
    assert.ok(h.glass > 0.9 && h.glass < h.H - 0.4, `${name}: ${h.glass}`);
    // The engine is under the bonnet, ahead of the windscreen.
    assert.ok(h.engine[2] < c.cabin.front[0] - c.L / 2 && h.engine[2] > -c.L / 2 && h.engine[1] < h.glass, name);
    assert.equal(hullOf(name), h);
  }
  assert.ok(hullOf('van').glass > hullOf('suv').glass && hullOf('suv').glass > hullOf('compact').glass);
});

/** Where a line first meets the net itself. */
function struck(net, o, d) {
  let best = Infinity;
  const { p, order } = net;
  for (let t = 0; t < order.length; t += 3) {
    const a = order[t] * 3, b = order[t + 1] * 3, c = order[t + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const hx = d[1] * vz - d[2] * vy, hy = d[2] * vx - d[0] * vz, hz = d[0] * vy - d[1] * vx, det = ux * hx + uy * hy + uz * hz;
    if (Math.abs(det) < 1e-12) continue;
    const sx = o[0] - p[a], sy = o[1] - p[a + 1], sz = o[2] - p[a + 2], u = (sx * hx + sy * hy + sz * hz) / det;
    if (u < 0 || u > 1) continue;
    const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux, v = (d[0] * qx + d[1] * qy + d[2] * qz) / det;
    if (v < 0 || u + v > 1) continue;
    const k = (vx * qx + vy * qy + vz * qz) / det;
    if (k > 0 && k < best) best = k;
  }
  return best;
}
/** The bodywork alone: no wheels, no mirrors, nothing under it. */
function bodywork(name) {
  const b = coach(name, 1), s = new Int16Array(b.corners), p = new Float32Array(b.points * 3), order = [];
  for (let i = 0; i < b.points; i++) for (let k = 0; k < 3; k++) p[i * 3 + k] = s[i * 8 + k] / 32767 * COACH_REACH;
  for (let t = 0; t < b.count; t += 3) if (s[b.order[t] * 8 + 3] <= 3) order.push(b.order[t], b.order[t + 1], b.order[t + 2]);
  return { p, order };
}

test('a line meets a car where one sees it, and on the side it came from', () => {
  for (const name of SORTS) {
    const net = bodywork(name), H = hullOf(name), u = dice(0.31);
    const off = [];
    let lost = 0;
    for (let i = 0; i < 260; i++) {
      // From somewhere round it towards somewhere in it, at the height one shoots from.
      const a = u() * Math.PI * 2, o = [Math.cos(a) * 4, 0.6 + u() * 1.6, Math.sin(a) * 4];
      const to = [(u() - 0.5) * H.W * 0.7, 0.35 + u() * (H.H - 0.5), (u() - 0.5) * H.L * 0.85], l = Math.hypot(to[0] - o[0], to[1] - o[1], to[2] - o[2]);
      const d = [0, 1, 2].map((k) => (to[k] - o[k]) / l), k = struck(net, o, d), hit = meets(name, o, d);
      if ((k < 6) !== !!hit) { lost++; continue; }
      if (!hit) continue;
      const far = Math.hypot(hit.at[0] - o[0], hit.at[1] - o[1], hit.at[2] - o[2]);
      off.push(Math.abs(far - k));
      // A side it says is one the shot can have come from.
      if (hit.side >= 0) assert.ok([d[2] > 0, d[2] < 0, d[0] > 0, d[0] < 0][hit.side], `${name}: side ${hit.side} from ${d.map((v) => v.toFixed(2))}`);
    }
    off.sort((a, b) => a - b);
    const n = off.length, half = off[n >> 1], most = off[Math.floor(n * 0.95)];
    assert.ok(n > 200 && lost < 8, `${name}: ${lost} of ${n} are not there for one of the two`);
    // One that only grazes it may go on for a while for one of them.
    assert.ok(half < 0.025 && most < 0.10, `${name}: half of them are ${(half * 100).toFixed(1)} cm off or more, one in twenty ${(most * 100).toFixed(1)}`);
  }
});

test('over the bonnet there is nothing, a door is a side and the roof is none', () => {
  for (const name of SORTS) {
    const H = hullOf(name), c = COACHES[name];
    const right = meets(name, [3, 0.7, 0], [-1, 0, 0]);
    assert.equal(right.side, 3);
    assert.ok(Math.abs(right.at[0] - H.W / 2) < 0.04, name);
    assert.equal(meets(name, [-3, 0.7, 0], [1, 0, 0]).side, 2);
    assert.equal(meets(name, [0, 0.5, -4], [0, 0, 1]).side, 0);
    assert.equal(meets(name, [0, 0.5, 4], [0, 0, -1]).side, 1);
    assert.equal(meets(name, [0.2, 4, 0], [0, -1, 0]).side, -1, `${name}: the roof`);
    // Down onto the roof from in front it is still the roof, and the windscreen is in front.
    const roof = [0.1, H.H + 0.6, c.doors[1] - c.L / 2 - 0.45];
    assert.equal(meets(name, roof, [0, -0.8, 0.6]).side, -1, `${name}: the roof from in front`);
    assert.equal(meets(name, [0.1, H.glass + 0.18, -5], [0, 0, 1]).side, 0, `${name}: the windscreen`);
    // Across it, over the bonnet and under the top of the box.
    assert.equal(meets(name, [3, H.H - 0.12, -c.L / 2 + 0.35], [-1, 0, 0]), null, name);
    assert.equal(meets(name, [3, H.H + 0.2, 0], [-1, 0, 0]), null, name);
    // The same names for the sides as the dents have.
    for (const [o, d] of [[[3, 0.7, 0.2], [-1, 0, 0]], [[0.1, 0.5, -4], [0, 0, 1]]]) { const q = meets(name, o, d); assert.equal(q.side, zoneOf(H, q.at[0], q.at[2])); }
  }
});
