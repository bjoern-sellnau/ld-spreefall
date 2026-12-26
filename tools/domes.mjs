// The domed houses of the middle of the city that are not the Dom: the two towers
// on the Gendarmenmarkt, the Hedwigskirche, the Bode-Museum and the palace that
// is the Humboldt Forum. Measures and where they come from are in docs/PLAN.md,
// phase 163.

import { MAT, DRESS } from '../src/shared/constants.js';
import { extrudeBuilding } from './geometry.mjs';
import { Mason } from './masonry.mjs';
import {
  tidy, flush, across, inset, walls, moulded, along, sidesOf, sash, half, pilaster, entablature, cornice,
  band, foot, parapet, lid, flight, portico, cupola, cross, house, haunches,
} from './palace.mjs';
import * as carved from './statues.mjs';

const { rect } = Mason;
const TAU = Math.PI * 2;
const evenly = (n, wide) => Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * wide);
const front_ = (s) => s.nz > 0.9;
/** A ring of n corners so far from the middle, the way round that everything here wants. */
const wheel = (n, r) => Array.from({ length: n }, (_, i) => [-Math.sin((i + 0.5) / n * TAU) * r, Math.cos((i + 0.5) / n * TAU) * r]);

/**
 * One of the two towers on the Gendarmenmarkt, which are nothing but towers: the
 * churches stand behind them. A square house with a porch of six columns on three
 * of its sides, a drum with twelve, a dome, and somebody of gold on top. 60.58 m
 * to the top of her, 39.34 m to the rail under the dome, that 9.80 m high and she
 * 5.60 m. The columns stand on blocks 4.66 m apart, and between those are the steps.
 */
