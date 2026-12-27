// Every light that is not the sun.
//
// Once a frame everything that shines is written into one list: the flash of
// an explosion, the fire it leaves, what is flying, the muzzle in your hands,
// the headlamps, the pads, and at night the lanterns along the street. The
// renderer asks for the ones that matter from where the camera stands and
// lights the city with them. The two upper tiers take dozens and draw a box
// round each (src/shaders/next.js); the two lower ones take the nearest few
// into the shaders that draw the walls (LAMPS in src/shaders/common.js).
//
// Nothing in the game knows it is a lamp. The lists are the ones the game
// already keeps, handed over by reference in `sources`, so whatever starts to
// glow tomorrow lights the street without anybody having to think of it.
//
// How bright: the number a lamp carries is what falls on a wall one metre
// away from it, in the same measure as the sun, which is about three at noon.
// It drops with the square of the distance, so a hand grenade at three
// hundred is as bright as noon ten metres away and gone at forty.

import { MAT, FACADE_FLAG, POS_SCALE, HEIGHT_SCALE, VERTEX_STRIDE } from '../shared/constants.js';
import { tileMesh } from '../engine/world.js';
import { clamp } from '../engine/math.js';
import { glowOf } from '../engine/puffmaps.js';
import { carOf, hullOf } from '../game/coaches.js';

/** How many can be handed over in one frame. */
export const MAX_LAMPS = 96;
/** And how many the shaders of the lower tiers have room for. */
export const MAX_NEAR = 8;

/** What each thing in flight gives off: a colour, and how much of it. */
const SHOT = {
  rocket: [1.0, 0.62, 0.28, 30],
  incendiary: [1.0, 0.45, 0.12, 5],
  plasma: [0.25, 0.80, 1.0, 14],
  ultra: [0.25, 0.80, 1.0, 60],
  blast: [1.0, 0.50, 0.14, 26],
  ultraBlast: [1.0, 0.50, 0.14, 80],
  splinter: [1.0, 0.70, 0.35, 4],
  void: [0.62, 0.30, 1.0, 34],
  voidMaw: [0.62, 0.30, 1.0, 70],
  voidStorm: [0.62, 0.30, 1.0, 60],
  fireball: [1.0, 0.42, 0.10, 32],
  warhead: [1.0, 0.70, 0.35, 160],
  nuke: [1.0, 0.70, 0.35, 120],
  bolt: [1.0, 0.55, 0.20, 6],
  flare: [1.0, 0.16, 0.08, 40],
  core: [0.35, 0.70, 1.0, 34],
  goo: [0.35, 1.0, 0.30, 7],
  beacon: [1.0, 0.15, 0.10, 8],
};
const SHOT_PLAIN = [1.0, 0.75, 0.45, 5];

/** The pads, in the colours of their rims (render/actors.js). */
const PAD = {
  ammo: [1.0, 0.62, 0.15], health: [1.0, 0.20, 0.16], quad: [0.45, 0.35, 1.0],
  ultra: [0.25, 0.75, 1.0], overload: [1.0, 0.35, 0.75],
};

/** In place of an edge: this one comes out of what is held, which it goes past more than onto. */
const OWN = -4;
/** What is in your hands, for the weapons that do not burn powder. */
const MUZZLE = {
  plasma: [0.30, 0.80, 1.0], rail: [0.40, 0.75, 1.0], tesla: [0.45, 0.60, 1.0], void: [0.65, 0.35, 1.0],
  goo: [0.35, 1.0, 0.30], maw: [0.40, 1.0, 0.35],
};
const POWDER = [1.0, 0.70, 0.36];

/** A lantern: the light of the ones along Unter den Linden, warm and white. */
export const LANTERN = { colour: [1.0, 0.76, 0.46], power: 26, reach: 17, edge: 0.10 };
/** A pair of headlamps, as the one beam they are from ten metres on. */
const HEADLAMP = { colour: [1.0, 0.93, 0.80], power: 150, reach: 46, edge: 0.90 };
/** What a traffic light shows, by the number the drawing takes: how high, and in what colour. */
const RED = [3.22, 1.0, 0.07, 0.03], AMBER = [2.9, 1.0, 0.50, 0.05], GREEN = [2.58, 0.10, 1.0, 0.35];
const SIGNAL = [[RED], [RED, AMBER], [GREEN], [AMBER], []];

/** What a lantern is made of in the tile: one glass box, a hand high. */
const LANTERN_HEIGHT = Math.round(0.22 * HEIGHT_SCALE);
const LANTERN_VERTS = 24;

