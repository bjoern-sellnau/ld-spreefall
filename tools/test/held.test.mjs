// What one holds: the shapes, how they are worked, and what is in one's hands
// in a picture. Every check here goes over every weapon there is.

import test from 'node:test';
import assert from 'node:assert/strict';

import { WEAPONS, MOVES } from '../../src/game/arsenal.js';
import { Weapon } from '../../src/game/weapon.js';
import { build, packed, sewn, heldAt, HELD, LOOKS, MOVE, HELD_REACH, HELD_CORNER } from '../../src/render/held.js';
import { Handling, Parts, WORKED, between, ease, trip, facing, seen } from '../../src/render/handling.js';
import { InHands } from '../../src/render/inhands.js';
import { Rack } from '../../src/render/rack.js';
import { HELD_VS, HELD_FS, HELD_MOVES } from '../../src/shaders/held.js';

const { MAG, SLIDE, LEFT, SPIN, ROUND, STRING, OTHER, ARM, ARM2 } = MOVE;
const names = Object.keys(HELD), made = new Map();
const model = (name) => { if (!made.has(name)) made.set(name, build(name, false)); return made.get(name); };
const gun = (name) => WEAPONS[name.startsWith('bow') ? 'bow' : name];
const SIX = ['x', 'y', 'z', 'pitch', 'yaw', 'roll'];

/** What a weapon does that does nothing. */
function still(name, more = {}) {
  const w = gun(name) || { fireInterval: 1, magazine: 1 }, { hip, aim } = heldAt(name, name.endsWith('Flat'));
  return { load: null, shot: Infinity, every: w.fireInterval || 1, ammo: w.magazine, magazine: w.magazine, empty: false, aim: 0, pull: 1, spin: 0,
    swing: 1, turn: 0, bash: 1, rise: 0, time: 3, hip, aimed: aim, down: [0, -1, 0], lag: [0, 0, 0], ...more };
}
const way = (name) => name.replace('Flat', '');
/** Every movement there is of one, in so many steps: calls see with what it was doing, the pose and the hands. */
function through(name, see, steps = 60) {
  const n = model(name).notes, w = gun(name), h = new Handling();
  for (const mode of ['load', 'shot', 'swing', 'turned', 'bash']) {
    if ((mode === 'swing' || mode === 'turned') && WORKED[way(name)].way !== 'swing') continue;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, s = still(name, mode === 'load' ? { load: t, ammo: 0, empty: true } : mode === 'shot' ? { shot: t * 1.2 * (w ? w.fireInterval : 1), aim: 1 }
        : mode === 'bash' ? { bash: t } : { swing: t, turn: mode === 'swing' ? 0 : 1, shot: t });
      see(mode, t, h.step(way(name), n, s, 1 / 60), h, s);
    }
  }
}
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('every weapon has a shape of its own and a way it is worked', () => {
  for (const id of Object.keys(WEAPONS)) {
    const as = id === 'bow' ? ['bowTech', 'bowTactic', 'bowTechFlat', 'bowTacticFlat'] : [id];
    for (const name of as) {
      assert.ok(HELD[name], `${name} has a shape`);
      assert.ok(WORKED[way(name)], `${name} is worked somehow`);
    }
  }
  assert.ok(HELD.boot && WORKED.jab && WORKED.hook && WORKED.bash);
});

