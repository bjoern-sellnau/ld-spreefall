// Puts a mesh together out of simple solids: eight numbers a corner, which are
// where it is, which way it faces, which part of the thing it belongs to and
// one more to spare.

/** True when the triangle's own normal agrees with the one it declares. */
function facesForward(a, b, c, n) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const gx = uy * vz - uz * vy, gy = uz * vx - ux * vz, gz = ux * vy - uy * vx;
  return gx * n[0] + gy * n[1] + gz * n[2] >= 0;
}

export class MeshBuild {
  // flag rides along in the second info component. Everything ignores it
  // except the pickups, where it says which parts of the mesh float.
  constructor() { this.v = []; this.i = []; this.n = 0; this.flag = 0; }

  /** A box from its centre, with a part id carried through to the shader. */
  box(cx, cy, cz, w, h, d, part, rotY = 0) {
    const hw = w / 2, hh = h / 2, hd = d / 2;
    const c = Math.cos(rotY), s = Math.sin(rotY);
    const P = (x, y, z) => [cx + x * c - z * s, cy + y, cz + x * s + z * c];
    const N = (x, y, z) => [x * c - z * s, y, x * s + z * c];
    const faces = [
      { n: N(1, 0, 0), p: [P(hw, -hh, -hd), P(hw, -hh, hd), P(hw, hh, hd), P(hw, hh, -hd)] },
      { n: N(-1, 0, 0), p: [P(-hw, -hh, hd), P(-hw, -hh, -hd), P(-hw, hh, -hd), P(-hw, hh, hd)] },
      { n: N(0, 0, 1), p: [P(hw, -hh, hd), P(-hw, -hh, hd), P(-hw, hh, hd), P(hw, hh, hd)] },
      { n: N(0, 0, -1), p: [P(-hw, -hh, -hd), P(hw, -hh, -hd), P(hw, hh, -hd), P(-hw, hh, -hd)] },
      { n: [0, 1, 0], p: [P(-hw, hh, -hd), P(hw, hh, -hd), P(hw, hh, hd), P(-hw, hh, hd)] },
      { n: [0, -1, 0], p: [P(-hw, -hh, hd), P(hw, -hh, hd), P(hw, -hh, -hd), P(-hw, -hh, -hd)] },
    ];
    for (const f of faces) this.quad(f.p, f.n, part);
  }

  // Faces are wound to agree with the normal they declare rather than trusting
  // the order they were written in. Getting this wrong means back face culling
  // eats the whole model, which is a silent and very confusing failure.
  quad(p, n, part) {
    const base = this.n;
    for (const q of p) this.vertex(q, n, part);
    if (facesForward(p[0], p[1], p[2], n)) {
      this.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
    } else {
      this.i.push(base + 2, base + 1, base, base + 3, base + 2, base);
    }
  }

  tri(p, n, part) {
    const base = this.n;
    for (const q of p) this.vertex(q, n, part);
    if (facesForward(p[0], p[1], p[2], n)) this.i.push(base, base + 1, base + 2);
    else this.i.push(base + 2, base + 1, base);
  }

