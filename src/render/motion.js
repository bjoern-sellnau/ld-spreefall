// How somebody stands, walks, takes aim and falls over.
//
// The game moves a figure the way one moves a chessman: it is somewhere, it
// looks somewhere, it has so much of a burst left. All the rest is made up
// here, from that and nothing else, out of what bodies do.
//
// Feet first. A foot that is on the ground stays where it is while the body
// goes over it, and is only then picked up and put down again as far ahead as
// the speed asks for. So nobody slides, whichever way he goes and however he
// changes his mind. The legs then reach for the feet, the trunk rides on the
// legs, the arms reach for what is in the hands, and the head looks where he
// looks. Who falls is let go of altogether: fourteen points on sticks that
// have weight, and the ground.
//
// How long a step is and how long a foot stays down are what has been measured
// on people. Walking, length over rate is the same at every speed, about six
// millimetres for each step a minute (docs/PLAN.md, section 161, with the
// papers); running, a foot is down for 220 thousandths of a second at three and
// a half metres a second and for 183 at five.
//
// Nothing here draws and nothing here is asked by the game. The picture gets
// twelve numbers a bone. The bones and where they are is src/render/rigs.js.

import { BONES, headOf } from './rigs.js';

const B = Object.fromEntries(BONES.map((n, i) => [n, i]));
const D = Math.PI / 180;

// Vectors and turns out of a ring of them. A picture with twenty four people
// in it takes a few thousand, and none of them has to be thrown away after it.
const ringOf = (n, make) => { const all = Array.from({ length: n }, make); let i = 0; return () => all[i = (i + 1) % n]; };
const someV = ringOf(4096, () => [0.5, 0.5, 0.5]);
const someQ = ringOf(2048, () => [0.5, 0.5, 0.5, 0.5]);

