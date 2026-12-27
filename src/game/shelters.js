// Somewhere to stand out of the weather: bus shelters and kiosks with an
// awning, along the pavements of the real streets.
//
// A bus shelter is the kind Berlin has everywhere, a glass back and ends
// under a flat roof on a steel frame, with a bench and the stop's sign: a
// green H on a yellow disc, the way the road traffic regulations draw a
// stop. A kiosk is a booth with its awning out over the pavement. What
// counts is the roof: anybody under it is out of the rain, the acid, the
// embers and the bolts, for as long as it stands. A bolt or a tornado or a
// blast brings it down, and then it is no shelter at all.
//
// Arithmetic only, so the checks can run it.

export const SHELTERS = {
  // One every so many metres of street, starting part of the way along,
  // this far past the kerb, and none within so many metres of a junction or
  // another one. Where there is no room for it, it stands a few steps up or
  // down the street, these many metres, the nearest first.
  every: 130, first: 45, side: 2.6, clear: 16, apart: 60,
  shifts: [0, 3, -3, 6, -6, 9, -9, 12, -12, 15, -15, 18, -18],
  // The kinds: how wide along the street, how deep, and how high the roof
  // is; and the stretch under the roof, in its own frame (x along the
  // street, z out towards the road negative).
  kinds: {
    stop: { w: 4.2, d: 1.6, h: 2.5, under: { x: 2.0, z0: -1.05, z1: 0.75 } },
    kiosk: { w: 3.2, d: 2.0, h: 2.7, under: { x: 1.55, z0: -2.5, z1: -1.0 } },
  },
  // How much a shelter takes before it comes down.
  health: 100,
};

const within = (p, x, z, r) => (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z) < r * r;

const hash = (x, z) => {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/**
 * Shelters along every road of an index: one every so far, on alternate
 * sides, facing the road, where `clear` says there is room, or as near to
 * there as there is.
 * @param {{roads:{pts:number[], n:number, w?:number}[]}} index
 * @param {{x:number, z:number, r:number}[]} junctions
 * @param {(sh:{x:number, z:number, yaw:number, kind:string}, cx:number, cz:number) => boolean} clear
 *   whether it can stand there, and the middle of the road it stands on
 */
export function sheltersOf(index, junctions = [], clear = () => true) {
  const S = SHELTERS, driven = streetsBy(index.roads);
  const out = [];
  let count = 0;
  for (const road of index.roads) {
    const pts = road.pts, far = [0];
    for (let i = 1; i < road.n; i++) far.push(far[i - 1] + Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]));
    const long = far[far.length - 1];
    for (let next = S.first + S.every * hash(pts[0] * 0.13, pts[1] * 0.17); next <= long; next += S.every) {
      const side = count++ % 2 ? 1 : -1;
      for (const shift of S.shifts) {
        const d = next + shift;
        if (d < 0 || d > long) continue;
        let i = 1;
        while (i < road.n - 1 && far[i] < d) i++;
        const ax = pts[i * 2 - 2], az = pts[i * 2 - 1], l = far[i] - far[i - 1] || 1;
        const ux = (pts[i * 2] - ax) / l, uz = (pts[i * 2 + 1] - az) / l;
        const cx = ax + ux * (d - far[i - 1]), cz = az + uz * (d - far[i - 1]);
        const nx = -uz * side, nz = ux * side;
        const off = (road.w || 7) / 2 + S.side;
        const x = cx + nx * off, z = cz + nz * off;
        if (junctions.some((j) => within(j, x, z, (j.r || 8) + S.clear)) || out.some((o) => within(o, x, z, S.apart))) continue;
        const seed = hash(x * 0.37, z * 0.53);
        // Its open side to the road: its own minus z points at the kerb.
        const sh = { x, z, yaw: Math.atan2(nx, nz), kind: seed < 0.34 ? 'kiosk' : 'stop', seed, health: S.health, broken: false };
        if (onRoad(driven, sh) || !clear(sh, cx, cz)) continue;
        out.push(sh);
        break;
      }
    }
  }
  return out;
}

/**
 * Whether there is room for one: no wall, trunk or parked car in it, under its
 * roof or in the step one takes to walk round it. It has no walls of its own, so
 * whoever runs for a place in it gets there if nothing of the city's is in it.
 * @param {object} city a World
 * @param {number} step how much room there is to be beside and behind it
 */
