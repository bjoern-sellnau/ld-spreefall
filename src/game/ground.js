// The street where something has gone off.
//
// The ground is a grid of large squares, 12.5 m in the middle of town and
// more outside it, so a hole eight metres across has no corner inside it to
// move. Where one is dug the ground of that tile becomes a mesh of its own,
// made from the bytes of the file the first time, and is cut finer towards
// the hole: an edge as long as asked for inside it, longer ones the further
// off they are. Whether an edge is cut depends on nothing but that edge, so
// the two triangles on either side of it agree and nothing parts.
//
// Digging moves those corners down by the same shape that the collision has
// (src/shared/crater.js), turns their normals with the slope and burns them.

import { VERTEX_STRIDE, POS_SCALE } from '../shared/constants.js';
import { craterProfile, CRATER_RIM_OUT } from '../shared/crater.js';
import { pristine } from './lattice.js';
import { Sink } from './cut.js';

/** The coarsest a hole is cut. A small one asks for finer. */
export const FINE_EDGE = 3.0;

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** How burnt the ground is round a hole: all of it in the bowl, fading out past the lip. */
export function craterBurn(x, z, site) {
  return 1 - smooth(site.craterRadius * 0.45, site.craterRadius * 1.6, Math.hypot(x - site.x, z - site.z));
}

/** How long an edge may be in the picture of a hole this size and be close enough to it. */
export function edgeFor(site) {
  return Math.max(0.7, Math.min(FINE_EDGE, site.craterRadius * Math.sqrt(0.1 / Math.max(0.05, site.depth))));
}

/**
 * The ground of a tile as a mesh of its own, from the file the first time.
 * What counts as ground is what the lattice counts as the street.
 */
export function ownGround(world, lattice, index) {
  const rec = world.tiles[index];
  if (!rec || !rec.iCount) return null;
  if (rec.ground) return rec.ground;
  const T = lattice.readTile(index);
  if (!T) return null;
  const m = pristine(rec), [ox, oz] = world.tileOrigin(index);
  const at = new Int32Array(m.vCount).fill(-1), from = new Uint8Array(m.buffer, m.vOff, m.vCount * VERTEX_STRIDE);
  const sink = new Sink(ox, 0, oz, 512);
  for (let t = 0; t < T.tris; t++) {
    if (T.whose[t] !== -2) continue;
    sink.need(3, 3);
    for (let k = 0; k < 3; k++) {
      const v = T.idx[t * 3 + k];
      if (at[v] < 0) {
        at[v] = sink.n++;
        sink.bytes.set(from.subarray(v * VERTEX_STRIDE, (v + 1) * VERTEX_STRIDE), at[v] * VERTEX_STRIDE);
      }
      sink.idx[sink.m++] = at[v];
    }
  }
  sink.low = rec.min[1];
  rec.ground = sink;
  return sink;
}

/** How far the ground of a tile can reach over its edge: a road is kept in one piece. */
const OVER = 50;

/** The tiles that have ground under a circle, of their own or reaching over from next door. */
function tilesRound(world, lattice, x, z, r) {
  const s = world.tileSize, far = r + OVER, out = [];
  const tx0 = Math.max(0, Math.floor((x - far - world.minX) / s)), tx1 = Math.min(world.nx - 1, Math.floor((x + far - world.minX) / s));
  const tz0 = Math.max(0, Math.floor((z - far - world.minZ) / s)), tz1 = Math.min(world.nz - 1, Math.floor((z + far - world.minZ) / s));
  for (let tz = tz0; tz <= tz1; tz++) {
    for (let tx = tx0; tx <= tx1; tx++) {
      const index = tz * world.nx + tx;
      if (!world.tiles[index]) continue;
      const [ox, oz] = world.tileOrigin(index);
      const own = x + r >= ox && x - r <= ox + s && z + r >= oz && z - r <= oz + s;
      if (own || reaches(world, lattice, index, x - ox, z - oz, r)) out.push(index);
    }
  }
  return out;
}

/** Whether any ground a tile keeps lies near a point, counted from its corner. */
function reaches(world, lattice, index, x, z, r) {
  const rec = world.tiles[index], T = rec.iCount ? lattice.readTile(index) : null;
  if (!T) return false;
  const m = pristine(rec), v = m.view;
  for (let t = 0; t < T.tris; t++) {
    if (T.whose[t] !== -2) continue;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let k = 0; k < 3; k++) {
      const o = m.vOff + T.idx[t * 3 + k] * VERTEX_STRIDE, a = v.getInt16(o, true) / POS_SCALE, b = v.getInt16(o + 4, true) / POS_SCALE;
      if (a < x0) x0 = a; if (a > x1) x1 = a; if (b < z0) z0 = b; if (b > z1) z1 = b;
    }
    if (x0 <= x + r && x1 >= x - r && z0 <= z + r && z1 >= z - r) return true;
  }
  return false;
}

/** A corner halfway between two, with everything on it. */
function halfway(sink, a, b) {
  sink.need(1, 0);
  const v = sink.view, p = a * VERTEX_STRIDE, q = b * VERTEX_STRIDE, o = sink.n * VERTEX_STRIDE;
  sink.bytes.copyWithin(o, p, p + VERTEX_STRIDE);
  for (const k of [0, 2, 4]) v.setInt16(o + k, Math.round((v.getInt16(p + k, true) + v.getInt16(q + k, true)) / 2), true);
  for (const k of [6, 7, 8, 9]) v.setInt8(o + k, Math.round((v.getInt8(p + k) + v.getInt8(q + k)) / 2));
  for (const k of [10, 12, 18]) v.setUint16(o + k, Math.round((v.getUint16(p + k, true) + v.getUint16(q + k, true)) / 2), true);
  // The burn is in the byte of the storeys and runs smoothly like the rest.
  v.setUint8(o + 16, Math.round((v.getUint8(p + 16) + v.getUint8(q + 16)) / 2));
  return sink.n++;
}

