// The annotator is what makes a build from the live Overpass extract carry the
// same landmarks, cards and stelae field as a build from the offline fallback.
// Real OSM has none of the spreefall:* tags, so these fixtures have none either.
import test from 'node:test';
import assert from 'node:assert/strict';

import { annotate } from '../annotate.mjs';
import { LANDMARK_CARDS, MEMORIAL, BUILDINGS } from '../berlin-facts.mjs';
import { LANDMARK_BUILDERS } from '../landmarks.mjs';
import { ringArea, ringCentroid } from '../geometry.mjs';
import { project, unproject } from '../geo.mjs';

function emptyOsm() {
  return { nodes: new Map(), ways: new Map(), relations: new Map() };
}

let nextId = 1;
function addWay(osm, lonlat, tags) {
  const refs = [];
  for (const [lon, lat] of lonlat) {
    const id = nextId++;
    osm.nodes.set(id, { id, lat, lon, tags: {} });
    refs.push(id);
  }
  refs.push(refs[0]);
  const id = nextId++;
  osm.ways.set(id, { id, refs, tags });
  return osm.ways.get(id);
}

// A rectangle of w by d metres about a lon lat, in degrees.
function rect(lon, lat, w, d) {
  const dLon = w / 2 / (111320 * Math.cos(52.5163 * Math.PI / 180));
  const dLat = d / 2 / 110574;
  return [
    [lon - dLon, lat - dLat], [lon + dLon, lat - dLat],
    [lon + dLon, lat + dLat], [lon - dLon, lat + dLat],
  ];
}

const reichstagFact = BUILDINGS.find((b) => b.key === 'reichstag');

test('an extract with no spreefall tags gets all eleven landmark cards', () => {
  const osm = emptyOsm();
  const report = annotate(osm);
  assert.equal(report.cards, LANDMARK_CARDS.length);
  const keys = new Set();
  for (const n of osm.nodes.values()) {
    if (n.tags['spreefall:card']) keys.add(n.tags['spreefall:card']);
  }
  for (const c of LANDMARK_CARDS) assert.ok(keys.has(c.key), `${c.key} has a card`);
  // The memorial card is the anchor of the weapons free zone, so it carries
  // its radius and its text rather than just a name.
  const mem = [...osm.nodes.values()].find((n) => n.tags['spreefall:card'] === 'memorial');
  assert.ok(parseFloat(mem.tags['spreefall:radius']) > 0);
  assert.ok(mem.tags['spreefall:text'].includes('Eisenman'));
});

test('the real memorial outline is used when the extract maps one', () => {
  const osm = emptyOsm();
  const before = osm.ways.size;
  const real = addWay(osm, MEMORIAL.ring, {
    historic: 'memorial', name: 'Denkmal für die ermordeten Juden Europas',
  });
  const report = annotate(osm);
  assert.match(report.memorial, /attached/);
  assert.equal(real.tags.memorial, 'stelae_field');
  assert.equal(real.tags['spreefall:stelae'], String(MEMORIAL.count));
  // No second field was invented on top of the real one.
  const fields = [...osm.ways.values()].filter((w) => w.tags.memorial === 'stelae_field');
  assert.equal(fields.length, 1);
  assert.ok(osm.ways.size > before);
});

test('the memorial is added from the survey when the extract has none', () => {
  const osm = emptyOsm();
  const report = annotate(osm);
  assert.match(report.memorial, /added/);
  const fields = [...osm.ways.values()].filter((w) => w.tags.memorial === 'stelae_field');
  assert.equal(fields.length, 1);
  assert.equal(fields[0].tags['spreefall:stela_w'], String(MEMORIAL.stelaW));
});

test('a real footprint gets the bespoke shape rather than a stamped copy', () => {
  const osm = emptyOsm();
  const real = addWay(osm, rect(reichstagFact.lon, reichstagFact.lat, 130, 90), {
    building: 'yes', name: 'Reichstagsgebäude',
  });
  const report = annotate(osm);
  assert.equal(real.tags['spreefall:kind'], 'reichstag');
  assert.equal(real.tags['spreefall:landmark'], 'reichstag');
  // It keeps the real footprint: nothing was added in the same place.
  const reichstags = [...osm.ways.values()].filter((w) => w.tags['spreefall:landmark'] === 'reichstag');
  assert.equal(reichstags.length, 1);
  assert.ok(report.landmarksTagged >= 1);
});

