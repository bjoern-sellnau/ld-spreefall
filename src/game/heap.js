// What a house leaves where it stood.
//
// The city is ruled in squares two metres wide, four of them to a column of
// the lattice, and each knows how high the rubble on it lies. What comes down
// is tipped out over the squares under it and slides until it lies no steeper
// than rubble does, round what still stands and down into what has been dug.
// It is part of the ground from then on: you walk over it, a shell goes off
// on it and a vehicle climbs it.
//
// How much there is of it and how steep it lies: docs/PLAN.md, phase 157.

import { FACADE_FLAG, MAT } from '../shared/constants.js';
import { chance, PART } from './cut.js';

/** How far apart the places are at which the height is kept. */
export const GRID = 2;

/** Of a cubic metre of house, rooms and all, so much rubble. */
export const LEAVES = 0.33;

/** Metres up for a metre along: about thirty six degrees. */
const STEEP = 0.72;
/** Higher than this it does not pile up but spreads: so many metres, and up for a metre along. */
const HIGHEST = 9, FLAT = 0.1;

const AROUND = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.4142], [-1, 1, 1.4142], [1, -1, 1.4142], [-1, -1, 1.4142]];

export class Heaps {
  /** @param {object} world the streamed city, for how the ground lies */
  constructor(world) {
    this.world = world;
    this.per = Math.round(world.tileSize / GRID);
    this.wide = world.nx * this.per;
    this.deep = world.nz * this.per;
    this.tiles = new Map();     // tile -> {h: heights, kind: what it is made of}
    this.dirty = new Set();     // tiles whose mound has to be drawn again
    /** Whether rubble can come to lie at a place: not where a wall stands. */
    this.open = () => true;
    this.volume = 0;            // cubic metres that have been tipped out
    // Places that may be too steep: these now, and those they pass it on to.
    this.now = []; this.next = []; this.head = 0;
    this.queued = new Set();
  }

  clear() {
    this.tiles.clear(); this.dirty.clear(); this.queued.clear();
    this.now.length = this.next.length = this.head = this.volume = 0;
  }

  /** Whether any of it is still on its way down. */
  get sliding() { return this.queued.size > 0; }

  _tile(i, j) { return Math.floor(j / this.per) * this.world.nx + Math.floor(i / this.per); }
  _spot(i, j) { return (j % this.per) * this.per + (i % this.per); }
  xOf(i) { return this.world.minX + (i + 0.5) * GRID; }
  zOf(j) { return this.world.minZ + (j + 0.5) * GRID; }

  /** How high it lies at one of the places. */
  node(i, j) {
    if (i < 0 || j < 0 || i >= this.wide || j >= this.deep) return 0;
    const t = this.tiles.get(this._tile(i, j));
    return t ? t.h[this._spot(i, j)] : 0;
  }

  /** What it is mostly made of there. */
  kindOf(i, j) { const t = this.tiles.get(this._tile(i, j)); return t ? t.kind[this._spot(i, j)] : 0; }

  _set(i, j, h, kind = -1) {
    if (i < 0 || j < 0 || i >= this.wide || j >= this.deep) return;
    const index = this._tile(i, j), at = this._spot(i, j);
    let t = this.tiles.get(index);
    if (!t) {
      if (!(h > 0)) return;
      t = { h: new Float32Array(this.per * this.per), kind: new Uint8Array(this.per * this.per) };
      this.tiles.set(index, t);
    }
    t.h[at] = Math.max(0, h);
    if (kind >= 0) t.kind[at] = kind;
    this.dirty.add(index);
    // The mound of the tile before this one reaches over to its first row.
    const p = this.per;
    if (i % p === 0 && i > 0) this.dirty.add(this._tile(i - 1, j));
    if (j % p === 0 && j > 0) this.dirty.add(this._tile(i, j - 1));
    if (i % p === 0 && j % p === 0 && i > 0 && j > 0) this.dirty.add(this._tile(i - 1, j - 1));
  }

  /** How high it lies anywhere. */
  at(x, z) {
    if (!this.tiles.size) return 0;
    const w = this.world, p = this.per;
    const fx = (x - w.minX) / GRID - 0.5, fz = (z - w.minZ) / GRID - 0.5;
    const i = Math.floor(fx), j = Math.floor(fz), li = ((i % p) + p) % p, lj = ((j % p) + p) % p;
    let a, b, c, d;
    if (i >= 0 && j >= 0 && li < p - 1 && lj < p - 1) {
      const t = this.tiles.get(this._tile(i, j));
      if (!t) return 0;
      const o = lj * p + li, h = t.h;
      a = h[o]; b = h[o + 1]; c = h[o + p]; d = h[o + p + 1];
    } else {
      a = this.node(i, j); b = this.node(i + 1, j); c = this.node(i, j + 1); d = this.node(i + 1, j + 1);
    }
    if (!(a || b || c || d)) return 0;
    const u = fx - i, v = fz - j;
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
  }

