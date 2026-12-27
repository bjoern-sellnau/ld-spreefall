// Builds an OSM XML document for the playable box without touching the network.
//
// The surveyed geometry in berlin-facts.mjs (street centrelines, landmark
// footprints, the Spree and the Spreekanal, the parks) is written out verbatim.
// The gaps between those streets are then filled with generated Berlin style
// perimeter blocks, so the city has the density it needs to be worth walking
// through. Everything downstream of the parser cannot tell the two apart, which
// is the point: the moment a real Overpass response lands in data/raw it is
// used instead and nothing else in the build changes.

import { BBOX, project } from './geo.mjs';
import { pointInRing } from './geometry.mjs';
import {
  STREETS, PATHS, WATERWAYS, PARKS, BUILDINGS, MEMORIAL,
  STATIONS, RAILWAYS, LANDMARK_CARDS,
} from './berlin-facts.mjs';

const M_LAT = 110574.0;
const M_LON = 111320.0 * Math.cos(52.5163 * Math.PI / 180);
const mToLat = (m) => m / M_LAT;
const mToLon = (m) => m / M_LON;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class OsmDoc {
  constructor() {
    this.nodes = [];
    this.ways = [];
    this.relations = [];
    this.nid = 1000000;
    this.wid = 2000000;
    this.rid = 3000000;
  }
  node(lat, lon, tags = null) {
    const id = ++this.nid;
    this.nodes.push({ id, lat, lon, tags });
    return id;
  }
  way(refs, tags) {
    const id = ++this.wid;
    this.ways.push({ id, refs, tags });
    return id;
  }
  relation(members, tags) {
    const id = ++this.rid;
    this.relations.push({ id, members, tags });
    return id;
  }
  // A closed ring of [lon, lat] pairs becomes a way whose first and last refs match.
  ring(pts, tags) {
    const refs = pts.map(([lon, lat]) => this.node(lat, lon));
    refs.push(refs[0]);
    return this.way(refs, tags);
  }
  line(pts, tags) {
    return this.way(pts.map(([lon, lat]) => this.node(lat, lon)), tags);
  }
  toXml(bbox = BBOX) {
    const esc = (s) => String(s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
    const out = [];
    out.push('<?xml version="1.0" encoding="UTF-8"?>');
    out.push('<osm version="0.6" generator="spreefall synth-osm">');
    out.push(`  <bounds minlat="${bbox.south}" minlon="${bbox.west}" maxlat="${bbox.north}" maxlon="${bbox.east}"/>`);
    for (const n of this.nodes) {
      const lat = n.lat.toFixed(7), lon = n.lon.toFixed(7);
      if (!n.tags || Object.keys(n.tags).length === 0) {
        out.push(`  <node id="${n.id}" lat="${lat}" lon="${lon}"/>`);
      } else {
        out.push(`  <node id="${n.id}" lat="${lat}" lon="${lon}">`);
        for (const k in n.tags) out.push(`    <tag k="${esc(k)}" v="${esc(n.tags[k])}"/>`);
        out.push('  </node>');
      }
    }
    for (const w of this.ways) {
      out.push(`  <way id="${w.id}">`);
      for (const r of w.refs) out.push(`    <nd ref="${r}"/>`);
      for (const k in w.tags) out.push(`    <tag k="${esc(k)}" v="${esc(w.tags[k])}"/>`);
      out.push('  </way>');
    }
    for (const r of this.relations) {
      out.push(`  <relation id="${r.id}">`);
      for (const m of r.members) out.push(`    <member type="${m.type}" ref="${m.ref}" role="${m.role}"/>`);
      for (const k in r.tags) out.push(`    <tag k="${esc(k)}" v="${esc(r.tags[k])}"/>`);
      out.push('  </relation>');
    }
    out.push('</osm>');
    return out.join('\n');
  }
}

// ---------------------------------------------------------------------------
// Occupancy raster, used to keep generated blocks out of roads, water and parks.

const CELL = 2.0;   // metres

class Mask {
  /** @param {{minX,minZ,maxX,maxZ}} bounds the metres this mask covers */
  constructor(bounds) {
    const b = bounds || (() => {
      const [x0, z0] = project(BBOX.west, BBOX.north);
      const [x1, z1] = project(BBOX.east, BBOX.south);
      return { minX: x0, minZ: z0, maxX: x1, maxZ: z1 };
    })();
    this.x0 = b.minX; this.z0 = b.minZ;
    this.nx = Math.ceil((b.maxX - b.minX) / CELL) + 2;
    this.nz = Math.ceil((b.maxZ - b.minZ) / CELL) + 2;
    this.data = new Uint8Array(this.nx * this.nz);
  }
  idx(ix, iz) { return iz * this.nx + ix; }
  get(x, z) {
    const ix = Math.floor((x - this.x0) / CELL);
    const iz = Math.floor((z - this.z0) / CELL);
    if (ix < 0 || iz < 0 || ix >= this.nx || iz >= this.nz) return 255;
    return this.data[this.idx(ix, iz)];
  }
  fillPolygon(pts, value, growM = 0) {
    // Scanline fill in raster space, then a cheap dilation for the margin.
    let minZ = Infinity, maxZ = -Infinity;
    for (const p of pts) { if (p[1] < minZ) minZ = p[1]; if (p[1] > maxZ) maxZ = p[1]; }
    const g = growM;
    let iz0 = Math.max(0, Math.floor((minZ - g - this.z0) / CELL));
    let iz1 = Math.min(this.nz - 1, Math.ceil((maxZ + g - this.z0) / CELL));
    const xs = [];
    for (let iz = iz0; iz <= iz1; iz++) {
      const z = this.z0 + (iz + 0.5) * CELL;
      xs.length = 0;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const a = pts[j], b = pts[i];
        if ((a[1] > z) === (b[1] > z)) continue;
        xs.push(a[0] + (z - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const ix0 = Math.max(0, Math.floor((xs[k] - g - this.x0) / CELL));
        const ix1 = Math.min(this.nx - 1, Math.ceil((xs[k + 1] + g - this.x0) / CELL));
        for (let ix = ix0; ix <= ix1; ix++) this.data[this.idx(ix, iz)] = value;
      }
    }
    if (g > 0) {
      // Also stamp the outline so thin polygons keep their margin.
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        this.stampSegment(pts[j], pts[i], g, value);
      }
    }
  }
  // Exact capsule rasterisation: a cell is set when its centre is within half
  // metres of the segment. A disc per sample over dilated by a whole cell, which
  // is the difference between a dense city and an empty one.
  stampSegment(a, b, half, value) {
    const minX = Math.min(a[0], b[0]) - half, maxX = Math.max(a[0], b[0]) + half;
    const minZ = Math.min(a[1], b[1]) - half, maxZ = Math.max(a[1], b[1]) + half;
    const ix0 = Math.max(0, Math.floor((minX - this.x0) / CELL));
    const ix1 = Math.min(this.nx - 1, Math.ceil((maxX - this.x0) / CELL));
    const iz0 = Math.max(0, Math.floor((minZ - this.z0) / CELL));
    const iz1 = Math.min(this.nz - 1, Math.ceil((maxZ - this.z0) / CELL));
    const ex = b[0] - a[0], ez = b[1] - a[1];
    const ee = ex * ex + ez * ez;
    const h2 = half * half;
    for (let iz = iz0; iz <= iz1; iz++) {
      const z = this.z0 + (iz + 0.5) * CELL;
      for (let ix = ix0; ix <= ix1; ix++) {
        const x = this.x0 + (ix + 0.5) * CELL;
        let t = ee > 1e-9 ? ((x - a[0]) * ex + (z - a[1]) * ez) / ee : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const dx = x - (a[0] + ex * t), dz = z - (a[1] + ez * t);
        if (dx * dx + dz * dz <= h2) this.data[this.idx(ix, iz)] = value;
      }
    }
  }
  stampPolyline(pts, half, value) {
    for (let i = 1; i < pts.length; i++) this.stampSegment(pts[i - 1], pts[i], half, value);
  }
  rectFree(cx, cz, w, d, cosA, sinA) {
    const hw = w / 2, hd = d / 2;
    const stepsX = Math.max(2, Math.ceil(w / CELL));
    const stepsZ = Math.max(2, Math.ceil(d / CELL));
    for (let i = 0; i <= stepsX; i++) {
      const u = -hw + (w * i) / stepsX;
      for (let k = 0; k <= stepsZ; k++) {
        const v = -hd + (d * k) / stepsZ;
        const x = cx + u * cosA - v * sinA;
        const z = cz + u * sinA + v * cosA;
        if (this.get(x, z) !== 0) return false;
      }
    }
    return true;
  }
  stampRect(cx, cz, w, d, cosA, sinA, value) {
    const hw = w / 2, hd = d / 2;
    const corners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([u, v]) => [
      cx + u * cosA - v * sinA,
      cz + u * sinA + v * cosA,
    ]);
    this.fillPolygon(corners, value, 0.2);
  }
}

