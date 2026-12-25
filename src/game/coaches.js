// The cars there are: what each sort measures, what colour they are, what is on
// their plates, and which of them a car is.
//
// Only numbers, so that the game can ask how long a car is it has to stop at
// (src/engine/unpark.js, src/game/vehicles.js) and the coachbuilder can build it
// from the same page (src/render/coach.js). Where the measures, the shares and
// the colours are from is in docs/PLAN.md, phase 162.

// How far in the skin is from the widest line of the car, by its height: beside
// the doors, at the nose and at the tail.
const SIDE = [[0.14, 0.085], [0.20, 0.045], [0.30, 0.018], [0.48, 0.002], [0.62, 0], [0.76, 0.010], [0.88, 0.030], [1.02, 0.056], [1.30, 0.10]];
const NOSE = [[0.14, 0.14], [0.20, 0.07], [0.28, 0.022], [0.42, 0], [0.52, 0.004], [0.62, 0.030], [0.72, 0.082], [0.84, 0.17]];
const HATCH = [[0.18, 0.15], [0.26, 0.06], [0.36, 0.015], [0.50, 0], [0.60, 0.012], [0.66, 0.040], [0.80, 0.062], [1.02, 0.112]];
export const BOOT = [[0.18, 0.15], [0.26, 0.06], [0.36, 0.015], [0.50, 0], [0.60, 0.010], [0.68, 0.034], [0.88, 0.036], [1.04, 0.022]];
/** The same line for a car that is so much taller, over its sill. */
const taller = (points, from, k) => points.map(([y, v]) => [y < from ? y : from + (y - from) * k, v]);

const base = {
  mid: 0.52, nose: 4.6, tail: 6.2, roll: 0.055, lip: 0.010, side: SIDE, front: NOSE, back: HATCH,
  tyre: [0.316, 0.205], rim: 0.212, arch: 0.046, sill: [[0, 0.20], [0.9, 0.175], [3.4, 0.185], [4.6, 0.26]],
  bulge: 0.022, cant: 0.05, spokes: 5, rails: false,
};

/**
 * The sorts of cars there are. Lengths are from the nose, heights from the
 * road. cabin: where the windscreen and the last window stand at the belt and
 * where they end under the roof, and how wide it is at both. panes: where on
 * the side the windows end and start again. doors: the front edge of the first
 * door, the post between them and the end of the second.
 *
 * What is painted on: eyes, the headlamps, and tails, the lamps behind, by how
 * far round the car their middle is, how high, half how long and half how high
 * they are and how much they climb towards the side; mouth, the grille, half
 * how wide, from and to what height, and of which kind; chin, the opening under
 * it; plates, how high the two of them hang.
 */