/**
 * Where the lanterns are in a tile, in metres from its corner. They are not
 * written down anywhere: they are glass boxes in the tile's mesh like any
 * other, told apart by how high they are. So a post that has been blown over
 * or a district built before there were lights needs nothing done to it.
 *
 * One that has gone, or is on its way over, still has its corners in the tile
 * and none of its triangles, and gives no light.
 *
 * @returns {Float32Array} xyz for each
 */
export function lanternsIn(mesh) {
  const { buffer, vOff, vCount, iOff, iCount, i32 } = mesh;
  const bytes = new Uint8Array(buffer, vOff, vCount * VERTEX_STRIDE);
  const at = [], from = [];
  let run = 0, sx = 0, sy = 0, sz = 0;
  const short = (o) => ((bytes[o] | (bytes[o + 1] << 8)) << 16) >> 16;
  for (let i = 0, o = 0; i < vCount; i++, o += VERTEX_STRIDE) {
    if (bytes[o + 14] !== MAT.GLASS || !(bytes[o + 17] & FACADE_FLAG.NO_WINDOWS)
      || bytes[o + 18] !== LANTERN_HEIGHT || bytes[o + 19] !== 0) { run = 0; continue; }
    if (run === 0) { sx = 0; sy = 0; sz = 0; }
    sx += short(o); sy += short(o + 2); sz += short(o + 4);
    if (++run < LANTERN_VERTS) continue;
    const k = 1 / (LANTERN_VERTS * POS_SCALE);
    at.push(sx * k, sy * k, sz * k);
    from.push(i + 1 - LANTERN_VERTS);
    run = 0;
  }
  if (!at.length || !iCount) return new Float32Array(at);
  const list = new Uint8Array(buffer, iOff, iCount * (i32 ? 4 : 2)), drawn = new Uint8Array(vCount);
  if (i32) for (let p = 0; p < list.length; p += 4) drawn[list[p] | (list[p + 1] << 8) | (list[p + 2] << 16) | (list[p + 3] << 24)] = 1;
  else for (let p = 0; p < list.length; p += 2) drawn[list[p] | (list[p + 1] << 8)] = 1;
  return new Float32Array(at.filter((_, i) => drawn[from[Math.floor(i / 3)]]));
}

/** One light. Kept and used again, because there are a hundred a frame. */
class Lamp {
  constructor() {
    this.x = 0; this.y = 0; this.z = 0; this.reach = 0;
    this.r = 0; this.g = 0; this.b = 0; this.halo = 0;
    this.ax = 0; this.ay = 0; this.az = 0; this.edge = -2;
    this.score = 0;
  }
}

/** Whether a spark only takes light and gives none: grey, too dim to glow, or a drop of poison. */
export function isDust(s) {
  const top = Math.max(s.r, s.g, s.b);
  return top < 0.55 || Math.max(top - s.r, top - s.g, top - s.b) < 0.18 || (s.g === top && top < 0.7);
}

// What burns is soot, and it glows by how hot it is: from the red of a coal at
// fifteen hundred kelvin to the yellow of a flame at two thousand seven hundred
// and beyond. Both the colour and how much of it there is follow from that, so
// a fire that cools does not fade, it goes out: at half the heat a fifteenth of
// the light is left.
const WARM = Array.from({ length: 34 }, (_, i) => {
  const c = glowOf(1500 + 1250 * (i / 32) * 1.3), much = 11 * c.power / glowOf(2750).power;
  return [c.r * much, c.g * much, c.b * much];
});

/**
 * The light of a puff that burns, a white wall in the noon sun being about
 * three: how bright by how hot, and what colour, unless it has one of its own.
 */
export function fireOf(p, out) {
  if (!(p.heat > 0.01)) { out[0] = out[1] = out[2] = 0; return out; }
  const h = Math.min(1.3, p.heat);
  if (p.tinted) {
    const much = 11 * Math.pow(h, 2.4);
    out[0] = p.gr * much; out[1] = p.gg * much; out[2] = p.gb * much;
    return out;
  }
  const at = h / 1.3 * 32, i = Math.floor(at), t = at - i, a = WARM[i], b = WARM[i + 1];
  out[0] = a[0] + (b[0] - a[0]) * t; out[1] = a[1] + (b[1] - a[1]) * t; out[2] = a[2] + (b[2] - a[2]) * t;
  return out;
}

/**
 * What a fire may give on the two lower tiers. Their noon is two fifths of the
 * other two's, and their eye does not get used to the light: a car going up at
 * night would leave nothing but white.
 */
