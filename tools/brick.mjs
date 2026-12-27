// The three big ones of brick: the Rotes Rathaus, and the two churches that are
// older than nearly everything else here, the Marienkirche and the
// Nikolaikirche. Measures and where they come from are in docs/PLAN.md, phase 163.

import { MAT, DRESS } from '../src/shared/constants.js';
import { extrudeBuilding } from './geometry.mjs';
import { Mason } from './masonry.mjs';
import {
  flush, inset, walls, moulded, along, sidesOf, sash, cornice, band, foot, parapet, lid, cross, flag, house, onHalf, pile,
} from './palace.mjs';
import * as carved from './statues.mjs';

const { rect } = Mason;
const TAU = Math.PI * 2;
/** What stands out of a wall and is made of burnt clay as the wall is. */
const CLAY = [MAT.BRICK, DRESS.CARVED];
/** The tones of a roof, as the shader has them in the same two bits. */
const TILES = [MAT.ROOF, DRESS.DRUM], SLATE = [MAT.ROOF, DRESS.CARVED];

/** A row of little round arches under a cornice, each a hollow in the wall. */
const arches = (l, y, w, h) => { const n = Math.floor((l - 0.6) / (w * 1.45)); return Array.from({ length: n }, (_, i) => ({ x: (i - (n - 1) / 2) * w * 1.45, y, w, h, top: 'round', n: 3, deep: 0.22, fill: MAT.BRICK })); };

/**
 * The town hall: a block of red brick with round arches and three courts in it,
 * and over its door a tower 74 m high, 94 with the pole. Round the first floor
 * run the panels of the stone chronicle, thirty six of them.
 */
