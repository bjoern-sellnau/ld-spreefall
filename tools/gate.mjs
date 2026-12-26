// The Brandenburg Gate, and the two houses that stand at its shoulders.
//
// What people come to Berlin to see was a colonnade of ten sided posts under
// two boxes, with four blocks on top for horses. This is the gate Langhans
// built, from its published measures: columns 13.50 m high and 1.73 m across at
// the foot, the middle passage 5.65 m wide and the other four 3.80 m, the whole
// of it 11 m deep, 20.30 m to the top of the attic and 26 m to the top of the
// staff. Two of those say something the third did not know: 3.80 and 1.73 is
// 5.53 m from one column to the next, 5.65 and 1.73 is 7.38 m over the middle,
// and a third of the one is a quarter of the other. So one measure of a plate
// and a panel, 1.844 m, runs along the whole frieze with a plate over every
// column, and there are sixteen panels on a side, which is how many there are.
//
// Where all of these come from is in docs/PLAN.md, phase 163.

import { MAT, DRESS } from '../src/shared/constants.js';
import { Mason, facing, steps } from './masonry.mjs';
import { moulded } from './palace.mjs';
import * as carved from './statues.mjs';

const { rect } = Mason;

/** The columns along it and across it, how high they are and how thick at the foot. */
const PART = 14.752 / 8;                       // a plate and a panel of the frieze
const AXES = [-8, -5, -2, 2, 5, 8].map((k) => k * PART);
const ROW = 3.55, HIGH = 13.5, FOOT = 0.865;
/** The face of the beams that lie on them, and the inner one. */
const FACE_X = 15.5, FACE_Z = 4.30, INNER = 2.80;
const CEILING = 14.32, BEAM = 14.66, FRIEZE = 15.84, CORNICE = 16.65;
/** The middle of the attic, and what stands on it. */
const BLOCK = 8.7, ATTIC = 20.3, STAGE = 0.35;

export function brandenburgGate(mesh, ring, base, def) {
  const w = facing(ring, 1, 0, false), fine = def.fine !== false;
  const m = new Mason(mesh, { x: w.x, y: base, z: w.z, fx: w.fx, fz: w.fz, seed: 3, fine });

  // What lies on top first: everything else touches it, and that is how the
  // game sees that all of this is one building.
  entablature(m);
  m.of(MAT.SANDSTONE).block(0, -0.6, 0, 33.2, 0.66, 10.8, { no: 'b' });
  for (const x of AXES) for (const s of [-1, 1]) m.column(x, 0.06, s * ROW, { h: HIGH - 0.06, r: FOOT });
  AXES.forEach((x, i) => crossWall(m, x, i));
  if (fine) ceilings(m);
  else m.of(MAT.SANDSTONE).face([[-FACE_X, CEILING, -INNER], [FACE_X, CEILING, -INNER], [FACE_X, CEILING, INNER], [-FACE_X, CEILING, INNER]], [0, -1, 0], 115);
  attic(m);
  quadriga(m);

  const solid = [];
  for (const x of AXES) {
    for (const s of [-1, 1]) solid.push(m.round(x, s * ROW, 1.16));
    solid.push(m.plan(rect(x - FOOT, x + FOOT, -2.42, 2.42)));
  }
  const over = [
    { ring: m.plan(rect(-FACE_X, FACE_X, -FACE_Z, FACE_Z)), from: base + HIGH, to: base + CORNICE },
    { ring: m.plan(rect(-BLOCK, BLOCK, -4.15, 4.15)), from: base + CORNICE, to: base + ATTIC },
    { ring: m.plan(rect(-3.0, 3.0, -3.3, 3.5)), from: base + ATTIC, to: base + 24.2 },
  ];
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const a = s * (BLOCK + i * 2.2), b = s * (BLOCK + (i + 1) * 2.2);
      over.push({ ring: m.plan(rect(Math.min(a, b), Math.max(a, b), -3.95, 3.95)), from: base + CORNICE, to: base + stair(i * 2) });
    }
  }
  return { solid, top: base + HIGH, over };
}

