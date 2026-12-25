// Whether a point is in a house, and that nobody and nothing is set down in one.

import test from 'node:test';
import assert from 'node:assert/strict';

import { Demolition } from '../../src/game/demolition.js';
import { Soldiers } from '../../src/game/soldiers.js';
import { Pickups } from '../../src/game/pickups.js';
import { campSpot } from '../../src/game/tactics.js';
import { town, plan, GROUND } from './town.mjs';

/** The walls of a ring, the way round it is given. */
function walls(collision, ring, base, top) {
  ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]; collision.push({ x1: a[0], z1: a[1], x2: b[0], z2: b[1], base, top }); });
}
/** The same luck every time. */
function luck(seed, fn) {
  const was = Math.random;
  Math.random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  try { return fn(); } finally { Math.random = was; }
}

test('a point is in a house, or it is in the street, a courtyard, an arch or a van', () => {
  const g = GROUND, w = town(({ collision }) => {
    walls(collision, plan(20, 20, 40, 40), g - 1, g + 15);                        // drawn one way round
    walls(collision, plan(60, 20, 80, 40).reverse(), g - 1, g + 15);              // and the other, with the same roof
    walls(collision, plan(20, 60, 60, 90), g - 1, g + 18);                        // one with a courtyard in it
    walls(collision, plan(30, 68, 50, 82), g - 1, g + 18);
    walls(collision, plan(70, 60, 90, 70), g + 5, g + 15);                        // one that starts in the air
    walls(collision, plan(70, 80, 72, 85), g, g + 2);                             // a van
    walls(collision, [[105, 85], [125, 105], [105, 125], [85, 105]], g - 1, g + 12); // and one where four tiles meet
  }, 2);
  const said = (x, z) => w.indoors(x, z);
  assert.deepEqual([[30, 30], [21, 39], [70, 30], [25, 75], [40, 64], [55, 88], [97, 97]].map(([x, z]) => said(x, z)), Array(7).fill(true), 'in a house');
  assert.deepEqual([[50, 30], [10, 30], [90, 30], [30, 50], [40, 75], [80, 65], [71, 82], [65, 75]].map(([x, z]) => said(x, z)), Array(8).fill(false), 'and in the open');
  // Under what starts in the air there is a roof, and beside it none.
  assert.equal(w.roofOver(80, g + 1.7, 65), g + 5);
  assert.equal(w.roofOver(60, g + 1.7, 65), null);
});

test('the end of the line it is asked along makes no house of the street, nor a roof', () => {
  // The lines end in the middle of these, a long way off, and have met only
  // the near wall of each.
  const g = GROUND, w = town(({ collision }) => {
    walls(collision, plan(240, 20, 290, 40), g - 1, g + 15);
    walls(collision, plan(240, 60, 290, 80), g + 5, g + 15);
  }, 3);
  assert.equal(w.indoors(10, 30), false);
  assert.equal(w.roofOver(10, g + 1.7, 70, 40, 250), null);
  assert.equal(w.indoors(260, 30), true);
  // And what is past the end counts for nothing, though it is in a tile that
  // has been asked: two alike, one to either side, and a wall of each in one.
  const two = town(({ collision }) => {
    for (const [from, to] of [[60, 180], [320, 440]]) walls(collision, plan(from, 20, to, 40), g - 1, g + 15);
  }, 5);
  assert.equal(two.indoors(250, 30, 60), false);
});

test('a house with a hole in its front is one still, and the street before it is none', () => {
  const w = town(({ house }) => house(20, 20, 60, 44)), d = new Demolition(w);
  assert.ok(w.raycast(57, GROUND + 2.6, 30, 1, 0, 0, 30), 'there is a wall');
  d.punch(60, GROUND + 2.6, 30, 1.8);
  assert.ok(!w.raycast(57, GROUND + 2.6, 30, 1, 0, 0, 30), 'and now there is a hole in it');
  assert.equal(w.indoors(30, 30), true, 'in it, on a line with the hole');
  for (const [x, z] of [[10, 30], [70, 30], [40, 10], [40, 60]]) assert.equal(w.indoors(x, z), false, `in the street at ${x}, ${z}`);
});

/** Squares of big houses, four fifths of the ground, with streets between them, no two of them as high. */
const blocks = (w = 3) => town(({ house }) => {
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) house(i * 100 + 6, j * 100 + 6, i * 100 + 94, j * 100 + 94, { height: 12 + (j * w + i) * 0.4 });
}, w);

test('whoever walks in walks in on the street', () => {
  const w = blocks(), men = new Soldiers(w, () => false);
  let n = 0;
  luck(11, () => {
    for (let i = 0; i < 300; i++) {
      const s = men.spawnNear(150, 150, 20, 110, false);
      if (!s) continue;
      n++;
      assert.ok(!w.indoors(s.x, s.z), `somebody stands in a house at ${s.x.toFixed(1)}, ${s.z.toFixed(1)}`);
      s.alive = false; men.active.length = 0;
    }
  });
  assert.ok(n > 200, `and there was somebody to look at: ${n}`);
});

test('what lies about to be picked up lies where one can get at it', () => {
  const w = blocks(5), pads = new Pickups(w, () => false);
  const n = luck(5, () => pads.place(250, 250));
  assert.ok(n > 8, `there are ${n}`);
  for (const p of pads.pads) assert.ok(!w.indoors(p.x, p.z), `a ${p.kind} lies in a house at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`);
});

test('a camp is not in a hall, however much room there is in it', () => {
  const w = blocks(), entry = { bounds: { minX: 0, minZ: 0, maxX: 300, maxZ: 300 } };
  luck(3, () => {
    for (let i = 0; i < 400; i++) assert.equal(campSpot(w, entry, Math.random, 9), null, 'the streets are too narrow for one');
  });
});