export function rotesRathaus(mesh, ring, base, def) {
  // It looks across the street at the Marienkirche and the Fernsehturm.
  const { m, line: whole, yards: courts, over, put, fine } = house(mesh, ring, base, def, [-0.64, -0.77], 53);
  const { line, z: front } = flush(whole, 40, 9.1), EAVE = 26.8, ROOF = 28.4, B = 5.7, EDGE = 2.6, ONE = 8.0, TWO = 15.6;
  const middle = (s) => s.nz > 0.9 && Math.abs(s.x) < 1 && s.z > front - 1;
  for (const h of courts) put(m.plan(h), -1, ROOF);
  if (!fine) {
    extrudeBuilding(mesh, { outer: m.plan(line), holes: courts.map((h) => m.plan(h)) }, {
      base, height: ROOF, roofShape: 'flat', wallMat: MAT.BRICK, roofMat: MAT.ROOF, seed: m.seed, levels: 4, landmark: true, parapet: false,
    });
  } else {
    let panel = 0;
    for (const [plan, court] of [[line, false], ...courts.map((h) => [h, true])]) {
      m.of(...CLAY).run(plan, cornice(EAVE, ROOF - EAVE, 0.75, 1.2), { court });
      // Into the courts one looks from the air at most.
      if (court) {
        walls(m, plan, [{ y0: -1.6, y1: EAVE + 0.05, mat: MAT.BRICK, hole: (x) => [[2.2, 3.6], [10.0, 4.0], [17.4, 6.0]].map(([y, h]) => sash(x, y, 2.4, h, { rim: 0, sill: false })) }], { bay: B, edge: EDGE });
        continue;
      }
      const cut = walls(m, plan, [
        { y0: -1.6, y1: ONE, mat: MAT.BRICK, hide: middle, hole: (x) => sash(x, 2.2, 2.0, 4.0, { top: 'round', n: 6, rim: 0.26, sill: false }) },
        { y0: ONE, y1: TWO, mat: MAT.BRICK, hide: middle, hole: (x) => [-0.95, 0.95].map((k) => sash(x + k, 10.4, 1.35, 3.9, { top: 'round', n: 5, rim: 0.18, sill: false })) },
        { y0: TWO, y1: EAVE + 0.05, mat: MAT.BRICK, hole: (x) => sash(x, 17.2, 2.9, 6.6, { top: 'round', n: 8, rim: 0.34, deep: 0.7 }) },
      ], { bay: B, edge: EDGE, skip: middle });
      // Behind the arch of the porch the door, and a window over it.
      cut.push(...walls(m, plan, [{
        y0: -1.6, y1: TWO, mat: MAT.BRICK, hide: (s) => !middle(s),
        own: () => [sash(0, 0.25, 3.4, 5.6, { top: 'round', n: 9, rim: 0.4, sill: false, deep: 0.8, fill: 'door' }), sash(0, 7.2, 4.0, 4.2, { top: 'round', n: 9, rim: 0.3, deep: 0.5 })],
      }], { bay: B, edge: EDGE }));
      moulded(m.of(...CLAY), plan, [foot(1.5, 0.35), band(ONE - 0.3, 0.5, 0.3), band(TWO - 0.2, 0.4, 0.22)], cut);
      along(m, plan, { bay: B, edge: EDGE, skip: middle }, (b, side) => {
        for (const x of b.between) {
          m.of(MAT.BRICK).block(x, 1.4, 0.24, 1.15, EAVE - 1.4 - 1.5, 0.48, { no: 'bk' });
          m.of(...CLAY).block(x, EAVE - 1.62, 0.30, 1.35, 0.3, 0.62, { no: 'k' });
        }
        // Between them the little arches under the eaves, and the balconies with the chronicle.
        for (const x of b.at) {
          m.of(MAT.BRICK).at(x, 0, 0.30, 0, () => {
            const l = b.wide - 1.15;
            m.wall(-l / 2, l / 2, EAVE - 1.3, EAVE + 0.02, 0, arches(l, EAVE - 1.3 + 0.12, 0.56, 0.95));
            m.face([[-l / 2, EAVE - 1.3, 0], [l / 2, EAVE - 1.3, 0], [l / 2, EAVE - 1.3, -0.3], [-l / 2, EAVE - 1.3, -0.3]], [0, -1, 0], 150);
          });
          if (side.nz < 0.7 && Math.abs(side.nx) < 0.7 || panel >= 36) continue;
          m.of(...CLAY).block(x, ONE + 0.15, 0.55, 3.9, 0.28, 1.1, { no: 'k', under: 160 });
          m.block(x, ONE + 0.43, 0.5, 3.8, 1.32, 0.90, { no: 'bk' }).block(x, ONE + 1.75, 0.86, 3.9, 0.22, 0.30);
          m.put(carved.deed(panel++ % 3, 3.5, 1.12, 150), x, ONE + 0.53, 0.95);
        }
      });
      parapet(m.of(...CLAY), inset(plan, -0.3), ROOF, 1.3, { every: B, thick: 0.5 });
    }
    lid(m, inset(line, 0.5), ROOF + 0.05, MAT.METAL, courts.map((h) => inset(h, 0.5)));
  }
  // Before the door a porch with a balcony on it, between two pillars of eight sides.
  const PORCH = rect(-9.1, 9.1, front - 0.3, front + 1.7), seen = { only: (nx, nz) => nz > -0.5 };
  if (fine) {
    const cut = walls(m, PORCH, [{ y0: -1.6, y1: TWO, mat: MAT.BRICK, hide: (s) => s.nz < -0.5, own: (s) => (s.nz > 0.5 ? [{ x: 0, y: 0.25, w: 6.4, h: 12.2, top: 'round', n: 14, deep: 1.7, fill: null, rim: 0.9 }] : []) }], { bay: 60, edge: 0 });
    moulded(m.of(...CLAY), PORCH, [foot(1.5, 0.3)], cut, (nx, nz) => nz > -0.5);
  } else m.of(MAT.BRICK).run(PORCH, [[[0, -1], [0, TWO]]], seen);
  m.of(...CLAY).run(PORCH, cornice(TWO, 0.8, 0.5, 2.4), seen);
  parapet(m.of(...CLAY), PORCH, TWO + 0.8, 1.2, { every: 4.6, thick: 0.35, hide: (i) => i === 0 });
  for (const k of [-1, 1]) {
    put(m.plan(rect(Math.min(k * 9.1, k * 3.2), Math.max(k * 9.1, k * 3.2), front - 0.3, front + 1.7)), -1, TWO + 2);
    m.of(MAT.BRICK).turned(k * 7.6, 0, front + 1.7, [[[1.85, -1.6], [1.85, 1.4]], [[1.85, 1.4], [1.55, 1.7]], [[1.55, 1.7], [1.55, TWO + 2.4]]], 8, { flat: true });
    m.of(...CLAY).turned(k * 7.6, TWO + 2.4, front + 1.7, [[[1.55, -0.3], [1.85, 0]], [[1.85, 0], [1.85, 0.5]], [[1.85, 0.5], [0.04, 2.6]]], 8, { flat: true });
    put(m.round(k * 7.6, front + 1.7, 1.6), -1, TWO + 3);
  }
  put(m.plan(rect(-9.1, 9.1, front - 0.3, front + 1.7)), 12.6, TWO + 2);
  // The tower stands on the front of the house, right over the door.
  const T = 8.2, tz = front + 0.25 - T, box = (r) => rect(-r, r, tz - r, tz + r), front_ = (s) => s.nz > 0.5;
  const plan = box(T);
  if (fine) {
    const three = (y, h) => [-1, 0, 1].map((k) => sash(k * 3.2, y, 1.6, h, { top: 'round', n: 6, rim: 0.2, deep: 0.7, sill: false }));
    walls(m, plan, [
      { y0: TWO, y1: ROOF, mat: MAT.BRICK, hide: (s) => !front_(s), own: () => three(18.2, 6.6) },
      { y0: ROOF, y1: 45.0, mat: MAT.BRICK, own: () => three(31.4, 11.4) },
    ], { bay: 40, edge: 0 });
    m.of(...CLAY).run(plan, band(29.8, 0.6, 0.3));
    // The four corners are thicker, all the way up.
    for (const a of [-1, 1]) for (const b of [-1, 1]) m.of(MAT.BRICK).block(a * (T - 0.8), b > 0 ? TWO + 0.8 : ROOF, tz + b * (T - 0.8), 2.4, 45 - (b > 0 ? TWO + 0.8 : ROOF), 2.4, { no: 'b' });
  } else m.of(MAT.BRICK).run(plan, [[[0, ROOF - 1], [0, 45]]]);
  m.of(...CLAY).run(plan, onHalf(cornice(45.0, 1.4, 1.0, 3), 45.0, 0.4));
  // The storey with the clock, and over it the one that is open to the wind.
  const C = 5.9;
  if (fine) {
    walls(m, box(C), [
      { y0: 46.4, y1: 53.6, mat: MAT.BRICK, own: () => [] },
      { y0: 53.6, y1: 66.0, mat: MAT.BRICK, own: () => [-1, 1].map((k) => sash(k * 1.9, 55.0, 1.9, 9.2, { top: 'round', n: 7, rim: 0.24, deep: 0.8, sill: false, fill: MAT.METAL })) },
    ], { bay: 40, edge: 0 });
    for (const s of sidesOf(box(C))) m.at(s.x, 50.0, s.z, s.deg, () => {
      const disc = (r, z, n) => Array.from({ length: n }, (_, i) => [Math.cos(i / n * TAU) * r, Math.sin(i / n * TAU) * r, z]);
      m.of(MAT.METAL, DRESS.DRUM).face(disc(2.1, 0.16, 28), [0, 0, 1]);
      m.of(...CLAY).trim(disc(2.1, 0, 28).map(([a, b]) => [a, b]).reverse(), 0, [[[0, 0], [0, 0.28]], [[0, 0.28], [0.4, 0.28]], [[0.4, 0.28], [0.4, 0]]], { closed: true });
      m.of(MAT.METAL, DRESS.CARVED);
      for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, l = i % 3 ? 0.24 : 0.42; m.at(Math.sin(a) * 1.8, Math.cos(a) * 1.8, 0.18, 0, () => m.block(0, -l / 2, 0, i % 3 ? 0.10 : 0.14, l, 0.03, { no: 'tblrk' })); }
      for (const [a, l, t] of [[60, 1.15, 0.16], [0, 1.65, 0.11]]) { const c = Math.cos(a / 180 * Math.PI), q = Math.sin(a / 180 * Math.PI); m.face([[-t * c, t * q, 0.22], [q * l - t * 0.4 * c, c * l + t * 0.4 * q, 0.22], [q * l + t * 0.4 * c, c * l - t * 0.4 * q, 0.22], [t * c, -t * q, 0.22]], [0, 0, 1]); }
    });
    m.of(...CLAY).run(box(C), band(53.3, 0.6, 0.35));
  } else m.of(MAT.BRICK).run(box(C), [[[0, 46], [0, 66]]]);
  m.of(...CLAY).run(box(C), cornice(66.0, 1.2, 0.9, 2));
  // Little open towers on the four corners, two of them one on the other.
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    const x = a * (T - 1.5), z = tz + b * (T - 1.5), n = fine ? 8 : 4;
    if (!fine) { m.of(MAT.BRICK).turned(x, 46.4, z, [[[1.7, 0], [1.5, 17]], [[1.5, 17], [0.05, 19.5]]], n); continue; }
    for (const [y, r, h] of [[46.4, 1.55, 8.4], [54.8, 1.35, 7.6]]) {
      m.of(...CLAY).turned(x, y, z, [[[r + 0.25, 0], [r + 0.25, 0.7]], [[r + 0.25, 0.7], [0.02, 0.75]]], n, { flat: true });
      for (let i = 0; i < 8; i += 2) { const t = (i + 0.5) / 8 * TAU; m.plain(x + Math.cos(t) * r * 0.86, y + 0.7, z + Math.sin(t) * r * 0.86, h - 1.6, 0.24, 0.2, 6); }
      m.of(...CLAY).turned(x, y + h - 0.95, z, [[[0.02, 0, 140], [r + 0.15, 0.05, 170]], [[r + 0.15, 0.05], [r + 0.15, 0.6]], [[r + 0.15, 0.6], [r + 0.35, 0.95]], [[r + 0.35, 0.95], [0.3, 1.0]]], n, { flat: true });
    }
    m.of(...SLATE).turned(x, 62.3, z, [[[0.02, 0, 150], [1.65, 0.02, 170]], [[1.65, 0.02], [0.04, 3.4]]], n, { flat: true });
  }
  // The top storey is narrower again, with a rail round its roof and the pole.
  const D = 4.6;
  if (fine) walls(m, box(D), [{ y0: 67.2, y1: 72.2, mat: MAT.BRICK, own: () => [-1, 0, 1].map((k) => sash(k * 2.4, 68.0, 1.2, 3.2, { top: 'round', n: 5, rim: 0.16, sill: false })) }], { bay: 40, edge: 0 });
  else m.of(MAT.BRICK).run(box(D), [[[0, 67], [0, 72.2]]]);
  m.of(...CLAY).run(box(D), cornice(72.2, 0.9, 0.6, 5));
  parapet(m.of(...CLAY), box(D + 0.3), 73.0, 1.1, { every: 4.6, thick: 0.35 });
  flag(m, 0, 73.0, tz, 21, { wide: 5.5 });
  put(m.plan(box(T)), -1, 45); put(m.plan(box(C + 0.8)), 45, 66); put(m.plan(box(D)), 66, 74);
  return { solid: [m.plan(line)], top: base + ROOF + 1.3, over };
}

