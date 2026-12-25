// How a weapon is worked: what of it moves, and when, while it is loaded,
// fired, drawn and swung.
//
// The models (src/render/held.js) are made with every part where it rests and
// say where their hinges are. Here is the rest of it: sums over what the
// weapon is doing at the moment, which know nothing of the page or the card,
// so that a check can ask for any moment of any of them.
//
// Places are in the weapon's own terms, metres with the muzzle down -z. What
// is added to the pose is in the eye's.

import { MOVE } from './held.js';

const { MAG, SLIDE, LEFT, SPIN, ROUND, STRING, OTHER, ARM, ARM2 } = MOVE;
const RAD = Math.PI / 180;
const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1], NOWHERE = [0, 0, 0];

const clamp = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const less = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Nothing of it until a, all of it from b on, and no jolt at either end. */
export const ease = (t, a, b) => { const x = clamp((t - a) / (b - a)); return x * x * (3 - 2 * x); };
/** There between a and b, and back between c and d. */
export const trip = (t, a, b, c, d) => ease(t, a, b) - ease(t, c, d);

/** How many of them there are, with the one for what stays where it is. */
const MANY = 10;

/** Where the parts that move on their own are, as the shader wants to have it. */
export class Parts {
  constructor() {
    this.m = new Float32Array(16 * MANY);
    this.still();
  }

  /** Every one of them where it was made. */
  still() {
    this.m.fill(0);
    for (let k = 0; k < 16 * MANY; k += k % 16 === 15 ? 1 : 5) this.m[k] = 1;
    return this;
  }

  /** On top of whatever it has been through: nine numbers, by rows, and then so far away. */
  _then(id, a, x, y, z) {
    const m = this.m, o = id * 16;
    for (let c = 0; c < 4; c++) {
      const k = o + c * 4, p = m[k], q = m[k + 1], r = m[k + 2], w = m[k + 3];
      m[k] = a[0] * p + a[1] * q + a[2] * r + x * w;
      m[k + 1] = a[3] * p + a[4] * q + a[5] * r + y * w;
      m[k + 2] = a[6] * p + a[7] * q + a[8] * r + z * w;
    }
    return this;
  }

  shift(id, x, y, z) {
    const o = id * 16 + 12;
    this.m[o] += x; this.m[o + 1] += y; this.m[o + 2] += z;
    return this;
  }

  /** Round a place, about an axis one long, by so many radians. */
  turn(id, [px, py, pz], [x, y, z], angle) {
    const c = Math.cos(angle), s = Math.sin(angle), k = 1 - c;
    const a = [c + x * x * k, x * y * k - z * s, x * z * k + y * s,
      y * x * k + z * s, c + y * y * k, y * z * k - x * s,
      z * x * k - y * s, z * y * k + x * s, c + z * z * k];
    return this._then(id, a, px - (a[0] * px + a[1] * py + a[2] * pz), py - (a[3] * px + a[4] * py + a[5] * pz), pz - (a[6] * px + a[7] * py + a[8] * pz));
  }

  /** Something that hangs between two places which each go their own way: a string, a limb of a bow. */
  stretch(id, from, goes, to, went) {
    const way = less(to, from), l2 = dot(way, way), d = less(went, goes);
    const g = [way[0] / l2, way[1] / l2, way[2] / l2], at = dot(from, g);
    return this._then(id, [1 + d[0] * g[0], d[0] * g[1], d[0] * g[2], d[1] * g[0], 1 + d[1] * g[1], d[1] * g[2], d[2] * g[0], d[2] * g[1], 1 + d[2] * g[2]],
      goes[0] - d[0] * at, goes[1] - d[1] * at, goes[2] - d[2] * at);
  }

  /** Not there: every corner of it in one place. */
  hide(id) {
    this.m.fill(0, id * 16, id * 16 + 15);
    this.m[id * 16 + 15] = 1;
    return this;
  }

  hidden(id) { const m = this.m, o = id * 16; return m[o] === 0 && m[o + 5] === 0 && m[o + 10] === 0; }

  /** Something long that now lies from here to there, and is as thick as it was. */
  lay(id, from, to, here, there) {
    const u = less(to, from), v = less(there, here), l0 = Math.hypot(...u) || 1, l1 = Math.hypot(...v) || 1, a = unit(u), b = unit(v);
    const k = Math.max(0.7, Math.min(2.2, l1 / l0)) - 1, c = dot(a, b), w = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    // The shortest way round from one direction to the other, after it has been drawn out along the first.
    const q = 1 / (1 + Math.max(c, -0.98)), R = [c + w[0] * w[0] * q, w[0] * w[1] * q - w[2], w[0] * w[2] * q + w[1],
      w[1] * w[0] * q + w[2], c + w[1] * w[1] * q, w[1] * w[2] * q - w[0], w[2] * w[0] * q - w[1], w[2] * w[1] * q + w[0], c + w[2] * w[2] * q];
    const A = [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => R[i * 3 + j] + k * b[i] * a[j]));
    this.m.fill(0, id * 16, id * 16 + 16);
    for (let j = 0; j < 4; j++) this.m[id * 16 + j * 5] = 1;
    return this._then(id, A, ...[0, 1, 2].map((i) => here[i] - (A[i * 3] * from[0] + A[i * 3 + 1] * from[1] + A[i * 3 + 2] * from[2])));
  }

  /** Where a place on one of them has got to. */
  where(id, [x, y, z]) {
    const m = this.m, o = id * 16;
    return [0, 1, 2].map((k) => m[o + k] * x + m[o + 4 + k] * y + m[o + 8 + k] * z + m[o + 12 + k]);
  }
}

