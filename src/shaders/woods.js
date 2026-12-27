// Trees for the second renderer: tufts of leaves on real limbs as far as you
// can tell a tuft, and beyond that pictures of those same trees.
//
// Nothing here has vertices of its own. The trees were grown once on the
// page's side (src/render/next/grow.js) into a table, a tuft or a tube is
// looked up in it by the number of the vertex, and all that is sent per tree
// is what the first renderer sends too: where, how high, and a seed.
//
// The pictures are taken when the renderer starts, of every kind of tree from
// eighteen sides, with the same shaders built once more with BAKE defined.
// What a picture keeps is not a colour but what the light has to know: how
// light the leaf is, how much sky it has over it, whether it is a leaf at
// all, which way it faces and how far in front of the middle of the tree it
// lies. So a tree across the park is lit by the light there is now, throws
// the shade it should into itself, and does not change when you walk up to it.
//
// Where the idea and the numbers are from is in docs/PLAN.md, phase 156.

import { VERSION, CAMERA_BLOCK, NOISE } from './common.js';
import { GBUFFER_OUT } from './gbuffer.js';
import { TREE_FIRE } from './trees.js';
import { TUFTS, LIMB_SIDES, LIMB_RINGS, KINDS } from '../render/next/grow.js';

/** From how many sides a tree is photographed, and from how many heights. */
export const SIDES = 6, HEIGHTS = 3;
/** Those heights, as angles over the ground. */
export const HEIGHT_ANGLES = [0.06, 0.62, 1.30];
/** Half of what a picture shows, in heights of the tree. */
export const SPAN = 0.60;
/** Tufts come first in the stack of small pictures, then two sorts of bark. */
export const BARK_LAYER = 4;

const HEAD = `${VERSION}
precision highp float;
precision highp int;
precision highp sampler2DArray;
${CAMERA_BLOCK}
${NOISE}
`;

// The dither that the looking back takes out again.
const CHANCE = `
float chanceHere(float more) {
  vec2 p = gl_FragCoord.xy + 5.588238 * (mod(uNext.w, 64.0) + more);
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}
`;

// Everything about one tree that comes out of its seed and its place.
const TREE_HERE = `
${TREE_FIRE}
uniform highp sampler2D uGrown;
uniform vec4 uRange;      // x how far off a tree is still made of tufts, y how wide the change over is
#ifndef BAKE
layout(location = 5) in vec4 iPos;    // xyz foot, w height
layout(location = 6) in float iSeed;  // low 7 bits seed, bit 7 a lime
#else
uniform float uKind;
#endif

struct Tree {
  vec3 foot;
  float high, s, turn, wide;
  int kind;
  vec3 fire;    // charred, toppled, burst
  float off;    // how far from the eye
};

Tree treeHere() {
  Tree t;
#ifdef BAKE
  t.foot = vec3(0.0); t.high = 1.0; t.s = 11.0; t.turn = 0.0; t.wide = 1.0; t.kind = int(uKind); t.fire = vec3(0.0); t.off = 0.0;
#else
  t.foot = iPos.xyz;
  t.high = iPos.w;
  t.s = mod(iSeed, 128.0);
  t.turn = hash12(floor(iPos.xz * 8.0) * 0.37) * 6.28318;
  t.wide = mix(0.90, 1.12, hash11(t.s * 0.271 + 1.77));
  float k = hash11(t.s * 0.719 + 0.21);
  t.kind = iSeed >= 128.0 ? (k < 0.5 ? 3 : 4) : int(k * 2.999);
  t.fire = uFireCount > 0 ? treeFireState(t.foot, t.s) : vec3(0.0);
  t.off = distance(t.foot.xz, uCamPos.xz);
#endif
  return t;
}

/** A direction in the tree's own space, out in the world. */
vec3 turned(Tree t, vec3 v) {
  float c = cos(t.turn), s = sin(t.turn);
  return vec3(c * v.x + s * v.z, v.y, c * v.z - s * v.x);
}

/** And a place. */
vec3 standing(Tree t, vec3 p) {
  p.xz *= t.wide;
  return t.foot + turned(t, p) * t.high;
}

/** What the wind does to a place this high up in it. */
vec3 swayed(Tree t, vec3 p, float up) {
#ifdef BAKE
  return p;
#else
  float w = uCamPos.w, k = up * up * (0.06 + 0.34 * uNext.y);
  float a = sin(w * (0.8 + 0.5 * uNext.y) + t.s * 0.7 + t.foot.x * 0.05) + 0.4 * sin(w * 2.1 + t.s * 1.9);
  return p + vec3(a, 0.0, a * 0.6) * k;
#endif
}
`;

