// The mason's yard: what the landmarks are put together with. Which way a house
// looks, a plan cut straight for a porch, a moulding run round it, a floor one can
// stand on, fewer triangles for the same shape, and the streets led round it all.

import test from 'node:test';
import assert from 'node:assert/strict';

import { Mesh } from '../mesh.mjs';
import { Mason, facing, looking } from '../masonry.mjs';
import { across, frontAt, cutAt, flush, level, baysOf, deck, flight, sidesOf, inset, parapet, tidy, walls, moulded, foot, band, sash } from '../palace.mjs';
import { thin } from '../thin.mjs';
import { company, deed, eagle, head, quarrel, saint, triumph } from '../statues.mjs';
import { roundLandmarks } from '../synth-osm.mjs';
import { pushFootprintCollision, tileAndPack } from '../build-world.mjs';
import { ringArea, pointInRing, orientedBox } from '../geometry.mjs';
import { MAT, DRESS, FACADE_FLAG, VERTEX_STRIDE } from '../../src/shared/constants.js';
import { CharacterController } from '../../src/engine/controller.js';
import { BUILDINGS } from '../berlin-facts.mjs';
import { project } from '../geo.mjs';
import { outside, sight } from './stand.mjs';
import { town, GROUND } from './town.mjs';

const RAD = Math.PI / 180;
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const turned = (ring, deg) => { const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD); return ring.map(([x, z]) => [x * c - z * s, x * s + z * c]); };
const box = (x0, x1, z0, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
/** How big a thing is that is closed: what its triangles hold, by the way they are wound. */
const holds = (v, i) => { let s = 0; for (let t = 0; t < i.length; t += 3) { const [a, b, c] = [i[t] * 3, i[t + 1] * 3, i[t + 2] * 3]; s += v[a] * (v[b + 1] * v[c + 2] - v[b + 2] * v[c + 1]) + v[a + 1] * (v[b + 2] * v[c] - v[b] * v[c + 2]) + v[a + 2] * (v[b] * v[c + 1] - v[b + 1] * v[c]); } return s / 6; };

test('a house looks the way most of its walls do, whatever stands out of it', () => {
  // Three blocks, each set back from the next, so that the smallest box round all
  // of them lies askew to every one, and at one end a turret on the slant.
  const plan = [[-60, -12], [-20, -12], [-20, -6], [20, -6], [20, 0], [60, 0], [60, 12], [20, 12], [20, 6], [-20, 6], [-20, 0], [-60, 0], [-60, -1], [-66.93, -5], [-62.93, -11.93], [-60, -10.24]];
  const loose = orientedBox(plan), slant = Math.min(...[loose.ux, loose.uz].map((v) => Math.abs(v)));
  assert.ok(slant > 0.1, `the smallest box lies ${(Math.asin(slant) / RAD).toFixed(1)} degrees askew to it`);
  for (const deg of [0, 6.5, 20, 44, 71, 133, 250, 359]) {
    const ring = turned(plan, deg), want = turned([[0, 1]], deg)[0];
    const w = facing(ring, want[0] + 0.3, want[1] - 0.2);
    assert.ok(w.fx * want[0] + w.fz * want[1] > Math.cos(1.5 * RAD), `${deg}: it looks ${(Math.acos(Math.min(1, w.fx * want[0] + w.fz * want[1])) / RAD).toFixed(1)} degrees past its front`);
    assert.ok(near(w.wide, 126.9, 1.5) && near(w.deep, 24, 4), `${deg}: ${w.wide} by ${w.deep}`);
    // Asked for by its short side it gives that, even if the long one is nearer.
    const s = facing(ring, want[0] + 0.3, want[1] - 0.2, true);
    assert.ok(Math.abs(s.fx * want[0] + s.fz * want[1]) < 0.05 && s.wide < s.deep);
    const l = facing(ring, -want[1], want[0], false);
    assert.ok(l.wide > l.deep);
  }
  // A round one has no such way, and is looked at from where one is told to.
  const round = Array.from({ length: 40 }, (_, i) => [Math.cos(i / 40 * 2 * Math.PI) * 15 + 3, Math.sin(i / 40 * 2 * Math.PI) * 15 - 7]);
  const w = looking(round, -3, 1);
  assert.ok(near(w.fx, -3 / Math.hypot(3, 1)) && near(w.fz, 1 / Math.hypot(3, 1)) && near(w.x, 3, 0.1) && near(w.z, -7, 0.1) && near(w.wide, 30, 0.1));
  assert.ok(Number.isFinite(facing(round, 1, 0).fx));
});

test('a place in the house is the same place in the city, there and back, and turned', () => {
  const m = new Mason(new Mesh(), { x: 120, y: 34, z: -50, fx: 0.6, fz: -0.8, seed: 7 });
  // Out of the front is the way it looks, and right is right of whoever stands there.
  assert.deepEqual(m.spot(0, 10).map((v) => +v.toFixed(6)), [126, -58]);
  const [rx, rz] = m.spot(1, 0).map((v, i) => v - [120, -50][i]);
  assert.ok(near(rx * 0.6 + rz * -0.8, 0) && near(rx * -0.8 - rz * 0.6, 1), `right is ${rx}, ${rz}`);
  for (const p of [[3, 4], [-7.5, 0.2], [0, -90]]) m.own(m.spot(...p)).forEach((v, i) => assert.ok(near(v, p[i], 1e-9)));
  // Turned a quarter, what was out in front lies to the right; and afterwards all is as it was.
  m.at(5, 2, 1, 90, () => assert.deepEqual(m.own(m.spot(0, 0)).map((v) => Math.round(v * 1e6) / 1e6 + 0), [0, 0]));
  let there = null;
  m.at(5, 2, 1, 90, () => { there = m.spot(0, 3); });
  m.own(there).forEach((v, i) => assert.ok(near(v, [8, 1][i], 1e-9), `${m.own(there)}`));
});

test('a moulding goes all the way round with nothing open at its corners, and looks outwards', () => {
  const plan = [[-10, -6], [10, -6], [10, 2], [4, 2], [4, 6], [-10, 6]];
  for (const [ring, court] of [[plan, false], [plan.slice().reverse(), false], [plan, true], [plan.slice().reverse(), true]]) {
    const mesh = new Mesh(), m = new Mason(mesh, { x: 0, y: 0, z: 0, seed: 1 });
    m.run(ring, [[[0, 0], [0, 3]], [[0, 3], [0.5, 3.2], [0.8, 4]], [[0.8, 4], [0.3, 4]]], { court });
    const at = new Map();
    for (let t = 0; t < mesh.idx.length; t += 3) {
      const c = [0, 1, 2].map((k) => mesh.idx[t + k]), p = c.map((i) => [mesh.px[i], mesh.py[i], mesh.pz[i]]);
      const u = p[1].map((v, k) => v - p[0][k]), w = p[2].map((v, k) => v - p[0][k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const mid = [0, 1, 2].map((k) => (p[0][k] + p[1][k] + p[2][k]) / 3), l = Math.hypot(...n);
      assert.ok(l > 1e-9);
      // The upright part of it: a step the way it looks is off the plan, or into the court.
      if (mid[1] < 3) assert.equal(pointInRing(mid[0] + n[0] / l * 0.1, mid[2] + n[2] / l * 0.1, plan), court, 'it looks the wrong way');
      for (let k = 0; k < 3; k++) {
        const key = [p[k], p[(k + 1) % 3]].map((q) => q.map((v) => v.toFixed(4)).join()).sort().join('|');
        at.set(key, (at.get(key) || 0) + 1);
      }
    }
    // At a corner it goes as far out along both sides: eight tenths and eight tenths.
    const far = court ? -0.8 : 0.8;
    assert.ok(mesh.px.some((x, i) => near(x, 10 + far, 1e-6) && near(mesh.pz[i], -6 - far, 1e-6) && mesh.py[i] === 4), 'it is cut off at its corners');
    // Whatever belongs to one triangle only is its lower or its upper rim.
    for (const [key, n] of at) if (n === 1) { const y = key.split('|').map((q) => +q.split(',')[1]); assert.ok(y[0] === y[1] && (y[0] === 0 || y[0] === 4), `open at ${key}`); }
  }
  // Only the sides that were asked for.
  const mesh = new Mesh(), m = new Mason(mesh, { x: 0, y: 0, z: 0 });
  m.run(plan, [[[0, 0], [0, 3]]], { only: (nx, nz) => nz > 0.5 });
  assert.equal(mesh.idx.length / 3, 4);
  assert.ok(mesh.nz.every((v) => v > 0.99));
});

test('what runs round the foot of a wall stops at its doors, has an end there, and runs on under its windows', () => {
  const plan = box(-10, 10, -6, 6), HIGH = 1.2, OUT = 0.3;
  // In front one door in the middle, one right in the corner and two side by side; behind a window and a tall one.
  const own = (s) => (s.nz > 0.9 ? [sash(0, 0.1, 2, 3, { rim: 0.4 }), sash(8.8, 0.1, 2.3, 3, { rim: 0.2 }), sash(-5, 0.1, 1, 3, { rim: 0 }), sash(-4.1, 0.1, 1, 3, { rim: 0 })]
    : s.nz < -0.9 ? [sash(-4, 1.8, 2, 2), sash(4, 1.8, 2, 4)] : []);
  const m = new Mason(new Mesh(), { x: 0, y: 0, z: 0, seed: 1 });
  const cut = walls(m, plan, [{ y0: -1, y1: 5, own }, { y0: 5, y1: 9, hole: (x) => sash(x, 6, 1, 1) }], { bay: 4 });
  assert.equal(cut.length, 6 + 2 * (Math.round((20 - 2.4) / 4) + Math.round((12 - 2.4) / 4)));
  assert.equal(cut.filter((q) => q.i === 2 && q.y < 5).length, 4);
  assert.ok(near(cut.find((q) => q.i === 2 && q.x === 0).half, 1.36));

  const only = new Mason(new Mesh(), { x: 0, y: 0, z: 0, seed: 1 });
  moulded(only.of(MAT.SANDSTONE), plan, [foot(HIGH, OUT), band(4.4, 0.5, 0.2)], cut);
  const from = (x, y, z, dx, dz) => sight(only.mesh, [x, y, z], [dx, 0, dz]);
  const there = (x, y, way = 1) => from(x, y, way * 9, 0, -way) < 3;
  // x to the right of whoever stands in front, and in this one that is x of the plan.
  for (const [x, is] of [[-9.5, 1], [-5.6, 1], [-5.4, 0], [-4.55, 0], [-3.7, 0], [-3.5, 1], [-1.4, 1], [-1.3, 0], [0, 0], [1.3, 0], [1.4, 1], [7.4, 1], [7.6, 0], [9.9, 0]]) assert.equal(there(x, 0.6), !!is, `in front at ${x}`);
  for (const x of [-9, -4, 0, 4, 9]) assert.ok(there(x, 0.6, -1), `behind at ${x}: it stops under a window`);
  // The band is over the doors, and the tall window stands in its way.
  for (const x of [-9.5, -4.5, 0, 9]) assert.ok(there(x, 4.65), `the band in front at ${x}`);
  assert.ok(there(4, 4.65, -1) && !there(-4, 4.65, -1), 'the band behind');
  // Where it stops one does not see into it, from either side.
  for (const [a, b] of [[-1.36, 1.36], [-5.5, -3.6]]) {
    assert.ok(near(from((a + b) / 2, 0.6, 6 + OUT / 2, 1, 0), b - (a + b) / 2, 1e-6), `right of ${a}`);
    assert.ok(near(from((a + b) / 2, 0.6, 6 + OUT / 2, -1, 0), (a + b) / 2 - a, 1e-6), `left of ${b}`);
  }
  // A side that is not to have it has none, with or without a door.
  const some = new Mason(new Mesh(), { x: 0, y: 0, z: 0, seed: 1 });
  moulded(some.of(MAT.SANDSTONE), plan, [foot(HIGH, OUT)], cut, (nx) => Math.abs(nx) > 0.5);
  assert.equal(some.mesh.idx.length / 3, 8);
  assert.ok(some.mesh.nz.every((n) => near(n, 0)));
});

test('what a plan is at a place, and the part of it one wants', () => {
  const plan = [[-20, -10], [20, -10], [20, 10], [8, 10], [8, 16], [-8, 16], [-8, 10], [-20, 10]];
  assert.deepEqual(across(plan, 0), [-20, 20]);
  assert.deepEqual(across(plan, 13), [-8, 8]);
  assert.equal(across(plan, 13, 15), null);
  assert.equal(across(plan, 30), null);
  assert.equal(frontAt(plan, 0), 16);
  assert.equal(frontAt(plan, 12), 10);
  assert.ok(near(ringArea(cutAt(plan, 10)), 800) && cutAt(plan, 10).length === 4, JSON.stringify(cutAt(plan, 10)));
  assert.ok(near(ringArea(cutAt(plan, 13)), 800 + 16 * 3));
  // The sides know how long they are and which way they look.
  const s = sidesOf(plan).find((q) => q.nz > 0.99 && q.z === 16);
  assert.ok(near(s.l, 16) && near(s.x, 0));
  assert.ok(near(ringArea(inset(plan, 1)), 38 * 18 + 14 * 6), `${ringArea(inset(plan, 1))}`);
  // Points on a straight wall say nothing.
  assert.equal(tidy([[-20, -10], [0, -10.05], [20, -10], [20, 10], [20, 10.1], [-20, 10]]).length, 4);
});

test('where a porch will stand the front is cut straight, whether the map has the porch in its outline or not', () => {
  const house_ = [[-20, -10], [20, -10], [20, 10], [-20, 10.3]];
  const porch = [[-20, -10], [20, -10], [20, 10], [9, 10.1], [9, 14], [6, 14], [6, 17], [-6, 17], [-6, 14], [-9, 14], [-9, 10.2], [-20, 10.3]];
  for (const [plan, stood] of [[house_, 0], [porch, 6.7]]) {
    const f = flush(plan, 30, 11);
    assert.ok(near(f.z, 10.3, 0.11), `its wall is at ${f.z}`);
    assert.ok(near(f.out, stood, 0.11), `and something stood out ${f.out}`);
    // One wall from -11 to 11 without a corner in it, and nothing in front of it.
    const wall = sidesOf(f.line).filter((s) => s.nz > 0.99 && Math.abs(s.x) < 1);
    assert.equal(wall.length, 1);
    assert.ok(near(wall[0].l, 22, 1e-6), `${wall[0].l} m`);
    assert.ok(f.line.every(([, z]) => z <= f.z + 1e-6));
    assert.ok(near(ringArea(f.line), 40 * 20.2, 5));
  }
  // The same where the front stands out further along, and that is to stay.
  const wings = [[-30, -10], [30, -10], [30, 15], [18, 15], [18, 10], [5, 10], [5, 13], [-5, 13], [-5, 10], [-18, 10], [-18, 15], [-30, 15]];
  const l = level(wings, 10, 12, 8), wall = sidesOf(l).filter((s) => s.nz > 0.99 && Math.abs(s.x) < 1);
  assert.ok(wall.length === 1 && near(wall[0].l, 16) && near(wall[0].z, 10));
  assert.ok(near(ringArea(l), 60 * 20 + 2 * 12 * 5), 'the wings are still there and the porch is not');
});

test('windows stand as far apart as they should, and a short side has none', () => {
  const b = baysOf(30, 5.6, 1.2);
  assert.ok(b.n === 5 && near(b.wide, 27.6 / 5) && near(b.at[2], 0) && near(b.between[0], -13.8) && near(b.between[5], 13.8));
  assert.equal(baysOf(4, 5.6, 1.2).n, 0);
  // Unless it is one of many short ones that go round something.
  assert.equal(baysOf(4, 5.6, 1.2, 3).n, 1);
});

test('one stands on a floor wherever one is on it, and climbs the steps to it', () => {
  const list = [], put = (ring, from, to) => pushFootprintCollision(list, ring, GROUND + from, GROUND + to, 0);
  const m = new Mason(new Mesh(), { x: 50, y: GROUND, z: 50 });
  deck(m, put, -12, 12, -8, 6, 3);
  const f = flight(m, { w: 10, y: 3, z0: 6, sides: false });
  f.solid.forEach((ring, i) => put(ring, -1, f.tops[i]));
  // A line is one wall, and not one there and one back.
  const line = [];
  pushFootprintCollision(line, [[0, 0], [5, 0]], 0, 1, 0);
  assert.equal(line.length, 1);
  pushFootprintCollision(line, box(0, 5, 0, 5), 0, 1, 0);
  assert.equal(line.length, 5);
  const world = town(({ collision }) => collision.push(...list));
  const who = new CharacterController(world);
  for (const x of [-10, -3.3, 0.1, 7.7]) for (const z of [-7, -4.2, -0.9, 0, 2.6, 5]) {
    who.teleport(50 + x, 50 + z, GROUND + 3.2);
    for (let i = 0; i < 90; i++) who.step(1 / 60, 0, 0, false);
    assert.ok(near(who.y - GROUND, 3, 0.03), `${(who.y - GROUND).toFixed(2)} m up at ${x}, ${z}`);
  }
  who.teleport(50, 50 + f.out + 4, GROUND + 0.1);
  for (let i = 0; i < 400 && who.z > 50; i++) who.step(1 / 60, 0, -3, false);
  assert.ok(who.z <= 50 && near(who.y - GROUND, 3, 0.03), `${(who.y - GROUND).toFixed(2)} m up at ${(who.z - 50).toFixed(1)}`);
});

test('a way in is shut by two leaves with panels on them, and what is over those is glass', () => {
  for (const [w, h, top] of [[3, 6.6, 'flat'], [2.4, 3.9, 'round'], [4, 5.8, 'round'], [3.4, 6.4, 'point'], [1.7, 3.5, 'flat'], [1.9, 2.3, 'low']]) {
    const mesh = new Mesh(), m = new Mason(mesh, { x: 0, y: 0, z: 0, seed: 1 }), what = `${w} by ${h}, ${top}`;
    m.of(MAT.SANDSTONE).wall(-5, 5, 0, 9, 0, [{ x: 1, y: 0.2, w, h, top, deep: 0.6, fill: 'door' }]);
    const met = (x, y) => { const hit = {}, t = sight(mesh, [x, y, 3], [0, 0, -1], hit); return [mesh.mat[hit.at], 3 - t]; }, seen = new Map();
    for (let y = 0.3; y < 0.2 + h; y += 0.1) for (let x = 1 - w / 2 + 0.05; x < 1 + w / 2; x += 0.1) {
      const [mat, z] = met(x, y); if (mat === MAT.SANDSTONE) continue;
      // Shut wherever one looks, at the back of its opening.
      assert.ok(z > -0.61 && z < -0.45, `${what}: ${z} at ${x}, ${y}`);
      const s = seen.get(mat) || seen.set(mat, { n: 0, low: 9, high: 0, z: new Set() }).get(mat);
      s.n++; s.low = Math.min(s.low, y); s.high = Math.max(s.high, y); s.z.add(z.toFixed(2));
    }
    const leaf = seen.get(MAT.METAL), light = seen.get(MAT.GLASS), brass = mesh.py.filter((_, i) => mesh.mat[i] === MAT.GOLD);
    assert.ok(leaf.low < 0.35 && leaf.high > 2.1 && leaf.z.size > 3, `${what}: leaves`);
    assert.ok(brass.length && Math.min(...brass) > 1 && Math.max(...brass) < 1.6, `${what}: something to pull at`);
    if (top === 'low') assert.ok(!light || light.n < 40); else assert.ok(light.low > 2.6 && light.high > h - 0.2, `${what}: a light`);
    // Two of them: what is at one side of the middle is at the other.
    for (const [dx, y] of [[w / 4, 0.8], [w / 4, 1.8], [w * 0.4, 1.0]]) assert.deepEqual(met(1 + dx, y).map((v) => v.toFixed(3)), met(1 - dx, y).map((v) => v.toFixed(3)), what);
    assert.ok(mesh.triangleCount < 220, `${what}: ${mesh.triangleCount}`);
  }
});

test('a rail round a roof is seen from both sides and lies on the plan', () => {
  for (const [open, court] of [[true, false], [false, false], [true, true]]) {
    const mesh = new Mesh(), m = new Mason(mesh, { x: 0, y: 0, z: 0 }), plan = box(-10, 10, -6, 6);
    parapet(m, plan, 5, 1.2, { open, court });
    const reach = Math.max(...mesh.px.map((x, i) => outside(x, mesh.pz[i], plan))), inside = Math.min(...mesh.px.map((x, i) => Math.min(10 - Math.abs(x), 6 - Math.abs(mesh.pz[i]))));
    // Round a court it stands on the house, which is outside the court.
    if (court) assert.ok(reach < 0.9 && inside > -0.9 && reach > 0.3, `${reach}`); else assert.ok(reach < 0.2 && inside < 0.2, `${reach}`);
    assert.ok(mesh.nx.some((v, i) => v > 0.9 && mesh.px[i] > 9) && mesh.nx.some((v, i) => v < -0.9 && mesh.px[i] > 9));
  }
});

test('with fewer triangles it is still the same thing', () => {
  // A ball of 1,520 triangles, with 200 of them; and a sheet that keeps its rim.
  const v = [], i = [], N = 40, M = 20;
  for (let b = 0; b <= M; b++) for (let a = 0; a < N; a++) if ((b && b < M) || !a) { const t = b / M * Math.PI, p = a / N * 2 * Math.PI; v.push(Math.sin(t) * Math.cos(p) * 2, Math.cos(t) * 2, Math.sin(t) * Math.sin(p) * 2); }
  const id = (b, a) => (b === 0 ? 0 : b === M ? 1 + (M - 1) * N : 1 + (b - 1) * N + a % N);
  for (let b = 0; b < M; b++) for (let a = 0; a < N; a++) { const [p, q, r, s] = [id(b, a), id(b, a + 1), id(b + 1, a + 1), id(b + 1, a)]; if (p !== q) i.push(p, q, r); if (r !== s) i.push(p, r, s); }
  const was = Math.abs(holds(v, i)), few = thin({ v, i }, 200), T = few.i.length / 3;
  assert.equal(i.length / 3, 1520);
  assert.ok(T <= 200 && T > 180, `${T} triangles`);
  assert.ok(near(Math.abs(holds(few.v, few.i)) / was, 1, 0.03), 'it has as much in it as before');
  assert.equal(Math.sign(holds(few.v, few.i)), Math.sign(holds(v, i)), 'and is the same way round');
  for (let k = 0; k < few.v.length; k += 3) assert.ok(near(Math.hypot(few.v[k], few.v[k + 1], few.v[k + 2]), 2, 0.09));
  // It is shut: every edge has a triangle on either side.
  const edges = new Map();
  for (let t = 0; t < few.i.length; t += 3) for (let k = 0; k < 3; k++) { const a = few.i[t + k], b = few.i[t + (k + 1) % 3], key = a < b ? `${a},${b}` : `${b},${a}`; edges.set(key, (edges.get(key) || 0) + (a < b ? 1 : -1)); }
  assert.ok([...edges.values()].every((n) => n === 0), 'there is a hole in it');

  const sv = [], si = [];
  for (let b = 0; b <= 12; b++) for (let a = 0; a <= 12; a++) sv.push(a, 0, b);
  for (let b = 0; b < 12; b++) for (let a = 0; a < 12; a++) { const p = b * 13 + a; si.push(p, p + 13, p + 1, p + 1, p + 13, p + 14); }
  const sheet = thin({ v: sv, i: si }, 8), xs = sheet.v.filter((_, k) => k % 3 === 0), zs = sheet.v.filter((_, k) => k % 3 === 2);
  let size = 0;
  for (let t = 0; t < sheet.i.length; t += 3) { const [a, b, c] = [0, 1, 2].map((k) => sheet.i[t + k] * 3); size += Math.abs((sheet.v[b] - sheet.v[a]) * (sheet.v[c + 2] - sheet.v[a + 2]) - (sheet.v[c] - sheet.v[a]) * (sheet.v[b + 2] - sheet.v[a + 2])) / 2; }
  assert.ok(sheet.i.length / 3 <= 8 && near(size, 144, 0.5), `${sheet.i.length / 3} triangles over ${size} square metres`);
  assert.ok(near(Math.min(...xs), 0, 0.02) && near(Math.max(...xs), 12, 0.02) && near(Math.min(...zs), 0, 0.02) && near(Math.max(...zs), 12, 0.02));
});

test('a figure stands on its feet, looks out of its own skin and costs what it may', () => {
  for (const [name, s, most, low, high] of [['a saint', saint(1, 140), 140, 1.5, 2.2], ['an eagle', eagle(220), 220, 0.5, 3], ['a head', head(120), 120, 0.2, 1.5]]) {
    const ys = s.v.filter((_, k) => k % 3 === 1), tall = Math.max(...ys) - Math.min(...ys), T = s.i.length / 3;
    assert.ok(T <= most && T > most * 0.7, `${name}: ${T} triangles`);
    assert.ok(tall > low && tall < high, `${name}: ${tall.toFixed(2)} m`);
    assert.ok(s.n.length === s.v.length && s.ao.length === s.v.length / 3 && s.i.every((k) => k < s.v.length / 3));
    for (let k = 0; k < s.n.length; k += 3) assert.ok(near(Math.hypot(s.n[k], s.n[k + 1], s.n[k + 2]), 1, 1e-6));
    let wrong = 0;
    for (let t = 0; t < s.i.length; t += 3) {
      const [a, b, c] = [s.i[t] * 3, s.i[t + 1] * 3, s.i[t + 2] * 3], u = [0, 1, 2].map((k) => s.v[b + k] - s.v[a + k]), w = [0, 1, 2].map((k) => s.v[c + k] - s.v[a + k]);
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      if ([0, 1, 2].reduce((q, k) => q + n[k] * (s.n[a + k] + s.n[b + k] + s.n[c + k]), 0) < 0) wrong++;
    }
    assert.ok(wrong <= T * 0.03, `${name}: ${wrong} of ${T} triangles look into it`);
  }
  assert.equal(saint(1, 140), saint(1, 140), 'it is made once');
});

test('streets go round the landmarks and not through them', () => {
  const at = (key) => { const b = BUILDINGS.find((q) => q.key === key), [x, z] = project(b.lon, b.lat); return { x, z, ring: b.ring.map(([p, q]) => [p + x, q + z]) }; };
  const r = at('reichstag');
  // Through the parliament from south to north, nearer to its eastern end.
  const straight = [[r.x + 32, r.z + 200], [r.x + 30, r.z], [r.x + 28, r.z - 200]], round = roundLandmarks(straight, 9);
  assert.deepEqual(round[0], straight[0]);
  assert.deepEqual(round.at(-1), straight[2]);
  let least = Infinity, long = 0;
  round.forEach((b, i) => {
    if (!i) return;
    const a = round[i - 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    long += l;
    for (let t = 0; t <= l; t += 1) least = Math.min(least, outside(a[0] + (b[0] - a[0]) * t / l, a[1] + (b[1] - a[1]) * t / l, r.ring));
  });
  assert.ok(least > 8.2, `its middle comes to ${least.toFixed(1)} m of the wall`);
  assert.ok(long < 400 + 60, `and the way round is ${long.toFixed(0)} m, which is the longer one`);
  // One that passes at a distance is left as it is, and one that ends in there ends before it.
  const beside = [[r.x + 120, r.z + 200], [r.x + 120, r.z - 200]];
  assert.deepEqual(roundLandmarks(beside, 9), beside);
  const into = roundLandmarks([[r.x, r.z + 200], [r.x, r.z]], 9), [ex, ez] = into.at(-1);
  assert.ok(into.length === 2 && outside(ex, ez, r.ring) > 8 && outside(ex, ez, r.ring) < 13);
});

test('corners that are the same are kept once, and what is no more than a line not at all', () => {
  const mesh = new Mesh(), at = (x, z, nx = 0) => mesh.vertex(x, GROUND, z, nx, 1, 0, x, z, MAT.ASPHALT, 3);
  // Two squares side by side, each with corners of its own, and one of them seen another way.
  for (const [x, nx] of [[10, 0], [20, 0], [30, 0.6]]) { const [a, b, c, d] = [at(x, 10, nx), at(x, 20, nx), at(x + 10, 20, nx), at(x + 10, 10, nx)]; mesh.quad(a, b, c, d); }
  // And one of a thousandth of a millimetre.
  mesh.tri(at(50, 10), at(50, 20), at(50.000001, 20));
  const world = { minX: 0, minZ: 0, maxX: 100, maxZ: 100, width: 100, depth: 100 }, grid = { data: new Uint8Array(16), step: 25, nx: 4, nz: 4 };
  const { tiles, buffer } = tileAndPack(mesh, [], [], world, { height: () => GROUND }, grid), t = tiles[0];
  assert.equal(t.tris, 6);
  assert.equal(t.iCount, 18);
  // Six for the first two, four for the third: its edge lies in the same place and looks elsewhere. The two of the line are counted, and used by nobody.
  assert.ok(t.vCount <= 12 && t.vCount >= 10, `${t.vCount} corners`);
  const used = new Set();
  for (let k = 0; k < t.iCount; k++) used.add(buffer.readUInt16LE(t.iOff + k * 2));
  assert.equal(used.size, 10);
  // The triangles are where they were.
  const p = (k) => [0, 2, 4].map((o) => buffer.readInt16LE(t.vOff + buffer.readUInt16LE(t.iOff + k * 2) * VERTEX_STRIDE + o) / 64);
  assert.deepEqual([p(0)[0], p(0)[2], p(12)[0], p(17)[0]].map(Math.round), [10, 10, 30, 40]);
});

test('the dressing of a stone is told apart from whose stone it is', () => {
  const mesh = new Mesh(), m = new Mason(mesh, { x: 0, y: 0, z: 0, seed: 45 });
  for (const d of Object.values(DRESS)) m.of(MAT.SANDSTONE, d).block(0, 0, 0, 1, 1, 1);
  assert.equal(new Set(mesh.seed.map((s) => s & 63)).size, 1);
  assert.deepEqual([...new Set(mesh.seed.map((s) => s >> 6))].sort(), [0, 1, 2, 3]);
  assert.ok(mesh.seed.every((s) => s < 256) && mesh.flags.every((f) => f & FACADE_FLAG.LANDMARK));
});

test('what is written on a building is written out, or nobody gets away with it', () => {
  const long = (text) => {
    const mesh = new Mesh(), m = new Mason(mesh, { x: 0, y: 0, z: 0, seed: 1 });
    m.of(MAT.GOLD).words(text, 0, 2, 0, 0.6, 12);
    return mesh;
  };
  // As wide as was asked for, and as high as one letter is.
  const mesh = long('FRIDERICUS REX APOLLINI ET MUSIS'), wide = Math.max(...mesh.px) - Math.min(...mesh.px);
  assert.ok(Math.abs(wide - 12) < 0.3, `${wide}`);
  assert.ok(Math.min(...mesh.py) > 1.9 && Math.max(...mesh.py) < 2.7);
  // Every letter leaves something on the wall.
  const alone = [...new Set('FRIDERICUSREXAPOLLINIETMUSISDEMDEUTSCHENVOLKEKUNST')].map((c) => [c, long(c).triangleCount]);
  for (const [c, n] of alone) assert.ok(n > 0, c);
  assert.throws(() => long('DEM BERLINER'), /nobody has drawn the letter B/);
});

test('a relief is the one that was asked for, whatever was carved before it', () => {
  const size = ({ v, i }) => {
    const at = (k) => v.filter((_, j) => j % 3 === k), wide = at(0).reduce(([a, b], x) => [Math.min(a, x), Math.max(b, x)], [9, -9]);
    return [wide[1] - wide[0], at(1).reduce((a, y) => Math.max(a, y), -9), i.length / 3];
  };
  for (const [name, make, k] of [['deed', (...a) => deed(1, ...a), 1], ['quarrel', (...a) => quarrel(1, ...a), 1], ['triumph', triumph, 4], ['company', (w, h, n) => company(w, h, false, n), 2]]) {
    // On the Gate, on a church and on the town hall there is the same deed, in another frame each time.
    for (const [w, h, most] of [[3.0 * k, 2.2, 300 + 100 * k], [4.4 * k, 1.7, 300 + 100 * k], [3.0 * k, 2.2, 120 + 100 * k]]) {
      const [wide, high, n] = size(make(w, h, most));
      assert.ok(n <= most && n > most * 0.6, `${name}: ${n} triangles of ${most}`);
      if (name !== 'company') assert.ok(Math.abs(wide - w) < 0.12, `${name}: ${wide} wide and not ${w}`);
      assert.ok(high < h + 0.12 && high > h * 0.7, `${name}: ${high} high and not ${h}`);
    }
  }
});
