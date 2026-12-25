// What is not people: three that came up out of the ground, and two that came
// down from somewhere else.
//
// They stand on the same bones as everybody (src/render/rigs.js), longer here
// and shorter there, so they walk, fall and are thrown the way everybody is.
// The game asks where a head and a trunk are and gets the same answer for all
// of them, only larger: so however much one stoops, his head is about where a
// man's would be. All measures are therefore those of a man, and src/game/demons.js
// says how much larger they are.

import { Clay } from './sculpt.js';
import { STUFF as S, headOf } from './rigs.js';
import { NECK, TORSO, TRUNK, add, arm, boot, both, cross, hand, leg, mix, patch, sub, turnX, turnY, turnZ, turned, unit } from './tailor.js';

// --- flesh -----------------------------------------------------------------

/** A muscle: thickest somewhere along the way, and not on the straight line. */
const muscle = (k, a, b, [ra, rm, rb], { at = 0.42, off = [0, 0, 0], ...o } = {}) => k.chain(Array.from({ length: 7 }, (_, i) => {
  const t = i / 6, r = t < at ? ra + (rm - ra) * Math.sin(Math.PI / 2 * t / at) : rb + (rm - rb) * Math.cos(Math.PI / 2 * (t - at) / (1 - at));
  return [...add(mix(a, b, t), off, Math.sin(Math.PI * t)), r];
}), o);

/** A place on an egg: so many degrees round it from the front, at a height. */
const onEgg = (c, r, deg, y, out = 0) => {
  const t = Math.max(-1, Math.min(1, (y - c[1]) / r[1])), w = Math.sqrt(1 - t * t), a = deg * Math.PI / 180;
  return [c[0] + Math.sin(a) * (r[0] * w + out), y, c[2] - Math.cos(a) * (r[2] * w + out)];
};

/** Ribs that show: so many a side, from the back round to the front and down. */
const ribs = (k, c, r, { n = 6, top, step = 0.030, fall = 0.050, thick = 0.0070, from = 150, to = 28, out = -0.001 }) => {
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
    const path = [];
    for (let j = 0; j <= 5; j++) { const t = j / 5; path.push([...onEgg(c, r, s * (from + (to + i * 3 - from) * t), top - i * step - fall * t * t * 1.0, out), thick * (0.75 + 0.5 * Math.sin(Math.PI * t))]); }
    k.chain(path, { k: 0.011 });
  }
};

/** Something that tapers to a point along a line that bends. */
const spike = (f, path, r, part = S.HORN, seg = 9) => f.limb(path, path.map((_, i) => r * (1 - i / (path.length - 1)) ** 0.8 + 0.0008), part, { fine: 3, seg, ends: 'round' });

/** Arms and legs of flesh. Each list is how thick, from the trunk outwards. */
const limbs = (k, rig, o) => both(rig, (q, side, s) => {
  const A = arm(side), a = o.arm, G = leg(side), l = o.leg;
  k.ball(add(q.shoulder, [s * 0.006, -0.004, 0]), a[0], { k: 0.045, bones: A });
  muscle(k, add(q.shoulder, [0, -0.010, -0.004]), q.elbow, [a[0] * 0.78, a[1], a[2]], { k: 0.030, bones: A, off: [0, 0, -0.012], at: 0.50 });
  muscle(k, add(q.shoulder, [0, -0.020, 0.012]), add(q.elbow, [0, 0, 0.008]), [a[0] * 0.62, a[1] * 0.84, a[2] * 0.90], { k: 0.012, bones: A, off: [0, 0, 0.022], at: 0.40 });
  k.ball(add(q.elbow, [0, 0, 0.014]), a[2] * 0.96, { k: 0.012, bones: A });
  muscle(k, q.elbow, q.wrist, [a[2], a[3], a[4]], { k: 0.014, bones: A, at: 0.28, off: add([0, 0, -0.004], q.thumb, 0.006) });
  k.limb(add(q.elbow, [0, 0, 0.012]), add(q.wrist, q.thumb, -0.008), a[2] * 0.62, a[4] * 0.74, { k: 0.010, bones: A });
  muscle(k, add(q.hip, [0, -0.010, 0]), q.knee, [l[0], l[1], l[2]], { k: 0.045, bones: G, at: 0.34, off: [s * 0.006, 0, -0.010] });
  muscle(k, add(q.hip, [s * -0.004, -0.030, 0.030]), add(q.knee, [0, 0, 0.016]), [l[0] * 0.80, l[1] * 0.76, l[2] * 0.74], { k: 0.020, bones: G, at: 0.42, off: [0, 0, 0.016] });
  // Over the knee two heads of the muscle, and the cap below them.
  for (const w of [-1, 1]) k.egg(add(mix(q.hip, q.knee, 0.84), [w * l[2] * 0.46, 0, -0.012]), [l[2] * 0.52, 0.052, l[2] * 0.62], { k: 0.016, bones: G });
  k.ball(add(q.knee, [0, 0.002, -l[2] * 0.52]), l[2] * 0.66, { k: 0.012, bones: G });
  muscle(k, q.knee, q.ankle, [l[2] * 0.94, l[3], l[4]], { k: 0.014, bones: G, at: 0.30, off: [0, 0, l[3] * 0.42] });
  k.limb(add(q.knee, [0, -0.020, -l[2] * 0.40]), add(q.ankle, [0, 0.020, -l[4] * 0.30]), l[2] * 0.40, l[4] * 0.62, { k: 0.012, bones: G });
  // The tendon behind it.
  k.limb(add(mix(q.knee, q.ankle, 0.55), [0, 0, l[3] * 0.55]), add(q.ankle, [0, -0.016, l[4] * 0.95]), l[4] * 0.55, l[4] * 0.42, { k: 0.012, bones: G });
});

/** Feet that hold on: so many toes with a claw each. */
function talons(c, rig, o) {
  const { stuff = S.HIDE, toes = 3, thick = 0.030, claw = 0.046, wide = 0.040, heel = true } = o;
  both(rig, (q, side, s) => {
    const [ax, ay, az] = q.ankle, F = 'foot' + side, T = 'toe' + side, ends = [];
    c.piece('foot' + side, { stuff, bones: boot(side), fine: o.fine ?? 0.52 }, (k) => {
      k.limb([ax, ay + 0.050, az], [ax, ay - 0.004, az], o.ankle, o.ankle * 1.06, { bones: ['shin' + side, F] });
      k.limb([ax, ay - 0.010, az - 0.004], [q.ball[0], thick * 1.05, q.ball[2] + 0.016], o.ankle * 1.02, thick, { wide: 1.20, front: [0, 1, 0], k: 0.018, bones: ['shin' + side, F] });
      if (heel) k.limb([ax, ay * 0.55, az + 0.006], [ax, thick * 0.80, az + 0.040], thick, thick * 0.84, { k: 0.016, bones: [F] });
      for (let i = 0; i < toes; i++) {
        const w = toes === 1 ? 0 : (i / (toes - 1) - 0.5) * 2, a = [q.ball[0] + w * wide * 0.55, thick * 0.92, q.ball[2] + 0.014], e = [q.toe[0] + w * wide * 1.35 + s * 0.004, thick * 0.60, q.toe[2] + Math.abs(w) * 0.022], m = add(mix(a, e, 0.52), [0, 0.012, 0]);
        k.limb(a, m, thick * 0.74, thick * 0.60, { k: 0.012, bones: [F, T] });
        k.limb(m, e, thick * 0.66, thick * 0.48, { k: 0.006, bones: [T] });
        ends.push([e, unit(sub(e, a))]);
      }
      k.slab([ax, 1, 0], [1, 1, 1], { keep: true, k: 0.004 });
    });
    c.stiff('claws' + side, { bone: T, upto: 0.08, cell: 0.03 }, (f) => {
      for (const [e, d] of ends) spike(f, [add(e, d, -0.006), add(add(e, d, claw * 0.45), [0, 0.008, 0]), add(add(e, d, claw), [0, -thick * 0.52, 0])], thick * 0.46);
    });
  });
}

/**
 * What lies over a shoulder: caps, each cut off straight, one under the other.
 * They are solid. A shell as thin as they look would be full of holes in a
 * net that is wider than it is thick.
 */
function caps(c, q, side, s, { stuff, all, slit }) {
  const down = unit(sub(q.elbow, q.shoulder)), out = unit([s * -down[1], s * down[0], 0]), y = down.map((v) => -v), x = [0, 0, 1], turn = [...cross(y, x), ...y, ...x];
  all.forEach(([at, r], i) => {
    const m = add(add(q.shoulder, down, at), out, r * 0.115);
    c.piece('cap' + i + side, { stuff, bones: 'arm' + side, fine: 0.50, upto: i ? 0.05 : 0.08 }, (k) => {
      k.egg(m, [r * 0.94, r * 0.86, r], { turn });
      k.slab(add(add(m, down, r * -1.25), out, r * 1.63), [r * 1.92, r * 1.54, r * 4], { keep: true, k: 0.008, round: 0.01, turn });
      if (!i && slit) k.slab(add(m, out, r), [0.040, 0.0050, 0.062], { cut: true, round: 0.004, k: 0.003, turn });
    });
  });
  return { down, out, turn };
}

/** What of a head is measured from its middle, in the measures of a man's. */
const headAt = (h, z) => (x, y, d) => [h[0] + x * z, h[1] + y * z, h[2] + d * z];

