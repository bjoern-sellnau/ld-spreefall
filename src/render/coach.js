// The bodies of the cars, the way a coachbuilder goes about it: a skin that runs
// round the whole car from the sill up to the windows, a bonnet and a lid that
// close it, a cabin that stands on it with its roof, and four wheels under
// arches that are cut out of the skin.
//
// A sort of car is a page of measures and a few lines: how high its edge runs
// from the nose to the tail, how far the nose leans back, where the windscreen
// starts and how it is raked. Out of those comes a surface one can ask at any
// place, and out of the surface comes a net, as fine as it is wanted, whose
// corners know which way the surface faces there and not only which way the net
// does. So a coarse one shines like a fine one.
//
// What has no thickness is not built: the gaps round the doors, the lamps, the
// grille and the posts between the windows are drawn by the shader
// (src/shaders/cars.js), which is told by every corner how far round the car it
// is. The measures are in src/game/coaches.js.

import { COACHES, BOOT } from '../game/coaches.js';

/** What a corner belongs to. The shader has a line for each. */
export const PANEL = {
  SKIN: 0, DECK: 1, CABIN: 2, ROOF: 3, UNDER: 4, TYRE: 5, RIM: 6, DISC: 7, TRIM: 8, MIRROR: 9,
  BACKGLASS: 10, PLATE: 11, SIGN: 12, HANDLE: 13,
};

/** Bytes a corner: three shorts of place and one of what it is, the normal, two shorts of where on it. */
export const COACH_CORNER = 16;
/** As far as a place can be from the middle, and as far as one can be along something, in metres. */
export const COACH_REACH = 8, COACH_ALONG = 16;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, k) => a + (b - a) * k;
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** A smooth line through points that does not swing past any of them. */
export function line(points) {
  const n = points.length, x = points.map((p) => p[0]), y = points.map((p) => p[1]);
  const h = [], d = [], m = [];
  for (let i = 0; i + 1 < n; i++) { h.push(x[i + 1] - x[i]); d.push((y[i + 1] - y[i]) / h[i]); }
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i + 1 < n; i++) {
    const a = 2 * h[i] + h[i - 1], b = h[i] + 2 * h[i - 1];
    m[i] = d[i - 1] * d[i] <= 0 ? 0 : (a + b) / (a / d[i - 1] + b / d[i]);
  }
  return (q) => {
    if (q <= x[0]) return y[0];
    if (q >= x[n - 1]) return y[n - 1];
    let i = 0; while (q > x[i + 1]) i++;
    const t = (q - x[i]) / h[i], u = 1 - t;
    return y[i] * (1 + 2 * t) * u * u + m[i] * h[i] * t * u * u + y[i + 1] * (3 - 2 * t) * t * t - m[i + 1] * h[i] * t * t * u;
  };
}

/**
 * Half of a car seen from above, from the middle of the nose round to the
 * middle of the tail: straight sides and round corners, rounder in front.
 * @returns {{long:number, at:(p:number)=>{x:number,z:number,nx:number,nz:number}, find:(z:number)=>number}}
 */
export function outline(front, back, half, mid, nose, tail) {
  const place = (a) => {
    const s = Math.sin(a), c = Math.max(Math.cos(a), 0), k = 2 / (s < 0 ? nose : tail);
    return [half * Math.pow(c, k), mid + (s < 0 ? front - mid : back - mid) * Math.pow(Math.abs(s), k)];
  };
  // As many points as it takes for none to be further than a centimetre from the next.
  const xs = [], zs = [], ps = [0];
  const walk = (a, A, b, B, deep) => {
    if (deep < 16 && Math.hypot(A[0] - B[0], A[1] - B[1]) > 0.012) {
      const m = (a + b) / 2, M = place(m);
      walk(a, A, m, M, deep + 1); walk(m, M, b, B, deep + 1);
    } else { xs.push(B[0]); zs.push(B[1]); }
  };
  const from = -Math.PI / 2, to = Math.PI / 2, A = [0, front], B = [half, mid], C = [0, back];
  xs.push(0); zs.push(front);
  walk(from, A, 0, B, 0); walk(0, B, to, C, 0);
  for (let i = 1; i < xs.length; i++) ps.push(ps[i - 1] + Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1]));
  const long = ps[ps.length - 1];
  const facing = (x, z) => {
    const n = z < mid ? nose : tail, l = z < mid ? mid - front : back - mid, s = Math.abs(z - mid) / l;
    const gx = Math.pow(x / half, n - 1) / half, gz = Math.pow(s, n - 1) / l * (z < mid ? -1 : 1), k = Math.hypot(gx, gz) || 1;
    return [gx / k, gz / k];
  };
  const seek = (list, v) => { let a = 0, b = list.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (list[m] <= v) a = m; else b = m; } return a; };
  return {
    long,
    at(p) {
      const q = clamp(p, 0, long), i = seek(ps, q), t = (q - ps[i]) / (ps[i + 1] - ps[i] || 1);
      const x = mix(xs[i], xs[i + 1], t), z = mix(zs[i], zs[i + 1], t), [nx, nz] = q <= 0 ? [0, -1] : q >= long ? [0, 1] : facing(x, z);
      return { x, z, nx, nz };
    },
    /** How far round it is as far back as that. */
    find(z) { const i = seek(zs, clamp(z, front, back)); return mix(ps[i], ps[i + 1], clamp((z - zs[i]) / (zs[i + 1] - zs[i] || 1), 0, 1)); },
  };
}

