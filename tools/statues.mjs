// What was sculpted, cast or beaten into shape, where tools/masonry.mjs is what
// was cut to a plan: the horses of the quadriga, both Victorias, the reliefs.
//
// They are made of the same clay as the people in the street
// (src/render/sculpt.js), with a net fine enough for a fetlock, and then
// brought down to as many triangles as they are worth from where one ever gets
// to see them (tools/thin.mjs). Which way each corner looks and how much sky it
// sees is asked of the clay and not of the triangles, so a horse of a thousand
// of them is still round. Everything is made once in the life of the program.
//
// All of it looks along z with its feet on the ground, in metres, and living
// things are the size they are when alive.

import { Piece, turn } from '../src/render/sculpt.js';
import { thin } from './thin.mjs';

const kept = new Map();

/**
 * @param {string} name what it is kept under, with everything in it that makes one
 *   unlike the next: how big it is and how many triangles it may have as well
 * @param {() => Piece} make
 * @param {number} cell how fine the net on it is, in metres
 * @param {number} most how many triangles it may have in the end
 * @param {object} o `back`: whatever lies further back than this is in the wall
 * @returns {{v: number[], n: number[], i: number[], ao: number[]}}
 */
function carve(name, make, cell, most, o = {}) {
  const had = kept.get(name);
  if (had) return had;
  const p = make();
  let net = p.net(cell);
  if (o.back !== undefined) {
    const i = [];
    for (let k = 0; k < net.i.length; k += 3) {
      if ([0, 1, 2].some((j) => net.v[net.i[k + j] * 3 + 2] > o.back)) i.push(net.i[k], net.i[k + 1], net.i[k + 2]);
    }
    net = { v: net.v, i };
  }
  net = thin(net, most);
  const e = cell * 0.4, { lo, hi } = p.bounds();
  const size = Math.min(1.2, Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]));
  const n = [], ao = [];
  for (let k = 0; k < net.v.length; k += 3) {
    const x = net.v[k], y = net.v[k + 1], z = net.v[k + 2];
    const a = p.far(x + e, y - e, z - e), b = p.far(x - e, y - e, z + e), c = p.far(x - e, y + e, z - e), d = p.far(x + e, y + e, z + e);
    let nx = a - b - c + d, ny = -a - b + c + d, nz = -a + b - c + d;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    n.push(nx, ny, nz);
    // What else of it is in the way, looking straight out: that is a fold.
    let dark = 0;
    for (const t of [0.04, 0.10, 0.20]) {
      const h = size * t;
      dark += Math.max(0, h - p.far(x + nx * h, y + ny * h, z + nz * h)) / h;
    }
    ao.push(Math.round(255 * Math.max(0.35, 1 - dark * 0.32)));
  }
  const it = creased({ v: net.v, n, i: net.i, ao });
  kept.set(name, it);
  return it;
}

/**
 * Where a triangle looks quite another way than the clay does at one of its
 * corners there is an edge, and it gets a corner of its own there: otherwise
 * the wall behind a figure is shaded as if it were part of the figure.
 */
function creased(it, soft = 0.80) {
  const { v, n, i, ao } = it, own = new Map();
  for (let k = 0; k < i.length; k += 3) {
    const [a, b, c] = [i[k] * 3, i[k + 1] * 3, i[k + 2] * 3];
    const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
    let x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx;
    const l = Math.hypot(x, y, z);
    if (l < 1e-12) continue;
    x /= l; y /= l; z /= l;
    for (let j = 0; j < 3; j++) {
      const q = i[k + j];
      if (n[q * 3] * x + n[q * 3 + 1] * y + n[q * 3 + 2] * z > soft) continue;
      const key = `${q} ${Math.round(x * 5)} ${Math.round(y * 5)} ${Math.round(z * 5)}`;
      let to = own.get(key);
      if (to === undefined) {
        to = v.length / 3;
        v.push(v[q * 3], v[q * 3 + 1], v[q * 3 + 2]); n.push(x, y, z); ao.push(ao[q]);
        own.set(key, to);
      }
      i[k + j] = to;
    }
  }
  return it;
}

/** Several of them as one. */
function together(name, ...parts) {
  const had = kept.get(name);
  if (had) return had;
  const it = { v: [], n: [], i: [], ao: [] };
  for (const p of parts) {
    const base = it.v.length / 3;
    for (const x of p.v) it.v.push(x);
    for (const x of p.n) it.n.push(x);
    for (const x of p.ao) it.ao.push(x);
    for (const x of p.i) it.i.push(base + x);
  }
  kept.set(name, it);
  return it;
}

/** The other hand of it. */
function mirrored(p) {
  const f = (list) => list.map((x, k) => (k % 3 === 0 ? -x : x));
  const i = [];
  for (let k = 0; k < p.i.length; k += 3) i.push(p.i[k], p.i[k + 2], p.i[k + 1]);
  return { v: f(p.v), n: f(p.n), ao: p.ao, i };
}