const v3 = (x, y, z) => { const o = someV(); o[0] = x; o[1] = y; o[2] = z; return o; };
const add = (a, b, k = 1) => v3(a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k);
const sub = (a, b) => v3(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => v3(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]);
const size = (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
const unit = (a) => { const l = size(a) || 1; return v3(a[0] / l, a[1] / l, a[2] / l); };
const mix = (a, b, k) => v3(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);
const lerp = (a, b, k) => a + (b - a) * k;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const ease = (x) => { const k = clamp(x, 0, 1); return k * k * (3 - 2 * k); };
const span = (x, a, b) => ease((x - a) / (b - a));
const frac = (x) => x - Math.floor(x);
/** The short way round from one heading to another. */
const veer = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

const q4 = (x, y, z, w) => { const o = someQ(); o[0] = x; o[1] = y; o[2] = z; o[3] = w; return o; };
const qmul = (a, b) => q4(
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]);
const qback = (a) => q4(-a[0], -a[1], -a[2], a[3]);
const qrot = (q, v) => {
  const x = q[0], y = q[1], z = q[2], w = q[3];
  const a = 2 * (y * v[2] - z * v[1]), b = 2 * (z * v[0] - x * v[2]), c = 2 * (x * v[1] - y * v[0]);
  return v3(v[0] + w * a + y * c - z * b, v[1] + w * b + z * a - x * c, v[2] + w * c + x * b - y * a);
};
const qabout = (axis, a) => { const s = Math.sin(a / 2); return q4(axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(a / 2)); };
/** Leant over to the left by `roll`, looking up by `pitch`, turned to the left by `yaw`, in that order. */
export const turned = (yaw, pitch = 0, roll = 0) => qmul(qmul(q4(0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)), q4(Math.sin(pitch / 2), 0, 0, Math.cos(pitch / 2))), q4(0, 0, Math.sin(roll / 2), Math.cos(roll / 2)));
const qmix = (a, b, k) => {
  const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -k : k, h = 1 - k;
  const x = a[0] * h + b[0] * s, y = a[1] * h + b[1] * s, z = a[2] * h + b[2] * s, w = a[3] * h + b[3] * s;
  const l = Math.sqrt(x * x + y * y + z * z + w * w) || 1;
  return q4(x / l, y / l, z / l, w / l);
};
/** The turn that takes up to `along` and the back to `front`, as near as the two allow. */
function frame(along, front) {
  const y = unit(along);
  let z = add(front, y, -dot(front, y));
  if (size(z) < 1e-4) z = add(v3(0, 0, 1), y, -y[2]);
  if (size(z) < 1e-4) z = add(v3(1, 0, 0), y, -y[0]);
  z = unit(z);
  const x = cross(y, z);
  const t = x[0] + y[1] + z[2];
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; return q4((y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4); }
  if (x[0] > y[1] && x[0] > z[2]) { const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2; return q4(s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s); }
  if (y[1] > z[2]) { const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2; return q4((y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s); }
  const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2;
  return q4((z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s);
}

/**
 * Two bones that reach from one place towards another: where the joint between
 * them goes, and where the end of it gets to.
 * @param {number[]} pole which way the joint sticks out
 */
export function reach(from, to, one, two, pole) {
  const d = sub(to, from), far = size(d) || 1e-6, l = clamp(far, Math.abs(one - two) + 0.002, (one + two) * 0.9995);
  const way = v3(d[0] / far, d[1] / far, d[2] / far);
  const x = (one * one - two * two + l * l) / (2 * l), h = Math.sqrt(Math.max(0, one * one - x * x));
  let side = add(pole, way, -dot(pole, way));
  if (size(side) < 1e-4) side = cross(way, v3(1, 0, 0));
  side = unit(side);
  return { joint: add(add(from, way, x), side, h), end: add(from, way, l), side };
}

/**
 * What a step is like at a speed: how long, how many a second, and which share
 * of two of them a foot is on the ground for.
 * @param {number} v metres a second, for legs as long as a man's
 */
export function gait(v) {
  const walk = v / Math.sqrt(0.0062 * 60 * Math.max(v, 0.2)), run = 2.45 + 0.11 * v;
  const k = span(v, 2.35, 3.2), rate = lerp(walk, run, k);
  const down = lerp(clamp(0.685 - 0.055 * v, 0.55, 0.66), Math.max(0.15, 0.300 - 0.0235 * v) * run / 2, k);
  return { step: v / rate, rate, down, run: k };
}

/** Slower than this he stands. */
const STILL = 0.16;

/** How the thing in his hands is held, off the joint of his chest: where the grip is, and which way it points. */
const HOLDS = {
  low: { p: [0.120, -0.095, -0.205], yaw: 46, pitch: -24, roll: 8 },
  ready: { p: [0.105, 0.020, -0.255], yaw: 7, pitch: -20, roll: 0 },
  aim: { p: [0.062, 0.228, -0.300], yaw: 0, pitch: 0, roll: 0 },
  run: { p: [0.135, -0.055, -0.215], yaw: 38, pitch: 28, roll: 12 },
};

/** Where the hands go on what is held, in its own axes: the wrist, along the fingers, out of the palm. */
const ON_GUN = {
  R: { along: [0.02, -0.16, -0.98], palm: [-0.99, 0.02, -0.06], back: 0.078, off: 0.030 },
  L: { along: [0.60, 0.20, -0.775], palm: [-0.14, 0.975, 0.14], back: 0.068, off: 0.036 },
};

const newFoot = () => ({ x: 0, y: 0, z: 0, yaw: 0, down: true, q: 0.4, u: 0, ax: 0, ay: 0, az: 0, ayaw: 0, bx: 0, by: 0, bz: 0, byaw: 0, own: 0, over: 0, looked: 0 });

/**
 * One figure in motion. It is told what the game knows and remembers the rest:
 * where the feet are, how fast it really goes, what it was doing.
 */
export class Mover {
  constructor() {
    this.feet = [newFoot(), newFoot()];
    this.q = Array.from({ length: BONES.length }, () => [0, 0, 0, 1]);
    this.at = Array.from({ length: BONES.length }, () => [0, 0, 0]);
    this.wasQ = Array.from({ length: BONES.length }, () => [0, 0, 0, 1]);
    this.gun = [0, 0, 0]; this.gunWas = [0, 0, 0]; this.pelvis = [0, 0, 0]; this.pelvisWas = [0, 0, 0];
    this.muzzle = [0, 0, 0];
    this.limp = null;
    this.who = null;
    this.fresh = true;
  }

  /** Somebody else, or the same one somewhere else: nothing of before counts. */
  start(s, rig, ground) {
    this.who = s; this.seed = s.seed; this.fresh = true; this.rig = rig;
    this.x = s.x; this.y = s.y; this.z = s.z; this.yaw = s.yaw;
    this.vx = 0; this.vz = 0; this.ax = 0; this.az = 0; this.phase = Math.random(); this.moving = false;
    this.age = 0; this.time = Math.random() * 20; this.swap = 0; this.swapFor = 1; this.mode = ''; this.kick = 0; this.jerk = 0; this.jerkTo = 0;
    this.hold = { x: HOLDS.low.p[0], y: HOLDS.low.p[1], z: HOLDS.low.p[2], yaw: HOLDS.low.yaw * D, pitch: HOLDS.low.pitch * D, roll: HOLDS.low.roll * D };
    this.w = { aim: 0, crouch: 0, busy: 0, phone: 0, claw: 0, charge: 0, down: 0, stun: 0, look: 0 };
    this.hips = 0; this.askew = 0; this.up = 0; this.load = 0; this.loads = 0; this.was = { burst: 0, melee: 0, fire: 0, reload: 0, beam: 0 }; this.strike = 9; this.cast = 9;
    this.lookYaw = 0; this.lookPitch = 0; this.drop = 0; this.base = s.y + this.over;
    this.limp = null;
    const k = this.scale, c = Math.cos(s.yaw), n = Math.sin(s.yaw);
    this.feet.forEach((f, i) => {
      const side = i ? 1 : -1, w = rig.hip[0] * 1.15 * side * k;
      f.x = s.x + c * w; f.z = s.z - n * w; f.y = ground(f.x, f.z); f.yaw = s.yaw - side * 0.12; f.down = true; f.q = 0.4; f.u = 0; f.own = 0;
    });
  }

  /**
   * On by so many seconds.
   *
   * @param {object} s the figure, as the game has it: src/game/soldiers.js
   * @param {object} rig the bones of the shape he is drawn in
   * @param {object} o `dt`; `ground(x, z)` as it is drawn and `over`, how far
   *   that is over the ground of the game where he is; `size` how large he is
   *   drawn, if that is not as large as he is; `manner` what sort of body it is:
   *   see SHAPES in src/render/rigs.js; `eye` where the player's eye is;
   *   `gun` what he holds, if he holds something: muzzle, grip and fore
   * @param {Float32Array} out twelve numbers a bone: where the figure's own
   *   place is left out of it, because that is the one large number
   * @param {number} o0 where in `out`
   */
  step(s, rig, o, out, o0 = 0) {
    const { manner } = o, dt = clamp(o.dt, 0, 0.12), scale = this.scale = (s.scale || 1) * (o.size || 1);
    // What the game stands him on and what one sees there are not the same to
    // a hand's breadth.
    this.over = s.held ? 0 : o.over || 0;
    const floor = s.y + this.over;
    // Who is still coming up through the street does not stand on it yet.
    const ground = s.rise > 0 ? (x, z) => Math.min(o.ground(x, z), floor) : o.ground;
    if (this.who !== s || this.seed !== s.seed || this.rig !== rig || Math.hypot(s.x - this.x, s.z - this.z) > 4 + 30 * o.dt) this.start(s, rig, ground);
    this.age += dt; this.time += dt;
    // How fast he really goes, whatever the game thinks he wants.
    if (dt > 0) {
      const vx = (s.x - this.x) / o.dt, vz = (s.z - this.z) / o.dt, k = this.fresh ? 1 : 1 - Math.exp(-dt * 14);
      const ox = this.vx, oz = this.vz;
      this.vx += (vx - this.vx) * k; this.vz += (vz - this.vz) * k;
      const j = 1 - Math.exp(-dt * 6);
      this.ax += (clamp((this.vx - ox) / dt, -12, 12) - this.ax) * j; this.az += (clamp((this.vz - oz) / dt, -12, 12) - this.az) * j;
    }
    this.x = s.x; this.y = s.y; this.z = s.z;
    // The game puts him on a kerb from one moment to the next. His hips take a little longer.
    if (s.rise > 0) for (const f of this.feet) f.y = f.ay = f.by = ground(f.x, f.z);
    if (s.rise > 0 || s.held || Math.abs(floor - this.base) > 0.6 * scale) this.base = floor;
    else this.base += (floor - this.base) * (1 - Math.exp(-dt * 11));
    const c = Math.cos(s.yaw), n = Math.sin(s.yaw);
    // Into his own axes: to the right, up, and to the back, in the measures of the rig.
    this.in = (x, y, z) => { const dx = (x - s.x) / scale, dz = (z - s.z) / scale; return v3(c * dx - n * dz, (y - s.y) / scale, n * dx + c * dz); };

    const mode = this._mode(s);
    if (mode !== this.mode) {
      if (this.mode) {
        // Out of what he was doing into what he does now, over a moment.
        for (let i = 0; i < this.q.length; i++) for (let a = 0; a < 4; a++) this.wasQ[i][a] = this.q[i][a];
        for (let a = 0; a < 3; a++) { this.pelvisWas[a] = this.pelvis[a]; this.gunWas[a] = this.gun[a]; }
        this.swapFor = mode === 'limp' ? 0.0 : this.mode === 'limp' ? 0.60 : 0.28;
        this.swap = this.swapFor;
        if (this.mode === 'limp') { this._refoot(s, rig, ground, scale); this.up = 1; }
      }
      if (mode === 'limp') {
        // Whom nobody has seen on his feet falls from where he would have stood.
        if (this.fresh) this._stand(s, rig, o, 0, scale, 'stand', ground);
        this.limp = new Limp(this, s, rig, scale);
      } else this.limp = null;
      this.mode = mode;
    }

    if (mode === 'limp') this.limp.step(this, s, rig, dt, ground, scale);
    // What is burnt to the bone stands there and does not breathe.
    else if (this.fresh || !(s.state === 5 && (s.charred || 0) >= 0.95)) this._stand(s, rig, o, dt, scale, mode, ground);

    if (this.swap > 0 && mode !== 'limp') {
      this.swap = Math.max(0, this.swap - dt);
      const k = 1 - ease(this.swap / this.swapFor);
      for (let i = 0; i < this.q.length; i++) { const r = qmix(this.wasQ[i], this.q[i], k); for (let a = 0; a < 4; a++) this.q[i][a] = r[a]; }
      for (let a = 0; a < 3; a++) { this.pelvis[a] = lerp(this.pelvisWas[a], this.pelvis[a], k); this.gun[a] = lerp(this.gunWas[a], this.gun[a], k); }
    }
    this.fresh = false;
    this._write(s, rig, o, out, o0, scale);
  }

  /** What he is at, as far as his body is concerned. */
  _mode(s) {
    // What burns all at once stands there as bones. Who was falling already goes on.
    if (s.state === 5) return (s.charred || 0) >= 0.95 && this.mode !== 'limp' ? 'stand' : 'limp';
    if (s.state === 4) return 'limp';
    if (s.held) return Math.abs(s.lean) > 0.25 ? 'thrown' : 'held';
    return 'stand';
  }

  /** Up again: the feet are under him wherever that is now. */
  _refoot(s, rig, ground, scale) {
    const c = Math.cos(s.yaw), n = Math.sin(s.yaw);
    this.feet.forEach((f, i) => {
      const side = i ? 1 : -1, w = rig.hip[0] * 1.3 * side * scale, d = (i ? 0.10 : -0.12) * scale;
      f.x = s.x + c * w + n * d; f.z = s.z - n * w + c * d; f.y = ground(f.x, f.z); f.yaw = s.yaw - side * 0.15; f.down = true; f.q = 0.4; f.own = 0;
    });
    this.moving = false;
  }

  // --- feet ----------------------------------------------------------------

  /** Where a foot belongs, in the world, for a body at x, z that goes at vx, vz. */
  _place(s, rig, i, ahead, yaw, wide, scale) {
    const side = i ? 1 : -1, w = wide * side * scale;
    return [s.x + Math.cos(yaw) * w + this.vx * ahead, s.z - Math.sin(yaw) * w + this.vz * ahead];
  }

  _walk(s, rig, o, dt, scale, ground) {
    const root = Math.sqrt(scale * rig.legs), speed = Math.hypot(this.vx, this.vz), v = speed / root;
    const { manner } = o;
    // Nobody takes his full stride sideways, or backwards.
    const along = speed > 0.05 ? -(Math.sin(s.yaw + this.hips) * this.vx + Math.cos(s.yaw + this.hips) * this.vz) / speed : 1;
    this.askew += ((1 - Math.max(0, along)) * 0.62 - this.askew) * (1 - Math.exp(-dt * 8));
    const g = gait(Math.max(v, 0.35));
    g.step /= 1 + this.askew; g.rate *= 1 + this.askew;
    this.speed = v; this.g = g;
    // The hips turn into the way he goes, if that is not the way he looks.
    let hips = 0, on = 1;
    if (v > STILL) {
      const f = -(Math.sin(s.yaw) * this.vx + Math.cos(s.yaw) * this.vz) / speed, r = (Math.cos(s.yaw) * this.vx - Math.sin(s.yaw) * this.vz) / speed;
      let a = Math.atan2(-r, f);
      on = Math.cos(a);
      if (Math.abs(a) > 1.75) { a -= Math.sign(a) * Math.PI; }
      hips = clamp(a * 0.62, -0.85, 0.85);
    } else hips = -(manner.blade || 0) * this.w.aim;
    this.hips += veer(this.hips, hips) * (1 - Math.exp(-dt * 7));
    const yaw = s.yaw + this.hips, wide = rig.hip[0] * lerp(manner.wide || 1.25, 0.72, clamp(v / 3, 0, 1));
    const strides = g.rate / 2 / root;
    // How much of the time on the ground a foot is before him.
    const contact = g.down / strides, ahead = lerp(0.40, 0.33, g.run);

    const go = v > (this.moving ? STILL * 0.6 : STILL);
    if (go && !this.moving) {
      // Off with the foot that is further behind.
      const back = this.feet.map((f) => (f.x - s.x) * this.vx + (f.z - s.z) * this.vz);
      this.phase = back[0] < back[1] ? g.down - 0.02 : g.down - 0.52;
      this.phase = frac(this.phase);
    }
    this.moving = go;
    if (go) this.phase += dt * strides;

    this.feet.forEach((f, i) => {
      const side = i ? 1 : -1;
      const p = frac(this.phase + i * 0.5);
      const out = yaw - side * 0.10;
      // What is under a foot may give way.
      if (f.down) { const y = ground(f.x, f.z); if (y !== f.y) f.y += (y - f.y) * (1 - Math.exp(-dt * 11)); }
      if (go) {
        const turn = Math.floor(this.phase + i * 0.5);
        if (p < g.down) {
          const q = p / g.down;
          if (!f.down || f.turn !== turn) {
            // Down it comes, where it should have come down.
            const [x, z] = this._place(s, rig, i, contact * (ahead - q), yaw, wide, scale);
            f.x = x; f.z = z; f.y = ground(x, z); f.yaw = out; f.down = true;
          }
          f.q = q;
          // Somebody who changes his mind has to pick it up before its time.
          const far = Math.hypot(f.x - s.x - this.vx * contact * (ahead - q), f.z - s.z - this.vz * contact * (ahead - q));
          if (far > 0.55 * scale) { const [x, z] = this._place(s, rig, i, contact * (ahead - q), yaw, wide, scale); f.x = lerp(f.x, x, 0.3); f.z = lerp(f.z, z, 0.3); f.y = ground(f.x, f.z); }
        } else {
          if (f.down) this._lift(f);
          f.u = (p - g.down) / (1 - g.down);
          const left = (1 - p) / strides, [x, z] = this._place(s, rig, i, left + contact * ahead, yaw, wide, scale);
          f.bx = x; f.bz = z; f.byaw = out;
          f.by += (ground(x, z) - f.by) * (1 - Math.exp(-dt * 16));
          // What is in the way is looked for as it leaves the ground, and once more half way.
          if (f.looked === 0 || (f.looked === 1 && f.u > 0.45)) { f.looked++; f.over = Math.max(f.over, this._inTheWay(f, ground)); }
        }
        f.turn = turn; f.own = 0;
      } else {
        // Standing: a foot that is not where one stands is put there, one at a time.
        const aim = this.w.aim, [x, z] = this._place(s, rig, i, 0, yaw, rig.hip[0] * ((manner.wide || 1.25) + 0.45 * aim), scale), d = (i ? 1 : -1) * ((manner.stagger ?? 0.05) + 0.12 * aim) * scale;
        const tx = x + Math.sin(yaw) * d, tz = z + Math.cos(yaw) * d, rest = yaw - side * (manner.toes ?? 0.16);
        const other = this.feet[1 - i];
        if (f.down) {
          f.q = 0.4;
          const off = Math.hypot(tx - f.x, tz - f.z) / scale + Math.abs(veer(f.yaw, rest)) * 0.22;
          if (off > 0.12 && other.down) { this._lift(f); f.own = 1; f.u = 0; }
        }
        if (!f.down) {
          f.bx = tx; f.bz = tz; f.by = ground(tx, tz); f.byaw = rest;
          f.u += dt / (0.34 * Math.sqrt(scale));
          if (f.u >= 1) { f.x = tx; f.z = tz; f.y = f.by; f.yaw = rest; f.down = true; f.q = 0.4; }
        }
      }
    });
    this.on = on;
  }

  /** How far the ground between where a foot was and where it goes is above the straight way there. */
  _inTheWay(f, ground) {
    const to = ground(f.bx, f.bz);
    let most = 0;
    for (const t of [0.25, 0.5, 0.75, 0.92]) most = Math.max(most, ground(lerp(f.ax, f.bx, t), lerp(f.az, f.bz, t)) - lerp(f.ay, to, t));
    return Math.min(most, 0.45);
  }

  _lift(f) { f.over = 0; f.looked = 0; f.down = false; f.u = 0; f.ax = f.x; f.ay = f.y; f.az = f.z; f.ayaw = f.yaw; f.bx = f.x; f.bz = f.z; f.by = f.y; f.byaw = f.yaw; }

  /**
   * Where an ankle is, and how the foot is tilted: over the heel as it comes
   * down, flat, and over the ball as it leaves.
   */
  _ankle(f, i, s, rig, scale) {
    const side = i ? rig.R : rig.L, run = this.g.run, on = this.moving ? this.on : 0;
    const heel = rig.heel, ball = rig.ball[2] - rig.ankle[2], high = rig.ankle[1], behind = rig.behind || 0;
    const strike = lerp(17, 5, run) * D * Math.abs(on), push = lerp(52, 60, run) * D * Math.abs(on) * clamp(this.speed / 1.2, 0, 1);
    const over = (pitch, yaw, x, y, z) => {
      // The ankle, off the middle of a flat foot at x, y, z.
      const c = Math.cos(pitch), n = Math.sin(pitch);
      let fwd, up;
      if (pitch >= 0) { fwd = heel * c - high * n - heel; up = high * c + heel * n; } else { const b = -ball, j = high - rig.ball[1]; fwd = b - b * c - j * n; up = rig.ball[1] + j * c - b * n; }
      const w = this.in(x, y, z), a = yaw - s.yaw;
      return v3(w[0] - Math.sin(a) * (fwd - behind), w[1] + up, w[2] - Math.cos(a) * (fwd - behind));
    };
    let pitch, at, yaw;
    if (f.down) {
      const q = on < 0 ? 1 - f.q : f.q, rise = lerp(0.62, 0.42, run);
      pitch = q < 0.16 ? strike * (1 - q / 0.16) : q > rise ? -push * ((q - rise) / (1 - rise)) ** 1.25 : 0;
      yaw = f.yaw;
      at = over(pitch, yaw, f.x, f.y, f.z);
    } else {
      const u = f.u, kickUp = lerp(1.12, 1.55, run), e = ease(u);
      const first = on < 0 ? strike : -push, last = on < 0 ? -push * 0.6 : strike;
      pitch = u < 0.28 ? lerp(first, first * kickUp, ease(u / 0.28)) : lerp(first * kickUp, last, ease((u - 0.28) / 0.62));
      if (f.own) pitch = -0.22 * Math.sin(Math.PI * Math.min(1, u));
      yaw = f.ayaw + veer(f.ayaw, f.byaw) * e;
      const a = over(f.own ? 0 : first, yaw, f.ax, f.ay, f.az), b = over(f.own ? 0 : last, yaw, f.bx, f.by, f.bz);
      at = mix(a, b, f.own ? e : lerp(e, u, lerp(0.25, 0.62, run)));
      // Over the kerb walking, up behind him running.
      const lift = f.own ? 0.055 * Math.sin(Math.PI * Math.min(1, u)) : lerp(0.050, 0.290, run * clamp(this.speed / 4.5, 0.4, 1.15)) * Math.sin(Math.PI * u ** lerp(0.78, 0.70, run)) ** 1.2;
      at[1] += lift + (f.own ? 0 : f.over / scale * Math.sin(Math.PI * Math.min(1, u)) ** 0.7);
    }
    void side;
    return { at, pitch, yaw: yaw - s.yaw };
  }

  // --- all of him, on his feet ---------------------------------------------

  _stand(s, rig, o, dt, scale, mode, ground) {
    const m = o.manner, W = this.w, armed = !!o.gun;
    const near = (name, to, rate) => { W[name] += (to - W[name]) * (1 - Math.exp(-dt * rate)); return W[name]; };
    const alive = s.state !== 5, fights = alive && (s.state === 2 || s.state === 3);
    const aims = armed && alive && (m.beam ? fights || s.state === 1 : s.state === 2 && (s.canSee !== false || s.aim > 0));
    near('aim', aims ? 1 : 0, 9);
    near('look', s.state === 1 || fights ? 1 : 0, 5);
    const stun = near('stun', (s.stunLeft > 0 || s.staggered > 0) ? 1 : 0, 7);
    const charge = near('charge', s.charging > 0 ? 1 : 0, 8);
    this._events(s, dt);

    this._walk(s, rig, o, dt, scale, ground);
    const g = this.g, v = this.speed, run = g.run, go = this.moving ? clamp(v / 0.9, 0, 1) : 0;
    const ph = this.phase, TAU = Math.PI * 2, t = this.time;

    // Up from the ground by way of a squat, the head first.
    this.up = Math.max(0, this.up - dt / 1.05);
    const squat = ease(this.up * 1.15);
    // The hips: up and down, from foot to foot, round and over.
    const crouch = near('crouch', (m.crouch ?? 0.004) + (armed && (fights || s.state === 1) ? 0.034 : 0) + run * 0.055 + stun * 0.05 + charge * 0.06 + (s.rise > 0 ? s.rise * 0.42 : 0), 10) + squat * 0.46;
    const dip = go * lerp(Math.min(0.024, 0.036 * g.step), 0.029, run);
    const bob = this.moving ? -dip * Math.cos(2 * TAU * (ph - lerp((g.down - 0.5) / 2, g.down * 0.46, run))) - dip * (1 - run) : 0;
    const stood = Math.cos(TAU * (ph - g.down * 0.46));
    const idle = 1 - go, shift = idle * 0.012 * Math.sin(t * 0.55) * (1 - W.aim);
    const P = this.pelvis, stoop = (m.stoop || 0) * D;
    const lean = (lerp(1.5, 14, run) * go + (m.lean || 0) + 5 * W.aim) * D + charge * 0.42 + squat * 0.75;
    P[0] = -0.020 * go * (1 - run * 0.4) * stood + shift;
    P[1] = rig.stand - crouch + bob + (this.base - s.y) / scale;
    P[2] = rig.pelvis[2] + Math.sin(lean) * 0.34 + stoop * 0.16;
    const twist = -lerp(5, 9, run) * D * go * Math.cos(TAU * ph) * (this.on < 0 ? -1 : 1);
    const list = -lerp(3.6, 2.2, run) * D * go * stood - shift * 2.2;
    // What he leans into when he starts, stops and turns.
    const c = Math.cos(s.yaw), n = Math.sin(s.yaw), af = -(n * this.ax + c * this.az), ar = c * this.ax - n * this.az;
    const into = clamp(af * 0.018, -0.16, 0.16), over = clamp(ar * 0.016, -0.14, 0.14);
    const jerk = this.jerk;
    const qp = turned(this.hips + twist, -lean * 0.55 - into * 0.5, list - over * 0.5);

    // The legs reach for the feet, and the hips come down to where they can.
    const legs = [this._ankle(this.feet[0], 0, s, rig, scale), this._ankle(this.feet[1], 1, s, rig, scale)];
    const L1 = rig.thigh, L2 = rig.shin, most = (L1 + L2) * 0.998;
    let low = 0;
    legs.forEach((leg, i) => {
      // They go down with the foot that is on its way to the ground, not once it is there.
      const f = this.feet[i], k = f.down ? 1 : f.own ? 0 : ease(span(f.u, 0.35, 1));
      if (k <= 0) return;
      const hip = add(P, qrot(qp, sub(i ? rig.R.hip : rig.L.hip, rig.pelvis)));
      const flat = (hip[0] - leg.at[0]) ** 2 + (hip[2] - leg.at[2]) ** 2, up = Math.sqrt(Math.max(0.02, most * most - flat));
      low = Math.max(low, (hip[1] - leg.at[1] - up) * k);
    });
    this.drop = low > this.drop ? low : lerp(this.drop, low, 1 - Math.exp(-dt * 14));
    P[1] -= Math.min(this.drop, 0.35);
    this._set('pelvis', qp);
    legs.forEach((leg, i) => this._leg(i, leg, qp, P, rig, m));
    // A tail goes the other way than the hips, and is held up when it matters.
    if (rig.tailFrame) this._set('tail', qmul(qp, turned(-twist * 2.6 - this.hips * 0.5 + (0.10 + 0.10 * idle) * Math.sin(t * 1.15 + 1), lean * 0.55 + stoop * 0.2 - (0.10 + 0.16 * run) * go + 0.05 * Math.sin(t * 0.9), 0)));

    // The trunk against the hips, and the head where he looks.
    const breath = Math.sin(t * 1.7) * 0.010 * (1 - 0.6 * W.aim);
    const turnBack = -this.hips * 0.86 - twist * 1.75, aimYaw = -(m.blade || 0) * 0.45 * W.aim - (m.brace || 0) * (1 - stun);
    const bend = -lean * 0.45 - stoop - into - stun * 0.38, bow = breath + jerk * 0.20 + this.kick * 0.030;
    const qb = qmul(qp, turned(turnBack * 0.42 + aimYaw * 0.4, bend * 0.38 + bow * 0.4, -list * 0.7 - over * 0.25));
    const qc = qmul(qb, turned(turnBack * 0.58 + aimYaw * 0.6 + this.jerkTo * jerk * 0.35, bend * 0.62 + bow * 0.6, -list * 0.5 - over * 0.25));
    this._set('belly', qb); this._set('chest', qc);
    this._look(s, rig, o, dt, scale, W, qc, m, stun);
    this._joints(rig);

    // Hands.
    if (mode === 'held' || mode === 'thrown') this._sling(qc);
    if (mode === 'held') this._choked(rig, qc, t);
    else if (mode === 'thrown') this._flail(s, rig, qc, t);
    else if (armed) this._armed(s, rig, o, dt, qc, run, go, stun);
    else this._bare(s, rig, o, dt, qc, run, go, stun, charge);
    if (mode === 'held') this._dangle(s, rig, t);
  }

  /** What just happened to him or was done by him, read off what the game counts. */
  _events(s, dt) {
    const w = this.was;
    if ((s.burstLeft || 0) < w.burst || (w.burst === 0 && (s.burstLeft || 0) > 0)) this.kick = 1;
    if (s.machine && (s.beamCharge || 0) < w.beam - 0.05) this.kick = 1;
    if ((s.reloadLeft || 0) > w.reload + 0.2) { this.loads++; this.load = this.loads % 3 === 0 ? s.reloadLeft : 0; this.loadFor = s.reloadLeft; }
    if ((s.meleeLeft || 0) > w.melee + 0.2) { this.strike = 0; this.hand = 1 - (this.hand || 0); }
    if ((s.fireLeft || 0) > w.fire + 0.2) this.cast = 0;
    w.burst = s.burstLeft || 0; w.reload = s.reloadLeft || 0; w.melee = s.meleeLeft || 0; w.fire = s.fireLeft || 0; w.beam = s.beamCharge || 0;
    this.load = Math.max(0, this.load - dt);
    this.strike += dt; this.cast += dt;
    this.kick *= Math.exp(-dt * 13);
    if (s.hitFlash > 0.8 && this.jerk < 0.5) { this.jerk = 1; this.jerkTo = Math.random() * 2 - 1; }
    this.jerk *= Math.exp(-dt * 7);
  }

  _set(name, q) { const o = this.q[B[name]]; o[0] = q[0]; o[1] = q[1]; o[2] = q[2]; o[3] = q[3]; }

  _leg(i, leg, qp, P, rig, m) {
    const side = i ? 'R' : 'L', R = rig[side], hip = add(P, qrot(qp, sub(R.hip, rig.pelvis)));
    // The knee goes the way the foot points, and a little out.
    const a = lerp(leg.yaw, this.hips, 0.4) - R.s * (m.knees ?? 0.10), pole = v3(-Math.sin(a), 0.12, -Math.cos(a));
    const r = reach(hip, leg.at, rig.thigh, rig.shin, pole);
    this._set('thigh' + side, qmul(frame(sub(r.joint, hip), pole), qback(R.legFrame[0])));
    this._set('shin' + side, qmul(frame(sub(r.end, r.joint), pole), qback(R.legFrame[1])));
    const foot = turned(leg.yaw, leg.pitch, 0);
    this._set('foot' + side, foot);
    // The toes stay on the ground when the heel leaves it.
    this._set('toe' + side, turned(leg.yaw, leg.pitch < 0 ? leg.pitch * (this.feet[i].down ? 0.12 : 0.55) : leg.pitch, 0));
  }

  _look(s, rig, o, dt, scale, W, qc, m, stun) {
    let yaw = 0, pitch = 0;
    const eye = o.eye;
    if (eye && (W.look > 0.3 || s.demon) && s.health > 0) {
      const p = this.in(eye[0], eye[1], eye[2]), up = p[1] - rig.crown[1] + 0.12;
      yaw = clamp(Math.atan2(-p[0], -p[2]), -1.15, 1.15); pitch = clamp(Math.atan2(up, Math.hypot(p[0], p[2])), -0.7, 0.8);
    } else if (!this.moving && s.health > 0) {
      // Somebody who waits looks about him.
      yaw = Math.sin(this.time * 0.43 + (s.seed || 0) * 9) * 0.55 * ease(0.5 + 0.8 * Math.sin(this.time * 0.29));
      pitch = -0.05;
    } else pitch = -0.03;
    if (W.phone > 0.05) { yaw *= 1 - W.phone; pitch = lerp(pitch, -0.42, W.phone); }
    const k = 1 - Math.exp(-dt * 7);
    this.lookYaw += (yaw - this.lookYaw) * k; this.lookPitch += (pitch - this.lookPitch) * k;
    const a = W.aim * (o.gun && !m.beam ? 1 : 0);
    const want = turned(this.lookYaw, this.lookPitch - stun * 0.65 - (m.nod || 0) * D - a * 0.05 + this.jerk * 0.16, -a * 0.16);
    // The neck does a part of it.
    const half = qmix(qc, want, 0.45);
    this._set('neck', half);
    this._set('head', want);
  }

  /** Where every joint is, for the turns there are so far. */
  _joints(rig) {
    const A = this.at, bones = rig.bones;
    const p = A[0]; p[0] = this.pelvis[0]; p[1] = this.pelvis[1]; p[2] = this.pelvis[2];
    for (let i = 1; i < bones.length; i++) {
      const b = bones[i];
      if (b.parent === null) continue;
      const j = b.up, off = qrot(this.q[j], b.off), a = A[i];
      a[0] = A[j][0] + off[0]; a[1] = A[j][1] + off[1]; a[2] = A[j][2] + off[2];
    }
  }

  _shoulder(side, rig, qc, lift = 0, forward = 0) {
    const R = rig[side], i = B['collar' + side];
    this._set('collar' + side, qmul(qc, turned(-R.s * forward, 0, R.s * lift)));
    const c = this.at[B.chest], a = add(c, qrot(qc, rig.bones[i].off));
    return add(a, qrot(this.q[i], rig.bones[B['arm' + side]].off));
  }

  /** An arm that reaches for a place with a hand turned the way it has to be. */
  _arm(side, rig, qc, wrist, qh, pole, lift, forward) {
    const R = rig[side], from = this._shoulder(side, rig, qc, lift, forward), r = reach(from, wrist, rig.upper, rig.fore, pole);
    const out = r.side;
    const up = frame(sub(r.joint, from), out), fore = frame(sub(r.end, r.joint), out);
    this._set('arm' + side, qmul(up, qback(R.armFrame[0])));
    let qf = qmul(fore, qback(R.armFrame[1]));
    // A wrist does not turn, the forearm does: most of it, from the elbow on.
    const way = unit(sub(r.end, r.joint)), have = qrot(qf, R.thumb), want = qrot(qh, R.thumb);
    const x = add(have, way, -dot(have, way)), y = add(want, way, -dot(want, way));
    if (size(x) > 0.05 && size(y) > 0.05) {
      const a = Math.atan2(dot(cross(x, y), way), dot(x, y));
      qf = qmul(qabout(way, clamp(a, -1.7, 1.7) * 0.62), qf);
    }
    this._set('fore' + side, qf);
    this._set('hand' + side, qh);
    return r.end;
  }

  // --- a gun ---------------------------------------------------------------

  _armed(s, rig, o, dt, qc, run, go, stun) {
    const W = this.w, H = this.hold, gun = o.gun, m = o.manner, chest = this.at[B.chest];
    const a = m.beam ? HOLDS.aim : s.state === 2 ? HOLDS.aim : run > 0.6 && s.state !== 1 ? HOLDS.run : s.state === 1 || s.state === 3 ? HOLDS.ready : HOLDS.low;
    const aim = W.aim, k = 1 - Math.exp(-dt * 8);
    const want = aims(a, aim);
    for (const key of ['x', 'y', 'z']) H[key] += (want[key] - H[key]) * k;
    for (const key of ['yaw', 'pitch', 'roll']) H[key] += (want[key] - H[key]) * k;
    // Taking aim it points at you whatever the chest does; otherwise it goes with the chest.
    let pitch = 0;
    if (o.eye && s.health > 0) { const p = this.in(o.eye[0], o.eye[1] - 0.15, o.eye[2]); pitch = clamp(Math.atan2(p[1] - chest[1] - H.y, Math.hypot(p[0], p[2])), -0.6, 0.6); }
    const load = this.load > 0 ? 1 - this.load / this.loadFor : 1, busy = load < 1 ? Math.sin(Math.PI * clamp(load * 1.02, 0, 1)) ** 0.6 : 0;
    const swing = go * (1 - aim) * 0.05 * Math.sin(Math.PI * 2 * this.phase);
    const own = turned(H.yaw + swing + busy * 0.25, H.pitch + busy * 0.32 - stun * 0.75 + this.kick * 0.035 * aim, H.roll - busy * 0.30);
    let qg = qmix(qmul(qc, own), turned(0, pitch + this.kick * 0.035, 0), aim * (1 - busy) * (1 - stun));
    const p = this.gun;
    let at = add(chest, qrot(qmix(qc, turned(0, 0, 0), aim * 0.6), v3(H.x, H.y, H.z)));
    at = add(at, qrot(qg, v3(0, 0, this.kick * 0.030)));
    at[1] -= stun * 0.16;
    if (m.beam) {
      // Theirs is held at the hip and does not sway: the end of it is where
      // the game has it, and it is only turned up and down, about the grip.
      const b = 1 - stun, home = add(sub(m.beam, gun.muzzle), v3(0, (this.base - s.y) / this.scale, 0)), grip = gun.grip;
      let up = 0;
      if (o.eye && s.health > 0) { const p = this.in(o.eye[0], o.eye[1] - 0.15, o.eye[2]); up = clamp(Math.atan2(p[1] - home[1] - gun.muzzle[1], Math.hypot(p[0], p[2])), -0.75, 0.75) * aim; }
      const level = turned(0, up, 0), r = qrot(level, grip);
      qg = qmix(qg, level, b);
      at = mix(at, v3(home[0] + grip[0] - r[0], home[1] + grip[1] - r[1], home[2] + grip[2] - r[2] + this.kick * 0.02), b);
    }
    p[0] = at[0]; p[1] = at[1]; p[2] = at[2];
    this._set('gun', qg);
    // The right hand never leaves it. The left fetches a magazine now and then.
    const grip = this._onGun('R', rig, qg, at, gun.grip), fore = this._onGun('L', rig, qg, at, gun.fore);
    if (busy > 0) {
      const pouch = add(chest, qrot(qc, v3(0.02, -0.07, -0.24))), mag = this._onGun('L', rig, qg, at, [0, -0.11, -0.115]);
      const h = load < 0.22 ? mix(fore.wrist, mag.wrist, ease(load / 0.22)) : load < 0.48 ? mix(mag.wrist, pouch, span(load, 0.26, 0.46)) : load < 0.80 ? mix(pouch, mag.wrist, span(load, 0.52, 0.76)) : mix(mag.wrist, fore.wrist, span(load, 0.82, 1));
      fore.wrist = h;
    }
    const lift = 0.10 * aim;
    this._arm('R', rig, qc, grip.wrist, grip.turn, qrot(qc, v3(0.62, -0.75, 0.35)), lift, 0.10 * aim);
    this._arm('L', rig, qc, fore.wrist, fore.turn, qrot(qc, v3(-0.45, -0.88, 0.10)), lift * 0.6, 0.30);
    const z = qrot(qg, v3(gun.muzzle[0], gun.muzzle[1], gun.muzzle[2]));
    this.muzzle[0] = at[0] + z[0]; this.muzzle[1] = at[1] + z[1]; this.muzzle[2] = at[2] + z[2];
  }

  /** The hand on a place of the gun: where the wrist is then, and how it is turned. */
  _onGun(side, rig, qg, at, place) {
    const g = ON_GUN[side], R = rig[side], z = rig.hand / 0.165;
    const along = qrot(qg, g.along), palm = qrot(qg, g.palm), p = add(at, qrot(qg, place));
    const flat = unit(add(palm, along, -dot(palm, along) / dot(along, along)));
    // Along the fingers and out of the palm says all of it.
    const turn = qmul(frame(along, flat), qback(R.handFrame));
    return { wrist: add(add(p, unit(along), -g.back * z), flat, -g.off * z), turn };
  }

  // --- empty hands ---------------------------------------------------------

  /** An arm by its angles: how far forward, how far out, how much the elbow is bent. */
  _swing(side, rig, qc, forward, outward, bend, inward = 0.1, curl = 0) {
    const R = rig[side], s = R.s;
    const down = v3(s * Math.sin(outward), -Math.cos(outward) * Math.cos(forward), -Math.sin(forward) * Math.cos(outward));
    const f2 = forward + bend, on = v3(-s * Math.sin(inward) * Math.sin(Math.min(bend, 1.6)) + s * Math.sin(outward) * 0.6, -Math.cos(f2), -Math.sin(f2));
    const from = this._shoulder(side, rig, qc, 0, clamp(forward * 0.18, -0.12, 0.25));
    const a = unit(qrot(qc, down)), b = unit(qrot(qc, on));
    let back = add(a, b, -1);
    if (size(back) < 0.05) back = qrot(qc, v3(0, 0, 1));
    this._set('arm' + side, qmul(frame(a, back), qback(R.armFrame[0])));
    const qf = qmul(frame(b, back), qback(R.armFrame[1]));
    this._set('fore' + side, qf);
    this._set('hand' + side, qmul(qf, qabout(R.hinge, curl)));
    void from;
  }

  _bare(s, rig, o, dt, qc, run, go, stun, charge) {
    const m = o.manner, W = this.w, TAU = Math.PI * 2, ph = this.phase, t = this.time;
    const phone = W.phone += (((s.phoneLeft || 0) > 0 && s.health > 0 ? 1 : 0) - W.phone) * (1 - Math.exp(-dt * 6));
    const big = lerp(24, 44, run) * D * go * (m.swing ?? 1), base = (m.arms || 4) * D, bent = lerp(16, 88, run) * D;
    const struck = this.strike < 0.55 ? this.strike / 0.55 : 1, blow = struck < 1 ? Math.sin(Math.PI * struck) : 0;
    const cast = this.cast < 0.6 ? Math.sin(Math.PI * this.cast / 0.6) : 0;
    for (const side of ['L', 'R']) {
      const i = side === 'R' ? 1 : 0;
      // Each arm goes with the other leg.
      const w = Math.cos(TAU * (ph + (i ? 0 : 0.5)) - 0.35) * (this.on < 0 ? -0.6 : 1);
      let forward = base + big * w + (m.reach || 0) * D, bend = (m.elbow || 8) * D + bent * go * (0.72 + 0.28 * w) + (m.claws ? 0.55 : 0), outward = (m.out || 7) * D, inward = lerp(0.12, 0.42, run), curl = 0;
      forward += (1 - go) * 0.03 * Math.sin(t * 0.9 + i * 2);
      if (m.claws) {
        const mine = this.hand === i || m.slam;
        if (mine && blow) { forward = lerp(forward, struck < 0.4 ? 2.4 : 0.7, blow); bend = lerp(bend, struck < 0.4 ? 1.3 : 0.35, blow); outward = lerp(outward, struck < 0.4 ? 0.7 : 0.05, blow); }
        if (cast && (i === 1 || m.slam)) { forward = lerp(forward, 1.75, cast); bend = lerp(bend, 0.25, cast); outward = lerp(outward, 0.15, cast); }
        if (charge > 0.02) { forward = lerp(forward, -0.5, charge); bend = lerp(bend, 1.25, charge); outward = lerp(outward, 0.7, charge); }
      }
      if (phone > 0.01 && i === 1) { forward = lerp(forward, 0.62, phone); bend = lerp(bend, 1.62, phone); inward = lerp(inward, 0.34, phone); outward = lerp(outward, 0.10, phone); }
      forward = lerp(forward, 0.1, stun); bend = lerp(bend, 0.1, stun);
      this._swing(side, rig, qc, forward, outward, bend, inward, curl);
    }
  }

  /** By the throat, off his feet: both hands at the hand that has him. */
  _choked(rig, qc, t) {
    const n = this.at[B.neck];
    for (const side of ['L', 'R']) {
      const R = rig[side], w = add(n, v3(R.s * 0.055 + 0.01 * Math.sin(t * 11), -0.02 + 0.012 * Math.sin(t * 13 + R.s), -0.16));
      const along = unit(v3(-R.s * 0.35, 0.80, 0.30)), qh = qmul(frame(along, unit(v3(-R.s * 0.5, 0, 0.86))), qback(R.handFrame));
      this._arm(side, rig, qc, add(w, along, -0.07), qh, v3(R.s * 0.8, -0.5, -0.1), 0.2, 0.2);
    }
  }

  /** What he had in his hands hangs before him. */
  _sling(qc) {
    const c = add(this.at[B.chest], qrot(qc, v3(0.06, -0.16, -0.22)));
    this.gun[0] = c[0]; this.gun[1] = c[1]; this.gun[2] = c[2];
    this._set('gun', qmul(qc, turned(0.5, -1.2, 0.2)));
  }

  /** And his legs look for the ground. */
  _dangle(s, rig, t) {
    const P = this.pelvis, qp = this.q[B.pelvis];
    for (const side of ['L', 'R']) {
      const R = rig[side], i = side === 'R' ? 1 : 0, w = Math.sin(t * 9.5 + i * 2.6), hip = add(P, qrot(qp, sub(R.hip, rig.pelvis)));
      const foot = add(hip, v3(R.s * 0.04, -0.93 * (rig.thigh + rig.shin) - 0.05 * w, -0.02 - 0.20 * w));
      this._leg(i, { at: foot, pitch: -0.5, yaw: 0 }, qp, P, rig, {});
    }
    this._joints(rig);
  }

  /** In the air with nothing to hold on to, head over heels about his middle. */
  _flail(s, rig, qc, t) {
    for (const side of ['L', 'R']) {
      const i = side === 'R' ? 1 : 0;
      this._swing(side, rig, qc, 1.2 * Math.sin(t * 8 + i * 2), 0.9, 0.7 + 0.5 * Math.sin(t * 9.3 + i), 0.1);
    }
    this._dangle(s, rig, t * 0.8);
    const mid = 0.95, a = s.lean, over = turned(0, a, s.roll || 0);
    for (let i = 0; i < this.q.length; i++) { const r = qmul(over, this.q[i]); for (let k = 0; k < 4; k++) this.q[i][k] = r[k]; }
    for (const P of [this.pelvis, this.gun]) {
      const d = qrot(over, v3(P[0], P[1] - mid, P[2]));
      P[0] = d[0]; P[1] = d[1] + mid; P[2] = d[2];
    }
  }

  // --- and out with it -----------------------------------------------------

  _write(s, rig, o, out, o0, scale) {
    this._joints(rig);
    const g = this.at[B.gun]; g[0] = this.gun[0]; g[1] = this.gun[1]; g[2] = this.gun[2];
    const c = Math.cos(s.yaw), n = Math.sin(s.yaw);
    for (let i = 0; i < rig.bones.length; i++) {
      const [x, y, z, w] = this.q[i], b = rig.bones[i].a, a = this.at[i], k = o0 + i * 12;
      const m0 = 1 - 2 * (y * y + z * z), m1 = 2 * (x * y - z * w), m2 = 2 * (x * z + y * w);
      const m3 = 2 * (x * y + z * w), m4 = 1 - 2 * (x * x + z * z), m5 = 2 * (y * z - x * w);
      const m6 = 2 * (x * z - y * w), m7 = 2 * (y * z + x * w), m8 = 1 - 2 * (x * x + y * y);
      const tx = a[0] - (m0 * b[0] + m1 * b[1] + m2 * b[2]), ty = a[1] - (m3 * b[0] + m4 * b[1] + m5 * b[2]), tz = a[2] - (m6 * b[0] + m7 * b[1] + m8 * b[2]);
      // Round to where he looks, and as large as he is.
      out[k] = (c * m0 + n * m6) * scale; out[k + 1] = (c * m1 + n * m7) * scale; out[k + 2] = (c * m2 + n * m8) * scale; out[k + 3] = (c * tx + n * tz) * scale;
      out[k + 4] = m3 * scale; out[k + 5] = m4 * scale; out[k + 6] = m5 * scale; out[k + 7] = ty * scale;
      out[k + 8] = (-n * m0 + c * m6) * scale; out[k + 9] = (-n * m1 + c * m7) * scale; out[k + 10] = (-n * m2 + c * m8) * scale; out[k + 11] = (-n * tx + c * tz) * scale;
    }
  }

  /** Where the end of what he holds is, in the world. */
  muzzleOf(s, into = [0, 0, 0]) {
    const c = Math.cos(s.yaw), n = Math.sin(s.yaw), k = this.scale, m = this.muzzle;
    into[0] = s.x + (c * m[0] + n * m[2]) * k; into[1] = s.y + m[1] * k; into[2] = s.z + (-n * m[0] + c * m[2]) * k;
    return into;
  }

  /** Where the middle of his head is, in the world: where one aims. */
  headOf(s, into = [0, 0, 0]) {
    const j = this.rig.bones[B.head].a, t = this.rig.top, a = this.at[B.head], d = qrot(this.q[B.head], v3(t[0] - j[0], t[1] - j[1], t[2] - j[2]));
    const c = Math.cos(s.yaw), n = Math.sin(s.yaw), k = this.scale, x = a[0] + d[0], z = a[2] + d[2];
    into[0] = s.x + (c * x + n * z) * k; into[1] = s.y + (a[1] + d[1]) * k; into[2] = s.z + (-n * x + c * z) * k;
    return into;
  }

  /** Where a joint is, in the world. */
  jointOf(s, name, into = [0, 0, 0]) {
    const c = Math.cos(s.yaw), n = Math.sin(s.yaw), k = this.scale, m = this.at[B[name]];
    into[0] = s.x + (c * m[0] + n * m[2]) * k; into[1] = s.y + m[1] * k; into[2] = s.z + (-n * m[0] + c * m[2]) * k;
    return into;
  }
}

const HOLD = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 };
/** Between a hold and taking aim. */
function aims(a, k) {
  const b = HOLDS.aim;
  HOLD.x = lerp(a.p[0], b.p[0], k); HOLD.y = lerp(a.p[1], b.p[1], k); HOLD.z = lerp(a.p[2], b.p[2], k);
  HOLD.yaw = lerp(a.yaw, b.yaw, k) * D; HOLD.pitch = lerp(a.pitch, b.pitch, k) * D; HOLD.roll = lerp(a.roll, b.roll, k) * D;
  return HOLD;
}

// --- nobody at home --------------------------------------------------------

// The points of a body that is let go of. The names are joints of the rig.
const POINTS = ['pelvis', 'neck', 'head', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];
const PT = Object.fromEntries(POINTS.map((n, i) => [n, i]));
// How thick he is there, which is how high above the ground it comes to lie.
const FAT = [0.105, 0.085, 0.100, 0.070, 0.048, 0.036, 0.070, 0.048, 0.036, 0.090, 0.062, 0.058, 0.090, 0.062, 0.058];
// Where a sole is, which does not slip the way cloth does.
const GRIPS = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1];
const STICKS = [
  ['neck', 'head'], ['armL', 'foreL'], ['foreL', 'handL'], ['armR', 'foreR'], ['foreR', 'handR'],
  ['thighL', 'shinL'], ['shinL', 'footL'], ['thighR', 'shinR'], ['shinR', 'footR'],
  // The trunk, which does not fold: every corner of it to every other.
  ['armL', 'armR'], ['thighL', 'thighR'], ['armL', 'neck'], ['armR', 'neck'], ['pelvis', 'thighL'], ['pelvis', 'thighR'], ['pelvis', 'neck'],
  ['armL', 'pelvis'], ['armR', 'pelvis'], ['armL', 'thighL'], ['armR', 'thighR'], ['armL', 'thighR'], ['armR', 'thighL'], ['neck', 'thighL'], ['neck', 'thighR'],
].map(([a, b]) => [PT[a], PT[b]]);
// And what never comes nearer than so much of what it is at full stretch: a
// head to a shoulder, a heel to a seat, a knee to a chest.
const APART = [['head', 'armL', 0.80], ['head', 'armR', 0.80], ['head', 'pelvis', 0.90], ['thighL', 'footL', 0.45], ['thighR', 'footR', 0.45], ['armL', 'handL', 0.30], ['armR', 'handR', 0.30],
  ['neck', 'shinL', 0.55], ['neck', 'shinR', 0.55], ['shinL', 'shinR', 0.70], ['footL', 'footR', 0.55]].map(([a, b, k]) => [PT[a], PT[b], k]);

