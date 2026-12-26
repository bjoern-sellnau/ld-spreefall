// The city from afar: fewer triangles between the same corners
// (src/engine/afar.js), and who draws which of them when (src/engine/tiles.js).

import test from 'node:test';
import assert from 'node:assert/strict';

import { afar, lists, AFAR, TOO_FEW } from '../../src/engine/afar.js';
import { TileManager } from '../../src/engine/tiles.js';
import { tileMesh } from '../../src/engine/world.js';
import { VERTEX_STRIDE, POS_SCALE, MAT } from '../../src/shared/constants.js';
import { town, GROUND } from './town.mjs';
import { box } from '../geometry.mjs';
import { loadWorld, opts } from './core.mjs';

/** A street of houses with everything on them that a front has. */
const street = () => town((t) => {
  for (let i = 0; i < 5; i++) t.house(2 + i * 18, 10, 18 + i * 18, 24, { seed: i, mat: i % 2 ? MAT.BRICK : MAT.FACADE });
  for (let i = 0; i < 40; i++) box(t.mesh, 5.1 + i * 2, GROUND, 40.35, 0.08, 0.9, 0.08, MAT.CONCRETE, { rot: i, seed: 3 });
  t.ribbon(t.mesh, [[5, 60], [95, 62]], 7, MAT.ASPHALT, () => GROUND, { lift: 0.02 });
}, 1);

