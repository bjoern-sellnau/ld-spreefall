// What is on its way down.
//
// A house that has lost its footing does not sink into the street as a cloud,
// it comes down as pieces of itself: rooms with the windows still in the wall,
// one on top of the other, crushed from below as they meet the ground. So the
// cells that nothing holds any more are cut out of the tile as they are and
// fall as bodies. The lowest meets the ground first and goes to rubble, the
// ones above it follow, slowed a little by each, and the last of them can be
// left lying on the heap, askew. Off the front of each come slabs of the wall,
// which fly, turn over, land on a corner and come to lie on the slope.
//
// Three sorts of body. A chunk is some cells of a house: it falls, leans, is
// crushed. A slab is a piece of its wall: a box with corners that knock
// against things. A group is chunks that go over together, about an edge: a
// tower whose foot has been shot away on one side, or a lamp post.
//
// Nothing here knows about the picture beyond handing the card a mesh and
// saying where it is, so all of it runs in the tests without one.

import { VERTEX_STRIDE, POS_SCALE } from '../shared/constants.js';
import { CELL, SKIN } from './lattice.js';
import { BREAK, Sink } from './cut.js';
import { LEAVES } from './heap.js';

const G = 9.81;

/** Somewhere to draw to when there is no card. */
const NOWHERE = { add: () => null, place() {}, drop() {} };

export const FALL = {
  // What a storey takes out of what comes down through it: the share of
  // gravity left while there are others below, and of the speed when the one
  // below has gone to pieces.
  through: 0.72, after: 0.86,
  // How hard the ground stops what is crushed on it, metres a second a second,
  // and a second for each metre a second it still has.
  stop: 7, drag: 2.1,
  // Damage to a cell that something falls on, for each cell of it and each
  // metre it has fallen.
  blow: 27,
  // Of the cells with an outside wall, how many give up a slab of it whole.
  slabs: 0.42,
  // A slab, when it lands: how much of its speed it keeps, and how it grips.
  bounce: 0.14, grip: 0.85,
  // How far out of shape a chunk gets when it hits, and all the way crushed,
  // in metres, and a slab.
  bend: 0.10, crushed: 0.42, bow: 0.05,
  // How far a group leans before it breaks up, and the arm it turns on: a rod
  // about its end turns as if all of it were two thirds up.
  breaks: 0.62, arm: 1.33,
};

/** A vector turned by a quaternion, into the last three numbers. */
const V = new Float64Array(3);
function turn(b, x, y, z) {
  const { qx, qy, qz, qw } = b;
  const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  V[0] = x + qw * tx + qy * tz - qz * ty;
  V[1] = y + qw * ty + qz * tx - qx * tz;
  V[2] = z + qw * tz + qx * ty - qy * tx;
  return V;
}

/** Turns a body on by its spin for so long. */
function spin(b, dt) {
  const h = dt * 0.5, { qx, qy, qz, qw, wx, wy, wz } = b;
  b.qx += h * (wx * qw + wy * qz - wz * qy);
  b.qy += h * (wy * qw + wz * qx - wx * qz);
  b.qz += h * (wz * qw + wx * qy - wy * qx);
  b.qw += h * (-wx * qx - wy * qy - wz * qz);
  const l = 1 / Math.hypot(b.qx, b.qy, b.qz, b.qw);
  b.qx *= l; b.qy *= l; b.qz *= l; b.qw *= l;
}

/**
 * Where a corner of a piece is once the piece has been bent out of shape: the
 * same few waves the vertex shader has, so what comes to rest is what was
 * seen to fall.
 */
function bent(p, id, by) {
  const [x, y, z] = p;
  p[0] = x + by * Math.sin(y * 1.7 + z * 1.1 + id * 0.7);
  p[1] = y + by * Math.sin(x * 1.3 + z * 1.9 + id * 1.3);
  p[2] = z + by * Math.sin(x * 1.5 + y * 1.2 + id * 2.1);
}

/** What a body covers of the street, as the walls round that: six numbers each. */
function walls(b, base, top) {
  const pts = [];
  for (let i = 0; i < 8; i++) {
    const a = (i & 1 ? 0.9 : -0.9) * b.hx, n = (i & 4 ? 0.9 : -0.9) * b.hz;
    const p = turn(b, b.tx * a - b.tz * n, (i & 2 ? 0.9 : -0.9) * b.hy, b.tz * a + b.tx * n);
    pts.push([p[0] + b.x, p[2] + b.z]);
  }
  pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const half = (list) => {
    const h = [];
    for (const p of list) {
      while (h.length > 1 && (h[h.length - 1][0] - h[h.length - 2][0]) * (p[1] - h[h.length - 2][1]) - (h[h.length - 1][1] - h[h.length - 2][1]) * (p[0] - h[h.length - 2][0]) <= 0) h.pop();
      h.push(p);
    }
    h.pop();
    return h;
  };
  const ring = [...half(pts), ...half(pts.reverse())], out = new Float32Array(ring.length * 6);
  ring.forEach((p, i) => out.set([...p, ...ring[(i + 1) % ring.length], base, top], i * 6));
  return out;
}

