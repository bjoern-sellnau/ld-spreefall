// Fewer triangles for the same shape.
//
// A horse is sculpted with a net fine enough for its fetlocks, and then its
// flank is made of a thousand triangles that all say the same thing. This
// takes an edge at a time out of such a net, always the one whose going moves
// the surface least, until there are as few triangles as were asked for: a
// flank ends up with forty of them and a leg keeps its own.
//
// How much an edge matters is the squared distance to the planes of all the
// triangles that ever met there, added up in ten numbers a corner (Garland and
// Heckbert, Surface Simplification Using Quadric Error Metrics, 1997).

/** A pile that always has the least on top. */
class Pile {
  constructor() { this.cost = []; this.what = []; }

  get size() { return this.cost.length; }

  push(cost, what) {
    const c = this.cost, w = this.what;
    let i = c.length;
    c.push(cost); w.push(what);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (c[p] <= cost) break;
      c[i] = c[p]; w[i] = w[p]; i = p;
    }
    c[i] = cost; w[i] = what;
  }

  pop() {
    const c = this.cost, w = this.what, top = w[0], cost = c.pop(), what = w.pop(), n = c.length;
    if (n) {
      let i = 0;
      for (;;) {
        let k = i * 2 + 1;
        if (k >= n) break;
        if (k + 1 < n && c[k + 1] < c[k]) k++;
        if (c[k] >= cost) break;
        c[i] = c[k]; w[i] = w[k]; i = k;
      }
      c[i] = cost; w[i] = what;
    }
    return top;
  }
}

/** What it costs to be at a place, by the ten numbers of a corner. */
const costAt = (Q, o, x, y, z) => Q[o] * x * x + 2 * Q[o + 1] * x * y + 2 * Q[o + 2] * x * z + 2 * Q[o + 3] * x
  + Q[o + 4] * y * y + 2 * Q[o + 5] * y * z + 2 * Q[o + 6] * y
  + Q[o + 7] * z * z + 2 * Q[o + 8] * z + Q[o + 9];

/**
 * @param {{v:number[], i:number[]}} net corners, and three to a triangle
 * @param {number} to how many triangles are wanted
 * @param {object} o `rim`: how hard an open edge is held where it is;
 *   `within`: how far off, in metres, the surface may move at most
 * @returns {{v:number[], i:number[]}}
 */
