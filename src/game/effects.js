// Tracers, impact sparks and muzzle flashes. A fixed pool, updated on the render
// clock because these are presentation rather than simulation.
//
// What is only light is a spark and in here. What has a body, smoke and dust
// and steam and the fire itself, is a puff, and those are in puffs.js; the
// two together are what goes off when something does.

import { SURFACE_CLEARANCE } from '../shared/constants.js';
import { Puffs } from './puffs.js';

// The sparks are additive billboards drawn in one instanced call, so the only
// real cost of a bigger pool is the buffer. A warhead alone wants a hundred
// and fifty of them, and starving the rest of the game of tracers while one
// goes off would be a poor trade. The top gore switch asks for three sprays
// of a hundred and thirty at once, hence the room above that.
// The overkill setting asks for a fountain on top of that, hence 2048.
const MAX = 3072;
// How many stains the street may carry at once. Past this the oldest goes.
const MAX_POOLS = 128;
// And footprints, which have a budget of their own so a long walk through a
// massacre does not take the massacre off the street.
const MAX_PRINTS = 200;

class Spark {
  constructor() { this.alive = false; }
}

export class Effects {
  constructor() {
    // How many pools the street may carry, which ultra comical gore raises,
    // and how long they stay, which it lengthens; nought is as they were.
    this.poolBudget = MAX_POOLS;
    this.keep = 0;
    this._born = 0;
    this.pool = [];
    for (let i = 0; i < MAX; i++) this.pool.push(new Spark());
    this.shake = 0;
    /** What hangs in the air. */
    this.air = new Puffs();
  }

  _get() {
    for (const s of this.pool) if (!s.alive) return s;
    // Everything is busy: steal the oldest.
    let worst = this.pool[0];
    for (const s of this.pool) if (s.life < worst.life) worst = s;
    return worst;
  }

  clear() { for (const s of this.pool) s.alive = false; this.shake = 0; this.air.clear(); }

  tracer(ax, ay, az, bx, by, bz, warm) {
    const s = this._get();
    s.alive = true;
    s.kind = 0;
    s.ax = ax; s.ay = ay; s.az = az;
    s.bx = bx; s.by = by; s.bz = bz;
    s.maxLife = 0.075;
    s.life = s.maxLife;
    s.r = warm ? 1.0 : 0.85;
    s.g = warm ? 0.72 : 0.86;
    s.b = warm ? 0.32 : 1.0;
    s.size = 0.028;
    s.vx = 0; s.vy = 0; s.vz = 0;
    s.gravity = 0;
  }

  /**
   * A lance: the same line a tracer draws, but thicker, in whatever colour it
   * is given and lasting long enough to be seen as a line rather than as a
   * flicker. What a machine shoots with.
   *
   * It is not called beam, and that is not pedantry. It was, and so is the
   * column of light further down this file, and a class keeps the last method
   * of a name: every machine shot was quietly drawn as a pillar standing on
   * the machine and going up into the sky. Two methods in one class may not
   * share a name, and nothing in the language will tell you when they do.
   */
  lance(ax, ay, az, bx, by, bz, r, g, b) {
    const s = this._get();
    s.alive = true;
    s.kind = 0;
    s.ax = ax; s.ay = ay; s.az = az;
    s.bx = bx; s.by = by; s.bz = bz;
    s.maxLife = 0.12;
    s.life = s.maxLife;
    s.r = r; s.g = g; s.b = b;
    s.size = 0.075;
    s.vx = 0; s.vy = 0; s.vz = 0;
    s.gravity = 0;
  }

  /**
   * A stroke of lightning, or one leg of it: a ribbon as wide as it has to be
   * to be seen kilometres off, there for a moment.
   */
  bolt(ax, ay, az, bx, by, bz, width, life = 0.12, r = 6.0, g = 6.4, b = 8.0) {
    const s = this._get();
    s.alive = true;
    s.kind = 0;
    s.ax = ax; s.ay = ay; s.az = az;
    s.bx = bx; s.by = by; s.bz = bz;
    s.maxLife = life;
    s.life = life;
    s.r = r; s.g = g; s.b = b;
    s.size = width;
    s.vx = 0; s.vy = 0; s.vz = 0;
    s.gravity = 0;
  }

