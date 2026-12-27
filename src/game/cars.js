// The parked cars, as things you can shoot.
//
// The builder writes down where it put each one, and what it baked into the
// tiles there is taken out again when a district lands (src/engine/unpark.js),
// so a parked car is a thing of its own: it has a sort, a paint and plates, it
// can be dented where it was hit, it loses its glass, and it burns out where it
// stands. This keeps the list; src/render/carpark.js draws it. What one bumps
// into are still four walls in the tile, as long and as wide as that sort of
// car is.
//
// What a destroyed car leaves behind is a shell on its rims, and walls no
// higher than that. It is permanent and survives a district being thrown away
// and fetched again, the same way a collapsed frontage does.

import { BROKE, ZONE, freshDamage, toLocal, dirToLocal, hitAt, blastFrom } from './dents.js';
import { hullOf, meets } from './coaches.js';

/** How much a car takes before it goes up. Two rifle magazines, one rocket. */
export const CAR_HEALTH = 70;

/** How near a shot has to be to count as hitting it: the body is 1.8 by 4.3. */
const REACH = 2.6;

/** The cell the lookup grid uses. Nothing is ever asked for beyond one cell. */
const CELL = 25;

/** Everything on a car that can break. */
const ALL = Object.values(BROKE).reduce((a, b) => a | b, 0);

/** Out of the frame of a car that stands level into that of the same one leaning: nose up, and over. */
function leant(x, y, z, nose, over) {
  const cn = Math.cos(nose), sn = Math.sin(nose), co = Math.cos(over), so = Math.sin(over), up = co * y - so * x;
  return [co * x + so * y, cn * up + sn * z, cn * z - sn * up];
}

/**
 * Where on a car a shot has gone in that came that way, for the hole in it.
 * @param {{x:number, y:number, z:number, yaw:number}} car @param {string} sort
 * @param {number[]} from @param {number[]} to where the shot ended, on the box round the car
 * @param {number[]} stands how it is drawn against that: metres up, nose up, over. On a pavement
 *   a car stands as much higher as the kerb is, and with two wheels on it, it leans
 * @returns {{side: number, a: number, y: number}|null} as the marks have it, or null if it went over the bonnet
 */
export function holeIn(car, sort, from, to, stands = [0, 0, 0]) {
  const l = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) || 1, [up, nose, over] = stands;
  const way = dirToLocal(car, (to[0] - from[0]) / l, (to[2] - from[2]) / l), at = toLocal(car, to[0], to[1] - up, to[2]);
  const d = leant(way.x, (to[1] - from[1]) / l, way.z, nose, over), p = leant(at.x, at.y, at.z, nose, over);
  // From a little in front of the box it was stopped at.
  const back = 0.4, hit = meets(sort, p.map((v, i) => v - d[i] * back), d);
  return hit && hit.side >= 0 ? { side: hit.side, a: hit.at[hit.side < 2 ? 0 : 2], y: hit.at[1] } : null;
}

export class Cars {
  /** @param {object} world the streamed city */
  constructor(world) {
    this.world = world;
    this.list = [];
    this.grid = new Map();          // cell key -> cars in it
    // District id -> the cars in it that are already wrecked, by index and
    // whether something drove over them, so a district that comes back comes
    // back burnt.
    this.wrecked = new Map();
    this.onDestroyed = null;        // fn(car) for the blast, the fire and the noise
    this.onFlatten = null;          // fn(car) to bring down the walls round it
    this.onReset = null;            // fn() when every one of them is whole again
  }

  _file(car) {
    const key = `${Math.floor(car.x / CELL)},${Math.floor(car.z / CELL)}`;
    let cell = this.grid.get(key);
    if (!cell) { cell = []; this.grid.set(key, cell); }
    cell.push(car);
  }

  /** Every car a district brought with it. */
  add(district) {
    const list = district.parked || [], dead = this.wrecked.get(district.id);
    list.forEach((car, i) => {
      Object.assign(freshDamage(car), {
        district: district.id, index: i, health: CAR_HEALTH, maxHealth: CAR_HEALTH, dead: false, blown: false, flat: false, knock: null,
      });
      if (car.y === null) car.y = this.world.builtHeight(car.x, car.z);
      this.list.push(car);
      this._file(car);
      // A district that comes back comes back as you left it: its walls are
      // fresh out of the file, so the wreck has to be put back into it.
      if (dead && dead.has(i)) {
        car.dead = true; car.health = 0; car.flat = dead.get(i);
        this.blow(car);
        if (this.onFlatten) this.onFlatten(car);
      }
    });
    return list.length;
  }

  /** And let them go with it. What was wrecked is remembered. */
  drop(district) {
    const id = typeof district === 'string' ? district : district.id;
    const kept = [];
    for (const car of this.list) {
      if (car.district !== id) { kept.push(car); continue; }
      if (!car.dead) continue;
      if (!this.wrecked.has(id)) this.wrecked.set(id, new Map());
      this.wrecked.get(id).set(car.index, car.flat);
    }
    this.list = kept;
    this.grid.clear();
    for (const car of this.list) this._file(car);
  }