test('the shapes face outwards, lie where the numbers can say it, and are made of something known', () => {
  const asked = new Set([...HELD_FS.matchAll(/part == (\d+)/g)].map((m) => +m[1]));
  // Parts 7 and 8 are the flash of a shot, 60 the mark in a sight: seen from both sides.
  const flat = new Set([7, 8, 60]);
  for (const name of names) {
    const { v, i } = model(name), corners = v.length / 8, box = [9, -9, 9, -9, 9, -9];
    assert.ok(corners < 65536, `${name} has ${corners} corners`);
    assert.ok(v.every(Number.isFinite), `${name} has a number that is none`);
    assert.ok(i.every((k) => k >= 0 && k < corners));
    let inwards = 0;
    for (let t = 0; t < i.length; t += 3) {
      const [a, b, c] = [i[t] * 8, i[t + 1] * 8, i[t + 2] * 8], part = v[a + 6] % 100;
      if (flat.has(part)) continue;
      const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
      const g = (uy * wz - uz * wy) * (v[a + 3] + v[b + 3] + v[c + 3]) + (uz * wx - ux * wz) * (v[a + 4] + v[b + 4] + v[c + 4]) + (ux * wy - uy * wx) * (v[a + 5] + v[b + 5] + v[c + 5]);
      if (g < -1e-13) inwards++;
    }
    assert.equal(inwards, 0, `${inwards} triangles of ${name} face inwards`);
    for (let o = 0; o < v.length; o += 8) {
      const part = v[o + 6] % 100, move = Math.floor(v[o + 6] / 100);
      if (!flat.has(part)) {
        assert.ok(LOOKS[part], `${name} is made of ${part}, which nobody knows`);
        assert.ok(asked.has(part), `the shader does not know ${part}, which ${name} is made of`);
      }
      assert.ok(move < HELD_MOVES);
      for (let k = 0; k < 3; k++) { box[k * 2] = Math.min(box[k * 2], v[o + k]); box[k * 2 + 1] = Math.max(box[k * 2 + 1], v[o + k]); }
    }
    assert.ok(box.every((q) => Math.abs(q) < HELD_REACH), `${name} is within ${HELD_REACH} metres`);
    // All of it in front of whoever holds it, but for the arms and what lies on the shoulder.
    assert.ok(box[4] > -1.35 && box[4] < -0.1, `${name} ends ${box[4].toFixed(2)} ahead`);
  }
});

test('the rifle is as long as one with its stock pushed in, and its sight is what the eye looks through', () => {
  const { v } = model('m16');
  let z0 = 9, z1 = -9;
  for (let o = 0; o < v.length; o += 8) if (v[o + 6] < 100 && ![7, 8, 54, 55, 56, 57].includes(v[o + 6])) { z0 = Math.min(z0, v[o + 2]); z1 = Math.max(z1, v[o + 2]); }
  assert.ok(z1 - z0 > 0.74 && z1 - z0 < 0.86, `${(z1 - z0).toFixed(3)} m`);
  // The mark is drawn on a pane, and with the rifle at the eye the middle of that is in the middle.
  let y0 = 9, y1 = -9;
  for (let o = 0; o < v.length; o += 8) if (v[o + 6] % 100 === 60) { y0 = Math.min(y0, v[o + 1]); y1 = Math.max(y1, v[o + 1]); }
  assert.ok(Math.abs((y0 + y1) / 2 + heldAt('m16').aim.y) < 0.006, `${((y0 + y1) / 2).toFixed(4)} against ${heldAt('m16').aim.y}`);
});

test('packed, a corner is sixteen bytes and is where it was', () => {
  const m = build('sdpistol'), p = packed('sdpistol'), at = new Int16Array(p.corners), info = new Uint8Array(p.corners);
  assert.equal(p.corners.byteLength, m.n * HELD_CORNER);
  assert.equal(p.count, m.i.length);
  assert.ok(p.order instanceof Uint16Array);
  let worst = 0, dark = 1, light = 0;
  for (let k = 0; k < m.n; k++) {
    for (let q = 0; q < 3; q++) worst = Math.max(worst, Math.abs(at[k * 8 + q] / 32767 * HELD_REACH - m.v[k * 8 + q]));
    assert.equal(info[k * 16 + 12] + info[k * 16 + 13] * 100, m.v[k * 8 + 6]);
    dark = Math.min(dark, m.v[k * 8 + 7]); light = Math.max(light, m.v[k * 8 + 7]);
  }
  assert.ok(worst < 0.00004, `${worst} m off`);
  // There is shade between the parts, and light where nothing is in the way.
  assert.ok(dark >= 0 && dark < 0.35 && light > 0.95 && light <= 1);
  assert.ok(p.flash[2] < -0.5 && Math.abs(p.flash[0]) < 0.01, `the flash is at ${p.flash}`);
  assert.deepEqual(p.notes, m.notes);
  assert.equal(packed('knife').flash[2], -50, 'nothing flashes on a knife');
});

test('a sleeve goes with the hand at one end and with the arm at the other', () => {
  const n = model('m16').notes;
  for (const [move, w, e] of [[ARM, n.wrist, n.elbow], [ARM2, n.wrist2, n.elbow2]]) {
    let before = -1;
    for (let i = 0; i <= 10; i++) {
      const p = [0, 1, 2].map((k) => w[k] + (e[k] - w[k]) * i / 10), [on, much] = sewn(n, move, ...p);
      assert.equal(on, w[3]);
      assert.ok(much >= before && much >= 0 && much <= 1);
      before = much;
    }
    assert.equal(sewn(n, move, ...w.slice(0, 3))[1], 0);
    assert.equal(before, 1);
  }
  assert.deepEqual(sewn(n, MAG, 0, 0, 0), [MAG, 1]);
  assert.match(HELD_VS, /aInfo\.w/);
});