const PLAIN_FIRE = { share: 0.4, most: 520 };

/** How far a lamp of this power is worth following, down to this much light. */
export const reachOf = (power, least) => clamp(Math.sqrt(power / least), 1.5, 95);

const CELLS = 64;

export class Lamps {
  constructor(tiles) {
    this.tiles = tiles;
    /** What the game keeps anyway, by reference, or null. */
    this.sources = { effects: null, air: null, shots: null, vehicles: null, pads: null, signals: null, muzzle: null, more: null };
    this.data = new Float32Array(MAX_LAMPS * 12);
    this.count = 0;
    this.haze = 0;
    this._fire = [0, 0, 0];
    this.enabled = true;
    this._pool = [];
    this._n = 0;
    this._picked = [];
    this._few = false;
    this._known = new WeakMap();       // a tile on the card -> its lanterns
    // Fire is not one light and it is not three hundred either. What burns is
    // put into boxes four metres across, and each box is a light where the
    // middle of its fire is.
    this._cell = Array.from({ length: CELLS }, () => ({ key: 0, live: false, w: 0, x: 0, y: 0, z: 0, r: 0, g: 0, b: 0, p: 0 }));
    // The nearest few again, as the lower tiers' shaders take them.
    this.near = {
      count: 0, at: new Float32Array(MAX_NEAR * 4),
      colour: new Float32Array(MAX_NEAR * 4), aim: new Float32Array(MAX_NEAR * 4),
    };
    this.stats = { all: 0, shown: 0, lanterns: 0 };
  }

  /** A light in every direction, for this frame. */
  bulb(x, y, z, r, g, b, power, reach, halo = 0.2) {
    const l = this._pool[this._n] || (this._pool[this._n] = new Lamp());
    this._n++;
    l.x = x; l.y = y; l.z = z; l.reach = reach;
    l.r = r * power; l.g = g * power; l.b = b * power; l.halo = halo;
    l.edge = -2;
    return l;
  }

  /** A light with a direction, as wide as `edge` is the cosine of. */
  beam(x, y, z, ax, ay, az, edge, r, g, b, power, reach, halo = 1) {
    const l = this.bulb(x, y, z, r, g, b, power, reach, halo);
    const n = Math.hypot(ax, ay, az) || 1;
    l.ax = ax / n; l.ay = ay / n; l.az = az / n; l.edge = edge;
    return l;
  }

  /** Puts a little fire into the box it is in. */
  _burn(x, y, z, r, g, b, power, most = false) {
    const ix = Math.floor(x * 0.25), iy = Math.floor(y * 0.25), iz = Math.floor(z * 0.25);
    const key = (Math.imul(ix, 73856093) ^ Math.imul(iy, 19349663) ^ Math.imul(iz, 83492791)) | 0;
    let at = (key >>> 0) % CELLS;
    for (let tries = 0; tries < 12; tries++, at = (at + 1) % CELLS) {
      const c = this._cell[at];
      if (!c.live) {
        c.live = true; c.key = key; c.w = 0; c.p = 0;
        c.x = 0; c.y = 0; c.z = 0; c.r = 0; c.g = 0; c.b = 0;
      } else if (c.key !== key) continue;
      c.w += power;
      c.x += x * power; c.y += y * power; c.z += z * power;
      c.r += r * power; c.g += g * power; c.b += b * power;
      c.p = most ? Math.max(c.p, power) : c.p + power;
      return;
    }
  }

  /**
   * What burns in the air, which is the fire itself: a ball of it gives as
   * much as it is bright and wide. Half of that, because in a heap of them
   * each stands in front of another.
   */
  _fromAir(list, eye) {
    for (const p of list) {
      if (!p.alive || p.heat < 0.12 || p.wait > 0) continue;
      const dx = p.x - eye[0], dz = p.z - eye[2];
      if (dx * dx + dz * dz > 700 * 700) continue;
      const c = fireOf(p, this._fire), top = Math.max(c[0], c[1], c[2]);
      this._burn(p.x, p.y, p.z, c[0] / top, c[1] / top, c[2] / top, top * p.size * p.size * 0.5);
    }
  }

