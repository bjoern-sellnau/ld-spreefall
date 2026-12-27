// The Berliner Dom: a house with a front of columns, a doorway as high as the
// house, four towers, and in the middle of them the dome on its drum. Measures
// and where they come from are in docs/PLAN.md, phase 163.

import { MAT, DRESS } from '../src/shared/constants.js';
import { extrudeBuilding } from './geometry.mjs';
import { Mason } from './masonry.mjs';
import {
  house, tidy, flush, inset, walls, along, onSide, sash, half, pilaster, onHalf, entablature, cornice,
  band, foot, parapet, lid, flight, cupola, cross, ridge, haunches,
} from './palace.mjs';
import * as carved from './statues.mjs';

const { rect } = Mason;
const TAU = Math.PI * 2;

/** The floor, where the beams lie, and the edge of the roof. The drum starts at 29 m. */
const FLOOR = 2.4, EAVE = 23.4, ROOF = 27.0, FOOT = 29;
/** Up there: the walk round the dome, and where the skin of it ends. The cross is at 98 m. */
const WALK = 50, CROWN = 76.5, CROSS = 98;
const BAY = { bay: 7.6, edge: 1.8 };
/** Half as wide as the front of the doorway is, how wide the arch in it, and how far one can go in. */
const W = 17.2, ARCH = 13, DEEP = 4.2;

const small = (x) => sash(x, 3.6, 1.8, 2.9, { top: 'low', n: 3, rim: 0.3, deep: 0.5 });
const tall = (x) => [
  sash(x, 10.4, 2.6, 7.4, { top: 'round', n: 7, rim: 0.34, deep: 0.6 }),
  sash(x, 19.8, 1.8, 1.8, { rim: 0.2 }),
];

/** What half a column stands on: the ground floor comes forward under it, up to the band. */
function stand(m, put, x, w) {
  const out = w * 0.57;
  m.of(MAT.SANDSTONE, DRESS.ASHLAR, 1).block(x, -1.6, out / 2, w, 10.0, out, { no: 'btk' });
  m.of(MAT.SANDSTONE, DRESS.CARVED).block(x, 8.4, out / 2 + 0.05, w + 0.2, 0.8, out + 0.1, { no: 'k', under: 160 });
  put(m.plan(rect(x - w / 2, x + w / 2, -0.2, out)), -1, 9.2);
}

