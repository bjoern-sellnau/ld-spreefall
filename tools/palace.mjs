// What a palace is put together from: fronts that follow the outline of the
// building, storey by storey and window by window, porches one walks up to,
// domes on their drums, parapets.
//
// The outline is the surveyed one. A builder that puts its own rectangle there
// has a corner of the building stand in the street, so nothing in here asks for
// more than the ring: every side of it that is long enough gets its windows,
// and every one gets the mouldings.
//
// All of it is made by a Mason (tools/masonry.mjs) and in the frame of one: x to
// the right for whoever stands in front, y up, z out towards them.

import { triangulate } from './earcut.mjs';
import { MAT, DRESS } from '../src/shared/constants.js';
import { Mason, steps, arc, facing, looking } from './masonry.mjs';
import { ringArea } from './geometry.mjs';

const { rect } = Mason;
const TAU = Math.PI * 2, RAD = Math.PI / 180;

/** The outline as the builder has it, and the way round that Mason.run wants. */
export function outline(m, ring) {
  const line = ring.map((p) => m.own(p));
  let area = 0;
  for (let i = 0, j = line.length - 1; i < line.length; j = i++) area += line[j][0] * line[i][1] - line[i][0] * line[j][1];
  return tidy(area < 0 ? line.reverse() : line);
}

/** Without the points that nobody can tell from a straight wall: a longer one may have a little more of a bend. */
export function tidy(points) {
  const line = points.slice();
  for (let again = true; again && line.length > 4;) {
    again = false;
    for (let i = 0; i < line.length && line.length > 4; i++) {
      const a = line[(i + line.length - 1) % line.length], p = line[i], b = line[(i + 1) % line.length];
      const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1e-6;
      const off = Math.abs((p[0] - a[0]) * dz - (p[1] - a[1]) * dx) / l;
      const long = Math.min(Math.hypot(p[0] - a[0], p[1] - a[1]), Math.hypot(p[0] - b[0], p[1] - b[1])) > 8;
      if (off < (long ? 0.2 : 0.12) || Math.hypot(p[0] - b[0], p[1] - b[1]) < 0.25) { line.splice(i, 1); again = true; i--; }
    }
  }
  return line;
}

/** Every side of it: how long, where its middle is, and which way it looks. */
export function sidesOf(line) {
  return line.map((a, i) => {
    const b = line[(i + 1) % line.length], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1e-6;
    return { i, l, x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, nx: dz / l, nz: -dx / l, deg: Math.atan2(dz, -dx) / RAD };
  });
}

/** A place on a side, so far right of its middle: where that is in the plan. */
export const onSide = (s, x) => [s.x + x * s.nz, s.z - x * s.nx];

/** How far out to the front the plan goes at x. */
export function frontAt(line, x) {
  let far = -Infinity;
  for (let i = 0, j = line.length - 1; i < line.length; j = i++) {
    const [ax, az] = line[j], [bx, bz] = line[i];
    if ((ax - x) * (bx - x) > 0) continue;
    far = Math.max(far, Math.abs(bx - ax) < 1e-6 ? Math.max(az, bz) : az + (bz - az) * (x - ax) / (bx - ax));
  }
  return far;
}

/** From where to where the plan goes at z, in the piece that x is in; null if x is not in it there. */
export function across(line, z, x = 0) {
  const at = [];
  for (let i = 0, j = line.length - 1; i < line.length; j = i++) {
    const [ax, az] = line[j], [bx, bz] = line[i];
    if ((az > z) !== (bz > z)) at.push(ax + (bx - ax) * (z - az) / (bz - az));
  }
  at.sort((a, b) => a - b);
  for (let i = 0; i + 1 < at.length; i += 2) if (at[i] <= x && at[i + 1] >= x) return [at[i], at[i + 1]];
  return null;
}

/** The plan without what lies in front of z. */
export function cutAt(line, z) {
  const kept = [];
  line.forEach((a, i) => {
    const b = line[(i + 1) % line.length], in_ = a[1] <= z, out = b[1] <= z;
    if (in_) kept.push(a);
    if (in_ !== out) kept.push([a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]), z]);
  });
  // Of what lies on the cut only the ends of every piece of it, whichever way it
  // goes there: what goes back a hand's breadth on the way is not a corner.
  const on = (q) => Math.abs(q[1] - z) < 0.01;
  for (let i = 0; i < kept.length;) {
    const n = kept.length, a = kept[(i + n - 1) % n], p = kept[i], b = kept[(i + 1) % n];
    if (n > 3 && ((on(a) && on(p) && on(b)) || Math.hypot(p[0] - b[0], p[1] - b[1]) < 0.02)) { kept.splice(i, 1); i = Math.max(0, i - 1); } else i++;
  }
  return kept;
}

/**
 * The plan with a straight front where a porch will stand. On the map the porch
 * and its stairs may or may not be part of the outline: if they are, they are cut
 * off where the house begins, which is where the plan is at least `broad` wide,
 * and the wall there is one piece from `-wide` to `wide`, if that is asked for.
 *
 * @returns {{line: number[][], z: number, out: number}} the plan, where its wall
 *   is, and how far whatever was cut off stood out of it
 */
