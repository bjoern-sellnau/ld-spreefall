// Where streets meet, what is painted on them, and the chart both hang on:
// tools/junctions.mjs, tools/lines.mjs, ribbon in tools/geometry.mjs, and how a
// chart is written down in tools/build-world.mjs.

import test from 'node:test';
import assert from 'node:assert/strict';

import { Mesh } from '../mesh.mjs';
import { ribbon } from '../geometry.mjs';
import { split, without, sizeOf, rankOf, goesFirst, breaks, Junctions, WALK } from '../junctions.mjs';
import { isLined, lanesOf, linesOf, crossings, stretches } from '../lines.mjs';
import { tileAndPack, onChart, torn } from '../build-world.mjs';
import { afar } from '../../src/engine/afar.js';
import { MAT, FACADE_FLAG, LINES, UV_SCALE, POS_SCALE, VERTEX_STRIDE } from '../../src/shared/constants.js';

const flat = () => 0;
/** The triangles of a mesh from one of them on, their corners as objects. */
const triangles = (m, from = 0) => {
  const at = (i) => ({ x: m.px[i], y: m.py[i], z: m.pz[i], nx: m.nx[i], ny: m.ny[i], nz: m.nz[i], u: m.u[i], v: m.v[i], mat: m.mat[i], seed: m.seed[i], flags: m.flags[i] }), out = [];
  for (let i = from * 3; i < m.idx.length; i += 3) out.push([at(m.idx[i]), at(m.idx[i + 1]), at(m.idx[i + 2])]);
  return out;
};
/** Whether a place on the plan is in a triangle, and how much of each corner it has. */
const within = ([a, b, c], x, z, by = 1e-7) => {
  const d = (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
  if (Math.abs(d) < 1e-9) return null;
  const s = ((x - a.x) * (c.z - a.z) - (z - a.z) * (c.x - a.x)) / d, t = ((b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x)) / d;
  return s >= -by && t >= -by && s + t <= 1 + by ? [1 - s - t, s, t] : null;
};
/** Metres from a place to a line. */
const away = (line, x, z) => {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t));
  }
  return best;
};
const street = (no, cls, half, line, more = {}) => ({ no, line, half, rank: rankOf(cls), mat: MAT.ASPHALT, paint: null, ...more });
/** What is laid of some streets: the asphalt and the pavement of each by itself. */
function laid(streets) {
  const mesh = new Mesh(), meet = new Junctions(streets);
  const own = (fn) => { const from = mesh.triangleCount; fn(); return triangles(mesh, from); };
  return streets.map((s) => ({ s, drive: own(() => meet.drive(mesh, s, flat)), walk: own(() => { for (const side of [-1, 1]) meet.walk(mesh, s, side, flat); }) }));
}
const X = (cls, half, more) => [street(0, 'primary', 7, [[-60, 0], [60, 0]], { paint: [[0, 4]] }), street(1, cls, half, [[-30, -52], [30, 52]], more)];
const T = (cls, half, more) => [street(0, 'primary', 7, [[-60, 0], [60, 0]], { paint: [[0, 4]] }), street(1, cls, half, [[6, 50], [0, 0]], more)];