// Road half widths by class, metres.
export const ROAD_WIDTH = {
  motorway: 16, trunk: 15, primary: 14, secondary: 10, tertiary: 8.5,
  residential: 7, living_street: 6, service: 4.5, unclassified: 7,
  pedestrian: 8, footway: 2.5, cycleway: 2, path: 2, steps: 2.5, track: 3,
};

const PALETTE = [
  '#d9c9a3', '#e2d6ba', '#cdbfa2', '#c8b894', '#dcd2bd', '#c2b49a',
  '#b9a98c', '#d6c6a8', '#a97f5e', '#96604a', '#c9c2b4', '#d2cbbb',
];

// ---------------------------------------------------------------------------

/** The smallest outline without a dent round these points. */
function hullOf(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list) => {
    const out = [];
    for (const q of list) {
      while (out.length > 1) {
        const [a, b] = out.slice(-2);
        if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) > 0) break;
        out.pop();
      }
      out.push(q);
    }
    out.pop();
    return out;
  };
  return [...half(p), ...half(p.reverse())];
}

const OUTLINES = BUILDINGS.filter((b) => b.ring).map((b) => {
  const [cx, cz] = project(b.lon, b.lat);
  return b.ring.map(([x, z]) => [cx + x, cz + z]);
});

/**
 * A street, a path, a railway or a river that would run through a landmark, led
 * round it. The landmarks stand where the map has them; the lines beside them are
 * written down by hand, to ten metres and more, and the Ebertstrasse went in at
 * one end of the Reichstag and out at the other.
 *
 * @param {number[][]} line in the world's metres
 * @param {number} clear how far from the wall its middle has to stay
 */
