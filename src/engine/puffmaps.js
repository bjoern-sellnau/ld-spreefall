// Pictures of a puff of smoke, made at load time.
//
// Smoke was a round white blur, and forty blurs are a bigger blur. What makes
// smoke look like smoke is that it is a body: lumps on lumps, bright where the
// sun falls on it, dark in the folds and dark on the far side. To light a body
// one has to know its shape from every side, which a flat picture does not.
//
// So each picture is taken of a real one. A block of little cubes is filled
// with a heap of balls, balls on their surface and balls on theirs, and for
// each cube it is worked out how much light gets to it from the right, the
// left, above, below, the front and the back. Then it is looked at from the
// front, and what is written down is not a colour but those six answers. When
// the puff is drawn, the light that is really there is taken apart along the
// same six axes and each share is multiplied by its answer. The method is six
// way lighting; the sources are in docs/PLAN.md under phase 158.
//
// Two pictures of four channels:
//   A  how much of the light from the right, from above and from the front
//      comes back, and in alpha how much the puff hides
//   B  the same for the left, below and behind, and in alpha how deep in a
//      fold this is, which is where a ball of fire is still hot when its
//      skin has already gone to soot
//
// And a third, which tiles: the small lumps, for what is nearer than a picture
// of a hundred and twenty eight points is good for.

export const PUFFS = {
  tile: 128,        // points to a picture
  across: 4,        // pictures to a row, and rows
  grid: 64,         // cubes to a side of the block each is taken of
  relief: 256,
  /** Which pictures are of what. */
  billow: [0, 8],   // first, and how many: dust, and what comes out of an explosion
  drift: [8, 4],    // smoke that has been in the air for a while
  tongue: [12, 4],  // flames
};
export const PUFF_TILES = PUFFS.across * PUFFS.across;

