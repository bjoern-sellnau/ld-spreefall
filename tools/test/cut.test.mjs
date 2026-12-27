// A tile put together out of what it was and what has gone from it.

import test from 'node:test';
import assert from 'node:assert/strict';

import { Lattice } from '../../src/game/lattice.js';
import { Cutter, Sink, PART } from '../../src/game/cut.js';
import { tileMesh } from '../../src/engine/world.js';
import { MAT, FACADE_FLAG, VERTEX_STRIDE, POS_SCALE, UV_SCALE } from '../../src/shared/constants.js';
import { town, GROUND } from './town.mjs';
import { loadWorld, opts } from './core.mjs';

/** One house of brick, ten rooms by three, five storeys. */
const block = () => ({ house }) => house(20, 20, 60, 32);

function set(build, tiles = 1) {
  const world = town(build, tiles), L = new Lattice(world), C = new Cutter(world, L);
  L.prepare(world.minX + 1, world.minZ + 1, world.maxX - 1, world.maxZ - 1);
  return { world, L, C };
}

/** Takes cells out and puts every tile that shows it together again. */
function without({ L, C }, cells) {
  const dirty = new Set();
  for (const [x, z, k] of cells) { const c = L.columnAt(x, z); L.take(c, k); C.mark(c, dirty); }
  for (const t of dirty) C.compose(t);
  return dirty;
}

/** Every triangle of a tile, with its middle, its size and what is on it. */
function triangles(world, t = 0) {
  const m = tileMesh(world.tiles[t]), v = m.view, [ox, oz] = world.tileOrigin(t);
  const out = [];
  for (let i = 0; i < m.iCount; i += 3) {
    const o = [0, 1, 2].map((k) => m.vOff + (m.i32 ? v.getUint32(m.iOff + (i + k) * 4, true) : v.getUint16(m.iOff + (i + k) * 2, true)) * VERTEX_STRIDE);
    const p = o.map((q) => [v.getInt16(q, true) / POS_SCALE + ox, v.getInt16(q + 2, true) / POS_SCALE, v.getInt16(q + 4, true) / POS_SCALE + oz]);
    const a = p[1].map((w, j) => w - p[0][j]), b = p[2].map((w, j) => w - p[0][j]);
    const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = Math.hypot(...n);
    out.push({
      p, mid: [0, 1, 2].map((j) => (p[0][j] + p[1][j] + p[2][j]) / 3), area: l / 2, n: n.map((w) => w / (l || 1)),
      mat: v.getUint8(o[2] + 14), levels: v.getUint8(o[2] + 16), flags: v.getUint8(o[2] + 17),
      uv: o.map((q) => [v.getInt16(q + 10, true) / UV_SCALE, v.getInt16(q + 12, true) / UV_SCALE]),
    });
  }
  return out;
}
const outside = (q) => q.mat < MAT.INSIDE && !(q.flags & FACADE_FLAG.GROUND);
const sum = (list) => list.reduce((a, q) => a + q.area, 0);
/** What a level line meets first, going north from the street at z = 10. */
const met = (world, x, y) => { const h = world.raycast(x, y, 10, 0, 0, 1, 60); return h && h.distance !== undefined ? h.distance : h ? h.t : null; };

test('a tile nothing has happened in is left as it came', () => {
  const s = set(block());
  assert.equal(s.C.compose(0), false);
  assert.ok(!s.world.tiles[0].mesh);
});

test('a house that has been looked at and not hurt has the same walls and the same way round it', () => {
  const s = set(block());
  const before = sum(triangles(s.world).filter(outside)), walls = s.world.segments(0).length;
  const dirty = new Set();
  for (const c of s.L.cols.values()) if (c.ys) s.C.mark(c, dirty);
  assert.ok(s.C.compose(0));
  const now = triangles(s.world);
  assert.ok(Math.abs(sum(now.filter(outside)) - before) < before * 2e-4, 'not a square decimetre of front is lost by cutting it up');
  assert.equal(s.world.segments(0).length, walls);
  assert.equal(now.filter((q) => q.mat >= MAT.INSIDE).length, 0, 'and nobody has built rooms no one can see');
});