test('a piece is cut exactly: nothing gets lost, nothing gets a dent, and the chart stays where it was', () => {
  let n = 7;
  const rand = () => (n = (n * 16807) % 2147483647) / 2147483647;
  const round = (k, r, x, z) => Array.from({ length: k }, (_, i) => { const a = i / k * 2 * Math.PI + 0.3; const p = { x: x + Math.cos(a) * r, z: z + Math.sin(a) * r }; return { ...p, y: 0.1 * p.x, u: p.x * 0.6 - p.z * 0.8, v: p.x * 0.8 + p.z * 0.6 + 3, kerb: 0 }; });
  const turns = (p) => p.map((a, i) => { const b = p[(i + 1) % p.length], c = p[(i + 2) % p.length]; return (b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x); });
  let cut = 0;
  for (let k = 0; k < 400; k++) {
    const piece = round(3 + (k % 4), 1 + 9 * rand(), 0, 0), hole = round(4, 1 + 7 * rand(), 16 * rand() - 8, 16 * rand() - 8);
    const left = without(piece, { edges: hole.map((a, i) => [a, hole[(i + 1) % 4], 2]) });
    for (const p of left) {
      assert.ok(turns(p).every((t) => t > -1e-6), `${k}: a dent`);
      for (const c of p) for (const [is, want] of [[c.y, 0.1 * c.x], [c.u, c.x * 0.6 - c.z * 0.8], [c.v, c.x * 0.8 + c.z * 0.6 + 3]]) assert.ok(Math.abs(is - want) < 1e-9, `${k}: the chart has slipped`);
    }
    if (left.length === 1 && left[0] === piece) continue;
    cut++;
    // Counted out: what is in the piece and not in the hole is in one of what is left, and nothing else is.
    const inside = (p, x, z) => p.every((a, i) => { const b = p[(i + 1) % p.length]; return (b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x) > 0; });
    for (let q = 0; q < 60; q++) {
      const x = 20 * rand() - 10, z = 20 * rand() - 10;
      assert.equal(left.filter((p) => inside(p, x, z)).length, inside(piece, x, z) && !inside(hole, x, z) ? 1 : 0, `${k}: at ${x} ${z}`);
    }
    // The edges along the hole say that something was broken off there, and no other does.
    for (const p of left) p.forEach((c, i) => {
      const e = p[(i + 1) % p.length], x = (c.x + e.x) / 2, z = (c.z + e.z) / 2, l = Math.hypot(e.x - c.x, e.z - c.z);
      if (l < 0.01) return;
      const on = hole.some((a, j) => { const b = hole[(j + 1) % 4], w = Math.hypot(b.x - a.x, b.z - a.z), t = ((x - a.x) * (b.x - a.x) + (z - a.z) * (b.z - a.z)) / w; return t > 0.01 && t < w - 0.01 && Math.abs((b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x)) / w < 1e-6; });
      if (on) assert.equal(c.kerb, 2, `${k}: an edge that says nothing`);
    });
  }
  assert.ok(cut > 150, `${cut} were cut`);
  assert.equal(split([{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 0, z: 1 }], { x: 5, z: 0 }, { x: 5, z: 9 })[0] === null, false);
  assert.equal(sizeOf([{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 3 }, { x: 0, z: 3 }]), 12);
  // From corner to corner: no new ones, and the edge between the two is a kerb on the side that stays.
  const four = [[0, 0], [4, 0], [4, 4], [0, 4]].map(([x, z]) => ({ x, y: 0, z, u: x, v: z, kerb: 1 }));
  for (const [a, b] of [[0, 2], [2, 0]]) {
    const [one, two] = split(four, four[a], four[b], 2), along = (p) => p.filter((c, i) => { const n = p[(i + 1) % p.length]; return c.x === c.z && n.x === n.z; }).map((c) => c.kerb);
    assert.ok(one.length === 3 && two.length === 3);
    assert.deepEqual([along(one), along(two)], [[0], [2]]);
    for (const p of [one, two]) assert.equal(p.filter((c) => c.kerb === 1).length, 2, 'and the others are what they were');
  }
});

test('one lies on one: where two streets meet every place is asphalt once or pavement once', () => {
  for (const [name, streets] of [['a crossing', X('residential', 3.5)], ['a crossing of two big ones', X('secondary', 5, { paint: [[0, 2]] })], ['a street that ends at another', T('residential', 3.5)], ['one of cobbles', T('tertiary', 4.25, { mat: MAT.COBBLE })]]) {
    const all = laid(streets), [big, small] = all, on = (list, x, z) => list.filter((t) => within(t, x, z)).length;
    let asphalt = 0, pavement = 0, second = 0;
    for (let x = -28.03; x < 28; x += 0.53) {
      for (let z = -26.01; z < 26; z += 0.47) {
        const of = all.map((a) => away(a.s.line, x, z) - a.s.half), drives = of.some((d) => d < -0.02), ends = streets[1].line[1][0] === 0 && z < 0;
        if (of.some((d) => Math.abs(d) < 0.12 || Math.abs(d + WALK.under) < 0.02 || Math.abs(d - 2 * WALK.half + WALK.under) < 0.02)) continue;
        const cars = on(big.drive, x, z) + on(small.drive, x, z), feet = on(big.walk, x, z) + on(small.walk, x, z), where = `${name}, at ${x.toFixed(2)} ${z.toFixed(2)}`;
        if (drives) { assert.equal(cars, 1, `${where}: asphalt ${cars} times`); assert.equal(feet, 0, `${where}: a pavement on the street`); asphalt++; if (on(small.drive, x, z)) second++; }
        else if (of[0] < 2 * WALK.half - WALK.under || (of[1] < 2 * WALK.half - WALK.under && !ends)) { assert.equal(cars, 0, where); assert.equal(feet, 1, `${where}: pavement ${feet} times`); pavement++; }
      }
    }
    assert.ok(asphalt > 1500 && pavement > 600 && second > 100, `${name}: ${asphalt} ${pavement} ${second}`);
  }
});

