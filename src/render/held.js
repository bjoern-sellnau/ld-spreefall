// What you hold, and the hands that hold it.
//
// Everything is measured in metres from the eye, with the muzzle down -z, and
// made in the workshop next door (src/render/forge.js). An outline of a side
// says how far forward a point is and how high, which is how one would draw a
// gun; `F` turns that into the workshop's terms.
//
// A weapon has parts that move on their own: a magazine that comes out, a
// slide that goes back, barrels that turn, the hand that does the work. Each
// is made as one of `MOVE` and lies where it rests; where it goes, and when,
// is in src/render/handling.js.

import { Forge } from './forge.js';

/**
 * The parts that move on their own. ARM and ARM2 are the sleeves of the right
 * arm and of the left: a hand goes where the weapon goes, but the elbow behind
 * it stays with whoever it belongs to.
 */
export const MOVE = { MAG: 1, SLIDE: 2, LEFT: 3, SPIN: 4, ROUND: 5, STRING: 6, OTHER: 7, ARM: 8, ARM2: 9 };

/** What things are made of. The numbers are the shader's. */
export const OF = {
  STEEL: 0, BARREL: 1, POLYMER: 2, SIGHT: 3, CLAY: 5, BANANA: 6,
  VOID: 30, CARBON: 31, CYAN: 32, OLIVE_ALU: 33, PIN: 34, HOT: 35, SPARK: 36, ORANGE: 37,
  SKIN: 38, ASH: 39, EDGE: 40, RUBBER: 41, CLOTH: 42, BOOT: 43, VINYL: 44, VIOLET: 45, SHELL: 46, SCREEN: 47, STRAP: 48,
  BLINK: 72, BOLT: 50, WALNUT: 51, GRIP: 52, BRASS: 53, GLOVE: 54, LEATHER: 55, GUARD: 56, SLEEVE: 57,
  BORE: 58, LENS: 59, DOT: 60, OLIVE: 61, HAZARD: 62, TAN: 63, WHITE: 64, RED: 65, BLUED: 66,
  CHROME: 67, CORD: 69, COPPER: 70, AMBER: 71,
};

/**
 * What each looks like: red, green, blue, whether it is a metal, how rough,
 * and how much light of its own. Said here for whoever wants to draw a weapon
 * without the city's shaders; those have more to say about each.
 */
export const LOOKS = {
  0: [0.115, 0.12, 0.13, 1, 0.46], 1: [0.15, 0.155, 0.165, 1, 0.36], 2: [0.040, 0.041, 0.043, 0, 0.58], 3: [0.09, 0.09, 0.10, 1, 0.42],
  5: [0.70, 0.68, 0.62, 0, 0.8], 6: [0.80, 0.60, 0.09, 0, 0.5], 30: [0.3, 1, 0.25, 0, 0.3, 1.5], 31: [0.03, 0.032, 0.04, 0, 0.35], 32: [0.18, 0.85, 1, 0, 0.3, 1.5],
  33: [0.20, 0.21, 0.13, 1, 0.42], 34: [0.35, 1.6, 0.25, 0, 0.3, 1.5], 35: [2.2, 0.55, 0.06, 0, 0.3, 1.2], 36: [0.55, 0.75, 1.6, 0, 0.3, 1.2], 37: [0.62, 0.13, 0.03, 0, 0.45],
  38: [0.50, 0.33, 0.25, 0, 0.55], 39: [0.60, 0.44, 0.26, 0, 0.42], 40: [0.62, 0.64, 0.67, 1, 0.22], 41: [0.035, 0.032, 0.030, 0, 0.75], 42: [0.10, 0.105, 0.075, 0, 0.9], 43: [0.17, 0.10, 0.055, 0, 0.55],
  44: [0.80, 0.62, 0.08, 0, 0.4], 45: [0.75, 0.3, 1.6, 0, 0.3, 1.2], 46: [0.42, 0.44, 0.47, 0, 0.35], 47: [0.03, 0.02, 0.05, 0, 0.08], 48: [0.105, 0.088, 0.066, 0, 0.7], 50: [0.42, 0.42, 0.43, 1, 0.3], 51: [0.20, 0.095, 0.042, 0, 0.35], 52: [0.036, 0.036, 0.038, 0, 0.72], 53: [0.80, 0.56, 0.24, 1, 0.28],
  54: [0.055, 0.058, 0.062, 0, 0.88], 55: [0.105, 0.088, 0.066, 0, 0.7], 56: [0.030, 0.031, 0.034, 0, 0.45], 57: [0.115, 0.12, 0.088, 0, 0.92], 58: [0.004, 0.004, 0.005, 0, 1], 59: [0.05, 0.02, 0.07, 1, 0.04],
  60: [1.5, 0.05, 0.03, 0, 1, 2], 61: [0.115, 0.125, 0.07, 0, 0.55], 62: [0.70, 0.50, 0.03, 0, 0.5], 63: [0.36, 0.27, 0.165, 0, 0.6], 64: [0.75, 0.75, 0.72, 0, 0.5], 65: [0.55, 0.035, 0.025, 0, 0.4],
  66: [0.075, 0.08, 0.10, 1, 0.2], 67: [0.75, 0.76, 0.78, 1, 0.1], 69: [0.22, 0.19, 0.12, 0, 0.9], 70: [0.85, 0.42, 0.24, 1, 0.28], 71: [2.0, 0.9, 0.12, 0, 0.3, 1.2], 72: [1.8, 0.05, 0.03, 0, 0.3, 1.2],
};

/** Where a weapon is held when nothing says otherwise, from the hip and at the eye. */
export const HIP = { x: 0.100, y: -0.114, z: 0.055, pitch: 0.010, yaw: 0.070, roll: 0.040 };
export const AIM = { x: 0.000, y: -0.086, z: 0.070, pitch: 0.000, yaw: 0.000, roll: 0.000 };

const { STEEL, BARREL, POLYMER, SIGHT, BOLT, GRIP, GLOVE, LEATHER, STRAP, GUARD, SLEEVE, BORE, LENS, DOT, RUBBER } = OF;

/** How far forward, how high, how round the corner is. */
const F = (points) => points.map(([s, y, r]) => [-s, y, r]);
const lerp = (a, b, t) => a + (b - a) * t;

// --- what most of them have ---------------------------------------------------

/** A rail to put things on, with its teeth, a centimetre from one to the next. */
function rail(f, s0, s1, y, part = STEEL, x = 0) {
  f.box(x, y + 0.0022, -(s0 + s1) / 2, 0.0156, 0.0044, s1 - s0, part, 0, 0.0006);
  for (let s = s0 + 0.0032; s < s1 - 0.002; s += 0.0100) f.box(x, y + 0.0064, -s, 0.0212, 0.0052, 0.0056, part, 0, 0.0008);
}

/** A pin or a screw through the side, at x to the left or the right. */
function pin(f, s, y, x, r = 0.0030, part = BOLT) {
  f.at([x, y, -s], [0, x > 0 ? 90 : -90, 0], () => f.turn([[0.0008, 0], [0.0008, r], [-0.002, r], [-0.002, 0]], part, { bevel: 0.0005, solid: false }));
}

/** An opening one cannot see into, long and with round ends, in a side at x. */
function slot(f, s, y, long, high, x, part = BORE) {
  const a = long / 2 - high / 2, b = high / 2, n = x > 0 ? 1 : -1, base = f.n, N = 6, at = x + n * 0.0004;
  for (const [mid, from] of [[a, -90], [-a, 90]]) for (let i = 0; i <= N; i++) {
    const d = (from + i / N * 180) * Math.PI / 180;
    f.vertex([at, y + b * Math.sin(d), -(s + mid + b * Math.cos(d))], [n, 0, 0], part);
  }
  for (let i = 1; i + 1 < 2 * (N + 1); i++) f.i.push(base, n > 0 ? base + i : base + i + 1, n > 0 ? base + i + 1 : base + i);
}

/** A pistol grip, from its top backwards and down. */
function grip(f, s, y, { lean = 17, long = 0.098, part = GRIP, a = 0.0135, b = 0.0225 } = {}) {
  f.at([0, y, -s], [-lean, 0, 0], () => {
    const rings = [[0.006, 1, 1.0], [-0.012, 1.02, 0.96], [-0.034, 1.10, 1.06], [-0.058, 1.14, 1.0], [-0.080, 1.16, 1.06], [-long, 1.22, 1.14]];
    f.loft(rings.map(([h, u, v]) => ({ p: [0, h, 0], u: [1, 0, 0], v: [0, 0, 1], a: a * u, b: b * v, e: 3.2 })), part, { seg: 20, ends: 'flat' });
  });
}

/** The bow in front of a trigger, and the trigger in it. */
function trigger(f, s0, s1, y, deep = 0.030, part = STEEL) {
  f.limb([[0, y + 0.002, -s0], [0, y - deep * 0.72, -(s0 + 0.004)], [0, y - deep, -(s0 + 0.016)], [0, y - deep, -(s1 - 0.014)], [0, y - deep * 0.72, -(s1 - 0.002)], [0, y + 0.002, -s1]], [[0.0048, 0.0013]], part, { e: 5, fine: 4, seg: 10, ends: 'flat' });
  const m = lerp(s0, s1, 0.42);
  f.limb([[0, y + 0.002, -m], [0, y - 0.010, -(m - 0.0028)], [0, y - 0.020, -(m + 0.0008)]], [[0.0034, 0.0022], [0.0032, 0.0019], [0.0028, 0.0014]], BOLT, { e: 3, fine: 4, seg: 10 });
}

/** A magazine that bends forward on its way down. */
function magazine(f, s, y, { long = 0.135, deep = 0.062, wide = 0.023, bend = 0.030, lean = 6, part = POLYMER, ribs = 3 } = {}) {
  f.at([0, y, -s], [lean, 0, 0], () => {
    f.note('mag', [0, -long * 0.6, -bend * 0.36]).note('well', [0, 0, 0]);
    const at = (t) => bend * t * t, n = 6, edge = (o, t0, t1, up) => Array.from({ length: n + 1 }, (_, i) => { const t = lerp(t0, t1, up ? 1 - i / n : i / n); return [at(t) + o, -long * t, 0]; });
    f.cut(F([...edge(-deep / 2, 0, 1), ...edge(deep / 2, 0, 1, true)]), wide, part, { bevel: 0.0022 });
    for (let k = 0; k < ribs; k++) {
      const o = lerp(-deep * 0.30, deep * 0.30, ribs > 1 ? k / (ribs - 1) : 0.5), w = deep * 0.055;
      f.cut(F([...edge(o - w, 0.20, 0.90), ...edge(o + w, 0.20, 0.90, true)]), wide + 0.0022, part, { bevel: 0.0008 });
    }
    f.at([0, -long, -at(1)], [-Math.atan2(2 * bend, long) * 57.3, 0, 0], () => f.box(0, -0.003, 0, wide + 0.0045, 0.0085, deep + 0.006, part, 0, 0.002));
  });
}

/** What a barrel ends in: a cage with slots for the gas. */
function cage(f, s0, s1, y, r, slots = 6) {
  f.turn([[-s0, 0], [-s0, r * 0.92], [-(s0 + 0.006), r * 0.92], [-(s0 + 0.007), r], [-s1, r], [-s1, r * 0.52], [-(s1 - 0.018), r * 0.52], [-(s1 - 0.018), 0]], BARREL, { y, bevel: 0.0010 });
  const a = s0 + (s1 - s0) * 0.32, b = s1 - 0.005;
  for (let i = 0; i < slots; i++) f.at([0, y, 0], [0, 0, 90 + i / slots * 360], () => f.box(r - 0.0002, 0, -(a + b) / 2, 0.0010, r * 0.34, b - a, BORE, 0, 0.0002));
}

/** A can on the end of it instead. */
function can(f, s0, s1, y, r, part = BARREL) {
  f.turn([[-s0, 0], [-s0, r * 0.86], [-(s0 + 0.012), r * 0.86], [-(s0 + 0.015), r], [-(s1 - 0.012), r], [-(s1 - 0.010), r * 0.93], [-s1, r * 0.93], [-s1, r * 0.30], [-(s1 - 0.02), r * 0.30], [-(s1 - 0.02), 0]], part, { y });
  for (let i = 0; i < 16; i++) f.at([0, y, 0], [0, 0, i / 16 * 360], () => f.box(r * 0.86, 0, -(s0 + 0.006), 0.0012, 0.0016, 0.0095, part, 0, 0.0004));
}

/** Two corners of a window that has something in it only for whoever looks straight through. */
function pane(f, x, y0, y1, s, part) {
  const base = f.n;
  for (const [a, b] of [[-x, y0], [x, y0], [x, y1], [-x, y1]]) f.vertex([a, b, -s], [0, 0, 1], part);
  f.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/** A reflex sight: a base on the rail, a hood, and a dot that is as far off as what it lies on. */
function reflex(f, s, y, up = 0.0445) {
  const lift = up - 0.0245;
  f.box(0, y + 0.0045, -s, 0.0290, 0.0090, 0.0440, SIGHT);
  f.cut(F([[s - 0.020, y + 0.008], [s + 0.021, y + 0.008], [s + 0.017, y + lift, 0.004], [s - 0.016, y + lift, 0.004]]), 0.0225, SIGHT);
  f.box(0.0165, y + 0.0045, -(s - 0.004), 0.0050, 0.0075, 0.0100, BOLT);
  // The hood.
  const h = y + lift, w = 0.0162, t = 0.0370;
  f.limb([[-w, h - 0.003, -s], [-w, h + t * 0.55, -s], [-w * 0.92, h + t * 0.86, -s], [-w * 0.55, h + t, -s], [0, h + t * 1.02, -s], [w * 0.55, h + t, -s], [w * 0.92, h + t * 0.86, -s], [w, h + t * 0.55, -s], [w, h - 0.003, -s]], [[0.0085, 0.0017]], SIGHT, { side: [0, 0, 1], e: 5, fine: 3, seg: 12, ends: 'flat' });
  f.box(0, h + 0.001, -s, 0.0300, 0.0040, 0.0180, SIGHT);
  f.at([0.0195, y + 0.015, -s], [0, 90, 0], () => f.turn([[0.0030, 0], [0.0030, 0.0062], [-0.0030, 0.0062], [-0.0030, 0]], SIGHT, { bevel: 0.0007 }));
  pane(f, w * 0.93, h + 0.002, h + t * 0.97, s + 0.002, DOT);
}

/** A telescope: eye piece, tube, turrets, front lens, and two rings that hold it. */
function scope(f, s0, s1, y, r = 0.0150, low = 0.026) {
  const l = s1 - s0, lens = (s, q, way) => f.turn([[-s, 0], [-s, q * 0.4], [-s + way * 0.0014, q]], LENS, { y, solid: false });
  f.turn([[-s0, r * 1.18], [-s0, r * 1.42], [-(s0 + l * 0.10), r * 1.42], [-(s0 + l * 0.14), r * 1.28], [-(s0 + l * 0.24), r * 1.24], [-(s0 + l * 0.30), r], [-(s0 + l * 0.66), r], [-(s0 + l * 0.80), r * 1.66], [-s1, r * 1.66], [-s1, r * 1.44], [-(s1 - 0.012), r * 1.40]], SIGHT, { y });
  f.turn([[-(s0 + 0.008), 0], [-(s0 + 0.008), r * 1.2], [-s0, r * 1.18]].reverse(), BORE, { y, solid: false });
  lens(s0 + 0.004, r * 1.2, 1); lens(s1 - 0.006, r * 1.46, -1);
  const m = s0 + l * 0.47;
  f.at([0, y, -m], null, () => {
    f.box(0, 0, 0, r * 2.15, r * 2.15, 0.026, SIGHT);
    for (const t of [[-90, 0], [0, -90]]) f.at([0, 0, 0], [t[0], t[1], 0], () => f.turn([[r * 2.05, 0], [r * 2.05, 0.0088], [r * 1.40, 0.0088], [r * 1.38, 0.0070], [r * 0.9, 0.0070], [r * 0.9, 0]], SIGHT, { bevel: 0.0008 }));
  });
  for (const s of [s0 + l * 0.36, s0 + l * 0.60]) {
    f.turn([[-(s - 0.007), r * 0.9], [-(s - 0.007), r * 1.18], [-(s + 0.007), r * 1.18], [-(s + 0.007), r * 0.9]], SIGHT, { y });
    f.cut(F([[s - 0.007, y - low], [s + 0.007, y - low], [s + 0.007, y - r * 0.8], [s - 0.007, y - r * 0.8]]), r * 1.5, SIGHT);
    f.box(0, y - low + 0.004, -s, 0.0290, 0.0080, 0.0150, SIGHT);
  }
}

/** A stock that slides on a tube, with a pad of rubber at the end of it. */
function stock(f, s0, s1, y, { part = POLYMER } = {}) {
  f.turn([[-(s0 + 0.012), 0], [-(s0 + 0.012), 0.0145], [-s1, 0.0145], [-s1, 0]], STEEL, { y });
  f.cut(F([[s0 + 0.010, y + 0.022, 0.006], [s0 + 0.010, y - 0.092, 0.008], [s0 + 0.030, y - 0.094, 0.008], [s0 + 0.050, y - 0.062, 0.020], [s1 - 0.052, y - 0.026, 0.010], [s1 - 0.018, y - 0.024, 0.006], [s1 - 0.012, y + 0.014, 0.004], [s0 + 0.060, y + 0.024, 0.010]]), 0.0375, part, { bevel: 0.0042, wide: (z, h) => (h > y - 0.030 ? 1 : 0.72 + 0.28 * Math.max(0, (h - y + 0.094) / 0.064)) });
  f.cut(F([[s0, y + 0.024, 0.006], [s0 - 0.001, y - 0.094, 0.006], [s0 + 0.011, y - 0.094, 0.003], [s0 + 0.011, y + 0.024, 0.003]]), 0.0365, RUBBER, { bevel: 0.0030 });
  for (const x of [-1, 1]) slot(f, s0 + 0.036, y - 0.054, 0.026, 0.013, x * 0.0156);
}

const plate = (f, points, wide, part, more) => f.cut(F(points), wide, part, more);

/** A barrel, with a bore one can look into. */
function tube(f, s0, s1, y, r, part = BARREL, { x = 0, bore = 0.62, deep = 0.03, seg } = {}) {
  f.turn([[-s0, 0], [-s0, r], [-s1, r], [-s1, r * bore], [-(s1 - deep), r * bore]], part, { x, y, seg });
  f.turn([[-(s1 - deep), r * bore * 1.01], [-(s1 - deep) - 0.0002, 0]], BORE, { x, y, seg: 12, solid: false });
}

/** A round thing across the weapon, its axle from left to right: steps are how far out and how wide. */
function wheel(f, s, y, steps, part, x = 0) {
  const side = steps.map(([w, r]) => [w, r]), back = steps.slice().reverse().map(([w, r]) => [-w, r]);
  f.at([x, y, -s], [0, 90, 0], () => f.turn([[steps[0][0], 0], ...side, ...back, [-steps[0][0], 0]], part));
}

/** Something that stands upright, from how high to how high. */
function post(f, s, y0, y1, r, part, { x = 0, bevel, seg } = {}) {
  f.at([x, 0, -s], [-90, 0, 0], () => f.turn([[y1, 0], [y1, r], [y0, r], [y0, 0]], part, { bevel, seg }));
}

/** Along the weapon and not round: a ring of points given as how far out at each angle. */
function shaped(f, s0, s1, y, n, out, part, { x = 0, bevel = 0.0010 } = {}) {
  const ring = Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2, r = out(a); return [r * Math.cos(a), r * Math.sin(a)]; });
  f.at([x, y, -(s0 + s1) / 2], [0, 90, 0], () => f.cut(ring, s1 - s0, part, { bevel }));
}

/** A band of rings round a barrel, that shine or do not. */
function rings(f, s0, s1, n, y, r, part, thick = 0.006) {
  for (let i = 0; i < n; i++) { const s = n > 1 ? lerp(s0, s1, i / (n - 1)) : s0; f.turn([[-(s - thick / 2), r * 0.8], [-(s - thick / 2), r], [-(s + thick / 2), r], [-(s + thick / 2), r * 0.8]], part, { y, bevel: thick * 0.2 }); }
}

/** A stock of one piece, with a pad at the end. */
function butt(f, s0, s1, y, part = POLYMER, { drop = 0.100, wide = 0.036 } = {}) {
  plate(f, [[s0 + 0.010, y + 0.020, 0.006], [s0 + 0.010, y - drop, 0.008], [s0 + 0.034, y - drop, 0.010], [s1 - 0.040, y - 0.032, 0.026], [s1, y - 0.028, 0.004], [s1, y + 0.021, 0.004], [s0 + 0.090, y + 0.022, 0.020]], wide, part, { bevel: 0.0060 });
  plate(f, [[s0 - 0.002, y + 0.021, 0.006], [s0 - 0.004, y - drop - 0.001, 0.008], [s0 + 0.012, y - drop - 0.001, 0.003], [s0 + 0.012, y + 0.021, 0.003]], wide + 0.001, RUBBER, { bevel: 0.0040 });
}

/** Turned on a lathe that stands upright: how high and how far out, from the top down. */
function lathe(f, points, part, { x = 0, z = 0, ...more } = {}) {
  f.at([x, 0, z], [-90, 0, 0], () => f.turn(points, part, more));
}

/** A ring, lying in the plane of x and y, or a piece of one. */
function hoop(f, R, r, part, { n = 28, seg = 10, from = 0, to = 360 } = {}) {
  const wide = Array.isArray(r) ? r : [r, r];
  f.loft(Array.from({ length: n + 1 }, (_, i) => {
    const a = (from + (to - from) * i / n) * Math.PI / 180, u = [Math.cos(a), Math.sin(a), 0];
    return { p: [R * u[0], R * u[1], 0], u, v: [0, 0, 1], a: wide[0], b: wide[1] };
  }), part, { seg, ends: to - from >= 360 ? 'open' : 'round' });
}

/** The same of wood, turned out of the solid: how far forward, how high its middle is, half its height, half its width. */
function carved(f, line, part = OF.WALNUT, e = 2.3) {
  f.loft(line.map(([s, y, a, b]) => ({ p: [0, y, -s], u: [0, 1, 0], v: [1, 0, 0], a, b, e })), part, { seg: 24, ends: 'flat' });
}

/** A cartridge for a shotgun, standing on its brass or lying: from its base on along -z. */
function shell(f, part = OF.RED) {
  f.turn([[0, 0], [0, 0.0108], [-0.002, 0.0108], [-0.002, 0.0100], [-0.014, 0.0100], [-0.014, 0]], OF.BRASS, { bevel: 0.0005 });
  f.turn([[-0.013, 0.0098], [-0.060, 0.0098], [-0.062, 0.0080], [-0.061, 0]], part, { bevel: 0.0008 });
}

/** A grip that stands under the front, for the other hand. */
function foregrip(f, s, y, { long = 0.092, part = GRIP } = {}) {
  f.loft([[0.004, 1.12], [-0.010, 1], [-0.040, 1.05], [-long + 0.012, 1.02], [-long, 0.92]].map(([h, k]) => ({ p: [0, y + h, -s], u: [1, 0, 0], v: [0, 0, 1], a: 0.0165 * k, b: 0.0185 * k, e: 2.6 })), part, { seg: 20, ends: 'flat' });
}

// --- hands ----------------------------------------------------------------------

/**
 * A gloved hand closed round something that stands upright, with the wrist
 * and the sleeve behind it. In its own terms: the palm lies on the right of
 * the thing, the fingers go round in front of it to the left and the thumb
 * goes over behind. side -1 is the left hand, which is the same the other way
 * round.
 *
 * @param {{side?: number, wide: number, deep: number, trigger?: number[],
 *   wrist?: number[], arm?: number[], thumb?: number[][], reach?: number}} o
 *   wide and deep are half of the thing across and from front to back; trigger
 *   is where the forefinger goes if it does not go round with the others;
 *   wrist and arm are where those are, from the middle of the thing; thumb is
 *   its way; reach how many degrees round the fingers get.
 */
