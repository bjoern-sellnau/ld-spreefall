// The Reichstag: Wallot's house with its four corner towers and the porch one
// goes in by, and on its roof the dome that Foster put there, of glass.
//
// The dome is the best documented thing in this city. It is 23.5 m high and
// 40 m across, stands on 24 upright ribs with 17 rings to hold them, and is
// closed by 17 rows of 24 panes, each 5.10 by 1.70 m and hung over the next one
// down like a scale. Those numbers agree with each other: 24 times 5.10 is the
// way round at the foot, and 17 times 1.70 is the way up the curve. In it are
// two ramps of 230 m wound the same way round one opposite the other, up to a
// platform 40 m over the street, and a cone with 360 mirrors that hangs down
// into the chamber. Sources in docs/PLAN.md, phase 163.

import { MAT, DRESS } from '../src/shared/constants.js';
import { extrudeBuilding } from './geometry.mjs';
import { Mason } from './masonry.mjs';
import {
  house, flush, level, inset, walls, moulded, along, sash, half, onHalf, entablature, cornice, band, foot,
  courts, lid, parapet, flight, portico, flag, pile,
} from './palace.mjs';
import * as carved from './statues.mjs';

const { rect } = Mason;
const TAU = Math.PI * 2;

/** The floor one goes in on, where the beams lie, and the edge of the roof. */
const FLOOR = 5.2, EAVE = 19.8, ROOF = 23.1;
/** A corner tower over the roof: how wide it is, and how high. Both are the map's. */
const T = 14.4, TOWER = 40;
/** Where the dome stands, and how high and wide it is. */
const DOME = { y: 23.5, r: 20, h: 23.5 };
/** From column to column of the porch: the inscription, 16 m of it, is as long as three of these. */
const GAP = 5.2;

export function reichstag(mesh, ring, base, def) {
  const { m, w, line: whole, yards, over, put, fine } = house(mesh, ring, base, def, [-1, 0], 11, { short: false });
  const front = flush(whole, 60).z, line = level(whole, front, 22, 15.6);
  // The towers stand on the corners, twelve metres in from the furthest wall of them.
  const far = (s) => s * Math.max(...line.filter((p) => Math.abs(p[0]) > 40).map((p) => p[1] * s));
  const at = [-1, 1].flatMap((a) => [-1, 1].map((b) => [a * (w.wide / 2 - 11.8), far(b) - b * 12, a, b]));

  if (fine) body(m, line, front, yards, put);
  else {
    extrudeBuilding(mesh, { outer: m.plan(line), holes: yards.map((h) => m.plan(h)) }, {
      base, height: ROOF, roofShape: 'flat', wallMat: MAT.SANDSTONE, roofMat: MAT.SANDSTONE, seed: 11, levels: 4, landmark: true, parapet: false,
    });
  }
  for (const h of yards) put(m.plan(h), -1, ROOF);
  for (const t of at) tower(m, ...t, put);
  porch(m, front, put);
  glassDome(m, over, base);
  return { solid: [m.plan(line)], top: base + ROOF + 1.6, over };
}

const BAY = { bay: 6.4, edge: 1.6 };

/** What is in a bay of the ground floor, and in one of the floor over it with the little window on top. */
const low = (x) => sash(x, 2.3, 1.9, 2.5, { top: 'low', n: 3, rim: 0.34, deep: 0.55 });
const tall = (x) => [
  sash(x, 7.9, 2.7, 8.1, { top: 'round', n: 7, rim: 0.36, deep: 0.65 }),
  sash(x, 17.3, 1.9, 1.5, { rim: 0.22 }),
];