export function flush(line, broad, wide = 0, x = 0) {
  const far = Math.max(...line.map((p) => p[1]));
  let z = far;
  for (let t = far - 0.05; t > far - 40; t -= 0.1) { const s = across(line, t, x); if (s && s[1] - s[0] >= broad) { z = t; break; } }
  // The wall as it was drawn is not quite straight, nor does it run quite level:
  // its corners are those near z in there, and the far end of a side of it as well.
  const [a, b] = across(line, z - 0.02, x) || [-wide, wide], n = line.length, close = (p) => Math.abs(p[1] - z) < 0.6;
  const wall = line.map((p, i) => close(p) && [p, line[(i + 1) % n], line[(i + n - 1) % n]].some((q) => close(q) && q[0] > a - 0.6 && q[0] < b + 0.6));
  z = Math.max(z, ...line.filter((_, i) => wall[i]).map((p) => p[1]));
  const out = far - z, pts = cutAt(line.map((p, i) => (wall[i] ? [p[0], z] : p)), z), cut = [];
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length], dir = Math.sign(q[0] - p[0]);
    cut.push(p);
    if (!wide || Math.abs(p[1] - z) > 0.01 || Math.abs(q[1] - z) > 0.01 || (p[0] - x) * (q[0] - x) > 0) return;
    for (const t of [x - wide * dir, x + wide * dir]) if ((t - p[0]) * dir > 0.3 && (q[0] - t) * dir > 0.3) cut.push([t, z]);
  });
  return { line: cut, z, out };
}

/**
 * The plan with one straight wall at z from `-half` to `half`: what stands out of
 * it there is cut off, and what stands out of the front further along is left.
 * `wide` is as in flush.
 */
export function level(line, z, half, wide) {
  const kept = tidy(line.filter(([x, q]) => !(Math.abs(x) < half && q > z + 0.3)).map((p) => (p[1] > 0 && Math.abs(p[1] - z) < 0.6 ? [p[0], z] : p))), cut = [];
  kept.forEach((p, i) => {
    const q = kept[(i + 1) % kept.length], dir = Math.sign(q[0] - p[0]);
    cut.push(p);
    if (p[1] !== z || q[1] !== z || p[0] * q[0] > 0) return;
    for (const t of [-wide * dir, wide * dir]) if ((t - p[0]) * dir > 0.3 && (q[0] - t) * dir > 0.3) cut.push([t, z]);
  });
  return cut;
}

/**
 * The middles of the bays of a side, and the lines between them. `narrow`: a side
 * at least this long has one even if it is too short for a whole one, which is
 * what a front that goes round in short sides wants.
 */
export function baysOf(l, bay, edge, narrow = Infinity) {
  const small = l < 2 * edge + bay * 0.6;
  if (small && l >= narrow) edge = Math.min(edge, l * 0.08);
  const n = small && l < narrow ? 0 : Math.max(1, Math.round((l - 2 * edge) / bay)), wide = n ? (l - 2 * edge) / n : 0;
  return {
    n, wide,
    at: Array.from({ length: n }, (_, i) => -l / 2 + edge + wide * (i + 0.5)),
    between: Array.from({ length: n + 1 }, (_, i) => -l / 2 + edge + wide * i),
  };
}

/** A window, with what most of them have. Its bars are the shader's: one does not climb up to them. */
export const sash = (x, y, w, h, o = {}) => ({ x, y, w, h, fill: MAT.GLASS, deep: 0.4, rim: 0.2, plain: true, sill: true, ...o });

/**
 * The walls all the way round, storey by storey.
 *
 * @param {object[]} storeys `y0`, `y1`; `hole(x, side, i, n, wide)`: what is in a
 *   bay of it, one opening or several or none; `own(side)`: or all that is in a
 *   side; `dress`, `mark`, `ao`; `hide(side)`: a side nobody sees this storey of
 * @param {object} o `bay`: how far from one window to the next, `edge`: how far
 *   the first one is from a corner, `narrow`: as in baysOf, `skip(side)`: a side
 *   without windows
 * @returns {{i: number, x: number, y: number, h: number, half: number}[]} all the
 *   openings there are in them now, each with the number of its side and half of
 *   how wide it is with the band round it: see `moulded`
 */
export function walls(m, line, storeys, { bay, edge = 1.2, narrow, skip = () => false, mat = MAT.SANDSTONE } = {}) {
  const cut = [];
  for (const side of sidesOf(line)) {
    if (side.l < 0.05) continue;
    const b = baysOf(side.l, bay, edge, narrow);
    m.at(side.x, 0, side.z, side.deg, () => {
      for (const s of storeys) {
        if (s.hide && s.hide(side)) continue;
        const own = m.fine && s.own ? s.own(side) : null, o = { ao: s.ao ?? 235 }, end = side.l / 2;
        const put = (x0, x1, holes) => {
          m.of(s.mat ?? mat, s.dress ?? DRESS.ASHLAR, s.mark ?? 0).wall(x0, x1, s.y0, s.y1, 0, holes, o);
          for (const q of holes) cut.push({ i: side.i, x: q.x, y: q.y, h: q.h, half: q.w / 2 + (q.rim ?? 0) * 0.9 });
        };
        const holes = !own && m.fine && s.hole && !skip(side) ? b.at.map((x, i) => [s.hole(x, side, i, b.n, b.wide) || []].flat()) : [];
        if (own || !holes.some((h) => h.length)) { put(-end, end, own || []); continue; }
        // Bay by bay, and what has no window in it all in one.
        let from = -end;
        holes.forEach((h, i) => {
          if (!h.length) return;
          if (b.between[i] > from + 0.02) put(from, b.between[i], []);
          put(b.between[i], b.between[i + 1], h);
          from = b.between[i + 1];
        });
        if (from < end - 0.02) put(from, end, []);
      }
    });
  }
  return cut;
}