export function thin(net, to, o = {}) {
  const rim = o.rim ?? 40, most = o.within ? o.within * o.within : Infinity;
  const n = net.v.length / 3, v = Float64Array.from(net.v);
  const tri = Int32Array.from(net.i), T = tri.length / 3;
  const Q = new Float64Array(n * 10), W = new Float64Array(n);
  const on = Array.from({ length: n }, () => []);
  const dead = new Uint8Array(T), gone = new Uint8Array(n), turn = new Uint32Array(n);
  let left = 0;

  const plane = (a, x, y, z, d, w) => {
    const q = a * 10;
    Q[q] += w * x * x; Q[q + 1] += w * x * y; Q[q + 2] += w * x * z; Q[q + 3] += w * x * d;
    Q[q + 4] += w * y * y; Q[q + 5] += w * y * z; Q[q + 6] += w * y * d;
    Q[q + 7] += w * z * z; Q[q + 8] += w * z * d; Q[q + 9] += w * d * d;
  };
  const cross = (a, b, c) => {
    const ux = v[b * 3] - v[a * 3], uy = v[b * 3 + 1] - v[a * 3 + 1], uz = v[b * 3 + 2] - v[a * 3 + 2];
    const wx = v[c * 3] - v[a * 3], wy = v[c * 3 + 1] - v[a * 3 + 1], wz = v[c * 3 + 2] - v[a * 3 + 2];
    return [uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx];
  };

  const edges = new Map();
  for (let t = 0; t < T; t++) {
    const a = tri[t * 3], b = tri[t * 3 + 1], c = tri[t * 3 + 2];
    if (a === b || b === c || c === a) { dead[t] = 1; continue; }
    const m = cross(a, b, c), l = Math.hypot(...m);
    left++;
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      const key = Math.min(p, q) * n + Math.max(p, q);
      const e = edges.get(key);
      if (e) e.push(t); else edges.set(key, [t]);
    }
    on[a].push(t); on[b].push(t); on[c].push(t);
    if (l < 1e-12) continue;
    const x = m[0] / l, y = m[1] / l, z = m[2] / l, d = -(x * v[a * 3] + y * v[a * 3 + 1] + z * v[a * 3 + 2]);
    for (const k of [a, b, c]) { plane(k, x, y, z, d, l); W[k] += l; }
  }
  // An edge with nothing on its other side: a wall across it holds it there.
  for (const [key, list] of edges) {
    if (list.length !== 1) continue;
    const p = Math.floor(key / n), q = key % n, t = list[0];
    const m = cross(tri[t * 3], tri[t * 3 + 1], tri[t * 3 + 2]);
    const ex = v[q * 3] - v[p * 3], ey = v[q * 3 + 1] - v[p * 3 + 1], ez = v[q * 3 + 2] - v[p * 3 + 2];
    let x = ey * m[2] - ez * m[1], y = ez * m[0] - ex * m[2], z = ex * m[1] - ey * m[0];
    const l = Math.hypot(x, y, z);
    if (l < 1e-12) continue;
    x /= l; y /= l; z /= l;
    const d = -(x * v[p * 3] + y * v[p * 3 + 1] + z * v[p * 3 + 2]), w = rim * (ex * ex + ey * ey + ez * ez);
    plane(p, x, y, z, d, w); plane(q, x, y, z, d, w);
  }

  const pile = new Pile(), S = new Float64Array(10);
  const offer = (a, b) => {
    for (let k = 0; k < 10; k++) S[k] = Q[a * 10 + k] + Q[b * 10 + k];
    // Where the two would do least harm as one.
    const [xx, xy, xz, xd, yy, yz, yd, zz, zd] = S;
    const det = xx * (yy * zz - yz * yz) - xy * (xy * zz - yz * xz) + xz * (xy * yz - yy * xz);
    const mx = (v[a * 3] + v[b * 3]) / 2, my = (v[a * 3 + 1] + v[b * 3 + 1]) / 2, mz = (v[a * 3 + 2] + v[b * 3 + 2]) / 2;
    const l2 = (v[a * 3] - v[b * 3]) ** 2 + (v[a * 3 + 1] - v[b * 3 + 1]) ** 2 + (v[a * 3 + 2] - v[b * 3 + 2]) ** 2;
    let x = mx, y = my, z = mz, cost = Infinity;
    const size = (xx + yy + zz) / 3;
    if (Math.abs(det) > size * size * size * 1e-4) {
      const px = (-xd * (yy * zz - yz * yz) + yd * (xy * zz - xz * yz) - zd * (xy * yz - xz * yy)) / det;
      const py = (xd * (xy * zz - yz * xz) - yd * (xx * zz - xz * xz) + zd * (xx * yz - xz * xy)) / det;
      const pz = (-xd * (xy * yz - yy * xz) + yd * (xx * yz - xy * xz) - zd * (xx * yy - xy * xy)) / det;
      if ((px - mx) ** 2 + (py - my) ** 2 + (pz - mz) ** 2 < l2 * 2.25) { x = px; y = py; z = pz; cost = costAt(S, 0, x, y, z); }
    }
    if (cost === Infinity) {
      for (const [px, py, pz] of [[mx, my, mz], [v[a * 3], v[a * 3 + 1], v[a * 3 + 2]], [v[b * 3], v[b * 3 + 1], v[b * 3 + 2]]]) {
        const c = costAt(S, 0, px, py, pz);
        if (c < cost - 1e-15) { cost = c; x = px; y = py; z = pz; }
      }
    }
    // Of two that cost nothing, the shorter: or a flat field ends in splinters.
    pile.push(Math.max(0, cost) + l2 * (W[a] + W[b]) * 1e-5, [a, b, turn[a], turn[b], x, y, z, cost / Math.max(1e-12, W[a] + W[b])]);
  };
  for (const key of edges.keys()) offer(Math.floor(key / n), key % n);

  const round = (a) => {
    const s = new Set();
    for (const t of on[a]) if (!dead[t]) for (let k = 0; k < 3; k++) if (tri[t * 3 + k] !== a) s.add(tri[t * 3 + k]);
    return s;
  };
  while (left > to && pile.size) {
    const [a, b, ta, tb, x, y, z, off] = pile.pop();
    if (gone[a] || gone[b] || turn[a] !== ta || turn[b] !== tb || off > most) continue;
    // Joined anywhere but along what the two share, it would pinch.
    const ra = round(a), rb = round(b);
    let shared = 0, both = 0;
    for (const k of ra) if (rb.has(k)) shared++;
    for (const t of on[a]) if (!dead[t] && (tri[t * 3] === b || tri[t * 3 + 1] === b || tri[t * 3 + 2] === b)) both++;
    if (shared !== both || !both) continue;
    // And nothing round it may turn over or be drawn out to a thread.
    let good = true;
    for (const [c, other] of [[a, b], [b, a]]) {
      for (const t of on[c]) {
        if (dead[t]) continue;
        const i = tri[t * 3], j = tri[t * 3 + 1], k = tri[t * 3 + 2];
        if (i === other || j === other || k === other) continue;
        const was = cross(i, j, k), sx = v[c * 3], sy = v[c * 3 + 1], sz = v[c * 3 + 2];
        v[c * 3] = x; v[c * 3 + 1] = y; v[c * 3 + 2] = z;
        const now = cross(i, j, k);
        v[c * 3] = sx; v[c * 3 + 1] = sy; v[c * 3 + 2] = sz;
        const l0 = Math.hypot(...was), l1 = Math.hypot(...now);
        if (l1 < 1e-10 || was[0] * now[0] + was[1] * now[1] + was[2] * now[2] < 0.25 * l0 * l1) { good = false; break; }
      }
      if (!good) break;
    }
    if (!good) continue;
    v[a * 3] = x; v[a * 3 + 1] = y; v[a * 3 + 2] = z;
    for (let k = 0; k < 10; k++) Q[a * 10 + k] += Q[b * 10 + k];
    W[a] += W[b];
    gone[b] = 1;
    for (const t of on[b]) {
      if (dead[t]) continue;
      let had = false;
      for (let k = 0; k < 3; k++) if (tri[t * 3 + k] === a) had = true;
      if (had) { dead[t] = 1; left--; continue; }
      for (let k = 0; k < 3; k++) if (tri[t * 3 + k] === b) tri[t * 3 + k] = a;
      on[a].push(t);
    }
    on[a] = on[a].filter((t) => !dead[t]);
    on[b] = [];
    turn[a]++;
    for (const k of round(a)) offer(a, k);
  }

  const at = new Int32Array(n).fill(-1), out = { v: [], i: [] };
  for (let t = 0; t < T; t++) {
    if (dead[t]) continue;
    for (let k = 0; k < 3; k++) {
      const a = tri[t * 3 + k];
      if (at[a] < 0) { at[a] = out.v.length / 3; out.v.push(v[a * 3], v[a * 3 + 1], v[a * 3 + 2]); }
      out.i.push(at[a]);
    }
  }
  return out;
}