export function roomFor(city, sh, step = 0.6) {
  const K = SHELTERS.kinds[sh.kind], g = city.groundHeight(sh.x, sh.z);
  const hx = K.w / 2 + step, z0 = Math.min(-K.d / 2, K.under.z0), z1 = K.d / 2 + step, r = Math.hypot(hx, Math.max(-z0, z1));
  const x0 = sh.x - r, x1 = sh.x + r, y0 = sh.z - r, y1 = sh.z + r;
  let free = true;
  city.forEachSegmentTile(x0, y0, x1, y1, (segs, count) => {
    for (let o = 0; free && o < count * 6; o += 6) {
      // Nearly all of them are somewhere else in the tile.
      const ax = segs[o], bx = segs[o + 2], az = segs[o + 1], bz = segs[o + 3];
      if ((ax < x0 && bx < x0) || (ax > x1 && bx > x1) || (az < y0 && bz < y0) || (az > y1 && bz > y1)) continue;
      if (segs[o + 5] < g + 0.3 || segs[o + 4] > g + K.h) continue;
      const a = shelterLocal(sh, ax, az), b = shelterLocal(sh, bx, bz);
      // How much of the segment is between its two sides, and between its front and back.
      let from = 0, to = 1;
      for (const [p, d, lo, hi] of [[a.x, b.x - a.x, -hx, hx], [a.z, b.z - a.z, z0, z1]]) {
        if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) to = -1; continue; }
        const u = (lo - p) / d, v = (hi - p) / d;
        from = Math.max(from, Math.min(u, v));
        to = Math.min(to, Math.max(u, v));
      }
      if (from <= to) free = false;
    }
  });
  return free;
}

// The middle and the corners of each kind, roof and counter with them, and how far the furthest is from the middle.
const CORNERS = Object.fromEntries(Object.entries(SHELTERS.kinds).map(([kind, { w, d, under }]) => {
  const x = w / 2, z0 = Math.min(-d / 2, under.z0), z1 = d / 2;
  return [kind, [[0, 0], [-x, z0], [x, z0], [-x, z1], [x, z1]]];
}));
const REACH = Math.max(...Object.values(CORNERS).flat().map(([x, z]) => Math.hypot(x, z)));

const SQUARE = 32;
const squareOf = (x, z) => Math.floor(x / SQUARE) * 65536 + Math.floor(z / SQUARE);
/**
 * The streets by the squares of the city a shelter would touch them from: there
 * are thousands of them, and ten thousand places to ask about.
 * @returns {Map<number, number[]>} square -> ax, az, bx, bz and half the width of each piece
 */
export function streetsBy(roads) {
  const by = new Map();
  for (const { pts, n, w = 7 } of roads) {
    const r = w / 2 + REACH;
    for (let i = 2; i < n * 2; i += 2) {
      const ax = pts[i - 2], az = pts[i - 1], bx = pts[i], bz = pts[i + 1];
      const at = (x) => az + (bz - az) * Math.max(0, Math.min(1, (x - ax) / (bx - ax || 1e-9)));
      for (let x = Math.floor((Math.min(ax, bx) - r) / SQUARE) * SQUARE; x <= Math.max(ax, bx) + r; x += SQUARE) {
        // As much of it as this column of squares can be near.
        const p = at(x - r), q = at(x + SQUARE + r);
        for (let z = Math.floor((Math.min(p, q) - r) / SQUARE) * SQUARE; z <= Math.max(p, q) + r; z += SQUARE) {
          const k = squareOf(x, z), list = by.get(k);
          if (list) list.push(ax, az, bx, bz, w / 2); else by.set(k, [ax, az, bx, bz, w / 2]);
        }
      }
    }
  }
  return by;
}

/**
 * Whether any of it stands where cars drive: in a side street, on the other
 * carriageway of its own, or on its own where that bends. The raster the ground is
 * written down in does not know: it says asphalt wherever nothing else was drawn.
 */