// ---------------------------------------------------------------------------
// The tufts.

export const TUFT_VS = `${HEAD}
${TREE_HERE}
uniform mat4 uInto;       // to the light, or to the picture that is being taken
uniform vec4 uFrom;       // which way it is looked at, or in w nought: from the eye

out vec2 vUv;
out vec3 vWorld;
flat out vec3 vNormal;
flat out vec3 vRight;
flat out vec3 vUp;
flat out vec4 vTuft;      // how open, a number of its own, which picture, how light the tree
flat out vec3 vFire;

void main() {
  int i = gl_VertexID / 6, corner = gl_VertexID % 6;
  vec2 c = vec2((corner == 1 || corner == 2 || corner == 4) ? 0.5 : -0.5,
                (corner == 2 || corner == 4 || corner == 5) ? 0.5 : -0.5);
  Tree t = treeHere();
  vec4 a = texelFetch(uGrown, ivec2(i, t.kind * 3), 0);
  vec4 b = texelFetch(uGrown, ivec2(i, t.kind * 3 + 1), 0);
  float own = hash11(float(i) * 0.173 + t.s * 0.31);

  // The further off, the fewer and the larger, so that they cover the same.
  // The last ones a tree has at this distance are on their way in or out.
#ifdef BAKE
  float size = a.w;
#else
  float many = clamp(${TUFTS}.0 * pow(13.0 / max(t.off, 1.0), 1.15), 150.0, ${TUFTS}.0);
  float size = a.w * t.high * pow(${TUFTS}.0 / many, 0.46);
  size *= clamp((many - float(i)) / (many * 0.12), 0.0, 1.0);
  // Where the pictures take over they go one after the other.
  size *= step(smoothstep(uRange.x - uRange.y, uRange.x, t.off), 0.001 + own * 0.998);
  // The fire takes them one by one, and a tree that bursts has none.
  size *= step(t.fire.x * 1.06 - 0.06, own) * (1.0 - t.fire.z);
#endif

  vec3 n = turned(t, b.xyz);
  vec3 at = swayed(t, standing(t, a.xyz), a.y);
#ifndef BAKE
  // A crown you have your head in opens up. On foot that is never; in the
  // cockpit of a Titan it is every tree on Unter den Linden.
  float dy = abs(at.y - uCamPos.y), across = length(at.xz - uCamPos.xz);
  size *= 1.0 - smoothstep(0.0, 0.8, (1.0 - smoothstep(1.6, 3.6, dy)) * (1.0 - smoothstep(4.0, 11.0, across)));
  // Every tuft shivers a little by itself.
  at += n * sin(uCamPos.w * (2.3 + own * 2.0) + own * 40.0) * (0.004 + 0.045 * uNext.y);
#endif

  // Each one turns most of the way towards whoever looks. It never comes
  // round far enough to be seen edge on, and never so far that it spins.
  vec3 to = uFrom.w > 0.5 ? uFrom.xyz : normalize(uCamPos.xyz - at);
  vec3 face = normalize(n * 0.35 + to * 0.65);
  vec3 side = normalize(cross(abs(n.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), n));
  float turn = fract(floor(b.w / 256.0) / 256.0) * 6.28318;
  vec3 hold = side * cos(turn) + cross(n, side) * sin(turn);
  vec3 right = normalize(hold - face * dot(hold, face)), up = cross(face, right);
  vec3 p = at + (right * c.x + up * c.y) * size;
#ifdef DEEP
  // What throws the shadow stands a little behind what gets it, or every
  // tuft would lie half in its own. And it is a little smaller, because the
  // map is not fine enough for the gaps between leaves that the light finds.
  p -= to * size * 0.42 + (right * c.x + up * c.y) * size * 0.22;
#endif
#ifndef BAKE
  if (t.fire.y > 0.0) p = treeTopple(p, t.foot, t.s, t.fire.y);
#endif

  vUv = c + 0.5;
  vWorld = p;
  // Leaves are lit as the ball they sit on, not as the card they are on.
  vNormal = n;
  vRight = right;
  vUp = up;
  vTuft = vec4(mod(b.w, 256.0) / 255.0, own, floor(b.w / 65536.0), hash11(t.s * 1.7));
  vFire = t.fire;
#if defined(BAKE) || defined(DEEP)
  gl_Position = uInto * vec4(p, 1.0);
#else
  gl_Position = uViewProj * vec4(p, 1.0);
#endif
  if (size <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;

// Whether there is a leaf here. A picture of leaves made smaller is a picture
// of ever less leaf, because the holes average in with them, so the further
// down the sizes this looks the more it takes what is left for a leaf.
const LEAF_HERE = `
uniform mediump sampler2DArray uLeaves;
vec4 leafHere(vec2 uv, float layer, float cut) {
  vec4 t = texture(uLeaves, vec3(uv, layer));
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  float size = float(textureSize(uLeaves, 0).x);
  float lod = max(0.5 * log2(max(dot(dx, dx), dot(dy, dy)) * size * size), 0.0);
  if (t.a * (1.0 + lod * 0.25) < cut) discard;
  return t;
}
`;

// The green of leaves, from the darkest tree to the lightest: how much of the
// light one sends back, which for something that lives off it is not much.
const GREENS = `
vec3 greenOf(float tree, float tuft) {
  vec3 c = mix(vec3(0.050, 0.092, 0.026), vec3(0.092, 0.142, 0.036), tree);
  // Here and there one that has had more sun, or less water.
  c = mix(c, c * vec3(1.40, 1.15, 0.80), smoothstep(0.55, 1.0, tuft) * 0.35);
  return c;
}
// Rain makes a tree darker and lets it shine, and snow lies on it from above.
void weathered(inout vec3 albedo, inout float rough, vec3 n, float open_, float leaf) {
  if (uWeather.y > 0.0) {
    albedo *= 1.0 - uWeather.y * mix(0.42, 0.16, leaf);
    rough = mix(rough, mix(0.62, 0.44, leaf), uWeather.y);
  }
  if (uWeather.w > 0.0) {
    float lie = smoothstep(0.10, 0.65, n.y) * smoothstep(0.35, 0.75, open_) * uWeather.w * mix(0.5, 0.92, leaf);
    albedo = mix(albedo, vec3(0.78, 0.80, 0.85), lie);
    rough = mix(rough, 0.85, lie);
  }
}
vec3 charred(vec3 albedo, float char) {
  vec3 burnt = vec3(0.030, 0.024, 0.020);
  vec3 scorched = mix(vec3(0.170, 0.075, 0.022), burnt, smoothstep(0.45, 1.0, char));
  return mix(albedo, albedo * 0.25 + scorched, smoothstep(0.0, 0.8, char));
}
`;

// What a picture is made of. Laid down already weighed with how much of it is
// there, so that it can be made smaller.
const PICTURE_OUT = `
layout(location = 0) out vec4 pLook;     // how light, how open, whether it is wood, 1
layout(location = 1) out vec4 pShape;    // which way it faces, and how far in front
uniform vec4 uFrom;
`;

export const TUFT_FS = `${HEAD}
${CHANCE}
${LEAF_HERE}
in vec2 vUv;
in vec3 vWorld;
flat in vec3 vNormal;
flat in vec3 vRight;
flat in vec3 vUp;
flat in vec4 vTuft;
flat in vec3 vFire;
#ifdef BAKE
${PICTURE_OUT}
#else
#ifndef DEEP
${GREENS}
${GBUFFER_OUT}
#endif
#endif

