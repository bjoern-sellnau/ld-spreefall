// What flies off a machine that goes up, and how it comes to lie: the sheet
// metal and the wheel in src/game/gibs.js, and their shapes in
// src/render/actors.js.

import test from 'node:test';
import assert from 'node:assert/strict';

import { Gibs, SCRAP, WHEEL } from '../../src/game/gibs.js';
import { COACHES, SHEETS, IVORY, TAXI_PAINT, dress, sheetOf } from '../../src/game/coaches.js';
import { buildScrapMesh, buildWheelMesh, SCRAPS } from '../../src/render/actors.js';

/** A street that is so high, with a wall across it if there is one. */
const street = (high = () => 0, wall = null) => ({
  groundHeight: (x, z) => high(x, z),
  raycast: (x, y, z, dx, dy, dz, far) => (wall && dx > 0 && x < wall && x + dx * far >= wall ? { kind: 'wall', x: wall, y, z, nx: -1, ny: 0, nz: 0 } : null),
});
const run = (gibs, seconds, each) => { for (let i = 0; i < seconds * 60; i++) { gibs.update(1 / 60); if (each) each(i / 60); } };
/** How far up its flat side looks, one way or the other. */
const flat = (g) => Math.abs(Math.cos(g.roll) * Math.cos(g.pitch));
const near = (a, b, by) => Math.abs(a - b) <= by;

test('a machine that goes up throws its own metal about, and every piece of it comes to lie flat', () => {
  const gibs = new Gibs(street()), paint = SHEETS.findIndex((q) => q.name === 'red');
  assert.equal(gibs.scrap(0, 1, 0, paint, 40, 1), 40);
  assert.equal(gibs.count, 40);
  let highest = 0;
  run(gibs, 1, () => { for (const g of gibs.active) highest = Math.max(highest, g.y); });
  assert.ok(highest > 2 && highest < 7, `up to ${highest.toFixed(1)} m`);
  run(gibs, 9);
  const far = gibs.active.map((g) => Math.hypot(g.x, g.z)), sizes = gibs.active.map((g) => g.scale * 0.55).sort((a, b) => a - b);
  for (const g of gibs.active) {
    assert.equal(g.part, SCRAP + paint);
    assert.ok(g.resting && flat(g) > 0.99, `at rest ${g.resting}, ${flat(g).toFixed(2)}`);
    assert.ok(near(g.y, 0.08 * g.scale, 0.02), `${g.y.toFixed(3)} for one of ${g.scale.toFixed(2)}`);
    assert.ok(!g.body && !g.wet, 'nobody bleeds');
  }
  assert.ok(Math.max(...far) < 16 && Math.max(...far) > 4, `the furthest at ${Math.max(...far).toFixed(1)} m`);
  assert.ok(sizes[20] < 0.58 && sizes[39] < 0.95, `half of them under ${sizes[20].toFixed(2)} m, the largest ${sizes[39].toFixed(2)}`);
  assert.equal(new Set(gibs.active.map((g) => g.shape)).size, SCRAPS.length, 'some of each shape');
  run(gibs, 50);
  assert.equal(gibs.count, 0, 'and it goes in the end');
});

test('the air holds a sheet back, so a light piece does not fly as far as a stone', () => {
  const gibs = new Gibs(street(() => -100)), sheet = gibs._metal(SCRAP, 0, 0, 0, 14, 0, 0, 0.5, 0, 0.2), stone = gibs._metal(SCRAP, 0, 0, 0, 14, 0, 0, 0.5, 0, 0.2);
  stone.wide = 0;
  run(gibs, 1);
  assert.ok(near(stone.x, 14, 0.01) && sheet.x > 6 && sheet.x < 11, `${sheet.x.toFixed(1)} m against ${stone.x.toFixed(1)}`);
  assert.ok(sheet.y > stone.y, 'and it comes down later');
});

test('on its edge it stands higher than it lies, and it falls over', () => {
  const gibs = new Gibs(street()), g = gibs._metal(SCRAP, 0, 0.1, 0, 0, 0, 0, 1, 0, 0.24);
  g.pitch = Math.PI / 2 - 0.05; g.roll = 0;
  gibs.update(1 / 60);
  assert.ok(near(g.y, 0.24, 0.01), `${g.y.toFixed(3)}`);
  run(gibs, 2);
  assert.ok(g.resting && flat(g) > 0.99 && near(g.y, 0.08, 0.02));
});

