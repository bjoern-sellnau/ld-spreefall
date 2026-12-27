// What grows and what is behind the glass in the second renderer: the trees of
// src/render/next/grow.js, the grass of src/render/next/lawn.js, the words
// over the shops of src/render/next/signs.js, and that the city's shader
// keeps all of it out of the tiers that cannot pay for it.

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  growTree, growTable, tuftsAt, limbsAt, dice, KINDS, TUFTS, LIMBS,
} from '../../src/render/next/grow.js';
import { patchesRound, keptAt, hasGreen } from '../../src/render/next/lawn.js';
import { SIGN_WORDS, SIGN_CELL } from '../../src/render/next/signs.js';
import { SIGN_COLS, SIGN_ROWS } from '../../src/shaders/rooms.js';
import { PATCH, BLADE_VS } from '../../src/shaders/lawn.js';
import { SPAN, TUFT_VS, PICTURE_FS } from '../../src/shaders/woods.js';
import { WORLD_FS } from '../../src/shaders/world.js';
import { MAT, VERTEX_STRIDE } from '../../src/shared/constants.js';

const trees = KINDS.map((kind, k) => growTree(kind, 7 + k * 101));

test('a tree is the same tree every time', () => {
  const again = growTree(KINDS[0], 7);
  assert.deepEqual(again.tufts[100], trees[0].tufts[100]);
  assert.notDeepEqual(growTree(KINDS[0], 8).tufts[100], trees[0].tufts[100]);
  const a = dice(5), b = dice(5);
  for (let i = 0; i < 50; i++) { const v = a(); assert.equal(v, b()); assert.ok(v >= 0 && v < 1); }
});

test('every tree has all its tufts and limbs, and fits into its own picture', () => {
  trees.forEach((t, k) => {
    assert.equal(t.tufts.length, TUFTS, KINDS[k].name);
    assert.equal(t.limbs.length, LIMBS, KINDS[k].name);
    for (const p of t.tufts) {
      // Seen from any side, so the distance from the middle is what counts,
      // and the corner of a tuft reaches half a diagonal further.
      const out = Math.hypot(p.x, p.z) + p.size * 0.5;
      assert.ok(out < SPAN + 0.02, `${KINDS[k].name} is ${out.toFixed(3)} wide`);
      assert.ok(p.y > 0.12 && p.y < 1.14, `${KINDS[k].name} has a tuft at ${p.y.toFixed(3)}`);
      assert.ok(p.open > 0 && p.open <= 1);
      assert.ok(Math.abs(Math.hypot(p.nx, p.ny, p.nz) - 1) < 1e-6);
    }
  });
});

test('no tree is cut off at the top, and there is a trunk under the crown', () => {
  trees.forEach((t, k) => {
    const top = Math.max(...t.tufts.map((p) => p.y));
    const above = t.tufts.filter((p) => p.y > top - 0.08 && Math.hypot(p.x, p.z) < 0.12);
    assert.ok(above.length >= 2, `${KINDS[k].name} is flat`);
    assert.ok(t.limbs[0].a.y < 0, 'the trunk starts in the ground');
    assert.ok(t.limbs[0].c.y > KINDS[k].trunk, 'and goes up into the crown');
    // The limbs start on it, not beside it.
    for (const l of t.limbs.slice(1)) assert.ok(Math.hypot(l.a.x, l.a.z) < 0.22, KINDS[k].name);
  });
});

test('the first tufts alone already cover the whole crown', () => {
  // A tree far off keeps only the first of them, so those must not all be on
  // one side: no tuft may be far from the nearest of the first hundred and fifty.
  trees.forEach((t, k) => {
    const first = t.tufts.slice(0, 150);
    let worst = 0;
    for (const p of t.tufts) {
      let near = Infinity;
      for (const q of first) near = Math.min(near, Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z));
      worst = Math.max(worst, near);
    }
    assert.ok(worst < 0.16, `${KINDS[k].name} has a hole of ${worst.toFixed(3)}`);
  });
});

test('the table says what the trees say', () => {
  const { data, width, height } = growTable(7);
  assert.equal(width, TUFTS);
  assert.equal(height, KINDS.length * 3);
  assert.equal(data.length, width * height * 4);
  for (const k of [0, 3]) {
    const p = trees[k].tufts[33], a = (k * 3 * width + 33) * 4, b = ((k * 3 + 1) * width + 33) * 4;
    assert.ok(Math.abs(data[a] - p.x) < 1e-6 && Math.abs(data[a + 3] - p.size) < 1e-6);
    // Three things in one number, taken apart the way the shader does it.
    const v = data[b + 3];
    assert.ok(Math.abs((v % 256) / 255 - p.open) < 0.004);
    assert.ok(Math.abs((Math.floor(v / 256) % 256) / 255 - p.turn) < 0.004);
    assert.equal(Math.floor(v / 65536), p.sort);
    assert.equal(p.sort >= 2, KINDS[k].lime, 'limes have leaves of their own');
  }
});