export function hand(f, { side = 1, wide, deep, trigger: at = null, wrist = [0.010, -0.020, 0.088], arm = [0.050, -0.120, 0.250], thumb = null, reach = 198 }) {
  const X = (p) => [p[0] * side, p[1], p[2]];
  // A place round the thing: 0 degrees on the right, 90 in front, 180 left.
  const round = (deg, off, y) => { const a = deg * Math.PI / 180; return X([(wide + off) * Math.cos(a), y, -(deep + off) * Math.sin(a)]); };
  const FINGERS = [[0.0310, 0.0100, 0.98], [0.0100, 0.0104, 1.03], [-0.0112, 0.0100, 1.00], [-0.0312, 0.0088, 0.90]];
  FINGERS.forEach(([y, r, far], i) => {
    const size = [r * 1.16, r * 1.08, r * 1.12, r, r * 1.02, r * 0.90];
    if (i === 0 && at) {
      const [tx, ty, tz] = at;
      f.limb([round(6, 0.0165, y), X([wide + 0.0125, y + 0.003, -deep * 0.55 - 0.010]), X([wide + 0.0095, lerp(y, ty, 0.55), lerp(-deep, tz, 0.62)]), X([lerp(wide, tx, 0.62), ty + 0.001, tz - 0.0065]), X([tx - 0.007, ty, tz - 0.0045])],
        size, GLOVE, { side: [0, 1, 0], fine: 4, seg: 12 });
      return;
    }
    const e = reach * far;
    f.limb([round(4, 0.0175, y), round(38, 0.0150, y * 1.01), round(76, r + 0.0030, y * 0.98), round(lerp(76, e, 0.36), r + 0.0008, y * 0.97), round(lerp(76, e, 0.70), r + 0.0004, y * 0.965), round(e, r * 0.94, y * 0.96)],
      size, GLOVE, { side: [0, 1, 0], fine: 3, seg: 12 });
  });
  // The palm and the back of the hand, from the wrist to the knuckles.
  const K = [wide + 0.0150, 0.0000, -0.002], W = wrist;
  f.limb([X(W), X([lerp(W[0], K[0], 0.40) + 0.004, lerp(W[1], K[1], 0.45), lerp(W[2], K[2], 0.38)]), X([K[0] + 0.0010, lerp(W[1], K[1], 0.85), lerp(W[2], K[2], 0.74)]), X(K)],
    [[0.0270, 0.0200], [0.0350, 0.0190], [0.0405, 0.0158], [0.0410, 0.0118]], GLOVE, { side: [0, 1, 0], e: 2.7, fine: 4, seg: 20 });
  // Guards over the knuckles, and one across the back.
  for (const [y, r] of FINGERS) f.at(X([wide + 0.0265, y, -0.004]), [0, side * 8, 0], () => f.icosphere(0, 0, 0, [0.0058, r * 0.92, 0.0125], 12, 8, GUARD));
  f.limb([X([wide + 0.0262, -0.030, 0.014]), X([wide + 0.0290, 0, 0.016]), X([wide + 0.0262, 0.030, 0.014])], [[0.0085, 0.0020]], GUARD, { side: [0, 0, 1], e: 4, fine: 4, seg: 10 });
  // The thumb with the ball of it.
  const T = thumb || [[wide + 0.004, 0.004, deep + 0.040], [wide * 0.5, 0.026, deep + 0.020], [-wide - 0.004, 0.038, deep * 0.55 + 0.006], [-wide - 0.0115, 0.0375, -deep * 0.35], [-wide - 0.0100, 0.0345, -deep - 0.012]];
  f.limb(T.map(X), [0.0175, 0.0165, 0.0128, 0.0118, 0.0096], GLOVE, { side: [0, 1, 0], fine: 4, seg: 12 });
  // The strap round the wrist, the cuff and the sleeve.
  const A = arm, step = (t) => X([W[0] + A[0] * t, W[1] + A[1] * t, W[2] + A[2] * t]);
  f.limb([step(-0.03), step(0.02), step(0.05)], [[0.0278, 0.0212], [0.0290, 0.0225], [0.0300, 0.0235]], STRAP, { side: [0, 1, 0], e: 2.4, fine: 3, seg: 20 });
  const folds = Array.from({ length: 12 }, (_, i) => { const t = i / 11, w = 1 + 0.050 * Math.sin(i * 2.3 + 0.6) + 0.030 * Math.sin(i * 4.9); return [lerp(0.0360, 0.0520, Math.pow(t, 0.7)) * w, lerp(0.0300, 0.0480, Math.pow(t, 0.7)) * (2 - w)]; });
  f.note(side > 0 ? 'wrist' : 'wrist2', step(0)).note(side > 0 ? 'elbow' : 'elbow2', step(1.1));
  f.moving(side > 0 ? MOVE.ARM : MOVE.ARM2, () => {
    f.limb([step(0), step(0.05), step(0.11)], [[0.0284, 0.0218], [0.0300, 0.0235], [0.0314, 0.0248]], STRAP, { side: [0, 1, 0], e: 2.4, fine: 3, seg: 20 });
    f.limb([step(0.015), step(0.065)], [[0.0318, 0.0248], [0.0322, 0.0252]], GUARD, { side: [0, 1, 0], e: 2.4, fine: 2, seg: 20, ends: 'flat' });
    f.limb(folds.map((_, i) => step(lerp(0.08, 1.1, i / 11))), folds, SLEEVE, { side: [0, 1, 0], fine: 3, seg: 20 });
  });
}

/**
 * A sleeve is sewn to the hand at one end and goes with the arm at the other.
 *
 * @returns {number[]} the part the hand is on, and how much of this corner is the arm's
 */
export function sewn(notes, move, x, y, z) {
  const two = move === MOVE.ARM2, w = two ? notes.wrist2 : notes.wrist, e = two ? notes.elbow2 : notes.elbow;
  if (move < MOVE.ARM || !w) return [move, 1];
  const d = [e[0] - w[0], e[1] - w[1], e[2] - w[2]], t = ((x - w[0]) * d[0] + (y - w[1]) * d[1] + (z - w[2]) * d[2]) / (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]);
  const k = Math.max(0, Math.min(1, t / 0.42));
  return [w[3], k * k * (3 - 2 * k)];
}

/** The right hand on a pistol grip whose top is there, the forefinger on the trigger. */
function rightHand(f, s, y, { lean = 17, trig, wide = 0.0150, deep = 0.0240, down = 0.044, ...more } = {}) {
  f.at([0, y, -s], [-lean, 0, 0], () => f.at([0, -down, 0], null, () => {
    // Where the trigger is, said in the hand's terms.
    let t = null;
    if (trig) { const a = lean * Math.PI / 180, dy = trig[1] - y, dz = -trig[0] + s; t = [trig[2] ?? 0.002, dy * Math.cos(a) - dz * Math.sin(a) + down, dy * Math.sin(a) + dz * Math.cos(a)]; }
    // The arm comes from where it always does, however far the grip leans.
    const a = (lean - 17) * Math.PI / 180, turn = ([x, h, z], k) => [x, h * Math.cos(a * k) - z * Math.sin(a * k), h * Math.sin(a * k) + z * Math.cos(a * k)];
    hand(f, { side: 1, wide, deep, trigger: t, wrist: turn([0.010, -0.020, 0.088], 0.7), arm: turn([0.050, -0.120, 0.250], 1), ...more });
  }));
}

/**
 * The left hand under a fore end: palm up, forefinger towards the muzzle, the
 * thumb along the left side. roll turns it round the barrel.
 */
function leftHand(f, s, y, { wide = 0.0235, deep = 0.0235, roll = 14, yaw = 0, ...more } = {}) {
  f.note('left', [0, y, -s]).note('lay', [1, 0, 0]);
  f.moving(MOVE.LEFT, () => f.at([0, y, -s], [0, yaw, -roll], () => f.along([0, 0, 0], [0, 1, 0], [0, 0, -1], () => hand(f, {
    side: -1, wide, deep, reach: 158,
    wrist: [wide * 0.7 + 0.004, -0.044, deep + 0.044], arm: [0.105, -0.215, 0.100],
    thumb: [[wide * 0.75, -0.018, deep + 0.030], [wide * 0.35, 0.006, deep + 0.0205], [-wide * 0.10, 0.030, deep + 0.0135], [-wide * 0.30, 0.050, deep + 0.0110], [-wide * 0.35, 0.068, deep + 0.0085]],
    ...more,
  }))));
}

/** The left hand on something upright under the front. */
function leftGrip(f, s, y, { wide = 0.0170, deep = 0.0195, down = 0.046, lean = 0, ...more } = {}) {
  f.note('left', [0, y - down, -s]);
  f.moving(MOVE.LEFT, () => f.at([0, y - down, -s], [lean, 0, 0], () => hand(f, { side: -1, wide, deep, wrist: [0.022, -0.026, 0.084], arm: [0.120, -0.150, 0.215], ...more })));
}

/** Something in the fist: made upright round where the hand is, and leaned forward with it. */
function inHand(f, s, y, lean, make, more = {}) {
  f.at([0, y, -s], [-lean, 0, 0], make);
  rightHand(f, s, y, { lean, down: 0, ...more });
}

/** The left hand on the same stick as the right one, so far above it or below. */
function leftToo(f, s, y, lean, up, { wide = 0.0150, deep = 0.0150, arm = [0.170, -0.130, 0.215], wrist = [0.020, -0.030, 0.084], ...more } = {}) {
  const a = lean * Math.PI / 180, back = ([x, h, z]) => [x, h * Math.cos(a) - z * Math.sin(a), h * Math.sin(a) + z * Math.cos(a)];
  f.at([0, y, -s], [-lean, 0, 0], () => f.at([0, up, 0], null, () => {
    f.note('left', [0, 0, 0]);
    f.moving(MOVE.LEFT, () => hand(f, { side: -1, wide, deep, wrist: back(wrist), arm: back(arm), ...more }));
  }));
}

/** The thumb laid along the near side of something too thick to get round. */
const alongIt = (wide, deep) => [[wide + 0.004, -0.012, deep + 0.036], [wide * 0.80, 0.004, deep + 0.0190], [wide * 0.55, 0.020, deep + 0.0125], [wide * 0.38, 0.036, deep + 0.0110], [wide * 0.28, 0.048, deep + 0.0095]];

/** The left hand round the fingers of the right one, which is how a pistol is held. */
function leftRound(f, s, y, { lean = 17, down = 0.050, wide = 0.0255, deep = 0.0355, ...more } = {}) {
  f.at([0, y, -s], [-lean, 0, 0], () => f.at([-0.0015, -down, -0.0045], [0, 0, 0], () => {
    f.note('left', [0, 0, 0]);
    f.moving(MOVE.LEFT, () => hand(f, {
      side: -1, wide, deep, reach: 150, wrist: [0.020, -0.034, 0.078], arm: [0.150, -0.150, 0.195],
      thumb: [[wide + 0.002, 0.004, deep + 0.030], [wide * 0.75, 0.034, deep + 0.004], [wide * 0.62, 0.052, deep * 0.30], [wide * 0.60, 0.056, -deep * 0.35], [wide * 0.60, 0.055, -deep * 0.95]], ...more,
    }));
  }));
}

/**
 * The flash at a muzzle, as two planes crossed along the barrel (part 7) and a
 * disc across the end of it (part 8), both drawn from either side. Neither
 * needs a normal, so the normal slot carries where on the flash a vertex is:
 * across the plume and along it for the planes, a position on the disc for the
 * disc. The shader cuts the shapes out of that, a different star each shot.
 */
function flash(f, x, y, s, long, r) {
  const sides = (base) => f.i.push(base, base + 1, base + 2, base, base + 2, base + 3, base + 2, base + 1, base, base + 3, base + 2, base);
  for (const [ax, ay] of [[1, 0], [0, 1]]) {
    const base = f.n;
    for (const [v, u] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) f.vertex([x + ax * v * r * 1.3, y + ay * v * r * 1.3, -s - u * long], [v, 0, u], 7);
    sides(base);
  }
  const base = f.n, d = r * 1.7;
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) f.vertex([x + a * d, y + b * d, -s - 0.006], [a, b, 0], 8);
  sides(base);
}

/** A pistol: what slides, what does not, and what is in the grip. */
function pistol(f, { one = false, slide = STEEL, frame = POLYMER, open = false } = {}) {
  f.at([0, 0, -0.300], null, () => {
    f.moving(MOVE.SLIDE, () => {
      if (open) {
        plate(f, [[0.000, 0.004, 0.002], [0.000, 0.030, 0.004], [0.066, 0.030, 0.004], [0.074, 0.019, 0.006], [0.158, 0.019, 0.004], [0.164, 0.030, 0.003], [0.182, 0.030, 0.003], [0.182, 0.004, 0.002]], 0.0265, slide, { bevel: 0.0022 });
      } else {
        plate(f, [[0.000, 0.004, 0.002], [0.000, 0.0305, 0.003], [0.184, 0.0305, 0.002], [0.184, 0.004, 0.002]], 0.0262, slide, { bevel: 0.0024 });
        f.box(0.0040, 0.0304, -0.088, 0.0150, 0.0012, 0.0270, BOLT, 0, 0.0004); f.box(0.0128, 0.0240, -0.088, 0.0012, 0.0120, 0.0270, BOLT, 0, 0.0004);
      }
      for (let i = 0; i < 7; i++) for (const x of [-0.0131, 0.0131]) f.box(x, 0.0170, -(0.009 + i * 0.0050), 0.0010, 0.0200, 0.0022, slide, 0, 0.0004);
      if (!open) for (let i = 0; i < 5; i++) for (const x of [-0.0131, 0.0131]) f.box(x, 0.0170, -(0.150 + i * 0.0050), 0.0010, 0.0200, 0.0022, slide, 0, 0.0004);
      f.box(0, 0.0335, -0.012, 0.0220, 0.0060, 0.0090, SIGHT); for (const x of [-0.0066, 0.0066]) { f.box(x, 0.0385, -0.012, 0.0078, 0.0062, 0.0080, SIGHT); f.box(x, 0.0390, -0.0078, 0.0022, 0.0022, 0.0010, OF.PIN, 0, 0.0003); }
      f.box(0, 0.0355, -0.174, 0.0036, 0.0100, 0.0090, SIGHT); f.box(0, 0.0390, -0.1693, 0.0022, 0.0022, 0.0010, OF.PIN, 0, 0.0003);
    });
    tube(f, 0.060, 0.192, 0.0170, 0.0078, open ? BOLT : BARREL, { bore: 0.58 });
    plate(f, [[0.006, 0.006, 0.002], [0.004, -0.006, 0.004], [0.054, -0.012, 0.004], [0.106, -0.011, 0.004], [0.112, -0.004, 0.003], [0.176, -0.004, 0.003], [0.176, 0.006, 0.001]], 0.0240, frame, { bevel: 0.0024 });
    for (const s of [0.128, 0.140, 0.152]) f.box(0, -0.0040, -s, 0.0246, 0.0030, 0.0050, frame, 0, 0.0007);
    f.box(-0.0125, 0.0010, -0.052, 0.0022, 0.0050, 0.0260, BOLT); pin(f, 0.074, -0.0020, -0.0122, 0.0022); f.at([-0.0128, 0.0000, -0.016], [18, 0, 0], () => f.box(0, 0, 0, 0.0030, 0.0056, 0.0150, BOLT));
    trigger(f, 0.056, 0.104, -0.010, 0.029, frame);
    grip(f, 0.030, -0.004, { lean: 17, long: 0.096, a: 0.0140, b: 0.0225 });
    f.at([0, -0.004, -0.030], [-17, 0, 0], () => f.moving(MOVE.MAG, () => { f.note('well', [0, -0.060, 0]).note('mag', [0, -0.105, 0]); f.box(0, -0.060, 0, 0.0215, 0.0900, 0.0340, STEEL); f.box(0, -0.102, 0, 0.0300, 0.0100, 0.0480, POLYMER, 0, 0.0025); }));
    rightHand(f, 0.030, -0.004, { trig: [0.078, -0.026], wide: 0.0152, deep: 0.0240, down: 0.045, ...(one ? { arm: [0.060, -0.120, 0.250] } : {}) });
    if (!one) leftRound(f, 0.030, -0.004);
  });
}

// --- the weapons ------------------------------------------------------------------

