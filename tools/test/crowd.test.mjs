// Who is drawn in which shape and in which row of the bones, and what the card
// is told of a frame ago: src/render/crowd.js, with a card that only writes
// down what it is given.

import test from 'node:test';
import assert from 'node:assert/strict';

import { Crowd, BONE_UNIT, PAST_UNIT } from '../../src/render/crowd.js';
import { Actors } from '../../src/render/actors.js';
import { BONES, LEVELS } from '../../src/render/rigs.js';
import { body } from '../../src/render/bodies.js';
import { KIND, ROW } from '../../src/shaders/people.js';

/** A card with units, textures and draws, and everything else a shrug. */
function card() {
  let ids = 0, unit = 0;
  const on = {}, uploads = [], draws = [], known = {
    TEXTURE0: 1000,
    createTexture: () => ({ id: ++ids }), createVertexArray: () => ({ id: ++ids }), createBuffer: () => ({ id: ++ids }),
    activeTexture: (u) => { unit = u - 1000; },
    bindTexture: (_, t) => { on[unit] = t; },
    texSubImage2D: (_t, _l, _x, _y, w, h, _f, _k, data) => { on[unit].rows = h; on[unit].data = data.slice(0, w * h * 4); uploads.push(on[unit]); },
    drawElementsInstanced: (_m, count, _t, _o, n) => draws.push({ count, n, now: on[BONE_UNIT], past: on[PAST_UNIT] }),
  };
  const gl = new Proxy(known, { get: (o, k) => (k in o ? o[k] : /^[A-Z]/.test(k) ? k : () => {}) });
  return { gl, on, uploads, draws };
}
/** A program that keeps what it is told. */
const program = () => { const said = {}, p = { said }; for (const f of ['int', 'vec4', 'mat4', 'float']) p[f] = (name, ...v) => { said[name] = v; return p; }; p.use = () => p; return p; };
/** Somebody who looks towards negative z from nought, and sees everything there. */
const camera = { position: [0, 1.7, 0], frustum: { containsAabb: (x0, y0, z0) => z0 < 0 } };
let born = 0;
const man = (z, more = {}) => ({ x: (++born % 7) - 3, y: 0, z, yaw: 0, vx: 0, vz: 0, state: 0, alive: true, health: 100, lean: 0, roll: 0, rise: 0, charred: 0, hitFlash: 0, scale: 1, who: 0.1, seed: born / 1000, ...more });
/** A crowd that has these shapes. */
function crowdWith(shapes) {
  const c = card(), crowd = new Crowd(c.gl, true);
  for (const id of shapes) { const [name, level] = id.split(':'); crowd._keep(body(name, +level)); }
  return { ...c, crowd };
}
/** The way into a map of the shadows that is so many metres wide to either side of x and z, with the sun straight above. */
const sun = (r, x = 0, z = 0) => [1 / r, 0, 0, 0, 0, 0, 0.01, 0, 0, 1 / r, 0, 0, -x / r, -z / r, 0, 1];
/** What the card was told of a row. */
const row = (t, i) => { const o = i * ROW * 4 + BONES.length * 12, d = t.data; return { x: d[o], y: d[o + 1], z: d[o + 2], was: d[o + 3], flash: d[o + 4], charred: d[o + 5], kind: d[o + 6], seed: d[o + 9] }; };
const same = (a, b) => Math.abs(a - b) < 1e-6;

test('they stand where the street is drawn, and are told how far that is from where the game has them', () => {
  const { crowd } = crowdWith(['soldier:2']), s = man(-5), feet = () => ['footL', 'footR'].map((b) => crowd.movers.get(s).jointOf(s, b)[1]);
  for (let i = 0; i < 40; i++) crowd.update([s], camera, i / 60);
  const before = feet(), hips = () => crowd.movers.get(s).jointOf(s, 'pelvis')[1], stood = hips();
  crowd.ground = () => 0.12; crowd.over = (x, z) => (x === s.x && z === s.z ? 0.12 : 9);
  for (let i = 40; i < 120; i++) crowd.update([s], camera, i / 60);
  feet().forEach((y, i) => assert.ok(Math.abs(y - before[i] - 0.12) < 0.004, `${before[i]} and then ${y}`));
  assert.ok(Math.abs(hips() - stood - 0.12) < 0.012, `his hips are ${hips().toFixed(3)} up, and were ${stood.toFixed(3)}`);
});