// --- the ways of working one ---------------------------------------------------

/**
 * Each gets h (what is remembered from picture to picture), P (the parts), n
 * (the places the model names), s (what the weapon is doing), w (what is
 * peculiar to this one) and o, which is added to the pose.
 */
const WAY = {
  /**
   * A magazine: the left hand goes to it, takes it out the way it went in and
   * down out of the picture, and comes up with another. What was locked open
   * when the last round went is let go at the end.
   */
  mag(h, P, n, s, w, o) {
    const shut = s.load === null ? 0 : ease(s.load, 0.80, 0.84);
    if (w.bolt) P.shift(SLIDE, 0, 0, w.bolt * Math.max(cycled(s.shot), w.lock && s.empty ? 1 - shut : 0));
    if (s.load === null || !n.mag) return;
    const t = s.load, d = unit(less(n.mag, n.well)), to = ease(t, 0.01, 0.13) - ease(t, 0.72, 0.90);
    const free = trip(t, 0.14, 0.22, 0.58, 0.68) * (w.free || 0.10), gone = trip(t, 0.19, 0.33, 0.43, 0.60);
    const away = w.away || [-0.090, -0.330, 0.100];
    const m = [0, 1, 2].map((k) => d[k] * free + away[k] * gone);
    P.shift(MAG, m[0], m[1], m[2]);
    P.turn(MAG, P.where(MAG, n.mag), Z, -0.5 * gone);
    fetch(P, n, n.mag, to, m);
    tilt(o, trip(t, 0, 0.15, 0.74, 0.98), w);
    const knock = trip(t, 0.65, 0.68, 0.69, 0.78);
    o.y += 0.009 * knock; o.pitch += 0.020 * knock;
    if (w.lock && s.empty) { const k = trip(t, 0.80, 0.82, 0.83, 0.92); o.z += 0.006 * k; o.pitch -= 0.016 * k; }
  },

  /** One after the other, by hand, through a gate: and pumped, if that is what it wants. */
  feed(h, P, n, s, w, o) {
    let pump = 0;
    if (w.pump) pump = s.load === null ? trip(s.shot / s.every, 0.20, 0.36, 0.42, 0.62) : s.empty ? trip(s.load, 0.88, 0.92, 0.935, 0.98) : 0;
    let turned = w.each ? ease(s.shot, 0.05, 0.26) : 0;
    if (s.load === null || !n.port) {
      P.hide(ROUND);
    } else {
      const from = 0.12, till = 0.80, many = Math.max(1, Math.min(w.most || 5, s.magazine - s.ammo)), each = (till - from) / many;
      const t = s.load, i = Math.max(0, Math.min(many - 1, Math.floor((t - from) / each))), u = clamp((t - from - i * each) / each);
      const away = w.away || [-0.120, -0.300, 0.080], push = w.push || [0, 0, -0.060];
      // Up with one, in with it, and down again for the next.
      const out = 1 - trip(u, 0.02, 0.42, 0.66, 0.98), inside = trip(u, 0.42, 0.64, 0.66, 0.90);
      const m = [0, 1, 2].map((k) => away[k] * out + push[k] * inside);
      const there = ease(t, 0.01, from) - ease(t, till, till + 0.08);
      if (t > from && t < till && u < 0.65) { P.shift(ROUND, m[0], m[1], m[2]); P.turn(ROUND, P.where(ROUND, n.port), X, 0.7 * out); } else P.hide(ROUND);
      fetch(P, n, n.port, there, m.map((q) => q * there));
      tilt(o, trip(t, 0, 0.12, till, 0.92), w);
      const knock = trip(u, 0.52, 0.62, 0.66, 0.80) * there;
      o.y += 0.006 * knock; o.roll -= 0.020 * knock;
      turned = i + ease(u, 0.70, 0.95);
    }
    if (w.each && n.axle) P.turn(SPIN, n.axle, Z, -turned * w.each);
    if (pump > 0) {
      for (const id of [SLIDE, LEFT]) P.shift(id, 0, 0, w.pump * pump);
      o.pitch += 0.030 * pump; o.z += 0.012 * pump; o.roll -= 0.045 * pump; o.y -= 0.004 * pump;
    }
  },

  /** It breaks in the middle, what is spent flies out behind, and two more go in. */
  hinge(h, P, n, s, w, o) {
    const cock = n.hammer ? trip(s.shot, 0, 0.015, 0.10, 0.24) : 0;
    if (n.hammer) P.turn(OTHER, n.hammer, X, -0.55 * cock);
    if (s.load === null) { if (s.empty) P.hide(ROUND); if (w.helper) P.hide(LEFT); return; }
    const t = s.load, open = trip(t, 0.03, 0.16, 0.72, 0.82) * w.open * RAD;
    const out = ease(t, 0.16, 0.30), into = 1 - ease(t, 0.46, 0.66);
    const turn = (id, k = 1) => P.turn(id, n.hinge, X, -open * k);
    // The way of two more and of the hand that has them, between its thumb and its first finger: up on the left, and in from behind.
    const down = trip(t, 0.20, 0.34, 0.42, 0.57), held = 1 - ease(t, 0.55, 0.66);
    const m = [-0.110 * down * (2 - down), -0.300 * down * down, 0.050 * down];
    if (t < 0.40) {
      P.shift(ROUND, 0, 0.030 * out, 0.34 * out); P.turn(ROUND, P.where(ROUND, n.chamber), X, 5 * out);
      turn(ROUND);
      P.shift(ROUND, 0, 0.22 * out - 0.9 * out * out, 0);
      if (out >= 1) P.hide(ROUND);
    } else if (t < 0.44) P.hide(ROUND);
    else if (!w.helper) { turn(ROUND); P.shift(ROUND, m[0] - 0.030 * held, m[1] + 0.020 * held, m[2] + 0.060 * held); }
    else for (const id of [ROUND, LEFT]) {
      // Whoever brings it brings it all the way in, and lets go.
      const off = id === LEFT ? ease(t, 0.66, 0.84) : 0;
      P.shift(id, -0.05 * into, 0.10 * into * into - 0.02 * into, 0.16 * into + 0.05 * off); turn(id);
      P.shift(id, -0.10 * into * into - 0.14 * off, -0.26 * into * into - 0.32 * off, 0.04 * off);
    }
    turn(SLIDE);
    if (w.helper) {
      if (t < 0.44 || t > 0.84) P.hide(LEFT);
    } else if (n.left) {
      // The hand lets go of the barrels, goes for two more, and shuts it.
      const to = trip(t, 0.18, 0.34, 0.66, 0.75), C = P.where(SLIDE, n.chamber);
      const L = less(n.left, n.hinge), c = Math.cos(open), i = Math.sin(open), stay = 1 - to;
      fetch(P, n, [C[0] - 0.020, C[1] - 0.034, C[2] + 0.050], to, m.map((q) => q * to));
      // It goes where the barrels go; the arm behind it need not swing as far.
      P.shift(LEFT, 0, (L[1] * c + L[2] * i - L[1]) * stay, (L[2] * c - L[1] * i - L[2]) * stay); P.turn(LEFT, P.where(LEFT, n.left), X, -open * 0.35 * stay);
    }
    tilt(o, trip(t, 0, 0.14, 0.74, 0.97), w);
    const snap = trip(t, 0.79, 0.82, 0.83, 0.94);
    o.pitch += 0.050 * snap; o.y += 0.008 * snap;
  },

  /** Six in a cylinder that swings out to the left. */
  cylinder(h, P, n, s, w, o) {
    // Sixty degrees a shot. Six chambers look the same after that, so nobody has to keep count.
    P.turn(SPIN, n.axle, Z, -60 * RAD * ease(s.shot, 0.02, 0.15));
    P.turn(OTHER, n.hammer, X, 0.62 * trip(s.shot, 0.16, 0.30, 0.31, 0.34));
    if (s.load === null) return;
    const t = s.load, open = trip(t, 0.04, 0.16, 0.74, 0.84), crane = [-0.004, -0.0120, n.axle[2]];
    P.turn(SPIN, n.axle, Z, 9 * ease(t, 0.22, 0.60));
    P.turn(SPIN, crane, Z, 1.45 * open);
    const to = trip(t, 0.04, 0.14, 0.72, 0.90), down = trip(t, 0.24, 0.38, 0.44, 0.60), G = [n.axle[0] - 0.044, n.axle[1] - 0.040, n.axle[2] + 0.030];
    fetch(P, n, G, to, [-0.080 * down, -0.300 * down, 0.060 * down]);
    // The muzzle up, to let what is spent fall out, and down again to load it.
    const up = trip(t, 0.12, 0.22, 0.30, 0.44);
    tilt(o, trip(t, 0, 0.14, 0.74, 0.96), w);
    o.pitch += 0.42 * up; o.pivot = 0.33;
    const flick = trip(t, 0.80, 0.84, 0.85, 0.95);
    o.roll -= 0.10 * flick; o.yaw -= 0.030 * flick;
  },

  /** What is shot sits in front, and there is one of it. */
  rocket(h, P, n, s, w, o) {
    if (s.load === null) { if (s.empty) P.hide(ROUND); return; }
    const t = s.load, k = trip(t, 0, 0.18, 0.78, 0.98);
    // The hand brings it from below, in front of the tube, and pushes it home.
    const to = trip(t, 0.06, 0.24, 0.72, 0.90), low = 1 - ease(t, 0.34, 0.54), ahead = 1 - ease(t, 0.54, 0.70);
    const m = [-0.120 * low, -0.360 * low, -0.230 * ahead + 0.120 * low];
    if (t < 0.30) P.hide(ROUND); else { P.turn(ROUND, n.round, X, 0.5 * low); P.shift(ROUND, m[0], m[1], m[2]); }
    if (n.left) {
      const G = [n.round[0], n.round[1] - 0.020, n.round[2] + 0.05], c = to;
      if (n.lay) P.turn(LEFT, n.left, Y, -0.35 * c);
      P.shift(LEFT, (G[0] - n.left[0] + m[0]) * c, (G[1] - n.left[1] + m[1]) * c, (G[2] - n.left[2] + m[2]) * c);
    }
    // The tube is pulled in over the shoulder, or nobody could reach its end.
    tilt(o, k, w);
    const knock = trip(t, 0.66, 0.70, 0.71, 0.80);
    o.z += 0.020 * knock; o.pitch += 0.020 * knock;
  },

  /** Down out of the picture, and what is done to it is done there. */
  dip(h, P, n, s, w, o) {
    if (w.bolt) P.shift(SLIDE, 0, 0, w.bolt * Math.max(cycled(s.shot), w.lock && s.empty && !(s.load > 0.5) ? 1 : 0));
    if (s.spin !== undefined && n.axle) P.turn(SPIN, n.axle, Z, h.turned);
    if (s.load === null) return;
    const t = s.load, k = trip(t, 0, 0.16, 0.76, 0.98), rap = Math.sin(clamp((t - 0.30) / 0.36) * Math.PI * 6) * trip(t, 0.28, 0.34, 0.60, 0.68);
    tilt(o, k, w);
    o.y += 0.007 * rap; o.roll += 0.030 * rap;
    const away = trip(t, 0.08, 0.24, 0.62, 0.80);
    if (n.left) P.shift(LEFT, -0.080 * away, -0.320 * away + 0.020 * rap, 0.080 * away);
  },

  /** One in each hand, so nobody has one free: what is spent drops out, and what is full waits at the belt. */
  pair(h, P, n, s, w, o) {
    const t = s.load, shut = t === null ? 0 : ease(t, 0.80, 0.84);
    P.shift(SLIDE, 0, 0, w.bolt * Math.max(cycled(s.shot), s.empty ? 1 - shut : 0));
    if (t === null) return;
    // Down out of the picture and up again in one go, with the muzzles up while anything falls out or goes in.
    const up = trip(t, 0, 0.11, 0.26, 0.42), down = trip(t, 0.26, 0.44, 0.52, 0.70), back = trip(t, 0.56, 0.72, 0.78, 0.98), d = unit(less(n.mag, n.well));
    const fell = clamp((t - 0.09) / 0.25), way = 0.10 * fell + 0.75 * fell * fell;
    if (t < 0.34) P.shift(MAG, d[0] * way, d[1] * way, d[2] * way); else if (t < 0.48) P.hide(MAG);
    const knock = trip(t, 0.47, 0.50, 0.51, 0.58), snap = trip(t, 0.80, 0.82, 0.83, 0.90);
    o.x -= 0.018 * up; o.y += 0.026 * up - 0.200 * down + 0.012 * back + 0.02 * knock;
    o.pitch += 0.420 * up + 0.300 * down + 0.200 * back - 0.040 * snap; o.yaw += 0.120 * up; o.roll += 0.260 * up + 0.160 * back;
    o.z += 0.008 * snap; o.pivot = 0.30;
    o.busy = Math.max(up, down, back);
  },

  /** Thrown: it is gone at once, and the hand goes down for the next. */
  toss(h, P, n, s, w, o) {
    const u = s.shot / s.every, none = s.empty && s.load === null;
    if (u >= 1 && !none) return;
    const go = trip(u, 0, 0.12, 0.14, 0.42), down = none ? ease(u, 0.12, 0.40) : trip(u, 0.12, 0.40, 0.54, 0.98);
    if (u < 0.46 || none) P.hide(ROUND);
    const k = w.hard ?? 1;
    o.pivot = 0.30;
    o.z -= 0.260 * go * k; o.y += 0.080 * go * k; o.x -= 0.050 * go * k; o.pitch -= 0.550 * go * k; o.yaw += 0.120 * go * k; o.roll += 0.350 * go * k;
    o.y -= 0.300 * down; o.pitch += 0.300 * down; o.roll += 0.250 * down;
  },

  /** It leaves something held in the hand, which grows another. */
  snap(h, P, n, s, w, o) {
    const u = s.shot / s.every;
    if (u < (w.till ?? 0.6) || s.empty && s.load === null) P.hide(ROUND);
    else if (u < 1) P.shift(ROUND, 0, 0, (w.up ?? 0.05) * (1 - ease(u, w.till ?? 0.6, 1)));
    if (s.load !== null && w.turn) { const k = trip(s.load, 0, 0.2, 0.75, 1); o.roll += w.turn * k; o.y -= 0.03 * k; o.pitch += 0.12 * k; }
    if (n.disc) P.turn(SPIN, n.disc, Y, h.turned);
  },

  /**
   * Drawn with the right hand. The string goes to it from the tips of both
   * limbs, and those give. Let go it snaps back, the hand stays where it was
   * for a moment and then goes behind for another arrow.
   */
  bow(h, P, n, s, w, o) {
    const u = s.shot / s.every, loosed = u < 1, none = s.empty && s.load === null;
    const pull = none ? 0 : s.aim * s.pull * (loosed ? ease(u, 0.80, 1) : 1), was = loosed ? s.pull * h.held : 0;
    const back = (k) => [0.006 * k, -0.008 * k, w.draw * k];
    // The string sings a little after a shot.
    const hum = loosed ? Math.exp(-u * 9) * Math.sin(s.shot * 190) * 0.05 : 0, d = back(pull + hum);
    for (const [k, limb, string] of [[1, MAG, STRING], [-1, SPIN, OTHER]]) {
      const tip = [n.tip[0], n.tip[1] * k, n.tip[2]], root = [n.root[0], n.root[1] * k, n.root[2]], goes = [0, -0.5 * w.flex * k * (pull + hum), w.flex * (pull + hum)];
      P.stretch(limb, root, NOWHERE, tip, goes);
      P.stretch(string, tip, goes, n.nock, d);
    }
    // Where the hand is: on the string, or on its way to the quiver and back.
    const gone = loosed ? trip(u, 0.10, 0.34, 0.46, 0.80) : none ? 1 : 0, still = loosed ? was * (1 - ease(u, 0.08, 0.30)) : 0;
    const e = back(pull + still);
    P.shift(SLIDE, e[0] + 0.130 * gone, e[1] - 0.300 * gone, e[2] + 0.120 * gone);
    if (none || loosed && u < 0.42) P.hide(ROUND);
    else { const c = loosed ? 1 - ease(u, 0.46, 0.80) : 0; P.shift(ROUND, d[0] + 0.130 * c, d[1] - 0.300 * c, d[2] + 0.120 * c); }
    if (!loosed) h.held = s.aim;
    o.z -= 0.010 * (loosed ? trip(u, 0, 0.04, 0.05, 0.2) : 0);
  },

  /** A string between two short limbs, a bolt on top, and more of them underneath. */
  crossbow(h, P, n, s, w, o) {
    const u = s.shot / s.every, away = u < 1 ? 1 - ease(u, 0.34, 0.66) : s.empty && s.load === null || s.load !== null && s.load < 0.80 && s.empty ? 1 : 0;
    const d = [0, 0, -w.string * away];
    P.stretch(STRING, n.tip, NOWHERE, n.nock, d);
    P.stretch(OTHER, [-n.tip[0], n.tip[1], n.tip[2]], NOWHERE, n.nock, d);
    if (away > 0.02) P.hide(ROUND);
    WAY.mag(h, P, n, s, w, o);
  },

  /** What is swung: a way there and back in so many steps, each the pose as it is then. */
  swing(h, P, n, s, w, o) {
    if (n.hinge) hang(h, P, n, s, w);
    if (w.chain) {
      // At rest it only creeps; at work nobody could say where a link is.
      const cut = s.swing < 1, at = (cut ? Math.random() : s.time * 0.9 % 1) * w.chain, buzz = cut ? 0.0022 : 0.0007;
      P.shift(SLIDE, 0, 0, -at); P.shift(OTHER, 0, 0, at); P.turn(SPIN, n.axle, X, -at / w.chain * 36 * RAD);
      o.x += Math.sin(s.time * 171) * buzz; o.y += Math.sin(s.time * 203) * buzz; o.roll += Math.sin(s.time * 187) * buzz * 3;
    }
    if (s.swing >= 1) return;
    const keys = w.other && s.turn % 2 ? w.other : w.keys;
    o.pivot = 0.30;
    if (keys) between(keys, s.swing, o);
  },
};

