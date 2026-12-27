// The pieces, when the cheat menu says a killing hit should take somebody
// apart rather than lay them down.
//
// A gib is a rigid chunk with a velocity and a spin, and it is the same kind
// of object the grenades are: it asks the world what is in the way rather than
// being told. It asks less often, though. A raycast per chunk per frame with
// forty chunks in the air is a cost nothing here can justify, so a chunk
// collides against walls only while it is still moving fast, and against the
// ground height field for the rest of its life. The visible difference is that
// a chunk that has already come to rest will not be stopped by a wall it is
// sliding into, and the invisible difference is about half a millisecond a
// frame.

// Room for the overkill setting, which puts two bursts and a skeleton into
// the air for one kill. Two hundred and fifty six chunks is one instanced
// draw and a few kilobytes, and the walls are only asked about while a chunk
// is moving fast, which it is for a fraction of its life.
// Ultra comical gore throws half a pool's worth of the old size at a kill
// and asks for the pieces to stay where they land, so the pool is six times
// what it was: a street can hold three of those kills and their leftovers.
const MAX = 1536;
// The highest gore multiplier anything here listens to: the overkill setting.
// Ultra comical gore goes higher, but in blood: a burst past this many
// pieces is a burst nobody can count, and a pool emptied by one kill.
const TOP = 12;

/** How much of each kind a body is made of, by the part id the shader reads. */
const PARTS = [
  19, 19, 19, 19, 19,   // flesh, most of it
  20, 20,               // the pale pieces
  4, 4,                 // cloth
  6,                    // webbing and boots
  5,                    // helmet
  7,                    // what they were carrying
];

/** Pieces of sheet metal are this number and which of SHEETS in coaches.js they are painted. */
export const SCRAP = 140;
/** And a wheel is this one. */
export const WHEEL = 170;

class Gib {
  constructor() { this.alive = false; }
}

export class Gibs {
  /** @param {object} world for the ground height and the wall raycast */
  constructor(world) {
    this.world = world;
    this.pool = [];
    for (let i = 0; i < MAX; i++) this.pool.push(new Gib());
    this.active = [];
    this._born = 0;
    // Set by the game layer when blood is switched on: fn(x, y, z) for a drop
    // coming off something in flight, and fn(x, y, z, size) for what is left
    // where one of them stops.
    this.onDrip = null;
    this.onPool = null;
    // A piece of somebody hitting the street for the first time: fn(piece,
    // speed), for the splat.
    this.onLand = null;
    // How far the street one sees is over the ground the game has there: fn(x, z).
    this.over = null;
    // How long a piece of somebody lies there once it has stopped, in
    // seconds; nought is as long as it always has.
    this.keep = 0;
  }

  /**
   * Take some of what is lying still off the street, the oldest first: a
   * share of the pieces of people, for a machine that is struggling.
   * @returns {number} how many went
   */
  trim(share = 0.5) {
    const lying = this.active.filter((g) => g.resting && g.body).sort((a, b) => a.born - b.born);
    const n = Math.ceil(lying.length * share);
    for (let i = 0; i < n; i++) this._remove(lying[i]);
    return n;
  }

  clear() {
    for (const g of this.pool) g.alive = false;
    this.active.length = 0;
  }

  _free() {
    for (const g of this.pool) if (!g.alive) return g;
    // Everything is in the air: take the oldest, which is the one nearest to
    // fading out anyway.
    let worst = this.active[0];
    for (const g of this.active) if (g.life < worst.life) worst = g;
    this._remove(worst);
    return worst;
  }

  _remove(g) {
    g.alive = false;
    const i = this.active.indexOf(g);
    if (i >= 0) this.active.splice(i, 1);
  }

