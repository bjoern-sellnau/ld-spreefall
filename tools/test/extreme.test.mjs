// The extreme weather's bookkeeping: the warning word for word, twenty
// seconds of it counted down, the event coming on and going with the all
// clear, more than one at once, the dice only for what is switched on, a
// tornado that passes close, and the shelters: along the street, facing it,
// covering who stands under them while they stand.

import test from 'node:test';
import assert from 'node:assert/strict';

import { EXTREME, EXTREME_KINDS, Extreme, warningText, strength, tornadoPath } from '../../src/game/extreme.js';
import { SHELTERS, sheltersOf, roomFor, onRoad, streetsBy, covers, standIn, placesFor, nearestShelter, hurtShelter, shelterLocal } from '../../src/game/shelters.js';
import { town, GROUND } from './town.mjs';

const seq = (...xs) => { let i = 0; return () => xs[i++ % xs.length]; };

test('the warning says what is coming and how long there is, word for word', () => {
  assert.equal(warningText('acid'), 'Achtung: Säureregen wird erwartet in 20 Sekunden. Suchen Sie sich Schutz!');
  assert.equal(warningText('tornado', 4.2), 'Achtung: Wirbelsturm wird erwartet in 5 Sekunden. Suchen Sie sich Schutz!');
  assert.deepEqual(EXTREME_KINDS, ['acid', 'ion', 'tornado', 'fire']);
});

test('twenty seconds of warning, counted down, then it comes, and the all clear when it is over', () => {
  const x = new Extreme();
  const said = [];
  x.onSay = (text, kind, what) => said.push({ text, kind, what });
  const e = x.announce('acid', 0, 0, () => 0.5);
  assert.equal(said[0].what, 'warn');
  assert.equal(e.warnLeft, EXTREME.warn);
  for (let i = 0; i < 19 * 10; i++) x.update(0.1, { x: 0, z: 0 });
  assert.equal(strength(e), 0, 'nothing yet while the warning runs');
  assert.ok(said.some((s) => s.what === 'count' && /in 5 Sekunden/.test(s.text)));
  assert.ok(said.some((s) => s.what === 'count' && /in 1 Sekunden/.test(s.text)));
  for (let i = 0; i < 20; i++) x.update(0.1, { x: 0, z: 0 });
  assert.ok(said.some((s) => s.what === 'arrive'));
  // It comes on over the ramp, and covers the stretch round where it was.
  x.update(EXTREME.ramp, { x: 0, z: 0 });
  assert.equal(strength(e), 1);
  assert.equal(x.at('acid', 50, 50), 1);
  assert.equal(x.at('acid', 400, 0), 0);
  x.update(e.last, { x: 0, z: 0 });
  assert.equal(x.event('acid'), null);
  assert.equal(said[said.length - 1].what, 'clear');
  assert.match(said[said.length - 1].text, /^Entwarnung: Säureregen ist vorüber\.$/);
});

test('more than one at once, and the dice pick only from what is switched on', () => {
  const x = new Extreme();
  x.minutes = 1;
  x.enabled = { acid: false, ion: true, tornado: false, fire: true };
  x.nextIn = 0;
  x.update(0.1, { x: 0, z: 0 }, () => 0.1);
  x.nextIn = 0;
  x.update(0.1, { x: 0, z: 0 }, () => 0.1);
  const kinds = x.events.map((e) => e.kind).sort();
  assert.deepEqual(kinds, ['fire', 'ion']);
  // With both going, the dice have nothing left to start.
  x.nextIn = 0;
  x.update(0.1, { x: 0, z: 0 }, () => 0.9);
  assert.equal(x.events.length, 2);
  // Nothing switched on: nothing comes.
  const y = new Extreme();
  y.nextIn = 0;
  for (let i = 0; i < 100; i++) y.update(10, { x: 0, z: 0 });
  assert.equal(y.events.length, 0);
});