test('where cells have gone there is nothing but the ragged edge of what stands', () => {
  const s = set(block());
  assert.ok(Math.abs(met(s.world, 38, GROUND + 1.6) - 10) < 0.1, 'the front was there');
  without(s, [[38, 22, 0], [38, 22, 1], [42, 22, 0], [42, 22, 1]]);
  const c = s.L.columnAt(38, 22), top = c.ys[2];
  const left = triangles(s.world).filter((q) => outside(q) && q.mid[0] > 36 && q.mid[0] < 44 && q.mid[2] < 21 && q.mid[1] < top);
  assert.ok(left.length > 0, 'the edge is not a line');
  for (const q of left) {
    const far = Math.min(q.mid[0] - 36, 44 - q.mid[0], top - q.mid[1]);
    assert.ok(far < 1, `nothing hangs in the middle of the gap, but there is something ${far.toFixed(2)} m into it`);
  }
  const met0 = met(s.world, 40, GROUND + 1.6);
  assert.ok(met0 === null || met0 > 13.5, 'one can walk in');
  assert.ok(Math.abs(met(s.world, 34, GROUND + 1.6) - 10) < 0.1, 'beside it the wall stands');
  assert.ok(Math.abs(met(s.world, 40, top + 1) - 10) < 0.1, 'and over it');
});

test('what stands beside a gap has its windows where it had them, on whichever side of nought its chart lies', () => {
  for (const [du, dv] of [[0, 0], [-23, -4], [-700, 2]]) {
    const s = set(({ house, mesh }) => {
      const from = mesh.vertexCount;
      house(20, 20, 60, 32);
      for (let i = from; i < mesh.vertexCount; i++) if (mesh.levels[i]) { mesh.u[i] += du; mesh.v[i] += dv; }
    });
    const front = () => triangles(s.world).filter((q) => outside(q) && q.levels && q.n[2] < -0.9);
    // On this front the chart runs along with x one way or the other, and up with y.
    const said = (q) => q.p.map((p, k) => [p, q.uv[k]]), [[p0, c0]] = said(front()[0]), other = front().flatMap(said).find(([p]) => Math.abs(p[0] - p0[0]) > 5);
    const way = Math.sign((other[1][0] - c0[0]) / (other[0][0] - p0[0])), check = (when) => {
      for (const q of front()) for (const [p, c] of said(q)) {
        assert.ok(Math.abs(c[0] - c0[0] - way * (p[0] - p0[0])) < 0.1, `${when}, moved by ${du}: ${c[0]} across at ${p[0]}`);
        assert.ok(Math.abs(c[1] - c0[1] - (p[1] - p0[1])) < 0.1, `${when}, moved by ${dv}: ${c[1]} up at ${p[1]}`);
      }
    };
    const n = front().length;
    check('as it came');
    without(s, [[22, 21, 2], [26, 21, 2], [26, 21, 3]]);
    assert.notEqual(front().length, n);
    check('with a hole in it');
  }
});

test('beside a gap there are rooms, and they stay inside their house', () => {
  const s = set(block());
  without(s, [[38, 22, 1], [42, 22, 1]]);
  const c = s.L.columnAt(38, 22), rooms = triangles(s.world).filter((q) => q.mat >= MAT.INSIDE);
  const has = (part) => rooms.some((q) => q.mat === MAT.INSIDE && (q.flags & 7) === part);
  assert.ok(has(PART.FLOOR) && has(PART.CEILING) && has(PART.WALL) && has(PART.BREAK));
  for (const q of rooms) {
    for (const p of q.p) {
      assert.ok(p[0] > 19.9 && p[0] < 60.1 && p[2] > 19.9 && p[2] < 32.1, `a corner of a room at ${p.map((w) => w.toFixed(2))}`);
      assert.ok(p[1] > GROUND - 1.3 && p[1] < GROUND + 18.3);
    }
    assert.ok(Math.abs(q.mid[0] - 40) < 14, 'nobody lays floors at the far end of the house');
  }
  // The floor under the gap is there to stand on: the storey under it stands.
  assert.ok(rooms.some((q) => (q.flags & 7) === PART.FLOOR && Math.abs(q.mid[1] - c.ys[1]) < 0.03 && Math.abs(q.mid[0] - 38) < 2 && q.n[1] > 0.9));
});

