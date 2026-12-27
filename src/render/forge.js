// The workshop for whatever you hold in your hands.
//
// A rifle put together out of boxes looks like boxes because of its edges.
// Nothing that has been milled, moulded or carried about has a sharp one, and
// it is the broken edge that catches the light. So here every edge is taken
// off: a strip a millimetre or two wide runs along it, with the normal of the
// one face on this side and the normal of the other on that, and shaded
// between the two it looks round. It takes no more corners than a box has.
//
// Four ways to make something, which are the four a workshop has:
//   box    milled out of a block
//   turn   turned on a lathe, from an outline of its radius
//   cut    cut out of a plate, from an outline of its side
//   loft   moulded, from one cross section to the next
//
// And because what you hold is a hand's breadth from your eye and in the
// picture all the time, how much of its surroundings each corner sees is
// worked out here, once, from the solids themselves: the shade between a
// magazine and its well costs nothing after that, on a telephone either.

import { MeshBuild } from './meshbuild.js';

const RAD = Math.PI / 180;
const TAU = Math.PI * 2;

/** A turn in degrees: up and down about x, then round y, then a lean about z. */
export function turned([rx = 0, ry = 0, rz = 0]) {
  const a = Math.cos(rx * RAD), b = Math.sin(rx * RAD);
  const c = Math.cos(ry * RAD), d = Math.sin(ry * RAD);
  const e = Math.cos(rz * RAD), f = Math.sin(rz * RAD);
  // Ry * Rx * Rz, row by row.
  return [
    c * e + d * b * f, -c * f + d * b * e, d * a,
    a * f, a * e, -b,
    -d * e + c * b * f, d * f + c * b * e, c * a,
  ];
}
const times = (m, v) => [
  m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
  m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
  m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
];
const both = (m, k) => {
  const r = new Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = m[i * 3] * k[j] + m[i * 3 + 1] * k[3 + j] + m[i * 3 + 2] * k[6 + j];
  return r;
};
export const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mix = (a, b, t) => a + (b - a) * t;

/** How far a point is from a polygon, less than nothing inside it. */
function fromOutline(poly, x, y) {
  let best = Infinity, sign = 1;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const ex = poly[j][0] - poly[i][0], ey = poly[j][1] - poly[i][1];
    const wx = x - poly[i][0], wy = y - poly[i][1];
    const t = Math.min(1, Math.max(0, (wx * ex + wy * ey) / (ex * ex + ey * ey || 1)));
    const bx = wx - ex * t, by = wy - ey * t;
    best = Math.min(best, bx * bx + by * by);
    const a = y >= poly[i][1], b = y < poly[j][1], c = ex * wy > ey * wx;
    if ((a && b && c) || (!a && !b && !c)) sign = -sign;
  }
  return sign * Math.sqrt(best);
}

const area = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; s += p[i][0] * q[1] - q[0] * p[i][1]; } return s / 2; };

/** Triangles for a polygon that goes round against the clock, hollows and all. */
export function ears(poly) {
  const left = poly.map((_, i) => i), out = [];
  const turn = (a, b, c) => (poly[b][0] - poly[a][0]) * (poly[c][1] - poly[a][1]) - (poly[b][1] - poly[a][1]) * (poly[c][0] - poly[a][0]);
  for (let guard = poly.length * poly.length; left.length > 3 && guard > 0; guard--) {
    let cutOff = false;
    for (let i = 0; i < left.length; i++) {
      const a = left[(i + left.length - 1) % left.length], b = left[i], c = left[(i + 1) % left.length];
      const t = turn(a, b, c);
      if (Math.abs(t) < 1e-13) { left.splice(i, 1); cutOff = true; break; }
      if (t < 0) continue;
      if (left.some((k) => k !== a && k !== b && k !== c && turn(a, b, k) > 1e-13 && turn(b, c, k) > 1e-13 && turn(c, a, k) > 1e-13)) continue;
      out.push([a, b, c]); left.splice(i, 1); cutOff = true;
      break;
    }
    if (!cutOff) break;
  }
  if (left.length === 3 && Math.abs(turn(left[0], left[1], left[2])) > 1e-13) out.push([left[0], left[1], left[2]]);
  return out;
}