  vertex(p, n, part) {
    this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], part, this.flag);
    this.n++;
  }

  cylinder(cx, cy, cz, rBottom, rTop, h, seg, part, axis = 'y') {
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const at = (c, s, r, t) => (axis === 'y'
        ? [cx + c * r, cy + t, cz + s * r]
        : axis === 'x' ? [cx + t, cy + s * r, cz + c * r]
          : [cx + c * r, cy + s * r, cz + t]);
      const nAt = (c, s) => (axis === 'y' ? [c, 0, s] : axis === 'x' ? [0, s, c] : [c, s, 0]);
      this.quad(
        [at(c0, s0, rBottom, 0), at(c1, s1, rBottom, 0), at(c1, s1, rTop, h), at(c0, s0, rTop, h)],
        nAt((c0 + c1) / 2, (s0 + s1) / 2), part,
      );
    }
    // Caps.
    // An x axis is what a wheel needs: the first wheels here were y
    // cylinders, which is a wheel lying flat on the road like a coin.
    const capN = axis === 'y' ? [0, 1, 0] : axis === 'x' ? [1, 0, 0] : [0, 0, 1];
    for (const [r, t, sign] of [[rTop, h, 1], [rBottom, 0, -1]]) {
      if (r < 0.001) continue;
      for (let i = 0; i < seg; i++) {
        const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
        const at = (a, rr) => (axis === 'y'
          ? [cx + Math.cos(a) * rr, cy + t, cz + Math.sin(a) * rr]
          : axis === 'x' ? [cx + t, cy + Math.sin(a) * rr, cz + Math.cos(a) * rr]
            : [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, cz + t]);
        const centre = axis === 'y' ? [cx, cy + t, cz] : axis === 'x' ? [cx + t, cy, cz] : [cx, cy, cz + t];
        const n = capN.map((c) => c * sign);
        const p = sign > 0 ? [centre, at(a0, r), at(a1, r)] : [centre, at(a1, r), at(a0, r)];
        this.tri(p, n, part);
      }
    }
  }

  icosphere(cx, cy, cz, r, seg, rings, part) {
    for (let j = 0; j < rings; j++) {
      for (let i = 0; i < seg; i++) {
        const at = (ii, jj) => {
          const phi = (jj / rings) * Math.PI - Math.PI / 2;
          const th = (ii / seg) * Math.PI * 2;
          return [
            cx + Math.cos(phi) * Math.cos(th) * r,
            cy + Math.sin(phi) * r,
            cz + Math.cos(phi) * Math.sin(th) * r,
          ];
        };
        const p = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
        const n = p.map((q) => [(q[0] - cx) / r, (q[1] - cy) / r, (q[2] - cz) / r]);
        const base = this.n;
        for (let k = 0; k < 4; k++) this.vertex(p[k], n[k], part);
        if (facesForward(p[0], p[1], p[2], n[0])) {
          this.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
        } else {
          this.i.push(base + 2, base + 1, base, base + 3, base + 2, base);
        }
      }
    }
  }

  /**
   * A flat four cornered panel with a thickness: a wing, a fin, a sloped
   * armour plate. The corners go round the outline in order, the panel is
   * pushed half its thickness either way along its own normal, and the four
   * edges are closed.
   */
  plate(pts, thick, part) {
    const [a, b, c] = pts;
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    n = n.map((k) => k / l);
    const h = thick / 2;
    const top = pts.map((q) => [q[0] + n[0] * h, q[1] + n[1] * h, q[2] + n[2] * h]);
    const bot = pts.map((q) => [q[0] - n[0] * h, q[1] - n[1] * h, q[2] - n[2] * h]);
    this.quad(top, n, part);
    this.quad([bot[3], bot[2], bot[1], bot[0]], n.map((k) => -k), part);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      const e = [pts[j][0] - pts[i][0], pts[j][1] - pts[i][1], pts[j][2] - pts[i][2]];
      let o = [e[1] * n[2] - e[2] * n[1], e[2] * n[0] - e[0] * n[2], e[0] * n[1] - e[1] * n[0]];
      const ol = Math.hypot(o[0], o[1], o[2]) || 1;
      o = o.map((k) => k / ol);
      // Which way is out: away from the middle of the panel.
      const mid = [0, 1, 2].map((k) => (pts[0][k] + pts[1][k] + pts[2][k] + pts[3][k]) / 4);
      const em = [0, 1, 2].map((k) => (pts[i][k] + pts[j][k]) / 2 - mid[k]);
      if (o[0] * em[0] + o[1] * em[1] + o[2] * em[2] < 0) o = o.map((k) => -k);
      this.quad([bot[i], bot[j], top[j], top[i]], o, part);
    }
  }

  /** A flat ring, used for the blurred rotor discs. */
  ring(cx, cy, cz, rInner, rOuter, seg, part) {
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const at = (a, r) => [cx + Math.cos(a) * r, cy, cz + Math.sin(a) * r];
      this.quad([at(a0, rInner), at(a1, rInner), at(a1, rOuter), at(a0, rOuter)], [0, 1, 0], part);
      this.quad([at(a0, rOuter), at(a1, rOuter), at(a1, rInner), at(a0, rInner)], [0, -1, 0], part);
    }
  }
}