void main() {
#ifdef DEEP
  leafHere(vUv, vTuft.z, 0.62);
#else
#ifdef BAKE
  vec4 t = leafHere(vUv, vTuft.z, 0.5);
#else
  vec4 t = leafHere(vUv, vTuft.z, 0.36 + 0.28 * chanceHere(0.0));
#endif
  vec2 c = vUv - 0.5, tilt = t.xy * 2.0 - 1.0;
  // A tuft is a small ball on the large one, and its leaves lie every way.
  vec3 n = normalize(vNormal + (vRight * (c.x * 1.5 + tilt.x * 0.62) + vUp * (c.y * 1.5 + tilt.y * 0.62)));
#ifdef BAKE
  pLook = vec4(t.z, vTuft.x, 0.0, 1.0);
  pShape = vec4(n * 0.5 + 0.5, clamp(0.5 + dot(vWorld - vec3(0.0, 0.5, 0.0), uFrom.xyz) / ${(SPAN * 2).toFixed(2)}, 0.0, 1.0));
#else
  // The rim of a tuft is further out than its middle, and has more sky.
  float open_ = vTuft.x * mix(0.72, 1.0, smoothstep(0.05, 0.42, length(c)));
  vec3 albedo = greenOf(vTuft.w, vTuft.y) * (0.20 + 1.25 * t.z) * (0.90 + 0.20 * fract(vTuft.y * 7.3));
  vec3 glow = vec3(0.0);
  if (vFire.x > 0.001) {
    float char = vFire.x;
    albedo = charred(albedo, char);
    float flicker = 0.55 + 0.45 * sin(uCamPos.w * 11.0 + vTuft.y * 60.0 + vUv.x * 9.0);
    glow = vec3(1.0, 0.36, 0.06) * smoothstep(0.55, 0.95, t.z) * flicker * char * (1.0 - smoothstep(0.55, 1.0, char)) * 2.6;
  }
  float rough = 0.68;
  weathered(albedo, rough, n, open_, 1.0);
  writeSurface(albedo, open_, n, rough, 2.0, glow);
#endif
#endif
}
`;

// ---------------------------------------------------------------------------
// The wood.

export const LIMB_VS = `${HEAD}
${TREE_HERE}
uniform mat4 uInto;
out vec3 vOwn;            // where on the tree, in its own measure
out vec3 vWorld;
out vec3 vNormal;
out vec3 vAround;         // which way it is round the limb
out vec2 vBark;           // and how far round it and along it, in pictures of bark
flat out vec4 vTree;      // how high it is, a number of its own, charred, whether it is a lime