  /**
   * Somebody coming apart.
   *
   * @param {number} x @param {number} y feet height @param {number} z
   * @param {object} dir the direction the hit came from, as a unit vector; the
   *   pieces go with it, which is what makes a shot from behind look like one
   * @param {number} scale the gore multiplier: how many pieces, how far
   * @param {number} lift extra metres a second straight up, for a burst meant
   *   to rain down rather than skid along the street
   * @returns {number} how many chunks it actually made
   */
  /**
   * What a hit knocks out of the wall it hit, at the wall and going the way
   * the wall faces.
   *
   * A collapse and an impact are not the same event and were being drawn as
   * one. A storey coming away falls, so its chunks start at the line the
   * building broke at and gravity does the rest, which is what rubble() does.
   * A rocket into a shopfront throws the shopfront into the street, and
   * putting those chunks on the break line meant they appeared at roof height
   * and rained down on you: the pieces came from above, which is nothing like
   * what a hit at eye level looks like. These start on the surface, go out
   * along its normal with the blast behind them, and are small and short
   * lived, because what comes off a wall is facing and render, not masonry.
   *
   * @param {number} x @param {number} y @param {number} z on the surface
   * @param {number} nx @param {number} ny @param {number} nz its normal
   * @param {number} count how many pieces
   * @param {number} force 0 to 1, how hard it was hit
   * @returns {number} how many chunks it made
   */
  spall(x, y, z, nx, ny, nz, count = 4, force = 1, part = null, size = 1) {
    const n = Math.min(MAX, count);
    // A frame to spread them in: two directions across the face, so the
    // pieces leave in a cone off the wall rather than along one line.
    const up = Math.abs(ny) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const tx = up[1] * nz - up[2] * ny;
    const ty = up[2] * nx - up[0] * nz;
    const tz = up[0] * ny - up[1] * nx;
    const bx = ny * tz - nz * ty;
    const by = nz * tx - nx * tz;
    const bz = nx * ty - ny * tx;
    for (let i = 0; i < n; i++) {
      const g = this._free();
      g.alive = true;
      // Spread over the patch the blast took off, a metre or so of wall.
      const u = (Math.random() - 0.5) * 2.2;
      const v = (Math.random() - 0.5) * 2.2;
      g.x = x + nx * 0.25 + tx * u + bx * v;
      g.y = y + ny * 0.25 + ty * u + by * v;
      g.z = z + nz * 0.25 + tz * u + bz * v;
      const out = (3.5 + Math.random() * 7.5) * force;
      const spread = 0.35;
      g.vx = nx * out + (tx * (Math.random() - 0.5) + bx * (Math.random() - 0.5)) * out * spread;
      g.vy = ny * out + (ty * (Math.random() - 0.5) + by * (Math.random() - 0.5)) * out * spread
        + 1.2 + Math.random() * 2.6;
      g.vz = nz * out + (tz * (Math.random() - 0.5) + bz * (Math.random() - 0.5)) * out * spread;
      g.yaw = Math.random() * 6.28;
      g.pitch = Math.random() * 6.28;
      g.roll = Math.random() * 6.28;
      g.spinY = (Math.random() - 0.5) * 16;
      g.spinX = (Math.random() - 0.5) * 16;
      g.spinZ = (Math.random() - 0.5) * 16;
      g.scale = (0.5 + Math.random() * 1.2) * size;
      // Facing and render, unless it is something else coming off: a bumper
      // is dark metal.
      g.part = part ?? (Math.random() < 0.72 ? 21 : 22);
      g.maxLife = 9 + Math.random() * 8;
      g.life = g.maxLife;
      g.resting = false;
      g.body = false;
      g.dripAt = 0;
      g.wet = false;
      g.mass = 1.4 + g.scale;
      g.heap = null;
      g.wide = 0;
      this.active.push(g);
    }
    return n;
  }

