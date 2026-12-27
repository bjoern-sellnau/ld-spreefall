// A landmark by itself on flat ground: drawn on the outline the map has of it,
// put through the packer the whole city goes through and stood in a real World,
// so that one can walk up its steps, shoot at it and look at it from all sides
// without a city or a browser. `examine` asks all of them the same questions.
//
// Not a test itself, which is why it is not called one.

import test from 'node:test';
import assert from 'node:assert/strict';

import { town, GROUND } from './town.mjs';
import { pushFootprintCollision } from '../build-world.mjs';
import { LANDMARK_BUILDERS } from '../landmarks.mjs';
import { FOOTPRINTS } from '../footprints.mjs';
import { BUILDINGS } from '../berlin-facts.mjs';
import { Mason, facing, looking } from '../masonry.mjs';
import { Mesh } from '../mesh.mjs';
import { CharacterController } from '../../src/engine/controller.js';
import { Lattice, SOLID } from '../../src/game/lattice.js';
import { FACADE_FLAG } from '../../src/shared/constants.js';
import { pointInRing, ringCentroid } from '../geometry.mjs';

export { GROUND };

/**
 * Which way each of them looks, as east and south, whether that is its short
 * side, and how far its middle is beside the middle of its outline, to the right
 * of whoever stands in front. Two are looked for by their direction alone,
 * because no wall of theirs runs along it.
 */
export const FRONT = {
  brandenburg_gate: { way: [1, 0], short: false }, torhaus_nord: { way: [1, 0], short: true }, torhaus_sued: { way: [1, 0], short: true },
  reichstag: { way: [-1, 0], short: false }, berliner_dom: { way: [-0.84, 0.54], short: false, axis: -1.5 },
  konzerthaus: { way: [1, 0], short: false }, neue_wache: { way: [0, 1], short: true }, staatsoper: { way: [0, -1], short: true },
  altes_museum: { way: [0, 1], short: false }, nationalgalerie: { way: [0.6, 0.8], short: true }, humboldt_forum: { way: [-1, 0], short: true },
  rotes_rathaus: { way: [-0.6, -0.8], short: false }, marienkirche: { way: [-1, 0], short: true, axis: -3.6 }, nikolaikirche: { way: [-1, 0], short: true },
  franz_dom: { way: [1, 0] }, deutscher_dom: { way: [1, 0] }, hedwig: { way: [-0.4, -0.9] }, tv_tower: { way: [-1, 0] }, bahntower: { way: [1, 0] },
  bode: { way: [-0.876, -0.481], look: true }, siegessaeule: { way: [-0.994, 0.11], look: true },
};
export const KEYS = Object.keys(FRONT);

/**
 * What its builder makes of it at (0, 0), at height nought. `cut` are the doors
 * and windows let into its walls while it did: each with the way into it, and
 * `at(x, y, far)`, a place so far before it, from the middle of its foot.
 */
export function build(key, fine = true) {
  const fact = BUILDINGS.find((b) => b.key === key), { ring, holes } = FOOTPRINTS[key], mesh = new Mesh(), cut = [];
  const hole = Mason.prototype.hole;
  Mason.prototype.hole = function (q, line, z) {
    const put = (x, far) => this.spot(q.x + x, z + far), foot = this.oy + q.y, [ax, az] = put(0, 0), [bx, bz] = put(0, -1);
    const place = { wx: ax, wz: az, ix: bx - ax, iz: bz - az };
    cut.push({ ...q, deep: q.deep ?? 0.5, into: [place.ix, 0, place.iz], at: (x, y, far) => [ax - place.ix * far - place.iz * x, foot + y, az - place.iz * far + place.ix * x] });
    return hole.call(this, q, line, z);
  };
  let built;
  try {
    built = LANDMARK_BUILDERS[fact.kind](mesh, ring, 0, { h: fact.h, w: 0, d: 0, lat: 0, material: fact.material, key, holes, fine });
  } finally { Mason.prototype.hole = hole; }
  return { mesh, built, ring, holes, cut };
}

