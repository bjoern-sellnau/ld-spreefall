// The gate in front of the card: a frame is only begun when the card has not
// too many of them in front of it already. Driven by hand, with a card that
// finishes when it is told to.

import test from 'node:test';
import assert from 'node:assert/strict';
import { FrameGate } from '../../src/engine/gate.js';
import { Loop } from '../../src/engine/loop.js';

function card() {
  const fences = [];
  return {
    SYNC_GPU_COMMANDS_COMPLETE: 1, SYNC_STATUS: 2, SIGNALED: 3, UNSIGNALED: 4,
    fences,
    lost: false,
    fenceSync() { const f = { done: false, there: true }; fences.push(f); return f; },
    getSyncParameter(f) { return this.lost ? null : f.done ? 3 : 4; },
    deleteSync(f) { f.there = false; },
    finish(n) { for (let i = 0; i < n; i++) { const f = fences.find((x) => !x.done); if (f) f.done = true; } },
  };
}

test('three frames may be under way and the fourth waits for the first of them', () => {
  const gl = card(), gate = new FrameGate(gl, 3);
  for (let i = 0; i < 3; i++) { assert.equal(gate.full(i), false); gate.mark(i); }
  assert.equal(gate.full(4), true);
  gl.finish(1);
  assert.equal(gate.full(5), false);
  assert.equal(gate.waiting.length, 2);
  assert.equal(gl.fences.filter((f) => f.there).length, 2, 'and no fence is left lying about');
});

test('a driver that never answers does not stop the game', () => {
  const gl = card(), gate = new FrameGate(gl, 3);
  for (let i = 0; i < 3; i++) gate.mark(0);
  assert.equal(gate.full(900), true, 'it is given a second');
  assert.equal(gate.full(1001), false, 'and then not asked any more');
  assert.equal(gate.waiting.length, 0);
});

test('a slow card that has answered before is waited for', () => {
  const gl = card(), gate = new FrameGate(gl, 3);
  gate.mark(0); gl.finish(1); gate.full(1);
  for (let i = 0; i < 3; i++) gate.mark(10);
  assert.equal(gate.full(6000), true, 'six seconds for a frame is slow, not dead');
  assert.equal(gate.full(10011), false);
});

test('fences that went with the context are not waited for', () => {
  const gl = card(), gate = new FrameGate(gl, 3);
  for (let i = 0; i < 3; i++) gate.mark(0);
  gl.lost = true;
  assert.equal(gate.full(1), false);
});

test('a frame that was held back is as long as the wait was', () => {
  let next = null;
  globalThis.requestAnimationFrame = (f) => { next = f; return 1; };
  globalThis.cancelAnimationFrame = () => { next = null; };
  let steps = 0, drawn = 0, busy = false;
  const loop = new Loop({ onFixed: () => { steps++; }, onRender: () => { drawn++; } });
  loop.hold = () => busy;
  const frame = (at) => { const f = next; next = null; f(at); };
  loop.start();
  frame(1000);
  assert.equal(drawn, 1);
  busy = true;
  frame(1016); frame(1033); frame(1050);
  assert.equal(drawn, 1, 'nothing is drawn while the card is busy');
  assert.equal(steps, 0);
  busy = false;
  frame(1100);
  assert.equal(drawn, 2);
  assert.equal(steps, 6, 'a tenth of a second went by, and all of it is simulated');
  assert.ok(loop.stats.intervalMs > 20, 'and the loop knows how slow it was');
});