/** How far back what reloads itself is, so long after a shot: there in a fortieth of a second and home before the next. */
const cycled = (since) => trip(since, 0, 0.022, 0.030, 0.078);

/** The left hand off to where it is needed, and turned to take hold of what stands upright. */
function fetch(P, n, place, k, m) {
  if (!n.left) return;
  if (n.lay) { P.turn(LEFT, n.left, X, 1.45 * k); P.turn(LEFT, n.left, Y, 0.75 * k); }
  P.shift(LEFT, (place[0] - n.left[0]) * k + m[0], (place[1] - n.left[1]) * k + m[1], (place[2] - n.left[2]) * k + m[2]);
}

/** The weapon turned so that one sees what the hand is doing to it. */
function tilt(o, k, w) {
  const [x, y, z, pitch, yaw, roll] = w.tilt || [-0.020, 0.028, 0.000, 0.150, 0.110, -0.480];
  o.x += x * k; o.y += y * k; o.z += z * k; o.pitch += pitch * k; o.yaw += yaw * k; o.roll += roll * k;
  o.busy = Math.max(o.busy, k);
}

/** Smoothly through [when, x, y, z, pitch, yaw, roll], from nothing to nothing. */
export function between(keys, t, o) {
  const all = [[0, 0, 0, 0, 0, 0, 0], ...keys, [1, 0, 0, 0, 0, 0, 0]];
  let i = 0;
  while (i < all.length - 2 && t > all[i + 1][0]) i++;
  const a = all[i], b = all[i + 1], before = all[Math.max(0, i - 1)], after = all[Math.min(all.length - 1, i + 2)], long = b[0] - a[0], x = clamp((t - a[0]) / long);
  const h1 = 2 * x * x * x - 3 * x * x + 1, h2 = x * x * x - 2 * x * x + x, h3 = 1 - h1, h4 = x * x * x - x * x;
  ['x', 'y', 'z', 'pitch', 'yaw', 'roll'].forEach((name, k) => {
    // Neither end has anywhere to come from or to go on to.
    const va = i === 0 ? 0 : (b[k + 1] - before[k + 1]) / (b[0] - before[0]) * long, vb = i === all.length - 2 ? 0 : (after[k + 1] - a[k + 1]) / (after[0] - a[0]) * long;
    o[name] += h1 * a[k + 1] + h2 * va + h3 * b[k + 1] + h4 * vb;
  });
}

