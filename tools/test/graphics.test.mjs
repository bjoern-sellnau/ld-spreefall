// The graphics page: what it knows, what it remembers, and that it says the
// same as the renderer it is for.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { FINENESS, Graphics, KEEP, KEY, SWITCHES, TIER_TEXT } from '../../src/render/graphics.js';
import { QUALITY } from '../../src/render/renderer.js';
import { startTier, TIERS } from '../../src/render/tiers.js';

/** A browser's storage. */
function storage(was = {}) {
  const m = new Map(Object.entries(was));
  return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); } };
}
const renderer = () => ({ options: {}, fineness: 1, dynamicEnabled: true });

test('as it comes the tier is measured and everything is on', () => {
  const g = new Graphics(storage()), r = renderer();
  g.tell(r);
  assert.equal(g.known('any'), null);
  assert.ok(SWITCHES.every((s) => r.options[s.id] === true));
  assert.ok(r.fineness === 1 && r.dynamicEnabled);
});

test('what was set is still set the next time', () => {
  const S = storage(), g = new Graphics(S);
  g.pick('ultra'); g.set('grain', false); g.set('bloom', false); g.set('bloom', true); g.fineness = 0.7; g.adapt = false;
  g.save();
  const again = new Graphics(S), r = renderer();
  again.tell(r);
  assert.equal(again.known('any'), 'ultra');
  assert.ok(r.options.grain === false && r.options.bloom === true && r.options.shadows === true);
  assert.ok(r.fineness === 0.7 && r.dynamicEnabled === false);
  again.reset();
  const fresh = new Graphics(S);
  assert.ok(fresh.tier === null && !fresh.off.size && fresh.fineness === 1 && fresh.adapt);
});

test('what was measured counts on the same card, for a while, and not over what was picked', () => {
  const S = storage(), day = 86400e3;
  new Graphics(S).measured('medium', 'Card A', 1000 * day);
  const g = new Graphics(S);
  assert.equal(g.known('Card A', 1001 * day), 'medium');
  assert.equal(g.known('Card B', 1001 * day), null, 'another card is another matter');
  assert.equal(g.known('Card A', 1000 * day + KEEP + 1), null, 'and not for ever');
  assert.equal(g.known('Card A', 999 * day), null, 'a clock that was put back is no reason to believe it');
  // Seen again every day it still runs out, and is measured afresh.
  for (let d = 1; d < 14; d++) g.measured('medium', 'Card A', (1000 + d) * day);
  assert.equal(g.known('Card A', 1000 * day + KEEP + 1), null);
  g.pick('high');
  assert.equal(g.known('Card A', 1001 * day), 'high');
  g.pick(null);
  assert.equal(g.known('Card A', 1001 * day), null, 'asked for by hand it is measured at once');
  assert.equal(startTier({ card: 'x', chosen: g.known('x') }), 'high');
});

test('rubbish in the storage, or no storage, is nothing worse than the start', () => {
  for (const was of ['', 'null', '7', '[]', '{"tier":"best","found":{"tier":"low"},"off":["sun",3],"fineness":"x","adapt":1}', '{"tier":']) {
    const g = new Graphics(storage({ [KEY]: was }));
    assert.ok(g.tier === null && !g.found && !g.off.size && g.fineness === 1 && g.adapt === true, was);
  }
  assert.equal(new Graphics(storage({ [KEY]: '{"fineness":0.01}' })).fineness, FINENESS.least);
  assert.equal(new Graphics(storage({ [KEY]: '{"fineness":9}' })).fineness, FINENESS.most);
  const none = new Graphics(null);
  none.set('grass', false);
  assert.ok(none.off.has('grass'), 'it holds until the page is closed');
  const shut = { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); } };
  new Graphics(shut).set('grass', false);
});

test('a switch is offered from the tier on that has what it switches', () => {
  for (const s of SWITCHES) {
    const have = TIERS.filter((t) => s.has(QUALITY[t]));
    assert.deepEqual(have, TIERS.slice(TIERS.indexOf(s.from)), s.id);
  }
});

test('every tier has a name and says what it is, without a dash of the long sort', () => {
  for (const t of ['auto', ...TIERS]) assert.ok(TIER_TEXT[t][0] && TIER_TEXT[t][1].length > 30, t);
  const all = JSON.stringify([TIER_TEXT, SWITCHES]);
  assert.ok(!/[\u2013\u2014]/.test(all));
});

test('the renderer has every one of them, and looks at it somewhere', () => {
  const read = (p) => fs.readFileSync(new URL(`../../src/render/${p}`, import.meta.url), 'utf8');
  const made = read('renderer.js').match(/this\.options = \{([^}]*)\}/)[1];
  const code = ['renderer.js', 'next/pipeline.js', 'next/lawn.js', 'next/sky.js'].map(read).join('\n').replace(/this\.options = \{[^}]*\}/, '');
  for (const { id } of SWITCHES) {
    assert.match(made, new RegExp(`\\b${id}: true`), `${id} is on to begin with`);
    assert.match(code, new RegExp(`options\\.${id}\\b`), `somebody asks for ${id}`);
  }
});
