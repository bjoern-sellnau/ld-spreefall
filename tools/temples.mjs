// The houses with a temple in front of them: the Konzerthaus, the Neue Wache,
// the Staatsoper, the Altes Museum and the Alte Nationalgalerie. What they have
// in common is a porch of columns; everything else about them is their own.
// Measures and where they come from are in docs/PLAN.md, phase 163.

import { MAT, DRESS } from '../src/shared/constants.js';
import { extrudeBuilding } from './geometry.mjs';
import { Mason } from './masonry.mjs';
import {
  house, flush, cutAt, across, inset, walls, moulded, sidesOf, onSide, courts, along, sash, half, pilaster, onHalf, entablature, cornice,
  band, foot, parapet, lid, flight, deck, portico, pile, ridge,
} from './palace.mjs';
import * as carved from './statues.mjs';

const { rect } = Mason;
const evenly = (n, wide) => Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * wide);

/** A low roof with four slopes on a part of a house, and the flat top of it. */
function hip(m, put, plan, y, rise, slope = 0.62, mat = MAT.COPPER) {
  const by = Math.min(rise / slope, ...[0, 1].map((k) => { const v = plan.map((p) => p[k]); return (Math.max(...v) - Math.min(...v)) / 2 - 0.4; }));
  m.of(mat).run(plan, [[[0, y], [-by, y + rise]]]);
  lid(m, inset(plan, by), y + rise, mat);
  pile(m, put, (t) => inset(plan, by * t), y, rise, 1.4);
}

/** The house as the plain box it is from the air. */
function plainly(m, line, base, h, levels, seed, roofMat = MAT.COPPER, holes = []) {
  extrudeBuilding(m.mesh, { outer: m.plan(line), holes: holes.map((r) => m.plan(r)) }, {
    base, height: h, roofShape: 'flat', wallMat: MAT.SANDSTONE, roofMat, seed, levels, landmark: true, parapet: false,
  });
}

/** Into the collision with what a porch and its steps say. */
function stand(put, p, s) {
  for (const r of p.solid) put(r, -1, p.top);
  for (const o of p.over) put(o.ring, o.from, o.to);
  if (s) s.solid.forEach((r, i) => put(r, -1, s.tops[i]));
}

/**
 * Schinkel's theatre on the Gendarmenmarkt: a flight of steps to six columns, a
 * second gable over the hall behind the first, wings whose walls are more window
 * than wall, each with a gable of its own at the end, and on the very top Apollo
 * with his two griffins.
 */