export function roundLandmarks(line, clear) {
  let pts = line;
  for (const ring of OUTLINES) {
    const fat = hullOf(ring.flatMap(([x, z]) => Array.from({ length: 8 }, (_, i) => [x + Math.cos(i * Math.PI / 4) * clear, z + Math.sin(i * Math.PI / 4) * clear])));
    const n = fat.length, cuts = [];
    // Where along the line, and where along the outline, the two cross.
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]];
      for (let k = 0; k < n; k++) {
        const c = fat[k], d = fat[(k + 1) % n];
        const rx = b[0] - a[0], rz = b[1] - a[1], sx = d[0] - c[0], sz = d[1] - c[1], det = rx * sz - rz * sx;
        if (Math.abs(det) < 1e-9) continue;
        const t = ((c[0] - a[0]) * sz - (c[1] - a[1]) * sx) / det, u = ((c[0] - a[0]) * rz - (c[1] - a[1]) * rx) / det;
        if (t >= 0 && t < 1 && u >= 0 && u < 1) cuts.push({ i, t, k, p: [a[0] + rx * t, a[1] + rz * t] });
      }
    }
    if (!cuts.length) continue;
    cuts.sort((p, q) => p.i - q.i || p.t - q.t);
    const first = cuts[0], last = cuts[cuts.length - 1];
    const before = pointInRing(pts[0][0], pts[0][1], fat) ? null : pts.slice(0, first.i);
    const after = pointInRing(pts[pts.length - 1][0], pts[pts.length - 1][1], fat) ? null : pts.slice(last.i);
    if (!before || !after) {
      // It ends in there: it ends at the edge instead.
      pts = before ? [...before, first.p] : after ? [last.p, ...after] : pts;
      continue;
    }
    // Round by the shorter way.
    const way = (step) => {
      const out = [];
      for (let k = step > 0 ? (first.k + 1) % n : first.k, stop = step > 0 ? (last.k + 1) % n : last.k; k !== stop; k = (k + step + n) % n) out.push(fat[k]);
      return out;
    };
    const long = (w) => [first.p, ...w, last.p].reduce((sum, p, i, all) => (i ? sum + Math.hypot(p[0] - all[i - 1][0], p[1] - all[i - 1][1]) : 0), 0);
    const [p, q] = first.k === last.k ? [[], []] : [way(1), way(-1)];
    pts = [...before, first.p, ...(long(p) < long(q) ? p : q), last.p, ...after];
  }
  return pts;
}

/**
 * The offline fallback.
 *
 * @param {object|null} district which district to synthesise. The middle one
 *   is written out of the surveyed facts in berlin-facts.mjs; the others have
 *   no surveyed facts to write, so they get a generated Berlin style grid of
 *   streets with perimeter blocks along it, seeded by the district's own
 *   position so the same district always comes out the same. A build from a
 *   real Overpass extract uses none of this.
 */