test('what lies on the pavement lies on the one that is drawn', () => {
  const gibs = new Gibs(street()), asked = [];
  gibs.over = (x, z) => { asked.push([x, z]); return x > 0 ? 0.12 : 0; };
  for (const x of [-3, 3]) gibs._metal(SCRAP, x, 2, 0, 0, 0, 0, 0.5, 0, 0.1).pitch = 0;
  gibs.update(1 / 60);
  assert.equal(asked.length, 0, 'nobody asks as long as it is in the air');
  run(gibs, 5);
  const [a, b] = gibs.active;
  assert.ok(near(a.y, 0.04, 0.012) && near(b.y, 0.16, 0.012), `${a.y.toFixed(3)} and ${b.y.toFixed(3)}`);
});

test('a wheel rolls the way it goes, as fast as it turns, and lies down where it stops', () => {
  const gibs = new Gibs(street()), g = gibs.wheel(0, 0.5, 0, 6, 0.5, 4);
  // Off its hub it can topple in the air: this one does not.
  g.spinX = g.spinY = 0;
  let rolled = 0;
  run(gibs, 1.5, () => {
    const speed = Math.hypot(g.vx, g.vz);
    if (g.vy !== 0 || speed < 1.3) return;
    const axle = [Math.sin(g.yaw), Math.cos(g.yaw)];
    assert.ok(near(g.y, 0.32, 0.004), `on its tread at ${g.y.toFixed(3)}`);
    assert.ok(Math.abs(axle[0] * g.vx + axle[1] * g.vz) / speed < 1e-6, 'its axle is across the way it goes');
    assert.ok(near(-g.spinZ * 0.32, speed, speed * 0.02), `${(-g.spinZ * 0.32).toFixed(2)} m/s at its rim and ${speed.toFixed(2)} on the road`);
    rolled++;
  });
  assert.ok(rolled > 30, `${rolled} steps`);
  run(gibs, 10);
  assert.ok(g.resting && g.part === WHEEL && flat(g) > 0.99 && near(g.y, 0.08, 0.02));
  assert.ok(Math.hypot(g.x, g.z) > 5, `${Math.hypot(g.x, g.z).toFixed(1)} m on`);
});

test('a wall stops it', () => {
  const gibs = new Gibs(street(() => 0, 4));
  for (let i = 0; i < 20; i++) gibs._metal(SCRAP, 0, 3, i, 15, 2, 0, 0.6, 10, 0.14);
  run(gibs, 8);
  for (const g of gibs.active) assert.ok(g.x < 4 && g.resting, `${g.x.toFixed(2)}`);
});

test('a bumper comes off in one long piece, along the car, and does not fly over the houses', () => {
  const gibs = new Gibs(street());
  gibs.bumper(0, 0.45, 0, 3, { x: 0, z: -1 }, 1.2);
  assert.equal(gibs.count, 3);
  const [long] = gibs.active.slice().sort((a, b) => b.scale - a.scale);
  assert.ok(near(long.scale * SCRAPS[long.shape].long, 1.5, 0.15), `${(long.scale * SCRAPS[long.shape].long).toFixed(2)} m`);
  assert.equal(long.yaw, 1.2);
  let high = 0;
  run(gibs, 6, () => { for (const g of gibs.active) high = Math.max(high, g.y); });
  assert.ok(high < 1.2, `${high.toFixed(2)} m up`);
  for (const g of gibs.active) assert.ok(g.resting && g.z < 0.2 && Math.hypot(g.x, g.z) < 4);
});

test('the next thing out of the same slot is not flat any more', () => {
  const gibs = new Gibs(street());
  gibs.scrap(0, 1, 0, 0, 30);
  gibs.clear();
  gibs.rubble(0, 4, 0, 2, 5, 1);
  gibs.burst(0, 0, 0, { x: 1, y: 0, z: 0 }, 1);
  gibs.bones(0, 0, 0, { x: 1, y: 0, z: 0 }, 1);
  gibs.spall(0, 1, 0, 1, 0, 0, 4);
  assert.ok(gibs.count > 10);
  for (const g of gibs.active) assert.equal(g.wide, 0, `part ${g.part}`);
});