export function konzerthaus(mesh, ring, base, def) {
  const { m, w, over, put, line: whole } = house(mesh, ring, base, def, [1, 0], 18, { short: false });
  const FLOOR = 5.2, EAVE = 16.4, ROOF = 19.0, HALL = 28.4, { line, z: front } = flush(whole, 30, 14.1);
  const middle = (s) => s.nz > 0.9 && Math.abs(s.x) < 1 && s.z > front - 1, hz = w.deep / 2, hx = w.wide / 2;
  if (m.fine) {
    m.of(MAT.SANDSTONE).run(line, entablature(EAVE, ROOF - EAVE, 0.7, 1.2));
    // Upright stones and nothing but glass between them, in two rows.
    const rows = (y, h) => (x, s, i, n, wide) => [-1, 1].map((k) => sash(x + k * wide * 0.25, y, wide * 0.5 - 0.62, h, { rim: 0, sill: false, deep: 0.45 }));
    walls(m, line, [
      { y0: -1.6, y1: FLOOR, mark: 1, hole: (x, s, i, n, wide) => [-1, 1].map((k) => sash(x + k * wide * 0.25, 1.9, 1.2, 1.9, { rim: 0, sill: false })), own: (s) => (middle(s) ? [] : null) },
      { y0: FLOOR, y1: 10.9, hole: rows(6.0, 4.0), own: (s) => (middle(s) ? evenly(5, 4.95).map((x) => sash(x, FLOOR + 0.05, 2.5, 4.9, { rim: 0.26, sill: false, deep: 0.7 })) : null) },
      { y0: 10.9, y1: EAVE + 0.05, hole: rows(11.7, 3.7), own: (s) => (middle(s) ? [] : null) },
    ], { bay: 5.0, edge: 1.0 });
    m.of(MAT.SANDSTONE).run(line, [...foot(1.1, 0.25), ...band(FLOOR - 0.2, 0.55, 0.3), ...band(10.6, 0.5, 0.16)], { only: (nx, nz, i) => !(nz > 0.9 && Math.abs(line[i][0] + line[(i + 1) % line.length][0]) < 2) });
    lid(m, inset(line, 0.25), ROOF + 0.02, MAT.METAL);
  } else plainly(m, line, base, ROOF, 3, 18, MAT.METAL);

  // The hall stands out of the middle of it, with a gable at either end. Its
  // windows are over the roofs of the wings, which run in to it.
  const back = -hz + 0.7, far = front - 1.6, hall = rect(-15.1, 15.1, back, far), long = far - back;
  if (m.fine) walls(m, hall, [{ y0: ROOF, y1: HALL - 2.2, hole: (x) => sash(x, ROOF + 3.7, 2.2, 2.5, { rim: 0.2 }) }], { bay: 4.4, edge: 1.4 });
  else m.of(MAT.SANDSTONE).run(hall, [[[0, ROOF], [0, HALL - 2.2]]]);
  m.of(MAT.SANDSTONE).run(hall, entablature(HALL - 2.2, 2.2, 0.6, 1));
  m.gable(0, HALL, far + 0.6, { w: 31.4, rise: 5.0, d: long + 1.2, lip: 0.7, thick: 0.6, both: true });
  put(m.plan(hall), ROOF - 1, HALL);
  ridge(m, put, { w: 31.4, y: HALL, rise: 5.0, z0: back, z1: far });
  // Each wing has a gable at its end, over the piece of it that stands out, and
  // its roof runs in to the hall.
  for (const s of [-1, 1]) m.at(s * (hx - 0.1), 0, -6.2, s * 90, () => {
    m.of(MAT.SANDSTONE).gable(0, ROOF, 0.55, { w: 19.2, rise: 3.3, d: hx - 14.6, lip: 0.7, thick: 0.5, roof: MAT.COPPER });
    if (m.fine) m.of(MAT.SANDSTONE, DRESS.CARVED).put(carved.company(13, 2.0, false, 500), 0, ROOF + 0.12, -0.12);
    ridge(m, put, { w: 19.2, y: ROOF, rise: 3.3, z0: -hx + 14.6, z1: 0 });
  });
  if (m.fine) {
    m.at(0, HALL, far + 0.6, 0, () => m.of(MAT.SANDSTONE, DRESS.CARVED).put(carved.company(24, 3.8, false, 620), 0, 0.15, -0.65));
    // Apollo and what draws him.
    const y = HALL + 5.2, z = far - 2.5;
    m.of(MAT.COPPER, DRESS.CARVED).block(0, y - 0.8, z, 4.6, 1.0, 5.4, { no: 'b' });
    for (const s of [-1, 1]) m.put(carved.griffin(s * 0.3, s, 700), s * 1.05, y + 0.2, z + 0.9, { s: 1.15 });
    m.put(carved.apollo(800), 0, y + 0.75, z - 1.7, { s: 1.5 });
    m.bar([[0, y + 0.3, z - 1.7, 0.95], [0, y + 1.15, z - 1.7, 1.05]], 9);
  }
  m.of(MAT.SANDSTONE).at(0, 0, front, 0, () => {
    const p = portico(m, {
      at: evenly(6, 4.95), z: 5.3, y: FLOOR, h: EAVE - FLOOR, r: 0.63, order: 'ionic', flutes: 20, beam: ROOF - EAVE, out: 0.7, rise: 4.4, over: 1.6,
      field: (q) => q.put(carved.company(21, 3.3, false, 620), 0, 0.1, 0),
    });
    stand(put, p, flight(m, { w: 21.6, y: FLOOR, z0: 6.5, back: 6.5, cheek: 3.0 }));
  });
  return { solid: [m.plan(line)], top: base + ROOF, over };
}