/** How fine a net is: metres between two corners round the ends, along the sides, steps over an arch, rows. */
export const NETS = [
  { end: 0.075, side: 0.17, arch: 14, rows: 9, roll: 3, across: 10, cabin: 0.13, storeys: 6, cant: 3, wheel: 30, ring: 9, bits: 2 },
  { end: 0.15, side: 0.34, arch: 8, rows: 6, roll: 2, across: 6, cabin: 0.26, storeys: 3, cant: 2, wheel: 18, ring: 6, bits: 1 },
  { end: 0.36, side: 0.80, arch: 4, rows: 3, roll: 1, across: 4, cabin: 0.60, storeys: 2, cant: 1, wheel: 10, ring: 3, bits: 0 },
  { end: 0.95, side: 2.40, arch: 0, rows: 1, roll: 1, across: 2, cabin: 1.40, storeys: 1, cant: 0, wheel: 6, ring: 0, bits: 0 },
];

/** A sort of car as a surface: every line of it as something one can ask. */
export function drawn(name) {
  const c = COACHES[name], back = c.L, axle = [c.nose_, c.nose_ + c.base], r = c.tyre[0], arch = r + c.arch;
  const plan = outline(0, c.L, c.W / 2, c.L * c.mid, c.nose, c.tail);
  const edge = line(c.edge), crown = line(c.crown), sill = line(c.sill), side = line(c.side), nose = line(c.front), tail = line(c.back);
  /** How low the skin comes at such a place: to the sill, or over the wheel. */
  const low = (z) => {
    for (const a of axle) { const d = z - a; if (Math.abs(d) < arch) return Math.max(sill(z), r + Math.sqrt(arch * arch - d * d)); }
    return sill(z);
  };
  /** The skin: so far round, so high. */
  const skin = (p, y) => {
    const o = plan.at(p), s = o.nx * o.nx, top = edge(o.z);
    let inward = s * side(y) + (1 - s) * (o.nz < 0 ? nose(y) : tail(y));
    const over = clamp((y - top + c.roll) / c.roll, 0, 1);
    inward += c.roll * (1 - Math.sqrt(1 - over * over));
    for (const a of axle) inward -= c.lip * s * smooth(0.055, 0.010, Math.hypot(o.z - a, y - r) - arch);
    return [o.x - o.nx * inward, y, o.z - o.nz * inward];
  };
  const skinFaces = (p, y) => {
    const o = plan.at(p), e = 0.006, top = edge(o.z), y0 = Math.min(y - e, top - 2 * e), y1 = Math.min(y + e, top - 1e-4);
    const a = skin(p - e, y), b = skin(p + e, y), u = skin(p, y0), v = skin(p, y1);
    // Round the middle of either end the other half is this one in a mirror.
    if (p < e) { a[0] = -b[0]; a[2] = b[2]; } if (p > plan.long - e) { b[0] = -a[0]; b[2] = a[2]; }
    return unit(cross([v[0] - u[0], v[1] - u[1], v[2] - u[2]], [b[0] - a[0], b[1] - a[1], b[2] - a[2]]));
  };
  // The cabin: a ring at the belt and one under the roof, and the way between them.
  // Both are widest where the post between the doors is, so that one stands upright.
  const k = c.cabin, rail = line(k.rail), post = c.doors[1];
  const low_ = outline(k.front[0], k.back[0], k.half[0], post, k.nose[0], k.tail[0]);
  // What is over what goes by the angle the two are at, each on its own ring.
  const angle = (x, z) => {
    const ahead = z < post, n = (ahead ? k.nose[0] : k.tail[0]) / 2, s = Math.abs(z - post) / Math.abs((ahead ? k.front[0] : k.back[0]) - post);
    return Math.atan2(Math.pow(clamp(s, 0, 1), n) * (ahead ? -1 : 1), Math.pow(clamp(x / k.half[0], 0, 1), n));
  };
  const above = (a) => {
    const s = Math.sin(a), q = Math.max(Math.cos(a), 0), e = 2 / (s < 0 ? k.nose[1] : k.tail[1]);
    return [k.half[1] * Math.pow(q, e), post + ((s < 0 ? k.front[1] : k.back[1]) - post) * Math.pow(Math.abs(s), e)];
  };
  const SUNK = 0.03;
  /** The wall of the cabin: so far round at the belt, and from the belt, 0, to under the roof, 1. */
  const wall = (p, t) => {
    const o = low_.at(p), [x, z] = above(angle(o.x, o.z)), out = c.bulge * 4 * t * (1 - t);
    const y0 = edge(o.z) - SUNK, y1 = rail(z);
    return [mix(o.x, x, t) + o.nx * out, mix(y0, y1, t), mix(o.z, z, t) + o.nz * out];
  };
  const wallFaces = (p, t) => {
    const e = 0.012, a = wall(p - e, t), b = wall(p + e, t), u = wall(p, t - 0.02), v = wall(p, t + 0.02);
    if (p < e) { a[0] = -b[0]; a[1] = b[1]; a[2] = b[2]; } if (p > low_.long - e) { b[0] = -a[0]; b[1] = a[1]; b[2] = a[2]; }
    return unit(cross([v[0] - u[0], v[1] - u[1], v[2] - u[2]], [b[0] - a[0], b[1] - a[1], b[2] - a[2]]));
  };
  /** And on over the edge of the roof: how far of the way from the wall, 0, to lying flat, 1. */
  const cant = (p, s) => {
    const P = wall(p, 1), n = wallFaces(p, 1), u = wall(p, 0.96), d = unit([P[0] - u[0], P[1] - u[1], P[2] - u[2]]);
    const turn = s * (Math.acos(clamp(n[1], -1, 1)) - 0.16), q = c.cant, a = Math.cos(turn), b = Math.sin(turn);
    return { p: [P[0] - n[0] * q + (n[0] * a + d[0] * b) * q, P[1] - n[1] * q + (n[1] * a + d[1] * b) * q, P[2] - n[2] * q + (n[2] * a + d[2] * b) * q], n: unit([n[0] * a + d[0] * b, n[1] * a + d[1] * b, n[2] * a + d[2] * b]) };
  };
  return { c, name, back, axle, r, arch, plan, belt: low_, edge, crown, sill, low, skin, skinFaces, wall, wallFaces, cant, rail, sunk: SUNK };
}