/** What a tile is made of: its corners, and its triangles by their numbers. */
function made(w, index) {
  const m = tileMesh(w.tiles[index]), wide = m.i32 ? 4 : 2;
  const bytes = m.buffer.slice(m.vOff, m.vOff + m.vCount * VERTEX_STRIDE), raw = m.buffer.slice(m.iOff, m.iOff + m.iCount * wide);
  return { bytes, order: m.i32 ? new Uint32Array(raw) : new Uint16Array(raw), view: new DataView(bytes), many: m.vCount };
}
const spot = (v, i) => [0, 2, 4].map((o) => v.getInt16(i * VERTEX_STRIDE + o, true) / POS_SCALE);
const looks = (v, i) => { const o = i * VERTEX_STRIDE; return [14, 15, 17].map((k) => v.getUint8(o + k)).join(); };
const faces = (v, i, j, k) => { const [a, b, c] = [i, j, k].map((n) => spot(v, n)), u = b.map((x, n) => x - a[n]), w = c.map((x, n) => x - a[n]); return [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

test('there are fewer of them the wider the cells are, and no corner that was not there before', () => {
  const w = street(), { bytes, order, many } = made(w, 0);
  for (const [, wide] of AFAR) {
    const less = afar(bytes, order, wide);
    assert.equal(less.constructor, order.constructor);
    assert.equal(less.length % 3, 0);
    assert.ok(less.length < order.length * 0.5, `${wide} m: ${less.length / 3} of ${order.length / 3}`);
    assert.ok(less.length > 60, 'and there is a street left');
    for (const i of less) assert.ok(i < many);
  }
});

test('no triangle has turned over, and each is between corners of its own kind', () => {
  const w = street(), { bytes, order, view } = made(w, 0);
  // By which three corners a triangle had, to find what became of it: the
  // list keeps its order, so each one left is one of those that follow.
  for (const [, wide] of AFAR) {
    const less = afar(bytes, order, wide);
    let t = 0;
    for (let n = 0; n < less.length; n += 3) {
      const now = [less[n], less[n + 1], less[n + 2]];
      const near = (i, j) => { const a = spot(view, i), b = spot(view, j); return Math.max(...a.map((x, k) => Math.abs(Math.floor(x / wide) - Math.floor(b[k] / wide)))) === 0; };
      while (t < order.length && !(near(order[t], now[0]) && near(order[t + 1], now[1]) && near(order[t + 2], now[2])
        && looks(view, order[t]) === looks(view, now[0]) && dot(faces(view, order[t], order[t + 1], order[t + 2]), faces(view, ...now)) > 0)) t += 3;
      assert.ok(t < order.length, `${wide} m: triangle ${n / 3} comes from one that was there, corner by corner in the same cell`);
      t += 3;
      assert.equal(new Set(now).size, 3);
    }
  }
});

test('nor in a heap of triangles that lie any way at all', () => {
  const many = 900, bytes = new ArrayBuffer(many * 3 * VERTEX_STRIDE), view = new DataView(bytes), order = Uint16Array.from({ length: many * 3 }, (_, i) => i);
  let s = 5;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let t = 0; t < many; t++) {
    const at = [r() * 40, r() * 12, r() * 40];
    for (let k = 0; k < 3; k++) { const o = (t * 3 + k) * VERTEX_STRIDE; at.forEach((v, n) => view.setInt16(o + n * 2, (v + r() * 3) * POS_SCALE, true)); view.setInt8(o + 7, 127); view.setUint8(o + 14, MAT.CONCRETE); }
  }
  for (const [, wide] of AFAR) {
    const less = afar(bytes, order, wide), cell = (i) => spot(view, i).map((v) => Math.floor(v / wide)).join();
    let t = 0;
    for (let n = 0; n < less.length; n += 3) {
      const now = [less[n], less[n + 1], less[n + 2]], cells = now.map(cell).join('|');
      while (t < order.length && [0, 1, 2].map((k) => cell(order[t + k])).join('|') !== cells) t += 3;
      assert.ok(t < order.length, `${wide} m: ${n / 3}`);
      assert.ok(dot(faces(view, t, t + 1, t + 2), faces(view, ...now)) > 0, `${wide} m: ${n / 3} looks the way it did`);
      t += 3;
    }
  }
});

test('where two walls meet, both keep the corner they have in common', () => {
  const w = street(), { bytes, order, view, many } = made(w, 0);
  const side = (i) => { const n = [6, 7, 8].map((o) => view.getInt8(i * VERTEX_STRIDE + o)), a = n.map(Math.abs), k = a[1] > a[0] && a[1] > a[2] ? 1 : a[0] > a[2] ? 0 : 2; return `${k}${n[k] > 0}`; };
  for (const [, wide] of AFAR) {
    const cell = (i) => spot(view, i).map((v) => Math.floor(v / wide)).join(), first = new Map(), there = new Map();
    for (let i = 0; i < many; i++) {
      const c = cell(i);
      if (!first.has(c)) first.set(c, spot(view, i).join());
      // Which kinds have a corner exactly where the first one of the cell is.
      if (spot(view, i).join() === first.get(c)) there.set(`${c} ${looks(view, i)} ${side(i)}`, true);
    }
    let kept = 0;
    for (const i of afar(bytes, order, wide)) {
      // Fronts with windows have to keep to their own chart as well, so only what has none is asked.
      if (view.getUint8(i * VERTEX_STRIDE + 16) || !there.has(`${cell(i)} ${looks(view, i)} ${side(i)}`)) continue;
      assert.equal(spot(view, i).join(), first.get(cell(i)), `${wide} m`);
      kept++;
    }
    assert.ok(kept > 20, `${kept}`);
  }
});

test('what is bigger than a cell is still shut', () => {
  // A block with no openings: every edge has one triangle on each side of it.
  const w = town((t) => { box(t.mesh, 50, GROUND + 5, 50, 12, 9, 7, MAT.CONCRETE, { rot: 0.4, seed: 1 }); }, 1);
  const { bytes, order, view } = made(w, 0);
  for (const [, wide] of AFAR) {
    const less = afar(bytes, order, wide), edges = new Map();
    let tris = 0;
    for (let n = 0; n < less.length; n += 3) {
      const at = [0, 1, 2].map((k) => spot(view, less[n + k]));
      if (at.every((p) => p[1] <= GROUND + 0.1)) continue;
      tris++;
      for (let k = 0; k < 3; k++) { const a = at[k].join(), b = at[(k + 1) % 3].join(); edges.set(`${a}|${b}`, (edges.get(`${a}|${b}`) || 0) + 1); }
    }
    assert.ok(tris >= 10, `${tris}`);
    for (const [e, n] of edges) { const [a, b] = e.split('|'); assert.equal(edges.get(`${b}|${a}`), n, `${wide} m`); }
  }
});

test('in the city as it is, too, and it takes no time to speak of', opts, () => {
  const w = loadWorld();
  let before = 0, worst = 0;
  const after = AFAR.map(() => 0);
  const t0 = performance.now();
  w.tiles.forEach((rec, t) => {
    if (!rec || rec.tris < TOO_FEW) return;
    const { bytes, order } = made(w, t), t1 = performance.now(), { all, sizes } = lists(bytes, order);
    worst = Math.max(worst, performance.now() - t1);
    before += order.length;
    sizes.forEach((n, i) => { after[i] += n; });
    assert.equal(all.length, sizes.reduce((a, b) => a + b, 0));
  });
  assert.ok(after[0] < before && after[1] < after[0] * 0.8 && after[2] < after[1] * 0.8, `${before} ${after}`);
  assert.ok(performance.now() - t0 < 6000 && worst < 600, `the worst tile took ${worst.toFixed(0)} ms`);
});

/** A card that keeps account of what is asked of it. */
function card() {
  const drawn = [], buffers = [];
  let bound = null, was = 0;
  const known = {
    drawn, buffers,
    createVertexArray: () => ({ id: ++was }), createBuffer: () => { const b = { id: ++was, bytes: null }; buffers.push(b); return b; },
    bindBuffer: (what, b) => { if (what === 'ELEMENT_ARRAY_BUFFER') bound = b; },
    bufferData: (what, data) => { if (what === 'ELEMENT_ARRAY_BUFFER') bound.bytes = typeof data === 'number' ? new Uint8Array(data) : new Uint8Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)); },
    bufferSubData: (what, at, data) => { bound.bytes.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), at); },
    drawElements: (kind, count, type, first) => drawn.push([count, type, first]),
  };
  return new Proxy(known, { get: (o, k) => (k in o ? o[k] : /^[A-Z]/.test(k) ? k : () => {}) });
}
const everything = { containsAabb: () => true };
/** A street, and somebody who makes its lists when they are told to. */
function show(quality = 'high') {
  const w = street(), gl = card(), tiles = new TileManager(gl, w), asked = [];
  tiles.setQuality(quality);
  tiles.upload(0);
  tiles.hand = { postMessage: (m) => asked.push(m) };
  const answer = () => { while (asked.length) { const m = asked.shift(); tiles._made.push({ index: m.index, turn: m.turn, ...lists(m.corners, m.i32 ? new Uint32Array(m.order) : new Uint16Array(m.order)) }); } };
  const from = (away, up = GROUND + 2, fov = 0) => { tiles.cull(everything, [50, up, 100 + away], fov); return tiles.resident.get(0); };
  return { w, gl, tiles, asked, answer, from };
}

