// The air over Berlin: what it takes out of the sunlight and what it sends
// down from the rest of the sky.
//
// The first renderer mixes its sky out of a handful of colours picked by
// hand. The second one works it out. Air scatters blue light five and a half
// times as well as red, haze scatters all of it, mostly on the way it was
// going, and ozone takes out some of the middle. Everything a clear sky does
// follows from that: the deep blue overhead and the pale rim, the white round
// the sun, a sun that goes orange as it sets, the blue hour after it.
//
// The method is Hillaire's of 2020. How much light is left after a way
// through the air goes into one table, the light that has been scattered more
// than once into a second, on the shortcut that each further time is the same
// share of the time before. With those, the sky in one direction is a single
// walk. Nothing here touches the page or the card, so the checks can read it.
// The constants and where they are from are in docs/PLAN.md, phase 155.
//
// Lengths are kilometres. Light is in the game's own units, in which a white
// wall facing the sun at noon in June is about 2.6.

/** What the air is made of. */
export const AIR = {
  ground: 6360,
  top: 6420,
  rayleigh: [0.005802, 0.013558, 0.0331],     // scattered per kilometre at the ground
  rayleighHeight: 8,                          // and how fast it thins out
  ozone: [0.000650, 0.001881, 0.000085],      // taken out per kilometre where there is most
  ozoneAt: 25,
  ozoneWide: 15,
  hazeHeight: 1.2,
  // How much of the light from straight above the haze over a city takes on a
  // clear day. The clean air of the tables would let a view of 200 kilometres
  // through; the mean over the whole world is 0.12.
  haze: 0.11,
  hazeKept: 0.9,                              // the rest of it is soot, and stays black
  hazeAhead: 0.76,                            // how much of it goes on the way it was going
  street: 0.18,                               // what the city below gives back
};

// The light outside the air, per channel, in the units above.
const ABOVE = [3.56, 3.52, 3.62];

const TAU = Math.PI * 2;
const RAY_PHASE = 3 / (16 * Math.PI);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** The share of the haze's light that goes off at this angle, by its cosine. */
export function hazePhase(c, g = AIR.hazeAhead) {
  // Cornette and Shanks: like Henyey and Greenstein's, and right for small g too.
  const g2 = g * g;
  return (3 / (8 * Math.PI)) * ((1 - g2) * (1 + c * c)) / ((2 + g2) * Math.max(1e-6, 1 + g2 - 2 * g * c) ** 1.5);
}

/** And the share of what the air itself scatters. */
export function airPhase(c) { return RAY_PHASE * (1 + c * c); }

// What is in the air at a height: how much is scattered by the air and by the
// haze, and how much is lost altogether. One array, written over every time.
const med = new Float64Array(7);
function medium(h) {
  const r = Math.exp(-h / AIR.rayleighHeight);
  const m = Math.exp(-h / AIR.hazeHeight) * AIR.haze / AIR.hazeHeight;
  const o = Math.max(0, 1 - Math.abs(h - AIR.ozoneAt) / AIR.ozoneWide);
  const kept = m * AIR.hazeKept;
  for (let i = 0; i < 3; i++) {
    const s = r * AIR.rayleigh[i];
    med[i] = s;
    med[4 + i] = s + m + o * AIR.ozone[i];
  }
  med[3] = kept;
  return med;
}

/** Whether a ray from this far out, this steep, runs into the ground. */
function hitsGround(r, mu) {
  return mu < 0 && r * r * (mu * mu - 1) + AIR.ground * AIR.ground >= 0;
}

function toTop(r, mu) {
  return Math.max(0, -r * mu + Math.sqrt(Math.max(0, r * r * (mu * mu - 1) + AIR.top * AIR.top)));
}

function toGround(r, mu) {
  return Math.max(0, -r * mu - Math.sqrt(Math.max(0, r * r * (mu * mu - 1) + AIR.ground * AIR.ground)));
}

// --- what is left of the light ---------------------------------------------
//
// By height and by how high the light stands. Near the horizon everything
// changes within a degree, so the table's rows are spread by the length of
// the way, as Bruneton does it, rather than by the angle.

const TW = 128, TH = 32;
const RHO_TOP = Math.sqrt(AIR.top * AIR.top - AIR.ground * AIR.ground);
let left = null;

