// Smoke, dust, steam and fire: what is in the air, and where it goes.
//
// Until now a cloud was a few dozen sparks that flew apart, slowed down by the
// same share every second and faded away, all of them in step. Real smoke does
// neither. A puff that is thrown into still air takes some of that air with it
// all the way. So it grows wider the further it goes; what it had of speed it
// has to share with the air it has taken in, so it slows down, fast at first
// and then hardly at all; and what there is of dust in it is spread over more
// and more room, so it gets thinner by itself and nothing has to be faded.
//
// All of it follows from one number, how much wider a puff gets for each metre
// it goes, and that number has been measured. It also does what nobody has to
// program any more: a small cloud stops where it is and a large one rolls down
// the street, smoke is bent over by the wind as it mixes with it, and what is
// hot rises and slows down as it cools.
//
// This file knows nothing of pictures. src/render/smoke.js draws the list, and
// the rules and their sources are in docs/PLAN.md, phase 158.

import { PUFFS } from '../engine/puffmaps.js';

export const AIR = {
  // How much wider a puff is after a metre. Fifteen parts in a hundred of the
  // way is what is measured for a blob of warm air that starts from rest.
  mix: 0.15,
  // And how much it grows just by hanging in air that is never quite still,
  // metres a second for a puff of ten metres.
  calm: 0.10,
  // How many there are at the very most, whatever the tier.
  pool: 1600,
};

/**
 * What there is of it.
 *
 * tiles: the pictures to pick from. colour: what comes back of the light that
 * falls on it. thick: how much it hides, one being as much as its picture.
 * lift: what carries it up, metres a second each second, before it has mixed.
 * low: it lies on the street and goes round houses.
 */
export const SORTS = {
  dust: { tiles: PUFFS.billow, colour: [0.60, 0.555, 0.485], thick: 1.0, lift: -0.10, low: true },
  earth: { tiles: PUFFS.billow, colour: [0.36, 0.30, 0.235], thick: 1.1, lift: -0.25, low: true },
  smoke: { tiles: PUFFS.drift, colour: [0.34, 0.33, 0.32], thick: 0.6, lift: 0.9, low: false },
  soot: { tiles: PUFFS.billow, colour: [0.054, 0.046, 0.039], thick: 1.1, lift: 2.2, low: false },
  steam: { tiles: PUFFS.drift, colour: [0.90, 0.91, 0.92], thick: 0.5, lift: 1.6, low: false },
  gas: { tiles: PUFFS.drift, colour: [0.25, 0.29, 0.12], thick: 0.45, lift: 0.03, low: true },
  fire: { tiles: PUFFS.billow, colour: [0.080, 0.066, 0.054], thick: 1.3, lift: 6.0, low: false },
  tongue: { tiles: PUFFS.tongue, colour: [0.06, 0.055, 0.05], thick: 0.55, lift: 5.0, low: false },
};

/** The liquid out of a flamethrower: how fast it comes, and how fast it falls. */
const JET = { speed: 27, fall: 5 };

class Puff {
  constructor() {
    this.alive = false; this.kind = 'dust'; this.wait = 0;
    this.x = 0; this.y = 0; this.z = 0;
    this.vx = 0; this.vy = 0; this.vz = 0;
    this.size = 1; this.lift = 0; this.thick = 1;
    this.r = 1; this.g = 1; this.b = 1;           // what it throws back
    this.heat = 0; this.cool = 1;                 // how hot it is, and how fast that goes
    this.tinted = false;                          // whether that has a colour which is not a fire's
    this.gr = 0; this.gg = 0; this.gb = 0;        // and which
    this.turn = 0; this.spin = 0; this.tall = 1; this.tile = 0; this.seed = 0;
    this.life = 0; this.maxLife = 1;
    this.low = false; this.floor = 0; this.looked = 0;
    this.sun = 1; this.sky = 1; this.fresh = true;
    this.carry = 0; this.open = 0;                // for how long a jet has it with it, and how fast it opens by itself
    this.ring = null; this.whirl = null; this.phi = 0; this.theta = 0; this.rho = 0; this.along = 0; this.share = 1;
  }

  /** How far through its life it is. */
  get age() { return 1 - this.life / this.maxLife; }
}

/** A fireball that has turned into a ring rolling upwards: the head of a mushroom. */
class Ring {
  constructor(x, y, z, wide, lift, floor) {
    this.x = x; this.y = y; this.z = z;
    this.wide = wide * 0.62;         // from the middle to the middle of the roll
    this.deep = wide * 0.52;         // how thick the roll is
    this.up = 0; this.lift = lift; this.floor = floor;
    this.age = 0;
    this.open = 0.2;                 // the first moment, in which it is only being blown up
  }