/**
 * What runs round those walls: the foot of them, a band between two storeys. It
 * stops on either side of a door it would run across, and has an end there.
 *
 * @param {number[][][][]} profiles one or more of them, each as for Mason.run
 * @param {object[]} cut what `walls` said there is in them
 * @param {(nx: number, nz: number, side: object) => boolean} [only] the sides that have it
 */
export function moulded(m, line, profiles, cut, only = () => true) {
  const sides = sidesOf(line);
  for (const profile of profiles) {
    const at = profile.flat(), low = Math.min(...at.map((p) => p[1])), high = Math.max(...at.map((p) => p[1]));
    const end = [[0, low], ...at, [0, high]].filter((p, k, all) => !k || Math.hypot(p[0] - all[k - 1][0], p[1] - all[k - 1][1]) > 0.005);
    const more = [], has = [];
    for (const s of sides) {
      const on = only(s.nx, s.nz, s), e = s.l / 2, gaps = [];
      more.push(line[s.i]); has.push(on);
      if (!on) continue;
      // Along a side of the plan one gets from its right end to its left one.
      for (const q of cut.filter((c) => c.i === s.i && c.y < high - 0.03 && c.y + c.h > low + 0.03).sort((a, b) => b.x + b.half - a.x - a.half)) {
        const last = gaps.at(-1);
        if (last && q.x + q.half > last[1] - 0.05) last[1] = Math.min(last[1], q.x - q.half); else gaps.push([q.x + q.half, q.x - q.half]);
      }
      for (const [a, b] of gaps) {
        if (a < e - 0.02) { more.push(onSide(s, a)); has.push(false); } else has[has.length - 1] = false;
        if (b > 0.02 - e) { more.push(onSide(s, b)); has.push(true); }
        m.at(s.x, 0, s.z, s.deg, () => {
          for (const [x, way] of [[a, -1], [b, 1]]) if (Math.abs(x) < e - 0.02) m.face(end.map(([o, y]) => [x, y, o]), [way, 0, 0], 200);
        });
      }
    }
    m.run(more, profile, { only: (nx, nz, i) => has[i] });
  }
  return m;
}

/** A profile that starts so much further out. */
export const standing = (profile, by) => profile.map((s) => s.map(([o, y, ao]) => [o + by, y, ao]));

/** The courts of a house, open to the sky. One looks into them from the air at most, so there is little on their walls. */
export function courts(m, holes, top, rows, { bay = 5.6, edge = 1.2, wide = 1.9, mat = MAT.SANDSTONE } = {}) {
  for (const ring of holes) {
    m.of(mat, DRESS.CARVED).run(ring, cornice(top - 1, 1, 0.35, 0.8), { court: true });
    walls(m, ring, [{ y0: -1.6, y1: top - 0.95, mat, hole: (x) => rows.map(([y, h]) => sash(x, y, wide, h, { rim: 0, sill: false })) }], { bay, edge });
  }
  return m;
}

/** What lies on columns that stand half in a wall: its underside from there to where it begins, and then itself. */
export const onHalf = (profile, y, by) => [[[0, y, 130], [by, y, 165]], ...standing(profile, by)];

/** Half a column against a wall at z 0, on a block and with a head like a basket of leaves. */
export function half(m, x, y, z, { h, r, sides = 6 }) {
  const keep = [m.mat, m.dress, m.mark], top = r * 0.86, head = r * 2.0, low = r * 0.95, turn = { from: 0, to: 180 };
  m.of(keep[0], DRESS.CARVED).block(x, y + h - r * 0.32, z + r * 0.55, r * 2.7, r * 0.32, r * 1.8, { no: 'k', under: 170 });
  m.turned(x, y + h - head, z, [[[top * 1.03, 0, 170], [top * 1.06, head * 0.34, 200], [top * 1.30, head * 0.62, 180], [top * 1.55, head * 0.86, 200]]], sides, turn);
  m.of(keep[0], DRESS.DRUM).turned(x, y + low, z, [[[r, 0], [r * 0.97, (h - head - low) * 0.42], [top, h - head - low]]], sides, turn);
  m.of(keep[0], DRESS.CARVED).turned(x, y + r * 0.40, z, [[[r * 1.26, 0], [r * 1.26, r * 0.28], [r, r * 0.56, 190]]], sides, turn);
  m.block(x, y - 0.02, z + r * 0.6, r * 2.6, r * 0.42, r * 1.7, { no: 'k' });
  return m.of(...keep);
}

/** A flat one: a strip of the wall that stands out, with a foot and a head. */
export function pilaster(m, x, y, z, { h, w, d = 0.16, head = w * 0.9 }) {
  const keep = [m.mat, m.dress, m.mark];
  m.of(keep[0], DRESS.CARVED).block(x, y + h - head * 0.16, z + d * 0.9, w * 1.32, head * 0.16, d * 1.8, { no: 'k', under: 170 });
  m.face([[x - w * 0.5, y + h - head, z + d], [x + w * 0.5, y + h - head, z + d], [x + w * 0.64, y + h - head * 0.16, z + d * 1.7], [x - w * 0.64, y + h - head * 0.16, z + d * 1.7]], [0, 0, 1], [185, 185, 205, 205]);
  m.of(keep[0], DRESS.ASHLAR).block(x, y + w * 0.35, z + d / 2, w, h - head - w * 0.35, d, { no: 'tbk' });
  m.of(keep[0], DRESS.CARVED).block(x, y, z + d * 0.8, w * 1.22, w * 0.35, d * 1.6, { no: 'k', under: 160 });
  return m.of(...keep);
}