/** Schinkel's guard house: a block with four thick corners and a Doric porch, on it ten small goddesses. */
export function neueWache(mesh, ring, base, def) {
  const { m, w, over, put, line: whole } = house(mesh, ring, base, def, [0, 1], 22);
  const FLOOR = 0.9, EAVE = 8.3, ROOF = 10.6, TOP = 11.6, { line: full, z: edge } = flush(whole, 20, 8.3);
  // Between the two thick corners in front the wall stands back by as much as they are thick.
  const front = edge - 3.6, line = full.flatMap((p) => (Math.abs(p[1] - edge) < 0.01 && Math.abs(Math.abs(p[0]) - 8.3) < 0.01 ? (p[0] > 0 ? [p, [p[0], front]] : [[p[0], front], p]) : [p]));
  const middle = (s) => s.nz > 0.9 && Math.abs(s.x) < 1 && s.z > front - 1 && s.l > 16, own = (nx, nz, i) => middle({ nx, nz, x: (line[i][0] + line[(i + 1) % line.length][0]) / 2, z: line[i][1], l: Math.abs(line[i][0] - line[(i + 1) % line.length][0]) });
  if (m.fine) {
    m.of(MAT.SANDSTONE).run(line, [[[0, EAVE], [0, ROOF - 0.7]], ...cornice(ROOF - 0.7, 0.7, 0.45, 0.6), [[-0.05, ROOF], [-0.05, TOP]], [[-0.05, TOP], [-0.7, TOP + 0.01]]], { only: (...a) => !own(...a) });
    m.at(0, 0, front, 0, () => m.wall(-8.3, 8.3, EAVE, TOP, 0, []).face([[-8.3, TOP, -0.45], [8.3, TOP, -0.45], [8.3, TOP, 0], [-8.3, TOP, 0]], [0, 1, 0], 220));
    walls(m, line, [{
      y0: -1.4, y1: EAVE + 0.05, hole: (x) => sash(x, 2.6, 1.7, 4.0, { rim: 0.2, deep: 0.5 }),
      own: (s) => (middle(s) ? evenly(5, 3.0).map((x) => sash(x, FLOOR + 0.02, 1.9, 5.4, { rim: 0.22, sill: false, deep: 0.8 })) : null),
    }], { bay: 4.6, edge: 2.2 });
    m.of(MAT.SANDSTONE).run(line, foot(0.8, 0.2), { only: (...a) => !own(...a) });
    lid(m, inset(line, 0.4), TOP - 0.04);
  } else plainly(m, line, base, TOP, 1, 22);
  // At the back it has the gable again, over a wall.
  m.at(0, 0, -w.deep / 2, 180, () => {
    m.of(MAT.SANDSTONE).gable(0, ROOF, 0.45, { w: 17.2, rise: 2.5, d: 5.4, lip: 0.5, thick: 0.5, shut: true });
    ridge(m, put, { w: 17.2, y: ROOF, rise: 2.5, z0: -4.95, z1: 0 });
  });
  m.at(0, 0, front, 0, () => {
    const p = portico(m, {
      at: evenly(6, 3.05), z: 6.35, y: FLOOR, h: EAVE - FLOOR, r: 0.56, order: 'greek', flutes: 20, beam: ROOF - EAVE, out: 0.45, rise: 2.5,
      field: (q) => q.put(carved.company(13, 2.0, false, 700), 0, 0.08, 0),
      frieze: (q, y, h, z) => {
        if (!q.fine) return;
        q.of(MAT.SANDSTONE, DRESS.CARVED);
        for (const x of evenly(10, 1.62)) q.put(carved.saint(Math.round(x * 3) & 3, 130), x, y - 0.12, z + 0.02, { s: 0.46 });
      },
    });
    stand(put, p, flight(m, { w: 16.55, y: FLOOR, z0: 7.25, back: 7.25 }));
  });
  return { solid: [m.plan(line)], top: base + TOP, over };
}

