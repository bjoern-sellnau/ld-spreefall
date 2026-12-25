// What walks without a heart: the machine out of the workshop, and the bones
// that are left of somebody when the rest of him has burnt.

import { Clay } from './sculpt.js';
import { STUFF as S, headOf } from './rigs.js';
import { add, both, cross, hand, mix, size, sub, turnX, turnY, turnZ, turned, unit } from './tailor.js';

/**
 * In the axes of a limb: nought is its lower end, y runs up along it to the
 * other, and negative z is the front of him.
 */
const between = (f, low, high, make) => {
  const y = unit(sub(high, low)), x = unit(cross(y, [0, 0, 1]));
  f.along(low, x, y, () => make(f, size(sub(high, low))));
};
/** A cross section of something moulded along y: `a` across, `b` deep. */
const slice = (y, a, b, z = 0, e = 3.4) => ({ p: [0, y, z], u: [1, 0, 0], v: [0, 0, 1], a, b, e });

// --- the machine -----------------------------------------------------------

/**
 * What it shoots with, muzzle to negative z and the grip at nought. Where the
 * end of it is while it is held, src/render/motion.js knows, and the game asks
 * there before it starts a beam.
 */
export function beamRifle(f) {
  const G = S.GUN, P = S.POLY;
  f.box(0, 0.052, -0.060, 0.050, 0.082, 0.300, P, 0, 0.012);
  f.box(0, 0.101, -0.110, 0.024, 0.020, 0.330, G, 0, 0.004);
  f.box(0, 0.050, -0.330, 0.040, 0.054, 0.250, G, 0, 0.010);
  for (let i = 0; i < 7; i++) f.box(0, 0.050, -0.236 - i * 0.033, 0.054, 0.070, 0.009, G, 0, 0.003);
  f.turn([[-0.455, 0.016], [-0.460, 0.022], [-0.500, 0.022], [-0.506, 0.017], [-0.580, 0.017], [-0.586, 0.021], [-0.622, 0.021], [-0.627, 0.016], [-0.627, 0.0125], [-0.600, 0.0115]], S.METAL, { y: 0.050, seg: 14 });
  f.cylinder(0, 0.050, -0.624, 0.0110, 0.0110, 0.030, 10, S.BEAM, 'z');
  for (const s of [-1, 1]) f.box(s * 0.0255, 0.056, -0.110, 0.003, 0.009, 0.130, S.BEAM, 0, 0.001);
  f.box(0, -0.030, 0.018, 0.027, 0.092, 0.040, P, 0, 0.009);
  f.box(0, 0.006, -0.030, 0.008, 0.006, 0.052, G, 0, 0.001);
  f.cylinder(0, -0.006, -0.200, 0.026, 0.026, 0.110, 14, S.METAL, 'z');  // what feeds it
  f.cylinder(0, -0.006, -0.176, 0.0285, 0.0285, 0.012, 14, P, 'z');
  f.cylinder(0, -0.006, -0.126, 0.0285, 0.0285, 0.012, 14, P, 'z');
  f.box(0, 0.050, 0.140, 0.026, 0.036, 0.140, G, 0, 0.007);
  f.box(0, 0.030, 0.222, 0.030, 0.104, 0.050, P, 0, 0.011);
}

