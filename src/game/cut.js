// A tile put together out of what it was and what has gone from it.
//
// Damage used to be written into the bytes the district came in: a wall was
// split where a shell went in, its pieces were moved where a collapse left
// them, and the next shell worked on what the last one had made of it. After
// a dozen of them nobody could say what a corner of that mesh had been, there
// was no way back for the memorial but a copy taken in time, and a street that
// had been flattened had to be flattened again, blow by blow, whenever the
// district was fetched.
//
// So those bytes are never written to any more. What has happened is kept as
// what has happened: which cells of the lattice have gone, where the shell
// holes are, which lamp lies which way, which car has burnt out. The mesh of
// a tile and the walls you bump into are worked out from the whole tile and
// that list, all of it, every time the list changes. It is a millisecond or
// two for one tile and it always comes out the same.
//
// It is also what makes the inside of a house possible. A house in the bundle
// is a sheet of paper round nothing. Where a cell beside a gap still stands,
// this draws what one would see there: the floor it stands on, broken off
// where the next one was, the ceiling, the wall to the next room with its own
// wallpaper, the wall to the street from behind, and how thick that is.

import {
  VERTEX_STRIDE, POS_SCALE, UV_SCALE, HEIGHT_SCALE, MAT, FACADE_FLAG,
} from '../shared/constants.js';
import { CELL, SOLID, GONE, pristine } from './lattice.js';

/**
 * What a piece of the inside is, kept in the low bits of its flags. A floor
 * laid on the ground is a kind of its own, because the ground is under it.
 */
export const PART = { FLOOR: 0, CEILING: 1, WALL: 2, BREAK: 3, BASE: 4, HEAP: 5 };

/** Which of the linings goes with a front; glass has none, one looks out. */
const LINED = { [MAT.FACADE]: 0, [MAT.SANDSTONE]: 1, [MAT.BRICK]: 2, [MAT.CONCRETE]: 3 };

/** What a break shows, kept in the storeys of it. */
export const BREAK = { brick: 0, stone: 1, concrete: 2, glass: 3 };

/** Numbers to a corner while it is being cut: place, normal, shade, chart. */
const S = 9;

const RING = Array.from({ length: 2048 }, () => new Float64Array(S * 24));
let ring = 0;
const spare = () => { ring = (ring + 1) & 2047; return RING[ring]; };
const NONE = { p: null, n: 0 };
const DIST = new Float64Array(64);

/** A number from nought to one out of three whole ones. */
export function chance(a, b, c = 0) {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1440662683);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** What of a polygon lies on the right side of a plane: ax + by + cz + d >= 0. */
function clip(P, a, b, c, d) {
  const s = P.p, n = P.n;
  let all = true, any = false;
  for (let i = 0, o = 0; i < n; i++, o += S) {
    let v = a * s[o] + b * s[o + 1] + c * s[o + 2] + d;
    if (v > -1e-7 && v < 1e-7) v = 0;
    DIST[i] = v;
    if (v >= 0) any = true; else all = false;
  }
  if (all) return P;
  if (!any) return NONE;
  const out = spare();
  let m = 0;
  for (let i = 0; i < n; i++) {
    const j = i + 1 === n ? 0 : i + 1;
    const di = DIST[i], dj = DIST[j];
    if (di >= 0) { for (let k = 0, o = i * S, q = m * S; k < S; k++) out[q + k] = s[o + k]; m++; }
    if ((di >= 0) !== (dj >= 0) && di !== 0 && dj !== 0) {
      // The same point whichever way round the edge is walked, or the two
      // triangles that share it part by a hair along the cut.
      let p = i * S, q = j * S, dp = di, dq = dj;
      if (s[p] > s[q] || (s[p] === s[q] && (s[p + 1] > s[q + 1] || (s[p + 1] === s[q + 1] && s[p + 2] > s[q + 2])))) {
        p = j * S; q = i * S; dp = dj; dq = di;
      }
      const t = dp / (dp - dq);
      for (let k = 0, w = m * S; k < S; k++) out[w + k] = s[p + k] + (s[q + k] - s[p + k]) * t;
      m++;
    }
    if (m >= 23) break;
  }
  return m >= 3 ? { p: out, n: m } : NONE;
}

/** A copy that stays while others come and go. */
const keepSlots = Array.from({ length: 4 }, () => new Float64Array(S * 24));
function keep(P, slot) {
  if (P.n < 3) return NONE;
  const b = keepSlots[slot];
  for (let i = 0, m = P.n * S; i < m; i++) b[i] = P.p[i];
  return { p: b, n: P.n };
}
const copy = (P) => ({ p: P.p.slice(0, P.n * S), n: P.n });

/** A buffer of corners and triangles, twenty bytes to a corner like the file. */
export class Sink {
  constructor(ox = 0, oy = 0, oz = 0, room = 2048) {
    this.ox = ox; this.oy = oy; this.oz = oz;
    this.n = 0; this.m = 0;
    this._room(room, room * 3);
  }

  _room(v, i) {
    const bytes = new Uint8Array(v * VERTEX_STRIDE), idx = new Uint32Array(i);
    if (this.bytes) { bytes.set(this.bytes.subarray(0, this.n * VERTEX_STRIDE)); idx.set(this.idx.subarray(0, this.m)); }
    this.bytes = bytes; this.view = new DataView(bytes.buffer); this.idx = idx;
    this.most = v; this.mostI = i;
  }

  /** The same buffer again for something else, counted from somewhere else. */
  again(ox, oy, oz) { this.ox = ox; this.oy = oy; this.oz = oz; this.n = this.m = 0; return this; }

  /** Counts everything in it from another place, which is where it will turn round. */
  about(x, y, z) {
    const dx = Math.round((this.ox - x) * POS_SCALE), dy = Math.round((this.oy - y) * POS_SCALE), dz = Math.round((this.oz - z) * POS_SCALE), v = this.view;
    for (let i = 0, o = 0; i < this.n; i++, o += VERTEX_STRIDE) {
      v.setInt16(o, v.getInt16(o, true) + dx, true); v.setInt16(o + 2, v.getInt16(o + 2, true) + dy, true); v.setInt16(o + 4, v.getInt16(o + 4, true) + dz, true);
    }
    this.ox = x; this.oy = y; this.oz = z;
    return this;
  }

  need(v, i) {
    if (this.n + v > this.most || this.m + i > this.mostI) {
      this._room(Math.max(this.most * 2, this.n + v + 256), Math.max(this.mostI * 2, this.m + i + 768));
    }
  }

  corner(x, y, z, nx, ny, nz, ao, u, v, lab) {
    const o = this.n * VERTEX_STRIDE, w = this.view;
    const q = (a) => { const r = Math.round(a * POS_SCALE); return r < -32768 ? -32768 : r > 32767 ? 32767 : r; };
    w.setInt16(o, q(x - this.ox), true);
    w.setInt16(o + 2, q(y - this.oy), true);
    w.setInt16(o + 4, q(z - this.oz), true);
    w.setInt8(o + 6, Math.round(nx)); w.setInt8(o + 7, Math.round(ny)); w.setInt8(o + 8, Math.round(nz)); w.setInt8(o + 9, Math.round(ao));
    w.setInt16(o + 10, Math.max(-32768, Math.min(32767, Math.round(u * UV_SCALE))), true);
    w.setInt16(o + 12, Math.max(-32768, Math.min(32767, Math.round(v * UV_SCALE))), true);
    w.setUint8(o + 14, lab.mat); w.setUint8(o + 15, lab.seed); w.setUint8(o + 16, lab.levels); w.setUint8(o + 17, lab.flags);
    w.setUint16(o + 18, lab.height, true);
    return this.n++;
  }

  tri(a, b, c) { const i = this.idx; i[this.m++] = a; i[this.m++] = b; i[this.m++] = c; }

  /**
   * A polygon as a fan, moved by so much, and the other way round if asked.
   * @param {number} [ao] the same shade for all of it, instead of its own
   */
  poly(P, lab, flip = false, dx = 0, dy = 0, dz = 0, ao = -1) {
    const n = P.n, s = P.p;
    if (n < 3) return;
    this.need(n, (n - 2) * 3);
    const at = this.n, f = flip ? -1 : 1;
    for (let i = 0, o = 0; i < n; i++, o += S) {
      this.corner(s[o] + dx, s[o + 1] + dy, s[o + 2] + dz, s[o + 3] * f, s[o + 4] * f, s[o + 5] * f, ao < 0 ? s[o + 6] : ao, s[o + 7], s[o + 8], lab);
    }
    for (let i = 1; i + 1 < n; i++) {
      const p = i * S, q = p + S;
      const ux = s[p] - s[0], uy = s[p + 1] - s[1], uz = s[p + 2] - s[2], vx = s[q] - s[0], vy = s[q + 1] - s[1], vz = s[q + 2] - s[2];
      if (Math.abs(uy * vz - uz * vy) + Math.abs(uz * vx - ux * vz) + Math.abs(ux * vy - uy * vx) < 1e-5) continue;
      if (flip) this.tri(at, at + i + 1, at + i); else this.tri(at, at + i, at + i + 1);
    }
  }

