// What a vehicle shoots at, and that it is never itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Vehicles, VEHICLE } from '../../src/game/vehicles.js';
import { Projectiles } from '../../src/game/projectiles.js';

const flat = { groundHeight: () => 0, raycast: () => null, tallestNear: () => 0, blocked: () => false };
const one = (type, x = 0, z = 0, yaw = 0, up = 0) => {
  const all = new Vehicles(flat), v = all.spawn(type, x, z, yaw, up);
  assert.ok(v, `no ${type}`);
  return { all, v };
};
const DEG = Math.PI / 180;
const look = (yaw, pitch = 0) => [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];

test('a ray finds a vehicle, and goes through the one it is told to', () => {
  const { all, v } = one('jeep');
  const from = [v.x, v.y + 1, v.z + 12, 0, 0, -1, 60];
  assert.equal(all.raycast(...from).target, v);
  assert.equal(all.raycast(...from, v), null);
  const far = all.spawn('tank', 0, -14, 0);
  assert.equal(all.raycast(...from, v).target, far, 'and what stands behind it is still hit');
});

test('a fighter shoots where one looks, within forty degrees of its nose', () => {
  const { all, v } = one('jet', 0, 0, 0.7, 200);
  v.pitch = 0.2;
  const nose = look(0.7, 0.2), dot = (a, b) => a.x * b[0] + a.y * b[1] + a.z * b[2];
  for (const off of [0, 12, -25, 38]) {
    const f = look(0.7 + off * DEG, 0.2), d = all.aimOf(v, f);
    assert.ok(Math.hypot(d.x - f[0], d.y - f[1], d.z - f[2]) < 1e-6, `${off} degrees off is where one looks`);
  }
  for (const off of [60, -90, 150, 179, 180]) for (const up of [-0.6, 0, 0.5]) {
    const f = look(0.7 + off * DEG, up), d = all.aimOf(v, f);
    assert.ok(Math.abs(Math.hypot(d.x, d.y, d.z) - 1) < 1e-6);
    assert.ok(dot(d, nose) > 0.7659, `${off} degrees off it still goes ahead`);
    // To the side one looks to, not to the other.
    const side = [f[0] - nose[0] * dot({ x: f[0], y: f[1], z: f[2] }, nose), 0, 0];
    if (Math.abs(off) < 170 && Math.abs(side[0]) > 0.2) assert.ok((d.x - nose[0] * dot(d, nose)) * side[0] > 0);
  }
  const back = all.aimOf(v, nose.map((q) => -q));
  assert.ok(dot(back, nose) > 0.99, 'straight behind him it goes straight ahead');
});

test('whatever else shoots goes all the way round', () => {
  for (const type of Object.keys(VEHICLE).filter((k) => !VEHICLE[k].stall)) {
    const { all, v } = one(type, 0, 0, 0.3, VEHICLE[type].kind === 'air' ? 40 : 0);
    for (const off of [90, 180]) {
      const f = look(0.3 + off * DEG), d = all.aimOf(v, f);
      assert.ok(Math.hypot(d.x - f[0], d.y - f[1], d.z - f[2]) < 1e-9, type);
    }
  }
});

test('a rocket goes past what it was fired from, and into the next', () => {
  const { all, v } = one('heli', 0, 0, 0, 40), gone = [];
  const p = new Projectiles(flat, (x, y, z) => gone.push([x, y, z]));
  p.hitActors = (x, y, z, dx, dy, dz, maxT, from) => {
    const h = all.raycast(x, y, z, dx, dy, dz, maxT, from);
    return h && { t: h.t, kind: 'vehicle', target: h.target };
  };
  const shoot = (from) => p.launch('rocket', { x: v.x, y: v.y + 1, z: v.z - 5, vx: 0, vy: 0, vz: 100, splash: { radius: 4, damage: 100 }, from });
  shoot(null);
  for (let i = 0; i < 10; i++) p.update(1 / 60);
  assert.equal(gone.length, 1, 'somebody else would have hit it');
  const mine = shoot(v);
  for (let i = 0; i < 10; i++) p.update(1 / 60);
  assert.ok(mine.alive && gone.length === 1, 'his own goes by');
  const other = all.spawn('heli', 0, 60, 0, 40);
  assert.ok(other);
  for (let i = 0; i < 60; i++) p.update(1 / 60);
  assert.equal(gone.length, 2, 'and takes the one behind him');
});