test('the metal is painted like what it came off', () => {
  const name = (what) => SHEETS[sheetOf(what)].name;
  for (let i = 0; i < 60; i++) {
    const seed = (i * 0.618 + 0.2) % 1, d = dress(seed);
    assert.equal(name({ x: 0, z: 0, ...d }), d.paint.name);
    assert.equal(name({ type: 'car', seed, paint: 1 }), d.paint.name);
  }
  assert.equal(name({ type: 'car', seed: 0.3, paint: TAXI_PAINT }), IVORY.name);
  assert.deepEqual(['jeep', 'tank', 'heli', 'bus', 'jet'].map((type) => name({ type })), ['olive', 'olive', 'dark green', 'bus yellow', 'light grey']);
  assert.equal(name(null), 'steel');
  assert.equal(name({ type: 'nobody knows' }), 'steel');
  assert.ok(SCRAP + SHEETS.length <= WHEEL, 'and no paint has the number of the wheel');
});

/** Triangles of a mesh as corners, the way they are wound, and the way they say they face. */
function triangles(m) {
  const at = (i) => ({ p: m.v.slice(i * 8, i * 8 + 3), n: m.v.slice(i * 8 + 3, i * 8 + 6), part: m.v[i * 8 + 6] }), out = [];
  for (let i = 0; i < m.i.length; i += 3) {
    const [a, b, c] = [at(m.i[i]), at(m.i[i + 1]), at(m.i[i + 2])], u = b.p.map((v, q) => v - a.p[q]), v = c.p.map((w, q) => w - a.p[q]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n);
    out.push({ corners: [a, b, c], n: n.map((q) => q / l), area: l / 2, part: a.part });
  }
  return out;
}
const box = (m) => [0, 1, 2].map((q) => { let a = Infinity, b = -Infinity; for (let i = q; i < m.v.length; i += 8) { a = Math.min(a, m.v[i]); b = Math.max(b, m.v[i]); } return [a, b]; });

test('a piece of bodywork is a sheet: paint on one side of it, bare on the other, and flat enough to lie there', () => {
  const steel = SCRAP + SHEETS.findIndex((q) => q.name === 'steel');
  for (let s = 0; s < SCRAPS.length; s++) {
    const m = buildScrapMesh(s), all = triangles(m), out = all.filter((t) => t.part === 0), back = all.filter((t) => t.part === steel);
    assert.equal(out.length, back.length); assert.equal(out.length + back.length, all.length);
    for (const t of all) for (const c of t.corners) {
      assert.ok(near(Math.hypot(...c.n), 1, 1e-6));
      assert.ok(c.n[0] * t.n[0] + c.n[1] * t.n[1] + c.n[2] * t.n[2] > 0.5, 'it faces the way it is wound');
    }
    assert.ok(out.reduce((a, t) => a + t.area * t.n[1], 0) > 0.05, 'the paint is on top');
    const [x, y, z] = box(m), long = Math.max(x[1] - x[0], z[1] - z[0]);
    assert.ok(long > 0.4 && long < 0.9 && y[1] - y[0] < long * 0.4 && y[0] > -0.12, `${long.toFixed(2)} by ${(y[1] - y[0]).toFixed(2)}, from ${y[0].toFixed(2)}`);
  }
});

test('a wheel is as large as the ones it could be from, and looks like one from both sides', () => {
  const m = buildWheelMesh(), [x, y, z] = box(m), radii = Object.values(COACHES).map((c) => c.tyre[0]), wide = Object.values(COACHES).map((c) => c.tyre[1]);
  assert.ok(x[1] > Math.min(...radii) - 0.01 && x[1] < Math.max(...radii) + 0.01 && near(x[1], z[1], 0.002) && near(-x[0], x[1], 0.002), `${x[1].toFixed(3)} m`);
  assert.ok(near(y[1] - y[0], 0.2, 0.02) && y[1] - y[0] > Math.min(...wide) - 0.02 && near(-y[0], y[1], 1e-6), 'and its axle stands up');
  for (const up of [1, -1]) {
    const seen = {};
    for (const t of triangles(m)) if (t.n[1] * up > 0.5) seen[t.part] = (seen[t.part] || 0) + t.area;
    assert.ok(Object.keys(seen).length >= 3 && seen[32] > 0.03, `rubber, rim and what is behind it: ${JSON.stringify(seen)}`);
  }
});
