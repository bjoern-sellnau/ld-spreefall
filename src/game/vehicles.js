// Things you can get into and drive or fly.
//
// Four of them, and they divide into two kinds rather than four: something
// with wheels or tracks that follows the ground, and something with rotors or
// wings that does not. Everything else is numbers. A tank is a jeep that is
// slow, heavy, turns badly and hits very hard; a jet is a helicopter that
// cannot hover and falls out of the sky below a hundred and forty kilometres
// an hour.
//
// They collide against the same world everything else in this project does:
// the ground height field under the wheels and the collision segments in
// front of the bumper, from the same raycast the bullets use. Nothing here
// has a physics library behind it and nothing here needs one.

import { HULLS, freshDamage, toLocal, boxHit, hitAt, blastFrom, crash } from './dents.js';
import { carOf, hullOf } from './coaches.js';

// How many burnt out shells may stand about at once before the oldest goes.
const KEEP_WRECKS = 12;
// The cosine of how far off its nose a fighter can shoot: forty degrees.
const OFF_NOSE = 0.766;

export const KIND = { GROUND: 'ground', AIR: 'air' };

export const VEHICLE = {
  // .BACKDOOR's traffic: what the city drives when it is not at war. No gun
  // on either, a car quick off the lights and a bus slow and heavy.
  car: {
    name: 'Car', kind: KIND.GROUND,
    topSpeed: 36, reverse: 10, accel: 15, brake: 26, drag: 0.4,
    turn: 1.7, turnAtSpeed: 0.6,
    health: 320, mass: 1,
    eye: 1.25, chase: 8.5, chaseUp: 3.0,
    radius: 1.35, length: 4.5, width: 1.8,
    climb: 0.6,
  },
  bus: {
    name: 'Bus', kind: KIND.GROUND,
    topSpeed: 20, reverse: 6, accel: 6, brake: 12, drag: 0.4,
    turn: 1.0, turnAtSpeed: 0.5,
    health: 1100, mass: 3,
    eye: 2.5, chase: 17, chaseUp: 6,
    radius: 1.6, length: 12, width: 2.5,
    climb: 0.6,
  },
  jeep: {
    name: 'Jeep', kind: KIND.GROUND,
    // Drag takes speed times drag off every second, so what it can reach on
    // the flat is accel over drag. That was fourteen over nought point eight,
    // seventeen and a half metres a second whatever the top speed said, which
    // is a jeep that never got past sixty three kilometres an hour. Now it
    // tops out at its top speed, a hundred and thirty seven, in a few seconds.
    topSpeed: 38, reverse: 12, accel: 24, brake: 30, drag: 0.42,
    turn: 1.9, turnAtSpeed: 0.55,
    health: 420, mass: 1,
    // Where you sit, and where the camera hangs behind you.
    eye: 1.55, chase: 9.5, chaseUp: 3.4,
    radius: 1.5, length: 4.4,
    gun: { kind: 'hitscan', damage: 26, interval: 0.09, spread: 0.022, muzzle: [0, 2.4, -1.35] },
    climb: 0.9,          // the tallest kerb it will go up
  },
  tank: {
    name: 'Tank', kind: KIND.GROUND,
    // The same arithmetic held it to four metres a second.
    topSpeed: 16, reverse: 6, accel: 9, brake: 12, drag: 0.45,
    turn: 0.85, turnAtSpeed: 0.8,
    health: 2600, mass: 4,
    eye: 2.5, chase: 15, chaseUp: 5.5,
    radius: 2.1, length: 7.4,
    gun: { kind: 'shell', damage: 240, interval: 2.6, spread: 0.004, muzzle: [0, 2.1, -5.9],
      speed: 160, splash: { radius: 11, damage: 260 } },
    // The gun is on a turret, and the turret is laid with the mouse rather
    // than with the tracks. It does not snap: a real one traverses at
    // something like forty degrees a second, so you aim ahead of where you
    // want it and wait for it. The pivot is the turret ring, in the hull's
    // own metres, and the gun lifts and dips only so far.
    turret: { pivot: [0, 0.3], rate: 0.7, pitchMin: -0.12, pitchMax: 0.35 },
    climb: 1.4,
  },
  heli: {
    name: 'Helicopter', kind: KIND.AIR,
    topSpeed: 52, accel: 16, drag: 0.55,
    lift: 16, gravity: 9.8, maxClimb: 14,
    turn: 1.2, pitchRate: 0.9, rollRate: 1.6, bank: 0.55,
    // Flying by looking: how fast it turns its nose to where you look, in
    // radians a second, and how far it leans while it does.
    aimTurn: 1.3, aimBank: 0.35,
    health: 700, mass: 2,
    eye: 1.8, chase: 14, chaseUp: 4.5,
    radius: 3.2,
    gun: { kind: 'hitscan', damage: 34, interval: 0.075, spread: 0.018, muzzle: [0, 0.88, -3.35] },
    // Where its origin is when it is standing on the ground: the bottom of
    // the skids, so nothing.
    rest: 0,
    rocket: { interval: 0.5, speed: 110, splash: { radius: 13, damage: 190 } },
  },
  jet: {
    name: 'Fighter', kind: KIND.AIR,
    topSpeed: 180, accel: 34, drag: 0.08,
    lift: 0, gravity: 9.8, maxClimb: 90,
    // Below this it stops flying and starts falling, which is the whole
    // difference between this and the helicopter.
    stall: 38,
    // How much speed the wheels take off a second while it is on the ground.
    roll: 0.35,
    turn: 0.5, pitchRate: 0.85, rollRate: 2.4, bank: 1.0,
    // About a rate one turn and a half: a full circle in nine seconds at
    // speed, which is tight enough to come round on a target over Mitte.
    aimTurn: 0.7, aimBank: 1.05,
    health: 900, mass: 2,
    eye: 1.2, chase: 26, chaseUp: 6,
    radius: 4.5,
    gun: { kind: 'hitscan', damage: 44, interval: 0.06, spread: 0.012, muzzle: [0.7, 0.3, -5.6] },
    // On its wheels the middle of the fuselage is under two metres up, and
    // the hull a bullet has to hit is centred there rather than above it.
    rest: 1.9, hitUp: 0,
    rocket: { interval: 0.9, speed: 190, splash: { radius: 22, damage: 420 } },
  },
};

