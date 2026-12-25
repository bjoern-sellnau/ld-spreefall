// The parked cars as things one can shoot: src/game/cars.js.

import test from 'node:test';
import assert from 'node:assert/strict';

import { Cars, CAR_HEALTH, holeIn } from '../../src/game/cars.js';
import { BROKE, ZONE } from '../../src/game/dents.js';
import { COACHES, dress, hullOf } from '../../src/game/coaches.js';

const world = { builtHeight: () => 34 };
const parked = (x, z, more = {}) => ({ x, z, y: 34, yaw: 0, ...dress(((x * 7 + z * 13) % 97 + 97) % 97 / 97), ...more });
/** A district with these in it, fresh out of the file every time. */
const district = (list, id = 'mitte') => ({ id, parked: list.map((c) => ({ ...c })) });
const filled = (list) => { const cars = new Cars(world), d = district(list), said = []; cars.onDestroyed = (c) => said.push(['gone', c]); cars.onFlatten = (c) => said.push(['down', c]); cars.onReset = () => said.push(['reset']); cars.add(d); return { cars, d, said }; };

test('every car a district brings is whole, and one whose height nobody knew gets the street\'s', () => {
  const { cars } = filled([parked(10, 10), parked(20, 10, { y: null })]);
  assert.equal(cars.list.length, 2);
  assert.equal(cars.alive, 2);
  for (const c of cars.list) {
    assert.deepEqual([c.health, c.dead, c.flat, c.y, c.broke], [CAR_HEALTH, false, false, 34, 0]);
    assert.deepEqual(c.dent, [0, 0, 0, 0]);
  }
  assert.equal(new Cars(world).add({ id: 'x' }), 0);
});

test('it is the nearest one to where one shoots, over the edges of the grid too, and only one that stands', () => {
  const { cars } = filled([parked(24.5, 10), parked(27, 10), parked(80, -60)]);
  assert.equal(cars.at(25.2, 10).x, 24.5);
  assert.equal(cars.at(26.2, 10).x, 27);
  assert.equal(cars.at(33, 10), null);
  assert.equal(cars.at(80.5, -58).z, -60);
  const c = cars.at(24.5, 10);
  assert.equal(cars.at(24.5, 10, 1, true), null, 'no wreck there');
  cars.destroy(c);
  assert.equal(cars.at(24.5, 10, 1), null);
  assert.equal(cars.at(24.5, 10, 1, true), c);
  assert.deepEqual(cars.near(25, 10, 3).map((q) => q.x), [27]);
  assert.equal(cars.near(25, 10, 90).length, 2);
});

test('what touches it is inside its own box, whichever way it is turned', () => {
  const { cars } = filled([parked(10, 10, { yaw: 0.7 })]), car = cars.list[0], H = hullOf(car.sort), c = Math.cos(0.7), s = Math.sin(0.7);
  const at = (x, y, z) => cars.touched(car.x + c * x + s * z, 34 + y, car.z - s * x + c * z);
  assert.equal(at(H.W / 2 + 0.1, 0.7, 0), car);
  assert.equal(at(0, 0.7, H.L / 2 + 0.1), car);
  assert.equal(at(H.W / 2 + 0.5, 0.7, 0), null);
  assert.equal(at(0, H.H + 0.5, 0), null);
  assert.equal(at(0, 0.7, H.L / 2 + 0.6), null);
});

test('it takes two magazines, goes once, and its walls come down with it', () => {
  const { cars, said } = filled([parked(10, 10)]), car = cars.list[0];
  let shots = 0;
  while (!cars.hurt(car, 12)) shots++;
  assert.equal(shots, Math.ceil(CAR_HEALTH / 12) - 1);
  assert.deepEqual(said.map((q) => q[0]), ['down', 'gone']);
  assert.equal(cars.alive, 0);
  assert.equal(cars.hurt(car, 500), false);
  assert.equal(cars.destroy(car), false);
  assert.equal(said.length, 2, 'and not a second time');
  // Something drives over what is left of it, once.
  assert.equal(car.flat, false);
  assert.equal(cars.flatten(car), true);
  assert.equal(cars.flatten(car), false);
  assert.equal(car.flat, true);
  assert.equal(said.length, 3);
});

test('a shot dents the side it lands on and breaks what is there, and it rocks away from it', () => {
  const { cars } = filled([parked(10, 10, { yaw: Math.PI / 2 }), parked(30, 10)]), car = cars.list[0], H = hullOf(car.sort);
  // It goes to negative x, so its left is to positive z.
  let broke = 0;
  for (let i = 0; i < 12; i++) broke |= cars.strike(car, 10, 34 + H.glass + 0.2, 10 + H.W / 2, 30);
  assert.ok(broke & BROKE.left && !(broke & BROKE.right), `${broke}`);
  assert.ok(car.dent[ZONE.left] > 0.05);
  assert.equal(car.dent[ZONE.right], 0);
  assert.ok(car.knock[2] < 0, 'from the left its left side comes up');
  const other = cars.list[1];
  assert.deepEqual(other.dent, [0, 0, 0, 0]);
  // A blast in front of it takes the nose.
  cars.buffet(other, 60, 30, 10 - 4);
  assert.ok(other.dent[ZONE.front] > other.dent[ZONE.left] && other.dent[ZONE.rear] === 0);
  assert.ok(other.knock[1] > 0, 'and its nose comes up');
});