/** What of a polygon lies in a rectangle. */
function within(poly, x0, y0, x1, y1) {
  let p = poly;
  for (const [k, at, keep] of [[0, x0, 1], [0, x1, -1], [1, y0, 1], [1, y1, -1]]) {
    const q = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length];
      const da = (a[k] - at) * keep, db = (b[k] - at) * keep;
      if (da >= 0) q.push(a);
      if ((da > 0 && db < 0) || (da < 0 && db > 0)) {
        const t = da / (da - db), c = [mix(a[0], b[0], t), mix(a[1], b[1], t)];
        c[k] = at;
        q.push(c);
      }
    }
    p = q;
    if (p.length < 3) return [];
  }
  return p;
}

/**
 * An outline with its corners rounded: [across, up, radius]. Every point comes
 * back with which way it faces, so that what was flat stays flat and what is
 * round is shaded round.
 *
 * @param {number[][]} outline
 * @param {number} least no corner is left sharper than this
 * @returns {{at: number[], n: number[]}[]} against the clock
 */
export function rounded(outline, least) {
  const p = area(outline) < 0 ? outline.slice().reverse() : outline, n = p.length, out = [];
  const way = p.map((a, i) => { const b = p[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l, l]; });
  const cut = p.map((a, i) => {
    const d1 = way[(i + n - 1) % n], d2 = way[i];
    const turn = Math.atan2(d1[0] * d2[1] - d1[1] * d2[0], d1[0] * d2[0] + d1[1] * d2[1]);
    const t = Math.tan(Math.abs(turn) / 2);
    // As round as it was asked for, or as there is room for.
    const reach = Math.min(Math.max(a[2] || 0, least) * t, d1[2] * 0.48, d2[2] * 0.48);
    return { turn, reach, r: t > 1e-6 ? reach / t : 0 };
  });
  for (let i = 0; i < n; i++) {
    const d1 = way[(i + n - 1) % n], { turn, reach, r } = cut[i];
    const n1 = [d1[1], -d1[0]], from = [p[i][0] - d1[0] * reach, p[i][1] - d1[1] * reach], side = Math.sign(turn) || 1;
    const middle = [from[0] - n1[0] * r * side, from[1] - n1[1] * r * side];
    const parts = Math.abs(turn) < 0.02 ? 0 : Math.max(1, Math.ceil(Math.abs(turn) / 0.62));
    for (let k = 0; k <= parts; k++) {
      const a = parts ? turn * k / parts : 0, c = Math.cos(a), s = Math.sin(a);
      const m = [n1[0] * c - n1[1] * s, n1[0] * s + n1[1] * c];
      out.push({ at: [middle[0] + m[0] * r * side, middle[1] + m[1] * r * side], n: m });
    }
  }
  return out;
}

/** How far out of a corner that is, or into it: the farthest of three distances to its sides. */
function corner3(x, y, z) {
  const a = x > 0 ? x : 0, b = y > 0 ? y : 0, c = z > 0 ? z : 0;
  return Math.sqrt(a * a + b * b + c * c) + Math.min(Math.max(x, y, z), 0);
}

/** At what distances the shade is looked for, and what each is worth. */
const STEPS = [[0.004, 0.30], [0.010, 0.28], [0.022, 0.24], [0.045, 0.18]];

export class Forge extends MeshBuild {
  constructor() {
    super();
    /** What there is so far, as solids, for the shade between them. */
    this.solids = [];
    this.notes = {};
    /** Which of the parts that move on their own is being made: 0 for none. */
    this.move = 0;
    /** How much is taken off an edge, in metres. */
    this.bevel = 0.0016;
    /** Faces are cut into pieces of this size, so that shade has corners to lie on. */
    this.cell = 0.017;
    /** How many of the corners round something are made, for what is far away: 1 is all of them. */
    this.grain = 1;
    this.r = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    this.t = [0, 0, 0];
  }