/**
 * A body that is let go of: points with weight on sticks, the way Jakobsen did
 * it for Hitman. Where a point was and where it is is all there is to it; how
 * fast it goes is the difference.
 */
export class Limp {
  constructor(m, s, rig, scale) {
    m._joints(rig);
    const n = POINTS.length;
    this.p = new Float64Array(n * 3); this.o = new Float64Array(n * 3);
    this.still = 0; this.age = 0; this.x = s.x; this.y = s.y; this.z = s.z; this.yaw = s.yaw;
    this.lengths = STICKS.map(([a, b]) => { const u = rig.bones[B[POINTS[a]]].a, v = rig.bones[B[POINTS[b]]].a; return Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]); });
    this.apart = APART.map(([a, b, k]) => { const u = rig.bones[B[POINTS[a]]].a, v = rig.bones[B[POINTS[b]]].a; return k * Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]); });
    // What he had in his hands, and how it was turned when he let go of it.
    this.gun = [m.gun[0], m.gun[1], m.gun[2]]; this.gunV = [(Math.random() - 0.5) * 1.2, 0.8, -0.8 - Math.random()]; this.gunQ = m.q[B.gun].slice(); this.gunSpin = Math.random() * 6 - 3;
    this.hands = ['L', 'R'].map((side) => m.q[B['hand' + side]].slice());
    this.time = 0;
    // The way the blow went, in his own axes; the higher up, the more of it.
    const c = Math.cos(s.yaw), k = Math.sin(s.yaw), hx = s.vx || 0, hz = s.vz || 0;
    let bx = (c * hx - k * hz) / scale, bz = (k * hx + c * hz) / scale;
    const hard = Math.hypot(bx, bz);
    if (hard < 0.3) { const a = Math.random() * 6.28; bx += 0.7 * Math.sin(a); bz += 0.7 * Math.cos(a); }
    // Who was knocked off his feet loses them first; who was shot folds up.
    const slip = s.state === 4, k0 = Math.min(1, 3.5 / (hard || 1));
    if (slip) { bx *= k0; bz *= k0; }
    for (let i = 0; i < n; i++) {
      const a = m.at[B[POINTS[i]]], high = clamp(a[1] / 1.5, 0, 1);
      const w = slip ? 0.42 - 0.72 * high : 0.15 + 1.15 * high * high, up = slip ? 0.9 * (1 - high) + 0.7 : 0;
      const v = [bx * w * 0.9 + (Math.random() - 0.5) * 0.7, up + (Math.random() - 0.5) * 0.4, bz * w * 0.9 + (slip ? -1.3 * (1 - high * 1.7) : 0) + (Math.random() - 0.5) * 0.7];
      for (let q = 0; q < 3; q++) { this.p[i * 3 + q] = a[q]; this.o[i * 3 + q] = a[q] - v[q] * (1 / 60); }
    }
    this.tips = Array.from({ length: 4 }, () => Math.random());
    // Nobody is limp at once: the legs hold for a moment yet, some longer.
    this.tone = slip ? 0.15 : 0.30 + 0.45 * Math.random();
    this.legs = [['thighL', 'footL'], ['thighR', 'footR']].map(([a, b]) => [PT[a], PT[b], Math.hypot(...[0, 1, 2].map((q) => this.p[PT[a] * 3 + q] - this.p[PT[b] * 3 + q]))]);
  }

  step(m, s, rig, dt, ground, scale) {
    this.age += dt;
    const c = Math.cos(s.yaw), n = Math.sin(s.yaw), P = this.p, O = this.o, N = POINTS.length;
    // He goes where the game sends him; what it turns him by, he is turned by.
    const spun = veer(this.yaw, s.yaw);
    this.yaw = s.yaw;
    const off = ground(s.x, s.z), base = (off - s.y) / scale, flies = s.y + m.over - off > 0.12 * scale;
    this.y = s.y;
    if (this.still < 0.5) {
      this.time += dt;
      const h = 1 / 60;
      let steps = 0;
      while (this.time > h * 0.5 && steps < 8) {
        this.time -= h; steps++;
        const g = flies ? 0 : -9.81 * h * h / scale ** 0.5 * lerp(0.62, 1, span(this.age, 0, this.tone));
        // After a while nothing swings about any more, whatever pulls at it.
        const keep = lerp(0.992, 0.86, flies ? 0 : span(this.age, 1.5, 3.2));
        let fast = 0;
        for (let i = 0; i < N; i++) {
          const k = i * 3;
          for (let q = 0; q < 3; q++) {
            const v = clamp((P[k + q] - O[k + q]) * keep, -0.25, 0.25);
            O[k + q] = P[k + q];
            P[k + q] += v + (q === 1 ? g : 0);
            fast = Math.max(fast, Math.abs(v));
          }
        }
        this._tip(base, h);
        for (let r = 0; r < 7; r++) this._hold(rig, base, c, n, ground, s, scale);
        this.still = fast < 0.0016 && this.age > 0.8 ? this.still + h : 0;
      }
      this._middle(dt);
      void spun;
    }
    this._pose(m, rig, base, dt, s, scale);
  }

  /** The middle of him stays over the place the game has him at. */
  _middle(dt) {
    const P = this.p, O = this.o, k = 1 - Math.exp(-dt * 2.2);
    const mx = (P[0] + P[3]) * 0.5, mz = (P[2] + P[5]) * 0.5, far = Math.hypot(mx, mz);
    if (far < 0.35) return;
    const x = -mx * k * (1 - 0.35 / far), z = -mz * k * (1 - 0.35 / far);
    for (let i = 0; i < POINTS.length; i++) { P[i * 3] += x; O[i * 3] += x; P[i * 3 + 2] += z; O[i * 3 + 2] += z; }
  }

  _hold(rig, base, c, n, ground, s, scale) {
    const P = this.p, O = this.o;
    for (let i = 0; i < STICKS.length; i++) this._stick(STICKS[i][0], STICKS[i][1], this.lengths[i], false);
    for (let i = 0; i < APART.length; i++) this._stick(APART[i][0], APART[i][1], this.apart[i], true);
    const hold = 1 - span(this.age, this.tone * 0.25, this.tone);
    if (hold > 0) for (const [a, b, l] of this.legs) this._stick(a, b, l * lerp(0.45, 0.96, hold), true);
    // A knee bends one way only, and so does an elbow.
    this._bends(PT.thighL, PT.shinL, PT.footL, 1); this._bends(PT.thighR, PT.shinR, PT.footR, 1);
    for (let i = 0; i < POINTS.length; i++) {
      const k = i * 3, floor = base + FAT[i];
      if (P[k + 1] < floor) {
        // Cloth on stone: it slides a little and stops.
        P[k + 1] = floor;
        const rub = GRIPS[i] ? 0.30 : 0.10;
        P[k] -= (P[k] - O[k]) * rub; P[k + 2] -= (P[k + 2] - O[k + 2]) * rub;
        if (O[k + 1] > P[k + 1]) O[k + 1] = P[k + 1] + (O[k + 1] - P[k + 1]) * 0.15;
      }
    }
  }

  /** Nobody lies there with his knees or his elbows up: they fall over to the outside. */
  _tip(base, h) {
    // Whoever has not gone over after four seconds stays as he is.
    if (this.age > 4) return;
    const P = this.p, wide = this._across || (this._across = [0, 0, 0]);
    for (let q = 0; q < 3; q++) wide[q] = P[PT.thighR * 3 + q] - P[PT.thighL * 3 + q] + P[PT.armR * 3 + q] - P[PT.armL * 3 + q];
    const l = Math.hypot(wide[0], wide[2]) || 1;
    for (const [i, s] of [[PT.shinL, -1], [PT.shinR, 1], [PT.foreL, -1], [PT.foreR, 1]]) {
      const up = P[i * 3 + 1] - base;
      if (up < 0.10 || P[PT.pelvis * 3 + 1] - base > 0.35) continue;
      const k = s * (2.2 + 3 * this.tips[i & 3]) * (1 + 3 * span(this.age, 0.9, 1.8)) * h * h;
      P[i * 3] += wide[0] / l * k; P[i * 3 + 2] += wide[2] / l * k;
    }
    // Nor does he sit there leaning on his arms, or kneel with his seat in the
    // air: the one goes over the way he leans, the other to a side.
    const late = span(this.age, 0.7, 1.5) * h * h;
    if (late <= 0) return;
    const hip = PT.pelvis * 3, top = PT.neck * 3, x = P[top] - P[hip], z = P[top + 2] - P[hip + 2], r = Math.hypot(x, z) || 1;
    if (P[top + 1] - base > 0.22) for (const i of [PT.neck, PT.armL, PT.armR]) { P[i * 3] += x / r * 9 * late; P[i * 3 + 2] += z / r * 9 * late; }
    if (P[hip + 1] - base > 0.19) { const k = (this.tips[0] < 0.5 ? -9 : 9) * late / l; for (const i of [PT.pelvis, PT.thighL, PT.thighR]) { P[i * 3] += wide[0] * k; P[i * 3 + 2] += wide[2] * k; } }
  }

  _stick(a, b, l, least) {
    const P = this.p, i = a * 3, j = b * 3, x = P[j] - P[i], y = P[j + 1] - P[i + 1], z = P[j + 2] - P[i + 2];
    const d = Math.sqrt(x * x + y * y + z * z) || 1e-6;
    if (least && d >= l) return;
    const k = (d - l) / d * 0.5;
    P[i] += x * k; P[i + 1] += y * k; P[i + 2] += z * k;
    P[j] -= x * k; P[j + 1] -= y * k; P[j + 2] -= z * k;
  }

  /** Which way his front is: across the shoulders and the hips, and up his back. */
  _front(out) {
    const P = this.p, at = (i) => v3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    const right = unit(add(sub(at(PT.armR), at(PT.armL)), sub(at(PT.thighR), at(PT.thighL))));
    const up = unit(sub(at(PT.neck), at(PT.pelvis)));
    const f = unit(cross(up, right));
    out[0] = f[0]; out[1] = f[1]; out[2] = f[2];
    return out;
  }

  _bends(a, b, c, sign) {
    const P = this.p, f = this._front(this.f || (this.f = [0, 0, 0]));
    const mx = (P[a * 3] + P[c * 3]) / 2, my = (P[a * 3 + 1] + P[c * 3 + 1]) / 2, mz = (P[a * 3 + 2] + P[c * 3 + 2]) / 2;
    const x = P[b * 3] - mx, y = P[b * 3 + 1] - my, z = P[b * 3 + 2] - mz, d = (x * f[0] + y * f[1] + z * f[2]) * sign;
    if (d >= 0.004) return;
    const k = (0.004 - d) * 0.5 * sign;
    P[b * 3] += f[0] * k; P[b * 3 + 1] += f[1] * k; P[b * 3 + 2] += f[2] * k;
    for (const q of [a, c]) { P[q * 3] -= f[0] * k * 0.5; P[q * 3 + 1] -= f[1] * k * 0.5; P[q * 3 + 2] -= f[2] * k * 0.5; }
  }

  /** The points back into bones that turn. */
  _pose(m, rig, base, dt, s, scale) {
    const P = this.p, at = (i) => v3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    const pel = at(PT.pelvis), neck = at(PT.neck), f = this._front([0, 0, 0]);
    const across = sub(at(PT.thighR), at(PT.thighL)), wide = sub(at(PT.armR), at(PT.armL)), up = sub(neck, pel);
    const back = v3(-f[0], -f[1], -f[2]);
    const qp = frame(up, unit(cross(across, up))), qc = frame(up, unit(cross(wide, up)));
    void back;
    m._set('pelvis', qp); m._set('belly', qmix(qp, qc, 0.45)); m._set('chest', qc);
    m.pelvis[0] = pel[0]; m.pelvis[1] = pel[1]; m.pelvis[2] = pel[2];
    const h = frame(sub(at(PT.head), neck), unit(cross(wide, up)));
    m._set('neck', qmix(qc, h, 0.6)); m._set('head', h);
    m._joints(rig);
    for (const side of ['L', 'R']) {
      const R = rig[side], a = at(PT['arm' + side]), b = at(PT['fore' + side]), w = at(PT['hand' + side]);
      m._set('collar' + side, qc);
      let out = sub(b, mix(a, w, 0.5));
      if (size(out) < 0.02) out = v3(-f[0] + R.s * 0.3, -f[1], -f[2]);
      m._set('arm' + side, qmul(frame(sub(b, a), out), qback(R.armFrame[0])));
      const qf = qmul(frame(sub(w, b), out), qback(R.armFrame[1]));
      m._set('fore' + side, qf); m._set('hand' + side, qmul(qf, qabout(R.hinge, 0.25)));
      const j = at(PT['thigh' + side]), k = at(PT['shin' + side]), l = at(PT['foot' + side]);
      let knee = sub(k, mix(j, l, 0.5));
      if (size(knee) < 0.02) knee = f;
      m._set('thigh' + side, qmul(frame(sub(k, j), knee), qback(R.legFrame[0])));
      const qs = qmul(frame(sub(l, k), knee), qback(R.legFrame[1]));
      m._set('shin' + side, qs);
      // The foot hangs from the shin, and what would be under the ground is on it.
      const bind = sub(R.toe, R.ankle), hang = qmul(qs, turned(0, -0.55, 0));
      let foot = qrot(hang, bind);
      const under = base + 0.028 - (l[1] + foot[1]);
      if (under > 0) foot = v3(foot[0], foot[1] + under, foot[2]);
      const qf2 = qmul(frame(foot, sub(k, l)), qback(R.footFrame));
      m._set('foot' + side, qf2); m._set('toe' + side, qf2);
    }
    if (rig.tailFrame) {
      // It lies down wherever it gets to the ground.
      const v = sub(rig.tailEnd, rig.tail), l = size(v), d = qrot(qp, v), from = m.at[B.tail], low = base + 0.035 - from[1];
      let y = Math.max(d[1], low);
      y = clamp(y, -l * 0.98, l * 0.98);
      const flat = Math.hypot(d[0], d[2]) || 1e-3, w = Math.sqrt(l * l - y * y) / flat;
      m._set('tail', qmul(frame(v3(d[0] * w, y, d[2] * w), v3(0, 1, 0)), qback(rig.tailFrame)));
    }
    // What he held falls beside him.
    const G = this.gun, V = this.gunV, floor = base + 0.030;
    if (G[1] > floor || V[1] > 0) {
      V[1] -= 9.81 * dt; G[0] += V[0] * dt; G[1] += V[1] * dt; G[2] += V[2] * dt;
      const flat = clamp(1 - (G[1] - floor) * 1.4, 0, 1), lie = turned(this.gunSpin, 0, Math.PI / 2);
      const q = qmix(this.gunQ, lie, ease(flat));
      m._set('gun', q);
      if (G[1] <= floor) { G[1] = floor; V[0] = V[2] = 0; V[1] = 0; m._set('gun', lie); }
    }
    m.gun[0] = G[0]; m.gun[1] = G[1]; m.gun[2] = G[2];
  }
}

