// The air over the city, src/render/next/atmosphere.js: whether what comes
// out of the sums is a sky, and whether the shortcuts taken keep to it.

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SkyTable, hazePhase, airPhase, sunlight, transmittance, skyHarmonics, harmonicsAt,
} from '../../src/render/next/atmosphere.js';
import { layerFor } from '../../src/render/next/sky.js';

const deg = Math.PI / 180;
const lum = (c) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;

/** What a table gives in a direction, for a sun that stands south. */
const seen = (t, altitude, x, y, z) => {
  const s = [0, Math.sin(altitude), Math.cos(altitude)];
  return t.look(t.clear, y, Math.atan2(z, x) - Math.PI / 2, x * s[0] + y * s[1] + z * s[2], [0, 0, 0]);
};

test('what the haze and the air scatter adds up to what there was', () => {
  for (const phase of [(c) => hazePhase(c), (c) => hazePhase(c, 0.2), airPhase]) {
    let sum = 0;
    const n = 4000;
    for (let i = 0; i < n; i++) sum += phase(-1 + 2 * (i + 0.5) / n) * 2 * Math.PI * (2 / n);
    assert.ok(Math.abs(sum - 1) < 0.002, `${sum}`);
  }
});

test('the sun is weaker and redder the lower it stands, and gone below the horizon', () => {
  const high = sunlight(60 * deg), low = sunlight(5 * deg), under = sunlight(-3 * deg);
  assert.ok(lum(high) > lum(low) * 2);
  assert.ok(high[2] / high[0] > 0.7 && high[2] / high[0] < 0.95, 'nearly white at noon');
  assert.ok(low[2] / low[0] < 0.25, 'orange at five degrees');
  assert.equal(lum(under), 0);
  // And stronger on top of the clouds than under the haze.
  assert.ok(transmittance(1.8, Math.sin(20 * deg))[0] > transmittance(0.05, Math.sin(20 * deg))[0]);
});

const table = new SkyTable();

test('a clear sky is blue overhead and pale at the rim', () => {
  const a = 45 * deg;
  table.follow(a);
  const top = seen(table, a, 0, 1, 0).slice(), rim = seen(table, a, 0.99, 0.06, 0.1).slice();
  assert.ok(top[2] / top[0] > 2, `${top}`);
  assert.ok(rim[2] / rim[0] < top[2] / top[0] * 0.85, `${rim}`);
  assert.ok(lum(rim) > lum(top) * 1.5, 'and brighter there');
  // Brighter round the sun than anywhere else.
  const near = seen(table, a, 0, Math.sin(a), Math.cos(a)).slice();
  assert.ok(lum(near) > lum(top) * 4, `${near}`);
});

test('it gives the ground between a tenth and a third of what the sun does', () => {
  // The share of diffuse light under a clear sky; the source is in the plan.
  for (const d of [40, 50, 60]) {
    const a = d * deg;
    table.follow(a);
    const h = skyHarmonics((x, y, z, c) => {
      const s = seen(table, a, x, y, z);
      c[0] = s[0]; c[1] = s[1]; c[2] = s[2];
      return c;
    });
    const share = lum(harmonicsAt(h, 0, 1, 0)) / (lum(sunlight(a)) * Math.sin(a));
    assert.ok(share > 0.1 && share < 0.33, `${d} degrees: ${share.toFixed(3)}`);
  }
});

test('nine numbers hold an even sky: all of it on the ground and half on a wall', () => {
  const h = skyHarmonics((x, y, z, c) => { c[0] = 1; c[1] = 2; c[2] = 0.5; return c; });
  const up = harmonicsAt(h, 0, 1, 0), wall = harmonicsAt(h, 1, 0, 0), down = harmonicsAt(h, 0, -1, 0);
  assert.ok(Math.abs(up[0] - 1) < 0.05, `${up}`);
  assert.ok(Math.abs(up[1] - 2) < 0.1);
  assert.ok(Math.abs(wall[0] - 0.5) < 0.05, `${wall}`);
  assert.ok(Math.abs(down[0]) < 0.08, `${down}`);
});

test('a few rows a frame end up where all of them at once do', () => {
  const at = 0.60, to = 0.62;
  const once = new SkyTable(), bits = new SkyTable();
  once.follow(to);
  assert.equal(bits.follow(at), true, 'the first time all at once');
  assert.equal(bits.follow(at), false, 'and nothing to do after that');
  let frames = 0;
  while (!bits.follow(to, 5)) { if (++frames > 40) break; }
  assert.equal(frames, Math.ceil(bits.up / 5) - 1);
  assert.equal(bits.altitude, to);
  for (let i = 0; i < once.clear.length; i += 97) assert.ok(Math.abs(once.clear[i] - bits.clear[i]) < 1e-6);
});

test('the greyer the weather the more cloud, the lower and the thicker', () => {
  let was = layerFor(0, 0, []);
  assert.ok(was[2] > 0.1 && was[2] < 0.35, 'a few heaps on a clear day');
  for (const [cloud, dark] of [[0.55, 0.3], [0.8, 0.3], [0.92, 0.45], [1, 0.65]]) {
    const now = layerFor(cloud, dark, []);
    assert.ok(now[0] < was[0] && now[1] > was[1] && now[2] > was[2], `${cloud}`);
    was = now;
  }
  assert.ok(was[2] > 1.2, 'no hole left in a storm');
});