export function machine(rig) {
  const c = new Clay(rig), h = headOf(rig), T = S.STEEL, J = S.JOINT, M = S.METAL;
  const of = (name, bone, make, o = {}) => c.stiff(name, { bone, upto: 0.08, cell: 0.030, ...o }, make);
  c.stiff('rifle', { bone: 'gun', seen: true }, beamRifle);

  of('hips', 'pelvis', (f) => {
    const y = rig.hip[1], x = rig.hip[0];
    f.box(0, 0.966, 0.014, 0.156, 0.062, 0.108, T, 0, 0.016);
    f.loft([slice(0.870, 0.022, 0.026, 0.010), slice(0.905, 0.040, 0.044, 0.012), slice(0.945, 0.058, 0.050, 0.014)], J, { seg: 12 });
    for (const s of [-1, 1]) {
      f.cylinder(Math.min(s * 0.030, s * (x + 0.012)), y, 0.006, 0.034, 0.034, x - 0.018, 16, J, 'x');
      f.box(s * 0.074, 0.952, -0.050, 0.060, 0.074, 0.016, T, s * -0.38, 0.007);
      f.box(s * 0.070, 0.956, 0.076, 0.058, 0.066, 0.016, T, s * 0.40, 0.007);
    }
  });
  of('spine', 'belly', (f) => {
    for (let i = 0; i < 6; i++) {
      const y = 1.004 + i * 0.034, z = 0.030 + Math.sin(i / 5 * Math.PI) * -0.010;
      f.cylinder(0, y, z, 0.0385, 0.0385, 0.018, 16, T, 'y');
      f.cylinder(0, y + 0.017, z, 0.028, 0.028, 0.018, 12, J, 'y');
      f.box(0, y + 0.009, z + 0.046, 0.016, 0.014, 0.026, T, 0, 0.004);
    }
    for (const s of [-1, 1]) {
      f.limb([[s * 0.064, 0.990, -0.012], [s * 0.074, 1.100, -0.022], [s * 0.078, 1.215, -0.016]], [0.0095, 0.0095, 0.0095], M, { fine: 2, seg: 8 });
      f.limb([[s * 0.064, 0.988, -0.012], [s * 0.071, 1.080, -0.021]], [0.0165, 0.0165], J, { fine: 1, seg: 10 });
      f.limb([[s * 0.040, 0.995, 0.060], [s * 0.058, 1.100, 0.078], [s * 0.050, 1.215, 0.066]], [0.0085, 0.0085, 0.0085], J, { fine: 3, seg: 8 });
    }
  });

  // The chest: a shell of steel, open where the heat has to get out, and dark in there.
  const shell = (k, less) => {
    k.egg([0, 1.350, -0.004], [0.156 - less, 0.142 - less, 0.106 - less], {});
    k.slab([0, 1.375, -0.050], [0.118 - less, 0.078 - less, 0.050 - less], { round: 0.030, bow: 0.26, k: 0.030, turn: turnY(180) });
    k.limb([-0.128, 1.402, 0.016], [0.128, 1.402, 0.016], 0.050 - less, 0.050 - less, { k: 0.030, front: [0, 0, 1] });
  };
  c.piece('cuirass', { stuff: T, bones: 'chest', fine: 0.62 }, (k) => {
    shell(k, 0);
    k.egg([0, 1.190, -0.050], [0.098, 0.070, 0.150], { cut: true, k: 0.010 });
    k.ball([0, 1.505, 0.006], 0.066, { cut: true, k: 0.008 });
    k.limb([0, 1.470, -0.140], [0, 1.250, -0.128], 0.0075, 0.0075, { cut: true, k: 0.004 });
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++) k.limb([s * 0.112, 1.352 - i * 0.034, -0.100 + i * 0.004], [s * 0.176, 1.336 - i * 0.034, 0.070], 0.0088, 0.0088, { cut: true, k: 0.004 });
      k.limb([s * 0.026, 1.442, -0.130], [s * 0.106, 1.412, -0.118], 0.0062, 0.0062, { cut: true, k: 0.004 });
    }
  });
  c.piece('core', { stuff: J, bones: 'chest', fine: 1 }, (k) => { shell(k, 0.014); k.egg([0, 1.190, -0.050], [0.086, 0.058, 0.140], { cut: true, k: 0.010 }); });
  of('back', 'chest', (f) => {
    for (let i = 0; i < 6; i++) f.box(0, 1.286 + i * 0.030, 0.122 - Math.abs(i - 2.5) * 0.003, 0.120, 0.009, 0.044, J, 0, 0.003);
    for (const s of [-1, 1]) {
      f.cylinder(s * 0.082, 1.262, 0.106, 0.025, 0.025, 0.188, 14, T, 'y');
      for (const y of [1.284, 1.352, 1.418]) f.cylinder(s * 0.082, y, 0.106, 0.0275, 0.0275, 0.010, 14, M, 'y');
      f.limb([[s * 0.082, 1.450, 0.106], [s * 0.078, 1.496, 0.090], [s * 0.040, 1.512, 0.050]], [0.0085, 0.0085, 0.0085], J, { fine: 3, seg: 8 });
    }
  });
  of('neck', 'neck', (f) => {
    for (let i = 0; i < 5; i++) f.cylinder(0, 1.470 + i * 0.024, 0.022 - i * 0.002, 0.036 - i * 0.0012, 0.036 - i * 0.0012, 0.014, 14, i % 2 ? M : J, 'y');
    for (const s of [-1, 1]) f.limb([[s * 0.050, 1.462, -0.020], [s * 0.036, 1.585, -0.020]], [0.0075, 0.0065], M, { fine: 1, seg: 8 });
  });

  // One eye, in a slit.
  const cranium = (k, less) => {
    k.egg([0, h[1] + 0.030, h[2] + 0.014], [0.0700 - less, 0.0840 - less, 0.0940 - less], {});
    k.slab([0, h[1] - 0.022, h[2] - 0.044], [0.0500 - less, 0.0680 - less, 0.0440 - less], { round: 0.024, k: 0.022, taper: 0.20 });
  };
  c.piece('skull', { stuff: T, bones: 'head', fine: 0.40 }, (k) => {
    cranium(k, 0);
    k.slab([0, h[1] - 0.094, h[2] - 0.044], [0.0330, 0.0190, 0.0390], { round: 0.012, k: 0.006 });
    k.limb([0, h[1] + 0.112, h[2] - 0.050], [0, h[1] + 0.104, h[2] + 0.080], 0.0110, 0.0080, { k: 0.012 });
    k.slab([0, h[1] + 0.008, h[2] - 0.104], [0.0640, 0.0155, 0.0420], { round: 0.008, cut: true, k: 0.004 });
    k.slab([0, h[1] - 0.070, h[2] - 0.060], [0.0600, 0.0028, 0.0450], { round: 0.0025, cut: true, k: 0.003 });
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) k.limb([s * 0.026, h[1] - 0.028 - i * 0.013, h[2] - 0.098], [s * 0.052, h[1] - 0.024 - i * 0.013, h[2] - 0.074], 0.0033, 0.0033, { cut: true, k: 0.002 });
      k.ball([s * 0.086, h[1] - 0.004, h[2] + 0.014], 0.026, { cut: true, k: 0.004 });
    }
  });
  c.piece('brain', { stuff: J, bones: 'head', fine: 0.7 }, (k) => cranium(k, 0.011));
  of('eye', 'head', (f) => {
    const y = h[1] + 0.008, z = h[2] - 0.076;
    f.cylinder(0, y, z - 0.008, 0.0165, 0.0165, 0.018, 16, M, 'z');
    f.icosphere(0, y, z - 0.008, [0.0118, 0.0118, 0.0100], 14, 10, S.REDEYE);
    for (const s of [-1, 1]) {
      f.cylinder(Math.min(s * 0.060, s * 0.078), h[1] - 0.004, h[2] + 0.014, 0.0205, 0.0205, 0.018, 16, J, 'x');
      f.cylinder(Math.min(s * 0.074, s * 0.084), h[1] - 0.004, h[2] + 0.014, 0.0110, 0.0110, 0.010, 12, M, 'x');
    }
    f.cylinder(0.079, h[1] + 0.012, h[2] + 0.020, 0.0034, 0.0022, 0.120, 8, J, 'y');
  });

  both(rig, (q, side, s) => {
    of('collar' + side, 'collar' + side, (f) => f.limb([[s * 0.090, 1.418, 0.016], [q.shoulder[0], q.shoulder[1], q.shoulder[2]]], [0.030, 0.030], J, { fine: 1, seg: 12 }));
    of('arm' + side, 'arm' + side, (f) => {
      f.icosphere(...q.shoulder, 0.0430, 16, 12, T);
      between(f, q.elbow, q.shoulder, (_, L) => {
        f.loft([slice(0.030, 0.017, 0.020), slice(L * 0.35, 0.024, 0.029), slice(L * 0.70, 0.027, 0.032), slice(L * 0.88, 0.019, 0.022)], T, { seg: 14 });
        f.limb([[0, 0.028, 0.036], [0, L * 0.82, 0.040]], [0.0080, 0.0080], M, { fine: 1, seg: 8 });
        f.limb([[0, L * 0.40, 0.038], [0, L * 0.84, 0.040]], [0.0135, 0.0135], J, { fine: 1, seg: 10 });
        f.cylinder(-0.033, 0, 0, 0.0290, 0.0290, 0.066, 16, J, 'x');
        for (const w of [-0.040, 0.032]) f.cylinder(w, 0, 0, 0.0185, 0.0185, 0.008, 12, M, 'x');
      });
    });
    // A plate over the shoulder.
    c.piece('pauldron' + side, { stuff: T, bones: 'arm' + side, fine: 0.55 }, (k) => {
      const m = add(q.shoulder, [s * 0.014, 0.012, 0]);
      k.egg(m, [0.066, 0.064, 0.074], {});
      k.ball(add(q.shoulder, [0, 0, 0]), 0.050, { cut: true, k: 0.003, upto: 0.05 });
      k.slab(add(m, [s * 0.010, 0.29, 0]), [0.4, 0.295, 0.4], { keep: true, k: 0.004, turn: turnZ(s * 24) });
      k.limb(add(m, [s * 0.030, 0.052, -0.090]), add(m, [s * 0.030, 0.052, 0.090]), 0.0055, 0.0055, { cut: true, k: 0.003 });
    });
    of('fore' + side, 'fore' + side, (f) => between(f, q.wrist, q.elbow, (_, L) => {
      for (const w of [-0.013, 0.013]) f.limb([[w, 0, 0], [w, L * 0.95, 0]], [0.0080, 0.0095], M, { fine: 1, seg: 8 });
      f.loft([slice(L * 0.16, 0.022, 0.022, 0.004), slice(L * 0.40, 0.032, 0.031, 0.004), slice(L * 0.74, 0.037, 0.036, 0.004), slice(L * 0.88, 0.026, 0.028, 0.004)], T, { seg: 14 });
      f.box(0, L * 0.52, 0.036, 0.022, 0.110, 0.018, J, 0, 0.005);
    }));
    c.piece('hand' + side, { stuff: J, bones: 'hand' + side, fine: 0.44, most: 0.024, shy: 0.003 }, (k) => hand(k, q, side, { grip: side === 'R' ? 'trigger' : 'under', fat: -0.0006, size: 1.02 }));
    of('knuckles' + side, 'hand' + side, (f) => f.along(add(add(q.wrist, q.along, 0.052), q.palm, -0.0190), q.thumb, q.along, () => { f.box(0, 0, 0, 0.066, 0.070, 0.014, T, 0, 0.005); }));

    of('thigh' + side, 'thigh' + side, (f) => {
      f.icosphere(...q.hip, 0.0450, 16, 12, T);
      between(f, q.knee, q.hip, (_, L) => {
        f.loft([slice(0.045, 0.027, 0.032), slice(L * 0.30, 0.040, 0.046, -0.004), slice(L * 0.62, 0.050, 0.058, -0.006), slice(L * 0.88, 0.034, 0.040)], T, { seg: 16 });
        f.limb([[0, 0.020, 0.048], [0, L * 0.80, 0.066]], [0.0095, 0.0095], M, { fine: 1, seg: 8 });
        f.limb([[0, L * 0.36, 0.057], [0, L * 0.82, 0.067]], [0.0160, 0.0160], J, { fine: 1, seg: 10 });
        f.box(s * 0.050, L * 0.52, -0.004, 0.012, 0.150, 0.052, J, 0, 0.004);
      });
    });
    of('shin' + side, 'shin' + side, (f) => between(f, q.ankle, q.knee, (_, L) => {
      f.cylinder(-0.043, L, 0, 0.0390, 0.0390, 0.086, 18, J, 'x');
      for (const w of [-0.051, 0.042]) f.cylinder(w, L, 0, 0.0250, 0.0250, 0.009, 14, M, 'x');
      f.loft([slice(0.040, 0.021, 0.024), slice(L * 0.30, 0.029, 0.036, 0.002), slice(L * 0.66, 0.039, 0.049, 0.006), slice(L * 0.86, 0.030, 0.034)], T, { seg: 16 });
      // The shield before the knee.
      f.loft([slice(L - 0.090, 0.022, 0.010, -0.047, 4), slice(L - 0.030, 0.034, 0.012, -0.056, 4), slice(L + 0.030, 0.034, 0.012, -0.054, 4), slice(L + 0.056, 0.022, 0.009, -0.045, 4)], T, { seg: 14 });
      f.limb([[0, 0.030, 0.042], [0, L * 0.78, 0.062]], [0.0080, 0.0080], M, { fine: 1, seg: 8 });
      f.limb([[0, L * 0.38, 0.053], [0, L * 0.80, 0.063]], [0.0140, 0.0140], J, { fine: 1, seg: 10 });
    }));
    const [ax, ay, az] = q.ankle;
    of('foot' + side, 'foot' + side, (f) => {
      f.cylinder(ax - 0.036, ay, az, 0.0280, 0.0280, 0.072, 16, J, 'x');
      f.box(ax, 0.030, az + 0.040, 0.066, 0.056, 0.056, T, 0, 0.012);
      f.cut([[az + 0.050, 0.014, 0.004], [az + 0.050, 0.070, 0.010], [az - 0.010, ay + 0.014, 0.012], [az - 0.040, ay - 0.004, 0.010], [q.ball[2] + 0.006, 0.052, 0.008], [q.ball[2] + 0.006, 0.012, 0.004]].map((p) => p), 0.070, T, { x: ax, bevel: 0.006 });
      f.box(ax, 0.008, -0.034, 0.076, 0.014, 0.176, J, 0, 0.004);
    });
    of('toes' + side, 'toe' + side, (f) => {
      f.cylinder(ax - 0.042, 0.030, q.ball[2], 0.0170, 0.0170, 0.084, 12, J, 'x');
      for (const w of [-0.023, 0.023]) {
        f.box(ax + w, 0.026, q.ball[2] - 0.052, 0.040, 0.032, 0.076, T, 0, 0.009);
        f.box(ax + w, 0.007, q.ball[2] - 0.048, 0.042, 0.012, 0.084, J, 0, 0.004);
      }
    });
  });
  return c;
}