test('a tornado comes from a quarter of a kilometre off and passes within a few dozen metres', () => {
  for (const r of [0, 0.2, 0.5, 0.8, 0.99]) {
    const p = tornadoPath(100, -40, seq(r, 1 - r));
    assert.ok(Math.abs(Math.hypot(p.x - 100, p.z + 40) - EXTREME.kinds.tornado.from) < 1e-6);
    // The closest the line comes to where you were.
    const t = (100 - p.x) * p.dx + (-40 - p.z) * p.dz;
    const cx = p.x + p.dx * t, cz = p.z + p.dz * t;
    assert.ok(Math.hypot(cx - 100, cz + 40) <= EXTREME.kinds.tornado.miss + 1e-6);
  }
  const x = new Extreme();
  const e = x.announce('tornado', 0, 0, () => 0.3, 0);
  x.update(0.01, { x: 0, z: 0 });
  x.update(EXTREME.ramp, { x: 0, z: 0 });
  // Its core takes all of it, and the wind round it less.
  assert.equal(x.at('tornado', e.fx, e.fz), 1);
  const K = EXTREME.kinds.tornado;
  assert.ok(x.at('tornado', e.fx + (K.core + K.reach) / 2, e.fz) > 0 && x.at('tornado', e.fx + (K.core + K.reach) / 2, e.fz) < 1);
  assert.equal(x.at('tornado', e.fx + K.reach + 1, e.fz), 0);
  // And it moves.
  const was = { x: e.fx, z: e.fz };
  x.update(2, { x: 0, z: 0 });
  assert.ok(Math.abs(Math.hypot(e.fx - was.x, e.fz - was.z) - 2 * K.speed) < 1e-6);
});

// A straight road west to east, seven metres wide.
const road = { pts: [0, 0, 1000, 0], n: 2, w: 7 };

test('shelters stand along the street, past the kerb, apart, and facing it', () => {
  const list = sheltersOf({ roads: [road] }, [], () => true);
  assert.ok(list.length >= 6, `${list.length}`);
  for (const sh of list) {
    assert.ok(Math.abs(Math.abs(sh.z) - (3.5 + SHELTERS.side)) < 1e-6);
    // Its own minus z points at the road.
    const toRoad = shelterLocal(sh, sh.x, 0);
    assert.ok(toRoad.z < 0, JSON.stringify(sh));
  }
  for (let i = 1; i < list.length; i++) {
    assert.ok(Math.abs(list[i].x - list[i - 1].x) >= SHELTERS.apart - 1e-6);
    assert.ok(list[i].z * list[i - 1].z < 0, 'on one side and then on the other');
  }
  assert.ok(list.some((s) => s.kind === 'stop') && list.some((s) => s.kind === 'kiosk'));
  // Not where there is no room.
  assert.equal(sheltersOf({ roads: [road] }, [], () => false).length, 0);
  // And not at a junction.
  const j = list[0];
  assert.ok(!sheltersOf({ roads: [road] }, [{ x: j.x, z: 0, r: 8 }], () => true).some((s) => Math.abs(s.x - j.x) < 1));
  // The wider it is the further off, up to the next that would have stood there: a big one leaves the first out.
  assert.ok(sheltersOf({ roads: [road] }, [{ x: j.x, z: 0, r: 40 }], () => true).every((s) => Math.hypot(s.x - j.x, s.z) >= 40 + SHELTERS.clear));
  // Two streets side by side have no more of them than there is room for.
  const both = sheltersOf({ roads: [road, { ...road, pts: [0, 40, 1000, 40] }] }, [], () => true);
  for (const a of both) for (const b of both) assert.ok(a === b || Math.hypot(a.x - b.x, a.z - b.z) >= SHELTERS.apart, `${Math.hypot(a.x - b.x, a.z - b.z).toFixed(1)} m apart`);
});

test('under the roof is out of it, beside it is not, and a shelter brought down covers nobody', () => {
  const [stop] = sheltersOf({ roads: [road] }, [], () => true).filter((s) => s.kind === 'stop');
  for (let k = 0; k < 3; k++) {
    const p = standIn(stop, k);
    assert.ok(covers(stop, p.x, 0.1, p.z), `spot ${k}`);
  }
  // Three metres along the street is out in it.
  const c = Math.cos(stop.yaw), s = Math.sin(stop.yaw);
  assert.equal(covers(stop, stop.x + c * 3, 0.1, stop.z - s * 3), false);
  // On its roof is not under it.
  const p = standIn(stop);
  assert.equal(covers(stop, p.x, 3.0, p.z), false);
  assert.equal(nearestShelter([stop], p.x + 30, p.z), stop);
  assert.equal(hurtShelter(stop, 40), false);
  assert.equal(hurtShelter(stop, 70), true);
  assert.equal(covers(stop, p.x, 0.1, p.z), false);
  assert.equal(nearestShelter([stop], p.x, p.z), null);
});

