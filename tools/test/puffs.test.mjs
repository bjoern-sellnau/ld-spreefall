// What is in the air: how a puff widens and slows, where it cannot go, that
// there is never more of it than the tier has, and that what is seen from the
// other end of the city is not thrown out for a bit of dust.

import test from 'node:test';
import assert from 'node:assert/strict';

import { AIR, Puffs, SORTS, through } from '../../src/game/puffs.js';
import { leftBare } from '../../src/render/smoke.js';

/** Chance that is the same every time. */
function dice(seed = 7) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const air = (o = {}) => new Puffs({ random: dice(), ...o });
const live = (A, kind) => A.list.filter((p) => p.alive && (!kind || p.kind === kind));
const run = (A, seconds, each, dt = 1 / 60) => { for (let t = 0; t < seconds - 1e-9; t += dt) { if (each) each(dt); A.update(dt); } };

test('a puff is wider by fifteen parts in a hundred of the way it goes', () => {
  const A = air();
  const p = A.add('dust', 0, 50, 0, 1, 40, 0, 0, 60);
  p.lift = 0;
  let calm = 0;
  run(A, 6, (dt) => { calm += AIR.calm * (0.4 + p.size * 0.06) * dt; });
  assert.ok(p.x > 12, `it goes ${p.x} m`);
  const share = (p.size - 1 - calm) / p.x;
  assert.ok(Math.abs(share - 0.15) < 0.01, `it takes in ${share} of the way`);
});

test('what it takes in slows it down, by as much as there is more of it', () => {
  const A = air();
  const p = A.add('dust', 0, 50, 0, 1, 40, 0, 0, 60);
  p.lift = 0;
  const was = p.size ** 3 * p.vx;
  let before = 40, lost = [];
  run(A, 3, () => { lost.push(before - p.vx); before = p.vx; });
  assert.ok(Math.abs(p.size ** 3 * p.vx / was - 1) < 0.01, 'what it had of a push it still has');
  assert.ok(lost[2] > lost[60] * 20, 'fast at first and then hardly at all');
});

test('a small cloud stops where it is and a large one rolls down the street', () => {
  const A = air(), small = A.add('dust', 0, 50, 0, 0.3, 20, 0, 0, 60), large = A.add('dust', 0, 50, 0, 5, 20, 0, 0, 60);
  small.lift = large.lift = 0;
  run(A, 4);
  assert.ok(large.x > small.x * 5, `${small.x.toFixed(1)} m and ${large.x.toFixed(1)} m`);
});

test('what is spread over more room hides less, and is not faded', () => {
  const A = air(), p = A.add('smoke', 0, 50, 0, 1, 12, 0, 0, 60);
  const was = p.thick * p.size * p.size;
  run(A, 3);
  assert.ok(Math.abs(p.thick * p.size * p.size / was - 1) < 1e-6);
  assert.ok(p.thick < SORTS.smoke.thick * 0.5);
});

test('the wind has it once it has mixed with it, over the roofs sooner than in the street', () => {
  const A = air();
  A.wind.x = 8;
  const high = A.add('smoke', 0, 60, 0, 1, 0, 0, 0, 60), low = A.add('smoke', 0, 2, 40, 1, 0, 0, 0, 60);
  high.lift = low.lift = 0;
  run(A, 6);
  assert.ok(high.vx > 6, `${high.vx} m/s over the roofs`);
  assert.ok(low.vx > 1.5 && low.vx < high.vx * 0.6, `${low.vx} m/s in the street`);
});

test('what is hot rises, and slower the more air it has taken in', () => {
  const A = air(), p = A.add('soot', 0, 2, 0, 1, 0, 0, 0, 60);
  let fastest = 0;
  run(A, 20, () => { fastest = Math.max(fastest, p.vy); });
  assert.ok(p.y > 14 && fastest > 1.2, `${p.y.toFixed(1)} m up, ${fastest.toFixed(1)} m/s at best`);
  assert.ok(p.vy < fastest * 0.6 && p.vy > 0);
});

test('dust that comes down lies on the street and does not go into it', () => {
  const A = air({ ground: (x) => (x > 5 ? 3 : 0) });
  const p = A.add('dust', 0, 4, 0, 1.5, 14, -9, 0, 60);
  run(A, 4, () => { if (p.life < 59.5) assert.ok(p.y > p.size * 0.2, `${p.y} over a street at nought`); });
  assert.ok(p.x > 5 && p.y > 3 + p.size * 0.35, 'and it goes up a step');
});

