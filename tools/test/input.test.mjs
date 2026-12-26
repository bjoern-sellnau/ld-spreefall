// The mouse: asked for as it is, then as the system moves it, and a browser
// that will not give it at all is not an error.

import test from 'node:test';
import assert from 'node:assert/strict';
import { Input } from '../../src/engine/input.js';

/** An input on a picture that answers a request for the mouse as `answer` says. */
function input(answer) {
  const page = { addEventListener() {}, body: {} };
  globalThis.document = page;
  globalThis.window = page;
  const asked = [];
  const canvas = { addEventListener() {}, requestPointerLock(how) { asked.push(how); return answer(asked.length); } };
  return { it: new Input(canvas), asked };
}
const refused = () => Promise.reject(new Error('A user gesture is required to request Pointer Lock.'));
const settled = () => new Promise((r) => setTimeout(r, 5));

test('the mouse is asked for as the hand moves it, once when that is given', async () => {
  const { it, asked } = input(() => Promise.resolve());
  it.requestLock();
  await settled();
  assert.deepEqual(asked, [{ unadjustedMovement: true }]);
});

test('where that is not to be had it is asked for as the system moves it', async () => {
  const { it, asked } = input((n) => (n === 1 ? refused() : Promise.resolve()));
  it.requestLock();
  await settled();
  assert.deepEqual(asked, [{ unadjustedMovement: true }, undefined]);
});

test('and a browser that will not give it is not an error, and can be asked again', async () => {
  const loose = [];
  const hear = (e) => loose.push(e);
  process.on('unhandledRejection', hear);
  const { it, asked } = input(refused);
  it.requestLock();
  await settled();
  assert.equal(asked.length, 2);
  it.requestLock();
  await settled();
  process.off('unhandledRejection', hear);
  assert.equal(asked.length, 4);
  assert.deepEqual(loose, []);
});

test('an older browser answers with nothing', async () => {
  const { it, asked } = input(() => undefined);
  it.requestLock();
  await settled();
  assert.equal(asked.length, 1);
  const none = input(() => undefined);
  delete none.it.canvas.requestPointerLock;
  none.it.requestLock();
});