  _earth(i, j) { return this.world.earthHeight(this.xOf(i), this.zOf(j)); }
  _free(i, j) { return i >= 0 && j >= 0 && i < this.wide && j < this.deep && this.open(this.xOf(i), this.zOf(j)); }

  /**
   * Tips so many cubic metres out over a place.
   *
   * @param {number} spread how far from there it comes down, in metres
   * @param {number} kind what it is mostly made of, BREAK in cut.js
   * @returns {number} how much found a place to lie
   */
  pour(x, z, volume, spread = 2.5, kind = 0) {
    if (!(volume > 0)) return 0;
    const w = this.world, ci = Math.floor((x - w.minX) / GRID), cj = Math.floor((z - w.minZ) / GRID);
    let list = [], total = 0;
    // Where it falls is taken up by what stands: then as near as there is room.
    for (let reach = spread; reach < spread + 10 && !list.length; reach += 3) {
      const r = Math.ceil(reach / GRID);
      for (let j = cj - r; j <= cj + r; j++) {
        for (let i = ci - r; i <= ci + r; i++) {
          const d = Math.hypot(this.xOf(i) - x, this.zOf(j) - z) / (reach + GRID * 0.6);
          if (d >= 1 || !this._free(i, j)) continue;
          const f = (1 - d * d) * (1 - d * d);
          list.push(i, j, f); total += f;
        }
      }
    }
    if (!list.length) return 0;
    const each = volume / (GRID * GRID * total);
    for (let k = 0; k < list.length; k += 3) {
      const i = list[k], j = list[k + 1];
      this._set(i, j, this.node(i, j) + each * list[k + 2], kind);
      this._loose(j * this.wide + i);
    }
    this.volume += volume;
    return volume;
  }

  /** Fills one column's worth of squares, without sliding, for a whole street of them. */
  fill(x, z, volume, kind = 0) {
    const w = this.world, i0 = Math.floor((x - w.minX) / GRID), j0 = Math.floor((z - w.minZ) / GRID);
    for (let j = j0 - 1; j <= j0; j++) for (let i = i0 - 1; i <= i0; i++) if (this._free(i, j)) this._set(i, j, this.node(i, j) + volume / (4 * GRID * GRID), kind);
    this.volume += volume;
  }

  /** Lets everything in a box slide until it lies. */
  settle(x0, z0, x1, z1) {
    const w = this.world;
    const i0 = Math.floor((x0 - w.minX) / GRID), i1 = Math.floor((x1 - w.minX) / GRID), j0 = Math.floor((z0 - w.minZ) / GRID), j1 = Math.floor((z1 - w.minZ) / GRID);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (this.node(i, j) > 0) this._loose(j * this.wide + i);
  }

  _loose(id) { if (!this.queued.has(id)) { this.queued.add(id); this.next.push(id); } }

  /**
   * What is steeper than rubble lies goes down to the side it is steepest on.
   * A big heap takes a while over that, as a big heap does.
   *
   * @param {number} most how many places to look at before the next frame
   */
  slide(most = 500) {
    while (most > 0 && this.queued.size) {
      if (this.head >= this.now.length) { [this.now, this.next] = [this.next, this.now]; this.next.length = 0; this.head = 0; }
      most--;
      const id = this.now[this.head++], i = id % this.wide, j = (id / this.wide) | 0;
      this.queued.delete(id);
      const h = this.node(i, j);
      if (h < 0.03) continue;
      const here = this._earth(i, j) + h, steep = (h > HIGHEST ? FLAT : STEEP) * GRID;
      let worst = 0.06, to = -1, by = 0;
      for (const [dx, dz, far] of AROUND) {
        const ni = i + dx, nj = j + dz;
        const drop = here - this._earth(ni, nj) - this.node(ni, nj) - steep * far;
        if (drop / far <= worst || !this._free(ni, nj)) continue;
        // Not between two walls that meet at a corner.
        if (far > 1 && !this._free(i + dx, j) && !this._free(i, j + dz)) continue;
        worst = drop / far; to = nj * this.wide + ni; by = Math.min(h, drop * 0.5);
      }
      if (to < 0) continue;
      const ni = to % this.wide, nj = (to / this.wide) | 0;
      this._set(i, j, h - by);
      this._set(ni, nj, this.node(ni, nj) + by, this.kindOf(i, j));
      this._loose(id); this._loose(to);
      // What leaned on it has lost some of its foot.
      for (const [dx, dz] of AROUND) if (this.node(i + dx, j + dz) > 0) this._loose((j + dz) * this.wide + i + dx);
    }
  }