  /**
   * A flat piece from four corners, turned to face the way it is told to.
   * The chart runs along the first edge and up the second, in metres.
   */
  quad(a, b, c, d, nx, ny, nz, lab, u = 0, v = 0, ao = 100) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z);
    if (l < 1e-5) return;
    const f = x * nx + y * ny + z * nz < 0 ? -127 / l : 127 / l;
    this.need(4, 6);
    const w = Math.hypot(ux, uy, uz), h = Math.hypot(vx, vy, vz), at = this.n;
    this.corner(a[0], a[1], a[2], x * f, y * f, z * f, ao, u, v, lab);
    this.corner(b[0], b[1], b[2], x * f, y * f, z * f, ao, u + w, v, lab);
    this.corner(c[0], c[1], c[2], x * f, y * f, z * f, ao, u + w, v + h, lab);
    this.corner(d[0], d[1], d[2], x * f, y * f, z * f, ao, u, v + h, lab);
    if (f > 0) { this.tri(at, at + 1, at + 2); this.tri(at, at + 2, at + 3); } else { this.tri(at, at + 2, at + 1); this.tri(at, at + 3, at + 2); }
  }

  /** A flat piece of floor or ceiling over a polygon of the plan. */
  flat(pts, y, up, lab, ao = 100) {
    const n = pts.length / 2;
    if (n < 3) return;
    let area = 0;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; area += pts[i * 2] * pts[j * 2 + 1] - pts[j * 2] * pts[i * 2 + 1]; }
    if (Math.abs(area) < 1e-4) return;
    this.need(n, (n - 2) * 3);
    const at = this.n, ny = up ? 127 : -127;
    for (let i = 0; i < n; i++) {
      const x = pts[i * 2], z = pts[i * 2 + 1];
      this.corner(x, y, z, 0, ny, 0, ao, ((x % 1024) + 1024) % 1024, ((z % 1024) + 1024) % 1024, lab);
    }
    const turn = (area < 0) === up;
    for (let i = 1; i + 1 < n; i++) if (turn) this.tri(at, at + i, at + i + 1); else this.tri(at, at + i + 1, at + i);
  }

  /** What `tileMesh` hands to the card: corners, then triangles, in one buffer. */
  mesh(min, max) {
    const i32 = this.n > 65535, vBytes = this.n * VERTEX_STRIDE;
    const buffer = new ArrayBuffer(vBytes + this.m * (i32 ? 4 : 2));
    new Uint8Array(buffer).set(this.bytes.subarray(0, vBytes));
    const out = i32 ? new Uint32Array(buffer, vBytes, this.m) : new Uint16Array(buffer, vBytes, this.m);
    for (let i = 0; i < this.m; i++) out[i] = this.idx[i];
    return {
      buffer, view: new DataView(buffer), vOff: 0, vCount: this.n, iOff: vBytes, iCount: this.m,
      i32, tris: this.m / 3, min, max,
    };
  }
}

/** The four ways out of a column: which way, and which line of the plan. */
const SIDES = [
  { dx: 1, dz: 0, axis: 0, far: 1 }, { dx: -1, dz: 0, axis: 0, far: 0 },
  { dx: 0, dz: 1, axis: 2, far: 1 }, { dx: 0, dz: -1, axis: 2, far: 0 },
];

/** How far a broken edge juts out over the gap, every so many metres. */
const TOOTH = 0.62;
function jut(key, i) { const h = chance(key, i, 71); return 0.05 + 0.85 * h * h; }

export class Cutter {
  /**
   * @param {object} world the streamed city
   * @param {object} lattice what its houses are made of
   */
  constructor(world, lattice) {
    this.world = world;
    this.lattice = lattice;
    // tile -> columns that something has happened to, or beside: the ones that
    // stand in it and the ones with triangles in it
    this.touched = new Map();
    this.holes = new Map();     // column key -> shell holes that reach into it
    this.crushed = new Map();   // tile -> places where the walls have come down: a car that has burnt out
    this.moved = new Map();     // tile -> things knocked over: which, and how it lies
    this.stats = { tiles: 0, ms: 0, worst: 0 };
  }

  clear() {
    this.touched.clear(); this.holes.clear(); this.crushed.clear(); this.moved.clear();
  }

  tileOf(c) {
    const per = this.world.tileSize / CELL;
    return Math.floor(c.cz / per) * this.world.nx + Math.floor(c.cx / per);
  }

  /** The four columns beside one that are the same house, with their sides. */
  _beside(c, fn) {
    for (let s = 0; s < 4; s++) {
      const n = this.lattice.at(c.cx + SIDES[s].dx, c.cz + SIDES[s].dz);
      if (n && n !== c && n.ys && n.house === c.house) fn(n, SIDES[s], s);
    }
  }

  /**
   * Something has happened to a column. Notes which tiles have to be put
   * together again because of it.
   */
  mark(c, dirty) {
    const note = (t, v) => {
      let set = this.touched.get(t);
      if (!set) { set = new Set(); this.touched.set(t, set); }
      set.add(v);
      dirty.add(t);
    };
    const all = (v) => {
      let had = -1;
      for (let i = 0; i < v.refs.length; i += 2) if (v.refs[i] !== had) { had = v.refs[i]; note(had, v); }
      note(this.tileOf(v), v);
    };
    all(c);
    // What stands beside a gap has an inner side to show.
    this._beside(c, all);
  }

  // --- what of a column stands ----------------------------------------------

  /**
   * A byte a storey: whether what is drawn there is to be drawn. A storey
   * with nothing in it but the end of something from the next one goes with
   * that one.
   */
  _keep(c) {
    if (c.keepTurn === c.turn) return c.keep;
    const k = c.keep && c.keep.length === c.n ? c.keep : new Uint8Array(c.n);
    for (let i = 0; i < c.n; i++) {
      let j = i;
      while (j < c.n && !(c.st[j] & SOLID)) j++;
      if (j === c.n) { j = i; while (j > 0 && !(c.st[j] & SOLID)) j--; }
      k[i] = c.st[j] & GONE ? 0 : 1;
    }
    c.keep = k; c.keepTurn = c.turn;
    return k;
  }

  /** Whether two rooms side by side have a wall between them. */
  _between(c, n, k) {
    const low = c.key < n.key ? c : n, across = c.cx === n.cx ? 1 : 0;
    return chance(low.key, Math.round(c.ys[k] * 4) * 2 + across, 5) < 0.62;
  }

  /**
   * How much of the top of a wall between two rooms went with the room on the
   * far side of it: none, or so much at the one end, or less than none at the
   * other.
   */
  _bite(c, k, s) {
    const h = chance(c.key, k * 4 + s, 23);
    return h < 0.55 ? 0 : (h - 0.45) * 1.5 * (h < 0.78 ? 1 : -1);
  }

  /** The storey next door that is level with one here, if there is one. */
  _level(n, y0, y1) {
    const q = n.storey((y0 + y1) / 2);
    return n.ys[q] < y1 - 0.4 && n.ys[q + 1] > y0 + 0.4 ? q : -1;
  }

  /** Whether one can look straight into a room: a side of it is torn open. */
  _torn(c, k) {
    if (c.house.free || c.open || !c.stands(k)) return false;
    const holes = this.holes.get(c.key);
    if (holes) for (const h of holes) if (h.y + h.r > c.ys[k] && h.y - h.r < c.ys[k + 1]) return true;
    let torn = false;
    this._beside(c, (n, side, s) => {
      if (torn) return;
      const q = this._level(n, c.ys[k], c.ys[k + 1]);
      if (q >= 0 && (n.st[q] & GONE) && (!this._between(c, n, k) || this._bite(c, k, s))) torn = true;
    });
    return torn;
  }

  /** Or into it through the one next door. */
  _seen(c, k) {
    if (c.house.free || c.open || !c.stands(k)) return false;
    if (this._torn(c, k)) return true;
    let seen = false;
    this._beside(c, (n) => {
      if (seen) return;
      const q = this._level(n, c.ys[k], c.ys[k + 1]);
      if (q >= 0 && n.stands(q) && !this._between(c, n, k) && this._torn(n, q)) seen = true;
    });
    return seen;
  }