// --- horses -----------------------------------------------------------------

/**
 * A horse stepping out, one foreleg lifted, a metre and sixty at the withers.
 * @param {number} look how far it has turned its head, in degrees towards +x
 * @param {number} lifted the side of the leg that is up
 */
function horseClay(look, lifted) {
  const p = new Piece('horse');
  p.limb([0, 1.23, 0.40], [0, 1.26, -0.44], 0.30, 0.285);
  p.egg([0, 1.11, 0.04], [0.29, 0.29, 0.56], { k: 0.10 });
  p.egg([0, 1.36, 0.36], [0.15, 0.24, 0.26], { k: 0.14 });
  p.egg([0, 1.19, 0.54], [0.25, 0.32, 0.25], { k: 0.10 });
  for (const s of [-1, 1]) {
    p.egg([s * 0.11, 1.15, 0.70], [0.12, 0.17, 0.10], { k: 0.05 });
    p.egg([s * 0.12, 1.31, -0.62], [0.19, 0.27, 0.34], { k: 0.07 });
  }
  // The neck goes up in a bow and turns as it goes.
  const at = (y, z, r, t) => {
    const a = look * t * Math.PI / 180, d = z - 0.45;
    return [Math.sin(a) * d, y, 0.45 + Math.cos(a) * d, r];
  };
  p.chain([at(1.34, 0.50, 0.285, 0), at(1.59, 0.73, 0.24, 0.35), at(1.83, 0.90, 0.19, 0.7), at(1.99, 0.98, 0.145, 1)], { wide: 0.66, k: 0.09 });
  // Its head is two fifths as long as it is high at the withers.
  const poll = at(2.02, 1.00, 0, 1), nose = at(1.59, 1.42, 0, 1.12), jaw = at(1.84, 1.10, 0, 1);
  p.limb(poll, nose, 0.138, 0.088, { wide: 0.76, k: 0.05 });
  p.egg(jaw, [0.090, 0.165, 0.155], { k: 0.05, turn: turn(0, look, 0) });
  p.egg(at(1.58, 1.44, 0, 1.12), [0.072, 0.088, 0.086], { k: 0.03, turn: turn(0, look, 0) });
  const c = Math.cos(look * Math.PI / 180), d = Math.sin(look * Math.PI / 180);
  for (const s of [-1, 1]) {
    p.limb([poll[0] + s * 0.064 * c, 2.12, poll[2] - s * 0.064 * d - 0.03], [poll[0] + s * 0.074 * c, 2.28, poll[2] - s * 0.074 * d], 0.040, 0.012, { k: 0.015 });
  }
  // The mane stands up, cropped, the way the old bronzes have it.
  p.chain([at(1.50, 0.29, 0.10, 0), at(1.73, 0.47, 0.13, 0.3), at(1.96, 0.66, 0.125, 0.65), at(2.15, 0.86, 0.08, 1)], { wide: 0.32, k: 0.03 });
  p.chain([[0, 1.45, -0.90, 0.075], [0, 1.40, -1.08, 0.10], [0, 1.06, -1.24, 0.12], [0, 0.66, -1.26, 0.085], [0, 0.44, -1.18, 0.03]], { k: 0.04 });
  for (const s of [-1, 1]) {
    // One hind leg under it, the other pushing.
    const b = s === lifted ? 0.16 : -0.10;
    p.limb([s * 0.17, 1.20, -0.62], [s * 0.185, 0.92, -0.50 + b * 0.4], 0.205, 0.125, { k: 0.08 });
    p.chain([[s * 0.185, 0.92, -0.50 + b * 0.4, 0.12], [s * 0.175, 0.56, -0.84 + b * 0.8, 0.066], [s * 0.17, 0.22, -0.78 + b * 1.1, 0.043], [s * 0.17, 0.10, -0.72 + b * 1.1, 0.05]], { k: 0.05 });
    p.limb([s * 0.17, 0.10, -0.71 + b * 1.1], [s * 0.17, 0.035, -0.68 + b * 1.1], 0.06, 0.075, { k: 0.015 });
    p.limb([s * 0.17, 1.28, 0.56], [s * 0.175, 0.96, 0.48], 0.165, 0.10, { k: 0.08 });
    if (s === lifted) {
      p.chain([[s * 0.175, 0.98, 0.50, 0.10], [s * 0.16, 0.90, 0.92, 0.068], [s * 0.155, 0.57, 0.82, 0.043], [s * 0.155, 0.47, 0.75, 0.05]], { k: 0.05 });
      p.limb([s * 0.155, 0.47, 0.75], [s * 0.155, 0.405, 0.69], 0.06, 0.072, { k: 0.015 });
    } else {
      p.chain([[s * 0.175, 0.96, 0.48, 0.10], [s * 0.16, 0.56, 0.52, 0.066], [s * 0.155, 0.21, 0.49, 0.043], [s * 0.155, 0.10, 0.54, 0.05]], { k: 0.05 });
      p.limb([s * 0.155, 0.10, 0.55], [s * 0.155, 0.035, 0.58], 0.06, 0.075, { k: 0.015 });
    }
  }
  // What it pulls with: a band round its neck and one round its belly.
  p.ring([0, 1.22, 0.20], 0.312, 0.022, { turn: turn(90, 0, 0), tall: 2.6, k: 0.012 });
  p.ring([0, 1.40, 0.46], 0.285, 0.026, { turn: turn(58, 0, 0), tall: 2.2, wide: 0.90, k: 0.012 });
  return p;
}

