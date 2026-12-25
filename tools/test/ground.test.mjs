// The street round a hole: cut fine enough to bend, and nowhere torn.

import test from 'node:test';
import assert from 'node:assert/strict';

import { Lattice } from '../../src/game/lattice.js';
import { Cutter } from '../../src/game/cut.js';
import { dig, edgeFor, fineGround } from '../../src/game/ground.js';
import { tileMesh } from '../../src/engine/world.js';
import { craterProfile } from '../../src/shared/crater.js';
import { FACADE_FLAG, MAT, POS_SCALE, VERTEX_STRIDE } from '../../src/shared/constants.js';
import { town, GROUND } from './town.mjs';

const site = (x, z, craterRadius, depth) => ({ x, z, y: GROUND, craterRadius, depth, level: 1, shown: 1 });

/** Every triangle of street in a tile, in the world's own metres. */
function street(world, t) {
  const m = tileMesh(world.tiles[t]), v = m.view, [ox, oz] = world.tileOrigin(t), out = [];
  for (let i = 0; i < m.iCount; i += 3) {
    const o = [0, 1, 2].map((k) => m.vOff + (m.i32 ? v.getUint32(m.iOff + (i + k) * 4, true) : v.getUint16(m.iOff + (i + k) * 2, true)) * VERTEX_STRIDE);
    if (!(v.getUint8(o[2] + 17) & FACADE_FLAG.GROUND)) continue;
    out.push(o.map((q) => [v.getInt16(q, true) / POS_SCALE + ox, v.getInt16(q + 2, true) / POS_SCALE, v.getInt16(q + 4, true) / POS_SCALE + oz, v.getUint8(q + 16)]));
  }
  return out;
}
const flat = (list) => list.reduce((a, [p, q, r]) => a + Math.abs((q[0] - p[0]) * (r[2] - p[2]) - (r[0] - p[0]) * (q[2] - p[2])) / 2, 0);
/** How high the drawn street is at a point, or nothing where there is none. */
function drawn(list, x, z) {
  for (const [a, b, c] of list) {
    const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
    if (Math.abs(d) < 1e-6) continue;
    const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d;
    if (u < -1e-4 || v < -1e-4 || u + v > 1 + 1e-4) continue;
    return u * a[1] + v * b[1] + (1 - u - v) * c[1];
  }
  return null;
}
function made(tiles = 1) {
  const world = town(() => {}, tiles), L = new Lattice(world), C = new Cutter(world, L);
  return { world, L, C, show: (list) => { for (const t of list) C.compose(t); } };
}

test('cut finer it is the same street, with no corner on the edge of another piece', () => {
  const s = made();
  const before = street(s.world, 0);
  s.show(fineGround(s.world, s.L, 50, 50, 14, 1.2));
  const now = street(s.world, 0);
  assert.ok(now.length > before.length * 4, `${before.length} pieces, and now ${now.length}`);
  assert.ok(Math.abs(flat(now) - flat(before)) < 0.5);
  // A corner in the middle of somebody else's edge is a crack as soon as one
  // of the two moves.
  const corners = new Map();
  for (const t of now) for (const p of t) corners.set(`${p[0]},${p[2]}`, p);
  const near = [...corners.values()].filter((p) => Math.hypot(p[0] - 50, p[2] - 50) < 20);
  let parted = 0;
  for (const t of now) {
    for (let k = 0; k < 3; k++) {
      const a = t[k], b = t[(k + 1) % 3], len = Math.hypot(b[0] - a[0], b[2] - a[2]);
      if (Math.hypot((a[0] + b[0]) / 2 - 50, (a[2] + b[2]) / 2 - 50) > 18) continue;
      for (const p of near) {
        const along = ((p[0] - a[0]) * (b[0] - a[0]) + (p[2] - a[2]) * (b[2] - a[2])) / len;
        if (along < 0.05 || along > len - 0.05) continue;
        const off = Math.abs((p[0] - a[0]) * (b[2] - a[2]) - (p[2] - a[2]) * (b[0] - a[0])) / len;
        if (off < 0.004) parted++;
      }
    }
  }
  assert.equal(parted, 0);
});