test('the shader has as many parts to move as are handed to it', () => {
  assert.equal(new Parts().m.length, HELD_MOVES * 16);
  assert.ok(Object.values(MOVE).every((k) => k > 0 && k < HELD_MOVES));
});

test('parts: a turn leaves its hinge alone, a string its ends, and what is hidden is nowhere', () => {
  const P = new Parts(), hinge = [0.1, 0.2, -0.3];
  P.turn(SLIDE, hinge, [1, 0, 0], 0.7);
  assert.ok(far(P.where(SLIDE, hinge), hinge) < 1e-6);
  assert.ok(Math.abs(far(P.where(SLIDE, [0.1, 0.3, -0.3]), hinge) - 0.1) < 1e-6);
  P.stretch(STRING, [0, 0.4, 0], [0, -0.02, 0.01], [0, 0, 0.1], [0, 0, 0.15]);
  assert.ok(far(P.where(STRING, [0, 0.4, 0]), [0, 0.38, 0.01]) < 1e-6);
  assert.ok(far(P.where(STRING, [0, 0, 0.1]), [0, 0, 0.25]) < 1e-6);
  P.lay(ARM, [0, 0, 0], [0, 0, 0.3], [0.1, 0, 0], [0.1, -0.3, 0]);
  assert.ok(far(P.where(ARM, [0, 0, 0]), [0.1, 0, 0]) < 1e-6 && far(P.where(ARM, [0, 0, 0.3]), [0.1, -0.3, 0]) < 1e-6);
  assert.ok(!P.hidden(ROUND) && P.hide(ROUND).hidden(ROUND));
  assert.ok(P.still().m.every((q, k) => q === (k % 16 % 5 === 0 ? 1 : 0)));
});

test('a movement starts and ends with nothing, and goes through what it is told', () => {
  assert.deepEqual([ease(0, 1, 2), ease(1.5, 1, 2), ease(3, 1, 2)], [0, 0.5, 1]);
  assert.deepEqual([trip(0, 1, 2, 3, 4), trip(2.5, 1, 2, 3, 4), trip(5, 1, 2, 3, 4)], [0, 1, 0]);
  const keys = [[0.3, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6]];
  for (const [t, k] of [[0, 0], [0.3, 1], [1, 0]]) {
    const o = Object.fromEntries(SIX.map((q) => [q, 0]));
    between(keys, t, o);
    SIX.forEach((q, i) => assert.ok(Math.abs(o[q] - keys[0][i + 1] * k) < 1e-9, `${q} at ${t}`));
  }
});

test('left alone, a weapon is where it is held, from the hip and at the eye', () => {
  for (const name of names) {
    const { hip, aim } = heldAt(name, name.endsWith('Flat')), h = new Handling();
    for (const [k, want] of [[0, hip], [1, aim]]) {
      const p = h.step(way(name), model(name).notes, still(name, { aim: k }), 0);
      // A saw that is running shakes, and that is all it does.
      const give = name === 'chainsaw' ? 0.003 : 1e-9;
      for (const q of SIX) assert.ok(Math.abs(p[q] - want[q]) <= give, `${name} ${q} ${p[q]} instead of ${want[q]}`);
      if (WORKED[way(name)].way !== 'bow') assert.ok(h.parts.where(LEFT, [0, 0, -0.5])[2] === -0.5 || h.parts.hidden(LEFT) || WORKED[way(name)].chain, `${name}: the left hand stays`);
    }
  }
});