test('dust goes round a house and up its front, and not through it', () => {
  const house = (x, y, z) => x > 10 && y < 18 && Math.abs(z) < 30;
  const A = air({ house });
  for (let i = 0; i < 40; i++) A.add('dust', 0, 1.5, (i - 20) * 0.1, 1.2, 26, 0.5, 0, 60);
  const inside = () => live(A).filter((p) => p.x > 10 && p.y < 17 && Math.abs(p.z) < 29).length;
  let most = 0;
  run(A, 5, () => { most = Math.max(most, inside()); });
  assert.ok(most <= 3, `${most} of forty in the house`);
  const wide = Math.max(...live(A).map((p) => Math.abs(p.z)));
  assert.ok(wide > 4, `two metres to either side, and along the front to ${wide.toFixed(1)} m`);
  assert.ok(Math.max(...live(A).map((p) => p.y)) > 3, 'and up it');
  // Smoke is let be: it is over the roofs before it matters.
  const B = air({ house }), s = B.add('smoke', 0, 1.5, 0, 1.2, 26, 0, 0, 60);
  run(B, 5);
  assert.ok(s.vx > 0);
});

test('there is never more than the tier has, and what is missed least goes first', () => {
  const A = air();
  A.most = 160;
  A.eye.y = 2;
  const big = A.add('dust', 30, 6, 0, 9, 0, 0, 0, 30);
  for (let i = 0; i < 60; i++) { A.blast(i % 7, 1, i % 5, 9); assert.ok(live(A).length <= 160); }
  A.update(1 / 60);
  assert.ok(A.count <= 160 && A.count > 100, `${A.count} of 160`);
  assert.ok(big.alive && big.size > 8.9, 'the large cloud in front of you is still there');
});

test('a mushroom rises, rolls and is wider at the top than under it, on the lowest tier too', () => {
  for (const most of [160, 700]) {
    const A = air();
    A.most = most;
    A.eye.x = 500;
    A.mushroom(0, 1, 0, 170);
    const ring = A.rings[0], at0 = ring.y, first = A.list.find((p) => p.alive && p.ring && p.along === 0), theta = first.theta;
    run(A, 8);
    const head = live(A).filter((p) => p.ring && p.along === 0), stem = live(A).filter((p) => p.ring && p.along > 0.35 && p.along < 0.75);
    assert.ok(ring.y > at0 + 60, `${most}: ${(ring.y - at0).toFixed(0)} m higher after eight seconds`);
    assert.ok(first.theta < theta - 2, 'up on the inside and down the outside');
    const out = (L) => Math.max(...L.map((p) => Math.hypot(p.x - ring.x, p.z - ring.z) + p.size));
    assert.ok(stem.length > 2 && out(stem) < out(head) * 0.75, `${most}: stem ${out(stem).toFixed(0)} m, head ${out(head).toFixed(0)} m`);
  }
});

test('a mushroom keeps its place while a city goes up in dust round it', () => {
  const A = air();
  A.most = 160;
  A.eye.x = 400; A.eye.y = 2;
  A.mushroom(0, 1, 0, 170);
  const head = () => live(A).filter((p) => p.ring && p.along === 0).length, was = head();
  run(A, 8, () => { for (let i = 0; i < 2; i++) A.crush(340 + i * 9, 0, i * 4, 6, 14); });
  assert.ok(head() >= was * 0.9, `${head()} of ${was} left`);
});

test('its stem is fed to the end, however much else is asked for meanwhile', () => {
  const A = air();
  let fed = 0;
  A.spring(5, 20, () => { fed++; }, true);
  for (let i = 0; i < 120; i++) A.spring(5, 1, () => {});
  assert.ok(A.springs.length <= 40);
  run(A, 4);
  assert.ok(fed > 75, `${fed} of 80`);
});

test('the wall of dust runs along the ground and gets far, and no puff of it hangs alone', () => {
  const A = air();
  A.most = 700;
  A.mushroom(0, 1, 0, 170);
  run(A, 6);
  const wall = live(A).filter((p) => !p.ring && p.kind === 'dust' && p.size > 6);
  const far = wall.map((p) => Math.hypot(p.x, p.z)).sort((a, b) => a - b);
  assert.ok(wall.length > 50 && far[far.length >> 1] > 100, `${wall.length} puffs, half of them past ${far[far.length >> 1].toFixed(0)} m`);
  assert.ok(wall.every((p) => p.y < 70), 'on the ground');
  // The one next to it, seen from the middle, is no further off than both are wide.
  const round = wall.map((p) => [Math.atan2(p.z, p.x), p]).sort((a, b) => a[0] - b[0]);
  const alone = round.filter(([, p], i) => {
    const near = [-3, -2, -1, 1, 2, 3].map((k) => round[(i + k + round.length) % round.length][1]);
    return near.every((q) => Math.hypot(q.x - p.x, q.z - p.z) > (p.size + q.size) * 1.6);
  });
  assert.ok(alone.length <= round.length * 0.06, `${alone.length} by themselves`);
});

