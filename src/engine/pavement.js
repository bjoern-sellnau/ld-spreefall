// The street as one sees it. The game goes by a field of heights with a point
// every three metres, and what is drawn there lies a little over that or under
// it: a pavement twelve centimetres over, a square five, and nine under it
// whatever fills the gaps between them. An eye at a metre seventy does not
// care. A foot does: people stood in the pavement up to the ankle, or on air.
//
// What lies where is read off the triangles that are drawn, a hundred metres
// at a time, once somebody has set foot there and a little in every picture.

import { VERTEX_STRIDE, POS_SCALE, FACADE_FLAG } from '../shared/constants.js';

/** Metres of a cell in which one looks for the triangle one stands on. */
const CELL = 4;
/** What is further than this from the ground of the game is a bridge, or the river. */
const NEAR = 0.45;
/** How many tiles over the edge of its own the longest piece of a street gets. */
const AROUND = 3;
/** How many hundred metres are kept: nobody is in more than a few of them. */
const KEPT = 48;

export class Pavement {
  /** @param {object} world the city: src/engine/world.js */
  constructor(world) {
    this.world = world;
    this.streets = new WeakMap();   // of a tile whatever is street in it, nine numbers a triangle
    this.areas = new Map();         // of a hundred metres of the city which of those lie where
    this.wanted = [];               // and those of them that are not put together yet
    // What lies there gets over the edges of its tile, and of its district too.
    const forget = () => { this.areas.clear(); this.wanted.length = 0; };
    world.onDistrict = forget;
    world.onDrop = forget;
  }

  /**
   * How far the street that is drawn at a point is over the ground of the
   * game there, in metres: nought as long as nobody has looked.
   */
  over(x, z) {
    const w = this.world, t = w.tileIndex(x, z);
    if (t < 0 || !w.tiles[t]) return 0;
    const area = this.areas.get(t) || this._want(t);
    if (area.left.length) return 0;
    const list = area.cells[Math.floor((x - area.x) / CELL) + Math.floor((z - area.z) / CELL) * area.n];
    if (!list) return 0;
    const field = w.builtHeight(x, z);
    let best = -NEAR;
    for (let i = 0; i < list.length; i += 2) {
      const p = list[i], o = list[i + 1], ax = p[o], ay = p[o + 1], az = p[o + 2], ux = p[o + 3] - ax, uz = p[o + 5] - az, vx = p[o + 6] - ax, vz = p[o + 8] - az;
      const d = ux * vz - uz * vx, qx = x - ax, qz = z - az, a = (qx * vz - qz * vx) / d, b = (ux * qz - uz * qx) / d;
      // A hair over the edge as well, or one falls through between two of them.
      if (!(a > -1e-3 && b > -1e-3 && a + b < 1.001)) continue;
      const h = ay + a * (p[o + 4] - ay) + b * (p[o + 7] - ay) - field;
      if (h > best && h < NEAR) best = h;
    }
    if (best <= -NEAR) return 0;
    // Rubble is drawn where the game has it, whatever it lies on.
    const heap = w.heaps ? w.heaps.at(x, z) : 0;
    return heap > 0 ? best * Math.max(0, 1 - heap / 0.12) : best;
  }

  /** Puts together what has been asked about, for so many milliseconds. */
  work(ms = 1) {
    const until = performance.now() + ms;
    while (this.wanted.length) {
      const area = this.wanted[0];
      this._put(area, area.left.pop());
      if (!area.left.length) this.wanted.shift();
      if (performance.now() >= until) return;
    }
  }

  _want(t) {
    const w = this.world, size = w.tileSize, [x, z] = w.tileOrigin(t), n = Math.ceil(size / CELL), left = [];
    const tx = t % w.nx, tz = (t / w.nx) | 0;
    for (let j = Math.max(0, tz - AROUND); j <= Math.min(w.nz - 1, tz + AROUND); j++) {
      for (let i = Math.max(0, tx - AROUND); i <= Math.min(w.nx - 1, tx + AROUND); i++) {
        const k = j * w.nx + i, rec = w.tiles[k];
        if (!rec) continue;
        const [ox, oz] = w.tileOrigin(k);
        if (ox + rec.max[0] >= x && ox + rec.min[0] <= x + size && oz + rec.max[2] >= z && oz + rec.min[2] <= z + size) left.push(k);
      }
    }
    const area = { x, z, n, cells: new Array(n * n).fill(null), left };
    if (this.areas.size >= KEPT) this.areas.delete(this.areas.keys().next().value);
    this.areas.set(t, area);
    this.wanted.push(area);
    return area;
  }

  /** What there is of one tile into the cells of an area. */
  _put({ x, z, n, cells }, t) {
    const p = this._street(t), at = (c, q) => Math.floor((q - c) / CELL);
    for (let o = 0; o < p.length; o += 9) {
      const x0 = Math.max(0, at(x, Math.min(p[o], p[o + 3], p[o + 6]))), x1 = Math.min(n - 1, at(x, Math.max(p[o], p[o + 3], p[o + 6])));
      if (x0 > x1) continue;
      const z0 = Math.max(0, at(z, Math.min(p[o + 2], p[o + 5], p[o + 8]))), z1 = Math.min(n - 1, at(z, Math.max(p[o + 2], p[o + 5], p[o + 8])));
      for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) (cells[j * n + i] || (cells[j * n + i] = [])).push(p, o);
    }
  }

  /**
   * What of a tile is street, out of the bytes it came in. A hole that has been
   * dug there since is a hole in both, and not in the difference of the two.
   */
  _street(t) {
    const rec = this.world.tiles[t];
    if (!rec) return [];
    let list = this.streets.get(rec);
    if (list) return list;
    const v = rec.view, [ox, oz] = this.world.tileOrigin(t), out = [];
    const corner = rec.i32 ? (i) => rec.vOff + v.getUint32(rec.iOff + i * 4, true) * VERTEX_STRIDE : (i) => rec.vOff + v.getUint16(rec.iOff + i * 2, true) * VERTEX_STRIDE;
    const lay = (o) => out.push(v.getInt16(o, true) / POS_SCALE + ox, v.getInt16(o + 2, true) / POS_SCALE, v.getInt16(o + 4, true) / POS_SCALE + oz);
    for (let i = 0; i + 2 < rec.iCount; i += 3) {
      const a = corner(i);
      if (v.getUint8(a + 17) & FACADE_FLAG.GROUND) { lay(a); lay(corner(i + 1)); lay(corner(i + 2)); }
    }
    this.streets.set(rec, list = new Float32Array(out));
    return list;
  }
}