export function buildSyntheticOsm(district = null) {
  if (district && !district.core) return syntheticDistrict(district);
  const doc = new OsmDoc();
  const mask = new Mask();
  const rnd = mulberry32(20260908);

  const toWorld = (pts) => pts.map(([lon, lat]) => project(lon, lat));

  // Water first, it beats everything else.
  const waterRings = [];
  for (const w of WATERWAYS) {
    const world = roundLandmarks(toWorld(w.pts), w.half + 5);
    const ring = offsetRibbon(world, w.half);
    waterRings.push(ring);
    const lonlat = ring.map((p) => worldToLonLat(p));
    doc.ring(lonlat, {
      natural: 'water', water: 'river', name: w.name, 'waterway': 'riverbank',
    });
    doc.line(world.map(worldToLonLat), { waterway: 'river', name: w.name });
    mask.fillPolygon(ring, 3, 6);
  }

  // Parks.
  for (const p of PARKS) {
    const world = toWorld(p.ring);
    doc.ring(p.ring, p.kind === 'park'
      ? { leisure: 'park', name: p.name }
      : { landuse: 'grass', name: p.name });
    mask.fillPolygon(world, 2, 3);
  }

  // Streets and paths.
  const streetWorld = [];
  for (const s of STREETS) {
    if (s.cls === 'pedestrian_area') {
      doc.ring(s.pts, { highway: 'pedestrian', area: 'yes', name: s.name, surface: s.surface });
      mask.fillPolygon(toWorld(s.pts), 1, 2);
      continue;
    }
    const tags = { highway: s.cls, name: s.name, surface: s.surface };
    if (s.lanes) tags.lanes = String(s.lanes);
    tags.width = String(ROAD_WIDTH[s.cls] || 7);
    const world = roundLandmarks(toWorld(s.pts), (ROAD_WIDTH[s.cls] || 7) / 2 + 4);
    doc.line(world.map(worldToLonLat), tags);
    streetWorld.push({ def: s, world });
    mask.stampPolyline(world, (ROAD_WIDTH[s.cls] || 7) / 2 + 1.2, 1);
  }
  for (const p of PATHS) {
    const world = roundLandmarks(toWorld(p.pts), 3);
    doc.line(world.map(worldToLonLat), { highway: p.cls, surface: p.surface, name: p.name });
    mask.stampPolyline(world, 1.8, 1);
  }

  // Railways.
  for (const r of RAILWAYS) {
    const world = roundLandmarks(toWorld(r.pts), 7);
    doc.line(world.map(worldToLonLat), { railway: r.kind, name: r.name, bridge: r.kind === 'rail' ? 'yes' : 'no' });
    mask.stampPolyline(world, 5, 1);
  }

  // The memorial outline. The stelae themselves are generated by build-world.
  doc.ring(MEMORIAL.ring, {
    historic: 'memorial', 'memorial': 'stelae_field', name: MEMORIAL.name,
    'spreefall:stelae': String(MEMORIAL.count),
    'spreefall:stela_w': String(MEMORIAL.stelaW),
    'spreefall:stela_d': String(MEMORIAL.stelaD),
    'spreefall:stela_gap': String(MEMORIAL.gap),
  });
  mask.fillPolygon(toWorld(MEMORIAL.ring), 4, 4);

  // Named buildings.
  for (const b of BUILDINGS) emitFactBuilding(doc, mask, b);

  // Trees. Four rows of limes down Unter den Linden, plus the Tiergarten and
  // street rows elsewhere.
  //
  // Open ground or lawn only. The mask carries 1 for carriageway, 2 for park
  // and lawn, 3 for water and 4 for a building and the clearance kept around
  // it, and 255 off the edge. Trees used to be refused only by the water, so
  // six limes grew up through the stelae field, which is stamped 4 like a
  // building, and more stood inside the cleared ground around named houses.
  const treeOk = (x, z) => { const m = mask.get(x, z); return m === 0 || m === 2; };
  let treeCount = 0;
  // Four rows of limes down the central promenade. They start about seventy
  // metres east of Pariser Platz, as they do in life, which is also what keeps
  // the view of the Fernsehturm open from the Gate.
  const lindenSpine = toWorld(STREETS.find((s) => s.name === 'Unter den Linden').pts);
  for (const off of [-14, -6.5, 6.5, 14]) {
    const row = offsetLine(lindenSpine, off);
    for (const p of sampleAlong(row, 12.5)) {
      if (p[0] < 268) continue;
      const [lon, lat] = worldToLonLat(p);
      doc.node(lat, lon, { natural: 'tree', species: 'Tilia', 'spreefall:row': 'linden' });
      treeCount++;
    }
  }
  for (const s of streetWorld) {
    if (s.def.cls !== 'secondary' && s.def.cls !== 'primary') continue;
    if (s.def.name === 'Unter den Linden') continue;
    const off = (ROAD_WIDTH[s.def.cls] || 7) / 2 + 3.2;
    for (const side of [-1, 1]) {
      for (const p of sampleAlong(offsetLine(s.world, off * side), 16)) {
        if (!treeOk(p[0], p[1])) continue;
        const [lon, lat] = worldToLonLat(p);
        doc.node(lat, lon, { natural: 'tree' });
        treeCount++;
      }
    }
  }
  for (const park of PARKS) {
    const world = toWorld(park.ring);
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of world) {
      minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
      minZ = Math.min(minZ, p[1]); maxZ = Math.max(maxZ, p[1]);
    }
    const area = (maxX - minX) * (maxZ - minZ);
    // How thickly a green is wooded. One throw per 380 square metres of the
    // bounding box left the Tiergarten at 21 trees a hectare, which is a lawn
    // with a few trees on it rather than a wood you walk into. The throws are
    // candidates, not trees: one outside the ring, on a road or on a building
    // is dropped, so what lands is lower than the rate.
    //
    // Measured in the Tiergarten, at the eastern edge and 300 m in, on high
    // quality under software rendering, which is the slowest thing this runs
    // on and so the honest one:
    //
    //   per 380   21 trees a hectare   1317 trees   112 ms   144 ms
    //   per 170   59 trees a hectare   3615 trees   152 ms   164 ms
    //   per 130   77 trees a hectare   4705 trees   179 ms   182 ms
    //
    // The middle one is a wood and costs a third of a frame over the lawn;
    // the thickest is a sixth more again for a difference you cannot see from
    // inside it. A lawn is left open, because the Platz der Republik in front
    // of the Reichstag is grass and is meant to be.
    const per = park.kind === 'park' ? 170 : 1100;
    const n = Math.floor(area / per);
    for (let i = 0; i < n; i++) {
      const x = minX + rnd() * (maxX - minX);
      const z = minZ + rnd() * (maxZ - minZ);
      if (!pointInRing(x, z, world)) continue;
      if (!treeOk(x, z)) continue;
      const [lon, lat] = worldToLonLat([x, z]);
      doc.node(lat, lon, { natural: 'tree' });
      treeCount++;
    }
  }

  // Stations.
  for (const st of STATIONS) {
    doc.node(st.lat, st.lon, {
      railway: st.kind === 'station' ? 'station' : 'subway_entrance',
      name: st.name,
      ...(st.kind === 'subway' ? { station: 'subway' } : {}),
    });
  }

  // Landmark points, so the card system has anchors even without footprints.
  for (const c of LANDMARK_CARDS) {
    doc.node(c.lat, c.lon, {
      tourism: 'attraction', name: c.name,
      'spreefall:card': c.key,
      'spreefall:radius': String(c.radius),
      'spreefall:text': c.text,
    });
  }

  // Generated perimeter blocks along every street with a frontage.
  const generated = fillBlocks(doc, mask, streetWorld, rnd);

  return doc.toXml();
}

