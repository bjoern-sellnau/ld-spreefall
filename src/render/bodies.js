// Who is out there: what they are made of, in the shape they are made in.
//
// Everybody faces negative z with his feet at nought, legs straight and apart
// and arms held away from him, because that is the pose in which nothing
// touches anything else. How he then stands, walks and falls is in
// src/render/motion.js, which moves the bones this file gives him, and what
// his cloth, his steel and his hide look like is in src/shaders/people.js.
//
// The bones in them are in src/render/rigs.js. The militia keep to what the
// game has said of them since they first walked: nobody's army, no insignia,
// no nation and no faces.

import { Clay } from './sculpt.js';
import { PASSER_SHAPES } from './passers.js';
import { BRUTE_HORNS, TYRANT_HORNS, brute, ghoul, grunt, stalker, tyrant } from './monsters.js';
import { machine, skeleton } from './steel.js';
import { STUFF as S, SHAPES, LEVELS, rigOf, headOf } from './rigs.js';
import { NECK, add, both, boots, hand, jacket, neck, skull, thighAt, trousers, turnX, turnY, turnZ, turned } from './tailor.js';

// --- the militia -----------------------------------------------------------

/**
 * A rifle, a plain one, in its own axes: the muzzle to negative z, the grip
 * where the hand is, at nought. Where its shots leave it is RIFLE in
 * src/render/rigs.js.
 */
export function rifle(f) {
  const G = S.GUN, P = S.POLY;
  f.box(0, 0.052, -0.070, 0.040, 0.058, 0.250, G, 0, 0.005);           // the receiver
  f.box(0, 0.088, -0.080, 0.030, 0.018, 0.230, G, 0, 0.004);           // its cover
  f.box(0, 0.052, -0.300, 0.046, 0.052, 0.210, P, 0, 0.010);           // the handguard
  f.box(0, 0.084, -0.300, 0.026, 0.020, 0.190, P, 0, 0.006);
  f.cylinder(0, 0.056, -0.595, 0.0092, 0.0084, 0.200, 10, G, 'z');     // the barrel
  f.cylinder(0, 0.056, -0.640, 0.0125, 0.0125, 0.054, 10, G, 'z');     // what is on the end of it
  f.box(0, 0.086, -0.520, 0.008, 0.044, 0.012, G, 0, 0.002);           // the foresight
  f.box(0, 0.110, -0.030, 0.026, 0.030, 0.070, G, 0, 0.005);           // a sight on top
  f.box(0, 0.128, -0.040, 0.032, 0.028, 0.030, G, 0, 0.005);
  f.box(0, -0.030, 0.018, 0.027, 0.092, 0.040, P, 0, 0.009);           // the grip
  f.box(0, 0.010, -0.028, 0.008, 0.006, 0.050, G, 0, 0.001);           // the guard of the trigger
  // A curved magazine, in three goes.
  f.box(0, -0.008, -0.102, 0.024, 0.080, 0.056, G, 0, 0.005);
  f.box(0, -0.070, -0.112, 0.023, 0.062, 0.054, G, 0, 0.005);
  f.box(0, -0.118, -0.128, 0.022, 0.048, 0.052, G, 0, 0.005);
  f.box(0, 0.050, 0.120, 0.024, 0.030, 0.150, G, 0, 0.006);            // and the stock
  f.box(0, 0.028, 0.222, 0.032, 0.098, 0.070, P, 0, 0.011);
  f.box(0, 0.026, 0.262, 0.030, 0.108, 0.012, S.SOLE, 0, 0.004);
}