/** A net in the making: corners, triangles, and both halves of the car at once. */
class Net {
  constructor(shift) { this.at = []; this.face = []; this.kind = []; this.on = []; this.order = []; this.shift = shift; }

  /** @returns the number of the corner */
  corner(p, n, part, u = 0, v = 0, wheel = 0) {
    this.at.push(p[0], p[1], p[2] - this.shift); this.face.push(n[0], n[1], n[2]); this.kind.push(part + 32 * wheel); this.on.push(u, v);
    return this.kind.length - 1;
  }

  /** The way round is the way it faces, and what is a line and not a face is left out. */
  tri(a, b, c) {
    const p = this.at, f = this.face, q = [a, b, c].map((i) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]);
    const g = cross([q[1][0] - q[0][0], q[1][1] - q[0][1], q[1][2] - q[0][2]], [q[2][0] - q[0][0], q[2][1] - q[0][1], q[2][2] - q[0][2]]);
    if (Math.hypot(...g) < 1e-9) return;
    const s = [0, 1, 2].reduce((sum, i) => sum + g[i] * (f[a * 3 + i] + f[b * 3 + i] + f[c * 3 + i]), 0);
    if (s >= 0) this.order.push(a, b, c); else this.order.push(a, c, b);
  }

  /** Rows of corners with faces between them. */
  sheet(rows) {
    for (let i = 0; i + 1 < rows.length; i++) {
      for (let j = 0; j + 1 < rows[i].length; j++) {
        const a = rows[i][j], b = rows[i][j + 1], c = rows[i + 1][j], d = rows[i + 1][j + 1], p = this.at;
        const far = (s, t) => Math.hypot(p[s * 3] - p[t * 3], p[s * 3 + 1] - p[t * 3 + 1], p[s * 3 + 2] - p[t * 3 + 2]);
        if (far(a, d) <= far(b, c)) { this.tri(a, b, d); this.tri(a, d, c); } else { this.tri(a, b, c); this.tri(b, d, c); }
      }
    }
  }

  /** A block with its edges as they are: for what is small and black. */
  block(cx, cy, cz, w, h, d, part, uv = null) {
    const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
    for (const [n, a, b, s, u, v] of [[X, Y, Z, w, h, d], [Y, Z, X, h, d, w], [Z, X, Y, d, w, h]]) {
      for (const g of [-1, 1]) {
        const at = (i, j) => this.corner([0, 1, 2].map((q) => [cx, cy, cz][q] + (n[q] * s * g + a[q] * u * i + b[q] * v * j) / 2), n.map((q) => q * g), part, ...(uv ? uv(n, g, i, j) : [0, 0]));
        const c = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)];
        this.tri(c[0], c[1], c[2]); this.tri(c[0], c[2], c[3]);
      }
    }
  }

  /** An egg with flat sides, which is what a mirror is. */
  egg(cx, cy, cz, a, b, c, seg, rings, part, square = 0.62) {
    const pw = (v, k) => Math.sign(v) * Math.pow(Math.abs(v), k), rows = [];
    for (let i = 0; i <= rings; i++) {
      const t = -Math.PI / 2 + Math.PI * i / rings, row = [];
      for (let j = 0; j <= seg; j++) {
        const s = 2 * Math.PI * j / seg, x = pw(Math.cos(t), square) * pw(Math.cos(s), square), z = pw(Math.cos(t), square) * pw(Math.sin(s), square), y = pw(Math.sin(t), square);
        const e = 2 / square - 1, n = unit([pw(x, e) / a, pw(y, e) / b, pw(z, e) / c]);
        row.push(this.corner([cx + x * a, cy + y * b, cz + z * c], n, part));
      }
      rows.push(row);
    }
    this.sheet(rows);
  }

  packed(name, level) {
    const n = this.kind.length, corners = new ArrayBuffer(n * COACH_CORNER), s = new Int16Array(corners), u = new Uint32Array(corners);
    const ten = (v) => Math.round(clamp(v, -1, 1) * 511) & 1023, half = (v, reach) => Math.round(clamp(v / reach, -1, 1) * 32767);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) s[i * 8 + k] = half(this.at[i * 3 + k], COACH_REACH);
      s[i * 8 + 3] = this.kind[i];
      u[i * 4 + 2] = (ten(this.face[i * 3]) | ten(this.face[i * 3 + 1]) << 10 | ten(this.face[i * 3 + 2]) << 20) >>> 0;
      s[i * 8 + 6] = half(this.on[i * 2], COACH_ALONG); s[i * 8 + 7] = half(this.on[i * 2 + 1], COACH_ALONG);
    }
    return { name, level, corners, order: Uint16Array.from(this.order), points: n, count: this.order.length };
  }
}

