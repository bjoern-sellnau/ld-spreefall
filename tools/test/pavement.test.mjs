// The street that is drawn against the one the game goes by, and whether
// those who stand on it stand on the one that one sees: src/engine/pavement.js.

import test from 'node:test';
import assert from 'node:assert/strict';

import { town, plan, GROUND } from './town.mjs';
import { groundPolygon, box } from '../geometry.mjs';
import { Pavement } from '../../src/engine/pavement.js';
import { MAT, FACADE_FLAG } from '../../src/shared/constants.js';

const near = (a, b, by = 0.012) => Math.abs(a - b) < by;
const flat = () => GROUND;
/** Two tiles each way: a pavement in one piece all along it, a square, a bridge, a house and a low step. */
const place = () => town(({ mesh, house, ribbon }) => {
  ribbon(mesh, [[20, 63], [170, 63]], 3, MAT.PAVEMENT, flat, { lift: 0.12, piece: 200 });
  groundPolygon(mesh, plan(40, 100, 60, 180), [], MAT.PAVEMENT, flat, { lift: 0.05 });
  groundPolygon(mesh, plan(110, 20, 118, 180), [], MAT.PAVEMENT, flat, { lift: 5 });
  house(130, 110, 150, 130);
  box(mesh, 80, GROUND + 0.15, 80, 6, 0.3, 6, MAT.CONCRETE);
}, 2);
const settle = (p) => { let n = 0; while (p.wanted.length) { p.work(0); n++; } return n; };

test('a foot is told how far the pavement is over the ground of the game, once it has been looked at', () => {
  const w = place(), p = new Pavement(w), over = (x, z) => { p.over(x, z); settle(p); return p.over(x, z); };
  assert.equal(p.over(50, 63), 0, 'nobody waits for it');
  assert.ok(p.wanted.length === 1, 'but it has been asked for');
  // One piece of it in every picture, however little time there is.
  const pieces = p.wanted[0].left.length;
  assert.ok(pieces > 1 && settle(p) === pieces, `${pieces} pieces`);
  assert.ok(near(p.over(50, 63), 0.12), `${p.over(50, 63)}`);
  assert.ok(near(over(50, 40), 0));
  assert.ok(near(over(50, 150), 0.05));
  // Over the edge of the tile that most of it is in.
  for (const x of [60, 99.9, 100.1, 160]) assert.ok(near(over(x, 63), 0.12), `at ${x}: ${over(x, 63)}`);
  // Under a bridge one stands under it, and neither a roof nor a step is street.
  assert.ok(near(over(114, 40), 0));
  assert.ok(near(over(140, 120), 0));
  assert.ok(near(over(80, 80), 0), `${over(80, 80)}`);
  // And there is nothing beyond the city.
  assert.equal(over(-50, 20), 0);
  assert.equal(over(500, 20), 0);
});

test('what lies under it is under it: the filling between the streets, and a slope', () => {
  const slope = (x, z) => GROUND + 0.02 * x;
  const w = town(({ mesh }) => {
    // The town of the tests has a street everywhere. Here that is out of the way.
    for (const list of Object.values(mesh)) list.length = 0;
    groundPolygon(mesh, plan(0, 0, 100, 50), [], MAT.PAVEMENT, flat, { lift: -0.09, flags: FACADE_FLAG.BASE });
    groundPolygon(mesh, plan(0, 50, 100, 100), [], MAT.PAVEMENT, slope, { lift: 0 });
  });
  const p = new Pavement(w);
  p.over(20, 20); settle(p);
  assert.ok(near(p.over(20, 20), -0.09), `${p.over(20, 20)}`);
  // Two centimetres a metre against a field that is flat: that is what is drawn.
  assert.ok(near(p.over(10, 80), 0.2), `${p.over(10, 80)}`);
  assert.equal(p.over(60, 80), 0, 'and what is further off than a step is something else');
});

test('rubble hides the pavement, a hole takes it along, and a district that goes takes what is known of it', () => {
  const w = place(), p = new Pavement(w);
  p.over(50, 63); settle(p);
  let high = 0;
  w.heaps = { at: () => high };
  assert.ok(near(p.over(50, 63), 0.12));
  high = 0.06; assert.ok(near(p.over(50, 63), 0.06));
  high = 0.8; assert.equal(p.over(50, 63), 0);
  high = 0;
  w.craterOffset = () => -2;
  assert.ok(near(p.over(50, 63), 0.12), 'the street goes down with the ground under it');
  const gone = w.districts.keys().next().value;
  w.unloadDistrict(gone);
  assert.equal(p.areas.size, 0);
  assert.equal(p.over(50, 63), 0);
  assert.equal(p.wanted.length, 0, 'and nobody asks for what is not there');
});

test('however many places are asked about, only so many are kept', () => {
  const w = town(() => {}, 8), p = new Pavement(w);
  for (let z = 50; z < 800; z += 100) for (let x = 50; x < 800; x += 100) p.over(x, z);
  settle(p);
  assert.ok(p.areas.size <= 48, `${p.areas.size} areas`);
  assert.ok(near(p.over(750, 750), 0));
});
