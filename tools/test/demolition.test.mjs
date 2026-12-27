// A blast on a town, and everything that comes of it.

import test from 'node:test';
import assert from 'node:assert/strict';

import { Demolition, DEMO, rehearse } from '../../src/game/demolition.js';
import { LEAVES } from '../../src/game/heap.js';
import { tileMesh } from '../../src/engine/world.js';
import { FACADE_FLAG, MAT, POS_SCALE, VERTEX_STRIDE } from '../../src/shared/constants.js';
import { lanternsIn } from '../../src/render/lights.js';
import { lampPost } from '../geometry.mjs';
import { town, GROUND } from './town.mjs';

/** A house of brick, ten rooms along the street, three deep, five storeys. */
const block = ({ house }) => house(20, 20, 60, 32);

/** What stands in for the graphics card, and counts. */
function cardOf() {
  let id = 0;
  const card = {
    live: new Set(), laid: new Map(), most: 0,
    add(m) { const run = { id: id++, n: m.n, m: m.m }; card.live.add(run); card.most = Math.max(card.most, card.live.size); return run; },
    place(at, ...where) { for (const v of where) if (!Number.isFinite(v)) card.lost = true; },
    drop(run) { assert.ok(card.live.delete(run), 'nothing is taken off the card twice'); },
    lay(t, ox, oz, m) { if (m && m.n) card.laid.set(t, m.n); else card.laid.delete(t); },
    clear() { card.live.clear(); card.laid.clear(); },
  };
  return card;
}

/** The same luck every time. */
function luck(seed = 7) { return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; }

function made(build, tiles = 1, shield = null) {
  const world = town(build, tiles), d = new Demolition(world, shield), card = cardOf(), said = { down: [], scars: [], over: [], creaks: 0 };
  d.random = d.falling.random = luck();
  d.attach(card);
  d.onCollapse = (e) => said.down.push(e);
  d.onScar = (s) => said.scars.push(s);
  d.onOver = (x, y, z, high) => said.over.push({ x, z, high });
  d.onCreak = (x, y, z, n) => { said.creaks += n; };
  const s = {
    world, d, card, said,
    /** Until everything lies, and says how long that took. */
    wait(most = 30) {
      let t = 0;
      for (; d.busy && t < most; t += 1 / 60) d.update(1 / 60);
      assert.ok(!d.busy, `it is over within ${most} seconds`);
      assert.ok(!card.lost, 'and no piece was anywhere but somewhere');
      return t;
    },
    /** A house from the south, a letter a room: standing, or gone. */
    front(x0 = 20, x1 = 60, z = 22) {
      const rows = [];
      for (let k = 30; k >= 0; k--) {
        let row = '';
        for (let x = x0 + 2; x < x1; x += 4) { const c = d.lattice.columnAt(x, z); row += !c || !c.ys || k >= c.n ? ' ' : c.stands(k) ? '#' : '.'; }
        if (row.trim()) rows.push(row);
      }
      return rows;
    },
  };
  return s;
}

/** Nothing stands that has nothing to stand on, and nothing lies on air. */
function grounded(s) {
  const L = s.d.lattice, all = [...L.cols.values()].filter((c) => c.ys);
  assert.equal(L.about(all).solve().falling().length, 0, 'nothing is left hanging');
  for (const [t, list] of s.d.falling.rests) {
    for (const q of list) {
      if (q.on) { assert.ok(L.cols.get(q.on[0]).stands(q.on[1]), 'what lies on a floor lies on one that stands'); continue; }
      // The nearest any corner of it comes to what is under that corner.
      const v = new DataView(q.bytes.buffer, q.bytes.byteOffset, q.bytes.length), [ox, oz] = s.world.tileOrigin(t);
      let up = Infinity;
      for (let i = 0; i < q.n; i++) {
        const o = i * VERTEX_STRIDE, at = [0, 2, 4].map((k) => v.getInt16(o + k, true) / POS_SCALE);
        up = Math.min(up, at[1] - s.world.groundHeight(at[0] + ox, at[2] + oz));
      }
      assert.ok(up < 0.5, `a piece in tile ${t} hangs ${up.toFixed(1)} m over the ground`);
    }
  }
}
/** How many rooms have gone, in the whole town. */
function gone(s) {
  let n = 0;
  for (const c of s.d.lattice.cols.values()) if (c.ys) for (let k = 0; k < c.n; k++) if ((c.st[k] & 1) && !c.stands(k)) n++;
  return n;
}
const count = (world, t) => tileMesh(world.tiles[t]).iCount;