export function berlinerDom(mesh, ring, base, def) {
  // The middle of the front is not that of the outline, which has the rooms of the
  // emperors on one side of it.
  const { m, line: drawn, over, put, fine } = house(mesh, ring, base, def, [-0.84, 0.54], 17, { short: false, axis: -1.5 });
  const { body, annexe } = apart(drawn);
  const { line: all, z: front } = flush(body, 40, W), cz = -3.6;
  const T = 16.8, fronts = [-1, 1].map((s) => [s * 33.2, 26.7]), backs = [-1, 1].map((s) => [s * 28.2, -27.2]);
  // The outline goes round the two towers in front as well. They have walls of their
  // own with deep niches in them, and the wall of the house stays behind those.
  const IN = T / 2 - 2.8, line = all.map(([x, z]) => {
    const at = fronts.find(([a, b]) => Math.abs(x - a) < T / 2 + 1.5 && z > b - T / 2 - 1.2);
    return at ? [Math.min(at[0] + IN, Math.max(at[0] - IN, x)), Math.max(at[1] - IN, z)] : [x, z];
  });
  const near = (x, z, by) => fronts.some(([a, b]) => Math.abs(x - a) < T / 2 + by && Math.abs(z - b) < T / 2 + by);
  const middle = (s) => s.nz > 0.9 && Math.abs(s.x) < 1 && s.z > front - 1;

  if (fine) {
    const free = (fn) => (x, side) => { const [px, pz] = onSide(side, x); return near(px, pz, 1.4) ? [] : fn(x); };
    m.of(MAT.SANDSTONE).run(line, onHalf(entablature(EAVE, ROOF - EAVE, 1.1, 1.4), EAVE, 0.7));
    walls(m, line, [
      { y0: -1.6, y1: 8.6, mark: 1, hide: middle, hole: free(small) },
      { y0: 8.6, y1: EAVE + 0.1, hide: middle, hole: free(tall) },
    ], BAY);
    m.of(MAT.SANDSTONE).run(line, [...foot(1.7, 0.4), ...band(8.4, 0.8, 0.45)], { only: (nx, nz, i) => !(nz > 0.9 && Math.abs(line[i][0] + line[(i + 1) % line.length][0]) < 2) });
    along(m, line, { ...BAY, skip: middle }, (b, side) => {
      for (const x of b.between) {
        const [px, pz] = onSide(side, x);
        if (Math.abs(x) > side.l / 2 - 0.9 || near(px, pz, 0.6)) continue;
        m.of(MAT.SANDSTONE, DRESS.CARVED);
        if (side.nz > 0.9) { stand(m, put, x, 1.7); half(m.of(MAT.SANDSTONE, DRESS.CARVED), x, 9.2, 0.05, { h: EAVE - 9.2, r: 0.60 }); }
        else pilaster(m, x, 8.98, 0, { h: EAVE - 8.98, w: 1.15, d: 0.3 });
      }
    });
    parapet(m.of(MAT.SANDSTONE), inset(line, -0.6), ROOF, 1.3, { every: 5.2, thick: 0.5 });
    lid(m, inset(line, 0.25), ROOF + 0.02, MAT.COPPER);
  } else {
    extrudeBuilding(mesh, { outer: m.plan(line), holes: [] }, {
      base, height: ROOF, roofShape: 'flat', wallMat: MAT.SANDSTONE, roofMat: MAT.COPPER, seed: 17, levels: 4, landmark: true, parapet: false,
    });
  }
  // The rooms at the side of it are half as high.
  if (annexe.length > 2) {
    const HIGH = 16.6, seen = { only: (nx) => nx > -0.9 };
    m.of(MAT.SANDSTONE).run(annexe, entablature(HIGH - 2.2, 2.2, 0.7, 2.4), seen);
    if (fine) {
      walls(m, annexe, [{ y0: -1.6, y1: 7.6, mark: 1, hide: (s) => s.nx < -0.9, hole: small }, { y0: 7.6, y1: HIGH - 2.15, hide: (s) => s.nx < -0.9, hole: (x) => sash(x, 9.0, 1.9, 3.8, { top: 'round', n: 6, rim: 0.28 }) }], { bay: 5.4, edge: 1.2 });
      m.of(MAT.SANDSTONE).run(annexe, [...foot(1.7, 0.3), ...band(7.4, 0.6, 0.3)], seen);
    } else m.run(annexe, [[[0, -1], [0, HIGH - 2.2]]], seen);
    lid(m, inset(annexe, 0.25), HIGH + 0.02, MAT.COPPER);
    put(m.plan(annexe), -1, HIGH);
  }
  // Behind the parapet on either side the gable of an arm of the cross.
  for (const s of [-1, 1]) m.at(s * 30.2, 0, cz + 0.2, s * 90, () => {
    const plan = rect(-11, 11, -8, 0);
    m.of(MAT.SANDSTONE).run(plan, cornice(ROOF + 0.9, 0.9, 0.4, 0.6), { only: (nx, nz) => nz > -0.5 });
    m.run(plan, [[[0, ROOF], [0, ROOF + 0.9]]], { only: (nx, nz) => nz > -0.5 });
    m.gable(0, ROOF + 1.8, 0.4, { w: 22.8, rise: 4.2, d: 9, lip: 0.5, thick: 0.6 });
    put(m.plan(plan), ROOF - 1, ROOF + 1.8); ridge(m, put, { w: 22.8, y: ROOF + 1.8, rise: 4.2, z0: -8, z1: 0 });
  });

  fronts.forEach(([x, z], i) => { bellTower(m, x, z, T, i ? 1 : -1, put); });
  backs.forEach(([x, z]) => {
    const r = 3.7, plan = rect(x - 4.7, x + 4.7, z - 4.7, z + 4.7), y = ROOF + 3.0;
    m.of(MAT.SANDSTONE).run(plan, [[[0, ROOF - 0.5], [0, y - 1.0]], ...cornice(y - 1.0, 1.0, 0.5, 2.0)]);
    const c = cupola(m, x, y, z, {
      r, drum: { h: 4.6, n: 8, r: r + 0.15, cap: 1.1, hole: () => sash(0, y + 0.8, 1.4, 2.4, { top: 'round', n: 6, rim: 0.2, deep: 0.4 }) },
      rise: 3.6, ribs: 8, eye: 0.8, lantern: { r: 0.8, h: 1.7, n: 6, cap: 1.0 }, segments: 6,
    });
    cross(m, x, c.crown - 0.05, z, 2.2);
    put(m.plan(plan), ROOF - 1, y);
    for (const p of c.plans) put(p.ring, p.from, p.to);
  });
  porch(m, front, put);
  dome(m, cz, put);
  // One can go in under the arch as far as the doors.
  const at = line.findIndex((p, i) => { const q = line[(i + 1) % line.length]; return Math.abs(p[1] - front) < 0.05 && Math.abs(q[1] - front) < 0.05 && p[0] * q[0] < 0; });
  const way = Math.sign(line[(at + 1) % line.length][0] - line[at][0]) * ARCH / 2, open = line.slice();
  open.splice(at + 1, 0, [-way, front], [-way, front - DEEP], [way, front - DEEP], [way, front]);
  return { solid: [m.plan(open)], top: base + ROOF + 1.3, over };
}