test('a shelter that has no room where it ought to be stands as near to there as it can', () => {
  const free = sheltersOf({ roads: [road] }, [], () => true), first = free[0], asked = [];
  // Something is in the way for seven metres either way of the first.
  const list = sheltersOf({ roads: [road] }, [], (sh, cx, cz) => {
    asked.push({ x: sh.x, on: Math.hypot(sh.x - cx, sh.z - cz), at: cz });
    return Math.abs(sh.x - first.x) > 7;
  });
  assert.equal(list.length, free.length, 'none is left out for that');
  assert.ok(Math.abs(Math.abs(list[0].x - first.x) - 9) < 1e-6, `nine metres on, and not further: ${list[0].x - first.x}`);
  assert.equal(list[0].z, first.z, 'on the same side of the street');
  assert.ok(shelterLocal(list[0], list[0].x, 0).z < 0, 'and facing it');
  assert.deepEqual(list.slice(1).map((s) => [s.x, s.z]), free.slice(1).map((s) => [s.x, s.z]), 'the others are where they were');
  for (const a of asked) assert.ok(Math.abs(a.on - 3.5 - SHELTERS.side) < 1e-6 && Math.abs(a.at) < 1e-6, 'it is asked about with the middle of the road before it');
  // From where it ought to be, outwards both ways.
  const xs = []; sheltersOf({ roads: [road] }, [], (sh) => { if (Math.abs(sh.x - first.x) < 40) xs.push(sh.x); return false; });
  assert.equal(xs.length, SHELTERS.shifts.length);
  assert.ok(Math.abs(Math.min(...xs) + Math.max(...xs) - 2 * xs[0]) < 1e-6 && xs.every((x, i) => !i || Math.abs(x - xs[0]) >= Math.abs(xs[i - 1] - xs[0]) - 1e-6), xs.join());
  // Up and down the street is along the street, round its corner as well, and not past its end.
  const bent = { pts: [0, 0, 60, 0, 288, 304, 300, 304], n: 4, w: 7 }, legs = [[0, 0, 60, 0], [60, 0, 288, 304], [288, 304, 300, 304]], on = new Set();
  sheltersOf({ roads: [bent] }, [], (sh, cx, cz) => {
    const leg = legs.findIndex(([x0, z0, x1, z1]) => {
      const l = Math.hypot(x1 - x0, z1 - z0), along = ((cx - x0) * (x1 - x0) + (cz - z0) * (z1 - z0)) / l, beside = ((cx - x0) * (z1 - z0) - (cz - z0) * (x1 - x0)) / l;
      const out = ((sh.x - cx) * (z1 - z0) - (sh.z - cz) * (x1 - x0)) / l;
      return along > -1e-6 && along < l + 1e-6 && Math.abs(beside) < 1e-6 && Math.abs(Math.abs(out) - 3.5 - SHELTERS.side) < 1e-6;
    });
    assert.ok(leg >= 0, `${cx.toFixed(1)}, ${cz.toFixed(1)} is the middle of the street before ${sh.x.toFixed(1)}, ${sh.z.toFixed(1)}`);
    on.add(leg);
    return false;
  });
  assert.equal(on.size, 3, `asked about on every stretch of it: ${[...on]}`);
});

/** A town of one street with a stop on it at (150, 150), open to the north, and whatever `build` puts there. */
const stopIn = (build, yaw = 0, kind = 'stop') => {
  const box = (collision) => (x0, z0, x1, z1, base = 0, top = 1.7) => {
    for (const [a, b, c, d] of [[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]]) collision.push({ x1: a, z1: b, x2: c, z2: d, base: GROUND + base, top: GROUND + top });
  };
  // Before anything else a post ten metres off, which is in nobody's way.
  const world = town(({ collision }) => { box(collision)(160.5, 140, 161, 140.5); build(box(collision), collision); }, 3);
  return { world, sh: { x: 150, z: 150, yaw, kind, health: 100, broken: false } };
};
const room = (build, ...rest) => { const { world, sh } = stopIn(build, ...rest); return roomFor(world, sh); };