void main() {
  const int PER = ${LIMB_SIDES * LIMB_RINGS * 6};
  int limb = gl_VertexID / PER, rest = gl_VertexID % PER;
  int quad = rest / 6, corner = rest % 6;
  vec2 c = vec2((corner == 1 || corner == 2 || corner == 4) ? 1.0 : 0.0,
                (corner == 2 || corner == 4 || corner == 5) ? 1.0 : 0.0);
  Tree t = treeHere();
  int row = t.kind * 3 + 2;
  vec4 A = texelFetch(uGrown, ivec2(limb * 3, row), 0);
  vec4 B = texelFetch(uGrown, ivec2(limb * 3 + 1, row), 0);
  vec4 C = texelFetch(uGrown, ivec2(limb * 3 + 2, row), 0);
  float v = (float(quad / ${LIMB_SIDES}) + c.y) / ${LIMB_RINGS}.0;
  // The trunk is cut up more finely where it comes out of the ground.
  if (limb == 0) v = v * v * 0.6 + v * 0.4;
  float a = (float(quad % ${LIMB_SIDES}) + c.x) / ${LIMB_SIDES}.0 * 6.28318;
  float w = 1.0 - v;
  vec3 p = A.xyz * w * w + B.xyz * 2.0 * w * v + C.xyz * v * v;
  vec3 along = normalize((B.xyz - A.xyz) * w + (C.xyz - B.xyz) * v + vec3(1e-5, 0.0, 0.0));
  float r = mix(A.w, B.w, v);
  // Where the roots go off, and it is never quite round.
  if (limb == 0) r *= 1.0 + 0.85 * exp(-max(p.y, 0.0) * 42.0) * (0.75 + 0.45 * sin(a * 3.0 + 1.0)) + 0.05 * sin(a * 2.0);
  // And at the very top it runs out, rather than ending like a sawn off pole.
  if (limb == 0) r *= 1.0 - 0.85 * smoothstep(0.72, 1.0, v);
  vec3 one = normalize(cross(limb == 0 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0), along));
  vec3 two = cross(along, one);
  vec3 n = one * cos(a) + two * sin(a);
  p += n * r;

  vOwn = p;
  vNormal = turned(t, n);
  vAround = turned(t, two * cos(a) - one * sin(a));