/** The house and what stands at its sides, which is not as high: on the map they are one. */
function apart(line) {
  const body = [], annexe = [];
  for (const p of line) {
    if (p[0] > 34 && p[1] < 17.6) {
      if (!annexe.length) { annexe.push([30.4, -23]); body.push([30.4, -23], [30.4, 17.8]); }
      annexe.push(p);
    } else if (p[0] > -33 || Math.abs(p[1]) > 9.5) body.push(p);
  }
  if (annexe.length) annexe.push([30.4, 17.8]);
  return { body, annexe: tidy(annexe) };
}

/** Three doors of bronze at the back of the doorway. */
const doors = () => [-4.2, 0, 4.2].map((x) => sash(x, FLOOR, 2.4, 5.0, { top: 'round', n: 6, rim: 0.3, deep: 0.5, fill: 'door', sill: false }));

/** The two towers with the bells, one at either end of the front. */
function bellTower(m, x, z, T, s, put) {
  const top = 32, plan = rect(x - T / 2, x + T / 2, z - T / 2, z + T / 2), inner = (q) => q.nx * s < -0.5 || (s > 0 && q.nz < -0.5);
  put(m.plan(plan), -1, top);
  // It stands before the house, but for the one side that goes into it.
  m.of(MAT.SANDSTONE).run(plan, onHalf(entablature(EAVE, ROOF - EAVE, 1.1, 1.4), EAVE, 0.7));
  if (m.fine) {
    // On the front of each a deep round niche two storeys high.
    walls(m, plan, [
      { y0: -1.6, y1: 8.6, mark: 1, own: (q) => inner(q) ? [] : [sash(0, 3.4, 2.2, 3.6, { top: 'round', n: 6, rim: 0.34, deep: 0.6 })] },
      { y0: 8.6, y1: EAVE + 0.1, own: (q) => inner(q) ? [] : [sash(0, 10.0, 5.0, 11.0, { top: 'round', n: 10, rim: 0.5, deep: 1.5 })] },
      { y0: ROOF, y1: top - 1.0, own: () => [-1, 0, 1].map((k) => sash(k * 3.6, ROOF + 1.4, 1.6, 2.2, { rim: 0.2 })) },
    ], { bay: T, edge: 0 });
    m.of(MAT.SANDSTONE).run(plan, [...foot(1.7, 0.4), ...band(8.4, 0.8, 0.45)]);
    along(m, plan, { bay: T, edge: 0, skip: inner }, () => {
      for (const k of [-1, 1]) {
        for (const d of [T / 2 - 1.2, T / 2 - 3.9]) { stand(m, put, k * d, 1.86); half(m.of(MAT.SANDSTONE, DRESS.CARVED), k * d, 9.2, 0.05, { h: EAVE - 9.2, r: 0.66 }); }
      }
    });
  } else m.of(MAT.SANDSTONE).block(x, -1, z, T, top + 1, T, { no: 'b' });
  m.of(MAT.SANDSTONE).run(plan, cornice(top - 1.1, 1.1, 0.7, 2.6));
  m.of(MAT.SANDSTONE).face([[x - T / 2, top + 0.02, z + T / 2], [x + T / 2, top + 0.02, z + T / 2], [x + T / 2, top + 0.02, z - T / 2], [x - T / 2, top + 0.02, z - T / 2]], [0, 1, 0], 230);
  if (m.fine) for (const a of [-1, 1]) for (const b of [-1, 1]) {
    // Somebody at each of its corners.
    m.of(MAT.SANDSTONE, DRESS.CARVED).block(x + a * (T / 2 - 1.3), top, z + b * (T / 2 - 1.3), 1.5, 1.2, 1.5, { no: 'b' });
    m.put(carved.saint((a + 1) + (b + 1) / 2, 200), x + a * (T / 2 - 1.3), top + 1.2, z + b * (T / 2 - 1.3), { s: 1.75, turn: Math.atan2(a, b) / Math.PI * 180 });
  }
  const r = 5.4;
  m.of(MAT.SANDSTONE);
  const c = cupola(m, x, top, z, {
    r, drum: { h: 13, n: 8, r: r + 0.15, cap: 2.0, order: 'corinthian', cr: 0.46, out: 1.25, base: 1.6, hole: () => sash(0, top + 3.0, 2.3, 6.8, { top: 'round', n: 7, rim: 0.3, deep: 0.8 }) },
    rise: 6.6, ribs: 8, eye: 1.5, lantern: { r: 1.45, h: 3.8, n: 8, cap: 2.0 }, segments: 7,
  });
  cross(m, x, c.crown - 0.05, z, 3.6);
  for (const p of c.plans) put(p.ring, p.from, p.to);
}