  /** Explosions, sparks and the columns of light, out of one pool. */
  _fromEffects(list, eye, least) {
    for (const s of list) {
      if (!s.alive) continue;
      const k = s.kind;
      // Tracers are gone before you see what they lit; blood gives none.
      if (k !== 1 && k !== 2 && k !== 5) continue;
      const top = Math.max(s.r, s.g, s.b);
      const life = s.maxLife > 0 ? clamp(s.life / s.maxLife, 0, 1) : 0;
      if (k === 1) {
        if (s.size < 0.05 || isDust(s)) continue;
        const dx = s.ax - eye[0], dz = s.az - eye[2];
        if (dx * dx + dz * dz > 260 * 260) continue;
        this._burn(s.ax, s.ay, s.az, s.r / top, s.g / top, s.b / top, s.size * s.size * 9 * life);
      } else if (k === 2) {
        // Bright at once and gone with the square of what is left of it.
        this._burn(s.ax, s.ay, s.az, s.r / top, s.g / top, s.b / top, s.size * s.size * 7 * Math.min(top, 2) * life * life);
      } else {
        // A column stands there and is put up again every frame, over the
        // last few of itself, so the brightest counts and not the sum.
        this._burn(s.ax, s.ay + 1.6, s.az, s.r / top, s.g / top, s.b / top,
          clamp(s.size * s.size, 0.2, 40) * 16 * Math.min(top, 2), true);
      }
    }
  }

  /** And every box with fire in it is a light. */
  _light(least) {
    for (const c of this._cell) {
      if (!c.live || c.p < 0.25) continue;
      const w = 1 / c.w;
      const p = this._few ? Math.min(c.p * PLAIN_FIRE.share, PLAIN_FIRE.most) : Math.min(c.p, 6000);
      this.bulb(c.x * w, c.y * w + 0.25, c.z * w, c.r * w, c.g * w, c.b * w, p, reachOf(p, least), 0.25);
    }
  }