/** Places from one to another, none further from the next than that. */
const spread = (from, to, step, least = 1) => {
  const n = Math.max(least, Math.round((to - from) / step)), out = [];
  for (let i = 0; i <= n; i++) out.push(mix(from, to, i / n));
  return out;
};

/** How far round the car the skin gets a corner: close together in the bends, and on the arches as one goes over them. */
function stations(d, net) {
  const { plan, axle, arch, r } = d, out = [], first = plan.find(axle[0] - arch), last = plan.find(axle[1] + arch);
  const over = (a) => {
    // From where the sill meets the arch on one side to where it does on the other.
    const dip = Math.asin(clamp((d.sill(a) - r) / arch, -1, 0)), list = [];
    if (!net.arch) return [-1, 1].map((g) => ({ p: plan.find(a + g * arch * 0.92), low: d.sill(a) }));
    for (let i = 0; i <= net.arch; i++) { const t = Math.PI - dip - (Math.PI - 2 * dip) * i / net.arch; list.push({ p: plan.find(a + arch * Math.cos(t)), low: Math.max(r + arch * Math.sin(t), d.sill(a)) }); }
    return list;
  };
  const plain = (p) => ({ p, low: d.sill(plan.at(p).z) });
  // Closer in the bend than on the flat of the nose.
  const bend = (from, to) => {
    const ps = [from]; let p = from;
    while (p < to) { const o = plan.at(p), flat = Math.max(Math.abs(o.nx), Math.abs(o.nz)); p += net.end * mix(0.62, 1.9, smooth(0.86, 0.998, flat)); ps.push(p); }
    const k = (to - from) / (ps[ps.length - 1] - from);
    return ps.map((q) => from + (q - from) * k);
  };
  out.push(...bend(0, first).map(plain));
  const a = over(axle[0]), b = over(axle[1]), m0 = plan.find(axle[0] + arch), m1 = plan.find(axle[1] - arch);
  // The sill goes straight up into the arch, so there are two corners at that place.
  out.push(...a, ...spread(m0, m1, net.side).map(plain), ...b, ...bend(last, plan.long).map(plain));
  return out;
}