function fillBlocks(doc, mask, streets, rnd) {
  let made = 0;
  let attempts = 0;
  const order = streets.slice().sort((a, b) => lineLength(b.world) - lineLength(a.world));
  for (const s of order) {
    const cls = s.def.cls;
    if (cls === 'footway' || cls === 'cycleway') continue;
    const halfRoad = (ROAD_WIDTH[cls] || 7) / 2;
    const setback = halfRoad + 2.6;
    for (const side of [-1, 1]) {
      const front = offsetLine(s.world, setback * side);
      let t = 4 + rnd() * 8;
      const total = lineLength(front);
      while (t < total - 8) {
        const width = 13 + rnd() * 18;          // frontage along the street
        const depth = 15 + rnd() * 13;          // into the block
        const at = pointAt(front, t + width / 2);
        if (!at) break;
        const [px, pz, dx, dz] = at;
        // The building sits behind the frontage line, away from the road.
        const nx = -dz * side, nz = dx * side;
        const cx = px + nx * (depth / 2);
        const cz = pz + nz * (depth / 2);
        const cosA = dx, sinA = dz;
        attempts++;
        if (mask.rectFree(cx, cz, width - 1.6, depth - 1.6, cosA, sinA)) {
          emitBlock(doc, cx, cz, width, depth, cosA, sinA, rnd, cls);
          mask.stampRect(cx, cz, width, depth, cosA, sinA, 4);
          made++;
          t += width + 0.3 + rnd() * 1.0;
        } else {
          t += 6;
        }
      }
    }
  }
  if (process.env.SPREEFALL_DEBUG) console.error(`blocks: ${made} placed of ${attempts} attempts`);
  return made;
}

function emitBlock(doc, cx, cz, w, d, cosA, sinA, rnd, roadClass) {
  const hw = w / 2, hd = d / 2;
  const corners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([u, v]) => [
    cx + u * cosA - v * sinA,
    cz + u * sinA + v * cosA,
  ]).map(worldToLonLat);

  // Berlin capped its eaves at 22 m for a century, which is why the skyline is
  // so flat. Five to seven levels covers most of it.
  const r = rnd();
  let levels;
  if (r < 0.06) levels = 3 + Math.floor(rnd() * 2);
  else if (r < 0.82) levels = 5 + Math.floor(rnd() * 2);
  else if (r < 0.96) levels = 7;
  else levels = 8 + Math.floor(rnd() * 2);
  const kindRoll = rnd();
  const building = kindRoll < 0.55 ? 'apartments'
    : kindRoll < 0.8 ? 'residential'
    : kindRoll < 0.94 ? 'office' : 'retail';
  // The spread of roofs over a Berlin block: a lot of flat ones, a lot of
  // mansards on the Gruenderzeit frontages, gables and hips on the rest, and
  // the odd single slope or pyramid on a corner. The offline city stands in
  // for the real extract, so it is worth it carrying the same mix of tags
  // the real one does rather than two shapes and nothing else.
  const roofRoll = rnd();
  const roof = roofRoll < 0.38 ? 'flat'
    : roofRoll < 0.60 ? 'gabled'
    : roofRoll < 0.79 ? 'mansard'
    : roofRoll < 0.92 ? 'hipped'
    : roofRoll < 0.97 ? 'skillion' : 'pyramidal';
  const tags = {
    building,
    'building:levels': String(levels),
    'building:colour': PALETTE[Math.floor(rnd() * PALETTE.length)],
    'building:material': rnd() < 0.14 ? 'brick' : 'plaster',
    'roof:shape': roof,
  };
  if (roof !== 'flat') tags['roof:height'] = (3.5 + rnd() * 3.5).toFixed(1);
  if (roof === 'gabled' && rnd() < 0.25) tags['roof:orientation'] = 'across';
  if (roof === 'skillion') tags['roof:direction'] = String(Math.floor(rnd() * 360));
  const matRoll = rnd();
  if (matRoll < 0.10) tags['roof:material'] = 'copper';
  else if (matRoll < 0.32) tags['roof:material'] = 'slate';
  else if (matRoll < 0.58) tags['roof:material'] = 'roof_tiles';
  if (roadClass === 'primary' || roadClass === 'secondary') tags.shop = 'yes';
  doc.ring(corners, tags);
}

// ---------------------------------------------------------------------------
// Small geometry helpers in world metres.

function worldToLonLat([x, z]) {
  return [13.3777 + x / M_LON, 52.5163 - z / M_LAT];
}

function lineLength(pts) {
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return s;
}

function pointAt(pts, dist) {
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i][0] - pts[i - 1][0], dz = pts[i][1] - pts[i - 1][1];
    const len = Math.hypot(dx, dz);
    if (len < 1e-6) continue;
    if (acc + len >= dist) {
      const t = (dist - acc) / len;
      return [pts[i - 1][0] + dx * t, pts[i - 1][1] + dz * t, dx / len, dz / len];
    }
    acc += len;
  }
  return null;
}