export function gendarmentower(mesh, ring, base, def) {
  const french = def.key !== 'deutscher_dom';
  const { m, line: whole, over, put, fine } = house(mesh, ring, base, def, [1, 0], french ? 38 : 40);
  const FLOOR = 1.8, EAVE = 13.4, ROOF = 16.0, C = 12.5, OUT = 5.2, B = 9.8, HIGH = 22.6, RAIL = 39.34, GAP = 4.66, n = 12;
  const zs = whole.map((p) => p[1]), low = Math.min(...zs), cz = Math.max(...zs) - C - OUT;
  // The French one reaches back to its church on either side of a yard.
  const arms = low < cz - C - 3 ? [[-C, low], [-6.5, low], [-6.5, cz - C + 1], [6.5, cz - C + 1], [6.5, low], [C, low]] : [[-C, cz - C], [C, cz - C]];
  const body = [...arms, [C, cz + C], [-C, cz + C]], porch = (s) => s.nz > 0.9 || (Math.abs(s.nx) > 0.9 && s.l > 20);
  // How far from the middle of a side the middle of its porch is.
  const off = (s) => (s.z - cz) * Math.round(s.nx);
  m.of(MAT.SANDSTONE).run(body, entablature(EAVE, ROOF - EAVE, 0.7, 3), { only: (nx, nz) => nz < 0.5 });
  if (fine) {
    walls(m, body, [{
      y0: -1.6, y1: EAVE + 0.05, hole: (x) => sash(x, 3.4, 1.8, 6.2, { top: 'round', n: 6 }),
      own: (s) => (porch(s) ? [
        sash(off(s), FLOOR + 0.02, 2.6, 5.6, { top: 'round', n: 7, rim: 0.3, sill: false, deep: 0.7, fill: 'door' }),
        ...[-1, 1].map((k) => ({ x: off(s) + k * GAP, y: 3.4, w: 1.7, h: 4.2, top: 'round', n: 6, deep: 0.8, fill: 'niche', rim: 0.22, plain: true })),
        ...[-2, 2].map((k) => sash(off(s) + k * GAP, 3.2, 1.9, 4.4, { fill: MAT.SANDSTONE, deep: 0.14 })),
      ] : null),
    }], { bay: 5.4, edge: 1.4 });
    m.of(MAT.SANDSTONE).run(body, foot(1.2, 0.25), { only: (nx, nz) => nz < 0.5 });
  } else m.run(body, [[[0, -1], [0, EAVE]]]);
  lid(m, inset(body, 0.25), ROOF + 0.02, MAT.COPPER);
  for (const deg of [0, 90, 270]) m.at(0, 0, cz, deg, () => m.at(0, 0, C, 0, () => {
    const z = OUT - 0.88, at = evenly(6, GAP);
    const p = portico(m.of(MAT.SANDSTONE), {
      at, z, y: FLOOR, h: EAVE - FLOOR, r: 0.65, order: 'corinthian', flutes: 0, lean: true, beam: ROOF - EAVE, out: 0.7, rise: 4.4, over: C - B - 0.05,
      field: (q) => q.put(carved.company(18, 3.4, false, 700), 0, 0.1, 0),
    });
    // What they stand on, and at either end the wall the steps run against.
    m.of(MAT.SANDSTONE, DRESS.CARVED);
    for (const x of at.slice(1, 5)) { m.block(x, -1.2, z, 1.76, FLOOR + 1.2, 1.76, { no: 'b' }); put(m.plan(rect(x - 0.88, x + 0.88, z - 0.88, OUT)), -1, FLOOR); }
    for (const x of [at[0], at[5]]) { m.block(x, -1.2, OUT / 2, 1.76, FLOOR + 1.2, OUT, { no: 'bk' }); put(m.plan(rect(x - 0.88, x + 0.88, 0, OUT)), -1, FLOOR); }
    const s = flight(m, { w: 5 * GAP - 1.74, y: FLOOR, z0: 1.7, back: 1.7, tread: 0.34, sides: false });
    for (const r of p.solid) put(r, -1, EAVE);
    for (const o of p.over) put(o.ring, o.from, o.to);
    s.solid.forEach((r, i) => put(r, -1, s.tops[i]));
    if (!fine) return;
    for (const k of [-1, 0, 1]) {
      m.of(MAT.SANDSTONE, DRESS.CARVED).put(carved.saint(k > 0 ? 1 : k ? 2 : 0, 200), k * 11.4, ROOF + (k ? 0.9 : 5.0), 4.1, { s: 1.35 });
      m.put(carved.deed(k + 1, 2.6, 1.7, 220), k * GAP, 9.2, 0.02);
      if (k) m.put(carved.saint(k > 0 ? 1 : 0, 240), k * GAP, 3.5, -0.30, { s: 1.45 });
    }
  }));
  m.at(0, 0, cz, 0, () => {
    const core = rect(-B, B, -B, B);
    if (fine) walls(m, core, [{ y0: ROOF - 0.1, y1: HIGH - 0.95, own: () => [-1, 1].map((k) => sash(k * 7.0, ROOF + 2.4, 3.2, 2.4, { fill: MAT.SANDSTONE, deep: 0.14 })) }], { bay: 40, edge: 0 });
    else m.of(MAT.SANDSTONE).run(core, [[[0, ROOF - 0.1], [0, HIGH - 1.0]]]);
    m.of(MAT.SANDSTONE).run(core, cornice(HIGH - 1.0, 1.0, 0.6, 3));
    lid(m, inset(core, 0.25), HIGH + 0.02, MAT.COPPER);
    put(m.plan(core), ROOF - 2, HIGH);
    if (fine) for (const a of [-1, 1]) for (const b of [-1, 1]) m.of(MAT.SANDSTONE, DRESS.CARVED).put(carved.saint(a * b > 0 ? 1 : 2, 200), a * (B - 1.2), HIGH, b * (B - 1.2), { s: 1.5, turn: a * 45 + (b < 0 ? a * 90 : 0) });
    // The drum is 13.50 m across, and twelve columns stand round it.
    m.of(MAT.SANDSTONE);
    const c = cupola(m, 0, HIGH, 0, {
      r: 6.55, drum: { h: RAIL - HIGH - 1.2, n, r: 6.75, cap: 2.0, order: 'corinthian', cr: 0.46, out: 1.6, base: 1.6, hole: (h, i) => sash(0, HIGH + 2.4, i % 2 ? 1.5 : 1.9, 7.4, { top: 'round', n: 6, rim: 0.24, deep: 0.6 }) },
      rise: 11.0, ribs: 12, eye: 1.0, segments: 8,
    });
    parapet(m, wheel(n, 8.4), RAIL - 1.2, 1.2, { every: 4.4, thick: 0.35 });
    m.of(MAT.SANDSTONE).run(wheel(n, 7.0), [[[0, RAIL - 1.2], [0, RAIL - 0.1]], [[0, RAIL - 0.1], [-0.7, RAIL + 0.1]]]);
    for (const p of c.plans) put(p.ring, p.from, p.to);
    // A little drum, a ball, and she who stands on it, gilded.
    const top = c.top - 0.2, she = 60.58 - 5.0;
    m.of(MAT.COPPER, DRESS.CARVED).turned(0, 0, 0, [[[1.5, top], [1.5, top + 0.5]], [[1.5, top + 0.5], [0.95, top + 0.8], [0.85, she - 0.4]], [[0.85, she - 0.4], [1.05, she - 0.3], [1.05, she]], [[1.05, she], [0.02, she + 0.02]]], fine ? 14 : 8);
    m.of(MAT.GOLD, DRESS.CARVED).put(carved.saint(french ? 1 : 0, fine ? 420 : 160), 0, she, 0, { s: 5.0 / 1.78 });
    put(m.round(0, 0, 1.2, 8), top, 60.5);
  });
  return { solid: [m.plan(body)], top: base + ROOF, over };
}