/** How high the top of a step of the attic is, counted from the middle outwards. */
const stair = (i) => 19.48 - i * 0.46;

function entablature(m) {
  const outer = rect(-FACE_X, FACE_X, -FACE_Z, FACE_Z);
  m.of(MAT.SANDSTONE);
  // The cornice: a small round, the plate that keeps the rain off, and the
  // gutter that ends it, which goes out before it goes up.
  const cornice = [
    [[0, FRIEZE - 0.02, 190], [0.10, FRIEZE + 0.04], [0.13, FRIEZE + 0.13, 200]],
    [[0.13, FRIEZE + 0.13, 150], [0.94, FRIEZE + 0.19, 175]],
    [[0.94, FRIEZE + 0.19], [0.94, FRIEZE + 0.50]],
    [[0.94, FRIEZE + 0.50], [1.00, FRIEZE + 0.53]],
    [[1.00, FRIEZE + 0.53], [1.02, FRIEZE + 0.60], [1.09, FRIEZE + 0.70], [1.10, CORNICE]],
    [[1.10, CORNICE], [-0.6, CORNICE + 0.12]],
  ];
  m.run(outer, [
    [[0, HIGH], [0, BEAM - 0.22]],
    [[0, BEAM - 0.22, 200], [0.09, BEAM - 0.22, 200]],
    [[0.09, BEAM - 0.22], [0.09, BEAM]],
    [[0.09, BEAM], [0, BEAM]],
    [[0, BEAM], [0, FRIEZE]],
  ]);
  m.of(MAT.SANDSTONE, DRESS.CARVED).run(outer, cornice);
  // From under it: the beams from column to column, and what they carry inside.
  m.of(MAT.SANDSTONE);
  const y = HIGH;
  for (const s of [-1, 1]) {
    m.face([[-FACE_X, y, s * INNER], [FACE_X, y, s * INNER], [FACE_X, y, s * FACE_Z], [-FACE_X, y, s * FACE_Z]], [0, -1, 0], [150, 150, 190, 190]);
    m.face([[-FACE_X, y, s * INNER], [FACE_X, y, s * INNER], [FACE_X, CEILING, s * INNER], [-FACE_X, CEILING, s * INNER]], [0, 0, -s], [150, 150, 115, 115]);
  }
  if (!m.fine) return;

  const frieze = (at, n, half, panel) => {
    for (let i = 0; i <= n; i++) {
      const x = -half + i * (2 * half / n);
      m.triglyph(x, BEAM, at, 0.74, FRIEZE - BEAM);
      // Under the cornice there is a plate over each of these, and over each
      // panel, with pegs in it that nobody has ever seen from the ground.
      for (const q of i < n ? [x, x + half / n] : [x]) m.block(q, FRIEZE + 0.05, at + 0.54, 0.74, 0.145, 0.72, { no: 'tk', under: 150 });
      if (i < n) panel(x + half / n, i);
    }
  };
  m.of(MAT.SANDSTONE, DRESS.CARVED);
  for (const turn of [0, 180]) {
    m.at(0, 0, 0, turn, () => frieze(FACE_Z, 16, AXES[5], (x, i) => {
      m.put(carved.quarrel((i + (turn ? 1 : 0)) % 3, 1.08, 1.14), x, BEAM + 0.02, FACE_Z + 0.01, { mirror: i % 2 === 1 });
    }));
  }
  for (const turn of [90, -90]) {
    m.at(0, 0, 0, turn, () => frieze(FACE_X, 4, ROW, (x) => {
      m.trim(circle(x, (BEAM + FRIEZE) / 2, 0.30, 12), FACE_X, [[[-0.10, 0.01], [-0.04, 0.05], [0.04, 0.05], [0.10, 0]]], { closed: true });
      m.at(x, (BEAM + FRIEZE) / 2, FACE_X, 0, () => m.trim(circle(0, 0, 0.10, 8), 0, [[[-0.10, 0.06], [-0.04, 0.05], [0, 0]]], { closed: true }));
    }));
  }
}

