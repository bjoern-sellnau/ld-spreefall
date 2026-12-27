// Who lives here: four people one might meet in any street of this city, in
// what they put on this morning. Who of them is which, the colour of his coat
// and of his hair and how large he is come from the numbers the game gave him
// (src/game/soldiers.js), so that a street of them is not four people.

import { Clay } from './sculpt.js';
import { STUFF as S, EYES, headOf } from './rigs.js';
import { add, both, boots, hand, jacket, mix, neck, patch, skull, trousers, turnX, turnY, turnZ, turned } from './tailor.js';

/** A face and the two eyes in it, and the neck down to the collar. */
export function face(c, rig, h, o = {}) {
  const z = o.size ?? 1;
  const head = c.piece('head', { stuff: S.SKIN, bones: 'head', fine: 0.36, shy: 0.004 }, (k) => {
    skull(k, h, o);
    for (const f of k.forms) f.bones = 'head';
    neck(k, rig, { fat: o.neck ?? -0.003, k: 0.030 * z });
  });
  c.stiff('eyes', { bone: 'head', upto: 0.05 }, (f) => {
    for (const s of [-1, 1]) f.icosphere(h[0] + s * EYES[0] * z, h[1] + EYES[1] * z, h[2] + EYES[2] * z, 0.0124 * z, 12, 9, S.EYE);
  });
  // The lids, open as far as one opens them in the street.
  c.piece('lids', { stuff: S.SKIN, bones: 'head', fine: 0.15, upto: 0.03, shy: 0.002 }, (k) => {
    for (const s of [-1, 1]) {
      const at = (x, y, d) => [h[0] + s * (EYES[0] + x) * z, h[1] + (EYES[1] + y) * z, h[2] + (EYES[2] + d) * z];
      k.ball(at(0, 0, 0), 0.0143 * z, {});
      k.egg(at(0.0008, -0.0008, -0.0130), [0.0128 * z, (0.0050 + (o.f ?? 0) * 0.0007) * z, 0.0115 * z], { cut: true, k: 0.0015 * z, turn: turnZ(s * 5) });
      k.limb(at(-0.0115, 0.0052, -0.0118), at(0.0125, 0.0058, -0.0095), 0.0022 * z, 0.0022 * z, { k: 0.003 * z, front: [0, 0, 1] });
    }
  });
  return head;
}

/** Bare hands, out of the sleeves. */
function hands(c, rig, o = {}) {
  both(rig, (q, side) => c.piece('hand' + side, { stuff: S.SKIN, fine: 0.42, most: 0.024, bones: 'hand' + side, shy: 0.003 }, (k) => {
    hand(k, q, side, { grip: 'loose', ...o });
    k.limb(add(q.wrist, q.along, -0.050), add(q.wrist, q.along, 0.004), 0.0265 * (o.size ?? 1), 0.0245 * (o.size ?? 1), { k: 0.008, wide: 1.10, bones: ['fore' + side, 'hand' + side] });
  }));
  // What one looks at while walking, in the right hand. The shader leaves it
  // away from whoever has it in his pocket.
  c.stiff('phone', { bone: 'handR', seen: true, upto: 0.05 }, (f) => {
    const q = rig.R, at = add(add(add(q.wrist, q.along, 0.098), q.palm, 0.026), q.thumb, 0.004);
    f.along(at, q.thumb, q.along, () => f.box(0, 0, 0, 0.073, 0.150, 0.0085, S.PHONE, 0, 0.003));
  });
}

/** Where hair does not grow: the face, the ears and below. */
function hairline(k, h, z, low, o = {}) {
  k.egg([h[0], h[1] - 0.040 * z, h[2] - 0.086 * z], [(o.wide ?? 0.075) * z, (o.high ?? 0.113) * z, 0.084 * z], { cut: true, k: 0.010 * z });
  if (o.ears !== false) for (const s of [-1, 1]) k.egg([h[0] + s * 0.086 * z, h[1] - 0.012 * z, h[2] + 0.010 * z], [0.024 * z, 0.042 * z, 0.029 * z], { cut: true, k: 0.007 * z });
  k.slab([h[0], h[1] + (low + 0.4) * z, h[2]], [0.5, 0.4 * z, 0.5], { keep: true, k: 0.010 * z });
  // Before the ear it ends higher than behind it.
  if (o.shaved !== false) k.slab([h[0], h[1] - 0.226 * z, h[2] - 0.100 * z], [0.5, 0.2 * z, 0.114 * z], { cut: true, k: 0.006 * z });
}

