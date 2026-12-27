// The city coming apart.
//
// Until now a collapse was a circle: a list of up to sixteen of them, and the
// vertex shader pulled down whatever stood inside. This is the other way
// round. A blast is worked out against the rooms it reaches (lattice.js), the
// ones it breaks are gone, and then the house is asked what still holds. What
// nothing holds comes down as what it is (falling.js), what carries more than
// it was built for gives a little later and may take more with it, and a tower
// that has lost its foot on one side goes over to that side. What has gone is
// cut out of the tiles (cut.js) and lies in the street as rubble (heap.js),
// all of it kept as what has happened and not as changed bytes, so a street
// can be put back, or brought back when its district is fetched again.
//
// Holes in the ground are still a short list of circles. The shader bends the
// street for as long as one is being dug, and then it is cut into the tile.
//
// The numbers and where they come from are in docs/PLAN.md, phase 157.

import { MAT, VERTEX_STRIDE } from '../shared/constants.js';
import { CRATER_RIM, CRATER_RIM_OUT, craterProfile } from '../shared/crater.js';
import { CELL, GONE, SKIN, SOLID, Lattice } from './lattice.js';
import { BREAK, Cutter, Sink, chance } from './cut.js';
import { Heaps, LEAVES } from './heap.js';
import { dig, edgeFor, fineGround } from './ground.js';
import { Falling } from './falling.js';

export const DEMO = {
  // A blast this wide does not go from room to room: it takes the street.
  bigBlast: 60,
  // How much of its radius is laid flat, and how far out it reaches at all.
  flat: 0.66, reach: 0.86,
  // How fast the front of it runs, metres a second. Sound in air is 343 and a
  // shock is faster, but slower than either is what can be seen.
  front: 210,
  // How late a piece of what it takes may still set off, seconds. They are cut a
  // few a frame, and by then nobody can see where one has come from.
  late: 0.5,

  // A hit narrower than this many metres spends most of itself on a dent, by
  // how much narrower it is: a room of brick takes a magazine and a half.
  dent: 4,
  // How a blast fades on its way out: 1 is a straight line down to nothing at
  // its edge. The pressure of a real one goes much faster than that close in
  // and slower further off, and at two a rocket opens the rooms it hit and
  // its neighbours only feel it.
  fade: 2,
  // How far in from its walls the heart of a room begins, metres.
  heart: 0.8,
  // What each room in between leaves of a blast.
  shelter: 0.55,

  // How far inside a hole the middle of a room has to be for it to be gone.
  inside: 1.4,

  // How long what carries too much holds out, in seconds.
  creak: [0.45, 2.6],
  // How long what has lost its hold still hangs there.
  hang: [0.05, 0.22],

  // Milliseconds a frame for cutting rooms out as bodies, for blasts that
  // wait their turn, and for putting tiles together again, and how many
  // places of a heap are looked at a frame while it slides.
  cutting: 4, striking: 6, composing: 6, laying: 3, sliding: 400,
  // And how long a tile then stays as it is while more comes down on it:
  // seconds for every millisecond it took, and no longer than the second.
  pause: [0.006, 0.25],

  // The craters. The radius is a share of the blast with a floor under it,
  // the depth a share of the radius, and a warhead's hole is a fraction of
  // what it knocks down: see the shape in src/shared/crater.js.
  craterFrom: 7, craterOfBlast: 0.21, minCraterRadius: 4.5, maxCraterRadius: 38,
  craterDepth: 0.38, maxCraterDepth: 11,
  rim: CRATER_RIM, rimOut: CRATER_RIM_OUT,
  // How long one takes to be dug, and so much more a metre of depth: no faster
  // than somebody standing in it can go down with it.
  digTime: 0.35, digPerMetre: 0.2,
  // How long one that is done stays a circle in the shader before it is cut
  // into the tile, and how many there can be at once.
  settle: 1.2, maxSites: 16,
};

/** What the ground does at a point round a hole, metres to add to it. */
export function craterAt(x, z, site, level = 1) { return craterProfile(x, z, site, level); }

/** The few numbers that say what a finished hole looks like. */
export function scarOf(site) {
  return { x: site.x, y: site.y, z: site.z, radius: site.radius, level: site.level, craterRadius: site.craterRadius, depth: site.depth };
}

const clampTo = (v, a, b) => Math.max(a, Math.min(b, v));
/** The largest number that goes into both. */
const common = (a, b) => (b ? common(b, a % b) : a);

export class Demolition {
  /**
   * @param {object} world the streamed city
   * @param {(x,y,z)=>boolean} isShielded under the memorial's force field,
   *   where nothing comes down and nothing is dug, whatever went off outside
   */
  constructor(world, isShielded) {
    this.world = world;
    this.isShielded = isShielded || (() => false);
    this.inField = () => false;
    /** Whether a finished hole may not be cut into the ground yet. */
    this.holdBake = null;
    this.lattice = new Lattice(world);
    this.cutter = new Cutter(world, this.lattice);
    this.heaps = new Heaps(world);
    this.heaps.open = (x, z) => this._bare(x, z);
    world.heaps = this.heaps;
    this.falling = new Falling(world, this.lattice, this.cutter, this.heaps);
    this.falling.onRoom = (c, k, blow, b) => this._fellOn(c, k, blow, b);
    this.falling.onGround = (x, y, z, volume, speed, b) => { if (this.onLand) this.onLand(x, y, z, volume, speed, b); };
    this.random = Math.random;
    this.sites = [];            // holes being dug
    this.queue = [];            // blasts that wait their turn
    this.storms = [];           // warheads on their way out across the city
    this.events = [];           // what has lost its hold and goes in a moment
    this.creaks = new Map();    // rooms that carry too much, and how long they still do
    this.later = [];            // what comes to pass in a moment: {t, fn}
    this.doomed = new Map();    // column -> a bit a storey that is on its way
    this.dirty = new Set();     // tiles to be put together again
    this.seeds = new Set();     // columns whose neighbours have to be asked again
    this.laid = new Map();      // tile -> when its litter was last drawn
    this.pause = new Map();     // tile -> until when it stays as it was last put together
    this.damage = new Map();    // column key -> what it has taken in all
    this.clock = 0;
    this.spent = 0;
    this.baked = 0;             // how many holes have been cut into the ground
    this.gone = 0;              // rooms that have gone since what lay on them was looked at
    /** How finely heaps are drawn: corners to two metres, and lumps to a square. */
    this.detail = { fine: 2, lumps: 1 };
    /** Where somebody is looking from, so the near things are done first. */
    this.eye = { x: 0, z: 0 };
    /** The card: src/render/wreck.js, or nothing in the tests. */
    this.card = null;
    this._sink = new Sink(0, 0, 0, 1024);
    this._litter = new Sink(0, 0, 0, 4096);
    this.laying = null;         // the heap that is being drawn, as far as it is

    this.enabled = true;
    // The two switches from the cheat menu.
    this.buildings = true;
    this.ground = true;

    // What the game hangs on it.
    this.onBaked = null;        // fn(tiles) these have been put together again
    this.onScar = null;         // fn(scar) a hole is done and wants remembering
    this.onCollapse = null;     // fn({x, y, z, radius, height, rooms, over}) something comes down
    this.onBreak = null;        // fn(x, y, z, nx, nz, kind, size) a room was knocked out
    this.onLand = null;         // fn(x, y, z, cubic metres, speed, body) something has come down
    this.onCreak = null;        // fn(x, y, z, rooms) something is about to
    this.onOver = null;         // fn(x, y, z, height) a post has gone over
  }

  /** What draws the bodies and the litter. */
  attach(card, most = 512) { this.card = card; this.falling.card = card; this.falling.most = most; }