// --- bones -----------------------------------------------------------------

/** What holds everybody up, on the bones of whoever it was. */
export function skeleton(rig, o = {}) {
  const c = new Clay(rig), h = headOf(rig), z = (rig.crown[1] - rig.head[1]) / 0.215, t = rig.hip[0] / 0.090, B = S.BONE;
  const of = (name, bone, make) => c.stiff(name, { bone, upto: 0.08, cell: 0.05 }, make);
  const at = (x, y, d) => [h[0] + x * z, h[1] + y * z, h[2] + d * z];
  c.piece('skull', { stuff: B, bones: 'head', fine: 0.36, upto: 0.08 }, (k) => {
    k.egg(at(0, 0.036, 0.020), [0.0700 * z, 0.0780 * z, 0.0880 * z], {});
    k.egg(at(0, -0.014, -0.036), [0.0470 * z, 0.0480 * z, 0.0460 * z], { k: 0.022 * z });
    // What the upper teeth stand in.
    k.egg(at(0, -0.0440, -0.0480), [0.0285 * z, 0.0170 * z, 0.0330 * z], { k: 0.014 * z });
    for (const s of [-1, 1]) {
      k.limb(at(s * 0.060, -0.010, -0.018), at(s * 0.036, -0.022, -0.074), 0.0082 * z, 0.0100 * z, { k: 0.008 * z });
      // The jaw: up to before the ear, round to the chin, higher than it is thick.
      k.limb(at(s * 0.0500, -0.020, 0.002), at(s * 0.0460, -0.084, -0.004), 0.0120 * z, 0.0120 * z, { k: 0.004 * z, front: [1, 0, 0], deep: 0.55 });
      k.limb(at(s * 0.0455, -0.084, -0.008), at(s * 0.0190, -0.091, -0.0660), 0.0135 * z, 0.0135 * z, { k: 0.006 * z, front: [0, 1, 0], wide: 0.55, deep: 1.0 });
    }
    k.limb(at(-0.0170, -0.092, -0.0690), at(0.0170, -0.092, -0.0690), 0.0135 * z, 0.0135 * z, { k: 0.006 * z, front: [0, 1, 0], wide: 0.60 });
    k.limb(at(-0.034, 0.024, -0.074), at(0.034, 0.024, -0.074), 0.0095 * z, 0.0095 * z, { k: 0.012 * z, front: [0, 0, 1] });
    for (const s of [-1, 1]) {
      k.egg(at(s * 0.0300, 0.001, -0.078), [0.0195 * z, 0.0175 * z, 0.0360 * z], { cut: true, k: 0.004 * z });
      k.egg(at(s * 0.0800, 0.012, -0.030), [0.0200 * z, 0.0280 * z, 0.0260 * z], { cut: true, k: 0.010 * z });
      k.egg(at(s * 0.0440, -0.050, -0.050), [0.0160 * z, 0.0200 * z, 0.0240 * z], { cut: true, k: 0.006 * z });
    }
    k.limb(at(0, -0.016, -0.084), at(0, -0.031, -0.081), 0.0050 * z, 0.0105 * z, { cut: true, k: 0.003 * z });
  });
  c.stiff('teeth', { bone: 'head', upto: 0.05, cell: 0.05 }, (f) => {
    for (let i = 0; i < 10; i++) {
      const a = (i - 4.5) * 0.235, x = Math.sin(a) * 0.0265, d = -0.0500 - Math.cos(a) * 0.0265;
      f.box(...at(x, -0.0600, d), 0.0058 * z, 0.0120 * z, 0.0050 * z, B, -a, 0.0013);
      f.box(...at(x * 0.95, -0.0725, d + 0.0015), 0.0054 * z, 0.0115 * z, 0.0048 * z, B, -a, 0.0013);
    }
  });
  if (o.horns) of('horns', 'head', (f) => o.horns(f, h, z));
  const joint = (f, p, r, d = 0.016) => { f.cylinder(p[0], p[1] - d / 2, p[2], r, r, d, 10, B, 'y'); f.box(p[0], p[1] - 0.004, p[2] + r + 0.010, 0.007, 0.010, 0.026, B, 0, 0.002); };
  const run = (f, a, b, n, r0, r1, bow = 0) => { for (let i = 0; i < n; i++) { const k = (i + 0.5) / n, p = mix(a, b, k); p[2] += Math.sin(k * Math.PI) * bow; joint(f, p, r0 + (r1 - r0) * k, size(sub(b, a)) / n * 0.78); } };
  const ch = rig.chest, pe = rig.pelvis, be = rig.belly, n = rig.neck;
  of('neck', 'neck', (f) => run(f, add(n, [0, -0.010, 0.014]), add(rig.head, [0, 0.020, 0.022]), 5, 0.0165 * t, 0.0150 * t));
  of('loins', 'belly', (f) => run(f, add(be, [0, -0.050, 0.030]), add(ch, [0, -0.010, 0.028]), 5, 0.0230 * t, 0.0215 * t, -0.012));
  of('back', 'chest', (f) => run(f, add(ch, [0, 0.005, 0.030]), add(n, [0, -0.030, 0.020]), 9, 0.0205 * t, 0.0165 * t, 0.024));
  // Ten ribs on either side, round to the breastbone.
  const X = rig.shoulder[0] / 0.181, tall = (n[1] - ch[1]) / 0.255;
  of('ribs', 'chest', (f) => {
    for (let i = 0; i < 10; i++) {
      const y = n[1] - (0.050 + i * 0.0255) * tall, w = [0.066, 0.092, 0.108, 0.119, 0.126, 0.130, 0.131, 0.129, 0.124, 0.116][i] * X, on = i < 8;
      const back = ch[2] + 0.036, front = ch[2] - 0.098 - (i < 7 ? 0.003 * i : 0.018);
      for (const s of [-1, 1]) {
        const path = [[s * 0.016, y + 0.012, back], [s * w * 0.62, y + 0.006, back + 0.022], [s * w, y - 0.026, ch[2] - 0.016], [s * w * 0.80, y - 0.058, front * 0.62 + ch[2] * 0.38]];
        if (on) path.push([s * 0.022, y - 0.058 + i * 0.006, front]);
        f.limb(path, path.map(() => [0.0036, 0.0066]), B, { fine: 3, seg: 6, side: [1, 0, 0] });
      }
    }
    f.box(0, n[1] - 0.150 * tall, ch[2] - 0.106, 0.034, 0.160 * tall, 0.011, B, 0, 0.004);
  });
  c.piece('hips', { stuff: B, bones: 'pelvis', fine: 0.45, upto: 0.08 }, (k) => {
    const y = pe[1], d = pe[2];
    for (const s of [-1, 1]) {
      k.egg([s * 0.074 * t, y + 0.034, d + 0.014], [0.0125 * t, 0.066, 0.062], { turn: turned(turnZ(s * 26), turnY(s * 34)) });
      k.limb([s * 0.082 * t, y - 0.020, d - 0.004], [s * 0.012 * t, y - 0.060, d - 0.066], 0.0170 * t, 0.0120 * t, { k: 0.018 });
      k.limb([s * 0.082 * t, y - 0.024, d + 0.004], [s * 0.056 * t, y - 0.104, d + 0.022], 0.0190 * t, 0.0150 * t, { k: 0.016 });
      k.limb([s * 0.056 * t, y - 0.104, d + 0.022], [s * 0.012 * t, y - 0.066, d - 0.062], 0.0120 * t, 0.0100 * t, { k: 0.010 });
    }
    k.limb([0, y + 0.058, d + 0.052], [0, y - 0.056, d + 0.066], 0.034 * t, 0.012 * t, { wide: 1.25, deep: 0.60, k: 0.018 });
  });
  both(rig, (q, side, s) => {
    of('collar' + side, 'collar' + side, (f) => f.limb([[s * 0.018, n[1] - 0.042, ch[2] - 0.098], [s * rig.shoulder[0] * 0.50, rig.shoulder[1] + 0.030, ch[2] - 0.062], add(q.shoulder, [0, 0.026, -0.006])], [0.0085, 0.0065, 0.0080], B, { fine: 3, seg: 8 }));
    c.piece('blade' + side, { stuff: B, bones: 'collar' + side, fine: 0.42, upto: 0.05 }, (k) => k.egg([s * rig.shoulder[0] * 0.52, rig.shoulder[1] - 0.058, ch[2] + 0.070], [0.052 * X, 0.074, 0.0085], { turn: turned(turnY(s * -20), turnZ(s * 10)) }));
    const long = (name, bone, a, b, r, bow = 0) => of(name + side, bone + side, (f) => f.limb([a, mix(a, b, 0.12), add(mix(a, b, 0.5), [0, 0, bow]), mix(a, b, 0.88), b], r, B, { fine: 2, seg: 8 }));
    long('upper', 'arm', q.shoulder, q.elbow, [0.0190, 0.0130, 0.0100, 0.0125, 0.0190]);
    for (const w of [-1, 1]) {
      const o = [0, 0, w * 0.0115];
      long('fore' + w, 'fore', add(q.elbow, o), add(q.wrist, o), w < 0 ? [0.0115, 0.0085, 0.0070, 0.0085, 0.0115] : [0.0135, 0.0095, 0.0068, 0.0070, 0.0085], w * 0.008);
    }
    c.piece('hand' + side, { stuff: B, bones: 'hand' + side, fine: 0.30, upto: 0.05 }, (k) => {
      hand(k, q, side, { grip: 'loose', fat: -0.0040 * (rig.hand / 0.165), size: rig.hand / 0.165 });
    });
    const inner = add(q.hip, [s * -0.012, 0.004, 0]), out = add(q.hip, [s * 0.034 * t, -0.022, 0]);
    of('thigh' + side, 'thigh' + side, (f) => {
      f.icosphere(...inner, 0.0225 * t, 12, 8, B);
      f.limb([inner, out], [0.0140 * t, 0.0165 * t], B, { fine: 1, seg: 8 });
      f.limb([out, mix(out, q.knee, 0.15), add(mix(out, q.knee, 0.5), [0, 0, -0.012]), mix(out, q.knee, 0.86), q.knee], [0.0190, 0.0150, 0.0130, 0.0165, 0.0290].map((r) => r * t), B, { fine: 2, seg: 10 });
    });
    of('shin' + side, 'shin' + side, (f) => {
      f.icosphere(q.knee[0], q.knee[1] + 0.012, q.knee[2] - 0.036 * t, [0.0190 * t, 0.0210 * t, 0.0095 * t], 12, 8, B);
      const a = add(q.knee, [0, -0.018, 0]);
      f.limb([a, mix(a, q.ankle, 0.14), mix(a, q.ankle, 0.5), mix(a, q.ankle, 0.90), q.ankle], [0.0280, 0.0175, 0.0120, 0.0125, 0.0190].map((r) => r * t), B, { fine: 2, seg: 10 });
      const u = [s * 0.024 * t, 0, 0.014];
      f.limb([add(a, u, 0.9), add(mix(a, q.ankle, 0.5), u), add(q.ankle, u, 0.9)], [0.0085 * t, 0.0055 * t, 0.0090 * t], B, { fine: 2, seg: 6 });
    });
    const [ax, ay, az] = q.ankle;
    of('foot' + side, 'foot' + side, (f) => {
      f.limb([[ax, ay - 0.004, az - 0.006], [ax, ay * 0.55, az + 0.020], [ax, 0.024, az + 0.048]], [0.0210, 0.0190, 0.0185].map((r) => r * t), B, { fine: 2, seg: 8 });
      f.limb([[ax, ay - 0.018, az - 0.004], [ax, 0.050, mix(q.ankle, q.ball, 0.42)[2]]], [0.0210 * t, 0.0200 * t], B, { fine: 1, seg: 8 });
      for (let i = 0; i < 5; i++) { const w = (i - 2) * 0.0135 * t; f.limb([[ax + w * 0.6, 0.048 - Math.abs(i - 1.5) * 0.003, mix(q.ankle, q.ball, 0.42)[2]], [ax + w + (q.ball[0] - ax), 0.020, q.ball[2]]], [0.0075, 0.0070], B, { fine: 1, seg: 6 }); }
    });
    of('toes' + side, 'toe' + side, (f) => {
      const far = sub(q.toe, q.ball);
      for (let i = 0; i < 5; i++) { const w = (i - 2) * 0.0145 * t, p = [q.ball[0] + w, 0.018, q.ball[2] - 0.004]; f.limb([p, add(add(p, far, 0.55), [0, 0.006, 0]), add(add(p, far, 1.0 - Math.abs(i - 1.2) * 0.07), [0, -0.006, 0])], [0.0068, 0.0055, 0.0060], B, { fine: 1, seg: 6 }); }
    });
  });
  return c;
}