/** The opera on Unter den Linden: a porch on a ground floor, people in stone between the windows, and the tower over the stage. */
export function staatsoper(mesh, ring, base, def) {
  const { m, w, over, put, line: whole } = house(mesh, ring, base, def, [0, -1], 26);
  const FLOOR = 4.4, EAVE = 14.2, ROOF = 16.8, { line, z: front } = flush(whole, 22, 9.2), hz = w.deep / 2;
  const middle = (s) => s.nz > 0.9 && Math.abs(s.x) < 1 && s.z > front - 1;
  if (m.fine) {
    m.of(MAT.SANDSTONE).run(line, entablature(EAVE, ROOF - EAVE, 0.75, 1.2));
    const cut = walls(m, line, [
      { y0: -1.6, y1: FLOOR, mark: 1, hole: (x) => sash(x, 1.0, 1.7, 2.5, { top: 'low', n: 3, rim: 0.2, sill: false }), own: (s) => (middle(s) ? evenly(5, 3.3).map((x) => sash(x, 0.1, 1.9, 3.3, { rim: 0.2, sill: false, deep: 0.6 })) : null) },
      { y0: FLOOR, y1: EAVE + 0.05, hole: (x, s, i, n) => ((i % 3 === 1 && n > 3) ? [{ x, y: 5.9, w: 1.7, h: 4.4, top: 'round', n: 6, deep: 0.8, fill: 'niche', rim: 0.22, plain: true }] : [sash(x, 5.7, 1.9, 4.2, { rim: 0.24 }), sash(x, 11.2, 1.7, 1.5, { rim: 0.18 })]), own: (s) => (middle(s) ? [...evenly(5, 3.3).map((x) => sash(x, FLOOR + 0.32, 1.8, 4.8, { top: 'round', n: 7, rim: 0.3, sill: false, deep: 0.7 }))] : null) },
    ], { bay: 4.3, edge: 1.3 });
    moulded(m.of(MAT.SANDSTONE), line, [foot(0.9, 0.22), band(FLOOR - 0.15, 0.5, 0.26)], cut);
    along(m, line, { bay: 4.3, edge: 1.3, skip: middle, least: 3 }, (b) => {
      b.at.forEach((x, i) => { if (i % 3 === 1) m.of(MAT.SANDSTONE, DRESS.CARVED).put(carved.saint(i & 3, 240), x, 6.0, -0.30, { s: 1.5 }); });
    });
    parapet(m, line, ROOF, 1.1, { every: 4.3, thick: 0.4 });
    lid(m, line, ROOF + 0.1, MAT.COPPER);
  } else plainly(m, line, base, ROOF, 3, 26);
  // Over the stage, in the middle, it is a good deal higher. Before it, over the
  // hall and the seats, and behind it the roofs are low ones of copper.
  const stage = rect(-15.6, 16.6, -22.9, 1.6), top = 27.5;
  hip(m, put, rect(-15, 15.6, 1.6, front - 1.2), ROOF + 0.1, 3.4);
  hip(m, put, rect(-14.4, 15.6, -hz + 1.8, -22.9), ROOF + 0.1, 3.0);
  m.of(MAT.SANDSTONE).run(stage, [[[0, ROOF - 0.5], [0, top - 1.0]], ...cornice(top - 1.0, 1.0, 0.5, 1.4)]);
  if (m.fine) along(m, stage, { bay: 4.0, edge: 0.8 }, (b) => { for (const x of b.between) pilaster(m, x, ROOF + 1.2, 0, { h: top - ROOF - 2.2, w: 0.8, d: 0.16 }); });
  m.of(MAT.COPPER).run(inset(stage, 0.4), [[[0, top], [-3.2, top + 2.6]]]);
  lid(m, inset(stage, 3.58), top + 2.58, MAT.COPPER);
  put(m.plan(stage), ROOF - 1, top); put(m.plan(inset(stage, 2.0)), top, top + 2.6);
  m.at(0, 0, front, 0, () => {
    // The columns stand on a ground floor of their own, and one goes in under them.
    const D = 4.3, xs = evenly(6, 3.3), box = rect(-9.2, 9.2, 0.1, D);
    if (m.fine) walls(m, box, [{ y0: -1.6, y1: FLOOR, mark: 1, hide: (s) => s.nz < -0.5, own: (s) => (s.nz > 0.5 ? evenly(5, 3.3).map((x) => ({ x, y: -0.4, w: 2.1, h: 4.0, top: 'round', n: 7, deep: 0.9, fill: null })) : [{ x: 0, y: -0.4, w: 2.2, h: 4.0, top: 'round', n: 7, deep: 0.9, fill: null }]) }], { bay: 40, edge: 0 });
    else m.of(MAT.SANDSTONE).run(box, [[[0, -1], [0, FLOOR]]], { only: (nx, nz) => nz > -0.5 });
    if (m.fine) {
      // The same walls from inside.
      const through = (x) => ({ x, y: -0.4, w: 2.1, h: 4.0, top: 'round', n: 7, deep: 0.01, fill: null });
      m.at(0, 0, D - 0.9, 180, () => m.of(MAT.SANDSTONE).wall(-9.2, 9.2, -1.6, FLOOR, 0, evenly(5, 3.3).map(through), { ao: 170 }));
      for (const s of [-1, 1]) m.at(s * 8.3, 0, (D - 0.9) / 2, -s * 90, () => m.of(MAT.SANDSTONE).wall(-(D - 0.9) / 2, (D - 0.9) / 2, -1.6, FLOOR, 0, [{ ...through(s * 0.45), w: 2.2 }], { ao: 170 }));
    }
    m.of(MAT.SANDSTONE).run(box, band(FLOOR - 0.15, 0.5, 0.26), { only: (nx, nz) => nz > -0.5 });
    m.face([[-9.2, FLOOR + 0.3, 0], [9.2, FLOOR + 0.3, 0], [9.2, FLOOR + 0.3, D], [-9.2, FLOOR + 0.3, D]], [0, 1, 0], 235);
    m.face(rect(-9.2, 9.2, 0.1, D).map(([a, b]) => [a, FLOOR - 0.35, b]), [0, -1, 0], 140);
    const p = portico(m, {
      at: xs, z: D - 0.9, y: FLOOR + 0.3, h: EAVE - FLOOR - 0.3, r: 0.52, order: 'corinthian', flutes: 0, beam: ROOF - EAVE, out: 0.75, rise: 3.3,
      field: (q) => q.put(carved.company(14.5, 2.6, false, 700), 0, 0.1, 0),
      frieze: (q, y, h, z) => { if (q.fine) q.of(MAT.GOLD, DRESS.CARVED).words('FRIDERICUS REX APOLLINI ET MUSIS', 0, y + 0.02, z, 0.52, 15.2, { thick: 0.08, deep: 0.05 }); },
    });
    for (const x of evenly(6, 3.3)) put(m.plan(rect(x - 0.6, x + 0.6, D - 1.0, D)), -1, FLOOR + 0.3);
    put(m.plan(box), FLOOR - 0.6, FLOOR + 0.3);
    for (let z = 0.6; z < D - 0.2; z += 0.5) put(m.plan([[-9.2, z], [9.2, z]]), FLOOR - 0.6, FLOOR + 0.3);
    for (const r of p.solid) put(r, FLOOR, EAVE);
    for (const o of p.over) put(o.ring, o.from, o.to);
    if (m.fine) for (const x of [-8.4, 0, 8.4]) m.of(MAT.SANDSTONE, DRESS.CARVED).put(carved.saint(x > 0 ? 1 : 2, 260), x, ROOF + (x ? 0.55 : 3.9), D - 0.8, { s: 1.5 });
  });
  return { solid: [m.plan(line)], top: base + ROOF + 1.1, over };
}