export const horse = (look, lifted, most = 1300) => carve(`horse ${look} ${lifted} ${most}`, () => horseClay(look, lifted), 0.030, most);

/** Four abreast, and the two on the outside look away from the rest. */
export function team(most) {
  return [horse(-26, -1, most), horse(-9, 1, most), horse(12, -1, most), horse(28, 1, most)];
}

// --- women with wings -------------------------------------------------------

/**
 * A woman in a long gown that the wind is in, a metre and seventy eight.
 * @param {object} o `right` and `left`: elbow and hand, of the arm on -x and on +x;
 *   `helmet`; `slim`: fewer folds, for one of many
 */
function womanClay({ right, left, helmet = false, step = 1, folds = 15, sway = 0 }) {
  const p = new Piece('woman');
  p.limb([0, 0.06, -0.02], [0, 1.0, 0], 0.27, 0.150, { wide: 1.12, deep: 0.92 });
  p.egg([0, 0.13, -0.17], [0.30, 0.15, 0.26], { k: 0.14 });
  // The leg she steps out with shows through the cloth.
  p.chain([[step * 0.085, 0.92, 0.03, 0.105], [step * 0.115, 0.50, 0.19, 0.085], [step * 0.11, 0.10, 0.13, 0.062]], { k: 0.06 });
  p.egg([step * 0.11, 0.035, 0.22], [0.045, 0.04, 0.11], { k: 0.03 });
  for (let i = 0; i < folds; i++) {
    const a = (i + 0.5) / folds * Math.PI * 2, c = Math.sin(a), d = Math.cos(a);
    if (d > 0.55 && c * step > -0.15) continue;
    const w = 0.85 + 0.3 * ((i * 7) % 5) / 5;
    p.chain([[c * 0.145, 1.0, d * 0.125, 0.018], [c * 0.225 + sway * 0.02, 0.55, d * 0.21 - 0.02, 0.028 * w], [c * 0.315 * w + sway * 0.05, 0.04, d * 0.29 * w - 0.07, 0.036 * w]], { k: 0.028 });
  }
  // The upper part of the gown falls over the belt.
  p.limb([0, 0.86, 0], [0, 1.12, 0], 0.205, 0.140, { wide: 1.08, deep: 0.88, k: 0.012 });
  p.ring([0, 1.125, 0], 0.137, 0.014, { wide: 1.08, deep: 0.9, k: 0.006 });
  p.limb([0, 1.13, 0], [0, 1.36, -0.005], 0.132, 0.150, { wide: 1.10, deep: 0.80, k: 0.02 });
  for (const s of [-1, 1]) p.ball([s * 0.072, 1.295, 0.085], 0.068, { k: 0.035 });
  p.limb([-0.165, 1.425, -0.01], [0.165, 1.425, -0.01], 0.062, 0.062, { k: 0.05 });
  p.limb([0, 1.42, -0.01], [0, 1.56, 0.01], 0.056, 0.050, { k: 0.03 });
  p.egg([0, 1.655, 0.03], [0.073, 0.105, 0.090], { k: 0.015 });
  p.egg([0, 1.645, 0.118], [0.013, 0.022, 0.016], { k: 0.012 });
  if (helmet) {
    p.egg([0, 1.715, 0.005], [0.094, 0.082, 0.118], { k: 0.008 });
    p.ring([0, 1.692, 0.005], 0.096, 0.012, { deep: 1.24, k: 0.006 });
    for (const s of [-1, 1]) p.limb([s * 0.080, 1.735, -0.01], [s * 0.115, 1.93, -0.09], 0.044, 0.018, { deep: 1.0, wide: 0.45, k: 0.01 });
  } else {
    p.egg([0, 1.69, -0.012], [0.086, 0.086, 0.100], { k: 0.012 });
    p.ball([0, 1.665, -0.115], 0.046, { k: 0.02 });
  }
  p.slab([0, -0.5, 0], [1, 0.5, 1], { cut: true });
  for (const [s, arm] of [[-1, right], [1, left]]) {
    if (!arm) continue;
    const [e, h] = arm;
    p.chain([[s * 0.185, 1.42, -0.01, 0.056], [...e, 0.043], [...h, 0.030]], { k: 0.025 });
    p.ball(h, 0.040, { k: 0.015 });
  }
  return p;
}

/**
 * One wing, the one on +x: a bone with three rows of feathers on it, each of
 * them bent along its quill, from the ones hanging down at her side to the ones
 * that point up and away. They lie over each other the way tiles do.
 * @param {number} open how wide it is spread
 */