  /** How a room looks: a number that the next one in the same flat shares. */
  _look(c, k) { return (chance(c.cx >> 1, c.cz >> 1, Math.round(c.ys[Math.max(0, Math.min(k, c.n - 1))] * 2)) * 256) | 0; }

  /** What a column covers on the plan: one square, or the pieces of its roof. */
  _plan(c) {
    if (c.plan) return c.plan;
    let area = 0;
    const polys = [];
    const x0 = this.lattice.xOf(c.cx), z0 = this.lattice.zOf(c.cz), x1 = x0 + CELL, z1 = z0 + CELL;
    for (const f of c.floors) {
      const p = f.pts;
      let a = 0, long = 0;
      for (let i = 0; i < p.length; i += 2) {
        const j = (i + 2) % p.length;
        a += p[i] * p[j + 1] - p[j] * p[i + 1];
        for (let q = i + 2; q < p.length; q += 2) long = Math.max(long, Math.hypot(p[q] - p[i], p[q + 1] - p[i + 1]));
      }
      a = Math.abs(a) / 2;
      // The top of a cornice or of a parapet is no floor: a strip outside the
      // front, and a room laid out over it would stick out into the street.
      if (a < 0.45 || a < long * 0.36) continue;
      area += a; polys.push(p);
    }
    // Slopes of a roof lie side by side on the plan and add up; what is over
    // the whole of a square is one floor and not the pieces of the roof.
    let whole = area > CELL * CELL * 0.997;
    if (whole) {
      for (const p of polys) for (let i = 0; i < p.length; i += 2) if (p[i] < x0 - 0.02 || p[i] > x1 + 0.02 || p[i + 1] < z0 - 0.02 || p[i + 1] > z1 + 0.02) whole = false;
    }
    // Where it meets the lines it shares with its neighbours, and how much of
    // each it has.
    const sides = SIDES.map((s) => {
      if (whole) return s.axis === 0 ? [z0, z1] : [x0, x1];
      const at = s.axis === 0 ? (s.far ? x1 : x0) : (s.far ? z1 : z0);
      const on = s.axis === 0 ? 0 : 1;
      let lo = Infinity, hi = -Infinity;
      for (const p of polys) {
        for (let i = 0; i < p.length; i += 2) {
          if (Math.abs(p[i + on] - at) > 0.03) continue;
          lo = Math.min(lo, p[i + 1 - on]); hi = Math.max(hi, p[i + 1 - on]);
        }
      }
      return hi - lo > 0.25 ? [lo, hi] : null;
    });
    c.plan = { polys: whole ? [Float32Array.of(x0, z0, x0, z1, x1, z1, x1, z0)] : polys, sides, whole };
    return c.plan;
  }

  // --- triangles ------------------------------------------------------------

  /** A triangle of a tile as a polygon, and what is written on it. */
  _load(T, m, t) {
    const v = m.view, idx = T.idx, p = keepSlots[0];
    for (let k = 0; k < 3; k++) {
      const i = idx[t * 3 + k], o = m.vOff + i * VERTEX_STRIDE, w = k * S;
      p[w] = T.pos[i * 3]; p[w + 1] = T.pos[i * 3 + 1]; p[w + 2] = T.pos[i * 3 + 2];
      p[w + 3] = v.getInt8(o + 6); p[w + 4] = v.getInt8(o + 7); p[w + 5] = v.getInt8(o + 8); p[w + 6] = v.getInt8(o + 9);
      p[w + 7] = v.getInt16(o + 10, true) / UV_SCALE; p[w + 8] = v.getInt16(o + 12, true) / UV_SCALE;
    }
    // The last corner of a triangle is the one the card reads the labels of.
    const o = m.vOff + idx[t * 3 + 2] * VERTEX_STRIDE;
    const lab = {
      mat: v.getUint8(o + 14), seed: v.getUint8(o + 15), levels: v.getUint8(o + 16), flags: v.getUint8(o + 17),
      height: v.getUint16(o + 18, true),
    };
    const ux = p[S] - p[0], uy = p[S + 1] - p[1], uz = p[S + 2] - p[2];
    const vx = p[2 * S] - p[0], vy = p[2 * S + 1] - p[1], vz = p[2 * S + 2] - p[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const upright = Math.abs(ny) < 0.2, into = lab.levels ? 0.05 : 0.3;
    return { P: { p, n: 3 }, lab, nx, ny, nz, upright, inX: upright ? -nx * into : 0, inZ: upright ? -nz * into : 0 };
  }

  /** Every square of the plan a triangle passes through, and its share of it. */
  _squares(F, fn, only = null) {
    const L = this.lattice, { P, inX, inZ } = F, p = P.p;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < 3; i++) {
      x0 = Math.min(x0, p[i * S]); x1 = Math.max(x1, p[i * S]);
      z0 = Math.min(z0, p[i * S + 2]); z1 = Math.max(z1, p[i * S + 2]);
    }
    let gx0 = L.cxOf(x0 + inX + 1e-4), gx1 = L.cxOf(x1 + inX - 1e-4), gz0 = L.czOf(z0 + inZ + 1e-4), gz1 = L.czOf(z1 + inZ - 1e-4);
    if (gx1 < gx0) gx1 = gx0;
    if (gz1 < gz0) gz1 = gz0;
    const wide = gx1 > gx0, deep = gz1 > gz0;
    for (let gx = gx0; gx <= gx1; gx++) {
      if (only && !only.some((q) => q.cx === gx)) continue;
      let strip = P;
      if (wide) {
        const a = L.xOf(gx) - inX;
        if (gx > gx0) strip = clip(strip, 1, 0, 0, -a);
        if (gx < gx1 && strip.n) strip = clip(strip, -1, 0, 0, a + CELL);
        strip = keep(strip, 1);
      }
      if (strip.n < 3) continue;
      for (let gz = gz0; gz <= gz1; gz++) {
        if (only && !only.some((q) => q.cx === gx && q.cz === gz)) continue;
        let piece = strip;
        if (deep) {
          const a = L.zOf(gz) - inZ;
          if (gz > gz0) piece = clip(piece, 0, 0, 1, -a);
          if (gz < gz1 && piece.n) piece = clip(piece, 0, 0, -1, a + CELL);
        }
        if (piece.n < 3) continue;
        fn(keep(piece, 2), gx, gz);
      }
    }
  }