/** Cut short, with more of it on top. */
function shortHair(c, h, head, o = {}) {
  c.piece('hair', { stuff: S.HAIR, bones: 'head', fine: 0.42, shy: 0.004 }, (k) => {
    k.coat(head, o.thick ?? 0.0085);
    k.egg([0, h[1] + 0.052, h[2] + 0.008], [0.0800, 0.0790, 0.1020], { k: 0.016 });
    k.limb([-0.030, h[1] + 0.112, h[2] - 0.062], [0.046, h[1] + 0.104, h[2] - 0.066], 0.022, 0.018, { k: 0.026 });
    hairline(k, h, 1, -0.066);
    k.folds([0, h[1] + 0.090, h[2] - 0.010], 0.15, 0.0030, 0.021, [0.9, 0.1, 0.45], { lean: 0.4 });
  });
}

function jacketMan(rig) {
  const c = new Clay(rig), h = headOf(rig);
  trousers(c, rig, { stuff: S.DENIM, loose: 0.002, end: 0.066, cuff: 0.064, waistAt: 0.050, folds: 1.1 });
  boots(c, rig, { high: 0.125, fat: 0.002 });
  const coat = jacket(c, rig, { loose: 0.012, hem: 0.900, hips: 0.164, waist: 0.138, cuff: 0.036, folds: 1.15, collar: true });
  // What it ends in: a knitted band below and one at each cuff.
  patch(c, 'band', coat, { stuff: S.KNIT, bones: ['pelvis', 'belly'] }, [0, 0.925, 0], [0.30, 0.027, 0.5], 0.0045);
  both(rig, (q, side, s) => {
    c.piece('cuff' + side, { stuff: S.KNIT, bones: ['fore' + side, 'hand' + side], fine: 0.55, upto: 0.05 }, (k) => k.limb(mix(q.elbow, q.wrist, 0.86), mix(q.elbow, q.wrist, 0.99), 0.0415, 0.0365, { k: 0.004 }));
    patch(c, 'pocket' + side, coat, { stuff: S.CLOTH, bones: ['belly', 'pelvis'], fine: 0.45, upto: 0.03 }, [s * 0.094, 1.030, -0.15], [0.011, 0.070, 0.10], 0.0060, turnZ(s * 18));
  });
  const head = face(c, rig, h);
  shortHair(c, h, head);
  hands(c, rig);
  return c;
}