function wing(open) {
  const name = `wing ${open}`, had = kept.get(name);
  if (had) return had;
  const it = { v: [], n: [], i: [], ao: [] };
  const lean = (x, y, z) => [x * open, y, -0.12 - x * 0.20 + z];
  const bone = [[0.06, 1.28, 0.055], [0.17, 1.56, 0.062], [0.31, 1.86, 0.050], [0.42, 2.04, 0.022]];
  const along = (t) => { const k = Math.min(2, Math.floor(t * 3)), f = t * 3 - k, a = bone[k], b = bone[k + 1]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; };
  const face = (a, b, c, d, shade) => {
    // Seen from both sides, and round across the quill: the normals say so.
    for (const f of [1, -1]) {
      const o = it.v.length / 3;
      for (const [p, side] of [[a, -1], [b, 0], [c, 0], [d, -1]]) {
        it.v.push(p[0], p[1], p[2] + (side || f > 0 ? 0 : -0.016));
        const nx = side * p[3] * 0.5 * f, ny = side * p[4] * 0.5 * f, l = Math.hypot(nx, ny, 1);
        it.n.push(nx / l * f, ny / l * f, f / l);
        it.ao.push(shade);
      }
      const turn = ((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) * f > 0;
      if (turn) it.i.push(o, o + 1, o + 2, o, o + 2, o + 3); else it.i.push(o, o + 2, o + 1, o, o + 3, o + 2);
    }
  };
  for (const [n, long, wide, lift, shade] of [[11, 1, 0.082, -0.030, 235], [9, 0.62, 0.085, -0.004, 245], [7, 0.32, 0.080, 0.026, 255]]) {
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), [x, y] = along(0.04 + t * 0.96);
      const a = (-98 + 152 * Math.pow(t, 1.25)) * Math.PI / 180, l = (0.50 + 0.36 * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.62)) * long;
      // Along it, and across it; and it bends outwards towards its tip.
      const row = [[0, 0.55], [0.45, 1], [0.86, 0.84], [1, 0.10]].map(([u, w]) => {
        const q = a + 0.24 * u, cx = x + Math.cos((a + q) / 2) * l * u, cy = y + Math.sin((a + q) / 2) * l * u, z = lift + i * 0.004 - u * 0.03;
        const sx = -Math.sin(q), sy = Math.cos(q), half = wide * w * (0.55 + 0.45 * Math.min(1, long + 0.4)) * 0.62;
        return [-1, 0, 1].map((k) => [...lean(cx + sx * half * k, cy + sy * half * k, z + (k ? -0.012 : 0)), sx * k, sy * k]);
      });
      for (let k = 0; k + 1 < row.length; k++) {
        const [a0, m0, b0] = row[k], [a1, m1, b1] = row[k + 1];
        const flip = (p) => [p[0], p[1], p[2], -p[3], -p[4]];
        face(flip(a0), m0, m1, flip(a1), shade);
        face(flip(b0), m0, m1, flip(b1), shade);
      }
    }
  }
  const arm = carve(`${name} bone`, () => {
    const p = new Piece('wing');
    return p.chain(bone.map(([x, y, r]) => [...lean(x, y, 0), r]), { k: 0.02 });
  }, 0.026, 90);
  return together(name, it, arm);
}

/** The same wing for whoever is so far away that it is a shape and no feathers. */
function sail(open) {
  const line = [[0.05, 1.18], [0.20, 0.72], [0.62, 0.84], [1.02, 1.25], [1.12, 1.75], [0.95, 2.55], [0.40, 2.0], [0.10, 1.45]].map(([x, y]) => [x * open, y, -0.14 - x * 0.2]);
  const it = { v: [], n: [], i: [], ao: [] };
  for (const f of [1, -1]) {
    const o = it.v.length / 3;
    for (const p of line) { it.v.push(...p); it.n.push(0, 0, f); it.ao.push(240); }
    for (let k = 1; k + 1 < line.length; k++) it.i.push(...(f > 0 ? [o, o + k, o + k + 1] : [o, o + k + 1, o + k]));
  }
  return it;
}

function winged(name, o, open, most) {
  const far = most < 500, w = far ? sail(open) : wing(open);
  return together(`${name} ${most}`, carve(`${name} body ${most}`, () => womanClay(o), far ? 0.045 : 0.022, most), w, mirrored(w));
}

/** She who drives the four horses of the Gate: the staff in her right hand, the reins in her left. */
export const driver = (most = 1200) => winged('driver', {
  right: [[-0.33, 1.20, 0.10], [-0.36, 1.34, 0.34]], left: [[0.31, 1.17, 0.08], [0.21, 1.17, 0.36]], step: 1,
}, 1, most);
export const DRIVER_HAND = [-0.36, 0.345];