function soldier(rig) {
  const c = new Clay(rig), h = headOf(rig);
  c.stiff('rifle', { bone: 'gun', seen: true }, rifle);
  const legs = trousers(c, rig, { loose: 0.008, tucked: true, pockets: true, end: 0.235 });
  boots(c, rig, { fat: 0.001, high: 0.25 });
  const shirt = jacket(c, rig, { loose: 0.005, hem: 0.985, skirt: 0.130, cuff: 0.034, collar: true });

  // The plates: one before him, one behind, and what holds them round him.
  const vest = (name, o, make) => c.piece(name, { stuff: S.WEB, bones: 'chest', fine: 0.8, ...o }, make);
  vest('front plate', {}, (k) => {
    k.slab([0, 1.300, -0.128], [0.142, 0.152, 0.024], { round: 0.018, bow: 0.30, taper: -0.10, turn: turnY(180) });
    k.slab([0, 1.402, -0.118], [0.088, 0.052, 0.023], { round: 0.016, bow: 0.30, k: 0.018, turn: turnY(180) });
  });
  vest('back plate', {}, (k) => {
    k.slab([0, 1.306, 0.140], [0.145, 0.160, 0.024], { round: 0.018, bow: 0.34 });
    k.slab([0, 1.412, 0.130], [0.092, 0.050, 0.023], { round: 0.016, bow: 0.34, k: 0.018 });
  });
  vest('girdle', { bones: ['belly', 'chest'], upto: 0.05 }, (k) => {
    k.coat(shirt, 0.013);
    k.slab([0, 1.215, 0], [0.4, 0.072, 0.4], { keep: true, round: 0.008, k: 0.006 });
    both(rig, (q) => k.limb(q.shoulder, q.elbow, 0.085, 0.10, { cut: true, k: 0.01 }));
  });
  vest('braces', { bones: ['chest', 'collarL', 'collarR'], fine: 0.6, upto: 0.05 }, (k) => {
    k.coat(shirt, 0.012);
    k.slab([0, 1.46, 0.01], [0.128, 0.09, 0.4], { keep: true, k: 0.005 });
    k.slab([0, 1.46, 0.01], [0.074, 0.2, 0.5], { cut: true, k: 0.005 });
  });
  // Three magazines before him, in their pouches, and what else one has.
  for (const x of [-1, 0, 1]) {
    vest('pouch' + x, { fine: 0.7, upto: 0.05 }, (k) => {
      const t = turnY(180 - x * 17), z = -0.172 + Math.abs(x) * 0.013;
      k.slab([x * 0.088, 1.215, z], [0.038, 0.074, 0.022], { round: 0.011, turn: t });
      k.slab([x * 0.088, 1.274, z - 0.002], [0.039, 0.024, 0.025], { round: 0.009, k: 0.003, turn: t });
    });
  }
  vest('chest pouch', { fine: 0.7, upto: 0.03 }, (k) => k.slab([-0.040, 1.372, -0.156], [0.072, 0.046, 0.016], { round: 0.010, turn: turnY(180) }));
  vest('radio', { fine: 0.6, upto: 0.03, stuff: S.POLY }, (k) => {
    k.slab([-0.122, 1.352, -0.126], [0.024, 0.066, 0.019], { round: 0.007, turn: turnY(158) });
    k.ball([-0.116, 1.424, -0.128], 0.0085, { k: 0.002 });
  });
  c.stiff('antenna', { bone: 'chest', upto: 0.03 }, (f) => {
    f.cylinder(-0.136, 1.400, -0.114, 0.0052, 0.0036, 0.150, 6, S.POLY, 'y');
  });
  // A belt, with a pouch behind on the right and a pistol under it.
  c.piece('belt', { stuff: S.WEB, bones: ['pelvis', 'belly'], fine: 0.7, upto: 0.05 }, (k) => {
    k.coat(legs, 0.009);
    k.slab([0, 1.000, 0], [0.5, 0.024, 0.5], { keep: true, round: 0.004, k: 0.004 });
  });
  vest('holster', { bones: 'thighR', fine: 0.7, upto: 0.04, stuff: S.POLY }, (k) => {
    const on = thighAt(rig.R, 1), z = rig.R.splay + 2;
    k.slab(on(0.800, 0.106, -0.014), [0.017, 0.082, 0.036], { round: 0.009, taper: 0.18, turn: turned(turnX(8), turnZ(z)) });
    k.slab(on(0.900, 0.109, 0.006), [0.013, 0.045, 0.026], { round: 0.007, k: 0.004, turn: turned(turnX(-14), turnZ(z)) });
  });
  vest('first aid', { bones: ['pelvis', 'belly'], fine: 0.7, upto: 0.05 }, (k) => k.slab([-0.176, 0.958, 0.040], [0.028, 0.062, 0.050], { round: 0.014, turn: turnY(-14) }));
  vest('dump pouch', { bones: ['pelvis', 'belly'], fine: 0.7, upto: 0.05 }, (k) => k.slab([0.118, 0.950, 0.128], [0.052, 0.058, 0.026], { round: 0.017, turn: turnY(32) }));
  both(rig, (q, side, s) => {
    vest('kneepad' + side, { bones: 'shin' + side, fine: 0.7, stuff: S.SHELL, upto: 0.05 }, (k) => {
      k.slab([q.knee[0], q.knee[1] - 0.006, q.knee[2] - 0.076], [0.052, 0.072, 0.012], { round: 0.010, bow: 0.070, turn: turned(turnY(180), turnZ(q.splay)) });
    });
    void s;
  });

  // Gloves, one for the grip and one for the handguard.
  both(rig, (q, side) => c.piece('glove' + side, { stuff: S.GLOVE, fine: 0.44, most: 0.024, bones: 'hand' + side, shy: 0.003 }, (k) => {
    hand(k, q, side, { grip: side === 'R' ? 'trigger' : 'under', fat: 0.0016 });
    k.limb(add(q.wrist, q.along, -0.046), add(q.wrist, q.along, 0.004), 0.0330, 0.0295, { k: 0.006, wide: 1.06, bones: ['fore' + side, 'hand' + side] });
  }));

  // The head: a hood of wool with nothing of him to be seen, goggles, a helmet.
  c.piece('hood', { stuff: S.KNIT, bones: NECK, fine: 0.5 }, (k) => {
    skull(k, h, { ears: false, lips: false });
    neck(k, rig, { fat: 0.006, k: 0.03 });
    for (const f of k.forms) if (!f.bones) f.bones = NECK;
  });
  c.piece('goggles', { stuff: S.LENS, bones: 'head', fine: 0.42 }, (k) => {
    k.slab([0, h[1] + 0.006, h[2] - 0.108], [0.066, 0.0265, 0.013], { round: 0.012, bow: 0.092, turn: turnY(180) });
    k.ball([0, h[1] - 0.026, h[2] - 0.118], 0.017, { cut: true, k: 0.008 });
  });
  c.piece('goggle frame', { stuff: S.SHELL, bones: 'head', fine: 0.42, upto: 0.03 }, (k) => {
    k.slab([0, h[1] + 0.006, h[2] - 0.100], [0.073, 0.0325, 0.0125], { round: 0.012, bow: 0.092, turn: turnY(180) });
    k.ball([0, h[1] - 0.030, h[2] - 0.112], 0.018, { cut: true, k: 0.008 });
  });
  // Cut high over the brow, clear of the ears and low behind.
  c.piece('helmet', { stuff: S.SHELL, bones: 'head', fine: 0.55 }, (k) => {
    k.egg([0, h[1] + 0.034, h[2] + 0.010], [0.1090, 0.1080, 0.1270], {});
    k.slab([0, h[1] + 0.020 + 0.2, h[2] + 0.02], [0.3, 0.2, 0.3], { keep: true, k: 0.004, turn: turnX(14) });
    // A rail on either side and the mount before the brow.
    for (const s of [-1, 1]) k.slab([s * 0.1040, h[1] + 0.046, h[2] + 0.012], [0.0065, 0.010, 0.052], { round: 0.003, k: 0.003, turn: turned(turnX(6), turnZ(s * 12)) });
    k.slab([0, h[1] + 0.078, h[2] - 0.108], [0.020, 0.021, 0.008], { round: 0.004, k: 0.003, turn: turnX(-28) });
  });
  // Cups over the ears.
  c.piece('headset', { stuff: S.POLY, bones: 'head', fine: 0.5, upto: 0.05 }, (k) => {
    for (const s of [-1, 1]) k.egg([s * 0.0900, h[1] - 0.010, h[2] + 0.020], [0.0215, 0.040, 0.033], {});
  });
  c.piece('chin strap', { stuff: S.WEB, bones: 'head', fine: 0.42, upto: 0.026 }, (k) => {
    for (const s of [-1, 1]) {
      k.limb([s * 0.086, h[1] + 0.030, h[2] - 0.030], [s * 0.050, h[1] - 0.085, h[2] - 0.048], 0.0055, 0.0055, { wide: 1.4 });
      k.limb([s * 0.050, h[1] - 0.085, h[2] - 0.048], [0, h[1] - 0.118, h[2] - 0.066], 0.0055, 0.0055, { k: 0.003 });
    }
  });
  return c;
}

const MAKE = { soldier, machine, ghoul, brute, tyrant, grunt, stalker, ...PASSER_SHAPES };
/** What a skeleton has that a man's has not. */
const BARE = { bonesBrute: { horns: BRUTE_HORNS }, bonesTyrant: { horns: TYRANT_HORNS } };

/** Somebody's shape, in clay. What is only called `bones` is a skeleton on somebody's rig. */
export const mould = (name) => (SHAPES[name].bones ? skeleton(rigOf(SHAPES[name].rig), BARE[name]) : MAKE[name](rigOf(SHAPES[name].rig)));

/**
 * Somebody's shape as corners and triangles, at one of the finenesses there
 * are. This is what takes a while: see src/render/crowd.js for who does it.
 */
export function body(name, level) {
  const made = mould(name).packed(LEVELS[level]);
  return { name, level, ...made };
}
