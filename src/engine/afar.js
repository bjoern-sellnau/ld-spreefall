// What a tile of the city looks like from afar: the same corners, and fewer
// triangles between them.
//
// Corners in one cell of a grid are taken for one of them, and a triangle that
// has nothing left between its corners goes. That is vertex clustering (Rossignac
// and Borrel, 1993), about the plainest way there is of making a shape simpler,
// and it is made for a case like this one: nothing has to be known about how the
// triangles hang together, no corner is added, and nothing moves by more than a
// cell, which is about as wide as a pixel where a tile is drawn this way.
//
// It costs a tile a few milliseconds, so it is done on the side
// (afarworker.js), and a tile is drawn as it is until its lists are there.

import { VERTEX_STRIDE, MAT, FACADE_FLAG, POS_SCALE } from '../shared/constants.js';

/**
 * From how far away a tile is drawn with which of its lists, and how wide the
 * cells of that one are, both in metres. A thousand and eighty lines over sixty
 * eight degrees are eight hundred pixels to the metre at a metre, so a cell is
 * about one pixel and a third wide where its list begins, and the corners in it
 * are on average half of that away from the one that stands for them.
 */
export const AFAR = [[190, 0.3], [490, 0.8], [1150, 2.0]];

/** Tiles with fewer triangles than this are always drawn as they are. */
export const TOO_FEW = 160;

const LINED = FACADE_FLAG.GROUND | FACADE_FLAG.PAINTED;

const mix = (h, v) => Math.imul(h ^ v, 0x9e3779b1) ^ (h >>> 15);

/**
 * @param {ArrayBuffer} bytes the corners, as they go to the card
 * @param {Uint16Array|Uint32Array} order three of them for every triangle
 * @param {number} wide how wide a cell is, in metres
 * @returns {Uint16Array|Uint32Array} the triangles that are left, of the same kind as `order`
 */
export function afar(bytes, order, wide) {
  const S = VERTEX_STRIDE >> 1, n = Math.floor(bytes.byteLength / VERTEX_STRIDE);
  const pos = new Int16Array(bytes), uv = new Int16Array(bytes), raw = new Uint8Array(bytes), way = new Int8Array(bytes);
  let size = 1024;
  while (size < n * 2) size *= 2;
  const mask = size - 1, cell = 1 / (wide * POS_SCALE);
  const cx = new Int16Array(n), cy = new Int16Array(n), cz = new Int16Array(n);
  // The first corner in a cell stands for the cell, and among those that are of
  // the same thing and look the same way the one nearest to it stands for them.
  // So where two walls meet, both keep the corner they have in common.
  const cells = new Int32Array(size).fill(-1), kinds = new Int32Array(size).fill(-1);
  const first = new Int32Array(n), kind = new Int32Array(n), slot = new Int32Array(n), best = new Int32Array(size), off = new Float32Array(size);
  for (let i = 0; i < n; i++) {
    const p = i * S, x = Math.floor(pos[p] * cell), y = Math.floor(pos[p + 1] * cell), z = Math.floor(pos[p + 2] * cell);
    cx[i] = x; cy[i] = y; cz[i] = z;
    let at = mix(mix(mix(17, x), y), z) & mask;
    for (;;) {
      const f = cells[at];
      if (f < 0) { cells[at] = i; first[i] = i; break; }
      if (cx[f] === x && cy[f] === y && cz[f] === z) { first[i] = f; break; }
      at = (at + 1) & mask;
    }
    const b = i * VERTEX_STRIDE, mat = raw[b + 14], flags = raw[b + 17];
    const nx = way[b + 6], ny = way[b + 7], nz = way[b + 8], ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
    let k = mix(mix(29, mat | raw[b + 15] << 8 | flags << 16), ay > ax && ay > az ? (ny > 0 ? 0 : 1) : ax > az ? (nx > 0 ? 2 : 3) : nz > 0 ? 4 : 5);
    if (mat === MAT.GLASS) k = mix(k, uv[p + 5] >> 9 & 127 | (uv[p + 6] >> 9 & 127) << 8);
    // A street has its lines by where it lies on its chart, and where two meet
    // each has one of its own: to a metre across it and to eight along.
    else if ((flags & LINED) === LINED) k = mix(k, uv[p + 5] + 16 >> 5 & 2047 | (uv[p + 6] >> 8 & 255) << 11);
    else if (raw[b + 16] && !(flags & FACADE_FLAG.NO_WINDOWS)) {
      // A front has its windows by where it lies on its chart: only corners of
      // the same chart are the same, or they would slide along the whole of it.
      const l = Math.hypot(nx, nz) || 1;
      k = mix(mix(k, nx & 255 | (ny & 255) << 8 | (nz & 255) << 16), Math.round((uv[p + 5] / 32 - (pos[p] * nz - pos[p + 2] * nx) / l / POS_SCALE) * 2));
    } else if (pos[p + 9] > 32) k = mix(k, 5);
    kind[i] = k;
    const f = first[i], q = f * S, d = (pos[p] - pos[q]) ** 2 + (pos[p + 1] - pos[q + 1]) ** 2 + (pos[p + 2] - pos[q + 2]) ** 2;
    at = mix(k, f) & mask;
    for (;;) {
      const o = kinds[at];
      if (o < 0) { kinds[at] = i; best[at] = i; off[at] = d; break; }
      if (first[o] === f && kind[o] === k) { if (d < off[at]) { best[at] = i; off[at] = d; } break; }
      at = (at + 1) & mask;
    }
    slot[i] = at;
  }
  const out = new order.constructor(order.length);
  let m = 0;
  for (let t = 0; t < order.length; t += 3) {
    const i = order[t], j = order[t + 1], k = order[t + 2], a = best[slot[i]], b = best[slot[j]], c = best[slot[k]];
    if (a === b || b === c || c === a) continue;
    if ((a !== i || b !== j || c !== k) && turned(pos, S, i, j, k, a, b, c)) continue;
    out[m] = a; out[m + 1] = b; out[m + 2] = c; m += 3;
  }
  return out.slice(0, m);
}

/** Whether a triangle looks the other way now, or has become a line. */
function turned(pos, S, i, j, k, a, b, c) {
  const across = (p, q, r) => {
    const x = pos[p * S], y = pos[p * S + 1], z = pos[p * S + 2];
    const ux = pos[q * S] - x, uy = pos[q * S + 1] - y, uz = pos[q * S + 2] - z, vx = pos[r * S] - x, vy = pos[r * S + 1] - y, vz = pos[r * S + 2] - z;
    return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  };
  const o = across(i, j, k), p = across(a, b, c);
  return o[0] * p[0] + o[1] * p[1] + o[2] * p[2] <= 0;
}

/** All of its lists, one behind the other, and how long each is. */
export function lists(bytes, order) {
  const made = AFAR.map(([, wide]) => afar(bytes, order, wide)), sizes = made.map((l) => l.length);
  const all = new order.constructor(sizes.reduce((a, b) => a + b, 0));
  let at = 0;
  for (const l of made) { all.set(l, at); at += l.length; }
  return { all, sizes };
}