/**
 * The museum on the Lustgarten: eighteen Ionic columns in one row between two
 * corners, 83.7 m of them, 19.4 m from the ground to the top of the cornice, and an
 * eagle over every one. The dome inside does not show: there is a block round it.
 */
export function altesMuseum(mesh, ring, base, def) {
  const { m, w, over, put, line: whole, yards } = house(mesh, ring, base, def, [0, 1], 30, { short: false });
  const FLOOR = 3.6, EAVE = 16.4, ROOF = 19.4, D = 6.4, hx = w.wide / 2;
  const front = Math.max(...whole.map((p) => p[1])), N = 18, wide = (2 * hx - 4.2) / N;
  // The hall behind the columns is cut out of the front of the plan, whose sides
  // are not quite at right angles to it.
  const line = whole.map(([a, b]) => [a, b > front - 0.3 ? front : b]), hall = cutAt(line, front - D);
  const [[a0, a1], [b0, b1]] = [0.01, D + 0.01].map((q) => across(line, front - q)), porch = [[b0, front - D], [b1, front - D], [a1, front], [a0, front]];
  const middle = (s) => s.nz > 0.9 && s.z > front - D - 1 && s.l > hx;
  m.of(MAT.SANDSTONE).run(line, entablature(EAVE, ROOF - EAVE, 0.8, 1.4));
  m.face(porch.map(([a, b]) => [a, EAVE, b]), [0, -1, 0], 150);
  if (m.fine) {
    walls(m, hall, [
      { y0: -1.6, y1: FLOOR, mark: 1, hole: (x) => sash(x, 1.1, 1.6, 1.6, { rim: 0 }), own: (s) => (middle(s) ? [] : null) },
      { y0: FLOOR, y1: EAVE + 0.05, hole: (x) => [sash(x, 4.9, 2.0, 3.9, { rim: 0.2 }), sash(x, 11.2, 2.0, 3.2, { rim: 0.2 })], own: (s) => (middle(s) ? [...evenly(3, 4 * wide).map((x) => sash(x, FLOOR + 0.05, 3.0, 6.4, { rim: 0.4, sill: false, deep: 1.0, fill: x ? MAT.GLASS : MAT.COPPER })), ...[-1, 1].flatMap((k) => [5.75, 7.75].map((q) => ({ x: k * q * wide, y: FLOOR + 1.6, w: 1.75 * wide, h: 8.4, deep: 0.12, fill: MAT.SANDSTONE, rim: 0.3, plain: true, sill: true })))] : null) },
    ], { bay: 5.4, edge: 1.4 });
    m.of(MAT.SANDSTONE).run(hall, [...foot(0.9, 0.25), ...band(FLOOR - 0.35, 0.5, 0.28), ...band(9.9, 0.4, 0.14)], { only: (nx, nz, i) => !(nz > 0.9 && hall[i][1] > front - D - 1) });
    courts(m, yards, ROOF, [[4.9, 3.6], [11.2, 3.0]]);
    lid(m, inset(line, 0.25), ROOF + 0.02, MAT.METAL, yards.map((h) => inset(h, 0.4)));
  } else {
    plainly(m, hall, base, ROOF, 3, 30, MAT.METAL, yards);
    m.of(MAT.METAL).face(porch.map(([a, b]) => [a, ROOF, b]), [0, 1, 0]);
  }
  for (const h of yards) put(m.plan(h), -1, ROOF);
  // The two ends of the front are wall.
  for (const s of [-1, 1]) {
    const e = s > 0 ? [[hx - 2, front - D], porch[1], porch[2], [hx - 2, front]] : [porch[0], [2 - hx, front - D], [2 - hx, front], porch[3]];
    m.of(MAT.SANDSTONE).run(e, [[[0, -1.6], [0, EAVE + 0.02]]]);
    put(m.plan(e), -1, ROOF);
  }
  for (const x of evenly(N, wide)) {
    m.of(MAT.SANDSTONE).column(x, FLOOR, front - 1.15, { h: EAVE - FLOOR, r: 0.70, order: 'ionic', flutes: m.fine ? 16 : 0, rows: 1, sides: 12, lean: true });
    put(m.round(x, front - 1.15, 0.85, 8), -1, EAVE);
    if (m.fine) m.of(MAT.SANDSTONE, DRESS.CARVED).put(carved.eagle(110), x, ROOF + 0.12, front + 0.3, { s: 1.7 });
  }
  put(m.plan(porch), EAVE, ROOF);
  // Its floor, on a wall as high as the ground floor, and the steps in the middle of it.
  const gap = 4.6 * wide;
  for (const s of [-1, 1]) m.of(MAT.SANDSTONE, DRESS.ASHLAR, 1).face([[s * gap, -1.6, front], [s * hx, -1.6, front], [s * hx, FLOOR, front], [s * gap, FLOOR, front]], [0, 0, 1], 235);
  m.of(MAT.SANDSTONE).run(porch, band(FLOOR - 0.35, 0.36, 0.22), { only: (nx, nz) => nz > 0.5 });
  m.face(porch.map(([a, b]) => [a, FLOOR, b]), [0, 1, 0], 225);
  const s = flight(m, { w: 2 * gap - 7, y: FLOOR, z0: front + 0.2, back: D, cheek: 3.5 });
  s.solid.forEach((r, i) => put(r, -1, s.tops[i]));
  for (let z = front; z > front - D + 0.3; z -= 0.5) put(m.plan([[-hx + 2, z], [hx - 2, z]]), -1, FLOOR);
  if (m.fine) for (const k of [-1, 1]) {
    // Somebody on a horse at either side of the steps, and what they fight.
    m.of(MAT.COPPER, DRESS.CARVED).put(carved.horse(k * 0.4, k, 900), k * (gap - 1.75), FLOOR + 0.30, front + 4.0, { s: 1.35 });
    m.put(carved.saint(k > 0 ? 0 : 3, 300), k * (gap - 1.75), FLOOR + 1.75, front + 3.7, { s: 1.45 });
  }
  // The block round the dome, and the tamers of horses at its corners.
  const cz = front - D - (w.deep - D) * 0.42, block = rect(-13.4, 13.8, cz - 14.6, cz + 14.6), TOP = ROOF + 7.2;
  m.of(MAT.SANDSTONE).run(block, [[[0, ROOF - 0.2], [0, TOP - 1.0]], ...cornice(TOP - 1.0, 1.0, 0.5, 1.4)]);
  lid(m, inset(block, 0.25), TOP + 0.02, MAT.COPPER);
  put(m.plan(block), ROOF - 1, TOP);
  if (m.fine) for (const a of [-1, 1]) for (const b of [-1, 1]) {
    m.of(MAT.COPPER, DRESS.CARVED).put(carved.horse(a * 0.3, a * b, 600), 0.2 + a * 11.6, TOP + 0.2, cz + b * 13.0, { s: 1.2, turn: a * 90 });
    m.put(carved.saint(1 + (a + 1) / 2, 160), 0.2 + a * 10.6, TOP + 0.1, cz + b * 13.6, { s: 1.3, turn: a * 60 });
  }
  return { solid: [m.plan(hall)], top: base + ROOF, over };
}