  /** Every car of the cells round a point, whatever state it is in. */
  *_round(x, z, r = 1) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        const cell = this.grid.get(`${cx + dx},${cz + dz}`);
        if (cell) yield* cell;
      }
    }
  }

  /**
   * The car at a point, if there is one still standing.
   *
   * @param {number} x @param {number} z
   * @param {number} reach metres, from the middle of the car
   * @param {boolean} [wrecks] or one that has burnt out and that nothing has driven over yet
   * @returns {object|null}
   */
  at(x, z, reach = REACH, wrecks = false) {
    let best = null, bestD = reach * reach;
    for (const car of this._round(x, z)) {
      if (wrecks ? !car.dead || car.flat : car.dead) continue;
      const d = (car.x - x) * (car.x - x) + (car.z - z) * (car.z - z);
      if (d < bestD) { bestD = d; best = car; }
    }
    return best;
  }

  /** The car whose own box a point is in or on, burnt out or not. */
  touched(x, y, z, slack = 0.25) {
    for (const car of this._round(x, z)) {
      if (Math.abs(car.x - x) > 3 || Math.abs(car.z - z) > 3) continue;
      const H = hullOf(car.sort), l = toLocal(car, x, y, z);
      if (Math.abs(l.x) < H.W / 2 + slack && Math.abs(l.z) < H.L / 2 + slack && l.y > -0.5 && l.y < H.H + slack) return car;
    }
    return null;
  }

  /**
   * What a round does to the look of one: the side it lands on goes in a
   * little, and the glass if it was that high. What it takes out of it is hurt().
   * @returns {number} what broke
   */
  strike(car, x, y, z, amount) {
    const H = hullOf(car.sort), l = toLocal(car, x, y, z);
    // It rocks on its springs, away from what hit it.
    this._knock(car, l.x, l.z, Math.min(1, amount / 60) * 0.25);
    return hitAt(car, H, l.x, l.y, l.z, amount * H.bullets, true).broke;
  }

  /** The same for a blast from a point. @returns what broke */
  buffet(car, amount, x, z) {
    const l = toLocal(car, x, car.y, z);
    this._knock(car, l.x, l.z, Math.min(1.4, amount / 40));
    return blastFrom(car, hullOf(car.sort), x, z, amount);
  }

  _knock(car, lx, lz, push) {
    const l = Math.hypot(lx, lz) || 1, k = car.knock || (car.knock = [0, 0, 0]);
    // From the front its nose comes up, from the right its right side does.
    k[0] += push * 0.35; k[1] += -lz / l * push * 0.45; k[2] += lx / l * push * 0.75;
  }

  /**
   * Shoot one.
   *
   * @returns {boolean} whether this is the hit that set it off
   */
  hurt(car, damage) {
    if (!car || car.dead) return false;
    car.health -= damage;
    if (car.health > 0) return false;
    return this.destroy(car);
  }

  /**
   * Set one off without asking what it had left: a blast beside it.
   * @param {boolean} [flat] something has driven over it
   */
  destroy(car, flat = false) {
    if (!car || car.dead) return false;
    car.dead = true;
    car.health = 0;
    car.flat = flat;
    if (this.onFlatten) this.onFlatten(car);
    if (this.onDestroyed) this.onDestroyed(car);
    return true;
  }

  /** Something drives over what is left of one. */
  flatten(car) {
    if (!car || !car.dead || car.flat) return false;
    car.flat = true;
    if (this.onFlatten) this.onFlatten(car);
    return true;
  }

  /** The tank goes: no glass in it any more, no bumpers, and it is out of shape. */
  blow(car) {
    if (car.blown) return;
    car.blown = true;
    car.broke = ALL;
    const u = (k) => ((car.seed * k) % 1 + 1) % 1;
    for (const z of Object.values(ZONE)) car.dent[z] = Math.max(car.dent[z], 0.15 + 0.45 * u(17 + z * 23));
    // Up off its springs and down again.
    const k = car.knock || (car.knock = [0, 0, 0]);
    k[0] += 1.6; k[1] += (u(91) - 0.5) * 1.2; k[2] += (u(131) - 0.5) * 1.6;
  }

  /** Everything within a blast, for splash damage. */
  near(x, z, radius) {
    const out = [];
    for (const car of this._round(x, z, Math.ceil(radius / CELL))) {
      if (!car.dead && Math.hypot(car.x - x, car.z - z) <= radius) out.push(car);
    }
    return out;
  }

  /** A new game: every car back on its wheels. */
  reset() {
    for (const car of this.list) Object.assign(freshDamage(car), { dead: false, blown: false, flat: false, health: CAR_HEALTH, knock: null });
    this.wrecked.clear();
    if (this.onReset) this.onReset();
  }

  get alive() {
    let n = 0;
    for (const car of this.list) if (!car.dead) n++;
    return n;
  }
}