  /** The whole city back as it was built. */
  reset() {
    const was = new Set([...this.cutter.touched.keys(), ...this.cutter.crushed.keys(), ...this.cutter.moved.keys(), ...this.laid.keys(), ...this.heaps.tiles.keys()]);
    for (let t = 0; t < this.world.tiles.length; t++) if (this.world.tiles[t] && (this.world.tiles[t].ground || this.world.tiles[t].mesh)) was.add(t);
    this.falling.clear();
    this.laying = null;
    this.sites.length = this.queue.length = this.storms.length = this.events.length = this.later.length = 0;
    for (const m of [this.creaks, this.doomed, this.dirty, this.seeds, this.laid, this.pause, this.damage]) m.clear();
    this.cutter.clear();
    this.heaps.clear();
    this.lattice.clear();
    this.baked = this.gone = 0;
    this.world.collisionCache.clear();
    this.world.heightCache.clear();
    this.world.clearCraters();
    if (this.card) this.card.clear();
    const back = [];
    for (const t of was) {
      const rec = this.world.tiles[t];
      if (!rec) continue;
      if (rec.mesh || rec.ground) back.push(t);
      rec.mesh = null; rec.ground = null;
    }
    if (back.length && this.onBaked) this.onBaked(back);
  }

  /** Whether anything is still on its way. */
  get busy() {
    return this.falling.count > 0 || this.events.length > 0 || this.queue.length > 0 || this.storms.length > 0
      || this.later.length > 0 || this.creaks.size > 0 || this.sites.length > 0 || this.dirty.size > 0 || this.seeds.size > 0 || this.gone > 0 || this.heaps.sliding;
  }

  /** How many holes the shader has to bend the street for. */
  get count() { return this.sites.length; }

  // --- a blast --------------------------------------------------------------

  /**
   * Something goes off, or hits.
   *
   * @param {number} radius how far it reaches
   * @param {number} damage what it does in the middle; a rocket does 150
   * @param {boolean} crater whether it digs
   * @param {number} punch a hole this wide in whatever wall is still there
   * @returns {Array} the holes and the collapses that came of it at once
   */
  blast(x, y, z, radius, damage, crater = true, punch = 0) {
    if (!this.enabled || (!this.buildings && !this.ground)) return [];
    const made = [];
    if (crater && this.ground && radius >= DEMO.craterFrom) {
      const site = this._dig(x, z, radius);
      if (site) made.push(site);
    }
    if (!this.buildings) return made;
    if (radius >= DEMO.bigBlast) { made.push(this._storm(x, y, z, radius, damage)); return made; }
    const job = { x, y, z, radius, damage, punch };
    if (this.queue.length || this.spent > DEMO.striking) {
      // More than there is time for: they take their turn, the least first out.
      this.queue.push(job);
      if (this.queue.length > 90) this.queue.splice(this.queue.reduce((b, q, i, all) => (q.radius * q.damage < all[b].radius * all[b].damage ? i : b), 0), 1);
      return made;
    }
    const e = this._timed(() => this._strike(job));
    if (e) made.push(e);
    return made;
  }

  _timed(fn) {
    const t0 = performance.now(), out = fn();
    this.spent += performance.now() - t0;
    return out;
  }

  /** Where rubble can lie: not in a room that stands, nor under the field. */
  _bare(x, z) {
    if (this.isShielded(x, 0, z)) return false;
    const c = this.lattice.columnAt(x, z);
    return !c || !c.ys || !c.stands(0);
  }

  /** What one blast does to the rooms in its reach. */
  _strike(job) {
    const L = this.lattice, { x, y, z, radius: R } = job;
    L.prepare(x - R - CELL, z - R - CELL, x + R + CELL, z + R + CELL);
    const weak = R < DEMO.dent ? R / DEMO.dent : 1, broken = [], near = new Map();
    // Measured to the heart of a room and not to its nearest corner, or what
    // goes off in the middle of one front would break the next one on each
    // side of it as well.
    const heart = Math.min(DEMO.heart, R * 0.1);
    for (let cz = L.czOf(z - R); cz <= L.czOf(z + R); cz++) {
      for (let cx = L.cxOf(x - R); cx <= L.cxOf(x + R); cx++) {
        const c = L.at(cx, cz);
        if (!c || !c.ys) continue;
        const x0 = L.xOf(cx), z0 = L.zOf(cz);
        if (this.isShielded(x0 + CELL / 2, y, z0 + CELL / 2)) continue;
        const flat = Math.hypot(Math.max(x0 + heart - x, 0, x - x0 - CELL + heart), Math.max(z0 + heart - z, 0, z - z0 - CELL + heart));
        // A room that reaches into the next square with the last of it is as
        // near as the nearer of the two: its front stands there.
        const had = near.get(c);
        if (flat < R && (!had || flat < had[0])) near.set(c, [flat, x0 + CELL / 2, z0 + CELL / 2]);
      }
    }
    for (const [c, [flat, mx, mz]] of near) {
      for (let k = 0; k < c.n; k++) {
        if (!c.stands(k)) continue;
        const up = Math.min(heart, (c.ys[k + 1] - c.ys[k]) * 0.3), d = Math.hypot(flat, Math.max(c.ys[k] + up - y, 0, y - c.ys[k + 1] + up));
        if (d >= R) continue;
        let share = job.damage * (1 - d / R) ** DEMO.fade * weak;
        if (R > DEMO.dent) share *= this._sheltered(x, y, z, mx, (c.ys[k] + c.ys[k + 1]) / 2, mz, c, k);
        if (share > 0.02 && this._hurt(c, k, share)) broken.push([c, k]);
      }
    }
    this._hitThings(x, y, z, R, job.damage);
    if (R >= DEMO.dent) this._shatter((q) => Math.hypot(q.x - x, q.y - y, q.z - z) < (q.big ? 1.6 : 0) + R * Math.min(0.5, job.damage / 300));
    let e = null;
    if (broken.length) e = this._give(broken, { x, y, z, radius: R, damage: job.damage, blown: R >= DEMO.dent });
    if (job.punch > 0) this._pierce(x, y, z, job.punch);
    this._compose();
    return e;
  }

  /** Takes so much off a room. @returns {boolean} whether that was the end of it */
  _hurt(c, k, share) {
    const was = this.lattice.left(c, k);
    c.hp[k] = was - share;
    this.damage.set(c.key, (this.damage.get(c.key) || 0) + share);
    return was > 0 && was - share <= 0;
  }

  /** How much of a blast is left behind the rooms it has to go through. */
  _sheltered(x, y, z, tx, ty, tz, c, k) {
    const L = this.lattice, d = Math.hypot(tx - x, ty - y, tz - z), n = Math.floor(d / 1.6);
    let left = 1, had = null, hadK = -1;
    for (let i = 1; i < n; i++) {
      const f = i / n, q = L.columnAt(x + (tx - x) * f, z + (tz - z) * f);
      if (!q || !q.ys) continue;
      const h = y + (ty - y) * f;
      if (h > q.ys[q.n] || h < q.ys[0]) continue;
      const s = q.storey(h);
      if (q === c && s === k) break;
      if ((q === had && s === hadK) || !q.stands(s)) continue;
      had = q; hadK = s;
      left *= DEMO.shelter;
    }
    return left;
  }

  /**
   * Rooms that have been broken, and everything that comes of it.
   * @param {object} why where it came from; blown if they fly rather than fall
   */
  _give(broken, why) {
    if (!why.blown) return this._loosen(broken, why);
    const L = this.lattice;
    for (const [c, k] of broken) if (L.take(c, k)) this._mark(c);
    this._scatter(broken, why);
    return this._follow(broken.map((q) => q[0]), why);
  }

  _mark(c) {
    this.cutter.mark(c, this.dirty);
    this.gone++;
  }

