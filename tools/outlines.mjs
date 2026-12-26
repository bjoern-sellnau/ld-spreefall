// What OpenStreetMap has where the landmarks stand.
//
//   node tools/outlines.mjs                      all of them
//   node tools/outlines.mjs --only=reichstag,... some of them
//   node tools/outlines.mjs --reach=130          how far round each, in metres
//
// The real map is only ever seen where the site is built, and a landmark that
// was hung on the wrong thing there looks right everywhere else: the Altes
// Museum had the outline of the whole museum island, and nobody could tell
// from here. This prints, for every landmark with a shape of its own, what the
// extract has round it: name, tags, size, and the outline itself, in tenths of
// a metre from where berlin-facts.mjs says it stands. The builders are drawn to
// these, and tools/footprints.mjs keeps the ones they were last drawn to.

import fs from 'node:fs';
import path from 'node:path';

import { parseOsmXml } from './osm-xml.mjs';
import { project } from './geo.mjs';
import { ringArea, ringCentroid } from './geometry.mjs';
import { BUILDINGS } from './berlin-facts.mjs';
import { LANDMARK_BUILDERS } from './landmarks.mjs';
import { joinRings } from './build-world.mjs';

const arg = (k, d) => { const a = process.argv.find((v) => v.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const RAW = path.resolve(import.meta.dirname, '..', 'data', 'raw');
const TELLS = ['name', 'building', 'building:part', 'height', 'min_height', 'building:levels', 'building:min_level', 'roof:shape', 'roof:height', 'roof:levels', 'amenity', 'tourism', 'historic', 'man_made', 'place', 'leisure', 'wikidata'];

export function around(osm, reach = 130, only = null) {
  const pos = new Map();
  for (const n of osm.nodes.values()) pos.set(n.id, project(n.lon, n.lat));
  const ring = (refs) => refs.map((r) => pos.get(r)).filter(Boolean);
  const all = [];
  const add = (id, tags, outer, holes = []) => {
    if (outer.length < 3 || !Object.keys(tags || {}).some((k) => TELLS.includes(k))) return;
    all.push({ id, tags, outer, holes, area: Math.abs(ringArea(outer)), at: ringCentroid(outer) });
  };
  for (const w of osm.ways.values()) if (w.refs.length > 3 && w.refs[0] === w.refs[w.refs.length - 1]) add(`w${w.id}`, w.tags, ring(w.refs.slice(0, -1)));
  for (const r of osm.relations.values()) {
    if (r.tags.type !== 'multipolygon') continue;
    const of = (inner) => joinRings(r.members.filter((m) => m.type === 'way' && (m.role === 'inner') === inner && osm.ways.has(m.ref)).map((m) => osm.ways.get(m.ref).refs)).map(ring);
    const holes = of(true);
    of(false).forEach((o, i) => add(`r${r.id}${i ? `.${i}` : ''}`, r.tags, o, i ? [] : holes));
  }
  const out = [];
  for (const b of BUILDINGS) {
    if (!LANDMARK_BUILDERS[b.kind] || (only && !only.includes(b.key))) continue;
    const at = project(b.lon, b.lat);
    const near = all.map((a) => ({ ...a, off: Math.hypot(a.at[0] - at[0], a.at[1] - at[1]) })).filter((a) => a.off < reach && a.area > 20
      && (a.tags.name || a.tags['building:part'] || a.tags.historic || a.tags.man_made || a.tags.tourism || (a.tags.building && a.area > 250)));
    out.push({ key: b.key, name: b.name, at, near: near.sort((p, q) => q.area - p.area) });
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const only = arg('only', ''), files = fs.readdirSync(RAW).filter((f) => f.endsWith('.osm')).sort();
  for (const file of files) {
    const osm = parseOsmXml(fs.readFileSync(path.join(RAW, file), 'utf8'));
    for (const { key, name, at, near } of around(osm, +arg('reach', 130), only ? only.split(',') : null)) {
      if (!near.length) continue;
      console.log(`# ${key} (${name}) at ${at.map((v) => v.toFixed(1)).join(',')}: ${near.length} things in ${file}`);
      const line = (r) => r.map(([x, z]) => `${Math.round((x - at[0]) * 10)},${Math.round((z - at[1]) * 10)}`).join(' ');
      for (const a of near) {
        console.log(`${a.id} ${JSON.stringify(Object.fromEntries(TELLS.filter((k) => a.tags[k]).map((k) => [k, a.tags[k]])))} ${a.area.toFixed(0)} m2, ${a.off.toFixed(0)} m off: ${line(a.outer)}${a.holes.map((h) => ` / ${line(h)}`).join('')}`);
      }
    }
  }
}
