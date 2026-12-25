// What holds a building up, and what comes down once some of it has gone.

import test from 'node:test';
import assert from 'node:assert/strict';

import { Lattice, SOLID, GONE, SKIN, storeysOf } from '../../src/game/lattice.js';
import { MAT } from '../../src/shared/constants.js';
import { town, GROUND } from './town.mjs';

/** A lattice over a whole town, everything in it known. */
function read(world) {
  const L = new Lattice(world);
  L.prepare(world.minX + 1, world.minZ + 1, world.maxX - 1, world.maxZ - 1);
  return L;
}

/** Knocks cells out, as column and storey, and says what comes down. */
function without(L, cells) {
  const seeds = [];
  for (const [x, z, k] of cells) {
    const c = L.columnAt(x, z);
    assert.ok(c && c.stands(k), `there is a cell at ${x}, ${z}, storey ${k}`);
    seeds.push(c);
  }
  L.about(seeds);
  for (const [x, z, k] of cells) L.columnAt(x, z).st[k] |= GONE;
  const r = L.about(seeds).solve();
  const down = r.falling();
  for (const [c, k] of down) c.st[k] |= GONE;
  return { fell: down.map(([c, k]) => `${c.cx},${c.cz},${k}`).sort(), region: r };
}

const at = (...list) => list.map(([x, z, k]) => `${x / 4 | 0},${z / 4 | 0},${k}`).sort();

test('a house of five storeys is read back as columns of five cells', () => {
  const L = read(town(({ house }) => house(20, 20, 60, 32)));
  const c = L.columnAt(22, 22);
  assert.equal(c.house.kind, 'brick');
  assert.equal(c.n, 5);
  assert.ok(Math.abs(c.ys[0] - GROUND) < 0.05, 'it starts at the pavement');
  const s = storeysOf(17.5, 5, false, true);
  assert.ok(Math.abs(c.ys[1] - GROUND - s.foot) < 0.05, 'the shops are as high as they are drawn');
  let columns = 0, cells = 0, skin = 0;
  for (const q of L.cols.values()) {
    if (!q.ys) continue;
    columns++;
    for (let k = 0; k < q.n; k++) { if (q.st[k] & SOLID) cells++; if (q.st[k] & SKIN) skin++; }
  }
  assert.equal(columns, 10 * 3);
  assert.equal(cells, 10 * 3 * 5, 'the rooms inside are there although nothing draws them');
  assert.equal(skin, (10 * 3 - 8) * 5, 'and the front runs through the ones round the edge');
});

test('nothing falls out of a house nobody has touched', () => {
  const L = read(town(({ house }) => {
    house(20, 20, 60, 32);
    house(20, 44, 32, 56, { height: 60, levels: 18, mat: MAT.CONCRETE, seed: 9 });
    house(61.3, 19.7, 80.1, 40.9, { seed: 11, mat: MAT.FACADE });
  }));
  for (const c of L.cols.values()) {
    if (!c.ys) continue;
    const r = L.about([c]).solve();
    assert.deepEqual(r.falling(), []);
    assert.deepEqual(r.strained(), []);
    assert.equal(r.tipping(), null);
  }
});

test('one cell out of a front leaves the storeys over it hanging across the gap', () => {
  const L = read(town(({ house }) => house(20, 20, 60, 32)));
  assert.deepEqual(without(L, [[38, 22, 0]]).fell, []);
  assert.deepEqual(without(L, [[42, 22, 0]]).fell, [], 'and brick reaches over two');
});

test('three out of a brick front bring the strip over them down, and only that', () => {
  const L = read(town(({ house }) => house(20, 20, 60, 32)));
  const { fell } = without(L, [[34, 22, 0], [38, 22, 0], [42, 22, 0]]);
  const want = [];
  for (const x of [34, 38, 42]) for (let k = 1; k < 5; k++) want.push([x, 22, k]);
  assert.deepEqual(fell, at(...want));
});

test('a frame of concrete reaches over what brick does not', () => {
  const L = read(town(({ house }) => house(20, 20, 60, 32, { mat: MAT.CONCRETE })));
  const row = (z, ...xs) => xs.map((x) => [x, z, 0]);
  assert.deepEqual(without(L, [...row(22, 30, 34, 38, 42), ...row(26, 30, 34, 38, 42)]).fell, [], 'four in a row, two deep');
  const { fell } = without(L, [...row(22, 46), ...row(26, 46)]);
  assert.deepEqual(fell, at(...[34, 38, 42].flatMap((x) => [1, 2, 3, 4].map((k) => [x, 22, k]))),
    'and five are one too many, but for what hangs on to a neighbour');
});