/**
 * St. Hedwig, after the Pantheon: a round wall, a dome of copper on it that is as
 * wide as the house and open at the top, a porch of six columns towards the square
 * with a cross on its gable, and behind it a second round one, much smaller.
 */
export function hedwig(mesh, ring, base, def) {
  const { m, w, line: whole, over, put, fine } = house(mesh, ring, base, def, [-0.45, -0.9], 42);
  const R = w.wide / 2, cz = Math.max(...whole.map((p) => p[1])) - 25.5, WALL = 19.0, EAVE = 13.4, ROOF = 16.0, FLOOR = 0.6, HX = 12.6, FRONT = cz + 22.2;
  // A round wall and the dome on it: rings of steps, as the Pantheon has them, and then the skin.
  const rotunda = (r, n, wall, crown, beam, eye, ribs, own) => {
    const line = wheel(n, r / Math.cos(Math.PI / n));
    m.of(MAT.SANDSTONE).run(line, entablature(wall - beam, beam, beam * 0.3, 1.6));
    if (fine) {
      walls(m, line, [{ y0: -1.6, y1: wall - beam + 0.05, own }], { bay: 40, edge: 0 });
      m.of(MAT.SANDSTONE).run(line, foot(1.1, 0.25));
      along(m, line, { bay: 40, edge: -20 }, (b, s) => { if (s.i % 2 === 0 && Math.abs(s.nz) < 0.85) pilaster(m, 0, 1.1, 0, { h: wall - beam - 1.1, w: 1.1, d: 0.25 }); });
    } else m.run(line, [[[0, -1], [0, wall - beam]]]);
    const k = r * 0.045, s = r * 0.04;
    m.of(MAT.COPPER, DRESS.CARVED).turned(0, wall, 0, [[[r - s, 0], [r - s, s]], [[r - s, s], [r - s - k, s * 1.06]], [[r - s - k, s * 1.06], [r - s - k, s * 2]], [[r - s - k, s * 2], [r - s - 2 * k, s * 2.06]]], n);
    m.of(MAT.SANDSTONE);
    const c = cupola(m, 0, wall + s * 2, 0, { r: r - s - 1.6 * k, rise: crown - wall - s * 2, ribs, eye, segments: fine ? 9 : 5 });
    m.of(MAT.COPPER, DRESS.CARVED).turned(0, c.top - 0.3, 0, [[[eye + 0.3, 0], [eye + 0.3, 0.7]], [[eye + 0.3, 0.7], [eye + 0.1, 0.75]]], 18);
    m.of(MAT.GLASS, DRESS.CARVED).turned(0, c.top + 0.4, 0, [[[eye + 0.1, 0], [eye * 0.64, eye * 0.2], [0.02, eye * 0.3]]], 14);
    put(m.round(0, 0, r - s, 20), wall, wall + s * 2);
    for (const p of c.plans) put(p.ring, p.from, p.to);
  };
  // None where the porch and the neck between the two are.
  const lights = (y, h, neck) => (s) => (Math.abs(s.nz) > 0.85 || s.nz > neck ? [] : s.i % 4 === 1 ? [sash(0, y, 2.0, h, { top: 'round', n: 7, rim: 0.28, deep: 0.6 })] : s.i % 4 === 3 ? [sash(0, y + 0.6, 1.7, h * 0.74, { fill: MAT.SANDSTONE, deep: 0.14 })] : []);
  m.at(0, 0, cz, 0, () => rotunda(R, fine ? 32 : 16, WALL, 36, 3.0, 3.5, 28, lights(6.4, 6.2, 1)));
  m.at(0, 0, cz - 27.5, 0, () => { rotunda(8.6, fine ? 20 : 12, 18, 25, 2.0, 0.9, 12, lights(6.0, 5.0, 0.6)); put(m.round(0, 0, 8.6, 16), -1, 18); });
  // Between the two only a short neck.
  const neck = rect(-4.8, 4.8, cz - 21, cz - 17);
  m.of(MAT.SANDSTONE).run(neck, [[[0, -1.6], [0, 11.0]], ...cornice(11.0, 1.0, 0.4, 3)], { only: (nx) => Math.abs(nx) > 0.5 });
  lid(m, neck, 12.06, MAT.COPPER);
  put(m.plan(neck), -1, 12);
  // A straight piece of house joins the porch to the round one.
  const plan = rect(-HX, HX, cz + 13, FRONT), side = { only: (nx, nz) => nz > -0.5 };
  m.of(MAT.SANDSTONE).run(plan, entablature(EAVE, ROOF - EAVE, 0.7, 2.2), side);
  if (fine) {
    const at = evenly(5, 4.6);
    walls(m, plan, [{
      y0: -1.6, y1: EAVE + 0.05, hide: (s) => s.nz < -0.5,
      own: (s) => (s.nz < 0.5 ? [] : at.map((x, i) => (i % 4 ? sash(x, FLOOR + 0.02, 2.6, 6.6, { top: 'round', n: 7, rim: 0.3, sill: false, deep: 0.7, fill: 'door' }) : sash(x, 2.4, 1.9, 4.6, { fill: MAT.SANDSTONE, deep: 0.14 })))),
    }], { bay: 40, edge: 0 });
    at.forEach((x, i) => m.of(MAT.SANDSTONE, DRESS.CARVED).put(carved.deed(i % 3, 2.9, 2.2, 240), x, 9.0, FRONT + 0.02));
    m.of(MAT.SANDSTONE).run(plan, foot(FLOOR, 0.25), side);
  } else m.run(plan, [[[0, -1.6], [0, EAVE]]], side);
  put(m.plan(plan), -1, ROOF);
  m.of(MAT.SANDSTONE).at(0, 0, FRONT, 0, () => {
    const p = portico(m, {
      at: evenly(6, 4.6), z: 2.1, y: FLOOR, h: EAVE - FLOOR, r: 0.68, order: 'ionic', flutes: 0, lean: true, beam: ROOF - EAVE, out: 0.7, rise: 6.0, over: 7.0,
      field: (q) => q.put(carved.company(18, 4.6, false, 900), 0, 0.12, 0),
    });
    const s = flight(m, { w: 2 * HX, y: FLOOR, z0: 3.0, back: 3.0 });
    for (const r of p.solid) put(r, -1, EAVE);
    for (const o of p.over) put(o.ring, o.from, o.to);
    s.solid.forEach((r, i) => put(r, -1, s.tops[i]));
    cross(m, 0, ROOF + 6.4, 2.7, 2.8);
  });
  m.at(0, 0, cz, 0, () => put(m.round(0, 0, R, 24), -1, WALL));
  return { solid: [], top: base + WALL, over };
}