#ifdef BAKE
  float tall = 12.0;
#else
  float tall = t.high;
#endif
  // Half a metre of bark to a picture, but always a whole number of them, or
  // there would be a seam up the back.
  float times = max(1.0, floor(A.w * 6.28318 * tall / 0.5 + 0.5));
  vBark = vec2(a / 6.28318 * times, v * (distance(A.xyz, B.xyz) + distance(B.xyz, C.xyz)) * tall + float(limb) * 0.37 + t.s * 0.11);
  vec3 at = swayed(t, standing(t, p), p.y);
#ifndef BAKE
  if (t.fire.y > 0.0) at = treeTopple(at, t.foot, t.s, t.fire.y);
#endif
  vWorld = at;
  vTree = vec4(t.high, t.s, t.fire.x, t.kind > 2 ? 1.0 : 0.0);
#if defined(BAKE) || defined(DEEP)
  gl_Position = uInto * vec4(at, 1.0);
#else
  gl_Position = uViewProj * vec4(at, 1.0);
  if (t.off > uRange.x) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
#endif
}
`;

export const LIMB_FS = `${HEAD}
in vec3 vOwn;
in vec3 vWorld;
in vec3 vNormal;
in vec3 vAround;
in vec2 vBark;
flat in vec4 vTree;
uniform mediump sampler2DArray uLeaves;
#ifdef BAKE
${PICTURE_OUT}
#else
#ifndef DEEP
${GREENS}
${GBUFFER_OUT}
#endif
#endif

void main() {
#ifndef DEEP
  vec3 n = normalize(vNormal);
  vec3 p = vOwn * vTree.x;
  vec4 bark = texture(uLeaves, vec3(vBark, ${BARK_LAYER}.0 + vTree.w));
  float h = bark.b;
#ifdef BAKE
  pLook = vec4(0.30 + 0.60 * h, 0.75, 1.0, 1.0);
  pShape = vec4(n * 0.5 + 0.5, clamp(0.5 + dot(vWorld - vec3(0.0, 0.5, 0.0), uFrom.xyz) / ${(SPAN * 2).toFixed(2)}, 0.0, 1.0));
#else
  vec3 around = normalize(vAround);
  vec2 slope = (bark.rg - 0.5) * 4.0;
  n = normalize(n - around * slope.x - cross(n, around) * slope.y);
  vec3 dark = mix(vec3(0.026, 0.021, 0.015), vec3(0.036, 0.032, 0.025), vTree.w);
  vec3 pale = mix(vec3(0.142, 0.120, 0.090), vec3(0.150, 0.138, 0.112), vTree.w);
  vec3 albedo = mix(dark, pale, h) * (0.85 + 0.30 * hash11(vTree.y * 0.77));
  // Something green on the side the weather comes from, low down.
  float moss = smoothstep(0.45, 0.9, vnoise(p.xy * 3.0 + p.z) + 0.35 * n.x) * (1.0 - smoothstep(0.4, 2.6, p.y));
  albedo = mix(albedo, vec3(0.062, 0.084, 0.030), moss * 0.6);
  vec3 glow = vec3(0.0);
  if (vTree.z > 0.001) {
    float char = vTree.z;
    albedo = mix(albedo, vec3(0.022, 0.019, 0.017), smoothstep(0.0, 0.8, char));
    float ember = smoothstep(0.55, 1.0, fbm(vec2(p.x * 4.0 + p.z * 5.0, p.y * 3.0) + vTree.y * 2.0));
    glow = vec3(1.0, 0.28, 0.05) * ember * char * (1.0 - smoothstep(0.6, 1.0, char)) * 1.4;
  }
  // Up in the crown it is dark.
  float open_ = mix(0.9, 0.35, smoothstep(0.24, 0.45, vOwn.y)) * (0.35 + 0.65 * h), rough = 0.92;
  weathered(albedo, rough, n, open_, 0.0);
  writeSurface(albedo, open_, n, rough, 0.0, glow);
#endif
#endif
}
`;

// ---------------------------------------------------------------------------
// The bark, worked out once when the renderer starts: half a metre round the
// trunk and a metre up it, and it goes on at its own edges.

export const BARK_FS = `${HEAD}
in vec2 vUv;
uniform float uKind;      // nought with deep furrows, one a lime
layout(location = 0) out vec4 outBark;    // which way it leans round and along, and how high

