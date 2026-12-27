// Soft shapes, for things that have no edges: people, and what is not people.
//
// The Forge (src/render/forge.js) turns, bevels and lofts what comes out of a
// machine. A shoulder under a jacket is none of that. Here a shape is said by
// how far any point is from its surface, which makes two of them one by
// taking the smaller distance, and one of them melt into the other by rounding
// that off, and a belt by what is less than a centimetre off a jacket and
// between two heights. The surface is then wherever the distance is nought,
// and a net is laid on it: one corner in every cell of a grid the surface goes
// through, put where the crossings are on the average and then pulled onto the
// surface itself. A coarser grid of the same shape is the same shape with fewer
// corners, so a figure at two hundred metres costs nobody any work of its own.
//
// Nothing in here knows what a body is. src/render/bodies.js does.

import { Forge } from './forge.js';
import { BODY_CORNER, BODY_REACH } from './rigs.js';

const BALL = 0, EGG = 1, CONE = 2, SLAB = 3, RING = 4, COAT = 5, CHAIN = 6;
const ADD = 0, CUT = 1, KEEP = 2, FOLD = 3;

/** The smaller of the two, rounded off over `k` where they are alike. */
const melt = (a, b, k) => {
  if (k <= 0) return a < b ? a : b;
  const h = k - Math.abs(a - b);
  return (a < b ? a : b) - (h > 0 ? h * h / (4 * k) : 0);
};