function wheels(net, d, fine) {
  const { c, r } = d, [, width] = c.tyre, rim = c.rim, half = c.track / 2, seg = fine.wheel;
  // From the edge of the rim out over the side, the shoulder and the tread, and in again: how far from the axle and how far in from the outside.
  const tyre = fine.ring >= 6 ? [[rim, 0.013], [mix(rim, r, 0.32), 0.001], [mix(rim, r, 0.66), 0.003], [r - 0.014, 0.014], [r - 0.002, 0.034], [r, 0.06], [r, width - 0.05], [r - 0.004, width - 0.026], [r - 0.05, width], [0, width - 0.02]]
    : fine.ring >= 3 ? [[rim, 0.012], [mix(rim, r, 0.5), 0.001], [r - 0.004, 0.026], [r, width - 0.03], [0, width]] : [[rim, 0.01], [r, 0.02], [r, width - 0.03], [0, width]];
  [[1, 1, 0], [1, -1, 0], [1, 1, 1], [1, -1, 1]].forEach(([, side, rear], i) => {
    const z = d.axle[rear], X = half + width / 2, wheel = i + 1;
    if (!fine.ring) {
      // From so far off a wheel is a dark thing with a bright one in it. What a
      // corner belongs to changes evenly from one to the next, and on the way
      // from a disc, 7, to a tyre, 5, lies the rim, 6: that is all of it in six
      // triangles.
      const at = (q, t, part) => net.corner([side * (X + 0.004), r + q * Math.cos(t), z + q * Math.sin(t)], [side, 0, 0], part, q, t, wheel);
      const hub = at(0, 0, PANEL.DISC), out = [];
      for (let j = 0; j <= seg; j++) out.push(at(r, 2 * Math.PI * j / seg, PANEL.TYRE));
      for (let j = 0; j < seg; j++) net.tri(out[j], out[j + 1], hub);
      return;
    }
    // rows of [radius, how far in], turned about the axle
    const lathe = (profile, part, turns = seg, both = false) => {
      const rows = [];
      for (let k = 0; k < profile.length; k++) {
        const [q, inn] = profile[k], a = profile[Math.max(0, k - 1)], b = profile[Math.min(profile.length - 1, k + 1)];
        // Out of the outside is how far in it is less; out of the axle is further from it.
        let nr = b[1] - a[1], nx = b[0] - a[0]; const l = Math.hypot(nr, nx) || 1; nr /= l; nx /= l;
        const row = [];
        for (let j = 0; j <= turns; j++) {
          const t = 2 * Math.PI * j / turns, s = Math.sin(t), o = Math.cos(t);
          row.push(net.corner([side * (X - inn), r + q * o, z + q * s], [side * nx, nr * o, nr * s], part, q, t, wheel));
        }
        rows.push(row);
      }
      net.sheet(rows);
    };
    lathe(tyre, PANEL.TYRE);
    if (fine.ring >= 6) {
      // The edge of the rim, the drum of it going in, and what is behind the spokes.
      lathe([[rim - 0.016, 0.018], [rim - 0.004, 0.008], [rim, 0.013]], PANEL.RIM);
      lathe([[rim - 0.030, 0.115], [rim - 0.016, 0.018]], PANEL.RIM);
      lathe([[0.0, 0.112], [rim - 0.030, 0.115]], PANEL.DISC, Math.min(seg, 20));
      const n = c.spokes, wide = n > 6 ? 0.013 : 0.026;
      for (let q = 0; q < n; q++) {
        const t = 2 * Math.PI * q / n, s = Math.sin(t), o = Math.cos(t);
        // Two legs that part towards the rim, or one, thicker at the hub, a little hollow towards the middle.
        for (const leg of n > 6 ? [0] : [-1, 1]) {
          const at = (rad, w, inn) => { const y = rad * o - w * s, zz = rad * s + w * o; return [side * (X - inn), r + y, z + zz]; };
          const stops = [[0.030, 0.050, leg * 0.020], [mix(0.03, rim, 0.45), 0.034, leg * 0.030], [rim - 0.012, 0.022, leg * 0.052]], rows = [], down = [[], []];
          stops.forEach(([rad, inn, off], m) => {
            const w = wide * (1 - 0.18 * m), N = [side, 0, 0];
            rows.push([-1, 1].map((g) => net.corner(at(rad, off + g * w / 2, inn), N, PANEL.RIM, rad, t, wheel)));
            [-1, 1].forEach((g, h) => { const nn = [0, -s * g, o * g]; down[h].push([0, 0.030].map((deep) => net.corner(at(rad, off + g * w / 2, inn + deep), nn, PANEL.RIM, rad, t, wheel))); });
          });
          net.sheet(rows); net.sheet(down[0]); net.sheet(down[1]);
        }
      }
      lathe([[0.0, 0.032], [0.026, 0.034], [0.040, 0.044], [0.046, 0.085]], PANEL.RIM, 14);
    } else {
      // The spokes are drawn on.
      lathe([[0.0, 0.034], [rim, 0.014]], PANEL.DISC, seg);
    }
  });
}

/**
 * The net of a sort of car.
 * @param {string} name one of COACHES
 * @param {number} level 0 is the finest
 */