test('a rocket into the ground floor of a corner takes the corner, from there up', () => {
  const s = made(block);
  s.d.blast(21, GROUND + 1.6, 19.5, 11, 240);
  const took = s.wait();
  assert.deepEqual(s.front(), ['.#########', '.#########', '.#########', '.#########', '.#########']);
  assert.ok(took > 1.2 && took < 8, `it takes ${took.toFixed(1)} s, which is time to see it`);
  assert.equal(s.said.down.length, 1);
  assert.equal(s.said.down[0].rooms, 4);
  assert.ok(s.d.heaps.at(21, 19) > 0.8, `and lies on the corner of the street, ${s.d.heaps.at(21, 19).toFixed(1)} m of it`);
  assert.equal(s.card.live.size, 0, 'no body is left on the card');
  assert.ok(s.card.laid.get(0) > 200, 'and what lies there is drawn');
  grounded(s);
});

test('a front takes as much from the south as from the north, wherever the squares end', () => {
  // Eighty centimetres of it reach into the next square on every side, which
  // are no rooms of their own and belong to the ones behind them.
  const took = [[38, 19.2], [38, 32.8], [19.2, 26], [60.8, 26]].map(([x, z]) => {
    const s = made(({ house }) => house(19.2, 19.2, 60.8, 32.8));
    s.d.blast(x, GROUND + 1.6, z, 1.4, 20, false);
    let sum = 0;
    for (const v of s.d.damage.values()) sum += v;
    return sum;
  });
  assert.ok(Math.min(...took) > 2, `a round leaves something behind on every side: ${took.map((v) => v.toFixed(1))}`);
  assert.ok(Math.max(...took) < Math.min(...took) * 1.3, `and as much on each of them: ${took.map((v) => v.toFixed(1))}`);
});