/** The doorway in the middle: an arch as high as the columns either side of it, and somebody on top who bids one come. */
function porch(m, front, put) {
  const D = 1.4, HIGH = 19.4, z = front + D, high = 31.8, back = front - DEEP, r = ARCH / 2, spring = FLOOR + HIGH - r;
  const plan = rect(-W, W, front - 0.4, z), seen = { only: (nx, nz) => nz > -0.5 };
  m.of(MAT.SANDSTONE).run(plan, entablature(EAVE, ROOF - EAVE, 1.1, 2), seen);
  // The part over the arch is narrower, and higher than the roof behind it.
  const attic = rect(-9.4, 9.4, front - 3.4, z);
  if (m.fine) {
    walls(m, plan, [
      { y0: -1.6, y1: EAVE + 0.1, hide: (s) => s.nz < -0.5, own: (s) => (s.nz > 0.5 ? [{ x: 0, y: FLOOR, w: ARCH, h: HIGH, top: 'round', n: 18, deep: D + DEEP, fill: null, rim: 0.7 }] : []) },
    ], { bay: 60, edge: 0 });
    walls(m, attic, [{ y0: ROOF, y1: high - 1.15, own: (s) => (s.nz > 0.5 ? [{ x: 0, y: ROOF + 0.7, w: 11.4, h: 2.4, deep: 0.25, fill: MAT.SANDSTONE, rim: 0.25, plain: true, sill: true }] : []) }], { bay: 60, edge: 0 });
    // At the back of it three doors, and over them a picture of coloured glass on gold.
    m.at(0, 0, back, 0, () => {
      m.of(MAT.SANDSTONE).wall(-r, r, FLOOR - 0.4, spring + 0.02, 0, doors(), { ao: 170 });
      const n = 18, R = r + 0.15, at = Array.from({ length: n + 1 }, (_, i) => [Math.cos(i / n * Math.PI) * R, spring + Math.sin(i / n * Math.PI) * R]);
      m.of(MAT.GLASS, DRESS.POLISHED).cutout(at, -0.1, 0, { back: false, sides: false, ao: 180 });
      m.of(MAT.SANDSTONE, DRESS.CARVED).block(0, 8.6, 0.35, ARCH, 0.7, 0.7, { no: 'klr', under: 140 });
      m.block(0, spring - 0.35, 0.2, ARCH, 0.5, 0.4, { no: 'klr', under: 140 });
      for (const k of [-1, 1]) m.put(carved.deed(k + 1, 3.0, 2.2, 240), k * 4.2, 10.4, 0.02);
    });
  } else {
    m.of(MAT.SANDSTONE);
    for (const s of [-1, 1]) m.block(s * (W + r) / 2, -1, z - D / 2, W - r, EAVE + 1, D, { no: 'bk' });
    m.block(0, FLOOR + HIGH - 3, z - D / 2, ARCH, EAVE - FLOOR - HIGH + 3, D, { no: 'k' });
    m.block(0, -1, front, ARCH, EAVE + 1, 0.1, { no: 'bklr' });
    m.run(attic, [[[0, ROOF], [0, high - 1.2]]]);
  }
  m.of(MAT.SANDSTONE).run(attic, cornice(high - 1.2, 1.2, 0.6, 2.6));
  // Two columns either side of it, on their own blocks, and the beam comes forward over them.
  for (const s of [-1, 1]) {
    const c = s * 13.0, q = rect(c - 4.0, c + 4.0, front - 0.6, z + 2.6);
    m.of(MAT.SANDSTONE).run(q, entablature(EAVE, ROOF - EAVE, 0.9, 2.8), seen);
    m.face(q.map(([a, b]) => [a, EAVE, b]), [0, -1, 0], 150);
    m.of(MAT.SANDSTONE, DRESS.ASHLAR, 1).block(c, -1.4, z + 1.25, 8.0, 8.6 + 1.4, 2.9, { no: 'btk' });
    m.of(MAT.SANDSTONE, DRESS.CARVED).block(c, 8.6, z + 1.3, 8.4, 0.5, 3.1, { no: 'k', under: 160 });
    for (const x of [-2.3, 2.3]) {
      m.of(MAT.SANDSTONE).column(c + x, 9.1, z + 1.35, { h: EAVE - 9.1, r: 0.80, order: 'corinthian', flutes: 20, rows: 1 });
      put(m.round(c + x, z + 1.35, 0.85, 8), 9.1, EAVE);
    }
    put(m.plan(rect(c - 4.2, c + 4.2, z - 0.2, z + 2.9)), -1, 9.1); put(m.plan(rect(c - 4.0, c + 4.0, z - 0.2, z + 2.6)), EAVE, ROOF);
    put(m.plan(rect(Math.min(s * W, s * r), Math.max(s * W, s * r), front - 0.2, z)), -1, EAVE);
    if (m.fine) for (const x of [-2.3, 2.3]) m.of(MAT.SANDSTONE, DRESS.CARVED).put(carved.saint(x > 0 ? 1 : 2, 260), c + x, ROOF + 0.1, z + 1.2, { s: 1.7 });
  }
  put(m.plan(rect(-W, W, front - 0.2, z)), FLOOR + HIGH, ROOF); put(m.plan(attic), ROOF - 1, high);
  haunches(m, put, { half: r, spring, z0: front - 0.2, z1: z });
  if (m.fine) {
    m.of(MAT.SANDSTONE, DRESS.CARVED).block(0, high, z - 1.6, 3.4, 1.3, 2.4, { no: 'b' });
    m.of(MAT.COPPER, DRESS.CARVED).put(carved.saint(0, 420), 0, high + 1.3, z - 1.6, { s: 2.5 });
  }
  const s = flight(m, { w: 2 * W + 5, y: FLOOR, z0: z + 3.4, back: D + 3.4 + DEEP, cheek: 2.4 });
  s.solid.forEach((r_, i) => put(r_, -1, s.tops[i]));
}

