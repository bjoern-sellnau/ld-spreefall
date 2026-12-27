// Where streets meet.
//
// A street is a strip along a line, and its pavements are two more beside it. So
// two that cross were six strips lying on one another: the asphalt of both in one
// place, and the pavements of each right across the carriageway of the other, kerb
// and all. Every junction in this city looked like that for as long as there were
// pavements.
//
// What lies where another one has the better claim is taken out of a strip now,
// exactly, triangle by triangle: a pavement ends where somebody drives, and of two
// streets the smaller one ends at the edge of the bigger.

import { MAT, FACADE_FLAG } from '../src/shared/constants.js';
import { edgesOf, ribbon } from './geometry.mjs';

/** Which of two streets gives way, by its class. */
const RANK = {
  motorway: 9, trunk: 8, primary: 7, secondary: 6, tertiary: 5, unclassified: 4, residential: 4, road: 4,
  living_street: 3, pedestrian: 2, service: 1, track: 0,
};

/** @returns {number} the bigger the more of a street it is */
export function rankOf(highway) {
  const name = String(highway), own = RANK[name.replace(/_link$/, '')];
  return own === undefined ? 1 : name.endsWith('_link') ? own - 0.5 : own;
}

/** Whether street a goes on where it meets b, and b ends there. One of the two always does. */
export const goesFirst = (a, b) => (a.rank !== b.rank ? a.rank > b.rank : a.half !== b.half ? a.half > b.half : a.no < b.no);

/**
 * Whether the pavement of a street is broken off where another one comes in: not
 * for a drive or a yard, which it runs on across, nor for a street without cars.
 */
export const breaks = (other, own) => other.rank >= Math.min(own.rank, RANK.residential - 0.5);

// ---------------------------------------------------------------------------
// Pieces with straight edges and no dent. A corner is { x, y, z, u, v } and says
// with `kerb` what the edge is that begins at it: nothing, the edge of the strip
// along its street, or one where it was broken off.

const EPS = 1e-3;
const ALONG = 1, BROKEN = 2, OUTER = 3;

/**
 * A piece in two, along the line from a to b.
 * @param {number} kerb what the edge becomes that this makes, on the second of them
 * @returns {[object[]|null, object[]|null]} what lies to one side of it and what lies to the other
 */
export function split(piece, a, b, kerb = 0) {
  const l = Math.hypot(b.x - a.x, b.z - a.z);
  if (l < 1e-6) return [piece, null];
  const d = piece.map((p) => ((b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x)) / l);
  if (d.every((v) => v > -EPS)) return [piece, null];
  if (d.every((v) => v < EPS)) return [null, piece];
  const side = (v) => (v > EPS ? 1 : v < -EPS ? -1 : 0), one = [], two = [];
  piece.forEach((p, i) => {
    const n = (i + 1) % piece.length, q = piece[n], at = side(d[i]), to = side(d[n]);
    // Where the way round leaves a side, the edge along the cut begins there.
    if (at >= 0) one.push(at === 0 && to <= 0 ? { ...p, kerb: 0 } : p);
    if (at <= 0) two.push(at === 0 && to >= 0 ? { ...p, kerb } : p);
    if (at * to < 0) {
      const t = d[i] / (d[i] - d[n]), m = {};
      for (const k of ['x', 'y', 'z', 'u', 'v']) m[k] = p[k] + (q[k] - p[k]) * t;
      one.push({ ...m, kerb: to > 0 ? p.kerb : 0 });
      two.push({ ...m, kerb: to > 0 ? kerb : p.kerb });
    }
  });
  return [one, two];
}

/** How many square metres a piece has. */
export function sizeOf(piece) {
  let s = 0;
  piece.forEach((p, i) => { const q = piece[(i + 1) % piece.length]; s += p.x * q.z - q.x * p.z; });
  return Math.abs(s) / 2;
}

/**
 * What is left of a piece without what lies in a hole that has no dent either.
 * @param {object[]} piece
 * @param {{edges: [object, object, number][]}} hole its edges, the inside on the
 *   first side of each, and what an edge is that ends there
 * @returns {object[][]} up to as many pieces as the hole has edges
 */
export function without(piece, hole) {
  const left = [];
  let rest = piece;
  for (const [a, b, kerb] of hole.edges) {
    const [inside, outside] = split(rest, a, b, kerb);
    if (!inside) return [piece];
    if (outside) left.push(outside);
    rest = inside;
  }
  return left.filter((p) => sizeOf(p) > 1e-3);
}

// ---------------------------------------------------------------------------

/** Strips of the city, and which of them lie where. */
export class Strips {
  constructor(cell = 40) { this.cell = cell; this.cells = new Map(); }