const clamp = (v, a, b) => (v < a ? a : (v > b ? b : v));

class Vehicle {
  constructor() { this.alive = false; }
}

export class Vehicles {
  /**
   * @param {object} world for the ground and the walls
   * @param {(x,y,z)=>boolean} isSanctuary nothing is parked in the memorial
   */
  constructor(world, isSanctuary) {
    this.world = world;
    this.isSanctuary = isSanctuary || (() => false);
    this.pool = [];
    // Room for the traffic as well as what you call in yourself.
    for (let i = 0; i < 40; i++) this.pool.push(new Vehicle());
    this.active = [];
    this.driving = null;        // the one you are in, if any
    this.onFire = null;         // fn(vehicle, shot) for the gun
    this.onLaunch = null;       // fn(vehicle, spec) for a rocket or a shell
    this.onDestroyed = null;
    this.onBump = null;         // fn(vehicle, speed) when it hits something
    this.onRound = null;        // fn(vehicle, x, y, z) for the hole a round leaves
    // fn(vehicle, speed, hit) when it drives into a wall hard enough to do
    // something about it; true if the wall gave way and it carries on.
    this.onSmash = null;
  }

  reset() {
    for (const v of this.pool) v.alive = false;
    this.active.length = 0;
    this.driving = null;
  }

  /**
   * A slot for a new one. When every slot is taken, the oldest burnt out
   * shell makes way: a wreck is scenery, a car that cannot be spawned is a
   * hole in the traffic.
   */
  free() {
    const v = this.pool.find((x) => !x.alive);
    if (v) return v;
    const old = this._oldestWreck();
    if (!old) return null;
    this.remove(old);
    return old;
  }

  /** The shell that has been burnt out longest. */
  _oldestWreck() {
    let old = null;
    for (const w of this.active) if (w.health <= 0 && (!old || w.dying > old.dying)) old = w;
    return old;
  }

  /** How many burnt out shells are standing about. */
  get wrecks() { return this.active.reduce((n, v) => n + (v.health <= 0 ? 1 : 0), 0); }

  /** Takes one out of the street at once, with nothing left behind. */
  remove(v) {
    const i = this.active.indexOf(v);
    if (i >= 0) this.active.splice(i, 1);
    if (this.driving === v) this.driving = null;
    v.alive = false;
    v.occupied = false;
  }