export function onRoad(streets, sh) {
  const near = streets.get(squareOf(sh.x, sh.z));
  if (!near) return false;
  const c = Math.cos(sh.yaw), s = Math.sin(sh.yaw);
  for (const [lx, lz] of CORNERS[sh.kind]) {
    const x = sh.x + c * lx + s * lz, z = sh.z - s * lx + c * lz;
    for (let i = 0; i < near.length; i += 5) {
      const ax = near[i], az = near[i + 1], ex = near[i + 2] - ax, ez = near[i + 3] - az, half = near[i + 4];
      const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1))), dx = x - ax - ex * t, dz = z - az - ez * t;
      if (dx * dx + dz * dz < half * half) return true;
    }
  }
  return false;
}

/** A point in a shelter's own frame: x along the street, z towards the road negative. */
export function shelterLocal(sh, x, z) {
  // The shelter's minus z is (-sin yaw, -cos yaw) in the world, the same
  // turn as everything else drawn this way.
  const c = Math.cos(sh.yaw), s = Math.sin(sh.yaw);
  const dx = x - sh.x, dz = z - sh.z;
  return { x: c * dx - s * dz, z: s * dx + c * dz };
}

/** Whether a point is under a shelter's roof, below it, while it stands. */
export function covers(sh, x, y, z, ground = 0) {
  if (sh.broken) return false;
  const K = SHELTERS.kinds[sh.kind];
  const l = shelterLocal(sh, x, z);
  if (Math.abs(l.x) > K.under.x || l.z < K.under.z0 || l.z > K.under.z1) return false;
  return y < ground + K.h - 0.2;
}

/** The nearest standing shelter within reach of a point, or null. */
export function nearestShelter(list, x, z, reach = 80) {
  let best = null, bestD = reach;
  for (const sh of list) {
    if (sh.broken) continue;
    const d = Math.hypot(sh.x - x, sh.z - z);
    if (d < bestD) { bestD = d; best = sh; }
  }
  return best;
}

/** Where to stand to be under it: the middle of the stretch under its roof. */
export function standIn(sh, k = 0) {
  const K = SHELTERS.kinds[sh.kind];
  // Spread along it, so three people do not stand on one spot.
  const lx = ((k % 3) - 1) * K.under.x * 0.55;
  const lz = (K.under.z0 + K.under.z1) / 2;
  const c = Math.cos(sh.yaw), s = Math.sin(sh.yaw);
  return { x: sh.x + c * lx + s * lz, z: sh.z - s * lx + c * lz };
}

/**
 * Where everybody runs when the warning comes: each to the nearest place under a
 * roof that nobody has taken and that they can walk to in a straight line, since
 * that is how they walk. The place is what is asked about and not the shelter,
 * because one of three can be behind something the others are not behind. Who
 * can walk to none goes for the nearest one all the same.
 * @param {{x:number, z:number}[]} people
 * @param {object[]} shelters; one with `spots` is a big roof with a place at each
 * @param {(who:object, place:{x:number, z:number}) => boolean} way
 * @param {number} reach how far to the middle of it
 * @returns {Map<object, {x:number, z:number, shelter:object}>}
 */
export function placesFor(people, shelters, way, reach = 90) {
  const taken = new Set(), sent = new Map(), at = new Map();
  for (const sh of shelters) if (!sh.broken) at.set(sh, sh.spots || [0, 1, 2].map((k) => standIn(sh, k)));
  for (const who of people) {
    const free = [];
    for (const [shelter, places] of at) {
      if (Math.hypot(shelter.x - who.x, shelter.z - who.z) >= reach) continue;
      for (const p of places) if (!taken.has(p)) free.push({ p, shelter, d: Math.hypot(p.x - who.x, p.z - who.z) });
    }
    if (!free.length) continue;
    free.sort((a, b) => a.d - b.d);
    // A big roof has hundreds, and those next to each other are behind the same
    // column: every one of the nearest is asked about, and of the others one in five.
    const { p, shelter } = free.find((f, i) => (i < 30 || i % 5 === 0) && way(who, f.p)) || free[0];
    taken.add(p);
    sent.set(who, { x: p.x, z: p.z, shelter });
  }
  return sent;
}

/** It takes so much; at nothing it comes down. Returns whether it did now. */
export function hurtShelter(sh, amount) {
  if (sh.broken) return false;
  sh.health -= amount;
  if (sh.health > 0) return false;
  sh.health = 0;
  sh.broken = true;
  return true;
}