/** Where something is that lies so far ahead of whoever is turned like that. */
const ahead = (far, pitch, yaw) => [-far * Math.cos(pitch) * Math.sin(yaw), far * Math.sin(pitch), -far * Math.cos(pitch) * Math.cos(yaw)];

/** The ball at the end of a chain: down is down whichever way the stick points, and it is late for everything. */
function hang(h, P, n, s, w) {
  const b = h.ball, v = h.speed, dt = Math.min(0.05, s.dt), down = s.down || [0, -1, 0];
  // Swung, it flies out along the way of the blow.
  const out = s.swing < 1 ? trip(s.swing, 0.02, 0.16, 0.42, 0.75) : 0, fling = w.fling;
  if (s.lag) for (let k = 0; k < 3; k++) b[k] += s.lag[k];
  for (let left = dt; left > 1e-6; left -= 0.008) {
    const step = Math.min(left, 0.008);
    for (let k = 0; k < 3; k++) {
      const want = down[k] * (1 - out) + fling[k] * out;
      v[k] += ((want - b[k]) * (56 + 260 * out) - v[k] * (2.6 + 16 * out)) * step;
      b[k] += v[k] * step;
    }
  }
  const l = Math.hypot(b[0], b[1], b[2]) || 1;
  for (let k = 0; k < 3; k++) b[k] /= l;
  // From the eye's terms into the weapon's, which leans as it is held.
  const d = held(facing(h.was), { x: 0, y: 0, z: 0 }, b);
  // It was made hanging down -y.
  const axis = [-d[2], 0, d[0]], size = Math.hypot(axis[0], axis[2]);
  if (size > 1e-5) P.turn(ROUND, n.hinge, [axis[0] / size, 0, axis[2] / size], Math.atan2(size, -d[1]));
  else if (d[1] > 0) P.turn(ROUND, n.hinge, X, Math.PI);
}