test('there is room for a shelter only where nothing of the city stands in it', () => {
  assert.equal(room(() => {}), true, 'an empty pavement');
  assert.equal(room((box) => box(151.0, 149.7, 151.64, 150.34, -1, 3)), false, 'a trunk under its roof');
  assert.equal(room((box) => box(150.1, 150.1, 151.9, 154.7)), false, 'a parked car that starts in it');
  assert.equal(room((box) => box(140, 151.2, 160, 170, -1, 20)), false, 'a house front nobody gets behind it for');
  assert.equal(room((box) => box(140, 151.6, 160, 170, -1, 20)), true, 'and one that leaves the step it takes');
  assert.equal(room((box) => box(120, 120, 180, 180, -1, 20)), true, 'walls all round it are not in it');
  assert.equal(room((box, collision) => collision.push({ x1: 140, z1: 141, x2: 160, z2: 159, base: GROUND - 1, top: GROUND + 9 })), false, 'a wall right through it, with both ends far away');
  assert.equal(room((box, collision) => collision.push({ x1: 150, z1: 130, x2: 150, z2: 170, base: GROUND - 1, top: GROUND + 9 })), false, 'or straight along its middle');
  assert.equal(room((box, collision) => collision.push({ x1: 152.5, z1: 130, x2: 152.5, z2: 170, base: GROUND - 1, top: GROUND + 9 })), false, 'or so close to its end that nobody gets past');
  assert.equal(room((box, collision) => collision.push({ x1: 153, z1: 130, x2: 153, z2: 170, base: GROUND - 1, top: GROUND + 9 })), true, 'and one a step past its end is not in it');
  assert.equal(room((box) => box(149, 149, 151, 151, 3, 6)), true, 'a balcony over it is over it');
  assert.equal(room((box) => box(149, 149, 151, 151, -1, 0.15)), true, 'and a kerb is no wall');
  // A kiosk needs the pavement before it, where its customers stand, and a stop does not.
  const before = (box) => box(149.7, 147.8, 150.3, 148.3, 0, 1.7);
  assert.equal(room(before), true);
  assert.equal(room(before, 0, 'kiosk'), false);
  assert.equal(room(before, Math.PI, 'kiosk'), true, 'nor does a kiosk that looks the other way');
});

test('it stands on the pavement, not in a side street, on the other carriageway or where the road bends', () => {
  const roads = [road], first = sheltersOf({ roads }, [], () => true)[0], half = SHELTERS.kinds[first.kind].w / 2;
  // A side street ten metres wide comes out where the first of them ought to be, and has no lights that would say so.
  const side = { pts: [first.x, 0, first.x, first.z * 9], n: 2, w: 10 }, moved = sheltersOf({ roads: [road, side] }, [], () => true)[0];
  assert.ok(Math.abs(moved.z - first.z) < 1e-6 && Math.abs(moved.x - first.x) > 5 + half && Math.abs(moved.x - first.x) <= 5 + half + 3, `beside it, and no further: ${moved.x - first.x}`);
  // Another carriageway where its pavement would be: on that side there are none.
  const twin = { pts: [0, first.z, road.pts[2], first.z], n: 2, w: 7 }, all = sheltersOf({ roads: [road] }, [], () => true), left = sheltersOf({ roads: [road, twin] }, [], () => true);
  assert.ok(all.some((o) => o.z * first.z > 0) && !left.some((o) => Math.abs(o.z - first.z) < 3.5));
  // A lane so narrow that it goes in at the back and out at the front between the two ends.
  assert.equal(onRoad(streetsBy([{ pts: [10, -30, 10, 30], n: 2, w: 3 }]), { x: 10, z: 0, yaw: 0, kind: 'stop' }), true);
  // And against streets that run every which way, one of them straight up the map.
  let seed = 5, yes = 0, asked = 0;
  const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const web = Array.from({ length: 12 }, () => ({ n: 3, w: 3 + r() * 12, pts: Array.from({ length: 6 }, () => r() * 200) }));
  web.push({ n: 3, w: 6, pts: [60, 10, 60, 90, 60, 190] });
  const by = streetsBy(web);
  // How far a point is from a piece of street, by thirds: it gets nearer up to one place and then no more.
  const away = (p, ax, az, bx, bz) => {
    const d = (t) => Math.hypot(p.x - ax - (bx - ax) * t, p.z - az - (bz - az) * t);
    let a = 0, b = 1;
    for (let k = 0; k < 50; k++) { const u = (b - a) / 3; if (d(a + u) < d(b - u)) b -= u; else a += u; }
    return d(a);
  };
  for (let k = 0; k < 1500; k++) {
    // Every other one is put down by a street, where it is close.
    const o = web[Math.floor(r() * web.length)], i = r() < 0.5 ? 0 : 2, t = r(), dx = o.pts[i + 2] - o.pts[i], dz = o.pts[i + 3] - o.pts[i + 1], l = Math.hypot(dx, dz), off = (r() - 0.5) * (o.w + 8);
    const sh = { ...(k % 2 ? { x: r() * 200, z: r() * 200 } : { x: o.pts[i] + dx * t - (dz / l) * off, z: o.pts[i + 1] + dz * t + (dx / l) * off }), yaw: r() * 7, kind: r() < 0.5 ? 'stop' : 'kiosk' };
    // Its middle and its corners, in its own frame by the function the roof goes by.
    const K = SHELTERS.kinds[sh.kind], z0 = Math.min(-K.d / 2, K.under.z0), c = Math.cos(sh.yaw), q = Math.sin(sh.yaw);
    const at = [[0, 0], [-1, z0], [1, z0], [-1, K.d / 2], [1, K.d / 2]].map(([a, lz]) => {
      const lx = (a * K.w) / 2, p = { x: sh.x + c * lx + q * lz, z: sh.z - q * lx + c * lz }, own = shelterLocal(sh, p.x, p.z);
      assert.ok(Math.hypot(own.x - lx, own.z - lz) < 1e-9);
      return p;
    });
    let least = Infinity;
    for (const { pts, w } of web) for (const e of [0, 2]) for (const p of at) least = Math.min(least, away(p, pts[e], pts[e + 1], pts[e + 2], pts[e + 3]) - w / 2);
    if (Math.abs(least) < 1e-3) continue;
    asked++; yes += least < 0;
    assert.equal(onRoad(by, sh), least < 0, `${least.toFixed(2)} m from the nearest kerb`);
  }
  assert.ok(asked > 1400 && yes > 300 && yes < asked - 300, `${yes} of ${asked}`);
});