export const COACHES = {
  small: {
    ...base, L: 3.98, W: 1.73, H: 1.45, nose_: 0.79, base: 2.54, track: 1.49, tyre: [0.305, 0.190], rim: 0.200,
    edge: [[0, 0.70], [0.35, 0.80], [0.95, 0.905], [1.4, 0.935], [3.1, 0.985], [3.98, 1.01]],
    crown: [[0.12, 0], [0.32, 0.045], [0.95, 0.085], [1.2, 0.08], [1.5, 0]],
    cabin: { front: [0.94, 1.76], back: [3.87, 3.64], half: [0.785, 0.585], rail: [[1.7, 1.36], [2.2, 1.395], [3.0, 1.385], [3.7, 1.32]], crown: 0.055, nose: [3.2, 3.6], tail: [5.0, 4.6] },
    eyes: [0.66, 0.590, 0.180, 0.058, 0.16], tails: [0.72, 0.860, 0.150, 0.090, 0.05], mouth: [0.36, 0.578, 0.622, 0], chin: [0.46, 0.245, 0.400], plates: [0.480, 0.690],
    panes: [1.24, 1.38, 2.22, 2.32, 3.08, 3.20, 3.36], doors: [1.24, 2.27, 3.05], share: 0.25,
  },
  compact: {
    ...base, L: 4.28, W: 1.79, H: 1.46, nose_: 0.86, base: 2.63, track: 1.54,
    edge: [[0, 0.70], [0.4, 0.80], [1.1, 0.905], [1.6, 0.935], [3.4, 0.985], [4.28, 1.01]],
    crown: [[0.12, 0], [0.36, 0.045], [1.1, 0.085], [1.4, 0.08], [1.7, 0]],
    cabin: { front: [1.09, 1.95], back: [4.16, 3.92], half: [0.812, 0.605], rail: [[1.9, 1.365], [2.45, 1.402], [3.2, 1.395], [4.0, 1.33]], crown: 0.056, nose: [3.2, 3.6], tail: [5.0, 4.6] },
    eyes: [0.76, 0.598, 0.245, 0.046, 0.13], tails: [0.74, 0.862, 0.215, 0.066, 0.02], mouth: [0.49, 0.572, 0.622, 0], chin: [0.62, 0.235, 0.375], plates: [0.470, 0.700],
    panes: [1.40, 1.55, 2.44, 2.55, 3.36, 3.48, 3.62], doors: [1.40, 2.50, 3.32], share: 0.24,
  },
  estate: {
    ...base, L: 4.63, W: 1.79, H: 1.49, nose_: 0.86, base: 2.67, track: 1.54, rails: true,
    edge: [[0, 0.70], [0.4, 0.80], [1.1, 0.905], [1.6, 0.935], [3.6, 0.98], [4.63, 1.00]],
    crown: [[0.12, 0], [0.36, 0.045], [1.1, 0.085], [1.4, 0.08], [1.7, 0]],
    cabin: { front: [1.09, 1.95], back: [4.52, 4.26], half: [0.812, 0.615], rail: [[1.9, 1.365], [2.5, 1.415], [3.4, 1.42], [4.35, 1.365]], crown: 0.056, nose: [3.2, 3.6], tail: [5.6, 5.0] },
    eyes: [0.76, 0.598, 0.245, 0.046, 0.13], tails: [0.76, 0.830, 0.225, 0.062, 0.00], mouth: [0.49, 0.535, 0.622, 3], chin: [0.62, 0.235, 0.350], plates: [0.435, 0.690],
    panes: [1.40, 1.55, 2.46, 2.57, 3.38, 3.48, 4.18], doors: [1.40, 2.52, 3.36], share: 0.14,
  },
  saloon: {
    ...base, L: 4.71, W: 1.83, H: 1.44, nose_: 0.82, base: 2.83, track: 1.57, back: BOOT, tyre: [0.325, 0.225], rim: 0.226, spokes: 10,
    edge: [[0, 0.69], [0.4, 0.79], [1.2, 0.90], [1.7, 0.93], [3.5, 0.975], [4.2, 1.00], [4.71, 0.995]],
    crown: [[0.12, 0], [0.36, 0.045], [1.2, 0.085], [1.5, 0.075], [1.8, 0], [3.7, 0], [4.1, 0.05], [4.5, 0.045], [4.69, 0]],
    cabin: { front: [1.20, 2.10], back: [4.12, 3.40], half: [0.822, 0.595], rail: [[2.05, 1.345], [2.6, 1.385], [3.1, 1.37], [3.5, 1.31]], crown: 0.053, nose: [3.2, 3.6], tail: [3.4, 3.6] },
    eyes: [0.80, 0.588, 0.250, 0.040, 0.10], tails: [0.78, 0.868, 0.260, 0.050, 0.00], mouth: [0.42, 0.420, 0.612, 1], chin: [0.72, 0.232, 0.335], plates: [0.470, 0.765],
    panes: [1.52, 1.67, 2.56, 2.67, 3.44, 3.54, 3.76], doors: [1.52, 2.62, 3.46], share: 0.10,
  },
  suv: {
    ...base, L: 4.51, W: 1.85, H: 1.67, nose_: 0.89, base: 2.68, track: 1.58, tyre: [0.352, 0.235], rim: 0.238, arch: 0.055, lip: 0.022, rails: true,
    side: taller(SIDE, 0.20, 1.14), front: taller(NOSE, 0.20, 1.26), back: taller(HATCH, 0.20, 1.12),
    sill: [[0, 0.27], [0.9, 0.255], [3.6, 0.265], [4.51, 0.33]],
    edge: [[0, 0.88], [0.4, 0.98], [1.1, 1.065], [1.6, 1.09], [3.5, 1.14], [4.51, 1.17]],
    crown: [[0.13, 0], [0.38, 0.05], [1.1, 0.085], [1.4, 0.08], [1.7, 0]],
    cabin: { front: [1.08, 1.86], back: [4.39, 4.12], half: [0.842, 0.640], rail: [[1.8, 1.555], [2.4, 1.605], [3.3, 1.60], [4.2, 1.53]], crown: 0.058, nose: [3.2, 3.6], tail: [5.0, 4.6] },
    eyes: [0.78, 0.755, 0.235, 0.045, 0.10], tails: [0.76, 1.010, 0.225, 0.060, 0.02], mouth: [0.46, 0.560, 0.775, 2], chin: [0.70, 0.335, 0.450], plates: [0.505, 0.810],
    panes: [1.40, 1.55, 2.48, 2.59, 3.42, 3.54, 3.86], doors: [1.40, 2.53, 3.38], share: 0.19,
  },
  van: {
    ...base, L: 4.90, W: 1.90, H: 1.97, nose_: 0.91, base: 3.00, track: 1.63, tyre: [0.335, 0.215], rim: 0.218, nose: 4.2, tail: 9, lip: 0.016,
    side: taller(SIDE, 0.20, 1.28), front: taller(NOSE, 0.20, 1.42), back: taller(HATCH, 0.20, 1.24).map(([y, v]) => [y, v * 0.62]),
    edge: [[0, 0.98], [0.35, 1.07], [0.85, 1.15], [1.3, 1.175], [3.6, 1.185], [4.90, 1.19]],
    crown: [[0.13, 0], [0.34, 0.05], [0.85, 0.075], [1.1, 0.06], [1.4, 0]],
    cabin: { front: [0.80, 1.58], back: [4.83, 4.72], half: [0.888, 0.742], rail: [[1.5, 1.825], [2.0, 1.885], [3.6, 1.90], [4.8, 1.875]], crown: 0.062, nose: [3.0, 3.4], tail: [8.0, 7.0] },
    eyes: [0.76, 0.800, 0.200, 0.068, 0.14], tails: [0.88, 0.930, 0.070, 0.190, 0.00], mouth: [0.50, 0.755, 0.850, 3], chin: [0.70, 0.300, 0.500], plates: [0.590, 0.720],
    panes: [1.12, 1.27, 2.18, 2.30, 3.40, 3.50, 4.56], doors: [1.12, 2.24, 3.45], bulge: 0.012, share: 0.08,
  },
};