// --- who is worked how -----------------------------------------------------------

const LOW = [-0.030, 0.030, 0.010, 0.120, -0.040, -0.420];
const KNIFE = [[0.10, 0.060, 0.050, 0.010, 0.150, -0.750, -0.500], [0.34, -0.140, 0.010, -0.170, -0.050, 0.650, 0.350], [0.52, -0.230, -0.030, -0.120, -0.120, 1.050, 0.600]];

/** Every weapon and how it is worked. Lengths in metres, angles in radians but for what a hinge opens. */
export const WORKED = {
  m16: { way: 'mag', bolt: 0.050, lock: true },
  shotgun: { way: 'feed', pump: 0.085, most: 5 },
  doublebarrel: { way: 'hinge', open: 34, tilt: [-0.040, 0.010, 0.030, 0.260, 0.060, -0.200] },
  autoshotgun: { way: 'mag', bolt: 0.055, lock: true, away: [-0.110, -0.360, 0.100] },
  marksman: { way: 'mag', bolt: 0.070, lock: true },
  sdpistol: { way: 'mag', bolt: 0.036, lock: true, free: 0.115, away: [-0.060, -0.260, 0.060], tilt: [-0.030, 0.030, 0.000, 0.260, 0.060, -0.380] },
  twins: { way: 'pair', bolt: 0.036 },
  magnum: { way: 'cylinder', tilt: [-0.030, 0.026, 0.000, 0.100, -0.060, -0.340] },
  minigun: { way: 'dip', tilt: [-0.010, -0.050, 0.010, -0.060, 0.080, -0.300] },
  hailstorm: { way: 'mag', tilt: LOW },
  rpg: { way: 'rocket', tilt: [0.010, -0.004, 0.300, 0.030, 0.240, -0.150] },
  mechkiller: { way: 'rocket', tilt: [0.010, -0.020, 0.420, 0.030, 0.240, -0.150] },
  swarm: { way: 'rocket', tilt: [-0.020, -0.110, 0.080, 0.060, 0.240, -0.100] },
  warhead: { way: 'rocket', tilt: [-0.020, -0.110, 0.080, 0.080, 0.240, -0.100] },
  launcher: { way: 'feed', each: 60 * RAD, most: 6, push: [0, 0, -0.050], tilt: LOW },
  flak: { way: 'feed', most: 3, tilt: LOW },
  emp: { way: 'mag', tilt: LOW },
  flare: { way: 'hinge', open: 48, helper: true, elbow: [-0.160, -0.340, -0.060], tilt: [-0.020, 0.020, 0.000, 0.380, 0.100, -0.160] },
  railgun: { way: 'mag' }, plasma: { way: 'mag' }, particle: { way: 'mag' }, void: { way: 'mag', tilt: LOW }, volt: { way: 'mag' }, storm: { way: 'mag', tilt: LOW }, combo: { way: 'mag' },
  // This one is loaded from above.
  splinter: { way: 'mag', away: [-0.180, -0.220, 0.080], tilt: [-0.030, -0.030, 0.000, -0.100, -0.050, 0.350] },
  ripper: { way: 'mag' }, flamer: { way: 'mag', tilt: LOW },
  sludge: { way: 'dip', tilt: [-0.030, -0.020, 0.010, 0.060, 0.060, 0.380] },
  translocator: { way: 'snap', till: 0.55 }, dartphone: { way: 'snap', till: 0.45, turn: 0.5 },
  grenade: { way: 'toss' }, banana: { way: 'toss' }, cling: { way: 'toss' }, incendiary: { way: 'toss' }, duck: { way: 'toss' },
  // The other hand holds the next two, and has no part in it.
  tknives: { way: 'toss', apart: true },
  c4: { way: 'toss', hard: 0.6 },
  bowTech: { way: 'bow', draw: 0.155, flex: 0.024 }, bowTactic: { way: 'bow', draw: 0.155, flex: 0.050 },
  arbalest: { way: 'crossbow', string: 0.170, away: [-0.080, -0.300, 0.080], tilt: LOW },
  knife: { way: 'swing', keys: KNIFE, other: [[0.10, -0.180, 0.030, -0.020, 0.100, 0.900, 0.500], [0.34, -0.020, 0.000, -0.180, -0.050, -0.250, -0.400], [0.52, 0.060, -0.030, -0.120, -0.100, -0.750, -0.700]] },
  baton: { way: 'swing', keys: [[0.12, 0.030, 0.080, 0.040, 0.400, -0.100, -0.100], [0.34, -0.110, 0.030, -0.160, -0.850, 0.450, 0.250], [0.50, -0.160, -0.050, -0.130, -1.050, 0.600, 0.350]] },
  bat: { way: 'swing', keys: [[0.12, 0.040, 0.020, 0.030, 0.050, -0.300, 0.150], [0.34, -0.220, 0.080, -0.170, -0.800, 0.750, 0.500], [0.52, -0.400, 0.020, -0.100, -0.750, 1.450, 0.900]] },
  jab: { way: 'swing', keys: [[0.10, 0.015, -0.010, 0.050, 0.050, 0, 0.100], [0.40, -0.070, 0.070, -0.240, -0.420, 0.040, -0.350], [0.56, -0.060, 0.050, -0.190, -0.360, 0.040, -0.300]] },
  hook: { way: 'swing', keys: [[0.14, 0.080, -0.010, 0.050, 0.050, -0.250, 0.100], [0.42, -0.110, 0.080, -0.170, -0.350, 0.750, -0.250], [0.60, -0.230, 0.060, -0.110, -0.350, 1.200, -0.200]] },
  fists: { way: 'swing' },
  boot: { way: 'swing' },
  wire: { way: 'swing', keys: [[0.20, 0, 0.040, -0.120, -0.100, 0, 0], [0.45, 0, 0.090, 0.090, 0.300, 0, 0], [0.75, 0, 0.080, 0.100, 0.280, 0, 0]] },
  furioso: { way: 'swing', keys: [[0.02, 0, -0.030, 0.050, 0.100, 0, 0], [0.06, -0.060, 0.060, -0.200, -0.300, 0.050, -0.200], [0.14, -0.050, 0.050, -0.150, -0.250, 0.050, -0.200]] },
  blade: { way: 'swing', keys: [[0.10, 0.050, 0.030, 0.090, 0.150, -0.350, -0.150], [0.32, -0.170, 0.060, -0.260, -0.420, 0.120, 0.300], [0.50, -0.260, 0.000, -0.180, -0.500, 0.600, 0.450]],
    other: [[0.10, -0.120, 0.050, 0.060, 0.120, 0.500, 0.400], [0.32, -0.080, 0.050, -0.260, -0.420, -0.100, -0.300], [0.50, 0.020, 0.010, -0.180, -0.450, -0.600, -0.500]] },
  hammer: { way: 'swing', keys: [[0.10, 0.020, 0.100, 0.060, 0.400, -0.150, -0.100], [0.26, -0.110, 0.060, -0.200, -0.950, 0.300, 0.150], [0.36, -0.130, -0.060, -0.200, -1.250, 0.360, 0.150], [0.58, -0.110, -0.050, -0.160, -1.100, 0.300, 0.150]] },
  flail: { way: 'swing', fling: [-0.42, 0.10, -0.90], keys: [[0.12, 0.080, 0.080, 0.060, 0.350, -0.350, -0.200], [0.32, -0.140, 0.060, -0.150, -0.350, 0.350, 0.300], [0.52, -0.220, -0.020, -0.100, -0.450, 0.650, 0.450]] },
  chainsaw: { way: 'swing', chain: 0.0200, keys: [[0.16, -0.080, 0.050, -0.110, -0.060, 0.080, -0.120], [0.45, -0.110, 0.020, -0.150, -0.140, 0.140, -0.080], [0.72, -0.090, 0.010, -0.120, -0.120, 0.120, -0.060]] },
  // Caught, and given back with the flat of it.
  shieldsaw: { way: 'swing', keys: [[0.20, -0.030, 0.010, 0.070, 0.040, 0.160, 0.050], [0.55, 0.010, -0.010, -0.020, -0.020, -0.050, 0]],
    bash: [[0.15, -0.040, 0.020, 0.060, 0.050, 0.200, 0], [0.45, 0.180, 0.100, -0.190, 0, -0.400, 0], [0.60, 0.170, 0.090, -0.160, 0, -0.360, 0]] },
  // The butt of whatever it is, across a face.
  bash: { way: 'swing', keys: [[0.12, 0.030, -0.010, 0.050, 0.050, -0.150, 0.100], [0.42, -0.130, 0.040, -0.170, 0.160, 0.600, -0.650], [0.58, -0.140, 0.030, -0.120, 0.140, 0.650, -0.700]] },
};