  /**
   * Puts one somewhere.
   * @param {string} type a key of VEHICLE
   * @returns {object|null}
   */
  spawn(type, x, z, yaw = 0, height = 0) {
    const spec = VEHICLE[type];
    if (!spec) return null;
    if (this.isSanctuary(x, 0, z)) return null;
    const v = this.free();
    if (!v) return null;
    v.alive = true;
    v.type = type;
    v.spec = spec;
    v.x = x;
    v.z = z;
    v.y = this.world.groundHeight(x, z) + (spec.kind === KIND.AIR ? height : 0);
    v.yaw = yaw;
    v.pitch = 0;
    v.roll = 0;
    v.speed = 0;
    v.vy = 0;
    v.health = spec.health;
    v.maxHealth = spec.health;
    v.hitFlash = 0;
    v.cooldown = 0;
    v.rocketCooldown = 0;
    v.rotor = 0;
    v.turret = 0;
    v.throttle = 0;
    v.occupied = false;
    v.dying = 0;
    v.blown = false;
    v.grounded = spec.kind === KIND.GROUND || height <= 0;
    // A slot from the pool carries what the last thing in it had: a driver
    // with no hands, a bomb, a fire. A new one has none of them.
    v.ai = null;
    v.bomb = null;
    v.hostile = false;
    v.wreck = null;
    delete v.runaway;
    // Traffic's driver and paint, which the pool would otherwise hand on.
    v.traffic = null;
    v.paint = 0;
    // Which car it is goes by this: src/game/coaches.js.
    v.seed = Math.random();
    v.airborne = false;
    v.lift = 0;
    v.tumble = 0;
    // Nothing dented and nothing broken, whatever the slot had before.
    freshDamage(v);
    this.active.push(v);
    return v;
  }

  /** The box a vehicle stands in, for the ones that have one. A van's is another than a small car's. */
  hull(v) {
    if (v.type === 'car') return hullOf(carOf(v).sort);
    return v.spec.kind === KIND.GROUND ? HULLS[v.type] || null : null;
  }

  /**
   * A hit at a point on it, for this much: the side it lands on is pushed in
   * and the glass there goes if it was above the waistline. A bullet is
   * taken down by what the hull is made of. Returns whether it went up.
   */
  hit(v, amount, x, y, z, bullet = false) {
    if (!v.alive || v.health <= 0) return false;
    const H = this.hull(v);
    if (!H) return this.damage(v, amount);
    const take = amount * (bullet ? H.bullets : 1);
    // Nowhere in particular: the middle of it, at the height of its doors.
    if (!Number.isFinite(x + y + z)) { x = v.x; y = v.y + H.glass * 0.6; z = v.z; }
    const l = toLocal(v, x, y, z);
    const lx = clamp(l.x, -H.W / 2, H.W / 2), lz = clamp(l.z, -H.L / 2, H.L / 2);
    const r = hitAt(v, H, lx, clamp(l.y, 0, H.H), lz, take, bullet);
    if (r.broke && this.onBreak) this.onBreak(v, r.broke, r.zone);
    if (bullet && this.onRound) this.onRound(v, x, y, z);
    return this.damage(v, take);
  }

  /** A blast from a point: the sides facing it pushed in, their glass gone. */
  blast(v, amount, bx, bz) {
    if (!v.alive || v.health <= 0) return false;
    const H = this.hull(v);
    if (H) {
      const broke = blastFrom(v, H, bx, bz, amount);
      if (broke && this.onBreak) this.onBreak(v, broke, -1);
    }
    return this.damage(v, amount);
  }

  /** Into something at so many metres a second, nose or tail first. */
  crash(v, speed, nose = true) {
    if (!v.alive || v.health <= 0 || !this.hull(v)) return 0;
    const broke = crash(v, speed, nose);
    if (broke && this.onBreak) this.onBreak(v, broke, nose ? 0 : 1);
    return broke;
  }

  /** The nearest one you could get into, or null. */
  nearest(x, z, within = 6) {
    let best = null;
    let bestD = within;
    for (const v of this.active) {
      if (!v.alive || v.occupied || v.health <= 0) continue;
      const d = Math.hypot(v.x - x, v.z - z);
      if (d < bestD) { bestD = d; best = v; }
    }
    return best;
  }

