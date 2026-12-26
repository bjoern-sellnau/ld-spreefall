// Dressed stone: what a landmark is put together from.
//
// The Gate used to be boxes and ten sided posts, and so was everything else
// people come to this city to look at. This is the mason's yard for them: a
// moulding drawn once and run round a building with its corners mitred, a
// shaft with its flutes, a capital, a pediment with a field set back in it, a
// dome with ribs. Everything is put where it goes in the building's own
// metres: x to the right for whoever stands in front of it, y up from its
// foot, z out towards them.
//
// Nothing here knows which building it is for. tools/landmarks.mjs does, and
// tools/statues.mjs has what was carved rather than cut.

import { triangulate } from './earcut.mjs';
import { orientedBox, ringCentroid } from './geometry.mjs';
import { MAT, FACADE_FLAG, DRESS } from '../src/shared/constants.js';

// Letters as they are drawn with a flat brush on stone: how wide one is for its
// height, and the strokes of it.
const LETTERS = {
  A: { w: 0.72, lines: [[[0, 0], [0.5, 1], [1, 0]], [[0.18, 0.34], [0.82, 0.34]]] },
  D: { w: 0.70, lines: [[[0, 0], [0, 1]], [[0, 1], [0.55, 1], [0.92, 0.80], [1, 0.5], [0.92, 0.20], [0.55, 0], [0, 0]]] },
  E: { w: 0.52, lines: [[[0, 0], [0, 1]], [[0, 1], [1, 1]], [[0, 0.52], [0.8, 0.52]], [[0, 0], [1, 0]]] },
  F: { w: 0.50, lines: [[[0, 0], [0, 1]], [[0, 1], [1, 1]], [[0, 0.52], [0.8, 0.52]]] },
  I: { w: 0.06, lines: [[[0.5, 0], [0.5, 1]]] },
  M: { w: 0.86, lines: [[[0, 0], [0.06, 1]], [[0.06, 1], [0.5, 0.12], [0.94, 1]], [[0.94, 1], [1, 0]]] },
  U: { w: 0.66, lines: [[[0, 1], [0, 0.32], [0.18, 0.05], [0.5, 0], [0.82, 0.05], [1, 0.32], [1, 1]]] },
  T: { w: 0.62, lines: [[[0, 1], [1, 1]], [[0.5, 1], [0.5, 0]]] },
  S: { w: 0.50, lines: [[[1, 0.88], [0.6, 1], [0.12, 0.90], [0.08, 0.66], [0.90, 0.40], [0.95, 0.14], [0.5, 0], [0, 0.10]]] },
  C: { w: 0.68, lines: [[[1, 0.86], [0.62, 1], [0.16, 0.86], [0, 0.5], [0.16, 0.14], [0.62, 0], [1, 0.14]]] },
  H: { w: 0.66, lines: [[[0, 0], [0, 1]], [[1, 0], [1, 1]], [[0, 0.52], [1, 0.52]]] },
  N: { w: 0.70, lines: [[[0, 0], [0, 1]], [[0, 1], [1, 0]], [[1, 0], [1, 1]]] },
  V: { w: 0.72, lines: [[[0, 1], [0.5, 0], [1, 1]]] },
  O: { w: 0.80, lines: [[[0.5, 1], [0.14, 0.84], [0, 0.5], [0.14, 0.16], [0.5, 0], [0.86, 0.16], [1, 0.5], [0.86, 0.84], [0.5, 1]]] },
  L: { w: 0.50, lines: [[[0, 1], [0, 0], [1, 0]]] },
  K: { w: 0.62, lines: [[[0, 0], [0, 1]], [[1, 1], [0, 0.42]], [[0.32, 0.60], [1, 0]]] },
  P: { w: 0.56, lines: [[[0, 0], [0, 1]], [[0, 1], [0.62, 1], [0.96, 0.86], [0.96, 0.60], [0.62, 0.46], [0, 0.46]]] },
  R: { w: 0.60, lines: [[[0, 0], [0, 1]], [[0, 1], [0.62, 1], [0.94, 0.86], [0.94, 0.62], [0.62, 0.48], [0, 0.48]], [[0.52, 0.48], [1, 0]]] },
  X: { w: 0.66, lines: [[[0, 0], [1, 1]], [[0, 1], [1, 0]]] },
};

const TAU = Math.PI * 2;
const RAD = Math.PI / 180;
/** Metres of the chart one window has for itself: src/shaders/world.js, ownWindow. */
export const PANE = 16;
/** How high a pointed arch is over where it begins, for every metre of its width. */
const SHARP = Math.sqrt(3) / 2;
export const LM = FACADE_FLAG.LANDMARK | FACADE_FLAG.NO_WINDOWS;

/** Points one after the other with a hard edge at each: what most mouldings are. */
export const steps = (pts) => pts.slice(1).map((p, i) => [pts[i], p]);

/** A quarter or more of a circle as a stroke of a profile, round (o, y), in degrees from outwards to up. */
export function arc(o, y, ro, ry, from, to, n = 3) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const a = (from + (to - from) * i / n) * RAD;
    out.push([o + Math.cos(a) * ro, y + Math.sin(a) * ry]);
  }
  return out;
}

/**
 * Where a building stands and which way it looks.
 *
 * Its outline is known to lie some way or other, and the box round it has four
 * sides that could all be the front. Which one is, is a fact about the building,
 * so it is asked for by the point of the compass and not by the order the box
 * happens to come out in: a degree of slant in a survey turned that by ninety.
 *
 * @param {[number, number][]} ring
 * @param {number} dx, dz roughly which way the front looks: east is (1, 0), south (0, 1)
 * @param {boolean} [short] the front is one of the short sides, whatever is nearer
 * @returns {{x, z, fx, fz, wide, deep}} its middle, the front, and how wide and deep it is seen from there
 */
export function facing(ring, dx, dz, short) {
  // The way most of its walls run, whatever stands out of them: every wall counts
  // for as long as it is, and one square to another is the same way.
  let a = 0, b = 0, all = 0;
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length], ex = q[0] - p[0], ez = q[1] - p[1], e = Math.hypot(ex, ez), t = Math.atan2(ez, ex) * 4;
    a += Math.cos(t) * e; b += Math.sin(t) * e; all += e;
  });
  const box = Math.hypot(a, b) > all * 0.3 ? along(ring, Math.cos(Math.atan2(b, a) / 4), Math.sin(Math.atan2(b, a) / 4)) : orientedBox(ring), l = Math.hypot(dx, dz) || 1;
  const sides = [[box.ux, box.uz, box.lv, box.lu], [-box.ux, -box.uz, box.lv, box.lu], [box.vx, box.vz, box.lu, box.lv], [-box.vx, -box.vz, box.lu, box.lv]];
  let best = null, most = -Infinity;
  for (const [fx, fz, wide, deep] of sides) {
    let s = (fx * dx + fz * dz) / l;
    if (short === true && wide > deep) s -= 10;
    if (short === false && wide < deep) s -= 10;
    if (s > most) { most = s; best = { x: box.cx, z: box.cz, fx, fz, wide, deep }; }
  }
  return best;
}

/** The box round an outline that lies along (ux, uz). */
function along(ring, ux, uz) {
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const [x, z] of ring) {
    const u = x * ux + z * uz, v = -x * uz + z * ux;
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
  }
  const u = (u0 + u1) / 2, v = (v0 + v1) / 2;
  return { ux, uz, vx: -uz, vz: ux, lu: u1 - u0, lv: v1 - v0, cx: u * ux - v * uz, cz: u * uz + v * ux };
}

/** The same for a house whose front one knows the way of, and none of whose walls run along it. */
export function looking(ring, fx, fz) {
  const l = Math.hypot(fx, fz), b = along(ring, fx / l, fz / l);
  return { x: b.cx, z: b.cz, fx: b.ux, fz: b.uz, wide: b.lv, deep: b.lu };
}