const len = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
const norm = (v) => { const l = len(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** Turned by so many degrees about x, then y, then z: the rows of it. */
export function turn(rx = 0, ry = 0, rz = 0) {
  const D = Math.PI / 180;
  const a = Math.cos(rx * D), b = Math.sin(rx * D), c = Math.cos(ry * D), d = Math.sin(ry * D), e = Math.cos(rz * D), f = Math.sin(rz * D);
  // z after y after x, so its rows are what takes a point there back again.
  const m = [
    [e * c, e * d * b - f * a, e * d * a + f * b],
    [f * c, f * d * b + e * a, f * d * a - e * b],
    [-d, c * b, c * a],
  ];
  return [m[0][0], m[1][0], m[2][0], m[0][1], m[1][1], m[2][1], m[0][2], m[1][2], m[2][2]];
}

/** One shape. Every one has all the fields, so that they are all of one kind to whoever runs through them. */
class Form {
  constructor(kind, op, o) {
    this.kind = kind;
    this.op = op;
    this.k = o.k ?? 0;           // how far it melts into what is there already
    this.stuff = o.stuff ?? -1;  // what it is made of, or whatever the piece is
    this.bones = o.bones ?? null;
    this.upto = o.upto ?? 1;     // the coarsest net it is worth being in
    this.cx = 0; this.cy = 0; this.cz = 0; this.reach = 0;   // the ball all of it is in
    this.ox = 0; this.oy = 0; this.oz = 0;                   // where its own axes start
    this.m0 = 1; this.m1 = 0; this.m2 = 0;
    this.m3 = 0; this.m4 = 1; this.m5 = 0;
    this.m6 = 0; this.m7 = 0; this.m8 = 1;
    this.a = 0; this.b = 0; this.c = 0; this.d = 0; this.e = 0; this.f = 0;
    this.wide = 1; this.deep = 1; this.least = 1;
    this.narrow = 1;             // half as wide as it is where it is narrowest
    this.of = null;
    this.all = null;
  }

  frame(x, y, z, m) {
    this.ox = x; this.oy = y; this.oz = z;
    if (m) [this.m0, this.m1, this.m2, this.m3, this.m4, this.m5, this.m6, this.m7, this.m8] = m;
    return this;
  }

  within(x, y, z, reach) { this.cx = x; this.cy = y; this.cz = z; this.reach = reach; return this; }

  /** How far a point is from it: below nought inside, and never more than it is. */
  far(px, py, pz) {
    const x0 = px - this.ox, y0 = py - this.oy, z0 = pz - this.oz;
    if (this.kind === BALL) return Math.sqrt(x0 * x0 + y0 * y0 + z0 * z0) - this.a;
    if (this.kind === COAT) return this.of.far(px, py, pz) - this.a;
    if (this.kind === CHAIN) {
      let d = 1e3;
      for (let i = 0; i < this.all.length; i++) { const e = this.all[i].far(px, py, pz); if (e < d) d = e; }
      return d;
    }
    let x = this.m0 * x0 + this.m1 * y0 + this.m2 * z0;
    let y = this.m3 * x0 + this.m4 * y0 + this.m5 * z0;
    let z = this.m6 * x0 + this.m7 * y0 + this.m8 * z0;
    switch (this.kind) {
      case EGG: {
        const u = x / this.a, v = y / this.b, w = z / this.c;
        const k0 = Math.sqrt(u * u + v * v + w * w);
        if (k0 < 1e-6) return -this.least;
        const s = u / this.a, t = v / this.b, r = w / this.c;
        return k0 * (k0 - 1) / Math.sqrt(s * s + t * t + r * r);
      }
      case CONE: {
        // Two balls and all there is between them, squashed to an oval if asked.
        x /= this.wide; z /= this.deep;
        const q = Math.sqrt(x * x + z * z), h = this.c;
        const k = y * this.e - q * this.d;
        let r;
        if (k < 0) r = Math.sqrt(q * q + y * y) - this.a;
        else if (k > this.e * h) r = Math.sqrt(q * q + (y - h) * (y - h)) - this.b;
        else r = q * this.e + y * this.d - this.a;
        return r * this.least;
      }
      case SLAB: {
        if (this.e !== 0) {
          // Bent round something: along the bow instead of across it.
          const R = 1 / this.e, s = z + R, a = Math.sqrt(x * x + s * s);
          x = Math.atan2(x, R > 0 ? s : -s) * Math.abs(R);
          z = R > 0 ? a - R : -a - R;
        }
        if (this.f !== 0) x /= 1 + this.f * y / this.b;
        const r = this.d;
        const u = Math.abs(x) - this.a + r, v = Math.abs(y) - this.b + r, w = Math.abs(z) - this.c + r;
        const a = u > 0 ? u : 0, b = v > 0 ? v : 0, c = w > 0 ? w : 0;
        const most = u > v ? (u > w ? u : w) : (v > w ? v : w);
        return (Math.sqrt(a * a + b * b + c * c) + (most < 0 ? most : 0) - r) * this.least;
      }
      default: {   // RING
        x /= this.wide; z /= this.deep;
        const q = Math.sqrt(x * x + z * z) - this.a;
        return (Math.sqrt(q * q + y * y * this.c * this.c) - this.b) * this.least;
      }
    }
  }
}

/** A piece: shapes that are one surface, of one stuff unless a shape says otherwise. */
export class Piece {
  /**
   * @param {string} name
   * @param {object} o `stuff` what it is made of; `bones` who moves it: a list
   *   to choose from by nearness, or one name for something stiff; `fine` how
   *   much finer than the rest its net is, and `most` how wide its meshes are
   *   at most, or a sleeve falls through them; `upto` the coarsest net it is
   *   worth being in at all, and `from` how coarse one has to be for it, which
   *   is for what takes the place of something that is no longer there
   */
  constructor(name, o = {}) {
    this.name = name;
    this.stuff = o.stuff ?? 0;
    this.bones = o.bones ?? null;
    this.fine = o.fine ?? 1;
    this.most = o.most ?? 1;
    this.upto = o.upto ?? 1;
    this.from = o.from ?? 0;
    this.shy = o.shy ?? 0.010;   // how deep inside others something is not worth drawing
    this.bare = !!o.bare;        // drawn whatever covers it
    this.forms = [];
  }

  _put(kind, o) {
    const f = new Form(kind, o.cut ? CUT : o.keep ? KEEP : ADD, o);
    this.forms.push(f);
    return f;
  }

  /** How wide the meshes of its own net are, in a net that wide. */
  mesh(net) { return Math.min(net * this.fine, this.most); }

  /**
   * For a net that wide, and that fine a piece of it. What is cut into a thing
   * or laid on it and slips through the meshes is left out, or some of it is
   * caught and it looks chewed; and a wave has to be two and a half of them
   * long. `upto` on a shape says so by itself, as it does on a piece.
   */
  meant(net) {
    const cell = this.mesh(net);
    this.every = this.every || this.forms;
    this.forms = this.every.filter((f) => net <= f.upto
      && (f.op === CUT ? f.narrow > cell * 0.20 : f.op === FOLD ? 6.28318 / f.c > cell * 2.5 : f.op !== ADD || !f.k || f.stuff >= 0 || f.narrow > cell * 0.18));
    return this;
  }

  /** A ball. */
  ball(p, r, o = {}) {
    const f = this._put(BALL, o).frame(p[0], p[1], p[2]).within(p[0], p[1], p[2], r);
    f.a = f.narrow = r;
    return this;
  }

  /** An egg: three half widths, turned if `turn` says so. */
  egg(p, r, o = {}) {
    const f = this._put(EGG, o).frame(p[0], p[1], p[2], o.turn).within(p[0], p[1], p[2], Math.max(...r));
    [f.a, f.b, f.c] = r;
    f.least = f.narrow = Math.min(...r);
    return this;
  }

  /**
   * From one place to another, as thick as it is said at each end.
   * `wide` and `deep` make an oval of it: across `side` and square to that.
   */
  limb(p, q, rp, rq, o = {}) {
    const y = minus(q, p), h = len(...y) || 1e-6, along = norm(y);
    const x = norm(cross(along, o.front || [0, 0, 1])), z = cross(x, along);
    const f = this._put(CONE, o).frame(p[0], p[1], p[2], [...x, ...along, ...z]);
    f.a = rp; f.b = rq; f.c = h;
    f.d = Math.max(-0.98, Math.min(0.98, (rp - rq) / h));
    f.e = Math.sqrt(1 - f.d * f.d);
    f.wide = o.wide ?? 1; f.deep = o.deep ?? 1;
    f.least = Math.min(1, f.wide, f.deep);
    f.narrow = Math.min(rp, rq) * f.least;
    const most = Math.max(1, f.wide, f.deep);
    return f.within((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2, h / 2 + Math.max(rp, rq) * most) && this;
  }

  /**
   * Several limbs, one after the other: `[[x, y, z, r], ...]`. They are one
   * shape to the rest of the piece. Melted into each other one by one there
   * would be a ring wherever two of them meet.
   */
  chain(path, o = {}) {
    const f = this._put(CHAIN, o), links = new Piece('');
    for (let i = 1; i < path.length; i++) links.limb(path[i - 1], path[i], path[i - 1][3], path[i][3], { wide: o.wide, deep: o.deep, front: o.front });
    f.all = links.forms;
    f.narrow = Math.max(...f.all.map((g) => g.narrow));
    const { lo, hi } = links.bounds(), c = [0, 1, 2].map((i) => (lo[i] + hi[i]) / 2);
    return f.within(...c, Math.max(...f.all.map((g) => len(g.cx - c[0], g.cy - c[1], g.cz - c[2]) + g.reach))) && this;
  }

  /**
   * A box with round edges: half sizes, `round` for the edges, `bow` to bend
   * it round something that is `bow` metres behind it, `taper` to make it
   * wider towards the top.
   */
  slab(p, half, o = {}) {
    const f = this._put(SLAB, o).frame(p[0], p[1], p[2], o.turn);
    [f.a, f.b, f.c] = half;
    f.d = Math.min(o.round ?? 0.004, ...half);
    f.narrow = Math.min(...half);
    f.e = o.bow ? 1 / o.bow : 0;
    f.f = o.taper ?? 0;
    f.least = f.f ? 1 / (1 + Math.abs(f.f)) : 1;
    return f.within(p[0], p[1], p[2], len(f.a * (1 + Math.abs(f.f)), f.b, f.c)) && this;
  }

  /** A ring lying flat, unless it is turned: how far round, how thick, and how much of that upwards. */
  ring(p, r, thick, o = {}) {
    const f = this._put(RING, o).frame(p[0], p[1], p[2], o.turn);
    f.a = r; f.b = thick; f.c = 1 / (o.tall ?? 1);
    f.wide = o.wide ?? 1; f.deep = o.deep ?? 1;
    f.least = Math.min(1, f.wide, f.deep, o.tall ?? 1);
    f.narrow = thick * f.least;
    return f.within(p[0], p[1], p[2], (r + thick) * Math.max(1, f.wide, f.deep) + thick * (o.tall ?? 1)) && this;
  }

  /** What lies on another piece, so thick. Keep some of it to have a belt. */
  coat(of, thick, o = {}) {
    const f = this._put(COAT, o);
    f.of = of; f.a = thick;
    const b = of.bounds();
    const c = [0, 1, 2].map((i) => (b.lo[i] + b.hi[i]) / 2);
    return f.within(...c, len(...[0, 1, 2].map((i) => (b.hi[i] - b.lo[i]) / 2)) + thick) && this;
  }

  /**
   * Folds, the way cloth has them where a limb bends or a leg is too long for
   * the man in it: waves along a direction, dying away from a place.
   * @param {number[]} p @param {number} r how far from it there are any
   * @param {number} deep in metres, from the crest to the middle
   * @param {number} wave from one crest to the next
   * @param {number[]} along square to the folds
   */
  folds(p, r, deep, wave, along, o = {}) {
    const f = new Form(BALL, FOLD, o).frame(p[0], p[1], p[2]).within(p[0], p[1], p[2], r);
    [f.d, f.e, f.f] = norm(along);
    f.a = r; f.b = deep; f.c = 6.28318 / wave; f.m0 = o.start ?? 0;
    // They do not run straight round him: they lean, and more on one side.
    f.m1 = o.lean ?? 0.6;
    this.forms.push(f);
    this.waves = true;
    return this;
  }

  /** How far a point is from the surface. */
  far(x, y, z) {
    const forms = this.forms;
    let d = 1e3;
    for (let i = 0; i < forms.length; i++) {
      const f = forms[i];
      const dx = x - f.cx, dy = y - f.cy, dz = z - f.cz;
      // No part of it is nearer than this, and most of them can be left at that.
      const least = Math.sqrt(dx * dx + dy * dy + dz * dz) - f.reach;
      if (f.op === FOLD) {
        // Only near the surface, or it would move what is nowhere near it.
        if (least > 0 || d > 0.06 || d < -0.06) continue;
        const k = 1 + least / f.a, fade = 1 - k * k, s = dx * f.d + dy * f.e + dz * f.f;
        const across = Math.atan2(dx, dz);
        d -= f.b * fade * fade * (1 - Math.abs(d) / 0.06) * Math.sin(s * f.c + f.m0 + f.m1 * Math.sin(across * 2 + f.m0) + 0.5 * f.m1 * across);
      } else if (f.op === ADD) {
        if (least > d + f.k) continue;
        d = d > 900 ? f.far(x, y, z) : melt(d, f.far(x, y, z), f.k);
      } else if (f.op === CUT) {
        if (least > f.k - d) continue;
        d = -melt(-d, f.far(x, y, z), f.k);
      } else {
        const e = f.far(x, y, z);
        d = -melt(-d, -e, f.k);
      }
    }
    return d;
  }

  /** The shape that is nearest of those the surface is made of. */
  nearest(x, y, z) {
    let best = null, least = Infinity;
    for (const f of this.forms) {
      if (f.op !== ADD) continue;
      const e = f.kind === COAT ? 0.5 : f.far(x, y, z);
      if (e < least) { least = e; best = f; }
    }
    return best;
  }

  /** The box all of it is in. */
  bounds() {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const f of this.forms) {
      if (f.op !== ADD) continue;
      const b = f.kind === COAT ? f.of.bounds() : null;
      const c = [f.cx, f.cy, f.cz];
      for (let i = 0; i < 3; i++) {
        lo[i] = Math.min(lo[i], b ? b.lo[i] - f.a : c[i] - f.reach);
        hi[i] = Math.max(hi[i], b ? b.hi[i] + f.a : c[i] + f.reach);
      }
    }
    // What is only kept of it is all there is.
    for (const f of this.forms) {
      if (f.op !== KEEP || f.kind === COAT) continue;
      const c = [f.cx, f.cy, f.cz];
      for (let i = 0; i < 3; i++) { lo[i] = Math.max(lo[i], c[i] - f.reach); hi[i] = Math.min(hi[i], c[i] + f.reach); }
    }
    return { lo, hi };
  }

  /**
   * Lays a net over it.
   * @param {number} cell how wide a mesh of the net is
   * @returns {{v: number[], n: number[], i: number[]}} corners, which way the
   *   surface looks at each, and three corners a triangle, seen from outside
   *   against the clock
   */
  net(cell) {
    const { lo, hi } = this.bounds();
    const v = [], n = [], tri = [];
    const pad = cell * 1.5;
    const nx = Math.ceil((hi[0] - lo[0] + pad * 2) / cell) + 1;
    const ny = Math.ceil((hi[1] - lo[1] + pad * 2) / cell) + 1;
    const nz = Math.ceil((hi[2] - lo[2] + pad * 2) / cell) + 1;
    if (!(nx > 1 && ny > 1 && nz > 1)) return { v, n, i: tri };
    const x0 = lo[0] - pad, y0 = lo[1] - pad, z0 = lo[2] - pad;
    const sx = 1, sy = nx, sz = nx * ny;
    const field = new Float32Array(sz * nz).fill(1);

    // A block at a time: most of them are nowhere near the surface, and one
    // look at the middle of a block says so.
    const B = 5, half = (B - 1) * cell * 0.5, far = half * 1.7321 + cell * 1.7321;
    const live = [];
    for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
      const d = this.far(x0 + i * cell + half, y0 + j * cell + half, z0 + k * cell + half);
      const near = Math.abs(d) <= far * 1.6;
      if (near) live.push(i, j, k);
      const ie = Math.min(nx, i + B), je = Math.min(ny, j + B), ke = Math.min(nz, k + B);
      for (let c = k; c < ke; c++) for (let b = j; b < je; b++) {
        let o = c * sz + b * sy + i;
        const y = y0 + b * cell, z = z0 + c * cell;
        for (let a = i; a < ie; a++, o++) field[o] = near ? this.far(x0 + a * cell, y, z) : d;
      }
    }

    const at = new Int32Array(sz * nz).fill(-1);
    const eps = Math.min(0.002, cell * 0.2);
    for (let b = 0; b < live.length; b += 3) {
      // One further than the block, because a cell reaches into the next.
      const i0 = Math.max(0, live[b] - 1), j0 = Math.max(0, live[b + 1] - 1), k0 = Math.max(0, live[b + 2] - 1);
      const i1 = Math.min(nx - 1, live[b] + B), j1 = Math.min(ny - 1, live[b + 1] + B), k1 = Math.min(nz - 1, live[b + 2] + B);
      for (let k = k0; k < k1; k++) for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
        const o = k * sz + j * sy + i;
        if (at[o] >= 0) continue;
        const f0 = field[o], f1 = field[o + sx], f2 = field[o + sy], f3 = field[o + sx + sy];
        const f4 = field[o + sz], f5 = field[o + sx + sz], f6 = field[o + sy + sz], f7 = field[o + sx + sy + sz];
        const inside = (f0 < 0) + (f1 < 0) + (f2 < 0) + (f3 < 0) + (f4 < 0) + (f5 < 0) + (f6 < 0) + (f7 < 0);
        if (inside === 0 || inside === 8) continue;
        let x = 0, y = 0, z = 0, c = 0;
        const edge = (a, d, ax, ay, az, dx, dy, dz) => {
          if ((a < 0) === (d < 0)) return;
          const t = a / (a - d);
          x += ax + dx * t; y += ay + dy * t; z += az + dz * t; c++;
        };
        edge(f0, f1, 0, 0, 0, 1, 0, 0); edge(f2, f3, 0, 1, 0, 1, 0, 0); edge(f4, f5, 0, 0, 1, 1, 0, 0); edge(f6, f7, 0, 1, 1, 1, 0, 0);
        edge(f0, f2, 0, 0, 0, 0, 1, 0); edge(f1, f3, 1, 0, 0, 0, 1, 0); edge(f4, f6, 0, 0, 1, 0, 1, 0); edge(f5, f7, 1, 0, 1, 0, 1, 0);
        edge(f0, f4, 0, 0, 0, 0, 0, 1); edge(f1, f5, 1, 0, 0, 0, 0, 1); edge(f2, f6, 0, 1, 0, 0, 0, 1); edge(f3, f7, 1, 1, 0, 0, 0, 1);
        let px = x0 + (i + x / c) * cell, py = y0 + (j + y / c) * cell, pz = z0 + (k + z / c) * cell;
        // Onto the surface: twice, and never further than out of its own cell.
        let gx = 0, gy = 1, gz = 0;
        for (let s = 0; s < 3; s++) {
          const a = this.far(px + eps, py - eps, pz - eps), d = this.far(px - eps, py - eps, pz + eps);
          const e = this.far(px - eps, py + eps, pz - eps), g = this.far(px + eps, py + eps, pz + eps);
          gx = a - d - e + g; gy = -a - d + e + g; gz = -a + d - e + g;
          const l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1e-9;
          gx /= l; gy /= l; gz /= l;
          if (s === 2) break;
          const slope = Math.max(0.35, l / (4 * eps));
          const step = Math.max(-cell * 0.5, Math.min(cell * 0.5, (a + d + e + g) / 4 / slope));
          px -= gx * step; py -= gy * step; pz -= gz * step;
        }
        at[o] = v.length / 3;
        v.push(px, py, pz);
        n.push(gx, gy, gz);
      }
    }

    // Four cells share an edge of the grid; where the surface goes through the
    // edge, their four corners are a face of it.
    const face = (a, b, c, d, flip) => {
      if (a < 0 || b < 0 || c < 0 || d < 0) return;
      const gap = (p, q) => (v[p * 3] - v[q * 3]) ** 2 + (v[p * 3 + 1] - v[q * 3 + 1]) ** 2 + (v[p * 3 + 2] - v[q * 3 + 2]) ** 2;
      if (flip) { const t = b; b = d; d = t; }
      // Along the shorter diagonal.
      if (gap(a, c) <= gap(b, d)) tri.push(a, b, c, a, c, d); else tri.push(b, c, d, b, d, a);
    };
    for (let b = 0; b < live.length; b += 3) {
      const i1 = Math.min(nx - 1, live[b] + B), j1 = Math.min(ny - 1, live[b + 1] + B), k1 = Math.min(nz - 1, live[b + 2] + B);
      for (let k = Math.max(1, live[b + 2]); k < k1; k++) for (let j = Math.max(1, live[b + 1]); j < j1; j++) for (let i = Math.max(1, live[b]); i < i1; i++) {
        const o = k * sz + j * sy + i, f0 = field[o] < 0;
        if (f0 !== field[o + sx] < 0) face(at[o - sy - sz], at[o - sz], at[o], at[o - sy], !f0);
        if (f0 !== field[o + sy] < 0) face(at[o - sx - sz], at[o - sx], at[o], at[o - sz], !f0);
        if (f0 !== field[o + sz] < 0) face(at[o - sx - sy], at[o - sy], at[o], at[o - sx], !f0);
      }
    }
    return { v, n, i: tri };
  }
}