/** How far down from its middle a body reaches, the way it is turned. */
function reach(b) {
  let r = Math.abs(turn(b, b.tx, 0, b.tz)[1]) * b.hx;
  r += Math.abs(turn(b, 0, 1, 0)[1]) * b.hy;
  return r + Math.abs(turn(b, -b.tz, 0, b.tx)[1]) * b.hz;
}

export class Falling {
  constructor(world, lattice, cutter, heaps) {
    this.world = world; this.lattice = lattice; this.cutter = cutter; this.heaps = heaps;
    this.card = NOWHERE;
    this.list = [];             // every body, the lower ones of an event first
    this.groups = [];
    /** What has come to rest, by the tile it lies in. */
    this.rests = new Map();
    this.dirty = new Set();     // tiles something has come to rest in
    /** Bodies that are drawn at once. The rest fall unseen, in the dust. */
    this.most = 512;
    this.random = Math.random;
    this.shown = 0;
    this._sink = new Sink(0, 0, 0, 1024);
    this._u = { y: 0, c: null, k: -1 };
    // fn(column, storey, how hard, body) when one lands on a room that stands;
    // says whether that gave way.
    this.onRoom = null;
    // fn(x, y, z, cubic metres, speed, body) when one meets the ground.
    this.onGround = null;
    // Whether somebody is where a big piece would come to lie: then it goes
    // to rubble instead of shutting them in.
    this.taken = null;          // fn(x, z, radius)
    /** Tiles that have lost a piece one could bump into. */
    this.cleared = new Set();
    world.lying = (t) => this.wallsOf(t);
  }

  clear() {
    for (const b of this.list) if (b.run) this.card.drop(b.run);
    this.list.length = 0; this.groups.length = 0; this.shown = 0;
    this.rests.clear(); this.dirty.clear(); this.cleared.clear();
  }

  /** The walls of the big pieces that lie in a tile. */
  wallsOf(t) {
    const list = (this.rests.get(t) || []).filter((q) => q.walls);
    if (!list.length) return null;
    const out = new Float32Array(list.reduce((n, q) => n + q.walls.length, 0));
    let o = 0;
    for (const q of list) { out.set(q.walls, o); o += q.walls.length; }
    return out;
  }

  get count() { return this.list.length; }

  // --- making them ----------------------------------------------------------

  /** Which cells stay together: rooms, flats or whole corners, by how many there are. */
  sort(cells) {
    const n = cells.length, wide = n > 420 ? 3 : n > 48 ? 2 : 1, tall = n > 900 ? 3 : n > 10 ? 2 : 1, by = new Map();
    for (const cell of cells) {
      const [c, k] = cell, key = `${c.house.key}|${Math.floor(c.cx / wide)}|${Math.floor(c.cz / wide)}|${Math.floor(k / tall)}`;
      const g = by.get(key);
      if (g) g.push(cell); else by.set(key, [cell]);
    }
    return [...by.values()].sort((a, b) => a[0][0].ys[a[0][1]] - b[0][0].ys[b[0][1]]);
  }

  _body(kind, x, y, z) {
    return {
      kind, run: null, mesh: null, x, y, z, vx: 0, vy: 0, vz: 0, qx: 0, qy: 0, qz: 0, qw: 1, wx: 0, wy: 0, wz: 0,
      tx: 1, tz: 0, hx: 1, hy: 1, hz: 1, live: true, wait: 0, age: 0, still: 0,
      cells: null, volume: 0, stuff: 0, under: null, over: 0, part: 0, owed: 0, down: false, lain: 0, touch: 0, group: null, on: null, bend: 0,
    };
  }

  /** Hands a mesh to the card, if there is room for one more. */
  _show(b, sink) {
    if (this.shown >= this.most) return;
    const run = this.card.add(sink);
    if (!run) return;
    b.run = run; this.shown++;
    b.mesh = { bytes: sink.bytes.slice(0, sink.n * VERTEX_STRIDE), idx: sink.idx.slice(0, sink.m), n: sink.n, m: sink.m };
  }

  _let(b) {
    if (!b.live) return;
    b.live = false;
    for (const u of b.under || []) u.over--;
    if (b.run) { this.card.drop(b.run); this.shown--; b.run = null; }
  }