/** Apollo on the Konzerthaus, in a robe like hers and with no wings: those his griffins have. */
export const apollo = (most = 800) => carve(`apollo ${most}`, () => womanClay({
  right: [[-0.33, 1.20, 0.10], [-0.36, 1.34, 0.34]], left: [[0.31, 1.17, 0.08], [0.21, 1.17, 0.36]], step: 1, folds: 9,
}), 0.030, most);

/** One of them. To whoever stands in front of the house it is a horse with an eagle's wings folded up and back. */
export function griffin(look, lifted, most = 700) {
  const c = Math.cos(1.05), s = Math.sin(1.05), w = wing(0.9);
  const back = (list, x, y, z) => list.map((q, k) => { const i = k - k % 3, a = list[i], b = list[i + 2]; return k % 3 === 0 ? a * c + b * s + x : k % 3 === 1 ? q + y : b * c - a * s + z; });
  const one = { v: back(w.v, 0.10, 0.12, 0.42), n: back(w.n, 0, 0, 0), i: w.i, ao: w.ao };
  return together(`griffin ${look} ${lifted} ${most}`, horse(look, lifted, most), one, mirrored(one));
}

/** Drake's Victoria: the laurel held up in her right hand, a standard in her left, the eagle on her helmet. */
export const goldelse = (most = 1900) => winged('goldelse', {
  right: [[-0.37, 1.56, 0.08], [-0.45, 1.86, 0.20]], left: [[0.35, 1.24, 0.03], [0.44, 1.18, 0.27]], helmet: true, step: 1, folds: 17, sway: 1,
}, 1.2, most);
export const GOLDELSE_HANDS = { wreath: [-0.45, 1.86, 0.20], staff: [0.44, 1.18, 0.27] };

/** The eagle on the Gate's staff, wings out: half a metre of him, and a crown. */
export const eagle = (most = 220) => carve(`eagle ${most}`, () => {
  const p = new Piece('eagle');
  p.egg([0, 0.25, 0], [0.085, 0.17, 0.08]);
  p.limb([0, 0.36, 0.01], [0, 0.47, 0.03], 0.055, 0.042, { k: 0.03 });
  p.limb([0, 0.485, 0.05], [0, 0.465, 0.12], 0.030, 0.008, { k: 0.015 });
  p.slab([0, 0.05, -0.02], [0.075, 0.09, 0.016], { taper: -0.5, k: 0.03 });
  for (const s of [-1, 1]) {
    p.chain([[s * 0.05, 0.33, 0, 0.05], [s * 0.22, 0.46, -0.02, 0.04], [s * 0.36, 0.50, -0.03, 0.018]], { k: 0.02, deep: 0.5 });
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      p.limb([s * (0.10 + t * 0.24), 0.37 + t * 0.12, -0.02], [s * (0.14 + t * 0.34), 0.08 + t * 0.24, -0.03], 0.042, 0.020, { deep: 0.3, k: 0.006 });
    }
  }
  p.limb([0, 0.52, 0.03], [0, 0.565, 0.03], 0.034, 0.050, { k: 0.01 });
  p.ball([0, 0.61, 0.03], 0.030, { k: 0.02 });
  return p;
}, 0.016, most);

// --- reliefs ----------------------------------------------------------------

/** Somebody in a relief: standing at x, so tall, turned a little, doing something with both arms. */
function somebody(p, x, y, h, { lean = 0, gown = true, arms = [[-0.3, 0.1], [0.3, 0.1]], stride = 0.1, child = false } = {}) {
  const s = h / 1.7, k = 0.05 * s, X = (a, b) => x + a * s + lean * (b / 1.7) * s, q = (a, b, c) => [X(a, b), y + b * s, c * s];
  const head = child ? 0.125 : 0.10;
  if (gown) {
    p.limb(q(0, 0.03, 0), q(0, 0.95, 0.02), 0.24 * s, 0.13 * s, { deep: 0.72, k });
    p.chain([[...q(stride, 0.90, 0.09), 0.09 * s], [...q(stride * 1.6, 0.45, 0.15), 0.07 * s], [...q(stride * 1.4, 0.04, 0.12), 0.05 * s]], { k });
    for (const a of [-0.17, -0.09, 0.02]) p.limb(q(a * 0.6, 0.9, 0.10), q(a * 1.35, 0.04, 0.13), 0.018 * s, 0.032 * s, { k: 0.02 * s });
  } else {
    for (const d of [-1, 1]) p.chain([[...q(d * 0.07, 0.88, 0.06), 0.095 * s], [...q(d * (0.10 + stride), 0.46, 0.09), 0.065 * s], [...q(d * (0.09 + stride * 1.7), 0.05, 0.06), 0.045 * s]], { k });
  }
  p.limb(q(0, 0.95, 0.04), q(0, 1.32, 0.05), 0.13 * s, 0.155 * s, { deep: 0.75, k });
  p.limb(q(0, 1.36, 0.06), q(0, 1.50, 0.08), 0.05 * s, 0.045 * s, { k });
  p.egg(q(0, 1.58, 0.10), [head * 0.82 * s, head * 1.1 * s, head * s], { k: k * 0.4 });
  arms.forEach(([dx, dy], i) => {
    const d = i ? 1 : -1;
    p.chain([[...q(d * 0.17, 1.36, 0.06), 0.052 * s], [...q(d * 0.17 + dx * 0.5, 1.16 + dy * 0.5, 0.13), 0.042 * s], [...q(d * 0.10 + dx, 1.12 + dy, 0.13), 0.032 * s]], { k: k * 0.5 });
  });
}