test('once the tank has gone nothing on it is whole, and that happens once', () => {
  const { cars } = filled([parked(10, 10)]), car = cars.list[0];
  cars.destroy(car);
  assert.equal(car.blown, false, 'it burns first');
  cars.blow(car);
  assert.ok(car.blown);
  assert.equal(car.broke, Object.values(BROKE).reduce((a, b) => a | b, 0));
  assert.ok(car.dent.every((d) => d >= 0.15 && d <= 1));
  const was = [...car.dent], knock = [...car.knock];
  cars.blow(car);
  assert.deepEqual([car.dent, car.knock], [was, knock]);
});

test('a district that comes back comes back as you left it, and a new game has them all', () => {
  const list = [parked(10, 10), parked(20, 10), parked(30, 10)], { cars, said } = filled(list), other = district([parked(500, 10)], 'wedding');
  cars.add(other);
  cars.destroy(cars.list[1]);
  cars.destroy(cars.list[2]); cars.flatten(cars.list[2]);
  cars.drop('mitte');
  assert.deepEqual(cars.list.map((c) => c.x), [500]);
  assert.equal(cars.at(10, 10), null);
  said.length = 0;
  cars.add(district(list));
  const back = cars.list.filter((c) => c.district === 'mitte');
  assert.deepEqual(back.map((c) => [c.dead, c.blown, c.flat]), [[false, false, false], [true, true, false], [true, true, true]]);
  assert.deepEqual(said.map(([what, c]) => [what, c.x]), [['down', 20], ['down', 30]], 'its walls are fresh and come down again, without a bang');
  assert.equal(cars.alive, 2);
  // Gone and back once more without anybody having touched it.
  cars.drop({ id: 'mitte' }); cars.add(district(list));
  assert.equal(cars.alive, 2);
  cars.reset();
  assert.equal(cars.alive, 4);
  assert.deepEqual(said[said.length - 1], ['reset']);
  for (const c of cars.list) assert.deepEqual([c.health, c.dead, c.blown, c.flat, c.broke, c.knock], [CAR_HEALTH, false, false, false, 0, null]);
  cars.drop('mitte'); cars.add(district(list));
  assert.equal(cars.alive, 4, 'and nothing of the last game is left');
});

test('the hole is where the shot meets the bodywork and not the box round it', () => {
  for (const sort of Object.keys(COACHES)) {
    const H = hullOf(sort), car = { x: 5, y: 34, z: 9, yaw: Math.PI / 2 };
    // From the south, positive z, which is its left; at the height of a door.
    const door = holeIn(car, sort, [5.4, 34.7, 14], [5.4, 34.7, 9 + H.W / 2]);
    assert.deepEqual([door.side, +door.y.toFixed(2)], [2, 0.70], sort);
    // It goes to negative x: what is at a larger x is further back.
    assert.ok(Math.abs(door.a - 0.4) < 0.02, `${door.a}`);
    const nose = holeIn(car, sort, [-3, 34.5, 9.3], [5 - H.L / 2, 34.5, 9.3]);
    assert.equal(nose.side, 0);
    assert.ok(Math.abs(nose.a + 0.3) < 0.02, `${sort}: ${nose.a}`);
    // Over the bonnet it goes on.
    assert.equal(holeIn(car, sort, [5 - H.L / 2 + 0.3, 34 + H.H - 0.1, 14], [5 - H.L / 2 + 0.3, 34 + H.H - 0.1, 9 + H.W / 2]), null);
  }
});

test('and where one sees it: on a pavement it stands higher than the game has it, and with two wheels on it, it leans', () => {
  // The three turns of the shader (body in src/shaders/cars.js), out of the car's own frame into the world.
  const turned = ([x, y, z], car, [up, nose, over]) => {
    [y, z] = [Math.cos(nose) * y - Math.sin(nose) * z, Math.sin(nose) * y + Math.cos(nose) * z];
    [x, y] = [Math.cos(over) * x - Math.sin(over) * y, Math.sin(over) * x + Math.cos(over) * y];
    return [car.x + Math.cos(car.yaw) * x + Math.sin(car.yaw) * z, car.y + up + y, car.z - Math.sin(car.yaw) * x + Math.cos(car.yaw) * z];
  };
  let n = 0;
  for (const sort of Object.keys(COACHES)) {
    for (const [up, nose, over, yaw] of [[0.12, 0, 0, 0.3], [0.06, 0, 0.07, 2.1], [-0.03, 0.06, -0.05, -1.2], [0.1, -0.08, 0.04, 4]]) {
      const car = { x: 5, y: 34, z: 9, yaw }, stands = [up, nose, over], W = hullOf(sort).W / 2;
      for (const side of [1, -1]) {
        // A shot square at the door in its own frame, and the same one as the world has it.
        const from = [side * (W + 3), 0.9, 0.35], to = [side * W, 0.7, 0.3], own = holeIn({ x: 0, y: 0, z: 0, yaw: 0 }, sort, from, to);
        const got = holeIn(car, sort, turned(from, car, stands), turned(to, car, stands), stands);
        assert.equal(got.side, own.side);
        assert.ok(Math.abs(got.a - own.a) < 0.006 && Math.abs(got.y - own.y) < 0.006, `${sort}: ${got.a} ${got.y} for ${own.a} ${own.y}`);
        n++;
      }
    }
  }
  assert.equal(n, Object.keys(COACHES).length * 8);
});