test('further off a tree has fewer tufts and limbs, never none', () => {
  assert.equal(tuftsAt(0), TUFTS);
  assert.equal(limbsAt(0), LIMBS);
  let was = TUFTS;
  for (let d = 5; d < 400; d += 5) {
    const n = tuftsAt(d);
    assert.ok(n <= was && n >= 150);
    was = n;
  }
  assert.ok(TUFT_VS.includes('pow(13.0 / max(t.off, 1.0), 1.15), 150.0'), 'the shader counts the same way');
});

test('the patches of grass are round you, near ones first, and none behind', () => {
  const eye = [101.3, 1.7, -40.8], out = new Float32Array(8192), reach = 34;
  const cosine = Math.cos(50 * Math.PI / 180);
  const got = patchesRound(eye, [0, 0, -1], cosine, reach, out);
  assert.ok(got.count > 100);
  let near = -1, seen = 0;
  for (const ring of got.rings) {
    assert.ok(ring.near > near, 'from the inside out');
    near = ring.near;
    assert.equal(ring.from, seen);
    seen += ring.count;
  }
  assert.equal(seen, got.count);
  let behind = 0;
  for (let i = 0; i < got.count; i++) {
    const x = out[i * 2] + PATCH / 2 - eye[0], z = out[i * 2 + 1] + PATCH / 2 - eye[2];
    assert.ok(Math.hypot(x, z) < reach + PATCH);
    if (z > PATCH * 2) behind++;
  }
  assert.equal(behind, 0);
  // Every patch in front of you is there: the one ten metres ahead, say.
  let there = false;
  for (let i = 0; i < got.count; i++) {
    if (out[i * 2] <= eye[0] && eye[0] < out[i * 2] + PATCH && out[i * 2 + 1] <= eye[2] - 10 && eye[2] - 10 < out[i * 2 + 1] + PATCH) there = true;
  }
  assert.ok(there);
  // Looking straight down there is no behind.
  assert.ok(patchesRound(eye, [0, -1, 0], cosine, reach, out).count > got.count * 1.5);
  // And never more than there is room for.
  assert.equal(patchesRound(eye, [0, -1, 0], cosine, reach, new Float32Array(40)).count, 20);
});

test('grass thins out with distance by the same sum here and in the shader', () => {
  assert.equal(keptAt(0), 1);
  assert.equal(keptAt(4), 1);
  assert.ok(Math.abs(keptAt(16) - Math.pow(0.25, 1.3)) < 1e-12);
  assert.ok(BLADE_VS.includes('return min(1.0, pow(4.0 / max(d, 0.1), 1.3))'));
});

test('a tile knows whether anything grows on it', () => {
  const mesh = (...mats) => {
    const buffer = new ArrayBuffer(16 + mats.length * VERTEX_STRIDE);
    const bytes = new Uint8Array(buffer);
    mats.forEach((m, i) => { bytes[16 + i * VERTEX_STRIDE + 14] = m; });
    return { buffer, vOff: 16, vCount: mats.length };
  };
  assert.equal(hasGreen(mesh(MAT.ASPHALT, MAT.PAVING, MAT.ASPHALT)), false);
  assert.equal(hasGreen(mesh(MAT.ASPHALT, MAT.GRASS)), true);
  assert.equal(hasGreen(mesh(MAT.WOODLAND)), true);
});

test('there is a word for every board', () => {
  assert.equal(SIGN_WORDS.length, SIGN_COLS * SIGN_ROWS);
  assert.equal(new Set(SIGN_WORDS).size, SIGN_WORDS.length, 'and no word twice');
  assert.ok(SIGN_WORDS.every((w) => w.length > 3 && w.length < 20));
  assert.equal(SIGN_CELL.width * SIGN_COLS, SIGN_CELL.height * SIGN_ROWS, 'the picture is square');
});

test('rooms and blades are only paid for where they can be afforded', () => {
  // The city's shader is one text with both renderers in it, and what only the
  // second one draws has to be inside what only the second one is given.
  const forward = [];
  let depth = 0, skip = 0;
  for (const line of WORLD_FS.split('\n')) {
    const l = line.trim();
    if (/^#if/.test(l)) {
      depth++;
      if (l === '#ifdef GBUFFER') { if (!skip) skip = depth; }
    } else if (/^#else/.test(l) && skip === depth) skip = 0;
    else if (/^#endif/.test(l)) { if (skip === depth) skip = 0; depth--; }
    else if (!skip) forward.push(line);
  }
  const text = forward.join('\n');
  assert.equal(depth, 0);
  assert.ok(WORLD_FS.includes('uSigns') && WORLD_FS.includes('lawnGreen'));
  assert.ok(!text.includes('uSigns'), 'no sign boards in the first renderer');
  assert.ok(!text.includes('lawnGreen'), 'and its own green');
  assert.ok(PICTURE_FS.includes('gl_FragDepth'), 'a picture of a tree is not flat');
});
