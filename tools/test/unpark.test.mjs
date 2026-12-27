// The parked cars come out of the tiles they were baked into: src/engine/unpark.js,
// on a street built by the builder's own hand.

import test from 'node:test';
import assert from 'node:assert/strict';

import { town, plan, GROUND } from './town.mjs';
import { parkedCar, bench, streetBin, lampPost, groundPolygon } from '../geometry.mjs';
import { seedAt } from '../../src/engine/unpark.js';
import { VERTEX_STRIDE, POS_SCALE, MAT, FACADE_FLAG } from '../../src/shared/constants.js';
import { dress, hullOf, COACHES } from '../../src/game/coaches.js';
import { toLocal } from '../../src/game/dents.js';

/** As tools/build-world.mjs puts one down: its boxes, four walls round it, and a line in the list. */
function park({ mesh, collision, cars }, x, z, yaw, listed = true) {
  parkedCar(mesh, x, GROUND, z, yaw, { seed: Math.round(x * 7 + z) & 255 });
  const c = Math.cos(yaw), s = Math.sin(yaw), at = (a, b) => [x + c * a + s * b, z - s * a + c * b];
  const ring = [at(-0.89, -2.15), at(0.89, -2.15), at(0.89, 2.15), at(-0.89, 2.15)];
  ring.forEach((a, i) => { const b = ring[(i + 1) % 4]; collision.push({ x1: a[0], z1: a[1], x2: b[0], z2: b[1], base: GROUND, top: GROUND + 1.5 }); });
  if (listed) cars.push([Math.round(x * 100) / 100, Math.round(z * 100) / 100, Math.round(yaw * 100) / 100]);
}
const EAST = Math.PI / 2, SLOPE = Math.atan2(100, 60);
/** Three on a road that runs east, one of them across the edge of a tile, and two on one that runs at an angle. */
const PLACES = [[50, 63.4, EAST], [100.6, 56.6, EAST], [150, 63.4, EAST], [60 + 60 * 0.8575 / 100 * 3.4, 144 - 0.5145 * 3.4 * 1.7, SLOPE], [96, 169.5, SLOPE]];
const street = (listed) => town((t) => {
  // And one that crosses the first, nearer to the car there than its own.
  t.roads.push({ pts: [10, 60, 190, 60], w: 7 }, { pts: [20, 120, 120, 180], w: 7 }, { pts: [47, 100, 47, 20], w: 6 });
  t.house(44, 66, 58, 78);
  // All the things there are at a kerb, as near to a car as they get.
  bench(t.mesh, 150, GROUND, 65.2, 0);
  streetBin(t.mesh, 47.2, GROUND, 63.4);
  lampPost(t.mesh, 100.6, GROUND, 55.2, 0);
  // One that stands on what goes over the street there, straight above a car.
  streetBin(t.mesh, 150, GROUND + 4.5, 63.4);
  // A patch in the road, all of it under one of them.
  groundPolygon(t.mesh, plan(49.4, 63.1, 50.6, 63.7), [], MAT.ASPHALT, () => GROUND, { lift: 0.03, seed: 2, flags: FACADE_FLAG.NO_WINDOWS });
  for (const p of PLACES) park(t, ...p, listed);
}, 2);

/** Every triangle of a town that is one, by where in the bytes it is. */
function triangles(w) {
  const out = new Map();
  w.tiles.forEach((rec, t) => {
    if (!rec || !rec.iCount) return;
    const v = rec.view, size = rec.i32 ? 4 : 2, [ox, oz] = w.tileOrigin(t);
    for (let i = 0; i < rec.iCount; i += 3) {
      const id = [0, 1, 2].map((k) => { const o = rec.iOff + (i + k) * size; return rec.i32 ? v.getUint32(o, true) : v.getUint16(o, true); });
      if (id[0] === id[1] || id[1] === id[2]) continue;
      out.set(`${t}:${i}`, id.map((k) => { const o = rec.vOff + k * VERTEX_STRIDE; return [v.getInt16(o, true) / POS_SCALE + ox, v.getInt16(o + 2, true) / POS_SCALE, v.getInt16(o + 4, true) / POS_SCALE + oz]; }));
    }
  });
  return out;
}

test('the boxes are gone, forty triangles a car, and nothing else is', () => {
  const was = triangles(street(false)), w = street(true), now = triangles(w), cars = w.districts.get('town').parked;
  assert.equal(cars.length, PLACES.length);
  const gone = [...was.keys()].filter((k) => !now.has(k));
  assert.equal(gone.length, PLACES.length * 40);
  for (const [k, t] of now) assert.deepEqual(t, was.get(k));
  // All of what has gone stood in the box of a car, and over the street.
  for (const k of gone) {
    for (const [x, y, z] of was.get(k)) {
      const l = cars.map((c) => toLocal(c, x, y, z)).find((q) => Math.abs(q.x) < 0.95 && Math.abs(q.z) < 2.2);
      assert.ok(l && y > GROUND && y < GROUND + 1.5, `${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}`);
    }
  }
  assert.equal(w.tiles.reduce((n, r) => n + ((r && r.struck) || 0), 0), PLACES.length * 40);
});