test('over a whole reload, a shot and a blow nothing is torn off, thrown away or broken', () => {
  for (const name of names) {
    const n = model(name).notes, { hip } = heldAt(name, name.endsWith('Flat'));
    through(name, (mode, t, p, h, s) => {
      const say = `${name} ${mode} ${t.toFixed(2)}`;
      assert.ok(h.parts.m.every(Number.isFinite) && SIX.every((q) => Number.isFinite(p[q])), `${say}: a number that is none`);
      const from = s.aim > 0 ? s.aimed : hip, off = Math.hypot(p.x - from.x, p.y - from.y, p.z - from.z);
      assert.ok(off < 0.8, `${say}: ${off.toFixed(2)} m from where it is held`);
      for (const [id, w, e] of [[ARM, n.wrist, n.elbow], [ARM2, n.wrist2, n.elbow2]]) {
        if (!w || h.parts.hidden(id)) continue;
        // The sleeve is on the hand, and the hand on an arm it could be on.
        const wrist = h.parts.where(w[3], w);
        assert.ok(far(wrist, h.parts.where(id, w)) < 1e-4, `${say}: the sleeve has come off`);
        const m = facing(p), a = seen(m, p, wrist), hand = seen(m, p, h.parts.where(w[3], e)).map((q, k) => q - a[k]), arm = seen(m, p, h.parts.where(id, e)).map((q, k) => q - a[k]);
        const bent = Math.acos(Math.min(1, hand.reduce((sum, q, k) => sum + q * arm[k], 0) / Math.hypot(...hand) / Math.hypot(...arm)));
        assert.ok(bent < 0.82, `${say}: a wrist bent by ${(bent * 57.3).toFixed(0)} degrees`);
      }
    });
  }
});

test('at the end of a reload everything is back in its place', () => {
  for (const name of names) {
    const n = model(name).notes, w = gun(name);
    if (!w || WORKED[way(name)].way === 'swing') continue;
    const h = new Handling(), p = h.step(way(name), n, still(name, { load: 1, ammo: 0, empty: true, shot: 9 }), 0), { hip } = heldAt(name, name.endsWith('Flat'));
    for (const q of SIX) assert.ok(Math.abs(p[q] - hip[q]) < 1e-6, `${name} ${q}`);
    for (const id of [MAG, SLIDE, LEFT]) {
      if (h.parts.hidden(id)) continue;
      const at = [0.01, 0.02, -0.4];
      assert.ok(far(h.parts.where(id, at), at) < 0.002, `${name}: part ${id} is ${far(h.parts.where(id, at), at).toFixed(3)} m off`);
    }
  }
});

test('a magazine leaves, and with it the hand that takes it', () => {
  let many = 0;
  for (const name of names) {
    if (WORKED[way(name)].way !== 'mag') continue;
    many++;
    const n = model(name).notes, at = (load) => { const h = new Handling(); h.step(name, n, still(name, { load, ammo: 0, empty: true, shot: 9 }), 0); return h.parts; };
    assert.ok(n.mag && n.well, `${name} says where its magazine is`);
    const out = at(0.38), gone = far(out.where(MAG, n.mag), n.mag);
    assert.ok(gone > 0.20, `${name}: the magazine has gone ${gone.toFixed(2)} m`);
    if (n.left) assert.ok(far(out.where(LEFT, n.left), out.where(MAG, n.mag)) < 0.06, `${name}: the hand is ${far(out.where(LEFT, n.left), out.where(MAG, n.mag)).toFixed(3)} m from what it holds`);
    assert.ok(far(at(0.72).where(MAG, n.mag), n.mag) < 0.002, `${name}: it is home again`);
  }
  assert.ok(many > 12);
});

test('nothing that is loaded comes flying: wherever it is, a hand is on it', () => {
  let many = 0;
  for (const name of names) {
    const n = model(name).notes, w = WORKED[way(name)].way, h = new Handling();
    const [id, place, from] = { mag: [MAG, n.mag, 0], feed: [ROUND, n.port, 0], hinge: [ROUND, n.chamber, 0.44], rocket: [ROUND, n.round, 0], crossbow: [ROUND, n.round, 0] }[w] || [];
    if (!place || !n.left) continue;
    let worst = 0, when = 0, gone = 0;
    for (let load = from; load < 1; load += 1 / 128) {
      h.step(name, n, still(name, { load, ammo: 0, empty: true, shot: 9 }), 0);
      const at = h.parts.where(id, place);
      if (h.parts.hidden(id) || far(at, place) < 0.08) continue;
      gone++;
      const off = far(at, h.parts.where(LEFT, n.left));
      if (off > worst) { worst = off; when = load; }
    }
    if (!gone) continue;
    many++;
    assert.ok(worst < 0.10, `${name}: ${worst.toFixed(3)} m from the hand at ${when.toFixed(2)}`);
  }
  assert.ok(many > 18, `${many} of them are loaded by hand`);
});