  /** What a blast on top of it throws away: all of it in the middle, none at the rim. */
  scoop(x, z, radius, share = 1) {
    if (!this.tiles.size) return;
    const w = this.world, r = Math.ceil(radius / GRID) + 1, ci = Math.floor((x - w.minX) / GRID), cj = Math.floor((z - w.minZ) / GRID);
    for (let j = cj - r; j <= cj + r; j++) {
      for (let i = ci - r; i <= ci + r; i++) {
        const h = this.node(i, j);
        if (!h) continue;
        const d = Math.hypot(this.xOf(i) - x, this.zOf(j) - z) / radius;
        if (d < 1) this._set(i, j, h * (1 - share * (1 - d * d)));
        this._loose(j * this.wide + i);
      }
    }
  }

  /** Takes all of it out of a circle, for the memorial. @returns {boolean} whether there was any */
  sweep(x, z, radius) {
    let any = false;
    const w = this.world, r = Math.ceil(radius / GRID) + 1, ci = Math.floor((x - w.minX) / GRID), cj = Math.floor((z - w.minZ) / GRID);
    for (let j = cj - r; j <= cj + r; j++) {
      for (let i = ci - r; i <= ci + r; i++) {
        if (!this.node(i, j) || Math.hypot(this.xOf(i) - x, this.zOf(j) - z) > radius) continue;
        this._set(i, j, 0); any = true;
      }
    }
    return any;
  }

  // --- drawing it -----------------------------------------------------------

  /** How many of the squares of a tile have rubble on them. */
  covered(index) {
    const t = this.tiles.get(index);
    if (!t) return 0;
    let n = 0;
    for (const h of t.h) if (h > 0.05) n++;
    return n;
  }

  /**
   * The mound of one tile, and the larger lumps that lie about on it, a row
   * of squares at a time: a tile that is all rubble is too much for one frame.
   *
   * @param {Sink} sink where it goes, in the tile's own metres
   * @param {number} fine 2 a corner every metre, 1 every two
   * @param {number} lumps how many of them to a square, on the average
   */
  * mound(index, sink, fine = 2, lumps = 1) {
    const w = this.world, p = this.per, i0 = (index % w.nx) * p, j0 = Math.floor(index / w.nx) * p;
    const wide = p * fine + 1, ids = new Int32Array(wide * wide).fill(-1), step = GRID / fine;
    const lab = { mat: MAT.INSIDE, seed: 0, levels: 0, flags: PART.HEAP, height: 0 };
    const kindAt = (i, j) => { const t = this.tiles.get(this._tile(i, j)); return t ? t.kind[this._spot(i, j)] : 0; };
    // A corner of it. Lumpy, but by no more than a foot goes over.
    const corner = (a, b) => {
      const at = b * wide + a;
      if (ids[at] >= 0) return ids[at];
      const x = this.xOf(i0) + a * step, z = this.zOf(j0) + b * step;
      const h = this.at(x, z), e = 0.5;
      const top = (px, pz) => w.earthHeight(px, pz) + this.at(px, pz);
      const dx = top(x + e, z) - top(x - e, z), dz = top(x, z + e) - top(x, z - e), l = Math.hypot(dx, 1, dz);
      const rough = Math.min(1, h * 1.4) * (chance(i0 * fine + a, j0 * fine + b, 87) - 0.5) * 0.34;
      sink.need(1, 0);
      // Where it runs out it goes into the ground, not along it.
      const y = w.earthHeight(x, z) + (h < 0.03 ? -0.14 : h + rough);
      ids[at] = sink.corner(x, y, z, (-dx / l) * 127, 127 / l, (-dz / l) * 127, 112, ((x % 64) + 64) % 64, ((z % 64) + 64) % 64, lab);
      return ids[at];
    };
    for (let j = 0; j < p; j++) {
      if (j) yield;
      for (let i = 0; i < p; i++) {
        const gi = i0 + i, gj = j0 + j;
        const h = [this.node(gi, gj), this.node(gi + 1, gj), this.node(gi, gj + 1), this.node(gi + 1, gj + 1)];
        const most = Math.max(h[0], h[1], h[2], h[3]);
        if (most < 0.04) continue;
        lab.levels = kindAt(gi, gj);
        for (let b = 0; b < fine; b++) {
          for (let a = 0; a < fine; a++) {
            const u = i * fine + a, v = j * fine + b;
            const c0 = corner(u, v), c1 = corner(u + 1, v), c2 = corner(u, v + 1), c3 = corner(u + 1, v + 1);
            sink.need(0, 6);
            // The short way across, so a ridge is a ridge.
            const y = (c) => sink.view.getInt16(c * 20 + 2, true);
            if (Math.abs(y(c0) - y(c3)) < Math.abs(y(c1) - y(c2))) { sink.tri(c0, c3, c1); sink.tri(c0, c2, c3); } else { sink.tri(c0, c2, c1); sink.tri(c1, c2, c3); }
          }
        }
        const mean = (h[0] + h[1] + h[2] + h[3]) / 4, want = lumps * Math.min(1, mean / 0.7);
        for (let k = 0; k < 4; k++) {
          if (chance(gi * 4 + k, gj, 131) * 4 > want) continue;
          this._lump(sink, gi, gj, k, lab.levels);
        }
      }
    }
  }