/**
 * One of the surveyed buildings, as an OSM way with the tags the builder
 * reads, and the ground kept clear around it stamped into the mask.
 *
 * Both generators use this: the middle district places all of them, and a
 * district outside it places the ones that fall in its own box.
 */
function emitFactBuilding(doc, mask, b) {
  const [cx, cz] = project(b.lon, b.lat);
  const rot = (b.rot || 0) * Math.PI / 180;
  const cosA = Math.cos(rot), sinA = Math.sin(rot);
  const hw = b.w / 2, hd = b.d / 2;
  const clear = b.clear !== undefined ? b.clear : 6;
  const tags = {
    building: 'yes', name: b.name, height: String(b.h),
    'building:levels': String(Math.max(1, Math.round(b.h / 4.2))),
    'building:material': b.material,
    'building:colour': b.colour,
    'spreefall:landmark': b.key,
    'spreefall:kind': b.kind,
  };
  if (b.ring) {
    // The outline the map has of it (footprints.mjs), with its courts.
    const put = (r) => r.map(([x, z]) => [cx + x, cz + z]);
    const line = (r) => put(r).map(worldToLonLat);
    if (b.holes.length) {
      const members = [{ type: 'way', ref: doc.ring(line(b.ring), {}), role: 'outer' },
        ...b.holes.map((h) => ({ type: 'way', ref: doc.ring(line(h), {}), role: 'inner' }))];
      doc.relation(members, { type: 'multipolygon', ...tags });
    } else doc.ring(line(b.ring), tags);
    mask.fillPolygon(put(b.ring), 4, clear);
    return;
  }
  const corners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([u, v]) => [
    cx + u * cosA - v * sinA,
    cz + u * sinA + v * cosA,
  ]);
  const lonlat = corners.map(worldToLonLat);
  if (b.kind === 'courtyard') {
    // Real courtyard blocks: an inner ring makes it a multipolygon.
    const ihw = hw - 16, ihd = hd - 16;
    if (ihw > 6 && ihd > 6) {
      const inner = [[-ihw, -ihd], [ihw, -ihd], [ihw, ihd], [-ihw, ihd]].map(([u, v]) => [
        cx + u * cosA - v * sinA,
        cz + u * sinA + v * cosA,
      ]).map(worldToLonLat);
      const outerWay = doc.ring(lonlat, {});
      const innerWay = doc.ring(inner, {});
      doc.relation(
        [{ type: 'way', ref: outerWay, role: 'outer' }, { type: 'way', ref: innerWay, role: 'inner' }],
        { type: 'multipolygon', ...tags },
      );
      mask.stampRect(cx, cz, b.w + clear * 2, b.d + clear * 2, cosA, sinA, 4);
      return;
    }
  }
  doc.ring(lonlat, tags);
  mask.stampRect(cx, cz, b.w + clear * 2, b.d + clear * 2, cosA, sinA, 4);
}

function sampleAlong(pts, spacing) {
  const out = [];
  const total = lineLength(pts);
  for (let t = spacing * 0.5; t < total; t += spacing) {
    const p = pointAt(pts, t);
    if (p) out.push([p[0], p[1]]);
  }
  return out;
}

// Offset a polyline sideways. Positive is to the left of travel.
function offsetLine(pts, off) {
  if (Math.abs(off) < 1e-6) return pts.slice();
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    let dx = b[0] - a[0], dz = b[1] - a[1];
    const len = Math.hypot(dx, dz) || 1;
    dx /= len; dz /= len;
    out.push([p[0] - dz * off, p[1] + dx * off]);
  }
  return out;
}

// A closed ring around a polyline of the given half width.
function offsetRibbon(pts, half) {
  const left = offsetLine(pts, half);
  const right = offsetLine(pts, -half).reverse();
  return left.concat(right);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const xml = buildSyntheticOsm();
  process.stdout.write(xml);
}

// ---------------------------------------------------------------------------
// A district with no surveyed facts in it.
//
// Used only when Overpass cannot be reached. It lays a Berlin style street
// lattice over the district's box: long avenues every few hundred metres, side
// streets between them, a square or a park where a block would otherwise be,
// and perimeter blocks along every frontage, which is the same filler the
// middle district uses between its real streets. The lattice is bent by a
// couple of degrees per district and the spacings are drawn from the district's
// own seed, so no two of them look alike and each of them looks the same every
// time it is built.