export function coach(name, level = 0) {
  const d = drawn(name), c = d.c, fine = NETS[level], net = new Net(c.L / 2), list = stations(d, fine), both = [1, -1];
  const flip = (p, s) => [p[0] * s, p[1], p[2]];
  // --- the skin
  for (const s of both) {
    const rows = list.map(({ p, low }) => {
      const z = d.plan.at(p).z, top = d.edge(z), flat = top - c.roll, ys = [];
      for (let j = 0; j < fine.rows; j++) ys.push(mix(low, flat, Math.pow(j / fine.rows, 1.12)));
      for (let j = 0; j <= fine.roll; j++) ys.push(flat + c.roll * Math.sin(Math.PI / 2 * j / fine.roll));
      return ys.map((y) => net.corner(flip(d.skin(p, y), s), flip(d.skinFaces(p, y), s), PANEL.SKIN, s * p, y));
    });
    net.sheet(rows);
  }
  // --- bonnet, ledge and lid: from one edge straight over to the other
  const over = list.filter((q, i) => !i || q.p > list[i - 1].p + 1e-6).map(({ p }) => { const o = d.plan.at(p); return { p, e: d.skin(p, d.edge(o.z)), z: o.z }; });
  const lift = (x, half, up) => up * (1 - Math.pow(Math.abs(x) / Math.max(half, 1e-4), 2.3));
  // Right at the middle of the nose there is nothing to be higher than: it starts from the edge.
  const rise = (e) => d.crown(e[2]) * smooth(0, 0.30, e[0]);
  const deck = over.map(({ p, e }, i) => {
    const up = rise(e), n = fine.across, a = over[Math.max(0, i - 1)], b = over[Math.min(over.length - 1, i + 1)];
    const row = [];
    for (let j = 0; j <= n; j++) {
      // Closer together towards the edge, where it bends.
      const t = j / n * 2 - 1, x = e[0] * Math.sign(t) * (1 - Math.pow(1 - Math.abs(t), 1.5)), h = 0.02;
      const y = e[1] + lift(x, e[0], up), sx = (lift(Math.min(Math.abs(x) + h, e[0]), e[0], up) - lift(Math.max(Math.abs(x) - h, 0), e[0], up)) / (2 * h) * Math.sign(x || 1);
      const yz = (q) => q.e[1] + lift(Math.min(Math.abs(x), q.e[0]), q.e[0], rise(q.e)), dz = b.e[2] - a.e[2];
      const nn = unit([-sx, 1, dz > 1e-4 ? -clamp((yz(b) - yz(a)) / dz, -0.9, 0.9) : 0]);
      row.push(net.corner([x, y, e[2]], nn, PANEL.DECK, x / Math.max(e[0], 1e-3), e[2]));
    }
    return row;
  });
  net.sheet(deck);
  // --- under it
  net.sheet(list.map(({ p, low }) => { const q = d.skin(p, low); return [-1, 1].map((s) => net.corner([q[0] * s, low, q[2]], [0, -1, 0], PANEL.UNDER)); }));
  if (level < 3) {
    for (const s of both) {
      const x = c.track / 2 - c.tyre[1] * 0.75, a = d.axle[0] - d.arch - 0.05, b = d.axle[1] + d.arch + 0.05;
      net.sheet([a, b].map((z) => [0.15, d.r + d.arch + 0.02].map((y) => net.corner([x * s, y, z], [s, 0, 0], PANEL.UNDER))));
    }
  }
  // --- the cabin and its roof
  const belt = d.belt, stops = [0, ...c.panes.map((z) => belt.find(z)), belt.long], ps = [];
  // Every post has a corner at either edge of it.
  const back = belt.find(c.cabin.back[0] - 0.13);
  const posts = [...stops.slice(0, -1), Math.max(back, stops[7] + 0.05), belt.long];
  if (level < 2) for (let i = 0; i + 1 < posts.length; i++) ps.push(...spread(posts[i], posts[i + 1], fine.cabin).slice(i ? 1 : 0));
  else ps.push(...spread(0, posts[1], fine.cabin), ...spread(posts[2], posts[8], fine.cabin * 1.5), posts[9]);
  for (const s of both) {
    const rows = ps.map((p) => {
      const row = [];
      for (let j = 0; j <= fine.storeys; j++) { const t = j / fine.storeys; row.push(net.corner(flip(d.wall(p, t), s), flip(d.wallFaces(p, t), s), PANEL.CABIN, s * p, t)); }
      for (let j = 1; j <= fine.cant; j++) { const q = d.cant(p, j / fine.cant); row.push(net.corner(flip(q.p, s), flip(q.n, s), PANEL.CABIN, s * p, 1 + j / fine.cant)); }
      return row;
    });
    net.sheet(rows);
  }
  net.sheet(ps.map((p, i) => {
    const q = fine.cant ? d.cant(p, 1).p : d.wall(p, 1), n = fine.across, row = [], up = c.cabin.crown * smooth(0, 0.35, q[2] - c.cabin.front[1] - 0.02) * smooth(0, 0.35, c.cabin.back[1] - 0.02 - q[2]) * 0.55 + c.cabin.crown * 0.45 * smooth(0, 0.3, q[0]);
    for (let j = 0; j <= n; j++) {
      const t = j / n * 2 - 1, x = q[0] * t, h = 0.02, sx = (lift(Math.min(Math.abs(x) + h, q[0]), q[0], up) - lift(Math.max(Math.abs(x) - h, 0), q[0], up)) / (2 * h) * Math.sign(x || 1);
      const e = 0.05, slope = (d.rail(q[2] + e) - d.rail(q[2] - e)) / (2 * e);
      row.push(net.corner([x, q[1] + lift(x, q[0], up), q[2]], unit([-sx, 1, -slope]), PANEL.ROOF, x / Math.max(q[0], 1e-3), q[2]));
    }
    return row;
  }));
  wheels(net, d, fine);
  bits(net, d, fine);
  return net.packed(name, level);
}