test('until there is a shape for somebody he is left to the men of boxes', () => {
  const { crowd } = crowdWith([]), all = [man(-5), man(-9, { machine: true })];
  assert.deepEqual(crowd.update(all, camera, 0), all);
  crowd._keep(body('soldier', 2));
  assert.deepEqual(crowd.update(all, camera, 0.1), [all[1]]);
  assert.equal(crowd.stats.people, 1);
  // And a dead one is nobody's.
  all[0].alive = false;
  assert.deepEqual(crowd.update(all, camera, 0.2), [all[1]]);
  assert.equal(crowd.stats.people, 0);
});

test('those in one shape are one draw, whoever is behind you is not drawn but throws a shadow', () => {
  const { crowd, draws } = crowdWith(['soldier:2', 'jacket:2']);
  const all = [man(-5), man(-6, { civilian: true }), man(4), man(-7), man(-8, { civilian: true }), man(6, { civilian: true })];
  crowd.update(all, camera, 0);
  assert.equal(crowd.draw(program()), 2);
  assert.deepEqual(draws.map((d) => d.n).sort(), [2, 2]);
  assert.equal(crowd.stats.tris, 2 * body('soldier', 2).count / 3 + 2 * body('jacket', 2).count / 3);
  draws.length = 0;
  assert.equal(crowd.shade(program(), sun(30)), 2);
  assert.deepEqual(draws.map((d) => d.n).sort(), [3, 3]);
  // The seen ones of a shape come first, or the wrong ones would be drawn.
  const t = draws[0].now;
  for (const g of crowd.groups) for (let i = 0; i < g.count; i++) assert.equal(row(t, g.first + i).z < 0, i < g.seen);
  assert.equal(crowd.update([], camera, 1).length, 0);
  assert.equal(crowd.draw(program()), 0);
});

test('into a map of the shadows go those who stand in it, and in the large one everybody is a coarse shape', () => {
  const { crowd } = crowdWith(['soldier:0', 'soldier:1', 'soldier:2']), counts = [0, 1, 2].map((l) => body('soldier', l).count);
  crowd.reach = [100, 200];
  const all = [-4, -9, -30, -34, -60, 5].map((z) => man(z, { x: 0 }));
  crowd.update(all, camera, 0);
  assert.equal(crowd.groups.length, 1);
  const cast = (light, near) => {
    const drawn = [], prog = program(), gl = { ...crowd.gl, bindVertexArray() {}, drawElementsInstanced: (_m, count, _t, _o, n) => drawn.push({ count, from: prog.said.uFirst[0], n }), activeTexture() {}, bindTexture() {} }, real = crowd.gl;
    crowd.gl = gl;
    const draws = crowd.shade(prog, light, near);
    crowd.gl = real;
    assert.equal(draws, drawn.length);
    const where = drawn.flatMap((d) => Array.from({ length: d.n }, (_, i) => crowd.data[(d.from + i) * ROW * 4 + BONES.length * 12 + 2]));
    return { where: where.sort((a, b) => a - b), counts: new Set(drawn.map((d) => d.count)) };
  };
  const near = cast(sun(12), true), wide = cast(sun(80), false);
  assert.deepEqual(near.where, [-9, -4, 5], 'whoever is in it, and those behind you too');
  assert.deepEqual([...near.counts], [counts[1]], 'one coarser than he is drawn');
  assert.deepEqual(wide.where, [-60, -34, -30, -9, -4, 5]);
  assert.deepEqual([...wide.counts], [counts[2]]);
  // Half of him is enough, and one who stands beside it is not in it.
  assert.deepEqual(cast(sun(10, 0, 6), true).where, [-4, 5]);
  assert.deepEqual(cast(sun(8, 40, 0), true).where, []);
  // A brute is larger, and further off as well.
  const { crowd: large } = crowdWith(['tyrant:2']);
  large.update([man(-14, { x: 0, demon: 'tyrant', dspec: { code: 4 }, scale: 3.5 })], camera, 0);
  assert.equal(large.shade(program(), sun(10), false), 1);
  assert.equal(large.shade(program(), sun(7), false), 0);
  // So far off nobody would miss it.
  crowd.reach = [8, 14];
  crowd.update(all, camera, 0.1);
  assert.deepEqual(cast(sun(80), false).where, [-34, -30, -9, -4, 5]);
});