/**
 * The museum at the tip of the island: wings round five courts, and its front a
 * round one that stands in the water, with the great dome over it. At the other
 * end there is a small one.
 */
export function bode(mesh, ring, base, def) {
  const { m, line: drawn, yards, over, put, fine } = house(mesh, ring, base, def, [-0.876, -0.481], 44, { exact: true });
  // Two bits of wall beside the bridge are part of the outline, and not of the round front.
  const EAVE = 11.9, ROOF = 14.2, line = drawn.filter(([x, z]) => z < 60 || Math.hypot(x - 2.2, z - 44) < 23.6);
  // One goes in at the tip, from the bridge: three doors in the middle of the round front.
  palace(m, line, base, {
    EAVE, ROOF, low: 4.6, bay: 5.2, narrow: 2.6, levels: 3, order: true, holes: yards,
    own: (s, i) => (i === 0 && s.nz > 0.96 && s.z > 60 ? [sash(0, 0.2, Math.min(2.4, s.l - 0.8), 3.9, { top: 'round', n: 8, rim: 0.3, sill: false, deep: 0.7, fill: 'door' })] : null),
  });
  for (const h of yards) put(m.plan(h), -1, ROOF);
  for (const [cx, cz, r, high, rise, n] of [[2.2, 44.0, 14.3, 10.6, 9.4, 24], [2.4, -36.5, 9.0, 8.4, 6.0, 16]]) m.at(cx, 0, cz, 0, () => {
    const y = ROOF + 1.2, plan = wheel(n, r + 1.8);
    m.of(MAT.SANDSTONE).run(plan, [[[0, ROOF - 0.3], [0, y - 0.6]], ...cornice(y - 0.6, 0.6, 0.35, 2)]);
    put(m.round(0, 0, r + 1.7, 16), ROOF - 1, y);
    const c = cupola(m.of(MAT.SANDSTONE), 0, y, 0, {
      r, drum: { h: high - 1.2, n, r: r + 0.5, cap: 1.7, hole: (q, i) => (i % 2 ? [] : sash(0, y + 1.5, Math.min(2.4, q * 1.2), high - 5.0, { top: 'round', n: 6, rim: 0.26, deep: 0.5 })) },
      rise, ribs: n, eye: r * 0.13, lantern: { r: r * 0.10, h: r * 0.12, n: 8, cap: r * 0.10 }, segments: 8,
    });
    if (fine) {
      for (let i = 0; i < n; i++) m.at(0, 0, 0, (i + 0.5) * 360 / n, () => pilaster(m.of(MAT.SANDSTONE), 0, y, (r + 0.5) / Math.cos(Math.PI / n) - 0.12, { h: high - 2.9, w: 0.8, d: 0.35 }));
      m.of(MAT.GOLD, DRESS.CARVED).bar([[0, c.crown - 0.1, 0, 0.18], [0, c.crown + 1.3, 0, 0.04]], 6);
    }
    for (const p of c.plans) put(p.ring, p.from, p.to);
  });
  return { solid: [m.plan(line)], top: base + ROOF + 1.2, over };
}