/** The Triumph of Peace on the attic of the Gate: her chariot in the middle, and those who go along with it. */
export const triumph = (w, h, most = 2600) => carve(`triumph ${w} ${h} ${most}`, () => {
  const p = new Piece('relief'), tall = h * 0.80;
  p.slab([0, h / 2, -0.10], [w / 2, h / 2, 0.10], { round: 0.004 });
  // Peace herself, standing, and what she stands on.
  const c = w * 0.06;
  p.ring([c, 0.42, 0.10], 0.33, 0.040, { turn: turn(90, 0, 0), k: 0.02 });
  p.ball([c, 0.42, 0.12], 0.075, { k: 0.02 });
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 4; p.limb([c - Math.cos(a) * 0.32, 0.42 - Math.sin(a) * 0.32, 0.09], [c + Math.cos(a) * 0.32, 0.42 + Math.sin(a) * 0.32, 0.09], 0.024, 0.024, { k: 0.01 }); }
  p.slab([c + 0.10, 0.62, 0.05], [0.52, 0.10, 0.13], { round: 0.05, k: 0.03 });
  p.limb([c - 0.45, 0.60, 0.09], [c - 0.52, 1.10, 0.09], 0.07, 0.05, { k: 0.04 });
  somebody(p, c + 0.08, 0.70, h * 0.68, { arms: [[-0.42, 0.34], [0.30, 0.12]], lean: -0.05 });
  // Children pull it.
  for (let i = 0; i < 4; i++) {
    somebody(p, c - 1.05 - i * 0.50, 0.03, h * (0.50 + (i % 2) * 0.05), { gown: false, child: true, stride: 0.12, lean: -0.16, arms: [[-0.34, 0.16 + (i % 2) * 0.2], [0.20, -0.02]] });
  }
  p.chain([[c - 0.6, 0.72, 0.10, 0.030], [c - 1.7, 0.80, 0.14, 0.030], [c - 2.75, 0.78, 0.12, 0.030]], { k: 0.02 });
  const from = c - 3.35, left = Math.floor((from + w / 2 - 0.3) / 0.72);
  for (let i = 0; i < left; i++) {
    const t = i * 5 % 7;
    somebody(p, from - i * 0.72, 0.03, tall * (0.94 + (t % 3) * 0.03), { lean: [-0.05, 0.06, 0, -0.08][t % 4], stride: [0.09, -0.08, 0.05][t % 3], gown: t !== 4, arms: [[[-0.30, 0.34], [-0.20, -0.20], [-0.40, 0.10]][t % 3], [[0.26, 0.05], [0.16, -0.24], [0.36, 0.30]][(t + 1) % 3]] });
  }
  const back = c + 1.00, right = Math.floor((w / 2 - 0.3 - back) / 0.72);
  for (let i = 0; i <= right; i++) {
    const t = (i * 3 + 2) % 7;
    if (i % 4 === 2) somebody(p, back + i * 0.72, 0.03, h * 0.54, { gown: false, child: true, lean: -0.1, arms: [[-0.26, 0.24], [0.22, 0.05]] });
    else somebody(p, back + i * 0.72, 0.03, tall * (0.94 + (t % 3) * 0.03), { lean: [-0.10, -0.03, 0.05][t % 3], stride: [-0.09, 0.07, -0.06][t % 3], arms: [[[-0.36, 0.22], [-0.18, -0.22], [-0.30, 0.42]][t % 3], [[0.30, 0.18], [0.14, -0.22], [0.24, 0.02]][(t + 2) % 3]] });
  }
  p.slab([0, -0.5, 0], [w, 0.5, 1], { cut: true });
  return p;
}, 0.042, most, { back: -0.03 });