/** What of a rig the motion needs and can be worked out once. */
export function ready(rig) {
  if (rig.legs) return rig;
  rig.thigh = size(sub(rig.R.knee, rig.R.hip)); rig.shin = size(sub(rig.R.ankle, rig.R.knee));
  // How long the legs are for a man's.
  rig.legs = (rig.thigh + rig.shin) / 0.834;
  rig.top = headOf(rig);
  for (const b of rig.bones) {
    if (b.parent === null) continue;
    b.up = rig.index[b.parent];
    const p = rig.bones[b.up].a;
    b.off = [b.a[0] - p[0], b.a[1] - p[1], b.a[2] - p[2]];
  }
  const keep = (q) => [q[0], q[1], q[2], q[3]], fwd = [0, 0, -1], back = [0, 0, 1];
  if (rig.tail) rig.tailFrame = keep(frame(sub(rig.tailEnd, rig.tail), [0, 1, 0]));
  for (const R of [rig.L, rig.R]) {
    R.legFrame = [keep(frame(sub(R.knee, R.hip), fwd)), keep(frame(sub(R.ankle, R.knee), fwd))];
    R.armFrame = [keep(frame(sub(R.elbow, R.shoulder), back)), keep(frame(sub(R.wrist, R.elbow), back))];
    R.handFrame = keep(frame(R.along, R.palm));
    R.footFrame = keep(frame(sub(R.toe, R.ankle), sub(R.knee, R.ankle)));
    // What a wrist bends about.
    const h = unit(cross(R.along, R.palm)); R.hinge = [h[0], h[1], h[2]];
  }
  return rig;
}