  /**
   * @param {object} own whose it is
   * @param {number[][]} line
   * @param {number} half how far it goes to either side of the line
   * @param {boolean} [kerbs] whether what ends there ends at a kerb
   */
  add(own, line, half, kerbs = false) {
    const { left, right } = edgesOf(line, half), last = left.length - 2, at = ([x, z]) => ({ x, z }), is = (v) => (kerbs && v ? BROKEN : 0);
    for (let i = 0; i <= last; i++) {
      const [a, b, c, d] = [left[i], left[i + 1], right[i + 1], right[i]].map(at), xs = [a.x, b.x, c.x, d.x], zs = [a.z, b.z, c.z, d.z];
      const area = (b.x - a.x) * (d.z - a.z) - (b.z - a.z) * (d.x - a.x);
      if (Math.abs(area) < 1e-6) continue;
      // Its sides first: with them most of what crosses it is done.
      const edges = [[a, b, is(true)], [c, d, is(true)], [b, c, is(i === last)], [d, a, is(i === 0)]];
      if (area < 0) for (const e of edges) [e[0], e[1]] = [e[1], e[0]];
      const hole = { own, edges, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
      this._over(hole, (list) => list.push(hole), true);
    }
  }

  /** Those about a piece whose owner is wanted. */
  about(piece, wanted) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const p of piece) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
    const found = new Set();
    this._over({ x0, x1, z0, z1 }, (list) => { for (const h of list) if (h.x0 < x1 && h.x1 > x0 && h.z0 < z1 && h.z1 > z0 && wanted(h.own)) found.add(h); });
    return [...found];
  }

  _over({ x0, x1, z0, z1 }, fn, make = false) {
    const c = this.cell;
    for (let i = Math.floor(x0 / c); i <= Math.floor(x1 / c); i++) {
      for (let j = Math.floor(z0 / c); j <= Math.floor(z1 / c); j++) {
        const k = i * 65536 + j;
        let list = this.cells.get(k);
        if (!list && make) this.cells.set(k, list = []);
        if (list) fn(list);
      }
    }
  }
}

/**
 * A pavement: half as wide as it is, how far under the edge of the street it begins,
 * how high it stands, how deep its other edge goes, and how wide its kerb is.
 */
export const WALK = { half: 1.7, under: 0.1, high: 0.12, deep: 0.26, stone: 0.15 };

/** Where the pavement beside a street runs, to the right of its line (1) or to the left (-1). */
export function beside(line, half, side) {
  const { line: mid, left, right } = edgesOf(line, half + WALK.half - WALK.under, Infinity);
  return mid.map((p, i) => (side > 0 ? left[i] : right[i]));
}

/**
 * The strips of all streets, and what each of them has to leave to others.
 * @param {{line: number[][], half: number, rank: number, no: number, mat: number, paint: ?number[][]}[]} streets
 * @param {boolean} pavements whether there are any
 */
export class Junctions {
  constructor(streets, pavements = true) {
    this.drives = new Strips();
    this.kerbs = new Strips();
    this.walks = new Strips();
    for (const s of streets) {
      this.drives.add(s, s.line, s.half);
      if (!pavements) continue;
      this.kerbs.add(s, s.line, s.half - WALK.under, true);
      for (const side of [-1, 1]) this.walks.add(s, beside(s.line, s.half, side), WALK.half);
    }
  }

  /** The carriageway of a street, but for what a bigger one covers, if one can see the difference. */
  drive(mesh, s, yAt, opts = {}) {
    const seen = (o) => o !== s && goesFirst(o, s) && (o.mat !== s.mat || !!o.paint || !!s.paint);
    const shape = (tri) => this.drives.about(tri, seen).reduce((list, hole) => list.flatMap((p) => without(p, hole)), [tri]);
    ribbon(mesh, s.line, s.half, s.mat, yAt, { ...opts, paint: s.paint, shape });
  }

  /** The pavement on one side of it, with a kerb wherever it ends at a street. */
  walk(mesh, s, side, yAt) {
    const { half, high, deep, stone } = WALK, flags = FACADE_FLAG.GROUND | FACADE_FLAG.PAINTED;
    const face = (p, q, high) => {
      const l = Math.hypot(q.x - p.x, q.z - p.z);
      if (l < 0.02) return;
      const at = (c, y, ao) => mesh.vertex(c.x, y, c.z, -(q.z - p.z) / l, 0, (q.x - p.x) / l, -half, c.v, MAT.PAVEMENT, 0, 0, flags, half * 2, ao);
      mesh.quad(at(p, p.y - high, 70), at(q, q.y - high, 70), at(q, q.y, 255), at(p, p.y, 255));
    };
    const shape = (tri) => {
      let list = [tri.map((p, i) => ({ ...p, kerb: p.u !== tri[(i + 1) % 3].u ? 0 : p.u === -half ? ALONG : p.u === half ? OUTER : 0 }))];
      for (const hole of this.kerbs.about(tri, (o) => o !== s && breaks(o, s))) list = list.flatMap((p) => without(p, hole));
      for (const hole of this.walks.about(tri, (o) => o !== s && goesFirst(o, s))) list = list.flatMap((p) => without(p, hole));
      const out = [];
      for (let rest of list) {
        for (let i; rest && (i = rest.findIndex((p) => p.kerb === BROKEN)) >= 0;) {
          // Along an edge like that the stone is laid the other way: a piece of its own.
          const p = rest[i], q = rest[(i + 1) % rest.length], l = Math.hypot(q.x - p.x, q.z - p.z), tx = (q.x - p.x) / l, tz = (q.z - p.z) / l;
          rest = rest.map((c) => (c === p ? { ...p, kerb: ALONG } : c));
          if (l < 0.02) continue;
          const to = ([x, z]) => ({ x: x + tz * stone, z: z - tx * stone });
          const [far, near] = split(rest, to([q.x, q.z]), to([p.x, p.z]));
          const [own, other] = near && near.some((c) => c.x === p.x && c.z === p.z) ? [near, far] : [far, near];
          out.push(own.map((c) => ({ ...c, u: -half + Math.abs((c.x - p.x) * tz - (c.z - p.z) * tx), v: (c.x - p.x) * tx + (c.z - p.z) * tz })));
          rest = other;
        }
        if (rest) out.push(rest);
      }
      for (const piece of out) piece.forEach((p, i) => { if (p.kerb) face(p, piece[(i + 1) % piece.length], p.kerb === OUTER ? deep : high); });
      return out;
    };
    ribbon(mesh, beside(s.line, s.half, side), half, MAT.PAVEMENT, yAt, { lift: high, flags: FACADE_FLAG.PAINTED, turned: side > 0, shape });
  }
}