/** Centaurs and men, on the metopes: three of the sixteen quarrels, and the other hand of each. */
export const quarrel = (which, w, h, most = 210) => carve(`quarrel ${which} ${w} ${h} ${most}`, () => {
  const p = new Piece('metope'), s = h / 1.2;
  p.slab([0, h / 2, -0.10], [w / 2, h / 2, 0.10], { round: 0.004 });
  const q = (x, y, z, r) => [x * s, y * s, z * s, r * s], P = (x, y, z) => [x * s, y * s, z * s];
  const up = [0, 0.10, -0.03][which], man = [0.30, 0.33, 0.27][which];
  // Half of him is a horse.
  p.limb(P(-0.38, 0.46, 0.07), P(-0.06, 0.50 + up, 0.09), 0.115 * s, 0.12 * s, { k: 0.04 });
  p.chain([q(-0.40, 0.42, 0.08, 0.07), q(-0.44, 0.24, 0.07, 0.04), q(-0.39, 0.05, 0.07, 0.03)], { k: 0.03 });
  p.chain([q(-0.32, 0.38, 0.10, 0.06), q(-0.30, 0.22, 0.10, 0.04), q(-0.26, 0.05, 0.08, 0.03)], { k: 0.03 });
  p.chain([q(-0.04, 0.42 + up, 0.10, 0.06), q(0.05, 0.26 + up, 0.11, 0.038), q(-0.02, 0.10 + up * 1.4, 0.09, 0.028)], { k: 0.03 });
  p.chain([q(-0.03, 0.46 + up, 0.11, 0.055), q(0.13, 0.36 + up, 0.12, 0.036), q(0.12, 0.20 + up * 1.6, 0.10, 0.028)], { k: 0.03 });
  p.chain([q(-0.46, 0.50, 0.06, 0.04), q(-0.50, 0.36, 0.06, 0.03)], { k: 0.02 });
  p.limb(P(-0.03, 0.56 + up, 0.10), P(0.0, 0.80 + up * 0.8, 0.11), 0.095 * s, 0.11 * s, { k: 0.05 });
  p.ball(P(0.02, 0.97 + up * 0.6, 0.12), 0.068 * s, { k: 0.02 });
  p.chain([q(0.06, 0.84 + up * 0.8, 0.12, 0.045), q(0.17, 0.90, 0.13, 0.035), q(man - 0.03, 0.80, 0.13, 0.03)], { k: 0.02 });
  p.chain([q(-0.08, 0.84 + up * 0.8, 0.11, 0.045), q(-0.22, 0.98, 0.11, 0.035), q(-0.14, 1.08, 0.11, 0.03)], { k: 0.02 });
  // And the other half of the quarrel.
  p.limb(P(man, 0.52, 0.09), P(man - 0.02, 0.78, 0.10), 0.075 * s, 0.10 * s, { k: 0.04 });
  p.ball(P(man - 0.03, 0.95, 0.11), 0.065 * s, { k: 0.02 });
  p.chain([q(man - 0.02, 0.50, 0.10, 0.065), q(man - 0.10, 0.28, 0.12, 0.045), q(man - 0.06, 0.05, 0.09, 0.03)], { k: 0.03 });
  p.chain([q(man + 0.03, 0.50, 0.09, 0.065), q(man + 0.12, 0.27, 0.09, 0.045), q(man + 0.17, 0.05, 0.08, 0.03)], { k: 0.03 });
  p.chain([q(man + 0.07, 0.82, 0.10, 0.045), q(man + 0.17, 0.98 - which * 0.12, 0.11, 0.035), q(man + 0.10, 1.09 - which * 0.2, 0.12, 0.03)], { k: 0.02 });
  return p;
}, 0.034, most, { back: -0.03 });

/** A panel with a deed on it: somebody strong, and whatever got in the way. */
export const deed = (which, w, h, most = 420) => carve(`deed ${which} ${w} ${h} ${most}`, () => {
  const p = new Piece('panel'), t = h * 0.86;
  p.slab([0, h / 2, -0.10], [w / 2, h / 2, 0.10], { round: 0.004 });
  if (which === 0) {
    // A lion, and it is losing.
    somebody(p, -w * 0.16, 0.04, t, { gown: false, stride: 0.16, lean: 0.22, arms: [[0.42, 0.02], [0.30, -0.10]] });
    p.limb([w * 0.02, h * 0.36, 0.10], [w * 0.30, h * 0.34, 0.09], h * 0.13, h * 0.12, { k: 0.05 });
    p.ball([-w * 0.03, h * 0.52, 0.14], h * 0.125, { k: 0.05 });
    for (const [x, d] of [[0.04, -0.05], [0.10, 0.02], [0.27, 0.03], [0.32, 0.07]]) p.chain([[w * x, h * 0.32, 0.10, h * 0.055], [w * (x + d), h * 0.05, 0.08, h * 0.035]], { k: 0.03 });
    p.chain([[w * 0.33, h * 0.38, 0.08, 0.035], [w * 0.41, h * 0.55, 0.08, 0.028], [w * 0.37, h * 0.68, 0.08, 0.035]], { k: 0.02 });
  } else if (which === 1) {
    somebody(p, -w * 0.22, 0.04, t, { gown: false, stride: 0.14, lean: 0.10, arms: [[-0.10, 0.52], [0.44, 0.12]] });
    p.chain([[-w * 0.30, h * 0.96, 0.12, 0.05], [-w * 0.20, h * 0.74, 0.14, 0.03]], { k: 0.02 });
    somebody(p, w * 0.14, 0.04, t * 0.92, { gown: false, stride: -0.10, lean: -0.05, arms: [[-0.36, 0.14], [0.30, 0.34]] });
    somebody(p, w * 0.36, 0.04, t * 0.94, { lean: 0.05, arms: [[-0.24, 0.30], [0.22, 0.10]] });
  } else {
    // Somebody is asked for something, and somebody else has been here longer.
    somebody(p, -w * 0.34, 0.04, t * 0.96, { lean: 0.06, arms: [[-0.20, 0.10], [0.36, 0.18]] });
    somebody(p, -w * 0.05, 0.04, t, { gown: false, stride: 0.12, arms: [[-0.30, 0.10], [0.34, 0.30]] });
    somebody(p, w * 0.22, 0.04, t * 0.94, { lean: -0.05, arms: [[-0.30, 0.22], [0.20, -0.1]] });
    p.limb([w * 0.38, 0.05, 0.08], [w * 0.40, h * 0.80, 0.08], 0.05, 0.035, { k: 0.03 });
    for (const [a, b] of [[0.36, 0.86], [0.43, 0.80], [0.40, 0.94]]) p.ball([w * a, h * b, 0.08], h * 0.09, { k: 0.05 });
  }
  p.slab([0, -0.5, 0], [w, 0.5, 1], { cut: true });
  return p;
}, 0.034, most, { back: -0.03 });