/**
 * Somebody: pieces, what of him is stiff, and the bones that move all of it.
 */
export class Clay {
  /** @param {object} rig where every joint is while he is being made, and which bones there are: src/render/bodies.js */
  constructor(rig) {
    this.rig = rig;
    this.pieces = [];
    this.hard = [];
    this.here = this.pieces;   // those there are at the fineness it is packed at
  }

  /** A soft piece. */
  piece(name, o, make) {
    const p = new Piece(name, o);
    make(p);
    this.pieces.push(p);
    return p;
  }

  /**
   * Something out of the workshop, on one bone.
   * @param {(f: Forge) => void} make
   * @param {object} o `bone`, `upto` and `from` as for a piece, `cell` how fine it is
   *   shaded, `seen` if nothing of him is in the way of the sky to it
   */
  stiff(name, o, make) {
    this.hard.push({ name, bone: o.bone, upto: o.upto ?? 1, from: o.from ?? 0, cell: o.cell, bevel: o.bevel, seen: !!o.seen, make });
  }

  /** It is made for whoever is as far off as that net is meant for: with fewer corners, and none on its edges. */
  _forged(h, cell) {
    const f = new Forge(), near = cell < 0.03;
    if (h.cell) f.cell = h.cell;
    if (h.bevel !== undefined) f.bevel = h.bevel;
    if (!near) { f.grain = cell < 0.05 ? 0.62 : 0.40; f.cell = 1; f.bevel = 0; }
    h.make(f);
    return f;
  }