test('what has been shot is not there, and is again once there is one', () => {
  for (const name of ['rpg', 'mechkiller', 'swarm', 'warhead', 'flare']) {
    const n = model(name).notes, h = new Handling(), hidden = (s) => { h.step(name, n, still(name, s), 0); return h.parts.hidden(ROUND); };
    assert.ok(!hidden({}), `${name} is loaded`);
    assert.ok(hidden({ empty: true, ammo: 0, shot: 2 }), `${name} is empty`);
    assert.ok(!hidden({ load: 0.6, empty: true, ammo: 0, shot: 2 }), `${name}: the next one comes`);
  }
  // Whoever never runs out puts it in between two shots, and is done in time.
  const h = new Handling(), n = model('rpg').notes, every = WEAPONS.rpg.fireInterval;
  h.step('rpg', n, still('rpg', { endless: true, shot: 0.1 * every }), 0);
  assert.ok(h.parts.hidden(ROUND));
  h.step('rpg', n, still('rpg', { endless: true, shot: 0.6 * every }), 0);
  assert.ok(!h.parts.hidden(ROUND));
});

test('a tube is filled one after the other, as many as are missing', () => {
  for (const [name, ammo, want] of [['shotgun', 5, 3], ['shotgun', 0, 5], ['launcher', 4, 2]]) {
    const n = model(name).notes, h = new Handling(), w = WEAPONS[name];
    let there = false, count = 0;
    for (let i = 0; i <= 400; i++) {
      h.step(name, n, still(name, { load: i / 400, ammo, empty: ammo === 0 }), 0);
      const now = !h.parts.hidden(ROUND);
      if (now && !there) count++;
      there = now;
    }
    assert.equal(count, Math.min(want, w.magazine - ammo), `${name} with ${ammo} in it`);
  }
});

test('a cylinder goes on by one chamber a shot', () => {
  const n = model('magnum').notes, h = new Handling(), at = [n.axle[0] + 0.014, n.axle[1], n.axle[2]];
  h.step('magnum', n, still('magnum', { shot: 0.3 }), 0);
  const p = h.parts.where(SPIN, at), turned = Math.atan2(p[1] - n.axle[1], p[0] - n.axle[0]);
  assert.ok(Math.abs(turned + Math.PI / 3) < 1e-6, `${(turned * 57.3).toFixed(1)} degrees`);
});

test('a bow: the string runs from tip to tip by way of the hand, and the limbs give', () => {
  for (const name of ['bowTech', 'bowTactic']) {
    const n = model(name).notes, h = new Handling(), low = [n.tip[0], -n.tip[1], n.tip[2]];
    const look = () => ({ top: h.parts.where(MAG, n.tip), up: h.parts.where(STRING, n.tip), mid: h.parts.where(STRING, n.nock), mid2: h.parts.where(OTHER, n.nock), down: h.parts.where(OTHER, low), foot: h.parts.where(SPIN, low) });
    h.step(name, n, still(name, { aim: 1 }), 0);
    const full = look();
    assert.ok(far(full.top, full.up) < 1e-5 && far(full.foot, full.down) < 1e-5 && far(full.mid, full.mid2) < 1e-5, `${name}: it is one string`);
    assert.ok(full.mid[2] - n.nock[2] > 0.14, `${name} is drawn by ${(full.mid[2] - n.nock[2]).toFixed(3)} m`);
    assert.ok(full.top[1] < n.tip[1] && full.top[2] > n.tip[2], 'the limbs come in and back');
    h.step(name, n, still(name, { aim: 0 }), 0);
    assert.ok(far(look().mid, n.nock) < 1e-6);
    // Let go, it is where it was before it was drawn, but for a tremble, and the arrow is gone.
    h.step(name, n, still(name, { aim: 1, shot: 0.03 }), 0);
    assert.ok(far(look().mid, n.nock) < 0.01, `${name}: ${far(look().mid, n.nock).toFixed(4)} m`);
    assert.ok(h.parts.hidden(ROUND));
  }
});