test('a pavement runs on across a drive, and that of the drive ends at it', () => {
  const [big, small] = laid(T('service', 2.25)), on = (list, x, z) => list.filter((t) => within(t, x, z)).length;
  for (let x = -8.01; x < 10; x += 0.4) for (const d of [7.3, 8.6, 9.9]) assert.equal(on(big.walk, x, d), 1, `at ${x} ${d}`);
  for (let x = -8.01; x < 10; x += 0.4) for (const d of [7.3, 8.6, 9.9]) assert.equal(on(small.walk, x, d), 0, `at ${x} ${d}`);
  assert.equal(on(small.walk, 1.4 + 2.25 + 1.5, 12), 1);
  assert.ok(breaks({ rank: rankOf('residential') }, { rank: rankOf('primary') }) && breaks({ rank: rankOf('service') }, { rank: rankOf('service') }));
  assert.ok(!breaks({ rank: rankOf('service') }, { rank: rankOf('residential') }) && !breaks({ rank: rankOf('living_street') }, { rank: rankOf('tertiary') }));
  // One of two always gives way, and never both.
  const some = ['motorway', 'trunk_link', 'primary', 'primary', 'residential', 'unclassified', 'pedestrian', 'track', 'nobody knows'].map((c, no) => ({ rank: rankOf(c), half: 3 + (no >> 2), no }));
  for (const a of some) for (const b of some) if (a !== b) assert.ok(goesFirst(a, b) !== goesFirst(b, a));
  assert.ok(rankOf('trunk_link') < rankOf('trunk') && rankOf('trunk_link') > rankOf('primary'));
});