/** Whatever stands against a front, bay by bay: make(x, side, i, n) with the wall at z 0. */
export function along(m, line, { bay, edge = 1.2, narrow, skip = () => false, least = 0 }, make) {
  for (const side of sidesOf(line)) {
    if (skip(side)) continue;
    const b = baysOf(side.l, bay, edge, narrow);
    if (b.n <= least) continue;
    m.at(side.x, 0, side.z, side.deg, () => make(b, side));
  }
  return m;
}

/** A cornice from height y on: `h` high, standing out so far, and flat on top for `back` metres. */
export const cornice = (y, h, out, back = 0.5) => [
  [[0, y, 190], [out * 0.10, y + h * 0.10], [out * 0.20, y + h * 0.24, 200]],
  [[out * 0.20, y + h * 0.24, 140], [out * 0.86, y + h * 0.31, 170]],
  [[out * 0.86, y + h * 0.31], [out * 0.86, y + h * 0.66]],
  [[out * 0.86, y + h * 0.66], [out * 0.90, y + h * 0.76], [out, y + h]],
  [[out, y + h], [-back, y + h + 0.05]],
];

/** The three parts that lie on columns: the beam in two steps, the frieze, the cornice. */
export const entablature = (y, h, out, back = 0.5) => [
  [[0, y], [0, y + h * 0.13]], [[0, y + h * 0.13, 190], [h * 0.03, y + h * 0.13, 190]],
  [[h * 0.03, y + h * 0.13], [h * 0.03, y + h * 0.27]], [[h * 0.03, y + h * 0.27, 200], [h * 0.07, y + h * 0.30], [h * 0.07, y + h * 0.33]],
  [[h * 0.07, y + h * 0.33], [0, y + h * 0.34]], [[0, y + h * 0.34, 215], [0, y + h * 0.62, 200]],
  ...cornice(y + h * 0.62, h * 0.38, out, back),
];

/** A band between two storeys. */
export const band = (y, h = 0.4, out = 0.18) => [
  [[0, y, 180], [out, y + h * 0.16, 190]], [[out, y + h * 0.16], [out, y + h * 0.72]], [[out, y + h * 0.72], [0, y + h, 235]],
];

/** The foot of a wall. */
export const foot = (h, out = 0.25) => [[[out, 0, 190], [out, h * 0.86]], [[out, h * 0.86], [0, h]]];

/** Stones with deep joints between them, as a ground floor has them. */
export const rusted = (y0, y1, high = 0.72, out = 0.10) => {
  const n = Math.max(1, Math.round((y1 - y0) / high)), h = (y1 - y0) / n;
  return Array.from({ length: n }, (_, i) => [[0, y0 + h * i, 120], [out, y0 + h * i + 0.05, 220], [out, y0 + h * (i + 1) - 0.05], [0, y0 + h * (i + 1), 140]]);
};

/** The plan, moved in or out by so much along every side of it. */
export function inset(line, by) {
  const s = sidesOf(line), n = line.length;
  return line.map((p, i) => {
    const a = s[(i + n - 1) % n], b = s[i], k = Math.max(0.35, 1 + a.nx * b.nx + a.nz * b.nz);
    return [p[0] - (a.nx + b.nx) / k * by, p[1] - (a.nz + b.nz) / k * by];
  });
}

/** A flat roof inside the parapet, or the floor of a terrace. */
export function lid(m, line, y, mat = MAT.CONCRETE, holes = [], dress = DRESS.ASHLAR) {
  const { verts, indices } = triangulate(line, holes), keep = [m.mat, m.dress, m.mark];
  m.of(mat, dress);
  const ids = verts.map((p) => m.corner(p[0], y, p[1], 0, 1, 0, p[0] + 300, p[1] + 300, 255));
  for (let i = 0; i < indices.length; i += 3) m.seen(ids[indices[i]], ids[indices[i + 1]], ids[indices[i + 2]]);
  return m.of(...keep);
}

/**
 * What runs round the edge of a roof: a rail on balusters between blocks, or a
 * plain wall. The balusters are cut out of a flat strip by the shader, which
 * nobody can tell from down there and saves twenty triangles for each of them.
 */
