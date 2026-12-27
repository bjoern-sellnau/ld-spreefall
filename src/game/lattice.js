// What holds a building up.
//
// A collapse used to be a circle on the ground: whatever stood in it came
// down, more of it towards the middle, column by column by the throw of a
// hash. So a block with its ground floor shot away stood on nothing, and a
// shell into a roof brought down columns whose feet were whole.
//
// Here every building is a lattice. The world is ruled in columns four metres
// square and each column has the storeys of the house that stands in it, so a
// cell is about one room. A cell stands if there is a way for its weight to
// get to the ground: straight down through the cells under it, or across to
// one side for as far as what the house is made of can carry. Take a cell out
// and whatever has lost its way down comes with it, and nothing else does.
//
// The builder sends no such thing as a house: a tile is triangles, and the
// collision is lines. So the lattice is read back out of the triangles the
// first time something goes off near them. Walls say where the outside is and
// carry the height and the storeys of the house in every corner, roofs say
// what is under cover, and what stands on the street by itself, a lamp, a
// bench, a stele, is a thing of its own and not part of any lattice.
//
// Nothing in here knows about the picture or about time. It answers three
// questions: which cells there are, which of them still stand once some have
// gone, and which are carrying more than they were built for.
//
// The rules and where they come from are in docs/PLAN.md, phase 157.

import {
  VERTEX_STRIDE, POS_SCALE, UV_SCALE, HEIGHT_SCALE, MAT, FACADE_FLAG,
} from '../shared/constants.js';

/** How wide a column is. The builder keeps cornices inside these lines too. */
export const CELL = 4;

/** What is known about a cell, a bit each. */
export const SOLID = 1;      // there is something here, or was when it was built
export const GONE = 2;       // and it has been knocked out
export const LOOSE = 4;      // hangs on its neighbours by no rule there is
export const SKIN = 8;       // the outside of the house runs through it
export const ALONE = 16;     // held by nothing at all, and never was: it stays

/** Storeys a column may have. A tower gets taller ones instead of more. */
const MOST = 48;

/**
 * What a house is made of, and what that lets it do.
 *
 * skin, inner: what it takes to break a cell with the outside wall in it, and
 * one without, in the measure of a blast's damage (a rocket is 150).
 * span: how many cells in a row may hang between two that stand.
 * reach: how many may stick out from one that stands with nothing beyond.
 * bears: how many times its own share of the weight a cell carries before it
 * gives, which is what lets one hole run on into the next.
 * slab: how thick a floor is, wall: how thick an outside wall is.
 */
export const STUFF = {
  brick: { skin: 130, inner: 75, span: 2, reach: 0, bears: 2.3, slab: 0.32, wall: 0.40 },
  stone: { skin: 230, inner: 130, span: 2, reach: 0, bears: 2.8, slab: 0.40, wall: 0.60 },
  concrete: { skin: 180, inner: 115, span: 4, reach: 1, bears: 2.8, slab: 0.26, wall: 0.24 },
  glass: { skin: 105, inner: 100, span: 4, reach: 2, bears: 2.5, slab: 0.30, wall: 0.18 },
};

/** The storeys of a house: how high the first is and how high the others. */
export function storeysOf(height, levels, landmark, onStreet) {
  const total = Math.max(3, height), n = Math.max(1, levels);
  // The same numbers the windows are drawn by, src/shaders/rooms.js, so that
  // a house breaks between two rows of them and not through one.
  const house = !landmark && onStreet && total > 5;
  const foot = house ? Math.min(3.9, total * 0.6) : 0;
  let each = house && n > 1.5 ? (total - foot) / (n - 1) : total / n;
  each = Math.min(landmark ? 9 : house && n > 1.5 ? 4.6 : 5.0, Math.max(landmark ? 4.5 : house && n > 1.5 ? 2.6 : 2.7, each));
  return { foot: foot || each, each };
}

/** The shader's hash12, near enough to tell the same houses apart. */
function hash12(x, y) {
  const fr = (v) => v - Math.floor(v);
  let a = fr(x * 0.1031), b = fr(y * 0.1031), c = a;
  const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
  a += d; b += d; c += d;
  return fr((a + b) * c);
}

/** What a house is made of, from what its walls are drawn as. */
export function stuffOf(mat, seed, height, levels, landmark) {
  if (mat === MAT.GLASS || mat === MAT.METAL) return 'glass';
  if (mat === MAT.CONCRETE) return 'concrete';
  if (landmark || mat === MAT.SANDSTONE || mat === MAT.STELE) return 'stone';
  if (mat === MAT.BRICK) return height > 30 ? 'concrete' : 'brick';
  // Plaster can be over anything. Over twenty two metres a house in Berlin is
  // a high rise and has a frame; under it, the picture has already decided
  // which ones are from before the war (rooms.js), and those are of brick.
  if (height > 24 || levels > 8) return 'concrete';
  return hash12(seed + 0.5, height * 3.1 + levels) < 0.64 ? 'brick' : 'concrete';
}

/** The bytes a tile came with, whatever has been cut out of it since. */
export function pristine(rec) {
  return {
    buffer: rec.d.buffer, view: rec.view,
    vOff: rec.vOff, vCount: rec.vCount,
    iOff: rec.iOff, iCount: rec.iCount, i32: !!rec.i32,
  };
}

/** Cuts a polygon, flat x and z pairs, down to one side of a line. */
function keepSide(pts, axis, at, sign) {
  const out = [];
  for (let i = 0, n = pts.length; i < n; i += 2) {
    const j = (i + 2) % n;
    const dp = (pts[i + axis] - at) * sign, dq = (pts[j + axis] - at) * sign;
    if (dp >= 0) out.push(pts[i], pts[i + 1]);
    if ((dp >= 0) !== (dq >= 0)) {
      const t = dp / (dp - dq);
      out.push(pts[i] + (pts[j] - pts[i]) * t, pts[i + 1] + (pts[j + 1] - pts[i + 1]) * t);
    }
  }
  return out;
}

function areaOf(pts) {
  let a = 0;
  for (let i = 0, n = pts.length; i < n; i += 2) {
    const j = (i + 2) % n;
    a += pts[i] * pts[j + 1] - pts[j] * pts[i + 1];
  }
  return a * 0.5;
}

/** One column of the city, four metres square, from its foot to its roof. */
export class Column {
  constructor(key, cx, cz) {
    this.key = key;
    this.cx = cx; this.cz = cz;
    this.house = null;
    this.ground = 0;            // the street here when it was whole
    this.n = 0;
    this.ys = null;             // where each storey starts, and the top of the last
    this.st = null;             // the bits above, a byte a cell
    this.hp = null;             // what each cell has left
    this.load = null;           // what each carried when everything stood
    this.span = 0; this.reach = 0;   // what it managed when it was whole, past the rules
    this.known = false;         // whether that has been worked out
    this.floors = [];           // what of the column is under cover, as polygons
    this.refs = [];             // the triangles that touch it: tile, ordinal, tile, ...
    this.gone = 0;              // how many cells have gone
    this.turn = 0;              // goes up whenever a cell goes or comes back
    this.walls = null;          // what was read, until it is put together
    this.roofs = null;
    this.area = -1;             // how much of it is under a roof, once added up
    this.len = 0;               // and how much wall runs through it
    this.want = 0;              // the seed most of that has
    this.who = null;            // what the longest wall of that seed says
    this.into = undefined;      // the column next door that carries it, if one does
  }

