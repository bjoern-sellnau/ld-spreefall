// Whether a place is in a house, and the nearest one to it that is not. The
// collision is walls and nothing between them, so this is a question of what a
// line out of the place crosses.
//
// It stands by itself, and asks a city only for its walls, its ground and a ray,
// because the city of version 1 is asked as well (src/ui/version1.js), and that
// has the walls but not the question.

/**
 * The feet of the outlines a point lies in, counted the usual way: a line
 * out of the middle of one crosses it an odd number of times. To either
 * side, because the line has an end, and what it ends in the middle of has
 * been crossed once as well. Every segment of one outline has the same foot
 * and the same top, which is what tells outlines apart, and a segment is in
 * every tile it crosses, so it is counted once.
 *
 * @param {object} city anything with the forEachSegmentTile of a World
 * @param {number} far how far to either side the line is followed
 * @param {number} axis 0 for a line east and west, 1 for north and south
 * @param {number} above, @param {number} upTo where the foot has to be
 * @param {number} over what the top has to be over
 * @param {Function} pick which segments of a tile there is any point in asking
 */
export function outlines(city, x, z, far, axis, above, upTo, over, pick = null) {
  const sides = new Map(), seen = new Set(), u = axis ? z : x, v = axis ? x : z;
  const dx = axis ? 0 : far, dz = axis ? far : 0;
  city.forEachSegmentTile(x - dx, z - dz, x + dx, z + dz, (segs, count) => {
    const list = pick && pick(segs), n = list ? list.length : count;
    for (let k = 0; k < n; k++) {
      const o = (list ? list[k] : k) * 6, foot = segs[o + 4];
      if (foot <= above || foot > upTo || segs[o + 5] <= over) continue;
      const v1 = segs[o + 1 - axis], v2 = segs[o + 3 - axis];
      if ((v1 > v) === (v2 > v)) continue;
      const u1 = segs[o + axis], u2 = segs[o + 2 + axis], at = u1 + ((v - v1) / (v2 - v1)) * (u2 - u1) - u;
      if (Math.abs(at) > far) continue;
      const id = `${u1},${v1},${u2},${v2},${foot}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const key = `${foot},${segs[o + 5]}`;
      let had = sides.get(key);
      if (!had) sides.set(key, had = [0, 0]);
      had[at > 0 ? 1 : 0]++;
    }
  });
  const out = [];
  for (const [key, [a, b]] of sides) if (a % 2 && b % 2) out.push(parseFloat(key));
  return out;
}

/**
 * Whether a point on the ground is in a house. Room on every side of it does not
 * say that it is in the street: the middle of a big block has more of it than most
 * streets have. Asked over the roofs of the cars, and along both axes, because
 * what a warhead has left of a wall is no outline any more.
 *
 * @param {number} far how far to either side the lines are followed: a house
 *   is not deeper than that, and further out nobody has read the walls yet
 */
export function indoors(city, x, z, far = 250) {
  const y = city.groundHeight(x, z) + 2.6;
  return [0, 1].some((axis) => outlines(city, x, z, far, axis, -Infinity, y, y).length > 0);
}

/** Whether somebody can stand there without a wall, a trunk or a car in the way. */
function room(city, x, z, radius = 0.6) {
  const g = city.groundHeight(x, z);
  let free = true;
  city.forEachSegmentTile(x - radius, z - radius, x + radius, z + radius, (segs, count) => {
    for (let i = 0; free && i < count; i++) {
      const o = i * 6;
      if (segs[o + 5] < g + 0.4 || segs[o + 4] > g + 2) continue;
      const ex = segs[o + 2] - segs[o], ez = segs[o + 3] - segs[o + 1];
      const t = Math.max(0, Math.min(1, ((x - segs[o]) * ex + (z - segs[o + 1]) * ez) / (ex * ex + ez * ez || 1)));
      if (Math.hypot(x - segs[o] - ex * t, z - segs[o + 1] - ez * t) < radius) free = false;
    }
  });
  return free;
}

/** Whether one can see a street's length from there, which tells a street or a square from a yard. */
function street(city, x, z, length = 70) {
  const y = city.groundHeight(x, z) + 1.6;
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    if (!city.raycast(x, y, z, Math.cos(a), 0, Math.sin(a), length)) return true;
  }
  return false;
}

/**
 * Where to put somebody who is sent to a place: there, unless it is in a house, and
 * then in the nearest place outside it that is not a yard one does not get out of.
 *
 * @param {object} city a World, of either version
 * @param {number} reach how far it may be, which is over the biggest of blocks
 * @returns {{x: number, z: number}}
 */
export function openNear(city, x, z, reach = 150) {
  if (!city.isLoaded(x, z) || !indoors(city, x, z)) return { x, z };
  const dry = (city.waterLevel ?? -0.9) + 0.4;
  let yard = null;
  for (let r = 1; r <= reach; r += Math.max(1, r * 0.05)) {
    const n = Math.max(12, Math.round(r * 3));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (!city.isLoaded(px, pz) || city.groundHeight(px, pz) < dry) continue;
      if (!room(city, px, pz) || indoors(city, px, pz)) continue;
      if (street(city, px, pz)) return { x: px, z: pz };
      yard = yard || { x: px, z: pz };
    }
  }
  return yard || { x, z };
}