function buildLeft() {
  left = new Float32Array(TW * TH * 3);
  for (let j = 0; j < TH; j++) {
    const rho = RHO_TOP * (j / (TH - 1));
    const r = Math.sqrt(rho * rho + AIR.ground * AIR.ground);
    const dMin = AIR.top - r, dMax = rho + RHO_TOP;
    for (let i = 0; i < TW; i++) {
      const d = dMin + (i / (TW - 1)) * (dMax - dMin);
      const mu = d <= 0 ? 1 : clamp((RHO_TOP * RHO_TOP - rho * rho - d * d) / (2 * r * d), -1, 1);
      const n = 48;
      let a = 0, b = 0, c = 0, was = 0;
      for (let k = 1; k <= n; k++) {
        const t = d * (k / n) ** 2;
        const at = (t + was) * 0.5, dt = t - was;
        was = t;
        const h = Math.sqrt(at * at + 2 * r * mu * at + r * r) - AIR.ground;
        const m = medium(Math.max(0, h));
        a += m[4] * dt; b += m[5] * dt; c += m[6] * dt;
      }
      const o = (j * TW + i) * 3;
      left[o] = Math.exp(-a); left[o + 1] = Math.exp(-b); left[o + 2] = Math.exp(-c);
    }
  }
}

/** The share of a light above the air that gets down to height h, by the sine of how high it stands. */
export function transmittance(h, mu, out = [0, 0, 0]) {
  if (!left) buildLeft();
  const r = AIR.ground + clamp(h, 0, AIR.top - AIR.ground);
  // The sun has a width: it goes down over a quarter of a degree either way.
  const rim = -Math.sqrt(Math.max(0, 1 - (AIR.ground / r) ** 2));
  const up = clamp((mu - rim + 0.0047) / 0.0094, 0, 1);
  if (up <= 0) { out[0] = out[1] = out[2] = 0; return out; }
  const m = Math.max(mu, rim);
  const rho = Math.sqrt(Math.max(0, r * r - AIR.ground * AIR.ground));
  const d = toTop(r, m), dMin = AIR.top - r, dMax = rho + RHO_TOP;
  const x = clamp((d - dMin) / Math.max(1e-6, dMax - dMin), 0, 1) * (TW - 1), y = (rho / RHO_TOP) * (TH - 1);
  const i = Math.min(TW - 2, Math.floor(x)), j = Math.min(TH - 2, Math.floor(y));
  const fx = x - i, fy = y - j, o = (j * TW + i) * 3, p = o + TW * 3;
  for (let k = 0; k < 3; k++) {
    const a = left[o + k] * (1 - fx) + left[o + 3 + k] * fx;
    const b = left[p + k] * (1 - fx) + left[p + 3 + k] * fx;
    out[k] = (a * (1 - fy) + b * fy) * up;
  }
  return out;
}

// --- light that has been scattered more than once --------------------------

const MW = 24, MH = 12;
let again = null;

function buildAgain() {
  again = new Float32Array(MW * MH * 3);
  const T = [0, 0, 0];
  const rings = 8, spokes = 6, n = 16;
  for (let j = 0; j < MH; j++) {
    const h = (AIR.top - AIR.ground) * (j / (MH - 1)) ** 2;
    const r = AIR.ground + h + 0.01;
    for (let i = 0; i < MW; i++) {
      const mus = -1 + 2 * (i / (MW - 1));
      const light = [0, 0, 0], share = [0, 0, 0];
      for (let a = 0; a < rings; a++) {
        const mu = 1 - 2 * (a + 0.5) / rings, si = Math.sqrt(1 - mu * mu), ss = Math.sqrt(Math.max(0, 1 - mus * mus));
        for (let b = 0; b < spokes; b++) {
          const nu = mu * mus + si * ss * Math.cos(TAU * (b + 0.5) / spokes);
          const ground = hitsGround(r, mu), far = ground ? toGround(r, mu) : toTop(r, mu);
          let t0 = 1, t1 = 1, t2 = 1, was = 0;
          for (let k = 1; k <= n; k++) {
            const t = far * (k / n) ** 2, at = (t + was) * 0.5, dt = t - was;
            was = t;
            const rr = Math.sqrt(at * at + 2 * r * mu * at + r * r);
            const m = medium(Math.max(0, rr - AIR.ground));
            transmittance(rr - AIR.ground, (r * mus + at * nu) / rr, T);
            const thru = [t0, t1, t2];
            for (let c = 0; c < 3; c++) {
              const s = m[c] + m[3], e = m[4 + c];
              const part = thru[c] * (1 - Math.exp(-e * dt)) * s / e;
              light[c] += part * T[c];
              share[c] += part;
            }
            t0 *= Math.exp(-m[4] * dt); t1 *= Math.exp(-m[5] * dt); t2 *= Math.exp(-m[6] * dt);
          }
          if (ground) {
            const rr = Math.sqrt(far * far + 2 * r * mu * far + r * r), mg = (r * mus + far * nu) / rr;
            if (mg > 0) {
              transmittance(0, mg, T);
              // A matt ground sends out its share over pi; the light above
              // came with one over four pi, the same for every direction.
              const k = AIR.street * mg * 4;
              light[0] += t0 * T[0] * k; light[1] += t1 * T[1] * k; light[2] += t2 * T[2] * k;
            }
          }
        }
      }
      // The mean over the directions, and then all the times after that at
      // once: one and f and f squared and so on is one over one less f.
      const o = (j * MW + i) * 3, count = rings * spokes;
      for (let c = 0; c < 3; c++) again[o + c] = (light[c] / count) / (4 * Math.PI) / (1 - share[c] / count);
    }
  }
}

