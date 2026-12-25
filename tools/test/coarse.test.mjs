// The same shapes from further off, src/render/sculpt.js, and what is in those
// who burn. The finest ones: bodies.test.mjs.

import test from 'node:test';
import assert from 'node:assert/strict';

import { LEVELS } from '../../src/render/rigs.js';
import { body } from '../../src/render/bodies.js';
import { names, shape, inspect } from './moulds.mjs';

inspect([1, 2]);

test('from further off there is less of everybody', () => {
  for (const name of names) {
    const [near, far] = [1, 2].map((l) => shape(name, l).count / 3);
    assert.ok(near < 31000 && far < 10000 && far < near * 0.68, `${name}: ${near}, ${far}`);
  }
  assert.ok(LEVELS[0] < LEVELS[1] && LEVELS[1] < LEVELS[2]);
});

test('making one twice gives the same one', () => {
  for (const [name, level] of [['soldier', 2], ['tyrant', 2], ['machine', 2]]) {
    const a = shape(name, level), b = body(name, level);
    assert.ok(Buffer.from(a.corners).equals(Buffer.from(b.corners)), name);
    assert.equal(a.count, b.count);
  }
});