test('everybody runs for the nearest place they can walk to, and no two for the same one', () => {
  const near = { x: 0, z: 0, yaw: 0, kind: 'stop', broken: false }, far = { x: 40, z: 0, yaw: 0, kind: 'stop', broken: false };
  const people = [10, 12, 14, 16].map((z) => ({ x: 0, z })), spot = (p) => `${p.x.toFixed(2)},${p.z.toFixed(2)}`;
  const all = placesFor(people, [far, near], () => true);
  assert.deepEqual(people.map((w) => all.get(w).shelter), [near, near, near, far], 'three to a stop, and the fourth to the next one');
  assert.equal(new Set([...all.values()].map(spot)).size, 4, 'each has a place of their own');
  for (const p of all.values()) assert.ok(covers(p.shelter, p.x, 0.1, p.z), 'and it is under the roof');
  // One place of the three is behind a car: nobody is sent there, though the shelter is the nearest.
  const shut = standIn(near, 1), open = (who, p) => Math.hypot(p.x - shut.x, p.z - shut.z) > 0.01, got = placesFor(people, [far, near], open);
  assert.deepEqual(people.map((w) => got.get(w).shelter), [near, near, far, far]);
  assert.ok([...got.values()].every((p) => open(null, p)), 'to a place they can walk to, every one');
  // It is one's own way that counts and not somebody else's.
  const each = placesFor(people, [far, near], (who, p) => (who === people[0] ? p.x > 20 : true));
  assert.deepEqual(people.map((w) => each.get(w).shelter), [far, near, near, near]);
  // Who has no way to any goes for the nearest all the same; broken, or too far off, it is none.
  assert.equal(placesFor(people.slice(0, 1), [far, near], () => false).get(people[0]).shelter, near);
  assert.equal(placesFor(people, [{ ...near, broken: true }], () => true).size, 0);
  assert.equal(placesFor([{ x: 0, z: 95 }], [near], () => true).size, 0);
  assert.equal(placesFor([{ x: 0, z: 85 }], [near], () => true).size, 1);
});

test('under a big roof there is a place for each, and one behind the others is found as well', () => {
  const spots = []; for (let x = -15; x <= 15; x += 1.5) for (let z = -6; z <= 6; z += 1.5) spots.push({ x, z });
  const gate = { kind: 'roof', x: 0, z: 0, spots, broken: false }, people = Array.from({ length: 24 }, (_, i) => ({ x: -12 + i, z: 30 }));
  const all = placesFor(people, [gate], () => true);
  assert.equal(new Set([...all.values()].map((p) => `${p.x},${p.z}`)).size, 24);
  for (const [who, p] of all) assert.ok(p.shelter === gate && Math.hypot(p.x - who.x, p.z - who.z) < 28, 'on the side they come from');
  // The nearest row is behind a wall: only the far end of it can be walked to.
  let asked = 0;
  const past = placesFor(people.slice(0, 1), [gate], (who, p) => { asked++; return p.x > 12; }).get(people[0]);
  assert.ok(past.x > 12, `sent to ${past.x}, ${past.z}`);
  assert.ok(asked <= 30 + spots.length / 5, `${asked} ways asked about of ${spots.length}`);
});