float again(vec2 p, vec2 every, float seed) {
  p *= every;
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec2 a = mod(i, every) + seed, b = mod(i + 1.0, every) + seed;
  return mix(mix(hash12(a), hash12(vec2(b.x, a.y)), f.x), mix(hash12(vec2(a.x, b.y)), hash12(b), f.x), f.y);
}

// Two sets of furrows, one leaning a little to the left and one a little to
// the right. Where both are open there are the long lozenges that bark is
// made of, and where one closes the ridges run on into each other.
float highAt(vec2 p) {
  float bend = (again(p, vec2(3.0, 5.0), 3.0) - 0.5) * 0.17 + (again(p, vec2(9.0, 15.0), 17.0) - 0.5) * 0.055;
  float other = (again(p, vec2(4.0, 6.0), 41.0) - 0.5) * 0.17 + (again(p, vec2(8.0, 17.0), 29.0) - 0.5) * 0.055;
  float many = mix(8.0, 12.0, uKind);
  float a = abs(fract((p.x + bend) * many + p.y * 2.0) - 0.5) * 2.0;
  float b = abs(fract((p.x + other) * many - p.y * 3.0) - 0.5) * 2.0;
  a = mix(a, 1.0, smoothstep(0.52, 0.76, again(p, vec2(7.0, 9.0), 53.0)));
  b = mix(b, 1.0, smoothstep(0.40, 0.66, again(p, vec2(6.0, 11.0), 71.0)));
  float ridge = min(smoothstep(0.02, 0.50, a), smoothstep(0.02, 0.56, b));
  float grain = again(p, vec2(96.0, 24.0), 5.0) * 0.6 + again(p, vec2(190.0, 90.0), 7.0) * 0.4;
  // Here and there a ridge has cracked across, never quite level.
  float slant = again(p, vec2(11.0, 7.0), 61.0) * 1.4 + again(p, vec2(40.0, 20.0), 67.0) * 0.5;
  float across = smoothstep(0.80, 0.97, abs(fract(p.y * 13.0 + slant * 2.0) - 0.5) * 2.0) * smoothstep(0.50, 0.70, again(p, vec2(9.0, 21.0), 11.0));
  return clamp(ridge * 0.80 + grain * 0.24 - across * ridge * 0.22, 0.0, 1.0);
}

void main() {
  const float e = 1.0 / 512.0;
  float h = highAt(vUv);
  // In metres over metres: a centimetre and a half deep, half that on a lime.
  float deep = mix(0.015, 0.007, uKind);
  vec2 slope = vec2((highAt(vUv + vec2(e, 0.0)) - h) / 0.5, highAt(vUv + vec2(0.0, e)) - h) / e * deep;
  outBark = vec4(clamp(slope * 0.25 + 0.5, 0.0, 1.0), h, 1.0);
}
`;

// ---------------------------------------------------------------------------
// The pictures.

/** Takes the large picture of one side and lays it into its place in the small one. */
export const SHRINK_FS = `${HEAD}
in vec2 vUv;
uniform sampler2D uLook;
uniform sampler2D uShape;
uniform float uLevel;
layout(location = 0) out vec4 pLook;
layout(location = 1) out vec4 pShape;
void main() {
  pLook = textureLod(uLook, vUv, uLevel);
  pShape = textureLod(uShape, vUv, uLevel);
}
`;

export const PICTURE_VS = `${HEAD}
${TREE_HERE}
uniform mat4 uInto;
uniform vec4 uFrom;       // w 1: from this way, or in w nought: from the eye