test('a tornado has no holes in it, wherever chance would have put them', () => {
  let A, at, up;
  for (let seed = 1; seed <= 20; seed++) {
    A = air({ random: dice(seed) });
    A.most = 700;
    at = { fx: 0, fz: 0 };
    run(A, 5, (dt) => A.funnel(at, 0, 14, 1, dt));
    up = live(A).filter((p) => p.whirl).sort((a, b) => a.y - b.y);
    assert.ok(up.length > 90, `${up.length} puffs`);
    let gap = 0;
    for (let i = 1; i < up.length; i++) gap = Math.max(gap, (up[i].y - up[i - 1].y) / (up[i].size + up[i - 1].size));
    assert.ok(gap < 0.7, `${seed}: the widest gap is ${gap.toFixed(2)} of what the two next to it are wide`);
  }
  assert.ok(up[up.length - 1].size > up[0].size * 3 && up[up.length - 1].y > 240, 'narrow at the foot, wide at the cloud');
  const x = up[4].x, y = up[4].y;
  at.fx = 30;
  A.update(1 / 60);
  assert.ok(up[4].x > x + 20 && up[4].y >= y, 'and it goes where the storm goes');
});

test('what a flamethrower throws keeps its speed and ends where it is held', () => {
  const A = air({ ground: () => -50 });
  A.most = 700;
  const ends = [];
  let slowest = Infinity;
  const jets = new Map();
  run(A, 2, (dt) => {
    A.jet({ x: 0, y: 1.5, z: 0 }, { x: 0, y: 0, z: -1 }, 20, 0.12, dt);
    for (const p of live(A, 'fire')) {
      if (p.carry > 0) { jets.set(p, { x: p.x, y: p.y, z: p.z }); slowest = Math.min(slowest, -p.vz); } else if (jets.has(p)) { ends.push(jets.get(p)); jets.delete(p); }
    }
  });
  assert.ok(ends.length > 80, `${ends.length} got there`);
  assert.ok(slowest > 23, `the slowest goes ${slowest.toFixed(1)} m/s all the way`);
  const mean = (k) => ends.reduce((s, e) => s + e[k], 0) / ends.length;
  assert.ok(Math.abs(mean('z') + 19) < 1.5 && Math.abs(mean('y') - 1.5) < 0.5 && Math.abs(mean('x')) < 0.4,
    `they end at ${mean('x').toFixed(1)}, ${mean('y').toFixed(1)}, ${mean('z').toFixed(1)}`);
});

test('a rocket leaves a line of smoke that stays where it was, the same at any frame rate', () => {
  const line = (dt) => {
    const A = air(), b = { x: 0, y: 6, z: 0, vx: 60, vy: 0, vz: 0, age: 0 };
    A.eye.y = 2;
    run(A, 0.75, (d) => { b.x += b.vx * d; b.age += d; A.wake(b, 0.21, 3, d); }, dt);
    return { L: live(A, 'smoke').sort((p, q) => p.x - q.x), b };
  };
  const { L, b } = line(1 / 60), slow = line(1 / 20).L;
  assert.ok(L.length > 40 && Math.abs(L.length - slow.length) <= 2, `${L.length} puffs, and ${slow.length} at twenty frames a second`);
  assert.ok(L[0].x < 1.5 && L[L.length - 1].x > b.x - 2.5 && L[L.length - 1].x <= b.x, 'from the tube to the tail of it');
  for (let i = 1; i < L.length; i++) assert.ok(L[i].x - L[i - 1].x < 2.2, 'without a gap');
  assert.ok(Math.max(...L.map((p) => Math.abs(p.vx))) < 6, 'and it does not fly after the rocket');
  assert.ok(L.filter((p) => p.heat > 0.3).every((p) => p.x > b.x - 8), 'fire only right behind it');
});