/** A steep roof from wall to wall, and its end over the choir if that has corners. */
function saddle(m, put, { x = 0, w, z0, z1, y, rise, out = 0.5, tiles = TILES, apse = null, gable = false }) {
  const h = w / 2, k = rise / h, e = h + out, low = y - out * k, back = apse ? z0 : z0 - (gable ? 0 : out);
  pile(m, put, (t) => [[x - h * (1 - t), z0], ...(apse || []).map(([a, b]) => [x + (a - x) * (1 - t), z0 + (b - z0) * (1 - t)]), [x + h * (1 - t), z0], [x + h * (1 - t), z1], [x - h * (1 - t), z1]], y, rise, 3.2);
  m.of(...tiles);
  for (const s of [-1, 1]) {
    m.face([[x + s * e, low, back], [x + s * e, low, z1], [x, y + rise, z1], [x, y + rise, back]], [s * rise, h, 0]);
    // What one sees of it from below: the boards under the eaves.
    m.face([[x + s * e, low, back], [x + s * e, low, z1], [x + s * h, low, z1], [x + s * h, low, back]], [0, -1, 0], 140);
    // And at its ends, where it stands out past the wall.
    for (const [z, f] of apse ? [[z1, 1]] : [[z1, 1], [back, -1]]) m.face([[x + s * h, low, z], [x + s * e, low, z], [x + s * h, y, z]], [0, 0, f], 170);
  }
  if (apse) {
    const pts = apse.map(([a, b]) => { const l = Math.hypot(a, b - z0) || 1; return [a + a / l * out, b + (b - z0) / l * out]; });
    const all = [[-e, z0], ...pts, [e, z0]];
    for (let i = 0; i + 1 < all.length; i++) {
      const [a, b] = all[i], [c, d] = all[i + 1];
      m.face([[a, low, b], [c, low, d], [x, y + rise, z0]], [(a + c) / 2, h, (b + d) / 2 - z0]);
      m.face([[a, low, b], [c, low, d], [c * h / e, low, z0 + (d - z0) * h / e], [a * h / e, low, z0 + (b - z0) * h / e]], [0, -1, 0], 140);
    }
  }
  return m;
}

