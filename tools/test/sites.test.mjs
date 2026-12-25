// How far one collapse may spread. A site that swallows the next blast has
// to cover the ground between them, and that ground is houses nobody hit.

import test from 'node:test';
import assert from 'node:assert/strict';

import { Demolition, DEMO } from '../../src/game/demolition.js';

/** The module on a flat empty city, with the baking left out and counted. */
function onAPlain() {
  const d = new Demolition({ groundHeight: () => 34 });
  d.finished = [];
  d.bake = (site) => {
    d.finished.push({ radius: site.radius, shown: site.shown, level: site.level });
    d.sites.splice(d.sites.indexOf(site), 1);
    return true;
  };
  return d;
}

test('with every slot still falling, a warhead across the city gets a slot of its own', () => {
  const d = onAPlain();
  for (let i = 0; i < DEMO.maxSites; i++) d._open(i * 60, 0, 15, 0.5, 0);
  assert.equal(d.sites.length, DEMO.maxSites);
  // One of them is nearly down, and that is the one that makes room.
  d.sites[5].shown = 0.45;
  const at = d.sites[5].x;
  d._open(4000, 4000, 146, 1, 0);
  assert.equal(d.sites.length, DEMO.maxSites);
  assert.ok(!d.sites.some((s) => s.x === at), 'the one with the least left to fall was finished');
  assert.deepEqual(d.finished.map((s) => s.shown), [0.5], 'and finished means all the way down');
  assert.ok(Math.max(...d.sites.map((s) => s.radius)) <= 146, 'nothing grew to reach it');
  assert.ok(d.sites.some((s) => s.x === 4000 && s.radius === 146));
});

test('half a minute of warheads and burning cars leaves no site wider than one and a half of them', () => {
  const d = onAPlain();
  let seed = 7;
  const roll = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  let widest = 0, most = 0;
  for (let i = 0; i < 400; i++) {
    const a = roll() * Math.PI * 2, r = 60 + roll() * 700;
    if (i % 12 === 0) d._open(Math.cos(a) * r, Math.sin(a) * r, 146, 1, 0);
    else d._open(Math.cos(a) * r, Math.sin(a) * r, 10 + roll() * 12, 0.25 + roll() * 0.75, 0);
    for (const s of d.sites) widest = Math.max(widest, s.radius);
    most = Math.max(most, d.sites.length);
  }
  assert.ok(widest <= 146 * DEMO.maxGrowth + 1e-6, `the widest was ${widest.toFixed(0)} m`);
  assert.ok(most <= DEMO.maxSites);
});

test('a second shell beside the first still widens it, and a third far along the street does not', () => {
  const d = onAPlain();
  d._open(0, 0, 15, 0.5, 0);
  d._open(7, 0, 15, 0.5, 0);
  assert.equal(d.sites.length, 1);
  assert.equal(d.sites[0].radius, 22);
  d._open(17, 0, 15, 0.5, 0);
  assert.equal(d.sites.length, 2, 'thirty metres of street is not one hole');
});