export class Mason {
  /**
   * @param {import('./mesh.mjs').Mesh} mesh
   * @param {object} o `x`, `y`, `z`: the middle of its foot; `fx`, `fz`: which
   *   way its front looks; `seed`: whose stones they are, up to 63; `fine`:
   *   false for the bundles one only flies over
   */
  constructor(mesh, o) {
    this.mesh = mesh;
    this.ox = o.x; this.oy = o.y; this.oz = o.z;
    const l = Math.hypot(o.fx ?? 0, o.fz ?? 1) || 1;
    this.zx = (o.fx ?? 0) / l; this.zz = (o.fz ?? 1) / l;
    this.xx = this.zz; this.xz = -this.zx;
    this.seed = (o.seed ?? 0) & 63;
    this.flags = o.flags ?? LM;
    this.fine = o.fine !== false;
    this.panes = 0;
    this.of(MAT.SANDSTONE);
  }

  /**
   * What the next pieces are made of. `mark` is 1 for the other thing the same
   * stuff can be: courses with deep joints between them instead of flat ones, a
   * row of balusters instead of a carved face, a mirror instead of clear glass.
   */
  of(mat, dress = DRESS.ASHLAR, mark = 0) { this.mat = mat; this.dress = dress; this.mark = mark; return this; }

  /** Where a place in the building is in the city. */
  spot(x, z) { return [this.ox + x * this.xx + z * this.zx, this.oz + x * this.xz + z * this.zz]; }

  /** And the other way round. */
  own([x, z]) { const a = x - this.ox, b = z - this.oz; return [a * this.xx + b * this.xz, a * this.zx + b * this.zz]; }

  /** Whatever is made in there is put at a place, and turned: so many degrees, against the clock from above. */
  at(x, y, z, deg, make) {
    const keep = [this.ox, this.oy, this.oz, this.xx, this.xz, this.zx, this.zz];
    const [ox, oz] = this.spot(x, z), c = Math.cos(deg * RAD), s = Math.sin(deg * RAD);
    const { xx, xz, zx, zz } = this;
    this.ox = ox; this.oy += y; this.oz = oz;
    this.xx = xx * c - zx * s; this.xz = xz * c - zz * s;
    this.zx = zx * c + xx * s; this.zz = zz * c + xz * s;
    make(this);
    [this.ox, this.oy, this.oz, this.xx, this.xz, this.zx, this.zz] = keep;
    return this;
  }

  /** `ao` is how much of the sky a corner sees, 255 for all of it: the shader has all of it at half of what fits in the byte. */
  corner(x, y, z, nx, ny, nz, u, v, ao = 255) {
    return this.mesh.vertex(this.ox + x * this.xx + z * this.zx, this.oy + y, this.oz + x * this.xz + z * this.zz,
      nx * this.xx + nz * this.zx, ny, nx * this.xz + nz * this.zz,
      u, v, this.mat, this.seed | (this.dress << 6), 0, this.flags, this.mark, ao / 2);
  }