test('a shell leaves a hole to look through, and the wall over it', () => {
  const s = set(block());
  const before = sum(triangles(s.world).filter(outside));
  const c = s.L.columnAt(38, 22), dirty = new Set();
  s.C.holes.set(c.key, [{ x: 38, y: GROUND + 2, z: 20, r: 1.1 }]);
  s.C.mark(c, dirty);
  s.C.compose(0);
  const lost = before - sum(triangles(s.world).filter(outside));
  assert.ok(lost > 1.8 && lost < 4.2, `a hole of ${lost.toFixed(2)} square metres`);
  const through = met(s.world, 38, GROUND + 2);
  assert.ok(through === null || through > 11, 'a round goes in');
  assert.ok(Math.abs(met(s.world, 38, GROUND + 3.4) - 10) < 0.1);
  assert.ok(Math.abs(met(s.world, 36.4, GROUND + 2) - 10) < 0.1);
});

test('the same things gone make the same tile, whatever went first', () => {
  const a = set(block()), b = set(block());
  without(a, [[38, 22, 2]]); without(a, [[42, 22, 2], [38, 26, 2]]);
  without(b, [[42, 22, 2]]); without(b, [[38, 26, 2]]); without(b, [[38, 22, 2]]);
  const ma = tileMesh(a.world.tiles[0]), mb = tileMesh(b.world.tiles[0]);
  assert.deepEqual(new Set(triangles(a.world).map((q) => q.p.flat().join())), new Set(triangles(b.world).map((q) => q.p.flat().join())));
  assert.equal(ma.iCount, mb.iCount);
});

test('what is given back is the house as it was', () => {
  const s = set(block());
  without(s, [[38, 22, 0], [42, 22, 0]]);
  assert.ok(s.world.tiles[0].mesh);
  for (const c of s.L.cols.values()) if (c.ys) s.L.give(c);
  s.C.clear();
  assert.equal(s.C.compose(0), true, 'the card has to be told');
  assert.ok(!s.world.tiles[0].mesh);
  assert.ok(Math.abs(met(s.world, 38, GROUND + 1.6) - 10) < 0.1);
});

test('a district that was let go and fetched again comes back in ruins', () => {
  const s = set(block());
  without(s, [[38, 22, 0], [42, 22, 0]]);
  const was = triangles(s.world).length;
  s.L.drop([0]);
  s.world.tiles[0].mesh = null; s.world.collisionCache.clear();
  s.L.prepare(1, 1, 99, 99);
  s.C.touched.clear();
  const dirty = new Set();
  for (const key of s.L.lost.keys()) s.C.mark(s.L.cols.get(key), dirty);
  for (const t of dirty) s.C.compose(t);
  assert.equal(triangles(s.world).length, was);
});

test('a lamp that was hit lies in the road and is nothing to bump into', () => {
  const post = ({ mesh, collision }) => {
    // A post of four sides, like the ones of the city.
    const x = 70, z = 40, h = 0.09;
    const ring = [[x - h, z - h], [x + h, z - h], [x + h, z + h], [x - h, z + h]];
    for (let i = 0; i < 4; i++) {
      const a = ring[i], b = ring[(i + 1) % 4], nx = b[1] - a[1], nz = a[0] - b[0], l = Math.hypot(nx, nz);
      const q = [[a[0], GROUND + 6, a[1]], [b[0], GROUND + 6, b[1]], [b[0], GROUND, b[1]], [a[0], GROUND, a[1]]]
        .map((p) => mesh.vertex(p[0], p[1], p[2], nx / l, 0, nz / l, 0, 0, MAT.METAL, 1, 0, FACADE_FLAG.NO_WINDOWS, 0, 255));
      mesh.quad(...q);
      collision.push({ x1: a[0], z1: a[1], x2: b[0], z2: b[1], base: GROUND, top: GROUND + 6 });
    }
  };
  const s = set(post);
  const t = s.L.readTile(0), thing = t.things.find((q) => Math.abs(q.x - 70) < 0.3 && Math.abs(q.z - 40) < 0.3);
  assert.ok(thing, 'it is a thing of its own');
  assert.ok(s.world.segments(0).length > 0);
  s.C.moved.set(0, new Map([[thing.id, { as: 'over', a: -Math.PI / 2 * 0.98, dx: 1, dz: 0, sink: 0 }]]));
  s.C.compose(0);
  const metal = triangles(s.world).filter((q) => q.mat === MAT.METAL);
  const high = Math.max(...metal.flatMap((q) => q.p.map((p) => p[1]))), far = Math.max(...metal.flatMap((q) => q.p.map((p) => Math.abs(p[0] - 70))));
  assert.ok(high < GROUND + 0.6 && far > 5.5, `it lies: ${high - GROUND} m high, ${far} m long`);
  assert.equal(s.world.segments(0).length, 0);
});