  /** So many corners round something, or fewer if it is meant for far away. */
  _round(n, least) { return this.grain === 1 ? n : Math.min(n, Math.max(least, Math.round(n * this.grain))); }

  /** Whatever is made in here is made at a place and with a turn of its own. */
  at(place, turn, make) {
    const { r, t } = this;
    this.t = add(times(r, place), t);
    this.r = both(r, turned(turn || []));
    make(this);
    this.r = r; this.t = t;
    return this;
  }

  /** The same, for whoever knows where its x and its y are to point. */
  along(place, x, y, make) {
    const { r, t } = this, u = unit(x), v = unit(add(y, u, -dot(y, u))), w = cross(u, v);
    this.t = add(times(r, place), t);
    this.r = both(r, [u[0], v[0], w[0], u[1], v[1], w[1], u[2], v[2], w[2]]);
    make(this);
    this.r = r; this.t = t;
    return this;
  }

  /** Remembers where something is, for whoever moves it later. */
  note(name, place) { this.notes[name] = [...add(times(this.r, place), this.t), this.move]; return this; }

  /** Whatever is made in here moves as one of its own. */
  moving(id, make) {
    const was = this.move;
    this.move = id;
    make(this);
    this.move = was;
    return this;
  }

  vertex(p, n, part) {
    const q = times(this.r, p), m = times(this.r, n), t = this.t;
    this.v.push(q[0] + t[0], q[1] + t[1], q[2] + t[2], m[0], m[1], m[2], part + this.move * 100, 1);
    this.n++;
  }

  _solid(s) { s.r = this.r; s.t = this.t; s.move = this.move; this.solids.push(s); }