  enter(v) {
    if (!v || v.occupied || v.health <= 0) return false;
    v.occupied = true;
    this.driving = v;
    return true;
  }

  /** @returns {{x,z,y}|null} where to put the driver down */
  leave() {
    const v = this.driving;
    if (!v) return null;
    v.occupied = false;
    this.driving = null;
    // Out of the left hand side, on the ground under it.
    const side = v.yaw + Math.PI / 2;
    const x = v.x + Math.cos(side) * (v.spec.radius + 1.4);
    const z = v.z + Math.sin(side) * (v.spec.radius + 1.4);
    return { x, z, y: this.world.groundHeight(x, z) };
  }

  /**
   * Thrown up off the road by something under it: a ground vehicle goes up
   * at so many metres a second, turning over a little, and comes down where
   * it comes down, still rolling the way it was.
   */
  launch(v, up, tumble = 0) {
    if (!v.alive || v.spec.kind !== KIND.GROUND) return;
    v.airborne = true;
    v.lift = Math.max(v.lift || 0, up);
    v.tumble = tumble;
  }

  damage(v, amount, flash = true) {
    if (!v.alive || v.health <= 0) return false;
    v.health -= amount;
    // A hit shows white for a moment; a fire eating it from inside does not.
    if (flash) v.hitFlash = 1;
    if (v.health > 0) return false;
    v.health = 0;
    v.dying = 0.01;
    if (v.occupied) { v.occupied = false; this.driving = null; }
    if (this.onDestroyed) this.onDestroyed(v);
    return true;
  }