  step(dt, wind, mix) {
    this.age += dt;
    this.open = 1 - 0.8 * Math.exp(-this.age * 5.5);
    this.up += this.lift * dt;
    const was = this.wide + this.deep, now = was + mix * Math.abs(this.up) * dt;
    const k = now / was, keep = 1 / (k * k * k);
    this.wide *= k; this.deep *= k;
    this.up *= keep; this.lift *= keep;
    this.y += this.up * dt;
    const drift = Math.min(1, this.age * 0.12);
    this.x += wind.x * drift * dt; this.z += wind.z * drift * dt;
  }
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export class Puffs {
  /**
   * @param {object} [o]
   * @param {(x:number, z:number) => number} [o.ground] how high the street is
   * @param {(x:number, y:number, z:number) => boolean} [o.house] whether there is house there
   * @param {() => number} [o.random]
   */
  constructor({ ground = () => 0, house = null, random = Math.random } = {}) {
    this.ground = ground;
    this.house = house;
    this.random = random;
    this.list = [];
    for (let i = 0; i < AIR.pool; i++) this.list.push(new Puff());
    /** How many there may be at once: the renderer's tier says. */
    this.most = 700;
    this.count = 0;
    /** The wind over the street, metres a second. */
    this.wind = { x: 0, z: 0 };
    /** Where it is looked at from, which decides what is worth its place. */
    this.eye = { x: 0, y: 0, z: 0 };
    /** To the sun, for how much of it gets through the cloud. */
    this.sun = [0.4, 0.8, 0.4];
    this.rings = [];
    this.trails = [];
    this.springs = [];
    this._from = 0;
    this._turn = 0;
    this._poured = 0;
    this._at = new Float32Array(AIR.pool * 6);
  }

  clear() {
    for (const p of this.list) { p.alive = false; p.ring = null; }
    this.rings.length = 0; this.trails.length = 0; this.springs.length = 0;
    this.count = 0;
  }

  /** How much of what is asked for there is room for, from one down to a fifth. */
  get room() { return clamp(1.55 - this.count / Math.max(1, this.most) * 1.35, 0.2, 1); }

  /** How many to make of so many, given the room there is, and never none. */
  some(n) { return Math.max(1, Math.round(n * this.room)); }

  _get() {
    // Only as much of the pool as the tier has: then all of it is in use when
    // it is full, and a look at a handful is a look at a handful of puffs.
    const L = this.list, n = Math.min(L.length, Math.max(1, this.most));
    if (this.count < n) {
      for (let i = 0; i < n; i++) {
        const p = L[(this._from + i) % n];
        if (!p.alive) { this._from = (this._from + i + 1) % n; this.count++; return p; }
      }
    }
    // Full. Of a handful taken at random the one that is missed least goes:
    // small in the picture, thin, and nearly over. A mushroom cloud is held to
    // much longer than anything else, because a hole in it is seen from the
    // other end of the city.
    let worst = null, least = Infinity;
    for (let i = 0; i < 24; i++) {
      const p = L[(this.random() * n) | 0];
      if (!p.alive) { this.count++; return p; }
      const dx = p.x - this.eye.x, dy = p.y - this.eye.y, dz = p.z - this.eye.z;
      const v = p.size * p.size * p.thick * (p.life / p.maxLife) / (dx * dx + dy * dy + dz * dz + 25) * (p.ring ? 60 : 1);
      if (v < least) { least = v; worst = p; }
    }
    return worst;
  }

  /**
   * Puts one into the air.
   * @param {string} kind one of SORTS
   * @param {number} size from its middle to its edge, metres
   * @param {number} life seconds until it is gone
   */
  add(kind, x, y, z, size, vx, vy, vz, life) {
    const s = SORTS[kind], p = this._get(), roll = this.random;
    p.alive = true; p.kind = kind; p.wait = 0;
    p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz;
    p.size = size; p.lift = s.lift; p.thick = s.thick;
    const shade = 0.90 + roll() * 0.20;
    p.r = s.colour[0] * shade; p.g = s.colour[1] * shade; p.b = s.colour[2] * shade;
    p.heat = kind === 'fire' || kind === 'tongue' ? 1 : 0; p.cool = 1.4;
    p.tinted = false;
    p.tile = s.tiles[0] + Math.floor(roll() * s.tiles[1]);
    p.turn = kind === 'tongue' ? (roll() - 0.5) * 0.3 : roll() * Math.PI * 2;
    p.spin = kind === 'tongue' ? 0 : (roll() - 0.5) * 1.2 / (1 + size * 0.35);
    p.tall = kind === 'tongue' ? 1.7 + roll() * 0.5 : 1;
    p.seed = roll();
    p.life = life; p.maxLife = life;
    p.low = s.low; p.floor = this.ground(x, z); p.looked = roll() * 0.12;
    p.sun = 1; p.sky = 1; p.fresh = true;
    p.ring = null; p.whirl = null; p.share = 1; p.carry = 0; p.open = 0;
    return p;
  }

  // --- things that go on for a while ---------------------------------------

  /** A stone on fire flying off, and the line it draws. */
  trail(x, y, z, vx, vy, vz, size, life, kind = 'soot') {
    if (this.trails.length >= 48) return;
    this.trails.push({ x, y, z, vx, vy, vz, size, life, maxLife: life, kind, gap: 0 });
  }

  /**
   * Something that gives off smoke for so many seconds: say what, so many
   * times a second. Where there are too many of them the oldest is forgotten,
   * unless it is one that has to be there to the end.
   */
  spring(seconds, rate, make, held = false) {
    if (this.springs.length >= 40) this.springs.splice(Math.max(0, this.springs.findIndex((s) => !s.held)), 1);
    this.springs.push({ left: seconds, all: seconds, rate, due: 0, make, held });
  }

  _stepTrails(dt) {
    for (let i = this.trails.length - 1; i >= 0; i--) {
      const t = this.trails[i];
      t.life -= dt;
      const floor = this.ground(t.x, t.z);
      if (t.life <= 0 || t.y < floor - 0.5) { this.trails.splice(i, 1); continue; }
      const speed = Math.hypot(t.vx, t.vy, t.vz), step = Math.max(0.16, t.size * 0.55);
      let run = speed * dt;
      const left = t.life / t.maxLife;
      // Puffs in a row, as far apart as they are wide, whatever the frame.
      while (t.gap <= run && speed > 0.5) {
        const k = t.gap / speed;
        const p = this.add(t.kind, t.x + t.vx * k, t.y + t.vy * k, t.z + t.vz * k, t.size * (0.35 + 0.65 * left) * (0.8 + this.random() * 0.4),
          t.vx * 0.05, t.vy * 0.05 + 0.4, t.vz * 0.05, 0.9 + this.random() * 1.3);
        p.thick *= 0.12 + 0.38 * left;
        if (t.kind !== 'dust' && t.kind !== 'earth') { p.heat = Math.max(0, left * 1.3 - 0.45); p.cool = 4; }
        t.gap += step;
      }
      t.gap -= run;
      t.x += t.vx * dt; t.y += t.vy * dt; t.z += t.vz * dt;
      t.vy -= 9.81 * dt;
      const drag = 1 / (1 + dt * 0.35); t.vx *= drag; t.vz *= drag;
    }
  }

  _stepSprings(dt) {
    for (let i = this.springs.length - 1; i >= 0; i--) {
      const s = this.springs[i];
      s.left -= dt;
      if (s.left <= 0) { this.springs.splice(i, 1); continue; }
      s.due += s.rate * dt;
      while (s.due >= 1) { s.due -= 1; s.make(1 - s.left / s.all); }
    }
  }

  // --- time ------------------------------------------------------------------

  update(dt) {
    if (dt <= 0) return;
    dt = Math.min(dt, 0.1);
    this._stepSprings(dt);
    this._stepTrails(dt);
    const wind = this.wind, mix = AIR.mix;
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.step(dt, wind, mix);
      if (!r.held) this.rings.splice(i, 1);
      r.held = 0;
    }
    let count = 0;
    for (const p of this.list) {
      if (!p.alive) continue;
      if (p.wait > 0) { p.wait -= dt; count++; continue; }
      p.life -= dt;
      if (p.life <= 0) { p.alive = false; p.ring = null; continue; }
      count++;
      p.turn += p.spin * dt;
      if (p.heat > 0) p.heat = Math.max(0, p.heat - p.cool * dt * (0.35 + 0.65 * p.heat));
      if (p.ring) { this._inRing(p, dt); continue; }
      if (p.whirl) { this._inWhirl(p, dt); continue; }
      if (p.carry > 0) { this._inJet(p, dt); continue; }

      // What the wind does to it, it does by mixing with it: close to the
      // ground there is less of that than over the roofs.
      const high = clamp((p.y - p.floor) / 30, 0, 1), blow = 0.35 + 0.65 * high;
      const wx = wind.x * blow, wz = wind.z * blow;
      let ux = p.vx - wx, uy = p.vy, uz = p.vz - wz;
      const speed = Math.sqrt(ux * ux + uy * uy + uz * uz);
      const was = p.size, now = was + (mix * speed + AIR.calm * (0.4 + was * 0.06) + p.open) * dt;
      const k = was / now, keep = k * k * k;
      p.size = now;
      p.thick *= k * k;
      p.lift *= keep; p.open *= 1 - Math.min(1, dt * 1.3);
      ux *= keep; uy = uy * keep + p.lift * dt; uz *= keep;
      p.vx = ux + wx; p.vy = uy; p.vz = uz + wz;

      if (p.low && speed > 0.25) {
        p.looked -= dt;
        if (p.looked <= 0) { p.looked = 0.12; this._round(p); }
      }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;

      // The street. What comes down on it spreads out.
      const least = p.floor + p.size * 0.42;
      if (p.y < least && p.kind !== 'tongue') {
        p.y += (least - p.y) * Math.min(1, dt * 6);
        if (p.vy < 0) p.vy *= Math.max(0, 1 - dt * 8);
      }
    }
    this.count = count;
    this._throughEachOther(dt);
  }