/**
 * The temple on the Museumsinsel: a foot of rough stones ten metres high with the
 * stairs folded in front of it, and a king on his horse where they meet; on that
 * a row of columns before the hall, half ones all along it, and a round end.
 */
export function nationalgalerie(mesh, ring, base, def) {
  const { m, w, over, put, line: whole } = house(mesh, ring, base, def, [0.6, 0.8], 34, { short: true });
  const FLOOR = 10, EAVE = 21.6, ROOF = 24.4, D = 6.0, N = 8, RISE = 4.6;
  // The stairs in front are wider than the house, and only a landing joins them to it.
  const { line, z: front } = flush(cutAt(whole, w.deep / 2 - 15), 28), plain = cutAt(inset(line, 0.9), front - D);
  const [x0, x1] = across(plain, front - D - 1), cx = (x0 + x1) / 2, hx = (x1 - x0) / 2;
  const wide = (2 * hx - 1.4) / (N - 1), middle = (s) => s.nz > 0.9 && s.z > front - D - 1, bay = { bay: wide, edge: 0.7 };
  // Behind the hall it goes on, narrower and round.
  let end = front - D;
  while (end > -w.deep / 2 && (across(plain, end - 0.1, cx) || [0, 0]).reduce((a, b) => b - a) > 1.8 * hx) end -= 0.2;
  // Round in short sides: a window in each, and half a column where two of them meet.
  const tail = (s) => s.z < end - 1 && s.l > 3;
  if (m.fine) {
    m.of(MAT.SANDSTONE).run(plain, onHalf(entablature(EAVE, ROOF - EAVE, 0.8, 1.0), EAVE, 0.5));
    walls(m, plain, [
      { y0: FLOOR, y1: EAVE + 0.05, own: (s) => (middle(s) ? [sash(0, FLOOR + 0.05, 3.0, 6.6, { rim: 0.4, sill: false, deep: 0.9, fill: 'door' }), ...[-2, 2].map((k) => ({ x: k * wide, y: FLOOR + 1.4, w: 1.9, h: 5.0, top: 'round', n: 7, deep: 0.8, fill: 'niche', rim: 0.24, plain: true }))] : tail(s) ? [sash(0, 16.6, 1.7, 2.9, { rim: 0.2 })] : null), hole: (x) => sash(x, 16.6, 2.1, 2.9, { rim: 0.2 }) },
    ], bay);
    along(m, plain, { ...bay, skip: (s) => middle(s) || tail(s) }, (b) => { for (const x of b.between) half(m, x, FLOOR + 0.5, 0.05, { h: EAVE - FLOOR - 0.5, r: 0.52 }); });
    sidesOf(plain).forEach((s, i, all) => {
      const t = all[(i + 1) % all.length], [x, z] = onSide(s, -s.l / 2), turn = Math.atan2(s.nx + t.nx, s.nz + t.nz) * 180 / Math.PI;
      if (tail(s) && tail(t)) m.at(x, 0, z, turn, () => half(m, 0, FLOOR + 0.5, -0.1, { h: EAVE - FLOOR - 0.5, r: 0.52 }));
    });
    // No windows where the stairs lie against it.
    const low = (x) => [sash(x, 1.6, 1.7, 2.3, { top: 'low', n: 3, rim: 0, sill: false }), sash(x, 5.6, 1.7, 2.6, { top: 'round', n: 6, rim: 0, sill: false })];
    walls(m, line, [{ y0: -1.6, y1: FLOOR - 0.7, mark: 1, own: (s) => (tail(s) ? low(0) : null), hole: (x, s) => (s.nz > 0.9 && Math.abs(onSide(s, x)[0]) < 7 ? [] : low(x)) }], { bay: wide, edge: 1.6 });
    m.of(MAT.SANDSTONE).run(line, [...foot(1.2, 0.3), ...cornice(FLOOR - 0.7, 0.7, 0.4, 2.2)]);
    lid(m, inset(line, 0.25), FLOOR + 0.02);
  } else {
    plainly(m, line, base, FLOOR, 0, 34);
    m.of(MAT.SANDSTONE).run(plain, [[[0, FLOOR], [0, ROOF]], [[0, ROOF - 0.07, 160], [0.74, ROOF - 0.07, 160]]]);
  }
  put(m.plan(plain), FLOOR - 1, ROOF);
  // What one stands on behind the columns.
  deck(m, put, x0, x1, front - D, front, FLOOR);
  m.at(cx, 0, front - D, 0, () => {
    const p = portico(m, {
      at: evenly(N, wide), z: D - 1.3, y: FLOOR + 0.1, h: EAVE - FLOOR - 0.1, r: 0.60, order: 'corinthian', flutes: 16, beam: ROOF - EAVE, out: 0.8, rise: RISE, back: 0.7, over: 0.2,
      field: (q) => q.put(carved.company(wide * 6.2, 3.6, false, 900), 0, 0.12, 0),
      frieze: (q, y, h, z) => { if (q.fine) q.of(MAT.GOLD, DRESS.CARVED).words('DER DEUTSCHEN KUNST', 0, y - 0.02, z, 0.62, 14, { thick: 0.09, deep: 0.05 }); },
    });
    for (const r of p.solid) put(r, FLOOR - 1, EAVE);
    for (const o of p.over) put(o.ring, o.from, o.to);
  });
  // One roof from gable to gable, and half a cone over the round end.
  m.of(MAT.SANDSTONE).gable(cx, ROOF, front - D + 0.02, { w: 2 * hx + 1.7, rise: RISE, d: front - D - end + 0.8, lip: 0.8, thick: 0.66, both: true });
  ridge(m, put, { x: cx, w: 2 * hx + 1.7, y: ROOF, rise: RISE, z0: end, z1: front - D });
  const round = inset(plain, -0.72), edge = across(round, end - 0.4, cx) || [cx - 1, cx + 1], ring_ = [[edge[0], end - 0.4], ...cutAt(round, end - 0.4).filter((p) => p[1] < end - 0.45 && p[0] > edge[0] - 0.1 && p[0] < edge[1] + 0.1), [edge[1], end - 0.4]].sort((a, b) => Math.atan2(end - a[1], a[0] - cx) - Math.atan2(end - b[1], b[0] - cx));
  m.of(MAT.COPPER, DRESS.CARVED);
  ring_.forEach((p, i) => { const q = ring_[i + 1]; if (q) m.face([[p[0], ROOF - 0.06, p[1]], [q[0], ROOF - 0.06, q[1]], [cx, ROOF + RISE * 0.72, end - 0.3]], [(p[0] + q[0]) / 2 - cx, 8, (p[1] + q[1]) / 2 - end]); });
  pile(m, put, (t) => ring_.map(([a, b]) => [cx + (a - cx) * (1 - t), end - 0.3 + (b - end + 0.3) * (1 - t)]), ROOF, RISE * 0.72);
  stairs(m, front, FLOOR, put);
  return { solid: [m.plan(line)], top: base + FLOOR, over };
}