/** A palace all the way round: a rough ground floor, a tall one and a low one over it between flat columns, and a rail on top. `bare(side)`: a side that is built somewhere else. */
function palace(m, line, base, { EAVE, ROOF, low, bay, narrow, levels, order = false, own = () => null, holes = [], skip = () => false, bare = () => false, roof = MAT.COPPER }) {
  const fine = m.fine, edge = 1.5;
  if (!fine) {
    extrudeBuilding(m.mesh, { outer: m.plan(line), holes: holes.map((h) => m.plan(h)) }, {
      base, height: ROOF, roofShape: 'flat', wallMat: MAT.SANDSTONE, roofMat: roof, seed: m.seed, levels, landmark: true, parapet: false,
    });
    return;
  }
  const up = EAVE - low, rows = up > 11 ? 3 : 2;
  const upper = (court) => (x) => (rows === 3
    ? [sash(x, low + 1.3, 1.9, 3.9, { rim: court ? 0 : 0.26, sill: !court }), sash(x, low + up * 0.44, 1.7, 3.2, { rim: court ? 0 : 0.22, sill: !court }), sash(x, low + up * 0.80, 1.5, 1.5, { rim: 0, sill: false })]
    : [sash(x, low + 1.2, 1.9, up * 0.46, { top: 'round', n: court ? 4 : 6, rim: court ? 0 : 0.28, sill: !court }), sash(x, low + up * 0.76, 1.6, 1.5, { rim: 0, sill: false })]);
  // In a court there is nobody to see it, so it goes without the finer things.
  for (const [ring, court] of [[line, false], ...holes.map((h) => [h, true])]) {
    m.of(MAT.SANDSTONE).run(ring, court ? cornice(ROOF - 1.4, 1.4, 0.6, 1) : entablature(EAVE, ROOF - EAVE, 0.8, 1.2), { court });
    const cut = walls(m, ring, [
      { y0: -1.6, y1: low, mark: 1, hide: (s) => !court && bare(s), hole: (x) => sash(x, 1.4, 1.7, 2.5, { top: court ? 'flat' : 'low', n: 3, rim: court ? 0 : 0.22, sill: !court }), own: (s) => (court ? null : own(s, 0)) },
      { y0: low, y1: (court ? ROOF - 1.4 : EAVE) + 0.05, hide: (s) => !court && bare(s), hole: upper(court), own: (s) => (court ? null : own(s, 1)) },
    ], { bay: court ? bay * 1.15 : bay, edge, narrow, skip });
    m.of(MAT.SANDSTONE);
    if (court) m.run(ring, band(low - 0.2, 0.6, 0.2), { court }); else moulded(m, ring, [foot(1.2, 0.3), band(low - 0.2, 0.6, 0.32)], cut, (nx, nz, s) => !bare(s));
    if (order && !court) {
      along(m, ring, { bay, edge, skip, least: 1 }, (b) => { for (const x of b.between) pilaster(m, x, low + 0.4, 0, { h: EAVE - low - 0.4, w: 0.9, d: 0.22 }); });
      // Where a front goes round they stand at the corners, and look the way between its two sides.
      const all = sidesOf(ring);
      all.forEach((s, i) => {
        const t = all[(i + 1) % all.length], [x, z] = ring[(i + 1) % ring.length];
        if (s.nx * t.nx + s.nz * t.nz > 0.8 && Math.max(s.l, t.l) < bay * 1.3 && Math.min(s.l, t.l) > 1.6) m.at(x, 0, z, Math.atan2(s.nx + t.nx, s.nz + t.nz) * 180 / Math.PI, () => pilaster(m, 0, low + 0.4, -0.06, { h: EAVE - low - 0.4, w: 0.9, d: 0.34 }));
      });
    }
    parapet(m, inset(ring, -0.4), ROOF, 1.2, { every: bay, thick: 0.45, court, open: !court });
  }
  lid(m, inset(line, 0.5), ROOF + 0.05, roof, holes.map((h) => inset(h, 0.5)));
}