  /** One triangle, minus what has gone from under it. */
  _cut(F, sink) {
    const L = this.lattice;
    this._squares(F, (piece, gx, gz) => {
      const c = L.at(gx, gz);
      if (!c || !c.ys || !(c.gone || this.holes.has(c.key) || this.live.has(c))) { sink.poly(piece, F.lab); return; }
      const stay = this._keep(c), ys = c.ys, p = piece.p;
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < piece.n; i++) { lo = Math.min(lo, p[i * S + 1]); hi = Math.max(hi, p[i * S + 1]); }
      let k0 = c.storey(lo + 1e-3), k1 = c.storey(hi - 1e-3);
      // A flat roof is the lid of what is under it, a soffit the foot of what
      // is over it.
      if (hi - lo < 0.02) k0 = k1 = c.storey(F.ny > 0 ? lo - 0.05 : hi + 0.05);
      for (let k = k0; k <= k1;) {
        const front = F.upright && F.lab.levels > 0 && F.lab.mat in LINED;
        const s = stay[k], lined = s && front && this._roomy(c, k);
        let e = k;
        while (!lined && e < k1 && stay[e + 1] === s && !(s && front && this._roomy(c, e + 1))) e++;
        let q = piece;
        if (k > k0) q = clip(q, 0, 1, 0, -ys[k]);
        if (e < k1 && q.n) q = clip(q, 0, -1, 0, ys[e + 1]);
        if (q.n >= 3) {
          q = keep(q, 3);
          if (s) this._stays(F, q, c, k, lined, sink);
          else for (let j = k; j <= e; j++) this._goes(F, q, c, j, gx, gz, sink);
        }
        k = e + 1;
      }
    });
  }

  _roomy(c, k) {
    let m = this.live.get(c);
    if (!m) { m = new Int8Array(c.n).fill(-1); this.live.set(c, m); }
    if (m[k] < 0) m[k] = this._seen(c, k) ? 1 : 0;
    return m[k] === 1;
  }

  /** The colour of a break in what this is made of. */
  _broken(c, F = null) {
    return { mat: MAT.INSIDE, seed: F ? F.lab.seed : c.house.seed, levels: BREAK[c.house.kind] || 0, flags: PART.BREAK, height: 0 };
  }

  /** A piece that stands: with its shell holes in it, and its inner side. */
  _stays(F, q, c, k, lined, sink) {
    let list = null;
    const holes = F.upright ? this.holes.get(c.key) : null;
    if (holes) {
      for (const h of holes) {
        const off = (h.x - q.p[0]) * F.nx + (h.y - q.p[1]) * F.ny + (h.z - q.p[2]) * F.nz;
        const r2 = h.r * h.r - off * off;
        if (r2 <= 0.01) continue;
        const next = [];
        for (const one of list || [q]) this._hole(F, one, h, off, Math.sqrt(r2), c, sink, next);
        list = next;
      }
    }
    const thick = c.house.stuff.wall;
    // The room's side of it has the windows where the front has them, so it
    // carries the front's own numbers, and which room it is in its shade.
    const lining = lined ? { ...F.lab, mat: MAT.LINING + (LINED[F.lab.mat] || 0) } : null;
    for (const one of list || [q]) {
      sink.poly(one, F.lab);
      if (lining) sink.poly(one, lining, true, -F.nx * thick, 0, -F.nz * thick, this._look(c, k) >> 2);
    }
  }

  /** Takes a ragged hole out of a flat piece of wall. */
  _hole(F, q, h, off, r, c, sink, out) {
    const cx = h.x - F.nx * off, cy = h.y - F.ny * off, cz = h.z - F.nz * off;
    // Across the wall and up it.
    const l = Math.hypot(F.nx, F.nz) || 1, ux = -F.nz / l, uz = F.nx / l;
    let near = false;
    for (let i = 0, lo = Infinity, hi = -Infinity, lv = Infinity, hv = -Infinity; i < q.n; i++) {
      const o = i * S, u = (q.p[o] - cx) * ux + (q.p[o + 2] - cz) * uz, v = q.p[o + 1] - cy;
      lo = Math.min(lo, u); hi = Math.max(hi, u); lv = Math.min(lv, v); hv = Math.max(hv, v);
      if (i === q.n - 1) near = lo < r * 1.12 && hi > -r * 1.12 && lv < r * 1.12 && hv > -r * 1.12;
    }
    if (!near) { out.push(copy(q)); return; }
    const m = 11, seed = Math.round(h.x * 8) * 31 + Math.round(h.z * 8);
    const at = (i) => {
      const j = ((i % m) + m) % m, a = ((j + 0.7 * chance(seed, j, 3)) / m) * Math.PI * 2, s = r * (0.74 + 0.36 * chance(seed, j, 9));
      return [Math.cos(a), Math.sin(a), s];
    };
    const broken = this._broken(c, F), thick = c.house.stuff.wall;
    for (let i = 0; i < m; i++) {
      const [c0, s0, r0] = at(i), [c1, s1, r1] = at(i + 1);
      // Between two rays out of the middle.
      let w = clip(q, -s0 * ux, c0, -s0 * uz, s0 * ux * cx - c0 * cy + s0 * uz * cz);
      if (w.n) w = clip(w, s1 * ux, -c1, s1 * uz, -(s1 * ux * cx - c1 * cy + s1 * uz * cz));
      if (!w.n) continue;
      // And past the line between their ends.
      const u0 = c0 * r0, v0 = s0 * r0, du = c1 * r1 - u0, dv = s1 * r1 - v0, d = Math.hypot(du, dv) || 1;
      const a = dv / d, b = -du / d, k = -(a * u0 + b * v0);
      const pa = a * ux, pc = a * uz, pd = k - a * (ux * cx + uz * cz) - b * cy;
      w = clip(w, pa, b, pc, pd);
      if (!w.n) continue;
      out.push(copy(w));
      this._jamb(F, w, pa, b, pc, pd, -a * ux, -b, -a * uz, thick, broken, sink);
    }
  }

  /** The thickness of what has broken off along a plane, facing the gap. */
  _jamb(F, w, a, b, c, d, nx, ny, nz, thick, lab, sink) {
    let p = null;
    for (let i = 0; i < w.n; i++) {
      const o = i * S;
      if (Math.abs(a * w.p[o] + b * w.p[o + 1] + c * w.p[o + 2] + d) > 2e-3) continue;
      const v = [w.p[o], w.p[o + 1], w.p[o + 2]];
      if (!p) { p = v; continue; }
      if (Math.hypot(v[0] - p[0], v[1] - p[1], v[2] - p[2]) < 0.02) continue;
      const back = (q) => [q[0] - F.nx * thick, q[1] - F.ny * thick, q[2] - F.nz * thick];
      sink.quad(p, v, back(v), back(p), nx, ny, nz, lab, (((p[1] + p[0] * 0.7) % 64) + 64) % 64, 0, 110);
      return;
    }
  }

  /**
   * What still stands round a room that has gone, a bit for each: the four
   * sides, then what is under it and what is over it. In the middle of a gap
   * that is nothing, and most of a landmark's thousands of triangles are there.
   */
  _round(c, k, gx, gz) {
    const L = this.lattice, id = L.keyOf(gx, gz);
    let m = this.gaps.get(id);
    if (!m) { m = new Int8Array(c.n).fill(-1); this.gaps.set(id, m); }
    if (m[k] >= 0) return m[k];
    const ys = c.ys, mid = (Math.max(ys[k], -1e5) + ys[k + 1]) / 2, stay = this._keep(c);
    let bits = (k > 0 && stay[k - 1] ? 16 : 0) | (k < c.n - 1 && stay[k + 1] ? 32 : 0);
    for (let s = 0; s < 4; s++) {
      const n = L.at(gx + SIDES[s].dx, gz + SIDES[s].dz);
      if (!n || n === c || !n.ys) continue;
      const j = n.storey(mid);
      if (this._keep(n)[j] && mid >= n.ys[j] - 1 && mid <= n.ys[j + 1] + 1) bits |= 1 << s;
    }
    return m[k] = bits;
  }

  /** A piece that has gone, but for what still sticks out of its neighbours. */
  _goes(F, q, c, k, gx, gz, sink) {
    const round = this._round(c, k, gx, gz) & (F.upright ? 63 : 15);
    if (!round) return;
    const L = this.lattice, ys = c.ys;
    const y0 = k === 0 ? -1e6 : ys[k], y1 = k === c.n - 1 ? 1e6 : ys[k + 1];
    let P = clip(q, 0, 1, 0, -y0);
    if (P.n) P = clip(P, 0, -1, 0, y1);
    if (!P.n) return;
    P = copy(P);
    // To the sides, where the wall or the roof goes on into the next column.
    for (let s = 0; s < 4; s++) {
      if (!(round & (1 << s))) continue;
      const side = SIDES[s];
      const at = side.axis === 0 ? L.xOf(gx) + (side.far ? CELL : 0) - F.inX : L.zOf(gz) + (side.far ? CELL : 0) - F.inZ;
      const f = side.far ? -1 : 1;
      this._teeth(F, P, c, side.axis === 0 ? f : 0, 0, side.axis === 0 ? 0 : f, -at * f,
        F.upright ? 1 : side.axis === 0 ? 2 : 0, L.keyOf(gx, gz) * 4 + (side.far ? 0 : side.dx + side.dz) + s, sink);
    }
    if (!F.upright) return;
    // Up and down, where the storey over it or under it still stands.
    const along = Math.abs(F.nx) > Math.abs(F.nz) ? 2 : 0;
    if (round & 16) this._teeth(F, P, c, 0, 1, 0, -ys[k], along, c.key * 7 + k * 2, sink);
    if (round & 32) this._teeth(F, P, c, 0, -1, 0, ys[k + 1], along, c.key * 7 + k * 2 + 1, sink);
  }

  /**
   * The ragged edge along a break: a strip of what has gone, as deep as chance
   * will have it, left on what stands, with the thickness of it showing.
   *
   * @param {number} a, b, cc, d the plane it broke along, positive in the gap
   * @param {number} run which way the break runs: 0 along x, 1 up, 2 along z
   */
  _teeth(F, P, c, a, b, cc, d, run, key, sink) {
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < P.n; i++) {
      const o = i * S;
      if (Math.abs(a * P.p[o] + b * P.p[o + 1] + cc * P.p[o + 2] + d) > 0.02) continue;
      lo = Math.min(lo, P.p[o + run]); hi = Math.max(hi, P.p[o + run]);
    }
    if (hi - lo < 0.05) return;
    const broken = this._broken(c, F);
    const thick = F.upright ? c.house.stuff.wall : c.house.stuff.slab;
    const rx = run === 0 ? 1 : 0, ry = run === 1 ? 1 : 0, rz = run === 2 ? 1 : 0;
    for (let i = Math.floor(lo / TOOTH); i * TOOTH < hi; i++) {
      const t0 = i * TOOTH, d0 = jut(key, i), d1 = jut(key, i + 1), f = (d1 - d0) / TOOTH;
      let w = clip(P, rx, ry, rz, -t0);
      if (w.n) w = clip(w, -rx, -ry, -rz, t0 + TOOTH);
      if (!w.n) continue;
      // Up to the line from one tooth to the next.
      const pa = f * rx - a, pb = f * ry - b, pc = f * rz - cc, pd = d0 - f * t0 - d;
      w = clip(w, pa, pb, pc, pd);
      if (!w.n) continue;
      sink.poly(w, F.lab);
      this._jamb(F, w, pa, pb, pc, pd, a, b, cc, thick, broken, sink);
    }
  }

  // --- the inside -----------------------------------------------------------

  /** Whether there is a floor under a storey of a column, still. */
  _slab(c, k) {
    if (k <= 0 || k >= c.n) return k === c.n ? false : k === 0;
    return !!(c.st[k] & SOLID) && !!(c.st[k - 1] & SOLID) && (c.stands(k) || c.stands(k - 1));
  }

  /** Floors, ceilings and the walls between rooms, wherever they can be seen. */
  _inside(c, sink, walls) {
    if (c.house.free || c.open) return;
    const plan = this._plan(c), ys = c.ys, stuff = c.house.stuff;
    if (!plan.polys.length) return;
    const L = this.lattice, x0 = L.xOf(c.cx), z0 = L.zOf(c.cz);
    const floor = (k) => ({ mat: MAT.INSIDE, seed: this._look(c, k), levels: BREAK[c.house.kind], flags: k ? PART.FLOOR : PART.BASE, height: 0 });
    const ceil = (k) => ({ mat: MAT.INSIDE, seed: this._look(c, k), levels: BREAK[c.house.kind], flags: PART.CEILING, height: 0 });
    const edge = this._broken(c);
    for (let k = 0; k <= c.n; k++) {
      const over = k < c.n && this._roomy(c, k), under = k > 0 && this._roomy(c, k - 1);
      if (k === c.n) {
        // Under the roof of the top storey.
        if (under) {
          for (const f of c.floors) if (f.pts.length >= 6 && f.y > ys[k - 1] + 1.8) sink.flat(f.pts, f.y - stuff.slab, false, ceil(k - 1), 80);
        }
        continue;
      }
      if (!this._slab(c, k)) continue;
      const y = ys[k] + (k === 0 ? 0.04 : 0);
      const bareTop = k > 0 && !c.stands(k), bareUnder = k > 0 && !c.stands(k - 1);
      if (over || bareTop) for (const p of plan.polys) sink.flat(p, y, true, floor(k), bareTop ? 127 : 90);
      if (k === 0) continue;
      if (under || bareUnder) for (const p of plan.polys) sink.flat(p, y - stuff.slab, false, ceil(k - 1), 80);
      // Where the floor next door has gone this one ends, not in a line.
      for (let s = 0; s < 4; s++) {
        const span = plan.sides[s], side = SIDES[s];
        if (!span) continue;
        const n = L.at(c.cx + side.dx, c.cz + side.dz);
        if (!n || n === c || !n.ys || n.house !== c.house) continue;
        const q = this._level(n, ys[k], ys[Math.min(k + 1, c.n)]);
        if (q <= 0 || this._slab(n, q) || !(n.st[q] & SOLID)) continue;
        this._ledge(c, k, y, side, span, floor(k), ceil(k - 1), edge, over || bareTop, under || bareUnder, sink);
      }
    }
    // The walls between the rooms.
    for (let s = 0; s < 4; s++) {
      const span = plan.sides[s], side = SIDES[s];
      if (!span) continue;
      const n = L.at(c.cx + side.dx, c.cz + side.dz);
      if (!n || n === c || !n.ys || n.house !== c.house) continue;
      const line = (side.axis === 0 ? x0 : z0) + (side.far ? CELL : 0), f = side.far ? 1 : -1;
      const p = (off, t, y) => (side.axis === 0 ? [line + off * f, y, t] : [t, y, line + off * f]);
      for (let k = 0; k < c.n; k++) {
        if (!c.stands(k)) continue;
        const q = this._level(n, ys[k], ys[k + 1]);
        if (q < 0 || !(n.st[q] & SOLID) || !this._between(c, n, k)) continue;
        const gone = (n.st[q] & GONE) !== 0;
        if (!gone && !this._roomy(c, k)) continue;
        const y0 = ys[k] + (k === 0 ? 0.02 : 0), y1 = ys[k + 1] - (k < c.n - 1 ? stuff.slab : 0.1);
        if (y1 - y0 < 1) continue;
        const nx = side.dx, nz = side.dz;
        const lab = (look) => ({ mat: MAT.INSIDE, seed: look, levels: BREAK[c.house.kind], flags: PART.WALL, height: Math.round((y1 - y0) * HEIGHT_SCALE) });
        const [t0, t1] = span, near = this._roomy(c, k), thin = 0.07;
        // How high it still is, along it.
        const top = [[t0, y1], [t1, y1]], bite = gone ? this._bite(c, k, s) : 0;
        if (bite) {
          const size = Math.abs(bite), wide = (t1 - t0) * Math.min(0.9, 0.35 + size * 0.7), steps = [];
          for (let i = 0; i < 3; i++) {
            const t = (wide * (i + (i ? 0.5 * chance(c.key, k * 8 + i, 31) : 0))) / 3, up = Math.min(1, i / 3 + 0.25 * chance(c.key, k * 8 + i, 37));
            steps.push([t, y1 - (y1 - y0) * size * (1 - up)]);
          }
          if (bite > 0) top.splice(0, 1, ...steps.map(([t, y]) => [t0 + t, y]), [t0 + wide, y1]);
          else top.splice(1, 1, [t1 - wide, y1], ...steps.reverse().map(([t, y]) => [t1 - t, y]));
        }
        const cap = side.axis === 0 ? [0, 1] : [1, 0], mine = lab(this._look(c, k)), other = gone ? lab(this._look(n, q)) : null;
        for (let i = 0; i + 1 < top.length; i++) {
          const [a, ya] = top[i], [b, yb] = top[i + 1];
          if (near) sink.quad(p(-thin, a, y0), p(-thin, b, y0), p(-thin, b, yb), p(-thin, a, ya), -nx, 0, -nz, mine, a - t0, 0, 90);
          // The side of it that was in the room that has gone.
          if (gone) sink.quad(p(thin, a, y0), p(thin, b, y0), p(thin, b, yb), p(thin, a, ya), nx, 0, nz, other, a - t0, 0, 110);
          if (ya < y1 || yb < y1) sink.quad(p(-thin, a, ya), p(-thin, b, yb), p(thin, b, yb), p(thin, a, ya), 0, 1, 0, edge, a, 0, 110);
        }
        const last = top[top.length - 1];
        sink.quad(p(-thin, t0, y0), p(thin, t0, y0), p(thin, t0, top[0][1]), p(-thin, t0, top[0][1]), -cap[0], 0, -cap[1], edge, 0, y0, 100);
        sink.quad(p(-thin, t1, y0), p(thin, t1, y0), p(thin, t1, last[1]), p(-thin, t1, last[1]), cap[0], 0, cap[1], edge, 0, y0, 100);
        if (walls) { const a = p(-0.05, t0, 0), b = p(-0.05, t1, 0); walls.push(a[0], a[2], b[0], b[2], y0, y1); }
      }
    }
  }

  /** The torn edge of a floor: slabs of it still sticking out over the gap. */
  _ledge(c, k, y, side, span, top, bottom, edge, showTop, showUnder, sink) {
    const L = this.lattice, slab = c.house.stuff.slab;
    const line = side.axis === 0 ? L.xOf(c.cx) + (side.far ? CELL : 0) : L.zOf(c.cz) + (side.far ? CELL : 0);
    const f = side.far ? 1 : -1, key = c.key * 11 + k * 5 + (side.axis + side.far) * 3;
    const p = (off, t, h) => (side.axis === 0 ? [line + off * f, h, t] : [t, h, line + off * f]);
    for (let i = Math.floor(span[0] / TOOTH); i * TOOTH < span[1]; i++) {
      const t0 = Math.max(span[0], i * TOOTH), t1 = Math.min(span[1], (i + 1) * TOOTH);
      if (t1 - t0 < 0.03) continue;
      const mix = (t) => { const g = t / TOOTH - i; return (jut(key, i) * (1 - g) + jut(key, i + 1) * g) * 1.25; };
      const d0 = mix(t0), d1 = mix(t1);
      sink.quad(p(0, t0, y), p(0, t1, y), p(d1, t1, y), p(d0, t0, y), 0, 1, 0, top, t0, 0, 120);
      sink.quad(p(0, t0, y - slab), p(0, t1, y - slab), p(d1 * 0.8, t1, y - slab), p(d0 * 0.8, t0, y - slab), 0, -1, 0, bottom, t0, 0, 90);
      sink.quad(p(d0 * 0.8, t0, y - slab), p(d1 * 0.8, t1, y - slab), p(d1, t1, y), p(d0, t0, y), side.dx, 0, side.dz, edge, t0, y, 110);
    }
  }

  // --- a whole tile ---------------------------------------------------------

  /** Whether anything has happened in a tile at all. */
  changed(t) {
    return this.touched.has(t) || this.crushed.has(t) || this.moved.has(t);
  }

  /**
   * The mesh of a tile and the walls in it, worked out again.
   *
   * @returns {boolean} whether there is anything to send to the card
   */
  compose(t) {
    const w = this.world, rec = w.tiles[t];
    if (!rec) return false;
    const t0 = performance.now();
    const own = rec.ground;
    if (!this.changed(t)) {
      if (!own && !rec.mesh) { w.collisionCache.delete(t); return false; }
      if (!own) { rec.mesh = null; w.collisionCache.delete(t); return true; }
    }
    this.lattice.readTile(t);
    const T = this.lattice.tiles.get(t), m = pristine(rec);
    const [ox, oz] = w.tileOrigin(t);
    const sink = new Sink(ox, 0, oz, m.vCount + 1024);
    sink.need(m.vCount, m.iCount);
    sink.bytes.set(new Uint8Array(m.buffer, m.vOff, m.vCount * VERTEX_STRIDE));
    sink.n = m.vCount;
    this.live = new Map();
    this.gaps = new Map();
    const cols = this.touched.get(t) || EMPTY, moved = this.moved.get(t);
    const mark = new Uint8Array(T ? T.tris : 0);
    for (const c of cols) {
      this.live.set(c, new Int8Array(c.n).fill(-1));
      for (let i = 0; i < c.refs.length; i += 2) if (c.refs[i] === t) mark[c.refs[i + 1]] = 1;
    }
    this._things(t, T, sink);
    for (let i = 0, n = T ? T.tris : 0; i < n; i++) {
      const whose = T.whose[i];
      if (T.idx[i * 3] === T.idx[i * 3 + 1] || (whose === -2 && own)) continue;
      if (whose === -1 && mark[i]) { this._cut(this._load(T, m, i), sink); continue; }
      if (whose >= 0 && moved && moved.get(whose) && moved.get(whose).as === 'gone') continue;
      if (sink.m + 3 > sink.mostI) sink.need(0, 3);
      sink.tri(T.idx[i * 3], T.idx[i * 3 + 1], T.idx[i * 3 + 2]);
    }
    const inner = [];
    for (const c of cols) if (this.tileOf(c) === t) this._inside(c, sink, inner);
    if (own) {
      sink.need(own.n, own.m);
      const at = sink.n;
      sink.bytes.set(own.bytes.subarray(0, own.n * VERTEX_STRIDE), at * VERTEX_STRIDE);
      sink.n += own.n;
      for (let i = 0; i < own.m; i++) sink.idx[sink.m++] = own.idx[i] + at;
    }
    const min = rec.min.slice(), max = rec.max.slice();
    if (own) min[1] = Math.min(min[1], own.low);
    // What was wrecked can stick out a little past what it was.
    rec.mesh = sink.mesh([min[0] - 1, min[1] - 0.5, min[2] - 1], [max[0] + 1, max[1] + 0.5, max[2] + 1]);
    if (T) this._walls(t, T, inner);
    this.live = this.gaps = null;
    const ms = performance.now() - t0;
    this.stats.tiles++; this.stats.ms += ms; this.stats.worst = Math.max(this.stats.worst, ms);
    return true;
  }

  /** What stands on the street by itself and has been knocked over. */
  _things(t, T, sink) {
    const v = sink.view, ox = sink.ox, oz = sink.oz;
    const moved = this.moved.get(t);
    if (!moved || !T) return;
    const seen = new Uint8Array(T.pos.length / 3);
    for (const [id, how] of moved) {
      const th = T.things[id];
      if (!th || how.as === 'gone') continue;
      // Over its own foot, by so much, that way.
      const cos = Math.cos(how.a), sin = Math.sin(how.a);
      const px = th.fx + how.dx * (how.as === 'over' ? 0.1 : 0), pz = th.fz + how.dz * (how.as === 'over' ? 0.1 : 0), py = th.y0;
      for (const tri of th.list) {
        for (let k = 0; k < 3; k++) {
          const i = T.idx[tri * 3 + k];
          if (seen[i]) continue;
          seen[i] = 1;
          const o = i * VERTEX_STRIDE;
          const x = T.pos[i * 3] - px, y = T.pos[i * 3 + 1] - py, z = T.pos[i * 3 + 2] - pz;
          const along = x * how.dx + z * how.dz, side = -x * how.dz + z * how.dx;
          const a2 = along * cos + y * sin, y2 = y * cos - along * sin;
          v.setInt16(o, Math.round((px + a2 * how.dx - side * how.dz - ox) * POS_SCALE), true);
          v.setInt16(o + 2, Math.round((py + y2 - (how.sink || 0)) * POS_SCALE), true);
          v.setInt16(o + 4, Math.round((pz + a2 * how.dz + side * how.dx - oz) * POS_SCALE), true);
          const nx = v.getInt8(o + 6), ny = v.getInt8(o + 7), nz = v.getInt8(o + 8);
          const na = nx * how.dx + nz * how.dz, ns = -nx * how.dz + nz * how.dx;
          const nb = na * cos + ny * sin;
          const put = (q, f) => v.setInt8(o + q, Math.max(-127, Math.min(127, Math.round(f))));
          put(6, nb * how.dx - ns * how.dz); put(7, ny * cos - na * sin); put(8, nb * how.dz + ns * how.dx);
        }
      }
    }
  }

  // --- the walls you bump into ----------------------------------------------

  /** The collision of a tile, from the file, minus what has gone. */
  _walls(t, T, inner) {
    const w = this.world, rec = w.tiles[t], L = this.lattice, view = rec.view;
    const [ox, oz] = w.tileOrigin(t);
    const count = view.getUint16(rec.cOff, true);
    const out = [];
    const cols = this.touched.get(t) || EMPTY, moved = this.moved.get(t), crushed = this.crushed.get(t) || EMPTY_LIST;
    // Every square something has happened in, so the rest is left alone.
    const hot = new Set();
    for (const c of cols) {
      if (!c.gone && !this.holes.has(c.key)) continue;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) hot.add(L.keyOf(c.cx + dx, c.cz + dz));
    }
    const dead = w.deadTrees.get(t), trunks = dead && dead.size ? w.deadTrunks(t) : null;
    for (let i = 0, p = rec.cOff + 4; i < count; i++, p += 12) {
      const x1 = view.getInt16(p, true) / 64 + ox, z1 = view.getInt16(p + 2, true) / 64 + oz;
      const x2 = view.getInt16(p + 4, true) / 64 + ox, z2 = view.getInt16(p + 6, true) / 64 + oz;
      const base = view.getInt16(p + 8, true) / 32;
      let top = view.getInt16(p + 10, true) / 32;
      const mx = (x1 + x2) / 2, mz = (z1 + z2) / 2, len = Math.hypot(x2 - x1, z2 - z1);
      if (trunks && top - base <= 4.5 && trunks.some((q) => Math.hypot(q[0] - mx, q[1] - mz) < 0.9)) continue;
      if (moved && len < 7.5) {
        let gone = false;
        for (const [id, how] of moved) {
          const th = T.things[id];
          if (!th || top > th.y1 + 0.7 || Math.abs(mx - th.x) > th.wx / 2 + 0.35 || Math.abs(mz - th.z) > th.wz / 2 + 0.35) continue;
          if (how.as === 'lean') { top = Math.min(top, base + (top - base) * Math.cos(how.a)); continue; }
          gone = true;
          break;
        }
        if (gone) continue;
      }
      let thing = false;
      for (const q of crushed) {
        if (Math.hypot(mx - q.x, mz - q.z) > q.r - 0.2 || top - base > q.tall + 0.2) continue;
        // Still something to bump into: as high as what is left of it.
        top = Math.min(top, q.y + q.keep);
        thing = true;
      }
      if (thing) { if (top > base) out.push(x1, z1, x2, z2, base, top); continue; }
      if (!hot.size || !this._passes(hot, x1, z1, x2, z2)) { out.push(x1, z1, x2, z2, base, top); continue; }
      this._wall(out, x1, z1, x2, z2, base, top, len);
    }
    for (const v of inner) out.push(v);
    w.setWalls(t, Float32Array.from(out));
  }

  _passes(hot, x1, z1, x2, z2) {
    const L = this.lattice;
    const gx0 = L.cxOf(Math.min(x1, x2)), gx1 = L.cxOf(Math.max(x1, x2)), gz0 = L.czOf(Math.min(z1, z2)), gz1 = L.czOf(Math.max(z1, z2));
    for (let gz = gz0; gz <= gz1; gz++) for (let gx = gx0; gx <= gx1; gx++) if (hot.has(L.keyOf(gx, gz))) return true;
    return false;
  }

  /** One wall, square by square, and in each only the storeys that stand. */
  _wall(out, x1, z1, x2, z2, base, top, len) {
    const L = this.lattice, w = this.world, dx = x2 - x1, dz = z2 - z1;
    if (len < 0.01) return;
    const nx = dz / len, nz = -dx / len;
    const cuts = [0, 1];
    const lines = (a, d, min) => {
      if (Math.abs(d) < 1e-6) return;
      const lo = Math.min(a, a + d), hi = Math.max(a, a + d);
      for (let g = Math.ceil((lo - min) / CELL); g * CELL + min < hi; g++) { const k = (g * CELL + min - a) / d; if (k > 1e-6 && k < 1 - 1e-6) cuts.push(k); }
    };
    lines(x1, dx, w.minX); lines(z1, dz, w.minZ);
    cuts.sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const a = cuts[i], b = cuts[i + 1];
      if (b - a < 1e-6) continue;
      const m = (a + b) / 2, mx = x1 + dx * m, mz = z1 + dz * m;
      const c = this._behind(mx, mz, nx, nz, base, top);
      const ax = x1 + dx * a, az = z1 + dz * a, bx = x1 + dx * b, bz = z1 + dz * b;
      if (!c || !(c.gone || this.holes.has(c.key))) { out.push(ax, az, bx, bz, base, top); continue; }
      const stay = this._keep(c), pieces = [];
      for (let k = c.storey(base + 1e-3), last = c.storey(top - 1e-3); k <= last; k++) {
        if (!stay[k]) continue;
        const y0 = k === 0 ? base : Math.max(base, c.ys[k]), y1 = k === c.n - 1 ? top : Math.min(top, c.ys[k + 1]);
        if (y1 - y0 < 0.02) continue;
        const had = pieces[pieces.length - 1];
        if (had && y0 - had[5] < 0.02) had[5] = y1; else pieces.push([ax, az, bx, bz, y0, y1]);
      }
      const holes = this.holes.get(c.key);
      let list = pieces;
      if (holes) for (const h of holes) { const next = []; for (const q of list) punched(q, h, next); list = next; }
      for (const q of list) for (const v of q) out.push(v);
    }
  }

  /** The column a wall is the outside of: the one behind it, whichever that is. */
  _behind(x, z, nx, nz, base, top) {
    const L = this.lattice;
    const a = L.columnAt(x - nx * 0.06, z - nz * 0.06), b = L.columnAt(x + nx * 0.06, z + nz * 0.06);
    if (a === b) return a && a.ys ? a : null;
    const fit = (c) => {
      if (!c || !c.ys) return -1;
      const h = c.house;
      if (h.free) return 1;
      return Math.abs(h.base + h.height - top) < 0.7 ? 3 - Math.min(1, Math.abs(h.base - 1 - base)) : 0.5;
    };
    const fa = fit(a), fb = fit(b);
    if (fa < 0 && fb < 0) return null;
    return fa >= fb ? a : b;
  }

  // --- pieces that fall -----------------------------------------------------

  /** What is written on a piece of a front that has come off it. */
  _loose(F) {
    // Whether its windows are counted from the street or from its own foot
    // the shader reads off where it stands, and it does not stand any more.
    const street = F.lab.levels > 0 && F.P.p[8] - F.P.p[1] > 0.35 ? 1 : 0;
    return { ...F.lab, flags: (F.lab.flags & ~1) | FACADE_FLAG.WRECK | street };
  }

  /**
   * Every triangle of a column that reaches into one of these heights, once.
   * A column of the Gate has seven thousand and one of a plain house ten, and
   * one storey of either only wants its own.
   */
  _reaching(c, runs, fn) {
    const seen = new Set(), refs = c.refs;
    let had = -1, T = null, rec = null;
    for (let i = 0; i < refs.length; i += 2) {
      const t = refs[i], tri = refs[i + 1];
      if (t !== had) { had = t; T = this.lattice.tiles.get(t); rec = this.world.tiles[t]; }
      if (!T || !rec) continue;
      const { pos, idx } = T, a = pos[idx[tri * 3] * 3 + 1], b = pos[idx[tri * 3 + 1] * 3 + 1], d = pos[idx[tri * 3 + 2] * 3 + 1];
      const low = Math.min(a, b, d) - 1e-6, high = Math.max(a, b, d) + 1e-6;
      if (!runs.some((r) => high >= r[0] && low <= r[1])) continue;
      const id = t * 131072 + tri;
      if (seen.has(id)) continue;
      seen.add(id);
      fn(T, rec, tri, t);
    }
  }

  /** A lamp or a bench on its own, as it stands in its tile, for when it goes over. */
  thing(t, id, sink) {
    this.lattice.readTile(t);
    const T = this.lattice.tiles.get(t), th = T && T.things[id];
    if (!th) return false;
    const m = pristine(this.world.tiles[t]), from = new Uint8Array(m.buffer, m.vOff, m.vCount * VERTEX_STRIDE), put = new Map();
    const dx = Math.round(sink.ox * POS_SCALE), dy = Math.round(sink.oy * POS_SCALE), dz = Math.round(sink.oz * POS_SCALE);
    for (const tri of th.list) {
      sink.need(3, 3);
      const own = [0, 1, 2].map((k) => {
        const i = T.idx[tri * 3 + k];
        let at = put.get(i);
        if (at !== undefined) return at;
        at = sink.n++;
        const o = at * VERTEX_STRIDE;
        sink.bytes.set(from.subarray(i * VERTEX_STRIDE, (i + 1) * VERTEX_STRIDE), o);
        sink.view.setInt16(o, Math.round(T.pos[i * 3] * POS_SCALE) - dx, true);
        sink.view.setInt16(o + 2, Math.round(T.pos[i * 3 + 1] * POS_SCALE) - dy, true);
        sink.view.setInt16(o + 4, Math.round(T.pos[i * 3 + 2] * POS_SCALE) - dz, true);
        put.set(i, at);
        return at;
      });
      sink.tri(own[0], own[1], own[2]);
    }
    return sink.n > 0;
  }

  /**
   * The mesh of some cells on their own: what was drawn of them, and floors
   * and walls where they were torn from the rest.
   *
   * @param {Array} cells pairs of column and storey
   * @param {Sink} sink where it goes; its origin is what the piece turns round
   */
  chunk(cells, sink) {
    const L = this.lattice, by = new Map();
    for (const [c, k] of cells) { let m = by.get(c); if (!m) { m = new Uint8Array(c.n + 1); by.set(c, m); } m[k] = 1; }
    for (const [c, has] of by) {
      const squares = [c];
      for (const s of SIDES) { const n = L.cols.get(L.keyOf(c.cx + s.dx, c.cz + s.dz)); if (n && n.into === c) squares.push(n); }
      const runs = [];
      for (let k = 0; k < c.n; k++) {
        if (!has[k]) continue;
        let e = k;
        while (has[e + 1]) e++;
        runs.push([k === 0 ? -1e6 : c.ys[k], e === c.n - 1 ? 1e6 : c.ys[e + 1]]);
        k = e;
      }
      this._reaching(c, runs, (T, rec, tri) => {
        const one = this._load(T, pristine(rec), tri);
        const lab = this._loose(one);
        this._squares(one, (piece) => {
          for (const [y0, y1] of runs) {
            let q = clip(piece, 0, 1, 0, -y0);
            if (q.n) q = clip(q, 0, -1, 0, y1);
            if (q.n >= 3) sink.poly(q, lab);
          }
        }, squares);
      });
      if (c.house.free || c.open) continue;
      this._shell(c, has, by, sink);
    }
  }

  /** The floors and the torn sides of cells that are on their way down. */
  _shell(c, has, by, sink) {
    const plan = this._plan(c), ys = c.ys, stuff = c.house.stuff, L = this.lattice, W = FACADE_FLAG.WRECK;
    if (!plan.polys.length) return;
    const kind = BREAK[c.house.kind];
    for (let k = 0; k < c.n; k++) {
      if (!has[k]) continue;
      const look = this._look(c, k);
      const lab = (part, seed = look, height = 0) => ({ mat: MAT.INSIDE, seed, levels: kind, flags: part | W, height });
      for (const p of plan.polys) {
        sink.flat(p, ys[k] + 0.02, true, lab(PART.FLOOR), 90);
        if (!has[k - 1]) sink.flat(p, ys[k] - stuff.slab, false, lab(PART.CEILING), 80);
        if (k < c.n - 1) { sink.flat(p, ys[k + 1] - stuff.slab, false, lab(PART.CEILING), 80); if (!has[k + 1]) sink.flat(p, ys[k + 1], true, lab(PART.FLOOR), 110); }
      }
      for (let s = 0; s < 4; s++) {
        const span = plan.sides[s], side = SIDES[s];
        if (!span) continue;
        const n = L.at(c.cx + side.dx, c.cz + side.dz);
        if (!n || n === c || !n.ys || n.house !== c.house) continue;
        const q = this._level(n, ys[k], ys[k + 1]);
        if (q < 0 || !(n.st[q] & SOLID)) continue;
        const mine = by.get(n);
        if (mine && mine[q]) continue;
        const line = side.axis === 0 ? L.xOf(c.cx) + (side.far ? CELL : 0) : L.zOf(c.cz) + (side.far ? CELL : 0), f = side.far ? 1 : -1;
        const p = (off, t, y) => (side.axis === 0 ? [line + off * f, y, t] : [t, y, line + off * f]);
        const [t0, t1] = span;
        const slab = (y) => sink.quad(p(0, t0, y - stuff.slab), p(0, t1, y - stuff.slab), p(0, t1, y), p(0, t0, y), side.dx, 0, side.dz, lab(PART.BREAK, c.house.seed), t0, 0, 110);
        slab(ys[k]);
        if (k < c.n - 1 && !has[k + 1]) slab(ys[k + 1]);
        if (!this._between(c, n, k)) continue;
        const y0 = ys[k], y1 = ys[k + 1] - stuff.slab, height = Math.round((y1 - y0) * HEIGHT_SCALE);
        if (y1 - y0 < 1) continue;
        sink.quad(p(-0.02, t0, y0), p(-0.02, t1, y0), p(-0.02, t1, y1), p(-0.02, t0, y1), side.dx, 0, side.dz, lab(PART.WALL, this._look(n, q), height), 0, 0, 100);
        sink.quad(p(-0.16, t0, y0), p(-0.16, t1, y0), p(-0.16, t1, y1), p(-0.16, t0, y1), -side.dx, 0, -side.dz, lab(PART.WALL, look, height), 0, 0, 90);
      }
    }
  }

  /**
   * A slab of the outside wall of one cell, with a ragged outline and the
   * thickness of it: what a front breaks into.
   *
   * @param {number} part which piece of the cell, out of so many across and up
   * @returns {null | {x, y, z, nx, nz, w, h}} where the middle of it was
   */
  panel(c, k, part, across, up, sink) {
    const L = this.lattice, y0 = c.ys[k], y1 = c.ys[k + 1], thick = c.house.stuff.wall * 0.8;
    const col = part % across, row = Math.floor(part / across) % up;
    let made = null;
    const squares = [c];
    for (const s of SIDES) { const n = L.cols.get(L.keyOf(c.cx + s.dx, c.cz + s.dz)); if (n && n.into === c) squares.push(n); }
    this._reaching(c, [[y0, y1]], (T, rec, tri, t) => {
      const one = this._load(T, pristine(rec), tri);
      if (!one.upright || (!one.lab.levels && !c.house.free)) return;
      // All of it has to be of one front: a corner has two.
      if (made && Math.abs(made.nx * one.nx + made.nz * one.nz) < 0.95) return;
      const lab = this._loose(one);
      this._squares(one, (piece) => {
        let q = clip(piece, 0, 1, 0, -Math.max(y0, k === 0 ? this.world.tiles[t].min[1] : y0));
        if (q.n) q = clip(q, 0, -1, 0, y1);
        if (!q.n) return;
        const wide = Math.abs(one.nx) > Math.abs(one.nz) ? 2 : 0;
        const lo = wide === 0 ? L.xOf(c.cx) : L.zOf(c.cz);
        const a0 = lo + (CELL * col) / across, a1 = lo + (CELL * (col + 1)) / across;
        const b0 = y0 + ((y1 - y0) * row) / up, b1 = y0 + ((y1 - y0) * (row + 1)) / up;
        const X = wide === 0 ? 1 : 0, Z = wide === 0 ? 0 : 1;
        // Four sides, none of them quite straight.
        const tilt = (j) => (chance(c.key + part * 17, k * 8 + j, 41) - 0.5) * 0.5;
        const mu = (a0 + a1) / 2, mv = (b0 + b1) / 2;
        const lines = [
          [X, tilt(0), Z, -a0 - tilt(0) * mv], [-X, tilt(1), -Z, a1 - tilt(1) * mv],
          [X * tilt(2), 1, Z * tilt(2), -b0 - tilt(2) * mu], [X * tilt(3), -1, Z * tilt(3), b1 - tilt(3) * mu],
        ];
        for (const g of lines) if (q.n) q = clip(q, g[0], g[1], g[2], g[3]);
        if (q.n < 3) return;
        q = copy(q);
        if (!made) made = { nx: one.nx, nz: one.nz, x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, z0: Infinity, z1: -Infinity };
        for (let v = 0; v < q.n; v++) {
          const o = v * S;
          made.x0 = Math.min(made.x0, q.p[o]); made.x1 = Math.max(made.x1, q.p[o]);
          made.y0 = Math.min(made.y0, q.p[o + 1]); made.y1 = Math.max(made.y1, q.p[o + 1]);
          made.z0 = Math.min(made.z0, q.p[o + 2]); made.z1 = Math.max(made.z1, q.p[o + 2]);
        }
        sink.poly(q, lab);
        sink.poly(q, { mat: MAT.INSIDE, seed: this._look(c, k), levels: BREAK[c.house.kind], flags: PART.WALL | FACADE_FLAG.WRECK, height: 0 },
          true, -one.nx * thick, 0, -one.nz * thick);
        const broken = { ...this._broken(c, one), flags: PART.BREAK | FACADE_FLAG.WRECK };
        for (const g of lines) this._jamb(one, q, g[0], g[1], g[2], g[3], -g[0], -g[1], -g[2], thick, broken, sink);
      }, squares);
    });
    if (!made) return null;
    return {
      x: (made.x0 + made.x1) / 2, y: (made.y0 + made.y1) / 2, z: (made.z0 + made.z1) / 2,
      nx: made.nx, nz: made.nz, h: (made.y1 - made.y0) / 2,
      w: Math.hypot(made.x1 - made.x0, made.z1 - made.z0) / 2,
    };
  }
}