/** The colours, as light and not as paint charts: share of the street, colour, and whether there is metal in it. */
export const PAINTS = [
  { name: 'black', share: 0.180, rgb: [0.0100, 0.0100, 0.0115], flakes: 0 },
  { name: 'black metallic', share: 0.086, rgb: [0.0160, 0.0170, 0.0195], flakes: 0.7 },
  { name: 'white', share: 0.199, rgb: [0.720, 0.720, 0.700], flakes: 0 },
  { name: 'silver', share: 0.115, rgb: [0.420, 0.430, 0.440], flakes: 1 },
  { name: 'grey', share: 0.125, rgb: [0.150, 0.156, 0.166], flakes: 1 },
  { name: 'dark grey', share: 0.090, rgb: [0.045, 0.048, 0.054], flakes: 1 },
  { name: 'blue', share: 0.075, rgb: [0.014, 0.036, 0.120], flakes: 0.8 },
  { name: 'light blue', share: 0.022, rgb: [0.050, 0.150, 0.330], flakes: 0.8 },
  { name: 'red', share: 0.058, rgb: [0.300, 0.012, 0.012], flakes: 0 },
  { name: 'dark red', share: 0.016, rgb: [0.095, 0.010, 0.014], flakes: 0.8 },
  { name: 'green', share: 0.014, rgb: [0.020, 0.052, 0.030], flakes: 0.8 },
  { name: 'beige', share: 0.010, rgb: [0.300, 0.235, 0.160], flakes: 0.8 },
  { name: 'yellow', share: 0.006, rgb: [0.620, 0.400, 0.018], flakes: 0 },
  { name: 'orange', share: 0.004, rgb: [0.560, 0.130, 0.010], flakes: 0 },
];
/** The ivory every taxi in Berlin is painted, RAL 1015. */
export const IVORY = { name: 'ivory', rgb: [0.760, 0.620, 0.440], flakes: 0 };
/**
 * What a piece of sheet metal is painted that gets torn off something: the
 * cars' own colours, and after them everybody else's.
 */