  /** The storey a height is in, held to the ones there are. */
  storey(y) {
    let k = 0;
    while (k < this.n - 1 && y >= this.ys[k + 1]) k++;
    return k;
  }

  stands(k) { return k >= 0 && k < this.n && (this.st[k] & (SOLID | GONE)) === SOLID; }
}

export class Lattice {
  /** @param {object} world the streamed city */
  constructor(world) {
    this.world = world;
    this.wide = world.nx * (world.tileSize / CELL);
    this.cols = new Map();      // key -> Column
    this.houses = new Map();    // what a house is, by its numbers
    this.tiles = new Map();     // tile index -> what was read out of it
    this.built = new Set();     // tiles whose columns are put together
    // Column key -> a byte a storey, whether it has gone. Kept apart from the
    // columns, because those go with their district and this must not.
    this.lost = new Map();
  }

  /** Everything forgotten, for a new game. */
  clear() {
    this.cols.clear(); this.houses.clear(); this.tiles.clear(); this.built.clear(); this.lost.clear();
  }

  /** One district's worth forgotten, when it is let go, but not what has gone. */
  drop(indices) {
    const gone = new Set(indices);
    const per = this.world.tileSize / CELL;
    for (const i of gone) { this.tiles.delete(i); this.built.delete(i); }
    for (const [key, c] of this.cols) {
      const t = Math.floor(c.cz / per) * this.world.nx + Math.floor(c.cx / per);
      if (gone.has(t)) this.cols.delete(key);
    }
  }

  keyOf(cx, cz) { return cz * this.wide + cx; }
  cxOf(x) { return Math.floor((x - this.world.minX) / CELL); }
  czOf(z) { return Math.floor((z - this.world.minZ) / CELL); }
  xOf(cx) { return this.world.minX + cx * CELL; }
  zOf(cz) { return this.world.minZ + cz * CELL; }
  /** The column that carries what is in this square, which can be next door. */
  at(cx, cz) {
    const c = this.cols.get(cz * this.wide + cx);
    return c && c.into ? c.into : c;
  }
  columnAt(x, z) { return this.at(this.cxOf(x), this.czOf(z)); }

  /** Takes a cell out. */
  take(c, k) {
    if (c.st[k] & GONE) return false;
    c.st[k] |= GONE;
    c.gone++; c.turn++;
    let lost = this.lost.get(c.key);
    if (!lost) { lost = new Uint8Array(c.n); this.lost.set(c.key, lost); }
    lost[k] = 1;
    return true;
  }

  /** Puts a whole column back as it was built. */
  give(c) {
    this.lost.delete(c.key);
    for (let k = 0; k < c.n; k++) { c.st[k] &= ~GONE; c.hp[k] = -1; }
    c.gone = 0; c.turn++;
  }

  _column(cx, cz) {
    const key = this.keyOf(cx, cz);
    let c = this.cols.get(key);
    if (!c) { c = new Column(key, cx, cz); this.cols.set(key, c); }
    return c;
  }

  // --- reading a tile -------------------------------------------------------

  /** The tiles a box touches. */
  tilesIn(x0, z0, x1, z1) {
    const w = this.world, s = w.tileSize, out = [];
    const tx0 = Math.max(0, Math.floor((x0 - w.minX) / s)), tx1 = Math.min(w.nx - 1, Math.floor((x1 - w.minX) / s));
    const tz0 = Math.max(0, Math.floor((z0 - w.minZ) / s)), tz1 = Math.min(w.nz - 1, Math.floor((z1 - w.minZ) / s));
    for (let tz = tz0; tz <= tz1; tz++) for (let tx = tx0; tx <= tx1; tx++) out.push(tz * w.nx + tx);
    return out;
  }

  /** Whether every column in a box is known. */
  ready(x0, z0, x1, z1) {
    for (const t of this.tilesIn(x0, z0, x1, z1)) if (!this.built.has(t) && this.world.tiles[t]) return false;
    return true;
  }

  /**
   * Makes sure every column in a box is known. A wall can reach over the edge
   * of the tile it is kept in, and a room in the middle of a big house has to
   * find the walls of it, so the tiles round the box are read as well. Always
   * the same ones, so that a column comes out the same whatever was read
   * before it.
   */
  prepare(x0, z0, x1, z1) {
    const w = this.world, s = w.tileSize;
    for (const t of this.tilesIn(x0, z0, x1, z1)) {
      if (this.built.has(t) || !w.tiles[t]) continue;
      const [ox, oz] = w.tileOrigin(t);
      const tx = t % w.nx, tz = (t / w.nx) | 0;
      for (let j = -3; j <= 3; j++) {
        for (let i = -3; i <= 3; i++) {
          const nx = tx + i, nz = tz + j;
          if (nx < 0 || nz < 0 || nx >= w.nx || nz >= w.nz) continue;
          const n = nz * w.nx + nx, rec = w.tiles[n];
          if (!rec || this.tiles.has(n) || !rec.iCount) continue;
          const [px, pz] = w.tileOrigin(n), ring = Math.abs(i) < 2 && Math.abs(j) < 2, room = 3 * CELL;
          if (!ring && (px + rec.max[0] < ox - room || px + rec.min[0] > ox + s + room)) continue;
          if (!ring && (pz + rec.max[2] < oz - room || pz + rec.min[2] > oz + s + room)) continue;
          this._read(n, rec);
        }
      }
      this._build(t);
    }
  }

  /** Makes sure one tile has been read, for whoever wants its triangles. */
  readTile(t) {
    const rec = this.world.tiles[t];
    if (rec && rec.iCount && !this.tiles.has(t)) this._read(t, rec);
    return this.tiles.get(t);
  }

