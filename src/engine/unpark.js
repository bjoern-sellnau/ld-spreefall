// Takes the parked cars out of the tiles they were baked into.
//
// The builder used to put a car on the street as four boxes, in the middle of
// the tile's own triangles, with four walls round it to bump into and a line in
// the manifest that says where it stands. That is a car nobody can dent, and
// every one of them is a box. So when a district lands, and before anybody has
// looked at it, the walls are moved to where the bodywork of the car will be that
// is drawn there instead (src/render/carpark.js), and what is left of it is a
// line in a list. Districts that were built before the builder left the boxes
// out still have them, and there they are struck out of the triangles.
//
// All of it happens in the bytes as they came, so whoever reads the tile after
// this, the card, the walls, or what works out how a house comes down, never
// knows there were boxes.

import { VERTEX_STRIDE, POS_SCALE, FACADE_FLAG } from '../shared/constants.js';
import { dress, COACHES } from '../game/coaches.js';

/** What the builder made every car: how wide and how long the box is, and how high it reaches over the street. */
export const BOX = { wide: 1.78, long: 4.3, high: 1.5 };
/** How far over the edge of that a corner of one of its boxes can be: the wheels stick out by a little. */
const SLACK = 0.06;
const WALL = 12;               // bytes: where from, where to, how low and how high

/** A number between nought and one for a place, the same one every time. */
export function seedAt(x, z) {
  let h = Math.imul(Math.round(x * 100) | 0, 0x27d4eb2d) ^ Math.imul(Math.round(z * 100) | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h ^= h >>> 13;
  return ((h >>> 0) % 1000000007) / 1000000007;
}

/** Which road each of them stands by, so that it can face the way one drives there. */
function facing(cars, lines) {
  const boxes = lines.map((r) => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < r.pts.length; i += 2) {
      x0 = Math.min(x0, r.pts[i]); x1 = Math.max(x1, r.pts[i]); z0 = Math.min(z0, r.pts[i + 1]); z1 = Math.max(z1, r.pts[i + 1]);
    }
    const w = (r.w || 7) / 2 + 2;
    return [x0 - w, x1 + w, z0 - w, z1 + w];
  });
  return cars.map(([x, z, a]) => {
    // Along the road the builder had in hand, one way or the other.
    const ax = Math.sin(a), az = Math.cos(a);
    let best = 1e9, way = 1;
    for (let k = 0; k < lines.length; k++) {
      const b = boxes[k];
      if (x < b[0] || x > b[1] || z < b[2] || z > b[3]) continue;
      const p = lines[k].pts;
      for (let i = 2; i < p.length; i += 2) {
        const ux = p[i] - p[i - 2], uz = p[i + 1] - p[i - 1], l = ux * ux + uz * uz;
        if (l < 1e-6) continue;
        const t = Math.max(0, Math.min(1, ((x - p[i - 2]) * ux + (z - p[i - 1]) * uz) / l));
        const dx = x - p[i - 2] - ux * t, dz = z - p[i - 1] - uz * t, d = dx * dx + dz * dz;
        // Only a road that runs the way it stands is the one it stands by.
        if (d >= best || Math.abs(ux * ax + uz * az) < 0.94 * Math.sqrt(l)) continue;
        best = d;
        // One keeps to the right: with the road on its left it goes that way.
        way = dx * -az + dz * ax > 0 ? 1 : -1;
      }
    }
    return Math.atan2(-ax * way, -az * way);
  });
}

/**
 * Strikes out the boxes of a district's parked cars and says what stands there.
 *
 * @param {object} district as world.adopt has it
 * @param {object} world for where its tiles are
 * @returns {{x:number, z:number, y:number, yaw:number}[]} one for each of the
 *   manifest's, in its order, with everything dress() says about it
 */
export function unpark(district, world) {
  const m = district.manifest, list = m.cars || [];
  if (!list.length) return [];
  const ways = facing(list, m.roadLines || []);
  const out = list.map(([x, z, a], i) => ({ x, z, a, yaw: ways[i], y: null, ...dress(seedAt(x, z)) }));
  // Which tiles each one's boxes and walls are in.
  const at = new Map();
  const far = Math.hypot(BOX.wide, BOX.long) / 2 + SLACK;
  for (const car of out) {
    const seen = new Set();
    for (const [dx, dz] of [[-far, -far], [far, -far], [-far, far], [far, far]]) {
      const t = world.tileIndex(car.x + dx, car.z + dz);
      if (t < 0 || seen.has(t) || !world.tiles[t] || world.tiles[t].d !== district) continue;
      seen.add(t);
      if (!at.has(t)) at.set(t, []);
      at.get(t).push(car);
    }
  }
  for (const [t, cars] of at) {
    const rec = world.tiles[t], [ox, oz] = world.tileOrigin(t);
    walls(rec, cars, ox, oz);
    boxes(rec, cars, ox, oz);
  }
  return out;
}

