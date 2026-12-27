// The bodies of the cars: src/render/coach.js, looked at from outside the way
// the card does it, and what the shader is told about them.

import test from 'node:test';
import assert from 'node:assert/strict';

import { coach, line, outline, drawn, formOf, platesOf, NETS, PANEL, COACH_CORNER, COACH_REACH, COACH_ALONG } from '../../src/render/coach.js';
import { COACHES, hullOf } from '../../src/game/coaches.js';
import { CARS_VS, CARS_FS } from '../../src/shaders/cars.js';

const SORTS = Object.keys(COACHES), made = new Map();
const LEVELS = NETS.map((_, i) => i);

/** A net as the card has it: places, ways it faces, what it belongs to and where on that, in metres. */
function net(name, level) {
  const id = name + level;
  if (made.has(id)) return made.get(id);
  const b = coach(name, level), s = new Int16Array(b.corners), u = new Uint32Array(b.corners), n = b.points;
  const at = new Float32Array(n * 3), face = new Float32Array(n * 3), on = new Float32Array(n * 2), part = new Uint8Array(n), wheel = new Uint8Array(n);
  const ten = (v) => ((v << 22) >> 22) / 511;
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) { at[i * 3 + k] = s[i * 8 + k] / 32767 * COACH_REACH; face[i * 3 + k] = ten(u[i * 4 + 2] >>> (k * 10)); }
    on[i * 2] = s[i * 8 + 6] / 32767 * COACH_ALONG; on[i * 2 + 1] = s[i * 8 + 7] / 32767 * COACH_ALONG;
    part[i] = s[i * 8 + 3] & 31; wheel[i] = s[i * 8 + 3] >> 5;
  }
  const m = { ...b, at, face, on, part, wheel, taxi: true };
  made.set(id, m);
  return m;
}

const unit = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * A picture without a card: what is nearest to somebody who looks that way from
 * far off, a pixel every so many metres, and whether it is the inside of something.
 */
function look(m, way, px = 0.012, skip = () => false) {
  const w = unit(way), right = unit(Math.abs(w[1]) > 0.99 ? [1, 0, 0] : cross(w, [0, 1, 0])), up = cross(right, w), size = 3.2;
  const n = Math.ceil(2 * size / px), far = new Float32Array(n * n).fill(1e9), inside = new Uint8Array(n * n), who = new Int32Array(n * n).fill(-1);
  const X = new Float32Array(m.points), Y = new Float32Array(m.points), Z = new Float32Array(m.points);
  for (let i = 0; i < m.points; i++) {
    const p = [m.at[i * 3], m.at[i * 3 + 1] - 0.8, m.at[i * 3 + 2]];
    X[i] = (dot(p, right) + size) / px; Y[i] = (dot(p, up) + size) / px; Z[i] = dot(p, w);
  }
  for (let t = 0; t < m.count; t += 3) {
    const i = m.order[t], j = m.order[t + 1], k = m.order[t + 2];
    if (skip(m.part[i])) continue;
    const ax = X[i], ay = Y[i], bx = X[j], by = Y[j], cx = X[k], cy = Y[k], den = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(den) < 1e-9) continue;
    for (let y = Math.ceil(Math.min(ay, by, cy)); y <= Math.max(ay, by, cy); y++) for (let x = Math.ceil(Math.min(ax, bx, cx)); x <= Math.max(ax, bx, cx); x++) {
      const a = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / den, b = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / den, c = 1 - a - b;
      if (a < 0 || b < 0 || c < 0) continue;
      const z = a * Z[i] + b * Z[j] + c * Z[k], o = y * n + x;
      if (z < far[o]) { far[o] = z; inside[o] = den > 0 ? 0 : 1; who[o] = t; }
    }
  }
  return { n, far, inside, who, px, right, up, w };
}
const WAYS = { ahead: [0, 0, 1], behind: [0, 0, -1], right: [-1, 0, 0], left: [1, 0, 0], above: [0, -1, 0], corner: [-1, -0.35, 1.2], other: [0.8, -0.2, -1] };