test('there is a kerb wherever a pavement ends at a street, and it looks at the street', () => {
  for (const streets of [X('residential', 3.5), T('residential', 3.5)]) {
    const all = laid(streets), faces = all.flatMap((a) => a.walk.filter((t) => Math.abs(t[0].ny) < 0.1)), tops = all.flatMap((a) => a.walk.filter((t) => t[0].ny > 0.9));
    let seen = 0;
    for (const { s } of all) {
      const [a, b] = [s.line[0], s.line[s.line.length - 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l;
      for (const side of [-1, 1]) for (let t = 1.13; t < l - 1; t += 0.71) {
        const at = (off) => [a[0] + dx * t - dz * off * side, a[1] + dz * t + dx * off * side], [x, z] = at(s.half - WALK.under), [ox, oz] = at(s.half + 0.3);
        // Where the pavement begins, unless another street goes there.
        if (all.some((o) => o.s !== s && away(o.s.line, x, z) < o.s.half + 0.05) || all.some((o) => o.s !== s && away(o.s.line, ox, oz) < o.s.half + 0.05)) continue;
        seen++;
        const face = faces.filter((f) => {
          const [p, q] = [f[0], f[1]], w = Math.hypot(q.x - p.x, q.z - p.z) || 1; if (Math.min(...f.map((c) => c.y)) < -1e-9) return false; const k = ((x - p.x) * (q.x - p.x) + (z - p.z) * (q.z - p.z)) / w;
          return k > -0.01 && k < w + 0.01 && Math.abs((q.x - p.x) * (z - p.z) - (q.z - p.z) * (x - p.x)) / w < 0.012 && w > 0.02;
        });
        assert.ok(face.length, `no kerb at ${x.toFixed(2)} ${z.toFixed(2)}`);
        for (const f of face) assert.ok(f[0].nx * -(ox - x) + f[0].nz * -(oz - z) > 0.3, `it looks away from the street at ${x.toFixed(2)} ${z.toFixed(2)}`);
        // The stone lies along it, a hand wide, on top of what it holds.
        const [sx, sz] = at(s.half - WALK.under + 0.07), top = tops.map((t) => [t, within(t, sx, sz, 1e-4)]).filter(([, k]) => k);
        assert.ok(top.length, `nothing on the kerb at ${sx.toFixed(2)} ${sz.toFixed(2)}`);
        for (const [t, k] of top) { const u = t.reduce((n, c, i) => n + c.u * k[i], 0) + WALK.half; assert.ok(u > 0.05 && u < 0.09, `${u} m from the kerb at ${sx.toFixed(2)} ${sz.toFixed(2)}`); }
      }
    }
    assert.ok(seen > 300, `${seen}`);
    // As high as the pavement stands over the street, and none of it is anything but ground.
    const foot = (f) => Math.min(...f.map((c) => c.y)), far = faces.filter((f) => foot(f) < -1e-9);
    for (const f of faces) assert.ok(Math.abs(Math.max(...f.map((c) => c.y)) - WALK.high) < 1e-9 && Math.abs(foot(f) - (far.includes(f) ? WALK.high - WALK.deep : 0)) < 1e-9);
    // At its other edge it goes down to the ground beside the street, and looks away from it.
    assert.ok(far.length > 8 && far.length < faces.length / 1.5, `${far.length} of ${faces.length}`);
    for (const f of far) {
      const x = f.reduce((n, c) => n + c.x / 3, 0), z = f.reduce((n, c) => n + c.z / 3, 0);
      const near = all.map(({ s }) => [away(s.line, x, z) - s.half + WALK.under - 2 * WALK.half, away(s.line, x + f[0].nx * 0.2, z + f[0].nz * 0.2) - away(s.line, x, z)]).filter(([d]) => Math.abs(d) < 0.02);
      assert.ok(near.some(([, more]) => more > 0.15), `an outer edge at ${x.toFixed(2)} ${z.toFixed(2)}`);
    }
    for (const t of [...faces, ...tops]) assert.ok(t.every((c) => c.mat === MAT.PAVEMENT && c.flags & FACADE_FLAG.GROUND && c.flags & FACADE_FLAG.PAINTED));
    // Wound the way it looks.
    for (const [p, q, r] of faces) {
      const g = [(q.y - p.y) * (r.z - p.z) - (q.z - p.z) * (r.y - p.y), 0, (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)];
      if (Math.hypot(...g) > 1e-9) assert.ok(g[0] * p.nx + g[2] * p.nz > 0);
    }
  }
});

test('no kerb stands in the street by itself, however two of them meet', () => {
  let seed = 7, faces = 0;
  const rand = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let k = 0; k < 240; k++) {
    // The big one in pieces of any length, the other across it or up to it, as slanting as they come.
    const a = 0.3 + rand() * 2.5, d = [Math.cos(a), Math.sin(a)], from = rand() < 0.5 ? -40 : 0, along = [-60], cuts = [];
    while (along.at(-1) < 60) along.push(Math.min(60, along.at(-1) + 0.6 + rand() * 9));
    for (let t = from; t < 40; t += 2 + rand() * 9) cuts.push([d[0] * t, d[1] * t]);
    const all = laid([street(0, 'primary', 5 + rand() * 3, along.map((x) => [x, 0])), street(1, 'residential', 2.5 + rand() * 2, [...cuts, [d[0] * 40, d[1] * 40]])]);
    const tops = all.flatMap((o) => o.walk.filter((t) => t[0].ny > 0.9));
    for (const f of all.flatMap((o) => o.walk.filter((t) => Math.abs(t[0].ny) < 0.1))) {
      const [p, q] = [[f[0], f[1]], [f[1], f[2]], [f[2], f[0]]].reduce((m, e) => (Math.hypot(e[1].x - e[0].x, e[1].z - e[0].z) > Math.hypot(m[1].x - m[0].x, m[1].z - m[0].z) ? e : m));
      const l = Math.hypot(q.x - p.x, q.z - p.z);
      if (l < 0.05) continue;
      faces++;
      // A little way in from its middle; where two meet at a flat angle a pavement does end in a point.
      const by = Math.min(0.04, l * 0.1), x = (p.x + q.x) / 2 - f[0].nx * by, z = (p.z + q.z) / 2 - f[0].nz * by;
      assert.ok(tops.some((t) => within(t, x, z, 1e-3)), `${k}: ${l.toFixed(2)} m of it at ${x.toFixed(2)} ${z.toFixed(2)} with no pavement behind`);
    }
  }
  assert.ok(faces > 20000, `${faces}`);
});

test('only main streets have lines, and as many as they have lanes', () => {
  for (const highway of ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'primary_link']) assert.ok(isLined({ highway }), highway);
  // A zone of 30 km/h may not have any, and cobbles do not take paint.
  for (const highway of ['residential', 'living_street', 'service', 'pedestrian', 'unclassified', 'footway', 'cycleway']) assert.ok(!isLined({ highway }), highway);
  for (const surface of ['sett', 'cobblestone', 'cobblestone:flattened', 'paving_stones', 'gravel']) assert.ok(!isLined({ highway: 'primary', surface }), surface);
  assert.ok(isLined({ highway: 'primary', surface: 'asphalt' }));
  const n = (tags, width) => { const l = lanesOf({ highway: 'primary', ...tags }, width); return `${l.n}${l.one ? ' one way' : ''}`; };
  assert.equal(n({}, 14), '4');
  assert.equal(n({}, 10), '2');
  assert.equal(n({}, 8.5), '2');
  assert.equal(n({ lanes: '3' }, 10), '3');
  assert.equal(n({ lanes: '3', oneway: 'yes' }, 10.5), '3 one way');
  assert.equal(n({ oneway: 'yes' }, 10.5), '3 one way');
  assert.equal(n({ oneway: '-1', lanes: '1' }, 5), '1 one way');
  assert.equal(n({ junction: 'roundabout' }, 7), '2 one way');
  assert.equal(n({ highway: 'motorway' }, 16), '5 one way');
  // Not more than fit side by side, whatever the map says.
  assert.equal(n({ lanes: '6' }, 10), '3');
  assert.equal(n({ lanes: 'viele' }, 10), '2');
  assert.equal(linesOf({ highway: 'primary', lanes: '2', oneway: 'yes' }, 7), 2 | LINES.ONE_WAY);
});