export const HELD = {
  /** The rifle you start with: a short one with a sight on it. */
  m16: {
    make(f) {
      const y = 0.012;
      stock(f, 0.088, 0.262, y + 0.004);
      // Receiver: the upper half, the lower half with the well for the magazine.
      f.cut(F([[0.260, 0.002], [0.256, 0.026, 0.006], [0.264, 0.038, 0.004], [0.474, 0.038, 0.002], [0.474, -0.006, 0.002]]), 0.0375, STEEL);
      f.cut(F([[0.262, 0.004], [0.262, -0.022, 0.006], [0.286, -0.036, 0.006], [0.352, -0.036, 0.003], [0.356, -0.060, 0.003], [0.438, -0.056, 0.003], [0.444, -0.004, 0.004]]), 0.0320, STEEL);
      f.cut(F([[0.352, -0.050, 0.002], [0.351, -0.0625, 0.002], [0.441, -0.0585, 0.002], [0.440, -0.046, 0.002]]), 0.0355, STEEL);
      rail(f, 0.268, 0.700, 0.0375);
      f.box(0, 0.004, -0.300, 0.0345, 0.0050, 0.066, STEEL);
      // On the left: the catch, the safety, the pins, a line along the forging.
      f.cut(F([[0.350, 0.004, 0.002], [0.372, 0.004, 0.002], [0.372, -0.016, 0.004], [0.360, -0.020, 0.004]]), 0.0030, STEEL, { x: -0.0172, bevel: 0.0008 });
      f.at([-0.0175, -0.014, -0.300], [28, 0, 0], () => { f.box(0, 0, 0.004, 0.0040, 0.0060, 0.0200, STEEL); }); pin(f, 0.300, -0.014, -0.0165, 0.0052, STEEL);
      for (const [s, h, r] of [[0.330, -0.018, 0.0024], [0.312, -0.026, 0.0024], [0.276, -0.012, 0.0032], [0.452, -0.004, 0.0032]]) for (const x of [-0.0168, 0.0168]) pin(f, s, h, x, r);
      f.box(-0.0188, 0.018, -0.372, 0.0010, 0.0016, 0.180, STEEL, 0, 0.0003);
      // On the right: the port, and the bolt in it.
      f.cut(F([[0.350, 0.010, 0.003], [0.418, 0.010, 0.003], [0.418, 0.027, 0.003], [0.350, 0.027, 0.003]]), 0.0010, BORE, { x: 0.0186, bevel: 0.0002 });
      f.moving(MOVE.SLIDE, () => f.box(0.0165, 0.0185, -0.384, 0.0050, 0.0130, 0.064, BOLT));
      // The handle behind, which stays where it is when that goes back.
      f.box(0, 0.0325, -0.256, 0.0420, 0.0068, 0.0120, STEEL); f.box(0, 0.0325, -0.276, 0.0100, 0.0060, 0.036, STEEL);
      grip(f, 0.292, -0.030);
      trigger(f, 0.306, 0.354, -0.036);
      f.moving(MOVE.MAG, () => magazine(f, 0.396, -0.052));
      // Fore end: a tube with eight sides and openings in it, then the barrel.
      const ring = (s, k = 1) => ({ p: [0, y, -s], u: [1, 0, 0], v: [0, 1, 0], a: 0.0215 * k, b: 0.0235 * k, e: 4.2 });
      f.loft([0.474, 0.500, 0.530, 0.560, 0.590, 0.620, 0.650, 0.680, 0.702].map((s) => ring(s)), POLYMER, { seg: 24, ends: 'flat' });
      f.turn([[-0.468, 0.018], [-0.468, 0.0245], [-0.482, 0.0245], [-0.482, 0.018]], STEEL, { y });
      for (const s of [0.520, 0.565, 0.610, 0.655]) for (const x of [-1, 1]) slot(f, s, y, 0.032, 0.0085, x * 0.0216);
      for (const s of [0.542, 0.588, 0.634]) for (const x of [-1, 1]) f.at([0, y, 0], [0, 0, x * 40], () => slot(f, s, 0, 0.030, 0.0070, x * 0.0246));
      f.turn([[-0.690, 0], [-0.690, 0.0098], [-0.742, 0.0098], [-0.745, 0.0078], [-0.826, 0.0078], [-0.826, 0]], BARREL, { y });
      f.cut(F([[0.716, y - 0.013, 0.002], [0.742, y - 0.013, 0.002], [0.742, y + 0.016, 0.004], [0.722, y + 0.016, 0.004]]), 0.0220, STEEL);
      cage(f, 0.822, 0.872, y, 0.0110);
      // Irons, folded down, and the sight.
      f.cut(F([[0.672, 0.044, 0.002], [0.700, 0.044, 0.002], [0.694, 0.053, 0.003], [0.676, 0.053, 0.003]]), 0.0200, STEEL);
      f.cut(F([[0.272, 0.044, 0.002], [0.300, 0.044, 0.002], [0.296, 0.053, 0.003], [0.276, 0.053, 0.003]]), 0.0230, STEEL);
      reflex(f, 0.384, 0.0440);
      rightHand(f, 0.292, -0.030, { trig: [0.326, -0.048] });
      leftHand(f, 0.592, y);
      flash(f, 0, y, 0.878, 0.170, 0.070);
    },
  },

  /** Pumped by hand, with six more shells on its side. */
  shotgun: {
    aim: { y: -0.0520, z: 0.060 },
    make(f) {
      const y = 0.020, t = -0.0150;
      butt(f, 0.088, 0.268, 0.008);
      plate(f, [[0.262, -0.031, 0.006], [0.262, 0.036, 0.010], [0.472, 0.036, 0.003], [0.472, -0.031, 0.003]], 0.0375, OF.BLUED, { bevel: 0.0050 });
      slot(f, 0.402, 0.018, 0.074, 0.022, 0.0188);
      f.moving(MOVE.SLIDE, () => f.box(0.0165, 0.018, -0.402, 0.0052, 0.0185, 0.068, BOLT));
      pin(f, 0.300, -0.012, -0.0185, 0.0036); pin(f, 0.440, -0.016, -0.0185, 0.0036); pin(f, 0.300, -0.012, 0.0185, 0.0036);
      grip(f, 0.292, -0.026); trigger(f, 0.306, 0.354, -0.031);
      tube(f, 0.470, 0.885, y, 0.0118, OF.BLUED); tube(f, 0.470, 0.845, t, 0.0128, OF.BLUED, { bore: 0.1 });
      f.turn([[-0.838, 0], [-0.838, 0.0146], [-0.856, 0.0146], [-0.862, 0.0100], [-0.862, 0]], OF.BLUED, { y: t });
      plate(f, [[0.800, t - 0.0155, 0.004], [0.816, t - 0.0155, 0.004], [0.816, y + 0.0145, 0.004], [0.800, y + 0.0145, 0.004]], 0.0290, STEEL, { bevel: 0.0030 });
      // The part one pumps, ribbed so that a wet glove holds.
      f.moving(MOVE.SLIDE, () => {
        const rib = [[-0.540, 0.0140], [-0.540, 0.0215]];
        for (let s = 0.552; s < 0.700; s += 0.0135) rib.push([-s, 0.0235], [-(s + 0.0075), 0.0235], [-(s + 0.0090), 0.0205], [-(s + 0.0120), 0.0205]);
        f.turn([...rib, [-0.712, 0.0215], [-0.712, 0.0140]], POLYMER, { y: t + 0.0015, bevel: 0.0007 });
      });
      // A ring to look through and a bright post to put in it.
      f.box(0, 0.0390, -0.296, 0.0200, 0.0070, 0.0260, SIGHT);
      f.at([0, 0.0520, -0.292], null, () => f.turn([[0.0032, 0.0072], [0.0032, 0.0098], [-0.0032, 0.0098], [-0.0032, 0.0072], [0.0032, 0.0072]], SIGHT, { bevel: 0.0006 }));
      plate(f, [[0.850, y + 0.010], [0.878, y + 0.010], [0.874, 0.0525, 0.001], [0.866, 0.0525, 0.001]], 0.0032, SIGHT, { bevel: 0.0006 });
      f.box(0, 0.0505, -0.8655, 0.0024, 0.0030, 0.0040, OF.PIN, 0, 0.0004);
      f.box(-0.0205, 0.006, -0.380, 0.0050, 0.0320, 0.166, POLYMER);
      for (let i = 0; i < 6; i++) f.at([-0.0335, 0.0360, -(0.313 + i * 0.0268)], [-90, 0, 0], () => shell(f));
      // The one that goes in from below, only to be seen on its way there.
      f.note('port', [0, -0.042, -0.392]).moving(MOVE.ROUND, () => f.at([0, -0.042, -0.362], null, () => shell(f)));
      rightHand(f, 0.292, -0.026, { trig: [0.326, -0.043] });
      leftHand(f, 0.622, t + 0.001, { wide: 0.0240, deep: 0.0240 });
      flash(f, 0, y, 0.890, 0.190, 0.090);
    },
  },

  /** Two barrels side by side, wood and steel, and it breaks in the middle. */
  doublebarrel: {
    aim: { y: -0.0520, z: 0.070 },
    make(f) {
      const y = 0.018, w = 0.0133;
      carved(f, [[0.090, -0.056, 0.061, 0.0195], [0.120, -0.051, 0.056, 0.0205], [0.160, -0.043, 0.043, 0.0195], [0.200, -0.035, 0.029, 0.0170], [0.232, -0.028, 0.0205, 0.0155], [0.262, -0.017, 0.0210, 0.0175], [0.292, 0.000, 0.0240, 0.0205]]);
      plate(f, [[0.084, 0.006, 0.006], [0.082, -0.118, 0.006], [0.094, -0.118, 0.002], [0.094, 0.006, 0.002]].reverse(), 0.0390, RUBBER, { bevel: 0.0050 });
      plate(f, [[0.284, -0.022, 0.006], [0.284, 0.026, 0.010], [0.312, 0.034, 0.008], [0.366, 0.034, 0.002], [0.366, -0.022, 0.005]], 0.0430, BOLT, { bevel: 0.0045 });
      for (const x of [-0.0216, 0.0216]) { pin(f, 0.352, -0.008, x, 0.0052, OF.BLUED); pin(f, 0.312, 0.002, x, 0.0036, OF.BLUED); }
      f.at([0, 0.0345, -0.292], [0, 7, 0], () => { f.box(0, 0, 0.002, 0.0075, 0.0045, 0.0460, OF.BLUED); f.icosphere(0, 0.001, 0.024, [0.0062, 0.0036, 0.0075], 12, 8, OF.BLUED); });
      for (const x of [-0.0125, 0.0125]) f.limb([[x, 0.026, -0.300], [x, 0.042, -0.292], [x * 1.1, 0.047, -0.281]], [[0.0036, 0.0030], [0.0042, 0.0030], [0.0052, 0.0034]], OF.BLUED, { side: [1, 0, 0], fine: 3, seg: 10 });
      trigger(f, 0.300, 0.352, -0.022, 0.030, OF.BLUED);
      f.limb([[0, -0.020, -0.338], [0, -0.032, -0.3345], [0, -0.042, -0.339]], [0.0026, 0.0024, 0.0019], OF.BLUED, { fine: 4, seg: 10 });
      f.moving(MOVE.SLIDE, () => {
        f.note('hinge', [0, -0.010, -0.372]);
        for (const x of [-w, w]) tube(f, 0.362, 0.800, y, 0.0129, OF.BLUED, { x, bore: 0.78, deep: 0.06 });
        f.box(0, y + 0.0115, -0.580, 0.0070, 0.0050, 0.436, OF.BLUED); f.box(0, y - 0.0085, -0.580, 0.0080, 0.0060, 0.436, OF.BLUED);
        f.icosphere(0, y + 0.0165, -0.792, 0.0030, 12, 8, OF.BRASS);
        carved(f, [[0.372, -0.006, 0.0150, 0.0255], [0.420, -0.005, 0.0175, 0.0280], [0.500, -0.002, 0.0155, 0.0270], [0.540, 0.002, 0.0105, 0.0235]], OF.WALNUT, 2.8);
      });
      f.note('chamber', [0, y, -0.3605]).moving(MOVE.ROUND, () => { for (const x of [-w, w]) f.at([x, y, -0.3605], null, () => shell(f)); });
      rightHand(f, 0.258, -0.010, { lean: 50, trig: [0.322, -0.034], wide: 0.0165, deep: 0.0200, down: 0.030 });
      leftHand(f, 0.480, -0.002, { wide: 0.0300, deep: 0.0215 });
      flash(f, 0, y, 0.806, 0.210, 0.105);
    },
  },

  /** Twenty shells in a drum. */
  autoshotgun: {
    aim: { y: -0.0880 },
    make(f) {
      const y = 0.010;
      stock(f, 0.088, 0.262, y + 0.004, { part: OF.TAN });
      plate(f, [[0.262, -0.034, 0.008], [0.262, 0.026, 0.008], [0.280, 0.038, 0.006], [0.500, 0.038, 0.006], [0.524, 0.024, 0.006], [0.524, -0.034, 0.006]], 0.0460, STEEL, { bevel: 0.0030 });
      rail(f, 0.284, 0.498, 0.0375);
      slot(f, 0.408, 0.014, 0.080, 0.024, 0.0231); f.moving(MOVE.SLIDE, () => { f.box(0.0205, 0.014, -0.406, 0.0060, 0.0200, 0.072, BOLT); f.box(0.0330, 0.014, -0.380, 0.0240, 0.0100, 0.0100, STEEL); });
      for (const s of [0.300, 0.350, 0.470, 0.510]) for (const x of [-0.0231, 0.0231]) pin(f, s, s > 0.4 ? -0.020 : -0.024, x, 0.0032);
      for (let i = 0; i < 4; i++) f.box(-0.0232, 0.022 - i * 0.0085, -0.330, 0.0012, 0.0030, 0.056, STEEL, 0, 0.0004);
      grip(f, 0.292, -0.030, { part: OF.TAN }); trigger(f, 0.306, 0.354, -0.034);
      plate(f, [[0.390, -0.030], [0.386, -0.054, 0.004], [0.470, -0.054, 0.004], [0.466, -0.030]], 0.0420, STEEL);
      f.moving(MOVE.MAG, () => {
        f.note('well', [0, -0.045, -0.428]).note('mag', [0, -0.120, -0.428]);
        f.box(0, -0.058, -0.428, 0.0360, 0.0360, 0.0560, POLYMER);
        wheel(f, 0.428, -0.118, [[0.0270, 0.0160], [0.0245, 0.0180], [0.0245, 0.0440], [0.0290, 0.0470], [0.0290, 0.0580]], POLYMER);
        for (let i = 0; i < 9; i++) f.at([0, -0.118, -0.428], [i / 9 * 360, 0, 0], () => { for (const x of [-0.0252, 0.0252]) f.box(x, 0.0310, 0, 0.0030, 0.0220, 0.0040, POLYMER, 0, 0.0008); });
        for (const x of [-0.0285, 0.0285]) pin(f, 0.428, -0.118, x, 0.0070);
      });
      tube(f, 0.520, 0.800, y, 0.0135); tube(f, 0.520, 0.730, y + 0.0260, 0.0080, BARREL, { bore: 0.2 });
      // A fore end one can hold on to after twenty.
      f.loft([0.526, 0.560, 0.600, 0.640, 0.680, 0.706].map((s, i) => ({ p: [0, y + 0.004, -s], u: [1, 0, 0], v: [0, 1, 0], a: i === 0 || i === 5 ? 0.0235 : 0.0255, b: 0.0290, e: 4 })), OF.TAN, { seg: 24, ends: 'flat' });
      for (const s of [0.560, 0.600, 0.640, 0.680]) for (const x of [-1, 1]) slot(f, s, y + 0.010, 0.026, 0.0100, x * 0.0256);
      f.turn([[-0.770, 0.0130], [-0.770, 0.0190], [-0.822, 0.0190], [-0.822, 0.0128], [-0.796, 0.0128]], BARREL, { y });
      for (let i = 0; i < 8; i++) f.at([0, y, 0], [0, 0, i * 45], () => f.box(0.0158, 0, -0.826, 0.0050, 0.0055, 0.0120, BARREL));
      reflex(f, 0.384, 0.0440);
      rightHand(f, 0.292, -0.030, { trig: [0.326, -0.046] });
      leftHand(f, 0.612, y + 0.002, { wide: 0.0275, deep: 0.0290 });
      flash(f, 0, y, 0.828, 0.200, 0.095);
    },
  },

  /** One shot at a time and a long way, through a glass. */
  marksman: {
    aim: { y: -0.0880, z: 0.040 },
    make(f) {
      const y = 0.014, T = OF.TAN;
      // A stock with a hole in it, a rest for the cheek and a screw for each.
      plate(f, [[0.098, 0.018, 0.006], [0.098, -0.094, 0.010], [0.124, -0.094, 0.006], [0.150, -0.050, 0.016], [0.262, -0.026, 0.006], [0.262, 0.018, 0.004]], 0.0360, T, { bevel: 0.0045 });
      plate(f, [[0.084, 0.024, 0.006], [0.082, -0.102, 0.008], [0.099, -0.102, 0.003], [0.099, 0.024, 0.003]], 0.0400, RUBBER, { bevel: 0.0050 });
      plate(f, [[0.122, 0.022, 0.004], [0.126, 0.040, 0.008], [0.232, 0.040, 0.008], [0.236, 0.022, 0.004]], 0.0380, POLYMER, { bevel: 0.0060 });
      for (const x of [-1, 1]) { slot(f, 0.190, -0.014, 0.070, 0.022, x * 0.0181); pin(f, 0.150, 0.004, x * 0.0181, 0.0055); pin(f, 0.224, 0.004, x * 0.0181, 0.0040); }
      plate(f, [[0.262, -0.004, 0.004], [0.262, 0.030, 0.008], [0.278, 0.038, 0.006], [0.520, 0.038, 0.003], [0.520, -0.004, 0.003]], 0.0390, STEEL, { bevel: 0.0030 });
      plate(f, [[0.250, 0.004], [0.250, -0.032, 0.008], [0.350, -0.036, 0.004], [0.470, -0.040, 0.010], [0.560, -0.026, 0.016], [0.760, -0.016, 0.006], [0.760, 0.010, 0.003], [0.522, 0.010]], 0.0440, T, { bevel: 0.0040 });
      for (const s of [0.560, 0.606, 0.652, 0.698]) for (const x of [-1, 1]) slot(f, s, -0.004, 0.032, 0.0100, x * 0.0221);
      rail(f, 0.280, 0.600, 0.0375); f.box(0, 0.0285, -0.560, 0.0180, 0.0200, 0.0820, STEEL);
      slot(f, 0.412, 0.016, 0.090, 0.0200, 0.0196);
      f.moving(MOVE.SLIDE, () => {
        f.box(0.0170, 0.0160, -0.408, 0.0060, 0.0170, 0.082, BOLT);
        f.limb([[0.0120, 0.0160, -0.318], [0.0300, 0.0110, -0.314], [0.0480, -0.0060, -0.306]], [0.0056, 0.0048, 0.0052], BOLT, { fine: 4, seg: 12 });
        f.icosphere(0.0520, -0.0110, -0.3045, 0.0098, 16, 12, POLYMER);
      });
      grip(f, 0.292, -0.028, { part: T }); trigger(f, 0.306, 0.354, -0.034);
      f.moving(MOVE.MAG, () => magazine(f, 0.420, -0.036, { long: 0.062, deep: 0.092, wide: 0.0300, bend: 0, lean: 4, ribs: 0 }));
      f.turn([[-0.518, 0], [-0.518, 0.0160], [-0.600, 0.0145], [-0.990, 0.0098], [-0.990, 0]], BARREL, { y });
      for (let i = 0; i < 6; i++) f.at([0, y, 0], [0, 0, i * 60 + 30], () => f.box(0.0118, 0, -0.880, 0.0014, 0.0038, 0.190, BORE, 0, 0.0004));
      // The brake, which sends the gas to the sides.
      f.turn([[-0.984, 0], [-0.984, 0.0135], [-1.046, 0.0135], [-1.046, 0.0060], [-1.020, 0.0060]], STEEL, { y });
      for (const s of [1.000, 1.016, 1.032]) for (const x of [-1, 1]) f.box(x * 0.0125, y, -s, 0.0042, 0.0120, 0.0066, BORE, 0, 0.0004);
      // Two legs, folded forward.
      for (const x of [-1, 1]) { f.limb([[x * 0.0170, -0.022, -0.720], [x * 0.0200, -0.026, -0.800], [x * 0.0210, -0.028, -0.900]], [0.0062, 0.0050, 0.0050], STEEL, { fine: 2, seg: 10 }); f.icosphere(x * 0.0210, -0.0282, -0.905, [0.0075, 0.0075, 0.0110], 12, 8, RUBBER); }
      f.box(0, -0.018, -0.720, 0.0400, 0.0140, 0.0220, STEEL);
      scope(f, 0.225, 0.530, 0.0880, 0.0160, 0.0410);
      rightHand(f, 0.292, -0.028, { trig: [0.326, -0.046] });
      leftHand(f, 0.610, -0.004, { wide: 0.0250, deep: 0.0225 });
      flash(f, 0, y, 1.050, 0.200, 0.085);
    },
  },

  /** Quiet: a pistol with a can on it. */
  sdpistol: {
    hip: { x: 0.082, y: -0.092, z: 0.000, yaw: 0.085, roll: 0.030 },
    aim: { y: -0.0390, z: -0.020 },
    make(f) { pistol(f); can(f, 0.490, 0.668, 0.0170, 0.0178); flash(f, 0, 0.017, 0.672, 0.060, 0.030); },
  },

  /** One in each hand; the left one is this one in a mirror. */
  twins: {
    hip: { x: 0.126, y: -0.096, z: -0.010, yaw: 0.070, roll: 0.060 },
    aim: { x: 0.088, y: -0.070, z: -0.020, yaw: 0.030, roll: 0.030 },
    make(f) { pistol(f, { one: true, slide: OF.CHROME, frame: BOLT, open: true }); flash(f, 0, 0.017, 0.500, 0.130, 0.060); },
  },

  /** Six, and each of them goes through a wall. */
  magnum: {
    hip: { x: 0.084, y: -0.098, z: 0.000, yaw: 0.085, roll: 0.030 },
    aim: { y: -0.0505, z: -0.020 },
    make(f) {
      f.at([0, 0, -0.300], null, () => {
        const M = BOLT, y = 0.0235;
        plate(f, [[0.008, -0.012, 0.006], [0.002, 0.016, 0.008], [0.018, 0.038, 0.005], [0.114, 0.038, 0.002], [0.114, -0.022, 0.003], [0.052, -0.022, 0.006]], 0.0215, M, { bevel: 0.0030 });
        // The cylinder, with a groove between every two chambers.
        f.moving(MOVE.SPIN, () => {
          f.note('axle', [0, 0.0080, -0.081]);
          shaped(f, 0.058, 0.104, 0.0080, 72, (a) => 0.0222 - 0.0042 * Math.pow(Math.max(0, Math.cos(a * 6)), 3), M);
          for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * Math.PI * 2; f.at([0.0142 * Math.cos(a), 0.0080 + 0.0142 * Math.sin(a), -0.0575], null, () => f.turn([[0.0016, 0], [0.0016, 0.0062], [-0.0010, 0.0062]], OF.BRASS, { bevel: 0.0004, solid: false })); }
        });
        tube(f, 0.112, 0.300, y, 0.0112, M, { bore: 0.56 });
        plate(f, [[0.112, -0.004, 0.002], [0.112, 0.020], [0.296, 0.020], [0.292, 0.002, 0.008]], 0.0170, M, { bevel: 0.0040 });
        f.box(0, 0.0375, -0.205, 0.0090, 0.0050, 0.186, M); f.box(0, 0.0330, -0.205, 0.0060, 0.0060, 0.180, M);
        for (const s of [0.140, 0.172, 0.204, 0.236, 0.268]) for (const x of [-1, 1]) slot(f, s, 0.0337, 0.020, 0.0040, x * 0.0032);
        plate(f, [[0.262, 0.0385], [0.290, 0.0385], [0.288, 0.0520, 0.001], [0.280, 0.0520, 0.001]], 0.0032, OF.HOT, { bevel: 0.0006 });
        f.box(0, 0.0420, -0.018, 0.0180, 0.0070, 0.0100, SIGHT); f.box(-0.0062, 0.0480, -0.018, 0.0050, 0.0066, 0.0070, SIGHT); f.box(0.0062, 0.0480, -0.018, 0.0050, 0.0066, 0.0070, SIGHT);
        f.moving(MOVE.OTHER, () => { f.note('hammer', [0, 0.010, -0.014]); f.limb([[0, 0.012, -0.012], [0, 0.030, -0.006], [0, 0.040, 0.004]], [[0.0046, 0.0036], [0.0046, 0.0036], [0.0066, 0.0026]], M, { side: [1, 0, 0], fine: 3, seg: 10 }); });
        trigger(f, 0.054, 0.098, -0.020, 0.030, M);
        grip(f, 0.026, -0.004, { lean: 24, long: 0.106, part: OF.WALNUT, a: 0.0150, b: 0.0225 });
        rightHand(f, 0.026, -0.004, { lean: 24, trig: [0.074, -0.034], wide: 0.0165, deep: 0.0245, down: 0.046 });
        leftRound(f, 0.026, -0.004, { lean: 24, wide: 0.0275, deep: 0.0360 });
      });
      flash(f, 0, 0.0235, 0.606, 0.200, 0.085);
    },
  },

  /** Six barrels that go round. */
  minigun: {
    hip: { x: 0.120, y: -0.150, z: 0.020, yaw: 0.070, roll: 0.020 },
    aim: { x: 0.060, y: -0.135, z: 0.030, yaw: 0.030 },
    make(f) {
      const y = 0.010;
      f.turn([[-0.225, 0], [-0.225, 0.0400], [-0.262, 0.0440], [-0.270, 0.0500], [-0.330, 0.0500], [-0.336, 0.0470], [-0.392, 0.0470], [-0.398, 0.0520], [-0.452, 0.0520], [-0.462, 0.0440], [-0.462, 0]], STEEL, { y });
      for (let i = 0; i < 12; i++) f.at([0, y, 0], [0, 0, i * 30], () => f.box(0.0478, 0, -0.364, 0.0050, 0.0050, 0.050, STEEL));
      for (let i = 0; i < 8; i++) f.at([0, y, 0], [0, 0, i * 45 + 22], () => f.at([0.0410, 0, -0.226], null, () => f.turn([[0.003, 0], [0.003, 0.0042], [-0.002, 0.0042]], BOLT, { bevel: 0.0006, solid: false })));
      f.moving(MOVE.SPIN, () => {
        f.note('axle', [0, y, -0.600]);
        for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; tube(f, 0.455, 0.930, y + 0.0290 * Math.sin(a), 0.0082, BARREL, { x: 0.0290 * Math.cos(a), seg: 14 }); }
        f.turn([[-0.455, 0], [-0.455, 0.0130], [-0.880, 0.0130], [-0.880, 0]], STEEL, { y });
        for (const [s, r] of [[0.520, 0.0420], [0.700, 0.0405], [0.880, 0.0420]]) shaped(f, s - 0.008, s + 0.008, y, 60, (a) => r - 0.0035 * Math.pow(Math.max(0, Math.cos(a * 6 + Math.PI)), 4), STEEL);
      });
      // Carried by a handle on top, fired with the hand behind.
      f.limb([[0, 0.052, -0.246], [0, 0.092, -0.262], [0, 0.100, -0.300], [0, 0.100, -0.400], [0, 0.092, -0.436], [0, 0.056, -0.448]], [0.0085, 0.0085, 0.0105, 0.0105, 0.0085, 0.0085], RUBBER, { fine: 4, seg: 14 });
      f.box(-0.048, y + 0.010, -0.300, 0.0140, 0.0440, 0.0800, OF.HAZARD); f.box(-0.0560, y + 0.018, -0.290, 0.0040, 0.0060, 0.0240, OF.AMBER);
      // The belt, up from the box that is out of the picture.
      let bx = -0.050, by = y - 0.012, turn = -148;
      for (let i = 0; i < 17; i++) {
        f.at([bx, by, -0.424], [0, 0, turn], () => {
          f.turn([[0.038, 0], [0.038, 0.0056], [-0.004, 0.0056], [-0.014, 0.0040], [-0.014, 0]], OF.BRASS, { seg: 12, bevel: 0.0008 });
          f.turn([[-0.013, 0.0038], [-0.026, 0.0028], [-0.036, 0]], OF.COPPER, { seg: 12, bevel: 0.0005 });
          f.box(0, 0.0045, 0.012, 0.0128, 0.0030, 0.0110, STEEL, 0, 0.0008);
        });
        bx += 0.0128 * Math.cos(turn / 57.3); by += 0.0128 * Math.sin(turn / 57.3); turn += 5.5;
      }
      f.box(-0.046, y - 0.012, -0.424, 0.0240, 0.0480, 0.0860, STEEL);
      grip(f, 0.250, y - 0.044, { lean: 14 }); trigger(f, 0.262, 0.308, y - 0.044);
      foregrip(f, 0.420, y - 0.048);
      rightHand(f, 0.250, y - 0.044, { lean: 14, trig: [0.282, y - 0.060] });
      leftGrip(f, 0.420, y - 0.048);
      flash(f, 0, y, 0.936, 0.210, 0.100);
    },
  },

  /** Nine barrels in a block and more lead than aim. */
  hailstorm: {
    hip: { x: 0.112, y: -0.126, z: 0.030, yaw: 0.070 },
    aim: { y: -0.1010, z: 0.050 },
    make(f) {
      const y = 0.006;
      stock(f, 0.088, 0.262, y);
      plate(f, [[0.262, -0.044, 0.010], [0.262, 0.036, 0.012], [0.290, 0.050, 0.008], [0.600, 0.050, 0.008], [0.640, 0.036, 0.008], [0.640, -0.034, 0.008], [0.600, -0.044, 0.008]], 0.0780, STEEL, { bevel: 0.0070 });
      f.box(0, 0.003, -0.470, 0.0800, 0.0100, 0.2600, STEEL); f.box(0, 0.003, -0.300, 0.0808, 0.0700, 0.0240, OF.HAZARD);
      for (let i = 0; i < 9; i++) tube(f, 0.632, 0.690 - (i % 3 === 1 && Math.floor(i / 3) === 1 ? 0 : 0.006), 0.002 + (Math.floor(i / 3) - 1) * 0.0215, 0.0088, BARREL, { x: (i % 3 - 1) * 0.0225, seg: 14 });
      f.box(0, 0.002, -0.644, 0.0720, 0.0660, 0.0120, STEEL);
      for (const x of [-1, 1]) for (let i = 0; i < 6; i++) for (const h of [0.026, -0.022]) { slot(f, 0.360 + i * 0.040, h, 0.024, 0.0090, x * 0.0392); f.box(x * 0.0396, h - 0.0022, -(0.360 + i * 0.040), 0.0010, 0.0024, 0.0190, OF.HOT, 0, 0.0003); }
      rail(f, 0.300, 0.560, 0.0495); reflex(f, 0.384, 0.0560);
      grip(f, 0.292, -0.038); trigger(f, 0.306, 0.354, -0.044);
      f.moving(MOVE.MAG, () => { f.note('well', [0, -0.040, -0.430]).note('mag', [0, -0.110, -0.430]); plate(f, [[0.386, -0.036, 0.003], [0.380, -0.150, 0.008], [0.474, -0.150, 0.008], [0.474, -0.036, 0.003]], 0.0560, POLYMER, { bevel: 0.0050 }); for (const s of [0.405, 0.430, 0.455]) f.box(0, -0.096, -s, 0.0580, 0.0900, 0.0070, POLYMER); });
      foregrip(f, 0.545, -0.044);
      rightHand(f, 0.292, -0.038, { trig: [0.326, -0.056] });
      leftGrip(f, 0.545, -0.044);
      flash(f, 0, 0.002, 0.694, 0.180, 0.110);
    },
  },
};

// --- what throws something that goes off ---------------------------------------------

/** Somewhere to look at numbers, on the left side: a box with a lit pane. */
function gauge(f, s, y, x, part = OF.CYAN, wide = 0.040, high = 0.026) {
  f.box(x, y, -s, 0.0100, high, wide, SIGHT); f.box(x - 0.0052, y, -s, 0.0010, high * 0.55, wide * 0.72, part, 0, 0.0002);
}