export const SHEETS = [...PAINTS, IVORY,
  { name: 'olive', rgb: [0.200, 0.215, 0.130] },
  { name: 'dark green', rgb: [0.100, 0.125, 0.095] },
  { name: 'bus yellow', rgb: [0.700, 0.500, 0.040] },
  { name: 'light grey', rgb: [0.300, 0.320, 0.350] },
  { name: 'steel', rgb: [0.170, 0.172, 0.175] },
];
/** Which of them something that is no car is made of, by the kind of vehicle it is. */
const SHEET_OF = { jeep: 'olive', tank: 'olive', heli: 'dark green', bus: 'bus yellow', jet: 'light grey' };
/** And the number of it, for whatever has just gone up. */
export function sheetOf(what) {
  if (what && (what.plate !== undefined || what.type === 'car')) return SHEETS.indexOf(carOf(what).paint);
  const name = SHEET_OF[what && what.type] || 'steel';
  return SHEETS.findIndex((q) => q.name === name);
}

/** What a taxi is, of all these. */
const TAXIS = ['estate', 'estate', 'saloon', 'van', 'compact'];

/** A row of numbers between nought and one out of one of them. */
export function dice(seed) {
  let a = Math.floor((Math.abs(seed) % 1) * 4294967296) ^ 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const drawnFrom = (list, u) => {
  let sum = 0; for (const q of list) sum += q.share;
  let at = u * sum;
  for (const q of list) { at -= q.share; if (at < 0) return q; }
  return list[list.length - 1];
};

const LETTERS = 'ABCDEFGHJKLMNPRSTUVWXYZ';
/** Letters Berlin gives to nobody (docs/PLAN.md, phase 162). There is an IS too, but no I is used here. */
const NEVER = new Set(['HJ', 'KZ', 'NS', 'SA', 'SS', 'SD']);

/** What is on the plates of the car with this number, as words and as one number for the card. */
export function plateOf(seed) {
  const r = Math.floor((seed || 0.5) * 1e9), a = r % 23;
  let b = Math.floor(r / 23) % 23;
  while (NEVER.has(LETTERS[a] + LETTERS[b])) b = (b + 1) % 23;
  const n = Math.floor(r / 529) % 9000;
  const at = (i) => LETTERS.charCodeAt(i) - 65;
  return { text: `B-${LETTERS[a]}${LETTERS[b]} ${1000 + n}`, code: at(a) + 26 * at(b) + 676 * n };
}

/**
 * Which car it is: its sort, its paint and its plates, out of one number, so it
 * is the same one whenever it comes back.
 * @param {number} seed nought to one
 * @param {boolean} [taxi]
 */
export function dress(seed, taxi = false) {
  const u = dice(seed), sorts = Object.keys(COACHES).map((name) => ({ name, share: COACHES[name].share }));
  const sort = taxi ? TAXIS[Math.floor(u() * TAXIS.length)] : drawnFrom(sorts, u()).name;
  const paint = taxi ? IVORY : drawnFrom(PAINTS, u());
  const d = { sort, taxi, paint, plate: plateOf(seed).code, seed, rim: u(), trim: u(), dirt: u() * u() };
  // The wheel it loses when it goes up: 0 and 1 in front, right and left, 2 and
  // 3 behind, and -1 for the one in four that keeps them all.
  const lost = u();
  d.lost = lost < 0.76 ? Math.floor(lost / 0.19) : -1;
  return d;
}

/** The paint of the traffic that says a car is a taxi (src/game/traffic.js). */
export const TAXI_PAINT = 5;

/**
 * Which car one of the game is. A parked one brings that with it, and one that
 * drives has a number and a paint, and is looked up once.
 */
export function carOf(car) {
  if (car.plate !== undefined) return car;
  const seed = car.seed ?? 0.5, taxi = car.paint === TAXI_PAINT;
  let d = car.dressed;
  if (!d || d.seed !== seed || d.taxi !== taxi) car.dressed = d = dress(seed, taxi);
  return d;
}

const hulls = new Map();
/** The box a sort of car stands in, for what runs into it and what is shot at it, the way dents.js has them. */
export function hullOf(sort) {
  let h = hulls.get(sort);
  if (!h) {
    const c = COACHES[sort], at = c.doors[1], [z0, y0] = c.edge.filter((q) => q[0] <= at).pop(), [z1, y1] = c.edge.find((q) => q[0] > at);
    const belt = y0 + (y1 - y0) * (at - z0) / (z1 - z0);
    h = { L: c.L, W: c.W, H: c.H, glass: Math.round(belt * 100) / 100, engine: [0, Math.round((belt - 0.12) * 100) / 100, Math.round((0.75 - c.L / 2) * 100) / 100], bullets: 0.3 };
    hulls.set(sort, h);
  }
  return h;
}

/** What a line through such points says at a place, straight from one to the next. */
function along(points, q) {
  if (q <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i], [x0, y0] = points[i - 1];
    if (q <= x) return y0 + (y - y0) * (q - x0) / (x - x0);
  }
  return points[points.length - 1][1];
}

