// The two things one sees from everywhere: the Fernsehturm on Alexanderplatz and
// the Siegessaeule on the Grosser Stern. Measures and where they come from are in
// docs/PLAN.md, phase 163.

import { MAT, DRESS } from '../src/shared/constants.js';
import { ringCentroid } from './geometry.mjs';
import { Mason, looking } from './masonry.mjs';
import { entablature, cornice, lid } from './palace.mjs';
import * as carved from './statues.mjs';

const TAU = Math.PI * 2, RAD = Math.PI / 180;

// --- the Fernsehturm ----------------------------------------------------------

/** Half as thick as the shaft is, by height. The map has it 13 m across at ten metres. */
const SHAFT = [[0, 9.4], [3, 8.2], [8, 7.1], [16, 6.7], [30, 6.4], [50, 6.1], [80, 5.75], [120, 5.3], [160, 4.9], [200, 4.55], [250, 4.1]];
const thick = (y) => {
  let i = 1;
  while (i < SHAFT.length - 1 && SHAFT[i][0] < y) i++;
  const [a, r] = SHAFT[i - 1], [b, q] = SHAFT[i];
  return r + (q - r) * (y - a) / (b - a);
};
/** The middle of the sphere and its half, and the floors with windows in it: the platform and the cafe over it. */
const BALL = { y: 211, r: 16 }, FLOORS = [[202.9, 206.4], [207.0, 210.2]];

/**
 * 368 m of it: a shaft of concrete 250 m high, the sphere, 32 m across and clad
 * in little pyramids of steel, and the mast in red and white. The sun draws a
 * cross on those pyramids, which no government that ever paid for them wanted.
 */