test('a gap has a ragged edge on every side of it where something stands, in a front and in a roof', () => {
  const s = set(block()), c = s.L.columnAt(38, 22), roof = s.L.columnAt(38, 26);
  without(s, [[38, 22, 2], [38, 26, roof.n - 1]]);
  const all = triangles(s.world).filter(outside), top = roof.ys[roof.n];
  // Something that has gone from there on: two of its corners on the line it broke along, somewhere in the middle of that.
  const edge = (list, on, at, along, lo, hi) => list.some(({ p }) => [0, 1, 2].some((i) => {
    const a = p[i], b = p[(i + 1) % 3], m = (a[along] + b[along]) / 2;
    return Math.abs(a[on] - at) < 0.03 && Math.abs(b[on] - at) < 0.03 && Math.abs(a[along] - b[along]) > 0.1 && m > lo + 1 && m < hi - 1;
  }));
  const front = all.filter((q) => Math.abs(q.mid[2] - 20) < 0.3 && q.mid[0] > 36 && q.mid[0] < 40 && q.mid[1] > c.ys[2] && q.mid[1] < c.ys[3]);
  assert.ok(edge(front, 0, 36, 1, c.ys[2], c.ys[3]), 'to the west');
  assert.ok(edge(front, 0, 40, 1, c.ys[2], c.ys[3]), 'to the east');
  assert.ok(edge(front, 1, c.ys[2], 0, 36, 40), 'under it');
  assert.ok(edge(front, 1, c.ys[3], 0, 36, 40), 'over it');
  const lid = all.filter((q) => Math.abs(q.mid[1] - top) < 0.3 && q.n[1] > 0.9 && q.mid[0] > 36 && q.mid[0] < 40 && q.mid[2] > 24 && q.mid[2] < 28);
  assert.ok(sum(lid) > 0.2 && sum(lid) < 10, `${sum(lid).toFixed(1)} of the sixteen square metres of roof are left`);
  for (const [on, at, along, lo, hi] of [[0, 36, 2, 24, 28], [0, 40, 2, 24, 28], [2, 24, 0, 36, 40], [2, 28, 0, 36, 40]]) assert.ok(edge(lid, on, at, along, lo, hi), `the roof at ${on ? 'z' : 'x'} = ${at}`);
});

/** Square metres of what was drawn of a house on a piece of it, without the floors and torn sides a piece is given. */
function skin(C, cells) {
  const [c] = cells[0], k = new Sink(C.lattice.xOf(c.cx) + 2, c.ys[0] + 9, C.lattice.zOf(c.cz) + 2);
  C.chunk(cells, k);
  let area = 0;
  for (let i = 0; i < k.m; i += 3) {
    const o = [0, 1, 2].map((j) => k.idx[i + j] * VERTEX_STRIDE);
    if (k.view.getUint8(o[2] + 14) >= MAT.INSIDE) continue;
    const [q, a, b] = o.map((w) => [0, 2, 4].map((j) => k.view.getInt16(w + j, true) / POS_SCALE)), e = a.map((w, j) => w - q[j]), f = b.map((w, j) => w - q[j]);
    area += Math.hypot(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]) / 2;
  }
  return area;
}

test('a house cut out storey by storey is the house, with nothing of it missing and nothing twice', () => {
  // One that lies askew to the squares: at its ends one column has what is left of two.
  const s = set(({ house }) => house(21.3, 20.7, 56.6, 32.5));
  assert.ok([...s.L.cols.values()].some((c) => c.into), 'a column that is part of the next');
  const drawn = sum(triangles(s.world).filter(outside)), cols = [...s.L.cols.values()].filter((c) => c.ys && !c.into);
  let one = 0, all = 0;
  for (const c of cols) {
    const each = Array.from({ length: c.n }, (_, k) => skin(s.C, [[c, k]])), whole = skin(s.C, each.map((_, k) => [c, k]));
    one += each.reduce((a, w) => a + w, 0); all += whole;
    // Two with another between them, as one piece.
    assert.ok(Math.abs(skin(s.C, [[c, 0], [c, 2]]) - each[0] - each[2]) < 0.02 * each[0] + 0.02, `the first and the third of column ${c.key}`);
  }
  assert.ok(drawn > 1500 && Math.abs(all - drawn) < drawn * 0.005, `whole columns: ${all.toFixed(1)} of ${drawn.toFixed(1)} square metres`);
  assert.ok(Math.abs(one - drawn) < drawn * 0.005, `one storey at a time: ${one.toFixed(1)} of ${drawn.toFixed(1)}`);
});