/** A circle against the clock, as the line of a moulding. */
const circle = (x, y, r, n) => Array.from({ length: n }, (_, i) => [x + Math.cos(i / n * Math.PI * 2) * r, y + Math.sin(i / n * Math.PI * 2) * r]);

/** One of the six walls between the passages, from one row of columns to the other. */
function crossWall(m, x, i) {
  const a = 2.42, out = i === 0 ? -1 : i === 5 ? 1 : 0;
  const x0 = out < 0 ? -FACE_X : x - FOOT, x1 = out > 0 ? FACE_X : x + FOOT;
  const top = CEILING, plan = rect(x0, x1, -a, a);
  m.of(MAT.SANDSTONE);
  for (const s of [-1, 1]) {
    m.face([[x0, 0, s * a], [x1, 0, s * a], [x1, HIGH, s * a], [x0, HIGH, s * a]], [0, 0, s], 215);
    // Above the head of the column it goes on as far as the beam.
    m.block((x0 + x1) / 2, HIGH, s * (a + INNER) / 2, x1 - x0, CEILING - HIGH, INNER - a, { no: 'tfk', ao: 150, under: 150 });
  }
  for (const s of [-1, 1]) {
    const at = s < 0 ? x0 : x1;
    if (s === out) {
      // The ends of the Gate: Mars at one of them and Minerva at the other.
      m.at(at, 0, 0, s * 90, () => {
        m.wall(-a, a, 0, HIGH, 0, m.fine ? [{ x: 0, y: 1.9, w: 1.9, h: 4.7, top: 'round', fill: 'niche', deep: 0.95, rim: 0.24 }] : []);
        if (!m.fine) return;
        m.of(MAT.SANDSTONE, DRESS.CARVED).block(0, 1.9, -0.42, 1.1, 0.35, 0.8, { no: 'b' });
        m.put(carved.saint(s > 0 ? 2 : 0, 520), 0, 2.25, -0.46, { s: 1.62 });
        panel(m, 8.4, 3.2, 2.6, null);
      });
      continue;
    }
    m.face([[at, 0, -a], [at, 0, a], [at, top, a], [at, top, -a]], [s, 0, 0], [225, 225, 135, 135]);
    if (!m.fine) continue;
    m.at(at, 0, 0, s * 90, () => {
      // Hercules at work, over a plain field.
      panel(m, 9.35, 3.1, 1.75, (i * 2 + (s > 0 ? 1 : 0)) % 3);
      panel(m, 1.75, 3.1, 6.6, null);
    });
  }
  if (!m.fine) return;
  m.of(MAT.SANDSTONE, DRESS.CARVED);
  m.run(plan, [[[0.13, 0], [0.13, 0.62]], [[0.13, 0.62], [0.05, 0.70], [0, 0.82]]]);
  m.run(plan, [
    [[0, 12.62], [0.05, 12.66], [0, 12.70]], [[0, 12.92], [0.06, 12.96]], [[0.06, 12.96], [0.15, 13.12], [0.17, 13.20, 220]],
    [[0.17, 13.20, 200], [0.21, 13.20, 200]], [[0.21, 13.20], [0.21, HIGH]], [[0.21, HIGH], [0, HIGH]],
  ]);
}