/** Whether a place is in the metal or behind the glass of a car: x to its right, y over the road, z from its nose. */
function within(c, x, y, z) {
  if (y < 0.16 || z < 0 || z > c.L) return false;
  const edge = along(c.edge, z), round = (half, from, to, mid, n, m) => {
    const s = Math.abs(z - mid) / (z < mid ? mid - from : to - mid), k = z < mid ? n : m;
    return s >= 1 ? 0 : half * Math.pow(1 - Math.pow(s, k), 1 / k);
  };
  x = Math.abs(x);
  if (y <= edge) return z >= along(c.front, y) && z <= c.L - along(c.back, y) && x <= round(c.W / 2, 0, c.L, c.L * c.mid, c.nose, c.tail) - along(c.side, y);
  const k = c.cabin, t = (y - edge) / (along(k.rail, z) + k.crown * 0.6 - edge), mix = (a) => a[0] + (a[1] - a[0]) * t;
  // The bonnet and the lid are a little higher in the middle.
  if (y <= edge + along(c.crown, z) * (1 - Math.pow(x / (c.W / 2), 2))) return true;
  return t <= 1 && x <= round(mix(k.half), mix(k.front), mix(k.back), c.doors[1], mix(k.nose), mix(k.tail));
}

/**
 * Where a line meets the body of a car and not only the box round it: over the
 * bonnet there is nothing, and a window stands further in than a door.
 * @param {number[]} o where from, in the car's own metres as dents.js has them @param {number[]} d which way, one long
 * @returns {{at: number[], side: number}|null} side as in dents.js, or -1 for the bonnet and the roof
 */
export function meets(sort, o, d, far = 6) {
  const c = COACHES[sort], h = c.L / 2, STEP = 0.012;
  for (let t = 0; t < far; t += STEP) {
    const x = o[0] + d[0] * t, y = o[1] + d[1] * t, z = o[2] + d[2] * t;
    if (!within(c, x, y, z + h)) continue;
    // Which way it faces there: where one is out of it again after six
    // centimetres. A little further in than that, or a roof that hardly falls
    // away would be a nose. Only what the line comes in against counts.
    const e = 0.06, m = [x + d[0] * STEP, y + d[1] * STEP, z + d[2] * STEP + h];
    const against = (i) => { const p = [...m]; p[i] -= Math.sign(d[i]) * e; return d[i] !== 0 && !within(c, ...p); };
    const nx = against(0), nz = against(2);
    // An edge faces two ways: then it is the one it was hit from.
    const side = nx && (!nz || Math.abs(d[0]) > Math.abs(d[2])) ? (d[0] > 0 ? 2 : 3) : nz ? (d[2] > 0 ? 0 : 1) : -1;
    return { at: [x, y, z], side };
  }
  return null;
}