  /** One small bright point, for something electrical going wrong. */
  spark(x, y, z, r, g, b) {
    const s = this._get();
    s.alive = true;
    s.kind = 1;
    s.ax = x; s.ay = y; s.az = z;
    s.bx = 0; s.by = 0; s.bz = 0;
    s.maxLife = 0.35;
    s.life = s.maxLife;
    s.r = r; s.g = g; s.b = b;
    s.size = 0.09;
    s.vx = (Math.random() - 0.5) * 3.2;
    s.vy = 1.4 + Math.random() * 2.4;
    s.vz = (Math.random() - 0.5) * 3.2;
    s.gravity = 9;
  }

  flash(x, y, z, size, r, g, b, life) {
    const s = this._get();
    s.alive = true;
    s.kind = 2;
    s.ax = x; s.ay = y; s.az = z;
    s.bx = 0; s.by = 0; s.bz = 0;
    s.maxLife = life;
    s.life = life;
    s.r = r; s.g = g; s.b = b;
    s.size = size;
    s.vx = 0; s.vy = 0; s.vz = 0;
    s.gravity = 0;
  }

  /**
   * Something small on fire, thrown: a point of light with a fall to it.
   * @param {number} g how yellow it is, from three tenths to eight
   */
  ember(x, y, z, vx, vy, vz, size, life, gravity = 9, g = 0.5) {
    const s = this._get();
    s.alive = true;
    s.kind = 1;
    s.ax = x; s.ay = y; s.az = z;
    s.bx = 0; s.by = 0; s.bz = 0;
    s.vx = vx; s.vy = vy; s.vz = vz;
    s.gravity = gravity;
    s.maxLife = life; s.life = life;
    // Brighter than a wall in the sun, or by day there would be none.
    s.r = 6.0; s.g = 6.0 * g; s.b = 0.5;
    s.size = size;
    return s;
  }

  /** A little burst of sparks off a surface, thrown along the normal. */
  impact(x, y, z, nx, ny, nz, kind) {
    const warm = kind === 'drone';
    this.flash(x, y, z, warm ? 0.55 : 0.32,
      warm ? 1.0 : 0.9, warm ? 0.55 : 0.78, warm ? 0.22 : 0.62, warm ? 0.13 : 0.085);
    const n = warm ? 9 : 4;
    if (!warm) this.air.chip(x, y, z, nx, ny, nz);
    for (let i = 0; i < n; i++) {
      const s = this._get();
      s.alive = true;
      s.kind = 1;
      s.ax = x; s.ay = y; s.az = z;
      const spread = 3.4;
      s.vx = nx * 3 + (Math.random() - 0.5) * spread;
      s.vy = ny * 3 + (Math.random() - 0.5) * spread + 1.2;
      s.vz = nz * 3 + (Math.random() - 0.5) * spread;
      s.gravity = 9.5;
      s.maxLife = 0.28 + Math.random() * 0.4;
      s.life = s.maxLife;
      s.r = warm ? 1.0 : 1.0;
      s.g = warm ? 0.48 : 0.80;
      s.b = warm ? 0.20 : 0.52;
      s.size = 0.028 + Math.random() * 0.03;
      s.bx = 0; s.by = 0; s.bz = 0;
    }
  }