  /** One of the larger pieces: a corner of a wall, a stretch of floor, a beam. */
  _lump(sink, gi, gj, k, kind) {
    const r = (n) => chance(gi * 4 + k, gj, n);
    const x = this.xOf(gi) + r(1) * GRID, z = this.zOf(gj) + r(2) * GRID;
    const h = this.at(x, z);
    if (h < 0.12) return;
    const y = this.world.earthHeight(x, z) + h, sort = r(3), W = FACADE_FLAG.WRECK;
    let sx, sy, sz, face = PART.BREAK, under = PART.BREAK;
    if (sort < 0.5) { sx = 0.18 + 0.5 * r(4); sy = 0.12 + 0.22 * r(5); sz = 0.18 + 0.4 * r(6); }
    else if (sort < 0.80) { sx = 0.4 + 0.85 * r(4); sy = 0.05 + 0.13 * r(5); sz = 0.35 + 0.7 * r(6); face = r(7) < 0.4 ? PART.WALL : r(7) < 0.6 ? PART.FLOOR : PART.BREAK; under = r(8) < 0.5 ? PART.CEILING : PART.BREAK; }
    else { sx = 0.9 + 1.7 * r(4); sy = 0.07 + 0.07 * r(5); sz = 0.07 + 0.08 * r(6); face = under = PART.FLOOR; }
    const lean = sort < 0.80 ? 1.0 : 0.6;
    block(sink, x, y - sy * 0.3, z, r(9) * 6.2832, (r(10) - 0.5) * lean, (r(11) - 0.5) * lean, sx, sy, sz, {
      mat: MAT.INSIDE, seed: (r(12) * 256) | 0, levels: kind, flags: 0, height: 0,
    }, face | W, under | W);
  }
}

/** A box, turned: half extents along itself, a face on top, another below, breaks round it. */
export function block(sink, x, y, z, yaw, pitch, roll, sx, sy, sz, lab, top, bottom) {
  const cy = Math.cos(yaw), siy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
  // Along, up and across, after a turn, a pitch and a roll.
  const ax = [cy * cr + siy * sp * sr, cp * sr, -siy * cr + cy * sp * sr];
  const ay = [-cy * sr + siy * sp * cr, cp * cr, siy * sr + cy * sp * cr];
  const az = [siy * cp, -sp, cy * cp];
  const p = (a, b, c) => [x + ax[0] * a + ay[0] * b + az[0] * c, y + ax[1] * a + ay[1] * b + az[1] * c, z + ax[2] * a + ay[2] * b + az[2] * c];
  const broken = { ...lab, flags: PART.BREAK | FACADE_FLAG.WRECK };
  sink.quad(p(-sx, sy, -sz), p(sx, sy, -sz), p(sx, sy, sz), p(-sx, sy, sz), ay[0], ay[1], ay[2], { ...lab, flags: top }, lab.seed % 7, 0, 110);
  sink.quad(p(-sx, -sy, -sz), p(sx, -sy, -sz), p(sx, -sy, sz), p(-sx, -sy, sz), -ay[0], -ay[1], -ay[2], { ...lab, flags: bottom }, lab.seed % 5, 0, 70);
  sink.quad(p(-sx, -sy, sz), p(sx, -sy, sz), p(sx, sy, sz), p(-sx, sy, sz), az[0], az[1], az[2], broken, lab.seed % 3, 0, 100);
  sink.quad(p(-sx, -sy, -sz), p(sx, -sy, -sz), p(sx, sy, -sz), p(-sx, sy, -sz), -az[0], -az[1], -az[2], broken, lab.seed % 11, 0, 100);
  sink.quad(p(sx, -sy, -sz), p(sx, -sy, sz), p(sx, sy, sz), p(sx, sy, -sz), ax[0], ax[1], ax[2], broken, 0, 0, 100);
  sink.quad(p(-sx, -sy, -sz), p(-sx, -sy, sz), p(-sx, sy, sz), p(-sx, sy, -sz), -ax[0], -ax[1], -ax[2], broken, 0, 0, 100);
}