const LAUNCHERS = {
  /** The old one: a tube, wood where one holds it, and the head sticking out in front. */
  rpg: {
    hip: { x: 0.150, y: -0.128, z: 0.040, yaw: 0.075, roll: 0.030 },
    aim: { x: 0.046, y: -0.0960, z: 0.040 },
    make(f) {
      const y = 0.030;
      f.turn([[0.120, 0.0200], [0.120, 0.0440], [0.108, 0.0440], [0.020, 0.0225], [-0.180, 0.0225], [-0.180, 0.0200]], OF.OLIVE, { y });
      f.turn([[-0.170, 0], [-0.170, 0.0212], [-0.800, 0.0212], [-0.800, 0.0180], [-0.780, 0.0180]], OF.OLIVE, { y });
      f.turn([[-0.360, 0.0200], [-0.360, 0.0270], [-0.372, 0.0295], [-0.560, 0.0295], [-0.572, 0.0270], [-0.572, 0.0200]], OF.WALNUT, { y });
      for (const s of [0.356, 0.466, 0.576]) f.turn([[-(s - 0.004), 0.0200], [-(s - 0.004), 0.0305], [-(s + 0.004), 0.0305], [-(s + 0.004), 0.0200]], STEEL, { y });
      f.turn([[-0.792, 0.0180], [-0.792, 0.0245], [-0.812, 0.0245], [-0.812, 0.0180]], STEEL, { y });
      plate(f, [[0.236, y - 0.018], [0.236, -0.024, 0.006], [0.352, -0.024, 0.006], [0.352, y - 0.018]], 0.0240, STEEL);
      grip(f, 0.292, -0.020, { part: OF.WALNUT }); trigger(f, 0.306, 0.350, -0.024);
      // The glass on its left, and irons for when that is broken.
      f.box(-0.0260, 0.050, -0.300, 0.0200, 0.0160, 0.0560, STEEL); f.box(-0.0460, 0.0720, -0.312, 0.0280, 0.0340, 0.0700, SIGHT);
      f.turn([[-0.200, 0.0130], [-0.200, 0.0180], [-0.232, 0.0180], [-0.246, 0.0135], [-0.290, 0.0135]], SIGHT, { x: -0.046, y: 0.096 }); f.turn([[-0.206, 0], [-0.206, 0.0140]].reverse(), LENS, { x: -0.046, y: 0.096, solid: false });
      f.turn([[-0.286, 0], [-0.286, 0.0150], [-0.352, 0.0150], [-0.352, 0.0122], [-0.346, 0.0120]], SIGHT, { x: -0.046, y: 0.096 }); f.turn([[-0.3465, 0.0122], [-0.3470, 0]], LENS, { x: -0.046, y: 0.096, solid: false });
      f.box(0, 0.0640, -0.470, 0.0100, 0.0260, 0.0080, SIGHT); f.box(0, 0.0640, -0.690, 0.0060, 0.0300, 0.0070, SIGHT);
      f.moving(MOVE.ROUND, () => {
        f.note('round', [0, y, -0.930]);
        f.turn([[-0.804, 0], [-0.804, 0.0170], [-0.836, 0.0170], [-0.880, 0.0400], [-0.900, 0.0430], [-0.938, 0.0430], [-0.990, 0.0300], [-1.050, 0.0145], [-1.060, 0.0145], [-1.062, 0.0100], [-1.084, 0.0085], [-1.092, 0]], OF.OLIVE, { y, seg: 32 });
        f.turn([[-0.902, 0.0420], [-0.902, 0.0436], [-0.912, 0.0436], [-0.912, 0.0420]], OF.ORANGE, { y, seg: 32, bevel: 0.0004 }); f.turn([[-1.058, 0.0120], [-1.058, 0.0152], [-1.064, 0.0152], [-1.064, 0.0080]], BOLT, { y });
      });
      rightHand(f, 0.292, -0.020, { trig: [0.324, -0.038] });
      leftHand(f, 0.500, y, { wide: 0.0300, deep: 0.0300 });
      flash(f, 0, y, 0.830, 0.300, 0.130);
    },
  },

  /** The one for walkers: longer, thicker, two charges one behind the other. */
  mechkiller: {
    hip: { x: 0.165, y: -0.140, z: 0.050, yaw: 0.072, roll: 0.025 },
    aim: { x: 0.066, y: -0.1080, z: 0.050 },
    make(f) {
      const y = 0.034;
      f.turn([[0.160, 0.0360], [0.160, 0.0560], [0.140, 0.0560], [0.120, 0.0450], [-0.200, 0.0450], [-0.200, 0.0360]], OF.OLIVE, { y, seg: 32 });
      f.turn([[-0.190, 0], [-0.190, 0.0430], [-0.790, 0.0430], [-0.800, 0.0480], [-0.850, 0.0480], [-0.850, 0.0380], [-0.820, 0.0380]], OF.OLIVE, { y, seg: 32 });
      for (const s of [0.200, 0.440, 0.620]) f.turn([[-(s - 0.010), 0.0420], [-(s - 0.010), 0.0480], [-(s + 0.010), 0.0480], [-(s + 0.010), 0.0420]], STEEL, { y, seg: 32 });
      f.turn([[-0.700, 0.0420], [-0.700, 0.0436], [-0.745, 0.0436], [-0.745, 0.0420]], OF.HAZARD, { y, seg: 32, bevel: 0.0004 });
      plate(f, [[0.236, y - 0.036], [0.236, -0.026, 0.006], [0.366, -0.026, 0.006], [0.366, y - 0.036]], 0.0300, STEEL);
      grip(f, 0.292, -0.022); trigger(f, 0.306, 0.350, -0.026); foregrip(f, 0.560, y - 0.044);
      f.box(-0.0540, 0.0640, -0.330, 0.0260, 0.0220, 0.0900, STEEL); plate(f, [[0.250, 0.076, 0.004], [0.250, 0.134, 0.008], [0.400, 0.134, 0.006], [0.400, 0.076, 0.004]], 0.0420, SIGHT, { x: -0.066, bevel: 0.0040 });
      f.box(-0.066, 0.1080, -0.2492, 0.0300, 0.0220, 0.0012, OF.CYAN, 0, 0.0003); f.box(-0.066, 0.1060, -0.4006, 0.0300, 0.0340, 0.0012, LENS, 0, 0.0003); gauge(f, 0.300, 0.110, -0.0880, OF.AMBER);
      f.moving(MOVE.ROUND, () => {
        f.note('round', [0, y, -0.930]);
        f.turn([[-0.822, 0], [-0.822, 0.0370], [-0.870, 0.0370], [-0.900, 0.0400], [-0.950, 0.0400], [-1.010, 0.0240], [-1.040, 0.0170], [-1.100, 0.0170], [-1.130, 0.0080], [-1.138, 0]], OF.TAN, { y, seg: 32 });
        f.turn([[-0.884, 0.0380], [-0.884, 0.0406], [-0.898, 0.0406], [-0.898, 0.0380]], OF.RED, { y, seg: 32, bevel: 0.0004 });
      });
      rightHand(f, 0.292, -0.022, { trig: [0.324, -0.040] });
      leftGrip(f, 0.560, y - 0.044);
      flash(f, 0, y, 0.860, 0.320, 0.150);
    },
  },

  /** Six of them in a cylinder as big as a pan. */
  launcher: {
    aim: { y: -0.1200, z: 0.050 },
    make(f) {
      const y = 0.020;
      stock(f, 0.088, 0.262, 0.012);
      plate(f, [[0.262, -0.036, 0.008], [0.262, 0.046, 0.012], [0.362, 0.062, 0.006], [0.362, -0.046, 0.006]], 0.0420, STEEL, { bevel: 0.0040 });
      f.box(0, 0.0820, -0.440, 0.0260, 0.0120, 0.1900, STEEL); f.box(0, 0.0700, -0.355, 0.0260, 0.0300, 0.0140, STEEL); f.box(0, 0.0560, -0.500, 0.0280, 0.0600, 0.0160, STEEL); f.box(0, -0.0390, -0.430, 0.0220, 0.0120, 0.1500, STEEL);
      f.moving(MOVE.SPIN, () => {
        f.note('axle', [0, y, -0.426]);
        shaped(f, 0.368, 0.486, y, 84, (a) => 0.0580 - 0.0060 * Math.pow(Math.max(0, Math.cos(a * 6)), 2), OF.OLIVE_ALU, { bevel: 0.0020 });
        for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * Math.PI * 2, at = [0.0365 * Math.cos(a), y + 0.0365 * Math.sin(a), 0];
          f.at(at, null, () => { f.turn([[-0.366, 0], [-0.366, 0.0170], [-0.370, 0.0170]], OF.BRASS, { solid: false }); f.turn([[-0.470, 0.0165], [-0.488, 0.0165], [-0.498, 0.0110], [-0.500, 0]], OF.ORANGE, { solid: false }); }); }
      });
      tube(f, 0.486, 0.690, y + 0.0365, 0.0235, BARREL, { bore: 0.86, deep: 0.08, seg: 28 }); rings(f, 0.520, 0.680, 6, y + 0.0365, 0.0262, STEEL, 0.010);
      foregrip(f, 0.575, y + 0.010); f.box(0, y + 0.0140, -0.575, 0.0260, 0.0120, 0.0700, STEEL);
      // The one that goes in from behind, only to be seen on its way there.
      f.note('port', [-0.0316, y - 0.0182, -0.3000]).moving(MOVE.ROUND, () => {
        f.turn([[-0.262, 0], [-0.262, 0.0165], [-0.302, 0.0165], [-0.302, 0.0150]], OF.BRASS, { x: -0.0316, y: y - 0.0182 });
        f.turn([[-0.300, 0.0160], [-0.322, 0.0160], [-0.340, 0.0100], [-0.344, 0]], OF.ORANGE, { x: -0.0316, y: y - 0.0182 });
      });
      grip(f, 0.292, -0.032); trigger(f, 0.306, 0.354, -0.038);
      rail(f, 0.350, 0.530, 0.0875); reflex(f, 0.430, 0.0940, 0.0360);
      rightHand(f, 0.292, -0.032, { trig: [0.326, -0.050] });
      leftGrip(f, 0.575, y + 0.010);
      flash(f, 0, y + 0.0365, 0.696, 0.170, 0.090);
    },
  },

  /** Hot scrap, a handful at a time. */
  flak: {
    aim: { y: -0.1060, z: 0.040 },
    make(f) {
      const y = 0.010;
      butt(f, 0.088, 0.268, 0.004, POLYMER, { drop: 0.086 });
      plate(f, [[0.262, -0.040, 0.010], [0.262, 0.036, 0.014], [0.300, 0.058, 0.010], [0.470, 0.058, 0.010], [0.486, 0.044, 0.006], [0.486, -0.036, 0.006], [0.440, -0.048, 0.010]], 0.0760, OF.OLIVE, { bevel: 0.0080 });
      f.box(0, 0.010, -0.392, 0.0776, 0.0500, 0.0300, OF.HAZARD);
      f.turn([[-0.480, 0], [-0.480, 0.0440], [-0.500, 0.0440], [-0.506, 0.0390], [-0.690, 0.0420], [-0.700, 0.0560], [-0.752, 0.0600], [-0.756, 0.0560], [-0.752, 0.0470], [-0.690, 0.0360], [-0.560, 0.0340], [-0.560, 0]], STEEL, { y, seg: 32 });
      rings(f, 0.530, 0.670, 7, y, 0.0465, STEEL, 0.009);
      for (let i = 0; i < 8; i++) f.at([0, y, 0], [0, 0, i * 45 + 22.5], () => f.box(0.0585, 0, -0.728, 0.0060, 0.0120, 0.0380, BOLT));
      f.box(0, y, -0.6700, 0.0500, 0.0080, 0.0060, STEEL); f.icosphere(0, y, -0.600, [0.0260, 0.0260, 0.0300], 20, 12, OF.HOT);
      // The next ones, in a rack on the side.
      f.box(-0.0410, 0.022, -0.330, 0.0100, 0.0560, 0.0800, STEEL);
      f.moving(MOVE.MAG, () => { f.note('well', [-0.040, 0.010, -0.330]).note('mag', [-0.060, -0.020, -0.330]); for (let i = 0; i < 3; i++) f.at([-0.0560, 0.0460, -(0.304 + i * 0.0260)], [-90, 0, 0], () => { f.turn([[0, 0], [0, 0.0115], [-0.050, 0.0115], [-0.050, 0]], OF.BRASS, { bevel: 0.0014 }); f.icosphere(0, 0, -0.050, [0.0100, 0.0100, 0.0080], 14, 8, OF.HOT); }); });
      grip(f, 0.292, -0.034); trigger(f, 0.306, 0.354, -0.040); foregrip(f, 0.565, y - 0.038);
      f.note('port', [0, -0.052, -0.392]).moving(MOVE.ROUND, () => f.at([0, -0.052, -0.366], null, () => { f.turn([[0, 0], [0, 0.0115], [-0.050, 0.0115], [-0.050, 0]], OF.BRASS, { bevel: 0.0014 }); f.icosphere(0, 0, -0.050, [0.0100, 0.0100, 0.0080], 14, 8, OF.HOT); }));
      rail(f, 0.310, 0.470, 0.0575); reflex(f, 0.390, 0.0640);
      rightHand(f, 0.292, -0.034, { trig: [0.326, -0.052] });
      leftGrip(f, 0.565, y - 0.038);
      flash(f, 0, y, 0.758, 0.200, 0.140);
    },
  },

  /** Four at once, each with a mind of its own. */
  swarm: {
    hip: { x: 0.170, y: -0.150, z: 0.080, yaw: 0.070, roll: 0.020 },
    aim: { x: 0.096, y: -0.1100, z: 0.080 },
    make(f) {
      const y = 0.052;
      plate(f, [[0.120, y - 0.060, 0.010], [0.120, y + 0.060, 0.012], [0.180, y + 0.070, 0.012], [0.720, y + 0.070, 0.012], [0.760, y + 0.062, 0.010], [0.760, y - 0.062, 0.010], [0.720, y - 0.070, 0.012], [0.180, y - 0.070, 0.012]], 0.1360, OF.OLIVE, { bevel: 0.0100 });
      for (const s of [0.230, 0.470, 0.690]) f.box(0, y, -s, 0.1420, 0.1460, 0.0200, STEEL); f.box(0, y, -0.560, 0.1370, 0.0360, 0.0400, OF.HAZARD);
      for (const a of [-1, 1]) for (const b of [-1, 1]) f.turn([[-0.750, 0.0300], [-0.750, 0.0315], [-0.786, 0.0315], [-0.786, 0.0275], [-0.740, 0.0275], [-0.740, 0]], STEEL, { x: a * 0.0330, y: y + b * 0.0330, seg: 28 });
      f.moving(MOVE.ROUND, () => { f.note('round', [0, y, -0.760]); for (const a of [-1, 1]) for (const b of [-1, 1]) { f.turn([[-0.742, 0], [-0.742, 0.0250], [-0.764, 0.0250], [-0.800, 0.0150], [-0.822, 0]], OF.WHITE, { x: a * 0.0330, y: y + b * 0.0330, seg: 24 }); f.turn([[-0.794, 0.0175], [-0.8245, 0.0010], [-0.8250, 0]], OF.RED, { x: a * 0.0330, y: y + b * 0.0330, seg: 24, solid: false }); } });
      plate(f, [[0.320, y + 0.040, 0.004], [0.320, y + 0.096, 0.008], [0.440, y + 0.096, 0.006], [0.440, y + 0.040, 0.004]], 0.0400, SIGHT, { x: -0.0960, bevel: 0.0040 }); f.box(-0.0960, y + 0.0700, -0.3192, 0.0300, 0.0230, 0.0012, OF.CYAN, 0, 0.0003); f.box(-0.0960, y + 0.0700, -0.4408, 0.0300, 0.0300, 0.0012, LENS, 0, 0.0003);
      f.box(-0.0720, y + 0.0560, -0.380, 0.0160, 0.0200, 0.0600, STEEL);
      plate(f, [[0.236, y - 0.068], [0.236, -0.036, 0.006], [0.366, -0.036, 0.006], [0.366, y - 0.068]], 0.0300, STEEL);
      grip(f, 0.292, -0.032); trigger(f, 0.306, 0.350, -0.036); foregrip(f, 0.560, y - 0.070);
      rightHand(f, 0.292, -0.032, { trig: [0.324, -0.050] });
      leftGrip(f, 0.560, y - 0.070);
      flash(f, 0, y, 0.792, 0.280, 0.150);
    },
  },

  /** Two horns and a coil between them: what it hits has no current any more. */
  emp: {
    aim: { y: -0.1000, z: 0.050 },
    make(f) {
      const y = 0.012;
      stock(f, 0.088, 0.262, y);
      plate(f, [[0.262, -0.036, 0.008], [0.262, 0.036, 0.012], [0.300, 0.050, 0.010], [0.500, 0.050, 0.010], [0.530, 0.034, 0.006], [0.530, -0.030, 0.006], [0.470, -0.040, 0.010]], 0.0620, STEEL, { bevel: 0.0060 });
      f.turn([[-0.520, 0], [-0.520, 0.0300], [-0.700, 0.0300], [-0.700, 0.0220], [-0.690, 0]], POLYMER, { y, seg: 28 }); rings(f, 0.545, 0.685, 5, y, 0.0345, OF.COPPER, 0.014); rings(f, 0.5625, 0.6675, 4, y, 0.0315, OF.SPARK, 0.008);
      for (const x of [-1, 1]) f.limb([[x * 0.0300, y, -0.560], [x * 0.0480, y, -0.640], [x * 0.0520, y, -0.740], [x * 0.0360, y, -0.830], [x * 0.0230, y, -0.850]], [[0.0130, 0.0075], [0.0140, 0.0080], [0.0120, 0.0075], [0.0085, 0.0060], [0.0050, 0.0045]], BOLT, { fine: 5, seg: 16, e: 3 });
      f.icosphere(0, y, -0.735, 0.0170, 20, 14, OF.SPARK); f.turn([[-0.698, 0], [-0.698, 0.0080], [-0.722, 0.0060], [-0.722, 0]], OF.COPPER, { y });
      f.moving(MOVE.MAG, () => { f.note('well', [0, -0.030, -0.420]).note('mag', [0, -0.080, -0.420]); f.box(0, -0.066, -0.420, 0.0440, 0.0760, 0.0640, POLYMER); f.box(0, -0.066, -0.420, 0.0452, 0.0500, 0.0120, OF.SPARK, 0, 0.0004); f.box(0, -0.066, -0.442, 0.0452, 0.0500, 0.0050, OF.SPARK, 0, 0.0004); });
      gauge(f, 0.350, 0.018, -0.0330, OF.CYAN);
      grip(f, 0.292, -0.030); trigger(f, 0.306, 0.354, -0.036); foregrip(f, 0.580, y - 0.030);
      rail(f, 0.310, 0.490, 0.0495); reflex(f, 0.390, 0.0560);
      rightHand(f, 0.292, -0.030, { trig: [0.326, -0.048] });
      leftGrip(f, 0.580, y - 0.030);
      flash(f, 0, y, 0.850, 0.140, 0.080);
    },
  },

  /** Too small for what it does. */
  warhead: {
    hip: { x: 0.165, y: -0.150, z: 0.060, yaw: 0.070, roll: 0.020 },
    aim: { x: 0.086, y: -0.1200, z: 0.060 },
    make(f) {
      const y = 0.048;
      f.turn([[0.060, 0], [0.060, 0.0500], [0.040, 0.0660], [-0.200, 0.0700], [-0.210, 0.0760], [-0.250, 0.0760], [-0.260, 0.0700], [-0.560, 0.0700], [-0.570, 0.0780], [-0.640, 0.0780], [-0.650, 0.0720], [-0.650, 0.0620], [-0.600, 0.0600], [-0.600, 0]], STEEL, { y, seg: 40 });
      f.turn([[-0.470, 0.0690], [-0.470, 0.0712], [-0.530, 0.0712], [-0.530, 0.0690]], OF.HAZARD, { y, seg: 40, bevel: 0.0005 });
      for (let i = 0; i < 4; i++) f.at([0, y, 0], [0, 0, i * 90 + 45], () => f.box(0.0740, 0, -0.400, 0.0120, 0.0260, 0.2600, POLYMER));
      f.moving(MOVE.ROUND, () => {
        f.note('round', [0, y, -0.700]);
        f.turn([[-0.606, 0], [-0.606, 0.0580], [-0.660, 0.0580], [-0.760, 0.0400], [-0.830, 0.0160], [-0.846, 0]], OF.ORANGE, { y, seg: 40 }); f.turn([[-0.664, 0.0560], [-0.664, 0.0590], [-0.676, 0.0570], [-0.676, 0.0530]], OF.WHITE, { y, seg: 40, bevel: 0.0004 }); f.turn([[-0.826, 0.0150], [-0.826, 0.0180], [-0.850, 0.0090], [-0.866, 0]], BOLT, { y });
      });
      plate(f, [[0.300, y + 0.046, 0.004], [0.300, y + 0.100, 0.008], [0.410, y + 0.100, 0.006], [0.410, y + 0.046, 0.004]], 0.0420, SIGHT, { x: -0.0860, bevel: 0.0040 }); f.box(-0.0860, y + 0.0730, -0.2992, 0.0320, 0.0250, 0.0012, OF.AMBER, 0, 0.0003); f.box(-0.0860, y + 0.0730, -0.4108, 0.0320, 0.0320, 0.0012, LENS, 0, 0.0003); f.box(-0.0680, y + 0.0460, -0.350, 0.0200, 0.0200, 0.0600, STEEL);
      plate(f, [[0.236, y - 0.066], [0.236, -0.036, 0.006], [0.366, -0.036, 0.006], [0.366, y - 0.066]], 0.0320, STEEL);
      grip(f, 0.292, -0.032); trigger(f, 0.306, 0.350, -0.036); foregrip(f, 0.540, y - 0.070);
      rightHand(f, 0.292, -0.032, { trig: [0.324, -0.050] });
      leftGrip(f, 0.540, y - 0.070);
      flash(f, 0, y, 0.700, 0.320, 0.160);
    },
  },

  /** To be seen by, and it burns whoever sees it from too near. */
  flare: {
    hip: { x: 0.100, y: -0.096, z: 0.000, yaw: 0.085, roll: 0.040 },
    aim: { y: -0.0500, z: -0.020 },
    make(f) {
      f.at([0, 0, -0.300], null, () => {
        plate(f, [[0.004, -0.008, 0.006], [0.000, 0.022, 0.010], [0.020, 0.036, 0.008], [0.092, 0.036, 0.003], [0.092, -0.014, 0.004], [0.050, -0.014, 0.006]], 0.0300, OF.ORANGE, { bevel: 0.0040 });
        f.moving(MOVE.SLIDE, () => {
          f.note('hinge', [0, -0.006, -0.098]);
          f.turn([[-0.090, 0], [-0.090, 0.0205], [-0.112, 0.0205], [-0.116, 0.0185], [-0.236, 0.0185], [-0.240, 0.0205], [-0.256, 0.0205], [-0.256, 0.0152], [-0.170, 0.0152], [-0.170, 0]], OF.ORANGE, { y: 0.0160, seg: 28 });
          plate(f, [[0.094, -0.012, 0.003], [0.094, 0.004], [0.190, 0.004], [0.180, -0.008, 0.006]], 0.0160, OF.ORANGE);
          f.box(0, 0.0395, -0.244, 0.0040, 0.0100, 0.0100, OF.ORANGE);
        });
        f.note('chamber', [0, 0.0160, -0.0900]).moving(MOVE.ROUND, () => { f.turn([[-0.088, 0], [-0.088, 0.0140], [-0.092, 0.0140]], OF.BRASS, { y: 0.0160, solid: false }); f.turn([[-0.176, 0.0148], [-0.180, 0.0100], [-0.182, 0]], OF.HOT, { y: 0.0160, solid: false }); });
        f.moving(MOVE.OTHER, () => { f.note('hammer', [0, 0.016, -0.010]); f.limb([[0, 0.018, -0.012], [0, 0.036, -0.004], [0, 0.044, 0.008]], [[0.0050, 0.0040], [0.0050, 0.0040], [0.0070, 0.0030]], STEEL, { side: [1, 0, 0], fine: 3, seg: 10 }); });
        f.box(0, 0.0390, -0.030, 0.0140, 0.0070, 0.0080, OF.ORANGE); pin(f, 0.074, 0.006, -0.0150, 0.0042); pin(f, 0.074, 0.006, 0.0150, 0.0042);
        trigger(f, 0.048, 0.090, -0.012, 0.029, OF.ORANGE); grip(f, 0.028, -0.004, { lean: 20, long: 0.100, a: 0.0150, b: 0.0225 });
        rightHand(f, 0.028, -0.004, { lean: 20, trig: [0.068, -0.026], wide: 0.0162, deep: 0.0240, down: 0.045 });
        // The other one, which only comes to load it.
        f.moving(MOVE.LEFT, () => f.at([0, 0.0150, -0.0600], [45, -78, 90], () => hand(f, { side: -1, wide: 0.0135, deep: 0.0135, reach: 176, wrist: [0.022, -0.026, 0.080], arm: [0.060, -0.060, 0.300] })));
      });
      flash(f, 0, 0.016, 0.560, 0.130, 0.060);
    },
  },
};

// --- what throws light -------------------------------------------------------------------