/** The four walls round each: as long, as wide and as high as the car is now. */
function walls(rec, cars, ox, oz) {
  const v = rec.view, n = v.getUint16(rec.cOff, true);
  for (let i = 0, p = rec.cOff + 4; i < n; i++, p += WALL) {
    const x1 = v.getInt16(p, true) / 64 + ox, z1 = v.getInt16(p + 2, true) / 64 + oz, x2 = v.getInt16(p + 4, true) / 64 + ox, z2 = v.getInt16(p + 6, true) / 64 + oz;
    const low = v.getInt16(p + 8, true) / 32, high = v.getInt16(p + 10, true) / 32;
    if (Math.abs(high - low - BOX.high) > 0.08) continue;
    for (const car of cars) {
      if (Math.abs(x1 - car.x) > 3 || Math.abs(z1 - car.z) > 3 || Math.abs(x2 - car.x) > 3 || Math.abs(z2 - car.z) > 3) continue;
      const c = Math.cos(car.a), s = Math.sin(car.a), size = COACHES[car.sort];
      // A corner of the box it was, moved to the corner of the box it is.
      const moved = (x, z) => {
        const dx = x - car.x, dz = z - car.z, side = c * dx - s * dz, along = s * dx + c * dz;
        if (Math.abs(Math.abs(side) - BOX.wide / 2) > 0.05 || Math.abs(Math.abs(along) - BOX.long / 2) > 0.05) return null;
        const q = Math.sign(side) * size.W / 2, w = Math.sign(along) * size.L / 2;
        return [car.x + c * q + s * w, car.z - s * q + c * w];
      };
      const a = moved(x1, z1), b = moved(x2, z2);
      if (!a || !b) continue;
      const put = (o, k, by) => v.setInt16(p + o, Math.max(-32768, Math.min(32767, Math.round(k * by))), true);
      put(0, a[0] - ox, 64); put(2, a[1] - oz, 64); put(4, b[0] - ox, 64); put(6, b[1] - oz, 64);
      put(10, low + size.H, 32);
      car.y = low;
      break;
    }
  }
}

/** Every triangle that lies wholly within the box of one of them, and is neither street nor house, comes to nothing. */
function boxes(rec, cars, ox, oz) {
  if (!rec.iCount) return;
  const v = rec.view, whose = new Uint8Array(rec.vCount), low = cars.map(() => Infinity);
  const near = cars.map((car) => ({ x: car.x - ox, z: car.z - oz, c: Math.cos(car.a), s: Math.sin(car.a), y: car.y }));
  const reach = BOX.long / 2 + 0.5, wide = BOX.wide / 2 + SLACK, long = BOX.long / 2 + SLACK;
  let any = false;
  for (let i = 0, o = rec.vOff; i < rec.vCount; i++, o += VERTEX_STRIDE) {
    const flags = v.getUint8(o + 17);
    if (!(flags & FACADE_FLAG.NO_WINDOWS) || flags & FACADE_FLAG.GROUND) continue;
    const x = v.getInt16(o, true) / POS_SCALE, z = v.getInt16(o + 4, true) / POS_SCALE;
    for (let k = 0; k < near.length; k++) {
      const q = near[k], dx = x - q.x, dz = z - q.z;
      if (dx > reach || dx < -reach || dz > reach || dz < -reach) continue;
      if (Math.abs(q.c * dx - q.s * dz) > wide || Math.abs(q.s * dx + q.c * dz) > long) continue;
      const y = v.getInt16(o + 2, true) / POS_SCALE;
      if (q.y !== null && (y < q.y - 0.1 || y > q.y + BOX.high + 0.1)) continue;
      whose[i] = k + 1; any = true;
      if (y < low[k]) low[k] = y;
      break;
    }
  }
  if (!any) return;
  const read = rec.i32 ? (o) => v.getUint32(o, true) : (o) => v.getUint16(o, true), size = rec.i32 ? 4 : 2;
  const write = rec.i32 ? (o, k) => v.setUint32(o, k, true) : (o, k) => v.setUint16(o, k, true);
  for (let o = rec.iOff, end = rec.iOff + rec.iCount * size; o < end; o += size * 3) {
    const a = read(o), w = whose[a];
    if (!w || whose[read(o + size)] !== w || whose[read(o + size * 2)] !== w) continue;
    write(o + size, a); write(o + size * 2, a);
    rec.struck = (rec.struck || 0) + 1;
  }
  // Where it stood, for one whose walls are in another tile: its lowest corner is two centimetres over the street.
  cars.forEach((car, k) => { if (car.y === null && low[k] < Infinity) car.y = low[k] - 0.02; });
}
