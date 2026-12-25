// The bones in everybody: which there are, where they are and what hangs on
// them. The shapes round them are made elsewhere, by somebody who has time
// (src/render/bodies.js); this is what is needed to move them.
//
// The measures of the men are those of a man of a metre seventy six in boots
// with a helmet on, by the shares of the height that Drillis and Contini found
// for the limbs.

/** What things are made of. The shader has a line for each. */
export const STUFF = {
  CLOTH: 1, LEGS: 2, WEB: 3, SHELL: 4, SKIN: 5, HAIR: 6, BOOT: 7, SOLE: 8, GLOVE: 9, GUN: 10,
  POLY: 11, LENS: 12, KNIT: 13, STEEL: 14, JOINT: 15, REDEYE: 16, HIDE: 17, HORN: 18, EMBER: 19,
  BONE: 20, METAL: 21, DENIM: 22, SCARF: 23, PHONE: 24, MOUTH: 25, ALIEN: 26, VEIN: 27, EYE: 28,
  BAG: 29, BEAM: 30,
};
/** So many bytes a corner of a body once it is packed: `packed` in src/render/sculpt.js. */
export const BODY_CORNER = 24;
/** As far from the middle as a corner can be, in metres. */
export const BODY_REACH = 2.5;

/** Every bone there is, in the order the shader counts them. */
export const BONES = [
  'pelvis', 'belly', 'chest', 'neck', 'head',
  'collarL', 'armL', 'foreL', 'handL', 'collarR', 'armR', 'foreR', 'handR',
  'thighL', 'shinL', 'footL', 'toeL', 'thighR', 'shinR', 'footR', 'toeR',
  'gun', 'tail',
];