  /** How far a point is from any of it. */
  far(x, y, z, but = null) {
    let d = 1e3;
    for (const p of this.here) if (p !== but) { const e = p.far(x, y, z); if (e < d) d = e; }
    return d;
  }

  /** Who moves a corner: up to four bones, and how much each has to say, in 255ths. */
  held(piece, x, y, z) {
    const f = piece.nearest(x, y, z), who = (f && f.bones) || piece.bones;
    if (typeof who === 'string') return [this.rig.index[who], 0, 0, 0, 255, 0, 0, 0];
    const near = [];
    let least = Infinity;
    for (const name of who) {
      const b = this.rig.bones[this.rig.index[name]];
      const e = this.rig.gap(b, x, y, z);
      if (e < least) least = e;
      near.push([this.rig.index[name], e, b.soft]);
    }
    for (const q of near) q[1] = Math.exp(-(q[1] - least) / q[2]);
    near.sort((a, b) => b[1] - a[1]);
    const four = near.slice(0, 4).filter((q) => q[1] > 0.02);
    const all = four.reduce((s, q) => s + q[1], 0);
    const out = [0, 0, 0, 0, 0, 0, 0, 0];
    let left = 255;
    four.forEach((q, i) => {
      out[i] = q[0];
      const w = i === four.length - 1 ? left : Math.min(left, Math.round(255 * q[1] / all));
      out[4 + i] = w; left -= w;
    });
    return out;
  }