  /**
   * A flat face. Its corners go round it any way there is, and `n` says which
   * side of it is seen; without it, they go against the clock.
   * @param {number|number[]} [ao] how much of the sky it sees, for all of it or each corner
   */
  face(pts, n = null, ao = 255) {
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const a = pts[j], b = pts[i];
      nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]);
    }
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) return;
    nx /= l; ny /= l; nz /= l;
    const flip = n && nx * n[0] + ny * n[1] + nz * n[2] < 0;
    if (flip) { nx = -nx; ny = -ny; nz = -nz; }
    const ids = pts.map((p, k) => {
      const [u, v] = this.chart(p, nx, ny, nz);
      return this.corner(p[0], p[1], p[2], nx, ny, nz, u, v, Array.isArray(ao) ? ao[k] : ao);
    });
    for (let k = 1; k + 1 < ids.length; k++) {
      if (flip) this.mesh.tri(ids[0], ids[k + 1], ids[k]); else this.mesh.tri(ids[0], ids[k], ids[k + 1]);
    }
  }

  /** Metres along a face and up it, counted from the same place for all that lie one way: the courses run on. */
  chart(p, nx, ny, nz) {
    if (Math.abs(ny) > 0.8) return [p[0] + 200, p[2] + 200];
    const l = Math.hypot(nx, nz) || 1;
    return [(p[0] * nz - p[2] * nx) / l + 200, p[1]];
  }

  /**
   * A block, from its foot up.
   * @param {string} [no] faces that nobody will ever see: t, b, f, k (the back), l, r
   */
  block(x, y, z, w, h, d, { no = '', ao = 255, under = 150 } = {}) {
    const x0 = x - w / 2, x1 = x + w / 2, y1 = y + h, z0 = z - d / 2, z1 = z + d / 2;
    if (!no.includes('f')) this.face([[x0, y, z1], [x1, y, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], ao);
    if (!no.includes('k')) this.face([[x1, y, z0], [x0, y, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], ao);
    if (!no.includes('r')) this.face([[x1, y, z1], [x1, y, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], ao);
    if (!no.includes('l')) this.face([[x0, y, z0], [x0, y, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], ao);
    if (!no.includes('t')) this.face([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], ao);
    if (!no.includes('b')) this.face([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], [0, -1, 0], under);
    return this;
  }

  /** A triangle, the way round that is seen from where its corners look. */
  seen(a, b, c) {
    const m = this.mesh;
    const ux = m.px[b] - m.px[a], uy = m.py[b] - m.py[a], uz = m.pz[b] - m.pz[a];
    const wx = m.px[c] - m.px[a], wy = m.py[c] - m.py[a], wz = m.pz[c] - m.pz[a];
    const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx;
    if (x * x + y * y + z * z < 1e-14) return;
    const s = x * (m.nx[a] + m.nx[b] + m.nx[c]) + y * (m.ny[a] + m.ny[b] + m.ny[c]) + z * (m.nz[a] + m.nz[b] + m.nz[c]);
    if (s >= 0) m.tri(a, b, c); else m.tri(a, c, b);
  }

  /** Rows of corners, as many in each, joined into a skin. */
  loft(rings, closed = true) {
    const ids = rings.map((r) => r.map((c) => this.corner(...c)));
    for (let k = 0; k + 1 < ids.length; k++) {
      const a = ids[k], b = ids[k + 1], n = a.length;
      for (let i = 0; i < (closed ? n : n - 1); i++) {
        const j = (i + 1) % n;
        this.seen(a[i], b[i], b[j]);
        this.seen(a[i], b[j], a[j]);
      }
    }
    return this;
  }

  /** The directions a stroke of a profile looks at each of its points: out and up. */
  static looks(stroke) {
    const n = stroke.length, seg = [];
    for (let i = 0; i + 1 < n; i++) {
      const o = stroke[i + 1][0] - stroke[i][0], y = stroke[i + 1][1] - stroke[i][1], l = Math.hypot(o, y) || 1;
      seg.push([y / l, -o / l]);
    }
    return stroke.map((_, i) => {
      const a = seg[Math.max(0, i - 1)], b = seg[Math.min(n - 2, i)], l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1;
      return [(a[0] + b[0]) / l, (a[1] + b[1]) / l];
    });
  }

  /**
   * A moulding run round a plan, its corners mitred.
   * @param {[number, number][]} ring the plan: x and z, any way round
   * @param {[number, number, number?][][]} profile strokes of (how far out, how
   *   high, how much sky), from the bottom up; within a stroke it is round, and
   *   between two of them there is an edge
   * @param {object} o `open`: a line and not a ring, `only(nx, nz, i)`: the sides
   *   of it that have one, `court`: the ring goes round a hole, and out is in
   */
  run(ring, profile, { open = false, only = null, court = false } = {}) {
    const n = ring.length;
    let area = 0;
    for (let i = 0, j = n - 1; i < n; j = i++) area += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
    const pts = (area < 0) !== court && !open ? ring.slice().reverse() : ring, m = open ? n - 1 : n;
    const sides = [];
    for (let i = 0; i < m; i++) {
      const a = pts[i], b = pts[(i + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
      sides.push([dz / l, -dx / l, dx / l, dz / l, l]);
    }
    const mitre = (a, b) => {
      if (!a || !b) return (a || b).slice(0, 2);
      const k = Math.max(0.35, 1 + a[0] * b[0] + a[1] * b[1]);
      return [(a[0] + b[0]) / k, (a[1] + b[1]) / k];
    };
    for (let i = 0; i < m; i++) {
      const s = sides[i];
      if (s[4] < 0.02 || (only && !only(s[0], s[1], i))) continue;
      const a = pts[i], b = pts[(i + 1) % n];
      const ma = mitre(open && !i ? null : sides[(i + m - 1) % m], s), mb = mitre(s, open && i === m - 1 ? null : sides[(i + 1) % m]);
      const ua = a[0] * s[2] + a[1] * s[3] + 200;
      for (const stroke of profile) {
        const look = Mason.looks(stroke);
        this.loft(stroke.map(([o, y, ao = 255], k) => {
          const [e, up] = look[k], v = y + (Math.abs(up) > 0.7 ? o : 0);
          return [
            [a[0] + ma[0] * o, y, a[1] + ma[1] * o, s[0] * e, up, s[1] * e, ua + (ma[0] * s[2] + ma[1] * s[3]) * o, v, ao],
            [b[0] + mb[0] * o, y, b[1] + mb[1] * o, s[0] * e, up, s[1] * e, ua + s[4] + (mb[0] * s[2] + mb[1] * s[3]) * o, v, ao],
          ];
        }), false);
      }
    }
    return this;
  }

  /**
   * Turned on a wheel round an upright axis.
   * @param {[number, number, number?][][]} profile as for a moulding, but how far out is from the axis
   * @param {object} o `flat`: its sides are flat, `from` and `to`: only so much of it, in degrees
   */
  turned(x, y, z, profile, sides, { flat = false, from = 0, to = 360, twist = 0 } = {}) {
    const all = to - from >= 360, a0 = from * RAD, step = (to - from) * RAD / sides;
    for (const stroke of profile) {
      const look = Mason.looks(stroke), wide = Math.max(...stroke.map((p) => p[0]));
      const ring = (k, i, at) => {
        const [r, h, ao = 255] = stroke[k], [e, up] = look[k], a = a0 + i * step + twist * RAD, q = a0 + at * step + twist * RAD;
        return [x + Math.cos(a) * r, y + h, z + Math.sin(a) * r, Math.cos(q) * e, up, Math.sin(q) * e, 200 + i * step * wide, y + h + (Math.abs(up) > 0.8 ? r : 0), ao];
      };
      if (flat) {
        for (let i = 0; i < sides; i++) this.loft(stroke.map((_, k) => [ring(k, i, i + 0.5), ring(k, i + 1, i + 0.5)]), false);
      } else {
        this.loft(stroke.map((_, k) => Array.from({ length: sides + 1 }, (__, i) => (all && i === sides ? ring(k, i, 0) : ring(k, i, i)))), false);
      }
    }
    return this;
  }

  /** A flat lid, round. */
  disc(x, y, z, r, sides, up = true, ao = 255) {
    const pts = [];
    for (let i = 0; i < sides; i++) pts.push([x + Math.cos(i / sides * TAU) * r, y, z + Math.sin(i / sides * TAU) * r]);
    this.face(pts, [0, up ? 1 : -1, 0], ao);
    return this;
  }

  /**
   * A shape seen from the front, so thick.
   * @param {[number, number][]} pts x and y, any way round
   * @param {object} o `back`: whether anybody sees it from behind, `sides`: or from the side
   */
  cutout(pts, z0, z1, { back = true, sides = true, ao = 255, front = true } = {}) {
    let area = 0;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) area += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
    const ring = area < 0 ? pts.slice().reverse() : pts;
    const { verts, indices } = triangulate(ring, []);
    for (const [on, z, nz] of [[front, z1, 1], [back, z0, -1]]) {
      if (!on) continue;
      const ids = verts.map((p) => this.corner(p[0], p[1], z, 0, 0, nz, p[0] * nz + 200, p[1], ao));
      for (let i = 0; i < indices.length; i += 3) {
        const [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]], A = verts[a], B = verts[b], C = verts[c];
        const turn = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]) > 0;
        if (turn === nz > 0) this.mesh.tri(ids[a], ids[b], ids[c]); else this.mesh.tri(ids[a], ids[c], ids[b]);
      }
    }
    if (!sides) return this;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      if (typeof sides === 'function' && !sides(a, b)) continue;
      this.face([[a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]], [b[1] - a[1], a[0] - b[0], 0], ao);
    }
    return this;
  }

  /**
   * A wall with openings in it. It looks along z, and its face is at z.
   * @param {object[]} holes `x`: the middle of one, `y`: its sill, `w`, `h`:
   *   how big, `top`: 'flat', 'round', 'point' or 'low' for a flat arch, `deep`:
   *   how far back what fills it is, `fill`: what that is made of, or null for a way
   *   through, 'niche' for a hollow somebody stands in, or 'door'; `rim`: a moulding
   *   round it, so many metres wide, `plain`: only a band, and `sill`: whether
   *   it goes under it too
   */
  wall(x0, x1, y0, y1, z, holes = [], { ao = 255 } = {}) {
    const outline = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    const lines = holes.map((q) => Mason.opening(q));
    const { verts, indices } = triangulate(outline, lines);
    const ids = verts.map((p) => this.corner(p[0], p[1], z, 0, 0, 1, p[0] + 200, p[1], ao));
    for (let i = 0; i < indices.length; i += 3) this.seen(ids[indices[i]], ids[indices[i + 1]], ids[indices[i + 2]]);
    holes.forEach((q, i) => this.hole(q, lines[i], z));
    return this;
  }

  /** The line round an opening, against the clock: up the right side and down the left. */
  static opening({ x, y, w, h, top = 'flat', n = 8 }) {
    const a = w / 2, out = [[x - a, y], [x + a, y]];
    if (top === 'flat') out.push([x + a, y + h], [x - a, y + h]);
    else if (top === 'point') {
      // Two arcs, each struck from where the other one begins.
      const spring = y + h - w * SHARP, half = Math.max(2, n >> 1);
      for (let i = 0; i <= half; i++) { const t = i / half * Math.PI / 3; out.push([x - a + Math.cos(t) * w, spring + Math.sin(t) * w]); }
      for (let i = half - 1; i >= 0; i--) { const t = i / half * Math.PI / 3; out.push([x + a - Math.cos(t) * w, spring + Math.sin(t) * w]); }
    } else {
      const rise = top === 'round' ? a : a * 0.32, spring = y + h - rise;
      for (let i = 0; i <= n; i++) { const t = i / n * Math.PI; out.push([x + Math.cos(t) * a, spring + Math.sin(t) * rise]); }
    }
    return out;
  }

  /** What one sees looking into an opening. */
  hole(q, line, z) {
    const deep = q.deep ?? 0.5, keep = [this.mat, this.dress, this.mark], back = z - deep;
    if (q.fill === 'niche') {
      // Half a barrel, and a quarter of a ball over it.
      const r = q.w / 2, spring = q.y + q.h - r, n = 8, k = deep / r;
      const at = (i, y) => { const t = i / n * Math.PI; return [q.x + Math.cos(t) * r, y, z - Math.sin(t) * r * k, -Math.cos(t), 0, -Math.sin(t) * -1, 200 + t * r, y, 150 + 90 * Math.abs(Math.cos(t))]; };
      this.loft([q.y, spring].map((y) => Array.from({ length: n + 1 }, (_, i) => at(i, y))), false);
      const rows = [];
      for (let j = 0; j <= 4; j++) {
        const e = j / 4 * Math.PI / 2;
        rows.push(Array.from({ length: n + 1 }, (_, i) => {
          const t = i / n * Math.PI, c = Math.cos(e), s = Math.sin(e);
          return [q.x + Math.cos(t) * c * r, spring + s * r, z - Math.sin(t) * c * r * k, -Math.cos(t) * c, -s, Math.sin(t) * c, 200 + t * r, spring + e * r, 170];
        }));
      }
      this.loft(rows, false);
      this.face([[q.x - r, q.y, z], [q.x + r, q.y, z], ...Array.from({ length: n - 1 }, (_, i) => { const t = (i + 1) / n * Math.PI; return [q.x + Math.cos(t) * r, q.y, z - Math.sin(t) * r * k]; })], [0, 1, 0], 190);
      // The band round it stands out of the wall, and so does the edge of the hollow there.
      if (q.plain && q.rim) line.forEach((p, i) => {
        const e = line[(i + 1) % line.length], f = z + q.rim * 0.45;
        if (i || q.sill) this.face([[p[0], p[1], f], [e[0], e[1], f], [e[0], e[1], z], [p[0], p[1], z]], [p[1] - e[1], e[0] - p[0], 0], 235);
      });
    } else {
      for (let i = 0; i < line.length; i++) {
        // Out to the face of the band round it, if there is one.
        const a = line[i], b = line[(i + 1) % line.length], f = z + (q.plain && q.rim && (i || q.sill) ? q.rim * 0.45 : 0);
        this.face([[a[0], a[1], f], [b[0], b[1], f], [b[0], b[1], back], [a[0], a[1], back]], [a[1] - b[1], b[0] - a[0], 0], [235, 235, 170, 170]);
      }
      if (q.fill === 'door') this.door(q, back);
      else if (q.fill !== null) this.pane(q, line, back);
    }
    if (q.rim) {
      this.of(keep[0], DRESS.CARVED);
      const path = q.sill ? line : [...line.slice(1), line[0]], w = q.rim;
      // One nobody comes near is a flat band.
      if (q.plain) this.trim(path, z, [[[0, w * 0.45], [w, w * 0.45]], [[w, w * 0.45], [w, 0]]], { closed: !!q.sill });
      else this.trim(path, z, [[[0, 0], [0, w * 0.35]], [[0, w * 0.35], [w * 0.55, w * 0.35]], [[w * 0.55, w * 0.35], [w * 0.62, w * 0.55], [w, w * 0.55]], [[w, w * 0.55], [w, 0]]], { closed: !!q.sill });
      this.of(...keep);
    }
  }

  /** What is in an opening: glass, or whatever else it is filled with. */
  pane(q, line, z) {
    const keep = [this.mat, this.dress, this.mark];
    this.of(q.fill ?? MAT.GLASS, DRESS.CARVED);
    const { verts, indices } = triangulate(line, []);
    // A window is a square of the chart by itself: the shader tells one from
    // the next by that, and in the upper half of it one that has its bars.
    const k = this.panes++, glass = this.mat === MAT.GLASS, u = glass ? (k & 127) * PANE + PANE / 2 - q.x : 200, v = glass ? (((k >> 7) & 63) + (q.bars ? 64 : 0)) * PANE - q.y : 0;
    const ids = verts.map((p) => this.corner(p[0], p[1], z, 0, 0, 1, p[0] + u, p[1] + v, 210));
    for (let i = 0; i < indices.length; i += 3) this.seen(ids[indices[i]], ids[indices[i + 1]], ids[indices[i + 2]]);
    if (q.bars) this.bars(q, z + 0.03);
    return this.of(...keep);
  }

  /**
   * What shuts a way in: two leaves with three panels in each, a strip where they
   * meet, a hand's breadth of brass to pull at, and a bar over them. What the
   * opening is higher than that is a light of glass.
   */
  door(q, z) {
    const { x, y, w, h } = q, a = w / 2, keep = [this.mat, this.dress, this.mark];
    const spring = h - (q.top === 'round' ? a : q.top === 'point' ? w * SHARP : q.top === 'low' ? a * 0.32 : 0), want = Math.max(2.5, w * 1.25), high = spring > want + 0.9 ? want : spring;
    this.of(MAT.METAL, DRESS.CARVED, 1).face([[x - a, y, z], [x + a, y, z], [x + a, y + high, z], [x - a, y + high, z]], [0, 0, 1], 210);
    const edge = Math.min(0.16, w * 0.06), foot = 0.24, top = high - 0.16, slope = 0.07;
    for (const s of [-1, 1]) {
      const [x0, x1] = [x + s * (edge + 0.04), x + s * (a - edge)].sort((p, r) => p - r);
      for (const [from, to] of [[0, 0.24], [0.28, 0.66], [0.70, 1]]) {
        const y0 = y + foot + (top - foot) * from, y1 = y + foot + (top - foot) * to;
        const out = [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], up = [[x0 + slope, y0 + slope, z + 0.05], [x1 - slope, y0 + slope, z + 0.05], [x1 - slope, y1 - slope, z + 0.05], [x0 + slope, y1 - slope, z + 0.05]];
        for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.face([out[i], out[j], up[j], up[i]], [[0, -1, 1], [1, 0, 1], [0, 1, 1], [-1, 0, 1]][i], [190, 190, 230, 230]); }
        this.face(up, [0, 0, 1], 235);
      }
      this.of(MAT.GOLD, DRESS.CARVED).block(x + s * (edge / 2 + 0.05), y + 0.95, z + 0.05, 0.035, 0.34, 0.07, { no: 'k' });
      this.of(MAT.METAL, DRESS.CARVED, 1);
    }
    this.block(x, y, z + 0.035, 0.09, high, 0.07, { no: 'tbk' });
    if (h > high + 0.05) {
      this.block(x, y + high - 0.07, z + 0.05, w, 0.14, 0.10, { no: 'lrk' });
      const light = { x, y: y + high, w, h: h - high, top: q.top, n: q.n };
      this.pane(light, Mason.opening(light), z);
    }
    return this.of(...keep);
  }

  /** The bars of a window: `bars` of them across and up. */
  bars(q, z) {
    const [n, m] = q.bars, keep = [this.mat, this.dress, this.mark], t = q.bar ?? 0.05;
    this.of(q.frame ?? MAT.METAL, DRESS.CARVED);
    const high = (x) => (q.top === 'round' ? q.h - q.w / 2 + Math.sqrt(Math.max(0, (q.w / 2) ** 2 - (x - q.x) ** 2))
      : q.top === 'point' ? q.h - q.w * SHARP + Math.sqrt(Math.max(0, q.w ** 2 - (Math.abs(x - q.x) + q.w / 2) ** 2)) : q.h);
    for (let i = 1; i < n; i++) { const x = q.x - q.w / 2 + q.w * i / n; this.block(x, q.y, z, t, high(x), t, { no: 'tbk' }); }
    const curved = q.top === 'round' || q.top === 'point', low = q.top === 'round' ? q.h - q.w / 2 : q.top === 'point' ? q.h - q.w * SHARP : q.h;
    for (let i = 1; i <= m; i++) { if (!curved && i === m) break; this.block(q.x, q.y + low * i / m - t / 2, z, q.w, t, t, { no: 'lrk' }); }
    return this.of(...keep);
  }

  /**
   * A moulding on a wall: round a panel, or over an arch.
   * @param {[number, number][]} path x and y of the edge it starts from, against
   *   the clock seen from in front, so that away from what it goes round is on
   *   its right
   * @param {[number, number][][]} profile strokes of (how far away from the
   *   edge, how far out of the wall)
   */
  trim(path, z, profile, { closed = false, ao = 255 } = {}) {
    const n = path.length, m = closed ? n : n - 1, sides = [];
    for (let i = 0; i < m; i++) {
      const a = path[i], b = path[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
      sides.push([dy / l, -dx / l, l]);
    }
    const mitre = (a, b) => { if (!a || !b) return (a || b).slice(0, 2); const k = Math.max(0.35, 1 + a[0] * b[0] + a[1] * b[1]); return [(a[0] + b[0]) / k, (a[1] + b[1]) / k]; };
    let run = 200;
    for (let i = 0; i < m; i++) {
      const s = sides[i], a = path[i], b = path[(i + 1) % n];
      const ma = mitre(closed || i ? sides[(i + m - 1) % m] : null, s), mb = mitre(s, closed || i < m - 1 ? sides[(i + 1) % m] : null);
      // Round a curve the corners look between their two sides, or the arch has facets.
      const soft = (p, q) => (q && p[0] * q[0] + p[1] * q[1] > 0.80 ? unit([p[0] + q[0], p[1] + q[1], 0]) : p);
      const na = soft(s, closed || i ? sides[(i + m - 1) % m] : null), nb = soft(s, closed || i < m - 1 ? sides[(i + 1) % m] : null);
      for (const stroke of profile) {
        const look = Mason.looks(stroke.map(([o, d]) => [o, d]));
        this.loft(stroke.map(([o, d], k) => {
          // Outwards along the wall is (e), and out of it is (up): what looks
          // right when one goes along the stroke with the wall underfoot.
          const e = -look[k][0], up = -look[k][1];
          return [
            [a[0] + ma[0] * o, a[1] + ma[1] * o, z + d, na[0] * e, na[1] * e, up, run, 200 + o + d, ao],
            [b[0] + mb[0] * o, b[1] + mb[1] * o, z + d, nb[0] * e, nb[1] * e, up, run + s[2], 200 + o + d, ao],
          ];
        }), false);
      }
      run += s[2];
    }
    return this;
  }

  /** A field sunk into a ceiling at height y, seen from under it. */
  coffer(x0, x1, z0, z1, y, deep, edge = 0.28) {
    const a = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], b = [[x0 + edge, z0 + edge], [x1 - edge, z0 + edge], [x1 - edge, z1 - edge], [x0 + edge, z1 - edge]];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.face([[...at(a[i], y)], [...at(a[j], y)], [...at(b[j], y)], [...at(b[i], y)]], [0, -1, 0], 165);
      this.face([at(b[i], y), at(b[j], y), at(b[j], y + deep), at(b[i], y + deep)], [(x0 + x1) / 2 - (b[i][0] + b[j][0]) / 2, 0, (z0 + z1) / 2 - (b[i][1] + b[j][1]) / 2], 130);
    }
    this.face(b.map((p) => at(p, y + deep)), [0, -1, 0], 120);
    return this;
  }

  /**
   * Words in letters of metal, standing off the wall a little.
   * @param {number} x the middle of the line, `y` its foot, `h` how tall, `w` how long in all
   */
  words(text, x, y, z, h, w, { thick = 0.10, deep = 0.07 } = {}) {
    // One that nobody has drawn was left out without a word, and a king was
    // called REDERCUS over his own opera.
    for (const c of text) if (c !== ' ' && !LETTERS[c]) throw new Error(`nobody has drawn the letter ${c} of ${text}`);
    const sizes = [...text].map((c) => (c === ' ' ? 0.62 : LETTERS[c].w + 0.26));
    const k = w / (sizes.reduce((a, b) => a + b, 0) - 0.26);
    let at = x - w / 2;
    [...text].forEach((c, i) => {
      const l = LETTERS[c];
      if (l) {
        for (const line of l.lines) {
          for (let q = 0; q + 1 < line.length; q++) {
            const a = [at + line[q][0] * l.w * k, y + line[q][1] * h], b = [at + line[q + 1][0] * l.w * k, y + line[q + 1][1] * h];
            const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, ex = dx / d * thick * 0.42, ey = dy / d * thick * 0.42, nx = -dy / d * thick / 2, ny = dx / d * thick / 2;
            this.cutout([[a[0] - ex - nx, a[1] - ey - ny], [b[0] + ex - nx, b[1] + ey - ny], [b[0] + ex + nx, b[1] + ey + ny], [a[0] - ex + nx, a[1] - ey + ny]], z, z + deep, { back: false });
          }
        }
      }
      at += sizes[i] * k;
    });
    return this;
  }

  /**
   * Bars from place to place, so many sided and as thick as each place says.
   * @param {number[][]} path [x, y, z, r] each
   * @param {object} o `wide`: how much thicker it is across than deep, `ends`: closed
   */
  bar(path, sides = 6, { ends = true, wide = 1, side = null, ao = 255, round = false } = {}) {
    const n = path.length, rings = [];
    let e = side;
    for (let k = 0; k < n; k++) {
      const p = path[round && !k ? n - 2 : Math.max(0, k - 1)], q = path[round && k === n - 1 ? 1 : Math.min(n - 1, k + 1)];
      const d = unit([q[0] - p[0], q[1] - p[1], q[2] - p[2]]);
      if (!e) e = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
      // Carried along, so that it does not twist.
      const f = unit(cross(d, e));
      e = cross(f, d);
      const r = path[k][3], far = Math.hypot(...[0, 1, 2].map((i) => path[k][i] - path[0][i]));
      rings.push(Array.from({ length: sides + 1 }, (_, i) => {
        const a = -i / sides * TAU, c = Math.cos(a), s = Math.sin(a), l = Math.hypot(c / wide, s) || 1;
        const nn = [0, 1, 2].map((j) => (e[j] * c / wide + f[j] * s) / l);
        return [path[k][0] + (e[0] * c * wide + f[0] * s) * r, path[k][1] + (e[1] * c * wide + f[1] * s) * r, path[k][2] + (e[2] * c * wide + f[2] * s) * r, ...nn, 200 + i / sides * TAU * r, far, ao];
      }));
    }
    this.loft(rings, false);
    if (ends && !round) for (const [k, turn] of [[0, -1], [n - 1, 1]]) {
      const p = path[Math.max(0, k - 1)], q = path[Math.min(n - 1, k + 1)];
      if (path[k][3] > 0.004) this.face(rings[k].slice(0, sides).map((c) => [c[0], c[1], c[2]]), [(q[0] - p[0]) * turn, (q[1] - p[1]) * turn, (q[2] - p[2]) * turn], ao);
    }
    return this;
  }

  /**
   * Something carved, put somewhere (tools/statues.mjs).
   * @param {{v: number[], n: number[], i: number[], ao: number[]}} it
   * @param {object} o `turn`: degrees about the upright, `s`: how many times its size, `mirror`: the other hand
   */
  put(it, x, y, z, { turn = 0, s = 1, mirror = false, ao = 1 } = {}) {
    const c = Math.cos(turn * RAD), d = Math.sin(turn * RAD), f = mirror ? -1 : 1, m = this.mesh, base = m.vertexCount;
    for (let k = 0; k < it.v.length; k += 3) {
      const a = it.v[k] * f * s, b = it.v[k + 2] * s, na = it.n[k] * f, nb = it.n[k + 2], h = it.v[k + 1] * s;
      this.corner(x + a * c + b * d, y + h, z - a * d + b * c, na * c + nb * d, it.n[k + 1], -na * d + nb * c,
        200 + (a + b) * 0.8, y + h, it.ao[k / 3] * ao);
    }
    for (let k = 0; k < it.i.length; k += 3) {
      if (mirror) m.tri(base + it.i[k], base + it.i[k + 2], base + it.i[k + 1]);
      else m.tri(base + it.i[k], base + it.i[k + 1], base + it.i[k + 2]);
    }
    return this;
  }

  // --- the orders -----------------------------------------------------------

  /**
   * A shaft with flutes and the narrow strips between them, thicker at the
   * foot and with a little belly, the way it looks straight to somebody
   * standing under it.
   */
  shaft(x, y, z, h, r0, r1, { flutes = 20, strip = 0.2, deep = 0.085, rows = 2, run = 0.35 } = {}) {
    if (!strip) return this.arrises(x, y, z, h, r0, r1, flutes, deep, rows);
    const heights = [0, run];
    for (let i = 1; i < rows; i++) heights.push(run + (h - run * 2) * i / rows);
    heights.push(h - run, h);
    const rings = heights.map((q, k) => {
      const t = q / h, r = r0 + (r1 - r0) * Math.pow(t, 1.35), cut = k === 0 || k === heights.length - 1 ? 0 : deep * r / r0;
      const ring = [];
      for (let i = 0; i < flutes; i++) {
        const mid = (i + 0.5) / flutes * TAU, half = (1 - strip) / flutes * Math.PI;
        for (const [s, d, lean, ao] of [[-1, 0, 1.0, 235], [-0.45, 0.88, 0.5, 175], [0.45, 0.88, -0.5, 175], [1, 0, -1.0, 235]]) {
          const a = mid + s * half, e = r - cut * d, b = a + (cut ? lean * 0.85 : 0);
          ring.push([x + Math.cos(a) * e, y + q, z + Math.sin(a) * e, Math.cos(b), 0, Math.sin(b), 200 + a * r0, y + q, cut ? ao : 225]);
        }
        const a0 = mid + half, a1 = (i + 1.5) / flutes * TAU - half, b = (a0 + a1) / 2;
        for (const a of [a0, a1]) ring.push([x + Math.cos(a) * r, y + q, z + Math.sin(a) * r, Math.cos(b), 0, Math.sin(b), 200 + a * r0, y + q, 255]);
      }
      return ring;
    });
    return this.loft(rings);
  }

  /** The older sort: one flute against the next with a sharp edge between them, from the ground to the head. */
  arrises(x, y, z, h, r0, r1, flutes, deep, rows) {
    const rings = [];
    for (let k = 0; k <= rows; k++) {
      const q = h * k / rows, r = r0 + (r1 - r0) * Math.pow(k / rows, 1.35), ring = [];
      for (let i = 0; i < flutes; i++) {
        for (const [t, d, lean, ao] of [[0, 0, 0.55, 245], [0.5, 1, 0, 180], [1, 0, -0.55, 245]]) {
          const a = (i + t) / flutes * TAU, e = r - deep * r / r0 * d;
          ring.push([x + Math.cos(a) * e, y + q, z + Math.sin(a) * e, Math.cos(a + lean), 0, Math.sin(a + lean), 200 + a * r0, y + q, ao]);
        }
      }
      rings.push(ring);
    }
    return this.loft(rings);
  }

  /** A shaft one does not go up to. */
  plain(x, y, z, h, r0, r1, sides = 8) { return this.turned(x, y, z, [[[r0, 0], [(r0 * 0.44 + r1 * 0.56), h / 2], [r1, h]]], sides); }

  /**
   * A column with its foot and its head.
   * @param {object} o `h`: all of it; `r`: its shaft at the foot; `order`:
   *   'doric' with a base, 'greek' without one, 'ionic', 'corinthian' or 'plain';
   *   `lean`: a third of the triangles, for the ones nobody walks up to
   */
  column(x, y, z, { h, r, order = 'doric', flutes = 20, base = order !== 'greek', sides = 14, rows = 2, lean = false }) {
    const top = r * (order === 'doric' || order === 'greek' ? 0.81 : 0.85), keep = [this.mat, this.dress, this.mark];
    if (!this.fine) {
      const head = r * 0.8;
      this.of(keep[0], DRESS.CARVED).block(x, y + h - head * 0.5, z, r * 2.5, head * 0.5, r * 2.5);
      this.turned(x, y, z, [[[r * 1.12, 0], [r, r * 0.6]], [[r, r * 0.6], [top, h - head]], [[top, h - head], [r * 1.18, h - head * 0.5]]], 8);
      this.of(...keep);
      return this;
    }
    const head = { doric: 0.72, greek: 0.80, ionic: 0.78, corinthian: 2.1, plain: 0.6 }[order] * r;
    const foot = base ? r * 1.06 : 0;
    // The head first: it touches what lies on it, and what is one building has
    // to come one piece after another for the lattice to see that it is one.
    this.of(keep[0], DRESS.CARVED);
    if (lean) this._lean(order, x, y + h - head, z, top, head, r);
    else this[`_${order}`](x, y + h - head, z, top, head, r);
    this.of(keep[0], DRESS.DRUM);
    // It goes on a little into the head, which has fewer sides than it has, so
    // that nobody looks in between them from below.
    const up = h - head * 0.95 - foot;
    if (flutes) this.shaft(x, y + foot, z, up, r, top, { flutes, rows, deep: r * 0.088, run: Math.min(0.35, h * 0.04), strip: { doric: 0.2, greek: 0 }[order] ?? 0.26 });
    else this.turned(x, y + foot, z, [[[r, 0], [r * 0.99, up * 0.33], [r * 0.93, up * 0.7], [top, up]]], sides);
    if (base && lean) {
      this.of(keep[0], DRESS.CARVED);
      this.turned(x, y, z, [[[r * 1.24, r * 0.34, 200], [r * 1.31, r * 0.48], [r * 1.10, r * 0.70, 170]], [[r * 1.10, r * 0.70, 170], [r * 1.18, r * 0.84, 220], [r, r * 1.07, 210]]], sides);
      this.block(x, y - 0.6, z, r * 2.66, r * 0.34 + 0.6, r * 2.66, { no: 'b' });
    } else if (base) {
      this.of(keep[0], DRESS.CARVED);
      this.turned(x, y, z, [
        [[r * 1.18, r * 0.34, 200], [r * 1.30, r * 0.40], [r * 1.31, r * 0.52], [r * 1.18, r * 0.64, 190]],
        [[r * 1.18, r * 0.64, 190], [r * 1.10, r * 0.65, 160]],
        [[r * 1.10, r * 0.65, 150], [r * 1.04, r * 0.74, 140], [r * 1.10, r * 0.82, 170]],
        [[r * 1.10, r * 0.82, 220], [r * 1.17, r * 0.90], [r * 1.10, r * 0.99, 210]],
        [[r * 1.10, r * 0.99, 210], [r * 1.05, r * 1.00, 200], [r * 1.0, r * 1.07, 230]],
      ], sides);
      this.turned(x, y, z, [[[r * 1.36, r * 0.34, 210], [r * 1.10, r * 0.34, 190]]], 4, { twist: 45 });
      this.block(x, y - 0.6, z, r * 2.66, r * 0.34 + 0.6, r * 2.66, { no: 'b' });
    }
    return this.of(...keep);
  }

  /** The heads of columns one only sees from below or from across the square. */
  _lean(order, x, y, z, r, h, r0) {
    if (order === 'corinthian') {
      const cap = h * 0.13, bell = h - cap, wide = r0 * 2.5;
      this.block(x, y + bell, z, wide, cap, wide, { under: 160 });
      this.turned(x, y, z, [[[r * 1.08, 0, 190], [r * 0.98, h * 0.05, 160], [r * 1.02, bell * 0.6, 160], [r * 1.24, bell, 185]]], 8);
      const leaf = (a, y0, tall, out, broad) => {
        const c = Math.cos(a), s = Math.sin(a), at = [[0, 0.04, 0.9], [0.62, 0.22, 1], [1, 1, 0.45], [0.88, 1.12, 0.16]];
        const p = at.map(([t, o, w]) => [r + out * o, y0 + tall * t, broad * w / 2]);
        for (let i = 0; i + 1 < p.length; i++) {
          const [e0, h0, w0] = p[i], [e1, h1, w1] = p[i + 1], q = [[e0, h0, -w0], [e0, h0, w0], [e1, h1, w1], [e1, h1, -w1]].map(([e, b, w]) => [x + c * e - s * w, b, z + s * e + c * w]);
          const up = i === 2 ? 1 : -(e1 - e0) / Math.hypot(e1 - e0, h1 - h0), side = i === 2 ? 0.2 : 1;
          this.face(q, [c * side, up, s * side], i ? 245 : [170, 170, 240, 240]);
        }
      };
      for (let i = 0; i < 8; i++) leaf((i * 45 + 22.5) * RAD, y + h * 0.05, h * 0.34, r0 * 0.30, r * 0.80);
      for (let i = 0; i < 4; i++) leaf((i * 90) * RAD, y + h * 0.20, h * 0.46, r0 * 0.34, r * 0.80);
      for (let i = 0; i < 4; i++) {
        const a = (i * 90 + 45) * RAD, c = Math.cos(a), s = Math.sin(a);
        this.bar([[x + c * r, y + h * 0.45, z + s * r, r0 * 0.14], [x + c * r0 * 1.42, y + bell - h * 0.05, z + s * r0 * 1.42, r0 * 0.20]], 4);
      }
      return;
    }
    if (order === 'ionic') {
      const cap = h * 0.17, roll = h * 0.40;
      this.block(x, y + h - cap, z, r0 * 2.3, cap, r0 * 2.3, { under: 180 });
      this.turned(x, y, z, [[[r, 0, 230], [r * 1.16, h * 0.40, 200]]], 12);
      this.block(x, y + h * 0.48, z, r0 * 1.7, h * 0.35, r0 * 1.76, { no: 'tlr', under: 170 });
      for (const s of [-1, 1]) {
        const cx = x + s * r0 * 1.02, cy = y + h - cap - roll;
        this.bar([[cx, cy, z - r0 * 0.90, roll], [cx, cy, z, roll * 0.74], [cx, cy, z + r0 * 0.90, roll]], 10);
        for (const f of [-1, 1]) this.face(Array.from({ length: 8 }, (_, i) => [cx + Math.cos(i / 8 * TAU) * roll * 0.36, cy + Math.sin(i / 8 * TAU) * roll * 0.36, z + f * (r0 * 0.90 + 0.03)]), [0, 0, f], 150);
      }
      return;
    }
    const cap = h * 0.42;
    this.block(x, y + h - cap, z, r0 * 2.4, cap, r0 * 2.4, { under: 170 });
    this.turned(x, y, z, [[[r * 1.02, 0, 220], [r * 1.10, h * 0.12, 200], [r * 1.42, h - cap, 200]]], 12);
  }

  _doric(x, y, z, r, h, r0) {
    const cap = h * 0.44, wide = r0 * 2.44;
    this.block(x, y + h - cap, z, wide, cap, wide, { under: 170 });
    this.turned(x, y, z, [
      [[r, 0, 230], [r * 1.05, 0, 230], [r * 1.05, h * 0.06]],
      [[r * 1.05, h * 0.06, 200], [r * 1.22, h * 0.26, 220], [r * 1.42, h * 0.46], [r * 1.50, h - cap, 200]],
    ], 20);
    this.turned(x, y - r0 * 0.46, z, [[[r * 1.01, 0, 220], [r * 1.05, r0 * 0.035], [r * 1.01, r0 * 0.07, 220]]], 20);
  }

  _greek(x, y, z, r, h, r0) {
    const cap = h * 0.46, wide = r0 * 2.4;
    this.block(x, y + h - cap, z, wide, cap, wide, { under: 170 });
    this.turned(x, y, z, [[[r * 1.02, 0, 215], [r * 1.30, h * 0.30], [r * 1.42, h - cap, 200]]], 12);
  }

  _plain(x, y, z, r, h, r0) {
    const cap = h * 0.4;
    this.block(x, y + h - cap, z, r0 * 2.36, cap, r0 * 2.36, { no: 't', under: 170 });
    this.turned(x, y, z, [[[r, 0, 220], [r * 1.08, h * 0.1], [r, h * 0.2, 210]], [[r, h * 0.2, 210], [r * 1.3, h * 0.5], [r * 1.34, h - cap, 200]]], 14);
  }

  _ionic(x, y, z, r, h, r0) {
    const cap = h * 0.17, roll = h * 0.40;
    this.block(x, y + h - cap, z, r0 * 2.3, cap, r0 * 2.3, { no: 't', under: 180 });
    this.turned(x, y, z, [[[r, 0, 230], [r * 1.05, h * 0.05], [r * 1.16, h * 0.34], [r * 1.16, h * 0.5, 180]]], 16);
    // Two rolls lying from front to back, and the band between them.
    this.block(x, y + h * 0.48, z, r0 * 1.7, h * 0.35, r0 * 1.76, { no: 'tlr', under: 170 });
    for (const s of [-1, 1]) {
      const cx = x + s * r0 * 1.02, cy = y + h - cap - roll;
      const spin = (q, e) => [cx + Math.cos(q) * e, cy + Math.sin(q) * e];
      for (const [z0, z1] of [[-0.90, -0.35], [-0.35, 0.35], [0.35, 0.90]]) {
        const e0 = Math.abs(z0) > 0.5 ? roll : roll * 0.74, e1 = Math.abs(z1) > 0.5 ? roll : roll * 0.74;
        this.loft([[z1, e1], [z0, e0]].map(([d, e]) => Array.from({ length: 13 }, (_, i) => {
          const q = i / 12 * TAU, [a, b] = spin(q, e);
          return [a, b, z + d * r0, Math.cos(q), Math.sin(q), 0, 200 + q * roll, d * r0 + 200, 235];
        })), false);
      }
      for (const f of [-1, 1]) {
        // The eye of it, and what winds round that.
        const d = z + f * r0 * 0.90;
        this.face(Array.from({ length: 12 }, (_, i) => [...spin(i / 12 * TAU, roll * 0.95), d - f * 0.06 * r0]), [0, 0, f], 165);
        for (const [e0, e1] of [[1, 0.77], [0.56, 0.40], [0.22, 0]]) {
          const ring = Array.from({ length: 13 }, (_, i) => i / 12 * TAU);
          for (let i = 0; i < 12; i++) {
            const p = [[ring[i], e0], [ring[i + 1], e0], [ring[i + 1], e1], [ring[i], e1]].map(([q, e]) => [...spin(q, roll * e), d]);
            this.face(e1 ? p : p.slice(0, 3), [0, 0, f], 240);
          }
        }
      }
    }
  }

  _corinthian(x, y, z, r, h, r0) {
    const cap = h * 0.13, bell = h - cap;
    // Its plate is hollow on all four sides and cut off at the corners.
    const far = r0 * 1.62, near = r0 * 1.14, plan = [];
    for (let i = 0; i < 4; i++) {
      const a = (i * 90 + 45) * RAD;
      for (const s of [-0.1, 0.1]) plan.push([Math.cos(a + s) * far, Math.sin(a + s) * far]);
      const b = a + 45 * RAD;
      plan.push([Math.cos(b) * near, Math.sin(b) * near]);
    }
    const ring = plan.map(([a, b]) => [x + a, z + b]);
    this.run(ring, steps([[-0.05 * r0, y + bell, 190], [0, y + bell + cap * 0.35, 220], [0, y + h]]));
    this.face(ring.map(([a, b]) => [a, y + bell, b]), [0, -1, 0], 160);
    this.turned(x, y, z, [[[r * 0.98, -h * 0.02, 200], [r * 1.10, 0, 220], [r * 1.12, h * 0.03], [r * 0.98, h * 0.06]], [[r * 0.98, h * 0.06, 150], [r * 1.0, bell * 0.6, 160], [r * 1.22, bell, 190]]], 12);
    const leaf = (a, y0, tall, out, wide) => {
      const c = Math.cos(a), s = Math.sin(a), rows = [[0, 0.02, 0.8], [0.45, 0.10, 1], [0.82, 0.42, 0.8], [1.0, 1.0, 0.42], [0.90, 1.12, 0.12]];
      const at = rows.map(([t, o, w]) => ({ y: y0 + tall * t, e: r * 1.0 + out * o, w: wide * w }));
      const skin = at.map((p, k) => {
        const q = at[Math.min(at.length - 1, k + 1)], b = at[Math.max(0, k - 1)], de = q.e - b.e, dy = q.y - b.y, l = Math.hypot(de, dy) || 1;
        return [-1, 0, 1].map((t) => {
          const e = p.e - Math.abs(t) * wide * 0.16, w = p.w * t * 0.5, ne = dy / l, up = -de / l, lean = t * 0.55, ll = Math.hypot(1, lean);
          return [x + c * e - s * w, p.y, z + s * e + c * w, (c * ne - s * lean) / ll, up, (s * ne + c * lean) / ll, 200 + w, p.y, k === 0 ? 170 : t ? 215 : 250];
        });
      });
      this.loft(skin, false);
      // Where it curls over, one sees it from behind.
      this.loft(skin.slice(2).map((row) => row.slice().reverse().map((q) => [q[0], q[1], q[2], -q[3], -q[4], -q[5], q[6], q[7], 150])), false);
    };
    for (let i = 0; i < 8; i++) leaf((i * 45 + 22.5) * RAD, y + h * 0.05, h * 0.36, r0 * 0.30, r * 0.78);
    for (let i = 0; i < 8; i++) leaf(i * 45 * RAD, y + h * 0.08, h * 0.60, r0 * 0.40, r * 0.80);
    for (let i = 0; i < 4; i++) {
      // The four stalks that roll up under the corners.
      const a = (i * 90 + 45) * RAD, c = Math.cos(a), s = Math.sin(a), e = r0 * 1.34, cy = y + bell - h * 0.085, k = h * 0.085;
      this.bar([[x + c * r * 1.04, y + h * 0.52, z + s * r * 1.04, r0 * 0.07], [x + c * r * 1.22, y + h * 0.70, z + s * r * 1.22, r0 * 0.08], [x + c * e, cy, z + s * e, r0 * 0.10]], 5, { ends: false });
      this.bar([[x + c * e - s * r0 * 0.12, cy, z + s * e + c * r0 * 0.12, k], [x + c * e + s * r0 * 0.12, cy, z + s * e - c * r0 * 0.12, k]], 8);
    }
  }

  // --- what lies on them ----------------------------------------------------

  /**
   * One of the three grooved plates of a Doric frieze, and the pegs under it.
   * Its face looks along z.
   */
  triglyph(x, y, z, w, h, d = 0.07, pegs = true) {
    const cut = 0.062, at = [[0, 0], [0.08, 1], [0.255, 1], [0.335, 0], [0.415, 1], [0.585, 1], [0.665, 0], [0.745, 1], [0.92, 1], [1, 0]];
    const up = h * 0.90, X = (t) => x - w / 2 + w * t, Z = (k) => z + d - (k ? 0 : cut);
    for (let i = 0; i + 1 < at.length; i++) {
      const [t0, k0] = at[i], [t1, k1] = at[i + 1], ao = [k0 ? 250 : 150, k1 ? 250 : 150, k1 ? 250 : 150, k0 ? 250 : 150];
      this.face([[X(t0), y, Z(k0)], [X(t1), y, Z(k1)], [X(t1), y + up, Z(k1)], [X(t0), y + up, Z(k0)]], [0, 0, 1], ao);
    }
    for (const s of [-1, 1]) this.face([[x + s * w / 2, y, z - 0.02], [x + s * w / 2, y, Z(0)], [x + s * w / 2, y + up, Z(0)], [x + s * w / 2, y + up, z - 0.02]], [s, 0, 0], 210);
    this.block(x, y + up, z + d / 2 - 0.01, w + 0.03, h - up, d + 0.05, { no: 'tk', under: 150 });
    if (!pegs) return this;
    this.block(x, y - 0.20, z + 0.05, w, 0.08, 0.10, { no: 'tk', under: 170 });
    for (let i = 0; i < 6; i++) {
      const c = x + w * ((i + 0.5) / 6 - 0.5), a = w * 0.050, b = w * 0.066;
      this.face([[c - b, y - 0.27, z + 0.092], [c + b, y - 0.27, z + 0.092], [c + a, y - 0.20, z + 0.080], [c - a, y - 0.20, z + 0.080]], [0, 0, 1], 235);
    }
    return this;
  }

  /**
   * A pediment: the low gable over a portico, its field set back behind the
   * cornice that climbs both sides of it.
   * @param {object} o `w`: across, `rise`: how high it gets in the middle,
   *   `d`: how far back it goes, `lip`: how far the cornice stands out in
   *   front of the field, `thick`: how high the cornice is; `both`: seen from
   *   behind too, `shut`: only closed there; `roof`: what it is covered with
   */
  gable(x, y, z, { w, rise, d, lip = 0.6, thick = 0.55, both = false, shut = false, roof = MAT.COPPER }) {
    const h = w / 2, l = Math.hypot(h, rise), c = h / l, s = rise / l, keep = [this.mat, this.dress, this.mark];
    this.of(keep[0], DRESS.ASHLAR);
    const inner = [[x - h + 0.1, y], [x + h - 0.1, y], [x, y + rise - 0.1]];
    // The field lies as deep behind the cornice at the back as it does in front.
    this.cutout(inner, both ? z - d + lip : z - d, z - lip, { back: both, sides: false, ao: 205 });
    this.of(keep[0], DRESS.CARVED);
    for (const side of [-1, 1]) {
      // Up one slope: (along it, square to it) is turned into x and y.
      const P = (a, b, q) => [x + side * (-h + a * c - b * s * 1), y + a * s + b * c, q];
      const prof = [[-thick * 0.45, 0], [-thick * 0.45, lip * 0.55], [-thick * 0.05, lip * 0.62], [-thick * 0.05, lip * 0.92], [thick * 0.42, lip], [thick * 0.55, lip * 1.12], [thick * 0.62, lip * 1.12]];
      // Cut plumb at the eaves, and in the middle where the two slopes meet.
      const ends = (b) => [b * s / c, l + b * s / c];
      const fronts = both ? [1, -1] : [1];
      for (const f of fronts) {
        const zz = (q) => (f > 0 ? z - lip + q : z - d + lip - q);
        for (let k = 0; k + 1 < prof.length; k++) {
          const [b0, q0] = prof[k], [b1, q1] = prof[k + 1], e0 = ends(b0), e1 = ends(b1);
          const n = [-side * s * (q0 - q1) * -1, c * (q0 - q1) * -1, (b1 - b0) * f];
          this.face([P(e0[0], b0, zz(q0)), P(e0[1], b0, zz(q0)), P(e1[1], b1, zz(q1)), P(e1[0], b1, zz(q1))],
            q1 - q0 > Math.abs(b1 - b0) ? [side * s, -c, f * 0.2] : n, k === 0 ? 170 : 235);
        }
      }
      // And the roof, from one front to the other.
      const b = thick * 0.62, e = ends(b), z1 = z + lip * 0.12, z0 = both ? z - d - lip * 0.12 : z - d;
      this.of(roof, roof === MAT.METAL ? DRESS.ASHLAR : DRESS.CARVED);
      this.face([P(e[0], b, z1), P(e[1], b, z1), P(e[1], b, z0), P(e[0], b, z0)], [-side * s, c, 0]);
      this.of(keep[0], DRESS.CARVED);
      // The ends at the eaves are cut the way the moulding goes: whatever stood
      // out past it would be seen from the inside.
      const near = (q) => z - lip + q, back = (q) => (both ? z - d + lip - q : z0);
      for (let k = 0; k + 1 < prof.length; k++) {
        const [b0, q0] = prof[k], [b1, q1] = prof[k + 1];
        if (b1 > b0) this.face([P(ends(b0)[0], b0, near(q0)), P(ends(b1)[0], b1, near(q1)), P(ends(b1)[0], b1, back(q1)), P(ends(b0)[0], b0, back(q0))], [-side, 0, 0], 220);
      }
      // What one sees of them from below, as far in as the cornice they lie on.
      const e0 = x - side * h, e1 = x - side * (h - 0.34), low = y - thick * 0.45 / c;
      this.face([[e0, low, near(0)], [e1, low, near(0)], [e1, low, back(0)], [e0, low, back(0)]], [0, -1, 0], 140);
    }
    // Over a flat roof it ends in the open, and there it is a plain wall.
    const up = thick * 0.62 / c;
    if (shut && !both) this.face([[x - h, y, z - d], [x + h, y, z - d], [x + h, y + up, z - d], [x, y + rise + up, z - d], [x - h, y + up, z - d]], [0, 0, -1], 225);
    return this.of(...keep);
  }

  /** A rectangle of the plan: x from and to, z from and to. */
  static rect(x0, x1, z0, z1) { return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]; }

  /** The same plan, in the city: what the collision is told. */
  plan(ring) { return ring.map(([x, z]) => this.spot(x, z)); }

  /** A round thing on the plan, as a ring of so many corners. */
  round(x, z, r, sides = 8) {
    return this.plan(Array.from({ length: sides }, (_, i) => [x + Math.cos((i + 0.5) / sides * TAU) * r, z + Math.sin((i + 0.5) / sides * TAU) * r]));
  }
}

const at = ([x, z], y) => [x, y, z];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export { ringCentroid };