test('a line goes through its points and never past them', () => {
  const points = [[0, 1], [1, 1.5], [2, 1.5], [3, 0.2], [5, 0.9]], f = line(points);
  for (const [x, y] of points) assert.ok(Math.abs(f(x) - y) < 1e-9);
  for (let i = 0; i + 1 < points.length; i++) {
    const [x0, y0] = points[i], [x1, y1] = points[i + 1];
    let was = y0;
    for (let k = 1; k <= 40; k++) {
      const y = f(x0 + (x1 - x0) * k / 40);
      assert.ok(y1 >= y0 ? y >= was - 1e-9 && y <= y1 + 1e-9 : y <= was + 1e-9 && y >= y1 - 1e-9, `at ${x0} and on it swings to ${y}`);
      was = y;
    }
  }
  assert.equal(f(-3), 1); assert.equal(f(9), 0.9);
});

test('half a car from above is as long and as wide as it says, and one finds one\'s way round it', () => {
  const o = outline(0.2, 4.4, 0.9, 2.2, 4.6, 6.2);
  assert.deepEqual([o.at(0).x, o.at(0).z, o.at(o.long).z].map((v) => +v.toFixed(6)), [0, 0.2, 4.4]);
  let wide = 0, was = o.at(0).z;
  for (let i = 0; i <= 200; i++) {
    const p = o.long * i / 200, q = o.at(p);
    wide = Math.max(wide, q.x);
    assert.ok(q.z >= was - 1e-9, 'never back again'); was = q.z;
    assert.ok(Math.abs(Math.hypot(q.nx, q.nz) - 1) < 1e-9);
    // Round the ends a place is not to be found by how far back it is, all the ends being about as far.
    if (q.z > 0.3 && q.z < 4.3) assert.ok(Math.abs(o.find(q.z) - p) < 0.01, `${o.find(q.z)} for ${p}`);
  }
  assert.ok(Math.abs(wide - 0.9) < 1e-3);
});

test('every net is as fine as it is meant to be, and no corner of it points at nothing', () => {
  const most = [11500, 5300, 1050, 190];
  for (const name of SORTS) for (const level of LEVELS) {
    const m = net(name, level), what = `${name} ${level}`;
    assert.ok(m.points < 65536, what);
    assert.equal(m.corners.byteLength, m.points * COACH_CORNER, what);
    assert.equal(m.count % 3, 0, what);
    assert.ok(m.count / 3 <= most[level] && m.count / 3 > most[level] * 0.55, `${what} has ${m.count / 3} triangles`);
    const used = new Set(m.order);
    for (const i of used) assert.ok(i < m.points, what);
    for (const i of used) {
      const l = Math.hypot(m.face[i * 3], m.face[i * 3 + 1], m.face[i * 3 + 2]);
      assert.ok(l > 0.98 && l < 1.02, `${what}: a corner faces ${l.toFixed(3)} long`);
      assert.ok(m.part[i] <= PANEL.HANDLE && m.wheel[i] <= 4, what);
    }
  }
});

test('from no side does one look into a car but through a wheel arch', () => {
  for (const name of SORTS) for (const level of LEVELS) for (const [side, way] of Object.entries(WAYS)) {
    const m = net(name, level), s = look(m, way, level < 2 ? 0.012 : 0.02), wrong = {};
    let all = 0, bad = 0, holes = 0;
    for (let y = 3; y < s.n - 3; y++) for (let x = 3; x < s.n - 3; x++) {
      const o = y * s.n + x;
      if (s.who[o] < 0) {
        // Nothing there, with bodywork right next to it all round: a pinhole.
        // Between a rail and the roof, or a mirror and the door, there is one looks through.
        if ([o - 2, o + 2, o - 2 * s.n, o + 2 * s.n].every((q) => s.who[q] >= 0 && m.part[m.order[s.who[q]]] <= PANEL.UNDER)) holes++;
        continue;
      }
      all++;
      if (s.inside[o]) { bad++; const p = m.part[m.order[s.who[o]]]; wrong[p] = (wrong[p] || 0) + 1; }
    }
    assert.ok(all > 3000, `${name} ${level} is seen from ${side}`);
    assert.ok(bad / all < [0.005, 0.005, 0.004, 0.009][level], `${name} ${level} from ${side}: ${(bad / all * 100).toFixed(2)} % is the inside, by part ${JSON.stringify(wrong)}`);
    assert.equal(holes, 0, `${name} ${level} from ${side} has ${holes} pinholes`);
  }
});