test('near by a tile is drawn whole, and from afar with the list for that far', () => {
  const { gl, tiles, asked, answer, from } = show();
  const near = from(20);
  assert.equal(near.level, 0);
  assert.equal(asked.length, 0, 'nobody asks for what nobody needs yet');
  assert.equal(tiles.draw(near), near.tris);
  assert.equal(from(700).level, 2);
  assert.equal(asked.length, 1);
  assert.equal(tiles.draw(near), near.tris, 'whole until the lists are there');
  answer();
  from(700);
  assert.equal(near.far.length, AFAR.length);
  // What lies in the buffer behind the list of everything is what it says it is.
  const whole = tileMesh(tiles.world.tiles[0]), order = made(tiles.world, 0).order, bytes = near.ibo.bytes;
  assert.deepEqual(new Uint16Array(bytes.slice(0, whole.iCount * 2).buffer), order);
  AFAR.forEach(([, wide], i) => { const [at, n] = near.far[i]; assert.deepEqual(new Uint16Array(bytes.slice(at, at + n * 2).buffer), afar(made(tiles.world, 0).bytes, order, wide)); });
  for (const [away, level] of [[20, 0], [250, 1], [700, 2], [1500, 3]]) {
    const t = from(away), [at, n] = level ? t.far[level - 1] : [0, whole.iCount];
    assert.equal(t.level, level, `${away} m`);
    assert.equal(tiles.draw(t), n / 3);
    assert.deepEqual(gl.drawn.pop(), [n, 'UNSIGNED_SHORT', at]);
    assert.equal(tiles.stats.triangles, n / 3);
    assert.equal(tiles.stats.whole, near.tris);
  }
});