/** A row of numbers between nought and one that is the same every time. */
function dice(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Puts a ball into the block, with an edge so many cubes wide. */
function ball(rho, N, cx, cy, cz, r, soft) {
  const R = r + soft * 0.5;
  const x0 = Math.max(0, Math.floor(cx - R)), x1 = Math.min(N - 1, Math.ceil(cx + R));
  const y0 = Math.max(0, Math.floor(cy - R)), y1 = Math.min(N - 1, Math.ceil(cy + R));
  const z0 = Math.max(0, Math.floor(cz - R)), z1 = Math.min(N - 1, Math.ceil(cz + R));
  const k = 1 / soft;
  for (let z = z0; z <= z1; z++) {
    const dz = (z - cz) * (z - cz);
    for (let y = y0; y <= y1; y++) {
      const dy = dz + (y - cy) * (y - cy);
      if (dy > R * R) continue;
      let i = (z * N + y) * N + x0;
      for (let x = x0; x <= x1; x++, i++) {
        const d2 = dy + (x - cx) * (x - cx);
        if (d2 >= R * R) continue;
        const v = (R - Math.sqrt(d2)) * k;
        if (v > rho[i]) rho[i] = v > 1 ? 1 : v;
      }
    }
  }
}

/** A direction, evenly over the ball. */
function way(roll, out) {
  const u = roll() * 2 - 1, a = roll() * Math.PI * 2, h = Math.sqrt(1 - u * u);
  out[0] = h * Math.cos(a); out[1] = u; out[2] = h * Math.sin(a);
  return out;
}

/** Balls on balls on balls: what boils up out of an explosion or a collapse. */
function heapOf(rho, N, roll) {
  const mid = (N - 1) / 2, d = [0, 0, 0];
  const big = [];
  // A few that make the body, close together.
  for (let i = 0, n = 3 + Math.floor(roll() * 3); i < n; i++) {
    way(roll, d);
    const off = i === 0 ? 0 : N * (0.09 + roll() * 0.08), r = N * (0.22 + roll() * 0.07);
    big.push([mid + d[0] * off, mid + d[1] * off * 0.8, mid + d[2] * off, r]);
  }
  const most = N * 0.47;                      // nothing may reach the edge of the picture
  const put = (x, y, z, r, soft) => {
    const far = Math.hypot(x - mid, y - mid, z - mid) + r;
    if (far > most) { const k = Math.max(0, (most - r)) / Math.max(1e-6, far - r); x = mid + (x - mid) * k; y = mid + (y - mid) * k; z = mid + (z - mid) * k; }
    ball(rho, N, x, y, z, r, soft);
    return [x, y, z, r];
  };
  const middle = [];
  for (const b of big) {
    put(b[0], b[1], b[2], b[3], N * 0.05);
    for (let i = 0; i < 15; i++) {
      way(roll, d);
      const r = N * (0.072 + roll() * 0.062);
      middle.push(put(b[0] + d[0] * b[3], b[1] + d[1] * b[3], b[2] + d[2] * b[3], r, N * 0.034));
    }
  }
  for (const b of middle) {
    for (let i = 0; i < 6; i++) {
      way(roll, d);
      // Outwards, or it would be put where there is something already.
      const ox = b[0] - mid, oy = b[1] - mid, oz = b[2] - mid;
      if (d[0] * ox + d[1] * oy + d[2] * oz < 0) { d[0] = -d[0]; d[1] = -d[1]; d[2] = -d[2]; }
      put(b[0] + d[0] * b[3], b[1] + d[1] * b[3], b[2] + d[2] * b[3], N * (0.026 + roll() * 0.026), N * 0.022);
    }
  }
}

/** The same after a minute in the wind: pulled about, thin, with holes in it. */
function driftOf(rho, N, roll) {
  const mid = (N - 1) / 2, d = [0, 0, 0];
  // Along a few bent threads, thick in the middle of each and nothing at its ends.
  for (let f = 0; f < 7; f++) {
    way(roll, d);
    let x = d[0] * N * 0.16, y = d[1] * N * 0.13, z = d[2] * N * 0.16;
    way(roll, d);
    let ux = d[0], uy = d[1] * 0.7, uz = d[2];
    for (let i = 0; i < 9; i++) {
      const t = (i + 0.5) / 9, r = N * (0.055 + 0.10 * Math.sin(Math.PI * t)) * (0.8 + roll() * 0.4), soft = r * 1.5;
      const far = Math.hypot(x, y, z) + r + soft * 0.5, k = far > N * 0.47 ? N * 0.47 / far : 1;
      ball(rho, N, mid + x * k, mid + y * k, mid + z * k, r * k, soft * k);
      way(roll, d);
      ux += d[0] * 0.7; uy += d[1] * 0.5; uz += d[2] * 0.7;
      const l = Math.hypot(ux, uy, uz) || 1;
      ux /= l; uy /= l; uz /= l;
      x += ux * N * 0.062; y += uy * N * 0.062; z += uz * N * 0.062;
    }
  }
}

/** Tongues of flame out of one foot, each drawn out to a point, no two as high. */
function tongueOf(rho, N, roll) {
  const mid = (N - 1) / 2, n = 3 + Math.floor(roll() * 2);
  for (let f = 0; f < n; f++) {
    // Across the foot from one side to the other, the highest not in the middle.
    const from = ((f + 0.5) / n - 0.5) * 0.40 + (roll() - 0.5) * 0.05, deep = (roll() - 0.5) * 0.16;
    const high = f === (n >> 1) ? 0.86 : 0.36 + roll() * 0.36, thick = (0.052 + roll() * 0.034) * (0.7 + high * 0.6);
    const bend = roll() * 6.28, twist = 1.6 + roll() * 1.8, lean = -from * 0.45 + (roll() - 0.5) * 0.18;
    for (let i = 0; i < 30; i++) {
      const t = i / 29, up = t * high;
      const wide = thick * (Math.min(1, 0.55 + t * 3) * Math.pow(1 - t, 0.85)) + 0.006;
      const x = from + lean * t + Math.sin(bend + t * twist * 2.2) * 0.05 * t, z = deep + Math.cos(bend + t * twist * 2) * 0.05 * t;
      const s = Math.min(1, 0.44 / Math.max(0.44, Math.abs(x) + wide));
      ball(rho, N, mid + N * x * s, N * (0.125 + 0.83 * up), mid + N * z, N * wide, N * (0.02 + wide * 0.9));
    }
  }
}

/**
 * One picture, taken of a block from the front.
 *
 * What gets through a depth t of it is not only exp(-t). Light that is thrown
 * out of its way is not gone, it goes on in another direction, and in
 * something as white as plaster dust it does so many times over. The second
 * term is that light: it goes further in, and there is less of it.
 *
 * @param {Float32Array} rho how thick it is, N cubed, x fastest, then y up, then z towards the eye
 * @param {number} thick what the whole width of the block takes from the light
 * @returns {Float32Array} eight a point: right, above, front, hidden, left, below, behind, fold
 */
export function photograph(rho, N, thick) {
  const n3 = N * N * N, k = thick / N;
  const STEPS = 2048, reach = thick * 1.02 + 1e-6, table = new Float32Array(STEPS + 1);
  for (let i = 0; i <= STEPS; i++) {
    const t = i / STEPS * reach;
    table[i] = 0.72 * Math.exp(-1.15 * t) + 0.28 * Math.exp(-0.26 * t);
  }
  const at = STEPS / reach * k;
  const lit = [0, 1, 2, 3, 4, 5].map(() => new Float32Array(n3));
  const [right, left, above, below, front, behind] = lit;
  for (let z = 0; z < N; z++) {
    for (let y = 0; y < N; y++) {
      const row = (z * N + y) * N;
      let s = 0;
      for (let x = N - 1; x >= 0; x--) { const v = rho[row + x]; right[row + x] = table[((s + v * 0.5) * at) | 0]; s += v; }
      s = 0;
      for (let x = 0; x < N; x++) { const v = rho[row + x]; left[row + x] = table[((s + v * 0.5) * at) | 0]; s += v; }
    }
  }
  // The same upwards and forwards, a whole row or a whole sheet at a time, so
  // that what is read next lies next to what was read last.
  const N2 = N * N, sum = new Float32Array(N2);
  for (let z = 0; z < N; z++) {
    for (const [out, from, to, step] of [[above, N - 1, -1, -1], [below, 0, N, 1]]) {
      sum.fill(0, 0, N);
      for (let y = from; y !== to; y += step) {
        const row = z * N2 + y * N;
        for (let x = 0; x < N; x++) { const v = rho[row + x], s = sum[x]; out[row + x] = table[((s + v * 0.5) * at) | 0]; sum[x] = s + v; }
      }
    }
  }
  for (const [out, from, to, step] of [[front, N - 1, -1, -1], [behind, 0, N, 1]]) {
    sum.fill(0);
    for (let z = from; z !== to; z += step) {
      const sheet = z * N2;
      for (let j = 0; j < N2; j++) { const v = rho[sheet + j], s = sum[j]; out[sheet + j] = table[((s + v * 0.5) * at) | 0]; sum[j] = s + v; }
    }
  }

  const out = new Float32Array(N2 * 8);
  const hide = 1 - Math.exp(-k);
  for (let p = 0; p < N2; p++) {
    let through = 1, r = 0, l = 0, a = 0, b = 0, f = 0, h = 0, fold = 0;
    for (let z = N - 1; z >= 0; z--) {
      const i = z * N2 + p, v = rho[i];
      if (v <= 0) continue;
      const w = through * v * hide;
      r += w * right[i]; l += w * left[i]; a += w * above[i]; b += w * below[i]; f += w * front[i]; h += w * behind[i];
      fold += w * (1 - 0.25 * (right[i] + left[i] + above[i] + below[i]));
      through *= 1 - v * hide;
      if (through < 0.004) break;
    }
    const all = 1 - through, o = p * 8, e = all > 1e-4 ? 1 / all : 0;
    out[o] = r * e; out[o + 1] = a * e; out[o + 2] = f * e; out[o + 3] = all;
    out[o + 4] = l * e; out[o + 5] = b * e; out[o + 6] = h * e; out[o + 7] = fold * e;
  }
  // Where there is nothing there is no answer either, and a nought next to an
  // edge would draw a dark line round it. So the answers are spread outwards.
  for (let round = 0; round < 6; round++) {
    const was = out.slice();
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const o = (y * N + x) * 8;
      if (was[o] + was[o + 1] + was[o + 2] > 0) continue;
      let n = 0;
      for (let c = 0; c < 8; c++) if (c !== 3) out[o + c] = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy;
        if (X < 0 || Y < 0 || X >= N || Y >= N) continue;
        const q = (Y * N + X) * 8;
        if (!(was[q] + was[q + 1] + was[q + 2] > 0)) continue;
        n++;
        for (let c = 0; c < 8; c++) if (c !== 3) out[o + c] += was[q + c];
      }
      if (n) for (let c = 0; c < 8; c++) if (c !== 3) out[o + c] /= n;
    }
  }
  return out;
}