test('a cloud is dark underneath and on the side away from the sun', () => {
  const A = air();
  A.sun = [0.8, 0.6, 0];
  const at = [];
  for (let i = 0; i < 125; i++) {
    const x = (i % 5) - 2, y = (Math.floor(i / 5) % 5), z = Math.floor(i / 25) - 2;
    const p = A.add('dust', x * 3, 30 + y * 3, z * 3, 3, 0, 0, 0, 60);
    p.lift = 0;
    at.push([x, y, z, p]);
  }
  A.update(1 / 60);
  const mean = (f, k) => { const L = at.filter(f); return L.reduce((s, e) => s + e[3][k], 0) / L.length; };
  const top = mean((e) => e[1] === 4, 'sky'), under = mean((e) => e[1] === 0, 'sky');
  const lit = mean((e) => e[0] === 2 && e[1] > 1, 'sun'), away = mean((e) => e[0] === -2 && e[1] < 3, 'sun');
  assert.ok(top > 0.9 && under < 0.5, `sky ${top.toFixed(2)} above, ${under.toFixed(2)} below`);
  assert.ok(lit > 0.75 && away < lit * 0.55, `sun ${lit.toFixed(2)} on the near side, ${away.toFixed(2)} on the far one`);
  // One alone has nobody in its light.
  const B = air(), p = B.add('dust', 0, 30, 0, 3, 0, 0, 0, 60);
  B.update(1 / 60);
  assert.equal(p.sun, 1); assert.equal(p.sky, 1);
  assert.ok(through(0) === 1 && through(3) < 0.2 && through(3) > Math.exp(-3), 'and more comes through than goes straight');
});

test('cleared, there is nothing in the air and nothing on the way', () => {
  const A = air();
  A.mushroom(0, 1, 0, 100); A.blast(0, 1, 0, 12); A.trail(0, 3, 0, 5, 5, 0, 0.4, 2);
  A.update(1 / 60);
  assert.ok(A.count > 100 && A.springs.length && A.rings.length && A.trails.length);
  A.clear();
  run(A, 1);
  assert.equal(A.count, 0);
  assert.equal(live(A).length, 0);
});

test('while the game stands still so does the smoke', () => {
  const A = air();
  A.blast(0, 1, 0, 9);
  A.update(1 / 60);
  const was = live(A).map((p) => [p.x, p.y, p.z, p.size, p.life, p.heat]);
  A.update(0);
  assert.deepEqual(live(A).map((p) => [p.x, p.y, p.z, p.size, p.life, p.heat]), was);
});

test('with smoke and dust switched off, whatever can hurt is still there to be seen', () => {
  const kinds = (A) => live(A).filter((p) => p.wait <= 0);
  const A = air();
  A.dust(0, 1, 0, 6); A.crush(20, 1, 0, 2, 4); A.smoke(40, 1, 0, 0, 1);
  run(A, 1.5);
  assert.ok(kinds(A).length > 5, `${kinds(A).length} of dust and smoke`);
  for (const p of kinds(A)) assert.ok(leftBare(p) < 0.02, `${p.kind} is still there with ${leftBare(p)}`);

  const gas = air();
  gas.gas(0, 1, 0, 6); gas.steam(30, 1, 0, 1);
  run(gas, 1);
  assert.ok(live(gas, 'gas').length && live(gas, 'steam').length);
  for (const p of live(gas)) assert.equal(leftBare(p), 1, p.kind);

  const war = air(), storm = air(), at = { fx: 0, fz: 0 };
  war.mushroom(0, 1, 0, 60);
  run(war, 6);
  run(storm, 2, (dt) => { storm.funnel(at, 0, 14, 1, dt); });
  const cap = live(war).filter((p) => p.ring), funnel = live(storm).filter((p) => p.whirl);
  assert.ok(cap.length > 10 && funnel.length > 10, `${cap.length} in the cap, ${funnel.length} in the funnel`);
  for (const p of cap.concat(funnel)) assert.equal(leftBare(p), 1);

  // Fire is there for as long as it burns, and goes without a jump.
  const fire = air(), left = [];
  const f = fire.add('fire', 0, 1, 0, 1.5, 0, 1, 0, 3);
  assert.equal(leftBare(f), 1);
  run(fire, 2.9, () => { if (f.alive) left.push(leftBare(f)); });
  const steps = left.slice(1).map((v, i) => left[i] - v);
  assert.ok(left[left.length - 1] < 0.02, `it still burns at ${left[left.length - 1]}`);
  assert.ok(Math.max(...steps) < 0.08, `a step of ${Math.max(...steps)}`);
});