test('what a corner says about the way it faces is the way the net faces there', () => {
  for (const name of SORTS) for (const level of [0, 1]) {
    const m = net(name, level);
    let area = 0, off = 0;
    for (let t = 0; t < m.count; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => { const i = m.order[t + k]; return [m.at[i * 3], m.at[i * 3 + 1], m.at[i * 3 + 2]]; });
      if (m.part[m.order[t]] > PANEL.ROOF) continue;
      const g = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]), l = Math.hypot(...g);
      if (l < 1e-7) continue;
      for (let k = 0; k < 3; k++) {
        const i = m.order[t + k], q = (g[0] * m.face[i * 3] + g[1] * m.face[i * 3 + 1] + g[2] * m.face[i * 3 + 2]) / l;
        area += l; if (q < 0.8) off += l;
      }
    }
    assert.ok(off / area < [0.012, 0.03][level], `${name} ${level}: ${(off / area * 100).toFixed(1)} % of it is lit as if it faced elsewhere`);
  }
});

test('it stands on four wheels, is as long, as wide and as high as its sort, and fits the box the game has for it', () => {
  for (const name of SORTS) for (const level of LEVELS) {
    const m = net(name, level), c = COACHES[name], H = hullOf(name), what = `${name} ${level}`;
    const lo = [9, 9, 9], hi = [-9, -9, -9], wheels = [1, 2, 3, 4].map(() => ({ lo: [9, 9, 9], hi: [-9, -9, -9] }));
    for (const i of new Set(m.order)) {
      const p = [m.at[i * 3], m.at[i * 3 + 1], m.at[i * 3 + 2]], w = m.wheel[i];
      if (w) for (let k = 0; k < 3; k++) { wheels[w - 1].lo[k] = Math.min(wheels[w - 1].lo[k], p[k]); wheels[w - 1].hi[k] = Math.max(wheels[w - 1].hi[k], p[k]); }
      if (w || ![PANEL.SKIN, PANEL.DECK, PANEL.CABIN, PANEL.ROOF].includes(m.part[i])) continue;
      for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
    }
    const near = (a, b, by, say) => assert.ok(Math.abs(a - b) < by, `${what}: ${say} is ${a.toFixed(3)} and not ${b.toFixed(3)}`);
    // The coarsest has no corner where the nose is furthest out, only over that and under it.
    near(hi[2] - lo[2], c.L, level < 3 ? 0.03 : 0.16, 'its length');
    near(hi[0] - lo[0], c.W, level < 3 ? 0.06 : 0.12, 'its width');
    near(hi[1], c.H, level < 3 ? 0.045 : 0.09, 'its height');
    assert.deepEqual([H.L, H.W, H.H], [c.L, c.W, c.H]);
    // One and two are in front and steer, the odd ones are on the right.
    wheels.forEach((w, i) => {
      const side = i % 2 ? -1 : 1, z = c.nose_ - c.L / 2 + (i > 1 ? c.base : 0);
      near(w.lo[1], 0, level < 3 ? 0.012 : 0.06, `how high wheel ${i + 1} hangs`);
      if (level < 3) near(w.hi[1], 2 * c.tyre[0], 0.012, 'how high it is');
      near((w.lo[2] + w.hi[2]) / 2, z, 0.01, 'where its axle is');
      assert.ok(Math.sign(w.lo[0]) === side && Math.sign(w.hi[0]) === side, `${what}: wheel ${i + 1} is on its own side`);
      // Its outer side is flush with the car, a finger in or out.
      const out = side > 0 ? w.hi[0] : -w.lo[0];
      assert.ok(out > c.W / 2 - 0.09 && out < c.W / 2 + 0.02, `${what}: a wheel ends at ${out.toFixed(3)} of ${c.W / 2}`);
    });
  }
});

