// What a surface is like up close, for things that have no pictures on them:
// lumps, cells and creases in a solid block of whatever it is, and the way
// light takes a height that is only a number. What you hold is made of this
// (src/shaders/held.js), and so is everybody you meet (src/shaders/people.js).

export const RELIEF = `
float grit(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float lumps(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(grit(i), grit(i + vec3(1.0, 0.0, 0.0)), f.x), mix(grit(i + vec3(0.0, 1.0, 0.0)), grit(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(grit(i + vec3(0.0, 0.0, 1.0)), grit(i + vec3(1.0, 0.0, 1.0)), f.x), mix(grit(i + vec3(0.0, 1.0, 1.0)), grit(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
/** Something grown in cells: how far it is to the edge of the one here. */
float cells(vec3 p) {
  vec3 i = floor(p - 0.5);
  float a = 9.0, b = 9.0;
  for (int k = 0; k < 8; k++) {
    vec3 g = i + vec3(k & 1, (k >> 1) & 1, k >> 2);
    vec3 q = g + 0.5 + (vec3(grit(g), grit(g + 17.3), grit(g + 41.7)) - 0.5) * 0.62 - p;
    float d = dot(q, q);
    if (d < a) { b = a; a = d; } else b = min(b, d);
  }
  return sqrt(b) - sqrt(a);
}
/** A crease: a sharp line where the lumps pass through the middle. */
float crease(vec3 p) { return 1.0 - abs(lumps(p) * 2.0 - 1.0); }
/**
 * The surface as it lies when it is h higher here: out of how that changes
 * from pixel to pixel, the way Mikkelsen found.
 * @param px, py how the place changes from pixel to pixel, in the same axes as n
 * @param most how steep it gets at the most
 */
vec3 raised(vec3 n, float h, vec3 px, vec3 py, float most) {
  float hx = dFdx(h), hy = dFdy(h);
  vec3 r1 = cross(py, n), r2 = cross(n, px);
  float det = dot(px, r1);
  vec3 lean = (hx * r1 + hy * r2) * (det < 0.0 ? -1.0 : 1.0) / max(abs(det), 1e-14);
  float steep = length(lean);
  return normalize(n - lean * min(1.0, most / max(steep, 1e-5)));
}
`;