/**
 * The stairs before it. One goes up along the front to a landing at either end,
 * turns, comes back to the one in the middle where the king is, and goes on up to
 * the columns from there. Between the lower flights is the door.
 */
function stairs(m, front, FLOOR, put) {
  const HIGH = 6.0, LOW = 3.0, W = 5.9, far = front + 12.2, end = front + 18.3, turn = 15.4, side = 20.2;
  const stone = (d = DRESS.ASHLAR) => m.of(MAT.SANDSTONE, d), rail = (x, z, w, d, y) => { stone().block(x, y - 0.05, z, w, 1.0, d, { no: 'b' }); stone(DRESS.CARVED).block(x, y + 0.95, z, w + 0.14, 0.14, d + 0.14, { under: 170 }); put(m.plan(rect(x - w / 2, x + w / 2, z - d / 2, z + d / 2)), y - 1, y + 1.1); };
  const up = (f, s) => f.solid.forEach((r, i) => put(r, -1, f.tops[i]));
  // The one in the middle, with the door under it.
  stone(); m.of(MAT.SANDSTONE, DRESS.ASHLAR, 1);
  if (m.fine) m.at(0, 0, far, 0, () => m.wall(-W, W, -1.6, HIGH, 0, [sash(0, 0.05, 3.0, 4.4, { top: 'round', n: 9, rim: 0.4, sill: false, deep: 1.2, fill: 'door' })]));
  m.block(0, -1.6, (front + far) / 2, 2 * W, HIGH + 1.6, far - front, { no: m.fine ? 'bf' : 'b' });
  deck(m, put, -W, W, front, far, HIGH);
  up(flight(m, { w: 6.0, y: FLOOR, from: HIGH, z0: front - 0.3, back: 0.6, tread: 0.30, rise: 0.167, cheek: 0.8 }));
  rail(0, far - 0.25, 2 * W, 0.5, HIGH);
  for (const s of [-1, 1]) {
    // Up from the ground, away from the middle.
    m.at(s * turn, 0, (far + end) / 2, -s * 90, () => up(flight(m, { w: 4.7, y: LOW, z0: 0, back: 0.3, tread: 0.35, rise: 0.167, cheek: 0.7 })));
    m.of(MAT.SANDSTONE, DRESS.ASHLAR, 1).block(s * (turn + side) / 2, -1.6, (front + 6 + end) / 2, side - turn, LOW + 1.6, end - front - 6, { no: 'b' });
    deck(m, put, Math.min(s * turn, s * side), Math.max(s * turn, s * side), front + 6, end, LOW);
    rail(s * (side - 0.25), (front + 6 + end) / 2, 0.5, end - front - 6, LOW);
    rail(s * (turn + side) / 2, end - 0.25, side - turn, 0.5, LOW);
    rail(s * (turn + side) / 2, front + 6.25, side - turn, 0.5, LOW);
    // And back, up to the one in the middle.
    m.at(s * 9.3, 0, front + 9.1, s * 90, () => up(flight(m, { w: 4.7, y: HIGH, from: LOW, z0: 0, back: 9.3 - W + 0.3, tread: 0.34, rise: 0.167, cheek: 0.7 })));
    if (m.fine) m.of(MAT.SANDSTONE, DRESS.CARVED).put(carved.saint(s > 0 ? 1 : 2, 240), s * (W - 1.2), HIGH + 1.1, far - 0.3, { s: 1.3 });
  }
  if (!m.fine) return;
  const z = far - 2.6;
  m.of(MAT.SANDSTONE, DRESS.POLISHED).block(0, HIGH, z, 2.2, 3.4, 3.6, { no: 'b' });
  m.block(0, HIGH + 3.4, z, 2.6, 0.35, 4.0, { under: 160 });
  put(m.plan(rect(-1.1, 1.1, z - 1.8, z + 1.8)), HIGH, HIGH + 6.5);
  m.of(MAT.COPPER, DRESS.CARVED).put(carved.horse(0.2, 1, 900), 0, HIGH + 3.8, z + 0.1, { s: 1.3 });
  m.put(carved.saint(3, 320), 0, HIGH + 5.2, z - 0.25, { s: 1.5 });
}

const HOUSES = { konzerthaus, neue_wache: neueWache, staatsoper, altes_museum: altesMuseum, nationalgalerie };

/** Which of them it is, the map says. */
export function temple(mesh, ring, base, def) {
  return (HOUSES[def.key] || konzerthaus)(mesh, ring, base, def);
}