/** A place in front of it in its own terms, from a middle of its outline at (cx, cz): `along` it to the right, `out` towards whoever comes. */
export function frame(key, cx = 0, cz = 0) {
  const { way, short, axis = 0, look } = FRONT[key], { ring } = FOOTPRINTS[key];
  const f = look ? looking(ring, ...way) : facing(ring, ...way, short);
  const m = new Mason(new Mesh(), { x: cx + f.x, y: 0, z: cz + f.z, fx: f.fx, fz: f.fz });
  return { wide: f.wide, deep: f.deep, at: (along, out) => m.plan([[along + axis, out]])[0] };
}

/** The same in a World of its own, four hundred metres each way, with the landmark in the middle of it. */
export function stand(key, made = build(key)) {
  const { mesh: own, built } = made, C = 200;
  const world = town(({ mesh, collision }) => {
    const n = mesh.px.length;
    for (const k of Object.keys(own)) {
      if (!Array.isArray(own[k]) || k === 'idx') continue;
      const by = { px: C, py: GROUND, pz: C }[k] || 0;
      for (const v of own[k]) mesh[k].push(v + by);
    }
    for (const i of own.idx) mesh.idx.push(i + n);
    const put = (ring, from, to) => pushFootprintCollision(collision, ring.map(([x, z]) => [x + C, z + C]), GROUND + from, GROUND + to, 0);
    if (built && built.solid) {
      for (const r of built.solid) put(r, -1, built.top);
      for (const o of built.over || []) put(o.ring, o.from, o.to);
    } else put(made.ring, -1, BUILDINGS.find((b) => b.key === key).h);
  }, 4);
  return { world, ...frame(key, C, C) };
}

/**
 * Somebody walks it: from the first of these places towards each of the others in
 * turn, until they are there or get no further. Places are along and out.
 * @returns {{at: number[], up: number, came: boolean, highest: number}} where they
 *   ended, along and out, how high above the ground, and whether that was the last place
 */
export function walk({ world, at }, places, speed = 3) {
  const c = new CharacterController(world), own = (() => {
    const [ox, oz] = at(0, 0), [ax, az] = at(1, 0), [bx, bz] = at(0, 1);
    return () => [(c.x - ox) * (ax - ox) + (c.z - oz) * (az - oz), (c.x - ox) * (bx - ox) + (c.z - oz) * (bz - oz)];
  })();
  c.teleport(...at(...places[0]));
  let came = true, highest = 0;
  for (const place of places.slice(1)) {
    const [tx, tz] = at(...place);
    let best = Infinity, stuck = 0;
    for (;;) {
      const dx = tx - c.x, dz = tz - c.z, d = Math.hypot(dx, dz);
      if (d < 0.15) break;
      if (d < best - 0.02) { best = d; stuck = 0; } else if (++stuck > 60) { came = false; break; }
      c.step(1 / 60, dx / d * speed, dz / d * speed, false);
      highest = Math.max(highest, c.y - GROUND);
    }
    if (!came) break;
  }
  for (let i = 0; i < 60; i++) c.step(1 / 60, 0, 0, false);
  return { at: own(), up: c.y - GROUND, came, highest };
}

/**
 * A look at a mesh without the game: for every point of a picture what is nearest
 * there, and whether one sees it from in front. The game leaves out whatever is
 * seen from behind, so where the nearest thing is a back one looks into the
 * building. What stands behind clear glass is meant to be seen from everywhere.
 * @param {number[]} from where one stands, and `to` where one looks: x, height, z
 * @returns {{seen: number, backs: number}} points that show it, and that show a back
 */