function woman(rig) {
  const c = new Clay(rig), h = headOf(rig), z = 0.95, n = rig.neck;
  trousers(c, rig, { stuff: S.DENIM, loose: -0.012, hips: 0.168, end: 0.215, cuff: 0.052, folds: 0.55, waistAt: 0.050, tucked: true, top: 0.64 });
  boots(c, rig, { high: 0.235, fat: -0.006 });
  // A coat to the knee with a belt round it.
  const coat = jacket(c, rig, { loose: 0.002, broad: 0.94, bust: 0.016, waist: 0.106, hips: 0.160, hem: 0.500, skirt: 0.188, long: true, cuff: 0.034, folds: 0.9 });
  coat.slab([0, 0.585, 0.18], [0.006, 0.20, 0.12], { cut: true, k: 0.012 });
  c.piece('belt', { stuff: S.LEGS, bones: ['belly', 'pelvis'], fine: 0.7, upto: 0.05 }, (k) => {
    k.coat(coat, 0.008);
    k.slab([0, 1.028, 0], [0.26, 0.021, 0.5], { keep: true, round: 0.005, k: 0.003 });
  });
  // The collar stands up behind and lies open before.
  c.piece('collar', { stuff: S.CLOTH, bones: ['chest', 'neck'], fine: 0.6, upto: 0.05 }, (k) => {
    k.ring([0, n[1] + 0.012, n[2] - 0.002], 0.063, 0.011, { tall: 2.7, deep: 1.10, k: 0.012 });
  });
  for (const s of [-1, 1]) patch(c, 'lapel' + s, coat, { stuff: S.CLOTH, bones: ['chest', 'neck'], taper: 0.45 }, [s * 0.050, n[1] - 0.105, -0.16], [0.030, 0.088, 0.13], 0.0085, turnZ(s * -20));
  patch(c, 'edge', coat, { stuff: S.CLOTH, bones: ['belly', 'pelvis', 'chest', 'thighL', 'thighR'], fine: 0.5 }, [0.030, 0.930, -0.20], [0.030, 0.415, 0.19], 0.0050);
  c.piece('scarf', { stuff: S.SCARF, bones: ['chest', 'neck'], fine: 0.6, upto: 0.05 }, (k) => {
    k.ring([0, n[1] + 0.022, n[2] - 0.010], 0.051, 0.021, { tall: 1.25, deep: 1.12, turn: turnX(12) });
    k.ring([0.004, n[1] - 0.004, n[2] - 0.022], 0.050, 0.020, { tall: 1.2, deep: 1.25, turn: turnX(20), k: 0.006 });
    k.folds([0, n[1], n[2] - 0.05], 0.13, 0.0045, 0.024, [0.35, 1, 0.1], { lean: 0.8 });
  });
  const head = face(c, rig, h, { f: 1, size: z, neck: -0.011 });
  c.piece('hair', { stuff: S.HAIR, bones: ['head', 'neck', 'chest'], fine: 0.5, shy: 0.004 }, (k) => {
    k.coat(head, 0.013);
    k.egg([0, h[1] + 0.046 * z, h[2] + 0.014], [0.0855 * z, 0.0880 * z, 0.1050 * z], { k: 0.018, bones: 'head' });
    for (const s of [-1, 1]) k.chain([[s * 0.066 * z, h[1] + 0.010, h[2] + 0.018, 0.031], [s * 0.074, h[1] - 0.095, h[2] + 0.026, 0.030], [s * 0.080, h[1] - 0.205, h[2] + 0.034, 0.022]], { deep: 1.75, k: 0.030 });
    k.chain([[0, h[1] + 0.010, h[2] + 0.062, 0.050], [0, h[1] - 0.120, h[2] + 0.066, 0.044], [0, h[1] - 0.235, h[2] + 0.092, 0.036]], { wide: 1.85, deep: 0.72, k: 0.030 });
    // Parted on one side, and tucked behind the ear there.
    hairline(k, h, z, -0.300, { ears: false, wide: 0.071, high: 0.108, shaved: false });
    k.limb([0.022, h[1] + 0.142, h[2] - 0.085], [0.022, h[1] + 0.152, h[2] + 0.050], 0.0050, 0.0040, { cut: true, k: 0.012 });
    k.folds([0, h[1] - 0.110, h[2] + 0.050], 0.23, 0.0042, 0.027, [1, 0.12, 0.35], { lean: 0.5 });
  });
  hands(c, rig, { size: 0.90 });
  // Her bag, on a strap over the other shoulder.
  c.piece('bag', { stuff: S.BAG, bones: ['pelvis', 'belly'], fine: 0.7, upto: 0.08 }, (k) => {
    k.slab([-0.236, 0.890, 0.030], [0.036, 0.098, 0.118], { round: 0.024, taper: -0.12 });
    k.slab([-0.246, 0.940, 0.030], [0.031, 0.056, 0.121], { round: 0.018, k: 0.003 });
  });
  c.piece('strap', { stuff: S.BAG, bones: ['chest', 'belly', 'pelvis', 'collarR'], fine: 0.5, upto: 0.05 }, (k) => {
    k.coat(coat, 0.0065);
    k.slab([0.010, 1.230, 0], [0.013, 0.36, 0.5], { keep: true, round: 0.004, k: 0.003, turn: turnZ(-30) });
    k.slab([0, 1.45, 0], [0.5, 0.54, 0.5], { keep: true, k: 0.003 });
  });
  return c;
}

