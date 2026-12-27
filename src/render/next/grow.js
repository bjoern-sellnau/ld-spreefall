// How a tree is put together, for the second renderer.
//
// The first renderer draws a tree as two crossed strips of bark and three
// round pictures of leaves that turn to face you. That holds up across a
// square and not across a street. Here a handful of trees are grown once, when
// the page starts: a trunk and limbs, which are bent tubes, and some hundreds
// of tufts of leaves on the outside of the crown. A crown is not a ball but a
// heap of balls, one round the end of every limb, and it is the shade between
// those that makes a tree look like one from any distance.
//
// Everything is measured in heights of the tree, with the foot at nought, and
// comes to two short tables the card can look things up in. Nothing is loaded
// and nothing here touches the card, so the tests can look at it.

/** Tufts a tree has when you stand under it. Fewer, and larger, further off. */
export const TUFTS = 640;
/** Tubes a tree has: the first is the trunk. */
export const LIMBS = 14;
/** How a tube is cut up. */
export const LIMB_SIDES = 7, LIMB_RINGS = 5;

/**
 * The kinds. How high the first limb is, how wide and how high half of the
 * crown is, how many balls it is heaped up from and how big those are, and
 * where it is widest: 0 in the middle, less than that lower down. The last
 * two are limes, which is what stands on Unter den Linden.
 */
export const KINDS = [
  { name: 'oak', trunk: 0.23, wide: 0.44, high: 0.385, balls: 17, ball: 0.46, low: -0.10, lime: false },
  { name: 'maple', trunk: 0.27, wide: 0.375, high: 0.370, balls: 15, ball: 0.47, low: 0.00, lime: false },
  { name: 'ash', trunk: 0.31, wide: 0.345, high: 0.350, balls: 14, ball: 0.44, low: 0.12, lime: false },
  { name: 'lime', trunk: 0.24, wide: 0.360, high: 0.385, balls: 17, ball: 0.45, low: -0.22, lime: true },
  { name: 'old lime', trunk: 0.22, wide: 0.405, high: 0.395, balls: 18, ball: 0.45, low: -0.16, lime: true },
];

/** A generator that says the same thing every time. */
export function dice(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Any way at all, all of them as likely. */
function anyWay(roll) {
  const y = roll() * 2 - 1, a = roll() * Math.PI * 2, r = Math.sqrt(Math.max(0, 1 - y * y));
  return [r * Math.cos(a), y, r * Math.sin(a)];
}

const len = (x, y, z) => Math.sqrt(x * x + y * y + z * z);

/**
 * Of a few that chance offers, the one that is furthest from what there is.
 * Whatever comes out first covers the whole, and the rest fills in.
 */
function furthest(offer, taken, tries) {
  let best = null, far = -1;
  for (let i = 0; i < tries; i++) {
    const p = offer();
    if (!p) continue;
    let near = Infinity;
    for (const q of taken) {
      const dx = p.x - q.x, dy = p.y - q.y, dz = p.z - q.z;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < near) { near = d; if (near <= far) break; }
    }
    if (near > far) { far = near; best = p; }
  }
  return best;
}

/**
 * Grows one.
 * @param {typeof KINDS[number]} kind
 * @param {number} seed
 * @returns {{balls: object[], tufts: object[], limbs: object[], middle: number}}
 */