test('and so is the Brandenburg Gate, which is thousands of small stones', opts, () => {
  const world = loadWorld(), L = new Lattice(world), C = new Cutter(world, L);
  L.prepare(-24, -12, 24, 18);
  const cols = [...L.cols.values()].filter((c) => c.ys && !c.into && c.n > 2 && c.refs.length > 1000 && Math.hypot(L.xOf(c.cx) + 2, L.zOf(c.cz) - 1) < 30);
  assert.ok(cols.length > 12, `${cols.length} columns of it`);
  for (const c of cols) {
    const each = Array.from({ length: c.n }, (_, k) => skin(C, [[c, k]])), whole = skin(C, each.map((_, k) => [c, k])), one = each.reduce((a, w) => a + w, 0);
    assert.ok(whole > 20 && Math.abs(one - whole) < whole * 0.004, `column ${c.key}: ${one.toFixed(1)} storey by storey, ${whole.toFixed(1)} at once`);
    const two = skin(C, [[c, 0], [c, 2]]);
    assert.ok(Math.abs(two - each[0] - each[2]) < two * 0.004, `column ${c.key}: ${two.toFixed(1)}, and ${(each[0] + each[2]).toFixed(1)} for the first and the third`);
  }
});

test('when all of the Gate has gone, not a chip of it hangs in the air', opts, () => {
  const world = loadWorld(), L = new Lattice(world), C = new Cutter(world, L), dirty = new Set();
  L.prepare(-40, -36, 40, 42);
  const high = (list) => list.filter((q) => outside(q) && q.area > 1e-5 && Math.hypot(q.mid[0], q.mid[2] - 3) < 26 && q.mid[1] > world.groundHeight(q.mid[0], q.mid[2]) + 2.5);
  const round = [-1, 1].flatMap((a) => [-1, 1].map((b) => world.tileIndex(a * 10, b * 10))), left = () => round.flatMap((t) => high(triangles(world, t)));
  assert.ok(left().length > 20000);
  for (const c of L.cols.values()) if (c.ys && !c.into && Math.hypot(L.xOf(c.cx) + 2, L.zOf(c.cz) - 1) < 36) for (let k = 0; k < c.n; k++) if (c.stands(k)) { L.take(c, k); C.mark(c, dirty); }
  for (const t of dirty) C.compose(t);
  assert.equal(left().length, 0);
});

test('a piece that falls is what was there, and a slab of front has a thickness', () => {
  const s = set(block());
  const c = s.L.columnAt(38, 22), y = (c.ys[1] + c.ys[2]) / 2;
  const sink = new Sink(38, y, 22);
  s.C.chunk([[c, 1]], sink);
  assert.ok(sink.m > 0);
  let front = 0;
  for (let i = 0; i < sink.n; i++) {
    const o = i * VERTEX_STRIDE, v = sink.view;
    const x = v.getInt16(o, true) / POS_SCALE, z = v.getInt16(o + 4, true) / POS_SCALE, h = v.getInt16(o + 2, true) / POS_SCALE;
    assert.ok(Math.abs(x) < 2.6 && Math.abs(z) < 2.6 && Math.abs(h) < 2.6, 'all of it is near its own middle');
    assert.ok(v.getUint8(o + 17) & FACADE_FLAG.WRECK, 'and the shader is told that it is off its house');
    if (v.getUint8(o + 14) === MAT.BRICK) front++;
  }
  assert.ok(front >= 4, 'the front is on it');
  const slab = new Sink(0, 0, 0), at = s.C.panel(c, 1, 0, 2, 2, slab);
  assert.ok(at && at.w > 0.5 && at.w < 1.6 && at.h > 0.4 && at.h < 1.6, 'a quarter of the wall of a room');
  assert.ok(Math.abs(at.z - 20) < 0.05 && at.nz < -0.9);
  assert.equal(s.C.panel(s.L.columnAt(38, 26), 1, 0, 2, 2, new Sink()), null, 'a room in the middle has no front');
});