export function parapet(m, ring, y, h, { thick = 0.42, open = true, every = 6, hide = () => false, court = false } = {}) {
  let area = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) area += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  const line = (area < 0) !== court ? ring.slice().reverse() : ring;
  const inner = inset(line, thick), keep = [m.mat, m.dress, m.mark], only = (nx, nz, i) => !hide(i);
  m.of(keep[0], DRESS.CARVED);
  if (!open || !m.fine) {
    m.run(line, [[[0, y], [0, y + h * 0.84]], [[0, y + h * 0.84, 200], [0.09, y + h * 0.86]], [[0.09, y + h * 0.86], [0.09, y + h]], [[0.09, y + h], [-thick, y + h]]], { only, court });
    behind(m, inner, y - 0.1, y + h, hide);
    return m.of(...keep);
  }
  m.run(line, [[[0, y], [0, y + h * 0.18]], [[0, y + h * 0.18], [-thick, y + h * 0.19, 190]], [[-thick, y + h * 0.80, 130], [0.06, y + h * 0.82, 170]], [[0.06, y + h * 0.82], [0.06, y + h]], [[0.06, y + h], [-thick, y + h]]], { only, court });
  behind(m, inner, y - 0.1, y + h * 0.19, hide); behind(m, inner, y + h * 0.80, y + h, hide);
  const mid = inset(line, thick * 0.45);
  for (const side of sidesOf(mid)) {
    if (hide(side.i)) continue;
    const n = Math.max(1, Math.round(side.l / every)), v0 = y + h * 0.18, v1 = y + h * 0.82;
    m.at(side.x, 0, side.z, side.deg, () => {
      m.of(keep[0], DRESS.CARVED);
      for (let i = 0; i <= n; i++) if (i < n || side.l > 1) m.block(-side.l / 2 + side.l * i / n, y, 0, thick * 1.6, h * 1.04, thick * 1.3, { no: 'b' });
      m.of(keep[0], DRESS.CARVED, 1);
      for (const f of [1, -1]) {
        const ids = [[-1, v0, 0], [1, v0, 0], [1, v1, 1], [-1, v1, 1]].map(([e, v, t]) => m.corner(e * side.l / 2, v, 0.02 * f, 0, 0, f, 200 + e * side.l / 2, t, 200));
        m.seen(ids[0], ids[1], ids[2]); m.seen(ids[0], ids[2], ids[3]);
      }
    });
  }
  return m.of(...keep);
}

/** The inside of a parapet: a wall that looks at the middle of the plan. */
function behind(m, line, y0, y1, hide) {
  for (const s of sidesOf(line)) if (!hide(s.i)) m.at(s.x, 0, s.z, s.deg + 180, () => m.face([[-s.l / 2, y0, 0], [s.l / 2, y0, 0], [s.l / 2, y1, 0], [-s.l / 2, y1, 0]], [0, 0, 1], 215));
}

/**
 * Steps up to a floor. The top one ends at z0 and y, and they come down along z.
 * One can walk up them: every step is in the collision, and the floor behind
 * them as well if it is to be stood on (`back`: how far it goes).
 *
 * @param {number} [o.from] what they stand on, if that is not the ground
 * @returns {{solid: number[][][], tops: number[], out: number}} rings in the
 *   city and how high each is, and where the lowest step ends
 */
export function flight(m, { x = 0, w, y, z0, from = 0, back = 0, tread = 0.34, rise = 0.165, cheek = 0, sides = true, mat = MAT.SANDSTONE }) {
  const n = Math.max(1, Math.round((y - from) / rise)), r = (y - from) / n, rings = [], tops = [], keep = [m.mat, m.dress, m.mark];
  m.of(mat, DRESS.CARVED);
  const x0 = x - w / 2, x1 = x + w / 2, many = m.fine ? n : Math.min(n, 4), out = z0 + tread * (n - 1);
  for (let i = 0; i < many; i++) {
    const k = n / many, top = y - r * k * i, z = z0 + tread * k * i;
    m.face([[x0, top - r * k, z], [x1, top - r * k, z], [x1, top, z], [x0, top, z]], [0, 0, 1], [175, 175, 245, 245]);
    if (i + 1 < many) m.face([[x0, top - r * k, z], [x1, top - r * k, z], [x1, top - r * k, z + tread * k], [x0, top - r * k, z + tread * k]], [0, 1, 0], [205, 205, 255, 255]);
    if (sides) for (const s of [-1, 1]) m.face([[x + s * w / 2, -0.4, z0 - back], [x + s * w / 2, -0.4, z], [x + s * w / 2, top, z], [x + s * w / 2, top, z0 - back]].map((p, q) => (q < 2 ? [p[0], top - r * k - (i + 1 === many ? 1.2 : 0), p[2]] : p)), [s, 0, 0], 225);
  }
  m.face([[x0, -1.2, out], [x1, -1.2, out], [x1, y - r * n, out], [x0, y - r * n, out]], [0, 0, 1], 175);
  for (let i = 0; i < n; i++) { rings.push(m.plan(rect(x0, x1, z0 - back, z0 + tread * i))); tops.push(y - r * i); }
  if (back > 0) {
    m.face([[x0, y, z0 - back], [x1, y, z0 - back], [x1, y, z0], [x0, y, z0]], [0, 1, 0]);
    // A floor is only a floor near an edge of it, so there is one every half metre.
    for (let z = z0 - 0.5; z > z0 - back + 0.2; z -= 0.5) { rings.push(m.plan([[x0, z], [x1, z]])); tops.push(y); }
  }
  if (cheek > 0) for (const s of [-1, 1]) {
    // The walls it runs between, which end as a block somebody could stand on.
    // The higher they are the more of them.
    const cx = x + s * (w / 2 + cheek / 2), many_ = y - from > 3 ? 2 : 1;
    for (let i = 0; i < many_; i++) {
      const a = i ? z0 + (out - z0) * 0.42 : z0 - back, b = i + 1 === many_ ? out + 0.5 : z0 + (out - z0) * 0.42, top = i ? from + (y - from) * 0.56 : y;
      m.of(mat, DRESS.ASHLAR).block(cx, -1.2, (a + b) / 2, cheek, top + 1.32, b - a, { no: 'b' });
      m.of(mat, DRESS.CARVED).block(cx, top + 0.12, (a + b) / 2, cheek + 0.16, 0.16, b - a + 0.16, { under: 170 });
      rings.push(m.plan(rect(cx - cheek / 2, cx + cheek / 2, a, b))); tops.push(top + 0.28);
    }
  }
  m.of(...keep);
  return { solid: rings, tops, out };
}

