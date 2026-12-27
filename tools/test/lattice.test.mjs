// What holds a building up, and what comes down once some of it has gone.

import test from 'node:test';
import assert from 'node:assert/strict';

import { Lattice, SOLID, GONE, SKIN, storeysOf } from '../../src/game/lattice.js';
import { MAT, FACADE_FLAG } from '../../src/shared/constants.js';
import { box } from '../geometry.mjs';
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

test('a house whose walls are counted from the pavement up starts there, whatever is under it', () => {
  // Its walls go down into the ground, and what lies there is below nought.
  const L = read(town(({ house, mesh }) => {
    house(20, 20, 60, 32);
    for (let i = 0; i < mesh.v.length; i++) if (mesh.levels[i]) mesh.v[i] -= 1.2;
  }));
  assert.ok(Math.abs(L.columnAt(22, 22).house.base - GROUND) < 0.05);
  assert.equal([...L.houses.values()].filter((h) => !h.free).length, 1, 'and it is one house');
});

/** All that is loose in a town. */
const loose = (L) => [...L.tiles.values()].flatMap((t) => t.things);

test('a small piece by itself is a lamp or a bin, unless it is one of a landmark', () => {
  // A pier between two windows, a metre and a half wide, where a tile begins.
  for (const landmark of [false, true]) {
    const L = read(town(({ mesh }) => box(mesh, 30, GROUND - 0.1, 30, 1.5, 4, 1.5, MAT.SANDSTONE, { flags: landmark ? FACADE_FLAG.LANDMARK : 0 })));
    assert.equal(loose(L).length, landmark ? 0 : 1, landmark ? 'a stone of it is taken for a lamp' : 'a lamp is one');
    assert.equal([...L.cols.values()].some((c) => c.ys && c.house), landmark);
  }
});

test('one box is one thing, however far its sides are from each other', () => {
  // Stelae, as they stand: with a metre between them, and no underside.
  const L = read(town(({ mesh }) => { for (let i = 0; i < 5; i++) for (let k = 0; k < 3; k++) box(mesh, 20 + i * 1.9, GROUND - 0.3, 20 + k * 3.33, 0.95, 1 + i * 0.6, 2.38, MAT.STELE, { seed: 9, under: false }); }));
  assert.equal(loose(L).length, 15);
  for (const t of loose(L)) assert.ok(t.list.length === 10 && Math.abs(t.wx - 0.95) < 0.05 && Math.abs(t.wz - 2.38) < 0.05, `${t.list.length} triangles, ${t.wx} by ${t.wz}`);
});

test('a lamp close to a house is a lamp, and the house is a house', () => {
  const L = read(town(({ mesh, house }) => {
    for (const x of [30, 70]) box(mesh, x, GROUND, 19.8, 0.3, 6.2, 0.3, MAT.METAL, { seed: 3 });
    house(20, 20, 60, 32);
  }));
  assert.deepEqual(loose(L).map((t) => [Math.round(t.x), t.mat, t.list.length]), [[30, MAT.METAL, 12], [70, MAT.METAL, 12]]);
  assert.ok(L.columnAt(30, 22).stands(0));
});

test('the piers of a viaduct are part of it, and not lamps that fall over', () => {
  // As the builder lays them: half a pier, the half at the other end, and then the arch between.
  const L = read(town(({ mesh }) => {
    const quad = (x0, x1, z, y0, y1) => mesh.quad(...[[x0, y1], [x1, y1], [x1, y0], [x0, y0]].map(([x, y]) => mesh.vertex(x, GROUND + y, z, 0, 0, z > 40 ? 1 : -1, x, y, MAT.BRICK, 21, 0, FACADE_FLAG.NO_WINDOWS, 6.2, 255)));
    for (const z of [34, 46]) for (let bay = 0; bay < 7; bay++) {
      const x = 12 + bay * 9;
      quad(x, x + 1.5, z, 0, 6.6); quad(x + 7.5, x + 9, z, 0, 6.6);
      for (let k = 0; k < 8; k++) quad(x + 1.5 + k * 0.75, x + 2.25 + k * 0.75, z, 3 + 1.9 * Math.sin(Math.PI * (k + 0.5) / 8), 6.6);
    }
    box(mesh, 60, GROUND, 60, 0.3, 6.2, 0.3, MAT.METAL, { seed: 21 });
  }));
  assert.deepEqual(loose(L).map((t) => t.mat), [MAT.METAL], 'the lamp beside it is all that is loose');
  assert.ok(L.columnAt(13, 34.5) && L.columnAt(13, 34.5).stands(0), 'and a pier holds what is over it');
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