test('one can read the plates and a taxi\'s sign, from in front and from behind', () => {
  for (const name of SORTS) for (const level of [0, 1, 2]) {
    const m = net(name, level), read = { [PANEL.PLATE]: 0, [PANEL.SIGN]: 0 };
    if (NETS[level].ring < 3) read[PANEL.PLATE] = -1;
    for (const way of ['ahead', 'behind']) {
      const s = look(m, WAYS[way], 0.012), seen = { [PANEL.PLATE]: 0, [PANEL.SIGN]: 0 };
      for (let o = 0; o < s.who.length; o++) {
        const t = s.who[o], kind = t < 0 ? -1 : m.part[m.order[t]];
        if (!(kind in seen) || m.on[m.order[t] * 2] < -0.5) continue;
        seen[kind]++;
        // Which way u and v grow in the picture: to the right, and up.
        const q = [0, 1, 2].map((k) => { const i = m.order[t + k], p = [m.at[i * 3], m.at[i * 3 + 1], m.at[i * 3 + 2]]; return [dot(p, s.right), dot(p, s.up), m.on[i * 2], m.on[i * 2 + 1]]; });
        const e = [q[1][0] - q[0][0], q[1][1] - q[0][1]], f = [q[2][0] - q[0][0], q[2][1] - q[0][1]], d = e[0] * f[1] - e[1] * f[0];
        const g = (k) => [((q[1][k] - q[0][k]) * f[1] - (q[2][k] - q[0][k]) * e[1]) / d, ((q[2][k] - q[0][k]) * e[0] - (q[1][k] - q[0][k]) * f[0]) / d];
        const [ux, uy] = g(2), [vx, vy] = g(3);
        assert.ok(ux > 0 && Math.abs(uy) < 0.25 * ux + 0.3 && vy > 0 && Math.abs(vx) < 0.25 * vy, `${name} ${level} from ${way}: part ${kind} is written ${ux.toFixed(2)},${uy.toFixed(2)} / ${vx.toFixed(2)},${vy.toFixed(2)}`);
      }
      for (const k of Object.keys(seen)) if (read[k] >= 0) { assert.ok(seen[k] > 150, `${name} ${level} from ${way}: ${seen[k]} pixels of part ${k}`); read[k]++; }
    }
  }
  // 520 by 110 millimetres, in the bumper in front and on what opens behind.
  const [front, rear] = platesOf(drawn('compact'));
  assert.ok(front.z < 0.1 && rear.z > COACHES.compact.L - 0.2 && front.y < rear.y);
});

test('the page of numbers the shader paints by says where things are on the net', () => {
  const lines = +/uniform vec4 uForm\[(\d+)\]/.exec(CARS_FS)[1];
  assert.equal(+/uniform vec4 uForm\[(\d+)\]/.exec(CARS_VS)[1], lines);
  for (const name of SORTS) {
    const f = formOf(name), c = COACHES[name], h = c.L / 2, d = drawn(name);
    assert.equal(f.length, lines * 4, name);
    for (const v of f) assert.ok(Number.isFinite(v), name);
    const at = (i, k) => f[i * 4 + k];
    assert.ok(Math.abs(at(0, 0) - h) < 1e-6 && Math.abs(at(0, 1) - c.W / 2) < 1e-6);
    assert.ok(Math.abs(at(1, 0) - (c.nose_ - h)) < 1e-6 && Math.abs(at(1, 1) - (c.nose_ + c.base - h)) < 1e-6 && Math.abs(at(1, 2) - c.tyre[0]) < 1e-6);
    // The doors one after the other, with the wheels where they belong.
    assert.ok(at(2, 0) < at(2, 1) && at(2, 1) < at(2, 2), `${name}: its doors`);
    // The panes one after the other round the cabin, and the last within it.
    const panes = [at(3, 0), at(3, 1), at(3, 2), at(3, 3), at(4, 0), at(4, 1), at(4, 2), at(4, 3)];
    panes.forEach((p, i) => assert.ok(i === 0 || p > panes[i - 1], `${name}: pane ${i} at ${panes.map((v) => v.toFixed(2))}`));
    assert.ok(panes[7] < d.belt.long, name);
    // The dashboard is in front of the seats and they are in front of those behind.
    assert.ok(at(10, 0) < at(10, 2) && at(10, 2) < at(10, 3), `${name}: its seats`);
    // Headlamps and tail lamps are on the skin, over the bumpers and under the edge.
    for (const [q, z] of [[5, 0.2], [6, c.L - 0.2]]) assert.ok(at(q, 1) > 0.45 && at(q, 1) + at(q, 3) < d.edge(z) + 0.02, `${name}: a lamp at ${at(q, 1)} and the edge at ${d.edge(z)}`);
  }
});