test('the card can ask where anybody was a frame ago, whatever row he has now', () => {
  const { crowd, draws, uploads } = crowdWith(['soldier:2', 'jacket:2', 'machine:2']);
  let all = Array.from({ length: 12 }, (_, i) => man(-4 - i * 0.7, i % 3 === 1 ? { civilian: true } : i % 3 === 2 ? { machine: true } : {}));
  let before = new Map(), looked = null, asked = 0, fresh = 0;
  for (let f = 0; f < 40; f++) {
    // They walk about, change places in the list, come and go, and one is born again in the place of another.
    for (const s of all) { s.x += Math.sin(s.seed * 99) * 0.03; s.z += Math.cos(s.seed * 77) * 0.03; }
    if (f % 3 === 1) all.push(all.shift());
    if (f % 5 === 2) all = all.slice(1);
    if (f % 5 === 4) all.push(man(-6 - f * 0.1));
    if (f % 7 === 6) Object.assign(all[2], { seed: 0.5 + f / 1000, x: 2 });
    crowd.update(all, camera, f / 60);
    // Now and then a frame is not looked at, and is as if it had not been.
    if (f % 11 === 10) continue;
    crowd.draw(program());
    const { now, past } = draws[draws.length - 1];
    assert.equal(now, uploads[uploads.length - 1]);
    assert.notEqual(now, past);
    if (looked) assert.equal(past, looked);
    const here = new Map();
    for (let i = 0; i < all.length; i++) {
      const r = row(now, i), old = before.get(r.seed);
      here.set(r.seed, r);
      if (!old) { assert.equal(r.was, -1, `${r.seed} has only just come, in frame ${f}`); fresh++; continue; }
      asked++;
      const w = row(past, r.was);
      assert.ok(same(w.seed, r.seed) && same(w.x, old.x) && same(w.z, old.z), `row ${i} in frame ${f} was row ${r.was}`);
    }
    before = here; looked = now;
  }
  assert.ok(asked > 300 && fresh > 15, `${asked} asked, ${fresh} fresh`);
});

test('how fine a shape is goes by how far off he is and how large, and he does not change to and fro', () => {
  const { crowd } = crowdWith([0, 1, 2].map((l) => `soldier:${l}`).concat([0, 1, 2].map((l) => `tyrant:${l}`)));
  crowd.reach = [13, 34];
  const at = (z, more) => { const s = man(z, { x: 0, ...more }); crowd.update([s], camera, 0); return crowd.groups[0].mesh.level; };
  assert.deepEqual([at(-5), at(-20), at(-60)], [0, 1, 2]);
  assert.equal(at(-30, { demon: 'tyrant', dspec: { code: 4 }, scale: 3.5 }), 0, 'somebody that large is near at thirty metres');
  // One who goes to and fro across the line changes once and not every time.
  const s = man(-12, { x: 0 });
  let changes = 0, last = null;
  for (let i = 0; i < 200; i++) { s.z = -13 - Math.sin(i * 0.3) * 0.6; crowd.update([s], camera, i / 60); const l = crowd.groups[0].mesh.level; if (last !== null && l !== last) changes++; last = l; }
  assert.ok(changes <= 1, `${changes} changes`);
  // What is not there yet is stood in for by the nearest there is.
  const poor = crowdWith(['soldier:2']).crowd;
  poor.update([man(-3)], camera, 0);
  assert.equal(poor.groups[0].mesh.level, 2);
  assert.equal(LEVELS.length, 3);
});