/** What is put on at the end: mirrors, handles, wipers, rails and the plates. */
function bits(net, d, fine) {
  const { c } = d;
  // The plates, 520 by 110 millimetres.
  const plate = (z, y, out, lean) => {
    const w = 0.26, h = 0.055, n = unit([0, lean, out]), up = unit([0, 1, -out * lean]);
    const at = (i, j) => net.corner([out * i * w, y + up[1] * j * h, z + up[2] * j * h], n, PANEL.PLATE, (i + 1) / 2, (j + 1) / 2);
    const q = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)];
    net.tri(q[0], q[1], q[2]); net.tri(q[0], q[2], q[3]);
  };
  const [front, rear] = platesOf(d);
  if (fine.ring >= 3) { plate(front.z, front.y, -1, front.lean); plate(rear.z, rear.y, 1, rear.lean); }
  if (fine.ring) {
    // A taxi's sign stands across the roof. On every other car the shader puts it away.
    const z = mix(c.cabin.front[1], c.cabin.back[1], 0.32), y = d.rail(z) + c.cabin.crown - 0.012, w = 0.245, t = 0.055, hi = 0.135;
    const at = (x, yy, zz, n, u, v) => net.corner([x, y + yy, z + zz], unit(n), PANEL.SIGN, u, v);
    for (const g of [-1, 1]) {
      net.sheet([[at(-w, 0, g * t, [0, 0.12, g], g < 0 ? 1 : 0, 0), at(w, 0, g * t, [0, 0.12, g], g < 0 ? 0 : 1, 0)], [at(-w * 0.92, hi, g * t * 0.62, [0, 0.12, g], g < 0 ? 1 : 0, 1), at(w * 0.92, hi, g * t * 0.62, [0, 0.12, g], g < 0 ? 0 : 1, 1)]]);
      net.sheet([[at(g * w, 0, -t, [g, 0.1, 0], -1, 0), at(g * w, 0, t, [g, 0.1, 0], -1, 0)], [at(g * w * 0.92, hi, -t * 0.62, [g, 0.1, 0], -1, 1), at(g * w * 0.92, hi, t * 0.62, [g, 0.1, 0], -1, 1)]]);
    }
    net.sheet([[at(-w * 0.92, hi, -t * 0.62, [0, 1, 0], -1, 1), at(w * 0.92, hi, -t * 0.62, [0, 1, 0], -1, 1)], [at(-w * 0.92, hi, t * 0.62, [0, 1, 0], -1, 1), at(w * 0.92, hi, t * 0.62, [0, 1, 0], -1, 1)]]);
  }
  if (!fine.bits) return;
  const p = d.belt.find(c.panes[1] + 0.05), m = d.wall(p, 0.16), good = fine.bits > 1;
  for (const s of [1, -1]) {
    const x = m[0] + 0.125, y = m[1] + 0.035, z = m[2] + 0.02;
    net.egg(s * x, y, z, 0.095, 0.066, 0.050, good ? 14 : 8, good ? 8 : 4, PANEL.MIRROR);
    net.block(s * (m[0] + 0.03), y - 0.035, z, 0.10, 0.028, 0.050, PANEL.TRIM);
    // The glass looks back.
    const g = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => net.corner([s * x + i * 0.074, y + j * 0.047, z + 0.052], [0, 0, 1], PANEL.BACKGLASS, i, j));
    net.tri(g[0], g[1], g[2]); net.tri(g[0], g[2], g[3]);
    if (!good) continue;
    for (const end of [c.doors[1] - 0.13, c.doors[2] - 0.13]) {
      const at = d.plan.find(end), hy = d.edge(end) - 0.115, q = d.skin(at, hy);
      net.egg(s * (q[0] + 0.014), hy, q[2] - 0.02, 0.013, 0.014, 0.105, 8, 6, PANEL.HANDLE, 0.7);
    }
    if (c.rails) {
      const rows = [], a = c.cabin.front[1] + 0.30, b = c.cabin.back[1] - 0.18;
      for (let i = 0; i <= 10; i++) {
        const z0 = mix(a, b, i / 10), q = d.cant(d.belt.find(clamp(z0, c.panes[1], c.cabin.back[0] - 0.4)), 1).p, up = 0.035 * smooth(0, 0.10, i / 10) * smooth(0, 0.10, 1 - i / 10);
        rows.push([[-0.016, 0], [0, 0.014], [0.016, 0]].map(([dx, dy]) => net.corner([s * (q[0] - 0.015 + dx), q[1] + up + dy, z0], unit([s * dx * 40, 1, 0]), PANEL.TRIM, 1, 0)));
      }
      net.sheet(rows);
    }
  }
  if (good) {
    // Two wipers lie at the foot of the windscreen.
    for (const [x0, x1, t0, t1] of [[-0.62, 0.02, 0.155, 0.235], [-0.02, 0.60, 0.150, 0.215]]) {
      const rows = [];
      for (let i = 0; i <= 6; i++) {
        const x = mix(x0, x1, i / 6), t = mix(t0, t1, i / 6), q = onScreen(d, Math.abs(x), t), s = Math.sign(x) || 1;
        rows.push([-1, 1].map((g) => { const e = onScreen(d, Math.abs(x), t + g * 0.012); return net.corner([s * e.p[0] + s * e.n[0] * 0.012, e.p[1] + e.n[1] * 0.012, e.p[2] + e.n[2] * 0.012], [s * q.n[0], q.n[1], q.n[2]], PANEL.TRIM, 0, 0); }));
      }
      net.sheet(rows);
    }
    // And a fin on the roof.
    const z = c.cabin.back[1] - 0.22, y = d.rail(z) + c.cabin.crown;
    const f = (g) => [[z - 0.07, 0], [z + 0.02, 0.055], [z + 0.06, 0.058], [z + 0.075, 0]].map(([zz, h]) => net.corner([g * (0.020 - h * 0.25), y + h - 0.012, zz], unit([g, 0.3, 0]), PANEL.MIRROR));
    for (const g of [-1, 1]) { const q = f(g); net.tri(q[0], q[1], q[2]); net.tri(q[0], q[2], q[3]); }
  }
}