function hoodieKid(rig) {
  const c = new Clay(rig), h = headOf(rig), n = rig.neck;
  trousers(c, rig, { stuff: S.DENIM, loose: 0.011, end: 0.074, cuff: 0.058, waistAt: 0.045, folds: 1.5 });
  boots(c, rig, { high: 0.135, fat: 0.006, stuff: S.BOOT });
  const top = jacket(c, rig, { loose: 0.019, hem: 0.875, hips: 0.162, waist: 0.142, cuff: 0.034, folds: 1.5 });
  // One pocket for both hands, and a hood that lies on the back.
  patch(c, 'pocket', top, { stuff: S.CLOTH, bones: ['belly', 'pelvis'], fine: 0.7, taper: -0.24 }, [0, 1.000, -0.20], [0.112, 0.074, 0.14], 0.0110);
  patch(c, 'band', top, { stuff: S.CLOTH, bones: ['belly', 'pelvis'] }, [0, 0.898, 0], [0.30, 0.024, 0.5], 0.0050);
  c.piece('hood', { stuff: S.CLOTH, bones: ['chest', 'neck'], fine: 0.7 }, (k) => {
    k.ring([0, n[1] + 0.004, n[2] + 0.002], 0.077, 0.026, { tall: 1.35, deep: 1.16, turn: turnX(-20) });
    k.egg([0, n[1] - 0.045, n[2] + 0.092], [0.098, 0.098, 0.048], { k: 0.035, turn: turnX(-14) });
    k.egg([0, n[1] + 0.050, n[2] + 0.060], [0.060, 0.050, 0.046], { cut: true, k: 0.03 });
    k.folds([0, n[1] - 0.03, n[2] + 0.12], 0.15, 0.0055, 0.046, [0.25, 1, 0.2], { start: 1 });
  });
  for (const s of [-1, 1]) c.piece('cord' + s, { stuff: S.SCARF, bones: 'chest', fine: 0.3, upto: 0.03 }, (k) => k.chain([[s * 0.030, n[1] - 0.030, n[2] - 0.112, 0.0045], [s * 0.034, n[1] - 0.110, n[2] - 0.147, 0.0042], [s * 0.033, n[1] - 0.205, n[2] - 0.160, 0.0055]]));
  c.piece('bag', { stuff: S.BAG, bones: ['chest', 'belly'], fine: 0.85, upto: 0.08 }, (k) => {
    k.slab([0, 1.285, 0.196], [0.142, 0.205, 0.066], { round: 0.055, taper: -0.10 });
    k.slab([0, 1.205, 0.262], [0.112, 0.092, 0.030], { round: 0.026, k: 0.006 });
    k.ring([0, 1.498, 0.176], 0.026, 0.0065, { turn: turnX(90), k: 0.003 });
    k.folds([0, 1.30, 0.26], 0.20, 0.0035, 0.075, [0.2, 1, 0]);
  });
  c.piece('straps', { stuff: S.BAG, bones: ['chest', 'collarL', 'collarR', 'belly'], fine: 0.6, upto: 0.05 }, (k) => {
    k.coat(top, 0.010);
    k.slab([0, 1.36, 0], [0.128, 0.155, 0.4], { keep: true, k: 0.004 });
    k.slab([0, 1.36, 0], [0.080, 0.4, 0.5], { cut: true, k: 0.004 });
  });
  const head = face(c, rig, h, { neck: -0.006 });
  c.piece('hair', { stuff: S.HAIR, bones: 'head', fine: 0.42, shy: 0.004 }, (k) => {
    k.coat(head, 0.010);
    hairline(k, h, 1, -0.070);
    k.folds([0, h[1] - 0.01, h[2] + 0.08], 0.12, 0.0030, 0.018, [1, 0.2, 0], { lean: 0.4 });
  });
  // A cap, and its peak.
  c.piece('cap', { stuff: S.SCARF, bones: 'head', fine: 0.5 }, (k) => {
    k.egg([0, h[1] + 0.046, h[2] + 0.010], [0.0920, 0.0900, 0.1140], {});
    k.slab([0, h[1] + 0.058 + 0.2, h[2]], [0.3, 0.2, 0.3], { keep: true, k: 0.005, turn: turnX(6) });
    k.slab([0, h[1] + 0.060, h[2] - 0.138], [0.070, 0.0055, 0.052], { round: 0.005, bow: 0, k: 0.012, turn: turnX(-10) });
    k.ball([0, h[1] + 0.136, h[2] + 0.010], 0.009, { k: 0.003 });
  });
  hands(c, rig);
  return c;
}