  _fromVehicles(list, dark, eye) {
    if (dark < 0.05) return;
    for (const v of list) {
      if (!v.alive || !(v.health > 0) || !v.spec || v.spec.kind !== 'ground') continue;
      const t = v.traffic;
      if (!(v.occupied || v.ai || v.hostile || (t && !(t.stalled > 0) && !t.crashed))) continue;
      const dx = v.x - eye[0], dz = v.z - eye[2];
      if (dx * dx + dz * dz > 170 * 170) continue;
      const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw);
      const half = (v.type === 'car' ? hullOf(carOf(v).sort).L : v.spec.length || 4.4) * 0.5 + 0.15;
      const H = HEADLAMP;
      this.beam(v.x + fx * half, v.y + 0.75, v.z + fz * half, fx, -0.10, fz, H.edge,
        H.colour[0], H.colour[1], H.colour[2], H.power * dark, H.reach, 0.06);
      // The tail lamps light the road behind it and not the tail they are in.
      this.beam(v.x - fx * (half - 0.05), v.y + 0.80, v.z - fz * (half - 0.05), -fx, -0.30, -fz, 0.08, 1.0, 0.06, 0.03, 1.9 * dark, 4.5, 0.3);
    }
  }

  /** The traffic lights, each on the road and the cars in front of it. */
  _fromSignals(list, dark, eye) {
    if (dark < 0.05) return;
    for (const m of list) {
      const dx = m.x - eye[0], dz = m.z - eye[2];
      if (dx * dx + dz * dz > 70 * 70) continue;
      for (const [up, r, g, b] of SIGNAL[m.light] || []) {
        this.bulb(m.x - Math.sin(m.yaw) * 0.45, m.y + up, m.z - Math.cos(m.yaw) * 0.45, r, g, b, 3.2 * dark, 7, 0.5);
      }
    }
  }

  /** The lanterns of the streets round the camera. */
  _fromStreets(level, eye) {
    if (level < 0.03 || !this.tiles) return;
    const L = LANTERN;
    const p = L.power * level;
    let n = 0;
    for (const tile of this.tiles.resident.values()) {
      if (!tile.vao) continue;
      const dx = Math.max(tile.minX - eye[0], 0, eye[0] - tile.maxX);
      const dz = Math.max(tile.minZ - eye[2], 0, eye[2] - tile.maxZ);
      if (dx * dx + dz * dz > 210 * 210) continue;
      let at = this._known.get(tile);
      if (!at) {
        const rec = this.tiles.world.tiles[tile.index];
        at = rec ? lanternsIn(tileMesh(rec)) : new Float32Array(0);
        this._known.set(tile, at);
      }
      for (let i = 0; i < at.length; i += 3) {
        this.beam(tile.ox + at[i], at[i + 1] - 0.12, tile.oz + at[i + 2], 0, -1, 0, L.edge,
          L.colour[0], L.colour[1], L.colour[2], p, L.reach, 1);
        n++;
      }
    }
    this.stats.lanterns = n;
  }

  /**
   * The lights that matter from here, the most important first.
   *
   * @param {{position, forward, frustum}} camera
   * @param {number} max
   * @param {{night:number, level:number, fog:number, rain:number}} sky how dark
   *   it is, how far the lamps are up, and what is in the air
   * @returns {{count:number, data:Float32Array, haze:number}} twelve floats a
   *   light: metres from the eye and how far it reaches, the colour and its
   *   share of a halo, the way it points and the cosine of its edge
   */
  gather(camera, max, sky) {
    this._n = 0;
    this.count = 0;
    this._few = max <= MAX_NEAR;
    this.stats.lanterns = 0;
    const eye = camera.position;
    const S = this.sources;
    if (!this.enabled || max <= 0) { this._picked.length = 0; this.stats.all = 0; this.stats.shown = 0; return this; }
    // By day a lamp is followed until it no longer shows against the sun, and
    // by night until it no longer shows at all.
    const dark = clamp(sky.night, 0, 1);
    const least = 0.45 * (1 - dark) + 0.06 * dark;
    for (const c of this._cell) c.live = false;
    if (S.air) this._fromAir(S.air.list, eye);
    if (S.effects) this._fromEffects(S.effects, eye, least);
    this._light(least);
    if (S.shots) {
      for (const b of S.shots) {
        if (b.alive === false) continue;
        const c = SHOT[b.kind] || (b.spec && b.spec.light ? SHOT_PLAIN : null);
        if (c) this.bulb(b.x, b.y, b.z, c[0], c[1], c[2], c[3], reachOf(c[3], least), 0.6);
      }
    }
    if (S.vehicles) this._fromVehicles(S.vehicles, sky.level, eye);
    if (S.signals) this._fromSignals(S.signals, dark, eye);
    if (S.pads) {
      const p = 0.8 + 2.4 * dark;
      for (const q of S.pads) {
        const dx = q.x - eye[0], dz = q.z - eye[2];
        if (dx * dx + dz * dz > 80 * 80) continue;
        const c = PAD[q.kind] || PAD.ammo;
        this.bulb(q.x, q.y + 0.75, q.z, c[0], c[1], c[2], p, 4.5, 0.25);
      }
    }
    if (S.muzzle && S.muzzle.amount > 0.03) {
      const c = MUZZLE[S.muzzle.weapon] || POWDER;
      const f = camera.forward;
      const p = 34 * Math.min(1.3, S.muzzle.amount);
      this.bulb(eye[0] + f[0] * 0.95, eye[1] + f[1] * 0.95 - 0.12, eye[2] + f[2] * 0.95,
        c[0], c[1], c[2], p, reachOf(p, Math.max(least, 0.12)), 0.10).edge = OWN;
    }
    if (S.more) for (const m of S.more) this.bulb(m.x, m.y, m.z, m.r, m.g, m.b, m.power, reachOf(m.power, least), m.halo ?? 0.3);
    this._fromStreets(sky.level, eye);

    // --- which of them -------------------------------------------------------
    const picked = this._picked;
    picked.length = 0;
    for (let i = 0; i < this._n; i++) {
      const l = this._pool[i];
      const R = l.reach;
      if (camera.frustum && !camera.frustum.containsAabb(l.x - R, l.y - R, l.z - R, l.x + R, l.y + R, l.z + R)) continue;
      const d = Math.hypot(l.x - eye[0], l.y - eye[1], l.z - eye[2]);
      // How much it lights where you are looking: its light, and how much of
      // the picture the piece of the city it lights takes up.
      l.score = (l.r + l.g + l.b) * R / ((d + 2) * (d + 2) + R);
      picked.push(l);
    }
    if (picked.length > max) picked.sort((a, b) => b.score - a.score);
    const n = Math.min(max, MAX_LAMPS, picked.length);
    const D = this.data;
    for (let i = 0; i < n; i++) {
      const l = picked[i], o = i * 12;
      D[o] = l.x - eye[0]; D[o + 1] = l.y - eye[1]; D[o + 2] = l.z - eye[2]; D[o + 3] = l.reach;
      D[o + 4] = l.r; D[o + 5] = l.g; D[o + 6] = l.b; D[o + 7] = l.halo;
      D[o + 8] = l.ax; D[o + 9] = l.ay; D[o + 10] = l.az; D[o + 11] = l.edge;
    }
    this.count = n;
    // How much of the light the air itself shows: next to nothing on a dry
    // night, a ball round every lamp in fog.
    this.haze = 0.0035 + clamp((sky.fog || 0) - 0.00075, 0, 0.05) * 1.6 + clamp(sky.rain || 0, 0, 1) * 0.008;
    this.stats.all = this._n;
    this.stats.shown = n;
    return this;
  }

  /**
   * What the lamps of this frame, or of the last one if it has not been asked
   * for yet, put on a drop of blood or poison in the air: from all round,
   * because it has no side that faces them, and never more than it takes to
   * turn it the colour of the fire beside it. Smoke has sides: see `toward`.
   */
  onSmoke(x, y, z, out) {
    const n = Math.min(this._few ? 6 : 24, this._picked.length);
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < n; i++) {
      const l = this._picked[i];
      const dx = x - l.x, dy = y - l.y, dz = z - l.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      const R2 = l.reach * l.reach;
      if (d2 >= R2) continue;
      let k = 1 - (d2 * d2) / (R2 * R2);
      k = 0.22 * k * k / (d2 + 2);
      if (l.edge > -1.5) {
        const c = (dx * l.ax + dy * l.ay + dz * l.az) / Math.sqrt(d2 + 1e-4);
        k *= clamp((c - l.edge) / ((1 - l.edge) * 0.45), 0, 1);
      }
      r += l.r * k; g += l.g * k; b += l.b * k;
    }
    const top = Math.max(r, g, b, 1e-6);
    const hold = Math.min(1, 2.6 / top);
    out[0] += r * hold; out[1] += g * hold; out[2] += b * hold;
    return out;
  }

  /**
   * What the lamps put on a place in the air, and which way most of it comes
   * from: a cloud beside a fire is lit on the side of the fire.
   * @param {Float32Array|number[]} out the light in the first three, the way to it in the next
   * @param {number} [size] how far it is from the middle to the edge of what is
   *   lit: a lamp in the middle of a large cloud lights the bit round itself
   */
  toward(x, y, z, out, size = 0) {
    const n = Math.min(this._few ? 6 : 24, this._picked.length), wide = size * size * 0.5;
    let r = 0, g = 0, b = 0, ax = 0, ay = 0, az = 0;
    for (let i = 0; i < n; i++) {
      const l = this._picked[i];
      const dx = l.x - x, dy = l.y - y, dz = l.z - z;
      const d2 = dx * dx + dy * dy + dz * dz, R2 = l.reach * l.reach;
      if (d2 >= R2) continue;
      const d = Math.sqrt(d2 + 1e-4);
      let k = 1 - (d2 * d2) / (R2 * R2);
      // A fire is no point: from inside it, it is all round.
      k = k * k / (d2 + 3 + l.reach * 0.12 + wide);
      if (l.edge > -1.5) k *= clamp((-(dx * l.ax + dy * l.ay + dz * l.az) / d - l.edge) / ((1 - l.edge) * 0.45), 0, 1);
      if (k <= 0) continue;
      const w = (l.r + l.g + l.b) * k / d;
      r += l.r * k; g += l.g * k; b += l.b * k;
      ax += dx * w; ay += dy * w; az += dz * w;
    }
    // Never more than the fire itself is bright.
    const hold = 1 / (1 + Math.max(r, g, b) * (this._few ? 0.12 / PLAIN_FIRE.share : 0.12));
    out[0] = r * hold; out[1] = g * hold; out[2] = b * hold;
    out[3] = ax; out[4] = ay; out[5] = az;
    return out;
  }

  /** Copies the first few to where the lower tiers' shaders take them from. */
  toNear(max = MAX_NEAR) {
    const N = this.near, D = this.data;
    const n = Math.min(max, MAX_NEAR, this.count);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 4; k++) {
        N.at[i * 4 + k] = D[i * 12 + k];
        N.colour[i * 4 + k] = D[i * 12 + 4 + k];
        N.aim[i * 4 + k] = D[i * 12 + 8 + k];
      }
    }
    N.count = n;
    return N;
  }

  /** Hands them to a program built with LAMPS in it. */
  give(gl, prog) {
    const N = this.near;
    prog.int('uLampCount', N.count);
    if (!N.count) return;
    const at = prog.loc('uLampAt'), colour = prog.loc('uLampColour'), aim = prog.loc('uLampAim');
    if (at) gl.uniform4fv(at, N.at);
    if (colour) gl.uniform4fv(colour, N.colour);
    if (aim) gl.uniform4fv(aim, N.aim);
  }
}
