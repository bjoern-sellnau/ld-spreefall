// Raycast tests against the real world bundle. Skipped when the bundle has not
// been built, because it is generated output rather than something in the tree.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadWorld, opts, atGate, WEST, AXES, PASSAGES } from './core.mjs';

test('a ray straight down lands on the ground', opts, () => {
  const w = loadWorld();
  const ground = w.groundHeight(81, 0);
  const h = w.raycast(81, 50, 0, 0, -1, 0, 200);
  assert.ok(h, 'something was hit');
  assert.equal(h.kind, 'ground');
  assert.ok(Math.abs(h.y - ground) < 0.35, `hit at ${h.y}, ground at ${ground}`);
  assert.ok(h.ny > 0.9, 'the ground normal points up');
});

test('a ray straight up leaves the city', opts, () => {
  const w = loadWorld();
  assert.equal(w.raycast(81, 2, 0, 0, 1, 0, 300), null);
});

test('a cross wall of the Brandenburg Gate stops a bullet fired west from the spawn', opts, () => {
  const w = loadWorld();
  // The spawn is on Pariser Platz, 81 m east of the Gate; the wall is the one next
  // to the middle passage, and what stands before it is its column.
  const [x, z] = atGate(AXES[2], 80);
  const h = w.raycast(x, 6, z, WEST[0], 0, WEST[1], 200);
  assert.ok(h, 'the Gate was hit');
  assert.equal(h.kind, 'wall');
  assert.ok(Math.abs(h.t - 75.3) < 0.3, `hit at ${h.t.toFixed(1)} m, where the column should be at 75.3`);
  assert.ok(h.nx > 0.5, 'the wall normal faces back down the ray');
});

test('line of sight is clear across open ground and blocked by the Gate', opts, () => {
  const w = loadWorld();
  // Both ends on the open part of Pariser Platz, clear of the Adlon.
  assert.equal(w.lineOfSight(100, 2, 0, 140, 2, 0), true, 'across the square');
  // Into each of its cross walls, from one side of it to the other.
  for (const a of AXES) {
    const [p, q] = [atGate(a, 12), atGate(a, -12)];
    assert.equal(w.lineOfSight(p[0], 3, p[1], q[0], 3, q[1]), false, `into the wall ${a} m along it`);
  }
});

test('all five passages of the Gate are open, and as wide as they are in Berlin', opts, () => {
  const w = loadWorld();
  for (const a of PASSAGES) {
    const [p, q] = [atGate(a, 25), atGate(a, -25)];
    assert.equal(w.lineOfSight(p[0], 1.7, p[1], q[0], 1.7, q[1]), true, `through the passage ${a} m along it`);
    // From the middle of it to the walls on either side.
    const [x, z] = atGate(a, 0), to = (d) => w.raycast(x, 1.7, z, -WEST[1] * d, 0, WEST[0] * d, 9).t;
    const wide = to(1) + to(-1), real = a === 0 ? 5.65 : 3.80;
    assert.ok(Math.abs(wide - real) < 0.05, `${wide.toFixed(2)} m wide, not ${real}`);
    // Over it there is nothing low.
    const up = w.raycast(x, 1.7, z, 0, 1, 0, 40);
    assert.ok(!up || up.t > 11, 'nothing low over it');
  }
});

test('under each of the Gate\'s five passages there is a roof, and beside it the open sky', opts, () => {
  const w = loadWorld();
  // A ray straight up does not see it: the collision is walls, met sideways. The
  // beams are there as an outline as high up as the columns are, 13.50 m, and a
  // point under them is inside that outline.
  for (const a of PASSAGES) {
    const [x, z] = atGate(a, 0), g = w.groundHeight(x, z), r = w.roofOver(x, g + 1.7, z);
    assert.ok(r !== null, `a roof over the passage ${a} m along it`);
    assert.ok(Math.abs(r - g - 13.5) < 0.4, `thirteen and a half metres up, not ${(r - g).toFixed(1)}`);
  }
  // Between the wall and the column in front of it still under it.
  const [px, pz] = atGate(0, 4);
  assert.ok(w.roofOver(px, w.groundHeight(px, pz) + 1.7, pz) !== null, 'under the beam in front');
  // Out in front, behind, past its end and on Pariser Platz: nothing.
  for (const [x, z] of [atGate(0, 8), atGate(0, -8), atGate(20, 0), [81, 0]]) {
    assert.equal(w.roofOver(x, w.groundHeight(x, z) + 1.7, z), null, `open sky at ${x}, ${z}`);
  }
  // And standing on top of it, nothing is over you.
  const [tx, tz] = atGate(5, 0);
  assert.equal(w.roofOver(tx, w.groundHeight(tx, tz) + 21, tz), null, 'on the attic');
});

test('the Fernsehturm shaft is hit from two hundred metres', opts, () => {
  const w = loadWorld();
  const h = w.raycast(2148 - 200, 60, -500, 1, 0, 0, 400);
  assert.ok(h, 'the shaft was hit');
  assert.ok(Math.abs(h.t - 185) < 40, `hit at ${h.t} m`);
});

test('raycasting is cheap enough to hitscan with', opts, () => {
  const w = loadWorld();
  const N = 4000;
  const t0 = Date.now();
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    w.raycast(300, 3, -40, Math.cos(a), -0.1 + (i % 7) * 0.03, Math.sin(a), 300);
  }
  const perRay = (Date.now() - t0) * 1000 / N;
  assert.ok(perRay < 400, `${perRay.toFixed(1)} microseconds per ray`);
});