out vec2 vAt;             // where in the picture, nought to one
out vec3 vWorld;
flat out vec4 vWhich;     // the picture to the one side, how far on to the next, the same for the height
flat out vec4 vTree;      // its kind, how light, half of the picture in metres, a number of its own
flat out vec4 vTurn;      // how far round from each of the two pictures it is seen: cosine, sine, twice
flat out float vHere;     // how much of it there is yet
flat out vec3 vTo;
flat out vec3 vFire;

void main() {
  int corner = gl_VertexID % 6;
  vec2 c = vec2((corner == 1 || corner == 2 || corner == 4) ? 1.0 : 0.0,
                (corner == 2 || corner == 4 || corner == 5) ? 1.0 : 0.0);
  Tree t = treeHere();
  float half_ = t.high * ${SPAN.toFixed(2)};
  vec3 mid = t.foot + vec3(0.0, t.high * 0.5, 0.0);
  vec3 to = uFrom.w > 0.5 ? uFrom.xyz : normalize(uCamPos.xyz - mid);
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), to) + vec3(1e-5, 0.0, 0.0)), up = cross(to, right);
  vec3 p = mid + right * (c.x * 2.0 - 1.0) * half_ * t.wide + up * (c.y * 2.0 - 1.0) * half_;
  // The crown goes with the wind, the foot stays.
  p = swayed(t, p, clamp((p.y - t.foot.y) / t.high, 0.0, 1.0));
  if (t.fire.y > 0.0) p = treeTopple(p, t.foot, t.s, t.fire.y);

  // From which side it is seen, in its own space, and from how high up.
  float side = fract((atan(to.x, to.z) - t.turn) / 6.28318) * ${SIDES}.0;
  float angle = asin(clamp(to.y, -1.0, 1.0));
  float level = angle < ${HEIGHT_ANGLES[1].toFixed(2)}
    ? clamp((angle - ${HEIGHT_ANGLES[0].toFixed(2)}) / ${(HEIGHT_ANGLES[1] - HEIGHT_ANGLES[0]).toFixed(2)}, 0.0, 1.0)
    : 1.0 + clamp((angle - ${HEIGHT_ANGLES[1].toFixed(2)}) / ${(HEIGHT_ANGLES[2] - HEIGHT_ANGLES[1]).toFixed(2)}, 0.0, 1.0);

  vAt = c;
  vWorld = p;
  vWhich = vec4(floor(side), smoothstep(0.45, 0.55, fract(side)), floor(min(level, 1.999)), smoothstep(0.45, 0.55, fract(min(level, 1.999))));
  vTree = vec4(float(t.kind), hash11(t.s * 1.7), half_, hash11(t.s * 0.37));
  float here = 1.0;
#ifndef DEEP
  here = smoothstep(uRange.x - uRange.y, uRange.x, t.off);
#else
  here = step(uRange.x, t.off);
#endif
  // What faced the camera when the picture was taken faces you now.
  float seen = atan(to.x, to.z), one = seen - floor(side) / ${SIDES}.0 * 6.28318, two = one - 6.28318 / ${SIDES}.0;
  vTurn = vec4(cos(one), sin(one), cos(two), sin(two));
  vHere = here;
  vTo = to;
  vFire = t.fire;
#ifdef DEEP
  gl_Position = uInto * vec4(p, 1.0);
#else
  gl_Position = uViewProj * vec4(p, 1.0);