  /**
   * A blast that reads at its real size: a flash, a ball of fire as wide as
   * the harm it does that is soot a second later, the dust it drives along
   * the street, and embers. The radius matters, because a player needs to
   * learn how far a grenade reaches by watching one go off.
   */
  blast(x, y, z, radius) {
    this.flash(x, y, z, radius * 0.9, 1.0, 0.62, 0.26, 0.18);
    this.flash(x, y, z, radius * 0.45, 1.0, 0.92, 0.7, 0.11);
    const n = Math.min(60, 18 + Math.round(radius * 3));
    for (let i = 0; i < n; i++) {
      // Fire leaves the centre in every direction at a speed that puts it at
      // the edge of the blast about when it fades.
      const a = Math.random() * Math.PI * 2;
      const b = Math.acos(2 * Math.random() - 1);
      const speed = radius * (0.9 + Math.random() * 1.7);
      this.ember(x, y, z, Math.sin(b) * Math.cos(a) * speed, Math.cos(b) * speed * 0.7 + 3.5, Math.sin(b) * Math.sin(a) * speed,
        0.025 + Math.random() * 0.045 + radius * 0.0015, 0.5 + Math.random() * 1.3, 9, 0.35 + Math.random() * 0.35);
    }
    this.air.blast(x, y, z, radius);
    this.shake = Math.min(1.4, this.shake + 0.4);
  }

  /**
   * Something arriving where there was nothing. A sphere of light stands on
   * the street for a moment, closes in on itself, and whatever came through
   * it is standing there when it goes.
   *
   * It is built out of the same three pieces as the pulse, because they are
   * the right three: a core that is almost white, a shell of sparks that
   * travels inwards rather than out, which is what makes it read as
   * something arriving rather than something exploding, and arcs crawling up
   * off the ground around it.
   *
   * @param {number} radius how big the sphere is, in metres
   * @param {number} scale how much of everything, for a machine rather than
   *   a man
   */
  arrival(x, y, z, radius, scale = 1, tint = null) {
    // The light of it: blue for anybody arriving, or a tint for what comes
    // up out of a portal of its own (a demon's is red and orange).
    const c = tint || [0.52, 0.84, 1.0];
    this.flash(x, y + radius * 0.5, z, radius * 1.1, Math.min(1, c[0] * 1.4), c[1] * 1.07, c[2], 0.20);
    this.flash(x, y + radius * 0.5, z, radius * 0.45, 1.0, tint ? c[1] * 1.6 : 1.0, tint ? c[2] * 2 : 1.0, 0.13);
    // The shell. Points scattered over a sphere, each of them falling in
    // towards the middle of it and arriving as it dies.
    const n = Math.min(120, Math.round((34 + radius * 10) * scale));
    for (let i = 0; i < n; i++) {
      const p = this._get();
      p.alive = true;
      p.kind = 1;
      const a = Math.random() * Math.PI * 2;
      const b = Math.acos(2 * Math.random() - 1);
      const sx = Math.sin(b) * Math.cos(a), sy = Math.cos(b), sz = Math.sin(b) * Math.sin(a);
      const life = 0.34 + Math.random() * 0.26;
      p.ax = x + sx * radius;
      p.ay = y + radius * 0.55 + sy * radius * 0.8;
      p.az = z + sz * radius;
      p.vx = -sx * radius / life;
      p.vy = -sy * radius * 0.8 / life;
      p.vz = -sz * radius / life;
      p.gravity = 0;
      p.maxLife = life;
      p.life = life;
      p.r = c[0]; p.g = c[1]; p.b = c[2];
      p.size = 0.18 + Math.random() * 0.26;
      p.bx = 0; p.by = 0; p.bz = 0;
    }
    for (let i = 0; i < Math.round(8 * scale); i++) {
      const a = Math.random() * Math.PI * 2;
      const r = radius * (0.2 + Math.random() * 0.8);
      this.lance(x + Math.cos(a) * r, y, z + Math.sin(a) * r,
        x + Math.cos(a) * r * 0.3, y + radius * (0.6 + Math.random()), z + Math.sin(a) * r * 0.3,
        Math.min(1, c[0] * 1.2), c[1] * 1.05, c[2]);
    }
    for (let i = 0; i < Math.round(14 * scale); i++) {
      const a = Math.random() * Math.PI * 2;
      const r = radius * Math.sqrt(Math.random());
      this.spark(x + Math.cos(a) * r, y + 0.2 + Math.random() * radius,
        z + Math.sin(a) * r, c[0] * 1.1, c[1], c[2]);
    }
  }

