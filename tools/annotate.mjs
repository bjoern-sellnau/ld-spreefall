// Attaches the surveyed Berlin facts to whatever OSM the build was given.
//
// The offline fallback in synth-osm.mjs writes its own spreefall:* tags, so a
// build from it gets the bespoke landmark shapes, the eleven landmark cards and
// the stelae field for free. A build from the live Overpass extract does not:
// real OSM has never heard of spreefall:kind, so without this pass the deployed
// city loses the Gate's columns, the Reichstag dome, every landmark card and the
// whole memorial, and with the memorial goes the weapons free zone that depends
// on it.
//
// So this runs on every build, whatever the source. It prefers the real feature
// every time: where OSM already maps the thing, the surveyed facts are attached
// to the real footprint, and only what is genuinely absent is added.

import { project, unproject } from './geo.mjs';
import { ringArea, ringCentroid, pointInRing } from './geometry.mjs';
import { BUILDINGS, MEMORIAL, LANDMARK_CARDS } from './berlin-facts.mjs';
import { LANDMARK_BUILDERS } from './landmarks.mjs';

// Ids for anything we have to add ourselves. Real OSM ids are positive and
// nowhere near this, so nothing we mint can collide with something real.
const SYNTHETIC_ID_BASE = 9_000_000_000;