/**
 * Cuts the ground finer round a point, in every tile it reaches.
 *
 * @param {number} radius how far out it has to be as fine as this
 * @param {number} edge the longest edge to leave there, in metres
 * @returns {number[]} the tiles that have changed
 */
export function fineGround(world, lattice, x, z, radius, edge = FINE_EDGE) {
  const changed = [];
  for (const index of tilesRound(world, lattice, x, z, radius)) {
    const g = ownGround(world, lattice, index);
    if (g && refine(g, x, z, radius, edge)) changed.push(index);
  }
  return changed;
}

function refine(g, x, z, radius, edge) {
  // In the units of the file, counted from the hole.
  const cx = (x - g.ox) * POS_SCALE, cz = (z - g.oz) * POS_SCALE, near = radius * POS_SCALE, fine = edge * POS_SCALE;
  const px = (i) => g.view.getInt16(i * VERTEX_STRIDE, true) - cx, pz = (i) => g.view.getInt16(i * VERTEX_STRIDE + 4, true) - cz;
  /** How much too long an edge is, nought or less if it may stay. */
  const over = (a, b) => {
    const ax = px(a), az = pz(a), ex = px(b) - ax, ez = pz(b) - az, l2 = ex * ex + ez * ez;
    if (l2 <= fine * fine) return 0;
    const t = Math.max(0, Math.min(1, -(ax * ex + az * ez) / l2));
    const far = Math.hypot(ax + ex * t, az + ez * t), len = Math.sqrt(l2);
    return len - (far <= near ? fine : fine + (far - near));
  };
  const half = new Map();
  const middle = (a, b) => {
    const key = a < b ? a * 1048576 + b : b * 1048576 + a;
    let m = half.get(key);
    if (m === undefined) { m = halfway(g, Math.min(a, b), Math.max(a, b)); half.set(key, m); }
    return m;
  };
  const out = [];
  let cuts = 0;
  const todo = [];
  for (let i = 0; i < g.m; i += 3) {
    todo.push(g.idx[i], g.idx[i + 1], g.idx[i + 2]);
    while (todo.length) {
      const c = todo.pop(), b = todo.pop(), a = todo.pop();
      const ab = over(a, b), bc = over(b, c), ca = over(c, a);
      if (ab <= 0 && bc <= 0 && ca <= 0) { out.push(a, b, c); continue; }
      cuts++;
      if (ab >= bc && ab >= ca) { const m = middle(a, b); todo.push(a, m, c, m, b, c); }
      else if (bc >= ca) { const m = middle(b, c); todo.push(a, b, m, a, m, c); }
      else { const m = middle(c, a); todo.push(a, b, m, m, b, c); }
    }
  }
  if (!cuts) return false;
  g.m = 0;
  g.need(0, out.length);
  g.idx.set(out);
  g.m = out.length;
  return true;
}

/**
 * Digs a hole into the picture of the ground, for good.
 *
 * @param {object} site x, z, craterRadius, depth and how much of it, level
 * @returns {number[]} the tiles that have changed
 */
export function dig(world, lattice, site) {
  const changed = [], reach = Math.max(site.craterRadius * CRATER_RIM_OUT, site.craterRadius * 1.6) + 0.5;
  const level = Math.min(1, site.level === undefined ? 1 : site.level);
  for (const index of tilesRound(world, lattice, site.x, site.z, reach)) {
    const g = ownGround(world, lattice, index);
    if (!g) continue;
    let any = false;
    for (let i = 0; i < g.n; i++) {
      const o = i * VERTEX_STRIDE, v = g.view;
      const x = v.getInt16(o, true) / POS_SCALE + g.ox, z = v.getInt16(o + 4, true) / POS_SCALE + g.oz;
      if (Math.abs(x - site.x) > reach || Math.abs(z - site.z) > reach) continue;
      const burn = Math.round(craterBurn(x, z, site) * 255);
      if (burn > v.getUint8(o + 16)) { v.setUint8(o + 16, burn); any = true; }
      // Nothing under the force field moves.
      if (world.shielded && world.shielded(x, z)) continue;
      const by = craterProfile(x, z, site, level);
      if (!by) continue;
      any = true;
      const y = v.getInt16(o + 2, true) + Math.round(by * POS_SCALE);
      v.setInt16(o + 2, y, true);
      g.low = Math.min(g.low, y / POS_SCALE);
      // With the slope, on top of the one it had.
      const e = 0.25, ny = Math.max(20, v.getInt8(o + 7));
      const dx = (craterProfile(x + e, z, site, level) - craterProfile(x - e, z, site, level)) / (2 * e);
      const dz = (craterProfile(x, z + e, site, level) - craterProfile(x, z - e, site, level)) / (2 * e);
      const nx = v.getInt8(o + 6) / ny - dx, nz = v.getInt8(o + 8) / ny - dz, l = Math.hypot(nx, 1, nz);
      v.setInt8(o + 6, Math.round((nx / l) * 127)); v.setInt8(o + 7, Math.round(127 / l)); v.setInt8(o + 8, Math.round((nz / l) * 127));
    }
    if (any) changed.push(index);
  }
  return changed;
}