test('a hole high up in a long front leaves the storeys over it hanging across', () => {
  const s = made(block);
  // Hard enough for one room, and too narrow for the ones beside it.
  s.d.lattice.prepare(1, 1, 99, 99);
  const c = s.d.lattice.columnAt(38, 22), y = (c.ys[2] + c.ys[3]) / 2;
  s.d.blast(38, y, 19.6, 4.2, 260, false);
  s.wait();
  const front = s.front();
  assert.equal(front.join('').replace(/#/g, '').length, 1, `one room is gone:\n${front.join('\n')}`);
  assert.equal(s.said.down.length, 0);
  // Three more beside it, and the strip over them has nothing left to hang on.
  for (const x of [42, 46, 50]) s.d.blast(x, y, 19.6, 4.2, 260, false);
  s.wait();
  const after = s.front();
  assert.ok(after[0].slice(4, 8).includes('.'), `now the roof over them has come down:\n${after.join('\n')}`);
  assert.ok(after.every((row) => row.startsWith('####') && row.endsWith('##')), 'and only over them');
  grounded(s);
});

test('one rocket opens the rooms it hits, and the ones beside them only feel it', () => {
  // Against the third storey, in the middle of a room.
  const s = made(block);
  s.d.lattice.prepare(1, 1, 99, 99);
  const c = s.d.lattice.columnAt(38, 22), y = (c.ys[2] + c.ys[3]) / 2, beside = s.d.lattice.columnAt(42, 22);
  s.d.blast(38, y, 19.6, 11, 240, false);
  s.wait();
  const lost = s.front().join('').replace(/#/g, '').length;
  assert.ok(lost >= 1 && lost <= 6, `${lost} rooms of fifty have gone:\n${s.front().join('\n')}`);
  const L = s.d.lattice, share = beside.stands(1) ? L.left(beside, 1) / L.strength(beside, 1) : 0;
  assert.ok(share > 0.3 && share < 0.95, `and next door it cracks: ${(share * 100).toFixed(0)} percent of a room are left`);
  grounded(s);
});

test('a hole with whole rooms in it takes those rooms, and what hangs over it is asked', () => {
  // Eighteen metres across, in houses of brick and of concrete.
  const holes = [{}, { mat: MAT.CONCRETE, levels: 7, height: 24 }].map((opt) => {
    const s = made(({ house }) => house(12, 20, 88, 36, opt));
    s.d.blast(50, GROUND + 4.5, 19.6, 12, 200, false, 9);
    s.wait();
    grounded(s);
    return s.front(12, 88);
  });
  const [brick, concrete] = holes;
  for (const front of holes) assert.ok(/#{6,}\.{3,5}#{6,}/.test(front[front.length - 1]), `the hole:\n${front.join('\n')}`);
  assert.ok(brick[0].includes('.'), `brick does not reach across it:\n${brick.join('\n')}`);
  assert.ok(!concrete[0].includes('.'), `concrete does:\n${concrete.join('\n')}`);
});

test('five rockets along a front take the front, and the rubble is a third of what fell', () => {
  const s = made(block);
  for (let i = 0; i < 5; i++) s.d.blast(32 + i * 3.5, GROUND + 1.6, 19.6, 11, 240, false);
  s.wait();
  const front = s.front();
  assert.equal(front[0], front[4], 'nothing hangs over the gap');
  assert.ok(front[4].startsWith('##') && front[4].endsWith('##'), `both ends stand: ${front[4]}`);
  const L = s.d.lattice;
  let volume = 0;
  for (const c of L.cols.values()) if (c.ys) for (let k = 0; k < c.n; k++) if ((c.st[k] & 1) && !c.stands(k)) volume += s.d.falling.volumeOf(c, k);
  const share = s.d.heaps.volume / volume;
  assert.ok(volume > 1500 && share > LEAVES * 0.6 && share < LEAVES * 1.1, `${volume.toFixed(0)} cubic metres of house, ${s.d.heaps.volume.toFixed(0)} of rubble`);
  assert.ok(s.card.most > 12, `${s.card.most} pieces at once`);
  grounded(s);
});

test('what is too much for a room tears off it, and the hole does not run on through the house', () => {
  // A glass front reaches a long way, so a lot hangs on whatever is left
  // beside a hole. Seven hits in one place, near a corner.
  const s = made(({ house }) => house(20, 20, 60, 60, { mat: MAT.GLASS, height: 22.7, levels: 5 }));
  const steps = [];
  for (let i = 0; i < 7; i++) { s.d.blast(29, GROUND + 1.3, 19.6, 9, 150); s.wait(); steps.push(gone(s)); }
  assert.ok(s.said.creaks > 0, 'there was more than a room could carry');
  assert.ok(s.said.down.length > 0, 'and it came down');
  steps.forEach((n, i) => assert.ok(n - (i ? steps[i - 1] : 0) <= 14, `a few rooms at a time: ${steps.join(' ')}`));
  assert.ok(steps[6] <= 40, `${steps[6]} rooms of five hundred`);
  grounded(s);
});

test('a tower that has lost its foot on the west goes over to the west, onto what stands there', () => {
  const s = made(({ house }) => {
    house(56, 40, 72, 56, { height: 45, levels: 15, mat: MAT.CONCRETE });
    house(20, 36, 44, 60, { height: 14, levels: 4, seed: 6 });
  });
  const L = s.d.lattice;
  L.prepare(1, 1, 99, 99);
  const foot = [];
  for (let z = 42; z < 56; z += 4) for (let x = 58; x < 68; x += 4) for (const k of [0, 1]) foot.push([L.columnAt(x, z), k]);
  s.d._give(foot, { x: 55, y: GROUND + 2, z: 48, radius: 9, damage: 150, blown: true });
  s.wait(40);
  const over = s.said.down.find((e) => e.over);
  assert.ok(over, 'it goes over');
  assert.ok(over.tip.dx < -0.8, 'to the west');
  const house = [...L.cols.values()].filter((c) => c.ys && c.house.base < GROUND + 1 && L.xOf(c.cx) < 44);
  const lost = house.reduce((n, c) => n + c.ys.slice(0, c.n).filter((y, k) => (c.st[k] & 1) && !c.stands(k)).length, 0);
  assert.ok(lost > 3, `the house it came down on has lost ${lost} rooms`);
  grounded(s);
});

test('a tower whose whole side has been shot away goes over it, and one with a hole in the side does not', () => {
  // Forty metres by forty and a hundred high. The last four of them are in
  // the next tile, which nobody has read when it is hit from the other side.
  const tower = ({ house }) => house(64, 130, 104, 170, { height: 100, levels: 28, mat: MAT.CONCRETE });
  const stands = (s, from) => {
    let n = 0;
    s.d.lattice.prepare(1, 1, 299, 299);
    for (const c of s.d.lattice.cols.values()) if (c.ys && c.n > 20) for (let k = from; k < c.n; k++) if (c.stands(k)) n++;
    return n;
  };
  const hole = made(tower, 3);
  hole.d.blast(62, GROUND + 2, 150, 22, 1400, false);
  hole.wait(60);
  assert.ok(!hole.said.down.some((e) => e.over), 'with both corners standing it stands');
  assert.ok(stands(hole, 1) > 1900, `${stands(hole, 1)} rooms of it`);
  grounded(hole);

  const s = made(tower, 3);
  for (const z of [140, 160]) s.d.blast(62, GROUND + 2, z, 32, 1700, false);
  s.wait(60);
  const over = s.said.down.find((e) => e.over);
  assert.ok(over && over.tip.dx < -0.9, 'it goes over to the side that is gone');
  assert.ok(over.rooms > 2000, `${over.rooms} rooms at once`);
  assert.ok(stands(s, 3) === 0, `and nothing of it is left up there: ${stands(s, 3)} rooms`);
  let west = 0, east = 0;
  for (let z = 120; z < 180; z += 4) { for (let x = 2; x < 62; x += 4) west += s.d.heaps.at(x, z); for (let x = 112; x < 172; x += 4) east += s.d.heaps.at(x, z); }
  assert.ok(west > 20 * Math.max(1, east), `it lies to the west: ${west.toFixed(0)} against ${east.toFixed(0)}`);
  grounded(s);
});

test('a warhead lays the middle flat, tears the edge, and leaves what is further off', () => {
  const s = made(({ house }) => {
    for (let x = 20; x < 280; x += 60) for (let z = 20; z < 280; z += 40) house(x, z, x + 40, z + 14, { seed: 5 + x + z });
  }, 3);
  s.d.blast(150, GROUND + 1, 150, 90, 3000);
  assert.ok(s.world.tallestNear(160, 107, 8, GROUND) > 15, 'the front of it takes a moment');
  // From tile to tile, and the next one is fifty metres off: a quarter of a second.
  const next = s.d.lattice, after = [];
  for (let i = 0; i < 30; i++) { s.d.update(1 / 60); const c = next.columnAt(210, 146); after.push(!!c && !!c.ys && c.stands(c.n - 1)); }
  assert.ok(after[10] && !after[29], `the house at 60 m stands for ${after.filter((v) => v).length} sixtieths of a second`);
  s.wait(60);
  const stands = (r0, r1) => {
    let left = 0, all = 0;
    for (const c of s.d.lattice.cols.values()) {
      if (!c.ys) continue;
      const r = Math.hypot(s.d.lattice.xOf(c.cx) + 2 - 150, s.d.lattice.zOf(c.cz) + 2 - 150);
      if (r < r0 || r >= r1) continue;
      for (let k = 0; k < c.n; k++) if (c.st[k] & 1) { all++; if (c.stands(k)) left++; }
    }
    return left / all;
  };
  assert.ok(stands(0, 48) < 0.12, `${(stands(0, 48) * 100).toFixed(0)} percent stand in the middle`);
  const edge = stands(58, 76);
  assert.ok(edge > 0.2 && edge < 0.9, `${(edge * 100).toFixed(0)} percent at the edge`);
  assert.equal(s.world.tallestNear(40, 27, 8, GROUND) > 15, true, 'and the far corner has not noticed');
  assert.ok(s.d.heaps.volume > 5000);
  assert.ok(s.card.most <= s.d.falling.most);
  assert.equal(s.card.live.size, 0);
  grounded(s);
});

const sixteen = ({ house }) => { for (let x = 4; x < 100; x += 24) for (let z = 4; z < 100; z += 24) house(x, z, x + 16, z + 12, { seed: x + z }); };
/** A warhead over some houses, with DEMO as given, and what of them it threw. */
function razed(how, build = sixteen) {
  const was = { ...DEMO };
  Object.assign(DEMO, how);
  try {
    const s = made(build), { falling, cutter } = s.d, { chunk } = falling, { compose } = cutter, thrown = [];
    let flying = false;
    const composed = [];
    const fling = s.d._fling;
    s.d._fling = function (storm) { flying = true; fling.call(this, storm); flying = false; };
    falling.chunk = function (cells) { if (flying) thrown.push({ t: s.d.clock, cells }); return chunk.call(this, cells); };
    cutter.compose = function (t) { composed.push(s.d.clock); return compose.call(this, t); };
    // Without a crater: that has its tile put together when it is dug, pause or not.
    s.d.ground = false;
    s.d.blast(50, GROUND + 1, 50, 90, 3000);
    const took = s.wait(60), m = tileMesh(s.world.tiles[0]);
    grounded(s);
    assert.equal(s.said.down.filter((e) => e.storm).length, 1, 'it is told once that it is over');
    return { s, thrown, took, composed, mesh: Buffer.from(m.buffer).toString('base64') };
  } finally { Object.assign(DEMO, was); }
}

test('what a warhead tears out of the walls comes from all over, however little time there is to cut it', () => {
  // One piece a frame is the least there is, and half a second is all it has.
  const slow = razed({ cutting: 0 }), fast = razed({ cutting: 1e9 });
  assert.ok(slow.thrown.length >= 28 && slow.thrown.length <= 32, `${slow.thrown.length} pieces`);
  assert.equal(fast.thrown.length, 46);
  for (const { thrown } of [slow, fast]) {
    const rooms = thrown.flatMap(({ cells }) => cells.map(([c, k]) => c.key * 64 + k)), quarters = [0, 0, 0, 0];
    assert.equal(new Set(rooms).size, rooms.length, 'no room twice');
    assert.ok(thrown[thrown.length - 1].t - thrown[0].t <= DEMO.late + 0.02, 'and none that sets off when the dust has settled');
    for (const { cells: [[c]] } of thrown.slice(0, 28)) quarters[(c.cx * 4 < 50 ? 0 : 1) + (c.cz * 4 < 50 ? 0 : 2)]++;
    assert.ok(Math.min(...quarters) >= 4, `of the first 28 from each quarter: ${quarters}`);
  }
  // One small house and nothing else: all of it flies, and all of it once.
  const { s, thrown } = razed({ cutting: 1e9 }, ({ house }) => house(40, 44, 48, 52)), rooms = thrown.flatMap(({ cells }) => cells);
  assert.ok(rooms.length > 12 && rooms.length === new Set(rooms.map(([c, k]) => c.key * 64 + k)).size && rooms.length <= gone(s), `${rooms.length} of ${gone(s)} rooms`);
});

test('a tile that takes long is not put together for every piece that lands on it, and is right in the end', () => {
  const each = razed({ cutting: 1e9, striking: 1e9, pause: [0, 0] }), rare = razed({ cutting: 1e9, striking: 1e9, pause: [1e9, 0.25] });
  const nearest = ({ composed }) => Math.min(...composed.slice(1).map((t, i) => t - composed[i]));
  assert.ok(nearest(each) < 0.02, `without a pause twice within ${nearest(each).toFixed(3)} s`);
  assert.ok(rare.composed.length > 3 && nearest(rare) > 0.24, `with one never within ${nearest(rare).toFixed(3)} s`);
  assert.equal(rare.mesh, each.mesh);
  // Whoever lets a district go, or puts it back, does not wait for that.
  const was = DEMO.pause, s = made(sixteen);
  DEMO.pause = [1e9, 9];
  try {
    const half = (x, z) => { s.d.blast(x, GROUND + 1, z, 60, 3000); for (let i = 0; i < 10; i++) s.d.update(1 / 60); };
    half(10, 10);
    assert.ok(s.d.busy && s.d.pause.size > 0);
    s.d.reset();
    assert.equal(s.d.pause.size, 0);
    half(10, 10);
    s.d.blast(90, GROUND + 1, 90, 60, 3000);
    s.d.bakeAll();
    assert.equal(s.d.busy, false);
  } finally { DEMO.pause = was; }
});

test('what lies on a floor goes when the floor does', () => {
  const s = made(block);
  s.d.blast(21, GROUND + 1.6, 19.5, 9, 150);
  s.wait();
  const c = s.d.lattice.columnAt(30, 26);
  s.d.falling.rests.set(0, [{ bytes: new Uint8Array(0), idx: new Uint32Array(0), n: 0, m: 0, x: 30, y: c.ys[c.n], z: 26, big: false, on: [c.key, c.n - 1] }]);
  s.d.blast(30, c.ys[c.n] + 0.5, 26, 5, 900, false);
  s.wait();
  assert.ok(!c.stands(c.n - 1));
  grounded(s);
});

test('sixty blasts at once are all worked off, and never more than so many holes are open', () => {
  const s = made(block);
  let most = 0;
  for (let i = 0; i < 60; i++) { s.d.blast(10 + (i % 12) * 7, GROUND + 0.5, 6 + ((i / 12) | 0) * 2.4 + (i % 2) * 40, 9, 150); most = Math.max(most, s.d.sites.length); }
  assert.ok(most <= DEMO.maxSites);
  s.wait(40);
  assert.equal(s.d.queue.length, 0);
  assert.ok(s.said.scars.length >= 12);
  grounded(s);
});

test('a hole is dug in the time somebody can go down with it, and written down when it is done', () => {
  const s = made(() => {});
  s.d.blast(50, GROUND + 0.5, 50, 170, 4000);
  const site = s.d.sites[0];
  assert.ok(site.craterRadius > 30 && site.depth > 10);
  let was = s.world.groundHeight(50, 50), fastest = 0;
  for (let i = 0; i < 400; i++) { s.d.update(1 / 60); const y = s.world.groundHeight(50, 50); fastest = Math.max(fastest, was - y); was = y; }
  assert.ok(GROUND - was > 10, `${(GROUND - was).toFixed(1)} m deep`);
  assert.ok(fastest * 60 < 11, `and never faster than ${(fastest * 60).toFixed(1)} m a second`);
  s.wait();
  assert.equal(s.d.sites.length, 0, 'the shader has nothing left to bend');
  assert.equal(s.said.scars.length, 1);
  // The same hole again out of what was written down.
  const other = made(() => {});
  assert.ok(other.d.replay(s.said.scars[0]).length >= 1);
  for (const [x, z] of [[50, 50], [62, 50], [70, 66], [85, 50], [10, 10]]) assert.ok(Math.abs(other.world.groundHeight(x, z) - s.world.groundHeight(x, z)) < 0.01);
});

test('a hole beside a house deep enough takes its footing', () => {
  const s = made(block);
  // Without a scratch on the walls: only the ground goes.
  s.d.buildings = false;
  s.d.blast(20, GROUND, 20, 90, 1);
  s.d.buildings = true;
  s.wait();
  assert.ok(s.front()[4][0] === '.', `the corner over the hole is gone:\n${s.front().join('\n')}`);
  assert.equal(s.front()[4].endsWith('###'), true);
  grounded(s);
});

test('each of the two switches leaves its half alone', () => {
  const walls = made(block), street = made(block);
  walls.d.ground = false; street.d.buildings = false;
  for (const s of [walls, street]) { s.d.lattice.prepare(1, 1, 99, 99); for (let i = 0; i < 4; i++) s.d.blast(22 + i * 6, GROUND + 1, 19, 12, 400); s.wait(); }
  assert.ok(walls.front()[4].includes('.'));
  assert.equal(walls.said.scars.length, 0);
  assert.equal(street.front()[4], '##########');
  assert.ok(street.said.scars.length > 0);
  const off = made(block);
  off.d.enabled = false;
  assert.deepEqual(off.d.blast(30, GROUND + 1, 19, 90, 3000), []);
  assert.equal(off.d.busy, false);
});

test('under the field nothing is taken, whatever goes off outside', () => {
  const s = made(block, 1, (x) => x > 40);
  s.d.blast(41, GROUND + 1, 19, 90, 3000);
  s.wait(40);
  assert.equal(s.front()[4].slice(5), '#####');
  assert.ok(s.front()[4].slice(0, 5).includes('.'));
  for (const list of s.d.falling.rests.values()) for (const q of list) assert.ok(q.x < 44);
});

test('put back, it is the town that was built', () => {
  const s = made(block, 2);
  const was = [0, 1, 2, 3].map((t) => [count(s.world, t), s.world.segments(t).length]);
  const high = s.world.groundHeight(24, 17);
  for (let i = 0; i < 6; i++) s.d.blast(22 + i * 6, GROUND + 1, 19, 12, 400);
  s.d.crush(70, 70, 3);
  s.wait();
  assert.notDeepEqual([0, 1, 2, 3].map((t) => [count(s.world, t), s.world.segments(t).length]), was);
  s.d.blast(40, GROUND + 1, 19, 12, 400);
  s.d.update(1 / 60);
  s.d.reset();
  assert.equal(s.d.busy, false);
  assert.deepEqual([0, 1, 2, 3].map((t) => [count(s.world, t), s.world.segments(t).length]), was);
  assert.equal(s.world.groundHeight(24, 17), high);
  assert.equal(s.card.live.size + s.card.laid.size, 0);
  assert.equal(s.d.damageAt(22, 21).taken, 0);
});

test('a district let go in the middle of it comes back with all of it done', () => {
  const s = made(block), whole = made(block);
  for (const q of [s, whole]) for (let i = 0; i < 5; i++) q.d.blast(30 + i * 4, GROUND + 1.6, 19.6, 9, 150, false);
  whole.wait();
  for (let i = 0; i < 20; i++) s.d.update(1 / 60);
  assert.ok(s.d.busy);
  s.d.bakeAll();
  assert.equal(s.d.busy, false);
  const ruin = s.front(), drawn = count(s.world, 0);
  assert.equal(ruin[4].startsWith('##'), true);
  assert.equal(ruin[0], ruin[4]);
  const heap = s.d.heaps.at(38, 18);
  s.d.drop([0]);
  assert.notEqual(count(s.world, 0), drawn, 'the tile is what the file says again');
  assert.equal(s.d.restore([0]), 1);
  s.wait();
  assert.deepEqual(s.front(), ruin);
  assert.equal(count(s.world, 0), drawn);
  assert.equal(s.d.heaps.at(38, 18), heap);
});

test('under the memorial everything is as it was, and round it nothing is', () => {
  const s = made(({ house }) => { house(20, 20, 40, 32); house(64, 20, 84, 32, { seed: 8 }); });
  s.d.snapshotIn(30, 26, 20);
  for (const x of [22, 30, 38, 66, 74, 82]) s.d.blast(x, GROUND + 1, 19, 11, 500);
  s.wait();
  assert.ok(s.front(20, 40)[4].includes('.') && s.front(64, 84)[4].includes('.'));
  assert.ok(s.d.restoreIn() > 0);
  s.wait();
  assert.equal(s.front(20, 40)[4], '#####');
  assert.ok(s.front(64, 84)[4].includes('.'));
  assert.equal(s.d.heaps.at(30, 17), 0);
  assert.equal(s.world.tallestNear(30, 21, 3, GROUND) > 15, true);
  assert.equal(s.world.tallestNear(74, 21, 3, GROUND) > 15, false);
  assert.equal(s.d.restoreIn(), 0, 'once');
});

test('a lamp goes over away from the blast and lies there', () => {
  const s = made(({ mesh, collision }) => {
    const x = 70, z = 40, h = 0.09, ring = [[x - h, z - h], [x + h, z - h], [x + h, z + h], [x - h, z + h]];
    for (let i = 0; i < 4; i++) {
      const a = ring[i], b = ring[(i + 1) % 4], nx = b[1] - a[1], nz = a[0] - b[0], l = Math.hypot(nx, nz);
      mesh.quad(...[[a[0], GROUND + 6, a[1]], [b[0], GROUND + 6, b[1]], [b[0], GROUND, b[1]], [a[0], GROUND, a[1]]]
        .map((p) => mesh.vertex(p[0], p[1], p[2], nx / l, 0, nz / l, 0, 0, MAT.METAL, 1, 0, FACADE_FLAG.NO_WINDOWS, 0, 255)));
      collision.push({ x1: a[0], z1: a[1], x2: b[0], z2: b[1], base: GROUND, top: GROUND + 6 });
    }
  });
  s.d.lattice.prepare(1, 1, 99, 99);
  s.d.blast(64, GROUND + 1, 40, 9, 150, false);
  const took = s.wait();
  assert.equal(s.said.over.length, 1);
  assert.ok(s.said.over[0].x > 75.5 && Math.abs(s.said.over[0].z - 40) < 0.5, 'its head is six metres to the east');
  assert.ok(took > 0.8 && took < 5, `it takes ${took.toFixed(1)} s`);
  assert.equal(s.world.segments(0).length, 0);
});

test('a street lamp is one piece from its foot to its lantern, whichever way it reaches and whichever way it falls', () => {
  for (const yaw of [0, 0.7, Math.PI / 2, 2.4, Math.PI, -Math.PI / 2]) {
    const s = made((t) => lampPost(t.mesh, 40, GROUND, 40, yaw, { seed: 3 })), T = s.d.lattice.readTile(0);
    assert.equal(T.things.length, 1, 'a lamp is one thing');
    const th = T.things[0];
    assert.equal(th.list.length, T.tris - T.whose.filter((w) => w === -2).length, 'and all of it is that');
    assert.ok(Math.hypot(th.fx - 40, th.fz - 40) < 0.03 && Math.hypot(th.x - 40, th.z - 40) > 0.4, 'it stands on its foot and not under its middle');
    // The arm goes from the post to the lantern: somewhere along it there is always something.
    const at = lanternsIn(tileMesh(s.world.tiles[0]));
    assert.equal(at.length, 3);
    assert.ok(Math.hypot(at[0] - 40 - Math.sin(yaw) * 1.1, at[2] - 40 - Math.cos(yaw) * 1.1) < 0.03);
    for (let r = 0; r <= 1.1; r += 0.1) {
      const x = 40 + Math.sin(yaw) * r, z = 40 + Math.cos(yaw) * r;
      let over = false;
      for (let i = 0; i < T.idx.length && !over; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => T.idx[i + k] * 3), P = T.pos;
        if (Math.min(P[a + 1], P[b + 1], P[c + 1]) < GROUND + 5.5) continue;
        const side = (p, q) => (P[q] - P[p]) * (z - P[p + 2]) - (P[q + 2] - P[p + 2]) * (x - P[p]), e = [side(a, b), side(b, c), side(c, a)];
        over = e.every((v) => v >= -1e-4) || e.every((v) => v <= 1e-4);
      }
      assert.ok(over, `${yaw.toFixed(1)}: nothing of the arm ${r.toFixed(1)} m out from the post`);
    }
    s.d.blast(34, GROUND + 1, 40, 9, 150, false);
    for (let i = 0; i < 20; i++) s.d.update(1 / 60);
    assert.equal(lanternsIn(tileMesh(s.world.tiles[0])).length, 0, 'while it falls nothing of it hangs where it was');
    const [g] = s.d.falling.groups;
    assert.ok(Math.hypot(g.x - 40, g.z - 40) < 0.03 && g.a > 0.02, 'it turns over its foot');
    s.wait();
    const m = tileMesh(s.world.tiles[0]), v = new DataView(m.buffer), lies = lanternsIn(m);
    assert.equal(lies.length, 3, 'its lantern lies there with it');
    assert.ok(lies[0] > 45 && lies[1] < GROUND + 1.3, `${yaw.toFixed(1)}: its lantern is ${(lies[1] - GROUND).toFixed(1)} m up, ${(lies[0] - 40).toFixed(1)} m to the east`);
    let low = Infinity;
    for (let i = 0; i < m.vCount; i++) { const o = m.vOff + i * VERTEX_STRIDE; if (!(v.getUint8(o + 17) & FACADE_FLAG.GROUND)) low = Math.min(low, v.getInt16(o + 2, true) / POS_SCALE - GROUND); }
    assert.ok(low > -0.3, `${yaw.toFixed(1)}: some of it is ${(-low).toFixed(2)} m under the street`);
  }
});

test('what is left of a house can be asked', () => {
  const s = made(block);
  const whole = s.d.damageAt(38, 21);
  assert.equal(whole.stage, 0);
  assert.equal(whole.stages, 5);
  assert.equal(whole.left, whole.whole);
  s.d.blast(38, GROUND + 1.6, 19.6, 9, 90, false);
  const hurt = s.d.damageAt(38, 21);
  assert.ok(hurt.left < whole.left && hurt.taken > 0);
  for (let i = 0; i < 3; i++) s.d.blast(38, GROUND + 1.6, 19.6, 12, 400, false);
  s.wait();
  assert.equal(s.d.damageAt(38, 21).stage, 5);
  assert.equal(s.d.damageAt(90, 90).house, null);
});

test('a big piece that lies about is something to stand behind, until that is shot away too', () => {
  const s = made(block);
  for (let i = 0; i < 5; i++) s.d.blast(30 + i * 4, GROUND + 1.6, 19.6, 9, 150, false);
  s.wait();
  const big = [...s.d.falling.rests.values()].flat().filter((q) => q.walls);
  assert.ok(big.length > 0, 'something large came to rest');
  const q = big.sort((a, b) => b.walls[5] - a.walls[5])[0], top = q.walls[5];
  assert.ok(top - s.world.groundHeight(q.x, q.z) > 0.5);
  const meets = () => { const h = s.world.raycast(q.x, top - 0.25, q.z - 9, 0, 0, 1, 9); return h && h.kind === 'wall'; };
  assert.ok(meets(), 'a shot from the street stops at it');
  s.d.blast(q.x, q.y + 1, q.z - 1.5, 9, 150, false);
  s.wait();
  assert.ok(!s.d.falling.rests.get(0) || !s.d.falling.rests.get(0).includes(q));
  assert.ok(!meets(), 'and does not after a rocket');
});

test('nobody is shut in under what comes down', () => {
  const s = made(block);
  s.d.falling.taken = () => true;
  for (let i = 0; i < 5; i++) s.d.blast(30 + i * 4, GROUND + 1.6, 19.6, 9, 150, false);
  s.wait();
  assert.equal([...s.d.falling.rests.values()].flat().filter((q) => q.big).length, 0);
});

test('what lies on a heap goes down with the heap', () => {
  const s = made(block);
  for (let i = 0; i < 5; i++) s.d.blast(30 + i * 4, GROUND + 1.6, 19.6, 9, 150, false);
  s.wait();
  assert.ok(s.d.heaps.volume > 100 && [...s.d.falling.rests.values()].flat().filter((q) => !q.on).length > 10, 'there is a heap, and things lie on it');
  for (let i = 0; i < 6; i++) s.d.heaps.scoop(26 + i * 5, 18, 7, 0.9);
  s.d.falling.dirty.add(0);
  s.wait();
  for (let i = 0; i < 30; i++) s.d.update(1 / 60);
  grounded(s);
});

test('a rehearsal leaves nothing behind', () => {
  const s = made(block);
  const was = [count(s.world, 0), s.world.segments(0).length, s.world.heaps, s.world.lying];
  assert.ok(rehearse(s.world, 40, 40) > 0);
  assert.deepEqual([count(s.world, 0), s.world.segments(0).length, s.world.heaps, s.world.lying], was);
  assert.equal(s.world.heaps, s.d.heaps);
  assert.equal(s.world.craters.size, 0);
  s.d.blast(21, GROUND + 1.6, 19.5, 11, 240);
  s.wait();
  assert.equal(s.front()[0], '.#########');
});
