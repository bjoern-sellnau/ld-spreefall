// What people have in common: two hands, two feet, a head, and what they put
// on in the morning. src/render/bodies.js, src/render/passers.js and
// src/render/monsters.js make somebody out of it.

import { STUFF } from './rigs.js';

const S = STUFF;

export const DOWN = Math.PI / 180;
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const size = (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
export const unit = (a) => { const l = size(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

// Who may move what: a leg of the trousers is never moved by the other leg,
// however near that is.
export const TRUNK = ['pelvis', 'belly', 'chest', 'neck', 'collarL', 'collarR'];
export const TORSO = ['pelvis', 'belly', 'chest'];
export const arm = (side) => ['chest', 'collar' + side, 'arm' + side, 'fore' + side];
export const leg = (side) => ['pelvis', 'thigh' + side, 'shin' + side];
export const boot = (side) => ['shin' + side, 'foot' + side, 'toe' + side];
export const NECK = ['chest', 'neck', 'head'];

/** The same on both sides of him. */
export const both = (rig, make) => { make(rig.L, 'L', -1); make(rig.R, 'R', 1); };

// --- hands -----------------------------------------------------------------

/** How far each finger is bent at each of its three joints, in degrees, the index first, and the thumb. */
const GRIPS = {
  loose: { fingers: [[14, 22, 14], [20, 28, 18], [25, 32, 20], [29, 36, 22]], thumb: 0.35 },
  trigger: { fingers: [[22, 34, 16], [62, 72, 40], [66, 74, 40], [68, 74, 40]], thumb: 0.95 },
  under: { fingers: [[34, 52, 34], [38, 56, 36], [42, 58, 36], [46, 58, 36]], thumb: 0.75 },
  claw: { fingers: [[12, 40, 34], [14, 42, 36], [16, 44, 36], [20, 44, 36]], thumb: 0.5 },
};

/**
 * A hand in the hand's own axes, on the arm it belongs to.
 * @param {object} o `grip`, `fat` metres of glove, `size`, `claws` how long
 */
export function hand(k, q, side, o = {}) {
  const z = o.size ?? 1, fat = (o.fat ?? 0), g = GRIPS[o.grip || 'loose'], bones = 'hand' + side;
  const at = (a, t, p) => add(add(add(q.wrist, q.along, a * z), q.thumb, t * z), q.palm, p * z);
  const way = (deg) => { const r = deg * DOWN; return add([0, 0, 0].map((_, i) => q.along[i] * Math.cos(r)), q.palm, Math.sin(r)); };
  const front = q.palm;
  k.limb(at(-0.016, 0, 0), at(0.030, 0.002, 0), 0.0235 * z + fat, 0.026 * z + fat, { wide: 1.12, deep: 0.82, front, k: 0.01, bones });
  k.limb(at(0.030, 0.004, 0), at(0.086, 0.002, -0.002), 0.027 * z + fat, 0.0255 * z + fat, { wide: 1.52, deep: 0.62, front, k: 0.014, bones });
  k.ball(at(0.036, 0.026, 0.010), 0.0175 * z + fat, { k: 0.014, bones });
  k.ball(at(0.040, -0.024, 0.008), 0.0145 * z + fat, { k: 0.014, bones });
  const long = [[0.043, 0.026, 0.021], [0.047, 0.029, 0.021], [0.044, 0.027, 0.021], [0.035, 0.021, 0.018]];
  for (let i = 0; i < 4; i++) {
    let p = at(0.090 - Math.abs(i - 1) * 0.0035, 0.0305 - i * 0.0205, -0.002), bend = 0;
    const r = [0.0096, 0.0088, 0.0080, 0.0070].map((v) => (v - (i === 3 ? 0.0012 : 0)) * z + fat);
    // Spread a little, the way they are at rest.
    const lean = (1 - i) * 0.055;
    long[i].forEach((l, n) => {
      bend += g.fingers[i][n];
      const d = unit(add(way(bend), q.thumb, lean)), e = add(p, d, l * z);
      k.limb(p, e, r[n], r[n + 1], { k: n ? 0.004 : 0.008, front, bones });
      if (n === 2 && o.claws) k.limb(add(p, d, l * z * 0.4), add(add(e, d, o.claws), q.palm, o.claws * 0.35), r[n + 1] * 0.95, 0.0012, { k: 0.003, front, bones, stuff: S.HORN });
      p = e;
    });
  }
  // The thumb: beside the hand, or round what the hand holds.
  const t = g.thumb;
  let p = at(0.020, 0.028, 0.008);
  const legs = [[[0.62, 0.72 - 0.30 * t, 0.30 + 0.45 * t], 0.040, 0.0125], [[0.80, 0.42 - 0.40 * t, 0.30 + 0.62 * t], 0.032, 0.0105], [[0.90, 0.20 - 0.45 * t, 0.26 + 0.72 * t], 0.026, 0.0092]];
  legs.forEach(([v, l, r], n) => {
    const d = unit(add(add([0, 0, 0].map((_, i) => q.along[i] * v[0]), q.thumb, v[1]), q.palm, v[2])), e = add(p, d, l * z);
    k.limb(p, e, r * z + fat, (n === 2 ? 0.0072 : legs[n + 1][2]) * z + fat, { k: n ? 0.005 : 0.012, front, bones });
    if (n === 2 && o.claws) k.limb(add(p, d, l * z * 0.4), add(e, d, o.claws), 0.0072 * z + fat, 0.0012, { k: 0.003, front, bones, stuff: S.HORN });
    p = e;
  });
}

// --- what they wear --------------------------------------------------------

/** Boots, laced over the ankle, with a sole. */
export function boots(c, rig, o = {}) {
  both(rig, (q, side) => {
    const [ax, ay, az] = q.ankle, bones = boot(side), fat = o.fat ?? 0, high = o.high ?? 0.27;
    const top = mix(q.ankle, q.knee, (high - ay) / (q.knee[1] - ay)), rim = mix(q.ankle, q.knee, (high - 0.012 - ay) / (q.knee[1] - ay)), lean = turnZ(q.splay);
    top[2] = rim[2] = az + 0.006;
    const upper = c.piece('boot' + side, { stuff: o.stuff ?? S.BOOT, bones, fine: 0.62 }, (k) => {
      k.limb(top, [ax, ay, az + 0.002], 0.056 + fat, 0.045 + fat, { deep: 1.10 });
      k.limb([ax, 0.052, az + 0.034], [q.ball[0], 0.047, q.ball[2]], 0.038 + fat, 0.041 + fat, { wide: 1.06, deep: 1.0, front: [0, 1, 0], k: 0.030 });
      k.limb([ax, ay - 0.010, az - 0.004], [q.ball[0], 0.056, q.ball[2] + 0.030], 0.042 + fat, 0.033 + fat, { k: 0.026 });
      k.egg([q.toe[0], 0.041, q.toe[2] + 0.022], [0.045 + fat, 0.035 + fat, 0.058 + fat], { k: 0.022 });
      // The ankle bulges and the shaft has a rim.
      if (high > 0.2) k.ring(rim, 0.052 + fat, 0.008, { deep: 1.10, k: 0.008, turn: lean });
      k.slab([ax, 0.30, 0], [0.4, 0.288, 0.6], { keep: true, k: 0.006 });
    });
    c.piece('sole' + side, { stuff: S.SOLE, bones, fine: 0.55, upto: 0.05 }, (k) => {
      k.coat(upper, 0.0075);
      k.slab([ax, 0.015, -0.07], [0.2, 0.0170, 0.4], { keep: true, round: 0.004, k: 0.002 });
      // The arch, between the heel and the ball of the foot.
      k.limb([ax - 0.2, -0.006, az - 0.052], [ax + 0.2, -0.006, az - 0.052], 0.016, 0.016, { cut: true, k: 0.004, front: [0, 1, 0], deep: 2.2 });
    });
  });
}

/** A place on the outside of a thigh: at a height, so far out and so far back from the middle of it. */
export const thighAt = (q, s) => (y, out, back = 0) => { const m = mix(q.hip, q.knee, (q.hip[1] - y) / (q.hip[1] - q.knee[1])); return [m[0] + s * out, m[1], m[2] + back]; };

/** Trousers: two legs and what holds them together, loose, and tucked into the boots or falling over them. */
export function trousers(c, rig, o = {}) {
  const w = o.loose ?? 0, end = o.end ?? 0.225, p = rig.pelvis, stuff = o.stuff ?? S.LEGS;
  return c.piece('trousers', { stuff, bones: ['pelvis'], fine: 1, most: 0.050 }, (k) => {
    k.egg([0, p[1] + 0.022, p[2]], [(o.hips ?? 0.163) + w, 0.125, 0.117 + w], { bones: TORSO });
    k.limb([0, p[1] + 0.03, p[2]], [0, p[1] + 0.20, p[2] - 0.002], 0.137 + w, 0.134 + w, { wide: 1.10, deep: 0.80, k: 0.05, bones: TORSO });
    k.slab([0, p[1] + (o.waistAt ?? 0.075) - 0.8, 0], [1, 0.8, 1], { keep: true, k: 0.006 });
    // What one sits on.
    for (const s of [-1, 1]) k.ball([s * 0.066, p[1] - 0.045, p[2] + 0.062], 0.079 + w * 0.6, { k: 0.05, bones: s < 0 ? leg('L') : leg('R') });
    both(rig, (q, side, s) => {
      const bones = leg(side), top = add(q.hip, [s * 0.002, -0.010, 0.000]), low = mix(q.knee, q.ankle, (q.knee[1] - end) / (q.knee[1] - q.ankle[1]));
      k.limb(top, q.knee, 0.094 + w, 0.066 + w, { wide: 0.98, deep: 1.08, k: 0.040, bones });
      if (!o.tucked) low[2] += 0.007;
      k.limb(q.knee, low, 0.066 + w, (o.cuff ?? 0.062) + w, { deep: o.tucked ? 1.05 : 1.14, k: 0.018, bones });
      // The calf is behind, and the kneecap in front.
      k.egg([q.knee[0] * 1.02, q.knee[1] - 0.120, q.knee[2] + 0.024], [0.056 + w, 0.105, 0.054 + w], { k: 0.030, bones });
      k.ball(add(q.knee, [0, 0.004, -0.022]), 0.050 + w * 0.6, { k: 0.020, bones });
      if (o.tucked) k.ring([low[0], low[1] + 0.012, low[2]], 0.052 + w, 0.020, { deep: 1.05, k: 0.014, tall: 1.25, bones, turn: turnZ(q.splay) });
      // Over the shoe it ends straight, a little lower at the heel.
      else k.slab([0, end - 0.030 + 0.8, 0], [2, 0.8, 2], { keep: true, k: 0.005, turn: turnX(-5) });
      const f = o.folds ?? 1;
      if (f) {
        k.folds(add(q.knee, [0, 0.005, 0.03]), 0.17, 0.0050 * f, 0.052, [s * 0.18, 1, 0.25], { start: s });
        k.folds([low[0], low[1] + 0.09, low[2]], 0.15, 0.0065 * f, 0.047, [s * -0.15, 1, 0.12], { start: s * 2 });
        k.folds(add(q.hip, [s * -0.035, -0.035, -0.07]), 0.16, 0.0050 * f, 0.055, [s * 0.75, 0.65, 0], { start: 1 });
        k.folds(add(q.hip, [s * 0.02, -0.075, 0.08]), 0.13, 0.0045 * f, 0.055, [s * -0.35, 0.9, 0], { start: 2 });
      }
      if (o.pockets) {
        const t = turned(turnY(s * -4), turnZ(q.splay)), on = thighAt(q, s);
        k.slab(on(0.690, 0.083, 0), [0.016, 0.082, 0.066], { round: 0.011, k: 0.009, bones: 'thigh' + side, turn: t, upto: 0.05 });
        k.slab(on(0.757, 0.089, 0), [0.015, 0.022, 0.070], { round: 0.007, k: 0.003, bones: 'thigh' + side, turn: t, upto: 0.05 });
      }
    });
    // Under a long coat there are none further up than one can look.
    if (o.top) k.slab([0, o.top - 1, 0], [2, 1, 2], { keep: true, k: 0.004 });
  });
}

export const turnY = (deg) => { const a = deg * DOWN, c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 1, 0, s, 0, c]; };
export const turnX = (deg) => { const a = deg * DOWN, c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, s, 0, -s, c]; };
export const turnZ = (deg) => { const a = deg * DOWN, c = Math.cos(a), s = Math.sin(a); return [c, s, 0, -s, c, 0, 0, 0, 1]; };
export const turned = (...all) => all.reduce((m, n) => [0, 1, 2].flatMap((r) => [0, 1, 2].map((q) => n[r * 3] * m[q] + n[r * 3 + 1] * m[3 + q] + n[r * 3 + 2] * m[6 + q])));

/** Something sewn onto a piece, so thick: as much of it as a slab says, as it lies there. */
export const patch = (c, name, of, o, p, half, thick, turn) => c.piece(name, { fine: 0.6, upto: 0.05, ...o }, (k) => {
  k.coat(of, thick);
  k.slab(p, half, { keep: true, round: o.edge ?? 0.006, k: o.edge ?? 0.004, turn, taper: o.taper });
});

/** A jacket with sleeves: how far it hangs down, how loose it is, what closes the neck. */
export function jacket(c, rig, o = {}) {
  const w = o.loose ?? 0, hem = o.hem ?? 0.90, broad = o.broad ?? 1, stuff = o.stuff ?? S.CLOTH;
  const ch = rig.chest, sh = rig.shoulder, n = rig.neck;
  return c.piece('jacket', { stuff, bones: TRUNK, fine: 1, most: 0.046 }, (k) => {
    // The cage of the ribs, the shoulders across it, and what hangs from them.
    k.egg([0, ch[1] + 0.085, ch[2] - 0.016], [0.158 * broad + w, 0.205, 0.114 + w], {});
    k.limb([-sh[0] * 0.80, sh[1] - 0.004, sh[2]], [sh[0] * 0.80, sh[1] - 0.004, sh[2]], 0.058 + w, 0.058 + w, { k: 0.050, front: [0, 0, 1] });
    for (const s of [-1, 1]) k.limb([s * 0.030, n[1] - 0.022, n[2] - 0.002], [s * sh[0] * 0.86, sh[1] + 0.012, sh[2]], 0.050 + w * 0.8, 0.044 + w, { k: 0.040 });
    k.limb([0, sh[1] + 0.020, sh[2] + 0.004], [0, n[1] + 0.010, n[2]], 0.082 + w * 0.5, 0.060 + w * 0.4, { k: 0.050 });
    for (const s of [-1, 1]) k.egg([s * 0.078, ch[1] + 0.105, ch[2] - 0.094], [0.078, 0.062, 0.034 + (o.bust ?? 0)], { k: 0.045 });
    k.limb([0, ch[1] + 0.02, ch[2] - 0.010], [0, rig.belly[1] - 0.03, rig.belly[2] - 0.008], 0.138 + w, (o.waist ?? 0.132) + w, { wide: 1.10, deep: 0.82, k: 0.050 });
    const under = o.long ? ['belly', 'pelvis', 'thighL', 'thighR'] : TRUNK, waist = [0, rig.belly[1] - 0.03, rig.belly[2] - 0.008], hips = [0, rig.pelvis[1] - 0.030, rig.pelvis[2] + 0.004];
    if (o.hips) {
      // Over the hips, and from there straight down.
      k.limb(waist, hips, (o.waist ?? 0.132) + w, o.hips + w, { wide: 1.10, deep: 0.86, k: 0.040, bones: under });
      if (hem < hips[1] - 0.03) k.limb(hips, [0, hem + 0.02, rig.pelvis[2]], o.hips + w, (o.skirt ?? 0.142) + w, { wide: 1.10, deep: 0.88, k: 0.030, bones: under });
    } else k.limb(waist, [0, hem + 0.02, rig.pelvis[2]], (o.waist ?? 0.132) + w, (o.skirt ?? 0.142) + w, { wide: 1.14, deep: 0.88, k: 0.040, bones: under });
    k.slab([0, hem + 0.7, 0], [1.2, 0.7, 1.2], { keep: true, k: 0.010 });
    both(rig, (q, side, s) => {
      const bones = arm(side), e = o.short ? mix(q.shoulder, q.elbow, 0.62) : q.elbow;
      k.ball(add(q.shoulder, [s * 0.002, -0.004, 0]), 0.060 + w, { k: 0.040, bones });
      k.limb(add(q.shoulder, [0, -0.004, 0]), e, 0.058 + w, (o.short ? 0.058 : 0.047) + w, { k: 0.030, bones });
      if (o.short) return;
      const cuff = mix(q.elbow, q.wrist, o.cuffAt ?? 0.95);
      k.limb(q.elbow, cuff, 0.047 + w, (o.cuff ?? 0.034) + w, { k: 0.016, bones });
      k.ball(add(q.elbow, [0, 0, 0.012]), 0.040 + w, { k: 0.018, bones });
      k.limb(mix(q.elbow, q.wrist, (o.cuffAt ?? 0.95) - 0.10), cuff, (o.cuff ?? 0.034) + w + 0.003, (o.cuff ?? 0.034) + w + 0.003, { k: 0.004, bones });
    });
    const f = o.folds ?? 1;
    if (f) {
      both(rig, (q, side, s) => {
        k.folds(add(q.elbow, [0, 0.01, -0.015]), 0.15, 0.0046 * f, 0.043, add(q.along, [0, 0, 0.3]), { start: s });
        k.folds(mix(q.elbow, q.wrist, 0.74), 0.11, 0.0036 * f, 0.036, q.along, { start: s * 2 });
        k.folds(add(q.shoulder, [s * 0.05, -0.085, -0.02]), 0.13, 0.0045 * f, 0.052, [s * 0.5, -0.85, 0.2], { start: 1 });
      });
      k.folds([0, rig.belly[1] - 0.02, -0.08], 0.22, 0.0050 * f, 0.062, [0.22, 1, 0], { start: 0.5 });
      k.folds([0.02, rig.belly[1], 0.10], 0.22, 0.0050 * f, 0.066, [-0.2, 1, 0], { start: 2.2 });
    }
    if (o.collar) k.ring([0, n[1] + 0.016, n[2] - 0.006], 0.062, 0.016, { tall: 1.9, k: 0.012, deep: 1.06, bones: ['chest', 'neck'] });
  });
}

// --- heads -----------------------------------------------------------------

/**
 * A head, in the axes of the head: its middle is at the height of the ears.
 * @param {object} o `f` 1 for a woman: a smaller jaw, a softer brow
 */
export function skull(k, h, o = {}) {
  const f = o.f ?? 0, z = o.size ?? 1;
  const at = (x, y, d) => [h[0] + x * z, h[1] + y * z, h[2] + d * z];
  const r = (v) => v * z;
  k.egg(at(0, 0.036, 0.018), [r(0.0745), r(0.084), r(0.094)], {});
  k.egg(at(0, -0.006, -0.032), [r(0.0640 - f * 0.002), r(0.086), r(0.0625)], { k: r(0.030) });
  // The jaw, from below the ears to the chin, and the cheeks over it.
  for (const s of [-1, 1]) {
    k.limb(at(s * (0.0520 - f * 0.005), -0.050, 0.004), at(s * (0.0200 - f * 0.006), -0.0970 + f * 0.004, -0.060), r(0.0210 - f * 0.002), r(0.0175 - f * 0.003), { k: r(0.028) });
    k.ball(at(s * 0.0430, -0.0200, -0.0620), r(0.0200), { k: r(0.030) });
  }
  k.ball(at(0, -0.0985 + f * 0.004, -0.0725), r(0.0170 - f * 0.003), { k: r(0.022) });
  // What the teeth are in, under the lips.
  k.egg(at(0, -0.0590, -0.0560), [r(0.0370 - f * 0.003), r(0.0350), r(0.0335)], { k: r(0.022) });
  k.limb(at(-0.034, 0.0245, -0.0805 + f * 0.003), at(0.034, 0.0245, -0.0805 + f * 0.003), r(0.0115 - f * 0.003), r(0.0115 - f * 0.003), { k: r(0.020), front: [0, 0, 1] });
  // The hollows the eyes lie in, then the nose and the lips over them.
  for (const s of [-1, 1]) k.egg(at(s * 0.0320, 0.0035, -0.1000), [r(0.0190), r(0.0150), r(0.0175)], { cut: true, k: r(0.014) });
  k.limb(at(0, 0.0130, -0.0850), at(0, -0.0270 + f * 0.003, -0.1060 + f * 0.003), r(0.0068 - f * 0.0008), r(0.0092 - f * 0.0014), { k: r(0.012) });
  for (const s of [-1, 1]) k.ball(at(s * (0.0105 - f * 0.001), -0.0340 + f * 0.002, -0.0950), r(0.0076 - f * 0.0008), { k: r(0.008) });
  if (o.lips !== false) {
    const full = 1 + f * 0.18;
    for (const s of [-1, 1]) {
      k.limb(at(0, -0.0568, -0.0892), at(s * 0.0225, -0.0612, -0.0822), r(0.0054 * full), r(0.0034), { k: r(0.005), front: [0, 0, 1] });
      k.limb(at(0, -0.0698, -0.0868), at(s * 0.0205, -0.0648, -0.0818), r(0.0062 * full), r(0.0034), { k: r(0.004), front: [0, 0, 1] });
    }
  }
  if (o.ears !== false) {
    for (const s of [-1, 1]) {
      k.egg(at(s * 0.0790, -0.002, 0.016), [r(0.0085), r(0.031), r(0.0185)], { k: r(0.007), turn: turned(turnX(-12), turnY(s * 24)) });
      k.ball(at(s * 0.0880, 0.000, 0.012), r(0.0095), { cut: true, k: r(0.006) });
    }
  }
}

export function neck(k, rig, o = {}) {
  const n = rig.neck, h = rig.head, w = o.fat ?? 0;
  k.limb([0, n[1] - 0.05, n[2] + 0.004], [0, h[1] + 0.030, h[2] + 0.012], 0.058 + w, 0.051 + w, { k: o.k ?? 0.02, bones: NECK });
}