test('the corner of a brick house comes down from there up, the rest stands', () => {
  const L = read(town(({ house }) => house(20, 20, 60, 32)));
  assert.deepEqual(without(L, [[22, 22, 0]]).fell, at([22, 22, 1], [22, 22, 2], [22, 22, 3], [22, 22, 4]));
  // Higher up it is only what stands on it.
  assert.deepEqual(without(L, [[58, 30, 3]]).fell, at([58, 30, 4]));
});

test('with the whole ground floor gone nothing above it is left', () => {
  const L = read(town(({ house }) => house(20, 20, 40, 32)));
  const feet = [];
  for (let x = 22; x < 40; x += 4) for (let z = 22; z < 32; z += 4) feet.push([x, z, 0]);
  assert.equal(without(L, feet).fell.length, 5 * 3 * 4);
});

test('two houses wall to wall do not hold each other up', () => {
  const L = read(town(({ house }) => {
    house(20, 20, 40, 32);
    house(40, 20, 60, 32, { seed: 9, height: 14, levels: 4 });
  }));
  const feet = [];
  for (let x = 22; x < 40; x += 4) for (let z = 22; z < 32; z += 4) feet.push([x, z, 0]);
  const { fell } = without(L, feet);
  assert.equal(fell.length, 5 * 3 * 4, 'all of the one');
  assert.ok(fell.every((s) => Number(s.split(',')[0]) < 10), 'and none of the other');
});

test('what reached further than the rules allow while it was whole goes on reaching', () => {
  // A deck on two piers, thirty six metres apart.
  const L = read(town(({ mesh }) => {
    const wall = (x0, x1, y0, y1, z) => {
      const v = (x, y) => mesh.vertex(x, y, z, 0, 0, -1, x, y, MAT.BRICK, 21, 0, 8, 6, 200);
      mesh.quad(v(x0, y1), v(x1, y1), v(x1, y0), v(x0, y0));
    };
    wall(20, 24, GROUND, GROUND + 6.6, 21);
    wall(24, 60, GROUND + 4.9, GROUND + 6.6, 21);
    wall(60, 64, GROUND, GROUND + 6.6, 21);
  }));
  const c = L.columnAt(42, 21.5);
  assert.ok(c && c.ys, 'the deck is there');
  const r = L.about([c]).solve();
  assert.deepEqual(r.falling(), [], 'and it stays up');
  assert.equal(c.span, 9, 'because it is known to reach');
  // Until one of the piers goes.
  const pier = L.columnAt(22, 21.5);
  for (let k = 0; k < pier.n; k++) if (pier.st[k] & SOLID) pier.st[k] |= GONE;
  assert.ok(L.about([pier]).solve().falling().length >= 9, 'then all of it comes down');
});

test('a cell with more on it than it was built for gives way, and one with a little more does not', () => {
  const L = read(town(({ house }) => house(20, 20, 60, 32)));
  // Two gone: the ones beside them carry half as much again each.
  const { region } = without(L, [[34, 22, 0], [38, 22, 0]]);
  assert.deepEqual(region.strained(), []);
  // One of those shot half to pieces is not up to it any more.
  const c = L.columnAt(42, 22);
  L.left(c, 0);
  c.hp[0] *= 0.15;
  const worn = L.about([c]).solve().strained();
  assert.equal(worn.length, 1);
  assert.equal(worn[0].c, c);
  assert.equal(worn[0].k, 0);
});

test('a tower with its west side cut away goes over to the west', () => {
  const L = read(town(({ house }) => house(40, 40, 52, 52, { height: 42, levels: 12, mat: MAT.CONCRETE, seed: 9 })));
  const west = [];
  for (const z of [42, 46, 50]) west.push([42, z, 0], [46, z, 0]);
  const { region } = without(L, west);
  const t = region.tipping();
  assert.ok(t, 'it has lost its balance');
  assert.equal(t.k, 1, 'over the ground floor');
  assert.ok(t.dx < -0.99 && Math.abs(t.dz) < 0.01, `it goes west, not ${t.dx.toFixed(2)}, ${t.dz.toFixed(2)}`);
  assert.ok(Math.abs(t.x - 48) < 0.01, 'over the edge of what is left under it');
  assert.equal(t.cells.length, 9 * 11, 'all eleven storeys of it');
});

test('a tower with one corner out stands', () => {
  const L = read(town(({ house }) => house(40, 40, 52, 52, { height: 42, levels: 12, mat: MAT.CONCRETE, seed: 9 })));
  const { fell, region } = without(L, [[42, 42, 0]]);
  assert.deepEqual(fell, []);
  assert.equal(region.tipping(), null);
});
