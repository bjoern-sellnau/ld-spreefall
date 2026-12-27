// The shapes people, machines and demons have, as fine as they get:
// src/render/sculpt.js makes them out of what bodies.js, passers.js, steel.js
// and monsters.js say. What there is less of from further off: coarse.test.mjs.

import test from 'node:test';
import assert from 'node:assert/strict';

import { SHAPES, STUFF, CAST, shapeOf } from '../../src/render/rigs.js';
import { makeDemon, makeGrunt } from '../../src/game/demons.js';
import { flesh, known, inspect } from './moulds.mjs';

test('whoever may turn up has a shape, and somebody in him if he can burn', () => {
  for (const [mode, all] of Object.entries(CAST)) for (const name of all) assert.ok(SHAPES[name], `${name} of ${mode}`);
  for (const name of flesh) {
    if (name === 'machine') continue;
    assert.ok(SHAPES[SHAPES[name].within] && SHAPES[SHAPES[name].within].bones, `${name} has a skeleton`);
  }
  const who = (more) => shapeOf({ look: 1, scale: 1, who: 0.3, ...more });
  assert.equal(who({}), 'soldier');
  assert.equal(who({ machine: true }), 'machine');
  for (const kind of ['ghoul', 'brute', 'tyrant']) { const s = { who: 0.1 }; makeDemon(s, kind); assert.equal(shapeOf(s), kind); }
  const grunt = { who: 0.1 };
  makeGrunt(grunt);
  assert.equal(shapeOf(grunt), 'grunt');
  assert.equal(who({ look: 6 }), 'stalker');
  const passers = new Set();
  for (let i = 0; i < 40; i++) passers.add(shapeOf({ civilian: true, who: i / 40 }));
  assert.equal(passers.size, 4, 'four sorts of people walk about');
});

test('everything somebody can be made of is painted somehow', () => {
  for (const [name, s] of Object.entries(STUFF)) assert.ok(known.has(s), `${name} (${s})`);
});

inspect([0]);