  /**
   * A building coming down. The same chunks, made of concrete and brick
   * instead, thrown outward along the ground rather than up: a wall falls
   * into the street, it does not go into the air.
   *
   * @param {number} radius the collapse radius, which sets how far they go
   * @returns {number} how many chunks it made
   */
  rubble(x, y, z, radius, count = 22, fallHeight = 0) {
    const n = Math.min(MAX, count);
    for (let i = 0; i < n; i++) {
      const g = this._free();
      g.alive = true;
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * radius * 0.75;
      g.x = x + Math.cos(a) * r;
      g.z = z + Math.sin(a) * r;
      // It comes off the line the building broke at, and off a band of that
      // line rather than a single height, so a storey coming away drops from
      // where the storey was.
      g.y = y - Math.random() * Math.max(1, fallHeight);
      // Masonry does not launch. It tips off the edge and falls, so the
      // outward speed is small and most of what happens is gravity.
      const out = 0.8 + Math.random() * 3.4;
      g.vx = Math.cos(a) * out;
      g.vy = -0.5 + Math.random() * 2.0;
      g.vz = Math.sin(a) * out;
      g.yaw = Math.random() * 6.28;
      g.pitch = Math.random() * 6.28;
      g.roll = Math.random() * 6.28;
      g.spinY = (Math.random() - 0.5) * 7;
      g.spinX = (Math.random() - 0.5) * 7;
      g.spinZ = (Math.random() - 0.5) * 7;
      // Mostly small, a few large: a heap is gravel and fist sized lumps with
      // the odd piece of floor in it, not thirty stones the same size.
      g.scale = 0.8 + Math.pow(Math.random(), 2.2) * 5.2;
      g.part = Math.random() < 0.72 ? 21 : 22;
      g.maxLife = 26 + Math.random() * 20;
      g.life = g.maxLife;
      g.resting = false;
      g.body = false;
      g.dripAt = 0;
      g.wet = false;
      // Heavier than a piece of somebody: it hardly bounces, it slides less,
      // and it takes the spin out of itself the moment it lands.
      g.mass = 2.2 + g.scale;
      g.heap = { x, z, radius };
      g.wide = 0;
      this.active.push(g);
    }
    return n;
  }