const SIX = ['x', 'y', 'z', 'pitch', 'yaw', 'roll'];
/** How far a hand turns against the arm behind it, radians. */
const BEND = 0.80;

/** From the weapon's terms into the eye's: nine numbers, by rows. */
export function facing({ pitch, yaw, roll }) {
  const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw), cr = Math.cos(roll), sr = Math.sin(roll);
  return [cy * cr + sy * sp * sr, -cy * sr + sy * sp * cr, sy * cp, cp * sr, cp * cr, -sp, -sy * cr + cy * sp * sr, sy * sr + cy * sp * cr, cy * cp];
}
/** A place on it, by nine such numbers and where it is held. */
export const seen = (m, at, p) => [m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + at.x, m[3] * p[0] + m[4] * p[1] + m[5] * p[2] + at.y, m[6] * p[0] + m[7] * p[1] + m[8] * p[2] + at.z];
/** And back again. */
const held = (m, at, p) => { const x = p[0] - at.x, y = p[1] - at.y, z = p[2] - at.z; return [m[0] * x + m[3] * y + m[6] * z, m[1] * x + m[4] * y + m[7] * z, m[2] * x + m[5] * y + m[8] * z]; };

/** What is remembered from one picture to the next of what is in one's hands. */
export class Handling {
  constructor() {
    this.parts = new Parts();
    this.off = { x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0, busy: 0, pivot: 0 };
    this.rest = { x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0 };
    this.name = null;
    this._new();
  }