  /**
   * All of him, ready for the graphics card.
   * @param {number} cell how wide a mesh of the net is
   */
  packed(cell) {
    const v = [], n = [], stuff = [], shade = [], bones = [], index = [];
    // What is too small for a net like this hides nothing either.
    this.here = this.pieces.filter((p) => cell <= p.upto && cell > p.from);
    for (const p of this.pieces) p.meant(cell);
    for (const p of this.here) {
      const net = p.net(p.mesh(cell)), count = net.v.length / 3;
      const lost = new Uint8Array(count);
      for (let k = 0; k < count; k++) {
        const x = net.v[k * 3], y = net.v[k * 3 + 1], z = net.v[k * 3 + 2];
        // What is well inside something else is never seen.
        if (!p.bare && this.far(x, y, z, p) < -p.shy) lost[k] = 1;
      }
      const keep = new Int32Array(count).fill(-1);
      for (let t = 0; t < net.i.length; t += 3) {
        const a = net.i[t], b = net.i[t + 1], c = net.i[t + 2];
        if (lost[a] && lost[b] && lost[c]) continue;
        for (const k of [a, b, c]) {
          if (keep[k] < 0) {
            keep[k] = v.length / 3;
            const x = net.v[k * 3], y = net.v[k * 3 + 1], z = net.v[k * 3 + 2];
            const nx = net.n[k * 3], ny = net.n[k * 3 + 1], nz = net.n[k * 3 + 2];
            v.push(x, y, z);
            n.push(nx, ny, nz);
            const f = p.nearest(x, y, z);
            stuff.push(f && f.stuff >= 0 ? f.stuff : p.stuff);
            shade.push(this.open(x, y, z, nx, ny, nz));
            bones.push(...this.held(p, x, y, z));
          }
          index.push(keep[k]);
        }
      }
    }
    for (const h of this.hard) {
      if (cell > h.upto || cell <= h.from) continue;
      const f = this._forged(h, cell), base = v.length / 3, bone = this.rig.index[h.bone];
      for (let o = 0; o < f.v.length; o += 8) {
        const [x, y, z, nx, ny, nz, part] = f.v.slice(o, o + 7);
        v.push(x, y, z);
        n.push(nx, ny, nz);
        stuff.push(part % 100);
        // What he has in his hands is not where he is while he is being made.
        shade.push(h.seen ? 1 : this.open(x, y, z, nx, ny, nz));
        bones.push(bone, 0, 0, 0, 255, 0, 0, 0);
      }
      for (const k of f.i) index.push(base + k);
    }

    const count = v.length / 3, corners = new ArrayBuffer(count * BODY_CORNER);
    const s = new Int16Array(corners), u = new Uint32Array(corners), b = new Uint8Array(corners);
    const ten = (q) => Math.round(Math.max(-1, Math.min(1, q)) * 511) & 1023;
    for (let k = 0; k < count; k++) {
      const o = k * BODY_CORNER;
      for (let a = 0; a < 3; a++) s[o / 2 + a] = Math.round(Math.max(-1, Math.min(1, v[k * 3 + a] / BODY_REACH)) * 32767);
      b[o + 6] = stuff[k];
      b[o + 7] = Math.round(255 * Math.max(0, Math.min(1, shade[k])));
      u[o / 4 + 2] = (ten(n[k * 3]) | (ten(n[k * 3 + 1]) << 10) | (ten(n[k * 3 + 2]) << 20)) >>> 0;
      for (let a = 0; a < 4; a++) { b[o + 12 + a] = bones[k * 8 + a]; b[o + 16 + a] = bones[k * 8 + 4 + a]; }
    }
    const order = count > 65535 ? new Uint32Array(index) : new Uint16Array(index);
    return { corners, order, count: index.length, points: count };
  }

  /** How much of the sky a place on him sees, for all of him that is in the way: nought to one. */
  open(x, y, z, nx, ny, nz) {
    let shut = 0, share = 1;
    for (const h of [0.012, 0.035, 0.080, 0.170]) {
      const d = this.far(x + nx * h, y + ny * h, z + nz * h);
      const gone = (h - d) / h;
      shut += share * Math.max(0, Math.min(1, gone)) * 0.42;
      share *= 0.72;
    }
    return Math.max(0.12, 1 - shut);
  }
}