test('the walls round it are as long, as wide and as high as the car that is there now', () => {
  const before = street(false), w = street(true), all = (world) => world.tiles.flatMap((r, t) => { const s = r ? world.segments(t) : [], out = []; for (let i = 0; i < s.length; i += 6) out.push([...s.slice(i, i + 6)]); return out; });
  const was = all(before), now = all(w);
  assert.equal(now.length, was.length, 'as many walls as there were');
  let moved = 0;
  for (const car of w.districts.get('town').parked) {
    const H = hullOf(car.sort), mine = now.filter((s) => s[5] - s[4] < 3 && [0, 2].every((k) => Math.hypot(s[k] - car.x, s[k + 1] - car.z) < 3));
    assert.ok(mine.length >= 4, `${mine.length} walls round one at ${car.x}`);
    for (const s of mine) {
      for (const k of [0, 2]) {
        const l = toLocal(car, s[k], 0, s[k + 1]);
        assert.ok(Math.abs(Math.abs(l.x) - H.W / 2) < 0.03 && Math.abs(Math.abs(l.z) - H.L / 2) < 0.03, `a ${car.sort} has a corner at ${l.x.toFixed(2)}, ${l.z.toFixed(2)}`);
      }
      assert.ok(Math.abs(s[4] - GROUND) < 0.05 && Math.abs(s[5] - GROUND - H.H) < 0.05);
      moved++;
    }
    // From the road one runs into it where it begins, and shoots over it where it ends.
    const c = Math.cos(car.yaw), s = Math.sin(car.yaw), from = [car.x - c * 4, car.z + s * 4];
    const hit = w.raycast(from[0], GROUND + 0.7, from[1], c, 0, -s, 8);
    assert.ok(hit && Math.abs(hit.t - (4 - H.W / 2)) < 0.05, `${car.sort}: ${hit && hit.t}`);
    const over = w.raycast(from[0], GROUND + H.H + 0.15, from[1], c, 0, -s, 4 + H.W / 2);
    assert.ok(!over || over.t > 4 + H.W / 2 - 0.01, `${car.sort} is no higher than it is`);
  }
  // The house has its walls where it had them.
  const others = (list) => list.filter((s) => s[5] - s[4] > 3).map((s) => s.join());
  assert.deepEqual(others(now), others(was));
  assert.ok(moved >= PLACES.length * 4);
});

test('it faces the way one drives on its side of the road, and stands on the street', () => {
  const cars = street(true).districts.get('town').parked, turned = (a, b) => Math.abs(((a - b) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
  // One goes along (-sin yaw, -cos yaw): east on the south side of a road, west on the north side.
  const forward = cars.map((c) => [-Math.sin(c.yaw), -Math.cos(c.yaw)]);
  assert.ok(forward[0][0] > 0.99 && forward[2][0] > 0.99, 'on the south side');
  assert.ok(forward[1][0] < -0.99, 'on the north side');
  for (const c of cars) {
    assert.ok(Math.min(turned(c.yaw, c.a), turned(c.yaw, c.a + Math.PI)) < 0.01, 'along the road');
    assert.ok(Math.abs(c.y - GROUND) < 0.04, `${c.y}`);
    // The road is on its left.
    const pts = c.a === 1.57 ? [10, 60, 190, 60] : [20, 120, 120, 180], ux = pts[2] - pts[0], uz = pts[3] - pts[1], l = ux * ux + uz * uz;
    const t = ((c.x - pts[0]) * ux + (c.z - pts[1]) * uz) / l, q = toLocal(c, pts[0] + ux * t, 0, pts[1] + uz * t);
    assert.ok(q.x < -1, `the middle of the road is ${q.x.toFixed(1)} to its right`);
  }
});

test('which car it is goes by where it stands, so it is the same one when it comes back', () => {
  const [a, b] = [street(true), street(true)].map((w) => w.districts.get('town').parked);
  assert.deepEqual(a, b);
  for (const c of a) {
    const d = dress(seedAt(c.x, c.z));
    assert.deepEqual([c.sort, c.paint, c.plate, c.seed], [d.sort, d.paint, d.plate, d.seed]);
    assert.ok(COACHES[c.sort] && !c.taxi);
  }
  const all = new Set();
  for (let i = 0; i < 4000; i++) { const s = seedAt(i * 3.17 - 6000, i * -1.31); assert.ok(s >= 0 && s < 1); all.add(s); }
  assert.ok(all.size > 3990, 'no two places are the same car');
  assert.notEqual(seedAt(10, 20), seedAt(20, 10));
  assert.notEqual(seedAt(10, 20), seedAt(-10, 20));
});

test('a street without a car is left alone', () => {
  const w = town((t) => { t.house(20, 20, 40, 40); bench(t.mesh, 50, GROUND, 50, 0); });
  assert.deepEqual(w.districts.get('town').parked, []);
  assert.ok(w.tiles.every((r) => !r || !r.struck));
});