  /** One of a ring's: rolled up on the inside, over the top and down the outside. */
  _inRing(p, dt) {
    const r = p.ring;
    r.held = (r.held || 0) + 1;
    if (p.along > 0) {
      // Of the stem: drawn up from the street into the middle of the head.
      p.along = Math.min(1, p.along + dt * p.rho);
      // Wide where it gathers, narrow where it runs fastest, wide again where
      // it goes into the head; and it turns a little on the way.
      const t = p.along, waist = 0.60 - 1.10 * t + 1.12 * t * t;
      const from = r.floor, to = r.y - r.deep * 0.2;
      const wide = r.wide * waist * p.theta * 0.75, a = p.phi + t * 1.4;
      p.x = r.x + Math.cos(a) * wide; p.z = r.z + Math.sin(a) * wide;
      p.y = from + (to - from) * t + p.size * 0.5 * (1 - t);
      p.size = r.wide * waist * p.share * Math.min(1, 0.3 + t * 7);
      return;
    }
    p.theta -= Math.max(0.12, Math.abs(r.up) * 0.95 / Math.max(1, r.deep)) * dt;
    const o = r.open, c = (r.wide + p.rho * r.deep * Math.cos(p.theta)) * o;
    p.x = r.x + Math.cos(p.phi) * c;
    p.z = r.z + Math.sin(p.phi) * c;
    p.y = r.y + p.rho * r.deep * Math.sin(p.theta) * 0.9 * o;
    p.size = r.deep * p.share * (0.35 + 0.65 * o);
  }