  /** Reads one tile: what is a house, what is a thing, and what is the street. */
  _read(index, rec) {
    const w = this.world, m = pristine(rec), v = m.view;
    const [ox, oz] = w.tileOrigin(index);
    const n = m.vCount, tris = m.iCount / 3;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const o = m.vOff + i * VERTEX_STRIDE;
      pos[i * 3] = v.getInt16(o, true) / POS_SCALE + ox;
      pos[i * 3 + 1] = v.getInt16(o + 2, true) / POS_SCALE;
      pos[i * 3 + 2] = v.getInt16(o + 4, true) / POS_SCALE + oz;
    }
    const idx = m.i32 ? new Uint32Array(m.buffer.slice(m.iOff, m.iOff + m.iCount * 4))
      : new Uint16Array(m.buffer.slice(m.iOff, m.iOff + m.iCount * 2));
    // Whose each triangle is: -2 the street, -1 a building, else a thing.
    const whose = new Int32Array(tris).fill(-2);
    const things = [], pieces = [], near = 0.12;
    let run = null;
    const apart = (r, q) => r.x0 > q.x1 + near || r.x1 < q.x0 - near || r.z0 > q.z1 + near || r.z1 < q.z0 - near || r.y0 > q.y1 + near || r.y1 < q.y0 - near;
    const grow = (r, q) => {
      r.x0 = Math.min(r.x0, q.x0); r.x1 = Math.max(r.x1, q.x1);
      r.z0 = Math.min(r.z0, q.z0); r.z1 = Math.max(r.z1, q.z1);
      r.y0 = Math.min(r.y0, q.y0); r.y1 = Math.max(r.y1, q.y1);
      r.levels = Math.max(r.levels, q.levels); r.mark |= q.mark;
    };
    const close = () => {
      if (!run) return;
      // One side of a box and then the one across from it do not touch, nor do
      // two piers with the arch between them still to come. What does in the end,
      // of the same stuff and laid just before, is one piece with it: a stele was
      // two of them, and the piers of the Stadtbahn fell over like lamps.
      for (let i = pieces.length - 1, last = Math.max(0, pieces.length - 4); i >= last; i--) {
        const q = pieces[i];
        if (q.stuff !== run.stuff || apart(run, q)) continue;
        pieces.splice(i, 1);
        for (const t of q.list) run.list.push(t);
        grow(run, q);
      }
      pieces.push(run);
      run = null;
    };
    for (let t = 0; t < tris; t++) {
      const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2];
      // Struck out: a parked car was here, and is a car now (src/engine/unpark.js).
      if (a === b) continue;
      const o = m.vOff + a * VERTEX_STRIDE, flags = v.getUint8(o + 17);
      const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2];
      const bx = pos[b * 3], by = pos[b * 3 + 1], bz = pos[b * 3 + 2];
      const cx = pos[c * 3], cy = pos[c * 3 + 1], cz = pos[c * 3 + 2];
      if (flags & FACADE_FLAG.GROUND) {
        // The street, unless it is a railway on a viaduct: that is laid like a
        // road and it comes down with the arches under it.
        const my = (ay + by + cy) / 3;
        if (flags & FACADE_FLAG.BASE || my < w.builtHeight((ax + bx + cx) / 3, (az + bz + cz) / 3) + 2.5) continue;
      }
      const x0 = Math.min(ax, bx, cx), x1 = Math.max(ax, bx, cx);
      const z0 = Math.min(az, bz, cz), z1 = Math.max(az, bz, cz);
      const y0 = Math.min(ay, by, cy), y1 = Math.max(ay, by, cy);
      const one = { x0, x1, z0, z1, y0, y1, levels: v.getUint8(o + 16), mark: flags & FACADE_FLAG.LANDMARK };
      if (run && apart(one, run)) close();
      if (run) grow(run, one);
      else { const mat = v.getUint8(o + 14); run = { ...one, mat, stuff: mat * 256 + v.getUint8(o + 15), list: [] }; }
      run.list.push(t);
    }
    close();
    for (const r of pieces) {
      const low = w.builtHeight((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2);
      const wide = Math.max(r.x1 - r.x0, r.z1 - r.z0), high = r.y1 - r.y0;
      // Small, by itself and on the ground. A bit of a house that fell to
      // this tile is none of these: it has storeys, or it hangs in the air,
      // or it runs over the edge of the tile. And nothing of a landmark is: it
      // has no storeys written on it, and where a tile begins in the middle of
      // one, a pier between two of its windows is as small as a kiosk.
      const edge = r.x0 < ox + 0.02 || r.z0 < oz + 0.02 || r.x1 > ox + w.tileSize - 0.02 || r.z1 > oz + w.tileSize - 0.02;
      const thing = !r.levels && !r.mark && wide <= 7 && high <= 9.5 && r.y0 < low + 0.7 && r.y0 > low - 2.5 && (!edge || high < 2.3);
      const as = thing ? things.length : -1;
      if (thing) {
        // Where it stands, which under a lamp with an arm is not its middle.
        const foot = [Infinity, -Infinity, Infinity, -Infinity];
        for (const t of r.list) for (let k = 0; k < 3; k++) {
          const i = idx[t * 3 + k] * 3;
          if (pos[i + 1] > r.y0 + 0.25) continue;
          foot[0] = Math.min(foot[0], pos[i]); foot[1] = Math.max(foot[1], pos[i]);
          foot[2] = Math.min(foot[2], pos[i + 2]); foot[3] = Math.max(foot[3], pos[i + 2]);
        }
        things.push({
          tile: index, id: as,
          x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2, y0: r.y0, y1: r.y1,
          fx: (foot[0] + foot[1]) / 2, fz: (foot[2] + foot[3]) / 2,
          wx: r.x1 - r.x0, wz: r.z1 - r.z0, mat: r.mat, list: r.list, state: 0, hp: 0,
        });
      }
      for (const t of r.list) whose[t] = as;
    }
    this.tiles.set(index, { index, ox, oz, pos, idx, whose, things, tris, fronts: new Map() });
    for (let t = 0; t < tris; t++) {
      if (whose[t] !== -1) continue;
      this._put(index, t, pos, idx, m);
    }
  }

  /** One triangle of a building, told to every column it passes through. */
  _put(tile, t, pos, idx, m) {
    const v = m.view;
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    const ax = pos[a], ay = pos[a + 1], az = pos[a + 2];
    const bx = pos[b], by = pos[b + 1], bz = pos[b + 2];
    const cx = pos[c], cy = pos[c + 1], cz = pos[c + 2];
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-6) return;
    nx /= l; ny /= l; nz /= l;
    const o = m.vOff + idx[t * 3] * VERTEX_STRIDE;
    const mat = v.getUint8(o + 14), seed = v.getUint8(o + 15), flags = v.getUint8(o + 17);
    const x0 = Math.min(ax, bx, cx), x1 = Math.max(ax, bx, cx);
    const z0 = Math.min(az, bz, cz), z1 = Math.max(az, bz, cz);
    if (Math.abs(ny) < 0.2) {
      // Upright: a line on the plan. It belongs to what is behind it, so a
      // wall that stands on a line between two columns is asked for a hand's
      // breadth further in. A cornice or a parapet stands out from the wall it
      // is on, so it is asked for further in than that.
      const levels = v.getUint8(o + 16), into = levels ? 0.05 : 0.3;
      const inX = -nx * into, inZ = -nz * into;
      const height = v.getUint16(o + 18, true) / HEIGHT_SCALE;
      // Any corner at the top says where the foot of the house is: its height
      // is in every corner, and how far up the wall it is as well.
      let base = 0, skirt = 0;
      if (levels) {
        for (let k = 0; k < 3; k++) {
          const q = m.vOff + idx[t * 3 + k] * VERTEX_STRIDE;
          const up = v.getInt16(q + 12, true) / UV_SCALE;
          if (up < height - 0.2) continue;
          skirt = up - height;
          base = pos[idx[t * 3 + k] * 3 + 1] - height;
        }
      }
      // Along the line, from one column to the next.
      const wideX = x1 - x0 >= z1 - z0;
      const P = [[ax, ay, az], [bx, by, bz], [cx, cy, cz]];
      P.sort((p, q) => (wideX ? p[0] - q[0] : p[2] - q[2]));
      const [p, q, r] = P;
      const dx = r[0] - p[0], dz = r[2] - p[2], len = Math.hypot(dx, dz);
      if (len < 0.02) {
        const col = this._column(this.cxOf(p[0] + inX), this.czOf(p[2] + inZ));
        this._wall(col, tile, t, seed, 0.02, Math.min(ay, by, cy), Math.max(ay, by, cy), null);
        return;
      }
      const span = wideX ? dx : dz;
      const s1 = (wideX ? q[0] - p[0] : q[2] - p[2]) / span;
      const cuts = [0, 1];
      const wx = this.world.minX, wz = this.world.minZ;
      for (let g = Math.ceil((x0 - wx) / CELL); g * CELL + wx < x1; g++) {
        const k = Math.abs(dx) > 1e-6 ? (g * CELL + wx - p[0]) / dx : -1;
        if (k > 0 && k < 1) cuts.push(k);
      }
      for (let g = Math.ceil((z0 - wz) / CELL); g * CELL + wz < z1; g++) {
        const k = Math.abs(dz) > 1e-6 ? (g * CELL + wz - p[2]) / dz : -1;
        if (k > 0 && k < 1) cuts.push(k);
      }
      cuts.sort((m1, m2) => m1 - m2);
      // How high the triangle is at a place along the line.
      const range = (k) => {
        const long = p[1] + (r[1] - p[1]) * k;
        const short = k <= s1 ? (s1 > 1e-6 ? p[1] + (q[1] - p[1]) * (k / s1) : q[1])
          : q[1] + (r[1] - q[1]) * ((k - s1) / Math.max(1e-6, 1 - s1));
        return [Math.min(long, short), Math.max(long, short)];
      };
      const who = levels ? { base, height, levels, mat, landmark: (flags & FACADE_FLAG.LANDMARK) !== 0, skirt } : null;
      if (who) {
        const fronts = this.tiles.get(tile).fronts;
        let list = fronts.get(seed & 63);
        if (!list) { list = []; fronts.set(seed & 63, list); }
        list.push([p[0], p[2], r[0], r[2], who]);
      }
      for (let i = 0; i + 1 < cuts.length; i++) {
        const k0 = cuts[i], k1 = cuts[i + 1];
        if (k1 - k0 < 1e-5) continue;
        const mid = (k0 + k1) / 2;
        const col = this._column(this.cxOf(p[0] + dx * mid + inX), this.czOf(p[2] + dz * mid + inZ));
        const r0 = range(k0), r1 = range(k1);
        let lo = Math.min(r0[0], r1[0]), hi = Math.max(r0[1], r1[1]);
        if (s1 > k0 && s1 < k1) { lo = Math.min(lo, q[1]); hi = Math.max(hi, q[1]); }
        this._wall(col, tile, t, seed, (k1 - k0) * len, lo, hi, who, mat);
      }
      return;
    }
    // Lying or leaning: cut to each column on the plan.
    const cx0 = this.cxOf(x0 + 1e-3), cx1 = this.cxOf(x1 - 1e-3), cz0 = this.czOf(z0 + 1e-3), cz1 = this.czOf(z1 - 1e-3);
    const tri = [ax, az, bx, bz, cx, cz];
    // The height of its plane over a point of the plan.
    const plane = (x, z) => ay - (nx * (x - ax) + nz * (z - az)) / ny;
    let whose = null;
    for (let gx = cx0; gx <= cx1; gx++) {
      const strip = cx0 === cx1 ? tri : keepSide(keepSide(tri, 0, this.xOf(gx), 1), 0, this.xOf(gx + 1), -1);
      if (strip.length < 6) continue;
      for (let gz = cz0; gz <= cz1; gz++) {
        const pts = cz0 === cz1 ? strip : keepSide(keepSide(strip, 1, this.zOf(gz), 1), 1, this.zOf(gz + 1), -1);
        if (pts.length < 6) continue;
        const area = Math.abs(areaOf(pts));
        if (area < 0.004) continue;
        const col = whose = this._column(gx, gz);
        col.refs.push(tile, t);
        let lo = Infinity, hi = -Infinity;
        for (let i = 0; i < pts.length; i += 2) {
          const y = plane(pts[i], pts[i + 1]);
          lo = Math.min(lo, y); hi = Math.max(hi, y);
        }
        if (!col.roofs) col.roofs = [];
        col.roofs.push({ seed: seed & 63, up: ny > 0, area, lo, hi, pts: ny > 0 ? pts : null });
      }
    }
    // The chip of a leaf or of a hoof is no roof over anything, but it goes
    // when the rest does: ten thousand of them hung in the air where the Gate
    // had been.
    if (!whose) this._column(this.cxOf((ax + bx + cx) / 3), this.czOf((az + bz + cz) / 3)).refs.push(tile, t);
  }

  _wall(col, tile, t, seed, len, lo, hi, who, mat = 0) {
    col.refs.push(tile, t);
    if (!col.walls) col.walls = [];
    col.walls.push({ seed: seed & 63, len, lo, hi, who, mat });
  }

  /** The house with these numbers. Two with the same are one, which does no harm. */
  _house(who, seed) {
    const key = who ? `${seed},${Math.round(who.base * 16)},${Math.round(who.height * 16)},${who.levels},${who.mat}` : `free,${seed}`;
    let h = this.houses.get(key);
    if (h) return h;
    if (who) {
      const onStreet = who.skirt > 0.5;
      const s = storeysOf(who.height, who.levels, who.landmark, onStreet);
      h = {
        key, seed, free: false, base: who.base, height: who.height, levels: who.levels, foot: s.foot, each: s.each,
        stuff: STUFF[stuffOf(who.mat, seed, who.height, who.levels, who.landmark)],
        kind: stuffOf(who.mat, seed, who.height, who.levels, who.landmark), mat: who.mat,
      };
    } else {
      // Built by hand, or out of pieces with no storeys: an arch, a hall, a
      // monument. Of stone, unless it says otherwise.
      h = { key, seed, free: true, base: 0, height: 0, levels: 0, foot: 3.6, each: 3.6, stuff: STUFF.stone, kind: 'stone', mat: MAT.SANDSTONE };
    }
    this.houses.set(key, h);
    return h;
  }

  /** Adds up what was read in one square: how much, and whose. */
  _sum(c) {
    if (c.area >= 0) return c;
    const by = new Map();
    const group = (seed) => {
      let g = by.get(seed);
      if (!g) { g = { seed, area: 0, under: 0, len: 0, who: null, best: 0 }; by.set(seed, g); }
      return g;
    };
    // The underside of a cornice is no floor, but it says whose the square is.
    for (const r of c.roofs || []) { const g = group(r.seed); if (r.up) g.area += r.area; else g.under += r.area; }
    for (const q of c.walls || []) {
      const g = group(q.seed);
      g.len += q.len;
      if (q.who && q.len > g.best) { g.best = q.len; g.who = q.who; }
    }
    let best = null, most = -1;
    for (const g of by.values()) {
      const score = g.area + g.under * 0.05 + g.len * 0.35 + (g.who ? 1 : 0);
      if (score > most) { most = score; best = g; }
    }
    c.area = 0;
    for (const g of by.values()) { c.area += g.area; c.len += g.len; }
    if (best) { c.want = best.seed; c.who = best.who; }
    return c;
  }

  /**
   * A house does not end on the lines the columns are ruled by, so along the
   * edge of it there are squares with a sliver in them: half a metre of a
   * room, or nothing but the cornice. A sliver is no column. It belongs to
   * the one next door that it is the edge of, and stands and falls with it.
   */
  _carrier(c) {
    if (c.into !== undefined) return c.into;
    c.into = null;
    this._sum(c);
    if (c.area >= 3.6 || (c.area <= 0.01 && c.len >= 1 && (c.who || !this._hangs(c)))) return null;
    let best = null;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = this.cols.get(this.keyOf(c.cx + dx, c.cz + dz));
      if (!n || n.into) continue;
      this._sum(n);
      if (n.want !== c.want || n.area < 3.6) continue;
      if (!best || n.area > best.area) best = n;
    }
    c.into = best;
    return best;
  }

  /** Whether what is in a square starts in the air: a cornice, not a wall. */
  _hangs(c) {
    let lo = Infinity;
    for (const q of c.walls || []) lo = Math.min(lo, q.lo);
    return lo > this.world.builtHeight(this.xOf(c.cx) + CELL / 2, this.zOf(c.cz) + CELL / 2) + 2.5;
  }

  /** Puts the columns of a tile together out of what was read. */
  _build(index) {
    const w = this.world, per = w.tileSize / CELL;
    const tx = index % w.nx, tz = (index / w.nx) | 0;
    for (let j = 0; j < per; j++) {
      for (let i = 0; i < per; i++) {
        const c = this.cols.get(this.keyOf(tx * per + i, tz * per + j));
        if (!c || c.ys || !(c.walls || c.roofs) || this._carrier(c)) continue;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const n = this.cols.get(this.keyOf(c.cx + dx, c.cz + dz));
          if (!n || !(n.walls || n.roofs) || this._carrier(n) !== c) continue;
          // What the sliver has is this column's now.
          if (n.walls) c.walls = (c.walls || []).concat(n.walls);
          if (n.roofs) c.roofs = (c.roofs || []).concat(n.roofs);
          for (const r of n.refs) c.refs.push(r);
          if (!c.who && n.want === c.want) c.who = n.who;
        }
        if (c.who) c.house = this._house(c.who, c.want);
        else if (c.area > 6 || c.into === undefined) c.house = this._nearest(c, tx, tz);
        else c.house = this._house(null, c.want);
        if (!c.house) { c.house = this._house(null, c.want); c.open = c.area > 6; }
        this._storeys(c);
      }
    }
    this.built.add(index);
  }

  /** The house a room in the middle of one belongs to: ask the nearest wall. */
  _nearest(c, tx, tz) {
    const w = this.world, x = this.xOf(c.cx) + CELL / 2, z = this.zOf(c.cz) + CELL / 2;
    let best = null, far = 150 * 150;
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const nx = tx + i, nz = tz + j;
        if (nx < 0 || nz < 0 || nx >= w.nx || nz >= w.nz) continue;
        const t = this.tiles.get(nz * w.nx + nx), list = t && t.fronts.get(c.want);
        if (!list) continue;
        for (const [x0, z0, x1, z1, who] of list) {
          const ex = x1 - x0, ez = z1 - z0, l = ex * ex + ez * ez;
          const k = l > 1e-6 ? Math.max(0, Math.min(1, ((x - x0) * ex + (z - z0) * ez) / l)) : 0;
          const dx = x0 + ex * k - x, dz = z0 + ez * k - z, d = dx * dx + dz * dz;
          if (d < far) { far = d; best = who; }
        }
      }
    }
    return best ? this._house(best, c.want) : null;
  }

  /** The storeys of one column, and which of them there is anything in. */
  _storeys(c) {
    const w = this.world, h = c.house;
    c.ground = w.builtHeight(this.xOf(c.cx) + CELL / 2, this.zOf(c.cz) + CELL / 2);
    let lo = Infinity, hi = -Infinity, roof = -Infinity;
    for (const q of c.walls || []) { lo = Math.min(lo, q.lo); hi = Math.max(hi, q.hi); }
    for (const r of c.roofs || []) { hi = Math.max(hi, r.hi); lo = Math.min(lo, r.lo); if (r.up) roof = Math.max(roof, r.hi); }
    const ys = [];
    const base = h.free ? Math.min(c.ground, lo + 1.2) : h.base;
    // Under a house that starts in the air: what is there is somebody else's.
    if (base > c.ground + 1.5) {
      const parts = Math.max(1, Math.min(12, Math.round((base - c.ground) / 3.6)));
      for (let i = 0; i < parts; i++) ys.push(c.ground + ((base - c.ground) * i) / parts);
    }
    const top = h.free ? hi : Math.min(hi, h.base + h.height);
    const tall = Math.max(0.5, top - base);
    const each = Math.max(h.each, tall / (MOST - 16));
    ys.push(base);
    let y = base + Math.max(h.foot, h.free ? each : 0);
    while (y < top - each * 0.55 && ys.length < MOST - 6) { ys.push(y); y += each; }
    // And the roof over it, if there is room for anybody under that.
    if (!h.free && hi > top + 1.7) {
      const parts = Math.max(1, Math.min(5, Math.round((hi - top) / 5)));
      for (let i = 0; i < parts; i++) ys.push(top + ((hi - top) * i) / parts);
    }
    c.n = ys.length;
    ys.push(Math.max(hi, ys[ys.length - 1] + 0.5));
    c.ys = Float32Array.from(ys);
    c.st = new Uint8Array(c.n);
    c.hp = new Float32Array(c.n).fill(-1);
    const fill = (a, b, bits) => {
      for (let k = 0; k < c.n; k++) {
        const y0 = k === 0 ? -1e6 : c.ys[k], y1 = k === c.n - 1 ? 1e6 : c.ys[k + 1];
        const over = Math.min(b, y1) - Math.max(a, y0);
        if (over > 0.3 || over > (b - a) * 0.5 - 1e-6) c.st[k] |= bits;
      }
    };
    for (const q of c.walls || []) fill(q.lo, q.hi, SOLID | (q.len > 0.4 ? SKIN : 0));
    for (const r of c.roofs || []) {
      // Under the roof of a house with walls there are rooms down to its foot.
      // Under a canopy there is nothing.
      if (r.up && !h.free && !c.open && r.hi > base + 1) fill(base, r.hi, SOLID);
      else fill(r.lo - 0.2, r.hi, SOLID);
      if (r.up && r.area > 0.05) c.floors.push({ y: r.hi, pts: Float32Array.from(r.pts) });
    }
    c.walls = null; c.roofs = null;
    c.load = new Float32Array(c.n);
    const lost = this.lost.get(c.key);
    if (lost) for (let k = 0; k < c.n; k++) if (lost[k] && (c.st[k] & SOLID)) { c.st[k] |= GONE; c.gone++; c.turn++; }
  }

  // --- what a cell can take -------------------------------------------------

  /** What a cell takes before it breaks, when it is whole. */
  strength(c, k) {
    const s = c.house.stuff;
    // No two are alike, or every hole in the city is the same hole.
    const r = hash12(c.cx * 1.7 + k * 13.1, c.cz * 2.3 + k * 5.7);
    return ((c.st[k] & SKIN) ? s.skin : s.inner) * (0.82 + 0.36 * r);
  }

  /** What it has left. */
  left(c, k) {
    if (c.hp[k] < 0) c.hp[k] = this.strength(c, k);
    return c.hp[k];
  }

  // --- what still stands ----------------------------------------------------

  /**
   * The part of the city round some columns that can feel it when they go:
   * the houses they are in, out to so many columns. What lies past that is
   * taken to stand, and is in there as the rim.
   */
  about(seeds, far = 14) {
    const r = this.region(seeds, far);
    // Learned from further out than it is asked about.
    for (let i = 0; i < r.cols.length; i++) {
      if (!r.cols[i].known) this.region([r.cols[i]], 60, 9000).learn();
    }
    // Knowing them can join houses that lean on each other.
    return r.cols.some((c) => c.loose) ? this.region(seeds, far) : r.read();
  }

  /** Whether a square is in a tile that is there and has not been read yet. */
  _unread(cx, cz) {
    const w = this.world, per = w.tileSize / CELL, tx = Math.floor(cx / per), tz = Math.floor(cz / per);
    if (tx < 0 || tz < 0 || tx >= w.nx || tz >= w.nz) return false;
    const t = tz * w.nx + tx, rec = w.tiles[t];
    return !!rec && rec.iCount > 0 && !this.built.has(t);
  }

  /**
   * The bare columns of the above, laid out for the sums. A house does not
   * end at the edge of a tile, so where one comes up to a tile that nobody
   * has looked at, that is read, up to so far out. Without it a tower went
   * over and left standing the four metres of it that were in the next one.
   */
  region(seeds, far = 14, most = 4000) {
    const cols = [], from = new Map(), rim = [], depth = [];
    let queue = [];
    for (const c of seeds) {
      if (!c || !c.ys || from.has(c.key)) continue;
      from.set(c.key, cols.length); cols.push(c); depth.push(0); queue.push(c);
    }
    for (let d = 0; queue.length && cols.length < most; d++) {
      const next = [];
      for (const c of queue) {
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          let n = this.at(c.cx + dx, c.cz + dz);
          if ((!n || !n.ys) && this._unread(c.cx + dx, c.cz + dz)) {
            if (d > 16) { rim[from.get(c.key)] = 1; continue; }
            const x = this.xOf(c.cx + dx) + 1, z = this.zOf(c.cz + dz) + 1;
            this.prepare(x, z, x, z);
            n = this.at(c.cx + dx, c.cz + dz);
          }
          if (!n || !n.ys || from.has(n.key)) continue;
          if (n.house !== c.house && !(n.loose || c.loose || (n.house.free && c.house.free))) continue;
          from.set(n.key, cols.length);
          depth.push(d + 1);
          if (d >= far || cols.length >= most - 1) rim[cols.length] = 1; else next.push(n);
          cols.push(n);
          if (cols.length >= most) break;
        }
      }
      queue = next;
    }
    return new Region(this, cols, from, rim, depth);
  }
}

