// Whether a point is in a house, that nobody and nothing is set down in one, and
// where somebody comes out who is sent into one.

import test from 'node:test';
import assert from 'node:assert/strict';

import { Demolition } from '../../src/game/demolition.js';
import { Soldiers } from '../../src/game/soldiers.js';
import { Pickups } from '../../src/game/pickups.js';
import { campSpot } from '../../src/game/tactics.js';
import { openNear } from '../../src/engine/outlines.js';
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

/** A house by itself, a block round a yard of forty metres, and two houses with a slit between them. */
const quarter = () => town(({ collision }) => {
  const g = GROUND;
  walls(collision, plan(100, 100, 140, 130), g - 1, g + 15);
  walls(collision, plan(40, 180, 120, 260), g - 1, g + 18);
  walls(collision, plan(60, 200, 100, 240), g - 1, g + 18);
  walls(collision, plan(200, 100, 230, 130), g - 1, g + 15);
  walls(collision, plan(231, 100, 261, 130), g - 1, g + 15);
}, 3);
const from = (p, x, z) => Math.hypot(p.x - x, p.z - z);

test('who is sent to the street comes out right there, and who is sent into a house beside it', () => {
  const w = quarter();
  for (const [x, z] of [[20, 20], [99.8, 115], [80, 220]]) assert.deepEqual(openNear(w, x, z), { x, z }, `at ${x}, ${z} is no house`);
  for (const [x, z, way] of [[136, 115, 4], [103, 112, 3], [120, 103, 3], [120, 115, 15]]) {
    const p = openNear(w, x, z);
    assert.ok(!w.indoors(p.x, p.z), `in the open from ${x}, ${z}`);
    assert.ok(Math.max(100 - p.x, p.x - 140, 100 - p.z, p.z - 130) >= 0.59, `with room to the wall, at ${p.x.toFixed(2)}, ${p.z.toFixed(2)}`);
    assert.ok(from(p, x, z) < way + 2.5, `and by the nearest way out, ${from(p, x, z).toFixed(1)} m of ${way}`);
  }
  assert.ok(from(openNear(w, 260.7, 129.7), 260.7, 129.7) < 1.1, 'and round the corner of a house its walls have ended');
});

test('nobody comes out in a yard or a slit while there is a street', () => {
  const w = quarter(), inBlock = (p) => p.x > 40 && p.x < 120 && p.z > 180 && p.z < 260;
  const p = openNear(w, 104, 220);
  assert.ok(!inBlock(p) && from(p, 104, 220) < 20, `the yard was four metres away and the street sixteen: ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`);
  const q = openNear(w, 104, 220, 12);
  assert.ok(inBlock(q) && !w.indoors(q.x, q.z), 'the yard is better than the wall, if there is nothing else as far as one looks');
  const s = openNear(w, 228, 115);
  assert.ok(!w.indoors(s.x, s.z) && (s.z < 100 || s.z > 130), 'a metre between two houses is no place to stand');
  assert.deepEqual(openNear(w, 104, 220, 2), { x: 104, z: 220 }, 'and with nowhere to go one stays');
});

test('nor in the river, nor where the ground has not been loaded', () => {
  const w = quarter();
  const but = (o) => ({ waterLevel: w.waterLevel, isLoaded: (x, z) => w.isLoaded(x, z), groundHeight: (x, z) => w.groundHeight(x, z),
    forEachSegmentTile: (...a) => w.forEachSegmentTile(...a), raycast: (...a) => w.raycast(...a), ...o });
  assert.ok(openNear(but({}), 138, 115).x > 140, 'a city that has nothing but these will do, and version 1 has them');
  const wet = openNear(but({ raycast: () => null, groundHeight: (x, z) => (x > 140 ? w.waterLevel - 2 : w.groundHeight(x, z)) }), 138, 115);
  assert.ok(wet.x < 140 && !w.indoors(wet.x, wet.z), 'the east of it is the river');
  const gone = openNear(but({ isLoaded: (x) => x < 140.3 }), 138, 115);
  assert.ok(gone.x < 140.3 && !w.indoors(gone.x, gone.z), 'the east of it is not there yet');
  assert.deepEqual(openNear(but({ isLoaded: () => false }), 138, 115), { x: 138, z: 115 });
});