const BEAMS = {
  /** Two rails and a splinter of steel between them, very fast. */
  railgun: {
    aim: { y: -0.1000, z: 0.040 },
    make(f) {
      const y = 0.010;
      stock(f, 0.088, 0.262, y);
      plate(f, [[0.262, -0.036, 0.008], [0.262, 0.034, 0.010], [0.290, 0.048, 0.008], [0.500, 0.048, 0.008], [0.540, 0.032, 0.008], [0.540, -0.030, 0.006], [0.480, -0.040, 0.010]], 0.0520, STEEL, { bevel: 0.0050 });
      for (const h of [-1, 1]) {
        plate(f, [[0.520, y + h * 0.0085], [0.520, y + h * 0.0260, 0.004], [0.900, y + h * 0.0240, 0.006], [0.965, y + h * 0.0140, 0.004], [0.965, y + h * 0.0060]], 0.0240, STEEL, { bevel: 0.0026 });
        f.box(0, y + h * 0.0062, -0.750, 0.0130, 0.0040, 0.4300, OF.COPPER);
      }
      f.box(0, y, -0.735, 0.0050, 0.0036, 0.4000, OF.CYAN, 0, 0.0004);
      for (const s of [0.580, 0.660, 0.740, 0.820, 0.900]) { f.box(0, y, -s, 0.0330, 0.0610, 0.0140, POLYMER); f.box(-0.0168, y, -s, 0.0010, 0.0260, 0.0050, OF.CYAN, 0, 0.0002); f.box(0.0168, y, -s, 0.0010, 0.0260, 0.0050, OF.CYAN, 0, 0.0002); }
      // What it saves the current up in.
      for (let i = 0; i < 4; i++) f.at([-0.0250, 0.004, -(0.392 + i * 0.0300)], [0, 0, 0], () => { post(f, 0, -0.020, 0.022, 0.0118, OF.COPPER); post(f, 0, 0.0215, 0.0290, 0.0085, STEEL); });
      f.moving(MOVE.MAG, () => { f.note('well', [0, -0.036, -0.420]).note('mag', [0, -0.080, -0.420]); f.box(0, -0.062, -0.420, 0.0300, 0.0700, 0.0560, POLYMER); f.box(0, -0.070, -0.420, 0.0312, 0.0340, 0.0060, OF.CYAN, 0, 0.0004); });
      grip(f, 0.292, -0.030); trigger(f, 0.306, 0.354, -0.036);
      rail(f, 0.300, 0.500, 0.0475); reflex(f, 0.390, 0.0540);
      rightHand(f, 0.292, -0.030, { trig: [0.326, -0.048] });
      leftHand(f, 0.620, y - 0.004, { wide: 0.0200, deep: 0.0300 });
      flash(f, 0, y, 0.970, 0.260, 0.060);
    },
  },

  /** Forty small suns to a cell. */
  plasma: {
    aim: { y: -0.1040, z: 0.040 },
    make(f) {
      const y = 0.012;
      stock(f, 0.088, 0.262, y);
      plate(f, [[0.262, -0.036, 0.010], [0.262, 0.034, 0.012], [0.294, 0.054, 0.010], [0.440, 0.054, 0.010], [0.470, 0.040, 0.008], [0.470, -0.032, 0.008]], 0.0600, POLYMER, { bevel: 0.0080 });
      f.turn([[-0.462, 0], [-0.462, 0.0340], [-0.480, 0.0380], [-0.500, 0.0380], [-0.504, 0.0260], [-0.620, 0.0260], [-0.624, 0.0360], [-0.660, 0.0360], [-0.664, 0.0300], [-0.664, 0]], STEEL, { y, seg: 32 });
      f.turn([[-0.500, 0], [-0.500, 0.0295], [-0.626, 0.0295], [-0.626, 0]], OF.CYAN, { y, seg: 28, solid: false });
      for (let i = 0; i < 6; i++) f.at([0, y, 0], [0, 0, i * 60], () => f.box(0.0330, 0, -0.562, 0.0075, 0.0100, 0.1300, STEEL));
      for (let i = 0; i < 3; i++) f.at([0, y, 0], [0, 0, i * 120 + 90], () => f.limb([[0.0310, 0, -0.650], [0.0350, 0, -0.710], [0.0260, 0, -0.770], [0.0150, 0, -0.795]], [[0.0085, 0.0055], [0.0090, 0.0055], [0.0065, 0.0045], [0.0030, 0.0030]], BOLT, { fine: 5, seg: 14, e: 3 }));
      f.turn([[-0.662, 0], [-0.662, 0.0150], [-0.690, 0.0120], [-0.700, 0]], OF.CYAN, { y, solid: false });
      f.moving(MOVE.MAG, () => { f.note('well', [0, -0.032, -0.410]).note('mag', [0, -0.080, -0.410]); f.at([0, -0.074, -0.410], [-90, 0, 0], () => { f.turn([[0.046, 0], [0.046, 0.0230], [0.034, 0.0230], [0.032, 0.0190], [-0.026, 0.0190], [-0.028, 0.0230], [-0.040, 0.0230], [-0.040, 0]], STEEL); f.turn([[0.0325, 0], [0.0325, 0.0200], [-0.0265, 0.0200], [-0.0265, 0]], OF.CYAN, { solid: false }); }); });
      for (let i = 0; i < 4; i++) for (const x of [-1, 1]) slot(f, 0.320 + i * 0.030, 0.020, 0.020, 0.0100, x * 0.0302);
      gauge(f, 0.440, -0.010, -0.0320, OF.CYAN, 0.036, 0.022);
      grip(f, 0.292, -0.030); trigger(f, 0.306, 0.354, -0.036); foregrip(f, 0.560, y - 0.034);
      rail(f, 0.300, 0.440, 0.0535); reflex(f, 0.380, 0.0600);
      rightHand(f, 0.292, -0.030, { trig: [0.326, -0.048] });
      leftGrip(f, 0.560, y - 0.034);
      flash(f, 0, y, 0.790, 0.120, 0.080);
    },
  },

  /** White, thin and exact. */
  particle: {
    aim: { y: -0.0880, z: 0.040 },
    make(f) {
      const y = 0.014, W = OF.SHELL;
      butt(f, 0.088, 0.268, 0.008, W, { drop: 0.090 });
      plate(f, [[0.262, -0.034, 0.010], [0.262, 0.036, 0.012], [0.440, 0.036, 0.010], [0.560, 0.026, 0.020], [0.600, 0.022, 0.004], [0.600, -0.004, 0.004], [0.500, -0.022, 0.020], [0.440, -0.036, 0.010]], 0.0440, W, { bevel: 0.0080 });
      f.box(0, 0.008, -0.430, 0.0452, 0.0140, 0.1300, POLYMER); f.box(0, 0.008, -0.430, 0.0462, 0.0070, 0.1180, OF.CYAN, 0, 0.0004);
      f.turn([[-0.590, 0], [-0.590, 0.0165], [-0.640, 0.0140], [-0.900, 0.0098], [-0.900, 0]], W, { y }); tube(f, 0.890, 0.960, y, 0.0068, BOLT);
      for (const s of [0.690, 0.780, 0.870]) { f.turn([[-(s - 0.012), 0.0100], [-(s - 0.012), 0.0170], [-(s + 0.012), 0.0160], [-(s + 0.012), 0.0100]], POLYMER, { y }); f.turn([[-(s - 0.002), 0.0150], [-(s - 0.002), 0.0174], [-(s + 0.002), 0.0174], [-(s + 0.002), 0.0150]], OF.CYAN, { y, bevel: 0.0003 }); }
      f.moving(MOVE.MAG, () => { f.note('well', [0, -0.032, -0.400]).note('mag', [0, -0.076, -0.400]); plate(f, [[0.374, -0.030, 0.003], [0.370, -0.086, 0.006], [0.428, -0.086, 0.006], [0.426, -0.030, 0.003]], 0.0280, POLYMER, { bevel: 0.0040 }); f.box(0, -0.064, -0.400, 0.0292, 0.0240, 0.0060, OF.CYAN, 0, 0.0004); });
      grip(f, 0.292, -0.030); trigger(f, 0.306, 0.354, -0.034);
      rail(f, 0.290, 0.480, 0.0355); scope(f, 0.255, 0.470, 0.0800, 0.0150, 0.0350);
      rightHand(f, 0.292, -0.030, { trig: [0.326, -0.046] });
      leftHand(f, 0.560, y - 0.006, { wide: 0.0235, deep: 0.0235 });
      flash(f, 0, y, 0.965, 0.160, 0.050);
    },
  },

  /** A hole in the world, carried by two hands. */
  void: {
    hip: { x: 0.130, y: -0.140, z: 0.040, yaw: 0.070, roll: 0.030 },
    aim: { y: -0.1240, z: 0.040 },
    make(f) {
      const y = 0.016;
      plate(f, [[0.180, -0.030, 0.010], [0.180, 0.050, 0.014], [0.230, 0.070, 0.012], [0.390, 0.070, 0.012], [0.410, 0.058, 0.006], [0.410, -0.038, 0.006], [0.370, -0.044, 0.010]], 0.0900, STEEL, { bevel: 0.0100 });
      for (const x of [-1, 1]) { f.box(x * 0.0465, 0.022, -0.270, 0.0060, 0.0500, 0.1200, POLYMER); for (let i = 0; i < 4; i++) f.box(x * 0.0500, 0.036 - i * 0.0110, -0.270, 0.0012, 0.0040, 0.0900, OF.VOID, 0, 0.0003); }
      // The thing itself, in a cage.
      f.icosphere(0, y, -0.500, 0.0440, 32, 22, OF.VOID);
      f.turn([[-0.404, 0], [-0.404, 0.0560], [-0.430, 0.0600], [-0.446, 0.0560], [-0.446, 0.0420]], STEEL, { y, seg: 36 });
      f.turn([[-0.556, 0.0440], [-0.556, 0.0600], [-0.590, 0.0640], [-0.612, 0.0600], [-0.612, 0.0460], [-0.560, 0.0420]], STEEL, { y, seg: 36 });
      for (let i = 0; i < 6; i++) f.at([0, y, 0], [0, 0, i * 60 + 30], () => { f.limb([[0.0560, 0, -0.420], [0.0660, 0, -0.470], [0.0680, 0, -0.520], [0.0600, 0, -0.580]], [[0.0070, 0.0060]], BOLT, { fine: 4, seg: 12, e: 3 }); f.limb([[0.0560, 0, -0.600], [0.0620, 0, -0.660], [0.0480, 0, -0.730], [0.0340, 0, -0.752]], [[0.0100, 0.0070], [0.0100, 0.0065], [0.0070, 0.0050], [0.0030, 0.0030]], STEEL, { fine: 5, seg: 14, e: 3 }); });
      rings(f, 0.625, 0.665, 2, y, 0.0450, OF.VOID, 0.006);
      f.moving(MOVE.MAG, () => { f.note('well', [0, -0.036, -0.360]).note('mag', [0, -0.090, -0.360]); f.box(0, -0.074, -0.360, 0.0500, 0.0800, 0.0560, POLYMER); f.box(0, -0.074, -0.360, 0.0512, 0.0500, 0.0140, OF.VOID, 0, 0.0004); });
      grip(f, 0.250, -0.026); trigger(f, 0.264, 0.312, -0.032); foregrip(f, 0.560, y - 0.062);
      f.limb([[0, 0.066, -0.220], [0, 0.098, -0.240], [0, 0.102, -0.300], [0, 0.098, -0.370], [0, 0.066, -0.392]], [0.0075, 0.0075, 0.0095, 0.0075, 0.0075], RUBBER, { fine: 5, seg: 14 });
      rightHand(f, 0.250, -0.026, { trig: [0.284, -0.044] });
      leftGrip(f, 0.560, y - 0.062);
      flash(f, 0, y, 0.752, 0.140, 0.120);
    },
  },

  /** Lightning, in small portions. */
  volt: {
    aim: { y: -0.0960, z: 0.050 },
    make(f) {
      const y = 0.010;
      stock(f, 0.088, 0.262, y);
      plate(f, [[0.262, -0.034, 0.008], [0.262, 0.034, 0.010], [0.284, 0.044, 0.008], [0.450, 0.044, 0.008], [0.468, 0.032, 0.006], [0.468, -0.030, 0.006]], 0.0480, STEEL, { bevel: 0.0050 });
      f.turn([[-0.460, 0], [-0.460, 0.0150], [-0.690, 0.0110], [-0.690, 0]], POLYMER, { y });
      for (let i = 0; i < 7; i++) f.turn([[-(0.480 + i * 0.0290), 0.0120], [-(0.480 + i * 0.0290), 0.0290 - i * 0.0013], [-(0.492 + i * 0.0290), 0.0290 - i * 0.0013], [-(0.492 + i * 0.0290), 0.0120]], i % 2 ? OF.SPARK : OF.COPPER, { y, seg: 28, bevel: 0.0024 });
      for (const x of [-1, 1]) f.limb([[x * 0.0170, y, -0.672], [x * 0.0300, y, -0.700], [x * 0.0280, y, -0.745], [x * 0.0110, y, -0.775]], [[0.0060, 0.0050], [0.0060, 0.0050], [0.0045, 0.0040], [0.0022, 0.0022]], BOLT, { fine: 5, seg: 12 });
      f.icosphere(0, y, -0.700, 0.0110, 18, 12, OF.CHROME);
      f.moving(MOVE.MAG, () => { f.note('well', [0, -0.032, -0.400]).note('mag', [0, -0.080, -0.400]); f.at([0, -0.070, -0.400], [-90, 0, 0], () => { f.turn([[0.044, 0], [0.044, 0.0190], [-0.040, 0.0190], [-0.040, 0]], POLYMER); for (const h of [-0.022, -0.004, 0.014]) f.turn([[h + 0.004, 0.0180], [h + 0.004, 0.0204], [h - 0.004, 0.0204], [h - 0.004, 0.0180]], OF.SPARK, { bevel: 0.0005 }); }); });
      for (const x of [-1, 1]) f.limb([[x * 0.0230, -0.020, -0.440], [x * 0.0360, -0.030, -0.480], [x * 0.0320, -0.014, -0.540], [x * 0.0200, 0.002, -0.560]], [0.0042], OF.RED, { fine: 6, seg: 10 });
      gauge(f, 0.330, 0.012, -0.0260, OF.SPARK, 0.040, 0.024);
      grip(f, 0.292, -0.028); trigger(f, 0.306, 0.354, -0.034); foregrip(f, 0.520, y - 0.026);
      rail(f, 0.290, 0.450, 0.0435); reflex(f, 0.380, 0.0500);
      rightHand(f, 0.292, -0.028, { trig: [0.326, -0.046] });
      leftGrip(f, 0.520, y - 0.026);
      flash(f, 0, y, 0.775, 0.100, 0.070);
    },
  },

  /** One long one that does not let go. */
  storm: {
    aim: { y: -0.0960, z: 0.050 },
    make(f) {
      const y = 0.012, W = OF.SHELL;
      butt(f, 0.088, 0.268, 0.008, POLYMER, { drop: 0.088 });
      plate(f, [[0.262, -0.036, 0.010], [0.262, 0.036, 0.014], [0.300, 0.046, 0.010], [0.460, 0.046, 0.012], [0.490, 0.030, 0.010], [0.490, -0.026, 0.008], [0.440, -0.038, 0.012]], 0.0560, W, { bevel: 0.0090 });
      f.turn([[-0.480, 0], [-0.480, 0.0260], [-0.700, 0.0180], [-0.740, 0.0240], [-0.780, 0.0300], [-0.784, 0.0260], [-0.740, 0.0120], [-0.740, 0]], STEEL, { y, seg: 32 });
      for (let i = 0; i < 8; i++) { const s = 0.505 + i * 0.0240, r = lerp(0.0310, 0.0245, i / 7); f.turn([[-(s - 0.006), 0.0170], [-(s - 0.006), r], [-(s + 0.006), r], [-(s + 0.006), 0.0170]], OF.COPPER, { y, seg: 28, bevel: 0.0020 }); }
      for (let i = 0; i < 4; i++) f.at([0, y, 0], [0, 0, i * 90 + 45], () => f.limb([[0.0290, 0, -0.490], [0.0350, 0, -0.560], [0.0320, 0, -0.660], [0.0240, 0, -0.720]], [[0.0055, 0.0045]], OF.SPARK, { fine: 4, seg: 10 }));
      f.icosphere(0, y, -0.756, [0.0100, 0.0100, 0.0160], 18, 12, OF.SPARK);
      f.moving(MOVE.MAG, () => { f.note('well', [0, -0.034, -0.400]).note('mag', [0, -0.080, -0.400]); plate(f, [[0.366, -0.030, 0.004], [0.360, -0.106, 0.010], [0.430, -0.106, 0.010], [0.432, -0.030, 0.004]], 0.0360, POLYMER, { bevel: 0.0050 }); for (const h of [-0.056, -0.072, -0.088]) f.box(0, h, -0.396, 0.0372, 0.0060, 0.0440, OF.SPARK, 0, 0.0005); });
      gauge(f, 0.330, 0.010, -0.0300, OF.CYAN);
      grip(f, 0.292, -0.030); trigger(f, 0.306, 0.354, -0.036); foregrip(f, 0.545, y - 0.030);
      rail(f, 0.300, 0.450, 0.0455); reflex(f, 0.380, 0.0520);
      rightHand(f, 0.292, -0.030, { trig: [0.326, -0.048] });
      leftGrip(f, 0.545, y - 0.030);
      flash(f, 0, y, 0.786, 0.090, 0.070);
    },
  },

  /** A beam, a slow ball, and what happens when the one meets the other. */
  combo: {
    aim: { y: -0.1000, z: 0.045 },
    make(f) {
      const y = 0.012, W = OF.SHELL;
      butt(f, 0.088, 0.268, 0.006, W, { drop: 0.088 });
      plate(f, [[0.262, -0.038, 0.012], [0.262, 0.034, 0.012], [0.310, 0.050, 0.014], [0.480, 0.050, 0.014], [0.540, 0.032, 0.014], [0.540, -0.026, 0.010], [0.460, -0.042, 0.016]], 0.0700, W, { bevel: 0.0120 });
      plate(f, [[0.330, -0.026, 0.008], [0.330, 0.034, 0.010], [0.470, 0.034, 0.010], [0.500, 0.020, 0.010], [0.500, -0.026, 0.008]], 0.0730, POLYMER, { bevel: 0.0020 });
      for (const x of [-1, 1]) for (let i = 0; i < 3; i++) f.at([x * 0.0360, 0.004, -(0.370 + i * 0.044)], [0, x * 90, 0], () => { f.turn([[0.0040, 0], [0.0040, 0.0120], [-0.002, 0.0140]], STEEL, { solid: false }); f.turn([[0.0046, 0], [0.0046, 0.0085], [0.0030, 0.0085]], OF.VIOLET, { solid: false, bevel: 0.0004 }); });
      f.turn([[-0.530, 0], [-0.530, 0.0290], [-0.560, 0.0290], [-0.566, 0.0200], [-0.720, 0.0200], [-0.726, 0.0260], [-0.756, 0.0260], [-0.760, 0.0200], [-0.756, 0.0135], [-0.720, 0.0110], [-0.720, 0]], STEEL, { y, seg: 32 });
      rings(f, 0.590, 0.700, 4, y, 0.0250, OF.VIOLET, 0.010); f.turn([[-0.722, 0.0120], [-0.7225, 0]], OF.VIOLET, { y, solid: false });
      f.moving(MOVE.MAG, () => { f.note('well', [0, -0.036, -0.410]).note('mag', [0, -0.080, -0.410]); f.box(0, -0.068, -0.410, 0.0420, 0.0640, 0.0700, POLYMER, 0, 0.0040); f.box(0, -0.070, -0.410, 0.0432, 0.0220, 0.0500, OF.VIOLET, 0, 0.0005); });
      grip(f, 0.292, -0.034); trigger(f, 0.306, 0.354, -0.040);
      rail(f, 0.320, 0.480, 0.0495); reflex(f, 0.390, 0.0560);
      rightHand(f, 0.292, -0.034, { trig: [0.326, -0.052] });
      leftHand(f, 0.620, y, { wide: 0.0215, deep: 0.0215 });
      flash(f, 0, y, 0.762, 0.140, 0.065);
    },
  },

  /** Needles of glass that grow back. */
  splinter: {
    aim: { y: -0.1010, z: 0.045 },
    make(f) {
      const y = 0.008;
      stock(f, 0.088, 0.262, y);
      plate(f, [[0.262, -0.036, 0.004], [0.262, 0.030, 0.006], [0.300, 0.050, 0.004], [0.440, 0.050, 0.004], [0.500, 0.026, 0.004], [0.500, -0.022, 0.004], [0.440, -0.040, 0.006]], 0.0500, STEEL, { bevel: 0.0036 });
      // A mouth of plates, one inside the other, and what grows in it.
      for (const [k, s, l] of [[1, 0.490, 0.210], [0.78, 0.520, 0.220]]) for (const h of [-1, 1]) plate(f, [[s, y + h * 0.012 * k], [s, y + h * 0.030 * k, 0.003], [s + l - 0.050, y + h * 0.026 * k, 0.010], [s + l, y + h * 0.010 * k, 0.002]], 0.0440 * k, k === 1 ? STEEL : BOLT, { bevel: 0.0024 });
      tube(f, 0.480, 0.690, y, 0.0085, BARREL);
      f.moving(MOVE.MAG, () => {
        f.note('well', [0, 0.040, -0.380]).note('mag', [0, 0.075, -0.380]);
        f.box(-0.018, 0.0460, -0.450, 0.0100, 0.0160, 0.0560, POLYMER);
        [[-0.012, 0.050, -0.330, -8, 0.050], [0.010, 0.050, -0.344, 10, 0.040], [-0.004, 0.050, -0.362, -2, 0.058], [0.012, 0.050, -0.420, 14, 0.036], [-0.012, 0.050, -0.426, -12, 0.044]].forEach(([x, h, z, a, l]) => f.at([x, h - 0.004, z], [-96, 0, 0], () => f.at([0, 0, 0], [0, a, 0], () => f.turn([[l, 0], [l * 0.72, 0.0062], [0, 0.0074], [0, 0]], OF.AMBER, { seg: 6, bevel: 0.0003, solid: false }))));
      });
      for (const x of [-1, 1]) for (let i = 0; i < 3; i++) { f.box(x * 0.0254, 0.024 - i * 0.0160, -0.440, 0.0012, 0.0050, 0.0500, OF.AMBER, 0, 0.0004); }
      grip(f, 0.292, -0.030); trigger(f, 0.306, 0.354, -0.036);
      rail(f, 0.390, 0.440, 0.0495); reflex(f, 0.300, 0.0500, 0.0480);
      rightHand(f, 0.292, -0.030, { trig: [0.326, -0.048] });
      leftHand(f, 0.590, y, { wide: 0.0245, deep: 0.0300 });
      flash(f, 0, y, 0.706, 0.110, 0.060);
    },
  },

  /** Green, and it does not wash out. */
  sludge: {
    aim: { y: -0.1160, z: 0.050 },
    make(f) {
      const y = 0.004;
      stock(f, 0.088, 0.262, y + 0.004);
      plate(f, [[0.262, -0.040, 0.010], [0.262, 0.030, 0.010], [0.300, 0.036, 0.008], [0.470, 0.036, 0.008], [0.490, 0.020, 0.006], [0.490, -0.030, 0.006], [0.440, -0.042, 0.010]], 0.0560, OF.OLIVE_ALU, { bevel: 0.0060 });
      // The tank on top, half full.
      f.at([0, 0.068, 0], null, () => { f.turn([[-0.300, 0], [-0.300, 0.0280], [-0.312, 0.0300], [-0.324, 0.0300], [-0.324, 0]], STEEL, { seg: 28 }); f.turn([[-0.320, 0], [-0.320, 0.0262], [-0.440, 0.0262], [-0.440, 0]], OF.VOID, { seg: 28 }); f.turn([[-0.436, 0], [-0.436, 0.0300], [-0.448, 0.0300], [-0.462, 0.0260], [-0.462, 0]], STEEL, { seg: 28 }); for (let i = 0; i < 6; i++) f.at([0, 0, 0], [0, 0, i * 60], () => f.box(0.0282, 0, -0.380, 0.0040, 0.0060, 0.1180, STEEL)); });
      f.turn([[-0.482, 0], [-0.482, 0.0240], [-0.560, 0.0260], [-0.640, 0.0400], [-0.664, 0.0420], [-0.668, 0.0380], [-0.640, 0.0300], [-0.560, 0.0180], [-0.560, 0]], STEEL, { y, seg: 32 }); f.turn([[-0.612, 0.0250], [-0.6125, 0]], OF.VOID, { y, solid: false }); rings(f, 0.510, 0.555, 3, y, 0.0300, OF.OLIVE_ALU, 0.010);
      for (let i = 0; i < 5; i++) { const a = -90 + (i - 2) * 26; f.at([0.0400 * Math.cos(a / 57.3), y + 0.0400 * Math.sin(a / 57.3), -0.655], null, () => f.icosphere(0, -0.004 - (i % 2) * 0.006, 0, [0.0055, 0.0095 + (i % 2) * 0.006, 0.0060], 14, 10, OF.VOID)); }
      f.limb([[0.0200, 0.0560, -0.455], [0.0440, 0.0400, -0.500], [0.0420, 0.0100, -0.545], [0.0240, y, -0.560]], [0.0070], RUBBER, { fine: 7, seg: 14 });
      grip(f, 0.292, -0.034); trigger(f, 0.306, 0.354, -0.040); foregrip(f, 0.530, y - 0.026);
      f.box(0, 0.0980, -0.318, 0.0200, 0.0060, 0.0400, STEEL); reflex(f, 0.318, 0.1000, 0.0300);
      rightHand(f, 0.292, -0.034, { trig: [0.326, -0.052] });
      leftGrip(f, 0.530, y - 0.026);
      flash(f, 0, y, 0.670, 0.070, 0.060);
    },
  },

  /** Saw blades, flat out of the front, and they come off walls. */
  ripper: {
    aim: { y: -0.0830, z: 0.050 },
    make(f) {
      const y = 0.012;
      stock(f, 0.088, 0.262, y);
      plate(f, [[0.262, -0.034, 0.008], [0.262, 0.034, 0.010], [0.450, 0.034, 0.008], [0.470, 0.022, 0.006], [0.470, -0.030, 0.006]], 0.0520, STEEL, { bevel: 0.0050 });
      const jaw = (h, k) => f.at([0, h, -0.500], [0, 0, 90], () => f.cut([[0.080, -0.060, 0.02], [0.080, 0.060, 0.02], [-0.060, 0.086, 0.03], [-0.150, 0.070, 0.02], [-0.150, 0.030, 0.01], [-0.040, 0.020, 0.02], [-0.040, -0.020, 0.02], [-0.150, -0.030, 0.01], [-0.150, -0.070, 0.02], [-0.060, -0.086, 0.03]].reverse(), 0.0075 * k, STEEL, { bevel: 0.0020 }));
      jaw(y + 0.0140, 1); jaw(y - 0.0140, 1);
      for (const x of [-1, 1]) { f.box(x * 0.0660, y, -0.470, 0.0160, 0.0340, 0.0700, OF.HAZARD); }
      f.moving(MOVE.SPIN, () => {
        f.note('disc', [0, y, -0.545]);
        const teeth = Array.from({ length: 48 }, (_, i) => { const a = -i / 48 * Math.PI * 2, r = i % 4 === 0 ? 0.0660 : i % 4 === 1 ? 0.0560 : 0.0580; return [r * Math.cos(a), r * Math.sin(a)]; });
        f.at([0, y, -0.545], [0, 0, 90], () => { f.cut(teeth, 0.0030, OF.EDGE, { bevel: 0.0008 }); });
        f.at([0, y, -0.545], [-90, 0, 0], () => f.turn([[0.0050, 0], [0.0050, 0.0160], [-0.0050, 0.0160], [-0.0050, 0]], BOLT));
      });
      f.moving(MOVE.MAG, () => { f.note('well', [0, -0.030, -0.410]).note('mag', [0, -0.070, -0.410]); f.at([0, -0.060, -0.410], [-90, 0, 0], () => { f.turn([[0.034, 0], [0.034, 0.0360], [-0.024, 0.0360], [-0.024, 0]], POLYMER, { seg: 28 }); for (const h of [-0.012, -0.002, 0.008, 0.018]) f.turn([[h + 0.0014, 0.0350], [h + 0.0014, 0.0385], [h - 0.0014, 0.0385], [h - 0.0014, 0.0350]], OF.EDGE, { seg: 28, bevel: 0.0004 }); }); });
      grip(f, 0.292, -0.028); trigger(f, 0.306, 0.354, -0.034); foregrip(f, 0.500, y - 0.018);
      rail(f, 0.280, 0.450, 0.0335); reflex(f, 0.370, 0.0400);
      rightHand(f, 0.292, -0.028, { trig: [0.326, -0.046] });
      leftGrip(f, 0.500, y - 0.018);
    },
  },

  /** Fire, by the litre. */
  flamer: {
    aim: { y: -0.0720, z: 0.050 },
    make(f) {
      const y = 0.014;
      butt(f, 0.088, 0.268, 0.004, POLYMER, { drop: 0.088 });
      plate(f, [[0.262, -0.034, 0.008], [0.262, 0.032, 0.010], [0.440, 0.032, 0.008], [0.456, 0.022, 0.006], [0.456, -0.030, 0.006]], 0.0440, STEEL, { bevel: 0.0045 });
      f.turn([[-0.450, 0], [-0.450, 0.0125], [-0.850, 0.0125], [-0.850, 0]], BARREL, { y });
      // A jacket with holes in it, round what gets hot.
      f.turn([[-0.500, 0.0125], [-0.500, 0.0240], [-0.780, 0.0240], [-0.780, 0.0125]], STEEL, { y, seg: 28 }); for (let i = 0; i < 9; i++) for (let k = 0; k < 6; k++) f.at([0, y, 0], [0, 0, k * 60 + (i % 2) * 30], () => slot(f, 0.520 + i * 0.030, 0, 0.0170, 0.0110, 0.0240));
      f.turn([[-0.836, 0.0125], [-0.836, 0.0210], [-0.880, 0.0270], [-0.908, 0.0270], [-0.908, 0.0205], [-0.860, 0.0110], [-0.860, 0]], BOLT, { y, seg: 28 });
      f.limb([[0.0160, y - 0.018, -0.760], [0.0180, y - 0.026, -0.850], [0.0120, y - 0.026, -0.905]], [0.0045, 0.0045, 0.0040], OF.COPPER, { fine: 4, seg: 10 }); f.icosphere(0.0110, y - 0.0250, -0.914, [0.0052, 0.0052, 0.0110], 14, 10, OF.HOT);
      f.moving(MOVE.MAG, () => {
        f.note('well', [0, -0.034, -0.420]).note('mag', [0, -0.090, -0.420]);
        for (const x of [-0.0270, 0.0270]) { f.turn([[-0.330, 0], [-0.330, 0.0120], [-0.342, 0.0250], [-0.500, 0.0250], [-0.514, 0.0140], [-0.514, 0]], OF.RED, { x, y: -0.076, seg: 28 }); f.turn([[-0.512, 0], [-0.512, 0.0090], [-0.530, 0.0090], [-0.530, 0]], OF.BRASS, { x, y: -0.076 }); }
        for (const s of [0.364, 0.478]) f.box(0, -0.076, -s, 0.1080, 0.0540, 0.0100, STEEL, 0, 0.0040);
      });
      f.limb([[0, -0.070, -0.526], [0, -0.056, -0.566], [0, -0.028, -0.560], [0, y - 0.018, -0.520]], [0.0065], RUBBER, { fine: 7, seg: 14 });
      gauge(f, 0.340, 0.010, -0.0240, OF.AMBER, 0.036, 0.024); f.at([-0.0230, 0.004, -0.410], [0, -90, 0], () => { f.turn([[0.0060, 0], [0.0060, 0.0130], [0, 0.0140]], OF.BRASS, { solid: false }); f.turn([[0.0066, 0], [0.0066, 0.0100], [0.005, 0.0100]], OF.WHITE, { solid: false, bevel: 0.0003 }); f.box(0, 0.0030, 0.0070, 0.0014, 0.0080, 0.0008, OF.RED, 0, 0.0002); });
      grip(f, 0.250, -0.028); trigger(f, 0.264, 0.312, -0.034); foregrip(f, 0.620, y - 0.024);
      f.box(0, 0.0420, -0.300, 0.0140, 0.0160, 0.0080, SIGHT); f.box(0, 0.0500, -0.770, 0.0040, 0.0320, 0.0070, SIGHT);
      rightHand(f, 0.250, -0.028, { trig: [0.284, -0.046] });
      leftGrip(f, 0.620, y - 0.024);
      flash(f, 0, y, 0.912, 0.060, 0.040);
    },
  },

  /** Throws a disc, and then you are where the disc is. */
  translocator: {
    hip: { x: 0.110, y: -0.100, z: 0.000, yaw: 0.090, roll: 0.050 },
    aim: { x: 0.070, y: -0.0800, z: 0.000 },
    make(f) {
      f.at([0, 0, -0.300], null, () => {
        plate(f, [[0.000, -0.008, 0.006], [0.000, 0.016, 0.006], [0.030, 0.024, 0.006], [0.150, 0.020, 0.006], [0.160, 0.008, 0.004], [0.150, -0.010, 0.006], [0.060, -0.014, 0.006]], 0.0340, STEEL, { bevel: 0.0040 });
        f.box(0, 0.0050, -0.100, 0.0352, 0.0050, 0.0800, OF.CYAN, 0, 0.0004); gauge(f, 0.040, 0.0040, -0.0180, OF.CYAN, 0.030, 0.018);
        f.moving(MOVE.ROUND, () => {
          f.note('round', [0, 0.034, -0.110]);
          f.at([0, 0.0340, -0.110], [-90, 0, 0], () => { f.turn([[0.0120, 0], [0.0120, 0.0300], [0.0060, 0.0480], [-0.0040, 0.0480], [-0.0100, 0.0340], [-0.0100, 0]], STEEL, { seg: 36 }); f.turn([[0.0128, 0], [0.0128, 0.0190], [0.0110, 0.0190]], OF.CYAN, { seg: 28, solid: false }); f.turn([[0.0030, 0.0470], [0.0030, 0.0488], [-0.0010, 0.0488], [-0.0010, 0.0470]], OF.CYAN, { seg: 36, bevel: 0.0003 }); });
          for (let i = 0; i < 3; i++) f.at([0, 0.0340, -0.110], [0, i * 120, 0], () => f.box(0, 0.0060, -0.0380, 0.0140, 0.0100, 0.0180, BOLT));
        });
        trigger(f, 0.056, 0.100, -0.012, 0.028, POLYMER); grip(f, 0.030, -0.004, { a: 0.0145, b: 0.0225 });
        rightHand(f, 0.030, -0.004, { trig: [0.076, -0.028], wide: 0.0155, deep: 0.0240, down: 0.045 });
      });
    },
  },
};