/** Some houses, laid out for the sums. */
class Region {
  constructor(lattice, cols, from, rim, depth) {
    this.lattice = lattice;
    this.cols = cols; this.from = from; this.rim = rim; this.depth = depth;
    const at = new Int32Array(cols.length + 1);
    for (let i = 0; i < cols.length; i++) at[i + 1] = at[i] + cols[i].n;
    this.at = at;
    const n = at[cols.length];
    this.count = n;
    this.col = new Int32Array(n);
    this.k = new Uint8Array(n);
    // The cell next door each way: east, west, south, north.
    this.next = [new Int32Array(n).fill(-1), new Int32Array(n).fill(-1), new Int32Array(n).fill(-1), new Int32Array(n).fill(-1)];
    this.stand = new Uint8Array(n);
    this.footed = new Uint8Array(n);      // nothing missing under it down to the ground
    this.carried = new Uint8Array(n);     // held at all
    this.loose = cols.some((c) => c.loose);
    const step = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      for (let k = 0; k < c.n; k++) { this.col[at[i] + k] = i; this.k[at[i] + k] = k; }
      for (let s = 0; s < 4; s++) {
        const j = from.get(c.key + step[s][0] + step[s][1] * lattice.wide);
        if (j === undefined) continue;
        const o = cols[j];
        if (o.house !== c.house && !(o.house.free && c.house.free)) continue;
        for (let k = 0; k < c.n; k++) {
          const q = o.storey((c.ys[k] + c.ys[k + 1]) / 2);
          // Only if they are really beside each other.
          const over = Math.min(c.ys[k + 1], o.ys[q + 1]) - Math.max(c.ys[k], o.ys[q]);
          if (over > 0.4 * Math.min(c.ys[k + 1] - c.ys[k], o.ys[q + 1] - o.ys[q])) this.next[s][at[i] + k] = at[j] + q;
        }
      }
    }
    this.read();
  }

  /** Takes over which cells stand from the columns. */
  read(whole = false) {
    for (let i = 0; i < this.cols.length; i++) {
      const c = this.cols[i];
      for (let k = 0; k < c.n; k++) {
        const s = c.st[k];
        this.stand[this.at[i] + k] = (s & SOLID) && (whole || !(s & GONE)) ? 1 : 0;
      }
    }
    return this;
  }

  /** How many cells along one way to one that has its own foot, or none. */
  _way(i, s, most) {
    const next = this.next[s];
    let j = i;
    for (let n = 1; n <= most; n++) {
      j = next[j];
      if (j < 0 || !this.stand[j]) return 0;
      if (this.footed[j]) return n;
    }
    return 0;
  }

  /**
   * Which cells have a way to the ground.
   *
   * One with nothing missing under it has its own foot. One without hangs:
   * between two that have a foot, no further apart than what the house is
   * made of can reach, or off one, if it reaches that far out. Only what has
   * a foot of its own can be hung on, or a front would hold itself up by its
   * own hair, storey after storey further out over nothing. And whatever is
   * held holds what stands on it.
   *
   * @param {boolean} lose whether the ground itself may have gone from under
   *   a column, into a crater
   */
  solve(lose = true) {
    const { cols, at, stand, footed, carried } = this;
    footed.fill(0); carried.fill(0);
    const L = this.lattice, world = L.world;
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i], rim = this.rim[i];
      let on = rim || (c.ys[0] <= c.ground + 1.6
        && (!lose || world.earthHeight(L.xOf(c.cx) + CELL / 2, L.zOf(c.cz) + CELL / 2) > c.ground - 1.8));
      for (let j = at[i]; j < at[i + 1]; j++) {
        if (!stand[j]) { on = rim; continue; }
        if (on) footed[j] = carried[j] = 1;
      }
    }
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i], s = c.house.stuff;
      const span = Math.max(s.span, c.span), reach = Math.max(s.reach, c.reach);
      for (let j = at[i]; j < at[i + 1]; j++) {
        if (!stand[j] || carried[j]) continue;
        if ((j > at[i] && carried[j - 1]) || this._held(j, span, reach)) carried[j] = 1;
      }
    }
    // What never stood by the rules hangs on whatever is left beside it.
    for (let turn = 0, more = this.loose; more && turn < 60; turn++) {
      more = false;
      for (let j = 0; j < this.count; j++) {
        if (!stand[j] || carried[j]) continue;
        const bits = cols[this.col[j]].st[this.k[j]];
        if ((bits & ALONE) || ((bits & LOOSE) && this._touches(j)) || (this.k[j] > 0 && carried[j - 1])) {
          carried[j] = 1; more = true;
        }
      }
    }
    return this;
  }

  _held(j, span, reach) {
    const far = Math.max(span, reach);
    for (let s = 0; s < 4; s += 2) {
      const a = this._way(j, s, far), b = this._way(j, s + 1, far);
      if (a && b && a + b - 1 <= span) return true;
      if ((a && a <= reach) || (b && b <= reach)) return true;
    }
    return false;
  }

  /** Whether anything that is held is beside a cell, above it or below. */
  _touches(j) {
    const i = this.col[j], k = this.k[j], c = this.cols[i];
    if (k > 0 && this.carried[j - 1]) return true;
    if (k < c.n - 1 && this.carried[j + 1]) return true;
    const mid = (c.ys[k] + c.ys[k + 1]) / 2;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const o = this.lattice.at(c.cx + dx, c.cz + dz);
      if (!o || !o.ys) continue;
      const q = o.storey(mid);
      if (!o.stands(q) || mid < o.ys[q] - 0.5 || mid > o.ys[q + 1] + 0.5) continue;
      const r = this.from.get(o.key);
      if (r === undefined || this.carried[this.at[r] + q]) return true;
    }
    return false;
  }

  /**
   * What the houses in here do that the rules do not allow: a viaduct over a
   * wide street, a hall without a pillar, a bay sticking out. They stood, so
   * they may, and that is written into their columns once, while they are
   * whole. What not even that explains is loose: it stays for as long as
   * something beside it does.
   */
  learn() {
    if (this.cols.every((c) => c.known)) return this;
    this.read(true);
    for (let turn = 0; turn < 40; turn++) {
      this.solve(false);
      let taught = 0;
      for (let j = 0; j < this.count; j++) {
        if (!this.stand[j] || this.carried[j]) continue;
        // The lowest of a stack that hangs: the others stand on it.
        if (this.k[j] > 0 && this.stand[j - 1]) continue;
        const c = this.cols[this.col[j]];
        let span = 0, reach = 0;
        for (let s = 0; s < 4; s += 2) {
          const a = this._way(j, s, 40), b = this._way(j, s + 1, 40);
          if (a && b) { if (!span || a + b - 1 < span) span = a + b - 1; } else if (a || b) { if (!reach || (a || b) < reach) reach = a || b; }
        }
        if (span > c.span) c.span = span;
        else if (!span && reach > c.reach) c.reach = reach;
        else if (!span && !reach && !(c.st[this.k[j]] & LOOSE)) { c.st[this.k[j]] |= LOOSE; c.loose = this.loose = true; } else continue;
        taught++;
      }
      if (!taught) break;
    }
    // Anything still not held is not held by anything there is, the head of a
    // lamp whose post is in the next tile. It stays until it is hit itself.
    for (let j = 0; j < this.count; j++) {
      if (this.stand[j] && !this.carried[j]) { const c = this.cols[this.col[j]]; c.st[this.k[j]] |= LOOSE | ALONE; c.loose = true; }
    }
    this._weigh();
    // What was near the edge of what was looked at had the edge to lean on,
    // so it has not been learned yet.
    let reach = Infinity;
    for (let i = 0; i < this.cols.length; i++) if (this.rim[i]) reach = Math.min(reach, this.depth[i]);
    for (let i = 0; i < this.cols.length; i++) {
      const c = this.cols[i];
      if (this.depth[i] > reach * 0.6) continue;
      for (let k = 0; k < c.n; k++) c.load[k] = this.weight[this.at[i] + k];
      c.known = true;
    }
    this.read();
    return this;
  }

  /** How much each cell has on it: itself, what stands on it, what hangs on it. */
  _weigh() {
    const { cols, stand, footed } = this;
    if (!this.weight) {
      this.weight = new Float32Array(this.count);
      // From the top down, all houses together.
      this.order = Array.from({ length: this.count }, (_, j) => j)
        .sort((a, b) => cols[this.col[b]].ys[this.k[b]] - cols[this.col[a]].ys[this.k[a]]);
    }
    const w = this.weight;
    w.fill(0);
    this.hangs = [];                      // what hangs, and on what
    let i = 0;
    while (i < this.count) {
      // One storey at a time: what hangs in it has to be told to what it
      // hangs on before that is told to the storey below.
      const y = cols[this.col[this.order[i]]].ys[this.k[this.order[i]]];
      let e = i;
      while (e < this.count && cols[this.col[this.order[e]]].ys[this.k[this.order[e]]] > y - 0.3) e++;
      for (let q = i; q < e; q++) if (stand[this.order[q]]) w[this.order[q]] += 1;
      for (let q = i; q < e; q++) {
        const j = this.order[q];
        if (!stand[j] || footed[j]) continue;
        let near = 99, who = [];
        for (let s = 0; s < 4; s++) {
          const n = this._way(j, s, 12);
          if (!n || n > near) continue;
          let t = j;
          for (let m = 0; m < n; m++) t = this.next[s][t];
          if (n < near) { near = n; who = [t]; } else who.push(t);
        }
        if (who.length) this.hangs.push([j, who]);
        // With nothing beside it to hang on it stands on the one below.
        else if (this.k[j] > 0 && stand[j - 1]) who.push(j - 1);
        for (const t of who) w[t] += w[j] / who.length;
      }
      for (let q = i; q < e; q++) {
        const j = this.order[q];
        if (footed[j] && this.k[j] > 0) w[j - 1] += w[j];
      }
      i = e;
    }
  }

  /** The cells that nothing holds any more, as column and storey. */
  falling() {
    const out = [];
    for (let j = 0; j < this.count; j++) {
      if (this.stand[j] && !this.carried[j]) out.push([this.cols[this.col[j]], this.k[j]]);
    }
    return out;
  }

  /**
   * The cells that carry more than they can, worst first. One that has been
   * hit carries less. With each of them what hangs on it, or on what stands
   * on it: that is what is too much, so that is what breaks off.
   */
  strained() {
    this._weigh();
    const out = [], L = this.lattice;
    for (let j = 0; j < this.count; j++) {
      if (!this.footed[j]) continue;
      const i = this.col[j], c = this.cols[i], k = this.k[j];
      if (this.rim[i] || !(c.load[k] > 0) || this.weight[j] < 3) continue;
      const share = c.hp[k] < 0 ? 1 : c.hp[k] / L.strength(c, k);
      const over = this.weight[j] / (c.load[k] * c.house.stuff.bears * (0.45 + 0.55 * share));
      if (over > 1) out.push({ c, k, over, hung: this._hungOn(i, j) });
    }
    return out.sort((a, b) => b.over - a.over);
  }

  /** What hangs on a column, from one of its cells up. */
  _hungOn(i, j) {
    const out = [];
    for (const [h, who] of this.hangs) {
      if (who.some((t) => this.col[t] === i && t >= j)) out.push([this.cols[this.col[h]], this.k[h]]);
    }
    return out;
  }

  /**
   * Whether what stands in here has lost its balance: a tower with the foot
   * cut away on one side stands on what is left of it, and if its middle is
   * no longer over that, it goes that way, all of it. So does one whose
   * middle is still over it, but so near the cut that the rooms along the cut
   * would have more to carry than they can: they go, and it goes over them.
   *
   * @returns {null | {k:number, y:number, cells:Array, x:number, z:number, dx:number, dz:number, lean?:number, crush?:Array}}
   *   the storey it goes at, what goes, the edge it goes over and which way,
   *   and what is crushed under that edge
   */
  tipping() {
    const { cols, at, stand, carried } = this;
    for (let i = 0; i < cols.length; i++) if (this.rim[i]) return null;
    if (cols.length > 260) return null;
    const L = this.lattice;
    // By house, because each one stands by itself.
    const houses = new Map();
    for (let i = 0; i < cols.length; i++) {
      let h = houses.get(cols[i].house);
      if (!h) { h = []; houses.set(cols[i].house, h); }
      h.push(i);
    }
    for (const [house, list] of houses) {
      if (house.free) continue;
      let most = 0;
      for (const i of list) most = Math.max(most, cols[i].n);
      for (let k = 0; k < most - 1; k++) {
        const under = [], over = [], base = [], was = { n: 0, x: 0, z: 0 };
        for (const i of list) {
          const c = cols[i];
          if (k < c.n && (c.st[k] & SOLID)) {
            base.push(c);
            if (stand[at[i] + k] && carried[at[i] + k]) under.push(c);
          }
          for (let q = k + 1; q < c.n; q++) {
            if (c.st[q] & SOLID) { was.n++; was.x += L.xOf(c.cx) + 2; was.z += L.zOf(c.cz) + 2; }
            if (stand[at[i] + q]) over.push([c, q]);
          }
        }
        if (under.length === base.length || !under.length || over.length < 6) continue;
        let mx = 0, mz = 0;
        for (const [c] of over) { mx += L.xOf(c.cx) + 2; mz += L.zOf(c.cz) + 2; }
        mx /= over.length; mz /= over.length;
        const hull = around(under, L), out = outside(mx, mz, hull);
        const y = under[0].ys[Math.min(k + 1, under[0].n)];
        if (out && out.by >= 0.35) return { k: k + 1, y, cells: over, x: out.x, z: out.z, dx: out.dx, dz: out.dz };
        const tip = this._narrow(k, under, base, over, was, mx, mz, hull);
        if (tip) return { k: k + 1, y, cells: over, ...tip };
      }
    }
    return null;
  }

  /**
   * What a tower does to a foot that has lost one side: its weight is not over
   * the middle of what is left any more, so the rooms along the cut carry more
   * than the ones across from them, by the rule for a post that is loaded off
   * its middle. Only for what is high for its width: a house of the ordinary
   * sort is too soft for it, and what hangs tears off.
   */
  _narrow(k, under, base, over, was, mx, mz, hull) {
    const L = this.lattice;
    let top = 0;
    for (const [c, q] of over) top = Math.max(top, c.ys[q + 1]);
    const tall = top - under[0].ys[Math.min(k + 1, under[0].n)];
    if (tall < 24) return null;
    // How much of a post's mean load its edge gets, one way, from what stands
    // on it with its middle there.
    const edgeOf = (cols, x, z, nx, nz) => {
      let mid = 0, spread = 0, edge = -Infinity;
      for (const c of cols) {
        const v = (L.xOf(c.cx) + 2 - x) * nx + (L.zOf(c.cz) + 2 - z) * nz;
        mid += v; spread += v * v; edge = Math.max(edge, v + CELL / 2);
      }
      mid /= cols.length; spread = spread / cols.length - mid * mid + (CELL * CELL) / 12;
      return { edge, more: 1 + (Math.max(0, -mid) * (edge - mid)) / spread };
    };
    let worst = null;
    for (let i = 0; i < hull.length; i++) {
      const a = hull[i], b = hull[(i + 1) % hull.length];
      const ex = b[0] - a[0], ez = b[1] - a[1], l = Math.hypot(ex, ez) || 1, nx = ez / l, nz = -ex / l;
      let lo = Infinity, hi = -Infinity;
      for (const c of base) { const v = L.xOf(c.cx) * nx + L.zOf(c.cz) * nz; lo = Math.min(lo, v); hi = Math.max(hi, v); }
      if (tall < 1.5 * (hi - lo + CELL)) continue;
      const now = edgeOf(under, mx, mz, nx, nz), built = edgeOf(base, was.x / was.n, was.z / was.n, nx, nz);
      if (now.more < 1.05) continue;
      // The rooms at the edge, and what has been shot off them already.
      let share = 0, n = 0;
      for (const c of under) {
        if ((L.xOf(c.cx) + 2 - mx) * nx + (L.zOf(c.cz) + 2 - mz) * nz < now.edge - 1.5 * CELL) continue;
        n++; share += c.hp[k] < 0 ? 1 : Math.max(0, c.hp[k]) / L.strength(c, k);
      }
      const load = ((over.length / under.length) * now.more) / ((was.n / base.length) * built.more);
      const much = load / (under[0].house.stuff.bears * (0.45 + 0.55 * (share / n)));
      if (much > 1 && (!worst || much > worst.much)) worst = { much, nx, nz };
    }
    if (!worst) return null;
    // It turns about a line just behind its own middle, over what it crushes.
    const { nx, nz } = worst, x = mx - nx * 0.5, z = mz - nz * 0.5;
    const crush = under.filter((c) => (L.xOf(c.cx) + 2 - x) * nx + (L.zOf(c.cz) + 2 - z) * nz > -1).map((c) => [c, k]);
    return { x, z, dx: nx, dz: nz, lean: 0.05, crush };
  }
}

/** The outline some columns have together on the plan, without its dents. */
function around(cols, L) {
  const pts = [];
  for (const c of cols) {
    const x0 = L.xOf(c.cx), z0 = L.zOf(c.cz);
    pts.push([x0, z0], [x0 + CELL, z0], [x0, z0 + CELL], [x0 + CELL, z0 + CELL]);
  }
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const h = [];
    for (const p of list) {
      while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop();
      h.push(p);
    }
    h.pop();
    return h;
  };
  return [...half(pts), ...half(pts.slice().reverse())];
}

/**
 * How far a point is outside of an outline, and over which edge; null if it
 * is within it.
 */
function outside(x, z, hull) {
  let worst = null;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i], b = hull[(i + 1) % hull.length];
    const ex = b[0] - a[0], ez = b[1] - a[1], l = Math.hypot(ex, ez) || 1;
    // Left of every edge is inside, so to the right by so much is outside.
    const by = ((x - a[0]) * ez - (z - a[1]) * ex) / l;
    if (by <= 0 || (worst && by <= worst.by)) continue;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / (l * l)));
    worst = { by, x: a[0] + ex * t, z: a[1] + ez * t, dx: ez / l, dz: -ex / l };
  }
  return worst;
}