function norm(s) {
  return (s || '').toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** The ring of a closed way in world metres, or null when it is not an area. */
function wayRing(way, pos) {
  if (!way.refs || way.refs.length < 4) return null;
  if (way.refs[0] !== way.refs[way.refs.length - 1]) return null;
  const ring = [];
  for (let i = 0; i < way.refs.length - 1; i++) {
    const p = pos.get(way.refs[i]);
    if (!p) return null;
    ring.push(p);
  }
  return ring.length >= 3 ? ring : null;
}

/** The outer ring of a multipolygon relation, largest first, in world metres. */
function relationRing(rel, ways, pos) {
  let best = null;
  let bestArea = 0;
  for (const m of rel.members) {
    if (m.type !== 'way' || m.role === 'inner') continue;
    const w = ways.get(m.ref);
    if (!w) continue;
    const ring = wayRing(w, pos);
    if (!ring) continue;
    const a = Math.abs(ringArea(ring));
    if (a > bestArea) { bestArea = a; best = ring; }
  }
  return best;
}

/**
 * Attach the surveyed facts to an extract.
 *
 * @param {object} osm the parsed extract, edited in place
 * @param {object} opts log, and box: the district's own metres. Every fact in
 *   berlin-facts.mjs stands somewhere specific, so a district only takes the
 *   facts that stand inside it. Without that filter a build of a district out
 *   by the ring put the Brandenburg Gate in it, which is how this was found.
 */
export function annotate(osm, { log = () => {}, box = null } = {}) {
  const inBox = (lon, lat) => {
    if (!box) return true;
    const [x, z] = project(lon, lat);
    return x >= box.minX && x < box.maxX && z >= box.minZ && z < box.maxZ;
  };
  const pos = new Map();
  for (const n of osm.nodes.values()) pos.set(n.id, project(n.lon, n.lat));

  let nextId = SYNTHETIC_ID_BASE;
  const mintNode = (lon, lat, tags) => {
    const id = nextId++;
    osm.nodes.set(id, { id, lat, lon, tags });
    pos.set(id, project(lon, lat));
    return id;
  };
  const mintWay = (lonlat, tags) => {
    const refs = lonlat.map(([lon, lat]) => mintNode(lon, lat, {}));
    refs.push(refs[0]);
    const id = nextId++;
    osm.ways.set(id, { id, refs, tags });
    return id;
  };

  // Every closed area in the source, with its centre and size, so each fact
  // below can look for the real feature before inventing one.
  const areas = [];
  for (const way of osm.ways.values()) {
    const ring = wayRing(way, pos);
    if (!ring) continue;
    const area = Math.abs(ringArea(ring));
    if (area < 30) continue;
    const [cx, cz] = ringCentroid(ring);
    areas.push({ id: `way ${way.id}`, tags: way.tags, ring, area, cx, cz });
  }
  for (const rel of osm.relations.values()) {
    if (rel.tags.type !== 'multipolygon') continue;
    const ring = relationRing(rel, osm.ways, pos);
    if (!ring) continue;
    const area = Math.abs(ringArea(ring));
    if (area < 30) continue;
    const [cx, cz] = ringCentroid(ring);
    areas.push({ id: `relation ${rel.id}`, tags: rel.tags, ring, area, cx, cz });
  }

  const report = { cards: 0, landmarksTagged: 0, landmarksAdded: 0, added: [], found: [], memorial: 'none' };

  // --- the landmark cards -------------------------------------------------
  // These carry the name, the radius and the sentence of history, and the game
  // reads the weapons free zone off the memorial card, so they are not optional.
  const haveCard = new Set();
  for (const n of osm.nodes.values()) {
    if (n.tags && n.tags['spreefall:card']) haveCard.add(n.tags['spreefall:card']);
  }
  for (const c of LANDMARK_CARDS) {
    if (haveCard.has(c.key)) continue;
    if (!inBox(c.lon, c.lat)) continue;
    mintNode(c.lon, c.lat, {
      tourism: 'attraction', name: c.name,
      'spreefall:card': c.key,
      'spreefall:radius': String(c.radius),
      'spreefall:text': c.text,
    });
    report.cards++;
  }

  // --- the stelae field ---------------------------------------------------
  // OSM maps the memorial, but it does not say how many stelae stand in it or
  // how big they are, so the surveyed numbers are attached to the real outline
  // where there is one.
  const memTags = {
    historic: 'memorial',
    memorial: 'stelae_field',
    name: MEMORIAL.name,
    'spreefall:stelae': String(MEMORIAL.count),
    'spreefall:stela_w': String(MEMORIAL.stelaW),
    'spreefall:stela_d': String(MEMORIAL.stelaD),
    'spreefall:stela_gap': String(MEMORIAL.gap),
  };
  let memorialDone = false;
  for (const way of osm.ways.values()) {
    if (way.tags && way.tags.memorial === 'stelae_field') { memorialDone = true; break; }
  }
  // The field stands between the Gate and Potsdamer Platz. A district that
  // does not contain it does not get it.
  if (!memorialDone && inBox(MEMORIAL.ring[0][0], MEMORIAL.ring[0][1])) {
    const ring = MEMORIAL.ring.map(([lon, lat]) => project(lon, lat));
    const [mx, mz] = ringCentroid(ring);
    const wanted = Math.abs(ringArea(ring));
    let best = null;
    let bestScore = Infinity;
    for (const way of osm.ways.values()) {
      const t = way.tags;
      if (!t) continue;
      const name = norm(t.name);
      const named = name.includes('ermordeten juden') || name.includes('holocaust');
      if (!named && t.historic !== 'memorial') continue;
      const r = wayRing(way, pos);
      if (!r) continue;
      const a = Math.abs(ringArea(r));
      if (a < wanted * 0.25) continue;
      const [cx, cz] = ringCentroid(r);
      const d = Math.hypot(cx - mx, cz - mz);
      if (d > 260) continue;
      const score = d - (named ? 200 : 0);
      if (score < bestScore) { bestScore = score; best = way; }
    }
    if (best) {
      Object.assign(best.tags, memTags);
      report.memorial = 'attached to the OSM outline';
    } else {
      mintWay(MEMORIAL.ring, { ...memTags });
      report.memorial = 'added from the surveyed outline';
    }
  } else if (memorialDone) {
    report.memorial = 'already tagged in the source';
  } else {
    report.memorial = 'not in this district';
  }

  // --- the buildings people came to see -----------------------------------
  // Only the ones with a shape of their own. A block or a courtyard is what the
  // ordinary extruder already makes of a real footprint, so those are left
  // alone rather than stamped over the top of what OSM maps.
  // Anything the source already claims is left exactly as it is, which is what
  // makes this pass safe to run on the offline fallback as well.
  const claimed = new Set();
  for (const a of areas) {
    if (a.tags && a.tags['spreefall:landmark']) claimed.add(a.tags['spreefall:landmark']);
  }

  for (const b of BUILDINGS) {
    if (!b.kind || !LANDMARK_BUILDERS[b.kind]) continue;
    if (claimed.has(b.key)) continue;
    if (!inBox(b.lon, b.lat)) continue;
    const [bx, bz] = project(b.lon, b.lat);

    // Without an outline of its own it is one the map has in pieces, and better
    // than it is drawn here for want of a map: it is left to them. All they are
    // told is what the house is made of, where nobody has written it down.
    if (!b.ring) {
      const wants = norm(b.name);
      const whole = areas.find((a) => a.tags && a.tags.building && norm(a.tags.name) === wants && Math.hypot(a.cx - bx, a.cz - bz) < 150);
      if (!whole || !b.pieces) continue;
      for (const a of areas) {
        if (!a.tags || !(a.tags.building || a.tags['building:part']) || !pointInRing(a.cx, a.cz, whole.ring)) continue;
        for (const [k, v] of Object.entries(b.pieces)) if (!a.tags[k]) a.tags[k] = v;
      }
      continue;
    }

    // Found by what it is called, how far it is from where the map had it when
    // footprints.mjs was written, and how big it is against that. All three: the
    // square is called after the concert hall, the island is where its museum is,
    // and the palace next door is about as big as the opera house. A name may be
    // changed, so a thing without the right one will do if it lies in the same
    // place to a few metres and is the same size.
    const wanted = Math.abs(ringArea(b.ring));
    const names = [norm(b.called), norm(b.name)];
    let best = null;
    let bestScore = Infinity;
    for (const a of areas) {
      const t = a.tags;
      // Anything that could be the structure itself. OSM maps the Gate as a
      // monument rather than a building, the Fernsehturm as a man made tower,
      // and several of these as attractions, so the tag is a weak filter.
      if (!t) continue;
      if (!t.building && !t['building:part'] && !t.historic && !t.man_made
        && !t.tourism && !t.amenity) continue;
      if (t['spreefall:kind']) continue;
      if (a.area < wanted * 0.5 || a.area > wanted * 2) continue;
      const d = Math.hypot(a.cx - bx, a.cz - bz), n = norm(t.name);
      const named = !!n && names.some((w) => n.includes(w) || (n.length > 7 && w.includes(n)));
      if (d > (named ? 90 : 12)) continue;
      const score = d + Math.abs(Math.log(a.area / wanted)) * 60 + (named ? 0 : 100) + (t.building ? 0 : 20);
      if (score < bestScore) { bestScore = score; best = a; }
    }

    // How high it is drawn is not what the map says but what the builder does,
    // and the levels of a concert hall do not add up to its height.
    const tags = {
      height: String(b.h), 'building:material': b.material, 'building:colour': b.colour,
      'spreefall:landmark': b.key, 'spreefall:kind': b.kind,
    };
    if (best) {
      Object.assign(best.tags, tags);
      if (!best.tags.name) best.tags.name = b.name;
      if (!best.tags.building) best.tags.building = 'yes';
      claimed.add(b.key);
      report.landmarksTagged++;
      report.found.push(`${b.key} ${best.id} "${best.tags.name}" ${Math.round(best.area)} m2, ${Math.round(Math.hypot(best.cx - bx, best.cz - bz))} m off`);
    } else {
      // Nothing of the kind in the data: the outline it had.
      const put = (r) => r.map(([x, z]) => unproject(bx + x, bz + z));
      const all = { building: 'yes', name: b.name, 'building:levels': String(Math.max(1, Math.round(b.h / 4.2))), ...tags };
      if (b.holes.length) {
        const members = [b.ring, ...b.holes].map((r, i) => ({ type: 'way', ref: mintWay(put(r), {}), role: i ? 'inner' : 'outer' }));
        const id = nextId++;
        osm.relations.set(id, { id, members, tags: { type: 'multipolygon', ...all } });
      } else mintWay(put(b.ring), all);
      report.landmarksAdded++;
      report.added.push(b.key);
    }
  }

  log(`facts: ${report.cards} cards added, ${report.landmarksTagged} landmarks found in the data, `
    + `${report.landmarksAdded} added from the survey`
    + `${report.added.length ? ` (${report.added.join(', ')})` : ''}`
    + `, stelae field ${report.memorial}`);
  // What each of them was found as. The real map is only ever seen where the
  // site is built, and this is how one finds out from there whether a portico was
  // put on a building or on the palace beside it.
  for (const line of report.found) log(`  ${line}`);
  return report;
}