/** What fills the field of a pediment: a shield under a crown, and people sitting and lying down towards the corners. */
export const company = (w, h, arms, most = 1500) => carve(`company ${w} ${h} ${arms} ${most}`, () => {
  const p = new Piece('field');
  // Nothing behind them: the field is a triangle, and a slab stood out over it.
  const room = (x) => h * (1 - Math.abs(x) / (w / 2));
  if (arms) {
    p.slab([0, h * 0.42, 0.06], [h * 0.20, h * 0.25, 0.12], { round: 0.10, taper: 0.25, k: 0.03 });
    p.ring([0, h * 0.76, 0.12], h * 0.10, 0.06, { tall: 1.6, k: 0.03 });
    p.ball([0, h * 0.86, 0.12], h * 0.055, { k: 0.05 });
  } else somebody(p, 0, 0, h * 0.86, { arms: [[-0.5, 0.3], [0.5, 0.3]] });
  for (const s of [-1, 1]) {
    let x = h * (arms ? 0.52 : 0.40), i = 0;
    while (room(x) > h * 0.16 && x < w / 2) {
      const tall = Math.min(h * 0.74, room(x) * 0.94), t = (i * 3 + (s > 0 ? 1 : 0)) % 4;
      if (tall > h * 0.42) {
        somebody(p, s * x, 0, tall, { lean: s * -0.08, gown: t !== 1, stride: [0.1, 0.14, -0.08, 0.05][t], arms: [[-0.28, [0.1, 0.35, 0.2, -0.1][t]], [0.28, [0.3, 0.0, -0.1, 0.25][t]]] });
        x += tall * 0.42;
      } else {
        // Lying, leaning on an elbow, feet to the corner.
        const l = tall * 2.0;
        p.chain([[s * x, tall * 0.62, 0.10, tall * 0.20], [s * (x + l * 0.30), tall * 0.24, 0.10, tall * 0.19], [s * (x + l * 0.62), tall * 0.26, 0.12, tall * 0.13], [s * (x + l), tall * 0.08, 0.10, tall * 0.08]], { k: tall * 0.1 });
        p.ball([s * (x - tall * 0.05), tall * 0.92, 0.12], tall * 0.13, { k: 0.03 });
        x += l * 1.05;
      }
      i++;
    }
  }
  p.slab([0, -0.5, 0], [w, 0.5, 1], { cut: true });
  return p;
}, 0.055, most, { back: -0.10 });

/** Somebody in stone, on a ledge or in a niche. */
export const saint = (which = 0, most = 260) => carve(`saint ${which} ${most}`, () => womanClay({
  right: which ? [[-0.29, 1.20, 0.06], [-0.18, 1.12, 0.22]] : [[-0.34, 1.22, 0.04], [-0.40, 1.44, 0.20]],
  left: which ? [[0.31, 1.18, 0.02], [0.34, 0.96, 0.14]] : [[0.28, 1.19, 0.04], [0.14, 1.14, 0.20]],
  helmet: which === 2, step: which ? -1 : 1, folds: 9,
}), 0.036, most);

/** A head and shoulders in a roundel, one metre from the chest to the hair. */
export const head = (most = 120) => carve(`head ${most}`, () => {
  const p = new Piece('head');
  p.egg([0, 0.62, 0.04], [0.20, 0.27, 0.16]);
  p.egg([0, 0.76, 0.02], [0.25, 0.20, 0.15], { k: 0.05 });
  p.limb([0, 0.42, 0.03], [0, 0.26, 0.03], 0.11, 0.13, { k: 0.05 });
  p.egg([0, 0.10, 0.02], [0.40, 0.16, 0.12], { k: 0.10 });
  p.ball([0, 0.58, 0.20], 0.045, { k: 0.04 });
  return p;
}, 0.05, most, { back: -0.02 });