export function fernsehturm(mesh, ring, base, def) {
  const [x, z] = ringCentroid(ring), fine = def.fine !== false;
  const m = new Mason(mesh, { x, y: base, z, fx: 0, fz: 1, seed: 23, fine });
  const over = [];

  // The shaft, in the lengths it was poured in.
  const around = fine ? 28 : 12, up = fine ? [-1.5, 0, 1.5, 3, 5, 8, 12, 16, 22, 30, 40, 50, 65, 80, 100, 120, 140, 160, 180, 200] : [-1.5, 3, 8, 16, 30, 50, 80, 120, 200];
  m.of(MAT.CONCRETE).turned(0, 0, 0, [up.map((y) => [thick(Math.max(0, y)), y])], around);
  m.turned(0, 0, 0, [[[thick(218), 218], [thick(250), 250]], [[thick(250), 250], [2.2, 250.4]]], fine ? 20 : 8);
  if (fine) {
    // Small windows all the way up on two sides of it, and the ring the ball hangs from.
    m.of(MAT.GLASS, DRESS.CARVED);
    for (const a of [38, 218]) for (let y = 26; y < 190; y += 13) {
      m.at(0, 0, 0, a, () => { const r = thick(y) + 0.02; m.face([[-0.35, y, r], [0.35, y, r], [0.35, y + 1.3, r - 0.01], [-0.35, y + 1.3, r - 0.01]], [0, 0, 1]); });
    }
    m.of(MAT.CONCRETE).turned(0, 0, 0, [[[thick(192), 191], [7.2, 194.4, 190], [7.2, 195.6, 180]]], 24);
  }

  // The ball. Rows of pyramids round it, and the bands of glass between them.
  const { y: Y, r: R } = BALL, N = fine ? 34 : 14, at = (h) => Math.sqrt(Math.max(0, R * R - (h - Y) ** 2));
  const rows = fine
    ? [195.4, 197.0, 198.8, 200.8, 202.8, null, 206.5, null, 210.3, 212.4, 214.6, 216.8, 219.0, 221.0, 222.8, 224.3]
    : [195.4, 199, 202.8, null, 210.3, 216, 221, 224.3];
  const steel = () => m.of(MAT.METAL);
  for (let i = 0; i + 1 < rows.length; i++) {
    const y0 = rows[i], y1 = rows[i + 1];
    if (y0 === null || y1 === null) continue;
    steel();
    if (!fine) { m.turned(0, 0, 0, [[[at(y0), y0], [at(y1), y1]]], N); continue; }
    for (let k = 0; k < N; k++) {
      const a0 = (k + (i % 2) / 2) / N * TAU, a1 = a0 + TAU / N, am = (a0 + a1) / 2, r0 = at(y0), r1 = at(y1);
      const P = (a, r, y) => [Math.cos(a) * r, y, Math.sin(a) * r];
      const four = [P(a0, r0, y0), P(a1, r0, y0), P(a1, r1, y1), P(a0, r1, y1)];
      const out = [Math.cos(am) * (r0 + r1) / 2, (y0 + y1) / 2 - Y, Math.sin(am) * (r0 + r1) / 2];
      const l = Math.hypot(...out), h = 0.42, tip = [out[0] + out[0] / l * h, (y0 + y1) / 2 + out[1] / l * h, out[2] + out[2] / l * h];
      for (let q = 0; q < 4; q++) m.face([four[q], four[(q + 1) % 4], tip], out, [225, 225, 255]);
    }
  }
  // The windows lean out over the city: the floor is narrower than the ceiling below the middle.
  steel();
  if (fine) m.turned(0, 0, 0, [[[at(FLOORS[0][1]) + 0.05, FLOORS[0][1]], [at(FLOORS[1][0]) + 0.05, FLOORS[1][0]]]], 40);
  for (const [y0, y1] of fine ? FLOORS : [[202.8, 210.3]]) {
    m.of(MAT.GLASS, DRESS.CARVED);
    const n = fine ? 60 : N;
    for (let k = 0; k < n; k++) {
      const a0 = k / n * TAU, a1 = (k + 1) / n * TAU, am = (a0 + a1) / 2, r0 = at(y0) - 0.25, r1 = at(y1) - 0.25, w = Math.PI * r0 / n;
      const f = [Math.cos(am) * (y1 - y0), -(r1 - r0), Math.sin(am) * (y1 - y0)], l = Math.hypot(...f);
      const u = (k % 64) * 16 + 8, v = (y0 > 205 ? 65 : 64) * 16;
      const ids = [[a1, r0, y0, w, 0], [a0, r0, y0, -w, 0], [a0, r1, y1, -w, y1 - y0], [a1, r1, y1, w, y1 - y0]]
        .map(([a, r, y, p, q]) => m.corner(Math.cos(a) * r, y, Math.sin(a) * r, f[0] / l, f[1] / l, f[2] / l, u + p, v + q, 235));
      m.seen(ids[0], ids[1], ids[2]); m.seen(ids[0], ids[2], ids[3]);
    }
    steel();
    for (const y of [y0, y1]) m.turned(0, y - 0.12, 0, [[[at(y) - 0.7, 0, 170], [at(y) + 0.16, 0.02, 190]], [[at(y) + 0.16, 0.02], [at(y) + 0.16, 0.24]], [[at(y) + 0.16, 0.24], [at(y) - 0.7, 0.26]]], fine ? 40 : N);
  }
  steel().turned(0, 0, 0, [[[thick(196), 195.0, 170], [at(195.4) + 0.05, 195.35, 190]], [[at(224.3) + 0.05, 224.35], [thick(225), 225.6]]], fine ? 28 : N);

  // What stands on it: a drum with the aerials of the police and the taxis, and the mast.
  steel().turned(0, 225, 0, [[[5.6, 0.2], [5.6, 2.6]], [[5.6, 2.6], [4.4, 2.8]]], fine ? 24 : 8);
  if (fine) {
    for (const y of [229.5, 233.5, 237.5, 241.5]) {
      m.of(MAT.CONCRETE).turned(0, y, 0, [[[4.2, 0, 160], [6.0, 0.1, 180]], [[6.0, 0.1], [6.0, 0.4]], [[6.0, 0.4], [4.2, 0.45]]], 20);
      steel();
      for (let k = 0; k < 9; k++) {
        const a = (k + (y % 2) / 3) / 9 * TAU, c = Math.cos(a), s = Math.sin(a);
        m.bar([[c * 5.6, y + 0.4, s * 5.6, 0.10], [c * 5.6, y + 2.8, s * 5.6, 0.08]], 4);
      }
      for (let k = 0; k < 4; k++) {
        // Dishes.
        const a = (k * 90 + y * 17) * RAD;
        m.at(Math.sin(a) * 5.7, y + 1.7, Math.cos(a) * 5.7, a / RAD, () => {
          m.of(MAT.METAL, DRESS.DRUM).face(Array.from({ length: 10 }, (_, i) => [Math.cos(i / 10 * TAU) * 0.85, Math.sin(i / 10 * TAU) * 0.85, 0.45]), [0, 0, 1], 220);
          m.bar([[0, 0, -0.3, 0.18], [0, 0, 0.05, 0.45], [0, 0, 0.44, 0.86]], 10, { ends: false });
        });
      }
    }
  }
  // The mast in fourteen lengths, by turns red and white, thinner in three goes.
  const MAST = [[250.2, 1.75], [286, 1.55], [286, 1.15], [322, 0.95], [322, 0.60], [368, 0.16]], wide = (y) => { for (let i = 0; i < 6; i += 2) if (y <= MAST[i + 1][0]) { const [a, r] = MAST[i], [b, q] = MAST[i + 1]; return r + (q - r) * (y - a) / (b - a); } return 0.1; };
  const n = 14, step = (368 - 250.2) / n;
  for (let i = 0; i < n; i++) {
    const y0 = 250.2 + i * step, y1 = y0 + step, cut = [286, 322].find((c) => c > y0 && c < y1);
    m.of(MAT.METAL, i % 2 ? DRESS.DRUM : DRESS.POLISHED);
    const at_ = (a, b) => m.turned(0, 0, 0, [[[wide(a + 0.01), a], [wide(b - 0.01), b]]], fine ? 10 : 5);
    if (cut) {
      at_(y0, cut); at_(cut, y1);
      m.turned(0, 0, 0, [[[wide(cut - 0.01) + 0.5, cut - 0.25, 190], [wide(cut - 0.01) + 0.5, cut]], [[wide(cut - 0.01) + 0.5, cut], [0.3, cut + 0.05]]], fine ? 12 : 5);
    } else at_(y0, y1);
  }

  // The hall it comes out of, under a folded roof. The pavilions beyond that are
  // houses of their own on the map.
  m.of(MAT.CONCRETE);
  const folds = fine ? 18 : 10, HALL = 13.6;
  for (let i = 0; i < folds; i++) {
    const a0 = i / folds * TAU, am = (i + 0.5) / folds * TAU, a1 = (i + 1) / folds * TAU, P = (a, r, y) => [Math.cos(a) * r, y, Math.sin(a) * r];
    const far = 15.0, tip = 6.6, low = 5.0, close = thick(7.6) - 0.1;
    for (const [p, q] of [[a0, am], [am, a1]]) {
      const lift = (a) => (a === am ? tip : low), top = (a) => (a === am ? 8.6 : 7.4);
      m.face([P(p, close, top(p)), P(q, close, top(q)), P(q, far, lift(q)), P(p, far, lift(p))], [0, 1, 0]);
      m.face([P(p, close, top(p) - 0.35), P(q, close, top(q) - 0.35), P(q, far, lift(q) - 0.35), P(p, far, lift(p) - 0.35)], [0, -1, 0], 150);
      m.face([P(p, far, lift(p) - 0.35), P(q, far, lift(q) - 0.35), P(q, far, lift(q)), P(p, far, lift(p))], [Math.cos(am), 0, Math.sin(am)]);
    }
  }
  m.of(MAT.GLASS, DRESS.CARVED);
  const panes = fine ? 36 : 14;
  for (let i = 0; i < panes; i++) {
    const w = HALL * Math.tan(Math.PI / panes);
    m.at(0, 0, 0, i * 360 / panes, () => {
      const ids = [[-w, -0.8], [w, -0.8], [w, 6.6], [-w, 6.6]].map(([p, q]) => m.corner(p, q, HALL, 0, 0, 1, (i % 64) * 16 + 8 + p, 16 + q, 190));
      m.seen(ids[0], ids[1], ids[2]); m.seen(ids[0], ids[2], ids[3]);
    });
  }
  over.push(
    { ring: m.round(0, 0, HALL, 20), from: base - 1, to: base + 6 }, { ring: m.round(0, 0, 11, 16), from: base + 6, to: base + 7.4 }, { ring: m.round(0, 0, 6.8, 12), from: base + 7.4, to: base + 30 },
    { ring: m.round(0, 0, 5.8, 10), from: base + 30, to: base + 196 },
    ...[195, 201, 207, 213, 219].map((q) => ({ ring: m.round(0, 0, at(q + 3), 16), from: base + q, to: base + q + 6 })),
    { ring: m.round(0, 0, 4.5, 8), from: base + 225, to: base + 250 }, { ring: m.round(0, 0, 1.4, 6), from: base + 250, to: base + 368 },
  );
  return { solid: [], top: base + 6, over };
}