/**
 * A porch before a wall that stands at z 0: columns in a row, what lies on them,
 * a ceiling between, and a gable over that.
 *
 * @param {object} o `at`: where along the wall the columns stand, `z`: how far
 *   out, `y`: the floor they stand on, `h`: how high they are, `r`, `order`,
 *   `flutes`; `beam`: how high the entablature is, `out`: how far its cornice
 *   stands out; `rise`: the gable, 0 for none; `over`: how far its roof goes on
 *   over the one of the house; `rows`: more columns behind them, by z; `lean`:
 *   with fewer triangles; `field(m, y, wide, rise)`: what is carved in the gable; `frieze(m, y, h, z)`
 * @returns what the collision wants: `solid` rings and the `over` ones
 */
export function portico(m, { at, z, y, h, r, order = 'corinthian', flutes = 20, beam = 2.4, out = 0.8, rise = 0, rows = [], lean = false, back = 0, over: far = 3, roof = MAT.COPPER, field = null, frieze = null, lip = null }) {
  const x0 = at[0] - r * 1.15, x1 = at[at.length - 1] + r * 1.15, top = y + h, front = z + r * 1.05, keep = [m.mat, m.dress, m.mark];
  const plan = rect(x0, x1, -back, front), mid = (x0 + x1) / 2;
  m.of(keep[0]).run(plan, entablature(top, beam, out, 0.6), { only: (nx, nz) => nz > -0.5 });
  m.of(keep[0]).face(rect(x0, x1, -back, front).map(([a, b]) => [a, top, b]), [0, -1, 0], 150);
  if (m.fine) {
    // Fields sunk in the ceiling, one from column to column.
    m.of(keep[0], DRESS.CARVED);
    const deep = z - r - 0.4;
    if (deep > 1.4 && !rows.length) for (let i = 0; i + 1 < at.length; i++) m.coffer(at[i] + r, at[i + 1] - r, 0.3, deep, top - 0.02, 0.35, 0.22);
    m.of(keep[0]);
  }
  for (const q of [z, ...rows]) for (const x of at) m.column(x, y, q, { h, r, order, flutes: m.fine ? flutes : 0, lean, rows: lean ? 1 : 2, sides: lean ? 12 : 14 });
  if (frieze) frieze(m, top + beam * 0.36, beam * 0.24, front + 0.005);
  const solid = [z, ...rows].flatMap((q) => at.map((x) => m.round(x, q, r * 1.25)));
  const over = [{ ring: m.plan(plan), from: top, to: top + beam }];
  if (rise > 0) {
    const l = lip ?? out + 0.05, wide = x1 - x0 + 2 * l;
    m.of(keep[0]).gable(mid, top + beam, front + l, { w: wide, rise, d: front + l + back + far, lip: l, thick: beam * 0.24, roof, shut: true });
    if (field && m.fine) m.at(mid, top + beam, front + 0.01, 0, () => field(m.of(keep[0], DRESS.CARVED), wide - 2 * l, rise - 0.35));
    ridge(m, (ring, from, to) => over.push({ ring, from, to }), { x: mid, w: wide, y: top + beam, rise, z0: -back - far, z1: front });
  }
  m.of(...keep);
  return { solid, over, top };
}

/**
 * A roof, for the collision. That knows walls that stand upright and nothing
 * else, so a slope is a pile of boxes in it, each as wide as the roof is halfway
 * up the box.
 *
 * @param {(t: number) => number[][]} plan what the roof covers at so much of its height
 */
export function pile(m, put, plan, y, rise, step = 2.0) {
  const n = Math.max(1, Math.min(6, Math.round(rise / step)));
  for (let i = 0; i < n; i++) put(m.plan(plan((i + 0.5) / n)), y + rise * i / n, y + rise * (i + 1) / n);
}

/** The same for a roof with two slopes and a gable at either end. */
export function ridge(m, put, { x = 0, w, y, rise, z0, z1 }) {
  pile(m, put, (t) => rect(x - w / 2 * (1 - t), x + w / 2 * (1 - t), z0, z1), y, rise, Math.max(1.0, rise / 6));
}

/** And for what is wall either side of a round arch, up to the top of it. */
export function haunches(m, put, { x = 0, half, spring, z0, z1 }) {
  for (let i = 0; i < 3; i++) {
    const open = half * Math.sqrt(1 - ((i + 0.5) / 3) ** 2);
    for (const k of [-1, 1]) put(m.plan(rect(Math.min(x + k * open, x + k * half), Math.max(x + k * open, x + k * half), z0, z1)), spring + half * i / 3, spring + half * (i + 1) / 3);
  }
}

/**
 * A dome on its drum.
 *
 * @param {object} o `r`: of the dome; `drum`: `{h, n, r, hole(half, i), order, col, cr}`, a
 *   wall of n flat sides with an opening in each and a column at every corner;
 *   `rise`, `ribs`, `mat`; `lantern`: `{r, h, n, cap}`; `eye`: how wide the dome is
 *   open at the top, for what stands there
 * @returns {{top: number, plans: object[]}} how high the dome ends, and what the collision wants
 */