  /** What still holds, now that these have changed. */
  _follow(columns, why) {
    const L = this.lattice, seeds = new Set();
    for (const c of columns) {
      seeds.add(c);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = L.at(c.cx + dx, c.cz + dz); if (n && n.ys && (n.house === c.house || n.loose)) seeds.add(n); }
    }
    const region = L.about([...seeds]).solve();
    let lost = region.falling().filter(([c, k]) => !this._isDoomed(c, k) && !this._held(c));
    const tip = region.tipping();
    if (tip) {
      const cells = tip.cells.filter(([c, k]) => !this._isDoomed(c, k));
      if (cells.length > 5) {
        const all = new Set(cells.map(([c, k]) => c.key * 64 + k));
        lost = lost.filter(([c, k]) => !all.has(c.key * 64 + k));
        this._loosen(cells, why, tip);
      }
    }
    let creaking = 0;
    for (const s of region.strained()) {
      const id = s.c.key * 64 + s.k;
      if (this.creaks.has(id) || this._isDoomed(s.c, s.k) || this._held(s.c) || creaking > 24) continue;
      const [a, b] = DEMO.creak;
      this.creaks.set(id, { c: s.c, k: s.k, t: (a + (b - a) * this.random()) / Math.min(3, s.over) });
      creaking++;
    }
    if (creaking && this.onCreak) this.onCreak(why.x, why.y, why.z, creaking);
    return lost.length ? this._loosen(lost, why) : null;
  }

  /** Whether the room something lies on is still there, as far as one knows. */
  _holds([key, k]) { const c = this.lattice.cols.get(key); return !c || !c.ys || c.stands(k); }

  /** Pieces that lay somewhere are gone, and the big ones are rubble now. */
  _shatter(which) {
    for (const q of this.falling.sweep(which)) {
      if (q.volume > 0.5) this.heaps.pour(q.x, q.z, q.volume, 2.5, q.stuff);
      if (this.onBreak) this.onBreak(q.x, q.y, q.z, 0, 0, 'rubble', 2.5);
    }
  }

  _held(c) { return this.isShielded(this.lattice.xOf(c.cx) + CELL / 2, c.ground, this.lattice.zOf(c.cz) + CELL / 2); }
  _isDoomed(c, k) { const d = this.doomed.get(c); return !!d && d[k] === 1; }

  /** Rooms that have lost their hold: they hang a moment, are cut out, and go. */
  _loosen(cells, why, tip = null) {
    for (const [c, k] of cells) {
      let d = this.doomed.get(c);
      if (!d) { d = new Uint8Array(c.n); this.doomed.set(c, d); }
      d[k] = 1;
    }
    const [a, b] = DEMO.hang;
    const e = { cells, why, tip, t: a + (b - a) * this.random(), groups: null, at: 0, bodies: [] };
    this.events.push(e);
    return e;
  }

  /** What was knocked out: slabs that fly, and the rest of it at the foot. */
  _scatter(broken, why) {
    const L = this.lattice, r = this.random;
    let told = 0;
    for (const [c, k] of broken) {
      const x = L.xOf(c.cx) + CELL / 2, y = (c.ys[k] + c.ys[k + 1]) / 2, z = L.zOf(c.cz) + CELL / 2;
      let ox = 0, oz = 0;
      if (c.st[k] & SKIN) {
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = L.at(c.cx + dx, c.cz + dz); if (!n || n.house !== c.house) { ox += dx; oz += dz; } }
        const l = Math.hypot(ox, oz) || 1;
        ox /= l; oz /= l;
        // The blast pushes, and the street is the way out.
        let px = x - why.x, pz = z - why.z;
        const p = Math.hypot(px, pz) || 1, hard = clampTo(why.damage / 150, 0.4, 2.2);
        px /= p; pz /= p;
        for (let i = 0, n = 1 + (r() < 0.6 ? 1 : 0) + (r() < 0.3 ? 1 : 0); i < n; i++) {
          this.falling.slab(c, k, (r() * 4) | 0, 2, 2, null, { out: (2 + 5 * r()) * hard, up: (0.5 + 4.5 * r()) * hard, dx: px * 2 * r(), dz: pz * 2 * r() });
        }
      }
      if (told < 6 && this.onBreak) { told++; this.onBreak(x + ox * 2, y, z + oz * 2, ox, oz, c.house.kind, Math.min(4, why.radius * 0.4)); }
      // The rest is on the ground as soon as it has fallen that far.
      const volume = this.falling.volumeOf(c, k) * LEAVES * 0.7, high = Math.max(0, c.ys[k] - c.ground), kind = BREAK[c.house.kind] || 0;
      this.later.push({ t: Math.sqrt((2 * high) / 9.81) + 0.1, fn: () => this.heaps.pour(x + ox * 2.4, z + oz * 2.4, volume, 3, kind) });
    }
  }

  // --- shell holes ----------------------------------------------------------

  /**
   * A hole through whatever walls are at a point, in the picture and for
   * whoever wants to go through it.
   * @returns {number} how many rooms it opened
   */
  punch(x, y, z, radius) {
    if (!this.enabled || !this.buildings) return 0;
    this.lattice.prepare(x - radius - CELL, z - radius - CELL, x + radius + CELL, z + radius + CELL);
    const n = this._pierce(x, y, z, radius);
    this._compose();
    return n;
  }

  _pierce(x, y, z, radius) {
    if (this.isShielded(x, y, z)) return 0;
    const L = this.lattice, r = radius + 0.7, seen = new Set(), whole = [];
    let n = 0;
    for (let cz = L.czOf(z - r); cz <= L.czOf(z + r); cz++) {
      for (let cx = L.cxOf(x - r); cx <= L.cxOf(x + r); cx++) {
        const c = L.at(cx, cz);
        if (!c || !c.ys || seen.has(c)) continue;
        seen.add(c);
        let any = false;
        const flat = Math.hypot(L.xOf(c.cx) + CELL / 2 - x, L.zOf(c.cz) + CELL / 2 - z);
        for (let k = 0; k < c.n; k++) {
          if (!c.stands(k) || c.ys[k + 1] <= y - radius || c.ys[k] >= y + radius) continue;
          any = true;
          // A hole with a whole room in it is not a hole in that room.
          if (Math.hypot(flat, (c.ys[k] + c.ys[k + 1]) / 2 - y) < radius - DEMO.inside) whole.push([c, k]);
        }
        if (!any) continue;
        const list = this.cutter.holes.get(c.key) || [];
        // One inside another is no hole of its own.
        if (list.some((h) => Math.hypot(h.x - x, h.y - y, h.z - z) + radius * 0.8 < h.r)) { n++; continue; }
        list.push({ x, y, z, r: radius });
        if (list.length > 14) list.shift();
        this.cutter.holes.set(c.key, list);
        c.turn++;
        this.cutter.mark(c, this.dirty);
        n++;
      }
    }
    if (whole.length) this._give(whole, { x, y, z, radius, damage: 150, blown: true });
    return n;
  }

  // --- things that stand on the street --------------------------------------

  /** Lamps, benches, bollards and stelae in the reach of a blast. */
  _hitThings(x, y, z, R, damage) {
    const L = this.lattice, reach = R * 1.1;
    for (const t of L.tilesIn(x - reach, z - reach, x + reach, z + reach)) {
      const T = L.tiles.get(t);
      if (!T || !T.things.length) continue;
      for (const th of T.things) {
        const d = Math.hypot(Math.max(0, Math.abs(th.x - x) - th.wx / 2), Math.max(0, Math.abs(th.z - z) - th.wz / 2), Math.max(th.y0 - y, 0, y - th.y1));
        if (d >= reach) continue;
        const sort = sortOf(th);
        if (!sort || this.isShielded(th.x, th.y0, th.z)) continue;
        const moved = this.cutter.moved.get(t), had = moved && moved.get(th.id);
        if (had && had.as !== 'lean') continue;
        th.hp += damage * (1 - d / reach) * (R < DEMO.dent ? R / DEMO.dent : 1);
        if (th.hp < THING[sort]) continue;
        const l = Math.hypot(th.x - x, th.z - z) || 1;
        this._knock(t, th, sort, (th.x - x) / l, (th.z - z) / l, th.hp / THING[sort]);
      }
    }
  }

  /** One of them goes: a post over, a stele askew, anything small to bits. */
  _knock(t, th, sort, dx, dz, how) {
    let moved = this.cutter.moved.get(t);
    if (!moved) { moved = new Map(); this.cutter.moved.set(t, moved); }
    const high = th.y1 - th.y0;
    if (sort === 'stele') {
      const a = Math.min(0.5, 0.05 + 0.09 * how * (0.6 + 0.8 * this.random()));
      moved.set(th.id, how > 6 ? { as: 'gone' } : { as: 'lean', a, dx, dz, sink: 0.05 + a * 0.3 });
      th.hp = how > 6 ? 0 : THING.stele;
    } else if (sort === 'post' && how < 9) {
      // Cut out of the tile now, back in it when it lies.
      moved.set(th.id, { as: 'gone' });
      const b = this.falling._body('post', th.x, (th.y0 + th.y1) / 2, th.z);
      b.hx = th.wx / 2; b.hy = high / 2; b.hz = th.wz / 2; b.volume = 0.3;
      b.tip = this._leads(t, th, dx, dz);
      const sink = this._sink.again(b.x, b.y, b.z);
      this.cutter.thing(t, th.id, sink);
      this.falling._show(b, sink);
      this.falling.topple([b], { x: th.fx, y: th.y0, z: th.fz, dx, dz }, 0.03, 0.25 + 0.35 * Math.min(4, how), (a) => {
        const m = this.cutter.moved.get(t);
        if (!m || !m.has(th.id)) return;
        m.set(th.id, { as: 'over', a, dx, dz, sink: 0 });
        this.dirty.add(t);
        if (this.onOver) this.onOver(th.fx + dx * high, th.y0, th.fz + dz * high, high);
      });
    } else {
      moved.set(th.id, { as: 'gone' });
      if (this.onBreak) this.onBreak(th.x, th.y0 + high * 0.5, th.z, dx, dz, 'thing', 1);
    }
    this.dirty.add(t);
  }

  /** What of a post meets the ground first when it goes over that way: how far out from its foot, and how high. A lantern, or its top. */
  _leads(t, th, dx, dz) {
    const { pos, idx } = this.lattice.tiles.get(t), tip = [0.1, th.y1 - th.y0];
    let least = Math.atan2(tip[1], tip[0]);
    for (const tri of th.list) for (let k = 0; k < 3; k++) {
      const i = idx[tri * 3 + k] * 3, up = pos[i + 1] - th.y0, out = (pos[i] - th.fx) * dx + (pos[i + 2] - th.fz) * dz, a = Math.atan2(up, out);
      if (up > 1 && a < least) { least = a; tip[0] = out; tip[1] = up; }
    }
    return tip;
  }

  /**
   * The walls round something small come down where it stands: a car that has
   * burnt out, or that something has driven over. The car itself is not in the
   * tile (src/engine/unpark.js).
   * @param {number} tall only walls no higher than that are its own
   * @param {number} keep and as high as that they stay
   * @returns {number[]} the tiles that changed
   */
  crush(x, z, radius, tall = 2.2, keep = 0.72) {
    const L = this.lattice, out = [], y = this.world.builtHeight(x, z);
    for (const t of L.tilesIn(x - radius, z - radius, x + radius, z + radius)) {
      let list = this.cutter.crushed.get(t);
      const had = list && list.find((q) => Math.hypot(q.x - x, q.z - z) < 0.3);
      if (had && had.keep <= keep) continue;
      if (!list) { list = []; this.cutter.crushed.set(t, list); }
      if (had) had.keep = keep; else list.push({ x, z, r: radius, tall, keep, y });
      this.dirty.add(t);
      out.push(t);
    }
    return out;
  }

  // --- a warhead ------------------------------------------------------------

  /** The front of a big one, on its way out from tile to tile. */
  _storm(x, y, z, radius, damage) {
    const w = this.world, R = radius * DEMO.reach, s = w.tileSize, tiles = [];
    for (const t of this.lattice.tilesIn(x - R, z - R, x + R, z + R)) {
      if (!w.tiles[t]) continue;
      const [ox, oz] = w.tileOrigin(t);
      const d = Math.hypot(Math.max(ox - x, 0, x - ox - s), Math.max(oz - z, 0, z - oz - s));
      if (d < R) tiles.push({ t, d });
    }
    tiles.sort((a, b) => a.d - b.d);
    const storm = { x, y, z, radius: R, damage, tiles, at: 0, ready: 0, t: 0, rooms: 0, blown: true, loose: [], told: false };
    this.storms.push(storm);
    return storm;
  }

  /** One tile of what a warhead does. */
  _raze(s, t) {
    const L = this.lattice, w = this.world, [ox, oz] = w.tileOrigin(t), size = w.tileSize, per = size / CELL, r = this.random;
    L.prepare(ox + 1, oz + 1, ox + size - 1, oz + size - 1);
    const gx = L.cxOf(ox + 1), gz = L.czOf(oz + 1), gone = [], rim = [], poured = [];
    for (let j = 0; j < per; j++) {
      for (let i = 0; i < per; i++) {
        const c = L.cols.get(L.keyOf(gx + i, gz + j));
        if (!c || c.into || !c.ys) continue;
        const x = L.xOf(c.cx) + CELL / 2, z = L.zOf(c.cz) + CELL / 2, d = Math.hypot(x - s.x, z - s.z) / s.radius;
        if (d >= 1 || this.isShielded(x, c.ground, z)) continue;
        // Whole corners of houses share a fate, and each column has its own.
        const luck = chance(c.cx >> 1, c.cz >> 1, 977) * 0.55 + chance(c.cx, c.cz, 978) * 0.45;
        const f = (d - DEMO.flat) / (1 - DEMO.flat);
        const stay = f < 0 ? (luck > 0.74 && c.n > 2 ? 1 : 0) : Math.round(c.n * clampTo(f * 1.35 - 0.3 + (luck - 0.5) * 0.75, 0, 1));
        let volume = 0;
        for (let k = stay; k < c.n; k++) {
          if (!c.stands(k)) continue;
          gone.push([c, k, d]);
          volume += this.falling.volumeOf(c, k);
          this.damage.set(c.key, (this.damage.get(c.key) || 0) + Math.max(0, L.left(c, k)));
          c.hp[k] = 0;
        }
        if (volume && stay && f >= 0) rim.push(c);
        // Near the middle much of it is blown out of the street altogether.
        if (volume) poured.push(x, z, volume * LEAVES * (0.42 + 0.45 * Math.min(1, d)), BREAK[c.house.kind] || 0);
      }
    }
    this._flattenThings(s, t);
    if (!gone.length) return;
    s.rooms += gone.length;
    // The pieces one sees fly: out of the walls, more of them the nearer, and
    // each from another part of the tile than the last. There may not be the
    // time for all of them, and in order they would all be from one corner.
    const near = Math.hypot(ox + size / 2 - this.eye.x, oz + size / 2 - this.eye.z), most = near < 260 ? 46 : near < 600 ? 20 : 8;
    const walls = gone.filter(([c, k]) => (c.st[k] & SKIN) && c.stands(k)), n = walls.length, list = [], had = new Set();
    let step = Math.max(1, Math.round(n * 0.618));
    while (common(step, n) > 1) step++;
    for (let i = 0; i < n && list.length < most; i++) {
      const [c, k, d] = walls[(i * step) % n], id = c.key * 64 + k;
      if (had.has(id)) continue;
      const cells = [[c, k]];
      had.add(id);
      if (k + 1 < c.n && c.stands(k + 1) && !had.has(id + 1) && r() < 0.5) { cells.push([c, k + 1]); had.add(id + 1); }
      list.push({ cells, d });
    }
    if (n) s.loose.push({ t: s.t, list: list.reverse() });
    for (const [c, k] of gone) if (L.take(c, k)) this._mark(c);
    // What hung on what has gone comes down with it, unasked for anything more.
    if (rim.length) {
      const more = L.region(rim, 2).solve().falling();
      if (more.length) this._loosen(more.filter(([c, k]) => !this._isDoomed(c, k)), s);
    }
    this.later.push({ t: 1.1, fn: () => {
      for (let i = 0; i < poured.length; i += 4) this.heaps.fill(poured[i], poured[i + 1], poured[i + 2], poured[i + 3]);
      this.heaps.settle(ox, oz, ox + size, oz + size);
    } });
  }

  /**
   * What flies out of the walls a warhead takes, a few pieces a frame and from
   * every tile in turn. A plain house is a tenth of a millisecond a piece and
   * the Gate half of one, on a fast machine.
   */
  _fling(s) {
    const r = this.random, t0 = performance.now();
    do {
      const from = s.loose.shift();
      if (!from) return;
      if (s.t - from.t > DEMO.late || this.falling.shown >= this.falling.most) continue;
      const { cells, d } = from.list.pop();
      if (from.list.length) s.loose.push(from);
      const b = this.falling.chunk(cells), x = b.x - s.x, z = b.z - s.z, l = Math.hypot(x, z) || 1, hard = (1.15 - d) * 21 * (0.6 + 0.7 * r());
      b.under = null; b.ox = x / l; b.oz = z / l;
      b.vx = (x / l) * hard + (r() - 0.5) * 4; b.vz = (z / l) * hard + (r() - 0.5) * 4; b.vy = (1.1 - d) * 11 * r();
      b.wx = b.oz * (0.4 + r() * 1.6) + (r() - 0.5); b.wy = (r() - 0.5) * 1.2; b.wz = -b.ox * (0.4 + r() * 1.6) + (r() - 0.5);
      // Its share of the heap comes with the rest of the street.
      b.volume *= 0.2;
      this.falling._join(b);
    } while (performance.now() - t0 < DEMO.cutting);
  }

  /** Everything small in a warhead's reach: gone near it, over further out. */
  _flattenThings(s, t) {
    const T = this.lattice.readTile(t);
    if (!T || !T.things.length) return;
    let moved = this.cutter.moved.get(t);
    for (const th of T.things) {
      const dx = th.x - s.x, dz = th.z - s.z, d = Math.hypot(dx, dz) || 1, sort = sortOf(th);
      if (d > s.radius * 1.1 || !sort || this.isShielded(th.x, th.y0, th.z)) continue;
      if (!moved) { moved = new Map(); this.cutter.moved.set(t, moved); }
      const had = moved.get(th.id);
      if (had && had.as !== 'lean') continue;
      const f = d / s.radius;
      if (sort === 'stele') moved.set(th.id, { as: 'lean', a: 0.5 * (1.1 - f), dx: dx / d, dz: dz / d, sink: 0.1 });
      else moved.set(th.id, sort === 'post' && f > 0.3 ? { as: 'over', a: 1.5, dx: dx / d, dz: dz / d, sink: 0 } : { as: 'gone' });
      this.dirty.add(t);
    }
  }

  // --- a step ---------------------------------------------------------------

  update(dt) {
    this.clock += dt;
    this.spent = 0;
    this._digging(dt);
    if (!this.busy && !this.laying && !this.heaps.dirty.size && !this.falling.dirty.size) return;
    for (let i = this.later.length - 1; i >= 0; i--) {
      const l = this.later[i];
      l.t -= dt;
      if (l.t > 0) continue;
      this.later.splice(i, 1);
      l.fn();
    }
    this._storming(dt);
    while (this.queue.length && this.spent < DEMO.striking) this._timed(() => this._strike(this.queue.shift()));
    this._creaking(dt);
    this._going(dt);
    this.falling.update(dt);
    if (this.seeds.size) { const list = [...this.seeds]; this.seeds.clear(); const c = list[0]; this._follow(list, { x: this.lattice.xOf(c.cx), y: c.ground, z: this.lattice.zOf(c.cz), blown: false }); }
    if (this.gone) { this.gone = 0; this._shatter((q) => q.on && !this._holds(q.on)); }
    this.heaps.slide(DEMO.sliding);
    for (const t of this.falling.cleared) this.dirty.add(t);
    this.falling.cleared.clear();
    this._compose(DEMO.composing);
    this._lay();
  }

  _storming(dt) {
    for (let i = this.storms.length - 1; i >= 0; i--) {
      const s = this.storms[i];
      s.t += dt;
      const t0 = performance.now(), w = this.world;
      // What is there has to be read before it can be taken apart, and one of
      // the two is enough for a frame.
      while (performance.now() - t0 < DEMO.striking * 0.5) {
        if (s.at < s.ready && s.tiles[s.at].d <= s.t * DEMO.front) { this._raze(s, s.tiles[s.at++].t); continue; }
        if (s.ready >= s.tiles.length) break;
        const [ox, oz] = w.tileOrigin(s.tiles[s.ready++].t);
        this.lattice.prepare(ox + 1, oz + 1, ox + w.tileSize - 1, oz + w.tileSize - 1);
      }
      this._fling(s);
      if (s.at < s.tiles.length) continue;
      if (!s.told && s.rooms && this.onCollapse) this.onCollapse({ x: s.x, y: this.world.groundHeight(s.x, s.z), z: s.z, radius: s.radius, height: 12, rooms: s.rooms, over: false, storm: true });
      s.told = true;
      if (!s.loose.length) this.storms.splice(i, 1);
    }
  }

  /** What has carried too much for too long. */
  _creaking(dt) {
    if (!this.creaks.size) return;
    const due = [];
    for (const [id, q] of this.creaks) { q.t -= dt; if (q.t <= 0) { this.creaks.delete(id); if (q.c.stands(q.k) && !this._isDoomed(q.c, q.k)) due.push(q); } }
    if (!due.length) return;
    const L = this.lattice, still = new Map(), off = new Map(), crushed = [];
    for (const s of L.about([...new Set(due.map((q) => q.c))]).solve().strained()) still.set(s.c.key * 64 + s.k, s);
    for (const { c, k } of due) {
      const s = still.get(c.key * 64 + k);
      if (!s) continue;
      // Too much is what hangs on it, so that is what goes: the floors tear
      // off where they meet, and the room under them has its own to carry
      // again. Only one that has been shot to pieces and has nothing hanging
      // on it goes under what it was built to bear. If it were always the
      // room that went, the next one along would have the lot to carry, and
      // one hole would run through the house from end to end.
      if (!s.hung.length) { crushed.push([c, k]); continue; }
      for (const [h, q] of s.hung) if (!this._isDoomed(h, q) && !this._held(h)) off.set(h.key * 64 + q, [h, q]);
    }
    const why = (c, k) => ({ x: L.xOf(c.cx) + CELL / 2, y: c.ys[k], z: L.zOf(c.cz) + CELL / 2, radius: 4, damage: 60, blown: false });
    if (off.size) { const list = [...off.values()]; this._loosen(list, why(...list[0])); }
    if (crushed.length) this._crumble(crushed, why(...crushed[0]));
  }

  /** Rooms crushed where they stand by what is on top of them. */
  _crumble(cells, why) {
    const L = this.lattice;
    for (const [c, k] of cells) {
      if (!L.take(c, k)) continue;
      this._mark(c);
      c.hp[k] = 0;
      const x = L.xOf(c.cx) + CELL / 2, z = L.zOf(c.cz) + CELL / 2;
      if (this.onBreak) this.onBreak(x, (c.ys[k] + c.ys[k + 1]) / 2, z, 0, 0, c.house.kind, 3);
      this.heaps.pour(x, z, this.falling.volumeOf(c, k) * LEAVES * 0.8, 2.5, BREAK[c.house.kind] || 0);
    }
    this._follow(cells.map((q) => q[0]), why);
  }

  /** What has lost its hold: cut out a few rooms a frame, and let go. */
  _going(dt) {
    const t0 = performance.now();
    for (let i = 0; i < this.events.length; i++) {
      const e = this.events[i];
      e.t -= dt;
      if (!e.groups) e.groups = this.falling.sort(e.cells);
      while (e.at < e.groups.length && (performance.now() - t0 < DEMO.cutting || e.t < -0.5)) e.bodies.push(this.falling.chunk(e.groups[e.at++]));
      if (e.at < e.groups.length || e.t > 0) continue;
      this.events.splice(i--, 1);
      this._go(e);
    }
  }

  _go(e) {
    const L = this.lattice;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, y1 = -Infinity, y0 = Infinity, n = 0;
    for (const [c, k] of e.cells) {
      const d = this.doomed.get(c);
      if (d) { d[k] = 0; if (!d.some((v) => v)) this.doomed.delete(c); }
      x0 = Math.min(x0, L.xOf(c.cx)); x1 = Math.max(x1, L.xOf(c.cx) + CELL); z0 = Math.min(z0, L.zOf(c.cz)); z1 = Math.max(z1, L.zOf(c.cz) + CELL);
      y1 = Math.max(y1, c.ys[k + 1]); y0 = Math.min(y0, c.ground);
      if (!L.take(c, k)) continue;
      this._mark(c);
      c.hp[k] = 0;
      n++;
    }
    if (!n) { for (const b of e.bodies) this.falling._let(b); return; }
    if (e.tip) this.falling.topple(e.bodies, e.tip, e.tip.lean); else this.falling.release(e.bodies, e.why);
    // What leaned on it, though nothing was taken from under it.
    if (this.onCollapse) this.onCollapse({ x: (x0 + x1) / 2, y: y0, z: (z0 + z1) / 2, radius: Math.max(x1 - x0, z1 - z0) / 2 + 2, height: y1 - y0, rooms: n, over: !!e.tip, tip: e.tip });
    if (!e.tip) for (const [c] of e.cells) this.seeds.add(c);
    else if (e.tip.crush) this._crumble(e.tip.crush.filter(([c, k]) => c.stands(k)), e.why);
  }

  /** Something has come down on a room that stands. */
  _fellOn(c, k, blow, b) {
    if (this._held(c)) return false;
    // A few rooms at once share it out between them.
    if (!this._hurt(c, k, blow)) return false;
    const L = this.lattice;
    const one = this.falling.chunk([[c, k]]);
    if (!L.take(c, k)) { this.falling._let(one); return false; }
    this._mark(c);
    one.vy = b.vy * 0.45; one.vx = b.vx * 0.3; one.vz = b.vz * 0.3;
    one.under = []; one.wx = (this.random() - 0.5) * 0.3; one.wz = (this.random() - 0.5) * 0.3;
    this.falling._join(one);
    this.seeds.add(c);
    return true;
  }

  // --- the picture ----------------------------------------------------------

  /** Puts together again what has changed, the near ones first. */
  _compose(budget = Infinity) {
    if (!this.dirty.size) return;
    const t0 = performance.now();
    let list = [...this.dirty];
    if (list.length > 1 && budget < Infinity) list = list.map((t) => [this._away(t), t]).sort((a, b) => a[0] - b[0]).map((q) => q[1]);
    const done = [];
    for (const t of list) {
      // Not a second one that would take as long as the first.
      if (done.length && performance.now() - t0 > budget * 0.5) break;
      // Nor the same one again for every piece that comes down on it, if it is
      // one that takes long: it has the last of them soon enough.
      if (budget < Infinity && this.clock < (this.pause.get(t) ?? 0)) continue;
      this.dirty.delete(t);
      const t1 = performance.now();
      if (this.cutter.compose(t)) done.push(t);
      this.pause.set(t, this.clock + Math.min(DEMO.pause[1], (performance.now() - t1) * DEMO.pause[0]));
    }
    if (done.length && this.onBaked) this.onBaked(done);
  }

  /** Draws the heaps and what lies on them again where they have changed, a little a frame. */
  _lay() {
    if (!this.card) return;
    const t0 = performance.now();
    while (performance.now() - t0 < DEMO.laying) {
      if (!this.laying) {
        const t = this._due();
        if (t < 0) return;
        this.laying = this._draw(t);
        this.laying.tile = t;
      }
      if (this.laying.next().done) this.laying = null;
    }
  }

  /** The nearest tile whose rubble has changed since it was drawn, or none. */
  _due() {
    if (!this.heaps.dirty.size && !this.falling.dirty.size) return -1;
    let best = -1, near = Infinity;
    for (const t of new Set([...this.falling.dirty, ...this.heaps.dirty])) {
      if (!this.world.tiles[t] || this.clock - (this.laid.get(t) ?? -9) < 0.2) continue;
      const d = this._away(t);
      if (d < near) { near = d; best = t; }
    }
    return best;
  }

  _away(t) { const w = this.world, [ox, oz] = w.tileOrigin(t), s = w.tileSize / 2; return Math.hypot(ox + s - this.eye.x, oz + s - this.eye.z); }

  /** The litter of one tile, onto the card. */
  * _draw(t) {
    this.heaps.dirty.delete(t); this.falling.dirty.delete(t);
    this.laid.set(t, this.clock);
    const [ox, oz] = this.world.tileOrigin(t), sink = this._litter.again(ox, 0, oz);
    const n = this.heaps.covered(t);
    // A street that is all rubble does not need every lump of it.
    if (n) yield* this.heaps.mound(t, sink, this.detail.fine, this.detail.lumps * Math.min(1, 700 / n));
    this.falling.lie(t, sink);
    let lo = Infinity, hi = -Infinity;
    for (let i = 0, o = 2; i < sink.n; i++, o += VERTEX_STRIDE) { const y = sink.view.getInt16(o, true); if (y < lo) lo = y; if (y > hi) hi = y; }
    this.card.lay(t, ox, oz, { bytes: sink.bytes, idx: sink.idx, n: sink.n, m: sink.m, minY: lo / 64, maxY: hi / 64 });
  }

  // --- holes in the ground --------------------------------------------------

  /** Opens a hole, or nothing if there is one as large there already. */
  _dig(x, z, radius) {
    const r = clampTo(radius * DEMO.craterOfBlast, DEMO.minCraterRadius, DEMO.maxCraterRadius);
    for (const s of this.sites) {
      if (Math.hypot(s.x - x, s.z - z) > Math.max(s.craterRadius, r) * 0.7) continue;
      if (r <= s.craterRadius) return null;
      return this._raise(s, r);
    }
    if (this.sites.length >= DEMO.maxSites) {
      // One of them makes room: the furthest that is done, or the one that
      // has the least left to do.
      let worst = null, far = -1;
      for (const s of this.sites) { const d = Math.hypot(s.x - x, s.z - z); if (s.shown >= s.level && d > far) { far = d; worst = s; } }
      if (!worst) worst = this.sites.reduce((a, b) => ((1 - b.shown) * b.depth < (1 - a.shown) * a.depth ? b : a));
      worst.shown = worst.level;
      this.bake(worst);
    }
    const site = {
      x, y: this.world.groundHeight(x, z), z, radius: 0, walls: false, craterOnly: true, level: 1, shown: 0, from: 0,
      craterRadius: 0, depth: 0, rubble: 0, dugLevel: 0, dugShape: null, rest: 0,
    };
    this.sites.push(site);
    return this._raise(site, r);
  }

  _raise(site, r) {
    site.from = site.shown = site.craterRadius ? site.shown * 0.6 : 0;
    site.craterRadius = r;
    site.depth = Math.min(DEMO.maxCraterDepth, r * DEMO.craterDepth);
    // How far the shader has to look for it.
    site.radius = r * DEMO.rimOut + 0.5;
    site.fall = DEMO.digTime + site.depth * DEMO.digPerMetre;
    site.t = 0;
    // Whatever lay there is thrown out of it.
    this.heaps.scoop(site.x, site.z, r * 1.1);
    this._shatter((q) => Math.hypot(q.x - site.x, q.z - site.z) < r);
    // The street gets something to bend first.
    for (const t of fineGround(this.world, this.lattice, site.x, site.z, r * DEMO.rimOut + 5, edgeFor(site))) this.dirty.add(t);
    this._things(site, r);
    this._compose();
    return site;
  }

  /** What stood where the hole is does not stand there now. */
  _things(site, r) {
    const L = this.lattice;
    for (const t of L.tilesIn(site.x - r, site.z - r, site.x + r, site.z + r)) {
      const T = L.readTile(t);
      if (!T) continue;
      for (const th of T.things) {
        const d = Math.hypot(th.x - site.x, th.z - site.z), sort = sortOf(th);
        if (d > r * 0.92 || !sort || this.isShielded(th.x, th.y0, th.z)) continue;
        const moved = this.cutter.moved.get(t), had = moved && moved.get(th.id);
        if (had && had.as === 'gone') continue;
        this._knock(t, th, sort === 'post' && d < r * 0.5 ? 'small' : sort, (th.x - site.x) / (d || 1), (th.z - site.z) / (d || 1), sort === 'stele' ? 9 : 2);
      }
    }
  }

  _digging(dt) {
    for (let i = this.sites.length - 1; i >= 0; i--) {
      const site = this.sites[i];
      if (site.shown < site.level) {
        site.t += dt;
        // Out fast and then slower: it is thrown, it does not sink.
        const k = Math.min(1, site.t / site.fall);
        site.shown = site.from + (site.level - site.from) * (1 - (1 - k) * (1 - k));
        this.sinkCrater(site);
        if (site.shown < site.level) continue;
        // What stands on the edge of it may have lost its footing.
        this._undermined(site);
        continue;
      }
      site.rest += dt;
      if (site.rest >= DEMO.settle && !(this.holdBake && this.holdBake(site))) this.bake(site);
    }
  }

  /** Houses over a hole deep enough to take the ground from under them. */
  _undermined(site) {
    if (!this.buildings || site.depth < 1.8) return;
    const L = this.lattice, r = site.craterRadius, seeds = [];
    L.prepare(site.x - r, site.z - r, site.x + r, site.z + r);
    for (let cz = L.czOf(site.z - r); cz <= L.czOf(site.z + r); cz++) for (let cx = L.cxOf(site.x - r); cx <= L.cxOf(site.x + r); cx++) { const c = L.at(cx, cz); if (c && c.ys && c.stands(0)) seeds.push(c); }
    if (seeds.length) this._follow(seeds, { x: site.x, y: site.y, z: site.z, blown: false });
  }

  /** Cuts a finished hole into the ground of its tiles and gives its slot back. */
  bake(site) {
    const at = this.sites.indexOf(site);
    if (at < 0) return false;
    this.sinkCrater(site);
    this.sites.splice(at, 1);
    for (const t of dig(this.world, this.lattice, site)) this.dirty.add(t);
    this._compose();
    this.baked++;
    if (this.onScar) this.onScar(scarOf(site));
    return true;
  }

  /**
   * Puts a hole that was written down back, all at once.
   * @returns {number[]} the tiles that changed
   */
  replay(rec) {
    const site = { ...rec, level: 1, shown: 1, dugLevel: 0, dugShape: null };
    this.sinkCrater(site);
    const reach = rec.craterRadius * DEMO.rimOut + 5, out = new Set(fineGround(this.world, this.lattice, rec.x, rec.z, reach, edgeFor(rec)));
    for (const t of dig(this.world, this.lattice, site)) out.add(t);
    for (const t of out) this.dirty.add(t);
    this.baked++;
    return [...out];
  }

  /**
   * Brings the ground one stands on up to how deep the hole is drawn. Holes
   * can overlap, so each is a shape of its own in the world and only its depth
   * changes.
   */
  sinkCrater(site) {
    if (!site.craterRadius || !site.depth) return 0;
    const had = site.dugShape;
    if (had && (had.craterRadius !== site.craterRadius || had.depth !== site.depth)) { this.world.removeCrater(had); site.dugShape = null; }
    const shape = site.dugShape || { x: site.x, z: site.z, craterRadius: site.craterRadius, depth: site.depth, level: 0 };
    const want = clampTo(site.shown, 0, 1);
    if (site.dugShape && Math.abs(want - shape.level) < 0.002) return 0;
    shape.level = want;
    site.dugShape = shape; site.dugLevel = want;
    return this.world.setCrater(shape);
  }

  // --- a district goes, a district comes back ---------------------------------

  /** Lets go of what was worked out for some tiles, but not of what has happened. */
  drop(indices) {
    const gone = new Set(indices), L = this.lattice, cut = this.cutter;
    if (this.laying) { this.heaps.dirty.add(this.laying.tile); this.laying = null; }
    const mine = (c) => gone.has(cut.tileOf(c));
    for (const t of gone) { cut.touched.delete(t); this.dirty.delete(t); if (this.card && this.laid.has(t)) this.card.lay(t, 0, 0, null); this.laid.delete(t); }
    for (const [t, set] of cut.touched) { for (const c of set) if (mine(c)) set.delete(c); if (!set.size) cut.touched.delete(t); }
    for (const c of [...this.doomed.keys()]) if (mine(c)) this.doomed.delete(c);
    for (const [id, q] of this.creaks) if (mine(q.c)) this.creaks.delete(id);
    for (const c of [...this.seeds]) if (mine(c)) this.seeds.delete(c);
    for (const e of [...this.events]) {
      if (!e.cells.some(([c]) => mine(c))) continue;
      // It was on its way: when the district comes back it has come down.
      for (const [c, k] of e.cells) L.take(c, k);
      for (const b of e.bodies) this.falling._let(b);
      this.events.splice(this.events.indexOf(e), 1);
    }
    L.drop(indices);
    for (const t of gone) { const rec = this.world.tiles[t]; if (rec) { rec.mesh = null; rec.ground = null; } }
  }

  /**
   * Puts what has happened in some tiles back into them, after their district
   * has been fetched again.
   * @returns {number} how many tiles have something in them
   */
  restore(indices) {
    const back = new Set(indices), L = this.lattice, cut = this.cutter, w = this.world, per = w.tileSize / CELL, keys = new Map();
    for (const key of [...L.lost.keys(), ...cut.holes.keys()]) {
      const cx = key % L.wide, cz = (key / L.wide) | 0, t = Math.floor(cz / per) * w.nx + Math.floor(cx / per);
      if (!back.has(t)) continue;
      let list = keys.get(t);
      if (!list) { list = []; keys.set(t, list); }
      list.push(key);
    }
    const some = new Set(keys.keys());
    for (const [t, list] of keys) {
      const [ox, oz] = w.tileOrigin(t);
      L.prepare(ox + 1, oz + 1, ox + w.tileSize - 1, oz + w.tileSize - 1);
      for (const key of list) { const c = L.cols.get(key); if (c && c.ys) cut.mark(c, this.dirty); }
    }
    for (const t of back) {
      if (cut.crushed.has(t) || cut.moved.has(t)) { this.dirty.add(t); some.add(t); }
      if (this.heaps.tiles.has(t)) { this.heaps.dirty.add(t); some.add(t); }
      if (this.falling.rests.has(t)) { this.falling.dirty.add(t); some.add(t); }
    }
    return some.size;
  }

  // --- the memorial ---------------------------------------------------------

  /** Nothing has to be written down: what has happened is a list already. */
  snapshotIn(x, z, r) { this.snapshot = { x, z, r }; }

  /**
   * Everything under the circle as it was built.
   * @returns {number} how many things had changed
   */
  restoreIn() {
    const snap = this.snapshot;
    if (!snap) return 0;
    this.snapshot = null;
    const { x, z, r } = snap, L = this.lattice, cut = this.cutter, w = this.world;
    let n = 0;
    for (const t of L.tilesIn(x - r, z - r, x + r, z + r)) {
      const T = L.tiles.get(t), moved = cut.moved.get(t);
      if (T && moved) {
        for (const [id] of [...moved]) {
          const th = T.things[id];
          if (!th || Math.hypot(th.x - x, th.z - z) >= r) continue;
          moved.delete(id); th.hp = 0; n++;
          this.dirty.add(t);
        }
        if (!moved.size) cut.moved.delete(t);
      }
      const crushed = cut.crushed.get(t);
      if (crushed) {
        const keep = crushed.filter((q) => Math.hypot(q.x - x, q.z - z) >= r);
        if (keep.length < crushed.length) { n++; this.dirty.add(t); if (keep.length) cut.crushed.set(t, keep); else cut.crushed.delete(t); }
      }
      // Its ground from the file again, with the holes that were dug outside.
      const rec = w.tiles[t];
      if (rec && rec.ground) {
        rec.ground = null;
        const holes = new Set(w.craters.get(t) || []);
        for (const c of holes) if (!c.spared && Math.hypot(c.x - x, c.z - z) >= r + c.craterRadius * DEMO.rimOut) { fineGround(w, L, c.x, c.z, c.craterRadius * DEMO.rimOut + 5, edgeFor(c)); dig(w, L, c); }
        this.dirty.add(t);
        n++;
      }
    }
    const within = (c) => c && c.ys && Math.hypot(L.xOf(c.cx) + CELL / 2 - x, L.zOf(c.cz) + CELL / 2 - z) < r;
    for (const key of [...new Set([...L.lost.keys(), ...cut.holes.keys()])]) {
      const c = L.cols.get(key);
      if (!within(c)) continue;
      cut.holes.delete(key);
      cut.mark(c, this.dirty);
      L.give(c);
      n++;
    }
    if (this.heaps.sweep(x, z, r)) n++;
    this.falling.sweep((q) => Math.hypot(q.x - x, q.z - z) < r);
    this._compose();
    return n;
  }

  // --- for whoever asks -----------------------------------------------------

  /** Finishes everything that is on its way, at once: before a district is let go. */
  bakeAll() {
    for (const site of [...this.sites]) { site.shown = site.level; this.bake(site); }
    for (let i = 0; i < 400 && this.busy; i++) {
      for (const s of this.storms) s.t = 1e6;
      this.pause.clear();
      for (const l of this.later) l.t = 0;
      for (const e of this.events) e.t = -1;
      this.creaks.clear();
      for (const b of this.falling.list) {
        if (b.kind === 'chunk') this.heaps.pour(b.x, b.z, b.volume * LEAVES * (1 - b.part), Math.max(b.hx, b.hz), b.stuff);
        if (b.group && b.group.lies) b.group.lies(1.5);
        this.falling._let(b);
      }
      this.falling.list.length = this.falling.groups.length = 0;
      this.update(1e-3);
    }
  }

  /**
   * What the house at a point has taken and what it has left: the column of it
   * there, from the ground to the roof.
   *
   * @returns {{taken, each, whole, stage, stages, left, house}} stage is how
   *   many of its storeys have gone, out of how many
   */
  damageAt(x, z) {
    const L = this.lattice;
    L.prepare(x - 1, z - 1, x + 1, z + 1);
    let c = null;
    // A wall can stand on the very line, so ask on both sides of it.
    for (const [dx, dz] of [[0, 0], [0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]]) { const q = L.columnAt(x + dx, z + dz); if (q && q.ys && (!c || q.n > c.n)) c = q; }
    if (!c) return { taken: 0, each: 0, whole: 0, stage: 0, stages: 0, left: 0, house: null };
    let whole = 0, left = 0, stage = 0, stages = 0;
    for (let k = 0; k < c.n; k++) {
      if (!(c.st[k] & SOLID)) continue;
      stages++;
      const all = L.strength(c, k);
      whole += all;
      if (c.st[k] & GONE) stage++; else left += c.hp[k] < 0 ? all : Math.max(0, c.hp[k]);
    }
    return { taken: Math.round(this.damage.get(c.key) || 0), each: Math.round(whole / Math.max(1, stages)), whole: Math.round(whole), stage, stages, left: Math.round(left), house: c.house.kind };
  }

  /** Makes the rooms round a place known before anybody needs them, a tile at a time. */
  warm(x, z, far = 60) {
    const L = this.lattice, w = this.world;
    let best = -1, near = Infinity;
    for (const t of L.tilesIn(x - far, z - far, x + far, z + far)) {
      if (L.built.has(t) || !w.tiles[t]) continue;
      const [ox, oz] = w.tileOrigin(t), d = Math.hypot(ox + w.tileSize / 2 - x, oz + w.tileSize / 2 - z);
      if (d < near) { near = d; best = t; }
    }
    if (best < 0) return false;
    const [ox, oz] = w.tileOrigin(best);
    L.prepare(ox + 1, oz + 1, ox + w.tileSize - 1, oz + w.tileSize - 1);
    return true;
  }
}

