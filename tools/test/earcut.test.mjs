// Cutting a shape with holes in it into triangles, tools/earcut.mjs: the lid of a
// house with its courts, a wall with its windows. What the triangles cover has to
// be the shape without its holes, no more and no less.

import test from 'node:test';
import assert from 'node:assert/strict';
import { triangulate } from '../earcut.mjs';

const area = (r) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
const box = (x, y, w, h) => [[x - w / 2, y], [x + w / 2, y], [x + w / 2, y + h], [x - w / 2, y + h]];
const arch = (x, y, w, h, n = 7) => [[x - w / 2, y], [x + w / 2, y], ...Array.from({ length: n + 1 }, (_, i) => [x + Math.cos(i / n * Math.PI) * w / 2, y + h - w / 2 + Math.sin(i / n * Math.PI) * w / 2])];

function covered(outer, holes) {
  const { verts, indices } = triangulate(outer, holes);
  let sum = 0;
  for (let i = 0; i < indices.length; i += 3) sum += area([verts[indices[i]], verts[indices[i + 1]], verts[indices[i + 2]]]);
  return sum;
}
const open = (outer, holes) => area(outer) - holes.reduce((s, h) => s + area(h), 0);

test('two windows one over the other are both open', () => {
  const wall = box(0, 6.2, 6.4, 13.3);
  for (const holes of [[arch(0, 7.9, 2.7, 7.9), box(0, 16.9, 1.9, 1.5)], [box(0, 7, 2, 3), box(0, 11, 2, 3), box(0, 15, 2, 3)]]) {
    assert.ok(Math.abs(covered(wall, holes) - open(wall, holes)) < 1e-6, `${covered(wall, holes)} for ${open(wall, holes)}`);
  }
});

test('a block with any number of courts keeps all of them, whichever way it lies', () => {
  let seed = 7;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < 400; n++) {
    const nx = 1 + Math.floor(r() * 4), ny = 1 + Math.floor(r() * 4), turn = r() * 6.3, c = Math.cos(turn), s = Math.sin(turn), holes = [];
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      if (r() < 0.25) continue;
      // Some of them in line to the millimetre, as windows are, and some not.
      const off = n % 2 ? 0 : 1, w = 4 + r() * 4 * off, h = 4 + r() * 4 * off;
      holes.push(r() < 0.5 ? box(i * 10 + 5 + (r() - 0.5) * off, j * 10 + 1, w, h) : arch(i * 10 + 5 + (r() - 0.5) * off, j * 10 + 1, w, Math.max(h, w * 0.6), 5));
    }
    const at = (q) => q.map(([x, y]) => [x * c - y * s, x * s + y * c]), wall = at(box(nx * 5, 0, nx * 10, ny * 10)), cut = holes.map(at);
    assert.ok(Math.abs(covered(wall, cut) - open(wall, cut)) < 1e-4, `${n}: ${cut.length} holes, ${covered(wall, cut)} for ${open(wall, cut)}`);
  }
});