const EMPTY = new Set(), EMPTY_LIST = [];

/** A hole through a wall: what is left beside it, under it and over it. */
function punched(q, h, out) {
  const [x1, z1, x2, z2, base, top] = q;
  const r = h.r * 0.92, ex = x2 - x1, ez = z2 - z1, len = Math.hypot(ex, ez);
  if (len < 0.01 || h.y + r <= base || h.y - r >= top) { out.push(q); return; }
  const t = Math.max(0, Math.min(1, ((h.x - x1) * ex + (h.z - z1) * ez) / (len * len)));
  const d = Math.hypot(x1 + ex * t - h.x, z1 + ez * t - h.z);
  if (d >= r) { out.push(q); return; }
  const half = Math.sqrt(r * r - d * d);
  const a = Math.max(0, t - half / len), b = Math.min(1, t + half / len);
  if (b - a < 1e-3) { out.push(q); return; }
  const at = (k) => [x1 + ex * k, z1 + ez * k];
  const [ax, az] = at(a), [bx, bz] = at(b);
  if (a > 1e-3) out.push([x1, z1, ax, az, base, top]);
  const sill = Math.max(base, h.y - half), lintel = Math.min(top, h.y + half);
  if (sill > base + 0.05) out.push([ax, az, bx, bz, base, sill]);
  if (lintel < top - 0.05) out.push([ax, az, bx, bz, lintel, top]);
  if (b < 1 - 1e-3) out.push([bx, bz, x2, z2, base, top]);
}