test('on the line it does not go to and fro, from above counts as far, and a scope brings it near', () => {
  const { from } = show(), line = AFAR[0][0];
  assert.equal(from(line + 1).level, 1);
  assert.equal(from(line - 1).level, 1, 'a step back changes nothing');
  assert.equal(from(line * 0.9).level, 0);
  assert.equal(from(line - 1).level, 0, 'nor does one forward');
  assert.equal(from(-50, GROUND + 700).level, 2, 'straight above it, seven hundred metres up');
  assert.equal(from(700, GROUND + 2, 8 * Math.PI / 180).level, 0, 'and through a scope it is a tenth as far');
});

test('sooner in the smaller pictures than in the bigger ones', () => {
  const at = {};
  for (const q of ['low', 'medium', 'high', 'ultra']) {
    const { from } = show(q);
    let d = 10;
    while (from(d).level === 0) d += 2;
    at[q] = d;
  }
  assert.ok(at.low < at.medium && at.medium < at.high && at.high < at.ultra, JSON.stringify(at));
});

test('lists for a tile that something has happened to since are not taken', () => {
  const { w, tiles, asked, answer, from } = show();
  from(700);
  const old = asked[0].turn;
  // A piece of it is gone, as cut.js would leave it, before the answer comes.
  const rec = w.tiles[0], m = tileMesh(rec);
  rec.mesh = { ...m, iCount: m.iCount - 300, tris: m.tris - 100 };
  tiles.remesh(0);
  answer();
  const t = from(700);
  assert.equal(t.far, null);
  assert.equal(tiles.draw(t), m.tris - 100);
  assert.equal(asked.length, 1, 'and it asks again');
  assert.notEqual(asked[0].turn, old);
  answer();
  assert.ok(from(700).far, 'and takes what is made of it as it is now');
  const now = tiles.resident.get(0).tris;
  rec.mesh = { ...rec.mesh, iCount: rec.mesh.iCount - 30, tris: now - 10 };
  tiles.remesh(0);
  assert.equal(tiles.resident.get(0).far, null, 'what was made for the way it was goes at once');
  assert.equal(tiles.draw(tiles.resident.get(0)), now - 10);
  // Thrown away and put back while somebody is at it.
  tiles.remesh(0);
  from(700);
  tiles.evict(0);
  answer();
  from(700);
  tiles.upload(0);
  assert.equal(from(700).far, null);
  assert.equal(tiles._asked, 1);
});

test('only so many are asked for at a time', () => {
  const w = town((t) => { for (let i = 0; i < 9; i++) for (let k = 0; k < 40; k++) box(t.mesh, 10 + (i % 3) * 100 + k * 2, GROUND, 50 + Math.floor(i / 3) * 100, 1, 1, 1, MAT.CONCRETE); }, 3);
  const tiles = new TileManager(card(), w), asked = [];
  for (let i = 0; i < 9; i++) tiles.upload(i);
  tiles.hand = { postMessage: (m) => asked.push(m) };
  tiles.cull(everything, [150, GROUND, 1200]);
  assert.equal(asked.length, 3);
  tiles.cull(everything, [150, GROUND, 1200]);
  assert.equal(asked.length, 3);
});

/** A sun so high above the horizon, from so far round, both in degrees. */
const sun = (up, round) => { const a = up * Math.PI / 180, b = round * Math.PI / 180; return [Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b)]; };