/** A framed field on a wall, with or without something going on in it. */
function panel(m, y, w, h, deed) {
  const keep = [m.mat, m.dress];
  m.of(MAT.SANDSTONE, DRESS.CARVED);
  m.trim([[-w / 2, y], [w / 2, y], [w / 2, y + h], [-w / 2, y + h]], 0, [[[0, 0.01], [0.04, 0.07], [0.10, 0.09]], [[0.10, 0.09], [0.16, 0.09]], [[0.16, 0.09], [0.16, 0]]], { closed: true, ao: 225 });
  if (deed !== null) m.put(carved.deed(deed, w, h, 420), 0, y, 0.012, { ao: 0.86 });
  m.of(...keep);
}

/** Over each passage, between the beams: two or three fields across and three along. */
function ceilings(m) {
  m.of(MAT.SANDSTONE, DRESS.CARVED);
  for (let i = 0; i < 5; i++) {
    const x0 = AXES[i] + FOOT, x1 = AXES[i + 1] - FOOT, n = i === 2 ? 3 : 2;
    for (let a = 0; a < n; a++) for (let b = 0; b < 3; b++) {
      m.coffer(x0 + (x1 - x0) * a / n, x0 + (x1 - x0) * (a + 1) / n, -INNER + 2 * INNER * b / 3, -INNER + 2 * INNER * (b + 1) / 3, CEILING, 0.42);
    }
  }
}

function attic(m) {
  const y = CORNICE + 0.05;
  m.of(MAT.SANDSTONE);
  m.block(0, y, 0, 2 * BLOCK, ATTIC - 0.55 - y, 8.3, { no: 'tb' });
  for (const s of [-1, 1]) {
    // Six steps go down from the block in the middle to either end.
    const line = [[s * BLOCK, y], [s * (BLOCK + 6.6), y]];
    for (let i = 5; i >= 0; i--) line.push([s * (BLOCK + (i + 1) * 1.1), stair(i)], [s * (BLOCK + i * 1.1), stair(i)]);
    m.cutout(line, -3.95, 3.95, { sides: (p, q) => !(p[1] === y && q[1] === y) && !(p[0] === s * BLOCK && q[0] === s * BLOCK) });
  }
  m.of(MAT.SANDSTONE, DRESS.CARVED);
  const plan = rect(-BLOCK, BLOCK, -4.15, 4.15), t = ATTIC - 0.55;
  m.run(plan, [
    [[0, t, 215], [0.07, t + 0.05], [0.10, t + 0.14, 215]], [[0.10, t + 0.14, 175], [0.30, t + 0.16, 190]],
    [[0.30, t + 0.16], [0.30, t + 0.36]], [[0.30, t + 0.36], [0.33, t + 0.44], [0.38, ATTIC]],
  ]);
  m.face(rect(-BLOCK - 0.38, BLOCK + 0.38, -4.53, 4.53).map(([x, z]) => [x, ATTIC, z]), [0, 1, 0]);
  if (!m.fine) return;
  m.run(plan, [[[0.10, y], [0.10, y + 0.24]], [[0.10, y + 0.24], [0.04, y + 0.29], [0, y + 0.38]]]);
  const low = y + 0.52, high = 2.28, long = 15.8;
  for (const turn of [0, 180]) {
    m.at(0, 0, 0, turn, () => {
      m.trim([[-long / 2, low], [long / 2, low], [long / 2, low + high], [-long / 2, low + high]], 4.15, [[[0, 0.01], [0.03, 0.06], [0.09, 0.08]], [[0.09, 0.08], [0.15, 0.08]], [[0.15, 0.08], [0.15, 0]]], { closed: true });
      // The Triumph of Peace, on the side of the city.
      if (!turn) m.put(carved.triumph(long, high), 0, low, 4.165);
    });
  }
}