test('a landmark the extract does not map is added from the survey', () => {
  const osm = emptyOsm();
  const report = annotate(osm);
  const gate = [...osm.ways.values()].find((w) => w.tags['spreefall:landmark'] === 'brandenburg_gate');
  assert.ok(gate, 'the Gate is there');
  assert.equal(gate.tags['spreefall:kind'], 'gate');
  assert.ok(report.landmarksAdded > 0);
});

test('a building fifty metres off is not mistaken for the landmark', () => {
  const osm = emptyOsm();
  // A shed next door, far too small to be the Reichstag.
  const shed = addWay(osm, rect(reichstagFact.lon + 0.0008, reichstagFact.lat, 8, 8), { building: 'yes' });
  annotate(osm);
  // The Reichstag has two courts, so what is added for it is a relation.
  const tagged = [...osm.ways.values(), ...osm.relations.values()].filter((w) => w.tags['spreefall:kind'] === 'reichstag');
  assert.equal(tagged.length, 1);
  assert.deepEqual(shed.tags, { building: 'yes' }, 'the shed is left alone');
});

// What the map has at the landmarks and round them: what it is called, how it is
// tagged, how many square metres it is and where its middle lies, and in the last
// place which landmark it is. Read from the map the site is built from on 25
// December 2026 with tools/outlines.mjs (OpenStreetMap contributors, ODbL).
//
// Half of these a portico, a dome or a spire had been put on by mistake: the
// Altes Museum stood on the whole of its island, the Konzerthaus on the square in
// front of it, the opera on the palace next door and the cathedral on the opera.
const PART = { 'building:part': 'yes' };
const AROUND = [
  ['Siegessäule', { building: 'civic', tourism: 'attraction', historic: 'monument' }, 2739, -1868.9, 197.8, 'siegessaeule'],
  ['', { 'building:part': 'foundation' }, 2739, -1868.9, 197.8],
  ['', { 'building:part': 'foundation' }, 1727, -1868.9, 198.2],
  ['Das Center am Potsdamer Platz', { tourism: 'attraction' }, 25236, -318.0, 688.0],
  ['Kollhoff-Tower', { building: 'commercial' }, 2595, -193.3, 806.5],
  ['Bahntower', { building: 'office' }, 1167, -179.8, 733.5, 'bahntower'],
  ['', { building: 'commercial' }, 508, -179.0, 730.9],
  ['The Ritz-Carlton', { building: 'hotel', tourism: 'hotel' }, 3332, -163.4, 647.9],
  ['Reichstagsgebäude', { building: 'government', tourism: 'attraction' }, 12118, -108.3, -253.8, 'reichstag'],
  ['Brandenburger Tor', { building: 'gate', tourism: 'attraction', historic: 'monument' }, 432, 0.2, 2.8, 'brandenburg_gate'],
  ['', PART, 432, 0.2, 2.8],
  ['', PART, 389, 0.1, 2.7],
  ['', PART, 170, -2.4, -21.8],
  ['', PART, 175, 3.1, 27.4],
  ['Nördliches Torhaus', { building: 'gatehouse' }, 195, 11.8, -23.7, 'torhaus_nord'],
  ['', PART, 195, 11.8, -23.7],
  ['Südliches Torhaus', { building: 'gatehouse' }, 203, 17.5, 26.7, 'torhaus_sued'],
  ['', PART, 203, 17.5, 26.7],
  ['Max-Liebermann-Haus', { building: 'government', tourism: 'museum' }, 407, 9.2, -44.6],
  ['Haus Sommer', { building: 'apartments' }, 391, 19.9, 48.0],
  ['Pariser Platz', {}, 1234, 79.0, -7.1],
  ['Konzerthaus Berlin', { building: 'theatre', amenity: 'theatre', tourism: 'attraction' }, 3576, 956.2, 300.3, 'konzerthaus'],
  ['', PART, 1528, 955.5, 300.4],
  ['Gendarmenmarkt', { tourism: 'attraction', place: 'square' }, 37785, 988.4, 297.4],
  ['Französische Friedrichstadtkirche', { building: 'church', amenity: 'place_of_worship', historic: 'church' }, 936, 961.4, 213.7],
  ['Französischer Dom', { building: 'church', tourism: 'attraction' }, 1089, 995.4, 210.3, 'franz_dom'],
  ['Neue Kirche', { building: 'church' }, 757, 988.6, 395.6],
  ['Deutscher Dom', { building: 'church', tourism: 'attraction' }, 1003, 1015.9, 392.9, 'deutscher_dom'],
  ['Alte Bibliothek', { building: 'public' }, 2140, 1047.9, -14.6],
  ['Bebelplatz', { place: 'square' }, 8234, 1092.5, -28.9],
  ['Ehemalige Geschäftszentrale der Dresdner Bank', { building: 'hotel' }, 767, 1109.1, 58.6],
  ['Staatsoper Unter den Linden', { building: 'opera_house', amenity: 'theatre' }, 4038, 1154.7, -39.5, 'staatsoper'],
  ['St. Hedwigs-Kathedrale Berlin', { building: 'cathedral', amenity: 'place_of_worship', tourism: 'attraction', historic: 'church' }, 1618, 1162.3, 59.2, 'hedwig'],
  ['', PART, 1203, 1161.5, 58.0],
  ['Prinzessinnenpalais', { building: 'residential', historic: 'castle' }, 1138, 1254.9, -60.4],
  ['Kronprinzenpalais', { building: 'yes', historic: 'castle' }, 2269, 1300.9, -87.9],
  ['Kastanienwäldchen', { leisure: 'park' }, 3094, 1205.9, -194.3],
  ['Neue Wache', { building: 'yes', tourism: 'attraction' }, 631, 1208.4, -176.1, 'neue_wache'],
  ['', PART, 441, 1208.3, -176.9],
  ['Palais am Festungsgraben', { building: 'yes', historic: 'castle' }, 1830, 1214.7, -266.6],
  ['Zeughaus', { building: 'civic' }, 8170, 1304.9, -199.0],
  ['Bode-Museum', { building: 'civic', tourism: 'museum' }, 8338, 1169.5, -600.4, 'bode'],
  ['James-Simon-Galerie', { building: 'museum', tourism: 'museum' }, 2590, 1306.9, -402.3],
  ['Neues Museum', { building: 'museum', tourism: 'museum' }, 4017, 1357.0, -427.9],
  ['Museumsinsel', { tourism: 'attraction' }, 85978, 1354.7, -432.1],
  ['Alte Nationalgalerie', { building: 'civic', tourism: 'museum' }, 3000, 1392.2, -505.4, 'nationalgalerie'],
  ['', PART, 2220, 1390.1, -508.4],
  ['', { building: 'roof' }, 2706, 1413.5, -459.6],
  ['Altes Museum', { building: 'museum', 'building:part': 'yes', tourism: 'museum' }, 4629, 1428.4, -348.7, 'altes_museum'],
  ['', PART, 4629, 1428.4, -348.7],
  ['Lustgarten', { leisure: 'park' }, 19765, 1458.9, -255.8],
  ['Berliner Dom', { building: 'cathedral', amenity: 'place_of_worship', tourism: 'attraction' }, 5076, 1583.5, -307.9, 'berliner_dom'],
  ['', PART, 4451, 1581.9, -310.8],
  ['DDR-Museum', { tourism: 'museum' }, 467, 1663.5, -345.2],
  ['Berliner Schloss', { building: 'civic', 'building:part': 'yes', tourism: 'attraction' }, 20299, 1620.9, -100.8, 'humboldt_forum'],
  ['Schloßplatz', {}, 7903, 1671.6, -43.0],
  ['Nikolaiviertel', { tourism: 'attraction' }, 51176, 1962.6, -65.6],
  ['Nikolaikirche', { building: 'church', amenity: 'place_of_worship', tourism: 'museum' }, 2086, 2018.5, -56.9, 'nikolaikirche'],
  ['', PART, 1315, 2017.5, -57.1],
  ['St. Marienkirche', { building: 'church', amenity: 'place_of_worship', tourism: 'attraction' }, 1986, 1997.5, -471.2, 'marienkirche'],
  ['', PART, 1439, 1991.1, -472.5],
  ['Rotes Rathaus', { building: 'public', amenity: 'townhall', tourism: 'attraction' }, 8333, 2090.2, -218.3, 'rotes_rathaus'],
  ['', PART, 5264, 2092.3, -221.1],
  ['Rotes Rathaus', {}, 835, 2044.1, -286.1],
  ['Palais Schwerin', { building: 'office', historic: 'castle' }, 1834, 2077.9, 67.0],
  ['Berliner Fernsehturm', { building: 'tower', tourism: 'attraction', man_made: 'communications_tower' }, 713, 2148.9, -499.8, 'tv_tower'],
  ['', PART, 713, 2148.9, -499.8],
  ['', { building: 'retail' }, 10422, 2138.6, -492.5],
  ['', PART, 976, 2123.4, -480.5],
  ['Wasserkaskaden am Fernsehturm', { amenity: 'fountain' }, 608, 2053.3, -447.4],
];