/**
 * Knocks a corner off a house and puts it back, all at once and where nobody
 * is looking yet. Code that has never run is several times slower than code
 * that has, and the first rocket of a game is a bad moment to find that out.
 *
 * @returns {number} how many rooms were taken for it
 */
export function rehearse(world, x, z) {
  const was = { heaps: world.heaps, lying: world.lying, reach: world.tileSize * 0.6 };
  const d = new Demolition(world), L = d.lattice;
  d.attach({ add: () => ({ id: 0 }), place() {}, drop() {}, lay() {}, clear() {} });
  let n = 0;
  if (d.warm(x, z, was.reach) || d.warm(x, z, was.reach)) {
    const front = [...L.cols.values()].filter((c) => c.ys && c.n > 2 && (c.st[0] & SKIN));
    for (let i = 0; i < 6 && front.length; i++) {
      const c = front[Math.floor((i * front.length) / 6)];
      d._strike({ x: L.xOf(c.cx) + CELL / 2, y: c.ground + 1.5, z: L.zOf(c.cz) + CELL / 2, radius: 9, damage: 500, punch: 1.2 });
    }
    for (let i = 0; i < 40 && d.busy; i++) d.update(1 / 20);
    n = d.cutter.stats.tiles;
    d.reset();
  }
  world.heaps = was.heaps; world.lying = was.lying;
  return n;
}

/** What it takes to knock over, or to bits. */
const THING = { post: 55, stele: 210, small: 38 };

/** What a thing that stands by itself is; nothing for a parked car, which has a life of its own. */
function sortOf(th) {
  const high = th.y1 - th.y0, a = Math.min(th.wx, th.wz), b = Math.max(th.wx, th.wz);
  if (th.mat === MAT.STELE) return 'stele';
  if (high > 1.15 && high < 1.9 && a > 1.4 && b > 2.2) return null;
  if (high > 2.4 && high > b * 1.5) return 'post';
  return high < 3 ? 'small' : null;
}