test('the lines stop where another main street comes across, with a bar over the lanes of those who wait', () => {
  const [ew, ns] = [{ line: [[-100, 0], [100, 0]], half: 7 }, { line: [[0, -100], [0, 100]], half: 5 }];
  const near = (z, want) => { assert.equal(z.length, want.length, JSON.stringify(z)); z.forEach(([a, b], i) => assert.ok(Math.abs(a - want[i][0]) < 0.1 && Math.abs(b - want[i][1]) < 0.1, JSON.stringify(z))); };
  const zones = crossings([ew, ns]);
  near(zones[0], [[93, 107]]);
  near(zones[1], [[91, 109]]);
  // One that ends there breaks the lines of the other as well, and its own up to its end.
  const [a, b] = crossings([ew, { line: [[0, 80], [0, 0]], half: 5 }]);
  near(a, [[93, 107]]);
  near(b, [[71, 80]]);
  // A bend between two pieces of a street is none, one with a third street at it is.
  const bend = [{ line: [[-100, 0], [0, 0]], half: 5 }, { line: [[0, 0], [60, 60]], half: 5 }];
  assert.deepEqual(crossings(bend), [[], []]);
  assert.ok(crossings([...bend, { line: [[0, 0], [0, -80]], half: 5 }]).every((z) => z.length === 1));
  // The two carriageways of an avenue go side by side.
  assert.deepEqual(crossings([{ line: [[-100, 0], [100, 0]], half: 5 }, { line: [[-100, 6], [100, 6]], half: 5 }]), [[], []]);
  // Two crossings close together have nothing painted between them.
  near(crossings([ew, { line: [[-10, -50], [-10, 50]], half: 5 }, { line: [[14, -50], [14, 50]], half: 5 }])[0], [[83, 121]]);
  // Whoever goes along it drives on the right of it and comes to the near end, the others to the far one.
  const said = 4, R = LINES.STOP_RIGHT, L = LINES.STOP_LEFT, one = LINES.ONE_WAY;
  assert.deepEqual(stretches(said, [[93, 107]], ew.line), [[0, said], [92.5, said | R], [93, 0], [107, said | L], [107.5, said]]);
  assert.deepEqual(stretches(said | one, [[93, 107]], ew.line), [[0, said | one], [92.5, said | one | R | L], [93, 0], [107, said | one]]);
  assert.deepEqual(stretches(said, [[0, 9]], ew.line), [[0, 0], [9, said | L], [9.5, said]]);
  assert.deepEqual(stretches(said, [[180, 200]], ew.line), [[0, said], [179.5, said | R], [180, 0]]);
  assert.deepEqual(stretches(said, [], ew.line), [[0, said]]);
});