test('of two pistols both magazines drop out, and of throwing knives one hand throws', () => {
  const t = model('twins').notes, h = new Handling();
  h.step('twins', t, still('twins', { load: 0.25, ammo: 0, empty: true, shot: 9 }), 0);
  assert.ok(h.parts.where(MAG, t.mag)[1] < t.mag[1] - 0.2);
  const k = model('tknives').notes, rest = heldAt('tknives').hip;
  const s = still('tknives', { shot: 0.1 * WEAPONS.tknives.fireInterval }), p = h.step('tknives', k, s, 0), was = seen(facing(rest), rest, k.wrist2), is = seen(facing(p), p, h.parts.where(LEFT, k.wrist2));
  assert.ok(far(was, is) < 0.065, `the other hand has moved ${far(was, is).toFixed(3)} m`);
  assert.ok(far(seen(facing(rest), rest, k.wrist), seen(facing(p), p, k.wrist)) > 0.15);
});

test('the ball of a flail hangs down whichever way one looks', () => {
  const n = model('flail').notes, h = new Handling();
  for (const pitch of [0, 0.6, -0.6]) {
    const down = [0, -Math.cos(pitch), Math.sin(pitch)];
    let p;
    for (let i = 0; i < 400; i++) p = h.step('flail', n, still('flail', { down }), 1 / 60);
    const m = facing(p), ball = [n.hinge[0], n.hinge[1] - 0.2, n.hinge[2]], a = seen(m, p, h.parts.where(ROUND, n.hinge)), b = seen(m, p, h.parts.where(ROUND, ball));
    for (let q = 0; q < 3; q++) assert.ok(Math.abs((b[q] - a[q]) / 0.2 - down[q]) < 0.03, `looking by ${pitch}: ${b.map((v, i) => ((v - a[i]) / 0.2).toFixed(2))}`);
  }
});

// --- what is in one's hands -------------------------------------------------------

const rack = { notes: (name) => model(name).notes, flash: (name) => (HELD[name].flashAt ??= packed(name).flash), stock(list) { this.wanted = list; } };
const life = (more = {}) => ({ sway: { x: 0, y: 0 }, muzzle: 0, swings: 0, ...more });
function hands(id, state = life(), change = () => {}) {
  const weapon = new Weapon({});
  weapon.select(id); weapon.swapBlend = 0;
  change(weapon);
  const I = new InHands(rack), now = { weapon, name: id, state, time: 100, dt: 1 / 60 };
  return { I, weapon, state, now, pose: () => I.pose(now) };
}

test('two fists are one and its mirror, and one of them punches', () => {
  const { pose, state } = hands('fists');
  let p = pose(), l = p.extras[0];
  // But for a millimetre by which whoever holds them up sways.
  assert.ok(l.mirror && Math.abs(l.x + p.x) < 0.002 && Math.abs(l.yaw + p.yaw) < 1e-9 && Math.abs(l.roll + p.roll) < 1e-9 && Math.abs(l.y - p.y) < 1e-9);
  const rest = { ...p }, restLeft = { ...l };
  Object.assign(state, { swingId: 'fists', swingDur: 1, swingT: 0.6, punchHand: 1, punchHook: false });
  p = pose(); l = p.extras[0];
  assert.ok(p.z < rest.z - 0.1 && Math.abs(l.z - restLeft.z) < 1e-9, 'the right one');
  state.punchHand = 0;
  p = pose(); l = p.extras[0];
  assert.ok(l.z < restLeft.z - 0.1 && Math.abs(p.z - rest.z) < 1e-9, 'the left one');
});

test('of two pistols the one that fired flashes, kicks and works its slide', () => {
  const { I, pose, state, now } = hands('twins', life({ muzzle: 1, akimboLeft: true }));
  I.shot(true, now.time - 0.02);
  const p = pose(), l = p.extras[0];
  assert.ok(l.muzzle === 1 && p.muzzle === 0);
  assert.ok(l.pitch > p.pitch + 0.02);
  assert.ok(l.moves[SLIDE * 16 + 14] > 0.02 && p.moves[SLIDE * 16 + 14] === 0);
  state.akimboLeft = false; I.shot(false, now.time - 0.02);
  assert.ok(pose().muzzle === 1);
});

test('the muzzle is where one sees it, on either side, and a knife has none', () => {
  const { I, pose } = hands('twins');
  pose();
  const r = I.muzzle(1, 55 * Math.PI / 180), l = I.muzzle(-1, 55 * Math.PI / 180);
  assert.ok(r[0] > 0.02 && Math.abs(r[0] + l[0]) < 0.002 && Math.abs(r[1] - l[1]) < 1e-9 && r[2] < -0.4);
  // Seen through a wider lens it has to stand further out to be in the same place.
  const wide = I.muzzle(1, 80 * Math.PI / 180);
  assert.ok(Math.abs(wide[0]) > Math.abs(r[0]) && wide[2] === r[2]);
  const k = hands('knife'); k.pose();
  assert.equal(k.I.muzzle(1, 1), null);
  assert.equal(new InHands(rack).muzzle(1, 1), null, 'and nothing has one before it was drawn');
});

