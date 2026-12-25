// The lights that are not the sun: found in what the game keeps anyway, and
// the ones that matter from where you stand handed over first.

import test from 'node:test';
import assert from 'node:assert/strict';

import { MAT, FACADE_FLAG, POS_SCALE, HEIGHT_SCALE, VERTEX_STRIDE } from '../../src/shared/constants.js';
import { Lamps, lanternsIn, isDust, fireOf, reachOf, LANTERN, MAX_NEAR } from '../../src/render/lights.js';

/** A tile's mesh with these boxes in it, `[x, y, z, material, flags, height]`. */
function boxes(list) {
  const buffer = new ArrayBuffer(8 + list.length * 24 * VERTEX_STRIDE);
  const view = new DataView(buffer);
  let o = 8;
  for (const [x, y, z, mat, flags, height] of list) {
    for (let v = 0; v < 24; v++, o += VERTEX_STRIDE) {
      const s = (bit) => ((v >> bit) & 1 ? 0.25 : -0.25);
      view.setInt16(o, Math.round((x + s(0)) * POS_SCALE), true);
      view.setInt16(o + 2, Math.round((y + s(1)) * POS_SCALE), true);
      view.setInt16(o + 4, Math.round((z + s(2)) * POS_SCALE), true);
      view.setUint8(o + 14, mat);
      view.setUint8(o + 17, flags);
      view.setUint16(o + 18, Math.round(height * HEIGHT_SCALE), true);
    }
  }
  return { buffer, vOff: 8, vCount: list.length * 24 };
}

const night = { night: 1, level: 1, fog: 0.0007, rain: 0 };
const noon = { night: 0, level: 0, fog: 0.0007, rain: 0 };
const eye = { position: [0, 1.7, 0], forward: [0, 0, -1], frustum: null };

test('a lantern is found in the mesh it is part of, and nothing else made of glass is', () => {
  const at = lanternsIn(boxes([
    [10, 4.2, -6, MAT.GLASS, FACADE_FLAG.NO_WINDOWS, 0.22],
    [30, 12, 5, MAT.GLASS, FACADE_FLAG.NO_WINDOWS, 24],
    [40, 2, 5, MAT.METAL, FACADE_FLAG.NO_WINDOWS, 0.22],
    [-20, 4.2, 8, MAT.GLASS, FACADE_FLAG.NO_WINDOWS, 0.22],
  ]));
  assert.equal(at.length, 6, 'two of the four');
  const near = (a, b) => assert.ok(Math.abs(a - b) < 0.06, `${a} and ${b}`);
  near(at[0], 10); near(at[1], 4.2); near(at[2], -6);
  near(at[3], -20); near(at[5], 8);
});

test('a lamp is followed as far as it shows: further by night, and a bigger one further', () => {
  assert.ok(reachOf(300, 0.06) > reachOf(300, 0.45));
  assert.ok(reachOf(300, 0.06) > reachOf(20, 0.06));
  assert.ok(reachOf(1e9, 0.06) <= 95, 'and none lights the whole city');
});

test('what is nearest and brightest comes first, and no more than there is room for', () => {
  const L = new Lamps(null);
  L.sources.more = Array.from({ length: 60 }, (_, i) => ({ x: 4 + i * 3, y: 2, z: -4, r: 1, g: 1, b: 1, power: 20 }));
  const got = L.gather(eye, 12, night);
  assert.equal(got.count, 12);
  assert.equal(L.stats.all, 60);
  assert.ok(Math.abs(got.data[0] - 4) < 1e-6, 'the one beside you');
  for (let i = 0; i < 12; i++) assert.ok(got.data[i * 12] <= 4 + 14 * 3, 'none from the far end of the row');
  assert.equal(L.toNear().count, MAX_NEAR);
});

test('a fire of three hundred sparks is a light or two, not three hundred', () => {
  const L = new Lamps(null);
  L.sources.effects = Array.from({ length: 300 }, (_, i) => ({
    alive: true, kind: 1, ax: 10.5 + (i % 7) * 0.2, ay: 1 + (i % 5) * 0.3, az: -9.5 - (i % 3) * 0.2,
    r: 1, g: 0.5, b: 0.1, size: 0.4, life: 1, maxLife: 1,
  }));
  const got = L.gather(eye, 48, night);
  assert.ok(got.count >= 1 && got.count <= 4, `${got.count} lights`);
  assert.ok(got.data[4] > got.data[6] * 3, 'and it is the colour of the fire');
});