  _new() {
    this.turned = 0;         // how far round what turns by itself is
    this.held = 0;           // how far the string was drawn when it was let go
    this.was = { pitch: 0, yaw: 0, roll: 0 };   // how it was turned in the last picture
    this.ball = [0, -1, 0];
    this.speed = [0, 0, 0];
  }

  /** One part that has no share in how the rest is turned, and only gives a little. */
  _stays(id, now, rest, y) {
    const a = facing(rest), b = facing(now), there = { ...rest, y: rest.y + y }, to = (p) => held(b, now, seen(a, there, p)), at = to(NOWHERE), [p, q, r] = [X, Y, Z].map((v) => less(to(v), at));
    this.parts._then(id, [p[0], q[0], r[0], p[1], q[1], r[1], p[2], q[2], r[2]], at[0], at[1], at[2]);
  }

  /** The sleeves: from the wrist, wherever that has got to, back to an elbow that only half follows it. */
  _arms(n, now, rest, w) {
    const P = this.parts, a = facing(rest), b = facing(now);
    for (const [id, wrist, elbow] of [[ARM, n.wrist, n.elbow], [ARM2, n.wrist2, n.elbow2]]) {
      if (!wrist) continue;
      if (P.hidden(wrist[3])) { P.hide(id); continue; }
      const here = P.where(wrist[3], wrist), w0 = seen(a, rest, wrist), w1 = seen(b, now, here);
      // One that only comes to help has its elbow where that hangs, whatever the hand is doing.
      const hangs = id === ARM2 && w && w.elbow, e0 = hangs || seen(a, rest, elbow), after = hangs ? 0 : 0.45;
      let to = [0, 1, 2].map((k) => e0[k] - w1[k] + (w1[k] - w0[k]) * after), far = Math.hypot(...to);
      // A wrist bends only so far. Past that the elbow has to come up after it.
      const stiff = unit(less(seen(b, now, P.where(wrist[3], elbow)), w1)), way = unit(to), bent = Math.acos(Math.max(-1, Math.min(1, dot(stiff, way))));
      if (bent > BEND) {
        const k = BEND / bent, p = Math.sin((1 - k) * bent), q = Math.sin(k * bent), more = clamp((bent - BEND) / 0.4);
        to = unit([0, 1, 2].map((i) => stiff[i] * p + way[i] * q));
        // And then it must not end in the middle of the picture.
        far += (0.55 - far) * more * (far < 0.55 ? 1 : 0);
        to = to.map((v) => v * far);
      }
      P.lay(id, wrist, elbow, here, held(b, now, [0, 1, 2].map((k) => w1[k] + to[k])));
    }
  }