export function look(mesh, from, to, { fov = 56, W = 640, H = 400 } = {}) {
  const n = mesh.px.length, unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((q) => q / l); };
  const f = unit([0, 1, 2].map((i) => to[i] - from[i])), r = unit([-f[2], 0, f[0]]);
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]], k = 1 / Math.tan(fov * Math.PI / 360) * H / 2;
  const sx = new Float32Array(n), sy = new Float32Array(n), near = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = mesh.px[i] - from[0], y = mesh.py[i] - from[1], z = mesh.pz[i] - from[2], d = x * f[0] + y * f[1] + z * f[2];
    near[i] = d > 0.05 ? 1 / d : -1;
    sx[i] = W / 2 + (x * r[0] + y * r[1] + z * r[2]) * k / d; sy[i] = H / 2 - (x * u[0] + y * u[1] + z * u[2]) * k / d;
  }
  const front = new Float32Array(W * H), back = new Float32Array(W * H);
  for (let t = 0; t < mesh.idx.length; t += 3) {
    const a = mesh.idx[t], b = mesh.idx[t + 1], c = mesh.idx[t + 2];
    if (near[a] < 0 || near[b] < 0 || near[c] < 0) continue;
    const area = (sx[b] - sx[a]) * (sy[c] - sy[a]) - (sx[c] - sx[a]) * (sy[b] - sy[a]);
    if (Math.abs(area) < 1e-9) continue;
    const into = area < 0 ? front : back;
    const x0 = Math.max(0, Math.ceil(Math.min(sx[a], sx[b], sx[c]) - 0.5)), x1 = Math.min(W - 1, Math.floor(Math.max(sx[a], sx[b], sx[c]) - 0.5));
    const y0 = Math.max(0, Math.ceil(Math.min(sy[a], sy[b], sy[c]) - 0.5)), y1 = Math.min(H - 1, Math.floor(Math.max(sy[a], sy[b], sy[c]) - 0.5));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5, py = y + 0.5;
        const p = ((sx[b] - px) * (sy[c] - py) - (sx[c] - px) * (sy[b] - py)) / area, q = ((sx[c] - px) * (sy[a] - py) - (sx[a] - px) * (sy[c] - py)) / area;
        if (p < 0 || q < 0 || p + q > 1) continue;
        const w = near[a] * p + near[b] * q + near[c] * (1 - p - q), o = y * W + x;
        if (w > into[o]) into[o] = w;
      }
    }
  }
  let seen = 0, backs = 0;
  for (let o = 0; o < W * H; o++) {
    if (!front[o] && !back[o]) continue;
    seen++;
    if (back[o] > front[o] * 1.0006 + 1e-9) backs++;
  }
  return { seen, backs };
}

/** How far away the nearest thing is that one sees from o along d (which has length one), and Infinity if there is none. `hit.at` is a corner of it. */
export function sight(mesh, o, d, hit = {}) {
  const { idx: I, px: X, py: Y, pz: Z } = mesh;
  let best = Infinity;
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i], b = I[i + 1], c = I[i + 2];
    const ex = X[b] - X[a], ey = Y[b] - Y[a], ez = Z[b] - Z[a], fx = X[c] - X[a], fy = Y[c] - Y[a], fz = Z[c] - Z[a];
    const px = d[1] * fz - d[2] * fy, py = d[2] * fx - d[0] * fz, pz = d[0] * fy - d[1] * fx, det = ex * px + ey * py + ez * pz;
    if (det < 1e-9) continue;
    const tx = o[0] - X[a], ty = o[1] - Y[a], tz = o[2] - Z[a], u = tx * px + ty * py + tz * pz;
    if (u < 0 || u > det) continue;
    const qx = ty * ez - tz * ey, qy = tz * ex - tx * ez, qz = tx * ey - ty * ex, v = d[0] * qx + d[1] * qy + d[2] * qz;
    if (v < 0 || u + v > det) continue;
    const t = (fx * qx + fy * qy + fz * qz) / det;
    if (t > 0 && t < best) { best = t; hit.at = a; }
  }
  return best;
}

/** How far a place is outside a plan, in metres, and 0 inside it. */
export function outside(x, z, ring) {
  if (pointInRing(x, z, ring)) return 0;
  let least = Infinity;
  ring.forEach(([ax, az], i) => {
    const [bx, bz] = ring[(i + 1) % ring.length], ex = bx - ax, ez = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
    least = Math.min(least, Math.hypot(ax + ex * t - x, az + ez * t - z));
  });
  return least;
}