/** The plan with one straight piece of wall on its right side, or its left one for `k` -1, from z - half to z + half. */
function piece(line, k, z, half) {
  const out = [], ours = (p) => p[0] * k > 0;
  line.forEach((p, i) => {
    const q = line[(i + 1) % line.length], cuts = p[1] < q[1] ? [z - half, z + half] : [z + half, z - half];
    if (!ours(p) || Math.abs(p[1] - z) > half) out.push(p);
    if (ours(p) && ours(q)) for (const t of cuts) if ((p[1] - t) * (q[1] - t) < 0) out.push([p[0] + (q[0] - p[0]) * (t - p[1]) / (q[1] - p[1]), t]);
  });
  return out;
}

/**
 * The Humboldt Forum: 180 by 120 m, with the fronts of the palace that stood there
 * and its dome over the west door, 70 m up. The door under the dome is an arch of
 * triumph, there are two porches on either long side, and the front towards the
 * river is a plain one of this century.
 */
export function humboldtForum(mesh, ring, base, def) {
  const { m, line: drawn, yards, over, put, fine } = house(mesh, ring, base, def, [-0.8, 0.6], 28, { short: true });
  const EAVE = 26.6, ROOF = 30.6, W = 14.8, D = 3.2, SIDE = 9.2;
  // The blocks its porches stand on are part of the outline, and are built with them.
  const east = across(drawn, 30)[1], whole = tidy(drawn.map(([x, z]) => [z > -60 ? Math.min(x, east) : x, z]));
  const { line: walled, z: front } = flush(whole, 60, W);
  // On the long sides two porches of four columns each stand out of the front, and the wall behind each is a piece by itself.
  const PORCHES = [-1, 1].flatMap((k) => [-41.3, 7.2].map((z) => [k, z])), line = PORCHES.reduce((l, [k, z]) => piece(l, k, z, SIDE), walled);
  const middle = (s) => front_(s) && Math.abs(s.x) < 1 && s.z > front - 1, plain = (s) => s.nz < -0.9 && s.l > 60;
  const porch = (s) => PORCHES.some(([k, z]) => s.nx * k > 0.9 && Math.abs(s.z - z) < 0.2 && Math.abs(s.l - 2 * SIDE) < 0.3);
  // Its courts, open to the sky, with fronts of their own: the ones on the map, or one.
  const courts = yards.length ? yards : [[[-39, -35], [-39, 16], [39, 16], [39, -35]]];
  palace(m, line, base, {
    EAVE, ROOF, low: 7.2, bay: 6.0, levels: 5, holes: courts, roof: MAT.GRAVEL, bare: middle,
    own: (s, i) => (porch(s) ? [] : plain(s) ? evenly(18, 5.6).flatMap((x) => (i ? [0, 1, 2, 3] : [0]).map((k) => sash(x, i ? 7.9 + k * 4.7 : 1.2, 3.7, i ? 3.4 : 4.6, { rim: 0, sill: false, deep: 0.8 }))) : null),
  });
  for (const h of courts) put(m.plan(h), -1, ROOF);
  for (const [k, z] of PORCHES) {
    const [a, b] = across(line, z);
    m.at(k > 0 ? b : a, 0, z, k * 90, () => {
      const plan = rect(-SIDE, SIDE, -0.3, 2.0), at = [-7.4, -4.1, 4.1, 7.4], seen = { only: (nx, nz) => nz > -0.5 };
      for (const s of [-1, 1]) {
        const foot_ = rect(Math.min(s * 2.9, s * SIDE), Math.max(s * 2.9, s * SIDE), -0.3, 2.0);
        m.of(MAT.SANDSTONE, DRESS.ASHLAR, 1).run(foot_, [[[0, -1.6], [0, 7.0]]], seen);
        put(m.plan(foot_), -1, 7.4);
      }
      m.of(MAT.SANDSTONE).run(plan, [...band(7.0, 0.6, 0.3), [[0, 7.6], [-2.3, 7.62]]], seen);
      m.face(rect(-2.9, 2.9, 0, 2.0).map(([p, q]) => [p, 7.0, q]), [0, -1, 0], 150);
      if (fine) {
        walls(m, rect(-2.9, 2.9, -0.4, 0.45), [{ y0: -1.6, y1: 7.0, hide: (s) => s.nz < 0.5, own: () => [sash(0, 0.3, 4.0, 5.8, { top: 'round', n: 8, rim: 0.4, sill: false, deep: 0.4, fill: 'door' })] }], { bay: 40, edge: 0 });
        // Between the two pairs of them a window on every floor, wider than its neighbours.
        walls(m, rect(-2.9, 2.9, -0.4, 0.5), [{
          y0: 7.6, y1: EAVE + 0.05, hide: (s) => s.nz < -0.5,
          own: (s) => (s.nz > 0.5 ? [sash(0, 8.5, 2.6, 5.0, { top: 'round', n: 8, rim: 0.34 }), sash(0, 15.7, 2.4, 3.6, { rim: 0.26 }), sash(0, 22.7, 2.0, 1.6, { rim: 0, sill: false })] : []),
        }], { bay: 40, edge: 0 });
        for (const c of at) half(m.of(MAT.SANDSTONE), c, 7.6, 0.5, { h: EAVE - 7.6, r: 0.95 });
        for (const c of at) m.of(MAT.SANDSTONE, DRESS.CARVED).put(carved.saint(c > 0 ? 1 : 2, 140), c, ROOF + 1.2, 1.0, { s: 1.55 });
      }
      m.of(MAT.SANDSTONE).run(plan, entablature(EAVE, ROOF - EAVE, 0.8, 1.6), seen);
      m.face(plan.map(([p, q]) => [p, EAVE, q]), [0, -1, 0], 150);
      parapet(m, plan, ROOF, 1.2, { every: 6, thick: 0.45, hide: (i) => i === 0 });
      put(m.plan(plan), EAVE, ROOF + 1.2);
    });
  }
  // The arch in the middle of the west front, after the one of Septimius Severus.
  m.at(0, 0, front, 0, () => {
    const plan = rect(-W, W, -0.3, D), seen = { only: (nx, nz) => nz > -0.5 };
    m.of(MAT.SANDSTONE).run(plan, entablature(EAVE, ROOF - EAVE, 0.9, 3), seen);
    if (fine) walls(m, plan, [
      { y0: -1.6, y1: EAVE + 0.05, hide: (s) => s.nz < -0.5, own: (s) => (s.nz > 0.5 ? [{ x: 0, y: 0.3, w: 7.4, h: 16.4, top: 'round', n: 12, deep: D, fill: null, rim: 0.5 }, ...[-1, 1].flatMap((k) => [{ x: k * 9.6, y: 0.3, w: 3.0, h: 6.8, top: 'round', n: 7, deep: D, fill: null, rim: 0.3 }, { x: k * 9.6, y: 9.6, w: 3.2, h: 5.0, deep: 0.2, fill: MAT.SANDSTONE, rim: 0.24, plain: true, sill: true }])] : []) },
    ], { bay: 60, edge: 0 });
    else m.of(MAT.SANDSTONE).block(0, -1, D / 2, 2 * W, EAVE + 1, D, { no: 'bk' });
    // Behind the arch is the door, and over that a window as wide as the arch.
    if (fine) {
      m.of(MAT.SANDSTONE).wall(-W, W, -1.6, 24, 0.02, [sash(0, 0.3, 4.6, 6.2, { top: 'round', n: 8, rim: 0.4, sill: false, deep: 0.8, fill: 'door' }), sash(0, 8.2, 4.2, 7.0, { top: 'round', n: 8, rim: 0.4, deep: 0.7 }), ...[-1, 1].map((k) => sash(k * 9.6, 0.3, 2.2, 5.0, { top: 'round', n: 6, sill: false, deep: 0.7, fill: 'door' }))]);
    }
    for (const c of [-13.2, -6.2, 6.2, 13.2]) {
      m.of(MAT.SANDSTONE, DRESS.CARVED).block(c, -1.4, D + 0.6, 2.4, 4.4, 1.6, { no: 'bk' });
      put(m.plan(rect(c - 1.2, c + 1.2, D - 0.2, D + 1.4)), -1, EAVE);
      if (fine) half(m, c, 3.0, D + 0.1, { h: EAVE - 3.0, r: 1.0, sides: 7 });
    }
    m.of(MAT.SANDSTONE).run(rect(-W, W, -0.3, D + 1.4), entablature(EAVE, ROOF - EAVE, 0.9, 3), seen);
    m.face(rect(-W, W, D, D + 1.4).map(([p, q]) => [p, EAVE, q]), [0, -1, 0], 150);
    for (const k of [-1, 1]) for (const [a, b] of [[W, 11.1], [8.1, 3.7]]) put(m.plan(rect(Math.min(k * a, k * b), Math.max(k * a, k * b), -0.2, D)), -1, EAVE);
    put(m.plan(rect(-W, W, -0.2, D + 1.4)), 17, ROOF);
    haunches(m, put, { half: 3.7, spring: 13.0, z0: -0.2, z1: D });
  });
  // The dome over it: a drum of eight sides, tall and narrow.
  const cz = front - 9.6, y = ROOF + 7.4, block = rect(-13.4, 13.4, cz - 12.6, cz + 12.4), r = 11.0;
  if (fine) walls(m, block, [{ y0: ROOF, y1: y - 0.95, hole: (x) => sash(x, ROOF + 1.8, 2.2, 3.0, { rim: 0.22 }) }], { bay: 5.4, edge: 1.4 });
  else m.of(MAT.SANDSTONE).run(block, [[[0, ROOF], [0, y - 1]]]);
  m.of(MAT.SANDSTONE).run(block, cornice(y - 1.0, 1.0, 0.6, 4));
  lid(m, inset(block, 0.25), y + 0.02, MAT.COPPER);
  put(m.plan(block), ROOF - 1, y);
  m.of(MAT.SANDSTONE);
  const c = cupola(m, 0, y, cz, {
    r, drum: { h: 11.4, n: 16, r: r + 0.3, cap: 1.9, order: 'corinthian', cr: 0.42, out: 1.0, base: 1.4, hole: (h, i) => (i % 2 ? [{ x: 0, y: y + 3.0, w: 1.6, h: 5.0, top: 'round', n: 6, deep: 0.5, fill: 'niche', rim: 0.2, plain: true }] : sash(0, y + 2.6, 2.2, 6.2, { top: 'round', n: 7, rim: 0.28, deep: 0.6 })) },
    rise: 12.0, ribs: 16, eye: 2.0, segments: 9, lantern: { r: 1.9, h: 4.0, n: 8, cap: 2.0 },
  });
  for (const p of c.plans) put(p.ring, p.from, p.to);
  cross(m, 0, c.crown - 0.05, cz, 4.4);
  return { solid: [m.plan(line)], top: base + ROOF + 1.2, over };
}
