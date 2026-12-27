// The middle district, read off the disk and handed to the world the same way a
// fetch would hand it over. Not a test: raycast.test.mjs and street.test.mjs
// stand on it. It is generated output rather than something in the tree, so
// whoever uses it is skipped when it has not been built.
import fs from 'node:fs';
import path from 'node:path';

import { World } from '../../src/engine/world.js';
import { unwrap } from '../../src/engine/unwrap.js';
import { FOOTPRINTS } from '../footprints.mjs';
import { Mason, facing } from '../masonry.mjs';
import { Mesh } from '../mesh.mjs';

const PUB = path.resolve(import.meta.dirname, '..', '..', 'public');
const [INDEX, BIN, JSN] = ['world.json', 'world-core.bin', 'world-core.json'].map((f) => path.join(PUB, f));
const built = [INDEX, BIN, JSN].every((f) => fs.existsSync(f));

export const opts = built ? {} : { skip: 'run npm run world first' };

let flat = null;
if (built) {
  const file = fs.readFileSync(BIN);
  flat = await unwrap(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), JSON.parse(fs.readFileSync(JSN, 'utf8')));
}

/** A city of its own for every test, because some of them dig in it. */
export function loadWorld() {
  const world = new World(JSON.parse(fs.readFileSync(INDEX, 'utf8')));
  world.adopt(world.entryFor('core'), JSON.parse(fs.readFileSync(JSN, 'utf8')), flat.slice(0));
  return world;
}

/**
 * The Brandenburg Gate, which these tests shoot at, walk through and stand under.
 * It lies a little askew to the compass, as on the map, so a place by it is said
 * in its own terms: `along` it from its middle, to the right as one comes from
 * Pariser Platz, and `out` towards the square. Metres; `AXES` is where its cross
 * walls are and `PASSAGES` where the middles of the five passages.
 */
const { at, ring } = FOOTPRINTS.brandenburg_gate, frame = facing(ring, 1, 0, false);
const stands = new Mason(new Mesh(), { x: at[0] + frame.x, y: 0, z: at[1] + frame.z, fx: frame.fx, fz: frame.fz });
export const WEST = [-frame.fx, -frame.fz];
export const atGate = (along, out) => stands.plan([[along, out]])[0];
export const AXES = [-14.752, -9.22, -3.688, 3.688, 9.22, 14.752];
export const PASSAGES = AXES.slice(1).map((a, i) => (a + AXES[i]) / 2);
