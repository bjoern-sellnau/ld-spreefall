// Rubble: how much of it there is, how steep it lies, and where it cannot.

import test from 'node:test';
import assert from 'node:assert/strict';

import { GRID, Heaps, LEAVES } from '../../src/game/heap.js';
import { Sink } from '../../src/game/cut.js';
import { POS_SCALE, VERTEX_STRIDE } from '../../src/shared/constants.js';
import { town, GROUND } from './town.mjs';

const open = (tiles = 1) => { const world = town(() => {}, tiles), h = new Heaps(world); world.heaps = h; return { world, h }; };
/** Lets it slide until it lies. */
function lie(h) {
  for (let i = 0; h.sliding; i++) { assert.ok(i < 400, 'it comes to rest'); h.slide(); }
}
/** What lies there in all, off the places it is kept at. */
function lies(h) {
  let v = 0;
  for (const t of h.tiles.values()) for (const q of t.h) v += q * GRID * GRID;
  return v;
}

test('what is poured out is there, and is ground to stand on', () => {
  const { world, h } = open();
  const was = world.groundHeight(50, 50);
  assert.ok(Math.abs(h.pour(50, 50, 60) - 60) < 0.01);
  lie(h);
  assert.ok(Math.abs(lies(h) - 60) < 0.6, `sixty cubic metres, and ${lies(h).toFixed(1)} of them lie there`);
  assert.ok(Math.abs(h.volume - 60) < 0.6);
  assert.ok(world.groundHeight(50, 50) > was + 1);
  assert.equal(world.earthHeight(50, 50), was, 'the street under it is where it was');
  assert.equal(world.groundHeight(80, 80), was);
});

test('it lies no steeper than broken stone does', () => {
  const { h } = open();
  for (let i = 0; i < 12; i++) { h.pour(50, 50, 80, 2); h.slide(); }
  lie(h);
  let steepest = 0, highest = 0;
  for (let j = 5; j < 45; j++) for (let i = 5; i < 45; i++) {
    highest = Math.max(highest, h.node(i, j));
    steepest = Math.max(steepest, Math.abs(h.node(i, j) - h.node(i + 1, j)) / GRID, Math.abs(h.node(i, j) - h.node(i, j + 1)) / GRID);
  }
  assert.ok(highest > 4, `a heap of a thousand cubic metres is ${highest.toFixed(1)} m high`);
  assert.ok(steepest < 0.8, `and nowhere steeper than ${(Math.atan(steepest) * 57.3).toFixed(0)} degrees`);
});

test('none of it goes where something stands', () => {
  const { h } = open();
  // A house east of the line x = 50.
  h.open = (x) => x < 50;
  h.pour(48, 50, 400, 3);
  lie(h);
  assert.equal(h.at(53, 50), 0);
  assert.ok(h.at(46, 50) > 1);
  assert.ok(Math.abs(lies(h) - 400) < 4, 'and nothing is lost for it');
});

test('over the line between two tiles it is one heap', () => {
  const { world, h } = open(2);
  h.pour(100, 50, 200, 3);
  lie(h);
  assert.equal(h.tiles.size, 2);
  assert.ok(Math.abs(h.at(99.9, 50) - h.at(100.1, 50)) < 0.12);
  assert.ok(Math.abs(world.groundHeight(99.9, 50) - world.groundHeight(100.1, 50)) < 0.15);
  assert.ok(Math.abs(lies(h) - 200) < 2);
});

test('a great deal of it spreads instead of piling up into the sky', () => {
  const { h } = open();
  h.pour(50, 50, 6000, 5);
  lie(h);
  assert.ok(Math.abs(lies(h) - 6000) < 30, 'all of it is there');
  let highest = 0;
  for (let j = 0; j < 50; j++) for (let i = 0; i < 50; i++) highest = Math.max(highest, h.node(i, j));
  assert.ok(highest > 8 && highest < 13, `${highest.toFixed(1)} m high`);
});

test('a blast on top of it throws it away, and a circle can be swept', () => {
  const { h } = open();
  h.pour(50, 50, 200, 4);
  h.pour(20, 20, 50, 2);
  lie(h);
  const was = h.at(50, 50);
  h.scoop(50, 50, 6);
  lie(h);
  assert.ok(was > 3 && h.at(50, 50) < 0.6, `${was.toFixed(1)} m of it, and then ${h.at(50, 50).toFixed(1)}`);
  assert.ok(h.at(20, 20) > 0.5, 'the other one is still there');
  assert.equal(h.sweep(20, 20, 12), true);
  assert.equal(h.at(20, 20), 0);
  assert.equal(h.sweep(20, 20, 12), false);
});

test('what is drawn of it is where one stands on it', () => {
  const { world, h } = open();
  h.pour(50, 50, 260, 4);
  lie(h);
  const sink = new Sink(0, 0, 0);
  for (const row of h.mound(0, sink, 2, 0)) assert.equal(row, undefined);
  assert.ok(sink.n > 60, 'there is a mesh');
  let worst = 0;
  for (let i = 0; i < sink.n; i++) {
    const o = i * VERTEX_STRIDE;
    const x = sink.view.getInt16(o, true) / POS_SCALE, y = sink.view.getInt16(o + 2, true) / POS_SCALE, z = sink.view.getInt16(o + 4, true) / POS_SCALE;
    // Where it runs out it goes a little way into the street.
    if (h.at(x, z) < 0.3) continue;
    worst = Math.max(worst, Math.abs(y - world.groundHeight(x, z)));
  }
  assert.ok(worst < 0.55, `never more than ${worst.toFixed(2)} m off`);
});

test('a third of a house is what is left of it', () => {
  assert.equal(LEAVES, 0.33);
});
