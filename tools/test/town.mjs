// A town for the tests: a few houses on flat ground, put through the same
// extruder and the same packer the city goes through, in a real World.
//
// Not a test itself, which is why it is not called one.

import { Mesh } from '../mesh.mjs';
import { extrudeBuilding, groundPolygon, ribbon } from '../geometry.mjs';
import { tileAndPack } from '../build-world.mjs';
import { World } from '../../src/engine/world.js';
import { MAT } from '../../src/shared/constants.js';

export const GROUND = 34;

/** The four corners of a box on the plan, the way the extruder wants them. */
export const plan = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

/**
 * @param {(t: {house: Function, mesh: Mesh, collision: Array, cars: Array, roads: Array}) => void} build
 *   cars and roads are the lines the manifest has about them
 * @param {number} tiles how many tiles of a hundred metres each way
 */
export function town(build, tiles = 1) {
  const size = tiles * 100;
  const mesh = new Mesh();
  const collision = [], cars = [], roads = [];
  groundPolygon(mesh, plan(0, 0, size, size), [], MAT.ASPHALT, () => GROUND, { lift: 0, seed: 1 });
  const house = (x0, z0, x1, z1, o = {}) => {
    const height = o.height || 17.5, levels = o.levels || 5;
    const outer = plan(x0, z0, x1, z1);
    extrudeBuilding(mesh, { outer, holes: [] }, {
      base: GROUND, height, levels, seed: o.seed === undefined ? 5 : o.seed,
      wallMat: o.mat === undefined ? MAT.BRICK : o.mat, landmark: !!o.landmark,
      relief: true, ...o.extra,
    });
    for (let i = 0; i < 4; i++) {
      const a = outer[i], b = outer[(i + 1) % 4];
      collision.push({ x1: a[0], z1: a[1], x2: b[0], z2: b[1], base: GROUND - 1, top: GROUND + height });
    }
  };
  build({ house, mesh, collision, ribbon, cars, roads });
  const world = { minX: 0, minZ: 0, maxX: size, maxZ: size, width: size, depth: size };
  const grid = { data: new Uint8Array(16), step: size / 4, nx: 4, nz: 4 };
  const packed = tileAndPack(mesh, collision, [], world, { height: () => GROUND }, grid);
  const index = {
    tileSize: 100, tileCountX: tiles, tileCountZ: tiles, world, origin: { lat: 52.5, lon: 13.4 },
    districts: [{ id: 'town', name: 'Town', bounds: world }],
  };
  const w = new World(index);
  packed.tiles.forEach((rec, t) => { rec.t = t; });
  const b = packed.buffer;
  w.adopt(index.districts[0], {
    world, tier: 0, collisionGrid: 33, tiles: packed.tiles, totals: {}, cars, roadLines: roads,
    surfaceGrid: { ...grid, data: undefined, offset: packed.surfaceOffset, length: grid.data.length },
  }, b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  return w;
}