// --- what leaves the hand ----------------------------------------------------------------

const PALM = { x: 0.105, y: -0.092, z: 0.030, pitch: 0.030, yaw: 0.120, roll: 0.060 };
const PALM_AIM = { x: 0.090, y: -0.076, z: 0.020, pitch: 0.030, yaw: 0.100, roll: 0.040 };

/** The top of a hand grenade: the neck, the lever over it and down the near side, the pin with its ring. */
function fuse(f, y, r) {
  lathe(f, [[y + 0.0150, 0], [y + 0.0150, 0.0080], [y + 0.0090, 0.0080], [y + 0.0090, 0.0112], [y, 0.0112], [y - 0.006, 0.0140], [y - 0.006, 0]], STEEL, { bevel: 0.0008 });
  f.limb([[0, y + 0.0140, -0.0110], [0, y + 0.0172, 0.0010], [0, y + 0.0150, 0.0140], [0, y + 0.0020, r * 0.86], [0, y - 0.0180, r + 0.0032], [0, y - 0.0420, r + 0.0036], [0, y - 0.0620, r + 0.0016]], [[0.0072, 0.0011], [0.0076, 0.0011], [0.0076, 0.0011], [0.0070, 0.0010], [0.0062, 0.0010]], OF.OLIVE_ALU, { e: 5, fine: 4, seg: 14 });
  f.at([0, y + 0.0115, 0], [0, 90, 0], () => f.turn([[0.0130, 0], [0.0130, 0.0013], [-0.0130, 0.0013], [-0.0130, 0]], BOLT, { bevel: 0.0003 }));
  f.at([-0.0245, y + 0.0040, 0.0030], [0, 62, 12], () => hoop(f, 0.0115, 0.0011, BOLT, { n: 26, seg: 8 }));
}

const THROWN = {
  grenade: {
    hip: PALM, aim: PALM_AIM,
    make(f) {
      inHand(f, 0.300, 0, 4, () => f.moving(MOVE.ROUND, () => {
        f.note('round', [0, 0, 0]);
        lathe(f, [[0.0400, 0], [0.0400, 0.0125], [0.0360, 0.0200], [0.0260, 0.0282], [0.0120, 0.0324], [0.0010, 0.0332], [-0.0010, 0.0332], [-0.0140, 0.0320], [-0.0270, 0.0270], [-0.0360, 0.0175], [-0.0390, 0]], OF.OLIVE, { seg: 36, bevel: 0.0006 });
        lathe(f, [[0.0018, 0.0325], [0.0018, 0.0338], [-0.0018, 0.0338], [-0.0018, 0.0325]], OF.OLIVE, { seg: 36, bevel: 0.0004 });
        lathe(f, [[0.0268, 0.0268], [0.0268, 0.0285], [0.0215, 0.0308], [0.0215, 0.0290]], OF.HAZARD, { seg: 36, bevel: 0.0003 });
        fuse(f, 0.0420, 0.0330);
      }), { wide: 0.0325, deep: 0.0325, down: 0.006, thumb: alongIt(0.0325, 0.0325), reach: 168 });
    },
  },

  /** A block, two wires and a clock: put down, and gone from. */
  c4: {
    hip: { ...PALM, y: -0.104 }, aim: PALM_AIM,
    make(f) {
      inHand(f, 0.300, 0, 6, () => f.moving(MOVE.ROUND, () => {
        f.note('round', [0, 0, 0]);
        f.at([0, 0.030, 0], null, () => {
          f.box(0, 0, 0, 0.0600, 0.1240, 0.0400, OF.TAN, 0, 0.0050);
          for (const y of [-0.036, 0.0480]) f.box(0, y, 0, 0.0614, 0.0170, 0.0414, RUBBER, 0, 0.0030);
          f.box(0.002, 0.0240, 0.0245, 0.0460, 0.0540, 0.0130, POLYMER, 0, 0.0030);
          f.box(0.002, 0.0380, 0.0312, 0.0360, 0.0140, 0.0016, SIGHT, 0, 0.0005);
          // Four figures, cut from bars as such a clock has them.
          for (let i = 0; i < 4; i++) { const x = -0.0095 + i * 0.0068 + (i > 1 ? 0.0024 : 0); for (const [dx, dy, w, h] of [[0, 0.0040, 0.0034, 0.0007], [0, 0, 0.0034, 0.0007], [0, -0.0040, 0.0034, 0.0007], [-0.0020, 0.0020, 0.0007, 0.0034], [0.0020, 0.0020, 0.0007, 0.0034], [0.0020, -0.0020, 0.0007, 0.0034]]) if ((i * 3 + Math.round((dx + dy) * 1e4)) % 5) f.box(x + dx, 0.0380 + dy, 0.0322, w, h, 0.0005, OF.RED, 0, 0.0001); }
          for (let i = 0; i < 6; i++) f.box(-0.0090 + (i % 3) * 0.0110, 0.0200 - Math.floor(i / 3) * 0.0085, 0.0316, 0.0078, 0.0058, 0.0022, GRIP, 0, 0.0008);
          f.icosphere(0.0195, 0.0480, 0.0312, 0.0024, 12, 8, OF.BLINK);
          for (const [x, part] of [[0.0140, OF.RED], [0.0060, OF.HAZARD], [-0.0040, OF.BLUED]]) f.limb([[x, 0.0480, 0.0290], [x + 0.002, 0.0620, 0.0300], [x - 0.002, 0.0720, 0.0160], [x + 0.001, 0.0660, 0.0040], [x, 0.0560, 0.0000]], [0.0014], part, { fine: 5, seg: 8 });
          f.at([-0.0200, 0.0500, 0.0250], [6, 0, 6], () => { lathe(f, [[0.0600, 0], [0.0600, 0.0011], [0, 0.0011], [0, 0]], BOLT, { bevel: 0.0003 }); f.icosphere(0, 0.0610, 0, 0.0022, 10, 8, RUBBER); });
        });
      }), { wide: 0.0310, deep: 0.0215, down: 0.018, reach: 176, thumb: alongIt(0.0310, 0.0215) });
    },
  },

  banana: {
    hip: PALM, aim: PALM_AIM,
    make(f) {
      inHand(f, 0.300, 0, 10, () => f.moving(MOVE.ROUND, () => {
        f.note('round', [0, 0, 0]);
        f.limb([[0.004, -0.0740, 0.0260], [0.002, -0.0560, 0.0120], [0, -0.0200, 0.0010], [-0.001, 0.0200, -0.0040], [-0.003, 0.0580, 0.0010], [-0.006, 0.0880, 0.0140], [-0.008, 0.1060, 0.0270]], [0.0060, 0.0130, 0.0172, 0.0182, 0.0168, 0.0120, 0.0058], OF.BANANA, { fine: 6, seg: 10, e: 2.5 });
        f.limb([[-0.008, 0.1040, 0.0255], [-0.0092, 0.1160, 0.0360], [-0.0095, 0.1240, 0.0460]], [0.0052, 0.0040, 0.0044], OF.BANANA, { fine: 4, seg: 10, ends: 'flat' });
        f.limb([[-0.0095, 0.1232, 0.0450], [-0.0096, 0.1262, 0.0486]], [0.0047, 0.0042], OF.WALNUT, { fine: 2, seg: 10, ends: 'flat' });
        f.icosphere(0.0042, -0.0790, 0.0300, [0.0044, 0.0044, 0.0044], 12, 8, OF.WALNUT);
      }), { wide: 0.0172, deep: 0.0172, down: 0.012 });
    },
  },

  /** A ball of light in a cage that takes hold of whatever it meets. */
  cling: {
    hip: PALM, aim: PALM_AIM,
    make(f) {
      inHand(f, 0.300, 0, 4, () => f.moving(MOVE.ROUND, () => {
        f.note('round', [0, 0, 0]);
        f.at([0, 0.0120, 0], null, () => {
          f.icosphere(0, 0, 0, 0.0262, 30, 20, OF.CYAN);
          for (const a of [20, 80, 140]) f.at([0, 0, 0], [0, a, 0], () => hoop(f, 0.0318, [0.0036, 0.0046], STEEL, { n: 36, seg: 12 }));
          f.at([0, 0, 0], [90, 0, 0], () => hoop(f, 0.0322, [0.0036, 0.0052], STEEL, { n: 40, seg: 12 }));
          for (const y of [-1, 1]) f.icosphere(0, y * 0.0335, 0, [0.0098, 0.0052, 0.0098], 18, 10, BOLT);
          for (let i = 0; i < 6; i++) { const a = (20 + i * 60) / 57.2958; f.at([0.0350 * Math.cos(a), 0, -0.0350 * Math.sin(a)], [0, i * 60 + 20, 0], () => f.at([0, 0, 0], [0, 90, 0], () => f.turn([[-0.002, 0], [-0.002, 0.0064], [0.0040, 0.0052], [0.0120, 0]].reverse(), OF.EDGE, { bevel: 0.0005 }))); }
        });
      }), { wide: 0.0350, deep: 0.0350, down: 0.012, reach: 162, thumb: alongIt(0.0350, 0.0350) });
    },
  },

  /** A canister that sets fire to everything within reach. */
  incendiary: {
    hip: PALM, aim: PALM_AIM,
    make(f) {
      inHand(f, 0.300, 0, 5, () => f.moving(MOVE.ROUND, () => {
        f.note('round', [0, 0, 0]);
        lathe(f, [[0.0540, 0], [0.0540, 0.0200], [0.0500, 0.0262], [0.0460, 0.0280], [-0.0560, 0.0280], [-0.0600, 0.0262], [-0.0600, 0]], OF.RED, { seg: 36 });
        for (const y of [0.0420, -0.0520]) lathe(f, [[y + 0.0025, 0.0270], [y + 0.0025, 0.0292], [y - 0.0025, 0.0292], [y - 0.0025, 0.0270]], STEEL, { seg: 36, bevel: 0.0006 });
        lathe(f, [[0.0280, 0.0275], [0.0280, 0.0284], [0.0170, 0.0284], [0.0170, 0.0275]], OF.HAZARD, { seg: 36, bevel: 0.0002 });
        for (let i = 0; i < 8; i++) f.at([0, 0, 0], [0, i * 45 + 12, 0], () => { f.box(0, 0.0355, 0.0278, 0.0080, 0.0050, 0.0014, OF.HOT, 0, 0.0004); });
        fuse(f, 0.0570, 0.0285);
      }), { wide: 0.0275, deep: 0.0275, down: 0.010, reach: 178, thumb: alongIt(0.0275, 0.0275) });
    },
  },

  /** One to throw, two more in the other hand. */
  tknives: {
    hip: { x: 0.125, y: -0.100, z: 0.020, pitch: 0.030, yaw: 0.180, roll: 0.100 },
    aim: { x: 0.110, y: -0.086, z: 0.010, pitch: 0.030, yaw: 0.140, roll: 0.060 },
    make(f) {
      const knife = () => {
        plate(f, [[-0.0070, -0.0600, 0.003], [-0.0070, 0.0180, 0.002], [-0.0120, 0.0260, 0.002], [-0.0100, 0.0900, 0.010], [0.0000, 0.1400], [0.0100, 0.0900, 0.010], [0.0120, 0.0260, 0.002], [0.0070, 0.0180, 0.002], [0.0070, -0.0600, 0.003]], 0.0044, OF.EDGE, { bevel: 0.0016, wide: (z) => 1 - 0.62 * Math.min(1, Math.abs(z) / 0.0118) });
        for (let i = 0; i < 9; i++) f.box(0, -0.0450 + i * 0.0068, 0, 0.0070, 0.0060, 0.0168, OF.CORD, 0, 0.0014);
        f.at([0, -0.0640, 0], [0, 90, 0], () => hoop(f, 0.0066, 0.0018, OF.EDGE, { n: 20, seg: 8 }));
      };
      inHand(f, 0.300, 0, 38, () => f.moving(MOVE.ROUND, () => { f.note('round', [0, 0, 0]); knife(); }), { wide: 0.0060, deep: 0.0095, reach: 212 });
      f.at([-0.170, -0.030, -0.250], [0, -18, 14], () => {
        f.note('left', [0, 0, 0]);
        f.moving(MOVE.LEFT, () => {
          for (const [a, z] of [[26, 0.000], [54, -0.006]]) f.at([0, 0.004, z], [-a, 0, 0], knife);
          hand(f, { side: -1, wide: 0.0080, deep: 0.0120, reach: 205, wrist: [0.014, -0.040, 0.076], arm: [0.080, -0.200, 0.180] });
        });
      });
    },
  },

  /** It is a duck. It is not only a duck. */
  duck: {
    hip: { ...PALM, y: -0.098 }, aim: PALM_AIM,
    make(f) {
      inHand(f, 0.300, 0, 0, () => f.moving(MOVE.ROUND, () => {
        f.note('round', [0, 0, 0]);
        f.at([0, 0.0220, 0], [0, 38, 0], () => {
          f.loft([[0.0520, 0.0200, 0.0040, 0.0040], [0.0440, 0.0130, 0.0150, 0.0110], [0.0240, 0.0020, 0.0300, 0.0230], [0.0000, -0.0010, 0.0360, 0.0270], [-0.0240, 0.0000, 0.0320, 0.0250], [-0.0420, 0.0030, 0.0180, 0.0170]].map(([z, y, a, b]) => ({ p: [0, y, z], u: [1, 0, 0], v: [0, 1, 0], a, b })), OF.VINYL, { seg: 26 });
          f.icosphere(0, 0.0420, -0.0240, [0.0250, 0.0240, 0.0250], 28, 18, OF.VINYL);
          for (const x of [-1, 1]) {
            f.at([x * 0.0330, 0.0060, 0.0040], [10, 0, x * -14], () => f.icosphere(0, 0, 0, [0.0070, 0.0140, 0.0250], 18, 12, OF.VINYL));
            f.icosphere(x * 0.0128, 0.0490, -0.0432, [0.0048, 0.0060, 0.0030], 14, 10, OF.WHITE); f.icosphere(x * 0.0124, 0.0490, -0.0456, [0.0024, 0.0032, 0.0014], 12, 8, GUARD);
          }
          for (const h of [1, -1]) f.at([0, 0.0385 + h * 0.0012, -0.0500], [h * 9, 0, 0], () => f.icosphere(0, 0, 0, [0.0112, 0.0030, 0.0130], 18, 10, OF.ORANGE));
          // What makes it more than a duck.
          f.box(0, 0.0290, 0.0180, 0.0210, 0.0080, 0.0220, POLYMER, 0, 0.0020); f.icosphere(-0.0040, 0.0345, 0.0220, 0.0034, 14, 10, OF.BLINK); f.at([0.0060, 0.0320, 0.0100], [0, 0, 8], () => lathe(f, [[0.0340, 0], [0.0340, 0.0009], [0, 0.0009], [0, 0]], BOLT, { bevel: 0.0002 }));
          for (const x of [-1, 1]) f.limb([[x * 0.0100, 0.0290, 0.0180], [x * 0.0200, 0.0250, 0.0180], [x * 0.0330, 0.0120, 0.0180], [x * 0.0355, -0.0050, 0.0160]], [[0.0030, 0.0010]], RUBBER, { side: [0, 0, 1], e: 4, fine: 4, seg: 10 });
        });
      }), { wide: 0.0310, deep: 0.0350, down: 0.020, reach: 160, thumb: alongIt(0.0310, 0.0350) });
    },
  },

  /** A telephone one can make a call with, and a dart. */
  dartphone: {
    hip: { x: 0.095, y: -0.086, z: 0.010, pitch: 0.000, yaw: 0.140, roll: 0.060 },
    aim: { x: 0.040, y: -0.070, z: 0.000, pitch: 0.000, yaw: 0.040, roll: 0.020 },
    make(f) {
      inHand(f, 0.300, 0, 12, () => f.at([0, 0.0340, 0], null, () => {
        f.box(0, 0, 0, 0.0730, 0.1520, 0.0088, SIGHT, 0, 0.0034); f.box(0, 0, 0.0040, 0.0700, 0.1490, 0.0020, BORE, 0, 0.0008);
        f.box(0, 0.0150, 0.0050, 0.0640, 0.1040, 0.0006, OF.SCREEN, 0, 0.0002);
        // A ring with a cross in it, what it says and how much is left.
        f.at([0, 0.0220, 0.0052], null, () => { hoop(f, 0.0190, [0.0008, 0.0005], OF.CYAN, { n: 40, seg: 6 }); hoop(f, 0.0070, [0.0006, 0.0005], OF.CYAN, { n: 24, seg: 6 }); for (const a of [0, 90, 180, 270]) f.at([0, 0, 0], [0, 0, a], () => f.box(0.0205, 0, 0, 0.0100, 0.0010, 0.0006, OF.CYAN, 0, 0.0002)); });
        for (let i = 0; i < 4; i++) f.box(-0.0150 + (i % 2) * 0.0030 - (i > 1 ? 0.002 : 0), 0.0600 - i * 0.0034, 0.0054, 0.0240 - (i % 3) * 0.0060, 0.0014, 0.0004, OF.WHITE, 0, 0.0001);
        for (let i = 0; i < 6; i++) f.box(0.0140 + i * 0.0026, 0.0600, 0.0054, 0.0016, 0.0030 + i * 0.0008, 0.0004, i < 4 ? OF.CYAN : STEEL, 0, 0.0001);
        // The case, and the barrel along its upper edge.
        f.box(0, 0.0790, -0.0060, 0.0690, 0.0100, 0.0220, POLYMER, 0, 0.0030);
        f.at([0.0180, 0.0830, -0.0060], null, () => { f.turn([[0.0140, 0], [0.0140, 0.0068], [-0.0700, 0.0058], [-0.0700, 0.0036], [-0.0560, 0.0036]], BARREL, { bevel: 0.0008 }); f.turn([[-0.0565, 0.0037], [-0.0567, 0]], BORE, { solid: false }); });
        f.moving(MOVE.ROUND, () => { f.note('round', [0.0180, 0.0830, -0.0060]); f.at([0.0180, 0.0830, -0.0060], null, () => f.turn([[-0.0550, 0], [-0.0550, 0.0032], [-0.0660, 0.0032], [-0.0690, 0.0010], [-0.0820, 0.0004], [-0.0820, 0]], OF.PIN, { solid: false, bevel: 0.0002 })); });
        f.box(-0.0190, 0.0830, -0.0080, 0.0140, 0.0110, 0.0160, STEEL, 0, 0.0020); f.at([-0.0190, 0.0830, -0.0168], null, () => f.turn([[0.001, 0], [0.001, 0.0042], [-0.0010, 0.0042], [-0.0010, 0]], LENS, { solid: false }));
      }), { wide: 0.0370, deep: 0.0060, down: 0.012, reach: 172, thumb: [[0.0400, -0.014, 0.040], [0.0330, 0.002, 0.0260], [0.0220, 0.016, 0.0190], [0.0110, 0.028, 0.0170], [0.0030, 0.036, 0.0150]] });
    },
  },
};

// --- what is drawn ------------------------------------------------------------------------

/** How far a bow is turned when it is held flat. */
const FLAT = 84;

/**
 * Either bow: how it is held, what is drawn and what is on it. flat is the
 * same one for whoever holds it on its side: the bow is made as it was, and
 * the arms come from where they have to when it is turned.
 */