test('a tile throws its shadow on a patch if anything in it stands in the light of anything there', () => {
  const tiles = new TileManager(card(), street());
  // Low houses, high ones and a tower, all over the place.
  let k = 0;
  const some = () => { k = (k * 1103515245 + 12345) % 2147483648; return k / 2147483648; };
  for (let i = 0; i < 160; i++) {
    const x = Math.floor(some() * 14 - 7) * 100, z = Math.floor(some() * 14 - 7) * 100, high = i % 9 ? 8 + some() * 25 : 100 + some() * 260;
    tiles.resident.set(i, { index: i, vao: {}, minX: x + 3, maxX: x + 97, minZ: z + 5, maxZ: z + 94, minY: 0, maxY: high, tris: 1000, level: 0, far: null });
  }
  let in_ = 0, outside = 0;
  for (let n = 0; n < 60; n++) {
    const s = sun(8 + some() * 80, some() * 360), half = 25 + some() * 200, x = some() * 300 - 150, z = some() * 300 - 150;
    const got = new Set(tiles.casters(x, z, half, s, 0.1, []).map((t) => t.index));
    for (const t of tiles.resident.values()) {
      // Down the light from anywhere in it: does it ever come down on the patch?
      let hit = false, near = Infinity;
      for (let a = 0; a <= 4; a++) for (let b = 0; b <= 4; b++) for (let c = 0; c <= 12; c++) {
        const y = t.maxY * c / 12, px = t.minX + (t.maxX - t.minX) * a / 4 - s[0] / s[1] * y, pz = t.minZ + (t.maxZ - t.minZ) * b / 4 - s[2] / s[1] * y;
        const off = Math.max(Math.abs(px - x), Math.abs(pz - z)) - half;
        if (off < 0) hit = true;
        near = Math.min(near, off);
      }
      if (hit) { in_++; assert.ok(got.has(t.index), `tile ${t.index}, ${t.maxY.toFixed(0)} m high, throws a shadow there and is missing`); }
      else if (near > 90 + 10 / s[1]) { outside++; assert.ok(!got.has(t.index), `tile ${t.index} comes no nearer than ${near.toFixed(0)} m and is there`); }
    }
  }
  assert.ok(in_ > 300 && outside > 3000, `${in_} ${outside}`);
  assert.equal(tiles.casters(0, 0, 9000, sun(45, 0), 0.1, []).length, 160);
  tiles.resident.get(3).vao = null;
  assert.equal(tiles.casters(0, 0, 9000, sun(45, 0), 0.1, []).length, 159, 'what has no corners throws none');
});

test('a shadow is drawn no finer than its edge is soft or the map can show', () => {
  const { gl, tiles, asked, answer, from } = show(), t = from(20);
  const cast = (x, z, up, texel) => { const got = tiles.casters(x, z, 20, sun(up, 180), texel, []); return got.length ? got[0].cast : -1; };
  // The light comes from the north, so the shadow lies to the south of the street.
  assert.equal(cast(50, 50, 45, 0.05), 0, 'on the street itself every corner counts');
  assert.equal(asked.length, 0);
  assert.equal(cast(50, 50, 45, 0.31), 1, 'but not in a map with pixels a foot wide');
  assert.equal(asked.length, 1, 'and somebody has to make that list');
  answer(); from(20);
  assert.equal(tiles.draw(t, t.cast), t.far[0][1] / 3);
  assert.deepEqual(gl.drawn.pop(), [t.far[0][1], 'UNSIGNED_SHORT', t.far[0][0]]);
  assert.equal(tiles.draw(t), t.tris, 'in the picture it is still whole');
  assert.equal(cast(50, 50, 45, 0.9), 2);
  assert.equal(cast(50, 50, 45, 2.1), 3);
  assert.equal(cast(50, -60, 45, 0.05), -1, 'none on the side the light comes from');
  // Forty metres high, it throws a shadow of more than two hundred when the sun is low.
  t.maxY = t.minY + 40;
  const line = AFAR[0][1] / 0.0093, up = 10, lean = 1 / Math.sin(up * Math.PI / 180), far = 1 / Math.tan(up * Math.PI / 180);
  const away = (way) => t.maxZ + 20 + way / lean * far;
  assert.equal(cast(50, away(line * 0.9), up, 0.05), 0, 'not yet soft enough');
  assert.equal(cast(50, away(line * 1.1), up, 0.05), 1, 'soft enough for the first list');
  assert.equal(from(700).level, 2);
  assert.equal(cast(50, 50, 45, 0.05), 2, 'and never finer than it is in the picture');
  t.tris = TOO_FEW - 1;
  from(20);
  assert.equal(cast(50, 50, 45, 2.1), 0, 'so few triangles are always drawn');
});