  /** Round the corner of a house, or up the front of it, but not through it. */
  _round(p) {
    p.floor = this.ground(p.x, p.z);
    const house = this.house;
    if (!house || p.size < 0.5) return;
    const y = Math.max(p.y, p.floor + 0.6), ahead = 0.4 + p.size * 0.45;
    const sx = Math.sign(p.vx), sz = Math.sign(p.vz);
    const x = Math.abs(p.vx) > 0.15 && house(p.x + sx * ahead, y, p.z);
    const z = Math.abs(p.vz) > 0.15 && house(p.x, y, p.z + sz * ahead);
    if (!x && !z) return;
    let lost = 0;
    if (x) { lost += Math.abs(p.vx); p.vx = -p.vx * 0.12; }
    if (z) { lost += Math.abs(p.vz); p.vz = -p.vz * 0.12; }
    // Half of what it can no longer do forwards it does sideways, and a third upwards.
    if (x && !z) p.vz += (Math.abs(p.vz) > 0.4 ? Math.sign(p.vz) : this.random() < 0.5 ? -1 : 1) * lost * 0.5;
    if (z && !x) p.vx += (Math.abs(p.vx) > 0.4 ? Math.sign(p.vx) : this.random() < 0.5 ? -1 : 1) * lost * 0.5;
    p.vy += lost * 0.33;
  }

  /**
   * How much of the sun and of the sky gets to each through all the others.
   *
   * A cloud whose every puff is lit as if it were alone is a heap of white
   * balls. What makes it one thing is that it is dark on the side away from
   * the sun and darker still at the bottom. So a line is drawn from each to
   * the sun and one straight up, and whatever it runs through is added up. The
   * lines begin not in the middle of the puff but on its near side, because
   * that is the side that has the light on it: otherwise the outermost ones
   * would lie in the shade of their own neighbours. A part of them a frame,
   * because it is each against all.
   */
  _throughEachOther(dt) {
    const L = this.list, A = this._at, s = this.sun;
    let n = 0;
    for (const p of L) {
      if (!p.alive || p.wait > 0) continue;
      const o = n * 6;
      A[o] = p.x; A[o + 1] = p.y; A[o + 2] = p.z; A[o + 3] = p.size * p.size;
      A[o + 5] = 2 / p.size;
      // Through the middle a picture takes about six; most of it is less.
      A[o + 4] = Math.min(6, 4.2 * p.thick) * (1 - 0.8 * p.age * p.age);
      n++;
    }
    const PART = 8, turn = this._turn = (this._turn + 1) % PART;
    let i = -1;
    for (const p of L) {
      if (!p.alive || p.wait > 0) continue;
      i++;
      if (!p.fresh && i % PART !== turn) continue;
      const x = p.x, y = p.y, z = p.z, out = p.size * 0.6;
      let toSun = 0, toSky = 0;
      for (let j = 0, o = 0; j < n; j++, o += 6) {
        const dx = A[o] - x, dy = A[o + 1] - y, dz = A[o + 2] - z, r2 = A[o + 3];
        const flat = dx * dx + dz * dz;
        // One that is only just past it is only just in the way.
        if (dy > out && flat < r2) toSky += A[o + 4] * Math.sqrt(1 - flat / r2) * Math.min(1, (dy - out) * A[o + 5]);
        const along = dx * s[0] + dy * s[1] + dz * s[2];
        if (along > out) {
          const off = flat + dy * dy - along * along;
          if (off < r2) toSun += A[o + 4] * Math.sqrt(1 - off / r2) * Math.min(1, (along - out) * A[o + 5]);
        }
      }
      // Half of what lies over a puff lies over half of it only.
      const sun = through(toSun * 0.5), sky = 0.12 + 0.88 * through(toSky * 0.35);
      if (p.fresh) { p.sun = sun; p.sky = sky; p.fresh = false; } else {
        const k = Math.min(1, dt * PART * 3.5);
        p.sun += (sun - p.sun) * k; p.sky += (sky - p.sky) * k;
      }
    }
  }