function districtSeed(district) {
  // From the id rather than from a row and column, because only the districts
  // inside the ring have those.
  let h = 7919;
  for (const ch of String(district.id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % 100000;
}

/**
 * Whatever Berlin actually has inside this district's box, laid down before
 * the invented lattice so the lattice can be laid around it.
 *
 * The surveyed facts in berlin-facts.mjs are not Mitte's private property:
 * the Strasse des 17. Juni runs out of the middle district and across the one
 * west of it to the Grosser Stern, and the Siegessaeule stands in the middle
 * of that junction. Until now only the middle district read any of it, so the
 * avenue stopped dead on the district line and the far side was a generic
 * grid with nothing in it to walk towards.
 *
 * Everything is filtered by the box with a margin, because a thing on the
 * boundary belongs to both extracts and the build decides which district
 * keeps it.
 *
 * @param {OsmDoc} doc @param {Mask} mask
 * @param {{minX,minZ,maxX,maxZ}} box with the margin already added
 * @param {() => number} rnd
 * @returns {{streets: number, buildings: number, parks: number}} what it found
 */
function placeFacts(doc, mask, box, rnd) {
  const inBox = (x, z) => x >= box.minX && x <= box.maxX && z >= box.minZ && z <= box.maxZ;
  const touches = (pts) => pts.some(([lon, lat]) => {
    const [x, z] = project(lon, lat);
    return inBox(x, z);
  });
  const found = { streets: 0, buildings: 0, parks: 0 };

  for (const w of WATERWAYS) {
    if (!touches(w.pts)) continue;
    const world = roundLandmarks(w.pts.map(([lon, lat]) => project(lon, lat)), w.half + 5);
    const ring = offsetRibbon(world, w.half);
    doc.ring(ring.map((p) => worldToLonLat(p)), {
      natural: 'water', water: 'river', name: w.name, waterway: 'riverbank',
    });
    mask.fillPolygon(ring, 3, 6);
  }

  const parks = [];
  for (const park of PARKS) {
    if (!touches(park.ring)) continue;
    const world = park.ring.map(([lon, lat]) => project(lon, lat));
    doc.ring(park.ring, park.kind === 'park'
      ? { leisure: 'park', name: park.name }
      : { landuse: 'grass', name: park.name });
    mask.fillPolygon(world, 2, 3);
    parks.push({ park, world });
    found.parks++;
  }

  const streets = [];
  for (const st of STREETS) {
    if (!touches(st.pts)) continue;
    if (st.cls === 'pedestrian_area') {
      doc.ring(st.pts, { highway: 'pedestrian', area: 'yes', name: st.name, surface: st.surface });
      mask.fillPolygon(st.pts.map(([lon, lat]) => project(lon, lat)), 1, 2);
      continue;
    }
    const tags = { highway: st.cls, name: st.name, surface: st.surface };
    if (st.lanes) tags.lanes = String(st.lanes);
    tags.width = String(ROAD_WIDTH[st.cls] || 7);
    const world = roundLandmarks(st.pts.map(([lon, lat]) => project(lon, lat)), (ROAD_WIDTH[st.cls] || 7) / 2 + 4);
    doc.line(world.map(worldToLonLat), tags);
    streets.push({ def: st, world });
    mask.stampPolyline(world, (ROAD_WIDTH[st.cls] || 7) / 2 + 1.2, 1);
    found.streets++;
  }

  for (const b of BUILDINGS) {
    const [cx, cz] = project(b.lon, b.lat);
    if (!inBox(cx, cz)) continue;
    emitFactBuilding(doc, mask, b);
    found.buildings++;
  }

  for (const c of LANDMARK_CARDS) {
    const [cx, cz] = project(c.lon, c.lat);
    if (!inBox(cx, cz)) continue;
    doc.node(c.lat, c.lon, {
      tourism: 'attraction', name: c.name,
      'spreefall:card': c.key,
      'spreefall:radius': String(c.radius),
      'spreefall:text': c.text,
    });
  }

  for (const st of STATIONS) {
    const [cx, cz] = project(st.lon, st.lat);
    if (!inBox(cx, cz)) continue;
    doc.node(st.lat, st.lon, {
      railway: st.kind === 'station' ? 'station' : 'subway_entrance',
      name: st.name,
      ...(st.kind === 'subway' ? { station: 'subway' } : {}),
    });
  }

  // Trees: the same woodland density the middle district uses, over the part
  // of each park that falls in this box.
  for (const { park, world } of parks) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of world) {
      minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
      minZ = Math.min(minZ, p[1]); maxZ = Math.max(maxZ, p[1]);
    }
    const per = park.kind === 'park' ? 170 : 1100;
    const n = Math.floor(((maxX - minX) * (maxZ - minZ)) / per);
    for (let i = 0; i < n; i++) {
      const x = minX + rnd() * (maxX - minX);
      const z = minZ + rnd() * (maxZ - minZ);
      if (!inBox(x, z) || !pointInRing(x, z, world)) continue;
      const m = mask.get(x, z);
      if (m !== 0 && m !== 2) continue;
      const [lon, lat] = worldToLonLat([x, z]);
      doc.node(lat, lon, { natural: 'tree' });
    }
  }
  return found;
}