function body(m, line, front, yards, put) {
  const middle = (side) => side.nz > 0.9 && Math.abs(side.x) < 1 && side.z > front - 1;
  // What runs along the top of it first: everything stands under that.
  m.of(MAT.SANDSTONE).run(line, onHalf(entablature(EAVE, ROOF - EAVE, 0.95, 1.4), EAVE, 0.85));
  const cut = walls(m, line, [
    { y0: -1.6, y1: 6.2, mark: 1, hide: middle, hole: low },
    { y0: 6.2, y1: EAVE + 0.1, hide: middle, hole: tall },
  ], BAY);
  // Under the porch there are doors, one between each two columns, down to its floor.
  cut.push(...walls(m, line, [{
    y0: -1.6, y1: EAVE + 0.1, hide: (s) => !middle(s),
    own: () => [-2, -1, 0, 1, 2].map((k) => (Math.abs(k) > 1 ? sash(k * GAP, 8.0, 2.5, 6.0, { top: 'round', n: 8, rim: 0.40, deep: 0.8 }) : sash(k * GAP, FLOOR + 0.05, 2.5, 8.8, { top: 'round', n: 8, rim: 0.40, deep: 0.8, sill: false }))),
  }], BAY));
  moulded(m.of(MAT.SANDSTONE), line, [foot(1.5, 0.35), band(6.05, 0.7, 0.42)], cut);
  along(m, line, { ...BAY, skip: middle }, (b, side) => {
    for (const x of b.between) {
      if (Math.abs(x) > side.l / 2 - 0.9) continue;
      pier(m, x);
      put(m.plan(rect(x - 0.9, x + 0.9, -0.2, 1.14)), -1, 7.72);
      half(m, x, 7.7, 0.05, { h: EAVE - 7.7, r: 0.62 });
    }
    // The corners are thick, and rough all the way up.
    if (Math.abs(side.x) > 50 || Math.abs(side.z) > 46) for (const s of [-1, 1]) m.of(MAT.SANDSTONE, DRESS.ASHLAR, 1).block(s * (side.l / 2 - 0.62), 6.7, 0.18, 1.24, EAVE - 6.7, 0.36, { no: 'tbk' });
  });
  m.of(MAT.SANDSTONE);
  parapet(m, inset(line, -0.75), ROOF, 1.6, { every: 6.4, thick: 0.5 });
  // The two courts either side of the chamber.
  courts(m, yards, ROOF, [[2.6, 2.6], [8.6, 5.4], [17.0, 1.7]], { bay: 5.6, wide: 2.2 });
  lid(m, inset(line, 0.25), ROOF + 0.02, MAT.CONCRETE, yards.map((h) => inset(h, 0.4)));
}

/** What half a column stands on: a piece of the ground floor that comes forward. */
function pier(m, x) {
  m.of(MAT.SANDSTONE, DRESS.ASHLAR, 1).block(x, -1.6, 0.57, 1.8, 7.8, 1.14, { no: 'btk' });
  m.of(MAT.SANDSTONE, DRESS.CARVED).block(x, 6.2, 0.64, 2.0, 0.45, 1.28, { no: 'k', under: 160 });
  m.block(x, 6.65, 0.56, 1.75, 1.07, 1.12, { no: 'bk' });
}

/** One of the four corner towers, from the roof up: a storey as wide as the corner allows, and a smaller one on that. */
function tower(m, x, z, a, b, put) {
  const HALF = 31.6, U = T - 2.2, sq = (d) => rect(x - d / 2, x + d / 2, z - d / 2, z + d / 2), low_ = sq(T), up = sq(U), HIGH = TOWER - 1.2;
  put(m.plan(low_), ROOF - 1, HALF); put(m.plan(up), HALF - 1, TOWER);
  if (m.fine) {
    walls(m, low_, [{ y0: ROOF - 0.1, y1: HALF - 1.2, hole: (q) => sash(q, 25.2, 2.1, 4.4, { top: 'round', n: 6, rim: 0.3, deep: 0.7 }) }], { bay: 4.1, edge: 1.05 });
    walls(m, up, [{ y0: HALF, y1: HIGH - 1.2, hole: (q) => sash(q, 33.4, 1.7, 2.9, { rim: 0.26, deep: 0.5 }) }], { bay: 3.6, edge: 0.7 });
    m.of(MAT.SANDSTONE).run(low_, [[[0.35, ROOF], [0.35, ROOF + 1.2]], [[0.35, ROOF + 1.2], [0, ROOF + 1.45]]]);
    along(m, low_, { bay: 4.1, edge: 1.05 }, (q) => { for (const s of q.between) m.of(MAT.SANDSTONE, DRESS.CARVED).block(s, ROOF + 1.4, 0.12, Math.abs(s) > 4 ? 1.7 : 1.1, HALF - ROOF - 2.55, 0.26, { no: 'tbk' }); });
    along(m, up, { bay: 3.6, edge: 0.7 }, (q) => { for (const s of q.between) m.of(MAT.SANDSTONE, DRESS.CARVED).block(s, HALF, 0.09, Math.abs(s) > 4 ? 1.3 : 0.9, HIGH - HALF - 1.15, 0.20, { no: 'tbk' }); });
  } else {
    m.of(MAT.SANDSTONE).block(x, ROOF - 1, z, T, HALF - ROOF + 1, T, { no: 'b' });
    m.block(x, HALF, z, U, HIGH - HALF, U, { no: 'b' });
  }
  m.of(MAT.SANDSTONE).run(low_, cornice(HALF - 1.3, 1.3, 0.8, 1.9));
  m.run(up, cornice(HIGH - 1.3, 1.3, 0.75, 1));
  parapet(m, up, HIGH, 1.2, { open: false, thick: 0.6 });
  lid(m, sq(U - 0.4), HIGH + 0.05);
  // Three of them fly the colours of the country. The fourth has the blue flag
  // of the union, and there is nothing blue among the stones of this city.
  if (!(a > 0 && b < 0)) flag(m, x, HIGH, z, 9.5, { turn: 25 });
}