/** What holds a wall up from outside: two steps, each with a slope on it. One walks round it. `free`: it stands on a corner, and one sees its back. */
function buttress(m, put, x, h, w = 0.95, d = 1.5, free = false) {
  const step = [[d, -1.5], [d, h * 0.55], [d * 0.62, h * 0.55 + 0.7], [d * 0.62, h * 0.93], [0, h], [0, -1.5]], a = x - w / 2, b = x + w / 2;
  put(m.plan(rect(a, b, 0, d)), -1, h * 0.6);
  m.of(MAT.BRICK);
  for (let i = 0; i < 4; i++) {
    const [z0, y0] = step[i], [z1, y1] = step[i + 1];
    m.face([[a, y0, z0], [b, y0, z0], [b, y1, z1], [a, y1, z1]], [0, z0 - z1, y1 - y0]);
  }
  for (const [e, s] of [[a, -1], [b, 1]]) {
    m.face([[e, -1.5, 0], [e, -1.5, d], [e, h * 0.55, d], [e, h * 0.55 + 0.7, d * 0.62], [e, h * 0.55 + 0.7, 0]], [s, 0, 0]);
    m.face([[e, h * 0.55 + 0.7, 0], [e, h * 0.55 + 0.7, d * 0.62], [e, h * 0.93, d * 0.62], [e, h, 0]], [s, 0, 0]);
  }
  if (free) m.face([[a, -1.5, 0], [b, -1.5, 0], [b, h, 0], [a, h, 0]], [0, 0, -1]);
}

/** A window of a church: tall, pointed, with stone bars in it. */
const lancet = (x, y, w, h, o = {}) => ({ x, y, w, h, top: 'point', n: 8, deep: 0.55, rim: 0.22, plain: true, bars: [3, 3], bar: 0.12, frame: MAT.BRICK, ...o });

/**
 * A hall of brick: walls with a tall window in every bay and what holds them up
 * between, and one steep roof over all of it.
 *
 * @param {object} o `w`: how wide, `z0`, `z1`: from where to where, `y`: how high
 *   its walls are, `rise`: its roof; `apse`: the corners of its end, from left to
 *   right, if it has no gable there; `bays`, `props`: [which side, where, from
 *   what height] of every window and every buttress; `joined`: its front is
 *   against another one, and nobody sees that; `gap`: half as wide as the tower
 *   that stands in the middle of its front and has openings one sees into
 * @returns {number[][]} its plan
 */