/** Teeth in a row round a jaw: `up` which way they point. */
const teeth = (f, at, o) => {
  const { n = 9, y, wide = 0.026, z0 = -0.050, deep = 0.030, long = 0.012, r = 0.0032, up = 1, turnBy = 0.36, eye = null } = o;
  for (let i = 0; i < n; i++) {
    const t = (i / (n - 1) - 0.5) * 2, a = t * 1.35, l = long * (eye && Math.abs(Math.abs(t) - eye) < 0.13 ? 2.0 : 0.75 + 0.35 * ((i * 7) % 3) / 2);
    const b = at(Math.sin(a) * wide, y, z0 - Math.cos(a) * deep);
    f.limb([add(b, [0, -up * 0.004, 0]), add(b, [Math.sin(a) * l * 0.10, up * l, -Math.cos(a) * l * turnBy])], [r, 0.0006], S.BONE, { fine: 1, seg: 6 });
  }
};

// --- out of the ground -----------------------------------------------------

/** The one there are most of: all skin and bone, and it runs. */
export function ghoul(rig) {
  const c = new Clay(rig), h = headOf(rig), at = headAt(h, 1), ch = rig.chest, pe = rig.pelvis, be = rig.belly, n = rig.neck, sh = rig.shoulder, H = S.HIDE;
  const cage = [0, ch[1] + 0.090, ch[2] - 0.006], girth = [0.126, 0.172, 0.100];
  c.piece('body', { stuff: H, bones: TRUNK, fine: 0.66, most: 0.036 }, (k) => {
    k.egg(cage, girth, {});
    k.limb([-sh[0] * 0.90, sh[1] + 0.004, sh[2]], [sh[0] * 0.90, sh[1] + 0.004, sh[2]], 0.042, 0.042, { k: 0.050, front: [0, 0, 1] });
    k.limb([0, n[1] - 0.060, n[2] + 0.012], [0, rig.head[1] + 0.020, rig.head[2] + 0.012], 0.046, 0.039, { k: 0.030, bones: NECK });
    // Nothing in his belly, and what holds him together shows under it.
    k.limb([0, ch[1] + 0.030, ch[2] + 0.006], [0, be[1] - 0.020, be[2] + 0.016], 0.092, 0.070, { wide: 1.14, deep: 0.74, k: 0.040 });
    k.limb([0, be[1] - 0.020, be[2] + 0.016], [0, pe[1] - 0.010, pe[2]], 0.070, 0.094, { wide: 1.14, deep: 0.78, k: 0.030 });
    k.egg([0, pe[1] - 0.010, pe[2] + 0.004], [0.112, 0.078, 0.082], { k: 0.030 });
    k.egg([0, ch[1] - 0.052, ch[2] - 0.106], [0.070, 0.074, 0.040], { cut: true, k: 0.040 });
    for (const s of [-1, 1]) {
      k.chain([[s * 0.100, pe[1] + 0.052, pe[2] + 0.034, 0.012], [s * 0.122, pe[1] + 0.036, pe[2] - 0.016, 0.014], [s * 0.094, pe[1] - 0.012, pe[2] - 0.064, 0.011]], { k: 0.016 });
      k.chain([[s * 0.018, n[1] - 0.052, ch[2] - 0.084, 0.0105], [s * sh[0] * 0.55, sh[1] + 0.034, sh[2] - 0.052, 0.0100], [s * sh[0] * 0.96, sh[1] + 0.030, sh[2] - 0.006, 0.0125]], { k: 0.012 });
      k.limb([s * 0.018, n[1] - 0.050, ch[2] - 0.080], at(s * 0.050, -0.030, 0.024), 0.0095, 0.0115, { k: 0.010, bones: NECK });
      k.egg([s * sh[0] * 0.58, sh[1] - 0.052, sh[2] + 0.066], [0.052, 0.082, 0.020], { k: 0.022, turn: turned(turnY(s * 22), turnZ(s * 14)) });
      k.ball([s * 0.052, pe[1] - 0.052, pe[2] + 0.050], 0.056, { k: 0.036, bones: s < 0 ? leg('L') : leg('R') });
    }
    ribs(k, cage, girth, { n: 6, top: ch[1] + 0.168, step: 0.033, thick: 0.0072 });
    k.limb([0, ch[1] + 0.175, ch[2] - 0.094], [0, ch[1] + 0.040, ch[2] - 0.108], 0.013, 0.010, { k: 0.016 });
    for (let i = 0; i < 13; i++) { const t = i / 12, y = pe[1] + 0.03 + t * (n[1] - pe[1] - 0.03); k.ball([0, y, mix(pe, n, t)[2] + 0.086 + Math.sin(t * Math.PI * 1.2 - 0.5) * 0.018 - t * 0.040], 0.0135, { k: 0.016 }); }
    limbs(k, rig, { arm: [0.050, 0.036, 0.030, 0.035, 0.0215], leg: [0.070, 0.066, 0.043, 0.044, 0.028] });
  });
  c.stiff('spines', { bone: 'chest', upto: 0.08, cell: 0.04 }, (f) => {
    for (let i = 0; i < 5; i++) { const y = ch[1] + 0.070 + i * 0.044, z = ch[2] + 0.092 - Math.max(0, i - 2) * 0.012, l = [0.052, 0.078, 0.092, 0.078, 0.050][i]; spike(f, [[0, y, z - 0.014], [0, y + l * 0.30, z + l * 0.45], [0, y + l * 1.02, z + l * 0.62]], 0.0125); }
  });
  both(rig, (q, side, s) => {
    c.piece('hand' + side, { stuff: H, bones: 'hand' + side, fine: 0.40, most: 0.026 }, (k) => hand(k, q, side, { grip: 'claw', size: rig.hand / 0.165, fat: -0.0014, claws: 0.044 }));
    c.stiff('elbow' + side, { bone: 'fore' + side, upto: 0.05, cell: 0.03 }, (f) => spike(f, [add(q.elbow, q.along, 0.020), add(add(q.elbow, q.along, -0.010), [0, 0, 0.044]), add(add(q.elbow, q.along, -0.050), [s * 0.004, 0.010, 0.066])], 0.0135));
  });
  talons(c, rig, { ankle: 0.030, thick: 0.027, claw: 0.050 });

  // A long skull with the skin drawn over it, and the jaw hanging.
  const cranium = (k, less) => {
    k.egg(at(0, 0.036, 0.026), [0.0680 - less, 0.0760 - less, 0.1010 - less], {});
    k.egg(at(0, -0.012, -0.036), [0.0520 - less, 0.0660 - less, 0.0640 - less], { k: 0.026 });
  };
  c.piece('head', { stuff: H, bones: NECK, fine: 0.34, bare: true }, (k) => {
    cranium(k, 0);
    k.limb(at(0, -0.040, 0.030), [0, rig.neck[1] + 0.030, rig.neck[2] + 0.006], 0.043, 0.040, { k: 0.026, bones: NECK });
    for (const s of [-1, 1]) {
      const B = { bones: ['head'] };
      k.limb(at(s * 0.056, 0.030, -0.040), at(s * 0.010, 0.014, -0.096), 0.0120, 0.0100, { k: 0.012, ...B });
      k.limb(at(s * 0.062, -0.014, -0.014), at(s * 0.034, -0.030, -0.078), 0.0110, 0.0120, { k: 0.012, ...B });
      k.limb(at(s * 0.024, -0.044, -0.082), at(s * 0.040, -0.046, -0.040), 0.0105, 0.0100, { k: 0.010, ...B });
      k.limb(at(0, -0.044, -0.092), at(s * 0.024, -0.044, -0.082), 0.0110, 0.0105, { k: 0.010, ...B });
      // The jaw, and what it hangs by.
      k.limb(at(s * 0.054, -0.036, 0.002), at(s * 0.047, -0.094, -0.006), 0.0125, 0.0115, { k: 0.010, ...B });
      k.limb(at(s * 0.047, -0.094, -0.006), at(s * 0.018, -0.130, -0.074), 0.0115, 0.0105, { k: 0.008, ...B });
      k.limb(at(s * 0.052, -0.030, -0.018), at(s * 0.040, -0.104, -0.034), 0.0060, 0.0052, { k: 0.008, ...B });
      // Ears like torn leaves.
      k.egg(at(s * 0.078, 0.020, 0.030), [0.0060, 0.0200, 0.0480], { k: 0.008, turn: turned(turnX(28), turnY(s * 22)), ...B });
      k.egg(at(s * 0.027, 0.000, -0.096), [0.0175, 0.0140, 0.0260], { cut: true, k: 0.007 });
      k.limb(at(s * 0.0060, -0.026, -0.112), at(s * 0.0045, -0.012, -0.090), 0.0044, 0.0040, { cut: true, k: 0.004 });
      k.egg(at(s * 0.074, 0.010, -0.034), [0.0150, 0.0280, 0.0280], { cut: true, k: 0.014 });
    }
    k.limb(at(-0.018, -0.130, -0.074), at(0.018, -0.130, -0.074), 0.0118, 0.0118, { k: 0.008, front: [0, 0, 1], bones: ['head'] });
    k.egg(at(0, -0.082, -0.064), [0.0330, 0.0280, 0.0560], { cut: true, k: 0.006 });
    k.chain([[...at(0, 0.108, -0.020), 0.0060], [...at(0, 0.112, 0.030), 0.0080], [...at(0, 0.086, 0.092), 0.0060]], { k: 0.012, bones: ['head'] });
  });
  c.piece('throat', { stuff: S.MOUTH, bones: 'head', fine: 0.5, upto: 0.05, bare: true }, (k) => { k.egg(at(0, -0.086, -0.024), [0.0340, 0.0360, 0.0300], {}); k.egg(at(0, -0.118, -0.050), [0.0180, 0.0100, 0.0340], { k: 0.012, turn: turnX(14) }); });
  c.stiff('eyes', { bone: 'head', upto: 0.08, cell: 0.04, seen: true }, (f) => { for (const s of [-1, 1]) f.icosphere(...at(s * 0.0265, 0.000, -0.0800), 0.0098, 12, 8, S.EMBER); });
  c.stiff('teeth', { bone: 'head', upto: 0.05, cell: 0.03, seen: true }, (f) => {
    teeth(f, at, { n: 11, y: -0.050, up: -1, long: 0.013, z0: -0.054, deep: 0.036, wide: 0.028, eye: 0.42 });
    teeth(f, at, { n: 9, y: -0.121, up: 1, long: 0.012, z0: -0.046, deep: 0.034, wide: 0.025, eye: 0.52 });
  });
  return c;
}