export function cupola(m, x, y, z, { r, drum = null, rise, ribs = 16, mat = MAT.COPPER, eye = 0, lantern = null, bulge = 0, turn = 0, segments = 9 }) {
  const keep = [m.mat, m.dress, m.mark], plans = [];
  let foot_ = y;
  m.at(x, 0, z, turn, () => {
    if (drum) {
      const n = drum.n, R = drum.r ?? r + 0.4, half = R * Math.tan(Math.PI / n), corner = R / Math.cos(Math.PI / n);
      const ring = (k) => Array.from({ length: n }, (_, i) => [Math.sin((i + 0.5) / n * TAU) * (corner + k), Math.cos((i + 0.5) / n * TAU) * (corner + k)]);
      const cap = drum.cap ?? 1.4;
      m.of(keep[0]).run(ring(drum.order ? (drum.out ?? 1.1) : 0), entablature(y + drum.h - cap, cap, cap * 0.45, 3));
      if (drum.order) m.of(keep[0]).face(ring(drum.out ?? 1.1).map(([a, b]) => [a, y + drum.h - cap, b]), [0, -1, 0], 150);
      for (let i = 0; i < n; i++) {
        const a = (i + 0.5) / n * TAU, far = corner + (drum.out ?? 1.1) - (drum.cr ?? 0.4) * 1.3;
        if (drum.order) m.column(Math.sin(a) * far, y + (drum.base ?? 0), Math.cos(a) * far, { h: drum.h - cap - (drum.base ?? 0), r: drum.cr ?? 0.4, order: drum.order, flutes: m.fine ? drum.flutes ?? 0 : 0, sides: 10, rows: 1, lean: true });
      }
      if (drum.order && drum.base) m.of(keep[0]).run(ring(drum.out ?? 1.1), [[[0, y], [0, y + drum.base]], [[0, y + drum.base], [-(drum.out ?? 1.1) - 0.3, y + drum.base, 200]]]);
      for (let i = 0; i < n; i++) m.at(0, 0, 0, i * 360 / n, () => m.of(keep[0], DRESS.ASHLAR).wall(-half, half, y, y + drum.h, R, m.fine && drum.hole ? [drum.hole(half, i)].flat().filter(Boolean) : [], { ao: 215 }));
      foot_ = y + drum.h;
      // The wall of it, and if columns stand round it those, what they stand on and the beam they carry.
      plans.push({ ring: m.plan(ring(0)), from: y, to: foot_ });
      if (drum.order) {
        const out = corner + (drum.out ?? 1.1), far = out - (drum.cr ?? 0.4) * 1.3;
        plans.push({ ring: m.round(0, 0, out, 16), from: foot_ - cap, to: foot_ }, { ring: m.round(0, 0, out, 16), from: y, to: y + (drum.base ?? 0.3) });
        for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * TAU; plans.push({ ring: m.round(Math.sin(a) * far, Math.cos(a) * far, (drum.cr ?? 0.4) * 1.15, 5), from: y, to: foot_ - cap }); }
      }
    }
    // The skin of it, and then its ribs.
    const n = m.fine ? segments : 5, sides = m.fine ? Math.max(24, ribs) : 14, close = Math.acos(Math.min(1, eye / r));
    const at = (t) => { const a = t * close; return [Math.cos(a) * r * (1 + bulge * Math.sin(a * 2)), foot_ + Math.sin(a) / Math.sin(close) * rise]; };
    const curve = Array.from({ length: n + 1 }, (_, i) => at(i / n));
    m.of(mat, DRESS.CARVED).turned(0, 0, 0, [curve], sides);
    if (m.fine && ribs) {
      const wide = r * Math.PI / ribs * 0.16, out = r * 0.018 + 0.06;
      for (let i = 0; i < ribs; i++) {
        m.at(0, 0, 0, (i + 0.5) * 360 / ribs, () => {
          // A strip that stands out of the skin: its back and its two flanks.
          const edge = curve.map(([q, h], k) => {
            const [a, b] = [curve[Math.max(0, k - 1)], curve[Math.min(n, k + 1)]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
            const e = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l], w = wide * (0.35 + 0.65 * q / r);
            return { q, h, e, w };
          });
          for (const [s0, s1, k0, k1, nx] of [[-1, 1, 1, 1, 0], [-1, -1, 0, 1, -1], [1, 1, 1, 0, 1]]) {
            m.loft(edge.map(({ q, h, e, w }) => [[s0, k0], [s1, k1]].map(([s, k]) => [s * w, h + e[1] * out * k, q + e[0] * out * k, nx, nx ? 0 : e[1], nx ? 0 : e[0], 200 + s * w, h, k ? 250 : 170])), false);
          }
        });
      }
    }
    const top = foot_ + rise;
    const slices = Math.max(2, Math.min(6, Math.round(rise / 2.2)));
    for (let i = 0; i < slices; i++) {
      const a = Math.asin((i + 0.5) / slices * Math.sin(close));
      plans.push({ ring: m.round(0, 0, Math.cos(a) * r * (1 + bulge * Math.sin(a * 2)), r > 8 ? 16 : 10), from: foot_ + rise * i / slices, to: foot_ + rise * (i + 1) / slices });
    }
    if (lantern) {
      const l = lantern, k = l.n ?? 8;
      m.of(l.mat ?? keep[0], DRESS.CARVED).turned(0, top - 0.3, 0, [[[l.r * 1.45, 0], [l.r * 1.45, 0.5]], [[l.r * 1.45, 0.5], [l.r * 0.7, 0.55]]], 16);
      m.turned(0, top + l.h, 0, [[[l.r * 0.5, -0.25, 150], [l.r * 1.25, -0.2, 180]], [[l.r * 1.25, -0.2], [l.r * 1.3, 0.1]], [[l.r * 1.3, 0.1], [l.r * 0.9, 0.15]]], 16);
      if (m.fine) for (let i = 0; i < k; i++) m.plain(Math.sin((i + 0.5) / k * TAU) * l.r, top + 0.2, Math.cos((i + 0.5) / k * TAU) * l.r, l.h - 0.4, l.r * 0.13, l.r * 0.11, 6);
      m.of(MAT.METAL, DRESS.CARVED).turned(0, top + 0.2, 0, [[[l.r * 0.72, 0, 150], [l.r * 0.72, l.h - 0.4, 130]]], 8);
      const cap = l.cap ?? l.r * 1.3;
      m.of(mat, DRESS.CARVED).turned(0, top + l.h + 0.12, 0, [Array.from({ length: 6 }, (_, i) => { const a = i / 5 * Math.PI / 2; return [Math.cos(a) * l.r * 1.12 + 0.02, Math.sin(a) * cap]; })], 14);
      plans.push({ ring: m.round(0, 0, l.r * 1.3, 8), from: top, to: top + l.h + cap });
    }
  });
  m.of(...keep);
  return { top: foot_ + rise, foot: foot_, crown: foot_ + rise + (lantern ? lantern.h + 0.12 + (lantern.cap ?? lantern.r * 1.3) : 0), plans };
}