  /**
   * What flies off something made of sheet metal when it goes up: pieces of
   * its bodywork, thrown out and up rather than let fall, most of them the
   * size of a hand and one or two of half a door. The air gets hold of them,
   * so they are fast at first and then come down turning over.
   *
   * @param {number} paint which of SHEETS in coaches.js
   * @returns {number} how many pieces it made
   */
  scrap(x, y, z, paint, count = 16, force = 1) {
    const n = Math.min(MAX, count);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, out = (3 + Math.random() * 9) * force;
      const g = this._metal(SCRAP + paint, x + Math.cos(a) * 0.7, y + (Math.random() - 0.3) * 0.7, z + Math.sin(a) * 0.7,
        Math.cos(a) * out, (3 + Math.random() * 7) * force, Math.sin(a) * out, 0.35 + Math.pow(Math.random(), 2.6) * 1.35, 16, 0.24);
      g.shape = i % 3;
    }
    return n;
  }

  /** A bumper that has been driven off: most of it in one piece, along the car it was on. */
  bumper(x, y, z, paint, way, yaw) {
    const a = Math.atan2(way.z, way.x);
    for (let i = 0; i < 3; i++) {
      const b = a + (Math.random() - 0.5) * (i ? 1.6 : 0.5), out = 1.5 + Math.random() * 2;
      const g = this._metal(SCRAP + paint, x, y, z, Math.cos(b) * out, 1 + Math.random() * 1.5, Math.sin(b) * out, i ? 0.4 + Math.random() * 0.3 : 2.0, i ? 12 : 3, i ? 0.24 : 0.07);
      g.shape = 1;
      if (!i) { g.yaw = yaw; g.pitch = 0; g.roll = 0; }
    }
  }

  /** A wheel that has come off: it flies, lands on its tread and lies down where it stops. */
  wheel(x, y, z, vx, vy, vz) {
    const g = this._metal(WHEEL, x, y, z, vx, vy, vz, 1, 7, 0.32);
    // Its axle is across the way it goes, so it turns over the road and not over its rim.
    g.yaw = Math.atan2(-vz, vx); g.pitch = Math.PI / 2; g.roll = 0;
    g.spinY = (Math.random() - 0.5) * 2; g.spinX *= 0.2; g.spinZ = 0;
    return g;
  }

  /** One of either. wide is how far it reaches when it stands on its edge. */
  _metal(part, x, y, z, vx, vy, vz, scale, spin, wide) {
    const g = this._free();
    g.alive = true;
    g.x = x; g.y = y; g.z = z;
    g.vx = vx; g.vy = vy; g.vz = vz;
    g.yaw = Math.random() * 6.28; g.pitch = Math.random() * 6.28; g.roll = Math.random() * 6.28;
    g.spinY = (Math.random() - 0.5) * spin; g.spinX = (Math.random() - 0.5) * spin; g.spinZ = (Math.random() - 0.5) * spin;
    g.scale = scale;
    g.part = part;
    g.shape = 0;
    g.maxLife = 28 + Math.random() * 18;
    g.life = g.maxLife;
    g.resting = false;
    g.body = false;
    g.dripAt = 0;
    g.wet = false;
    g.mass = 1.3;
    g.heap = null;
    g.wide = wide * scale;
    this.active.push(g);
    return g;
  }

  /**
   * Bones. What is left of somebody who has been burnt down to them and is
   * then shot, or who has stood there long enough to come apart on his own.
   * Bigger pieces than a gib burst, lighter, nothing wet about them, and no
   * blood: there is none left in a skeleton.
   *
   * @returns {number} how many pieces went up
   */
  bones(x, y, z, dir, scale = 1) {
    const n = Math.min(MAX, Math.round(11 * Math.min(TOP, scale)));
    const push = 1 + 0.3 * Math.min(7.5, scale);
    for (let i = 0; i < n; i++) {
      const g = this._free();
      g.alive = true;
      const up = 0.2 + Math.random() * 1.6;
      g.x = x + (Math.random() - 0.5) * 0.5;
      g.y = y + up;
      g.z = z + (Math.random() - 0.5) * 0.5;
      const a = Math.random() * Math.PI * 2;
      const b = Math.acos(2 * Math.random() - 1);
      const speed = (2.0 + Math.random() * 5.5) * push;
      g.vx = Math.sin(b) * Math.cos(a) * speed + (dir ? dir.x : 0) * 3.4 * push;
      g.vy = Math.cos(b) * speed * 0.65 + 3.2 + Math.random() * 2.6;
      g.vz = Math.sin(b) * Math.sin(a) * speed + (dir ? dir.z : 0) * 3.4 * push;
      g.yaw = Math.random() * 6.28;
      g.pitch = Math.random() * 6.28;
      g.roll = Math.random() * 6.28;
      g.spinY = (Math.random() - 0.5) * 18;
      g.spinX = (Math.random() - 0.5) * 18;
      g.spinZ = (Math.random() - 0.5) * 18;
      g.scale = 0.7 + Math.random() * 1.1;
      // Mostly bone, with the odd pale scrap of what he was wearing.
      g.part = Math.random() < 0.82 ? 23 : 20;
      g.maxLife = 14 + Math.random() * 8;
      g.life = g.maxLife;
      g.resting = false;
      g.body = true; g.landed = false; g.born = ++this._born;
      g.mass = 0.8;
      g.heap = null;
      g.wide = 0;
      g.dripAt = 0;
      g.wet = false;
      this.active.push(g);
    }
    return n;
  }

  burst(x, y, z, dir, scale = 1, lift = 0) {
    // Sixteen pieces a point of scale. The throw stops growing at the top of
    // the ordinary switches, because past that a piece leaves the district;
    // what the overkill setting adds is the count and the lift, which sends
    // them up so they come back down on you.
    const n = Math.min(MAX, Math.round(16 * Math.min(TOP, scale)));
    const push = 1 + 0.35 * Math.min(7.5, scale);
    for (let i = 0; i < n; i++) {
      const g = this._free();
      g.alive = true;
      // Spread over the height of a body rather than out of one point, or the
      // whole burst looks like it came from their belt.
      const up = 0.25 + Math.random() * 1.5;
      g.x = x + (Math.random() - 0.5) * 0.4;
      g.y = y + up;
      g.z = z + (Math.random() - 0.5) * 0.4;
      const a = Math.random() * Math.PI * 2;
      const b = Math.acos(2 * Math.random() - 1);
      const speed = (2.5 + Math.random() * 6.5) * push;
      g.vx = Math.sin(b) * Math.cos(a) * speed + (dir ? dir.x : 0) * 4 * push;
      g.vy = Math.cos(b) * speed * 0.7 + 3.5 + Math.random() * 3 + lift * (0.6 + Math.random() * 0.8);
      g.vz = Math.sin(b) * Math.sin(a) * speed + (dir ? dir.z : 0) * 4 * push;
      g.yaw = Math.random() * 6.28;
      g.pitch = Math.random() * 6.28;
      g.roll = Math.random() * 6.28;
      g.spinY = (Math.random() - 0.5) * 22;
      g.spinX = (Math.random() - 0.5) * 22;
      g.spinZ = (Math.random() - 0.5) * 22;
      g.scale = 0.55 + Math.random() * 0.85;
      g.part = PARTS[(Math.random() * PARTS.length) | 0];
      g.maxLife = 9 + Math.random() * 5;
      g.life = g.maxLife;
      g.resting = false;
      g.body = true; g.landed = false; g.born = ++this._born;
      g.mass = 1;
      g.heap = null;
      g.wide = 0;
      g.dripAt = 0;
      g.wet = g.part === 19 || g.part === 20;
      this.active.push(g);
    }
    return n;
  }

  update(dt) {
    const w = this.world;
    for (let i = this.active.length - 1; i >= 0; i--) {
      const g = this.active[i];
      g.life -= dt;
      if (g.life <= 0) { this._remove(g); continue; }
      if (g.resting) continue;

      g.vy -= 22 * dt;
      // A sheet of metal has the air against it, all the more the faster it goes.
      if (g.wide && g.part !== WHEEL) { const k = 1 - Math.min(0.5, 0.045 * Math.hypot(g.vx, g.vy, g.vz) / (0.6 + g.scale) * dt * 2); g.vx *= k; g.vy *= k; g.vz *= k; }
      g.yaw += g.spinY * dt;
      g.pitch += g.spinX * dt;
      g.roll += g.spinZ * dt;

      // A wet piece leaves a trail behind it, on a timer rather than every
      // frame, so the rate does not change with the frame rate.
      if (g.wet && this.onDrip) {
        g.dripAt -= dt;
        if (g.dripAt <= 0) {
          g.dripAt = 0.035 + Math.random() * 0.05;
          this.onDrip(g.x, g.y, g.z);
        }
      }

      const speed = Math.hypot(g.vx, g.vy, g.vz);
      // Walls, but only while it is still worth asking. Below six metres a
      // second a chunk is tumbling to a stop and the ground is the only thing
      // it is going to meet.
      if (speed > 6) {
        const d = 1 / speed;
        const hit = w.raycast(g.x, g.y, g.z, g.vx * d, g.vy * d, g.vz * d, speed * dt + 0.12);
        if (hit && hit.kind !== 'ground') {
          const dot = g.vx * hit.nx + g.vy * hit.ny + g.vz * hit.nz;
          g.vx -= 2 * dot * hit.nx; g.vy -= 2 * dot * hit.ny; g.vz -= 2 * dot * hit.nz;
          g.vx *= 0.3; g.vy *= 0.3; g.vz *= 0.3;
          g.x = hit.x + hit.nx * 0.08;
          g.y = hit.y + hit.ny * 0.08;
          g.z = hit.z + hit.nz * 0.08;
          // Something that hits a wall at speed leaves most of itself on it.
          g.spinY *= 0.4; g.spinX *= 0.4; g.spinZ *= 0.4;
          continue;
        }
      }

      g.x += g.vx * dt;
      g.y += g.vy * dt;
      g.z += g.vz * dt;

      // What it comes to rest on. Over the middle of a collapse that is the
      // heap, not the street: pieces pile up where the building was and thin
      // out towards the edge of it, which is the shape rubble actually makes
      // and the one the geometry underneath has taken too.
      const floor = w.groundHeight(g.x, g.z);
      let rest = floor + 0.08 * g.scale;
      // On the pavement one sees, or what is flat would lie in it.
      if (this.over && g.y < rest + 0.6) rest += this.over(g.x, g.z);
      // What is flat reaches further down the more it stands on its edge.
      if (g.wide) { const up = Math.cos(g.roll) * Math.cos(g.pitch); rest += Math.max(0, g.wide - 0.08 * g.scale) * Math.sqrt(1 - up * up); }
      if (g.heap) {
        const d = Math.hypot(g.x - g.heap.x, g.z - g.heap.z);
        const k = Math.max(0, 1 - d / Math.max(1, g.heap.radius));
        rest += Math.min(3.5, g.heap.radius * 0.07) * k * k;
      }
      if (g.y <= rest) {
        // The first time a piece of somebody meets the street, for the splat.
        if (g.body && !g.landed) {
          g.landed = true;
          if (this.onLand) this.onLand(g, -g.vy);
        }
        g.y = rest;
        // Restitution falls with mass: a lump of concrete lands once and
        // stays, a piece of somebody skips.
        // A wheel on its tread is another matter: it jumps, and rolls on.
        const bounceAt = -1.2 * g.mass, rolls = g.part === WHEEL && Math.abs(Math.cos(g.pitch)) < 0.6;
        if (g.vy < bounceAt) {
          g.vy = -g.vy * (rolls ? 0.42 : 0.22 / g.mass);
          const kept = rolls ? 0.85 : 0.5;
          g.vx *= kept; g.vz *= kept;
          g.spinY *= 0.5; g.spinX *= 0.3; g.spinZ *= 0.3;
          if (rolls) this._rolls(g);
        } else {
          g.vy = 0;
          // Rolling, then friction: whatever is still sliding turns as it
          // goes, and the turn is what takes the rest of the speed out.
          const slide = Math.hypot(g.vx, g.vz);
          if (rolls && slide > 1.2) {
            const k = Math.max(0, 1 - 0.7 * dt);
            g.vx *= k; g.vz *= k;
            this._rolls(g);
            continue;
          }
          if (slide > 0.4) {
            const radius = Math.max(0.1, 0.12 * g.scale);
            g.spinX = (g.vz / radius) * 0.35;
            g.spinZ = (-g.vx / radius) * 0.35;
            g.pitch += g.spinX * dt;
            g.roll += g.spinZ * dt;
          }
          const drag = Math.max(0, 1 - (5 + g.mass * 2.5) * dt);
          g.vx *= drag;
          g.vz *= drag;
          g.spinX *= Math.max(0, 1 - 9 * dt);
          g.spinZ *= Math.max(0, 1 - 9 * dt);
          g.spinY *= Math.max(0, 1 - 6 * dt);
          if (g.wide && slide < 1.2) {
            // What is flat falls over onto whichever side is nearer.
            const k = 1 - Math.exp(-7 * dt);
            let left = 0;
            for (const turn of ['pitch', 'roll']) { const by = Math.round(g[turn] / Math.PI) * Math.PI - g[turn]; g[turn] += by * k; left += Math.abs(by); }
            g.y = rest;
            if (left > 0.06) continue;
          }
          if (slide < 0.25) {
            // Lie flat where it stopped, rather than standing on a corner.
            g.resting = true;
            if (!g.wide) { g.pitch = 0; g.roll = 0; }
            // And with ultra comical gore it stays there.
            if (g.body && this.keep > 0) { g.life = this.keep; g.maxLife = this.keep; }
            // Not every piece leaves one, or a burst paints the whole
            // square rather than marking where the pieces came to rest.
            if (g.wet && this.onPool && Math.random() < 0.34) {
              this.onPool(g.x, floor, g.z, 0.16 + g.scale * 0.2);
            }
          }
        }
      }
    }
  }

  /** The road turns a wheel as fast as it goes, with its axle across the way it goes. */
  _rolls(g) {
    g.yaw = Math.atan2(-g.vz, g.vx);
    g.spinX = g.spinY = 0;
    g.spinZ = -Math.hypot(g.vx, g.vz) / g.wide;
  }

  get count() { return this.active.length; }
}