  /** Some cells as one body, where they stood. Not on its way yet. */
  chunk(cells) {
    const L = this.lattice;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity, volume = 0, ox = 0, oz = 0;
    for (const [c, k] of cells) {
      const x = L.xOf(c.cx), z = L.zOf(c.cz);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x + CELL); z0 = Math.min(z0, z); z1 = Math.max(z1, z + CELL);
      y0 = Math.min(y0, c.ys[k]); y1 = Math.max(y1, c.ys[k + 1]);
      volume += this.volumeOf(c, k);
      if (!(c.st[k] & SKIN)) continue;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = L.at(c.cx + dx, c.cz + dz);
        if (!n || n.house !== c.house) { ox += dx; oz += dz; }
      }
    }
    const b = this._body('chunk', (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    b.hx = (x1 - x0) / 2; b.hy = (y1 - y0) / 2; b.hz = (z1 - z0) / 2;
    b.cells = cells; b.volume = volume; b.stuff = BREAK[cells[0][0].house.kind] || 0;
    // Which way is out into the street, for what leans.
    const l = Math.hypot(ox, oz);
    b.ox = l ? ox / l : 0; b.oz = l ? oz / l : 0;
    if (this.shown < this.most) {
      const sink = this._sink.again(b.x, b.y, b.z);
      this.cutter.chunk(cells, sink);
      this._show(b, sink);
    }
    return b;
  }

  /** How many cubic metres of house there are in a cell. */
  volumeOf(c, k) {
    const high = c.ys[k + 1] - c.ys[k];
    if (c.house.free || c.open) return CELL * CELL * high * 0.6;
    if (c.cover === undefined) {
      c.cover = 0;
      for (const p of this.cutter._plan(c).polys) {
        let a = 0;
        for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; a += p[i] * p[j + 1] - p[j] * p[i + 1]; }
        c.cover += Math.abs(a) / 2;
      }
      c.cover = Math.max(2, Math.min(CELL * CELL * 1.4, c.cover));
    }
    return c.cover * high;
  }

  /**
   * Lets chunks go, all of one collapse together.
   *
   * @param {Array} bodies out of `chunk`
   * @param {{x: number, z: number}} from where it gave way: what is further off goes later
   */
  release(bodies, from) {
    const r = this.random;
    bodies.sort((a, b) => a.y - a.hy - b.y + b.hy);
    const tops = new Map();
    for (const b of bodies) {
      b.under = [];
      const seen = new Set();
      for (const [c] of b.cells) {
        if (seen.has(c.key)) continue;
        seen.add(c.key);
        const t = tops.get(c.key);
        if (t && !b.under.includes(t)) { b.under.push(t); t.over++; }
        tops.set(c.key, b);
      }
      // Those that stand on others go when those do.
      b.wait = b.under.length ? Math.max(...b.under.map((u) => u.wait)) + 0.02 : Math.hypot(b.x - from.x, b.z - from.z) / 34 + r() * 0.12;
      const out = 0.25 + r() * 0.9;
      b.vx = b.ox * out + (r() - 0.5) * 0.4; b.vz = b.oz * out + (r() - 0.5) * 0.4;
      // The top goes out over the foot.
      const lean = b.ox || b.oz ? 0.05 + r() * 0.22 : 0;
      b.wx = b.oz * lean + (r() - 0.5) * 0.16; b.wy = (r() - 0.5) * 0.12; b.wz = -b.ox * lean + (r() - 0.5) * 0.16;
      this._join(b);
    }
  }

  _join(b) { this.list.push(b); this._place(b); }

  _place(b) { if (b.run) this.card.place(b.run.id, b.qx, b.qy, b.qz, b.qw, b.x, b.y, b.z, 1 + b.bend); }

  /**
   * Lets chunks go over together, about an edge.
   *
   * @param {{x, y, z, dx, dz}} edge a point of it and which way it goes
   * @param {number} [lean] how far it has gone over already
   * @param {number} [speed] and how fast it goes
   */
  topple(bodies, edge, lean = 0.02, speed = 0, lies = null) {
    let mx = 0, my = 0, mz = 0, m = 0;
    for (const b of bodies) { const w = b.volume || 1; mx += b.x * w; my += b.y * w; mz += b.z * w; m += w; }
    mx /= m; my /= m; mz /= m;
    const arm = Math.max(0.6, Math.hypot((mx - edge.x) * edge.dx + (mz - edge.z) * edge.dz, my - edge.y));
    const g = { ...edge, a: 0, w: speed, lean: Math.max(lean, Math.atan2((mx - edge.x) * edge.dx + (mz - edge.z) * edge.dz, Math.max(0.1, my - edge.y))), arm, bodies, lies, age: 0, own: new Set() };
    for (const b of bodies) {
      b.group = g; b.rx = b.x - edge.x; b.ry = b.y - edge.y; b.rz = b.z - edge.z;
      for (const [c] of b.cells || []) g.own.add(c.key);
      this._join(b);
    }
    this.groups.push(g);
    return g;
  }

  /** A slab out of the front of one cell of a chunk, going the way that goes. */
  slab(c, k, part, across, up, b = null, push = null) {
    if (this.shown >= this.most) return null;
    const L = this.lattice, r = this.random;
    const mx = L.xOf(c.cx) + CELL / 2, my = (c.ys[k] + c.ys[k + 1]) / 2, mz = L.zOf(c.cz) + CELL / 2;
    const sink = this._sink.again(mx, my, mz), at = this.cutter.panel(c, k, part, across, up, sink);
    if (!at || at.w < 0.12 || at.h < 0.12) return null;
    sink.about(at.x, at.y, at.z);
    const s = this._body('slab', at.x, at.y, at.z);
    s.tx = -at.nz; s.tz = at.nx;
    s.hx = at.w; s.hy = at.h; s.hz = Math.max(0.06, c.house.stuff.wall * 0.4);
    s.volume = at.w * at.h * s.hz * 8; s.stuff = BREAK[c.house.kind] || 0;
    if (b) {
      // Where that piece of the chunk is by now, and how it goes.
      const p = turn(b, at.x - b.sx, at.y - b.sy, at.z - b.sz), px = p[0], py = p[1], pz = p[2];
      s.x = b.x + px; s.y = b.y + py; s.z = b.z + pz;
      s.qx = b.qx; s.qy = b.qy; s.qz = b.qz; s.qw = b.qw;
      s.vx = b.vx + b.wy * pz - b.wz * py; s.vy = b.vy + b.wz * px - b.wx * pz; s.vz = b.vz + b.wx * py - b.wy * px;
      s.wx = b.wx; s.wy = b.wy; s.wz = b.wz;
    }
    const n = turn(s, at.nx, 0, at.nz), out = push ? push.out : 1.2 + r() * 3.2;
    s.vx = s.vx * 0.5 + n[0] * out + (r() - 0.5); s.vz = s.vz * 0.5 + n[2] * out + (r() - 0.5);
    s.vy = push ? push.up : s.vy * 0.25 + r() * 2.2;
    if (push && push.dx !== undefined) { s.vx += push.dx; s.vz += push.dz; }
    // Over its own foot, and a bit any way.
    const tumble = 0.6 + r() * 2.4;
    s.wx += n[2] * tumble + (r() - 0.5) * 1.6; s.wy += (r() - 0.5) * 1.4; s.wz += -n[0] * tumble + (r() - 0.5) * 1.6;
    this._show(s, sink);
    if (!s.run) return null;
    this._join(s);
    return s;
  }

  // --- a step ---------------------------------------------------------------

  /** What something at a height over a place would come down on there. */
  _under(x, z, y) {
    const U = this._u;
    U.y = this.world.groundHeight(x, z); U.c = null; U.k = -1;
    const c = this.lattice.columnAt(x, z);
    if (!c || !c.ys) return U;
    for (let k = c.n - 1; k >= 0; k--) {
      if (c.ys[k + 1] > y + 0.9 || !c.stands(k)) continue;
      if (c.ys[k + 1] > U.y) { U.y = c.ys[k + 1]; U.c = c; U.k = k; }
      break;
    }
    return U;
  }

  /** Whether a point is inside a room that stands. */
  _inside(x, y, z) {
    const c = this.lattice.columnAt(x, z);
    if (!c || !c.ys) return null;
    const k = c.storey(y);
    return c.stands(k) && y > c.ys[k] - 0.2 && y < c.ys[k + 1] - 0.4 ? c : null;
  }

  update(dt) {
    if (!this.list.length && !this.groups.length) return;
    // Never in steps so long that a slab is through the ground before it knows.
    const steps = Math.max(1, Math.min(4, Math.ceil(dt / 0.018))), h = Math.min(dt, 0.08) / steps;
    for (let s = 0; s < steps; s++) {
      for (let i = this.groups.length - 1; i >= 0; i--) if (this._swing(this.groups[i], h)) this.groups.splice(i, 1);
      // What is made on the way joins at the end and moves from the next step.
      for (let i = 0, n = this.list.length; i < n; i++) {
        const b = this.list[i];
        if (!b.live || b.group) continue;
        if (b.kind === 'slab') this._tumble(b, h); else this._drop(b, h);
      }
    }
    let n = 0;
    for (const b of this.list) { if (!b.live) continue; this.list[n++] = b; this._place(b); }
    this.list.length = n;
  }

  /** A chunk, falling or being crushed. */
  _drop(b, dt) {
    if (b.wait > 0) { b.wait -= dt; return; }
    if (b.sx === undefined) { b.sx = b.x; b.sy = b.y; b.sz = b.z; }
    b.age += dt;
    let below = false;
    for (const u of b.under || []) if (u.live) below = true;
    b.vy -= G * (below ? FALL.through : 1) * dt;
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    spin(b, dt);
    const high = reach(b);
    // Not through the one below.
    if (b.under) {
      for (let i = b.under.length - 1; i >= 0; i--) {
        const u = b.under[i];
        if (!u.live) { b.under.splice(i, 1); if (!b.under.length) b.vy *= FALL.after; continue; }
        const top = u.y + u.hy + b.hy - 0.06;
        if (b.y < top) { b.y = top; b.vy = Math.max(b.vy, u.vy); }
      }
    }
    const bottom = b.y - high;
    // Asked in one place, or in four under a wide one.
    let hits = 0, n = 0, floor = -Infinity, sx = 0, sz = 0, room = null, at = -1;
    const wide = b.hx > 2.2 || b.hz > 2.2, qx = wide ? b.hx * 0.5 : 0, qz = wide ? b.hz * 0.5 : 0;
    for (let i = 0; i < (wide ? 4 : 1); i++) {
      const ox = i & 1 ? qx : -qx, oz = i & 2 ? qz : -qz, u = this._under(b.x + ox, b.z + oz, b.down ? -1e9 : b.y);
      n++;
      floor = Math.max(floor, u.y);
      if (bottom >= u.y - 0.12) continue;
      hits++; sx += ox; sz += oz;
      if (u.c) { room = u.c; at = u.k; }
    }
    if (b.y < -200 || b.age > 25) { this._let(b); return; }
    if (!hits) return;
    if (hits * 2 < n) {
      // Caught on one corner: it goes over that way.
      b.vy *= 1 - 2.4 * dt; b.wx -= sz * 1.1 * dt; b.wz += sx * 1.1 * dt;
      if (b.y - floor > -b.hy * 0.2) return;
    }
    if (room) { this._land(b, room, at, floor); return; }
    this._crush(b, dt, floor, bottom, high);
  }

  /** A chunk that comes down on a room that stands. */
  _land(b, c, k, floor) {
    const v = Math.max(0, -b.vy), fell = (v * v) / (2 * G), each = FALL.blow * Math.max(0.6, fell);
    // Two storeys on top of each other hit twice as hard as one.
    const gave = this.onRoom ? this.onRoom(c, k, each * Math.max(1, b.hy / 1.9), b) : false;
    if (gave) { b.vy *= 0.6; return; }
    // It held. What came down on it breaks up there and goes over the edge.
    this._shed(b, 0.9);
    if (this.onGround) this.onGround(b.x, floor, b.z, b.volume, v, b);
    this.heapUp(b, b.volume * LEAVES * 0.55);
    this._let(b);
  }

  /** What is left of a chunk goes to the foot of what it broke on. */
  heapUp(b, volume) { this.heaps.pour(b.x + b.ox * 3, b.z + b.oz * 3, volume, Math.max(b.hx, b.hz) + 0.6, b.stuff); }

  /** A chunk that has met the ground goes into it from below, and to rubble. */
  _crush(b, dt, floor, bottom, high) {
    const v = Math.max(0, -b.vy);
    if (!b.down) {
      b.down = true;
      b.bend = Math.max(b.bend, FALL.bend);
      this._shed(b, FALL.slabs);
      if (this.onGround) this.onGround(b.x, floor, b.z, b.volume, v, b);
    }
    const part = Math.max(b.part, Math.min(1, (floor - bottom) / (2 * high)));
    b.owed += (part - b.part) * b.volume * LEAVES;
    b.part = part;
    b.bend = Math.max(b.bend, FALL.bend + (FALL.crushed - FALL.bend) * part);
    // With others still coming down on top of it, it is held by nothing.
    const pressed = b.over > 0;
    const done = part > 0.93 || (v < 0.5 && !pressed) || b.age > 20;
    if (b.owed > 5 || done) {
      this.heaps.pour(b.x, b.z, done ? b.owed + (part > 0.6 ? (1 - part) * b.volume * LEAVES * 0.6 : 0) : b.owed, Math.max(b.hx, b.hz) * 0.9, b.stuff);
      b.owed = 0;
    }
    if (done) {
      // The last of a stack can stay as it lies, if enough of it looks out.
      if (part < 0.72 && b.mesh && this.random() < 0.75 && !(this.taken && this.taken(b.x, b.z, Math.max(b.hx, b.hz) + 0.5))) this._rest(b);
      else { if (part < 0.72) this.heaps.pour(b.x, b.z, (1 - part) * b.volume * LEAVES * 0.4, Math.max(b.hx, b.hz), b.stuff); this._let(b); }
      return;
    }
    b.vy += (pressed ? G * FALL.through : G + FALL.stop + FALL.drag * v) * dt;
    if (b.vy > -0.2 && !pressed) b.vy = -0.2;
    const hold = Math.max(0, 1 - 3.5 * dt);
    b.vx *= hold; b.vz *= hold;
    // It settles askew.
    b.wx *= 1 - 1.4 * dt; b.wz *= 1 - 1.4 * dt; b.wy *= hold;
  }

  /** Slabs come off the front of a chunk. */
  _shed(b, share) {
    if (!b.cells || !b.run) return;
    const r = this.random, room = Math.max(0.15, 1 - this.shown / this.most);
    for (const [c, k] of b.cells) {
      if (!(c.st[k] & SKIN) || r() > share * room * 1.4) continue;
      const across = r() < 0.55 ? 2 : 1, up = r() < 0.5 ? 2 : 1;
      this.slab(c, k, (r() * across * up) | 0, across, up, b);
    }
  }

  /** A group on its way over. @returns {boolean} whether it has done with it */
  _swing(g, dt) {
    g.age += dt;
    g.w += (G / (FALL.arm * g.arm)) * Math.sin(Math.min(1.6, g.a + g.lean)) * dt;
    g.a += g.w * dt;
    const s = Math.sin(g.a / 2), qx = g.dz * s, qz = -g.dx * s, qw = Math.cos(g.a / 2);
    let hit = false;
    for (const b of g.bodies) {
      b.qx = qx; b.qy = 0; b.qz = qz; b.qw = qw;
      const p = turn(b, b.rx, b.ry, b.rz);
      b.x = g.x + p[0]; b.y = g.y + p[1]; b.z = g.z + p[2];
      if (hit || g.a < 0.05) continue;
      if (g.lies) { if (this._tip(b, g)) hit = true; continue; }
      if (b.y - reach(b) * 0.6 < this.world.groundHeight(b.x, b.z)) { hit = true; continue; }
      const c = this._inside(b.x, b.y, b.z);
      if (c && !g.own.has(c.key)) hit = true;
    }
    if (g.lies) {
      if (!hit && g.a < 1.55 && g.age < 8) return false;
      for (const b of g.bodies) { b.group = null; this._let(b); }
      g.lies(Math.min(1.56, g.a));
      return true;
    }
    if (!hit && g.a < FALL.breaks && g.age < 14) return false;
    const r = this.random;
    for (const b of g.bodies) {
      b.group = null;
      b.sx = g.x + b.rx; b.sy = g.y + b.ry; b.sz = g.z + b.rz;
      b.wx = g.dz * g.w; b.wz = -g.dx * g.w; b.wy = (r() - 0.5) * 0.2;
      const px = b.x - g.x, py = b.y - g.y, pz = b.z - g.z, f = 0.92 + r() * 0.16;
      b.vx = (b.wy * pz - b.wz * py) * f + (r() - 0.5) * 0.6; b.vy = (b.wz * px - b.wx * pz) * f; b.vz = (b.wx * py - b.wy * px) * f + (r() - 0.5) * 0.6;
      b.wx *= 0.7 + r() * 0.6; b.wz *= 0.7 + r() * 0.6;
      b.ox = g.dx; b.oz = g.dz;
    }
    return true;
  }

  /** Whether a post has met something with the end of it that gets there first. */
  _tip(b, g) {
    const [out, up] = b.tip, c = Math.cos(g.a), s = Math.sin(g.a), along = out * c + up * s;
    const x = g.x + g.dx * along, y = g.y + up * c - out * s, z = g.z + g.dz * along;
    return y < this.world.groundHeight(x, z) + 0.06 || (g.a > 0.3 && !!this._inside(x, y, z));
  }

  /** A slab: a box whose corners knock against what is there. */
  _tumble(b, dt) {
    b.age += dt;
    b.vy -= G * dt;
    const x = b.x, z = b.z;
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    spin(b, dt);
    const wall = this._inside(b.x, b.y, b.z);
    if (wall && !this._inside(x, b.y, z)) { b.x = x; b.z = z; b.vx *= -0.25; b.vz *= -0.25; b.wx *= 0.6; b.wz *= 0.6; }
    // Its three ways, as it is turned now.
    let p = turn(b, b.tx, 0, b.tz);
    const ax = p[0], ay = p[1], az = p[2];
    p = turn(b, 0, 1, 0);
    const ux = p[0], uy = p[1], uz = p[2];
    p = turn(b, -b.tz, 0, b.tx);
    const nx = p[0], ny = p[1], nz = p[2];
    const { hx, hy, hz } = b, side = ny > 0 ? -hz : hz;
    const ia = 3 / (hy * hy + hz * hz), iu = 3 / (hx * hx + hz * hz), iz = 3 / (hx * hx + hy * hy);
    let hits = 0, deepest = 0, on = null;
    for (let i = 0; i < 4; i++) {
      const sa = i & 1 ? hx : -hx, su = i & 2 ? hy : -hy;
      const rx = ax * sa + ux * su + nx * side, ry = ay * sa + uy * su + ny * side, rz = az * sa + uz * su + nz * side;
      const f = this._under(b.x + rx, b.z + rz, b.y + ry), deep = f.y - b.y - ry;
      if (deep <= 0) continue;
      hits++;
      if (f.c) on = [f.c, f.k];
      deepest = Math.max(deepest, deep);
      const vy = b.vy + b.wz * rx - b.wx * rz;
      if (vy >= 0) continue;
      // Up through that corner. The arm is r x up.
      let a = -rz * ax + rx * az, u = -rz * ux + rx * uz, n = -rz * nx + rx * nz;
      const k = 1 + a * a * ia + u * u * iu + n * n * iz, j = (-(1 + (vy < -1.2 ? FALL.bounce : 0)) * vy) / k;
      b.vy += j;
      a *= ia * j; u *= iu * j; n *= iz * j;
      b.wx += ax * a + ux * u + nx * n; b.wy += ay * a + uy * u + ny * n; b.wz += az * a + uz * u + nz * n;
      // And what holds it from sliding on, no more than it is pressed down.
      const vx = b.vx + b.wy * rz - b.wz * ry, vz = b.vz + b.wx * ry - b.wy * rx, s = Math.hypot(vx, vz);
      if (s < 1e-4) continue;
      const tx = vx / s, tz = vz / s, cx = ry * tz, cy = rz * tx - rx * tz, cz = -ry * tx;
      let ta = cx * ax + cy * ay + cz * az, tu = cx * ux + cy * uy + cz * uz, tn = cx * nx + cy * ny + cz * nz;
      const h = Math.min(FALL.grip * j, s / (1 + ta * ta * ia + tu * tu * iu + tn * tn * iz));
      b.vx -= tx * h; b.vz -= tz * h;
      ta *= ia * h; tu *= iu * h; tn *= iz * h;
      b.wx -= ax * ta + ux * tu + nx * tn; b.wy -= ay * ta + uy * tu + ny * tn; b.wz -= az * ta + uz * tu + nz * tn;
    }
    if (hits) {
      if (!b.down) { b.down = true; b.bend = FALL.bow; if (this.onGround) this.onGround(b.x, b.y - deepest, b.z, b.volume, -b.vy, b); }
      b.y += deepest * 0.45;
      const ease = Math.max(0, 1 - 2.2 * dt);
      b.wx *= ease; b.wy *= ease; b.wz *= ease;
      b.on = on;
    }
    // On a slope of rubble it never quite holds still, and rocks from one
    // corner to the next, so the longer it has been down the less it takes.
    if (b.down) b.lain += dt;
    if (hits > 1 || (hits && b.lain > 0.9)) b.touch = 0.15; else b.touch -= dt;
    const still = b.touch > 0 && b.vx * b.vx + b.vy * b.vy + b.vz * b.vz + (b.wx * b.wx + b.wy * b.wy + b.wz * b.wz) * 0.3 < 0.16 + b.lain * 0.25;
    b.still = still ? b.still + dt : 0;
    if (b.still > 0.3 || (hits && b.age > 7)) this._rest(b);
    else if (b.age > 14 || b.y < -200) this._let(b);
  }

  // --- what comes to rest ---------------------------------------------------

  /** Leaves a body where it is, as a part of what lies about in that tile. */
  _rest(b) {
    const m = b.mesh, w = this.world, t = w.tileIndex(b.x, b.z);
    if (m && t >= 0) {
      const [ox, oz] = w.tileOrigin(t), v = new DataView(m.bytes.buffer, m.bytes.byteOffset, m.bytes.length);
      const at = [0, 0, 0], id = b.run ? b.run.id : 0;
      for (let i = 0; i < m.n; i++) {
        const o = i * VERTEX_STRIDE;
        for (let k = 0; k < 3; k++) at[k] = v.getInt16(o + k * 2, true) / POS_SCALE;
        if (b.bend) bent(at, id, b.bend);
        let p = turn(b, at[0], at[1], at[2]);
        v.setInt16(o, Math.round((p[0] + b.x - ox) * POS_SCALE), true);
        v.setInt16(o + 2, Math.round((p[1] + b.y) * POS_SCALE), true);
        v.setInt16(o + 4, Math.round((p[2] + b.z - oz) * POS_SCALE), true);
        p = turn(b, v.getInt8(o + 6), v.getInt8(o + 7), v.getInt8(o + 8));
        v.setInt8(o + 6, Math.round(p[0])); v.setInt8(o + 7, Math.round(p[1])); v.setInt8(o + 8, Math.round(p[2]));
      }
      let list = this.rests.get(t);
      if (!list) { list = []; this.rests.set(t, list); }
      const big = b.kind === 'chunk', g = w.groundHeight(b.x, b.z), top = b.y + reach(b) * 0.8;
      const q = { ...m, x: b.x, y: b.y, z: b.z, big, stuff: b.stuff, volume: big ? b.volume * LEAVES * (1 - b.part) : 0, on: b.on ? [b.on[0].key, b.on[1]] : null, walls: null, foot: 0 };
      this._foot(q, ox, oz);
      list.push(q);
      if (big && top > g + 0.6) { q.walls = walls(b, g - 1, top); w.collisionCache.delete(t); this.cleared.add(t); }
      // Not without end: the oldest small ones are ground to dust.
      let corners = 0;
      for (const q of list) corners += q.n;
      while (corners > 36000 && list.length > 1) { const q = list.shift(); corners -= q.n; }
      this.dirty.add(t);
    }
    this._let(b);
  }

  /**
   * Takes away what lay where something has been dug or gone off, or on a
   * floor that has gone.
   * @returns {Array} the big ones among them
   */
  sweep(gone) {
    const big = [];
    for (const [t, list] of this.rests) {
      const keep = [];
      for (const q of list) { if (!gone(q)) keep.push(q); else if (q.big) { big.push(q); this.cleared.add(t); } }
      if (keep.length === list.length) continue;
      if (keep.length) this.rests.set(t, keep); else this.rests.delete(t);
      this.dirty.add(t);
    }
    return big;
  }

  /** The corner a piece stands on, and how far over the ground that is. */
  _foot(q, ox, oz) {
    const v = new DataView(q.bytes.buffer, q.bytes.byteOffset, q.bytes.length), w = this.world;
    let low = Infinity;
    for (let i = 0, o = 0; i < q.n; i++, o += VERTEX_STRIDE) {
      const up = v.getInt16(o + 2, true) / POS_SCALE - w.groundHeight(v.getInt16(o, true) / POS_SCALE + ox, v.getInt16(o + 4, true) / POS_SCALE + oz);
      if (up < low) { low = up; q.foot = o; }
    }
    return low;
  }

  /**
   * What lies on rubble goes down with it when that is thrown away or slides,
   * as far as the next corner of it that meets something.
   */
  _sag(q, ox, oz) {
    const v = new DataView(q.bytes.buffer, q.bytes.byteOffset, q.bytes.length), o = q.foot, w = this.world;
    if (v.getInt16(o + 2, true) / POS_SCALE - w.groundHeight(v.getInt16(o, true) / POS_SCALE + ox, v.getInt16(o + 4, true) / POS_SCALE + oz) < 0.12) return;
    const by = Math.round(-this._foot(q, ox, oz) * POS_SCALE);
    if (by > -3) return;
    for (let i = 0, o = 2; i < q.n; i++, o += VERTEX_STRIDE) v.setInt16(o, v.getInt16(o, true) + by, true);
    if (q.walls) for (let i = 5; i < q.walls.length; i += 6) q.walls[i] += by / POS_SCALE;
    q.y += by / POS_SCALE;
  }

  /** Everything that lies in a tile, into a sink with the tile's own metres. */
  lie(t, sink) {
    const [ox, oz] = this.world.tileOrigin(t);
    for (const q of this.rests.get(t) || []) {
      if (!q.on) this._sag(q, ox, oz);
      sink.need(q.n, q.m);
      const at = sink.n;
      sink.bytes.set(q.bytes.subarray(0, q.n * VERTEX_STRIDE), at * VERTEX_STRIDE);
      sink.n += q.n;
      for (let i = 0; i < q.m; i++) sink.idx[sink.m++] = q.idx[i] + at;
    }
  }
}