  /**
   * Where the weapon is now, before one walks with it or turns round, and in
   * `parts` where every part of it is.
   *
   * @param {string} name what it is worked like
   * @param {object} notes the places its model names
   * @param {{load: number|null, shot: number, every: number, ammo: number, magazine: number, empty: boolean,
   *   endless?: boolean, aim: number, pull: number, spin: number, swing: number, turn: number, bash?: number, rise: number, time: number,
   *   hip: Pose, aimed: Pose, down?: number[], lag?: number[]}} s
   *   load is how far a reload has got, 0 to 1, or null; shot the seconds since the last one, and every how many
   *   there are between two; pull how hard a bow is drawn; swing how far through a blow it is, 1 and more for none,
   *   turn how many there have been, and bash the same for a blow with the butt; rise 1 for something just taken in hand; hip and aimed are how it is held;
   *   down and lag are in the eye's terms
   * @typedef {{x: number, y: number, z: number, pitch: number, yaw: number, roll: number}} Pose
   * @returns {Pose}
   */
  step(name, notes, s, dt = 0) {
    if (name !== this.name) { this._new(); this.name = name; }
    const o = this.off, w = WORKED[name], { hip, aimed } = s;
    o.x = o.y = o.z = o.pitch = o.yaw = o.roll = o.busy = o.pivot = 0;
    this.parts.still();
    this.turned = (this.turned + dt * (name === 'minigun' ? s.spin * 19 : 2)) % (Math.PI * 2);
    s.dt = dt;
    // Whoever never runs out still has to put the next one in.
    if (w && s.endless && s.load === null && s.magazine === 1 && s.shot < s.every && (w.way === 'rocket' || w.way === 'hinge')) s.load = s.shot / s.every;
    if (w && notes) WAY[w.way](this, this.parts, notes, s, w, o);
    if (s.bash < 1) { between((w && w.bash) || WORKED.bash.keys, s.bash, o); o.pivot = 0.30; }
    // Brought up from below, whatever it is.
    const r = s.rise || 0;
    if (r > 0.002) { o.y -= 0.250 * r; o.pitch -= 0.500 * r; o.roll += 0.220 * r; }
    // On top of how it is held, which is at the eye as far as there is time for that.
    const k = s.aim * (1 - o.busy), rest = this.rest;
    for (const q of SIX) rest[q] = hip[q] + (aimed[q] - hip[q]) * k;
    // What is turned in the hand turns about the hand, and not about the eye.
    if (o.pivot) {
      const was = ahead(o.pivot, rest.pitch, rest.yaw), is = ahead(o.pivot, rest.pitch + o.pitch, rest.yaw + o.yaw);
      o.x += was[0] - is[0]; o.y += was[1] - is[1]; o.z += was[2] - is[2];
    }
    for (const q of SIX) o[q] += rest[q];
    if (notes && w && w.apart) this._stays(LEFT, o, rest, -0.06 * trip(s.shot / s.every, 0.02, 0.16, 0.3, 0.7));
    if (notes) this._arms(notes, o, rest, w);
    Object.assign(this.was, { pitch: o.pitch, yaw: o.yaw, roll: o.roll });
    return o;
  }
}