/** The block for a picture, and how thick to make it. */
export function blockOf(tile, N = PUFFS.grid) {
  const rho = new Float32Array(N * N * N), roll = dice(9176 + tile * 7919);
  if (tile >= PUFFS.tongue[0]) { tongueOf(rho, N, roll); return { rho, thick: 5 }; }
  if (tile >= PUFFS.drift[0]) { driftOf(rho, N, roll); return { rho, thick: 5.5 }; }
  heapOf(rho, N, roll);
  return { rho, thick: 11 };
}

/** Four points of a row to a point between the middle two, without a kink. */
function between(a, b, c, d, t) {
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}

/** In how many goes the small lumps are made. */
const STRIPS = 16;

/**
 * The pictures, a little at a time, so that whoever is having them made can
 * do something else in between: it is a hundredth of a second or two a go.
 */
export class PuffMaps {
  constructor() {
    const side = PUFFS.tile * PUFFS.across;
    this.size = side;
    this.a = new Uint8Array(side * side * 4);
    this.b = new Uint8Array(side * side * 4);
    this.lumps = null;          // the small ones, once they are there
    this._field = null;
    this.done = 0;
    this.millis = 0;
  }

  get ready() { return this.done >= PUFF_TILES + STRIPS; }

  /** Does the next bit, a few thousandths of a second. @returns {boolean} whether that was the last */
  step() {
    if (this.ready) return true;
    const clock = typeof performance !== 'undefined' ? performance : Date, began = clock.now();
    if (this.done < PUFF_TILES) this._picture(this.done);
    else {
      const k = this.done - PUFF_TILES, S = PUFFS.relief;
      if (!k) this._field = [0, 1, 2, 3].map(() => new Float32Array(S * S));
      reliefRows(this._field, S, Math.floor(k * S / STRIPS), Math.floor((k + 1) * S / STRIPS));
      if (k === STRIPS - 1) { this.lumps = reliefBytes(this._field); this._field = null; }
    }
    this.done++;
    this.millis += clock.now() - began;
    return this.ready;
  }

