// What is painted on the streets.
//
// A main street has a line between every two of its lanes, and two unbroken ones
// between those that go one way and those that go the other as soon as there are
// four of them. A quiet one has none: a zone of 30 km/h is not allowed any. And
// where another main street comes across the lines stop, with a bar over the lanes
// of whoever has to wait there.
//
// The shader draws them (asphalt in src/shaders/world.js). What it needs to know
// is one byte: LINES in src/shared/constants.js.

import { LINES } from '../src/shared/constants.js';

const LINED = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary']);
const YES = new Set(['yes', '1', '-1', 'true']);
const RAD = Math.PI / 180;

/** A main street, and one with a surface that takes paint. */
export const isLined = (tags) => LINED.has(String(tags.highway).replace('_link', '')) && !/cobble|sett|paving|gravel|grass|ground/.test(tags.surface || '');

/** How many lanes it has, and whether all of them go the same way. */
export function lanesOf(tags, width) {
  const one = YES.has(tags.oneway) || tags.junction === 'roundabout' || (tags.highway === 'motorway' && tags.oneway !== 'no');
  const told = parseInt(tags.lanes, 10);
  let n = told > 0 && told < 13 ? told : one ? Math.max(1, Math.round(width / 3.5)) : 2 * Math.max(1, Math.round(width / 7));
  // Nobody paints lanes a lorry does not fit in.
  while (n > 1 && width / n < 2.6) n--;
  return { n, one };
}

/** The byte for a stretch of it that nothing comes across. */
export function linesOf(tags, width) {
  const { n, one } = lanesOf(tags, width);
  return n | (one ? LINES.ONE_WAY : 0);
}

const length = (line) => { let l = 0; for (let i = 1; i < line.length; i++) l += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]); return l; };

/** How far it is from a place to a piece of a line. */
function away(x, z, s) {
  const t = Math.max(0, Math.min(s.l, (x - s.x) * s.dx + (z - s.z) * s.dz));
  return Math.hypot(x - s.x - s.dx * t, z - s.z - s.dz * t);
}

/**
 * Where other streets come across.
 *
 * @param {{line: number[][], half: number}[]} streets the ones with lines on them
 * @param {object} o `turn`: a street that leaves at less than this many degrees goes
 *   along with it and not across, `more`: how far before the other one the lines
 *   stop, `least`: a stretch between two crossings shorter than this has none
 * @returns {number[][][]} for each of them from where to where, in metres along it
 */
export function crossings(streets, { turn = 25, more = 2, least = 14 } = {}) {
  const CELL = 40, cells = new Map(), ends = new Map(), sine = Math.sin(turn * RAD);
  const near = (x, z) => `${Math.round(x)},${Math.round(z)}`;
  streets.forEach(({ line, half }, who) => {
    for (const p of [line[0], line[line.length - 1]]) ends.set(near(...p), (ends.get(near(...p)) || 0) + 1);
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
      if (l < 0.01) continue;
      const s = { who, x: a[0], z: a[1], dx: dx / l, dz: dz / l, l, reach: half + more, ends: [i === 1 && a, i === line.length - 1 && b].filter(Boolean) };
      const r = s.reach + 1;
      for (let i = Math.floor((Math.min(a[0], b[0]) - r) / CELL); i <= (Math.max(a[0], b[0]) + r) / CELL; i++) {
        for (let j = Math.floor((Math.min(a[1], b[1]) - r) / CELL); j <= (Math.max(a[1], b[1]) + r) / CELL; j++) {
          const k = i * 65536 + j;
          if (!cells.has(k)) cells.set(k, []);
          cells.get(k).push(s);
        }
      }
    }
  });
  return streets.map(({ line }, who) => {
    const mine = [line[0], line[line.length - 1]];
    const met = (x, z, dx, dz) => (cells.get(Math.floor(x / CELL) * 65536 + Math.floor(z / CELL)) || []).some((s) => {
      if (s.who === who || Math.abs(s.dx * dz - s.dz * dx) < sine || away(x, z, s) >= s.reach) return false;
      // Two pieces of one street that end where the other begins are a bend in it, unless there is a third.
      return !s.ends.some((e) => ends.get(near(...e)) === 2 && mine.some((m) => Math.hypot(m[0] - e[0], m[1] - e[1]) < 0.5));
    });
    const out = [];
    let run = 0, open = null;
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < 0.01) continue;
      const dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, at = (t) => met(a[0] + dx * t, a[1] + dz * t, dx, dz), n = Math.ceil(l);
      let was = at(0);
      if (was !== (open !== null)) { if (was) open = run; else { out.push([open, run]); open = null; } }
      for (let k = 1; k <= n; k++) {
        const t = k / n * l, is = at(t);
        if (is === was) continue;
        let lo = (k - 1) / n * l, hi = t;
        for (let q = 0; q < 6; q++) { const m = (lo + hi) / 2; if (at(m) === was) lo = m; else hi = m; }
        if (is) open = run + hi; else { out.push([open, run + hi]); open = null; }
        was = is;
      }
      run += l;
    }
    if (open !== null) out.push([open, run]);
    // What is left between two of them, if it is not worth painting.
    const all = [];
    for (const z of out) { const last = all[all.length - 1]; if (last && z[0] - last[1] < least) last[1] = z[1]; else all.push([...z]); }
    return all;
  });
}

/**
 * The byte along a street, piece by piece: from where on it is which.
 * @param {number} said from linesOf
 * @param {number[][]} zones from crossings
 * @param {number[][]} line
 * @returns {number[][]} [from, byte] each, the first one from 0
 */
export function stretches(said, zones, line) {
  const L = length(line), one = said & LINES.ONE_WAY, BAR = 0.5, out = [];
  // Whoever goes along it comes to a crossing at its near end, whoever comes the other way at its far one.
  const put = (at, code) => { const last = out[out.length - 1]; if (last && at - last[0] < 0.05) last[1] = code; else if (!last || last[1] !== code) out.push([at, code]); };
  put(0, said);
  for (const [from, to] of zones) {
    if (from > BAR + 1) put(from - BAR, said | LINES.STOP_RIGHT | (one ? LINES.STOP_LEFT : 0));
    put(from, 0);
    if (to >= L - 0.05) break;
    if (!one && to < L - BAR - 1) { put(to, said | LINES.STOP_LEFT); put(to + BAR, said); } else put(to, said);
  }
  return out;
}