/** The metres of chart there are at most on a metre of a triangle, across and along. */
const drawnOut = (t) => {
  const [a, b, c] = t, e = [b.x - a.x, b.y - a.y, b.z - a.z], f = [c.x - a.x, c.y - a.y, c.z - a.z], dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const ee = dot(e, e), ff = dot(f, f), ef = dot(e, f), d = ee * ff - ef * ef;
  if (d < 1e-4) return 0;
  return Math.max(...['u', 'v'].map((k) => { const p = b[k] - a[k], q = c[k] - a[k]; return Math.sqrt(Math.max(0, (p * p * ff - 2 * p * q * ef + q * q * ee) / d)); }));
};
const packed = (mesh, size) => {
  const world = { minX: 0, minZ: 0, maxX: size, maxZ: size, width: size, depth: size };
  const { tiles, buffer } = tileAndPack(mesh, [], [], world, { height: flat }, { data: new Uint8Array(16), step: size / 4, nx: 4, nz: 4 });
  const v = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength), out = [];
  for (const t of tiles.filter(Boolean)) {
    const at = (i) => { const o = t.vOff + (t.i32 ? v.getUint32(t.iOff + i * 4, true) : v.getUint16(t.iOff + i * 2, true)) * VERTEX_STRIDE; return { x: v.getInt16(o, true) / POS_SCALE + t.tx * 100, y: v.getInt16(o + 2, true) / POS_SCALE, z: v.getInt16(o + 4, true) / POS_SCALE + t.tz * 100, u: v.getInt16(o + 10, true) / UV_SCALE, v: v.getInt16(o + 12, true) / UV_SCALE, seed: v.getUint8(o + 15), flags: v.getUint8(o + 17) }; };
    for (let i = 0; i < t.iCount; i += 3) out.push([at(i), at(i + 1), at(i + 2)]);
  }
  return { tris: out, tiles, buffer };
};

test('a chart starts over every two kilometres and at nought, and no triangle is torn by it', () => {
  assert.equal(onChart(3), 3 * UV_SCALE);
  assert.equal(onChart(-1.5), -1.5 * UV_SCALE, 'below nought it is below nought');
  assert.equal(onChart(2048 + 7), 7 * UV_SCALE);
  assert.equal(onChart(1024), -1024 * UV_SCALE);
  assert.equal(onChart(1023.99), 32767, 'and it does not run over');
  assert.ok(torn(1020, 1030, 1021) && torn(-1030, -1020, -1020) && !torn(-2, 3, 0) && !torn(1030, 1040, 2000));
  // Walls whose foot is under the ground and whose chart is a long way off, and a
  // street that is longer than what can be written down.
  const mesh = new Mesh();
  const wall = (x, u0, v0) => { const c = [[0, 0], [8, 0], [8, 5], [0, 5]].map(([a, b]) => mesh.vertex(x + a, b, 40, 0, 0, 1, u0 + a, v0 + b, MAT.SANDSTONE)); mesh.quad(...c); };
  wall(10, -3, -1.6); wall(30, 1020, 0); wall(50, -1030, 1022); wall(70, 5000, -3075);
  ribbon(mesh, [[3, 60], [2350, 60]], 7, MAT.ASPHALT, flat, { paint: [[0, 4]] });
  const { tris } = packed(mesh, 2400);
  assert.ok(tris.length > 180, `${tris.length}`);
  for (const t of tris) assert.ok(drawnOut(t) < 1.02, `${drawnOut(t).toFixed(1)} m of chart on a metre at ${t[0].x} ${t[0].z}`);
  // Across it a street says how far one is from its middle, all along, and along
  // it the dashes of nine metres go on as they began.
  for (const t of tris.filter((t) => t[0].flags & FACADE_FLAG.PAINTED)) for (const c of t) {
    assert.ok(Math.abs(Math.abs(c.u) - Math.abs(c.z - 60)) < 0.05, `${c.u} at ${c.z}`);
    const off = (((c.v - (c.x - 3)) % 9) + 13.5) % 9 - 4.5;
    assert.ok(Math.abs(off) < 0.06, `${off} m out of step at ${c.x}`);
  }
});