/** The porch to the west: steps, six columns, and three words on the beam. */
function porch(m, front, put) {
  m.at(0, 0, front, 0, () => {
    const z = 7.3, xs = [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5].map((k) => k * GAP);
    const p = portico(m, {
      at: xs, z, y: FLOOR, h: EAVE - FLOOR, r: 0.88, order: 'corinthian', flutes: 20, beam: ROOF - EAVE, out: 0.95, rise: 5.8, lip: 1.15,
      field: (q, wide, rise) => q.put(carved.company(23, 4.7, true), 0, 0.12, 0),
      frieze: (q, y, h, at) => { if (q.fine) q.of(MAT.METAL, DRESS.CARVED).words('DEM DEUTSCHEN VOLKE', 0, y + 0.14, at, 0.60, 16, { thick: 0.10, deep: 0.06 }); },
    });
    const s = flight(m, { w: 28.6, y: FLOOR, z0: z + 1.5, back: z + 1.5, cheek: 1.8 });
    for (const r of p.solid) put(r, 0, EAVE);
    for (const o of p.over) put(o.ring, o.from, o.to);
    s.solid.forEach((r, i) => put(r, -1, s.tops[i]));
  });
}

/** The dome. */
function glassDome(m, over, base) {
  const { y, r, h } = DOME, b = h * 1.047, fine = m.fine, N = 24, ROWS = fine ? 17 : 6;
  // Half an egg on end, cut off where the top is open. Even steps along the curve.
  const full = Array.from({ length: 401 }, (_, i) => { const q = i / 400 * h; return [Math.sqrt(1 - (q / b) ** 2) * r, q]; });
  const far = [0];
  for (let i = 1; i < full.length; i++) far.push(far[i - 1] + Math.hypot(full[i][0] - full[i - 1][0], full[i][1] - full[i - 1][1]));
  const on = (t) => {
    const s = t * far[400]; let i = 1;
    while (i < 400 && far[i] < s) i++;
    const k = (s - far[i - 1]) / (far[i] - far[i - 1]), A = full[i - 1], B = full[i], l = Math.hypot(B[0] - A[0], B[1] - A[1]);
    return { r: A[0] + (B[0] - A[0]) * k, y: y + A[1] + (B[1] - A[1]) * k, o: (B[1] - A[1]) / l, u: -(B[0] - A[0]) / l };
  };
  over.push({ ring: m.round(0, 0, r + 0.6, 20), from: base + ROOF, to: base + y });
  pile(m, (ring, from, to) => over.push({ ring, from: base + from, to: base + to }), (t) => Array.from({ length: 20 }, (_, i) => {
    const q = Math.sqrt(1 - (t * h / b) ** 2) * r + 0.2, a = (i + 0.5) / 20 * TAU;
    return [Math.cos(a) * q, Math.sin(a) * q];
  }), y, h);

  // What it stands on.
  m.of(MAT.SANDSTONE, DRESS.CARVED).turned(0, 0, 0, [[[r + 1.1, ROOF], [r + 1.1, y - 0.1]], [[r + 1.1, y - 0.1], [r - 3, y]]], fine ? 48 : 24);
  // The ribs: three cornered, thick at the foot, thin at the ring they end in.
  const SEG = fine ? 9 : 4;
  m.of(MAT.METAL);
  for (let i = 0; i < N; i++) {
    const a = i / N * TAU, c = Math.cos(a), s = Math.sin(a);
    m.bar(Array.from({ length: SEG + 1 }, (_, k) => { const p = on(k / SEG), t = 0.30 - 0.14 * Math.max(0, k / SEG - 0.35); return [c * (p.r - 0.32), p.y - 0.25 * p.u, s * (p.r - 0.32), t]; }), 3, { ends: false, side: [-s, 0, c] });
  }
  // The rings that hold them.
  for (let k = 0; k <= ROWS; k++) {
    if (!fine && k % 2) continue;
    const p = on(k / ROWS), q = p.r - 0.22, t = k === ROWS ? 0.5 : 0.17;
    m.turned(0, p.y - t / 2, 0, [[[q, 0], [q, t]], [[q, t], [q - 0.22, t]]], fine ? 48 : 24, { flat: false });
  }
  // The panes, hung over each other.
  m.of(MAT.GLASS, DRESS.DRUM);
  for (let k = 0; k < ROWS; k++) {
    const A = on(k / ROWS), B = on(Math.min(1, (k + 1.12) / ROWS));
    for (let i = 0; i < N; i++) {
      const a0 = (i + 0.03) / N * TAU, a1 = (i + 0.97) / N * TAU, am = (i + 0.5) / N * TAU, P = (e, p, out) => [Math.cos(e) * (p.r + out * p.o), p.y + out * p.u, Math.sin(e) * (p.r + out * p.o)];
      const pts = [P(a0, A, 0.34), P(a1, A, 0.34), P(a1, B, 0.10), P(a0, B, 0.10)], n = [Math.cos(am) * (A.o + B.o), A.u + B.u, Math.sin(am) * (A.o + B.o)], l = Math.hypot(...n);
      const u = i * 16 + 8, v = k * 16 + 8, half_ = A.r * Math.PI / N;
      const ids = pts.map((p, q) => m.corner(...p, n[0] / l, n[1] / l, n[2] / l, u + (q === 1 || q === 2 ? half_ : -half_), v + (q > 1 ? 1.7 : 0), 255));
      m.seen(ids[0], ids[1], ids[2]); m.seen(ids[0], ids[2], ids[3]);
    }
  }
  // The cone: rows of mirrors, each a little out of line with the next.
  const TOP = 16.2, cone = (t) => 1.4 + 6.4 * Math.pow(t, 1.6), rows = fine ? 12 : 3, round = fine ? 30 : 12;
  m.of(MAT.GLASS, DRESS.DRUM, 1);
  for (let k = 0; k < rows; k++) {
    const t0 = k / rows, t1 = (k + 0.93) / rows, r0 = cone(t0), r1 = cone(t1), y0 = y + 0.4 + (TOP - 0.6) * t0, y1 = y + 0.4 + (TOP - 0.6) * t1, l = Math.hypot(r1 - r0, y1 - y0);
    for (let i = 0; i < round; i++) {
      const a0 = i / round * TAU, a1 = (i + 0.95) / round * TAU, am = (i + 0.5) / round * TAU, tip = (((i * 7 + k * 3) % 5) - 2) * 0.03;
      const n = [Math.cos(am) * (y1 - y0) / l, -(r1 - r0) / l + tip, Math.sin(am) * (y1 - y0) / l], f = Math.hypot(...n);
      const ids = [[a0, r0, y0], [a1, r0, y0], [a1, r1, y1], [a0, r1, y1]].map(([e, q, v]) => m.corner(Math.cos(e) * q, v, Math.sin(e) * q, n[0] / f, n[1] / f, n[2] / f, 200 + e, v, 255));
      m.seen(ids[0], ids[1], ids[2]); m.seen(ids[0], ids[2], ids[3]);
    }
  }
  // The platform it hangs from, and the ramps up to it.
  const pale = () => m.of(MAT.METAL, DRESS.DRUM);
  pale().turned(0, y + TOP, 0, [[[7.4, 0, 150], [9.0, 0, 170]], [[9.0, 0], [9.0, 1.15]], [[9.0, 1.15], [8.85, 1.15]]], fine ? 32 : 16);
  m.disc(0, y + TOP + 0.05, 0, 8.9, fine ? 24 : 12);
  const turns = 2.35, steps = fine ? 60 : 24;
  for (const s of [0, 0.5]) {
    const rows4 = [[], [], [], []];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, a = (s + t * turns) * TAU, v = 0.5 + (TOP - 0.45) * t, out = Math.max(9.0, Math.sqrt(Math.max(0, 1 - ((v + 1.2) / b) ** 2)) * r - 0.75), in_ = out - 1.75, c = Math.cos(a), q = Math.sin(a);
      const put = (row, e, up, nx, ny, ao) => rows4[row].push([c * e, y + v + up, q * e, c * nx, ny, q * nx, a * 12, up + e, ao]);
      put(0, in_, -0.28, 0, -1, 150); put(0, out, -0.28, 0, -1, 170);
      put(1, in_, 0, 0, 1, 235); put(1, out, 0, 0, 1, 235);
      put(2, out, -0.28, 1, 0, 230); put(2, out, 0.95, 1, 0, 250);
      put(3, in_, -0.28, -1, 0, 200); put(3, in_, 0.95, -1, 0, 225);
    }
    pale();
    for (const row of rows4) m.loft([row.filter((_, i) => i % 2 === 0), row.filter((_, i) => i % 2 === 1)], false);
  }
}