/** The place on the windscreen so far from the middle and so high. */
function onScreen(d, x, t) {
  let a = 0, b = d.belt.long * 0.3;
  for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (d.wall(m, t)[0] < x) a = m; else b = m; }
  return { p: d.wall(a, t), n: d.wallFaces(a, t) };
}

/** Where the plates are: in the bumper in front, on the hatch or the lid behind. */
export function platesOf(d) {
  const { c, plan } = d, [y, yr] = c.plates;
  const f = d.skin(0, y), b = d.skin(plan.long, yr), g = d.skinFaces(plan.long, yr);
  return [{ z: f[2] - 0.012, y, lean: 0.02 }, { z: b[2] + 0.010, y: yr, lean: clamp(g[1], -0.1, 0.35) }];
}

/**
 * The numbers the shader paints a car by (src/shaders/cars.js, uForm), in
 * metres and from the middle of the car: four to a line.
 */
export function formOf(name) {
  const d = drawn(name), { c, belt, plan } = d, h = c.L / 2, k = c.cabin, post = belt.find(c.doors[1]);
  const wall = (p) => { const a = d.wall(p, 0), b = d.wall(p, 1); return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); };
  const round = c.panes.map((z) => belt.find(z)), back = Math.max(belt.find(k.back[0] - 0.13), round[6] + 0.05);
  const dash = k.front[1] - 0.22 - h, front = c.doors[1] - 0.02 - h, rear = c.doors[2] + 0.02 - h;
  return Float32Array.from([
    h, c.W / 2, plan.long, d.sill(c.L / 2),
    d.axle[0] - h, d.axle[1] - h, d.r, d.arch,
    c.doors[0] - h, c.doors[1] - h, c.doors[2] - h, c.back === BOOT ? 0 : 1,
    round[0], round[1], round[2], round[3],
    round[4], round[5], round[6], back,
    ...c.eyes.slice(0, 4), ...c.tails.slice(0, 4),
    c.eyes[4], c.tails[4], c.lip > 0.02 ? 1 : 0, k.back[0] - h,
    ...c.mouth, ...c.chin, d.edge(c.L),
    dash, d.edge(k.front[0]) + 0.02, front, rear,
    d.sill(h) + 0.12, k.half[0] * 0.44, d.rail(h) - 0.02, k.half[1] + (k.half[0] - k.half[1]) * 0.42,
    wall(0), wall(post), wall(belt.long), d.edge(c.doors[1]),
    k.front[0], k.half[0], belt.long, 0,
  ]);
}