export function growTree(kind, seed) {
  const roll = dice(seed);
  const middle = 1 - kind.high * 0.98;
  // How wide the crown is at a height, -1 at its foot and 1 at its top.
  const girth = (v) => {
    const lifted = v - kind.low * (1 - v * v);
    return kind.wide * Math.sqrt(Math.max(0, 1 - lifted * lifted));
  };

  // --- the balls ---------------------------------------------------------
  // The first is at the very top, or chance leaves a tree without one and it
  // looks as if somebody had cut it off.
  const balls = [];
  for (let i = 0; i < kind.balls; i++) {
    const p = i === 0 ? {
      x: (roll() - 0.5) * 0.16 * kind.wide, y: kind.high * 0.68, z: (roll() - 0.5) * 0.16 * kind.wide,
    } : furthest(() => {
      const w = anyWay(roll);
      // Hardly any at the very bottom: that is where the limbs come out.
      if (w[1] < -0.72) return null;
      const share = 0.60 + 0.12 * roll();
      const g = girth(w[1]) * share / Math.max(0.05, len(w[0], 0, w[2]));
      return { x: w[0] * g, y: w[1] * kind.high * share, z: w[2] * g };
    }, balls, 24);
    p.r = kind.wide * kind.ball * (0.86 + 0.30 * roll());
    p.y += middle;
    balls.push(p);
  }
  // And one in the heart of it, so that nobody sees through.
  balls.push({ x: 0, y: middle - kind.high * 0.05, z: 0, r: kind.wide * 0.52 });

  // --- the tufts ----------------------------------------------------------
  const area = balls.reduce((s, b) => s + b.r * b.r, 0);
  const tufts = [];
  const offer = () => {
    let pick = roll() * area, b = balls[0];
    for (b of balls) { pick -= b.r * b.r; if (pick <= 0) break; }
    const w = anyWay(roll);
    const out = 0.84 + 0.20 * roll();
    const x = b.x + w[0] * b.r * out, y = b.y + w[1] * b.r * out * 0.92, z = b.z + w[2] * b.r * out;
    // What is inside another ball nobody sees. One in eight stays all the same:
    // it is what is behind the gaps.
    let inside = false;
    for (const q of balls) {
      if (q !== b && len(x - q.x, y - q.y, z - q.z) < q.r * 0.80) { inside = true; break; }
    }
    if (inside && roll() > 0.10) return null;
    const cx = x / kind.wide, cy = (y - middle) / kind.high, cz = z / kind.wide;
    const c = Math.max(0.05, len(cx, cy, cz));
    // It faces away from the middle of its ball and of the crown, and a little
    // whichever way it likes, or the balls would be as smooth as billiard balls.
    const own = anyWay(roll);
    const n = [w[0] * 0.52 + cx / c * 0.34 + own[0] * 0.38, w[1] * 0.52 + cy / c * 0.34 + own[1] * 0.38, w[2] * 0.52 + cz / c * 0.34 + own[2] * 0.38];
    const l = len(...n) || 1;
    return { x, y, z, nx: n[0] / l, ny: n[1] / l, nz: n[2] / l, deep: c, inside };
  };
  while (tufts.length < TUFTS) {
    const p = furthest(offer, tufts, tufts.length < 160 ? 14 : 7);
    if (!p) continue;
    // How much of the sky it has over it: less on the inside, less below.
    const out = Math.min(1, Math.max(0, (p.deep - 0.42) / 0.55));
    p.open = (p.inside ? 0.42 : 0.30 + 0.70 * out * out * (3 - 2 * out)) * (0.66 + 0.34 * Math.min(1, Math.max(0, p.ny * 0.8 + 0.6)));
    p.size = 0.116 * (0.82 + 0.40 * roll());
    p.turn = roll();
    p.sort = Math.floor(roll() * 2) + (kind.lime ? 2 : 0);
    tufts.push(p);
  }

  // --- the wood ------------------------------------------------------------
  const limbs = [];
  const lean = 0.035, la = roll() * Math.PI * 2;
  const top = { x: Math.cos(la) * lean * roll(), y: middle - kind.high * 0.10, z: Math.sin(la) * lean * roll() };
  const bulk = kind.lime ? 0.0245 : 0.0215;
  limbs.push({
    a: { x: 0, y: -0.02, z: 0 }, b: { x: -top.x * 0.6, y: kind.trunk * 0.8, z: -top.z * 0.6 }, c: top,
    from: bulk, to: bulk * 0.52,
  });
  const along = (k, t) => {
    const u = 1 - t;
    return {
      x: k.a.x * u * u + 2 * k.b.x * u * t + k.c.x * t * t,
      y: k.a.y * u * u + 2 * k.b.y * u * t + k.c.y * t * t,
      z: k.a.z * u * u + 2 * k.b.z * u * t + k.c.z * t * t,
    };
  };
  // The outer balls each hang on a limb, the lowest one first: those start
  // furthest down and are the ones you look up at.
  const ends = balls.slice(0, -1).sort((p, q) => p.y - q.y).slice(0, LIMBS - 1);
  ends.forEach((end, i) => {
    // Every third one off the trunk is a limb of a limb.
    const mother = i > 4 && i % 3 === 0 ? limbs[1 + Math.floor(roll() * 4)] : limbs[0];
    const at = mother === limbs[0] ? 0.60 + 0.36 * (i / ends.length) : 0.45 + 0.2 * roll();
    const a = along(mother, at);
    const c = { x: end.x * 0.94, y: end.y - end.r * 0.15, z: end.z * 0.94 };
    const out = len(c.x - a.x, 0, c.z - a.z);
    // They leave the trunk going up and only then bend outwards.
    const b = { x: a.x + (c.x - a.x) * 0.42, y: a.y + (c.y - a.y) * 0.42 + out * (0.16 + 0.12 * roll()), z: a.z + (c.z - a.z) * 0.42 };
    limbs.push({ a, b, c, from: bulk * (mother === limbs[0] ? 0.46 : 0.30), to: bulk * 0.10 });
  });
  while (limbs.length < LIMBS) limbs.push({ ...limbs[1] });
  return { balls, tufts, limbs, middle };
}

/**
 * All the kinds as one table of numbers for the card, three rows a kind:
 * where a tuft is and how big, which way it faces with how open, turned and
 * sorted it is packed into one number, and the tubes at three texels each.
 *
 * @returns {{data: Float32Array, width: number, height: number, trees: object[]}}
 */
export function growTable(seed = 7) {
  const width = TUFTS, height = KINDS.length * 3;
  const data = new Float32Array(width * height * 4);
  const trees = KINDS.map((kind, k) => growTree(kind, seed + k * 101));
  trees.forEach((tree, k) => {
    tree.tufts.forEach((p, i) => {
      const a = (k * 3 * width + i) * 4, b = ((k * 3 + 1) * width + i) * 4;
      data[a] = p.x; data[a + 1] = p.y; data[a + 2] = p.z; data[a + 3] = p.size;
      data[b] = p.nx; data[b + 1] = p.ny; data[b + 2] = p.nz;
      data[b + 3] = Math.round(p.open * 255) + Math.round(p.turn * 255) * 256 + p.sort * 65536;
    });
    tree.limbs.forEach((l, i) => {
      const o = ((k * 3 + 2) * width + i * 3) * 4;
      data[o] = l.a.x; data[o + 1] = l.a.y; data[o + 2] = l.a.z; data[o + 3] = l.from;
      data[o + 4] = l.b.x; data[o + 5] = l.b.y; data[o + 6] = l.b.z; data[o + 7] = l.to;
      data[o + 8] = l.c.x; data[o + 9] = l.c.y; data[o + 10] = l.c.z; data[o + 11] = i;
    });
  });
  return { data, width, height, trees };
}

/** How many of its tufts a tree gets this many metres off. */
export function tuftsAt(distance) {
  return Math.round(Math.min(TUFTS, Math.max(150, TUFTS * Math.pow(13 / Math.max(1, distance), 1.15))));
}

/** How many tubes. */
export function limbsAt(distance) {
  return distance < 26 ? LIMBS : distance < 40 ? 8 : 5;
}