  /**
   * @param {object} controls what the driver is asking for:
   *   throttle -1..1, steer -1..1, lift -1..1, pitch, roll, fire, secondary
   */
  update(dt, controls, time) {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const v = this.active[i];
      v.hitFlash = Math.max(0, v.hitFlash - dt * 4);
      if (v.spec.kind === KIND.AIR) v.rotor += dt * (v.health > 0 ? 26 : 4);

      if (v.health <= 0) {
        // Down. Air falls, ground stops, and after a while it is gone.
        v.dying += dt;
        if (v.spec.kind === KIND.AIR) {
          v.vy -= 16 * dt;
          v.y += v.vy * dt;
          v.x += Math.sin(v.yaw) * -v.speed * dt;
          v.z += Math.cos(v.yaw) * -v.speed * dt;
          v.roll += dt * 2.2;
          v.pitch -= dt * 0.8;
          const g = this.world.groundHeight(v.x, v.z);
          if (v.y <= g) { v.y = g; v.vy = 0; v.speed *= 0.2; }
        } else {
          v.speed *= Math.max(0, 1 - 3 * dt);
        }
        // And then it stays, a burnt out shell where it went up. It used to
        // be taken away fourteen seconds on, which from the street looked
        // like the wreck going up in smoke a second time. Only past a dozen
        // of them does the oldest go, so a long fight does not fill the pool.
        if (v.dying > 14 && this.wrecks > KEEP_WRECKS && this._oldestWreck() === v) {
          v.alive = false;
          this.active.splice(i, 1);
        }
        continue;
      }

      // Yours gets the keys; one of theirs gets what its driver decided.
      const c = v === this.driving ? controls : (v.ai || null);
      if (v.spec.kind === KIND.GROUND) this._drive(v, dt, c);
      else this._fly(v, dt, c);
      if (c && v.spec.turret && c.turretAim !== undefined) this._traverse(v, dt, c.turretAim);

      if (v.cooldown > 0) v.cooldown -= dt;
      if (v.rocketCooldown > 0) v.rocketCooldown -= dt;
      if (c) this._shoot(v, c, dt);
    }
  }

  // --- a thing with wheels -------------------------------------------------

  _drive(v, dt, c) {
    const s = v.spec;
    const throttle = c ? c.throttle : 0;
    const steer = c ? c.steer : 0;

    if (throttle > 0) v.speed += s.accel * throttle * dt;
    else if (throttle < 0) v.speed += s.accel * 0.7 * throttle * dt;
    if (c && c.brake) v.speed -= Math.sign(v.speed) * s.brake * dt;
    // Nobody at the wheel: the handbrake. With the drag as low as it is since
    // the jeep got its speed, one left at full throttle used to roll on for a
    // hundred metres after you got out, and took a rigged bomb with it.
    if (!c && v.speed !== 0 && !v.airborne) {
      const slow = s.brake * 1.5 * dt;
      v.speed = Math.abs(v.speed) <= slow ? 0 : v.speed - Math.sign(v.speed) * slow;
    }
    // Drag, always.
    v.speed -= v.speed * s.drag * dt;
    if (Math.abs(v.speed) < 0.05) v.speed = 0;
    v.speed = clamp(v.speed, -s.reverse, s.topSpeed);

    // Steering is worth less the faster you are going, which is what stops a
    // jeep at full speed turning on the spot.
    const grip = 1 - clamp(Math.abs(v.speed) / s.topSpeed, 0, 1) * s.turnAtSpeed;
    // And nothing turns while it is standing still, except a tank, which
    // turns on its tracks.
    const rolling = s === VEHICLE.tank ? 1 : clamp(Math.abs(v.speed) / 3, 0, 1);
    v.yaw += steer * s.turn * grip * rolling * dt * Math.sign(v.speed || 1);

    const step = v.speed * dt;
    if (step !== 0) {
      const dx = Math.sin(v.yaw) * -1, dz = Math.cos(v.yaw) * -1;
      const dir = step > 0 ? 1 : -1;
      // What is in front of the bumper, from the same raycast the bullets
      // use. A vehicle that drove through walls would make the whole city a
      // decoration.
      const hit = this.world.raycast(v.x, v.y + 1.0, v.z,
        dx * dir, 0, dz * dir, Math.abs(step) + s.length * 0.5);
      // Driven into hard enough, a wall gives: whatever it was goes, and
      // what drove into it keeps some of its speed.
      const through = hit && hit.kind === 'wall' && this.onSmash
        && this.onSmash(v, Math.abs(v.speed), hit);
      if (through) {
        this.crash(v, Math.abs(v.speed) * 0.5, dir > 0);
        v.speed *= s.mass > 2 ? 0.85 : 0.6;
        v.x += dx * v.speed * dt;
        v.z += dz * v.speed * dt;
      } else if (hit && hit.kind === 'wall') {
        if (this.onBump) this.onBump(v, Math.abs(v.speed));
        // Hard enough, and the end that hit shows it.
        if (Math.abs(v.speed) > 5) this.crash(v, Math.abs(v.speed), dir > 0);
        v.speed *= -0.15;
      } else {
        v.x += dx * step;
        v.z += dz * step;
      }
    }

    // Off the road: up and over, and down again, the ground no use to it
    // until it is back on it.
    const g = this.world.groundHeight(v.x, v.z);
    if (v.airborne) {
      v.lift -= 16 * dt;
      v.y += v.lift * dt;
      v.pitch += v.tumble * dt;
      v.roll += v.tumble * 0.6 * dt;
      if (v.y <= g) {
        const hard = -v.lift;
        v.y = g;
        v.airborne = false;
        v.lift = 0;
        v.speed *= 0.5;
        if (this.onLand) this.onLand(v, hard);
      }
      return;
    }

    // Follow the ground, and refuse anything steeper than it can climb.
    const rise = g - v.y;
    if (rise > s.climb) {
      // Too steep: back off and lose the speed into it.
      v.x -= Math.sin(v.yaw) * -v.speed * dt;
      v.z += Math.cos(v.yaw) * v.speed * dt;
      v.speed *= -0.1;
    } else {
      v.y += rise * Math.min(1, dt * 12);
    }

    // Pitch and roll from the slope, so it leans into a kerb.
    const ahead = this.world.groundHeight(v.x - Math.sin(v.yaw) * 2.5,
      v.z - Math.cos(v.yaw) * 2.5);
    const side = this.world.groundHeight(v.x + Math.cos(v.yaw) * 1.5,
      v.z + Math.sin(v.yaw) * 1.5);
    const wantPitch = clamp(Math.atan2(ahead - v.y, 2.5), -0.5, 0.5);
    const wantRoll = clamp(Math.atan2(side - v.y, 1.5), -0.4, 0.4);
    v.pitch += (wantPitch - v.pitch) * Math.min(1, dt * 6);
    v.roll += (wantRoll - v.roll) * Math.min(1, dt * 6);
  }

  /**
   * Turns the turret towards a heading in the world, at its own rate. The
   * turret is held relative to the hull, so a hull that turns carries it
   * round with it and the turret works its way back.
   */
  _traverse(v, dt, aimYaw) {
    let err = (aimYaw - (v.yaw + v.turret)) % (Math.PI * 2);
    if (err > Math.PI) err -= Math.PI * 2;
    if (err < -Math.PI) err += Math.PI * 2;
    const most = v.spec.turret.rate * dt;
    v.turret += clamp(err, -most, most);
    v.turret = Math.atan2(Math.sin(v.turret), Math.cos(v.turret));
  }

  /** Which way the gun points, as a unit vector, given the view's pitch. */
  gunDirection(v, pitch) {
    const t = v.spec.turret;
    const yaw = v.yaw + (t ? v.turret : 0);
    const p = t ? clamp(pitch, t.pitchMin, t.pitchMax) : pitch;
    return { x: -Math.sin(yaw) * Math.cos(p), y: Math.sin(p), z: -Math.cos(yaw) * Math.cos(p) };
  }

  // --- a thing with rotors or wings ---------------------------------------

  _fly(v, dt, c) {
    const s = v.spec;
    const throttle = c ? c.throttle : 0;
    const steer = c ? c.steer : 0;
    const pitchIn = c ? c.pitch : 0;
    const rollIn = c ? c.roll : 0;
    const lift = c ? c.lift : 0;

    if (s.stall && c && c.aimYaw !== undefined) {
      // A fighter's throttle is a lever, not a spring: W opens it, S closes
      // it, and letting go leaves it where it is. As a spring it went back
      // to idle the moment you let go, which took a fighter from cruise to
      // its stall in about two seconds and out of the sky after that.
      v.throttle = clamp(v.throttle + throttle * dt * 0.7, 0, 1);
    } else {
      v.throttle += (clamp(throttle, s.stall ? 0 : -1, 1) - v.throttle) * Math.min(1, dt * 2);
    }

    if (s.stall === undefined) {
      // A helicopter. Thrust is up out of its own rotor disc, so pitching
      // forward is what makes it go forward, and the throttle is speed.
      v.speed += (v.throttle * s.topSpeed - v.speed) * Math.min(1, dt * s.accel / 10);
      v.speed -= v.speed * s.drag * dt;
      v.vy += (lift * s.maxClimb - v.vy) * Math.min(1, dt * 2.2);
      // It sinks when nobody is holding it up.
      if (!c) v.vy -= s.gravity * dt * 0.4;
    } else {
      // A fighter. Thrust is forward and lift comes out of going fast; below
      // the stall it stops flying.
      v.speed += (v.throttle * s.topSpeed - v.speed) * Math.min(1, dt * s.accel / 60);
      v.speed = Math.max(0, v.speed - v.speed * s.drag * dt);
      const flying = clamp(v.speed / s.stall, 0, 1);
      // Where the nose is pointing decides where it goes, once it is flying.
      v.vy = Math.sin(v.pitch) * v.speed * flying - s.gravity * (1 - flying) * 2.2;
    }

    if (c && c.aimYaw !== undefined) {
      this._steerToAim(v, dt, c);
    } else {
      v.yaw += steer * s.turn * dt;
      v.pitch = clamp(v.pitch + pitchIn * s.pitchRate * dt, -1.2, 1.2);
      v.roll = clamp(v.roll + rollIn * s.rollRate * dt, -1.4, 1.4);
      // Banking turns you, which is how an aircraft actually changes heading.
      v.yaw -= Math.sin(v.roll) * s.bank * dt;
      if (!rollIn) v.roll += (0 - v.roll) * Math.min(1, dt * 1.4);
      if (!pitchIn && s.stall === undefined) v.pitch += (0 - v.pitch) * Math.min(1, dt * 1.8);
    }

    const fwd = Math.cos(v.pitch) * v.speed;
    v.x += Math.sin(v.yaw) * -fwd * dt;
    v.z += Math.cos(v.yaw) * -fwd * dt;
    v.y += v.vy * dt;

    // The ground, and anything standing on it. Only something that was in
    // the air a moment ago can land hard: a parked aircraft is pressed into
    // the ground by its own weight every frame, and counting that as an
    // impact destroys it where it stands, which is exactly what the first
    // version of this did.
    const ground = this.world.groundHeight(v.x, v.z);
    const g = ground + (s.rest ?? s.radius * 0.6);
    // Wheels down near the ground and up once it is properly flying.
    v.gearDown = v.y - g < 25;
    if (v.y < g) {
      const impact = v.grounded ? 0 : Math.max(0, -v.vy) + Math.abs(v.speed) * 0.3;
      v.y = g;
      v.vy = 0;
      v.grounded = true;
      if (impact > 14) {
        if (this.onBump) this.onBump(v, impact);
        this.damage(v, impact * 12);
      } else if (s.stall) {
        // A fighter on the ground is rolling, not crashing. Wheels cost it a
        // little speed a second and no more: the old line took fourteen per
        // cent of the speed off every frame, which is eight hundredths of it
        // left after a second, so a fighter parked in a street could never
        // get past ten metres a second and could never take off. That is the
        // whole of "the fighter does not fly".
        v.speed -= v.speed * s.roll * dt;
      } else {
        v.speed *= 0.86;
      }
    } else {
      v.grounded = false;
    }
    // And walls, but only when it is actually moving into one: a parked
    // aircraft with a building beside it is parked, not crashing.
    const hit = Math.abs(fwd) < 1 ? null : this.world.raycast(v.x, v.y, v.z,
      Math.sin(v.yaw) * -1, 0, Math.cos(v.yaw) * -1, Math.abs(fwd) * dt + s.radius);
    if (hit && hit.kind === 'wall') {
      if (this.onBump) this.onBump(v, Math.abs(v.speed));
      // An aircraft into a building takes some of the building with it.
      if (this.onSmash) this.onSmash(v, Math.abs(v.speed), hit);
      this.damage(v, Math.abs(v.speed) * 9);
      v.speed *= -0.1;
    }
  }

  /**
   * Flying by looking. The camera is the stick: the hull turns its nose
   * towards wherever you are looking, as fast as the airframe allows, and
   * banks into the turn by itself. The first version took the mouse as a
   * rate, so looking up once kept the nose climbing until it hit the stop,
   * and the keys turned the aircraft the opposite way to the one they named;
   * between the two a fighter could not be flown at all.
   *
   * A fighter turns faster the faster it is going, up to its limit, and on
   * the ground it only lifts its nose once it has the speed to fly. A
   * helicopter turns on the spot and leans into where it is going.
   */
  _steerToAim(v, dt, c) {
    const s = v.spec;
    let err = c.aimYaw - v.yaw;
    err = Math.atan2(Math.sin(err), Math.cos(err));
    const fighter = s.stall !== undefined;
    const authority = fighter ? clamp(v.speed / (s.stall * 1.5), 0.15, 1) : 1;
    const maxRate = s.aimTurn * authority;
    const rate = clamp(err * 2.4, -maxRate, maxRate);
    v.yaw += rate * dt;
    // Into the turn. The shader rolls about the nose with rotZ, under which
    // a positive roll lifts the right wing, which is a bank to the left, and
    // a left turn is the one that takes yaw up. The old stick had this the
    // other way round as well: it leaned right while it turned left.
    const wantRoll = clamp(rate / Math.max(0.01, s.aimTurn) * s.aimBank, -s.aimBank, s.aimBank);
    v.roll += (wantRoll - v.roll) * Math.min(1, dt * 3);
    let wantPitch;
    if (fighter) {
      // Nose where you are looking. Lift is taken care of by the speed, so
      // level is level; on the runway only once it is fast enough to rotate.
      wantPitch = clamp(c.aimPitch, -0.9, 0.9);
      if (v.grounded && v.speed < s.stall) wantPitch = Math.min(0, wantPitch);
    } else {
      // A helicopter's nose goes down to go forward and up to stop.
      wantPitch = clamp(-v.throttle * 0.22, -0.3, 0.3);
    }
    const step = s.pitchRate * dt;
    v.pitch += clamp(wantPitch - v.pitch, -step, step);
  }

  // --- what they shoot -----------------------------------------------------

  _shoot(v, c, dt) {
    const s = v.spec;
    if (c.fire && s.gun && v.cooldown <= 0) {
      v.cooldown = s.gun.interval;
      if (this.onFire) this.onFire(v, s.gun);
    }
    if (c.secondary && s.rocket && v.rocketCooldown <= 0) {
      v.rocketCooldown = s.rocket.interval;
      if (this.onLaunch) this.onLaunch(v, s.rocket);
    }
  }

  /**
   * Where the gun is, in the world: the hull's own metres turned by the
   * heading the same way the body is drawn, so a nose along -z ends up at
   * (-sin yaw, -cos yaw). On a tank the muzzle goes round the turret ring
   * first. This used to turn the other way, which put the muzzle of a tank
   * driving west behind it.
   */
  muzzle(v) {
    let [mx, my, mz] = v.spec.gun.muzzle;
    const t = v.spec.turret;
    if (t) {
      const [px, pz] = t.pivot;
      const c = Math.cos(v.turret), sn = Math.sin(v.turret);
      const lx = mx - px, lz = mz - pz;
      mx = px + c * lx + sn * lz;
      mz = pz - sn * lx + c * lz;
    }
    const c = Math.cos(v.yaw), sn = Math.sin(v.yaw);
    return {
      x: v.x + c * mx + sn * mz,
      y: v.y + my,
      z: v.z - sn * mx + c * mz,
    };
  }

  /**
   * Which way it shoots when whoever is in it looks along `f`. A turret and a
   * mount go all the way round. What a fighter carries is bolted to it and gets
   * so far off its nose and no further, so a pilot looking over his shoulder
   * shoots past what he is chasing and not into his own tail.
   */
  aimOf(v, f) {
    if (!v.spec.stall) return { x: f[0], y: f[1], z: f[2] };
    const p = v.pitch || 0, c = Math.cos(p), nx = -Math.sin(v.yaw) * c, ny = Math.sin(p), nz = -Math.cos(v.yaw) * c;
    const d = f[0] * nx + f[1] * ny + f[2] * nz;
    if (d >= OFF_NOSE) return { x: f[0], y: f[1], z: f[2] };
    const x = f[0] - nx * d, y = f[1] - ny * d, z = f[2] - nz * d, l = Math.hypot(x, y, z);
    if (l < 1e-4) return { x: nx, y: ny, z: nz };
    const k = Math.sqrt(1 - OFF_NOSE * OFF_NOSE) / l;
    return { x: nx * OFF_NOSE + x * k, y: ny * OFF_NOSE + y * k, z: nz * OFF_NOSE + z * k };
  }

  /**
   * What a ray runs into, for the bullets and the rockets: the box a thing
   * on wheels or tracks stands in, turned with it, so a round goes over the
   * roof of a car and into the far end of a bus; a sphere round anything
   * that flies. Where it went in comes back with it.
   * @param {object} [not] one it goes through: whatever fires does not hit itself
   */
  raycast(ox, oy, oz, dx, dy, dz, maxDist, not = null) {
    let best = maxDist;
    let hit = null;
    for (const v of this.active) {
      if (v === not || !v.alive || v.health <= 0) continue;
      const H = this.hull(v);
      if (H) {
        // Nowhere near it first, which is nearly always.
        const reach = Math.hypot(H.L, H.W, H.H) / 2;
        const ex = v.x - ox, ey = v.y + H.H / 2 - oy, ez = v.z - oz;
        const tc = ex * dx + ey * dy + ez * dz;
        if (tc < -reach || tc - reach > best) continue;
        if (Math.hypot(ex - dx * tc, ey - dy * tc, ez - dz * tc) > reach) continue;
        const b = boxHit(v, H, ox, oy, oz, dx, dy, dz, best);
        if (!b) continue;
        best = b.t;
        hit = { t: b.t, target: v, kind: 'vehicle', core: false,
          x: ox + dx * b.t, y: oy + dy * b.t, z: oz + dz * b.t };
        continue;
      }
      const r = v.spec.radius;
      const cy = v.y + (v.spec.hitUp ?? r * 0.7);
      const ex = v.x - ox, ey = cy - oy, ez = v.z - oz;
      const t = ex * dx + ey * dy + ez * dz;
      if (t < 0 || t > best) continue;
      const d = Math.hypot(ex - dx * t, ey - dy * t, ez - dz * t);
      if (d > r) continue;
      best = t;
      hit = { t, target: v, kind: 'vehicle', core: false, x: ox + dx * t, y: oy + dy * t, z: oz + dz * t };
    }
    return hit;
  }

  get count() { return this.active.length; }
}