test('a hole that is done is drawn where one walks into it, small or large', () => {
  for (const [r, depth] of [[4.5, 1.7], [12, 4.6], [30, 11]]) {
    const s = made(), q = site(50, 50, r, depth);
    s.show(fineGround(s.world, s.L, q.x, q.z, r * 1.75 + 5, edgeFor(q)));
    s.world.setCrater({ x: q.x, z: q.z, craterRadius: r, depth, level: 1 });
    s.show(dig(s.world, s.L, q));
    const list = street(s.world, 0);
    let worst = 0, at = 0;
    for (let i = 0; i < 160; i++) {
      const a = i * 2.39996, d = Math.sqrt(i / 160) * Math.min(48, r * 1.9), x = 50 + Math.cos(a) * d, z = 50 + Math.sin(a) * d;
      const y = drawn(list, x, z);
      assert.notEqual(y, null, `there is street at ${d.toFixed(1)} m`);
      const off = Math.abs(y - s.world.groundHeight(x, z));
      if (off > worst) { worst = off; at = d; }
    }
    assert.ok(worst < 0.3, `a hole of ${r} m: ${worst.toFixed(2)} m off at ${at.toFixed(1)} m from the middle`);
    assert.ok(Math.abs(s.world.groundHeight(50, 50) - (GROUND + craterProfile(50, 50, q))) < 0.05);
    assert.ok(list.some((t) => t.some((p) => p[3] > 90)), 'and it is burnt');
  }
});

test('over the line between two tiles the street stays one street', () => {
  const s = made(2), q = site(100, 50, 9, 3.4);
  const all = fineGround(s.world, s.L, q.x, q.z, 9 * 1.75 + 5, edgeFor(q));
  assert.equal(all.length, 2);
  s.show(all);
  s.world.setCrater({ x: q.x, z: q.z, craterRadius: 9, depth: 3.4, level: 1 });
  s.show(dig(s.world, s.L, q));
  const west = street(s.world, 0), east = street(s.world, 1);
  const edge = (list) => new Map(list.flat().filter((p) => Math.abs(p[0] - 100) < 0.01 && Math.abs(p[2] - 50) < 18).map((p) => [p[2].toFixed(3), p[1]]));
  const a = edge(west), b = edge(east);
  assert.ok(a.size > 10, `${a.size} corners on the line`);
  assert.deepEqual([...a.keys()].sort(), [...b.keys()].sort(), 'both sides have their corners in the same places');
  for (const [z, y] of a) assert.ok(Math.abs(y - b.get(z)) < 0.02);
});

test('a road kept in the tile next door does not lie over the hole like a lid', () => {
  // Half of this piece of road is in either tile, and both halves lie over
  // the place where the hole is, which is nowhere near the line.
  const world = town(({ mesh, ribbon }) => ribbon(mesh, [[80, 50], [118, 50]], 4, MAT.ASPHALT, () => GROUND, { lift: 0.09, seed: 2 }), 2);
  const L = new Lattice(world), C = new Cutter(world, L);
  const tip = street(world, 1).flat().find((p) => p[0] < 81);
  assert.ok(tip, 'a piece of the next tile reaches over here');
  const q = site(88, 50 + (tip[2] - 50) * 0.8, 4.5, 1.7);
  const all = fineGround(world, L, q.x, q.z, 4.5 * 1.75 + 5, edgeFor(q));
  assert.deepEqual([...all].sort(), [0, 1]);
  for (const t of all) C.compose(t);
  for (const t of dig(world, L, q)) C.compose(t);
  for (const t of [0, 1]) {
    const inside = street(world, t).flat().filter((p) => Math.hypot(p[0] - q.x, p[2] - q.z) < 2);
    assert.ok(inside.length > 3, `${inside.length} corners of tile ${t} in the hole`);
    for (const p of inside) assert.ok(p[1] < GROUND - 0.4 && p[3] > 200, `${p[1] - GROUND} m, burnt ${p[3]}`);
  }
});

test('two holes into each other are one, and the second digs in the first', () => {
  const s = made(), one = site(46, 50, 7, 2.6), two = site(54, 50, 7, 2.6);
  for (const q of [one, two]) {
    s.show(fineGround(s.world, s.L, q.x, q.z, 7 * 1.75 + 5, edgeFor(q)));
    s.world.setCrater({ x: q.x, z: q.z, craterRadius: 7, depth: 2.6, level: 1 });
    s.show(dig(s.world, s.L, q));
  }
  const list = street(s.world, 0);
  for (const x of [43, 46, 48, 52, 54, 57]) assert.ok(Math.abs(drawn(list, x, 50) - s.world.groundHeight(x, 50)) < 0.4, `at ${x}`);
});