// --- the Siegessaeule ----------------------------------------------------------

/**
 * Five round steps, a base of polished red granite, a round hall of columns on it
 * with a mosaic round the wall, four drums of sandstone, each narrower than the last, with
 * sixty gilded gun barrels standing in the flutes of the lower three and gilded
 * garlands on the fourth, a platform at 50.66 m, and Victoria, 8.30 m of her,
 * 66.89 m in all. She looks west, down the avenue.
 */
export function victoryColumn(mesh, ring, base, def) {
  // The outline is the lowest of the round steps, which has no front. She and the
  // base of it look down the avenue.
  const w = looking(ring, -0.994, 0.11), fine = def.fine !== false;
  const m = new Mason(mesh, { x: w.x, y: base, z: w.z, fx: w.fx, fz: w.fz, seed: 37, fine });
  const over = [], RISE = 1.8, TOP = 9.2, FLOOR = 11.2, HALL = 7.85;
  const red = (d = DRESS.POLISHED) => m.of(MAT.SANDSTONE, d), stone = (d = DRESS.CARVED, k = 0) => m.of(MAT.SANDSTONE, d, k);
  const solid = (r, a, b) => over.push({ ring: r, from: base + a, to: base + b });

  // The base: a square with a piece in the middle of every side that stands out of it.
  const A = 11.25, W = 8.05, S = 12.65;
  const body = [
    [-A, -A], [-W, -A], [-W, -S], [W, -S], [W, -A], [A, -A], [A, -W], [S, -W], [S, W], [A, W],
    [A, A], [W, A], [W, S], [-W, S], [-W, A], [-A, A], [-A, W], [-S, W], [-S, -W], [-A, -W],
  ];
  const half = (z) => { const t = Math.abs(z); return t < W ? S : t < A ? A : t < S ? W : 0; };
  // Five steps all round it, the lowest of them six metres broad.
  const R = w.wide / 2, step = RISE / 5, round = (r) => m.round(0, 0, r, 32), radii = [R, R - 6.1, R - 6.6, R - 7.1, R - 7.7];
  radii.forEach((r, i) => {
    if (!fine && i && i < 4) return;
    const y1 = fine || !i ? step * (i + 1) : RISE, y0 = fine || !i ? (i ? step * i : -1.2) : step;
    red().turned(0, 0, 0, [[[r, y0], [r, y1]], [[r, y1], [(i < 4 ? radii[fine ? i + 1 : 4] : A) - 0.1, y1]]], fine ? 48 : 20);
    if (!fine) return;
    solid(round(r), -1, y1);
    // The two broad ones are floors: to the collision a floor is one only near an edge.
    const inner = i === 0 ? (z) => Math.sqrt(Math.max(0, radii[1] ** 2 - z * z)) : i === 4 ? half : null;
    if (inner) for (let z = -r + 0.4; z < r - 0.2; z += 0.6) {
      const a = Math.sqrt(r * r - z * z), b = inner(z);
      if (a - b < 0.5) continue;
      for (const [p, q] of b ? [[-a, -b], [b, a]] : [[-a, a]]) solid(m.plan([[p, z], [q, z]]), -1, y1);
    }
  });
  red().run(body, [
    [[0.35, RISE - 0.05], [0.35, RISE + 0.65]], [[0.35, RISE + 0.65], [0.10, RISE + 0.85], [0, RISE + 1.0]], [[0, RISE + 1.0], [0, TOP - 0.95]],
    ...cornice(TOP - 0.95, 0.95, 0.42, 0.6),
  ]);
  lid(red(), body.map(([x, z]) => [x * 0.99, z * 0.99]), TOP + 0.01, MAT.SANDSTONE, [], DRESS.POLISHED);
  solid(m.plan(body), -1, TOP);
  if (fine) {
    for (const turn of [0, 90, 180, 270]) m.at(0, 0, 0, turn, () => {
      // What the reliefs show was the wars of 1864, 1866 and 1870.
      m.of(MAT.COPPER, DRESS.CARVED).put(carved.triumph(11.2, 2.4, 1000), 0, RISE + 2.3, S + 0.02);
      red().trim([[-5.7, RISE + 2.2], [5.7, RISE + 2.2], [5.7, RISE + 4.8], [-5.7, RISE + 4.8]], S, [[[0, 0], [0, 0.10]], [[0, 0.10], [0.20, 0.10]], [[0.20, 0.10], [0.20, 0]]], { closed: true });
    });
  }

  // The hall: sixteen columns of granite, the wall behind them with the mosaic, and its ceiling.
  const roof = 15.9, BEAM = 2.1, N = fine ? 48 : 16, out = HALL + 0.62;
  stone().turned(0, 0, 0, entablature(roof, BEAM, 0.55, 1.4).map((s) => s.map(([o, y, ao]) => [out + o, y, ao])), N);
  stone().turned(0, 0, 0, [[[out - 0.5, roof + BEAM], [3.6, roof + BEAM + 0.8]]], N);
  m.face(Array.from({ length: N }, (_, i) => [Math.cos(i / N * TAU) * out, roof, Math.sin(i / N * TAU) * out]), [0, -1, 0], 150);
  red().turned(0, 0, 0, [
    [[HALL + 1.05, TOP], [HALL + 1.05, TOP + 0.5]], [[HALL + 1.05, TOP + 0.5], [HALL + 0.78, TOP + 0.75, 210]], [[HALL + 0.78, TOP + 0.75], [HALL + 0.78, FLOOR - 0.35]],
    [[HALL + 0.78, FLOOR - 0.35, 190], [HALL + 0.95, FLOOR - 0.22]], [[HALL + 0.95, FLOOR - 0.22], [HALL + 0.95, FLOOR]], [[HALL + 0.95, FLOOR], [4, FLOOR + 0.01, 200]],
  ], N);
  for (let i = 0; i < 16; i++) {
    const a = (i + 0.5) / 16 * TAU;
    red().column(Math.cos(a) * HALL, FLOOR, Math.sin(a) * HALL, { h: roof - FLOOR, r: 0.42, order: 'plain', flutes: 0, sides: 12, lean: true });
    solid(m.round(Math.cos(a) * HALL, Math.sin(a) * HALL, 0.46, 6), FLOOR, roof);
  }
  m.of(MAT.GLASS, DRESS.POLISHED).turned(0, 0, 0, [[[4.95, FLOOR + 0.7, 200], [4.95, roof - 0.35, 170]]], fine ? 40 : 14);
  red().turned(0, 0, 0, [[[5.05, FLOOR - 0.05], [5.05, FLOOR + 0.7]], [[5.05, FLOOR + 0.7], [4.9, FLOOR + 0.75]]], fine ? 40 : 14);
  stone().turned(0, 0, 0, [[[4.9, roof - 0.40, 150], [5.05, roof - 0.40, 170]], [[5.05, roof - 0.40, 180], [5.05, roof, 150]]], fine ? 40 : 14);
  solid(m.round(0, 0, HALL + 0.95, 16), TOP - 0.1, FLOOR); solid(m.round(0, 0, 5.05, 12), FLOOR, roof); solid(m.round(0, 0, HALL + 0.9, 16), roof, roof + BEAM);

  // A foot of its own on the roof of that, and the drums. In the flutes of the
  // lower three stand the barrels.
  const LOW = roof + BEAM, HIGH = 22.4;
  stone().turned(0, 0, 0, [
    [[4.05, LOW], [4.05, LOW + 0.9]], [[4.05, LOW + 0.9], [3.80, LOW + 1.2], [3.66, LOW + 1.5, 210]], [[3.66, LOW + 1.5], [3.66, HIGH - 0.8]],
    [[3.66, HIGH - 0.8, 190], [3.9, HIGH - 0.6]], [[3.9, HIGH - 0.6], [3.9, HIGH]], [[3.9, HIGH], [2.6, HIGH + 0.01]],
  ], fine ? 40 : 14);
  const DRUM = [[HIGH, 29.5, 3.36, 3.20], [29.5, 35.9, 3.10, 2.95], [35.9, 42.1, 2.86, 2.72], [42.1, 49.2, 2.62, 2.48]];
  DRUM.forEach(([y0, y1, r0, r1], k) => {
    const foot = 0.55, head = 0.6, sides = fine ? 40 : 14;
    stone().turned(0, 0, 0, [
      [[r0 + 0.42, y0], [r0 + 0.42, y0 + 0.28]], [[r0 + 0.42, y0 + 0.28], [r0 + 0.30, y0 + 0.42], [r0, y0 + foot, 200]],
      [[r1, y1 - head, 200], [r1 + 0.24, y1 - head + 0.16], [r1 + 0.37, y1 - head + 0.34]], [[r1 + 0.37, y1 - head + 0.34], [r1 + 0.37, y1]], [[r1 + 0.37, y1], [r1 - 0.7, y1 + 0.01]],
    ], sides);
    if (!fine) stone(DRESS.DRUM).turned(0, 0, 0, [[[r0, y0 + foot], [r1, y1 - head]]], sides);
    else m.of(MAT.SANDSTONE, DRESS.DRUM).shaft(0, y0 + foot, 0, y1 - y0 - foot - head, r0, r1, { flutes: 20, strip: 0.26, rows: 1, deep: 0.26, run: 0.5 });
    if (k < 3) {
      if (!fine) { m.of(MAT.GOLD, DRESS.CARVED).turned(0, 0, 0, [[[r1 + 0.14, y1 - 2.4], [r1 + 0.12, y1 - 1.0]]], sides); return; }
      const long = (y1 - y0) * 0.60, from = y0 + (y1 - y0 - long) * 0.44;
      m.of(MAT.GOLD, DRESS.CARVED);
      for (let i = 0; i < 20; i++) {
        const a = (i + 0.5) / 20 * TAU, lean = (y) => r0 + (r1 - r0) * Math.pow(Math.max(0, (y - y0 - foot) / (y1 - y0 - foot - head)), 1.35) - 0.02;
        const P = (t, r) => { const y = from + long * t, q = lean(y); return [Math.cos(a) * q, y, Math.sin(a) * q, r]; };
        // Muzzle up: thick at the breech, a ring at the mouth.
        m.bar([P(0, 0.17), P(0.04, 0.215), P(0.35, 0.185), P(0.94, 0.135), P(1, 0.17)], 5);
      }
    } else if (fine) {
      // Garlands of laurel, hung from knot to knot.
      m.of(MAT.GOLD, DRESS.CARVED);
      const y = y1 - 1.25;
      for (let i = 0; i < 8; i++) {
        const a0 = i / 8 * TAU, pts = Array.from({ length: 7 }, (_, q) => { const t = q / 6, a = a0 + t * TAU / 8, sag = Math.sin(t * Math.PI); return [Math.cos(a) * (r1 + 0.10), y - sag * 0.85, Math.sin(a) * (r1 + 0.10), 0.09 + 0.10 * sag]; });
        m.bar(pts, 5);
        m.bar([[Math.cos(a0) * (r1 + 0.12), y + 0.15, Math.sin(a0) * (r1 + 0.12), 0.13], [Math.cos(a0) * (r1 + 0.14), y - 1.0, Math.sin(a0) * (r1 + 0.14), 0.07]], 5);
      }
      m.bar(Array.from({ length: 29 }, (_, i) => [Math.cos(i / 28 * TAU) * (r0 + 0.06), y0 + 1.2, Math.sin(i / 28 * TAU) * (r0 + 0.06), 0.14]), 5, { round: true, side: [0, 1, 0] });
    } else m.of(MAT.GOLD, DRESS.CARVED).turned(0, 0, 0, [[[r1 + 0.16, y1 - 2.2], [r1 + 0.14, y1 - 1.0]]], sides);
  });
  solid(m.round(0, 0, 3.7, 12), LOW, 49.2);

  // The head of it, the platform and its railing, and what she stands on.
  const P = 50.66;
  stone().turned(0, 0, 0, [[[2.6, 49.0, 180], [3.0, 49.4, 190], [4.3, 50.1, 180]], [[4.3, 50.1], [4.3, P]], [[4.3, P], [1.5, P + 0.04]]], fine ? 32 : 14);
  if (fine) {
    m.of(MAT.METAL, DRESS.CARVED);
    for (let i = 0; i < 32; i++) { const a = i / 32 * TAU; m.bar([[Math.cos(a) * 4.15, P, Math.sin(a) * 4.15, 0.025], [Math.cos(a) * 4.15, P + 1.25, Math.sin(a) * 4.15, 0.025]], 3, { ends: false }); }
    m.bar(Array.from({ length: 33 }, (_, i) => [Math.cos(i / 32 * TAU) * 4.15, P + 1.25, Math.sin(i / 32 * TAU) * 4.15, 0.05]), 4, { round: true, side: [0, 1, 0] });
  }
  const FOOT = 58.55;
  stone().turned(0, 0, 0, [
    [[2.1, P], [2.1, P + 0.5]], [[2.1, P + 0.5], [1.75, P + 0.8]], [[1.75, P + 0.8], [1.62, FOOT - 1.6]],
    [[1.62, FOOT - 1.6, 190], [1.9, FOOT - 1.3], [2.0, FOOT - 1.0]], [[2.0, FOOT - 1.0], [2.0, FOOT - 0.7]], [[2.0, FOOT - 0.7], [1.25, FOOT - 0.55]], [[1.25, FOOT - 0.55], [1.15, FOOT]], [[1.15, FOOT], [0.1, FOOT + 0.02]],
  ], fine ? 24 : 10);
  solid(m.round(0, 0, 4.2, 12), 49.2, P);
  solid(m.round(0, 0, 1.9, 8), P, FOOT + 6);

  // She: the wreath in her right hand, held out, and in her left the sign of the
  // field with the iron cross. 66.89 m is the top of her.
  const it = carved.goldelse(fine ? 1900 : 420);
  let tall = 0;
  for (let i = 1; i < it.v.length; i += 3) tall = Math.max(tall, it.v[i]);
  const s = (66.89 - FOOT) / tall, H = carved.GOLDELSE_HANDS;
  m.of(MAT.GOLD, DRESS.CARVED).put(it, 0, FOOT, 0, { s });
  const wr = H.wreath.map((v) => v * s), st = H.staff.map((v) => v * s);
  m.bar(Array.from({ length: 15 }, (_, i) => { const a = i / 14 * TAU; return [wr[0] + Math.cos(a) * 0.52, FOOT + wr[1] + 0.52 + Math.sin(a) * 0.52, wr[2], i % 2 ? 0.13 : 0.09]; }), 5, { round: true, side: [0, 0, 1] });
  m.bar([[st[0], FOOT + 0.1, st[2], 0.06], [st[0], FOOT + 7.1, st[2], 0.05]], 5);
  const cy = FOOT + 7.1, arm = (a) => [[0.07, 0.07], [0.46, 0.20], [0.46, -0.20], [0.07, -0.07]].map(([p, q]) => [st[0] + Math.cos(a) * p - Math.sin(a) * q, cy + Math.sin(a) * p + Math.cos(a) * q]);
  for (let i = 0; i < 4; i++) m.cutout(arm(i * Math.PI / 2), st[2] - 0.05, st[2] + 0.05);
  m.bar(Array.from({ length: 13 }, (_, i) => { const a = i / 12 * TAU; return [st[0] + Math.cos(a) * 0.60, cy + Math.sin(a) * 0.60, st[2], 0.08]; }), 4, { round: true, side: [0, 0, 1] });
  return { solid: [], top: base + TOP, over };
}