/** Four horses abreast, a chariot, and she who drives it: into the city, to the east. */
function quadriga(m) {
  const y = ATTIC, up = y + STAGE, fine = m.fine;
  m.of(MAT.SANDSTONE).block(0, y, 0.1, 6.4, STAGE, 7.0, { no: 'b' });
  m.of(MAT.COPPER, DRESS.CARVED);
  // A horse of the four is about four metres high to its ears: 1.72 times life.
  const S = 1.72, at = [-2.07, -0.71, 0.71, 2.07];
  const four = carved.team(fine ? 1300 : 130);
  at.forEach((x, i) => m.put(four[i], x, up, 1.28 + (i % 2 ? 0.10 : 0), { s: S }));

  const z = -1.95;
  if (!fine) {
    m.block(0, up + 0.5, z, 1.9, 1.7, 1.7, { no: 'b' });
    m.put(carved.driver(260), 0, up + 1.05, z, { s: 1.60 });
    m.block(-0.6, up + 1.0, z + 0.55, 0.12, 4.6, 0.12, { no: 'b' });
    return;
  }
  // The chariot: two wheels, a floor, and a breastwork open to the back.
  for (const s of [-1, 1]) {
    const hub = [s * 1.02, up + 0.86], ring = (r, n) => Array.from({ length: n + 1 }, (_, i) => [hub[0], hub[1] + Math.sin(i / n * Math.PI * 2) * r, z + Math.cos(i / n * Math.PI * 2) * r, 0.075]);
    m.bar(ring(0.80, 18), 5, { round: true, side: [1, 0, 0] });
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      m.bar([[hub[0], hub[1], z, 0.055], [hub[0], hub[1] + Math.sin(a) * 0.76, z + Math.cos(a) * 0.76, 0.035]], 4, { ends: false });
    }
    m.bar([[s * 0.86, hub[1], z, 0.13], [s * 1.16, hub[1], z, 0.10]], 8);
  }
  m.bar([[-0.95, up + 0.86, z, 0.07], [0.95, up + 0.86, z, 0.07]], 5, { ends: false });
  const floor = up + 1.02;
  m.at(0, 0, z, 0, () => {
    const body = (r0, r1, up0, up1) => [[[r0, up0], [r0 * 1.05, up0 + (up1 - up0) * 0.4], [r1, up1]]];
    m.turned(0, floor, 0, body(0.80, 0.86, 0, 1.12), 12, { from: -8, to: 188 });
    m.turned(0, floor, 0, body(0.74, 0.80, 1.12, 0.02).map((l) => l.map(([r, h]) => [r - 0.04, h, 150])), 12, { from: -8, to: 188 });
    m.disc(0, floor + 0.02, 0, 0.82, 14);
    m.disc(0, floor, 0, 0.82, 14, false, 140);
    m.bar(Array.from({ length: 13 }, (_, i) => { const a = (-8 + 196 * i / 12) * Math.PI / 180; return [Math.cos(a) * 0.84, floor + 1.13 + 0.10 * Math.max(0, Math.sin(a)), Math.sin(a) * 0.84, 0.055]; }), 5);
    // Garlands on it.
    for (let i = 0; i < 4; i++) {
      const a = (28 + i * 41) * Math.PI / 180, b = (28 + (i + 1) * 41 - 8) * Math.PI / 180;
      m.bar([0, 0.25, 0.5, 0.75, 1].map((t) => { const q = a + (b - a) * t; return [Math.cos(q) * 0.88, floor + 0.86 - Math.sin(t * Math.PI) * 0.22, Math.sin(q) * 0.88, 0.035 + 0.035 * Math.sin(t * Math.PI)]; }), 4);
    }
  });
  // The pole between the middle two, and the bar across their necks.
  m.bar([[0, floor - 0.02, z + 0.8, 0.07], [0, up + 1.75, 0.6, 0.06], [0, up + 2.42, 1.95, 0.05]], 5);
  m.bar([[-2.30, up + 2.56, 1.98, 0.045], [2.30, up + 2.56, 1.98, 0.045]], 5);

  const D = 1.60, foot = floor + 0.02;
  m.put(carved.driver(), 0, foot, z - 0.05, { s: D });
  // The reins: from her left hand, over the bar, to the four mouths.
  at.forEach((x, i) => {
    const mouth = [x + [-0.40, -0.15, 0.20, 0.42][i] * 0.9, up + 1.66 * S, 1.28 + 1.32 * S];
    m.bar([[0.21 * D, foot + 1.17 * D, z + 0.34 * D, 0.018], [x * 0.9, up + 2.66, 1.85, 0.018], [...mouth, 0.018]], 3, { ends: false });
  });
  // The staff in her right hand: the wreath of oak, the iron cross in it, and
  // the eagle with his crown on top. The cross came off under the last
  // government that stood here and went back on in 1991.
  const [hx, hz] = carved.DRIVER_HAND, sx = hx * D, sz = z - 0.05 + hz * D, tip = y + 5.05;
  m.bar([[sx, foot, sz, 0.042], [sx, tip - 0.95, sz, 0.036]], 6);
  const cy = tip - 0.52, wreath = Array.from({ length: 21 }, (_, i) => { const a = i / 20 * Math.PI * 2 - Math.PI / 2; return [sx + Math.cos(a) * 0.43, cy + Math.sin(a) * 0.43, sz, i % 2 ? 0.095 : 0.060]; });
  m.bar(wreath, 5, { round: true, side: [0, 0, 1] });
  const arm = (a) => [[0.055, 0.055], [0.30, 0.125], [0.30, -0.125], [0.055, -0.055]].map(([p, q]) => [sx + Math.cos(a) * p - Math.sin(a) * q, cy + Math.sin(a) * p + Math.cos(a) * q]);
  for (let i = 0; i < 4; i++) m.cutout(arm(i * Math.PI / 2), sz - 0.035, sz + 0.035);
  m.block(sx, cy - 0.055, sz, 0.11, 0.11, 0.07, { no: 'tblr' });
  m.put(carved.eagle(), sx, tip - 0.10, sz, { s: 1.45 });
}