/** The map round the landmarks, without the rows `left` turns away. */
function around(left = () => false, called = (row) => row[0]) {
  const osm = emptyOsm(), made = [];
  for (const row of AROUND) {
    if (left(row)) continue;
    const [, tags, area, x, z, key] = row, h = Math.sqrt(area) / 2, name = called(row);
    const ring = [[x - h, z - h], [x + h, z - h], [x + h, z + h], [x - h, z + h]].map(([a, b]) => unproject(a, b));
    made.push({ row, key, way: addWay(osm, ring, { ...tags, ...(name ? { name } : {}) }) });
  }
  return { osm, made };
}
const KEYS = AROUND.map((r) => r[5]).filter(Boolean);

test('every landmark is found on its own house among all that the map has round it', () => {
  // All of those that have an outline of their own.
  assert.deepEqual([...KEYS].sort(), BUILDINGS.filter((b) => b.ring && LANDMARK_BUILDERS[b.kind]).map((b) => b.key).sort());
  const { osm, made } = around();
  const report = annotate(osm);
  for (const { row, key, way } of made) assert.equal(way.tags['spreefall:landmark'], key, `${row[0] || 'a nameless part'} of ${row[2]} m2 at ${row[3]},${row[4]}`);
  assert.equal(report.landmarksTagged, KEYS.length);
  assert.equal(report.landmarksAdded, 0);
});