function hall(m, put, { w, z0, z1, y, rise, apse = null, bays = [], props = [], wide = 2.5, joined = false, gap = 0 }) {
  const h = w / 2, plan = [[-h, z0], ...(apse || []), [h, z0], [h, z1], [-h, z1]], along_ = (s) => Math.abs(s.nx) > 0.99 && s.l > 4;
  const line = gap && m.fine ? [...plan.slice(0, -1), [gap, z1], [-gap, z1], plan.at(-1)] : plan;
  const hidden = (s) => s.nz > 0.9 && (joined || (gap > 0 && Math.abs(s.x) < 0.01));
  if (m.fine) {
    walls(m, line, [{
      y0: -1.6, y1: y, mat: MAT.BRICK, hide: hidden,
      own: (s) => (along_(s) ? bays.filter(([k]) => k * s.nx > 0).map(([, z, from = 2.8]) => lancet((s.z - z) * Math.round(s.nx), from, wide, y - 1.2 - from)) : apse && s.nz < 0.5 && s.l > 3 ? [lancet(0, 2.8, Math.min(wide, s.l * 0.42), y - 4.0)] : []),
    }], { bay: 60, edge: 0 });
    for (const [k, z, d = 1.5] of props) m.at(k * h, 0, z, k * 90, () => buttress(m, put, 0, y - 0.8, 0.95, d));
    if (apse) for (const s of sidesOf(line)) if (!along_(s) && s.nz < 0.5 && s.l > 3) m.at(s.x, 0, s.z, s.deg, () => buttress(m, put, s.l / 2 - 0.1, y - 0.8, 0.9, 1.0, true));
    m.of(...CLAY).run(line, [...foot(1.3, 0.25), ...cornice(y - 0.7, 0.7, 0.35, 0.2)], { only: (nx, nz, i) => !hidden({ nz, x: (line[i][0] + line[(i + 1) % line.length][0]) / 2 }) });
  } else m.of(MAT.BRICK).run(line, [[[0, -1], [0, y]]]);
  const g = [[-h, y], [h, y], [0, y + rise]];
  if (!joined && line === plan) m.of(MAT.BRICK).face(g.map(([a, b]) => [a, b, z1]), [0, 0, 1]);
  else if (!joined) for (const k of [-1, 1]) m.of(MAT.BRICK).face([[k * h, y, z1], [k * gap, y, z1], [k * gap, y + rise * (1 - gap / h), z1]], [0, 0, 1]);
  // The gable at the other end has three blind windows in it.
  if (!apse) m.at(0, 0, z0, 180, () => {
    m.face(g.map(([a, b]) => [a, b, 0]), [0, 0, 1]);
    if (m.fine) for (const k of [-1, 0, 1]) m.of(...CLAY).trim(Mason.opening({ x: k * w * 0.13, y: y + rise * 0.38, w: 1.1, h: rise * (k ? 0.26 : 0.42), top: 'point', n: 6 }), 0, [[[0, 0], [0, 0.12]], [[0, 0.12], [0.2, 0.12]], [[0.2, 0.12], [0.2, 0]]], { closed: true });
  });
  saddle(m, put, { w, z0, z1, y, rise, apse, gable: true });
  return plan;
}

/** A chapel that stands out of the side of a hall, with a gable of its own: x along that wall, z away from it. */
function chapel(m, put, { w, d, y, rise, into = 0.3, light = 1.9 }) {
  const plan = rect(-w / 2, w / 2, 0, d), out = { only: (nx, nz) => nz > -0.5 };
  if (m.fine) {
    walls(m, plan, [{ y0: -1.6, y1: y, mat: MAT.BRICK, hide: (s) => s.nz < -0.5, own: (s) => (s.nz > 0.5 ? [lancet(0, 1.6, light, y - 2.2)] : []) }], { bay: 60, edge: 0 });
    for (const k of [-1, 1]) m.at(k * (w / 2 - 0.45), 0, d, 0, () => buttress(m, put, 0, y - 0.6, 0.9, 0.7));
    m.of(...CLAY).run(plan, [...foot(1.1, 0.2), ...cornice(y - 0.6, 0.6, 0.28, 0.2)], out);
    m.trim(Mason.opening({ x: 0, y: y + 0.5, w: 1.0, h: rise * 0.5, top: 'point', n: 6 }).map(([a, b]) => [a, b]), d, [[[0, 0], [0, 0.12]], [[0, 0.12], [0.2, 0.12]], [[0.2, 0.12], [0.2, 0]]], { closed: true });
  } else m.of(MAT.BRICK).run(plan, [[[0, -1], [0, y]]], out);
  m.of(MAT.BRICK).face([[-w / 2, y, d], [w / 2, y, d], [0, y + rise, d]], [0, 0, 1]);
  // The gable stands a little higher than the roof behind it.
  const h = w / 2, t = 0.4 * Math.hypot(h, rise) / h;
  m.of(...CLAY).cutout([[-h - 0.1, y - 0.3], [-h - 0.1, y + 0.1], [0, y + rise + t], [h + 0.1, y + 0.1], [h + 0.1, y - 0.3], [0, y + rise - t * 0.4]], d - 0.3, d + 0.14);
  saddle(m, put, { w, z0: -into, z1: d - 0.1, y, rise, out: 0.1, gable: true });
  return plan;
}