  /**
   * An electromagnetic pulse going off.
   *
   * Not an explosion, and it should not look like one: no fire, no smoke, no
   * debris. What it has instead is a hard white core, a blue ring that
   * travels out along the ground to exactly the radius the pulse reaches, so
   * you can see what it caught and what it missed, and a crackle of arcs
   * standing in the middle of it. The ring is the important part: an EMP that
   * reads as a flash and a noise tells you nothing about where its edge was.
   *
   * @param {number} radius how far the pulse reaches, in metres
   */
  emp(x, y, z, radius) {
    this.flash(x, y + 1.2, z, radius * 0.5, 0.75, 0.92, 1.0, 0.18);
    this.flash(x, y + 1.2, z, radius * 0.22, 1.0, 1.0, 1.0, 0.10);
    // The ring. Flat, and it arrives at the edge as it fades, so what you
    // see is the shape of the thing rather than a glow.
    const n = Math.min(84, 30 + Math.round(radius));
    for (let i = 0; i < n; i++) {
      const s = this._get();
      s.alive = true;
      s.kind = 1;
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.08;
      const life = 0.42 + Math.random() * 0.12;
      const speed = radius / life;
      s.ax = x; s.ay = y + 0.5 + Math.random() * 0.6; s.az = z;
      s.vx = Math.cos(a) * speed;
      s.vy = 0.4;
      s.vz = Math.sin(a) * speed;
      s.gravity = 0;
      s.maxLife = life;
      s.life = life;
      s.r = 0.42; s.g = 0.78; s.b = 1.0;
      s.size = 0.22 + Math.random() * 0.3;
      s.bx = 0; s.by = 0; s.bz = 0;
    }
    // And the arcs, which are what a pulse sounds like drawn as lines.
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = radius * (0.1 + Math.random() * 0.5);
      const up = 1 + Math.random() * 7;
      this.lance(x, y + 0.3, z,
        x + Math.cos(a) * r, y + up, z + Math.sin(a) * r, 0.6, 0.86, 1.0);
    }
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = radius * Math.sqrt(Math.random());
      this.spark(x + Math.cos(a) * r, y + 0.4 + Math.random() * 2.5,
        z + Math.sin(a) * r, 0.5, 0.82, 1.0);
    }
    this.shake = Math.min(1.4, this.shake + 0.5);
  }

  /**
   * A warhead: the flash, and the cloud, which is a ball of fire that rolls
   * itself up into a ring on its way (Puffs.mushroom).
   *
   * @param {number} radius the blast radius, in metres
   */
  nuke(x, y, z, radius) {
    this.flash(x, y + 10, z, radius * 1.6, 1.0, 0.95, 0.82, 0.8);
    this.flash(x, y + 10, z, radius * 0.8, 1.0, 1.0, 0.98, 0.45);
    this.air.mushroom(x, y, z, radius);
    this.shake = Math.min(2.4, this.shake + 1.6);
  }

  /**
   * A mech's reactor letting go: the warhead's shape in the colours of a
   * fusion plasma instead of a fire. Electric blue at the heart, neon green
   * at the edges, and a shell of sparks thrown out in every direction at
   * once, which a chemical blast does not do.
   */
  fusion(x, y, z, radius) {
    // Additive: two greens on top of each other are a paler green, so the
    // colours are kept dark and saturated and let the overlap do the
    // brightening, or the whole thing goes to mint.
    this.flash(x, y + 4, z, radius * 1.5, 0.05, 0.75, 0.35, 0.9);
    this.flash(x, y + 4, z, radius * 0.7, 0.08, 0.45, 1.0, 0.5);
    this.flash(x, y + 4, z, radius * 0.25, 0.7, 0.9, 1.0, 0.25);
    // The shell: a sphere of sparks, the same speed in every direction.
    for (let i = 0; i < 70; i++) {
      const s = this._get();
      s.alive = true;
      s.kind = 1;
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2;
      const h = Math.sqrt(1 - u * u);
      const speed = radius * (1.2 + Math.random() * 0.3);
      s.ax = x; s.ay = y + 5; s.az = z;
      s.vx = Math.cos(a) * h * speed;
      s.vy = Math.abs(u) * speed * 0.8;
      s.vz = Math.sin(a) * h * speed;
      s.gravity = 4;
      s.maxLife = 0.7 + Math.random() * 0.6;
      s.life = s.maxLife;
      s.r = 0.1; s.g = 0.5; s.b = 1.0;
      s.size = 0.8 + Math.random() * 1.4;
      s.bx = 0; s.by = 0; s.bz = 0;
    }
    this.air.mushroom(x, y, z, radius, { heart: [0.05, 0.32, 1.0], rim: [0.04, 1.0, 0.22] }, 15);
    this.shake = Math.min(2.4, this.shake + 1.1);
  }

  /**
   * One tick of something burning, a tree or a car or a puddle: tongues of
   * flame out of the middle of it, smoke off the top, and a spark now and
   * then. Called a few times a second for each rather than every frame, so
   * the look does not change with the frame rate.
   *
   * @param {number} height how tall what burns is, so the flame sits in it
   * @param {number} strength 0 to 1, how hard it is going
   */
  flame(x, y, z, height, strength = 1) {
    this.air.flame(x, y, z, height, strength);
    if (Math.random() < 0.35 * strength) {
      const spread = height * 0.22;
      this.ember(x + (Math.random() - 0.5) * spread, y + height * (0.4 + Math.random() * 0.3), z + (Math.random() - 0.5) * spread,
        (Math.random() - 0.5) * 2.4, 2.4 + Math.random() * 3.6, (Math.random() - 0.5) * 2.4, 0.018 + Math.random() * 0.022, 0.8 + Math.random() * 1.6, -0.8, 0.4 + Math.random() * 0.2);
    }
  }

  /** One tick of a flamethrower, from its mouth to where it meets something. */
  jet(from, way, reach, cone, dt) { this.air.jet(from, way, reach, cone, dt); }

  /**
   * A column of light standing on the street. Rewritten every frame rather
   * than left to decay, because unlike everything else in this pool a beam
   * is a thing that is there until it is not.
   *
   * @param {number} height how far up it goes
   * @param {number} width its radius at the bottom
   */
  beam(x, y, z, height, width, r, g, b, seed = 0) {
    const s = this._get();
    s.alive = true;
    s.kind = 5;
    s.ax = x; s.ay = y; s.az = z;
    s.bx = height; s.by = 0; s.bz = seed;
    // Long enough to survive a slow frame, short enough that a beam nobody
    // re-emits is gone before anybody notices it is still there.
    s.maxLife = 0.2;
    s.life = s.maxLife;
    s.r = r; s.g = g; s.b = b;
    s.size = width;
    s.gravity = 0;
    s.vx = 0; s.vy = 0; s.vz = 0;
    return s;
  }

  /**
   * A tree going up. Not an explosion: what happens is the sap boils and the
   * crown comes apart all at once, so it is a sphere of fire and a shower of
   * burning leaves rather than a shockwave.
   */
  treeBurst(x, y, z, height) {
    const crown = y + height * 0.6;
    this.flash(x, crown, z, height * 0.5, 1.0, 0.52, 0.16, 0.2);
    for (let i = 0; i < 30; i++) {
      const a = Math.random() * Math.PI * 2;
      const b = Math.acos(2 * Math.random() - 1);
      const speed = 4 + Math.random() * 11;
      this.ember(x, crown, z, Math.sin(b) * Math.cos(a) * speed, Math.cos(b) * speed * 0.8 + 3, Math.sin(b) * Math.sin(a) * speed,
        0.03 + Math.random() * 0.05, 0.9 + Math.random() * 1.7, 5, 0.34 + Math.random() * 0.3);
    }
    this.air.blast(x, crown, z, 1.5 + height * 0.28);
    this.shake = Math.min(1.2, this.shake + 0.18);
  }

  /**
   * What something heavy being set down throws up: a ring of dust along the
   * ground.
   *
   * @param {number} radius how far it goes
   */
  dust(x, y, z, radius) {
    this.air.dust(x, y, z, radius);
    this.shake = Math.min(2.0, this.shake + 0.5);
  }

  /**
   * Steam out of a cover in the road: white, fast, straight up, spreading as
   * it goes and gone in a second or two. Called every step while it vents,
   * with more of it for a blast.
   */
  steam(x, y, z, strength = 1) { this.air.steam(x, y, z, strength); }

  /**
   * Smoke off something that is not right, grey or near black. The puff is
   * handed back, for whoever wants to give it a push.
   */
  smoke(x, y, z, dark = 0, strength = 1) { return this.air.smoke(x, y, z, dark, strength); }

  /** A cloud of poison: low, slow, sickly green, hanging where it was let out. */
  gas(x, y, z, radius, strength = 1) { this.air.gas(x, y, z, radius, strength); }

  /**
   * Blood off a hit. Dark, heavy, and gone quickly, with a mist that hangs for
   * a moment where the round went in.
   *
   * @param {number} amount a multiplier from the gore settings
   */
  blood(x, y, z, nx, ny, nz, amount = 1) {
    // The ceiling is where the top gore switch lands. Everything under it
    // asks for less and gets exactly what it asked for.
    const k = Math.min(12, amount);
    const n = Math.min(220, Math.round(18 * k));
    for (let i = 0; i < n; i++) {
      const s = this._get();
      s.alive = true;
      // Kind three is blood, and the only reason it is a kind of its own is
      // the blend. Everything else in this pool is drawn additively, which is
      // right for fire and tracers and hopeless for blood: dark red added to a
      // grey street comes out brighter than the street. Blood is drawn over
      // the frame instead, which is why it looks like blood.
      s.kind = 3;
      s.ax = x; s.ay = y; s.az = z;
      const spread = 4.6 * k;
      s.vx = nx * 5.5 + (Math.random() - 0.5) * spread;
      s.vy = ny * 5.5 + (Math.random() - 0.5) * spread + 2.2;
      s.vz = nz * 5.5 + (Math.random() - 0.5) * spread;
      s.gravity = 16;
      s.maxLife = 0.45 + Math.random() * 0.7;
      s.life = s.maxLife;
      s.r = 0.095; s.g = 0.009; s.b = 0.008;
      s.size = 0.03 + Math.random() * 0.06 * k;
      // The comic book: a red you could paint a fire engine with, in drops
      // the size of coins, thrown further and hanging longer.
      if (this.comic) {
        s.r = 0.62; s.g = 0.012; s.b = 0.01;
        s.size *= 1.9;
        s.vx *= 1.25; s.vy = s.vy * 1.3 + 1.5; s.vz *= 1.25;
        s.maxLife *= 1.5; s.life = s.maxLife;
      }
      s.bx = 0; s.by = 0; s.bz = 0;
    }
    // The mist, which is what reads at twenty metres when the drops do not.
    const mist = Math.min(40, Math.round(6 * k));
    for (let i = 0; i < mist; i++) {
      const s = this._get();
      s.alive = true;
      s.kind = 3;
      s.ax = x + (Math.random() - 0.5) * 0.4;
      s.ay = y + (Math.random() - 0.5) * 0.4;
      s.az = z + (Math.random() - 0.5) * 0.4;
      s.vx = nx * 1.6 + (Math.random() - 0.5);
      s.vy = ny * 1.6 + 0.6;
      s.vz = nz * 1.6 + (Math.random() - 0.5);
      s.gravity = 3.0;
      s.maxLife = 0.35 + Math.random() * 0.35;
      s.life = s.maxLife;
      s.r = 0.085; s.g = 0.011; s.b = 0.010;
      s.size = (0.18 + Math.random() * 0.26) * k;
      if (this.comic) { s.r = 0.5; s.g = 0.01; s.b = 0.01; s.size *= 1.4; }
      s.bx = 0; s.by = 0; s.bz = 0;
    }
  }

  /**
   * What is left on the pavement afterwards. Named for what it is rather than
   * for the pool it comes out of, because this class already has a pool and it
   * is the array of particles.
   *
   * What is left on the pavement afterwards. A flat disc rather than a
   * billboard, lying where it landed, spreading a little and then staying put
   * for half a minute. This is the part that makes a street look like
   * something happened in it rather than like something is happening in it.
   *
   * @param {number} y the ground height at that point, not the wound height
   */
  stain(x, y, z, size = 1, seconds = 34) {
    // Pools live for most of a minute, so left alone they would fill the pool
    // and starve the tracers. Past a budget the oldest one is taken for the
    // new one, which is the same ring buffer the blast marks use.
    let live = 0;
    let oldest = null;
    for (const p of this.pool) {
      if (!p.alive || p.kind !== 4 || p.by) continue;
      live++;
      if (!oldest || p.born < oldest.born) oldest = p;
    }
    const s = live >= this.poolBudget && oldest ? oldest : this._get();
    // Ultra comical gore keeps them as long as it keeps the pieces.
    if (this.keep > seconds) seconds = this.keep;
    s.alive = true;
    s.kind = 4;
    s.ax = x; s.ay = y + SURFACE_CLEARANCE; s.az = z;
    s.vx = 0; s.vy = 0; s.vz = 0;
    s.gravity = 0;
    s.maxLife = seconds;
    s.life = seconds;
    s.r = 0.048; s.g = 0.0055; s.b = 0.005;
    s.size = size;
    if (this.comic) { s.r = 0.3; s.g = 0.008; s.b = 0.006; s.size = size * 1.25; }
    // The spread, in bx, and the seed that gives it an edge, in bz. A pool
    // opens out over the first second or so and then stops. by is nought:
    // something other than nought there is a footprint.
    s.bx = 0;
    s.by = 0;
    s.bz = Math.random() * 100;
    s.born = ++this._born;
    return s;
  }

  /**
   * A footprint in blood: the pool's ragged disc drawn long and narrow along
   * the way the foot was pointing, fainter and smaller the further it is from
   * where it was trodden in. by carries the heading, ten up, so that nought
   * still means a pool.
   */
  footprint(x, y, z, yaw, strength = 1, seconds = 30) {
    let live = 0;
    let oldest = null;
    for (const p of this.pool) {
      if (!p.alive || p.kind !== 4 || !p.by) continue;
      live++;
      if (!oldest || p.born < oldest.born) oldest = p;
    }
    const s = live >= MAX_PRINTS && oldest ? oldest : this._get();
    if (this.keep > seconds) seconds = this.keep;
    s.alive = true;
    s.kind = 4;
    s.ax = x; s.ay = y + SURFACE_CLEARANCE; s.az = z;
    s.vx = 0; s.vy = 0; s.vz = 0;
    s.gravity = 0;
    s.maxLife = seconds;
    s.life = seconds;
    const k = 0.45 + 0.55 * Math.max(0, Math.min(1, strength));
    // Fresh and thin, so redder than a pool, which is deep enough to look
    // nearly black.
    s.r = (this.comic ? 0.34 : 0.17) * k; s.g = 0.008 * k; s.b = 0.006 * k;
    s.size = 0.15 * (0.75 + 0.25 * k);
    s.bx = 1;
    s.by = yaw + 10;
    s.bz = Math.random() * 100;
    s.born = ++this._born;
    return s;
  }

  /** What is lying on the street: pools and footprints, as two counts. */
  get stains() {
    let pools = 0, prints = 0;
    for (const p of this.pool) if (p.alive && p.kind === 4) { if (p.by) prints++; else pools++; }
    return { pools, prints };
  }

  /**
   * Take a share of the pools and footprints off the street, the oldest
   * first, for a machine that is struggling.
   * @returns {number} how many went
   */
  trimStains(share = 0.5) {
    const lying = this.pool.filter((p) => p.alive && p.kind === 4).sort((a, b) => a.born - b.born);
    const n = Math.ceil(lying.length * share);
    for (let i = 0; i < n; i++) lying[i].alive = false;
    return n;
  }

  /** One drop falling off something in flight. */
  drip(x, y, z) {
    const s = this._get();
    s.alive = true;
    s.kind = 3;
    s.ax = x; s.ay = y; s.az = z;
    s.vx = (Math.random() - 0.5) * 0.8;
    s.vy = -0.4;
    s.vz = (Math.random() - 0.5) * 0.8;
    s.gravity = 14;
    s.maxLife = 0.5 + Math.random() * 0.5;
    s.life = s.maxLife;
    s.r = 0.09; s.g = 0.009; s.b = 0.008;
    if (this.comic) { s.r = 0.6; s.g = 0.012; s.b = 0.01; s.size = (s.size || 0.05) * 1.8; }
    s.size = 0.026 + Math.random() * 0.022;
    s.bx = 0; s.by = 0; s.bz = 0;
  }

  /** A drone coming apart. */
  explode(x, y, z) {
    this.flash(x, y, z, 2.4, 1.0, 0.55, 0.2, 0.18);
    this.flash(x, y, z, 1.1, 1.0, 0.86, 0.6, 0.10);
    for (let i = 0; i < 22; i++) {
      this.ember(x, y, z, (Math.random() - 0.5) * 13, (Math.random() - 0.5) * 13 + 2, (Math.random() - 0.5) * 13,
        0.02 + Math.random() * 0.035, 0.5 + Math.random() * 1.1, 11, 0.42 + Math.random() * 0.3);
    }
    this.air.burst(x, y, z, 1.7);
    this.shake = Math.min(1, this.shake + 0.22);
  }

  /**
   * A piece of a house meeting the street: what was in its walls goes out from
   * under it along the ground, the faster the harder it came down.
   */
  crush(x, y, z, size, speed, n = 6) { this.air.crush(x, y, z, size, speed, n); }

  /** What trails behind a piece that is falling, or runs out of a crack. */
  crumble(x, y, z, size, vy = -1) { this.air.crumble(x, y, z, size, vy); }

  /** A room blown out of a front: its dust comes out ahead of everything else. */
  breach(x, y, z, nx, nz, size) { this.air.breach(x, y, z, nx, nz, size); }

  update(dt) {
    this.shake = Math.max(0, this.shake - dt * 2.6);
    this.air.update(dt);
    for (const s of this.pool) {
      if (!s.alive) continue;
      s.life -= dt;
      if (s.life <= 0) { s.alive = false; continue; }
      if (s.kind === 1 || s.kind === 3) {
        s.vy -= s.gravity * dt;
        s.ax += s.vx * dt;
        s.ay += s.vy * dt;
        s.az += s.vz * dt;
        s.vx *= Math.max(0, 1 - 2.2 * dt);
        s.vz *= Math.max(0, 1 - 2.2 * dt);
      } else if (s.kind === 5) {
        // A beam is redrawn by whoever owns it; it does not drift.
      } else if (s.kind === 4) {
        // A pool opens out and then stops. bx carries how far it has got.
        s.bx = Math.min(1, s.bx + dt * 1.6);
      }
    }
  }

  get list() { return this.pool; }
}