  /** A sheet of corners, joined up. at(i, j) gives where one is and which way it faces. */
  sheet(nu, nv, at, part) {
    const base = this.n, p = [], n = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const [a, b] = at(i, j); p.push(a); n.push(b); this.vertex(a, b, part); }
    const w = nu + 1;
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = j * w + i, b = a + 1, c = b + w, d = a + w;
        this._face(base, p, n, a, b, c); this._face(base, p, n, a, c, d);
      }
    }
  }

  /** One triangle, wound to agree with the normals it was given, or none if it has no width. */
  _face(base, p, n, a, b, c) {
    const g = cross(sub(p[b], p[a]), sub(p[c], p[a]));
    if (g[0] * g[0] + g[1] * g[1] + g[2] * g[2] < 1e-20) return;
    const m = [n[a][0] + n[b][0] + n[c][0], n[a][1] + n[b][1] + n[c][1], n[a][2] + n[b][2] + n[c][2]];
    if (dot(g, m) >= 0) this.i.push(base + a, base + b, base + c);
    else this.i.push(base + c, base + b, base + a);
  }

  /** Milled out of a block, from its middle, with its edges taken off. */
  box(cx, cy, cz, w, h, d, part, rotY = 0, bevel = this.bevel) {
    if (rotY) {
      this.at([cx, cy, cz], [0, -rotY / RAD, 0], () => this.box(0, 0, 0, w, h, d, part, 0, bevel));
      return this;
    }
    const c = [cx, cy, cz], H = [w / 2, h / 2, d / 2];
    const b = Math.min(bevel, Math.min(w, h, d) * 0.3);
    const cells = H.map((k) => Math.max(1, Math.round((k - b) * 2 / this.cell)));
    const along = (k, i) => c[k] + (H[k] - b) * (2 * i / cells[k] - 1);
    for (let a = 0; a < 3; a++) {
      const u = (a + 1) % 3, v = (a + 2) % 3;
      for (const s of [1, -1]) {
        const n = [0, 0, 0]; n[a] = s;
        this.sheet(cells[u], cells[v], (i, j) => {
          const p = [0, 0, 0]; p[a] = c[a] + s * H[a]; p[u] = along(u, i); p[v] = along(v, j);
          return [p, n];
        }, part);
        // The edges between this face and the next, which run along the third axis.
        if (b > 0) for (const q of [1, -1]) {
          const m = [0, 0, 0]; m[u] = q;
          this.sheet(cells[v], 1, (i, j) => {
            const p = [0, 0, 0];
            p[v] = along(v, i); p[a] = c[a] + s * (H[a] - (j ? b : 0)); p[u] = c[u] + q * (H[u] - (j ? 0 : b));
            return [p, j ? m : n];
          }, part);
        }
      }
    }
    if (b > 0) for (const x of [1, -1]) for (const y of [1, -1]) for (const z of [1, -1]) {
      const at = [c[0] + x * H[0], c[1] + y * H[1], c[2] + z * H[2]];
      const p = [[at[0], at[1] - y * b, at[2] - z * b], [at[0] - x * b, at[1], at[2] - z * b], [at[0] - x * b, at[1] - y * b, at[2]]];
      const n = [[x, 0, 0], [0, y, 0], [0, 0, z]], base = this.n;
      p.forEach((q, i) => this.vertex(q, n[i], part));
      this._face(base, p, n, 0, 1, 2);
    }
    this._solid({ box: H, c });
    return this;
  }

  /**
   * Turned on a lathe that runs along z. The outline is how far back and how
   * far from the middle, [z, r], and goes from the back round the outside to
   * the front: from there on inwards it is a bore.
   */
  turn(points, part, { x = 0, y = 0, seg = 0, bevel = this.bevel, solid = true } = {}) {
    const line = [];
    for (const [z, r] of points) { const l = line[line.length - 1]; if (!l || Math.hypot(l[0] - z, l[1] - r) > 1e-6) line.push([z, r]); }
    const ways = [];
    for (let i = 0; i + 1 < line.length; i++) {
      const dz = line[i + 1][0] - line[i][0], dr = line[i + 1][1] - line[i][1], l = Math.hypot(dz, dr);
      ways.push({ z: dz / l, r: dr / l, l, n: [dr / l, -dz / l] });
    }
    // Where each ring of corners goes: an edge gives two, with a strip between.
    const rings = [{ z: line[0][0], r: line[0][1], n: ways[0].n }];
    for (let i = 0; i < ways.length; i++) {
      const w = ways[i], next = ways[i + 1], from = rings[rings.length - 1];
      let end = line[i + 1], n = w.n, then = null;
      if (next) {
        const c = w.n[0] * next.n[0] + w.n[1] * next.n[1];
        if (c < 0.92) {
          const b = Math.min(bevel, w.l * 0.3, next.l * 0.3);
          end = [end[0] - w.z * b, end[1] - w.r * b];
          then = { z: line[i + 1][0] + next.z * b, r: line[i + 1][1] + next.r * b, n: next.n };
        } else {
          const s = [w.n[0] + next.n[0], w.n[1] + next.n[1]], l = Math.hypot(s[0], s[1]) || 1;
          n = [s[0] / l, s[1] / l];
        }
      }
      const more = Math.floor(Math.hypot(end[0] - from.z, end[1] - from.r) / (this.cell * 1.3));
      for (let k = 1; k <= more; k++) {
        const t = k / (more + 1), m = [mix(from.n[0], n[0], t), mix(from.n[1], n[1], t)], l = Math.hypot(m[0], m[1]) || 1;
        rings.push({ z: mix(from.z, end[0], t), r: mix(from.r, end[1], t), n: [m[0] / l, m[1] / l] });
      }
      rings.push({ z: end[0], r: end[1], n });
      if (then) rings.push(then);
    }
    const widest = Math.max(...line.map((p) => p[1]));
    const round = this._round(seg || Math.min(40, Math.max(10, Math.round(TAU * widest / 0.0048))), 6);
    this.sheet(round, rings.length - 1, (i, j) => {
      const g = rings[j], a = i / round * TAU, c = Math.cos(a), s = Math.sin(a);
      return [[x + c * g.r, y + s * g.r, g.z], [c * g.n[1], s * g.n[1], g.n[0]]];
    }, part);
    if (solid) {
      // The outside of it, up to where the outline turns back into the bore.
      for (let i = 0; i + 1 < line.length; i++) {
        if (line[i + 1][0] < line[i][0] - 1e-6) this._solid({ tube: [line[i][0], line[i + 1][0], line[i][1], line[i + 1][1]], c: [x, y, 0] });
      }
    }
    return this;
  }

  /** What the plain builder calls a cylinder. */
  cylinder(cx, cy, cz, rBottom, rTop, h, seg, part, axis = 'z') {
    const ends = h < 0 ? [[0, rBottom], [h, rTop]] : [[h, rTop], [0, rBottom]];
    const line = [[ends[0][0], 0], ends[0], ends[1], [ends[1][0], 0]];
    const make = () => this.turn(line, part);
    this.at([cx, cy, cz], axis === 'y' ? [-90, 0, 0] : axis === 'x' ? [0, 90, 0] : null, make);
    return this;
  }

  /**
   * Cut out of a plate. The outline is what it looks like from the side,
   * [z, y, how round the corner is], and it is as wide as it is said to be.
   *
   * @param {{x?: number, bevel?: number, wide?: Function}} [o] wide says how
   *   much of the width there is at a place, for what gets thinner upwards
   */
  cut(outline, width, part, { x = 0, bevel = this.bevel, wide = null } = {}) {
    const b = Math.min(bevel, width * 0.3), half = width / 2;
    const w = (p) => (wide ? wide(p[0], p[1]) : 1) * half;
    const { rim, inner, us, vs } = this._squared(rounded(outline, b * 1.2), b);
    const across = Math.max(1, Math.round((width - 2 * b) / this.cell)), n = rim.length;
    // Round the edge of the plate.
    this.sheet(n, across, (i, j) => {
      const e = rim[i % n];
      return [[x + (w(e.at) - b) * (2 * j / across - 1), e.at[1], e.at[0]], [0, e.n[1], e.n[0]]];
    }, part);
    for (const s of [1, -1]) {
      this.sheet(n, 1, (i, j) => {
        const e = rim[i % n], q = inner[i % n];
        return j ? [[x + s * w(q), q[1], q[0]], [s, 0, 0]] : [[x + s * (w(e.at) - b), e.at[1], e.at[0]], [0, e.n[1], e.n[0]]];
      }, part);
    }
    // Its two sides, a square at a time.
    for (let j = 0; j + 1 < vs.length; j++) {
      for (let i = 0; i + 1 < us.length; i++) {
        const bit = within(inner, us[i], vs[j], us[i + 1], vs[j + 1]);
        if (bit.length < 3) continue;
        const three = ears(bit);
        for (const s of [1, -1]) {
          const base = this.n, p = bit.map((q) => [x + s * w(q), q[1], q[0]]), m = bit.map(() => [s, 0, 0]);
          p.forEach((q) => this.vertex(q, m[0], part));
          for (const t of three) this._face(base, p, m, t[0], t[1], t[2]);
        }
      }
    }
    this._solid({ plate: rim.map((e) => e.at), half, c: [x, 0, 0] });
    return this;
  }

  /**
   * The rim of a plate, the outline of its flat side, and the squares that
   * side is cut into. Where a line between two squares meets the rim the rim
   * gets a corner too, or there would be a crack along it one could see the
   * street through.
   */
  _squared(rim, b) {
    const of = (e) => [e.at[0] - e.n[0] * b, e.at[1] - e.n[1] * b];
    const flat = rim.map(of), lines = [0, 1].map((k) => {
      const lo = Math.min(...flat.map((p) => p[k])), hi = Math.max(...flat.map((p) => p[k])), n = Math.max(1, Math.round((hi - lo) / this.cell));
      return Array.from({ length: n + 1 }, (_, i) => mix(lo, hi, i / n));
    });
    const out = [];
    rim.forEach((e, i) => {
      const f = rim[(i + 1) % rim.length], p = flat[i], q = flat[(i + 1) % rim.length], cuts = [];
      out.push(e);
      lines.forEach((L, k) => L.forEach((at) => { const t = (at - p[k]) / (q[k] - p[k]); if (t > 1e-6 && t < 1 - 1e-6) cuts.push(t); }));
      cuts.sort((a, c) => a - c).forEach((t, k) => {
        if (k && t - cuts[k - 1] < 1e-6) return;
        const m = [mix(e.n[0], f.n[0], t), mix(e.n[1], f.n[1], t)];
        // Straight between the two, on the rim as on the side.
        out.push({ at: [mix(e.at[0], f.at[0], t), mix(e.at[1], f.at[1], t)], n: m });
      });
    });
    return { rim: out, inner: out.map(of), us: lines[0], vs: lines[1] };
  }

  /**
   * Moulded: from one cross section to the next. Each has its middle, two ways
   * across and how far it reaches along them, and how square it is: 2 is an
   * ellipse, 6 nearly a rectangle.
   *
   * @param {{p: number[], u: number[], v: number[], a: number, b: number, e?: number}[]} rings
   * @param {{seg?: number, ends?: 'round'|'flat'|'open', solid?: boolean}} [o]
   */
  loft(rings, part, { seg: most = 14, ends = 'round', solid = true } = {}) {
    let all = rings;
    const seg = this._round(most, 5);
    const cap = (g, way) => {
      const deep = Math.min(g.a, g.b), out = [];
      if (ends === 'round') for (const d of this.grain < 0.7 ? [45] : [28, 54, 76]) out.push({ ...g, p: add(g.p, way, deep * Math.sin(d * RAD)), a: g.a * Math.cos(d * RAD), b: g.b * Math.cos(d * RAD) });
      else for (const [k, on] of [[0.35, 0.8], [1, 1]]) out.push({ ...g, p: add(g.p, way, this.bevel * on), a: g.a - this.bevel * k * 1.4, b: g.b - this.bevel * k * 1.4 });
      out.push({ ...g, p: add(g.p, way, ends === 'round' ? deep : this.bevel), a: 1e-5, b: 1e-5 });
      return out;
    };
    if (ends !== 'open') {
      const n = rings.length;
      const back = unit(sub(rings[0].p, rings[1].p)), on = unit(sub(rings[n - 1].p, rings[n - 2].p));
      all = [...cap(rings[0], back).reverse(), ...rings, ...cap(rings[n - 1], on)];
    }
    const spread = (t, e) => { const c = Math.cos(t), s = Math.sin(t), k = 2 / e; return [Math.sign(c) * Math.pow(Math.abs(c), k), Math.sign(s) * Math.pow(Math.abs(s), k)]; };
    const P = all.map((g) => { const row = []; for (let i = 0; i < seg; i++) { const [c, s] = spread(i / seg * TAU, g.e || 2); row.push(add(add(g.p, g.u, g.a * c), g.v, g.b * s)); } return row; });
    const last = all.length - 1;
    this.sheet(seg, last, (i, j) => {
      const k = i % seg, p = P[j][k];
      const round = sub(P[j][(k + 1) % seg], P[j][(k + seg - 1) % seg]), on = sub(P[Math.min(last, j + 1)][k], P[Math.max(0, j - 1)][k]);
      let n = cross(round, on);
      // At the very tip there is no round any more.
      if (Math.hypot(...n) < 1e-9) n = j < last / 2 ? sub(all[0].p, all[Math.min(last, 3)].p) : sub(all[last].p, all[Math.max(0, last - 3)].p);
      else if (dot(n, sub(p, all[j].p)) < 0) n = [-n[0], -n[1], -n[2]];
      return [p, unit(n)];
    }, part);
    if (solid) {
      // For the shade it need not be as smooth as it looks: a stretch as long
      // as it is thick is one piece.
      for (let i = 0, k = 1; k < rings.length; k++) {
        const g = rings[i], h = rings[k], ra = Math.min(g.a, g.b), rb = Math.min(h.a, h.b);
        if (k + 1 < rings.length && Math.hypot(...sub(h.p, g.p)) < Math.max(g.a, g.b) * 1.1) continue;
        i = k;
        const long = (q) => (q.a > q.b ? [q.u, q.a - q.b] : [q.v, q.b - q.a]);
        const [ga, gl] = long(g), [ha, hl] = long(h);
        for (const s of gl > ra * 0.4 ? [-1, 0, 1] : [0]) this._solid({ rod: [add(g.p, ga, gl * s), add(h.p, ha, hl * s), ra, rb], c: [0, 0, 0] });
      }
    }
    return this;
  }

  /**
   * Moulded along a line that bends: fingers, cables, a trigger guard.
   *
   * @param {number[][]} path
   * @param {(number|number[])[]} wide how far it reaches at each point, one
   *   number or two: across `side`, and across that
   * @param {{side?: number[], e?: number, fine?: number}} [o] side is held to
   *   as far as the bends let it; fine is how many rings a stretch
   */
  limb(path, wide, part, { side = [1, 0, 0], e = 2, fine = 3, ...rest } = {}) {
    const at = (i) => path[Math.max(0, Math.min(path.length - 1, i))];
    const size = (i) => { const s = wide[Math.max(0, Math.min(wide.length - 1, i))]; return typeof s === 'number' ? [s, s] : s; };
    const P = [], S = [], rings = this._round(fine, 1);
    for (let i = 0; i + 1 < path.length; i++) {
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], s0 = size(i), s1 = size(i + 1);
      for (let k = 0; k < rings; k++) {
        const t = k / rings, t2 = t * t, t3 = t2 * t;
        P.push([0, 1, 2].map((q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3)));
        S.push([mix(s0[0], s1[0], t), mix(s0[1], s1[1], t)]);
      }
    }
    P.push(at(path.length - 1)); S.push(size(path.length - 1));
    return this.loft(P.map((p, i) => {
      const on = unit(sub(P[Math.min(P.length - 1, i + 1)], P[Math.max(0, i - 1)]));
      const u = unit(add(side, on, -dot(side, on)));
      return { p, u, v: cross(on, u), a: S[i][0], b: S[i][1], e };
    }), part, rest);
  }

  /** A ball, or an egg. */
  icosphere(cx, cy, cz, r, seg, rings, part) {
    const [a, b, c] = typeof r === 'number' ? [r, r, r] : r, u = this._round(Math.max(12, seg), 6), w = this._round(Math.max(8, rings), 4);
    this.sheet(u, w, (i, j) => {
      const f = (j / w - 0.5) * Math.PI, t = i / u * TAU, n = [Math.cos(f) * Math.cos(t), Math.sin(f), Math.cos(f) * Math.sin(t)];
      return [[cx + n[0] * a, cy + n[1] * b, cz + n[2] * c], unit([n[0] / a, n[1] / b, n[2] / c])];
    }, part);
    this._solid({ rod: [[cx, cy, cz], [cx, cy, cz], Math.min(a, b, c), Math.min(a, b, c)], c: [0, 0, 0] });
    return this;
  }

  /** How far a place is from one of the solids. */
  _far(s, x, y, z) {
    const r = s.r, px = x - s.t[0], py = y - s.t[1], pz = z - s.t[2], c = s.c;
    const qx = r[0] * px + r[3] * py + r[6] * pz - c[0], qy = r[1] * px + r[4] * py + r[7] * pz - c[1], qz = r[2] * px + r[5] * py + r[8] * pz - c[2];
    if (s.box) return corner3(Math.abs(qx) - s.box[0], Math.abs(qy) - s.box[1], Math.abs(qz) - s.box[2]);
    if (s.tube) {
      const [z0, z1, r0, r1] = s.tube, t = Math.min(1, Math.max(0, (qz - z0) / (z1 - z0)));
      return corner3(Math.sqrt(qx * qx + qy * qy) - mix(r0, r1, t), Math.abs(qz - (z0 + z1) / 2) - Math.abs(z0 - z1) / 2, -1);
    }
    if (s.plate) return corner3(fromOutline(s.plate, qz, qy), Math.abs(qx) - s.half, -1);
    const a = s.rod[0], b = s.rod[1], ax = b[0] - a[0], ay = b[1] - a[1], az = b[2] - a[2], l = ax * ax + ay * ay + az * az;
    const t = l > 1e-12 ? Math.min(1, Math.max(0, ((qx - a[0]) * ax + (qy - a[1]) * ay + (qz - a[2]) * az) / l)) : 0;
    const dx = qx - a[0] - ax * t, dy = qy - a[1] - ay * t, dz = qz - a[2] - az * t;
    return Math.sqrt(dx * dx + dy * dy + dz * dz) - mix(s.rod[2], s.rod[3], t);
  }

  /** The middle of a solid and how far it reaches, so that most need not be asked. */
  _reach(s) {
    let c, r;
    if (s.box) { c = s.c; r = Math.hypot(...s.box); }
    else if (s.tube) { const [a, b, p, q] = s.tube; c = [s.c[0], s.c[1], (a + b) / 2]; r = Math.hypot((a - b) / 2, Math.max(p, q)); }
    else if (s.plate) {
      const m = s.plate.reduce((o, p) => [Math.min(o[0], p[0]), Math.min(o[1], p[1]), Math.max(o[2], p[0]), Math.max(o[3], p[1])], [1e9, 1e9, -1e9, -1e9]);
      c = [s.c[0], (m[1] + m[3]) / 2, (m[0] + m[2]) / 2]; r = Math.hypot((m[2] - m[0]) / 2, (m[3] - m[1]) / 2, s.half);
    } else { const [a, b, p, q] = s.rod; c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]; r = Math.hypot(...sub(a, b)) / 2 + Math.max(p, q); }
    s.at = add(times(s.r, c), s.t); s.reach = r;
  }

  /**
   * How much of what is round it each corner sees: from the corner outwards,
   * at four distances, how much nearer something is than it would be with
   * nothing there. Two centimetres are the shade in a joint, five the shade
   * under a rail.
   *
   * @param {Set<number>|null} [loose] the parts that come out of where they
   *   were made: only they themselves keep the light from them
   */
  shade(loose = null) {
    const S = this.solids, V = this.v, far = 0.045, cell = 0.06, cells = new Map();
    const key = (x, y, z) => (x + 512) * 1048576 + (y + 512) * 1024 + z + 512, at = (q) => Math.floor(q / cell);
    S.forEach((s, id) => {
      this._reach(s);
      const m = s.reach + far * 1.5, [a, b, c] = s.at;
      for (let x = at(a - m); x <= at(a + m); x++) for (let y = at(b - m); y <= at(b + m); y++) for (let z = at(c - m); z <= at(c + m); z++) {
        const k = key(x, y, z), list = cells.get(k);
        if (list) list.push(id); else cells.set(k, [id]);
      }
    });
    const near = [], off = [], h = far * 0.5;
    for (let o = 0; o < V.length; o += 8) {
      const x = V[o], y = V[o + 1], z = V[o + 2], nx = V[o + 3], ny = V[o + 4], nz = V[o + 5], mx = x + nx * h, my = y + ny * h, mz = z + nz * h;
      const list = cells.get(key(at(mx), at(my), at(mz))), move = Math.floor(V[o + 6] / 100), alone = loose !== null && loose.has(move);
      let n = 0, dark = 0;
      if (list) for (let k = 0; k < list.length; k++) {
        const s = S[list[k]];
        if (alone && s.move !== move) continue;
        const dx = mx - s.at[0], dy = my - s.at[1], dz = mz - s.at[2], m = s.reach + far * 1.5;
        if (dx * dx + dy * dy + dz * dz >= m * m) continue;
        // A step this way brings it nearer by a step at most.
        const d = this._far(s, x, y, z);
        if (d < far * 2) { near[n] = s; off[n++] = d; }
      }
      for (const [t, share] of STEPS) {
        let d = t;
        for (let k = 0; k < n; k++) if (off[k] < t + d) { const q = this._far(near[k], x + nx * t, y + ny * t, z + nz * t); if (q < d) d = q; }
        dark += (t - Math.max(d, 0)) / t * share;
      }
      V[o + 7] = Math.max(0, 1 - dark * 1.15);
    }
    return this;
  }
}