/** A row of low rooms along a wall under a roof that leans on it. */
function leanTo(m, { l, d, low, high, n = 0 }) {
  m.of(MAT.BRICK).wall(-l / 2, l / 2, -1.6, low, d, m.fine ? Array.from({ length: n }, (_, i) => sash((i - (n - 1) / 2) * l / n, 1.5, 1.7, low - 2.2, { top: 'low', n: 3, rim: 0.16, sill: false })) : []);
  for (const k of [-1, 1]) m.face([[k * l / 2, -1.6, 0], [k * l / 2, -1.6, d], [k * l / 2, low, d], [k * l / 2, high, 0]], [k, 0, 0]);
  const roof = [[-l / 2 - 0.2, low - 0.1, d + 0.25], [l / 2 + 0.2, low - 0.1, d + 0.25], [l / 2 + 0.2, high, 0], [-l / 2 - 0.2, high, 0]];
  m.of(...TILES).face(roof, [0, 1, 0.5]);
  if (m.fine) m.face(roof, [0, -1, -0.5], 140);
  return rect(-l / 2, l / 2, 0, d);
}

/**
 * The Marienkirche: a hall of brick under one steep roof with a narrow choir, four
 * chapels along its south side, and in the west end of it a tower of shell
 * limestone, with the helm of copper on it that Langhans drew, who also drew the
 * Gate. About 90 m in all.
 */
function marienkirche(m, w, fine, put) {
  const y = 13, rise = 22, X = 11.7, z0 = -22.7, z1 = 40.0, S = 6.5, tz = 33.8, SHAFT = 48.8;
  const sq = (r) => rect(-r, r, tz - r, tz + r), low = sq(S), stone = { frame: MAT.SANDSTONE }, at = [13.3, 5.4, -2.6, -10.5];
  // A tower that is square up to the helm, and stands in the hall and not before it.
  if (fine) {
    const cut = walls(m, low, [
      { y0: -1.6, y1: 16.0, own: (s) => (s.nz > 0.5 ? [{ x: 0, y: 0.2, w: 3.4, h: 6.4, top: 'point', n: 10, deep: 1.3, fill: 'door', rim: 0.7 }, lancet(0, 8.0, 2.8, 7.0, stone)] : []) },
      // Either side of it the roof of the hall comes up to 23 m, and behind it to the top of this.
      { y0: 16.0, y1: 33.0, own: (s) => (s.nz < -0.5 ? [] : [-1, 1].map((k) => (s.nz > 0.5 ? lancet(k * 2.7, 20.0, 1.7, 9.4, { bars: [2, 3], ...stone }) : lancet(k * 2.7, 24.4, 1.7, 5.0, { bars: [2, 2], ...stone })))) },
      { y0: 33.0, y1: SHAFT - 1.0, own: () => [-1, 1].map((k) => lancet(k * 2.7, 35.4, 2.2, 9.2, { fill: MAT.METAL, bars: null })) },
    ], { bay: 60, edge: 0 });
    moulded(m.of(MAT.SANDSTONE), low, [foot(1.4, 0.3), band(15.7, 0.5, 0.25), band(32.7, 0.5, 0.22)], cut);
  } else m.of(MAT.SANDSTONE).run(low, [[[0, -1], [0, SHAFT - 1]]]);
  m.of(MAT.SANDSTONE).run(low, cornice(SHAFT - 1.0, 1.0, 0.7, 2.4));
  parapet(m.of(MAT.SANDSTONE), sq(S + 0.5), SHAFT, 1.2, { every: 3.4, thick: 0.35 });
  lid(m, sq(S - 0.5), SHAFT + 0.02, MAT.COPPER);
  // The helm: two open storeys of eight pillars, each with its pointed roof and
  // a ring of little spires, and the needle on top of them.
  const green = () => m.of(MAT.COPPER, DRESS.CARVED), n = 8;
  const around = (r, make) => { for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * TAU; make(Math.sin(a) * r, Math.cos(a) * r, a * 180 / Math.PI); } };
  green();
  for (const [y0, r, h] of [[SHAFT + 0.1, 4.6, 13.5], [SHAFT + 15.6, 2.9, 8.4]]) {
    m.turned(0, y0, tz, [[[0.02, -0.02, 140], [r + 0.5, 0, 160]], [[r + 0.5, 0], [r + 0.5, 0.9]], [[r + 0.5, 0.9], [r * 0.45, 1.0]]], n, { flat: true });
    if (fine) {
      m.turned(0, y0 + 0.9, tz, [[[r * 0.50, 0, 150], [r * 0.50, h - 1.5, 150]]], n, { flat: true });
      around(r, (x, z, a) => {
        m.at(x, y0, tz + z, a, () => {
          m.block(0, 0.9, 0, r * 0.17, h - 0.45, r * 0.17, { no: 'tb' });
          m.turned(0, h + 0.4, 0, [[[0.02, 0, 150], [r * 0.17, 0, 170]], [[r * 0.17, 0], [r * 0.13, r * 0.30]], [[r * 0.13, r * 0.30], [0.03, r * 1.15]]], 4, { flat: true });
        });
      });
      // Pointed arches from pillar to pillar.
      for (let i = 0; i < n; i++) m.at(0, 0, tz, i / n * 360, () => {
        const l = r * Math.sin(Math.PI / n) * 2, z = r * Math.cos(Math.PI / n), t = y0 + h - 0.2;
        m.cutout([[l / 2, t - l * 1.35], [l / 2, t], [-l / 2, t], [-l / 2, t - l * 1.35], ...Mason.opening({ x: 0, y: t - l * 1.35, w: l * 0.84, h: l * 1.1, top: 'point', n: 6 }).slice(1).concat([[-l * 0.42, t - l * 1.35]]).reverse()], z - 0.12, z + 0.12, { back: true });
        m.gable(0, t, z, { w: l, rise: l * 0.7, d: 0.5, lip: 0.1, thick: 0.14, both: true, roof: MAT.COPPER });
        green();
      });
    } else m.turned(0, y0 + 0.9, tz, [[[r, 0], [r, h - 0.9]]], n, { flat: true });
    m.turned(0, y0 + h - 0.6, tz, [[[0.02, -0.02, 140], [r + 0.12, 0, 170]], [[r + 0.12, 0, 170], [r + 0.12, 0.6]], [[r + 0.12, 0.6], [r * 0.62, 2.1]]], n, { flat: true });
  }
  m.turned(0, SHAFT + 24.0, tz, [[[2.0, 0], [2.0, 0.8]], [[2.0, 0.8], [1.0, 4.0], [0.10, 14.4]]], n, { flat: true });
  cross(m, 0, SHAFT + 38.2, tz, 3.0);
  // The hall, with a window between every two of its buttresses.
  const body = hall(m, put, {
    w: 2 * X, z0, z1, y, rise, gap: S, bays: [...at.map((z) => [-1, z]), ...[21.2, 32].flatMap((z) => [[-1, z], [1, z]]), [-1, -18.4], [1, -18.4]],
    props: [17.2, 9.3, 1.3, -6.5, -14.5, 25.6].map((z) => [-1, z]),
  });
  for (const z of at) m.at(X, 0, z, 90, () => put(m.plan(chapel(m, put, { w: 7.8, d: 7.5, y: 6.5, rise: 6.5 })), -1, 6.5));
  const c = 6.0, choir = hall(m, put, { w: 2 * c, z0: -33.2, z1: z0 + 0.1, y, rise: 12, wide: 1.8, joined: true, apse: [[-5.0, -35.6], [-2.2, -38.4], [2.0, -38.4], [4.8, -35.6]], bays: [[-1, -29.6, 6.5], [1, -29.6, 6.5]] });
  // The low room on either side of the choir.
  m.at(-c, 0, -27.6, -90, () => put(m.plan(leanTo(m, { l: 9.6, d: 5.4, low: 3.0, high: 5.4, n: 3 })), -1, 4));
  m.at(c, 0, -26.1, 90, () => put(m.plan(leanTo(m, { l: 6.6, d: 5.4, low: 3.0, high: 4.6, n: 2 })), -1, 4));
  put(m.plan(low), -1, SHAFT); put(m.plan(sq(S + 0.6)), SHAFT - 1, SHAFT + 1.2); put(m.round(0, tz, 4.5, 8), SHAFT, SHAFT + 16); put(m.round(0, tz, 2.7, 8), SHAFT + 16, SHAFT + 38);
  return { plans: [body, choir], y };
}