  _picture(tile) {
    const N = PUFFS.grid, T = PUFFS.tile;
    const { rho, thick } = blockOf(tile, N);
    const pic = photograph(rho, N, thick);
    const ox = (tile % PUFFS.across) * T, oy = Math.floor(tile / PUFFS.across) * T;
    // Twice the size, first along the rows and then down them.
    const wide = new Float32Array(T * N * 8), clampN = (v) => (v < 0 ? 0 : v > N - 1 ? N - 1 : v);
    for (let y = 0; y < N; y++) for (let x = 0; x < T; x++) {
      const u = (x + 0.5) / T * N - 0.5, i = Math.floor(u), t = u - i;
      const p0 = (y * N + clampN(i - 1)) * 8, p1 = (y * N + clampN(i)) * 8, p2 = (y * N + clampN(i + 1)) * 8, p3 = (y * N + clampN(i + 2)) * 8, o = (y * T + x) * 8;
      for (let c = 0; c < 8; c++) wide[o + c] = between(pic[p0 + c], pic[p1 + c], pic[p2 + c], pic[p3 + c], t);
    }
    const byte = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
    for (let y = 0; y < T; y++) {
      const u = (y + 0.5) / T * N - 0.5, i = Math.floor(u), t = u - i;
      const r0 = clampN(i - 1) * T, r1 = clampN(i) * T, r2 = clampN(i + 1) * T, r3 = clampN(i + 2) * T;
      for (let x = 0; x < T; x++) {
        const to = ((oy + y) * this.size + ox + x) * 4;
        for (let c = 0; c < 4; c++) {
          this.a[to + c] = byte(between(wide[(r0 + x) * 8 + c], wide[(r1 + x) * 8 + c], wide[(r2 + x) * 8 + c], wide[(r3 + x) * 8 + c], t));
          this.b[to + c] = byte(between(wide[(r0 + x) * 8 + c + 4], wide[(r1 + x) * 8 + c + 4], wide[(r2 + x) * 8 + c + 4], wide[(r3 + x) * 8 + c + 4], t));
        }
      }
    }
  }

  /** All of them at once. */
  all() { while (!this.step()); return this; }
}

// --- the small lumps --------------------------------------------------------

function cell(x, y, seed) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Domes side by side over a square that repeats: one on top, nought between them. */
function domes(u, v, n, seed) {
  const x = u * n, y = v * n, ix = Math.floor(x), iy = Math.floor(y);
  let best = 9;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const cx = ix + dx, cy = iy + dy, wx = ((cx % n) + n) % n, wy = ((cy % n) + n) % n;
    const ex = cx + cell(wx, wy, seed) - x, ey = cy + cell(wx, wy, seed + 71) - y;
    const d = ex * ex + ey * ey;
    if (d < best) best = d;
  }
  return Math.max(0, 1 - best * 0.92);
}