/**
 * One of the two houses at its shoulders, where the guard and the excise man
 * sat: a small Doric temple with its columns all the way round, and its gable
 * to the square. One walks round it between the columns and the wall.
 */
export function gatehouse(mesh, ring, base, def) {
  const w = facing(ring, 1, 0), fine = def.fine !== false;
  const m = new Mason(mesh, { x: w.x, y: base, z: w.z, fx: w.fx, fz: w.fz, seed: 3, fine });
  const ex = w.wide / 2 - 0.75, ez = w.deep / 2 - 0.75;
  const high = 6.1, r = 0.42, fx = ex + 0.36, fz = ez + 0.36, beam = high + 0.66, frieze = beam + 0.66, top = frieze + 0.42;
  // As many in front as leave a way in the middle, which is where the door is.
  const across = 2 * Math.round(ex / 2 - 0.5) + 1, along = Math.round(ez);
  const outer = rect(-fx, fx, -fz, fz), wall = [ex - 2.1, ez - 2.3];

  m.of(MAT.SANDSTONE).run(outer, [[[0, high], [0, beam - 0.12]], [[0, beam - 0.12], [0.06, beam - 0.12]], [[0.06, beam - 0.12], [0.06, beam]], [[0.06, beam], [0, beam]], [[0, beam], [0, frieze]]]);
  m.of(MAT.SANDSTONE, DRESS.CARVED).run(outer, [
    [[0, frieze - 0.01, 190], [0.08, frieze + 0.07, 180]], [[0.08, frieze + 0.07, 150], [0.52, frieze + 0.10, 175]],
    [[0.52, frieze + 0.10], [0.52, frieze + 0.28]], [[0.52, frieze + 0.28], [0.56, frieze + 0.33], [0.60, top]], [[0.60, top], [-0.4, top + 0.05]],
  ]);
  // The ceiling of the walk, which is all one sees of the inside of the roof.
  m.of(MAT.SANDSTONE).face(rect(-fx, fx, -fz, fz).map(([x, z]) => [x, high, z]), [0, -1, 0], 160);
  const at = [];
  for (let i = 0; i <= across; i++) for (const s of [-1, 1]) at.push([-ex + 2 * ex * i / across, s * ez]);
  for (let i = 1; i < along; i++) for (const s of [-1, 1]) at.push([s * ex, -ez + 2 * ez * i / along]);
  m.block(0, -0.6, 0, 2 * ex + 1.5, 0.66, 2 * ez + 1.5, { no: 'b' });
  for (const [x, z] of at) m.column(x, 0.06, z, { h: high - 0.06, r, order: 'greek', flutes: 16, rows: 2 });

  // The house inside: a door to the square, windows along the sides. Each of them
  // looks out between two columns, and there is one in every second place.
  const [a, b] = wall, door = { x: 0, y: 0.06, w: 1.7, h: 3.5, fill: 'door', deep: 0.35, rim: 0.24 };
  const row = (n, out, half, odd) => Array.from({ length: n }, (_, i) => ({ i: i - (n - 1) / 2, x: (i - (n - 1) / 2) * 2 * out / n, y: 1.0, w: 1.15, h: 2.6, fill: MAT.GLASS, deep: 0.28, rim: 0.18, sill: true, bars: [2, 4] }))
    .filter((q) => Math.floor(Math.abs(q.i)) % 2 === odd && Math.abs(q.x) < half - 0.9);
  for (const [turn, half, off] of [[0, a, b], [180, a, b], [90, b, a], [-90, b, a]]) {
    m.at(0, 0, 0, turn, () => m.of(MAT.SANDSTONE).wall(-half, half, 0, high, off, !fine ? [] : turn === 0 ? [door] : turn === 180 ? row(across, ex, half, 1) : row(along, ez, half, 0), { ao: 205 }));
  }
  if (fine) {
    // Round the foot of it a low plinth, but not across the door.
    moulded(m.of(MAT.SANDSTONE, DRESS.CARVED), rect(-a, a, -b, b), [[[[0.08, 0], [0.08, 0.45]], [[0.08, 0.45], [0, 0.52]]]], [{ ...door, i: 2, half: door.w / 2 + door.rim * 0.9 }]);
    const plates = (n, half, off) => { for (let i = 0; i <= 2 * n; i++) m.triglyph(-half + 2 * half * i / (2 * n), beam, off, 0.40, frieze - beam, 0.045, false); };
    for (const turn of [0, 180]) m.at(0, 0, 0, turn, () => plates(across, ex, fz));
    for (const turn of [90, -90]) m.at(0, 0, 0, turn, () => plates(along, ez, fx));
  }
  const lip = 0.60, rise = (fx + lip) * 0.36;
  m.of(MAT.SANDSTONE).gable(0, top, fz + lip, { w: 2 * (fx + lip), rise, d: 2 * (fz + lip), lip, thick: 0.34, both: true, roof: MAT.METAL });
  if (fine) {
    m.of(MAT.SANDSTONE, DRESS.CARVED);
    for (const turn of [0, 180]) {
      m.at(0, 0, 0, turn, () => {
        m.trim(circle(0, top + rise * 0.40, rise * 0.20, 14), fz + 0.005, [[[-0.02, 0.03], [0.02, 0.09], [0.08, 0.10], [0.14, 0]]], { closed: true });
        m.put(carved.head(), 0, top + rise * 0.40 - 0.42 * rise * 0.42, fz + 0.005, { s: rise * 0.42 });
      });
    }
  }
  return {
    solid: [...at.map(([x, z]) => m.round(x, z, r * 1.12)), m.plan(rect(-a, a, -b, b))],
    top: base + high,
    over: [
      { ring: m.plan(outer), from: base + high, to: base + top },
      { ring: m.plan(rect(-fx * 0.5, fx * 0.5, -fz, fz)), from: base + top, to: base + top + rise * 0.6 },
    ],
  };
}