/** Two horns: the way they go is said in the axes of the head, on the right. */
const horned = (path, r, seg = 12) => (f, h, z) => {
  const at = headAt(h, z);
  for (const s of [-1, 1]) {
    spike(f, path.map(([x, y, d]) => at(s * x, y, d)), r * z, S.HORN, seg);
    // It has grown in rings.
    for (let i = 0; i < 7; i++) {
      const t = 0.04 + i * 0.075, j = t * (path.length - 1), a = Math.floor(j), u = j - a, [x, y, d] = mix(path[a], path[a + 1], u), on = sub(path[a + 1], path[a]);
      const p = at(s * x, y, d), w = r * z * ((1 - t) ** 0.8 + 0.09), y1 = unit([s * on[0], on[1], on[2]]);
      f.along(p, unit([y1[1], -y1[0], 0.001]), y1, () => f.cylinder(0, -0.004 * z, 0, w, w * 0.96, 0.008 * z, seg, S.HORN, 'y'));
    }
  }
};
export const BRUTE_HORNS = horned([[0.056, 0.050, -0.010], [0.108, 0.070, 0.006], [0.148, 0.096, -0.034], [0.146, 0.132, -0.100]], 0.0270);
export const TYRANT_HORNS = horned([[0.046, 0.066, -0.004], [0.096, 0.108, 0.040], [0.160, 0.170, 0.060], [0.196, 0.262, 0.030], [0.178, 0.350, -0.030]], 0.0300, 14);

/** Two metres of shoulder, and a temper. */
export function brute(rig) {
  const c = new Clay(rig), h = headOf(rig), z = 1.10, at = headAt(h, z), ch = rig.chest, pe = rig.pelvis, be = rig.belly, n = rig.neck, sh = rig.shoulder, H = S.HIDE;
  const body = c.piece('body', { stuff: H, bones: TRUNK, fine: 0.86, most: 0.055 }, (k) => {
    k.egg([0, ch[1] + 0.135, ch[2] - 0.006], [0.232, 0.225, 0.172], {});
    k.limb([-sh[0] * 0.74, sh[1] - 0.012, sh[2] + 0.010], [sh[0] * 0.74, sh[1] - 0.012, sh[2] + 0.010], 0.118, 0.118, { k: 0.070, front: [0, 0, 1] });
    // The hump, and the neck in it.
    k.egg([0, sh[1] + 0.045, sh[2] + 0.066], [0.198, 0.112, 0.108], { k: 0.070 });
    k.limb([0, n[1] - 0.050, n[2] + 0.030], [0, h[1] - 0.030, h[2] + 0.040], 0.124, 0.092, { k: 0.040, bones: NECK });
    k.egg([0, be[1] + 0.020, be[2] - 0.026], [0.196, 0.172, 0.166], { k: 0.060 });
    k.egg([0, pe[1] - 0.012, pe[2]], [0.186, 0.118, 0.138], { k: 0.050 });
    for (const s of [-1, 1]) {
      k.limb([s * 0.050, n[1] + 0.020, n[2] + 0.050], [s * sh[0] * 0.90, sh[1] + 0.052, sh[2] + 0.018], 0.074, 0.060, { k: 0.040 });
      k.egg([s * 0.100, ch[1] + 0.180, ch[2] - 0.124], [0.134, 0.084, 0.056], { k: 0.022, turn: turned(turnZ(s * 14), turnY(s * -26)) });
      k.egg([s * 0.190, ch[1] + 0.060, ch[2] + 0.034], [0.062, 0.150, 0.110], { k: 0.030, turn: turnZ(s * -14) });
      k.egg([s * sh[0] * 0.56, sh[1] - 0.070, sh[2] + 0.128], [0.100, 0.118, 0.044], { k: 0.036, turn: turnY(s * 18) });
      k.ball([s * 0.090, pe[1] - 0.070, pe[2] + 0.070], 0.100, { k: 0.045, bones: s < 0 ? leg('L') : leg('R') });
      // What he has to carry on the belly comes in rows.
      for (let i = 0; i < 3; i++) k.egg(onEgg([0, be[1] + 0.020, be[2] - 0.026], [0.196, 0.172, 0.166], s * 21, be[1] + 0.146 - i * 0.078, -0.008), [0.060, 0.044, 0.024], { k: 0.016 });
    }
    k.limb([0, ch[1] + 0.10, ch[2] + 0.164], [0, pe[1] + 0.05, pe[2] + 0.128], 0.014, 0.014, { cut: true, k: 0.030 });
    limbs(k, rig, { arm: [0.112, 0.096, 0.074, 0.098, 0.062], leg: [0.128, 0.128, 0.090, 0.098, 0.066] });
  });
  // Somebody had him on a chain once.
  patch(c, 'girdle', body, { stuff: S.BOOT, bones: TORSO, fine: 0.62 }, [0, pe[1] + 0.074, 0], [0.24, 0.036, 0.6], 0.013);
  c.stiff('buckle', { bone: 'pelvis', upto: 0.05, cell: 0.04 }, (f) => {
    const y = pe[1] + 0.074, d = be[2] - 0.214;
    f.cylinder(0, y, d, 0.060, 0.054, 0.018, 22, S.METAL, 'z'); f.cylinder(0, y, d - 0.008, 0.034, 0.030, 0.012, 18, S.JOINT, 'z');
    for (let i = 0; i < 8; i++) f.icosphere(Math.cos(i * 0.785) * 0.047, y + Math.sin(i * 0.785) * 0.047, d - 0.002, 0.0055, 8, 6, S.METAL);
  });
  both(rig, (q, side, s) => {
    const w = add(mix(q.elbow, q.wrist, 0.84), q.thumb, 0.003);
    c.stiff('shackle' + side, { bone: 'fore' + side, upto: 0.08, cell: 0.03 }, (f) => f.along(w, q.thumb, q.palm, () => {
      f.turn([[0.031, 0.070], [0.034, 0.092], [0.030, 0.0985], [0.018, 0.1000], [0.016, 0.0955], [-0.016, 0.0955], [-0.018, 0.1000], [-0.030, 0.0985], [-0.034, 0.092], [-0.031, 0.070]], S.METAL, { seg: 22 });
      for (let i = 0; i < 6; i++) f.icosphere(Math.cos(i * 1.047 + 0.4) * 0.0960, Math.sin(i * 1.047 + 0.4) * 0.0960, 0, 0.0085, 8, 6, S.JOINT);
      f.box(-0.104, 0, 0, 0.020, 0.030, 0.022, S.METAL, 0, 0.005);
    }));
    c.stiff('links' + side, { bone: 'fore' + side, upto: 0.05, cell: 0.03 }, (f) => {
      // Three links of it are left.
      let p = add(w, q.thumb, -0.116); p = add(p, [0, -0.014, 0]);
      for (let i = 0; i < 3; i++) { const r = 0.021, t = Array.from({ length: 9 }, (_, j) => { const a = j / 8 * Math.PI * 2, x = Math.cos(a) * r * 0.62, y = Math.sin(a) * r; return add(p, i % 2 ? [x, y, 0] : [0, y, x]); }); f.limb(t, t.map(() => 0.0050), S.METAL, { fine: 1, seg: 6 }); p = add(p, [0, -0.034, 0.002]); }
    });
    c.piece('hand' + side, { stuff: H, bones: 'hand' + side, fine: 0.52, most: 0.026 }, (k) => hand(k, q, side, { grip: 'claw', size: rig.hand / 0.165, fat: 0.0072, claws: 0.046 }));
    // Horn grows where he runs into things.
    c.stiff('burrs' + side, { bone: 'arm' + side, upto: 0.08, cell: 0.05 }, (f) => {
      for (let i = 0; i < 3; i++) { const p = add(mix(q.shoulder, q.elbow, 0.02 + i * 0.20), [s * 0.052, 0.062 - i * 0.006, 0.026 - i * 0.004]), l = 0.105 - i * 0.022; spike(f, [add(p, [s * -0.020, -0.018, 0]), add(p, [s * l * 0.45, l * 0.34, 0.012]), add(p, [s * l * 0.70, l * 1.02, 0.020])], 0.0265 - i * 0.004, S.HORN, 10); }
    });
    c.stiff('elbow' + side, { bone: 'fore' + side, upto: 0.05, cell: 0.04 }, (f) => spike(f, [add(q.elbow, q.along, 0.02), add(add(q.elbow, q.along, -0.02), [0, 0, 0.085]), add(add(q.elbow, q.along, -0.07), [s * 0.01, 0.02, 0.120])], 0.0270));
  });
  c.stiff('ridge', { bone: 'chest', upto: 0.08, cell: 0.05 }, (f) => {
    for (let i = 0; i < 6; i++) { const t = i / 5, y = ch[1] + 0.02 + t * 0.32, d = ch[2] + 0.160 + Math.sin(t * Math.PI) * 0.040 - t * 0.010, l = 0.050 + 0.052 * Math.sin(0.4 + t * 2.4); spike(f, [[0, y, d - 0.030], [0, y + l * 0.40, d + l * 0.50], [0, y + l * 1.05, d + l * 0.72]], 0.0215, S.HORN, 10); }
  });
  talons(c, rig, { ankle: 0.068, thick: 0.050, claw: 0.056, wide: 0.076, toes: 3, fine: 0.66 });

  c.piece('head', { stuff: H, bones: NECK, fine: 0.42, bare: true }, (k) => {
    const B = { bones: ['head'] };
    k.egg(at(0, 0.030, 0.014), [0.0800, 0.0700, 0.0920], {});
    k.egg(at(0, -0.022, -0.038), [0.0660, 0.0580, 0.0640], { k: 0.026 });
    k.limb(at(0, -0.030, 0.040), add(n, [0, 0.020, 0.030]), 0.074, 0.090, { k: 0.040, bones: NECK });
    for (const s of [-1, 1]) {
      // The brow is one bar of bone.
      k.limb(at(0, 0.018, -0.094), at(s * 0.056, 0.030, -0.066), 0.0170, 0.0165, { k: 0.014, ...B });
      k.limb(at(s * 0.066, -0.018, -0.020), at(s * 0.038, -0.030, -0.084), 0.0150, 0.0150, { k: 0.016, ...B });
      k.limb(at(s * 0.068, -0.046, 0.004), at(s * 0.040, -0.104, -0.074), 0.0270, 0.0235, { k: 0.018, ...B });
      k.egg(at(s * 0.032, -0.002, -0.098), [0.0150, 0.0100, 0.0240], { cut: true, k: 0.007 });
      k.limb(at(s * 0.0110, -0.036, -0.112), at(s * 0.0070, -0.024, -0.090), 0.0058, 0.0050, { cut: true, k: 0.005 });
      k.egg(at(s * 0.086, 0.004, 0.018), [0.0080, 0.0170, 0.0360], { k: 0.010, turn: turned(turnX(14), turnY(s * 34)), ...B });
    }
    k.limb(at(-0.036, -0.108, -0.082), at(0.036, -0.108, -0.082), 0.0220, 0.0220, { k: 0.014, front: [0, 0, 1], ...B });
    k.egg(at(0, -0.030, -0.100), [0.0250, 0.0160, 0.0170], { k: 0.012, ...B });
    k.egg(at(0, -0.071, -0.092), [0.0440, 0.0130, 0.0480], { cut: true, k: 0.005 });
  });
  c.piece('throat', { stuff: S.MOUTH, bones: 'head', fine: 0.6, upto: 0.05, bare: true }, (k) => k.egg(at(0, -0.072, -0.052), [0.0480, 0.0230, 0.0420], {}));
  c.stiff('horns', { bone: 'head', upto: 0.08, cell: 0.05 }, (f) => BRUTE_HORNS(f, h, z));
  c.stiff('eyes', { bone: 'head', upto: 0.08, cell: 0.04, seen: true }, (f) => { for (const s of [-1, 1]) f.icosphere(...at(s * 0.0310, -0.002, -0.0860), 0.0098, 12, 8, S.EMBER); });
  c.stiff('teeth', { bone: 'head', upto: 0.05, cell: 0.04, seen: true }, (f) => {
    teeth(f, at, { n: 10, y: -0.060, up: -1, long: 0.013, z0: -0.066, deep: 0.036, wide: 0.036, r: 0.0046 });
    teeth(f, at, { n: 8, y: -0.086, up: 1, long: 0.012, z0: -0.064, deep: 0.036, wide: 0.034, r: 0.0046 });
    for (const s of [-1, 1]) spike(f, [at(s * 0.036, -0.092, -0.094), at(s * 0.045, -0.062, -0.116), at(s * 0.043, -0.022, -0.112)], 0.0098, S.BONE, 9);
  });
  return c;
}