function scatteredAgain(h, mus, out) {
  const x = clamp((mus + 1) * 0.5, 0, 1) * (MW - 1), y = Math.sqrt(clamp(h / (AIR.top - AIR.ground), 0, 1)) * (MH - 1);
  const i = Math.min(MW - 2, Math.floor(x)), j = Math.min(MH - 2, Math.floor(y));
  const fx = x - i, fy = y - j, o = (j * MW + i) * 3, p = o + MW * 3;
  for (let k = 0; k < 3; k++) {
    const a = again[o + k] * (1 - fx) + again[o + 3 + k] * fx;
    const b = again[p + k] * (1 - fx) + again[p + 3 + k] * fx;
    out[k] = a * (1 - fy) + b * fy;
  }
  return out;
}

/** The colour of the light that comes straight from the sun, by how high it stands. */
export function sunlight(altitude, out = [0, 0, 0]) {
  transmittance(0.05, Math.sin(altitude), out);
  for (let i = 0; i < 3; i++) out[i] *= ABOVE[i];
  return out;
}

// --- the sky ----------------------------------------------------------------

/**
 * The sky for one height of the sun, as a table: across, the way round from
 * the sun to the point opposite it; up, from the horizon to straight above,
 * in steps that are finest at the horizon.
 *
 * In two halves side by side. On the left what the air sends down, on the
 * right what the haze does, before it is known how close to the sun one is
 * looking: that part has so sharp a peak round the sun that no table this size
 * could hold it, and it costs nothing to work out for every pixel.
 */
export class SkyTable {
  constructor(across = 32, up = 48) {
    this.across = across;
    this.up = up;
    this.altitude = NaN;
    /** What a clear sky does and nothing else: rgb times both halves. */
    this.clear = new Float32Array(across * 2 * up * 4);
    this._next = new Float32Array(this.clear.length);
    this._row = up;
    this._for = NaN;
  }

  /** One row of it, for a sun that stands this high. */
  _fill(into, row, altitude) {
    if (!again) { if (!left) buildLeft(); buildAgain(); }
    const { across, up } = this;
    const e = (row / (up - 1)) ** 2 * Math.PI / 2;
    const mu = Math.sin(e), si = Math.cos(e);
    const mus = Math.sin(altitude), ss = Math.cos(altitude);
    const r = AIR.ground + 0.05, far = toTop(r, mu), n = 30;
    const T = [0, 0, 0], M = [0, 0, 0];
    for (let i = 0; i < across; i++) {
      const nu = clamp(mu * mus + si * ss * Math.cos(Math.PI * i / (across - 1)), -1, 1);
      const pr = airPhase(nu);
      let t0 = 1, t1 = 1, t2 = 1, was = 0;
      let a0 = 0, a1 = 0, a2 = 0, b0 = 0, b1 = 0, b2 = 0;
      for (let k = 1; k <= n; k++) {
        const t = far * (k / n) ** 2, at = (t + was) * 0.5, dt = t - was;
        was = t;
        const rr = Math.sqrt(at * at + 2 * r * mu * at + r * r), h = Math.max(0, rr - AIR.ground);
        const m = medium(h);
        const ms = (r * mus + at * nu) / rr;
        transmittance(h, ms, T);
        scatteredAgain(h, ms, M);
        const e0 = Math.exp(-m[4] * dt), e1 = Math.exp(-m[5] * dt), e2 = Math.exp(-m[6] * dt);
        const w0 = t0 * (1 - e0) / m[4], w1 = t1 * (1 - e1) / m[5], w2 = t2 * (1 - e2) / m[6];
        a0 += w0 * (m[0] * pr * T[0] + (m[0] + m[3]) * M[0]);
        a1 += w1 * (m[1] * pr * T[1] + (m[1] + m[3]) * M[1]);
        a2 += w2 * (m[2] * pr * T[2] + (m[2] + m[3]) * M[2]);
        b0 += w0 * m[3] * T[0]; b1 += w1 * m[3] * T[1]; b2 += w2 * m[3] * T[2];
        t0 *= e0; t1 *= e1; t2 *= e2;
      }
      const o = (row * across * 2 + i) * 4, p = o + across * 4;
      const c = Math.PI;      // the units: a light of one on a wall is one over pi of a sky of one
      into[o] = a0 * ABOVE[0] * c; into[o + 1] = a1 * ABOVE[1] * c; into[o + 2] = a2 * ABOVE[2] * c; into[o + 3] = 1;
      into[p] = b0 * ABOVE[0] * c; into[p + 1] = b1 * ABOVE[1] * c; into[p + 2] = b2 * ABOVE[2] * c; into[p + 3] = 1;
    }
  }