/**
 * The Nikolaikirche: a hall of brick as wide as it is high, round at its end, low
 * chapels along both sides of it, and at its west end a front on an old foot of
 * stone with two spires on it, put there in 1878.
 */
function nikolaikirche(m, w, fine, put) {
  const y = 18, rise = 16, X = 13.3, z0 = -22.3, z1 = 27.4, HX = 10.1, Z = 36.0, H = 36.4, STONE = 12.0, low = rect(-HX, HX, z1 - 0.2, Z);
  m.of(...CLAY).run(low, cornice(H - 0.8, 0.8, 0.45, 2));
  if (fine) {
    const cut = walls(m, low, [
      { y0: -1.6, y1: STONE, own: (s) => (s.nz > 0.5 ? [{ x: 0, y: 0.2, w: 3.0, h: 6.2, top: 'point', n: 10, deep: 1.6, fill: 'door', rim: 0.7 }] : []) },
      { y0: STONE, y1: H - 0.75, mat: MAT.BRICK, own: (s) => (Math.abs(s.nz) > 0.5
        ? [...(s.nz > 0 ? [lancet(0, 14.0, 2.8, 8.4), ...[-1, 1].map((k) => lancet(k * HX * 0.5, 14.4, 1.6, 6.8, { bars: [2, 3] }))] : []), ...[-1, 1].flatMap((k) => [-1, 1].map((q) => lancet(k * HX * 0.5 + q * 1.4, 26.0, 1.2, 7.4, { fill: MAT.METAL, bars: null })))]
        : [lancet(0, 14.4, 1.5, 6.0, { bars: [2, 3] }), ...[-1, 1].map((q) => lancet(q * 1.4, 26.0, 1.2, 7.4, { fill: MAT.METAL, bars: null }))]) },
    ], { bay: 60, edge: 0 });
    moulded(m.of(MAT.SANDSTONE), low, [foot(1.2, 0.25)], cut);
    m.of(...CLAY).run(low, [...band(STONE - 0.2, 0.5, 0.2), ...band(24.4, 0.5, 0.2)]);
  } else m.of(MAT.BRICK).run(low, [[[0, -1], [0, H - 0.8]]]);
  lid(m, inset(low, 0.3), H + 0.06, MAT.COPPER);
  // Between the two towers a gable of its own.
  m.of(MAT.BRICK).gable(0, H, Z - 0.3, { w: 6.4, rise: 3.6, d: Z - z1 - 0.8, lip: 0.3, thick: 0.34, both: true, roof: MAT.COPPER });
  for (const k of [-1, 1]) {
    const x = k * HX * 0.5, r = 4.1, z = (z1 + Z) / 2;
    // Four gables, and a needle of eight sides that stands on them.
    m.at(x, 0, z, 0, () => {
      for (let i = 0; i < 4; i++) m.at(0, 0, 0, i * 90, () => {
        m.of(MAT.BRICK).block(0, H, 0, 2 * r, 2.2, 2 * r, { no: 'btklr' });
        m.gable(0, H + 2.2, r, { w: 2 * r, rise: 4.8, d: r, lip: 0.25, thick: 0.28, roof: MAT.COPPER });
        if (fine) m.of(MAT.BRICK, DRESS.CARVED).at(0, 0, r + 0.02, 0, () => m.trim(Mason.opening({ x: 0, y: H + 0.8, w: 1.4, h: 3.8, top: 'point', n: 6 }), 0, [[[0, 0], [0, 0.10]], [[0, 0.10], [0.2, 0.10]], [[0.2, 0.10], [0.2, 0]]], { closed: true }));
      });
      m.of(MAT.COPPER, DRESS.CARVED).turned(0, H + 2.6, 0, [[[r * 0.98, 0], [r * 0.72, 6.2], [r * 0.07, 42.4]]], 8, { flat: true });
      if (fine) for (const a of [-1, 1]) for (const b of [-1, 1]) m.turned(a * (r - 0.35), H + 2.2, b * (r - 0.35), [[[0.36, 0], [0.30, 2.0]], [[0.30, 2.0], [0.03, 5.2]]], 4, { flat: true });
      cross(m, 0, H + 44.8, 0, 3.0);
    });
    put(m.plan(rect(x - r, x + r, z - r, z + r)), H, H + 2.2);
    for (const [q, a, b] of [[0.86, 2.2, 8.8], [0.62, 8.8, 18], [0.45, 18, 27], [0.29, 27, 36], [0.14, 36, 45]]) put(m.round(x, z, r * q, 8), H + a, H + b);
  }
  const at = [23.4, 16.5, 9.6, 2.7, -4.2, -11.1, -18.0], round = Array.from({ length: 6 }, (_, i) => { const a = (i + 1) / 7 * Math.PI; return [-Math.cos(a) * X, z0 - Math.sin(a) * X * 0.98]; });
  const body = hall(m, put, {
    w: 2 * X, z0, z1, y, rise, apse: round, wide: 2.7,
    bays: [...at.slice(0, 5).map((z) => [-1, z, 9.0]), ...at.slice(1, 4).map((z) => [1, z, 9.0]), [1, -11.1], [1, -18.0]],
    props: [[1, -7.6], [1, -14.6], [1, -21.6]],
  });
  m.at(-X, 0, 8.3, -90, () => put(m.plan(leanTo(m, { l: 37.8, d: 1.7, low: 5.0, high: 8.0, n: 6 })), -1, 6));
  m.at(X, 0, 6.3, 90, () => put(m.plan(leanTo(m, { l: 24.4, d: 2.2, low: 5.0, high: 8.0, n: 4 })), -1, 6));
  m.at(-X, 0, -15.9, -90, () => put(m.plan(chapel(m, put, { w: 10.4, d: 7.8, y, rise: 6, into: 5.2, light: 2.6 })), -1, y));
  m.at(X - 1.7, 0, 24.8, 90, () => put(m.plan(chapel(m, put, { w: 12.8, d: 8.2, y, rise: 6, into: 3.6, light: 2.6 })), -1, y));
  put(m.plan(low), -1, H);
  return { plans: [body], y };
}

/** Either of them, by its name. Their towers stand at the west end. */
export function church(mesh, ring, base, def) {
  const old = def.key === 'nikolaikirche';
  const { m, w, over, put, fine } = house(mesh, ring, base, def, [-1, 0], old ? 49 : 48, { short: true, axis: old ? 0 : -3.6 });
  const h = (old ? nikolaikirche : marienkirche)(m, w, fine, put);
  return { solid: h.plans.map((p) => m.plan(p)), top: base + h.y, over };
}