const DOWN = Math.PI / 180;
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const size = (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
const unit = (a) => { const l = size(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

/** A man: where his joints are, on his right side where there are two of a kind. */
const MAN = {
  pelvis: [0, 0.955, 0.012], belly: [0, 1.075, 0.018], chest: [0, 1.235, 0.026], neck: [0, 1.490, 0.026],
  head: [0, 1.580, 0.010], crown: [0, 1.795, 0.012],
  hip: [0.090, 0.925, 0.006], thigh: 0.414, shin: 0.420, ankle: [0, 0.098, 0.022],
  ball: [0.010, 0.030, -0.112], toe: [0.014, 0.030, -0.190], heel: 0.060,
  collar: [0.028, 1.432, 0.004], shoulder: [0.181, 1.408, 0.022],
  spread: 48, upper: 0.298, fore: 0.254, hand: 0.165,
  thick: 1,
};

/** Somebody of another size, and what is different about him besides, in the measures of a man. */
const sized = (k, o = {}) => Object.fromEntries(Object.entries({ ...MAN, ...o }).map(([name, v]) => [name, Array.isArray(v) ? v.map((q) => q * k) : name === 'spread' ? v : v * k]));

/**
 * The bones of somebody, from where his joints are.
 * @param {object} o what is different about him from a man
 */
export function rigOf(o = {}) {
  const m = { ...MAN, ...o };
  const joints = {};
  const sides = {};
  for (const [side, s] of [['L', -1], ['R', 1]]) {
    const at = (p) => [p[0] * s, p[1], p[2]];
    const a = m.spread * DOWN;
    // Legs that are so long and stand on the ground stand so far apart.
    const hip = at(m.hip), long = m.thigh + m.shin, deep = m.ankle[2] - m.hip[2], up = m.hip[1] - m.ankle[1];
    const out = Math.sqrt(Math.max(0, long * long - deep * deep - up * up));
    const ankle = [hip[0] + s * out, m.ankle[1], m.ankle[2]];
    const knee = mix(hip, ankle, m.thigh / long);
    // They bend forward, so that is where a straight knee is a little.
    knee[2] -= 0.016;
    const foot = (p) => [ankle[0] + s * p[0], p[1], p[2]];
    const shoulder = at(m.shoulder);
    const down = [s * Math.sin(a), -Math.cos(a), 0];
    // The forearm a little forward of the upper arm, which says which way the elbow bends.
    const on = unit([s * Math.sin(a), -Math.cos(a), -0.16]);
    const elbow = add(shoulder, down, m.upper), wrist = add(elbow, on, m.fore);
    sides[side] = {
      s, hip, knee, ankle, ball: foot(m.ball), toe: foot(m.toe),
      // How far the leg leans out, in degrees, and a turn that goes with it.
      splay: s * Math.atan2(out, up) / DOWN,
      collar: at(m.collar), shoulder, elbow, wrist, tip: add(wrist, on, m.hand),
      // Of the hand: along the fingers, to the side the thumb is on, and out of the palm.
      along: on, thumb: unit([0, 0, -1].map((v, i) => v - on[i] * -on[2])), palm: null,
    };
    const q = sides[side];
    q.palm = unit(s > 0 ? cross(q.thumb, q.along) : cross(q.along, q.thumb));
  }
  const L = sides.L, R = sides.R, t = m.thick;
  const bone = (name, parent, a, b, r, soft) => { joints[name] = { name, parent, a, b, r: r * t, soft }; };
  bone('pelvis', null, m.pelvis, m.belly, 0.120, 0.022);
  bone('belly', 'pelvis', m.belly, m.chest, 0.115, 0.030);
  bone('chest', 'belly', m.chest, m.neck, 0.130, 0.026);
  bone('neck', 'chest', m.neck, m.head, 0.055, 0.016);
  bone('head', 'neck', m.head, m.crown, 0.085, 0.014);
  for (const [side, q] of [['L', L], ['R', R]]) {
    bone('collar' + side, 'chest', q.collar, q.shoulder, 0.052, 0.022);
    bone('arm' + side, 'collar' + side, q.shoulder, q.elbow, 0.046, 0.018);
    bone('fore' + side, 'arm' + side, q.elbow, q.wrist, 0.040, 0.013);
    bone('hand' + side, 'fore' + side, q.wrist, q.tip, 0.030, 0.010);
    bone('thigh' + side, 'pelvis', q.hip, q.knee, 0.075, 0.020);
    bone('shin' + side, 'thigh' + side, q.knee, q.ankle, 0.055, 0.014);
    bone('foot' + side, 'shin' + side, q.ankle, q.ball, 0.042, 0.012);
    bone('toe' + side, 'foot' + side, q.ball, q.toe, 0.036, 0.012);
  }
  bone('gun', null, [0, 0, 0], [0, 0, -0.5], 0.03, 0.01);
  bone('tail', 'pelvis', m.tail || m.pelvis, m.tailEnd || add(m.tail || m.pelvis, [0, -0.3, 0.1]), 0.05, 0.03);
  return {
    ...m, L, R,
    // How high the hips are on legs that are upright and straight.
    stand: m.pelvis[1] + m.thigh + m.shin + m.ankle[1] - m.hip[1],
    index: Object.fromEntries(BONES.map((n, i) => [n, i])), bones: BONES.map((n) => joints[n]),
    /** How far a point is from the flesh of a bone. */
    gap(b, x, y, z) {
      const dx = b.b[0] - b.a[0], dy = b.b[1] - b.a[1], dz = b.b[2] - b.a[2];
      const px = x - b.a[0], py = y - b.a[1], pz = z - b.a[2];
      const k = Math.max(0, Math.min(1, (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz || 1)));
      return Math.hypot(px - dx * k, py - dy * k, pz - dz * k) - b.r;
    },
  };
}

/** Where the eyes of a man are from the middle of his head: so far out, up and forward. */
export const EYES = [0.0315, 0.0030, -0.0745];

/** The middle of the head, which its joint is not: that is where the neck ends. */
export const headOf = (rig) => [0, (rig.head[1] + rig.crown[1]) / 2 - 0.012, rig.crown[2]];

// --- what they carry -------------------------------------------------------

// Of each: where its shots leave it, and where the two hands are, in its own axes.
export const BEAMER = { muzzle: [0, 0.050, -0.627], grip: [0, -0.022, 0.020], fore: [0, 0.010, -0.285] };
export const NEEDLER = { muzzle: [0, 0.052, -0.660], grip: [0, -0.022, 0.024], fore: [0, 0.004, -0.300] };
export const RIFLE = { muzzle: [0, 0.056, -0.640], grip: [0, -0.022, 0.020], fore: [0, 0.028, -0.292] };

// --- who there is ----------------------------------------------------------

/**
 * Everybody there is a shape for: what is different about his bones from a
 * man's, what he holds, and how he carries himself, which src/render/motion.js
 * reads.
 */
export const SHAPES = {
  soldier: { rig: {}, gun: RIFLE, within: 'bones', manner: { crouch: 0.010, blade: 0.5 } },
  // `beam` is where the end of its rifle is, held at the hip: a little nearer
  // than the one of boxes has it, MACHINE_MUZZLE, or the left hand would not get
  // there. `brace` is how far it turns its chest for that, in radians.
  machine: { rig: { shoulder: [0.186, 1.412, 0.022] }, gun: BEAMER, manner: { crouch: 0.020, blade: 0.25, wide: 1.35, toes: 0.10, swing: 0.5, beam: [0.150, 1.150, -0.790], brace: 0.42 } },
  // `face` is how large it is, below nought for a woman's: what is painted on
  // it is in src/shaders/people.js.
  jacket: { rig: {}, face: 1, within: 'bones', manner: { crouch: 0.006 } },
  woman: {
    rig: sized(0.945, { shoulder: [0.164, 1.408, 0.022], hip: [0.086, 0.925, 0.006], spread: 44, collar: [0.026, 1.432, 0.004] }),
    face: -0.95, within: 'bonesWoman', manner: { crouch: 0.006, wide: 1.0, toes: 0.08, swing: 0.85, arms: 3 },
  },
  hoodie: { rig: sized(0.985), face: 1, within: 'bonesYoung', manner: { crouch: 0.012, stoop: 5, nod: 6, swing: 1.1, toes: 0.20 } },
  elder: { rig: sized(0.975), face: 1, within: 'bonesYoung', manner: { crouch: 0.022, stoop: 9, nod: 4, swing: 0.7, wide: 1.35 } },
};
Object.assign(SHAPES, {
  // Long arms, a short back, and never quite upright.
  ghoul: {
    rig: {
      pelvis: [0, 1.000, 0.050], belly: [0, 1.110, 0.056], chest: [0, 1.262, 0.062], neck: [0, 1.512, 0.052], head: [0, 1.622, 0.030], crown: [0, 1.838, 0.030],
      hip: [0.076, 0.965, 0.044], thigh: 0.440, shin: 0.436, ankle: [0, 0.100, 0.052], ball: [0.008, 0.026, -0.070], toe: [0.012, 0.024, -0.160],
      shoulder: [0.176, 1.440, 0.052], collar: [0.026, 1.464, 0.034], upper: 0.330, fore: 0.318, hand: 0.205, thick: 0.85,
    },
    within: 'bonesGhoul', manner: { crouch: 0.075, stoop: 30, nod: 6, claws: true, reach: 22, elbow: 26, out: 14, knees: 0.26, wide: 1.55, stagger: 0.12, swing: 1.05 },
  },
  // Wider than a door, on short legs.
  brute: {
    rig: {
      pelvis: [0, 0.895, 0.062], belly: [0, 1.000, 0.066], chest: [0, 1.165, 0.072], neck: [0, 1.480, 0.034], head: [0, 1.560, -0.014], crown: [0, 1.790, -0.018],
      hip: [0.132, 0.850, 0.052], thigh: 0.380, shin: 0.360, ankle: [0, 0.122, 0.052], ball: [0.012, 0.044, -0.092], toe: [0.020, 0.036, -0.180],
      shoulder: [0.284, 1.420, 0.048], collar: [0.050, 1.450, 0.020], upper: 0.345, fore: 0.325, hand: 0.232, spread: 42, thick: 1.7,
    },
    within: 'bonesBrute', manner: { crouch: 0.045, stoop: 18, nod: 5, claws: true, reach: 14, elbow: 24, out: 21, knees: 0.34, wide: 1.30, stagger: 0.10, toes: 0.30, swing: 0.8 },
  },
  // On the balls of its feet, the heel in the air, and with something to hold
  // against its own weight. `behind`: the ankle is not over the foot.
  tyrant: {
    rig: {
      pelvis: [0, 1.115, 0.070], belly: [0, 1.220, 0.074], chest: [0, 1.380, 0.080], neck: [0, 1.648, 0.046], head: [0, 1.742, -0.006], crown: [0, 1.955, -0.006],
      hip: [0.112, 1.075, 0.062], thigh: 0.425, shin: 0.412, ankle: [0, 0.255, 0.062], ball: [0.008, 0.046, -0.068], toe: [0.012, 0.040, -0.170], heel: -0.080, behind: 0.115,
      shoulder: [0.254, 1.592, 0.052], collar: [0.040, 1.608, 0.030], upper: 0.345, fore: 0.345, hand: 0.232, thick: 1.4,
      tail: [0, 1.085, 0.150], tailEnd: [0, 0.780, 0.780],
    },
    within: 'bonesTyrant', manner: { crouch: 0.165, stoop: 20, nod: 6, claws: true, slam: true, reach: 14, elbow: 34, out: 20, knees: 0.20, wide: 1.35, stagger: 0.14, toes: 0.20, swing: 0.9 },
  },
  grunt: {
    rig: {
      pelvis: [0, 0.972, 0.026], belly: [0, 1.084, 0.032], chest: [0, 1.240, 0.042], neck: [0, 1.500, 0.032], head: [0, 1.585, 0.002], crown: [0, 1.810, 0.004],
      hip: [0.102, 0.942, 0.020], thigh: 0.420, shin: 0.424, ankle: [0, 0.112, 0.034], ball: [0.010, 0.040, -0.104], toe: [0.014, 0.036, -0.176],
      shoulder: [0.220, 1.428, 0.034], collar: [0.036, 1.452, 0.014], upper: 0.312, fore: 0.288, hand: 0.186, spread: 46, thick: 1.15,
    },
    gun: NEEDLER, within: 'bonesGrunt', manner: { crouch: 0.040, stoop: 8, blade: 0.4, wide: 1.40, knees: 0.20, toes: 0.18, swing: 0.8 },
  },
  stalker: {
    rig: {
      pelvis: [0, 1.055, 0.070], belly: [0, 1.160, 0.076], chest: [0, 1.305, 0.084], neck: [0, 1.545, 0.058], head: [0, 1.640, 0.006], crown: [0, 1.850, 0.006],
      hip: [0.078, 1.018, 0.062], thigh: 0.400, shin: 0.402, ankle: [0, 0.230, 0.062], ball: [0.006, 0.030, -0.076], toe: [0.010, 0.026, -0.168], heel: -0.070, behind: 0.110,
      shoulder: [0.162, 1.480, 0.060], collar: [0.026, 1.500, 0.040], upper: 0.325, fore: 0.335, hand: 0.212, thick: 0.8,
      tail: [0, 1.040, 0.130], tailEnd: [0, 0.860, 0.800],
    },
    within: 'bonesStalker', manner: { crouch: 0.175, stoop: 34, nod: 4, claws: true, reach: 30, elbow: 44, out: 16, knees: 0.18, wide: 1.45, stagger: 0.16, toes: 0.12, swing: 0.9 },
  },
});
// What is in those who burn, each on the bones of the figure it is in.
for (const name of Object.keys(SHAPES)) {
  const { within, rig } = SHAPES[name];
  if (within && !SHAPES[within]) SHAPES[within] = { rig, bones: true, manner: SHAPES[name].manner };
}

/** How fine the shapes are made, in metres between two corners, the finest first. */
export const LEVELS = [0.024, 0.038, 0.076];

/** Which shape somebody is drawn in. */
export function shapeOf(s) {
  if (s.machine) return 'machine';
  if (s.demon && s.dspec) return ['ghoul', 'brute', 'tyrant', 'grunt', 'stalker'][s.dspec.code - 2] || 'ghoul';
  if (s.look === 5) return 'grunt';
  if (s.look === 6) return 'stalker';
  if (s.civilian) return PASSERS[Math.min(PASSERS.length - 1, Math.floor((s.who || 0) * PASSERS.length))];
  return 'soldier';
}
/** Who is out for a walk. */
export const PASSERS = ['jacket', 'woman', 'hoodie', 'elder'];

/** Who turns up in which game, so that he can be made before he does. */
export const CAST = {
  play: ['soldier'],
  walk: PASSERS,
  backdoor: [...PASSERS, 'soldier'],
  machines: ['machine', 'soldier'],
  tactics: ['soldier', 'machine'],
  slayer: ['ghoul', 'brute', 'tyrant'],
  hunt: ['soldier', 'grunt', 'stalker'],
};