/** The one the others make way for. There is a fire in it. */
export function tyrant(rig) {
  const c = new Clay(rig), h = headOf(rig), z = 1.0, at = headAt(h, z), ch = rig.chest, pe = rig.pelvis, be = rig.belly, n = rig.neck, sh = rig.shoulder, H = S.HIDE;
  const cage = [0, ch[1] + 0.110, ch[2] - 0.004], girth = [0.186, 0.200, 0.140];
  const gaps = [];
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
    gaps.push([0, 1, 2, 3, 4, 5, 6].map((j) => { const t = j / 6; return [...onEgg(cage, girth, s * (92 + (24 + i * 3 - 92) * t), ch[1] + 0.150 - (i + 0.5) * 0.052 - 0.060 * (0.16 + 0.62 * t), 0.002), 0.0060 + 0.0100 * Math.sin(Math.PI * (0.12 + t * 0.76))]; }));
  }
  const body = c.piece('body', { stuff: H, bones: TRUNK, fine: 0.62, most: 0.046 }, (k) => {
    k.egg(cage, girth, {});
    k.limb([-sh[0] * 0.80, sh[1], sh[2]], [sh[0] * 0.80, sh[1], sh[2]], 0.082, 0.082, { k: 0.060, front: [0, 0, 1] });
    k.limb([0, n[1] - 0.060, n[2] + 0.022], [0, rig.head[1] + 0.020, rig.head[2] + 0.024], 0.086, 0.066, { k: 0.040, bones: NECK });
    k.limb([0, ch[1] + 0.010, ch[2] + 0.006], [0, be[1] - 0.030, be[2] + 0.008], 0.126, 0.104, { wide: 1.14, deep: 0.82, k: 0.040 });
    k.limb([0, be[1] - 0.030, be[2] + 0.008], [0, pe[1] - 0.010, pe[2]], 0.104, 0.128, { wide: 1.12, deep: 0.86, k: 0.030 });
    k.egg([0, pe[1] - 0.012, pe[2] + 0.004], [0.152, 0.096, 0.112], { k: 0.036 });
    for (const s of [-1, 1]) {
      k.limb([s * 0.036, n[1] + 0.030, n[2] + 0.040], [s * sh[0] * 0.86, sh[1] + 0.044, sh[2] + 0.012], 0.054, 0.046, { k: 0.036 });
      k.egg([s * 0.084, ch[1] + 0.184, ch[2] - 0.098], [0.110, 0.064, 0.044], { k: 0.018, turn: turned(turnZ(s * 16), turnY(s * -26)) });
      k.egg([s * sh[0] * 0.55, sh[1] - 0.064, sh[2] + 0.098], [0.078, 0.108, 0.034], { k: 0.030, turn: turnY(s * 20) });
      k.egg([s * 0.150, ch[1] + 0.030, ch[2] + 0.030], [0.046, 0.128, 0.080], { k: 0.026, turn: turnZ(s * -12) });
      k.ball([s * 0.070, pe[1] - 0.060, pe[2] + 0.062], 0.078, { k: 0.040, bones: s < 0 ? leg('L') : leg('R') });
      for (let i = 0; i < 3; i++) k.egg([s * 0.034, be[1] + 0.096 - i * 0.058, be[2] - 0.086 + i * 0.004], [0.036, 0.030, 0.016], { k: 0.014 });
    }
    ribs(k, cage, girth, { n: 5, top: ch[1] + 0.150, step: 0.052, fall: 0.060, thick: 0.0135, out: 0.002, to: 20 });
    // Between the ribs one sees in, and there is light.
    for (const gap of gaps) k.chain(gap, { cut: true, k: 0.004, upto: 0.05 });
    limbs(k, rig, { arm: [0.088, 0.072, 0.056, 0.072, 0.046], leg: [0.112, 0.112, 0.070, 0.072, 0.046] });
    if (rig.tail) {
      const a = rig.tail, b = rig.tailEnd, P = [];
      for (let i = 0; i <= 5; i++) { const t = i / 5; P.push([...add(mix(a, b, t), [0, Math.sin(t * Math.PI) * -0.050 + t * t * 0.03, 0]), 0.074 * (1 - t) ** 0.85 + 0.010]); }
      k.chain(P, { k: 0.030, bones: ['pelvis', 'tail'] });
    }
  });
  c.piece('furnace', { stuff: S.EMBER, bones: 'chest', fine: 1, upto: 0.05, bare: true }, (k) => k.egg(add(cage, [0, 0, 0.002]), girth.map((r) => r - 0.007), {}));
  // A net for far away has no gaps to look through. There the light lies on him.
  c.stiff('glare', { bone: 'chest', from: 0.05, seen: true }, (f) => { for (const gap of gaps) f.limb(gap.filter((_, j) => j % 2 === 0).map((p) => p.slice(0, 3)), [0.004, 0.012, 0.012, 0.004], S.EMBER, { fine: 1, seg: 5, ends: 'open' }); });
  c.stiff('spines', { bone: 'chest', upto: 0.08, cell: 0.05 }, (f) => {
    for (let i = 0; i < 7; i++) { const t = i / 6, y = ch[1] - 0.030 + t * 0.330, d = ch[2] + 0.124 + Math.sin(t * Math.PI) * 0.026 - t * 0.024, l = 0.070 + 0.110 * Math.sin(0.35 + t * 2.3); spike(f, [[0, y, d - 0.026], [0, y + l * 0.34, d + l * 0.50], [0, y + l * 1.02, d + l * 0.76]], 0.0225, S.HORN, 10); }
  });
  both(rig, (q, side, s) => {
    caps(c, q, side, s, { stuff: S.HORN, all: [[-0.016, 0.122], [0.040, 0.112], [0.088, 0.102], [0.132, 0.092]] });
    c.stiff('burrs' + side, { bone: 'arm' + side, upto: 0.08, cell: 0.05 }, (f) => {
      for (let i = 0; i < 3; i++) { const p = add(mix(q.shoulder, q.elbow, 0.00 + i * 0.17), [s * 0.066, 0.072 - i * 0.006, (i - 1) * 0.026]), l = 0.150 - i * 0.036; spike(f, [add(p, [s * -0.016, -0.014, 0]), add(p, [s * l * 0.46, l * 0.30, 0.010]), add(p, [s * l * 0.66, l * 0.98, 0.026])], 0.0250 - i * 0.004, S.HORN, 10); }
    });
    c.stiff('blade' + side, { bone: 'fore' + side, upto: 0.05, cell: 0.04 }, (f) => {
      for (let i = 0; i < 3; i++) { const p = mix(q.elbow, q.wrist, 0.10 + i * 0.26), l = 0.110 - i * 0.024; spike(f, [add(p, [0, 0, 0.020]), add(add(p, q.along, -l * 0.20), [s * 0.010, 0.006, 0.052 + l * 0.30]), add(add(p, q.along, -l * 0.85), [s * 0.016, 0.020, 0.052 + l * 0.52])], 0.0210 - i * 0.003, S.HORN, 10); }
    });
    c.piece('hand' + side, { stuff: H, bones: 'hand' + side, fine: 0.50, most: 0.026 }, (k) => hand(k, q, side, { grip: 'claw', size: rig.hand / 0.165, fat: 0.0020, claws: 0.078 }));
    // And before the shins.
    for (let i = 0; i < 3; i++) patch(c, 'greave' + i + side, body, { stuff: S.HORN, bones: 'shin' + side, fine: 0.50, taper: 0.22, edge: 0.012 }, add(mix(q.knee, q.ankle, 0.14 + i * 0.22), [0, 0, -0.09]), [0.060 - i * 0.009, 0.056, 0.096], 0.022 - i * 0.004, turnZ(q.splay));
    c.stiff('knee' + side, { bone: 'shin' + side, upto: 0.05, cell: 0.04 }, (f) => spike(f, [add(q.knee, [0, 0.004, -0.050]), add(q.knee, [0, 0.036, -0.108]), add(q.knee, [0, 0.112, -0.146])], 0.0230));
  });
  talons(c, rig, { ankle: 0.046, thick: 0.044, claw: 0.074, wide: 0.066, toes: 3, heel: false, fine: 0.62 });
  c.stiff('dewclaws', { bone: 'footR', upto: 0.05, cell: 0.05 }, (f) => { const q = rig.R; spike(f, [mix(q.ankle, q.ball, 0.55), add(mix(q.ankle, q.ball, 0.62), [0, -0.004, 0.066]), add(mix(q.ankle, q.ball, 0.62), [0, -0.058, 0.090])], 0.0190); });
  c.stiff('dewclawsL', { bone: 'footL', upto: 0.05, cell: 0.05 }, (f) => { const q = rig.L; spike(f, [mix(q.ankle, q.ball, 0.55), add(mix(q.ankle, q.ball, 0.62), [0, -0.004, 0.066]), add(mix(q.ankle, q.ball, 0.62), [0, -0.058, 0.090])], 0.0190); });
  if (rig.tail) c.stiff('sting', { bone: 'tail', upto: 0.05, cell: 0.05 }, (f) => {
    const a = rig.tail, b = rig.tailEnd;
    for (let i = 1; i < 5; i++) { const t = i / 5, p = add(mix(a, b, t), [0, Math.sin(t * Math.PI) * -0.050 + t * t * 0.03 + 0.050 * (1 - t), 0]), l = 0.075 * (1 - t * 0.5); spike(f, [p, add(p, [0, l * 0.6, l * 0.35]), add(p, [0, l * 0.95, l])], 0.0165 * (1.1 - t * 0.5)); }
    spike(f, [add(b, [0, 0.030, -0.030]), add(b, [0, 0.020, 0.070]), add(b, [0, 0.050, 0.170])], 0.0210);
  });

  // The head is bone with nothing over it, and lit from inside.
  c.piece('head', { stuff: S.BONE, bones: ['head'], fine: 0.36, bare: true }, (k) => {
    k.egg(at(0, 0.038, 0.016), [0.0740, 0.0720, 0.0960], {});
    k.egg(at(0, -0.016, -0.044), [0.0520, 0.0620, 0.0700], { k: 0.022 });
    k.egg(at(0, -0.046, -0.086), [0.0320, 0.0270, 0.0400], { k: 0.020 });
    for (const s of [-1, 1]) {
      k.limb(at(s * 0.074, 0.042, -0.020), at(s * 0.012, 0.012, -0.108), 0.0180, 0.0135, { k: 0.012 });
      k.limb(at(s * 0.068, -0.012, -0.004), at(s * 0.036, -0.032, -0.086), 0.0140, 0.0145, { k: 0.012 });
      k.limb(at(s * 0.064, -0.030, 0.010), at(s * 0.056, -0.094, -0.004), 0.0190, 0.0190, { k: 0.008, front: [1, 0, 0], deep: 0.62 });
      k.limb(at(s * 0.055, -0.094, -0.008), at(s * 0.022, -0.116, -0.104), 0.0205, 0.0165, { k: 0.008 });
      k.egg(at(s * 0.0320, 0.001, -0.092), [0.0215, 0.0150, 0.0340], { cut: true, k: 0.005, turn: turnZ(s * 18) });
      k.egg(at(s * 0.084, 0.010, -0.034), [0.0190, 0.0260, 0.0300], { cut: true, k: 0.010 });
      k.egg(at(s * 0.0500, -0.060, -0.052), [0.0170, 0.0200, 0.0320], { cut: true, k: 0.006 });
      k.limb(at(s * 0.0100, -0.026, -0.124), at(s * 0.0060, -0.014, -0.100), 0.0064, 0.0050, { cut: true, k: 0.004 });
    }
    k.limb(at(-0.022, -0.116, -0.104), at(0.022, -0.116, -0.104), 0.0165, 0.0165, { k: 0.008, front: [0, 0, 1] });
    k.limb(at(0, -0.122, -0.110), at(0, -0.158, -0.118), 0.0130, 0.0020, { k: 0.010 });
    k.limb(at(0, 0.104, -0.046), at(0, 0.052, -0.098), 0.0110, 0.0070, { k: 0.012 });
  });
  c.piece('gorge', { stuff: H, bones: NECK, fine: 0.6 }, (k) => k.limb(at(0, -0.020, 0.030), add(n, [0, 0.010, 0.024]), 0.062, 0.080, { k: 0.030 }));
  c.piece('embers', { stuff: S.EMBER, bones: 'head', fine: 0.6, upto: 0.08, bare: true }, (k) => {
    k.egg(at(0, -0.078, -0.036), [0.0360, 0.0240, 0.0500], {});
    for (const s of [-1, 1]) k.ball(at(s * 0.0320, 0.000, -0.0660), 0.0135, { k: 0.004 });
  });
  c.stiff('horns', { bone: 'head', upto: 0.08, cell: 0.05 }, (f) => {
    TYRANT_HORNS(f, h, z);
    for (const s of [-1, 1]) {
      spike(f, [at(s * 0.054, -0.092, 0.004), at(s * 0.086, -0.108, 0.014), at(s * 0.112, -0.088, -0.010)], 0.0125);
      spike(f, [at(s * 0.052, -0.106, -0.034), at(s * 0.078, -0.130, -0.030), at(s * 0.092, -0.134, -0.062)], 0.0100);
      spike(f, [at(s * 0.024, 0.090, -0.040), at(s * 0.036, 0.134, -0.040), at(s * 0.034, 0.176, -0.066)], 0.0120);
    }
  });
  c.stiff('teeth', { bone: 'head', upto: 0.05, cell: 0.04, seen: true }, (f) => {
    teeth(f, at, { n: 13, y: -0.060, up: -1, long: 0.022, z0: -0.074, deep: 0.046, wide: 0.036, r: 0.0048, eye: 0.36 });
    teeth(f, at, { n: 11, y: -0.106, up: 1, long: 0.021, z0: -0.066, deep: 0.044, wide: 0.034, r: 0.0046, eye: 0.42 });
  });
  return c;
}

