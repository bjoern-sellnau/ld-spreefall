// The pictures of smoke that are made at load: that each knows its own shape
// from six sides, that none runs over into the next, and that what glows has
// the colour of something that hot.

import test from 'node:test';
import assert from 'node:assert/strict';

import { PUFFS, PUFF_TILES, PuffMaps, blockOf, buildRelief, glowOf, photograph } from '../../src/engine/puffmaps.js';

/** Whether two long rows of numbers are the same. Not deepEqual, which would write out every difference. */
const same = (a, b) => a.length === b.length && Buffer.compare(Buffer.from(a.buffer, a.byteOffset, a.byteLength), Buffer.from(b.buffer, b.byteOffset, b.byteLength)) === 0;

const maps = new PuffMaps().all();
const T = PUFFS.tile;
/** The eight answers at a point of a picture, nought to one. */
const at = (tile, x, y) => {
  const o = ((Math.floor(tile / PUFFS.across) * T + y) * maps.size + (tile % PUFFS.across) * T + x) * 4;
  return [...maps.a.subarray(o, o + 4), ...maps.b.subarray(o, o + 4)].map((v) => v / 255);
};
const [RIGHT, ABOVE, FRONT, HIDES, LEFT, BELOW, BEHIND] = [0, 1, 2, 3, 4, 5, 6];

test('a ball is lit on the side the light comes from, whichever of the six it is', () => {
  const N = 32, rho = new Float32Array(N ** 3);
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (Math.hypot(x - 15.5, y - 15.5, z - 15.5) < 11) rho[(z * N + y) * N + x] = 1;
  }
  const out = photograph(rho, N, 10), P = (x, y) => out.subarray((y * N + x) * 8, (y * N + x) * 8 + 8);
  assert.ok(P(24, 15)[RIGHT] > P(24, 15)[LEFT] * 3 && P(7, 15)[LEFT] > P(7, 15)[RIGHT] * 3, 'right and left');
  assert.ok(P(15, 24)[ABOVE] > P(15, 24)[BELOW] * 3 && P(15, 7)[BELOW] > P(15, 7)[ABOVE] * 3, 'above and below');
  assert.ok(P(15, 15)[FRONT] > P(15, 15)[BEHIND] * 3, 'in front and behind');
  assert.ok(P(15, 15)[HIDES] > 0.95 && P(1, 1)[HIDES] === 0);
  // From behind it is only light where there is little of it: at the edge.
  assert.ok(P(25, 15)[BEHIND] > P(15, 15)[BEHIND] * 1.5);
});

test('every puff has a body: bright on the lit side, dark on the other, and open round its edge', () => {
  for (let t = 0; t < PUFF_TILES; t++) {
    const sum = [0, 0, 0, 0], tally = [0, 0];
    let hides = 0;
    for (let y = 0; y < T; y += 2) for (let x = 0; x < T; x += 2) {
      const p = at(t, x, y);
      hides = Math.max(hides, p[HIDES]);
      if (p[HIDES] < 0.3) continue;
      const side = x < T / 2 ? 0 : 1;
      sum[side] += p[RIGHT]; sum[2 + side] += p[LEFT]; tally[side]++;
    }
    assert.ok(hides > (t < PUFFS.tongue[0] ? 0.9 : 0.5), `picture ${t} hides ${hides}`);
    if (t < PUFFS.tongue[0]) {
      assert.ok(sum[1] / tally[1] > sum[0] / tally[0] * 1.15, `${t}: lighter on the right with the light on the right`);
      assert.ok(sum[2] / tally[0] > sum[3] / tally[1] * 1.15, `${t}: and on the left with it on the left`);
    }
  }
});

test('no picture reaches its own edge, or the one next to it would show there', () => {
  for (let t = 0; t < PUFF_TILES; t++) for (let i = 0; i < T; i++) {
    for (const [x, y] of [[i, 0], [i, T - 1], [0, i], [T - 1, i]]) assert.equal(at(t, x, y)[HIDES], 0, `${t} at ${x}, ${y}`);
  }
});

test('and where there is nothing its answers go on past the edge, not down to black', () => {
  let looked = 0;
  for (let t = 0; t < PUFFS.tongue[0]; t++) for (let y = 4; y < T - 4; y++) for (let x = 4; x < T - 4; x++) {
    const p = at(t, x, y), q = at(t, x + 1, y);
    if (!(p[HIDES] > 0 && q[HIDES] === 0)) continue;
    looked++;
    assert.ok(q[ABOVE] + q[BELOW] > (p[ABOVE] + p[BELOW]) * 0.5, `${t} at ${x}, ${y}`);
  }
  assert.ok(looked > 200);
});

test('no two are alike, and they are the same ones every time', () => {
  const seen = new Set();
  for (let t = 0; t < PUFF_TILES; t++) seen.add(Array.from({ length: 64 }, (_, i) => Math.round(at(t, 20 + (i % 8) * 12, 20 + (i >> 3) * 12)[HIDES] * 9)).join());
  assert.equal(seen.size, PUFF_TILES);
  assert.ok(same(blockOf(3).rho, blockOf(3).rho));
});

test('the small lumps go on over the edge without a seam', () => {
  const S = PUFFS.relief, L = maps.lumps, v = (x, y, c) => L[(y * S + x) * 4 + c];
  for (let c = 0; c < 4; c++) {
    let inside = 0, seam = 0;
    for (let y = 0; y < S; y++) {
      for (let x = 1; x < S; x++) inside = Math.max(inside, Math.abs(v(x, y, c) - v(x - 1, y, c)));
      seam = Math.max(seam, Math.abs(v(0, y, c) - v(S - 1, y, c)), Math.abs(v(y, 0, c) - v(y, S - 1, c)));
    }
    assert.ok(seam <= inside * 1.1, `channel ${c}: ${seam} across the edge, ${inside} within`);
  }
});

test('made a little at a time they are what they are made at once', () => {
  assert.ok(same(maps.lumps, buildRelief()), 'the small lumps');
  const M = new PuffMaps();
  let goes = 0;
  while (!M.step()) goes++;
  assert.ok(goes > 20 && M.ready && M.step(), `${goes + 1} goes`);
  assert.ok(same(M.a, maps.a) && same(M.b, maps.b), 'and the pictures');
});

test('what glows has the colour of something as hot as that', () => {
  // Back to where the eye has it. A filament lamp, illuminant A at 2856 K, is
  // at 0.4476, 0.4074 in every table.
  const xy = (k) => {
    const { r, g, b } = glowOf(k);
    const X = 0.4124564 * r + 0.3575761 * g + 0.1804375 * b, Y = 0.2126729 * r + 0.7151522 * g + 0.0721750 * b, Z = 0.0193339 * r + 0.1191920 * g + 0.9503041 * b;
    return [X / (X + Y + Z), Y / (X + Y + Z)];
  };
  const [x, y] = xy(2856);
  assert.ok(Math.hypot(x - 0.4476, y - 0.4074) < 0.004, `${x.toFixed(4)}, ${y.toFixed(4)}`);
  let last = { g: 0, b: -1, power: 0 };
  for (let k = 1500; k <= 3200; k += 100) {
    const c = glowOf(k);
    assert.ok(c.g > last.g && c.b >= last.b && c.power > last.power, `${k} K is lighter and brighter`);
    last = c;
  }
  assert.ok(glowOf(1500).power < glowOf(2750).power / 40, 'and a fire that cools goes out rather than fades');
});