test('what burns in the air is a light, as strong as it is hot and wide, and what has cooled is none', () => {
  const puff = (o) => ({ alive: true, wait: 0, x: 4, y: 2, z: -10, size: 1.5, heat: 1, tinted: false, ...o });
  const hot = fireOf(puff(), [0, 0, 0]), half = fireOf(puff({ heat: 0.5 }), [0, 0, 0]);
  assert.ok(hot[0] > hot[1] && hot[1] > hot[2] && hot[2] >= 0, `the colour of a fire: ${hot}`);
  assert.ok(half[0] < hot[0] / 5 && half[1] / half[0] < hot[1] / hot[0], 'at half the heat much less, and redder');
  assert.deepEqual(fireOf(puff({ heat: 0 }), [9, 9, 9]), [0, 0, 0]);
  const own = fireOf(puff({ tinted: true, gr: 0.1, gg: 1, gb: 0.4 }), [0, 0, 0]);
  assert.ok(own[1] > own[0] * 5, 'unless it has a colour of its own');
  const shine = (list, max = 48) => {
    const L = new Lamps(null);
    L.sources.air = { list };
    const got = L.gather(eye, max, night);
    return { n: got.count, much: got.count ? got.data[4] : 0 };
  };
  assert.equal(shine([puff({ heat: 0.05 }), puff({ alive: false }), puff({ wait: 1 })]).n, 0);
  const one = shine([puff()]), wide = shine([puff({ size: 3 })]), cool = shine([puff({ heat: 0.5 })]);
  assert.ok(one.n === 1 && Math.abs(wide.much / one.much - 4) < 0.1 && cool.much < one.much / 5, JSON.stringify({ one, wide, cool }));
  // The two lower tiers have a dimmer noon and an eye that does not close: a
  // large fire at night must not wash their picture out.
  const plain = shine([puff()], MAX_NEAR), large = shine([puff({ size: 20 })], MAX_NEAR);
  assert.ok(plain.much < one.much * 0.5 && large.much <= 520 && shine([puff({ size: 20 })]).much > 1500, JSON.stringify({ plain, large }));
});

test('smoke, dust and blood give no light, and take what there is', () => {
  const grey = { r: 0.42, g: 0.395, b: 0.355 }, ember = { r: 1, g: 0.55, b: 0.2 };
  assert.ok(isDust(grey) && !isDust(ember));
  const L = new Lamps(null);
  L.sources.effects = [1, 3, 4].map((kind) => ({ alive: true, kind, ax: 5, ay: 1, az: -5, ...grey, size: 1, life: 1, maxLife: 1 }));
  assert.equal(L.gather(eye, 48, night).count, 0);
  L.sources.effects = null;
  L.sources.more = [{ x: 0, y: 1, z: -10, r: 1, g: 0.5, b: 0.1, power: 60 }];
  L.gather(eye, 48, night);
  const beside = L.onSmoke(0, 2, -10, [0.05, 0.05, 0.05]), away = L.onSmoke(0, 2, -60, [0.05, 0.05, 0.05]);
  assert.ok(beside[0] > 1 && beside[0] > beside[2] * 3, `beside the fire ${beside}`);
  assert.ok(away[0] < 0.1, `down the street ${away}`);
});

test('by day the lanterns and the headlamps are off', () => {
  const vehicle = { alive: true, health: 1, spec: { kind: 'ground', length: 4.4 }, occupied: true, x: 8, y: 0, z: -20, yaw: 0 };
  const L = new Lamps(null);
  L.sources.vehicles = [vehicle];
  assert.equal(L.gather(eye, 48, noon).count, 0);
  const lit = L.gather(eye, 48, night);
  assert.equal(lit.count, 2, 'one beam and one tail light');
  const beam = [0, 1].find((i) => lit.data[i * 12 + 11] > 0);
  assert.ok(beam !== undefined && lit.data[beam * 12 + 10] < -0.9, 'and the beam points the way the car does');
  assert.ok(LANTERN.reach > 10);
});

test('poison gas lights nothing, and a traffic light at night lights the road before it', () => {
  assert.ok(isDust({ r: 0.32, g: 0.62, b: 0.16 }), 'gas is not a fire');
  assert.ok(!isDust({ r: 0.35, g: 1.0, b: 0.30 }), 'goo still glows');
  const L = new Lamps(null);
  L.sources.signals = [{ x: 0, y: 0, z: -12, yaw: Math.PI, light: 1 }, { x: 4, y: 0, z: -12, yaw: 0, light: 4 }];
  assert.equal(L.gather(eye, 48, noon).count, 0, 'off by day');
  const lit = L.gather(eye, 48, night);
  assert.equal(lit.count, 2, 'red and amber on the first, the second is dark');
  assert.ok(lit.data[2] > -12 && lit.data[14] > -12, 'both on the side that faces the cars');
});
