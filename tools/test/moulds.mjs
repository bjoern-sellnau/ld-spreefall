// What is looked at in every shape there is of somebody, for the two files that
// do it, bodies.test.mjs the finest of them and coarse.test.mjs the rest. They
// are made as the worker makes them, and that takes a while.

import test from 'node:test';
import assert from 'node:assert/strict';

import { SHAPES, BONES, BODY_REACH, BODY_CORNER, rigOf, headOf } from '../../src/render/rigs.js';
import { body } from '../../src/render/bodies.js';
import { PEOPLE_FS } from '../../src/shaders/people.js';

const made = new Map();
export const names = Object.keys(SHAPES), flesh = names.filter((n) => !SHAPES[n].bones);
export const shape = (name, level) => { const id = name + level; if (!made.has(id)) made.set(id, body(name, level)); return made.get(id); };
/** The levels the game asks for: what is in somebody is never seen from close to. */
export const levelsOf = (name) => (SHAPES[name].bones ? [1, 2] : [0, 1, 2]);
const each = (levels, see) => { for (const name of names) for (const level of levelsOf(name)) if (levels.includes(level)) see(name, level, shape(name, level)); };
/** The numbers the shader has something to say to. */
export const known = new Set([...PEOPLE_FS.matchAll(/stuff == (\d+)/g)].map((m) => +m[1]));

/** What is nearest from one side, a pixel every six millimetres, and whether it is the inside of something. */
function look(b, u, v, w, s) {
  const px = 0.006, n = Math.ceil(2 * BODY_REACH / px), z = new Float32Array(n * n).fill(-1e9), back = new Uint8Array(n * n);
  const p = new Int16Array(b.corners), at = (k, a) => p[k * 12 + a] / 32767 * BODY_REACH, turn = (u === 0 && v === 1 ? 1 : -1) * s;
  for (let t = 0; t < b.count; t += 3) {
    const i = b.order[t], j = b.order[t + 1], k = b.order[t + 2];
    const ax = (at(i, u) + BODY_REACH) / px, ay = (at(i, v) + BODY_REACH) / px, bx = (at(j, u) + BODY_REACH) / px, by = (at(j, v) + BODY_REACH) / px;
    const cx = (at(k, u) + BODY_REACH) / px, cy = (at(k, v) + BODY_REACH) / px, den = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(den) < 1e-9) continue;
    const az = at(i, w) * s, bz = at(j, w) * s, cz = at(k, w) * s, inside = den * turn > 0 ? 0 : 1;
    for (let y = Math.ceil(Math.min(ay, by, cy)); y <= Math.max(ay, by, cy); y++) for (let x = Math.ceil(Math.min(ax, bx, cx)); x <= Math.max(ax, bx, cx); x++) {
      const w0 = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / den, w1 = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / den, w2 = 1 - w0 - w1;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      const q = w0 * az + w1 * bz + w2 * cz, o = y * n + x;
      if (q > z[o]) { z[o] = q; back[o] = inside; }
    }
  }
  let all = 0, wrong = 0;
  for (let o = 0; o < z.length; o++) if (z[o] > -1e8) { all++; wrong += back[o]; }
  return { all, share: wrong / all };
}
const SIDES = { back: [0, 1, 2, 1], front: [0, 1, 2, -1], right: [2, 1, 0, 1], left: [2, 1, 0, -1], above: [0, 2, 1, 1], below: [0, 2, 1, -1] };

/** Everything there is to say about one level, or two. */
export function inspect(levels) {
  test('the corners say something the card can use', () => {
    each(levels, (name, level, b) => {
      const what = `${name} ${level}`, u8 = new Uint8Array(b.corners);
      assert.equal(b.corners.byteLength, b.points * BODY_CORNER, what);
      assert.equal(b.count % 3, 0, what);
      let top = 0;
      for (let i = 0; i < b.count; i++) if (b.order[i] > top) top = b.order[i];
      assert.equal(top, b.points - 1, `${what} uses every corner and no other`);
      const bad = [];
      for (let k = 0; k < b.points; k++) {
        const o = k * BODY_CORNER, w = u8[o + 16] + u8[o + 17] + u8[o + 18] + u8[o + 19];
        if (Math.abs(w - 255) > 2) bad.push(`held by ${w}`);
        for (let i = 0; i < 4; i++) if (u8[o + 16 + i] && u8[o + 12 + i] >= BONES.length) bad.push(`bone ${u8[o + 12 + i]}`);
        if (!known.has(u8[o + 6])) bad.push(`stuff ${u8[o + 6]}`);
      }
      assert.deepEqual(bad.slice(0, 5), [], what);
    });
  });

  test('nobody has a hole in him, or is inside out anywhere, from no side and at no level', () => {
    each(levels, (name, level, b) => {
      // Teeth and ribs are thin things: on the coarsest net there is a pixel or two.
      const most = SHAPES[name].bones ? [0, 0.006, 0.014][level] : [0.0008, 0.0012, 0.0020][level];
      for (const [side, how] of Object.entries(SIDES)) {
        const { all, share } = look(b, ...how);
        assert.ok(all > 1500, `${name} ${level} can be seen from ${side}`);
        assert.ok(share < most, `${name} ${level} from ${side}: ${(share * 100).toFixed(2)} % of what is nearest is the inside`);
      }
    });
  });

  test('everybody stands on the street, is as tall as he should be and has his head where one aims', () => {
    each(levels, (name, level, b) => {
      if (SHAPES[name].bones) return;
      const p = new Int16Array(b.corners), u8 = new Uint8Array(b.corners), rig = rigOf(SHAPES[name].rig), top = headOf(rig), what = `${name} ${level}`;
      let lo = 9, hi = -9, near = 0;
      for (let k = 0; k < b.points; k++) {
        // What he carries lies wherever it was put down to be made.
        if (u8[k * BODY_CORNER + 12] === BONES.indexOf('gun') && u8[k * BODY_CORNER + 16] > 200) continue;
        const [x, y, z] = [0, 1, 2].map((a) => p[k * 12 + a] / 32767 * BODY_REACH);
        lo = Math.min(lo, y); hi = Math.max(hi, y);
        if (Math.hypot(x - top[0], y - top[1], z - top[2]) < 0.15) near++;
      }
      assert.ok(Math.abs(lo) < 0.022, `${what} stands at ${lo.toFixed(3)}`);
      assert.ok(hi > 1.55 && hi < 2.45, `${what} is ${hi.toFixed(2)} tall`);
      assert.ok(near > 60, `${what} has ${near} corners round the middle of the head`);
    });
  });
}