/** The drum with its eight windows ten metres high, the walk on top of it, and the dome. */
function dome(m, z, put) {
  const n = 16, R = 19.2, r = 18.8, ring16 = (k) => Array.from({ length: n }, (_, i) => [Math.sin((i + 0.5) / n * TAU) * k, z + Math.cos((i + 0.5) / n * TAU) * k]);
  const block = rect(-23.4, 23.4, z - 23.4, z + 23.4);
  m.of(MAT.SANDSTONE).run(block, [[[0, ROOF - 0.5], [0, FOOT - 0.8]], ...cornice(FOOT - 0.8, 0.8, 0.5, 6)]);
  m.face(block.map(([a, b]) => [a, FOOT - 0.02, b]), [0, 1, 0], 220);
  put(m.plan(block), ROOF - 1, FOOT);
  m.of(MAT.SANDSTONE);
  const c = cupola(m, 0, FOOT, z, {
    r, drum: { h: WALK - FOOT, n, r: R, cap: 3.2, order: 'corinthian', cr: 0.86, out: 2.5, base: 3.0, hole: (h, i) => (i % 2 ? [{ x: 0, y: FOOT + 5, w: 3.0, h: 9.4, top: 'round', n: 7, deep: 0.6, fill: 'niche', rim: 0.35, plain: true }] : sash(0, FOOT + 4.6, 4.0, 10.0, { top: 'round', n: 9, rim: 0.42, deep: 0.9 })) },
    rise: CROWN - WALK, ribs: 16, eye: 3.7, segments: 11,
    lantern: { r: 3.3, h: 8.2, n: 8, cap: 4.0 },
  });
  // The attic the skin rises from, behind the rail of the walk.
  m.of(MAT.SANDSTONE).run(ring16(R + 0.5), [[[0, WALK], [0, WALK + 1.9]], ...cornice(WALK + 1.9, 0.9, 0.5, 2.4)]);
  parapet(m, ring16(R + 2.9), WALK + 0.1, 1.25, { every: 4.4, thick: 0.4 });
  if (m.fine) {
    // Round windows in the skin of it, one over every second window of the drum.
    for (let i = 0; i < 8; i++) m.at(0, 0, z, i * 45, () => {
      const y = WALK + 9.2, d = 18.35, k = 14, pts = Array.from({ length: k + 1 }, (_, q) => [Math.cos(q / k * TAU) * 1.35, y + Math.sin(q / k * TAU) * 1.6, d, 0.34]);
      m.of(MAT.COPPER, DRESS.CARVED).bar(pts, 5, { round: true, side: [0, 0, 1] });
      m.of(MAT.GLASS, DRESS.CARVED).face(pts.slice(0, k).map(([a, b]) => [a, b, d + 0.06]), [0, 0, 1], 200);
    });
  }
  cross(m, 0, c.crown - 0.1, z, CROSS - c.crown + 0.1);
  for (const p of c.plans) put(p.ring, p.from, p.to);
}