function bow(f, tech, flat = false) {
  const turnBack = ([x, y, z]) => { if (!flat) return [x, y, z]; const a = -FLAT / 57.2958; return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z]; };
  const nock = [0.0040, 0.0100, -0.2100], tip = tech ? [0.262, 0.324] : [0.272, 0.336];
  if (tech) {
    plate(f, [[0.402, -0.152, 0.004], [0.412, -0.092, 0.030], [0.426, -0.040, 0.030], [0.426, 0.040, 0.030], [0.412, 0.092, 0.030], [0.402, 0.152, 0.004], [0.418, 0.152, 0.004], [0.430, 0.092, 0.030], [0.444, 0.040, 0.030], [0.444, -0.040, 0.030], [0.430, -0.092, 0.030], [0.418, -0.152, 0.004]], 0.0210, OF.CARBON, { bevel: 0.0040 });
    for (const h of [-1, 1]) {
      const up = [[0.384, 0.036, 0.004], [0.386, 0.100, 0.020], [0.396, 0.152, 0.004], [0.406, 0.152, 0.004], [0.397, 0.100, 0.020], [0.396, 0.036, 0.004]];
      plate(f, h > 0 ? up : up.map(([s, y, r]) => [s, -y, r]).reverse(), 0.0240, OF.CARBON, { bevel: 0.0030 });
      for (const [y, a] of [[0.062, 34], [0.090, -30], [0.120, 34]]) f.at([0, h * y, -0.406], [h * a, 0, 0], () => f.box(0, 0, 0, 0.0120, 0.0056, 0.0340, BOLT, 0, 0.0014));
      f.box(0, h * 0.1580, -0.4090, 0.0330, 0.0200, 0.0260, BOLT, 0, 0.0040);
      f.moving(h > 0 ? MOVE.MAG : MOVE.SPIN, () => {
        for (const x of [-0.0112, 0.0112]) f.limb([[x, h * 0.156, -0.4100], [x, h * 0.200, -0.4060], [x, h * 0.238, -0.3820], [x, h * 0.262, -0.3420]], [[0.0050, 0.0052], [0.0050, 0.0046], [0.0046, 0.0040], [0.0040, 0.0040]], OF.CARBON, { e: 4, fine: 5, seg: 14 });
        wheel(f, 0.3400, h * 0.2620, [[0.0058, 0.0100], [0.0058, 0.0180], [0.0030, 0.0225], [0.0030, 0.0205]], SIGHT);
        for (const x of [-1, 1]) f.at([x * 0.0062, h * 0.2620, -0.3400], [0, x * 90, 0], () => { f.turn([[0.0008, 0], [0.0008, 0.0050], [-0.001, 0.0050]], BOLT, { solid: false, bevel: 0.0003 }); f.turn([[0.0004, 0.0100], [0.0004, 0.0128], [-0.001, 0.0128]], OF.CYAN, { solid: false, bevel: 0.0002 }); });
      });
      for (const x of [-1, 1]) f.at([x * 0.0121, h * 0.0940, -0.3955], [h * 7, 0, 0], () => f.box(0, 0, 0, 0.0008, 0.0900, 0.0028, OF.CYAN, 0, 0.0002));
    }
    for (const x of [-0.0056, 0.0056]) f.limb([[x, 0.2600, -0.3520], [x * 1.4, 0, -0.3480], [x, -0.2600, -0.3520]], [0.0009], OF.CORD, { fine: 8, seg: 8 });
    f.turn([[-0.4420, 0], [-0.4420, 0.0088], [-0.4560, 0.0088], [-0.4600, 0.0056], [-0.5900, 0.0056], [-0.5940, 0.0110], [-0.6080, 0.0125], [-0.6340, 0.0125], [-0.6380, 0.0100], [-0.6380, 0]], OF.CARBON, { y: -0.0340 });
    for (const s of [0.6080, 0.6200]) f.turn([[-(s - 0.0020), 0.0118], [-(s - 0.0020), 0.0136], [-(s + 0.0020), 0.0136], [-(s + 0.0020), 0.0118]], RUBBER, { y: -0.0340 });
  } else {
    plate(f, [[0.392, -0.168, 0.004], [0.396, -0.120, 0.020], [0.404, -0.060, 0.020], [0.400, -0.046, 0.006], [0.396, 0.000, 0.010], [0.400, 0.030, 0.006], [0.426, 0.040, 0.008], [0.428, 0.062, 0.010], [0.404, 0.092, 0.020], [0.392, 0.168, 0.004], [0.412, 0.168, 0.004], [0.426, 0.120, 0.020], [0.446, 0.060, 0.020], [0.446, 0.020, 0.012], [0.430, 0.000, 0.012], [0.430, -0.046, 0.010], [0.442, -0.066, 0.020], [0.426, -0.120, 0.020], [0.412, -0.168, 0.004]], 0.0250, OF.OLIVE_ALU, { bevel: 0.0036 });
    for (const h of [-1, 1]) {
      for (const [y, s, long] of [[0.080, 0.428, 0.030], [0.116, 0.4120, 0.026], [0.146, 0.4030, 0.018]]) for (const x of [-1, 1]) f.at([0, h * y, -s], [90 + h * -14, 0, 0], () => slot(f, 0, 0, long, 0.0085, x * 0.0126));
      f.box(0, h * 0.1660, -0.4010, 0.0300, 0.0260, 0.0200, OF.OLIVE_ALU, 0, 0.0040); f.at([0, h * 0.1660, -0.3900], null, () => f.turn([[0.0030, 0], [0.0030, 0.0062], [-0.002, 0.0062]], BOLT, { solid: false, bevel: 0.0008 }));
      // Long limbs, back and then forward again at the tips, which give when it is drawn.
      f.moving(h > 0 ? MOVE.MAG : MOVE.SPIN, () => {
        f.limb([[0, h * 0.156, -0.3920], [0, h * 0.200, -0.3800], [0, h * 0.240, -0.3560], [0, h * 0.266, -0.3360], [0, h * 0.284, -0.3400], [0, h * 0.296, -0.3520]], [[0.0190, 0.0040], [0.0175, 0.0036], [0.0145, 0.0032], [0.0110, 0.0032], [0.0085, 0.0034], [0.0060, 0.0036]], OF.CARBON, { e: 4, fine: 5, seg: 16 });
        f.limb([[0, h * 0.205, -0.3812], [0, h * 0.216, -0.3752]], [[0.0178, 0.0044]], OF.HAZARD, { e: 4, fine: 2, seg: 16, ends: 'flat' });
      });
    }
    // Two pins of light in a ring, and what holds them off the riser.
    f.limb([[0.0120, 0.0880, -0.4180], [0.0200, 0.0880, -0.4340], [0.0200, 0.0760, -0.4600]], [0.0032], STEEL, { fine: 4, seg: 10 });
    f.at([0.0120, 0.0560, -0.4620], null, () => { hoop(f, 0.0200, [0.0016, 0.0040], STEEL, { n: 40, seg: 10 }); for (const [y, part] of [[0.0060, OF.PIN], [-0.0040, OF.HOT]]) { f.at([0.0100, y, 0], [0, 90, 0], () => f.turn([[0.0090, 0], [0.0090, 0.0008], [-0.0100, 0.0008], [-0.0100, 0]], STEEL, { solid: false, bevel: 0.0002 })); f.icosphere(0, y, 0, 0.0014, 10, 8, part); } });
    f.turn([[-0.4400, 0], [-0.4400, 0.0070], [-0.5200, 0.0070], [-0.5240, 0.0105], [-0.5480, 0.0105], [-0.5520, 0.0080], [-0.5520, 0]], BOLT, { y: -0.0600 });
  }
  // What the hand is round, and the rest the arrow lies on.
  f.limb([[0, 0.0340, -0.4140], [0, 0.0140, -0.4060], [0, -0.0120, -0.4040], [0, -0.0380, -0.4100], [0, -0.0540, -0.4180]], [[0.0125, 0.0180], [0.0132, 0.0170], [0.0142, 0.0185], [0.0138, 0.0190], [0.0124, 0.0170]], tech ? GRIP : OF.WALNUT, { e: 2.6, fine: 4, seg: 20 });
  f.limb([[0.0060, 0.0360, -0.4250], [0.0150, 0.0280, -0.4250], [0.0160, 0.0100, -0.4250], [0.0110, 0.0052, -0.4250]], [[0.0060, 0.0016]], tech ? BOLT : LEATHER, { side: [0, 0, 1], e: 4, fine: 4, seg: 10 });
  // The string: made as far back as it is at rest, in two halves that each keep hold of their tip.
  f.note('nock', nock).note('tip', [0, tip[0], -tip[1]]).note('root', [0, 0.156, tech ? -0.410 : -0.392]);
  for (const [h, id] of [[1, MOVE.STRING], [-1, MOVE.OTHER]]) f.moving(id, () => {
    const n = [nock[0], nock[1], nock[2]], e = [0, h * tip[0], -tip[1]];
    f.limb([e, [lerp(e[0], n[0], 0.5), lerp(e[1], n[1], 0.5), lerp(e[2], n[2], 0.5)], n], [0.0010], OF.CORD, { fine: 3, seg: 8 });
    f.limb([[lerp(n[0], e[0], 0.16), lerp(n[1], e[1], 0.16), lerp(n[2], e[2], 0.16)], n], [0.0016], tech ? OF.CARBON : OF.RED, { fine: 2, seg: 8 });
  });
  f.moving(MOVE.ROUND, () => {
    f.note('round', nock);
    f.at([0.0110, 0.0100, 0], null, () => {
      const C = tech ? OF.CYAN : OF.HOT;
      f.at([-0.0035, 0, -0.2060], [0, 0.35, 0], () => {
        f.turn([[0.0040, 0], [0.0040, 0.0034], [-0.0120, 0.0034], [-0.0120, 0]], C, { bevel: 0.0008 });
        f.turn([[-0.0110, 0], [-0.0110, 0.0030], [-0.5300, 0.0030], [-0.5300, 0]], OF.CARBON, { bevel: 0.0002 });
        for (let i = 0; i < 3; i++) f.at([0, 0, 0], [0, 0, 90 + i * 120], () => f.cut(F([[0.0180, 0.0026], [0.0240, 0.0150, 0.004], [0.0340, 0.0160, 0.006], [0.0860, 0.0026]]), 0.0012, i ? OF.WHITE : C, { bevel: 0.0003 }));
        f.turn([[-0.5240, 0], [-0.5240, 0.0044], [-0.5420, 0.0044], [-0.5760, 0.0008], [-0.5760, 0]], STEEL, { bevel: 0.0004 });
        for (let i = 0; i < 3; i++) f.at([0, 0, 0], [0, 0, 30 + i * 120], () => f.cut(F([[0.5360, 0.0034], [0.5320, 0.0165, 0.001], [0.5400, 0.0160, 0.004], [0.5720, 0.0016]]), 0.0012, OF.EDGE, { bevel: 0.0003 }));
      });
    });
  });
  f.at([0, -0.0100, -0.4070], null, () => {
    f.note('left', [0, 0, 0]);
    hand(f, { side: -1, wide: 0.0135, deep: 0.0180, reach: 186, ...(flat ? { wrist: turnBack([0.012, -0.050, 0.066]).map((v, i) => (i ? v : -v)), arm: turnBack([-0.060, -0.205, 0.170]).map((v, i) => (i ? v : -v)) } : { wrist: [0.018, -0.022, 0.088], arm: [0.140, -0.130, 0.225] }) });
  });
  f.moving(MOVE.SLIDE, () => f.at([nock[0], nock[1] - 0.0205, nock[2]], null, () => {
    f.note('draw', [0, 0, 0]);
    hand(f, { side: 1, wide: 0.0040, deep: 0.0050, reach: 150, ...(flat ? { wrist: turnBack([-0.006, 0.030, 0.082]), arm: turnBack([0.150, -0.080, 0.235]) } : { wrist: [0.024, -0.004, 0.086], arm: [0.110, -0.110, 0.240] }),
      thumb: [[0.012, 0.004, 0.044], [0.010, 0.030, 0.026], [0.006, 0.042, 0.012], [0.000, 0.040, -0.002], [-0.008, 0.032, -0.008]] });
  }));
}

/**
 * Held the way an archer holds one, not the way a rifle is: upright in the
 * left hand, left of the crosshair, the string drawn back towards the face and
 * the arrow lying straight along the line of sight. An arrow parallel to the
 * view meets the middle of the screen however far off to the side it lies, so
 * it points at the crosshair from the hip and from the aim alike, and the
 * upper limb leans a little to the left so it never stands over what you are
 * aiming at.
 *
 * Or on its side, turned a quarter to the left so the side the arrow lies on
 * is the top: the bow across the bottom of the view, the arrow on top of the
 * grip running up to the crosshair, along the line of sight as before.
 */
const UPRIGHT = {
  hip: { x: -0.095, y: -0.085, z: -0.140, pitch: 0, yaw: 0, roll: 0.140 },
  aim: { x: -0.064, y: -0.056, z: -0.100, pitch: 0, yaw: 0, roll: 0.080 },
  flat: {
    hip: { x: 0.010, y: -0.125, z: -0.100, pitch: 0, yaw: 0, roll: 1.470 },
    aim: { x: 0.004, y: -0.092, z: -0.070, pitch: 0, yaw: 0, roll: 1.540 },
  },
};

const BOWS = {
  bowTech: { ...UPRIGHT, make(f) { bow(f, true); } },
  bowTechFlat: { ...UPRIGHT, make(f) { bow(f, true, true); } },
  bowTactic: { ...UPRIGHT, make(f) { bow(f, false); } },
  bowTacticFlat: { ...UPRIGHT, make(f) { bow(f, false, true); } },

  /** A crossbow, and what it shoots is alight. */
  arbalest: {
    aim: { y: -0.0880, z: 0.040 },
    make(f) {
      const y = 0.0420;
      carved(f, [[0.090, -0.030, 0.058, 0.0195], [0.130, -0.024, 0.052, 0.0205], [0.180, -0.012, 0.036, 0.0185], [0.226, -0.004, 0.0240, 0.0165], [0.262, 0.000, 0.0240, 0.0190], [0.300, 0.002, 0.0250, 0.0210]]);
      plate(f, [[0.084, 0.030, 0.006], [0.082, -0.090, 0.006], [0.094, -0.090, 0.002], [0.094, 0.030, 0.002]].reverse(), 0.0390, RUBBER, { bevel: 0.0050 });
      plate(f, [[0.286, -0.024, 0.006], [0.286, 0.030, 0.010], [0.350, 0.034, 0.006], [0.700, 0.030, 0.004], [0.704, 0.000, 0.006], [0.560, -0.012, 0.012], [0.400, -0.028, 0.012]], 0.0400, STEEL, { bevel: 0.0040 });
      for (const x of [-1, 1]) f.box(x * 0.0085, 0.0345, -0.555, 0.0070, 0.0060, 0.2900, BOLT);
      for (const s of [0.460, 0.520, 0.580, 0.640]) for (const x of [-1, 1]) slot(f, s, 0.0100, 0.036, 0.0110, x * 0.0201);
      f.box(0, 0.0460, -0.392, 0.0300, 0.0200, 0.0440, BOLT, 0, 0.0040);
      f.box(0, 0.0100, -0.6960, 0.0620, 0.0460, 0.0400, STEEL, 0, 0.0060);
      for (const x of [-1, 1]) {
        f.limb([[x * 0.0260, 0.0140, -0.7040], [x * 0.0900, 0.0170, -0.7100], [x * 0.1480, 0.0220, -0.6860], [x * 0.1920, 0.0280, -0.6360]], [[0.0170, 0.0062], [0.0160, 0.0058], [0.0130, 0.0050], [0.0095, 0.0044]], OF.BLUED, { side: [0, 1, 0], e: 3, fine: 6, seg: 16 });
        f.at([x * 0.1930, 0.0285, -0.6340], [-90, 0, 0], () => f.turn([[0.0120, 0], [0.0120, 0.0085], [0.0040, 0.0085], [0.0030, 0.0062], [-0.0030, 0.0062], [-0.0040, 0.0085], [-0.0120, 0.0085], [-0.0120, 0]], SIGHT));
      }
      f.note('nock', [0, 0.0385, -0.4100]).note('tip', [0.1930, 0.0385, -0.6340]);
      for (const [x, id] of [[1, MOVE.STRING], [-1, MOVE.OTHER]]) f.moving(id, () => f.limb([[x * 0.1930, 0.0385, -0.6340], [x * 0.0965, 0.0385, -0.5220], [0, 0.0385, -0.4100]], [0.0019], OF.CORD, { fine: 3, seg: 10 }));
      f.moving(MOVE.ROUND, () => {
        f.note('round', [0, y, -0.420]);
        f.turn([[-0.4160, 0], [-0.4160, 0.0048], [-0.7300, 0.0048], [-0.7300, 0]], STEEL, { y });
        for (const x of [-1, 1]) f.at([0, y, 0], [0, 0, x * 90], () => f.cut(F([[0.4260, 0.0040], [0.4300, 0.0160, 0.003], [0.4700, 0.0150, 0.006], [0.4960, 0.0040]]), 0.0014, OF.RED, { bevel: 0.0004 }));
        f.turn([[-0.7260, 0], [-0.7260, 0.0085], [-0.7360, 0.0105], [-0.7800, 0.0030], [-0.7860, 0]], OF.HOT, { y, bevel: 0.0006 }); rings(f, 0.7180, 0.7240, 2, y, 0.0075, STEEL, 0.0040);
      });
      // The next ones, under it.
      f.moving(MOVE.MAG, () => { f.note('well', [0, -0.020, -0.500]).note('mag', [0, -0.044, -0.500]); f.box(0, -0.0240, -0.520, 0.0420, 0.0140, 0.0500, POLYMER, 0, 0.0030); for (const x of [-0.0130, 0, 0.0130]) { f.turn([[-0.4100, 0], [-0.4100, 0.0042], [-0.6200, 0.0042], [-0.6200, 0]], STEEL, { x, y: -0.0350 }); f.turn([[-0.6180, 0], [-0.6180, 0.0066], [-0.6500, 0.0020], [-0.6520, 0]], OF.ORANGE, { x, y: -0.0350 }); } });
      grip(f, 0.292, -0.020, { part: OF.WALNUT }); trigger(f, 0.306, 0.354, -0.026); foregrip(f, 0.640, -0.004);
      f.box(0, 0.0620, -0.350, 0.0200, 0.0160, 0.0900, STEEL); rail(f, 0.296, 0.420, 0.0560); scope(f, 0.240, 0.430, 0.0880, 0.0145, 0.0620);
      rightHand(f, 0.292, -0.020, { trig: [0.326, -0.038] });
      leftGrip(f, 0.640, -0.004);
    },
  },
};

// --- what is swung ------------------------------------------------------------------------