/** A field that rolls without a corner in it, over a square that repeats, about nought. */
function swell(u, v, n, seed) {
  const x = u * n, y = v * n, ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const at = (cx, cy) => {
    const a = cell(((cx % n) + n) % n, ((cy % n) + n) % n, seed) * 6.2831853;
    return Math.cos(a) * (x - cx) + Math.sin(a) * (y - cy);
  };
  const sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10), sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const p = at(ix, iy), q = at(ix + 1, iy), r = at(ix, iy + 1), s = at(ix + 1, iy + 1);
  return (p + (q - p) * sx) + ((r + (s - r) * sx) - (p + (q - p) * sx)) * sy;
}

/**
 * The small lumps, tiling. Red and green say which way the air in it turns,
 * and push everything else about; blue is how far the lumps stand out; alpha
 * is where it is thin, which is where an old puff gets holes first.
 */
export function buildRelief(size = PUFFS.relief) {
  const field = [0, 1, 2, 3].map(() => new Float32Array(size * size));
  reliefRows(field, size, 0, size);
  return reliefBytes(field);
}

function reliefRows(field, size, from, to) {
  for (let y = from; y < to; y++) for (let x = 0; x < size; x++) {
    const u = (x + 0.5) / size, v = (y + 0.5) / size, i = y * size + x;
    const px = swell(u, v, 4, 3) + swell(u, v, 9, 5) * 0.45 + swell(u, v, 19, 7) * 0.2;
    const py = swell(u, v, 4, 11) + swell(u, v, 9, 13) * 0.45 + swell(u, v, 19, 17) * 0.2;
    field[0][i] = px; field[1][i] = py;
    // The lumps are pushed about by the same air, or they lie side by side
    // like stones; and there are more small ones in some places than in others.
    const U = u + px * 0.055, V = v + py * 0.055, some = 0.5 + swell(u, v, 5, 23) * 1.1;
    const a = domes(U, V, 5, 29), b = domes(U + py * 0.02, V - px * 0.02, 11, 31), c = domes(U - py * 0.012, V + px * 0.012, 24, 37);
    field[2][i] = a * 0.62 + b * 0.36 * some + c * 0.15 * some * some;
    field[3][i] = 0.55 * (swell(U, V, 6, 41) + 0.5 * swell(U, V, 13, 43) + 0.28 * swell(U, V, 27, 47)) + 0.30 * b + 0.12 * c;
  }
}

function reliefBytes(field) {
  const n = field[0].length, out = new Uint8Array(n * 4);
  field.forEach((f, c) => {
    let lo = Infinity, hi = -Infinity;
    for (const v of f) { if (v < lo) lo = v; if (v > hi) hi = v; }
    // The way the air turns stays about the middle; the others fill the byte.
    if (c < 2) { const m = Math.max(-lo, hi); lo = -m; hi = m; }
    const k = 255 / (hi - lo);
    for (let i = 0; i < n; i++) out[i * 4 + c] = Math.round((f[i] - lo) * k);
  });
  return out;
}

// --- the colour of heat -----------------------------------------------------

/**
 * What something that glows at this temperature looks like, in the linear
 * light of the screen, with a red of one.
 *
 * Planck's law, weighed with what the eye makes of each wavelength. The three
 * curves are the fits by Wyman, Sloan and Shirley, whose sums of a few bells
 * stand in for the measured tables.
 */
export function glowOf(kelvin) {
  const bell = (l, mid, below, above) => { const t = (l - mid) * (l < mid ? below : above); return Math.exp(-0.5 * t * t); };
  let X = 0, Y = 0, Z = 0;
  for (let l = 380; l <= 780; l += 5) {
    const m = l * 1e-9, p = 1 / (m ** 5 * (Math.exp(1.438777e-2 / (m * kelvin)) - 1));
    X += p * (1.056 * bell(l, 599.8, 0.0264, 0.0323) + 0.362 * bell(l, 442.0, 0.0624, 0.0374) - 0.065 * bell(l, 501.1, 0.0490, 0.0382));
    Y += p * (0.821 * bell(l, 568.8, 0.0213, 0.0247) + 0.286 * bell(l, 530.9, 0.0613, 0.0322));
    Z += p * (1.217 * bell(l, 437.0, 0.0845, 0.0278) + 0.681 * bell(l, 459.0, 0.0385, 0.0725));
  }
  const r = 3.2404542 * X - 1.5371385 * Y - 0.4985314 * Z;
  const g = -0.9692660 * X + 1.8760108 * Y + 0.0415560 * Z;
  const b = 0.0556434 * X - 0.2040259 * Y + 1.0572252 * Z;
  return { r: 1, g: Math.max(0, g / r), b: Math.max(0, b / r), power: Y };
}