// --- from somewhere else ---------------------------------------------------

/** What their infantry shoots with: grown and not built, but it has a grip where a hand is. */
export function needler(f) {
  const H = S.SHELL, M = S.METAL, G = S.GUN;
  const g = (z, a, b, y, e = 2.8) => ({ p: [0, y, z], u: [1, 0, 0], v: [0, 1, 0], a, b, e });
  f.loft([g(0.260, 0.012, 0.030, 0.030), g(0.200, 0.024, 0.052, 0.034), g(0.120, 0.030, 0.038, 0.052), g(0.040, 0.032, 0.046, 0.056), g(-0.080, 0.036, 0.056, 0.054), g(-0.200, 0.034, 0.050, 0.052), g(-0.330, 0.026, 0.036, 0.052), g(-0.400, 0.020, 0.024, 0.052)], H, { seg: 18 });
  f.loft([g(0.110, 0.010, 0.014, 0.100), g(0.000, 0.016, 0.022, 0.112), g(-0.140, 0.015, 0.022, 0.112), g(-0.300, 0.007, 0.012, 0.092)], G, { seg: 12 });
  f.cylinder(0, 0.052, -0.380, 0.0165, 0.0150, -0.200, 14, G, 'z');
  // Three fingers round the end of it, and what they hold.
  for (let i = 0; i < 3; i++) { const a = Math.PI / 2 + i * 2.0944, c = Math.cos(a), n = Math.sin(a); f.limb([[c * 0.022, 0.052 + n * 0.022, -0.360], [c * 0.038, 0.052 + n * 0.038, -0.470], [c * 0.036, 0.052 + n * 0.036, -0.560], [c * 0.012, 0.052 + n * 0.012, -0.655]], [0.0090, 0.0085, 0.0070, 0.0022], M, { fine: 3, seg: 8 }); }
  f.icosphere(0, 0.052, -0.600, [0.0120, 0.0120, 0.0260], 12, 8, S.EMBER);
  for (const s of [-1, 1]) {
    f.limb([[s * 0.0335, 0.062, 0.050], [s * 0.0375, 0.066, -0.080], [s * 0.0355, 0.060, -0.200], [s * 0.0270, 0.056, -0.320]], [0.0036, 0.0046, 0.0046, 0.0030], S.VEIN, { fine: 3, seg: 6 });
    for (let i = 0; i < 4; i++) f.box(s * 0.034, 0.030, -0.080 - i * 0.034, 0.010, 0.030, 0.012, G, 0, 0.003);
  }
  f.limb([[0, 0.014, 0.014], [0, -0.030, 0.026], [0, -0.078, 0.034]], [[0.0150, 0.0210], [0.0140, 0.0195], [0.0150, 0.0215]], G, { fine: 3, seg: 12 });
  f.limb([[0, 0.012, -0.200], [0, -0.052, -0.226], [0, -0.092, -0.180], [0, -0.030, -0.110]], [0.0130, 0.0150, 0.0130, 0.0090], H, { fine: 3, seg: 10 });
}

