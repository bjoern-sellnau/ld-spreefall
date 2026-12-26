// The Gate, the two houses beside it, the parliament, the cathedral, the towers,
// the town hall and the two churches of brick: what the builders make of the
// outlines the map has of them. temples.test.mjs has the other half, so that the
// two run side by side; what is asked of all of them is in stand.mjs.

import test from 'node:test';
import assert from 'node:assert/strict';

import { examine, porch, stand, walk, GROUND } from './stand.mjs';
import { AXES, PASSAGES } from './core.mjs';

const gate = examine('brandenburg_gate', { doors: 0, out: 0.01, fine: 46000, far: 2100, shut: false, up: PASSAGES.map((x) => [[[x, 30], [x, -30]], 0]) });

test('brandenburg_gate: one goes through it by its five passages and nowhere else', () => {
  const s = stand('brandenburg_gate', gate());
  for (const x of AXES) assert.ok(!walk(s, [[x, 30], [x, -30]]).came, `one walks through the wall at ${x}`);
  // From one passage into the next one either: a wall with a column at both its ends.
  for (const x of AXES.slice(1, 5)) for (const z of [-3.6, 0, 3.6]) assert.ok(!walk(s, [[x - 2.4, z], [x + 2.4, z]]).came, `one walks across at ${x}, ${z}`);
  // And round its ends one is outside.
  for (const e of [-1, 1]) assert.ok(walk(s, [[e * 18, 30], [e * 18, -30]]).came);
});

examine('torhaus_nord', { out: 1.75, fine: 8200, far: 1900, up: [[[[0, 25], [0, 6.6]], 0]] });
examine('torhaus_sued', { out: 1.65, fine: 8200, far: 1900, up: [[[[0, 25], [0, 6.6]], 0]] });
examine('reichstag', { doors: 3, out: 11.4, fine: 51500, far: 3800, open: 3, stands: 1.5, up: porch(75, 44.3, 5.2, 14) });
examine('berliner_dom', { doors: 3, out: 8.3, fine: 52000, far: 9100, up: porch(60, 29.4, 2.4, 5.5), also: [16, 20] });
examine('tv_tower', { doors: 0, out: 1.5, fine: 6800, far: 1100, open: 4, also: [199, 222] });
const victory = examine('siegessaeule', { doors: 0, out: 0.3, fine: 25500, far: 4800, up: porch(50, 13.8, 1.8, 10), also: [13.5] });

test('siegessaeule: a round between two of the columns round its hall goes in as far as the mosaic, and one at a column does not', () => {
  const s = stand('siegessaeule', victory());
  for (let i = 0; i < 32; i++) {
    const a = (i + 1) / 32 * Math.PI * 2, [x0, z0] = s.at(Math.cos(a) * 30, Math.sin(a) * 30), [x1, z1] = s.at(0, 0);
    const h = s.world.raycast(x0, GROUND + 13.5, z0, (x1 - x0) / 30, 0, (z1 - z0) / 30, 30), in_ = 30 - h.t;
    assert.ok(i % 2 ? in_ > 4.7 && in_ < 5.2 : in_ > 8.1 && in_ < 8.4, `${i}: ${in_.toFixed(2)} m from the middle`);
  }
});

examine('rotes_rathaus', { out: 2.7, fine: 36000, far: 1000 });
examine('marienkirche', { out: 1.3, fine: 9000, far: 800, open: 1.5 });
examine('nikolaikirche', { out: 1.5, fine: 6900, far: 1100 });
