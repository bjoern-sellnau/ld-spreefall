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
  assert.equal(gate.full(4), true);
  gl.finish(1);
  assert.equal(gate.full(5), false);
  assert.equal(gate.waiting.length, 2);
  assert.equal(gate.held, 2, 'the debug panel says how often');
  assert.equal(gl.fences.filter((f) => f.there).length, 2, 'and no fence is left lying about');
});

test('a card that has not answered yet gets one frame more a second, and no fence is forgotten', () => {
  const gl = card(), gate = new FrameGate(gl, 3);
  for (let i = 0; i < 3; i++) gate.mark(0);
  assert.equal(gate.full(900), true, 'it is given a second');
  assert.equal(gate.full(1001), false);
  assert.equal(gate.waiting.length, 3, 'and still asked about the three');
  gate.mark(1001);
  assert.equal(gate.full(1010), true, 'one more, not three');
  assert.equal(gate.full(2002), false);
  gate.mark(2002);
  // The answer comes after twelve seconds, and is heard.
  gl.finish(1);
  assert.equal(gate.full(12100), false, 'it has been ten seconds since the last one');
  assert.equal(gate.answered, true);
  assert.equal(gate.waiting.length, 4);
  gate.mark(12100);
  assert.equal(gate.full(13500), true, 'from now on it is waited for');
  gl.finish(3);
  assert.equal(gate.full(13600), false);
  assert.equal(gate.waiting.length, 2);
  assert.equal(gl.fences.filter((f) => f.there).length, 2);
});

test('a driver that never answers does not stop the game', () => {
  const gl = card(), gate = new FrameGate(gl, 3);
  for (let i = 0; i < 3; i++) gate.mark(0);
  assert.equal(gate.full(19000), false);
  gate.mark(19000);
  assert.equal(gate.full(19100), true);
  let drawn = 0;
  for (let t = 20001; t < 25000; t += 16) if (!gate.full(t)) { gate.mark(t); drawn++; }
  assert.equal(drawn, 313, 'after twenty seconds there is no gate any more');
  assert.equal(gate.waiting.length, 64, 'and the fences do not pile up in place of the frames');
  // Should it answer after all, the gate is there again.
  gl.finish(10);
  assert.equal(gate.full(25001), true);
  assert.equal(gate.answered, true);
});

test('a slow card that has answered before is waited for', () => {
  const gl = card(), gate = new FrameGate(gl, 3);
  gate.mark(0); gl.finish(1); gate.full(1);
  for (let i = 0; i < 3; i++) gate.mark(10);
  assert.equal(gate.full(6000), true, 'six seconds for a frame is slow, not dead');
  assert.equal(gate.full(10011), false);
  gate.mark(10011);
  assert.equal(gate.full(10020), true, 'and it is one frame that goes past, not three');
});

test('a fence that got lost is not asked about for ever', () => {
  const gl = card(), gate = new FrameGate(gl, 3);
  for (let i = 0; i < 3; i++) gate.mark(i);
  gl.fences[1].done = true;
  assert.equal(gate.full(5), false, 'the second is down, so the first frame is through as well');
  assert.equal(gate.waiting.length, 1);
  assert.deepEqual(gl.fences.map((f) => f.there), [false, false, true]);
});

/** A card with a clock: the nth frame takes so many milliseconds, one after the other. */
function slowCard(cost) {
  const gl = card();
  let free = 0;
  gl.now = 0;
  gl.fenceSync = function () { const f = { at: free = Math.max(free, this.now) + cost(this.fences.length), there: true }; this.fences.push(f); return f; };
  gl.getSyncParameter = function (f) { return f.at <= this.now ? 3 : 4; };
  gl.behind = function () { return this.fences.filter((f) => f.at > this.now).length; };
  return gl;
}

test('however slow a card is, it catches up with the frames', () => {
  const run = (cost, seconds) => {
    const gl = slowCard(cost), gate = new FrameGate(gl, 3);
    let worst = 0, late = 0;
    for (let t = 0; t < seconds * 1000; t += 16) {
      gl.now = t;
      if (!gate.full(t)) gate.mark(t);
      worst = Math.max(worst, gl.behind());
      if (t > seconds * 500) late = Math.max(late, gl.behind());
    }
    return { worst, late, answered: gate.answered };
  };
  // The first frame of a tier in a browser that draws with the processor: ten
  // seconds for the programs, and then eight tenths a picture. This one never
  // came back: at the end of these hundred seconds there were 187 in front.
  const first = run((n) => (n === 0 ? 10000 : 800), 100);
  assert.ok(first.worst <= 13, `${first.worst} frames in front of the card`);
  assert.equal(first.late, 3);
  // Programs that take half a minute, so that for a while there is no gate.
  const long = run((n) => (n === 0 ? 30000 : 100), 400);
  assert.ok(long.answered);
  assert.equal(long.late, 3);
  // Four seconds a picture, all the way: three of them are twelve.
  const four = run(() => 4000, 200);
  assert.ok(four.worst <= 6, `${four.worst} at four seconds each`);
  assert.equal(four.late, 3);
  // And one that is quick is never held back.
  assert.equal(run(() => 5, 20).worst, 1);
});

test('fences that went with the context are not waited for', () => {
  const gl = card(), gate = new FrameGate(gl, 3);
  for (let i = 0; i < 3; i++) gate.mark(0);
  gl.lost = true;
  assert.equal(gate.full(1), false);
  assert.equal(gate.waiting.length, 0);
  assert.equal(gate.answered, false, 'and are no answer either');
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