function syntheticDistrict(district) {
  const b = district.bounds;
  const rnd = mulberry32(districtSeed(district));
  const doc = new OsmDoc();
  // The mask reaches past the edges so blocks on the boundary are whole; the
  // build keeps whatever has its middle inside and drops the rest.
  const pad = 140;
  const mask = new Mask({
    minX: b.minX - pad, minZ: b.minZ - pad, maxX: b.maxX + pad, maxZ: b.maxZ + pad,
  });
  const x0 = b.minX - pad, x1 = b.maxX + pad;
  const z0 = b.minZ - pad, z1 = b.maxZ + pad;
  // A slight rotation, so the grid is not aligned with the tile grid and the
  // blocks do not all face the same way.
  const tilt = (rnd() - 0.5) * 0.14;
  const line = (ax, az, bx, bz) => {
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    const rot = (x, z) => {
      const dx = x - mx, dz = z - mz;
      return [mx + dx * Math.cos(tilt) - dz * Math.sin(tilt),
        mz + dx * Math.sin(tilt) + dz * Math.cos(tilt)];
    };
    return [rot(ax, az), rot(bx, bz)];
  };

  // Berlin first, the invention around it.
  const facts = placeFacts(doc, mask, {
    minX: x0, minZ: z0, maxX: x1, maxZ: z1,
  }, rnd);
  if (facts.streets || facts.buildings || facts.parks) {
    console.log(`  ${district.id} carries ${facts.streets} surveyed streets, `
      + `${facts.buildings} named buildings and ${facts.parks} greens`);
  }

  const streetWorld = [];
  const emit = (pts, cls, name) => {
    const tags = { highway: cls, name, surface: cls === 'residential' ? 'asphalt' : 'asphalt' };
    tags.width = String(ROAD_WIDTH[cls] || 7);
    // An invented street stops at whatever is really there. The line is
    // sampled every ten metres and each free run is emitted on its own, so an
    // avenue runs up to the Tiergarten and starts again on the far side
    // rather than being bulldozed through it. Free is open ground or another
    // road, because a road crossing a road is a junction.
    const runs = [];
    let run = null;
    for (const p of sampleAlong(pts, 10)) {
      const m = mask.get(p[0], p[1]);
      if (m === 0 || m === 1) {
        if (!run) { run = [p]; runs.push(run); } else run.push(p);
      } else run = null;
    }
    for (const line of runs) {
      if (line.length < 2 || lineLength(line) < 60) continue;
      doc.line(line.map(worldToLonLat), tags);
      streetWorld.push({ def: { cls, name, surface: 'asphalt' }, world: line });
      mask.stampPolyline(line, (ROAD_WIDTH[cls] || 7) / 2 + 1.2, 1);
    }
  };

  // Avenues one way, side streets the other, with the spacing wandering so the
  // blocks are not all the same size.
  let n = 0;
  for (let x = x0 + 40 + rnd() * 50; x < x1 - 40; ) {
    const major = n % 3 === 0;
    emit(line(x, z0, x, z1), major ? 'secondary' : 'residential',
      `${district.id} ${major ? 'Allee' : 'Strasse'} ${n + 1}`);
    x += major ? 230 + rnd() * 90 : 95 + rnd() * 55;
    n++;
  }
  let m = 0;
  for (let z = z0 + 40 + rnd() * 50; z < z1 - 40; ) {
    const major = m % 4 === 0;
    emit(line(x0, z, x1, z), major ? 'primary' : 'residential',
      `${district.id} ${major ? 'Chaussee' : 'Weg'} ${m + 1}`);
    z += major ? 260 + rnd() * 110 : 105 + rnd() * 50;
    m++;
  }

  // A park or two, and a square, placed on the lattice rather than on top of
  // it: anywhere the mask is still free.
  const greens = Math.max(1, Math.round((b.width * b.depth) / 1.1e6));
  for (let i = 0; i < greens; i++) {
    const w = 120 + rnd() * 180, d = 110 + rnd() * 160;
    for (let tries = 0; tries < 40; tries++) {
      const cx = x0 + 100 + rnd() * (x1 - x0 - 200);
      const cz = z0 + 100 + rnd() * (z1 - z0 - 200);
      if (!mask.rectFree(cx, cz, w, d, 1, 0)) continue;
      const ring = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]]
        .map(([u, v]) => [cx + u, cz + v]);
      doc.ring(ring.map(worldToLonLat), i === 0
        ? { leisure: 'park', name: `${district.id} Park` }
        : { landuse: 'grass', name: `${district.id} Anlage` });
      mask.fillPolygon(ring, 2, 3);
      // Trees in it.
      const count = Math.floor((w * d) / 420);
      for (let k = 0; k < count; k++) {
        const tx = cx - w / 2 + rnd() * w, tz = cz - d / 2 + rnd() * d;
        const [lon, lat] = worldToLonLat([tx, tz]);
        doc.node(lat, lon, { natural: 'tree' });
      }
      break;
    }
  }

  // The blocks between the streets, then street trees along the avenues.
  fillBlocks(doc, mask, streetWorld, rnd);
  for (const s of streetWorld) {
    if (s.def.cls === 'residential') continue;
    const off = (ROAD_WIDTH[s.def.cls] || 7) / 2 + 3.0;
    for (const side of [-1, 1]) {
      for (const p of sampleAlong(offsetLine(s.world, off * side), 18)) {
        const m = mask.get(p[0], p[1]);
        if (m !== 0 && m !== 2) continue;
        const [lon, lat] = worldToLonLat(p);
        doc.node(lat, lon, { natural: 'tree' });
      }
    }
  }

  // Something for the district to be called. A real extract carries the actual
  // place nodes, and the build prefers those; this is a neutral stand in
  // rather than a guess at which Ortsteil the box mostly covers.
  const [clon, clat] = worldToLonLat([(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2]);
  doc.node(clat, clon, {
    place: 'suburb',
    name: district.band === 'ring'
      ? `Ring ${district.col + 1}-${district.row + 1}` : `Berlin ${district.id}`,
  });

  return doc.toXml(district.bbox);
}