/** Their infantry: something soft and blue in a shell that was made for it. */
export function grunt(rig) {
  const c = new Clay(rig), h = headOf(rig), at = headAt(h, 1), ch = rig.chest, pe = rig.pelvis, be = rig.belly, n = rig.neck, sh = rig.shoulder, A = S.ALIEN, H = S.SHELL;
  const cage = [0, ch[1] + 0.100, ch[2] - 0.004], girth = [0.176, 0.190, 0.124];
  const body = c.piece('body', { stuff: A, bones: TRUNK, fine: 0.84, most: 0.046 }, (k) => {
    k.egg(cage, girth, {});
    k.limb([-sh[0] * 0.80, sh[1], sh[2]], [sh[0] * 0.80, sh[1], sh[2]], 0.068, 0.068, { k: 0.050, front: [0, 0, 1] });
    k.limb([0, n[1] - 0.060, n[2] + 0.016], [0, rig.head[1] + 0.020, rig.head[2] + 0.016], 0.074, 0.060, { k: 0.040, bones: NECK });
    k.limb([0, ch[1] + 0.010, ch[2] + 0.004], [0, be[1] - 0.030, be[2] + 0.004], 0.126, 0.106, { wide: 1.12, deep: 0.82, k: 0.040 });
    k.limb([0, be[1] - 0.030, be[2] + 0.004], [0, pe[1] - 0.010, pe[2]], 0.106, 0.128, { wide: 1.12, deep: 0.84, k: 0.030 });
    k.egg([0, pe[1] - 0.012, pe[2] + 0.004], [0.148, 0.098, 0.106], { k: 0.036 });
    for (const s of [-1, 1]) {
      k.egg([s * 0.084, ch[1] + 0.172, ch[2] - 0.092], [0.108, 0.066, 0.044], { k: 0.022, turn: turned(turnZ(s * 14), turnY(s * -26)) });
      k.ball([s * 0.068, pe[1] - 0.056, pe[2] + 0.052], 0.074, { k: 0.040, bones: s < 0 ? leg('L') : leg('R') });
      // Cables of muscle down the flanks.
      for (let i = 0; i < 3; i++) { const a = 58 + i * 24, y0 = ch[1] + 0.030, y1 = pe[1] + 0.055; k.chain([0, 1, 2, 3].map((j) => { const t = j / 3; return [...onEgg([0, be[1] + 0.02, be[2] + 0.004], [0.142, 0.42, 0.100], s * (a - t * 16), y0 + (y1 - y0) * t, 0.002), 0.0105]; }), { k: 0.010 }); }
    }
    limbs(k, rig, { arm: [0.074, 0.058, 0.046, 0.056, 0.037], leg: [0.096, 0.094, 0.060, 0.064, 0.042] });
  });
  // The shell of the chest, with slits in it, and light behind them.
  const Y = (y, z) => [0, ch[1] + y, ch[2] + z];
  const shell = (k, less) => {
    k.egg(Y(0.148, -0.006), [0.198 - less, 0.158 - less, 0.142 - less], {});
    for (const s of [-1, 1]) k.slab([s * 0.088, ch[1] + 0.176, ch[2] - 0.112], [0.098 - less, 0.066 - less, 0.040 - less], { round: 0.026, k: 0.016, turn: turned(turnX(10), turnZ(s * 10), turnY(s * -24)) });
  };
  c.piece('chest', { stuff: H, bones: ['chest'], fine: 0.46 }, (k) => {
    shell(k, 0);
    k.chain([[0, ch[1] + 0.236, ch[2] - 0.128, 0.010], [0, ch[1] + 0.150, ch[2] - 0.154, 0.020], [0, ch[1] + 0.040, ch[2] - 0.140, 0.012]], { k: 0.012 });
    k.egg(Y(0.330, -0.020), [0.096, 0.078, 0.124], { cut: true, k: 0.012 });
    for (const s of [-1, 1]) {
      // Open under the arms, and drawn in towards the belly.
      k.egg([s * 0.232, ch[1] + 0.130, ch[2] + 0.010], [0.072, 0.128, 0.082], { cut: true, k: 0.014 });
      k.limb([s * 0.040, ch[1] - 0.030, ch[2] - 0.2], [s * 0.260, ch[1] + 0.110, ch[2] - 0.2], 0.052, 0.052, { cut: true, k: 0.010, front: [0, 0, 1], deep: 4 });
      k.slab([s * 0.094, ch[1] + 0.190, ch[2] - 0.150], [0.046, 0.0052, 0.060], { cut: true, round: 0.004, k: 0.003, turn: turned(turnZ(s * -24), turnY(s * -24)) });
      k.slab([s * 0.084, ch[1] + 0.152, ch[2] - 0.150], [0.034, 0.0044, 0.060], { cut: true, round: 0.004, k: 0.003, turn: turned(turnZ(s * -24), turnY(s * -24)) });
    }
    k.slab(Y(0.156, 0), [0.4, 0.122, 0.4], { keep: true, k: 0.012 });
  });
  c.piece('glow', { stuff: S.VEIN, bones: 'chest', fine: 0.9, upto: 0.05 }, (k) => { shell(k, 0.0135); k.slab(Y(0.172, -0.150), [0.128, 0.050, 0.110], { keep: true, k: 0.004 }); });
  for (let i = 0; i < 3; i++) patch(c, 'plate' + i, body, { stuff: H, bones: TORSO, fine: 0.46, taper: 0.16, edge: 0.010 }, [0, be[1] + 0.080 - i * 0.060, -0.18], [0.080 - i * 0.009, 0.025, 0.18], 0.0150);
  patch(c, 'belt', body, { stuff: H, bones: ['pelvis', 'belly'], fine: 0.50, edge: 0.010 }, [0, pe[1] + 0.046, 0], [0.4, 0.021, 0.4], 0.0120);
  patch(c, 'cod', body, { stuff: H, bones: ['pelvis'], fine: 0.50, taper: 0.55, edge: 0.012 }, [0, pe[1] - 0.040, -0.2], [0.056, 0.066, 0.2], 0.0150);
  // What it breathes with is on its back.
  c.piece('hump', { stuff: H, bones: 'chest', fine: 0.50 }, (k) => {
    k.egg(Y(0.150, 0.100), [0.126, 0.150, 0.086], {});
    k.egg(Y(0.262, 0.070), [0.096, 0.060, 0.070], { k: 0.026 });
    k.limb(Y(0.292, 0.128), Y(0.030, 0.176), 0.020, 0.012, { k: 0.016 });
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.slab([s * 0.062, ch[1] + 0.206 - i * 0.050, ch[2] + 0.184], [0.030, 0.0062, 0.060], { cut: true, round: 0.004, k: 0.003, turn: turned(turnZ(s * 18), turnY(s * 26)) });
  });
  c.stiff('glare', { bone: 'chest', from: 0.05, seen: true }, (f) => {
    for (const s of [-1, 1]) {
      for (const [y, l] of [[0.190, 0.040], [0.152, 0.030]]) f.limb([[s * (0.094 - l), ch[1] + y - l * 0.42, ch[2] - 0.156], [s * (0.094 + l), ch[1] + y + l * 0.42, ch[2] - 0.142]], [0.0060, 0.0050], S.VEIN, { fine: 1, seg: 5, ends: 'open' });
      for (let i = 0; i < 3; i++) f.limb([[s * 0.034, ch[1] + 0.198 - i * 0.050, ch[2] + 0.186], [s * 0.088, ch[1] + 0.214 - i * 0.050, ch[2] + 0.166]], [0.0070, 0.0060], S.VEIN, { fine: 1, seg: 5, ends: 'open' });
    }
  });
  c.piece('breath', { stuff: S.VEIN, bones: 'chest', fine: 0.9, upto: 0.05 }, (k) => k.egg(Y(0.150, 0.098), [0.112, 0.136, 0.073], {}));
  both(rig, (q, side, s) => {
    const { down, out, turn: T } = caps(c, q, side, s, { stuff: H, all: [[-0.010, 0.104], [0.040, 0.092], [0.082, 0.080]], slit: true });
    c.piece('ember' + side, { stuff: S.VEIN, bones: 'arm' + side, fine: 0.9, upto: 0.05 }, (k) => k.egg(add(add(q.shoulder, down, -0.010), out, 0.036), [0.066, 0.056, 0.080], { turn: T }));
    const m = mix(q.elbow, q.wrist, 0.50), up = q.along.map((v) => -v), Q = [...cross(up, q.palm.map((v) => -v)), ...up, ...q.palm.map((v) => -v)];
    patch(c, 'bracer' + side, body, { stuff: H, bones: 'fore' + side, fine: 0.46, edge: 0.012, taper: 0.10 }, add(m, q.palm, -0.080), [0.062, 0.092, 0.080], 0.0165, Q);
    c.stiff('spur' + side, { bone: 'fore' + side, upto: 0.05, cell: 0.04 }, (f) => {
      const p = (a, b) => add(add(q.elbow, q.along, a), q.palm, -b);
      f.limb([p(0.110, 0.052), p(0.020, 0.080), p(-0.110, 0.092)], [[0.0200, 0.0090], [0.0130, 0.0090], [0.0010, 0.0010]], H, { fine: 4, seg: 10, side: q.thumb });
      f.limb([p(0.190, 0.064), p(0.120, 0.075), p(0.050, 0.079)], [0.0030, 0.0050, 0.0030], S.VEIN, { fine: 3, seg: 6 });
    });
    c.piece('hand' + side, { stuff: S.GLOVE, bones: 'hand' + side, fine: 0.44, most: 0.026, shy: 0.003 }, (k) => hand(k, q, side, { grip: side === 'R' ? 'trigger' : 'under', size: rig.hand / 0.165, fat: 0.0030 }));
    const L = 'thigh' + side, turn = turned(turnY(s * -14), turnZ(q.splay)), th = mix(q.hip, q.knee, 0.50), si = mix(q.knee, q.ankle, 0.46);
    patch(c, 'cuisse' + side, body, { stuff: H, bones: L, fine: 0.50, taper: 0.16, edge: 0.014 }, add(th, [s * 0.030, 0, -0.10]), [0.080, 0.110, 0.108], 0.0165, turn);
    patch(c, 'greave' + side, body, { stuff: H, bones: 'shin' + side, fine: 0.46, taper: 0.20, edge: 0.012 }, add(si, [0, 0.004, -0.080]), [0.060, 0.136, 0.094], 0.0175, turned(turnZ(q.splay)));
    c.piece('knee' + side, { stuff: H, bones: 'shin' + side, fine: 0.46, upto: 0.05 }, (k) => {
      k.slab(add(q.knee, [0, 0.016, -0.050]), [0.046, 0.050, 0.030], { round: 0.022, taper: 0.22, turn: turnZ(q.splay) });
      k.limb(add(q.knee, [0, 0.066, -0.064]), add(q.knee, [0, -0.030, -0.082]), 0.014, 0.012, { k: 0.014 });
    });
    c.stiff('lit' + side, { bone: 'shin' + side, cell: 0.05, seen: true }, (f) => f.limb([add(q.knee, [0, -0.060, -0.078]), add(mix(q.knee, q.ankle, 0.5), [0, 0, -0.074]), add(mix(q.knee, q.ankle, 0.72), [0, 0, -0.063])], [0.0044, 0.0060, 0.0036], S.VEIN, { fine: 3, seg: 6 }));
    // Two toes, in the same shell.
    const [ax, ay, az] = q.ankle, B = boot(side);
    c.piece('foot' + side, { stuff: H, bones: B, fine: 0.50 }, (k) => {
      k.limb([ax, ay + 0.050, az], [ax, ay - 0.020, az + 0.004], 0.049, 0.054, { bones: ['shin' + side, 'foot' + side] });
      k.limb([ax, 0.052, az + 0.026], [q.ball[0], 0.046, q.ball[2]], 0.050, 0.044, { wide: 1.0, deep: 1.16, front: [0, 1, 0], k: 0.026, bones: B });
      k.slab([ax, 0.084, mix(q.ankle, q.ball, 0.52)[2]], [0.040, 0.024, 0.062], { round: 0.018, k: 0.010, turn: turnX(-16), bones: ['foot' + side] });
      for (const w of [-1, 1]) k.limb([q.ball[0] + w * 0.028, 0.042, q.ball[2] + 0.006], [q.toe[0] + w * 0.036, 0.026, q.toe[2] - 0.012], 0.034, 0.018, { k: 0.006, bones: ['foot' + side, 'toe' + side] });
      k.slab([ax, 0.5, 0], [1, 0.5, 1], { keep: true, k: 0.005 });
      k.limb([ax - 0.2, 0.082, q.ball[2] + 0.030], [ax + 0.2, 0.082, q.ball[2] + 0.030], 0.0090, 0.0090, { cut: true, k: 0.004, front: [0, 1, 0] });
    });
  });
  c.stiff('gun', { bone: 'gun', seen: true }, needler);
  c.stiff('hoses', { bone: 'chest', upto: 0.05, cell: 0.05 }, (f) => { for (const s of [-1, 1]) f.limb([[s * 0.060, ch[1] + 0.190, ch[2] + 0.140], [s * 0.112, ch[1] + 0.286, ch[2] + 0.070], [s * 0.096, ch[1] + 0.290, ch[2] - 0.040], [s * 0.056, ch[1] + 0.230, ch[2] - 0.122]], [0.0110, 0.0115, 0.0115, 0.0100], S.JOINT, { fine: 5, seg: 9 }); });

  // One long shell for a head, and four eyes in it, or lamps.
  const helm = (k, less) => {
    k.egg(at(0, 0.034, 0.036), [0.0790 - less, 0.0800 - less, 0.1240 - less], {});
    k.egg(at(0, -0.024, -0.046), [0.0560 - less, 0.0640 - less, 0.0660 - less], { k: 0.034 });
  };
  c.piece('helm', { stuff: H, bones: ['head'], fine: 0.36, bare: true }, (k) => {
    helm(k, 0);
    k.chain([[...at(0, 0.088, -0.054), 0.012], [...at(0, 0.122, 0.030), 0.020], [...at(0, 0.128, 0.120), 0.018], [...at(0, 0.108, 0.196), 0.005]], { k: 0.024, wide: 0.72, front: [0, 1, 0] });
    for (const s of [-1, 1]) {
      k.chain([[...at(s * 0.058, 0.024, -0.058), 0.012], [...at(s * 0.084, 0.032, 0.030), 0.015], [...at(s * 0.080, 0.050, 0.112), 0.012], [...at(s * 0.066, 0.056, 0.168), 0.004]], { k: 0.014 });
      k.limb(at(s * 0.052, -0.056, -0.020), at(s * 0.022, -0.098, -0.090), 0.0180, 0.0110, { k: 0.012 });
      k.slab(at(s * 0.0360, 0.0100, -0.1000), [0.0230, 0.0056, 0.0400], { cut: true, round: 0.004, k: 0.003, turn: turned(turnZ(s * 20), turnY(s * -20)) });
      k.slab(at(s * 0.0290, -0.0160, -0.1060), [0.0160, 0.0042, 0.0400], { cut: true, round: 0.003, k: 0.003, turn: turned(turnZ(s * 26), turnY(s * -20)) });
      for (let i = 0; i < 3; i++) k.limb(at(s * 0.010, -0.050 - i * 0.012, -0.112), at(s * 0.034, -0.046 - i * 0.012, -0.096), 0.0032, 0.0030, { cut: true, k: 0.002 });
    }
    k.limb(at(0, 0.060, -0.094), at(0, -0.030, -0.120), 0.0060, 0.0090, { k: 0.010 });
  });
  c.piece('lamp', { stuff: S.EMBER, bones: 'head', fine: 0.8, upto: 0.08, bare: true }, (k) => helm(k, 0.0085));
  return c;
}