/** A ball and a cross on it, gilded: its foot at y, so high in all. */
export function cross(m, x, y, z, h, mat = MAT.GOLD) {
  const keep = [m.mat, m.dress, m.mark], r = h * 0.13, t = h * 0.035;
  m.of(mat, DRESS.CARVED).turned(x, y, z, [Array.from({ length: 7 }, (_, i) => { const a = (i / 6 - 0.5) * Math.PI; return [Math.cos(a) * r + 0.001, r + Math.sin(a) * r]; })], 10);
  m.block(x, y + 2 * r, z, t * 2, h - 2 * r, t * 2, { no: 'b' });
  m.block(x, y + 2 * r + (h - 2 * r) * 0.60, z, h * 0.46, t * 2, t * 2);
  return m.of(...keep);
}

/** A pole with a flag on it: black, red and gold. */
export function flag(m, x, y, z, h, { wide = 4.5, turn = 20 } = {}) {
  const keep = [m.mat, m.dress, m.mark], high = wide * 0.6;
  m.of(MAT.METAL, DRESS.DRUM).bar([[x, y, z, 0.10], [x, y + h, z, 0.05]], 6);
  m.at(x, y + h - high - 0.2, z, turn, () => {
    const n = m.fine ? 8 : 2, sway = (t) => Math.sin(t * 5.5) * 0.30 * t, up = (t) => -0.35 * t * t;
    [[MAT.GOLD, DRESS.CARVED], [MAT.METAL, DRESS.POLISHED], [MAT.METAL, DRESS.CARVED]].forEach(([mat, dress], i) => {
      m.of(mat, dress);
      for (const f of [1, -1]) {
        m.loft([0, 1].map((k) => Array.from({ length: n + 1 }, (_, q) => {
          const t = q / n, d = Math.cos(t * 5.5) * 0.30 * 5.5 * t / wide, l = Math.hypot(1, d);
          return [0.1 + t * wide, high * (i + k) / 3 + up(t), sway(t) + f * 0.012, -d / l * f, 0, f / l, t * wide, k];
        })), false);
      }
    });
  });
  return m.of(...keep);
}

/**
 * What the builders of the big houses begin with: where the middle of the front
 * is, the one of its sides that looks most nearly `way`, and the outline and the
 * courts from there.
 *
 * @param {object} o `short`: the front is one of the short sides; `exact`: it
 *   looks just that way, whichever way the walls run; `axis`: how far right of
 *   the middle of the outline the middle of the house is
 */
export function house(mesh, ring, base, def, way, seed, { short, exact = false, axis = 0 } = {}) {
  const w = exact ? looking(ring, way[0], way[1]) : facing(ring, way[0], way[1], short), over = [], fine = def.fine !== false;
  const m = new Mason(mesh, { x: w.x, y: base, z: w.z, fx: w.fx, fz: w.fz, seed, fine });
  [m.ox, m.oz] = m.spot(axis, 0);
  // Its courts, if it has any that are worth the name.
  const yards = (def.holes || []).filter((h) => ringArea(h) > 60).map((h) => outline(m, h).reverse());
  return { m, w, over, fine, line: outline(m, ring), yards, put: (r, a, b) => over.push({ ring: r, from: base + a, to: base + b }) };
}

/** A floor to stand on, solid down to the ground. To the collision a floor is one only near an edge, so there is an edge every half metre. */
export function deck(m, put, x0, x1, z0, z1, y) {
  put(m.plan(rect(x0, x1, z0, z1)), -1, y);
  for (let z = z0 + 0.5; z < z1 - 0.2; z += 0.5) put(m.plan([[x0, z], [x1, z]]), -1, y);
}

/** What the collision is told of something that is as wide all the way up. */
export const block = (ring, from, to) => ({ ring, from, to });

export { rect, steps, arc };