test('the middle of a street is its middle where it bends as well', () => {
  const mesh = new Mesh(), line = [[0, 0], [30, 4], [48, 22], [52, 60]];
  ribbon(mesh, line, 7, MAT.ASPHALT, flat, { paint: [[0, 2]] });
  const all = triangles(mesh);
  for (let i = 1; i < line.length; i++) for (const t of [0.1, 0.35, 0.6, 0.9]) {
    const x = line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t, z = line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t;
    const on = all.map((t) => [t, within(t, x, z, 1e-4)]).filter(([, k]) => k);
    assert.ok(on.length);
    for (const [tri, k] of on) assert.ok(Math.abs(tri.reduce((n, c, j) => n + c.u * k[j], 0)) < 0.01, `the line is ${tri.reduce((n, c, j) => n + c.u * k[j], 0)} m off at ${x} ${z}`);
  }
  // One without lanes has no need of that.
  const plain = new Mesh();
  ribbon(plain, line, 7, MAT.ASPHALT, flat, {});
  assert.ok(plain.triangleCount < mesh.triangleCount && plain.flags.every((f) => !(f & FACADE_FLAG.PAINTED)));
});

test('a byte lies on the metres it was meant for, and the storeys of the ground stay nought', () => {
  // What burns the street is written there: src/game/bake and the shader's vBurnt.
  const mesh = new Mesh();
  ribbon(mesh, [[0, 0], [100, 0]], 5, MAT.ASPHALT, flat, { paint: [[0, 2], [42.5, 34], [43, 0], [61, 66], [61.5, 2]] });
  assert.ok(mesh.levels.every((l) => l === 0));
  const at = (x) => { const t = triangles(mesh).find((t) => within(t, x, 1.3)); assert.ok(t.every((c) => c.seed === t[0].seed)); return t[0].seed; };
  assert.deepEqual([1, 42.4, 42.7, 43.1, 50, 60.9, 61.2, 61.6, 99].map(at), [2, 2, 34, 0, 0, 0, 66, 2, 2]);
});

test('from afar no street gets the chart of another', () => {
  // Three that end at one place, with the same byte: their corners there are in one cell.
  const mesh = new Mesh(), o = { paint: [[0, 2]] };
  ribbon(mesh, [[50, 50], [90, 50]], 5, MAT.ASPHALT, flat, o);
  ribbon(mesh, [[50.3, 50.2], [12, 78]], 5, MAT.ASPHALT, flat, o);
  ribbon(mesh, [[10, 12], [50.1, 49.8]], 5, MAT.ASPHALT, flat, o);
  const { tiles: [t], buffer } = packed(mesh, 100), bytes = buffer.buffer.slice(buffer.byteOffset + t.vOff, buffer.byteOffset + t.vOff + t.vCount * VERTEX_STRIDE);
  const from = buffer.byteOffset + t.iOff, order = t.i32 ? new Uint32Array(buffer.buffer.slice(from, from + t.iCount * 4)) : new Uint16Array(buffer.buffer.slice(from, from + t.iCount * 2));
  const v = new DataView(bytes), at = (i) => { const q = i * VERTEX_STRIDE; return { x: v.getInt16(q, true) / POS_SCALE, y: 0, z: v.getInt16(q + 4, true) / POS_SCALE, u: v.getInt16(q + 10, true) / UV_SCALE, v: v.getInt16(q + 12, true) / UV_SCALE }; };
  for (const wide of [0.3, 0.8, 2]) {
    const list = afar(bytes, order, wide);
    assert.ok(list.length >= 12);
    for (let i = 0; i < list.length; i += 3) { const by = drawnOut([at(list[i]), at(list[i + 1]), at(list[i + 2])]); assert.ok(by < 1.35, `cells of ${wide} m: ${by.toFixed(2)} m of chart on a metre`); }
  }
});