/** Their hunter. It has no eyes, and does not need any. */
export function stalker(rig) {
  const c = new Clay(rig), h = headOf(rig), at = headAt(h, 1), ch = rig.chest, pe = rig.pelvis, be = rig.belly, n = rig.neck, sh = rig.shoulder, A = S.ALIEN, H = S.SHELL;
  const cage = [0, ch[1] + 0.092, ch[2] - 0.010], girth = [0.120, 0.170, 0.110];
  c.piece('body', { stuff: A, bones: TRUNK, fine: 0.66, most: 0.034 }, (k) => {
    k.egg(cage, girth, {});
    k.limb([-sh[0] * 0.86, sh[1], sh[2]], [sh[0] * 0.86, sh[1], sh[2]], 0.044, 0.044, { k: 0.050, front: [0, 0, 1] });
    k.limb([0, n[1] - 0.060, n[2] + 0.012], [0, rig.head[1] + 0.020, rig.head[2] + 0.014], 0.050, 0.038, { k: 0.034, bones: NECK });
    k.limb([0, ch[1] + 0.010, ch[2] + 0.006], [0, be[1] - 0.030, be[2] + 0.010], 0.086, 0.060, { wide: 1.10, deep: 0.86, k: 0.040 });
    k.limb([0, be[1] - 0.030, be[2] + 0.010], [0, pe[1] - 0.006, pe[2]], 0.060, 0.086, { wide: 1.12, deep: 0.90, k: 0.030 });
    k.egg([0, pe[1] - 0.010, pe[2] + 0.006], [0.106, 0.074, 0.086], { k: 0.030 });
    // A keel like a bird's.
    k.chain([[0, ch[1] + 0.215, ch[2] - 0.078, 0.012], [0, ch[1] + 0.110, ch[2] - 0.140, 0.019], [0, ch[1] - 0.010, ch[2] - 0.110, 0.010]], { k: 0.030 });
    for (const s of [-1, 1]) {
      k.egg([s * 0.062, ch[1] + 0.150, ch[2] - 0.076], [0.074, 0.060, 0.034], { k: 0.022, turn: turned(turnZ(s * 18), turnY(s * -34)) });
      k.egg([s * sh[0] * 0.58, sh[1] - 0.044, sh[2] + 0.060], [0.052, 0.086, 0.022], { k: 0.024, turn: turnY(s * 22) });
      k.ball([s * 0.052, pe[1] - 0.046, pe[2] + 0.044], 0.056, { k: 0.036, bones: s < 0 ? leg('L') : leg('R') });
    }
    ribs(k, cage, girth, { n: 5, top: ch[1] + 0.120, step: 0.036, fall: 0.056, thick: 0.0075, to: 36 });
    limbs(k, rig, { arm: [0.050, 0.038, 0.030, 0.040, 0.022], leg: [0.080, 0.082, 0.046, 0.050, 0.028] });
    const a = rig.tail, b = rig.tailEnd, P = [];
    for (let i = 0; i <= 6; i++) { const t = i / 6; P.push([...add(mix(a, b, t), [0, Math.sin(t * Math.PI) * -0.060 + t * t * 0.02, 0]), 0.052 * (1 - t) ** 0.9 + 0.008]); }
    k.chain(P, { k: 0.034, bones: ['pelvis', 'tail'] });
  });
  c.stiff('fins', { bone: 'chest', upto: 0.08, cell: 0.05 }, (f) => {
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const y = ch[1] + 0.090 + i * 0.058, d = ch[2] + 0.086 - i * 0.012, l = 0.150 - Math.abs(i - 1) * 0.034; spike(f, [[s * (0.040 + i * 0.008), y, d - 0.020], [s * (0.062 + i * 0.010), y + l * 0.26, d + l * 0.52], [s * (0.070 + i * 0.012), y + l * 0.86, d + l * 0.96]], 0.0135, H, 9); }
  });
  c.stiff('veins', { bone: 'chest', upto: 0.05, cell: 0.05 }, (f) => { for (const s of [-1, 1]) f.limb([0.232, 0.150, 0.060, -0.010].map((y, i) => onEgg(cage, girth, s * [30, 46, 58, 62][i], ch[1] + y, 0.004)), [0.0030, 0.0046, 0.0046, 0.0024], S.VEIN, { fine: 4, seg: 6 }); });
  both(rig, (q, side, s) => {
    c.piece('hand' + side, { stuff: A, bones: 'hand' + side, fine: 0.40, most: 0.026 }, (k) => hand(k, q, side, { grip: 'claw', size: rig.hand / 0.165, fat: -0.0014, claws: 0.062 }));
    // What it kills with folds back along the arm.
    c.stiff('scythe' + side, { bone: 'fore' + side, upto: 0.08, cell: 0.05 }, (f) => {
      const back = unit(add([0, 0, 1], q.along, -q.along[2])), p = (a, b) => add(add(q.elbow, q.along, a), back, b);
      f.limb([p(0.300, 0.020), p(0.180, 0.052), p(0.020, 0.080), p(-0.170, 0.050)], [[0.0050, 0.0070], [0.0066, 0.0250], [0.0056, 0.0230], [0.0008, 0.0012]], H, { fine: 5, seg: 12, side: q.palm });
      f.limb([p(0.240, 0.030), p(0.160, 0.050), p(0.020, 0.074)], [0.0074, 0.0082, 0.0062], S.VEIN, { fine: 3, seg: 6 });
    });
    c.stiff('spur' + side, { bone: 'shin' + side, upto: 0.05, cell: 0.05 }, (f) => { spike(f, [add(q.knee, [0, 0.000, -0.034]), add(q.knee, [0, 0.030, -0.076]), add(q.knee, [0, 0.090, -0.104])], 0.0165, H); spike(f, [add(mix(q.knee, q.ankle, 0.90), [0, 0, 0.010]), add(q.ankle, [0, 0.030, 0.056]), add(q.ankle, [0, 0.086, 0.086])], 0.0145, H); });
  });
  talons(c, rig, { stuff: A, ankle: 0.030, thick: 0.028, claw: 0.058, wide: 0.046, toes: 3, heel: false, fine: 0.56 });
  c.stiff('barb', { bone: 'tail', upto: 0.05, cell: 0.05 }, (f) => {
    const a = rig.tail, b = rig.tailEnd, d = unit(sub(b, a));
    f.limb([add(b, d, -0.060), add(b, d, 0.030), add(add(b, d, 0.120), [0, 0.030, 0]), add(add(b, d, 0.230), [0, 0.090, 0])], [[0.0120, 0.0120], [0.0070, 0.0280], [0.0055, 0.0220], [0.0008, 0.0012]], H, { fine: 5, seg: 12, side: [1, 0, 0] });
  });

  // A wedge of a head, and at the back of it whatever it hears with.
  c.piece('head', { stuff: A, bones: NECK, fine: 0.34, bare: true }, (k) => {
    const B = { bones: ['head'] };
    k.chain([[...at(0, -0.020, -0.104), 0.0240], [...at(0, 0.000, -0.060), 0.0420], [...at(0, 0.026, 0.000), 0.0610], [...at(0, 0.052, 0.070), 0.0540], [...at(0, 0.080, 0.150), 0.0300], [...at(0, 0.098, 0.214), 0.0100]], { wide: 1.06, deep: 0.94, front: [0, 1, 0], ...B });
    k.limb(at(0, -0.020, 0.030), add(n, [0, 0.010, 0.020]), 0.042, 0.050, { k: 0.026, bones: NECK });
    for (const s of [-1, 1]) {
      k.chain([[...at(s * 0.020, 0.018, -0.092), 0.0085], [...at(s * 0.052, 0.040, -0.020), 0.0130], [...at(s * 0.062, 0.072, 0.070), 0.0130], [...at(s * 0.056, 0.116, 0.170), 0.0040]], { k: 0.012, ...B });
      // Mandibles.
      k.chain([[...at(s * 0.046, -0.030, -0.010), 0.0150], [...at(s * 0.052, -0.070, -0.050), 0.0125], [...at(s * 0.030, -0.092, -0.104), 0.0090], [...at(s * 0.010, -0.086, -0.138), 0.0026]], { k: 0.012, ...B });
      k.limb(at(s * 0.0500, 0.012, -0.050), at(s * 0.0700, 0.030, 0.030), 0.0070, 0.0060, { cut: true, k: 0.004 });
    }
    k.egg(at(0, -0.056, -0.070), [0.0220, 0.0180, 0.0520], { cut: true, k: 0.008 });
  });
  c.piece('throat', { stuff: S.MOUTH, bones: 'head', fine: 0.6, upto: 0.05, bare: true }, (k) => k.limb(at(0, -0.040, -0.070), at(0, -0.050, 0.000), 0.0190, 0.0300, {}));
  c.stiff('sense', { bone: 'head', upto: 0.08, cell: 0.05, seen: true }, (f) => {
    for (const s of [-1, 1]) f.limb([at(s * 0.0350, 0.010, -0.074), at(s * 0.0520, 0.016, -0.040), at(s * 0.0630, 0.028, 0.010), at(s * 0.0600, 0.046, 0.060)], [0.0026, 0.0044, 0.0046, 0.0020], S.EMBER, { fine: 4, seg: 6 });
  });
  c.stiff('teeth', { bone: 'head', upto: 0.05, cell: 0.04, seen: true }, (f) => teeth(f, at, { n: 9, y: -0.036, up: -1, long: 0.016, z0: -0.066, deep: 0.046, wide: 0.020, r: 0.0034, eye: 0.5 }));
  return c;
}