  /** A blow goes through what hangs in the air. */
  push(x, y, z, radius, speed) {
    for (const p of this.list) {
      if (!p.alive || p.ring || p.whirl || p.wait > 0) continue;
      const dx = p.x - x, dy = p.y - y, dz = p.z - z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d > radius + p.size || d < 0.2) continue;
      const k = speed * (1 - d / (radius + p.size)) ** 2 / d;
      p.vx += dx * k; p.vy += Math.max(0, dy) * k * 0.6; p.vz += dz * k;
    }
  }

  // --- what makes them -------------------------------------------------------

  /**
   * The fire of an explosion: a ball of it that is soot a moment later.
   * @param {number} R how far the whole thing does harm
   */
  burst(x, y, z, R) {
    const roll = this.random, floor = this.ground(x, z);
    const n = this.some(clamp(9 + R * 1.2, 8, 28));
    for (let i = 0; i < n; i++) {
      // A third of it hardly gets away from the middle, or there would be a
      // hole in the ball where the fire began.
      const a = i * 2.399963 + roll(), u = roll() * 1.5 - 0.5, h = Math.sqrt(Math.max(0, 1 - u * u));
      const out = R * (i % 3 === 0 ? 0.25 + roll() * 0.4 : 0.7 + roll() * 1.35);
      const p = this.add('fire', x + Math.cos(a) * h * R * 0.08, Math.max(floor + 0.2, y + u * R * 0.08), z + Math.sin(a) * h * R * 0.08,
        R * (0.10 + roll() * 0.10), Math.cos(a) * h * out, u * out * 0.8 + R * 0.22, Math.sin(a) * h * out, 1.7 + roll() * 2.4 + R * 0.06);
      p.cool = (0.75 + roll() * 1.05) / Math.max(0.55, Math.min(1.8, R / 9));
      p.heat = 1.15;
      const g = 0.6 + roll() * 1.3; p.r *= g; p.g *= g; p.b *= g;
    }
  }

  /**
   * An explosion: the fire of it, the dust it drives over the street, and
   * what it throws.
   * @param {number} R how far it does harm
   */
  blast(x, y, z, R) {
    const roll = this.random, floor = this.ground(x, z), up = y - floor;
    this.push(x, y, z, R * 2.2, R * 0.9);
    this.burst(x, y, z, R);
    if (up < R * 0.55) {
      const m = this.some(clamp(6 + R * 1.1, 6, 26));
      for (let i = 0; i < m; i++) {
        const a = (i + roll()) / m * Math.PI * 2, out = R * (1.6 + roll() * 2.6), size = R * (0.055 + roll() * 0.065);
        this.add(roll() < 0.55 ? 'earth' : 'dust', x + Math.cos(a) * R * 0.12, floor + size * 0.6, z + Math.sin(a) * R * 0.12,
          size, Math.cos(a) * out, 0.4 + roll() * R * 0.16, Math.sin(a) * out, 2.6 + roll() * 3.6 + R * 0.08);
      }
      // What it digs up goes up, in a sheaf that is steeper than it is wide.
      const k = this.some(clamp(3 + R * 0.5, 3, 12));
      for (let i = 0; i < k; i++) {
        const a = roll() * Math.PI * 2, side = R * (0.1 + roll() * 0.55), size = R * (0.06 + roll() * 0.07);
        const p = this.add('earth', x, floor + 0.3, z, size, Math.cos(a) * side, R * (1.1 + roll() * 1.7), Math.sin(a) * side, 1.8 + roll() * 2.4);
        p.lift = -5 - roll() * 3;
      }
    }
    if (R > 3.5) {
      for (let i = 0, t = this.some(clamp(R * 0.4, 2, 6)); i < t; i++) {
        const a = roll() * Math.PI * 2, out = R * (0.6 + roll() * 0.9);
        this.trail(x, Math.max(y, floor + 0.4), z, Math.cos(a) * out, R * (0.55 + roll() * 0.7), Math.sin(a) * out, R * (0.020 + roll() * 0.020), 0.5 + roll() * 0.8);
      }
    }
  }

  /**
   * A warhead: a ball of fire that rolls itself up into a ring on the way up,
   * what it draws up after it, and the wall of dust that goes out along the
   * streets.
   * @param {{heart:number[], rim:number[]}} [glow] its colours, if it is not a fire
   * @param {number} [seconds]
   */
  mushroom(x, y, z, R, glow = null, seconds = 26) {
    const roll = this.random, floor = this.ground(x, z), ball = R * 0.32;
    // A gas ten times as hot as the air is ten times as light: it falls
    // upwards about as fast as a stone falls down.
    const ring = new Ring(x, Math.max(y, floor) + ball * 0.72, z, ball, 8.5, floor);
    this.rings.push(ring);
    ring.held = 1;
    // Fewer of them where the tier has few, and larger for it.
    const many = clamp(this.most / 700, 0.4, 1), more = many ** -0.3;
    const tint = (p, out) => {
      if (!glow) return;
      const t = clamp(out * 1.3 - 0.25 + (roll() - 0.5) * 0.4, 0, 1), a = glow.heart, b = glow.rim;
      p.tinted = true;
      p.gr = a[0] + (b[0] - a[0]) * t; p.gg = a[1] + (b[1] - a[1]) * t; p.gb = a[2] + (b[2] - a[2]) * t;
    };
    for (let i = 0, n = Math.round(120 * many); i < n; i++) {
      const p = this.add('fire', ring.x, ring.y, ring.z, ball * 0.1, 0, 0, 0, seconds * (0.66 + roll() * 0.34));
      p.ring = ring; p.along = 0;
      p.phi = (i * 2.399963 + roll() * 0.3) % (Math.PI * 2); p.theta = roll() * Math.PI * 2; p.rho = Math.sqrt(roll()) * 1.02;
      p.share = (0.48 + roll() * 0.42) * more;
      p.heat = 1.25; p.cool = 0.10 + 0.20 * p.rho + roll() * 0.07;
      // What was a house a moment ago is in it: no longer black, and all of
      // it much the same, or it looks like a heap of different things.
      const g = 2.3 + roll() * 1.1; p.r *= g; p.g *= g * 0.96; p.b *= g * 0.9;
      p.spin *= 0.4;
      tint(p, p.rho);
    }
    const stem = (hot, t = 0.001) => {
      const p = this.add(hot ? 'fire' : 'earth', ring.x, floor, ring.z, ball * 0.05, 0, 0, 0, seconds * (0.58 + roll() * 0.3));
      p.ring = ring; p.along = t; p.low = false;
      p.phi = roll() * Math.PI * 2; p.theta = Math.sqrt(roll()); p.rho = 0.085 + roll() * 0.05;
      p.share = (0.92 + roll() * 0.32) * more;
      p.heat = hot ? 0.95 : 0; p.cool = 0.26;
      const g = hot ? 2.6 : 0.62 + roll() * 0.14; p.r *= g; p.g *= g; p.b *= g;
      tint(p, 0.3);
    };
    for (let i = 0; i < 9; i++) stem(true, 0.001 + i * 0.05);
    this.spring(seconds * 0.78, 13 * many * many, (t) => stem(t < 0.10), true);
    this.surge(x, floor, z, R, R * 0.70, 84, 0.075);
    for (let i = 0; i < 9; i++) {
      const a = roll() * Math.PI * 2, out = R * (0.25 + roll() * 0.5);
      this.trail(x, floor + 2, z, Math.cos(a) * out, R * (0.25 + roll() * 0.3), Math.sin(a) * out, R * 0.016, 1.6 + roll() * 1.6);
    }
  }

  /**
   * Dust driven outwards along the ground, all round.
   * @param {number} R how far it is meant to get
   * @param {number} speed how fast it starts
   */
  surge(x, floor, z, R, speed, most, share = 0.09, kind = 'dust') {
    const roll = this.random, n = this.some(most);
    for (let i = 0; i < n; i++) {
      const a = (i + roll() * 0.9) / n * Math.PI * 2, size = R * share * (0.6 + roll() * 0.9), from = R * (0.12 + roll() * 0.12);
      const v = speed * (0.45 + roll() * 0.75);
      this.add(kind, x + Math.cos(a) * from, floor + size * (0.5 + roll() * 0.8), z + Math.sin(a) * from, size,
        Math.cos(a) * v, 0.5 + roll() * v * 0.06, Math.sin(a) * v, 7 + roll() * 9 + R * 0.05);
    }
  }

  /**
   * One tick of something burning. Called a few times a second for each, so
   * what it makes is spread over the time until the next.
   * @param {number} height how tall what burns is
   * @param {number} strength nought to one
   */
  flame(x, y, z, height, strength = 1) {
    const roll = this.random, far = Math.hypot(x - this.eye.x, z - this.eye.z);
    if (far > 700) return;
    const crown = y + height * 0.42, spread = height * 0.20;
    const size = (0.42 + roll() * 0.4 + height * 0.05) * (0.45 + 0.55 * strength);
    for (let i = 0, n = far < 60 ? 3 : 2; i < n; i++) {
      const s = size * (0.65 + roll() * 0.7);
      const p = this.add('tongue', x + (roll() - 0.5) * 2 * spread, crown + (roll() - 0.5) * spread, z + (roll() - 0.5) * 2 * spread,
        s, (roll() - 0.5) * 0.5, 1.4 + roll() * 1.6, (roll() - 0.5) * 0.5, 0.42 + roll() * 0.4);
      p.wait = i * 0.045 + roll() * 0.05;
      p.heat = 0.92 + roll() * 0.22; p.cool = 1.0; p.lift = 4 + roll() * 3;
    }
    if (roll() < 0.55 * this.room + 0.1) {
      const s = 0.45 + height * 0.09 + roll() * 0.5;
      const p = this.add('soot', x + (roll() - 0.5) * spread, crown + height * 0.32 + s, z + (roll() - 0.5) * spread, s * (0.6 + 0.4 * strength),
        (roll() - 0.5) * 0.8, 2.6 + roll() * 1.8, (roll() - 0.5) * 0.8, 5 + roll() * 6);
      p.heat = 0.42 * strength; p.cool = 1.6; p.lift = 2.6; p.thick *= 0.55 + 0.45 * strength;
    }
  }

  /**
   * One tick of a flamethrower. What comes out of it is a liquid that burns: it
   * keeps its speed as a stone does and only opens out on the way, and not
   * until it meets something or is spent does it become a fire like any other.
   * @param {{x:number, y:number, z:number}} from where it comes out
   * @param {{x:number, y:number, z:number}} way
   * @param {number} reach how far it gets
   * @param {number} cone how much wider it is after each metre
   */
  jet(from, way, reach, cone, dt) {
    const roll = this.random;
    this._poured += dt * 120 * clamp(this.most / 700, 0.3, 1);
    while (this._poured >= 1) {
      this._poured -= 1;
      const v = JET.speed * (0.9 + roll() * 0.2), time = reach / v * (0.86 + roll() * 0.2), late = roll() * dt, off = cone * 0.45 * v;
      const a = roll() * Math.PI * 2, o = Math.sqrt(roll()) * off;
      // Up by as much as it falls on the way, so that it ends where it is held.
      const vx = way.x * v + Math.cos(a) * o, vy = way.y * v + Math.sin(a) * o * 0.6 + JET.fall * time * 0.5, vz = way.z * v + Math.sin(a) * o;
      const p = this.add('fire', from.x + vx * late, from.y + vy * late, from.z + vz * late, 0.035 + roll() * 0.03, vx, vy, vz, time + 0.35 + roll() * 0.9);
      p.carry = time; p.open = cone * v * (0.26 + roll() * 0.30);
      p.heat = 1.02 + roll() * 0.12; p.cool = 0.22;
      p.spin *= 4;
    }
  }

  /** On the way with what burns. */
  _inJet(p, dt) {
    p.carry -= dt;
    p.size += p.open * dt;
    p.vy -= JET.fall * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    p.floor = this.ground(p.x, p.z);
    if (p.y < p.floor + p.size * 0.4) { p.y = p.floor + p.size * 0.4; p.carry = 0; }
    if (p.carry > 0) return;
    const roll = this.random;
    p.vx = p.vx * 0.10 + (roll() - 0.5) * 4; p.vz = p.vz * 0.10 + (roll() - 0.5) * 4; p.vy = 0.6 + roll() * 1.6;
    p.cool = 1.1 + roll() * 0.9; p.open = 0;
  }

  /**
   * What a motor leaves behind what it drives: fire for a stride or two and
   * then smoke, which stands in the air where it was let go and shows for a
   * while where it came from.
   * @param {{x:number, y:number, z:number, vx:number, vy:number, vz:number, age:number}} b
   *   what flies; how much of its way is still to be marked is kept on it
   * @param {number} size how wide it is where it comes out
   */
  wake(b, size, seconds, dt) {
    const speed = Math.hypot(b.vx, b.vy, b.vz), far = Math.hypot(b.x - this.eye.x, b.y - this.eye.y, b.z - this.eye.z);
    if (speed < 2 || far > 1200) return;
    // As far apart as they will soon be wide, and no closer than can be seen.
    const step = Math.max(size * 4, far * 0.010) / (0.35 + 0.65 * this.room), roll = this.random;
    let left = Math.min((b.unmarked || 0) + speed * dt, speed * b.age, step * 12);
    while (left >= step) {
      left -= step;
      const k = left / speed, back = 0.03 + roll() * 0.05;
      const p = this.add('smoke', b.x - b.vx * k, b.y - b.vy * k, b.z - b.vz * k, Math.max(size * (0.8 + roll() * 0.4), far * 0.0030),
        -b.vx * back + (roll() - 0.5) * 1.4, -b.vy * back + (roll() - 0.5) * 1.4, -b.vz * back + (roll() - 0.5) * 1.4, seconds * (0.55 + roll() * 0.6));
      const g = 0.52 + roll() * 0.12;
      p.r = g; p.g = g * 0.985; p.b = g * 0.96;
      p.thick *= 1.5; p.lift = 0.25; p.open = size * (2.2 + roll() * 1.6);
      p.heat = 1.05; p.cool = 22;
    }
    b.unmarked = left;
  }

  /** One puff off something that is not right, grey or near black. */
  smoke(x, y, z, dark = 0, strength = 1) {
    const roll = this.random;
    const p = this.add(dark > 0.5 ? 'soot' : 'smoke', x + (roll() - 0.5) * 0.4, y + roll() * 0.2, z + (roll() - 0.5) * 0.4,
      (0.30 + roll() * 0.25) * strength, (roll() - 0.5) * 0.8, 1.3 + roll() * 1.3, (roll() - 0.5) * 0.8, 3.0 + roll() * 3.0);
    const g = (0.46 - dark * 0.42) * (0.9 + roll() * 0.2);
    p.r = g; p.g = g * 0.975; p.b = g * 0.95;
    p.thick *= 0.75;
    return p;
  }

  steam(x, y, z, strength = 1) {
    const roll = this.random;
    for (let i = 0, n = Math.max(1, Math.round(1.6 * strength)); i < n; i++) {
      const a = roll() * Math.PI * 2, out = (0.5 + strength * 0.6) * roll();
      this.add('steam', x + Math.cos(a) * 0.2, y + 0.1 + roll() * 0.4, z + Math.sin(a) * 0.2, 0.28 + roll() * 0.3 * Math.min(2.5, strength),
        Math.cos(a) * out, 5 + roll() * 4 * Math.min(2, strength), Math.sin(a) * out, 1.4 + roll() * 1.6);
    }
  }

  gas(x, y, z, radius, strength = 1) {
    const roll = this.random;
    for (let i = 0, n = this.some(4 * strength); i < n; i++) {
      const a = roll() * Math.PI * 2, r = roll() * radius * 0.7;
      this.add('gas', x + Math.cos(a) * r, y + 0.4 + roll() * 1.2, z + Math.sin(a) * r, radius * (0.20 + roll() * 0.15),
        Math.cos(a) * 0.6, 0.1 + roll() * 0.3, Math.sin(a) * 0.6, 1.8 + roll() * 1.6);
    }
  }

  /**
   * One tick of a tornado: what it has picked up, going round it and up.
   * @param {{fx:number, fz:number}} at where it stands, read again every step, because it wanders
   * @param {number} core how wide it is at its foot
   */
  funnel(at, floor, core, strength, dt) {
    const roll = this.random;
    at.floor = floor; at.core = core;
    at.due = (at.due || 0) + dt * 56 * strength * (0.35 + 0.65 * this.room) * Math.min(1, this.most / 500);
    while (at.due >= 1) {
      at.due -= 1;
      const p = this.add('smoke', at.fx, floor, at.fz, 1, 0, 0, 0, 2.6 + roll() * 1.8);
      // One after the other at every height and not wherever chance has it, or
      // there would be gaps in it.
      at.next = ((at.next || 0) + 0.618034) % 1;
      p.whirl = at; p.along = Math.pow(at.next, 1.5); p.phi = roll() * Math.PI * 2; p.rho = 0.40 + roll() * 0.5;
      // Up where it comes out of the cloud it is cloud.
      p.share = 0.75 + roll() * 0.5; p.thick = 0.85 * (1 - 0.86 * clamp((p.along - 0.45) / 0.5, 0, 1));
      const g = 0.13 + roll() * 0.09; p.r = g * 1.05; p.g = g; p.b = g * 0.92;
      this._inWhirl(p, 0);
    }
  }

  /**
   * Round and up: fast at the foot, slower and wider the higher it is, and
   * at the top as wide as the hole in the cloud that it hangs out of.
   */
  _inWhirl(p, dt) {
    const w = p.whirl, t = p.along, h = t * 290, r = w.core * (0.28 + t * 2.4 + t * t * t * t * 5);
    p.phi += (15 + h * 0.09) / Math.max(2, r) * dt;
    p.along = Math.min(1.05, t + dt * 0.03);
    p.x = w.fx + Math.cos(p.phi) * r * p.rho;
    p.z = w.fz + Math.sin(p.phi) * r * p.rho;
    p.y = w.floor + h;
    p.size = (1.4 + r * 0.62) * p.share;
  }

  /** What is thrown up by something heavy being set down. */
  dust(x, y, z, radius) {
    const roll = this.random, n = this.some(clamp(6 + radius * 0.8, 6, 26));
    for (let i = 0; i < n; i++) {
      const a = (i + roll()) / n * Math.PI * 2, v = radius * (0.9 + roll() * 1.3), size = radius * (0.10 + roll() * 0.10);
      this.add('dust', x + Math.cos(a) * radius * 0.25, y + size * 0.6, z + Math.sin(a) * radius * 0.25, size,
        Math.cos(a) * v, 0.3 + roll() * 1.2, Math.sin(a) * v, 2.4 + roll() * 3.2);
    }
  }

  /**
   * A piece of a house meeting the street: the air under it has to get out
   * from there, and takes with it what was in the walls.
   * @param {number} size how large the piece is @param {number} speed how fast it came down
   */
  crush(x, y, z, size, speed, n = 6) {
    const roll = this.random;
    let way = 0, fast = 0, wide = 0;
    for (let i = 0, m = this.some(n); i < m; i++) {
      // Three to a gust, the second and the third behind the first: one alone
      // is a ball that rolls off across the street.
      const first = i % 3 === 0;
      if (first) { way = roll() * Math.PI * 2; fast = (1.2 + speed * 0.8) * (0.4 + roll() * 0.8); wide = 0.5 + size * (0.32 + roll() * 0.34); }
      const a = first ? way : way + (roll() - 0.5) * 0.8, v = first ? fast : fast * (0.45 + roll() * 0.45), s = first ? wide : wide * (0.6 + roll() * 0.6);
      this.add('dust', x + Math.cos(a) * size * 0.5, y + s * (0.40 + roll() * 0.4), z + Math.sin(a) * size * 0.5, s,
        Math.cos(a) * v, 0.2 + roll() * (0.4 + speed * 0.08), Math.sin(a) * v, 7 + roll() * 9 + size);
    }
  }

  /** What trails behind a piece that is falling, or runs out of a crack. */
  crumble(x, y, z, size, vy = -1) {
    const roll = this.random;
    this.add('dust', x, y, z, size * (0.38 + roll() * 0.35), (roll() - 0.5) * 1.4, vy, (roll() - 0.5) * 1.4, 3.2 + roll() * 3.4);
  }

  /** A room blown out of a front: its dust comes out ahead of everything else. */
  breach(x, y, z, nx, nz, size) {
    const roll = this.random;
    for (let i = 0, n = this.some(clamp(4 + size * 1.6, 4, 12)); i < n; i++) {
      const out = (4 + roll() * 11) * (0.5 + size * 0.24), side = (roll() - 0.5) * 6, up = (roll() - 0.35) * 5;
      this.add('dust', x + (roll() - 0.5) * 1.6, y + (roll() - 0.5) * 1.6, z + (roll() - 0.5) * 1.6, 0.35 + size * (0.20 + roll() * 0.24),
        nx * out - nz * side, up, nz * out + nx * side, 3 + roll() * 4.5);
    }
  }

  /** A round going into a wall. */
  chip(x, y, z, nx, ny, nz, size = 1) {
    const roll = this.random;
    if (this.count > this.most * 0.75) return;
    const v = 1.5 + roll() * 2.5;
    const p = this.add('dust', x + nx * 0.08, y + ny * 0.08, z + nz * 0.08, 0.055 * size + roll() * 0.05,
      nx * v + (roll() - 0.5), ny * v + (roll() - 0.3), nz * v + (roll() - 0.5), 0.7 + roll() * 0.9);
    p.thick *= 0.6; p.low = false;
  }
}

/** What is left of light after a depth of cloud: some goes straight on, some finds its way. */
export function through(t) { return 0.72 * Math.exp(-1.15 * t) + 0.28 * Math.exp(-0.26 * t); }