test('a kick has a boot in it, a blow with the butt has none, and a shield is caught', () => {
  const { pose, state } = hands('m16');
  assert.equal(pose().extras.length, 0);
  state.kickT = MOVES.kick.seconds / 2;
  assert.equal(pose().extras[0].mesh, 'boot');
  state.kickT = 0; state.bashT = MOVES.bash.seconds * 0.58;
  const p = pose();
  assert.equal(p.extras.length, 0);
  assert.ok(Math.abs(p.roll - heldAt('m16').hip.roll) > 0.3, 'it turns in the hands');
  const s = hands('shieldsaw'), rest = { ...s.pose() };
  s.now.away = true; s.pose(); s.now.away = false; s.pose(); s.now.time += 0.08;
  assert.ok(Math.abs(s.pose().z - rest.z) > 0.03);
  s.now.time += 1;
  assert.ok(Math.abs(s.pose().z - rest.z) < 0.003);
});

test('in the suit the arms are the suit\'s, and its cover comes over them in a third of a second', () => {
  const { I, now } = hands('m16');
  assert.deepEqual(I.pose(now).suit, [0, 0, 0]);
  now.suit = { armor: true, cloak: false };
  const first = [...I.pose(now).suit];
  assert.ok(first[0] === 1 && first[1] > 0 && first[1] < 0.1 && first[2] === 0);
  for (let i = 0; i < 30; i++) I.pose(now);
  assert.deepEqual(I.pose(now).suit, [1, 1, 0]);
  // Hidden, it is not hard as well.
  now.suit.cloak = true;
  for (let i = 0; i < 30; i++) I.pose(now);
  assert.deepEqual(I.pose(now).suit, [1, 0, 1]);
  now.suit = null;
  for (let i = 0; i < 30; i++) I.pose(now);
  assert.deepEqual(I.pose(now).suit, [0, 0, 0]);
  assert.match(HELD_FS, /uSuit/);
});

test('a reload is as far as the weapon says, and a new weapon comes up from below', () => {
  const { pose, weapon } = hands('m16', life(), (w) => { w.ammo = 0; });
  const rest = heldAt('m16').hip;
  weapon.startReload();
  weapon.reloadLeft = weapon.spec.reloadTime * weapon.reloadScale * 0.62;
  const p = pose();
  assert.ok(p.moves[MAG * 16 + 13] < -0.2, 'the magazine is out');
  assert.ok(p.roll < rest.roll - 0.3);
  weapon.select('shotgun');
  assert.equal(weapon.sinceShot, Infinity);
  const { I, now } = hands('shotgun', life(), (w) => { w.swapBlend = 1; });
  assert.ok(I.pose(now).y < heldAt('shotgun').hip.y - 0.2);
});

test('the rack is filled one at a time, and what is wanted now is not behind the rest', () => {
  const posted = [], was = globalThis.Worker;
  globalThis.Worker = class { postMessage(id) { posted.push(id); } terminate() {} };
  try {
    const gl = new Proxy({}, { get: (_, k) => (/^[A-Z]/.test(k) ? 1 : () => ({})) }), r = new Rack(gl);
    r.stock(['knife', 'fists', 'grenade']); r.stock(['knife', 'fists', 'grenade']);
    assert.deepEqual(posted, ['knife'], 'one after the other');
    assert.equal(r.get('fists'), null, 'nothing to draw yet');
    assert.deepEqual(posted, ['knife', 'fists'], 'but asked for at once');
    r.hand.onmessage({ data: packed('knife') }); r.hand.onmessage({ data: packed('fists') });
    assert.ok(r.get('knife').count > 0 && r.notes('fists').wrist && r.flash('knife')[2] === -50);
    r.stock(['knife', 'fists', 'grenade']);
    assert.deepEqual(posted, ['knife', 'fists'], 'there is no hurry about the rest');
    r.done -= 1000;
    r.stock(['knife', 'fists', 'grenade']);
    assert.deepEqual(posted, ['knife', 'fists', 'grenade']);
    assert.equal(r.notes('m16'), null);
    r.dispose();
  } finally { globalThis.Worker = was; }
});