#endif
  if (here <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;

export const PICTURE_FS = `${HEAD}
${CHANCE}
uniform sampler2D uLook;
uniform sampler2D uShape;
in vec2 vAt;
in vec3 vWorld;
flat in vec4 vWhich;
flat in vec4 vTree;
flat in vec4 vTurn;
flat in float vHere;
flat in vec3 vTo;
flat in vec3 vFire;
#ifndef DEEP
${GREENS}
${GBUFFER_OUT}
#endif

void main() {
  const vec2 GRID = vec2(${SIDES * HEIGHTS}.0, ${KINDS.length}.0);
  vec2 dx = dFdx(vAt) / GRID, dy = dFdy(vAt) / GRID;
#ifdef DEEP
  vec2 pick = vec2(0.5);
  float cut = 0.5;
#else
  if (chanceHere(0.0) >= vHere) discard;
  // Between two pictures it is one or the other, another one every frame.
  vec2 pick = vec2(chanceHere(11.0), chanceHere(23.0));
  float cut = 0.36 + 0.28 * chanceHere(37.0);
#endif
  float next = step(pick.x, vWhich.y - 1e-4);
  float side = mod(vWhich.x + next, ${SIDES}.0);
  float level = min(vWhich.z + step(pick.y, vWhich.w - 1e-4), ${HEIGHTS - 1}.0);
  vec2 uv = (vec2(level * ${SIDES}.0 + side, vTree.x) + vAt) / GRID;
  vec4 look = textureGrad(uLook, uv, dx, dy);
  vec2 size = vec2(textureSize(uLook, 0));
  float lod = max(0.5 * log2(max(dot(dx * size, dx * size), dot(dy * size, dy * size))), 0.0);
  float there = look.a * (1.0 + lod * 0.22);
  // What burns goes thin, and what has burst is only the wood of it.
  look.rgb /= max(look.a, 0.02);
  float leaf = 1.0 - smoothstep(0.35, 0.65, look.b);
  if (vFire.x > 0.0) there *= 1.0 - leaf * max(vFire.x * 0.62, vFire.z);
  if (there < cut) discard;
#ifndef DEEP
  vec4 shape = textureGrad(uShape, uv, dx, dy) / max(look.a, 0.02);
  vec3 n = shape.xyz * 2.0 - 1.0;
  vec2 turn = next > 0.5 ? vTurn.zw : vTurn.xy;
  n = normalize(vec3(turn.x * n.x + turn.y * n.z, n.y, turn.x * n.z - turn.y * n.x) + vec3(0.0, 1e-4, 0.0));
  // It is flat, and what is on it is not: put it where it would be.
  vec3 at = vWorld + vTo * (clamp(shape.a, 0.0, 1.0) - 0.5) * 2.0 * vTree.z;
  vec4 clip = uViewProj * vec4(at, 1.0);
  gl_FragDepth = clamp(clip.z / clip.w * 0.5 + 0.5, 0.0, 1.0);
  float own = hash12(floor(vAt * 13.0) + vTree.w * 91.0);
  vec3 green = greenOf(vTree.y, own) * (0.20 + 1.25 * look.r) * (0.90 + 0.20 * fract(own * 7.3));
  vec3 bark = mix(vec3(0.046, 0.036, 0.028), vec3(0.128, 0.105, 0.083), clamp((look.r - 0.30) / 0.60, 0.0, 1.0));
  vec3 albedo = mix(bark, green, leaf), glow = vec3(0.0);
  if (vFire.x > 0.001) {
    float char = vFire.x;
    albedo = charred(albedo, char);
    float flicker = 0.55 + 0.45 * sin(uCamPos.w * 11.0 + own * 60.0);
    glow = vec3(1.0, 0.36, 0.06) * smoothstep(0.55, 0.95, look.r) * leaf * flicker * char * (1.0 - smoothstep(0.55, 1.0, char)) * 2.6;
  }
  float rough = mix(0.92, 0.68, leaf);
  weathered(albedo, rough, n, look.g, leaf);
  writeSurface(albedo, look.g, n, rough, leaf > 0.5 ? 2.0 : 0.0, glow);
#endif
}
`;

/** The same source for one of the other two jobs. */
export const forPictures = (src) => src.replace('#version 300 es\n', '#version 300 es\n#define BAKE 1\n');
export const forShadows = (src) => src.replace('#version 300 es\n', '#version 300 es\n#define DEEP 1\n');