/**
 * Everything one can ask of any landmark. What it gives back builds it, once.
 * @param {string} key which one
 * @param {object} o `out`: how far its steps and cornices reach over the outline
 *   the map has of it; `fine`, `far`: the most triangles it may have near by and
 *   from the air; `open`: for how many of a thousand points one may see a back
 *   (3 for a dome of glass); `stands`: how far a flag of it is over its height;
 *   `up`: walks, each a list of places, along and out from its middle, and how
 *   high above the street one is at the last of them;
 *   `shut`: false if one can walk through it; `also`: how high up to shoot at it
 *   besides where all of them are shot at, because it has something there;
 *   `doors`: how many of its openings begin at a floor one can stand on
 */
export function examine(key, { out, fine, far, open = 1, stands = 0.4, up = [], shut = true, also = [], doors = 1 }) {
  const fact = BUILDINGS.find((b) => b.key === key), kept = {};
  const made = (near = true) => (kept[near] ||= build(key, near));
  const top = (mesh) => mesh.py.reduce((a, b) => Math.max(a, b), -Infinity);

  test(`${key}: it is sound, near by and from the air`, () => {
    for (const near of [true, false]) {
      const { mesh, ring } = made(near), n = mesh.px.length, T = mesh.idx.length / 3, what = near ? 'near by' : 'from the air';
      assert.ok(T <= (near ? fine : far), `${T} triangles ${what}`);
      assert.ok(T > (near ? fine : far) * 0.8, `${T} triangles ${what}, and there were more`);
      for (const k of ['px', 'py', 'pz', 'nx', 'ny', 'nz', 'u', 'v', 'mat', 'seed', 'ao']) assert.ok(mesh[k].length === n && mesh[k].every(Number.isFinite), `${what}: ${k}`);
      assert.ok(mesh.idx.every((i) => i >= 0 && i < n), what);
      // The seed says whose stones they are, and by that one house is told from the next.
      assert.equal(new Set(mesh.seed.map((s) => s & 63)).size, 1, `${what}: more than one house`);
      if (near && fine > 1000) assert.ok(mesh.flags.every((f) => f & FACADE_FLAG.LANDMARK), 'not all of it is a landmark');
      // Every triangle is wound the way its corners look, or the game leaves it out.
      let wrong = 0, reach = 0, low = Infinity;
      for (let t = 0; t < mesh.idx.length; t += 3) {
        const [a, b, c] = [mesh.idx[t], mesh.idx[t + 1], mesh.idx[t + 2]], { px: X, py: Y, pz: Z } = mesh;
        const ux = X[b] - X[a], uy = Y[b] - Y[a], uz = Z[b] - Z[a], vx = X[c] - X[a], vy = Y[c] - Y[a], vz = Z[c] - Z[a];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
        const dot = [mesh.nx, mesh.ny, mesh.nz].reduce((s, N, k) => s + (N[a] + N[b] + N[c]) * [nx, ny, nz][k], 0);
        if (l > 1e-6 && dot < -0.02 * l) wrong++;
      }
      assert.ok(wrong <= T * 0.002, `${what}: ${wrong} triangles of ${T} look the other way`);
      for (let i = 0; i < n; i++) { reach = Math.max(reach, outside(mesh.px[i], mesh.pz[i], ring)); low = Math.min(low, mesh.py[i]); }
      assert.ok(reach <= out, `${what}: ${reach.toFixed(2)} m over its outline`);
      assert.ok(low <= -0.5, `${what}: it does not go down into the ground`);
      const high = top(mesh) - fact.h;
      assert.ok(high > (near ? -0.4 : -4) && high < stands, `${what}: ${top(mesh).toFixed(2)} m high, and it should be ${fact.h}`);
    }
  });

  test(`${key}: nobody looks into it from outside`, () => {
    for (const near of [true, false]) {
      const { mesh } = made(near), g = frame(key), high = top(mesh), d = Math.max(g.wide, g.deep) * 0.5 + Math.max(14, Math.min(60, high * 0.6));
      for (const [a, o, above] of [[0, 1], [1, 0], [0, -1], [-1, 0], [0.7, 0.7], [-0.7, -0.7], [0.8, 0.6, true], [-0.6, -0.8, true]]) {
        const [x, z] = g.at(a * d, o * d), { seen, backs } = look(mesh, [x, above ? high * 0.8 + 12 : 1.7, z], [0, above ? high * 0.3 : Math.min(high * 0.45, 22), 0]);
        assert.ok(seen > 5000, `only ${seen} points of it from ${a}, ${o}`);
        assert.ok(backs <= seen * open / 1000 + 12, `${near ? 'near by' : 'the one from the air'}, from ${a}, ${o}${above ? ' above' : ''}: ${backs} of ${seen} points show a back`);
      }
    }
  });

  test(`${key}: nothing stands in its doors and windows, and the doors go down to the floor`, () => {
    const { mesh, cut } = made(), shut = [], ways = [], s = stand(key, made()), c = new CharacterController(s.world);
    for (const q of cut) {
      if (q.fill === null) continue;
      if (q.fill !== 'niche' && q.h > 3) {
        // Whoever comes to stand before it: how far up its foot is for them.
        const [x, y, z] = q.at(0, 0, 0.8);
        c.teleport(x + 200, z + 200, GROUND + y + 0.6);
        for (let i = 0; i < 60; i++) c.step(1 / 60, 0, 0, false);
        if (Math.abs(GROUND + y - c.y) < 0.35) ways.push(`${q.w.toFixed(1)} by ${q.h.toFixed(1)} m, ${(GROUND + y - c.y).toFixed(2)} over a floor at ${(c.y - GROUND).toFixed(2)}`);
      }
      const free = (x, y, far) => sight(mesh, q.at(x, y, far), q.into) - far, name = `${q.w.toFixed(1)} by ${q.h.toFixed(1)} m at ${q.at(0, 0, 0).map((v) => v.toFixed(1))}`;
      // From close by all of it down to its foot, unless somebody of stone stands in it.
      for (const [what, y, wide] of [['foot', Math.min(0.18, q.h * 0.1), 0.3], ['lower half', Math.min(0.8, q.h * 0.3), 0.46], ['middle', q.h / 2, 0.46], ['upper half', q.h * 0.8, 0.12]]) {
        if (q.fill === 'niche' && y > q.h * 0.4) continue;
        if ([-wide, wide].some((x) => free(x * q.w, y, 1.6) < Math.min(q.deep, 0.3) / 2 - 0.02)) { shut.push(`the ${what} of ${name}`); break; }
      }
      // And no column right before it.
      if (q.fill !== 'niche' && [-0.12, 0.12].every((x) => free(x * q.w, q.h / 2, 4.5) < 0)) shut.push(`${name}, by a column`);
    }
    assert.deepEqual(shut.slice(0, 12), [], `${shut.length} of ${cut.length} have something before them`);
    assert.equal(ways.length, doors, `doors: ${ways.join(' | ')}`);
  });

  // At the height of a gun nothing may be off. Higher up a roof is a pile of
  // boxes to a bullet, and there one in twenty five may miss or hit by a little.
  const meets = (H, far_, share, some = 0) => {
    const { mesh } = made(), s = stand(key, made()), g = frame(key), off = [];
    let n = 0;
    for (const [side, half, front] of [[0, g.wide / 2, g.deep / 2], [1, g.deep / 2, g.wide / 2], [2, g.wide / 2, g.deep / 2], [3, g.deep / 2, g.wide / 2]]) {
      const D = front + 30, [x0, z0] = g.at(0, 0), [x1, z1] = g.at(...[[0, -1], [-1, 0], [0, 1], [1, 0]][side]), d = [x1 - x0, 0, z1 - z0];
      const from = (a) => g.at(...[[a, D], [D, a], [a, -D], [-D, a]][side]);
      const seen = (a) => { const [x, z] = from(a); return Math.min(2 * D, sight(mesh, [x, H, z], d)); };
      const solid = (a) => { const [x, z] = from(a), h = s.world.raycast(x + 200, GROUND + H, z + 200, ...d, 2 * D); return h && h.kind === 'wall' ? h.t : 2 * D; };
      for (let a = -half + 0.6; a < half - 0.5; a += 1.9) {
        const p = seen(a), q = solid(a), same = (u, v) => Math.abs(u - v) < far_;
        n++;
        // Along the edge of something the one can just miss what the other hits.
        if (same(p, q) || [0.45, -0.45].some((e) => same(p, solid(a + e)) || same(seen(a + e), q))) continue;
        off.push(`${['in front', 'on the right', 'behind', 'on the left'][side]} at ${a.toFixed(1)}: seen ${(D - p).toFixed(1)}, solid ${(D - q).toFixed(1)}`);
      }
    }
    assert.ok(n > 15);
    assert.ok(off.length <= share * n + some, `${H.toFixed(0)} m up ${off.length} of ${n} shots end where nothing is to be seen, or go through what is:\n${off.slice(0, 12).join('\n')}`);
  };
  test(`${key}: what one sees is what stops one`, () => {
    meets(2, 1.75, 0);
    for (const share of [0.28, 0.5, 0.72]) meets(Math.max(4, top(made().mesh) * share), 2.5, 0.04);
    for (const H of also) meets(H, 2.5, 0, 2);
  });

  test(`${key}: one house to whoever blows it up, and it stands by itself`, () => {
    const { world } = stand(key, made()), L = new Lattice(world);
    L.prepare(world.minX + 1, world.minZ + 1, world.maxX - 1, world.maxZ - 1);
    assert.equal([...L.tiles.values()].reduce((a, t) => a + t.things.length, 0), 0, 'a piece of it is taken for a lamp or a bin');
    const cols = [...L.cols.values()].filter((c) => c.ys), seen = new Set();
    assert.ok(cols.length > 10, `${cols.length} columns`);
    assert.equal(new Set(cols.map((c) => c.house && c.house.kind)).size, 1);
    assert.ok(cols.some((c) => c.st.some((b) => b & SOLID)));
    for (const c of cols) {
      if (seen.has(c)) continue;
      const r = L.about([c]).solve();
      seen.add(c);
      assert.equal(r.falling().length, 0, 'some of it falls and nobody has touched it');
      assert.ok(!r.tipping(), 'it tips over and nobody has touched it');
      if (seen.size > 60) break;
    }
  });

  test(`${key}: ${up.length ? 'one walks up its steps and in no further than its doors' : 'one does not walk into it'}`, () => {
    const s = stand(key, made());
    for (const [places, high] of up) {
      const w = walk(s, places);
      assert.ok(w.came, `stopped at ${w.at.map((v) => v.toFixed(1))}, ${w.up.toFixed(2)} m up, on the way to ${places.at(-1)}`);
      assert.ok(Math.abs(w.up - high) < 0.08, `${w.up.toFixed(2)} m up at ${w.at.map((v) => v.toFixed(1))}, and it should be ${high}`);
    }
    if (!shut) return;
    for (const [a, o] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
      const d = [s.wide / 2 + 20, s.deep / 2 + 20], w = walk(s, [[a * d[0], o * d[1]], [-a * d[0], -o * d[1]]]);
      assert.ok(!w.came, `one walks right through it from ${a}, ${o}`);
    }
    // Whoever comes down in one of its courts stays there.
    for (const yard of made().holes || []) {
      const c = new CharacterController(s.world), [x, z] = ringCentroid(yard);
      for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
        c.teleport(x + 200, z + 200);
        for (let i = 0; i < 1200; i++) c.step(1 / 60, dx * 3, dz * 3, false);
        assert.ok(outside(c.x - 200, c.z - 200, yard) < 0.3 && c.y - GROUND < 0.5, `one walks out of a court through the wall, to ${(c.x - 200).toFixed(1)}, ${(c.z - 200).toFixed(1)}, ${(c.y - GROUND).toFixed(1)} m up`);
      }
    }
  });
  return made;
}

/** Up the steps in front to a floor so high, from side to side of it, and down again. */
export const porch = (out, far, high, side) => [
  [[[0, out], [0, far], [side, far], [-side, far]], high],
  [[[0, out], [0, far], [0, out]], 0],
];