test('whoever burns shows what is in him, in the same place and in the same pose', () => {
  const { crowd, uploads } = crowdWith(['soldier:2', 'bones:1']), s = man(-6), m = man(-7, { machine: true, charred: 1 });
  for (const [f, c] of [0, 0.1, 0.4, 0.6].entries()) { s.charred = c; crowd.update([s, m], camera, f / 60); crowd.draw(program()); }
  const t = uploads[uploads.length - 1], rows = [0, 1].map((i) => row(t, i)), inside = rows.find((r) => r.kind === KIND.bones), outside = rows.find((r) => r.kind === KIND.soldier);
  assert.equal(t.rows, 2, 'and a machine has none in it');
  assert.ok(inside && outside && inside.x === outside.x && inside.z === outside.z && inside.was === outside.was && inside.was >= 0);
  assert.ok(same(inside.charred, 0.6));
  s.charred = 0.1;
  crowd.update([s], camera, 1);
  assert.equal(uploads[uploads.length - 1].rows, 1, 'not before there is a hole to see it through');
});

test('shapes are made by somebody else, the coarse one first and one at a time', () => {
  const asked = [], real = globalThis.Worker;
  let hand = null;
  globalThis.Worker = class { constructor() { hand = this; } postMessage(m) { asked.push(`${m.name}:${m.level}`); } terminate() {} };
  try {
    const { gl } = card(), crowd = new Crowd(gl), s = man(-4), answer = () => { const [name, level] = asked[asked.length - 1].split(':'); hand.onmessage({ data: { ...body(name, 2), name, level: +level } }); };
    assert.deepEqual(crowd.update([s], camera, 0), [s]);
    assert.deepEqual(asked, ['soldier:2']);
    assert.ok(!crowd.ready());
    answer();
    assert.deepEqual(crowd.update([s], camera, 0.1), []);
    assert.deepEqual(asked, ['soldier:2', 'soldier:0']);
    answer();
    crowd.update([s], camera, 0.2);
    assert.ok(crowd.ready());
    // Who may turn up is made while nobody waits, with his bones.
    crowd.expected = ['machine', 'soldier'];
    for (let i = 0; i < 12; i++) { crowd.done = -Infinity; const n = asked.length; crowd.update([], camera, 0.3 + i / 60); if (asked.length > n) answer(); }
    assert.deepEqual(asked.slice(2), ['machine:2', 'machine:1', 'soldier:1', 'machine:0', 'bones:1']);
    // If that somebody is gone the men of boxes stay, and nobody waits for him.
    hand.onerror();
    crowd.expected = [];
    const m = man(-4, { civilian: true });
    assert.deepEqual(crowd.update([m], camera, 2), [m]);
    assert.deepEqual(crowd.queue, []);
    assert.equal(crowd.asked, null);
  } finally { globalThis.Worker = real; }
});

test('the men of boxes look where they go as well', () => {
  const data = new Float32Array(24 * 12), s = man(-5, { yaw: 1.1 });
  const { gl } = card(), me = { gl, soldier: { instData: data, instanceCount: 0 }, crowd: { update: (l) => l } };
  Actors.prototype.updateSoldiers.call(me, [s], camera, 0);
  assert.equal(me.soldier.instanceCount, 1);
  // The shader turns the other way round than the game does: see updateVehicles.
  assert.ok(Math.abs(data[3] + 1.1) < 1e-6, String(data[3]));
});