test('of several things that could be it the one that fits best is taken, and none if none fits', () => {
  const b = BUILDINGS.find((q) => q.key === 'konzerthaus'), [x, z] = project(b.lon, b.lat), size = Math.abs(ringArea(b.ring));
  const NAME = 'Konzerthaus Berlin', HOUSE = { building: 'yes' };
  // What each is called and tagged, how many times as big as the real one it is
  // and how many metres off. Says which of them it was, or -1.
  const pick = (...rows) => {
    const osm = emptyOsm();
    const ways = rows.map(([name, tags, times, off]) => {
      const h = Math.sqrt(size * times) / 2;
      return addWay(osm, [[-h, -h], [h, -h], [h, h], [-h, h]].map(([p, q]) => unproject(x + off + p, z + q)), { ...tags, ...(name ? { name } : {}) });
    });
    annotate(osm);
    return ways.findIndex((w) => w.tags['spreefall:landmark'] === 'konzerthaus');
  };
  assert.equal(pick([NAME, HOUSE, 1, 3]), 0);
  assert.equal(pick([NAME, { tourism: 'attraction' }, 10, 3]), -1, 'a square that is called after it is not it');
  assert.equal(pick([NAME, HOUSE, 0.03, 3]), -1, 'nor is the box office');
  assert.equal(pick([NAME, HOUSE, 1, 120]), -1, 'nor another house of that name');
  assert.equal(pick([NAME, { landuse: 'construction' }, 1, 3]), -1, 'nor the ground it stands on');
  assert.equal(pick(['', HOUSE, 1, 2], [NAME, HOUSE, 1.1, 9]), 1, 'the right name is worth a few metres');
  assert.equal(pick([NAME, HOUSE, 1.9, 1], [NAME, HOUSE, 1, 6]), 1, 'and so is the right size');
  assert.equal(pick([NAME, HOUSE, 1, 70], [NAME, HOUSE, 1, 2]), 1, 'of two that are alike it is the nearer one');
  assert.equal(pick([NAME, PART, 1, 0], [NAME, HOUSE, 1, 0]), 1, 'and the house rather than a part of it');
  assert.equal(pick([NAME, { ...HOUSE, 'spreefall:kind': 'palace', 'spreefall:landmark': 'reichstag' }, 1, 0]), -1, 'what is a landmark already stays the one it is');
});