function elder(rig) {
  const c = new Clay(rig), h = headOf(rig), n = rig.neck;
  trousers(c, rig, { stuff: S.LEGS, loose: 0.006, end: 0.062, cuff: 0.064, folds: 0.9, top: 0.600 });
  boots(c, rig, { high: 0.120, fat: 0.001 });
  const coat = jacket(c, rig, { loose: 0.017, waist: 0.148, hips: 0.160, hem: 0.560, skirt: 0.184, long: true, cuff: 0.040, folds: 0.9 });
  coat.slab([0, 0.640, 0.18], [0.006, 0.20, 0.13], { cut: true, k: 0.012 });
  c.piece('lapels', { stuff: S.CLOTH, bones: ['chest', 'neck'], fine: 0.6, upto: 0.05 }, (k) => {
    k.ring([0, n[1] + 0.012, n[2] - 0.004], 0.076, 0.012, { tall: 2.2, deep: 1.10, k: 0.012, turn: turnX(8) });
  });
  for (const s of [-1, 1]) patch(c, 'lapel' + s, coat, { stuff: S.CLOTH, bones: ['chest', 'neck'], taper: 0.50 }, [s * 0.056, n[1] - 0.130, -0.18], [0.033, 0.110, 0.15], 0.0090, turnZ(s * -18));
  patch(c, 'edge', coat, { stuff: S.CLOTH, bones: ['belly', 'pelvis', 'chest', 'thighL', 'thighR'], fine: 0.5 }, [0.036, 0.930, -0.22], [0.036, 0.365, 0.20], 0.0055);
  c.piece('scarf', { stuff: S.SCARF, bones: ['chest', 'neck'], fine: 0.6, upto: 0.05 }, (k) => {
    k.ring([0, n[1] + 0.024, n[2] - 0.010], 0.060, 0.020, { tall: 1.35, deep: 1.10, turn: turnX(10) });
    k.limb([0.010, n[1] - 0.030, n[2] - 0.112], [0.026, n[1] - 0.225, n[2] - 0.170], 0.022, 0.026, { wide: 1.5, deep: 0.55, k: 0.018 });
    k.limb([-0.006, n[1] - 0.030, n[2] - 0.108], [-0.028, n[1] - 0.190, n[2] - 0.166], 0.021, 0.025, { wide: 1.5, deep: 0.55, k: 0.014 });
    k.folds([0, n[1], n[2] - 0.04], 0.12, 0.0040, 0.023, [0.3, 1, 0], { lean: 0.8 });
  });
  const head = face(c, rig, h);
  c.piece('hair', { stuff: S.HAIR, bones: 'head', fine: 0.42, shy: 0.004 }, (k) => {
    k.coat(head, 0.007);
    hairline(k, h, 1, -0.060, { shaved: false });
    k.folds([0, h[1] - 0.01, h[2] + 0.08], 0.12, 0.0026, 0.016, [1, 0.2, 0], { lean: 0.4 });
  });
  c.piece('beard', { stuff: S.HAIR, bones: 'head', fine: 0.34, shy: 0.003, upto: 0.05 }, (k) => {
    k.coat(head, 0.0075);
    k.egg([0, h[1] - 0.082, h[2] - 0.044], [0.072, 0.050, 0.072], { keep: true, k: 0.012 });
    // The mouth is left free, and the lip above it is not.
    k.egg([0, h[1] - 0.0655, h[2] - 0.106], [0.023, 0.0085, 0.030], { cut: true, k: 0.005 });
    k.egg([0, h[1] - 0.012, h[2] - 0.100], [0.090, 0.034, 0.060], { cut: true, k: 0.008 });
    k.folds([0, h[1] - 0.10, h[2] - 0.06], 0.09, 0.0022, 0.012, [1, 0.1, 0.2], { lean: 0.5 });
  });
  // Flat, and pulled forward over its peak.
  c.piece('cap', { stuff: S.BAG, bones: 'head', fine: 0.5 }, (k) => {
    k.egg([0, h[1] + 0.076, h[2] + 0.004], [0.1020, 0.0480, 0.1270], { turn: turnX(9) });
    k.egg([0, h[1] + 0.058, h[2] + 0.024], [0.0960, 0.0720, 0.1090], { k: 0.02 });
    k.slab([0, h[1] + 0.046, h[2] - 0.118], [0.058, 0.0055, 0.030], { round: 0.005, k: 0.012, turn: turnX(-16) });
    k.slab([0, h[1] + 0.042 + 0.2, h[2]], [0.3, 0.2, 0.3], { keep: true, k: 0.004, turn: turnX(6) });
  });
  c.stiff('glasses', { bone: 'head', upto: 0.03 }, (f) => {
    const y = h[1] + 0.002, z = h[2] - 0.103;
    for (const s of [-1, 1]) {
      const rim = [];
      for (let i = 0; i <= 14; i++) { const a = i / 14 * Math.PI * 2; rim.push([s * 0.0325 + Math.cos(a) * 0.0205, y + Math.sin(a) * 0.0165, z]); }
      f.limb(rim, rim.map(() => 0.0014), S.GUN, { fine: 1, seg: 5, side: [0, 0, 1] });
      f.limb([[s * 0.0530, y + 0.004, z], [s * 0.0790, y + 0.008, h[2] - 0.030], [s * 0.0860, y + 0.004, h[2] + 0.018]], [0.0014, 0.0014, 0.0014], S.GUN, { fine: 1, seg: 5 });
    }
    f.limb([[-0.0125, y + 0.003, z], [0, y + 0.006, z - 0.002], [0.0125, y + 0.003, z]], [0.0014, 0.0014, 0.0014], S.GUN, { fine: 1, seg: 5 });
  });
  hands(c, rig);
  return c;
}

export const PASSER_SHAPES = { jacket: jacketMan, woman, hoodie: hoodieKid, elder };