  /**
   * Brings the table to where the sun is: at once if it jumped, a few rows a
   * frame if it is moving. Returns whether anything changed.
   */
  follow(altitude, rows = 6) {
    const off = Math.abs(altitude - this.altitude);
    if (!(off < 0.05)) {
      for (let j = 0; j < this.up; j++) this._fill(this.clear, j, altitude);
      this.altitude = altitude;
      this._row = this.up;
      return true;
    }
    if (this._row >= this.up) {
      if (off < 0.0012) return false;
      this._row = 0;
      this._for = altitude;
    }
    for (let k = 0; k < rows && this._row < this.up; k++) this._fill(this._next, this._row++, this._for);
    if (this._row < this.up) return false;
    const t = this.clear; this.clear = this._next; this._next = t;
    this.altitude = this._for;
    return true;
  }

  /**
   * What is seen in one direction, from a table like clear.
   * @param {number} y the sine of how high one looks
   * @param {number} round the angle round from the sun, radians
   * @param {number} c the cosine of the angle to the sun
   */
  look(table, y, round, c, out = [0, 0, 0]) {
    const { across, up } = this;
    const v = Math.sqrt(Math.asin(clamp(y, 0, 1)) / (Math.PI / 2)) * (up - 1);
    let a = Math.abs(round) % TAU;
    if (a > Math.PI) a = TAU - a;
    const u = (a / Math.PI) * (across - 1);
    const i = Math.min(across - 2, Math.floor(u)), j = Math.min(up - 2, Math.floor(v));
    const fx = u - i, fy = v - j;
    const p = hazePhase(c);
    const o = (j * across * 2 + i) * 4, q = o + across * 2 * 4, w = across * 4;
    for (let k = 0; k < 3; k++) {
      const at = (s) => (table[s + k] * (1 - fx) + table[s + 4 + k] * fx);
      out[k] = (at(o) + at(o + w) * p) * (1 - fy) + (at(q) + at(q + w) * p) * fy;
    }
    return out;
  }
}

/**
 * What a sky gives a surface, by the way the surface faces: nine numbers a
 * channel are enough, since a matt wall sees half of everything at once
 * (Ramamoorthi and Hanrahan 2001). In the game's units, so that a white
 * surface under an even sky of one is one.
 *
 * @param {(x:number,y:number,z:number,out:number[])=>number[]} sky what is
 *        seen in a direction above the horizon
 * @returns {Float32Array} nine times rgb, already weighted
 */
export function skyHarmonics(sky, out = new Float32Array(27)) {
  out.fill(0);
  const c = [0, 0, 0];
  const rings = 7, spokes = 12;
  const each = TAU / (rings * spokes);       // the same bit of sky for every one
  for (let j = 0; j < rings; j++) {
    const y = (j + 0.5) / rings, s = Math.sqrt(1 - y * y);
    for (let i = 0; i < spokes; i++) {
      const a = TAU * (i + 0.5 * (j & 1)) / spokes;
      const x = Math.cos(a) * s, z = Math.sin(a) * s;
      sky(x, y, z, c);
      const b = basis(x, y, z);
      for (let k = 0; k < 9; k++) for (let q = 0; q < 3; q++) out[k * 3 + q] += c[q] * b[k] * each * COSINE[k];
    }
  }
  return out;
}

// How much of each is left once a cosine has been laid over it, over pi.
const COSINE = [1, 2 / 3, 2 / 3, 2 / 3, 1 / 4, 1 / 4, 1 / 4, 1 / 4, 1 / 4];
const B = new Float64Array(9);
function basis(x, y, z) {
  B[0] = 0.282095;
  B[1] = 0.488603 * y; B[2] = 0.488603 * z; B[3] = 0.488603 * x;
  B[4] = 1.092548 * x * y; B[5] = 1.092548 * y * z; B[6] = 0.315392 * (3 * z * z - 1);
  B[7] = 1.092548 * x * z; B[8] = 0.546274 * (x * x - y * y);
  return B;
}

/** What comes out of those nine for a surface facing this way. */
export function harmonicsAt(h, x, y, z, out = [0, 0, 0]) {
  const b = basis(x, y, z);
  out[0] = out[1] = out[2] = 0;
  for (let k = 0; k < 9; k++) for (let q = 0; q < 3; q++) out[q] += h[k * 3 + q] * b[k];
  return out;
}