test('a landmark is known by its place and size when the map calls it something else', () => {
  for (const key of KEYS) {
    const { osm, made } = around(undefined, (row) => (row[5] === key ? 'Haus' : row[0]));
    annotate(osm);
    for (const m of made) assert.equal(m.way.tags['spreefall:landmark'], m.key, `${key} renamed, ${m.row[0] || 'a nameless part'} of ${m.row[2]} m2`);
  }
});

test('one that has gone from the map is drawn on its own outline and not on its neighbour', () => {
  for (const key of KEYS) {
    const [, , , x, z] = AROUND.find((r) => r[5] === key);
    // It and what of it is mapped as a part, which would do as well.
    const { osm, made } = around((row) => Math.hypot(row[3] - x, row[4] - z) < 8);
    const report = annotate(osm);
    assert.deepEqual(report.added, [key]);
    for (const m of made) assert.equal(m.way.tags['spreefall:landmark'], m.key, `without ${key}, ${m.row[0] || 'a nameless part'}`);
    const b = BUILDINGS.find((q) => q.key === key);
    const put = [...osm.ways.values(), ...osm.relations.values()].find((w) => w.tags['spreefall:landmark'] === key);
    const way = put.refs ? put : osm.ways.get(put.members.find((m) => m.role === 'outer').ref);
    const ring = way.refs.slice(0, -1).map((id) => osm.nodes.get(id)).map((n) => project(n.lon, n.lat));
    assert.ok(Math.abs(Math.abs(ringArea(ring)) - Math.abs(ringArea(b.ring))) < 1, `${key} has the size it had`);
    const [cx, cz] = ringCentroid(ring);
    assert.ok(Math.hypot(cx - x, cz - z) < 0.5, `${key} stands where it stood, not ${Math.hypot(cx - x, cz - z).toFixed(1)} m off`);
    assert.equal(put.members ? put.members.filter((m) => m.role === 'inner').length : 0, b.holes.length, `${key} has its courts`);
  }
});

test('a house the map has in pieces is left to them and only told what it is made of', () => {
  const { osm, made } = around();
  const tower = made.find((m) => m.row[0] === 'Kollhoff-Tower'), [, , , x, z] = tower.row;
  const piece = (dx, tags) => addWay(osm, rect(...unproject(x + dx, z), 12, 12), { 'building:part': 'yes', ...tags });
  const plain = piece(-12, { height: '60' }), glass = piece(10, { 'building:material': 'glass' }), beside = piece(60, {});
  annotate(osm);
  assert.equal(tower.way.tags['spreefall:kind'], undefined);
  assert.equal(plain.tags['building:material'], 'brick');
  assert.equal(plain.tags.height, '60', 'as high as the map says');
  assert.equal(glass.tags['building:material'], 'glass', 'what somebody wrote down stays');
  assert.equal(beside.tags['building:material'], undefined, 'and next door nothing is touched');
});

test('running twice changes nothing the second time', () => {
  const osm = emptyOsm();
  annotate(osm);
  const nodes = osm.nodes.size, ways = osm.ways.size;
  const second = annotate(osm);
  assert.equal(second.cards, 0);
  assert.equal(second.landmarksAdded, 0);
  assert.equal(second.landmarksTagged, 0);
  assert.equal(osm.nodes.size, nodes);
  assert.equal(osm.ways.size, ways);
});
