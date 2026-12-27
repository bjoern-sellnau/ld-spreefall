// Bespoke shapes for the buildings people came to see. Each one takes the OSM
// footprint and builds something with the right silhouette, because a flat
// extrusion of the Brandenburg Gate footprint is a shoebox and everyone can tell.

import { MAT, FACADE_FLAG } from '../src/shared/constants.js';
import { extrudeBuilding, dome, orientedBox, ringCentroid } from './geometry.mjs';
import { brandenburgGate, gatehouse } from './gate.mjs';
import { reichstag } from './reichstag.mjs';
import { berlinerDom } from './cathedral.mjs';
import { temple } from './temples.mjs';
import { gendarmentower, hedwig, bode, humboldtForum } from './domes.mjs';
import { fernsehturm, victoryColumn } from './towers.mjs';
import { rotesRathaus, church } from './brick.mjs';

const LM = FACADE_FLAG.LANDMARK | FACADE_FLAG.NO_WINDOWS;

export const LANDMARK_BUILDERS = {
  gate: brandenburgGate,
  gatehouse,
  reichstag,
  cathedral: berlinerDom,
  tv_tower: fernsehturm,
  palace: humboldtForum,
  temple,
  tower_dome: gendarmentower,
  rotunda: hedwig,
  dome_block: bode,
  church,
  town_hall: rotesRathaus,
  tower: plainTower,
  glass_tower: glassTower,
  glass_block: glassBlock,
  slab_tower: slabTower,
  victory_column: victoryColumn,
  courtyard: null,   // handled by the normal extruder, it already has a hole
  block: null,
};

function frame(ring) {
  const b = orientedBox(ring);
  const [cx, cz] = ringCentroid(ring);
  return { ...b, cx, cz };
}

function plainTower(mesh, ring, base, def) {
  const seed = 59;
  extrudeBuilding(mesh, { outer: ring, holes: [] }, {
    base, height: def.h, roofShape: 'flat',
    wallMat: def.material === 'brick' ? MAT.BRICK : MAT.FACADE,
    roofMat: MAT.ROOF, seed, levels: Math.round(def.h / 3.6), landmark: false, parapet: true,
  });
}

function glassTower(mesh, ring, base, def) {
  const seed = 61;
  extrudeBuilding(mesh, { outer: ring, holes: [] }, {
    base, height: def.h, roofShape: 'flat', wallMat: MAT.GLASS, roofMat: MAT.METAL,
    seed, levels: Math.round(def.h / 3.6), landmark: true, parapet: false,
  });
}

function glassBlock(mesh, ring, base, def) {
  const f = frame(ring);
  const seed = 67;
  extrudeBuilding(mesh, { outer: ring, holes: [] }, {
    base, height: def.h * 0.72, roofShape: 'flat', wallMat: MAT.GLASS, roofMat: MAT.METAL,
    seed, levels: Math.round(def.h / 4.2), landmark: true, parapet: false,
  });
  // A tent roof, which is what both the Sony Center and the Hauptbahnhof read as.
  dome(mesh, f.cx, base + def.h * 0.72, f.cz, Math.min(f.lu, f.lv) * 0.56, def.h * 0.34, 20, 5, MAT.GLASS, { seed, flags: LM });
}

function slabTower(mesh, ring, base, def) {
  const seed = 71;
  extrudeBuilding(mesh, { outer: ring, holes: [] }, {
    base, height: def.h, roofShape: 'flat', wallMat: MAT.FACADE, roofMat: MAT.ROOF,
    seed, levels: Math.round(def.h / 3.1), landmark: false, parapet: true,
  });
}