const MELEE = {
  knife: {
    hip: { x: 0.125, y: -0.118, z: 0.020, pitch: 0.000, yaw: 0.260, roll: 0.200 },
    aim: { x: 0.100, y: -0.104, z: 0.000, pitch: 0.000, yaw: 0.220, roll: 0.140 },
    make(f) {
      inHand(f, 0.300, 0, 46, () => {
        plate(f, [[-0.0150, 0.0520, 0.002], [-0.0150, 0.1250, 0.030], [-0.0060, 0.1800, 0.020], [0.0080, 0.2220], [0.0140, 0.1760, 0.030], [0.0150, 0.0520, 0.002]], 0.0056, OF.EDGE, { bevel: 0.0016, wide: (z) => (z < -0.004 ? 1 - 0.80 * Math.min(1, (-z - 0.004) / 0.0105) : 1) });
        for (let i = 0; i < 6; i++) f.box(0, 0.0620 + i * 0.0072, 0.0148, 0.0062, 0.0030, 0.0030, OF.EDGE, 0, 0.0008);
        for (const x of [-1, 1]) f.at([0, 0.1240, -0.0040], [90, 0, 0], () => slot(f, 0, 0, 0.0640, 0.0036, x * 0.0026, OF.EDGE));
        plate(f, [[-0.0260, 0.0460, 0.003], [-0.0260, 0.0530, 0.003], [0.0220, 0.0530, 0.003], [0.0220, 0.0460, 0.003]], 0.0170, BOLT, { bevel: 0.0020 });
        f.loft([[0.0470, 0.0100, 0.0135], [0.0300, 0.0112, 0.0150], [0.0050, 0.0122, 0.0165], [-0.0200, 0.0114, 0.0152], [-0.0480, 0.0118, 0.0165], [-0.0600, 0.0112, 0.0158]].map(([y, a, b]) => ({ p: [0, y, 0], u: [1, 0, 0], v: [0, 0, 1], a, b, e: 2.6 })), RUBBER, { seg: 20, ends: 'flat' });
        for (let i = 0; i < 9; i++) f.loft([0.0014, -0.0014].map((d) => ({ p: [0, 0.0400 - i * 0.0108 + d, 0], u: [1, 0, 0], v: [0, 0, 1], a: 0.0128, b: 0.0172, e: 2.6 })), RUBBER, { seg: 20, ends: 'flat' });
        lathe(f, [[-0.0590, 0], [-0.0590, 0.0100], [-0.0690, 0.0090], [-0.0720, 0]], BOLT);
      }, { wide: 0.0125, deep: 0.0165, reach: 206 });
    },
  },

  baton: {
    hip: { x: 0.130, y: -0.128, z: 0.020, pitch: 0.000, yaw: 0.200, roll: 0.140 },
    aim: { x: 0.110, y: -0.112, z: 0.000, pitch: 0.000, yaw: 0.170, roll: 0.100 },
    make(f) {
      inHand(f, 0.300, 0, 40, () => {
        const grip_ = [[0.0520, 0.0150], [0.0480, 0.0170]];
        for (let y = 0.0420; y > -0.0600; y -= 0.0090) grip_.push([y, 0.0170], [y - 0.0028, 0.0152], [y - 0.0056, 0.0152], [y - 0.0074, 0.0170]);
        lathe(f, [[0.4300, 0], [0.4290, 0.0110], [0.4200, 0.0142], [0.4060, 0.0146], [0.0560, 0.0146], ...grip_, [-0.0700, 0.0185], [-0.0800, 0.0170], [-0.0800, 0]], RUBBER, { seg: 28, bevel: 0.0014 });
        for (const y of [0.0580, 0.4020]) lathe(f, [[y + 0.0030, 0.0140], [y + 0.0030, 0.0158], [y - 0.0030, 0.0158], [y - 0.0030, 0.0140]], BOLT, { seg: 28, bevel: 0.0008 });
        lathe(f, [[0.2700, 0.0142], [0.2700, 0.0150], [0.2100, 0.0150], [0.2100, 0.0142]], OF.WHITE, { seg: 28, bevel: 0.0003 });
        f.limb([[0, -0.0760, 0], [0.0180, -0.1000, 0.0060], [0.0360, -0.0820, 0.0200], [0.0420, -0.0400, 0.0260], [0.0340, -0.0100, 0.0340]], [[0.0036, 0.0014]], LEATHER, { e: 4, fine: 6, seg: 10 });
      }, { wide: 0.0160, deep: 0.0160 });
    },
  },

  bat: {
    hip: { x: 0.128, y: -0.128, z: 0.000, pitch: 0.000, yaw: -0.100, roll: -0.140 },
    aim: { x: 0.112, y: -0.116, z: -0.010, pitch: 0.000, yaw: -0.060, roll: -0.100 },
    make(f) {
      inHand(f, 0.300, 0, 34, () => {
        lathe(f, [[0.5750, 0], [0.5730, 0.0170], [0.5640, 0.0270], [0.5480, 0.0318], [0.5200, 0.0330], [0.4400, 0.0326], [0.3600, 0.0296], [0.2700, 0.0232], [0.1800, 0.0168], [0.1000, 0.0136], [0.0400, 0.0126], [-0.1500, 0.0124], [-0.1580, 0.0140], [-0.1640, 0.0205], [-0.1720, 0.0225], [-0.1790, 0.0200], [-0.1810, 0]], OF.ASH, { seg: 30, bevel: 0.0010 });
        // Tape where the hands go, and what it has hit already.
        for (let i = 0; i < 15; i++) lathe(f, [[0.0600 - i * 0.0136 + 0.0062, 0.0120], [0.0600 - i * 0.0136 + 0.0062, 0.0142 + (i % 3) * 0.0003], [0.0600 - i * 0.0136 - 0.0070, 0.0138], [0.0600 - i * 0.0136 - 0.0070, 0.0120]], OF.CORD, { seg: 20, bevel: 0.0006 });
        lathe(f, [[0.4660, 0.0322], [0.4660, 0.0333], [0.4580, 0.0333], [0.4580, 0.0322]], OF.RED, { seg: 30, bevel: 0.0002 }); lathe(f, [[0.4520, 0.0320], [0.4520, 0.0332], [0.4495, 0.0332], [0.4495, 0.0320]], OF.RED, { seg: 30, bevel: 0.0002 });
      }, { wide: 0.0145, deep: 0.0145 });
      leftToo(f, 0.300, 0, 34, -0.0960, { wide: 0.0140, deep: 0.0140, arm: [0.240, -0.110, 0.180] });
    },
  },

  /** Nothing in it, which is the point. The other one is this one in a mirror. */
  fists: {
    hip: { x: 0.158, y: -0.100, z: 0.030, pitch: 0.000, yaw: 0.260, roll: 0.200 },
    aim: { x: 0.128, y: -0.082, z: 0.020, pitch: 0.000, yaw: 0.230, roll: 0.160 },
    make(f) {
      f.at([0, 0, -0.330], [8, 0, 0], () => hand(f, {
        side: 1, wide: 0.0060, deep: 0.0095, reach: 226, wrist: [0.004, -0.034, 0.082], arm: [0.045, -0.170, 0.215],
        thumb: [[0.0120, -0.0060, 0.0480], [0.0010, 0.0190, 0.0330], [-0.0210, 0.0290, 0.0110], [-0.0290, 0.0210, -0.0130], [-0.0245, 0.0090, -0.0290]],
      }));
    },
  },

  /** What comes up for a kick: the sole first. */
  boot: {
    hip: { x: 0, y: 0, z: 0 }, aim: { x: 0, y: 0, z: 0 },
    make(f) {
      f.at([0, 0.030, -0.060], [112, 0, 0], () => {
        const foot = (up, k) => [[0.0700, 0.0270], [0.0620, 0.0345], [0.0400, 0.0385], [0.0050, 0.0365], [-0.0400, 0.0360], [-0.0900, 0.0440], [-0.1300, 0.0480], [-0.1700, 0.0440], [-0.2000, 0.0330], [-0.2160, 0.0170]].map(([z, a]) => ({ p: [z < -0.05 ? -0.004 : 0, up, z], u: [1, 0, 0], v: [0, 1, 0], a: a * k, b: 0.0095, e: 5 }));
        f.loft(foot(-0.0520, 1.04), RUBBER, { seg: 26, ends: 'flat' }); f.loft(foot(-0.0385, 1.00), BORE, { seg: 26, ends: 'flat' });
        for (let i = 0; i < 9; i++) if (i !== 3 && i !== 4) for (const x of [-1, 1]) f.box(x * 0.0200 - (i > 4 ? 0.004 : 0), -0.0650, 0.0480 - i * 0.0285, 0.0300, 0.0100, 0.0170, RUBBER, x * 0.25, 0.0020);
        f.loft([[0.0660, -0.0080, 0.0260, 0.0280], [0.0500, 0.0000, 0.0350, 0.0380], [0.0100, 0.0020, 0.0365, 0.0400], [-0.0400, 0.0000, 0.0360, 0.0390], [-0.0900, -0.0060, 0.0420, 0.0330], [-0.1400, -0.0110, 0.0455, 0.0270], [-0.1800, -0.0140, 0.0400, 0.0220], [-0.2060, -0.0180, 0.0260, 0.0170]].map(([z, y, a, b]) => ({ p: [z < -0.05 ? -0.004 : 0, y, z], u: [1, 0, 0], v: [0, 1, 0], a, b, e: 2.4 })), OF.BOOT, { seg: 28 });
        f.loft([[-0.1500, -0.0100, 0.0462, 0.0275], [-0.1840, -0.0130, 0.0404, 0.0226], [-0.2080, -0.0175, 0.0268, 0.0180]].map(([z, y, a, b]) => ({ p: [-0.004, y, z], u: [1, 0, 0], v: [0, 1, 0], a, b, e: 2.4 })), RUBBER, { seg: 28 });
        for (let i = 0; i < 6; i++) { const z = -0.0940 + i * 0.0200, y = 0.0290 + i * 0.0052; f.limb([[-0.0260, y - 0.0080, z], [0, y + 0.0040, z - 0.006 * (i % 2 ? 1 : -1)], [0.0260, y - 0.0080, z]], [0.0026], OF.CORD, { side: [0, 0, 1], fine: 5, seg: 8 }); for (const x of [-1, 1]) f.icosphere(x * 0.0270, y - 0.0080, z, 0.0040, 10, 8, BOLT); }
        f.limb([[0, 0.0100, 0.0250], [0, 0.0600, 0.0340], [0, 0.1200, 0.0460], [0, 0.1600, 0.0540]], [[0.0390, 0.0480], [0.0400, 0.0470], [0.0440, 0.0480], [0.0470, 0.0500]], OF.BOOT, { e: 2.3, fine: 4, seg: 28, ends: 'flat' });
        for (const y of [0.1000, 0.1360]) f.limb([[0, y, 0.0420 + (y - 0.1) * 0.2], [0, y + 0.0140, 0.0448 + (y - 0.1) * 0.2]], [[0.0465, 0.0505], [0.0470, 0.0510]], LEATHER, { e: 2.3, fine: 2, seg: 28, ends: 'flat' });
        const folds = Array.from({ length: 10 }, (_, i) => 1 + 0.040 * Math.sin(i * 2.4) + 0.020 * Math.sin(i * 5.1));
        f.limb(folds.map((_, i) => [0, 0.1500 + i * 0.0360, 0.0520 + i * 0.0090]), folds.map((w, i) => [(0.0560 + i * 0.0028) * w, (0.0590 + i * 0.0030) * (2 - w)]), SLEEVE, { fine: 2, seg: 26 });
      });
    },
  },

  /** Two pieces of wood and what is between them. */
  wire: {
    hip: { x: 0, y: -0.104, z: 0.010, pitch: 0.030, yaw: 0, roll: 0 },
    aim: { x: 0, y: -0.090, z: 0.000, pitch: 0.030, yaw: 0, roll: 0 },
    make(f) {
      for (const x of [-1, 1]) f.at([x * 0.1050, 0, -0.300], [0, 0, x * -10], () => {
        lathe(f, [[0.0600, 0], [0.0600, 0.0085], [0.0540, 0.0115], [0.0200, 0.0105], [0, 0.0095], [-0.0200, 0.0105], [-0.0540, 0.0115], [-0.0600, 0.0085], [-0.0600, 0]], OF.ASH, { seg: 20 });
        lathe(f, [[0.0050, 0.0088], [0.0050, 0.0112], [-0.0050, 0.0112], [-0.0050, 0.0088]], BOLT, { seg: 20 });
        f.at([0, -0.0020, 0], null, () => hand(f, { side: x, wide: 0.0110, deep: 0.0110, wrist: [0.012, -0.030, 0.084], arm: [0.090, -0.140, 0.220] }));
      });
      f.limb([[-0.1000, 0.0040, -0.3090], [-0.0500, -0.0060, -0.3130], [0, -0.0100, -0.3140], [0.0500, -0.0060, -0.3130], [0.1000, 0.0040, -0.3090]], [0.0010], OF.EDGE, { fine: 8, seg: 8 });
    },
  },

  /** The Fuego Loco's trigger: under the thumb is a ring of fire. */
  furioso: {
    hip: { x: 0.115, y: -0.096, z: 0.010, pitch: 0.000, yaw: 0.180, roll: 0.080 },
    aim: { x: 0.095, y: -0.082, z: 0.000, pitch: 0.000, yaw: 0.140, roll: 0.050 },
    make(f) {
      inHand(f, 0.300, 0, 10, () => {
        f.loft([[0.0560, 0.0150, 0.0190], [0.0300, 0.0150, 0.0180], [0.0000, 0.0158, 0.0195], [-0.0400, 0.0150, 0.0185], [-0.0660, 0.0158, 0.0200]].map(([y, a, b]) => ({ p: [0, y, 0], u: [1, 0, 0], v: [0, 0, 1], a, b, e: 2.8 })), RUBBER, { seg: 22, ends: 'flat' });
        f.box(0, 0.0700, -0.0060, 0.0400, 0.0300, 0.0560, STEEL, 0, 0.0050); f.box(0, 0.0700, 0.0225, 0.0300, 0.0200, 0.0020, OF.HAZARD, 0, 0.0006);
        // The button, with a cover flipped up behind it.
        lathe(f, [[0.0920, 0], [0.0920, 0.0088], [0.0840, 0.0098], [0.0840, 0]], OF.RED, { z: 0.0060 }); lathe(f, [[0.0865, 0.0098], [0.0865, 0.0130], [0.0835, 0.0130]], BOLT, { z: 0.0060 });
        f.at([0, 0.0860, -0.0140], [-62, 0, 0], () => f.box(0, 0.0010, -0.0140, 0.0270, 0.0030, 0.0280, OF.RED, 0, 0.0010));
        // A nozzle, and the pilot light in it.
        f.turn([[-0.0300, 0], [-0.0300, 0.0110], [-0.0620, 0.0130], [-0.0660, 0.0160], [-0.0800, 0.0160], [-0.0800, 0.0122], [-0.0640, 0.0090], [-0.0640, 0]], BOLT, { y: 0.0700 });
        f.icosphere(0, 0.0720, -0.0800, [0.0070, 0.0080, 0.0150], 18, 12, OF.HOT);
        f.limb([[0, -0.0660, 0.0040], [0.0060, -0.1000, 0.0100], [0.0300, -0.1400, 0.0360], [0.0440, -0.1900, 0.0900], [0.0480, -0.2600, 0.1600]], [0.0058], RUBBER, { fine: 7, seg: 14 });
      }, { wide: 0.0155, deep: 0.0190, down: 0.004, thumb: [[0.0190, 0.0100, 0.0560], [0.0110, 0.0480, 0.0440], [0.0060, 0.0820, 0.0300], [0.0030, 0.1030, 0.0180], [0.0010, 0.1050, 0.0060]] });
    },
  },

  /** Two tongues of light out of one hilt. */
  blade: {
    hip: { x: 0.210, y: -0.215, z: -0.040, pitch: 0.460, yaw: 0.560, roll: 0.160 },
    aim: { x: 0.180, y: -0.200, z: -0.050, pitch: 0.440, yaw: 0.480, roll: 0.140 },
    make(f) {
      // Knuckles up, so that the two lie flat in front of you.
      const flat = 74, a = -flat / 57.2958, back = ([x, y, z]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z];
      f.at([0, 0, -0.300], [0, 0, flat], () => {
        lathe(f, [[0.0660, 0], [0.0660, 0.0135], [0.0560, 0.0125], [0.0300, 0.0118], [0, 0.0128], [-0.0300, 0.0118], [-0.0560, 0.0125], [-0.0660, 0.0135], [-0.0660, 0]], RUBBER, { seg: 22 });
        for (const h of [-1, 1]) {
          f.limb([[0, h * 0.0620, 0.0100], [0, h * 0.0820, -0.0100], [0, h * 0.0780, -0.0480], [0, h * 0.0480, -0.0720], [0, h * 0.0200, -0.0760]], [[0.0130, 0.0100], [0.0150, 0.0120], [0.0150, 0.0130], [0.0140, 0.0120], [0.0110, 0.0100]], STEEL, { e: 3, fine: 5, seg: 18 });
          f.limb([[0, h * 0.0830, -0.0180], [0, h * 0.0800, -0.0480], [0, h * 0.0560, -0.0720]], [[0.0154, 0.0040]], OF.CYAN, { e: 4, fine: 4, seg: 14 });
          const tongue = [[0.0600, 0.0420, 0.004], [0.0900, 0.0760, 0.030], [0.1700, 0.0900, 0.060], [0.3000, 0.0760, 0.080], [0.4900, 0.0140], [0.3200, 0.0420, 0.080], [0.1900, 0.0520, 0.060], [0.1100, 0.0400, 0.030], [0.0860, 0.0220, 0.004]];
          plate(f, h > 0 ? tongue : tongue.map(([s, y, r]) => [s, -y, r]).reverse(), 0.0090, OF.CYAN, { bevel: 0.0030, wide: (z, y) => { const s = -z; return Math.max(0.12, (1 - Math.max(0, s - 0.18) / 0.34)); } });
        }
        f.icosphere(0, 0, -0.0780, [0.0120, 0.0180, 0.0090], 20, 14, OF.CYAN); f.limb([[0, 0.0220, -0.0760], [0, 0, -0.0810], [0, -0.0220, -0.0760]], [[0.0060, 0.0060]], BOLT, { fine: 4, seg: 12 });
        hand(f, { side: 1, wide: 0.0135, deep: 0.0135, wrist: back([0.010, -0.014, 0.090]), arm: back([0.120, -0.060, 0.240]) });
      });
    },
  },

  /** A paving stone on a stick, and one side of it glows. */
  hammer: {
    hip: { x: 0.165, y: -0.165, z: 0.020, pitch: 0.020, yaw: 0.120, roll: 0.200 },
    aim: { x: 0.140, y: -0.150, z: 0.010, pitch: 0.020, yaw: 0.100, roll: 0.160 },
    make(f) {
      inHand(f, 0.300, 0, 42, () => {
        lathe(f, [[0.3300, 0], [0.3300, 0.0150], [0.0700, 0.0142], [-0.1900, 0.0150], [-0.1960, 0.0200], [-0.2200, 0.0200], [-0.2240, 0.0150], [-0.2240, 0]], OF.BLUED, { seg: 22 });
        for (let i = 0; i < 22; i++) lathe(f, [[0.0620 - i * 0.0108 + 0.0050, 0.0140], [0.0620 - i * 0.0108 + 0.0050, 0.0166], [0.0620 - i * 0.0108 - 0.0050, 0.0160], [0.0620 - i * 0.0108 - 0.0050, 0.0140]], LEATHER, { seg: 20, bevel: 0.0008 });
        f.at([0, 0.3300, 0], null, () => {
          plate(f, [[-0.0880, -0.0400, 0.010], [-0.0880, 0.0400, 0.010], [-0.0700, 0.0520, 0.010], [0.0700, 0.0520, 0.010], [0.0880, 0.0400, 0.006], [0.0880, -0.0400, 0.006], [0.0700, -0.0520, 0.010], [-0.0700, -0.0520, 0.010]], 0.0900, STEEL, { bevel: 0.0080 });
          f.at([0, 0, -0.0880], null, () => f.box(0, 0, -0.0060, 0.0780, 0.0700, 0.0160, OF.HOT, 0, 0.0060)); f.box(0, 0, 0.0920, 0.0640, 0.0560, 0.0120, BOLT, 0, 0.0040);
          for (const z of [-0.0560, 0.0560]) f.box(0, 0, z, 0.0960, 0.1100, 0.0160, BOLT, 0, 0.0040);
          for (const x of [-1, 1]) { f.at([x * 0.0452, 0, 0], [0, 0, 0], () => { for (let i = 0; i < 3; i++) f.box(0, 0.0200 - i * 0.0200, 0, 0.0020, 0.0060, 0.0640, OF.HOT, 0, 0.0006); }); for (const y of [-0.0400, 0.0400]) for (const z of [-0.0560, 0.0560]) f.icosphere(x * 0.0480, y, z, [0.0026, 0.0052, 0.0052], 12, 8, STEEL); }
          lathe(f, [[0.0740, 0], [0.0740, 0.0160], [0.0640, 0.0210], [0.0500, 0.0210], [0.0500, 0]], BOLT, { seg: 22 }); lathe(f, [[-0.0500, 0.0150], [-0.0500, 0.0240], [-0.0800, 0.0200], [-0.0860, 0.0150]], BOLT, { seg: 22 });
        });
      }, { wide: 0.0165, deep: 0.0165 });
      leftToo(f, 0.300, 0, 42, -0.1240, { wide: 0.0165, deep: 0.0165, arm: [0.260, -0.090, 0.180] });
    },
  },

  /** A ball with spikes at the end of a chain. */
  flail: {
    hip: { x: 0.160, y: -0.128, z: 0.010, pitch: 0.000, yaw: 0.260, roll: 0.420 },
    aim: { x: 0.140, y: -0.112, z: 0.000, pitch: 0.000, yaw: 0.220, roll: 0.360 },
    make(f) {
      const lean = 44, a = lean / 57.2958, long = 0.2500;
      inHand(f, 0.300, 0, lean, () => {
        lathe(f, [[0.2300, 0], [0.2300, 0.0142], [0.1500, 0.0150], [0.0600, 0.0136], [-0.0700, 0.0142], [-0.0800, 0.0190], [-0.0960, 0.0190], [-0.1000, 0.0150], [-0.1000, 0]], OF.WALNUT, { seg: 22 });
        for (const y of [0.0720, 0.1500, 0.2200]) lathe(f, [[y + 0.0060, 0.0130], [y + 0.0060, 0.0170], [y - 0.0060, 0.0170], [y - 0.0060, 0.0130]], STEEL, { seg: 22 });
        for (let i = 0; i < 11; i++) lathe(f, [[0.0540 - i * 0.0110 + 0.0050, 0.0130], [0.0540 - i * 0.0110 + 0.0050, 0.0154], [0.0540 - i * 0.0110 - 0.0050, 0.0148], [0.0540 - i * 0.0110 - 0.0050, 0.0130]], LEATHER, { seg: 20, bevel: 0.0008 });
        lathe(f, [[0.2440, 0], [0.2440, 0.0100], [0.2360, 0.0165], [0.2260, 0.0165], [0.2260, 0]], STEEL, { seg: 22 }); f.at([0, long, 0], null, () => hoop(f, 0.0090, 0.0030, STEEL, { n: 24, seg: 10 }));
      }, { wide: 0.0150, deep: 0.0150 });
      // Where the stick ends the chain hangs straight down.
      const end = [0, long * Math.cos(a), -0.300 - long * Math.sin(a)];
      f.note('hinge', end);
      f.moving(MOVE.ROUND, () => f.at(end, null, () => {
        for (let i = 0; i < 6; i++) f.at([0, -0.0140 - i * 0.0190, 0], [0, i % 2 ? 90 : 0, 0], () => f.limb(Array.from({ length: 13 }, (_, k) => { const t = k / 12 * Math.PI * 2; return [0.0062 * Math.cos(t), 0.0128 * Math.sin(t), 0]; }), [0.0024], STEEL, { side: [0, 0, 1], fine: 2, seg: 8, ends: 'open' }));
        f.at([0, -0.1760, 0], null, () => {
          f.icosphere(0, 0, 0, 0.0400, 30, 20, STEEL); lathe(f, [[0.0480, 0], [0.0480, 0.0080], [0.0360, 0.0130]], BOLT);
          const gold = Math.PI * (3 - Math.sqrt(5));
          for (let i = 0; i < 18; i++) { const y = 1 - (i + 0.5) / 18 * 1.86 - 0.07, r = Math.sqrt(1 - y * y), t = gold * i, n = [r * Math.cos(t), y, r * Math.sin(t)]; f.along([n[0] * 0.0370, n[1] * 0.0370, n[2] * 0.0370], Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [-n[2], 0, n[0]], [0, 0, 0].map((_, k) => { const x = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [-n[2], 0, n[0]]; return [n[1] * x[2] - n[2] * x[1], n[2] * x[0] - n[0] * x[2], n[0] * x[1] - n[1] * x[0]][k]; }), () => f.turn([[0.0260, 0], [0.0240, 0.0014], [0.0020, 0.0086], [-0.0020, 0.0100]], BOLT, { seg: 10, bevel: 0.0004 })); }
        });
      }));
    },
  },

  /** For wood, it says on the box. */
  chainsaw: {
    hip: { x: 0.235, y: -0.215, z: 0.000, pitch: 0.250, yaw: 0.480, roll: 0.300 },
    aim: { x: 0.200, y: -0.200, z: -0.040, pitch: 0.230, yaw: 0.430, roll: 0.220 },
    make(f) {
      plate(f, [[0.290, -0.060, 0.012], [0.284, 0.026, 0.020], [0.312, 0.060, 0.020], [0.430, 0.062, 0.020], [0.482, 0.030, 0.020], [0.482, -0.044, 0.010], [0.440, -0.064, 0.012]], 0.1040, OF.ORANGE, { bevel: 0.0100 });
      plate(f, [[0.306, 0.050, 0.006], [0.316, 0.072, 0.010], [0.420, 0.074, 0.012], [0.452, 0.050, 0.006]], 0.0700, POLYMER, { bevel: 0.0060 });
      for (let i = 0; i < 5; i++) f.box(0, 0.0735, -0.336 - i * 0.0170, 0.0480, 0.0030, 0.0070, BORE, 0, 0.0008);
      // The starter on its left, and what it breathes through.
      wheel(f, 0.386, -0.006, [[0.0100, 0.0360], [0.0080, 0.0440], [0.0000, 0.0460]], POLYMER, -0.0560);
      for (let i = 0; i < 10; i++) f.at([-0.0668, -0.006, -0.386], [i * 36, 0, 0], () => f.box(0, 0.0260, 0, 0.0020, 0.0170, 0.0050, BORE, 0, 0.0006));
      f.at([-0.0672, -0.006, -0.386], [0, -90, 0], () => f.turn([[0.0030, 0], [0.0030, 0.0110], [0, 0.0125]], BOLT, { solid: false }));
      f.limb([[-0.0620, 0.030, -0.320], [-0.0760, 0.030, -0.318], [-0.0780, 0.018, -0.318], [-0.0640, 0.018, -0.320]], [0.0048], RUBBER, { side: [0, 0, 1], fine: 4, seg: 10 });
      f.box(0.0600, -0.004, -0.430, 0.0240, 0.0560, 0.0640, BOLT, 0, 0.0060); for (let i = 0; i < 3; i++) f.box(0.0726, 0.010 - i * 0.014, -0.430, 0.0016, 0.0060, 0.0400, BORE, 0, 0.0004);
      // The bow one carries it by, and a guard in front of the fingers.
      f.limb([[-0.0560, -0.040, -0.436], [-0.0800, -0.010, -0.432], [-0.0800, 0.070, -0.420], [-0.0500, 0.106, -0.414], [0.0300, 0.108, -0.414], [0.0620, 0.084, -0.418], [0.0640, 0.030, -0.424], [0.0500, 0.000, -0.428]], [0.0100], RUBBER, { side: [0, 0, 1], fine: 5, seg: 16 });
      plate(f, [[0.468, 0.040, 0.004], [0.470, 0.110, 0.010], [0.486, 0.132, 0.004], [0.494, 0.130, 0.004], [0.482, 0.106, 0.010], [0.482, 0.040, 0.004]], 0.1080, POLYMER, { bevel: 0.0030 });
      // The rear handle, where the trigger is.
      f.limb([[0, 0.044, -0.306], [0, 0.044, -0.262], [0, 0.016, -0.216], [0, -0.034, -0.190], [0, -0.056, -0.212], [0, -0.054, -0.300]], [[0.0150, 0.0170], [0.0145, 0.0160], [0.0140, 0.0160], [0.0140, 0.0140], [0.0130, 0.0100], [0.0140, 0.0110]], POLYMER, { e: 2.6, fine: 5, seg: 18 });
      // The bar, and what runs round it.
      plate(f, [[0.470, -0.034, 0.002], [0.470, 0.032, 0.002], [0.862, 0.032, 0.034], [0.898, -0.001, 0.034], [0.862, -0.034, 0.034]], 0.0056, BOLT, { bevel: 0.0014 });
      for (const x of [-1, 1]) { f.box(x * 0.0029, -0.001, -0.640, 0.0006, 0.0200, 0.1600, OF.HAZARD, 0, 0.0001); pin(f, 0.862, -0.001, x * 0.0028, 0.0060); pin(f, 0.500, -0.001, x * 0.0028, 0.0045, STEEL); }
      const link = () => { f.box(0, 0.0020, 0, 0.0086, 0.0050, 0.0170, STEEL, 0, 0.0008); f.at([0.0012, 0.0062, 0.0016], [14, 0, 0], () => f.box(0, 0, 0, 0.0070, 0.0058, 0.0080, OF.EDGE, 0, 0.0008)); };
      f.moving(MOVE.SLIDE, () => { for (let s = 0.486; s < 0.862; s += 0.0200) f.at([0, 0.0310, -s], null, link); });
      f.moving(MOVE.OTHER, () => { for (let s = 0.486; s < 0.862; s += 0.0200) f.at([0, -0.0330, -s], [180, 0, 0], link); });
      f.moving(MOVE.SPIN, () => { f.note('axle', [0, -0.001, -0.862]); for (let i = 0; i < 6; i++) f.at([0, -0.001, -0.862], [-i * 36, 0, 0], () => f.at([0, 0.0330, 0], null, link)); });
      for (const y of [-0.030, -0.014, 0.018]) plate(f, [[0.476, y - 0.006], [0.476, y + 0.006], [0.500, y]], 0.0040, OF.EDGE, { x: 0.0300, bevel: 0.0008 });
      rightHand(f, 0.268, 0.046, { lean: 62, trig: [0.282, 0.012], wide: 0.0150, deep: 0.0165, down: 0.030 });
      f.at([-0.0100, 0.1080, -0.414], [0, 0, 90], () => { f.note('left', [0, 0, 0]); f.moving(MOVE.LEFT, () => hand(f, { side: -1, wide: 0.0100, deep: 0.0100, reach: 206, wrist: [0.040, 0.014, 0.076], arm: [0.150, 0.130, 0.205] })); });
    },
  },

  /**
   * A shield with teeth. The arm goes through it from behind. It is on the
   * left and stays there: at the hip a quarter of it in the corner, held up
   * the left third of the picture with its face turned in, and the middle
   * clear either way, because a shield on the centre line is a wall in front
   * of your eyes.
   */
  shieldsaw: {
    hip: { x: -0.640, y: -0.270, z: -0.250, pitch: 0.040, yaw: -0.450, roll: -0.180 },
    aim: { x: -0.440, y: -0.100, z: -0.190, pitch: 0.020, yaw: -0.350, roll: -0.120 },
    make(f) {
      f.turn([[-0.3520, 0], [-0.3520, 0.0500], [-0.3440, 0.1100], [-0.3280, 0.1700], [-0.3160, 0.1960], [-0.3200, 0.2040], [-0.3300, 0.2050], [-0.3480, 0.1840], [-0.3640, 0.1300], [-0.3740, 0.0700], [-0.3860, 0.0600], [-0.3920, 0.0300], [-0.3920, 0]], STEEL, { seg: 64, bevel: 0.0020, solid: false });
      f.turn([[-0.3190, 0.1880], [-0.3130, 0.1900], [-0.3130, 0.2010], [-0.3220, 0.2070], [-0.3270, 0.2040]], BOLT, { seg: 64, solid: false });
      for (let i = 0; i < 26; i++) f.at([0, 0, -0.3250], [0, 0, i / 26 * 360], () => f.at([0, 0, 0], [0, 90, 0], () => f.cut([[-0.0160, 0.1990], [0.0060, 0.2350, 0.001], [0.0140, 0.1990]], 0.0052, OF.EDGE, { bevel: 0.0014 })));
      for (let i = 0; i < 8; i++) f.at([0, 0, 0], [0, 0, i * 45 + 12], () => { f.limb([[0.0500, 0, -0.3500], [0.1100, 0, -0.3410], [0.1700, 0, -0.3250], [0.1900, 0, -0.3170]], [[0.0070, 0.0040]], BOLT, { side: [0, 1, 0], e: 4, fine: 4, seg: 12 }); f.icosphere(0.1840, 0, -0.3160, [0.0050, 0.0050, 0.0030], 12, 8, STEEL); });
      f.turn([[-0.3400, 0], [-0.3400, 0.0560], [-0.3470, 0.0640], [-0.3520, 0.0640]], LEATHER, { seg: 40, bevel: 0.0040 });
      // What the hand is round, and a strap for the arm.
      f.at([0.0560, 0.0300, 0], [0, 0, 28], () => { f.at([0, 0, -0.2960], null, () => lathe(f, [[0.0560, 0], [0.0560, 0.0115], [0, 0.0128], [-0.0560, 0.0115], [-0.0560, 0]], RUBBER, { seg: 20 })); for (const y of [-0.0580, 0.0580]) f.limb([[0, y, -0.2950], [0, y * 1.06, -0.3200], [0, y * 1.02, -0.3440]], [[0.0090, 0.0060]], BOLT, { side: [1, 0, 0], e: 3, fine: 4, seg: 12 }); f.at([0, 0, -0.2960], null, () => hand(f, { side: -1, wide: 0.0122, deep: 0.0122, wrist: [0.034, -0.012, 0.070], arm: [0.255, -0.020, 0.060] })); });
      f.at([-0.0900, -0.0420, -0.2780], [0, 0, 28], () => f.at([0, 0, 0], [0, 90, 0], () => hoop(f, 0.0620, [0.0024, 0.0190], LEATHER, { n: 30, seg: 14, from: -8, to: 188 })));
    },
  },
};

/**
 * Where a weapon is held, in metres and radians from the eye. From the hip it
 * is down and to the right, with the stock past your ear; aiming slides the
 * sight onto the centre line, which is what the narrowed field of view is
 * actually for. A bow that is held flat has a pair of its own.
 */
export function heldAt(name, flat = false) {
  const own = HELD[name] || HELD.m16, by = flat && own.flat || own;
  return { hip: { ...HIP, ...by.hip }, aim: { ...AIM, ...by.aim } };
}

Object.assign(HELD, LAUNCHERS, BEAMS, THROWN, BOWS, MELEE);

/** What comes out of the weapon, and must not bring the dark in there with it. */
const LOOSE = new Set([MOVE.MAG, MOVE.ROUND, MOVE.SPIN]);

/** Makes one, with the shade between its parts, which is most of the work. */
export function build(name, shaded = true) {
  const f = new Forge();
  (HELD[name] || HELD.m16).make(f);
  return shaded ? f.shade(LOOSE) : f;
}

/** The bytes of a corner, and how many metres a whole one of its places is. */
export const HELD_CORNER = 16, HELD_REACH = 2;

/**
 * One made ready for the card, sixteen bytes a corner instead of thirty two:
 * the place to a sixteenth of a millimetre, the way it faces in ten bits a
 * side, what it is of, what it moves with, and how much light gets there.
 *
 * @returns {{name: string, corners: ArrayBuffer, order: Uint16Array | Uint32Array, count: number, flash: number[], notes: object}}
 *   flash is where the muzzle is, notes the places by which it is worked
 */
export function packed(name) {
  const m = build(name), n = m.n, corners = new ArrayBuffer(n * HELD_CORNER);
  const at = new Int16Array(corners), way = new Int32Array(corners), info = new Uint8Array(corners);
  const flash = [0, 0, 0];
  let lit = 0;
  for (let k = 0, o = 0; k < n; k++, o += 8) {
    for (let q = 0; q < 3; q++) at[k * 8 + q] = Math.round(Math.max(-1, Math.min(1, m.v[o + q] / HELD_REACH)) * 32767);
    const [x, y, z] = [3, 4, 5].map((q) => Math.round(Math.max(-1, Math.min(1, m.v[o + q])) * 511) & 1023);
    way[k * 4 + 2] = x | (y << 10) | (z << 20);
    const kind = m.v[o + 6], part = kind % 100;
    const move = Math.floor(kind / 100), [other, much] = sewn(m.notes, move, m.v[o], m.v[o + 1], m.v[o + 2]);
    at[k * 8 + 3] = Math.round(much * 32767);
    info[k * 16 + 12] = part; info[k * 16 + 13] = move; info[k * 16 + 14] = Math.round(Math.max(0, Math.min(1, m.v[o + 7])) * 255); info[k * 16 + 15] = other;
    if (part === 8) { lit++; for (let q = 0; q < 3; q++) flash[q] += m.v[o + q]; }
  }
  // Without a muzzle the light of it is nowhere near.
  return { name, corners, order: n > 65535 ? new Uint32Array(m.i) : new Uint16Array(m.i), count: m.i.length, flash: lit ? flash.map((q) => q / lit) : [0, 0, -50], notes: m.notes };
}
