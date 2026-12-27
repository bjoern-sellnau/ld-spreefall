// The passes of the second renderer, in the order they run.
//
// They read what src/shaders/gbuffer.js wrote and know nothing about bricks
// or leaves. Everything that is noisy in here is noisy on purpose: one ray,
// one slice or one tap a pixel, turned a little every frame, and the last
// pass, which looks back over the frames before this one, is what makes a
// smooth picture out of it. That is where the speed comes from.
//
// Where the formulas are from is written down in docs/PLAN.md, phase 151 on.

import { VERSION, CAMERA_BLOCK, NOISE, FULLSCREEN_VS } from './common.js';
import { GBUFFER_IN, HELD_IN, MOTION_UNKNOWN } from './gbuffer.js';
import { SKY_PARTS, SKY_NEXT } from './clouds.js';
import { VEIL_IN } from './smoke.js';

export { FULLSCREEN_VS };

const HEAD = `${VERSION}
precision highp float;
precision highp int;
${CAMERA_BLOCK}
const float PI = 3.14159265;
`;

// The depth buffer and the way back from it to a place. Places are relative
// to the eye all through these passes: nine kilometres out in Spandau a
// metre is only four digits away from the end of a float, and a history
// looked up through that shakes.
const DEPTH = `
uniform highp sampler2D uDepth;
uniform mat4 uInvRel;      // clip space, jitter and all, to metres from the eye
uniform vec4 uLens;        // x and y the half angles as tangents, z near, w far

float linearZ(float d) { return uLens.z * uLens.w / (uLens.w - d * (uLens.w - uLens.z)); }

vec3 placeAt(vec2 uv, float d) {
  vec4 p = uInvRel * vec4(vec3(uv, d) * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}
`;

// Interleaved gradient noise, moved on every frame.
const DITHER = `
float dither(vec2 px, float n) {
  px += 5.588238 * mod(uNext.w, 64.0) + n * 17.13;
  return fract(52.9829189 * fract(dot(px, vec2(0.06711056, 0.00583715))));
}
// Two of them that have nothing to do with each other. The same noise a few
// pixels on is the same noise plus a constant: used for both sides of a square
// it only ever draws the square's diagonal. So the second is the pattern lying
// on its side, and the two move on by different steps every frame.
vec2 dither2(vec2 px, float n) {
  vec2 a = px + n * 17.13, b = px.yx + n * 31.7 + 23.0;
  vec2 v = fract(52.9829189 * fract(vec2(dot(a, vec2(0.06711056, 0.00583715)), dot(b, vec2(0.06711056, 0.00583715)))));
  return fract(v + mod(uNext.w, 64.0) * vec2(0.7548777, 0.5698403));
}
`;

const BRDF = `
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float ggxD(float nh, float a) {
  float a2 = a * a;
  float f = (nh * a2 - nh) * nh + 1.0;
  return a2 / (PI * f * f + 1e-7);
}
float ggxV(float nv, float nl, float a) { return 0.5 / max(mix(2.0 * nl * nv, nl + nv, a), 1e-4); }
vec3 fresnel(vec3 f0, float vh) { return f0 + (1.0 - f0) * pow(1.0 - clamp(vh, 0.0, 1.0), 5.0); }
// The integral of all of it over a sky, fitted.
vec2 envShare(float rough, float nv) {
  vec4 r = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float a004 = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
  return vec2(-1.04, 1.04) * a004 + r.zw;
}
`;

// What the sky gives a surface facing this way: a street the whole dome and
// a wall the half of it that is in front of it, out of nine numbers a channel
// (src/render/next/atmosphere.js). The other half of what a wall sees is the
// street, and that gives back what it gets itself.
const AMBIENT = `
uniform vec3 uSkyLight[9];
vec3 skyAround(vec3 n) {
  return max(uSkyLight[0] * 0.282095
    + (uSkyLight[1] * n.y + uSkyLight[2] * n.z + uSkyLight[3] * n.x) * 0.488603
    + (uSkyLight[4] * (n.x * n.y) + uSkyLight[5] * (n.y * n.z) + uSkyLight[7] * (n.x * n.z)) * 1.092548
    + uSkyLight[6] * (0.315392 * (3.0 * n.z * n.z - 1.0)) + uSkyLight[8] * (0.546274 * (n.x * n.x - n.y * n.y)), vec3(0.0));
}
vec3 skyLight(vec3 n, float near) {
  vec3 street = vec3(0.200, 0.186, 0.164)
    * (uSunColour.rgb * max(uSunDir.y, 0.0) * 0.75 + skyAround(vec3(0.0, 1.0, 0.0)));
  return skyAround(n) + street * (0.5 - n.y * 0.5) * near;
}
vec3 skyLight(vec3 n) { return skyLight(n, 1.0); }
`;

// ---------------------------------------------------------------------------
// How much of the sky a point can see, from the depth buffer alone, and what
// it gets instead from whatever is in the way.
//
// Horizons along a slice of the screen and the cosine weighted integral
// between them in closed form, which is what "ground truth" stands for in the
// name of the method. The same integral says how much of what a point looks
// at each thing on the way to the horizon takes up. So the light it had in
// the last frame, by that share, is the light that comes back off it: a lit
// shop window on the pavement in front of it, a fire on the walls of a yard,
// red brick on the snow. The last frame had it from the one before, so it
// goes on bouncing. Half the size, a slice or two a pixel.

export const AO_FS = `${HEAD}
${DEPTH}
${DITHER}
${GBUFFER_IN}
uniform sampler2D uG1;
uniform sampler2D uPast;   // the picture a frame ago
uniform mat4 uRelNow;
uniform mat4 uRelPast;
uniform vec3 uMoved;
uniform vec4 uAoShape;     // x radius in metres, y slices, z steps, w strength
uniform vec2 uBounce;      // x how far off light is looked for, y how much of it
uniform vec2 uFull;        // the size of the depth buffer
layout(location = 0) out vec4 outAo;   // rgb the light that comes back, a the sky seen

vec3 viewPos(vec2 uv, float z) { return vec3((uv * 2.0 - 1.0) * uLens.xy * z, z); }

// The part of the integral between straight ahead and h.
float arc(float h, float n, float sn, float cn) { return 0.25 * (cn + 2.0 * h * sn - cos(2.0 * h - n)); }

// What a point of the picture sends this way.
vec3 sent(vec2 uv, vec2 shift, vec3 dir) {
  vec2 q = uv + shift;
  if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) return vec3(0.0);
  vec4 g = textureLod(uG1, uv, 0.0);
  vec3 m = mat3(uView) * octDecode(g.xy);
  m.z = -m.z;
  float faces = kindOf(g) == 2 ? 0.6 : smoothstep(-0.02, 0.22, -dot(m, dir));
  return min(textureLod(uPast, q, 0.0).rgb, vec3(14.0)) * faces;
}

void main() {
  ivec2 px = min(ivec2(gl_FragCoord.xy) * 2 + 1, ivec2(uFull) - 1);
  vec2 uv = (vec2(px) + 0.5) / uFull;
  float d = texelFetch(uDepth, px, 0).r;
  vec4 g = texelFetch(uG1, px, 0);
  if (d >= 1.0 || g.a > 0.9) { outAo = vec4(0.0, 0.0, 0.0, 1.0); return; }
  float z = linearZ(d);
  vec3 P = viewPos(uv, z * 0.9995);
  vec3 V = normalize(-P);
  vec3 nw = octDecode(g.xy);
  vec3 N = mat3(uView) * nw;
  N.z = -N.z;

  // Near enough to fill half the screen, the radius is held; far off, where
  // it would be a pixel, there is nothing to look for.
  float reach = uAoShape.x * (0.6 + 0.4 * smoothstep(2.0, 30.0, z));
  bool bounce = uBounce.x > 0.0;
  float wide = max(reach, uBounce.x);
  float across = wide / (uLens.y * z) * 0.5 * uFull.y;
  float fade = smoothstep(1.5, 5.0, reach / (uLens.y * z) * 0.5 * uFull.y);
  float fadeB = smoothstep(2.0, 7.0, across);
  if (fade <= 0.0 && fadeB <= 0.0) { outAo = vec4(0.0, 0.0, 0.0, 1.0); return; }
  across = min(across, uFull.y * (bounce ? 0.42 : 0.22));
  // Where this place was in the last picture, against where it is now.
  vec2 shift = vec2(0.0);
  if (bounce) {
    vec3 rel = placeAt(uv, d);
    vec4 a = uRelNow * vec4(rel, 1.0), b = uRelPast * vec4(rel + uMoved, 1.0);
    if (b.w > 0.01) shift = (b.xy / b.w - a.xy / a.w) * 0.5;
  }
  vec3 back = vec3(0.0);

  vec2 toss = dither2(gl_FragCoord.xy, 0.0);
  float turn = toss.x, start = toss.y;
  int slices = int(uAoShape.y), steps = int(uAoShape.z);
  float seen = 0.0;
  for (int s = 0; s < slices; s++) {
    float phi = (float(s) + turn) * PI / float(slices);
    vec2 along = vec2(cos(phi), sin(phi));
    vec3 dir = vec3(along, 0.0);
    vec3 ortho = dir - dot(dir, V) * V;
    vec3 axis = normalize(cross(ortho, V));
    vec3 pn = N - axis * dot(N, axis);
    float pl = max(length(pn), 1e-4);
    float cosN = clamp(dot(pn, V) / pl, 0.0, 1.0);
    float n = (dot(ortho, pn) >= 0.0 ? 1.0 : -1.0) * acos(cosN);
    float low0 = cos(n + PI * 0.5), low1 = cos(n - PI * 0.5);
    float h0c = low0, h1c = low1;
    float sn = sin(n);
    // The horizons of the light, which look further, and how much of the
    // integral lies inside them so far.
    float b0c = low0, b1c = low1;
    float in0 = arc(acos(clamp(low0, -1.0, 1.0)), n, sn, cosN);
    float in1 = arc(-acos(clamp(low1, -1.0, 1.0)), n, sn, cosN);
    for (int i = 0; i < steps; i++) {
      float t = (float(i) + start) / float(steps);
      vec2 off = along * (t * t * across + 1.4) / uFull;
      vec2 a = uv + off, b = uv - off;
      vec3 da = viewPos(a, linearZ(textureLod(uDepth, a, 0.0).r)) - P;
      vec3 db = viewPos(b, linearZ(textureLod(uDepth, b, 0.0).r)) - P;
      float la = length(da), lb = length(db);
      // What is past the radius stops counting, bit by bit, or a lamp post
      // in front of a square throws a shadow on the far side of it.
      float wa = clamp(1.6 - 1.6 * la / reach, 0.0, 1.0);
      float wb = clamp(1.6 - 1.6 * lb / reach, 0.0, 1.0);
      float ca = dot(da, V) / max(la, 1e-4), cb = dot(db, V) / max(lb, 1e-4);
      h0c = max(h0c, mix(low0, ca, wa));
      h1c = max(h1c, mix(low1, cb, wb));
      if (bounce) {
        float ga = mix(low0, ca, clamp(3.0 - 3.0 * la / wide, 0.0, 1.0));
        float gb = mix(low1, cb, clamp(3.0 - 3.0 * lb / wide, 0.0, 1.0));
        if (ga > b0c) {
          float at = arc(acos(clamp(ga, -1.0, 1.0)), n, sn, cosN);
          back += max(in0 - at, 0.0) * pl * sent(a, shift, da / max(la, 1e-4));
          b0c = ga; in0 = at;
        }
        if (gb > b1c) {
          float at = arc(-acos(clamp(gb, -1.0, 1.0)), n, sn, cosN);
          back += max(in1 - at, 0.0) * pl * sent(b, shift, db / max(lb, 1e-4));
          b1c = gb; in1 = at;
        }
      }
    }
    seen += pl * (arc(-acos(clamp(h1c, -1.0, 1.0)), n, sn, cosN) + arc(acos(clamp(h0c, -1.0, 1.0)), n, sn, cosN));
  }
  seen = clamp(seen / float(slices), 0.02, 1.0);
  seen = mix(1.0, pow(seen, uAoShape.w), fade);
  outAo = vec4(back / float(slices) * uBounce.y * fadeB, seen);
}
`;

// And a second time over, further apart, for the light: it comes from further
// off than the shade does and is the noisier for it, and it changes slowly.
export const BOUNCE_BLUR_FS = `${HEAD}
${DEPTH}
${GBUFFER_IN}
uniform sampler2D uSource;
uniform sampler2D uG1;
uniform vec2 uFull;
layout(location = 0) out vec4 outAo;
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  ivec2 last = textureSize(uSource, 0) - 1, end = ivec2(uFull) - 1;
  ivec2 at = min(px * 2 + 1, end);
  float z = linearZ(texelFetch(uDepth, at, 0).r);
  vec3 n = octDecode(texelFetch(uG1, at, 0).xy);
  vec4 mid = texelFetch(uSource, px, 0);
  vec3 sum = mid.rgb;
  float all = 1.0;
  for (int i = 0; i < 12; i++) {
    // Two rings, turned against each other.
    float a = float(i) * 1.0471976 + (i < 6 ? 0.0 : 0.5236);
    ivec2 q = clamp(px + ivec2(round(vec2(cos(a), sin(a)) * (i < 6 ? 4.0 : 8.0))), ivec2(0), last);
    ivec2 qf = min(q * 2 + 1, end);
    float zq = linearZ(texelFetch(uDepth, qf, 0).r);
    float w = exp(-abs(zq - z) * 9.0 / (z * 0.6 + 1.0));
    w *= pow(max(dot(n, octDecode(texelFetch(uG1, qf, 0).xy)), 0.0), 6.0) * (i < 6 ? 0.8 : 0.45);
    sum += texelFetch(uSource, q, 0).rgb * w;
    all += w;
  }
  outAo = vec4(sum / all, mid.a);
}
`;

// Smooths the half size result without letting it leak over an edge.
export const AO_BLUR_FS = `${HEAD}
${DEPTH}
uniform sampler2D uSource;
uniform vec2 uFull;
layout(location = 0) out vec4 outAo;
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  ivec2 last = textureSize(uSource, 0) - 1;
  float z = linearZ(texelFetch(uDepth, min(px * 2 + 1, ivec2(uFull) - 1), 0).r);
  vec4 sum = vec4(0.0);
  float all = 0.0;
  for (int y = -2; y <= 1; y++) {
    for (int x = -2; x <= 1; x++) {
      ivec2 q = clamp(px + ivec2(x, y), ivec2(0), last);
      float zq = linearZ(texelFetch(uDepth, min(q * 2 + 1, ivec2(uFull) - 1), 0).r);
      float w = exp(-abs(zq - z) * 18.0 / (z * 0.6 + 1.0));
      sum += texelFetch(uSource, q, 0) * w;
      all += w;
    }
  }
  outAo = sum / max(all, 1e-4);
}
`;

// ---------------------------------------------------------------------------
// The sun, the sky and what glows of itself, once a pixel.

const SHADOW_NEXT = `
uniform highp sampler2DShadow uShadow0;
uniform highp sampler2DShadow uShadow1;
uniform highp sampler2DShadow uShadowN;   // the near one, a few steps round you
uniform highp sampler2D uShadow0Raw;      // the same maps, read as plain depth
uniform highp sampler2D uShadowNRaw;
uniform mat4 uNearMat;
uniform vec4 uNearInfo;                   // x how far it reaches, y its texel, z metres across, w depth range in metres
uniform vec4 uSoft;                       // x taps, y widening, z metres across cascade 0, w its depth range

const float GOLDEN = 2.39996323;

float inside01(vec3 p) { return step(0.0, p.x) * step(p.x, 1.0) * step(0.0, p.y) * step(p.y, 1.0) * step(p.z, 1.0); }

// A disc of taps, turned by the noise. How wide it opens is worked out from
// what is in the way first: a cornice twenty metres up throws a soft edge, a
// kerb throws a hard one, because the sun is half a degree across, which is a
// hundredth of the way to whatever it shines past. The disc is opened twice
// as wide as that, or nobody would see it at the size of a screen.
float softShadow(highp sampler2DShadow map, highp sampler2D raw, vec3 p, float texel, float metres, float range, float turn) {
  if (inside01(p) < 0.5) return 1.0;
  float ang = turn * 6.2831853;
  float blockers = 0.0, depth = 0.0;
  float search = 0.55 / metres;
  for (int i = 0; i < 5; i++) {
    float r = sqrt((float(i) + 0.5) / 5.0) * search;
    float a = ang + float(i) * GOLDEN;
    float d = textureLod(raw, p.xy + vec2(cos(a), sin(a)) * r, 0.0).r;
    if (d < p.z) { depth += d; blockers += 1.0; }
  }
  float wide = texel * 1.3;
  if (blockers > 0.0) {
    float gap = max(p.z - depth / blockers, 0.0) * range;
    wide = clamp(gap * 0.0105 * uSoft.y / metres, texel * 1.2, 0.9 / metres);
  }
  int taps = int(uSoft.x);
  float s = 0.0;
  for (int i = 0; i < taps; i++) {
    float r = sqrt((float(i) + 0.5) / float(taps)) * wide;
    float a = ang + float(i) * GOLDEN;
    s += texture(map, vec3(p.xy + vec2(cos(a), sin(a)) * r, p.z));
  }
  return s / float(taps);
}

float hardShadow(highp sampler2DShadow map, vec3 p, float texel, float turn) {
  if (inside01(p) < 0.5) return 1.0;
  float ang = turn * 6.2831853;
  float s = 0.0;
  for (int i = 0; i < 6; i++) {
    float r = sqrt((float(i) + 0.5) / 6.0) * texel * 1.8;
    float a = ang + float(i) * GOLDEN;
    s += texture(map, vec3(p.xy + vec2(cos(a), sin(a)) * r, p.z));
  }
  return s / 6.0;
}

vec3 inMap(mat4 m, vec3 world) { vec4 p = m * vec4(world, 1.0); return p.xyz / p.w; }

float sunShadow(vec3 world, vec3 n, float dist, float turn) {
  if (uSunColour.w < 0.01) return 1.0;
  // Off the surface along its own normal, by about what a texel covers.
  float ndl = clamp(dot(n, uSunDir.xyz), 0.0, 1.0);
  float lean = 1.0 - ndl * 0.8;
  float s = 1.0;
  if (dist < uNearInfo.x) {
    vec3 p = world + n * (0.015 + uNearInfo.y * uNearInfo.z * 1.6 * lean);
    s = softShadow(uShadowN, uShadowNRaw, inMap(uNearMat, p), uNearInfo.y, uNearInfo.z, uNearInfo.w, turn);
  }
  float far = smoothstep(uNearInfo.x * 0.75, uNearInfo.x, dist);
  if (far > 0.0) {
    float s0 = 1.0;
    if (dist < uShadowSplit.x) {
      vec3 p = world + n * (0.03 + uShadowSplit.z * uSoft.z * 1.8 * lean);
      s0 = softShadow(uShadow0, uShadow0Raw, inMap(uShadowMat0, p), uShadowSplit.z, uSoft.z, uSoft.w, turn);
    }
    float next = smoothstep(uShadowSplit.x * 0.82, uShadowSplit.x, dist);
    if (next > 0.0) {
      vec3 p = world + n * 0.45 * lean;
      float s1 = dist < uShadowSplit.y ? hardShadow(uShadow1, inMap(uShadowMat1, p), uShadowSplit.w, turn) : 1.0;
      s1 = mix(s1, 1.0, smoothstep(uShadowSplit.y * 0.85, uShadowSplit.y, dist));
      s0 = mix(s0, s1, next);
    }
    s = mix(s, s0, far);
  }
  return mix(1.0, s, uSunColour.w);
}
`;

export const LIGHT_FS = `${HEAD}
${NOISE}
${SKY_NEXT}
${DEPTH}
${DITHER}
${GBUFFER_IN}
${HELD_IN}
${BRDF}
${AMBIENT}
${SHADOW_NEXT}
in vec2 vUv;
uniform sampler2D uG0;
uniform sampler2D uG1;
uniform sampler2D uG2;
uniform sampler2D uAo;
${VEIL_IN}
uniform vec4 uContact;     // x steps, y metres
uniform vec2 uFull;
uniform float uDrawSky;
uniform float uHaveAo;
layout(location = 0) out vec4 outColour;

// The half size answers for this pixel, from those of the four round it that
// lie as far off as it does.
vec4 around(float z) {
  vec2 at = (gl_FragCoord.xy - 1.5) * 0.5;
  ivec2 base = ivec2(floor(at)), last = textureSize(uAo, 0) - 1, end = ivec2(uFull) - 1;
  vec2 f = at - vec2(base);
  vec4 sum = vec4(0.0);
  float all = 0.0;
  for (int i = 0; i < 4; i++) {
    ivec2 o = ivec2(i & 1, i >> 1);
    ivec2 q = clamp(base + o, ivec2(0), last);
    float zq = linearZ(texelFetch(uDepth, min(q * 2 + 1, end), 0).r);
    float w = (o.x == 0 ? 1.0 - f.x : f.x) * (o.y == 0 ? 1.0 - f.y : f.y) + 0.02;
    w /= 0.03 + abs(zq - z) / (z * 0.05 + 0.1);
    sum += texelFetch(uAo, q, 0) * w;
    all += w;
  }
  return sum / all;
}

// The last few centimetres, which no map of a whole street resolves: walks
// from the point towards the sun through the depth buffer.
float contactShadow(vec3 rel, vec3 n, float z, float turn) {
  int steps = int(uContact.x);
  if (steps == 0 || z > 60.0) return 1.0;
  float reach = uContact.y * (0.4 + z * 0.06);
  vec3 from = rel + n * (0.006 + z * 0.0012);
  vec3 stepBy = uSunDir.xyz * reach / float(steps);
  float hit = 0.0;
  for (int i = 0; i < steps; i++) {
    vec3 q = from + stepBy * (float(i) + turn);
    vec3 v = mat3(uView) * q;
    float qz = -v.z;
    if (qz < 0.05) break;
    vec2 uv = v.xy / (uLens.xy * qz) * 0.5 + 0.5;
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) break;
    float gap = qz - linearZ(textureLod(uDepth, uv, 0.0).r);
    if (gap > 0.004 + qz * 0.0012 && gap < 0.10 + reach * 0.45) { hit = 1.0 - float(i) / float(steps) * 0.6; break; }
  }
  return 1.0 - hit * (1.0 - smoothstep(35.0, 60.0, z));
}

// What a sight throws on the rail behind it and a sleeve on the stock: the same
// walk, in the terms of what you hold and a hand's breadth long.
float heldShadow(vec3 v, vec3 n, float turn) {
  vec3 l = mat3(uView) * uSunDir.xyz;
  v += mat3(uView) * n * 0.0012;
  for (int i = 0; i < 12; i++) {
    float t = (float(i) + turn) / 12.0;
    vec3 q = v + l * (0.0015 + 0.17 * t * t);
    if (q.z > -0.02) break;
    vec2 uv = q.xy / (uHand.xy * -q.z) * 0.5 + 0.5;
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) break;
    float dq = textureLod(uDepth, uv, 0.0).r;
    if (dq >= uHand.z) continue;
    float gap = heldAt(uv, dq).z - q.z;
    if (gap > 0.0014 + t * 0.002 && gap < 0.045) return 0.0;
  }
  return 1.0;
}

void main() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  float d = texelFetch(uDepth, px, 0).r;
  vec3 rel = placeAt(vUv, d);
  if (d >= 1.0) {
    outColour = vec4(uDrawSky > 0.5 ? skyNext(normalize(rel)) : vec3(0.0), 1.0);
    return;
  }
  vec4 g0 = texelFetch(uG0, px, 0);
  vec4 g1 = texelFetch(uG1, px, 0);
  vec3 glow = texelFetch(uG2, px, 0).rgb;
  int kind = kindOf(g1);
  vec3 albedo = g0.rgb;
  vec3 n = octDecode(g1.xy);
  float rough = max(roughOf(g1), 0.03);
  bool held = kind == 3, metal = kind == 1 || held && heldMetal(g0);
  vec3 own = held ? heldAt(vUv, d) : vec3(0.0);
  if (held) rel = transpose(mat3(uView)) * own;
  float dist = length(rel);
  vec3 V = -rel / max(dist, 1e-4);
  vec3 world = uCamPos.xyz + rel;
  vec3 L = uSunDir.xyz;
  float turn = dither(gl_FragCoord.xy, 1.0);

  float ndl = dot(n, L);
  float z = linearZ(d);
  float shadow = 1.0;
  if (ndl > 0.0 || kind == 2) {
    shadow = sunShadow(world, n, dist, turn);
    if (shadow > 0.01 && held) shadow *= heldShadow(own, n, turn);
    else if (shadow > 0.01 && (kind != 2 || n.y > 0.7)) shadow *= mix(1.0, contactShadow(rel, n, z, turn), uSunColour.w);
    shadow *= cloudShade(world) * veil(rel);
  }
  vec4 near = held || uHaveAo < 0.5 ? vec4(0.0, 0.0, 0.0, 1.0) : around(z);
  float seen = held ? heldShade(g0) : g0.a * near.a;

  vec3 f0 = metal ? max(albedo, vec3(0.04)) : vec3(0.04);
  vec3 body = metal ? vec3(0.0) : albedo;
  vec3 sun = uSunColour.rgb * shadow;
  float nl = max(ndl, 0.0);
  vec3 H = normalize(L + V);
  float nv = max(dot(n, V), kind == 2 ? 0.55 : 1e-3);
  float a = max(rough * rough, 0.0045);
  vec3 F = fresnel(f0, kind == 2 ? max(dot(V, H), 0.55) : dot(V, H));
  // Of the shine of a leaf the next leaf takes the better part.
  vec3 colour = (body * (1.0 - F) + F * (kind == 2 ? 0.45 : 1.0)
    * min(ggxD(max(dot(n, H), 0.0), a) * ggxV(nv, nl, a) * PI, 60.0)) * sun * nl;
  if (kind == 2) {
    // A leaf lets a good third of the light through, yellower than it lets
    // it off again, and most of that goes on the way it was going.
    float wrap = max(-ndl, 0.0) * 0.55 + 0.12;
    float through = pow(max(dot(-V, L), 0.0), 5.0) * 0.9;
    colour += albedo * vec3(1.25, 1.18, 0.55) * sun * (wrap + through);
  }

  // The occlusion of one bounce is too dark on a pale wall, because the light
  // goes on bouncing. The fit is by the same people as the method.
  vec3 ka = 2.0404 * albedo - 0.3324, kb = -4.7951 * albedo + 0.6417, kc = 2.7552 * albedo + 0.6903;
  vec3 many = max(vec3(seen), ((seen * ka + kb) * seen + kc) * seen);
  // The street in front of a wall is one of the things the bouncing light
  // finds for itself, as far as it looks.
  vec3 sky = skyLight(n, uHaveAo > 1.5 ? 0.7 : 1.0);
  // The underside of a crown is lit through the crown.
  if (kind == 2) sky = mix(sky, skyLight(vec3(0.0, 1.0, 0.0)), 0.45);
  // Where the light that bounces has been worked out it need not be guessed.
  if (uHaveAo > 1.5) many = mix(many, vec3(seen), 0.6);
  colour += (metal ? albedo * 0.35 : albedo) * (sky * many + near.rgb);
  // Some light always gets to your own hands, or they are a hole in the
  // picture whenever the sun is behind you.
  if (held) colour += albedo * (metal ? 0.6 : 1.0) * (0.10 + 0.25 * lum(sky)) * seen;
  colour += glow;
  outColour = vec4(min(colour, vec3(6.0e4)), 1.0);
}
`;

// ---------------------------------------------------------------------------
// Every light that is not the sun, one box round each, added on.

export const LAMP_VS = `${HEAD}
layout(location = 0) in vec4 iPlace;    // xyz metres from the eye, w how far it reaches
layout(location = 1) in vec4 iColour;   // rgb, w how much of a halo it has
layout(location = 2) in vec4 iAim;      // xyz which way a beam points, w the cosine of its edge, -2 for a bulb
uniform mat4 uRel;                      // metres from the eye to clip space
flat out vec4 vPlace;
flat out vec4 vColour;
flat out vec4 vAim;
void main() {
  // A cube out of the vertex number.
  int v = gl_VertexID;
  int face = v / 6, k = v - face * 6;
  int order[6] = int[6](0, 1, 2, 2, 1, 3);
  int c = order[k];
  vec2 q = vec2(float(c & 1), float(c >> 1)) * 2.0 - 1.0;
  float side = face < 3 ? 1.0 : -1.0;
  int ax = face < 3 ? face : face - 3;
  vec3 p = ax == 0 ? vec3(side, q.x * side, q.y) : ax == 1 ? vec3(q.y, side, q.x * side) : vec3(q.x * side, q.y, side);
  vPlace = iPlace;
  vColour = iColour;
  vAim = iAim;
  gl_Position = uRel * vec4(iPlace.xyz + p * iPlace.w * 1.02, 1.0);
}
`;

export const LAMP_FS = `${HEAD}
${DEPTH}
${DITHER}
${GBUFFER_IN}
${HELD_IN}
${BRDF}
flat in vec4 vPlace;
flat in vec4 vColour;
flat in vec4 vAim;
uniform sampler2D uG0;
uniform sampler2D uG1;
uniform vec2 uFull;
uniform vec4 uLampMode;    // x haze, y steps of a shadow walked through the depth buffer
layout(location = 0) out vec4 outColour;

float walked(vec3 rel, vec3 n, vec3 to, float turn) {
  int steps = int(uLampMode.y);
  if (steps == 0) return 1.0;
  vec3 from = rel + n * 0.05;
  vec3 path = to - n * 0.05;
  float far = min(length(path), 14.0);
  path = normalize(path) * far * 0.92;
  for (int i = 0; i < steps; i++) {
    float t = (float(i) + turn) / float(steps);
    vec3 v = mat3(uView) * (from + path * t * t);
    float qz = -v.z;
    if (qz < 0.05) return 1.0;
    vec2 uv = v.xy / (uLens.xy * qz) * 0.5 + 0.5;
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 1.0;
    float gap = qz - linearZ(textureLod(uDepth, uv, 0.0).r);
    if (gap > 0.02 + qz * 0.004 && gap < 0.7) return 0.0;
  }
  return 1.0;
}

void main() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  vec2 uv = gl_FragCoord.xy / uFull;
  float d = texelFetch(uDepth, px, 0).r;
  vec4 g1 = texelFetch(uG1, px, 0);
  int kind = kindOf(g1);
  vec3 rel = placeAt(uv, d);
  float dist = length(rel);
  vec3 ray = rel / max(dist, 1e-4);
  bool hand = d < 1.0 && kind == 3;
  if (hand) rel = transpose(mat3(uView)) * heldAt(uv, d);
  float r = vPlace.w;
  vec3 add = vec3(0.0);

  // The glow in the air round it. Light falling off with the square of the
  // distance, summed along the line of sight, has an answer in closed form:
  // an arc tangent at either end, over how near the line comes to the lamp.
  if (vColour.w > 0.0 && uLampMode.x > 0.0) {
    float b = dot(ray, vPlace.xyz);
    float h2 = max(dot(vPlace.xyz, vPlace.xyz) - b * b, 0.0);
    if (h2 < r * r) {
      // A pair of headlamps is not a point.
      bool narrow = vAim.w > 0.4;
      float h = sqrt(h2 + (narrow ? 0.10 : 0.02));
      float half_ = sqrt(max(r * r - h2, 0.0));
      float t0 = max(0.0, b - half_), t1 = min(hand ? 1.0 : dist, b + half_);
      if (t1 > t0) {
        float air = (atan((t1 - b) / h) - atan((t0 - b) / h)) / h;
        float edge = 1.0 - h2 / (r * r);
        if (vAim.w > -1.5) {
          // Of a beam, only what of the line runs through the cone. It is asked in
          // five places of it that each stand for as much of the light.
          float a0 = atan((t0 - b) / h), a1 = atan((t1 - b) / h), turn = narrow ? dither(gl_FragCoord.xy, 3.0) : 0.5, part = 0.0;
          for (int i = 0; i < 5; i++) {
            vec3 v = ray * (b + h * tan(mix(a0, a1, (float(i) + turn) * 0.2))) - vPlace.xyz;
            part += smoothstep(vAim.w, mix(vAim.w, 1.0, 0.45), dot(v, vAim.xyz) / max(length(v), 0.03));
          }
          air *= part * 0.2;
        }
        add += vColour.rgb * air * edge * edge * uLampMode.x * vColour.w;
      }
    }
  }

  if (d < 1.0) {
    vec3 to = vPlace.xyz - rel;
    float d2 = dot(to, to);
    if (d2 < r * r) {
      vec3 n = octDecode(g1.xy);
      vec3 L = to / sqrt(max(d2, 1e-4));
      float nl = dot(n, L);
      if (kind == 2) nl = nl * 0.6 + 0.4;
      if (hand) nl = nl * 0.85 + 0.15;
      float fall = clamp(1.0 - (d2 * d2) / (r * r * r * r), 0.0, 1.0);
      float power = fall * fall / (d2 + 0.30);
      if (vAim.w > -1.5) power *= smoothstep(vAim.w, mix(vAim.w, 1.0, 0.45), dot(-L, vAim.xyz));
      if (hand && vAim.w < -3.0) power *= 0.08;
      if (nl > 0.0 && power > 0.0) {
        vec4 g0 = texelFetch(uG0, px, 0);
        vec3 V = -normalize(rel);
        bool metal = kind == 1 || hand && heldMetal(g0);
        vec3 f0 = metal ? max(g0.rgb, vec3(0.04)) : vec3(0.04);
        vec3 body = metal ? g0.rgb * 0.15 : g0.rgb;
        // A lamp is not a point, and a point in a puddle is one white pixel.
        float own = roughOf(g1);
        own = max(own * own, 0.01);
        float a = clamp(own + 0.16 / sqrt(d2 + 0.3), 0.01, 1.0);
        float narrow = own / a;
        vec3 H = normalize(L + V);
        vec3 F = fresnel(f0, dot(V, H));
        vec3 spec = F * ggxD(max(dot(n, H), 0.0), a) * ggxV(max(dot(n, V), 1e-3), nl, a) * PI * narrow;
        float open_ = hand ? 0.25 + 0.75 * heldShade(g0) : walked(rel, n, to, dither(gl_FragCoord.xy, 5.0));
        add += (body * (1.0 - F) + min(spec, vec3(30.0))) * vColour.rgb * nl * power * open_;
      }
    }
  }
  if (add.r + add.g + add.b < 1e-5) discard;
  outColour = vec4(min(add, vec3(2.0e4)), 0.0);
}
`;

// ---------------------------------------------------------------------------
// What a smooth surface shows of the rest of the picture.

export const SSR_FS = `${HEAD}
${DEPTH}
${DITHER}
${GBUFFER_IN}
uniform sampler2D uG1;
uniform sampler2D uLit;
uniform vec2 uFull;
uniform vec4 uSsr;         // x steps, y how rough it may be, z metres
layout(location = 0) out vec4 outColour;
layout(location = 1) out float outReach;   // how far the ray went, 0 if nowhere

vec2 onScreen(vec3 v) { return v.xy / (uLens.xy * v.z) * 0.5 + 0.5; }

void main() {
  ivec2 px = min(ivec2(gl_FragCoord.xy) * 2 + 1, ivec2(uFull) - 1);
  vec2 uv = (vec2(px) + 0.5) / uFull;
  float d = texelFetch(uDepth, px, 0).r;
  vec4 g = texelFetch(uG1, px, 0);
  float rough = roughOf(g);
  outColour = vec4(0.0);
  outReach = 0.0;
  if (d >= 1.0 || rough > uSsr.y || kindOf(g) > 1) return;
  float z = linearZ(d);
  vec3 P = vec3((uv * 2.0 - 1.0) * uLens.xy * z, z);
  vec3 N = mat3(uView) * octDecode(g.xy);
  N.z = -N.z;
  vec3 I = normalize(P);
  // Which way one of the little mirrors a rough surface is made of throws it:
  // drawn as often as they lie that way, which is what draws a light out into
  // a streak on a wet street. Not the rarest of them, those are only noise.
  vec2 toss = dither2(gl_FragCoord.xy, 7.0);
  float a = rough * rough;
  float u = toss.x * 0.88;
  float ct = sqrt((1.0 - u) / (1.0 + (a * a - 1.0) * u)), st = sqrt(max(1.0 - ct * ct, 0.0));
  float phi = toss.y * 6.2831853;
  vec3 side = normalize(cross(N, abs(N.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
  vec3 H = normalize((side * cos(phi) + cross(N, side) * sin(phi)) * st + N * ct);
  vec3 R = reflect(I, H);
  if (dot(R, N) <= 0.01) { R = reflect(I, N); if (dot(R, N) <= 0.0) return; }
  // Off the side of a wave and down into the next one: it comes back up from
  // there, so for what lies flat no ray ends in the floor it started from.
  vec3 U = vec3(uView[1][0], uView[1][1], -uView[1][2]);
  float lift = dot(R, U);
  if (lift < 0.0 && dot(N, U) > 0.7) R = normalize(R - U * (2.0 * lift - 0.004));
  float fade = 1.0 - smoothstep(uSsr.y * 0.6, uSsr.y, rough);
  // To the end of the ray, or to where it would pass behind the eye. Over
  // smooth water it is worth going as far as the other bank.
  float len = mix(700.0, uSsr.z, smoothstep(0.05, 0.25, rough));
  if (R.z < 0.0) len = min(len, (P.z - 0.3) / -R.z * 0.98);
  if (len <= 0.05) return;
  vec3 Q = P + R * len;
  vec2 a0 = onScreen(P), a1 = onScreen(Q);
  float k0 = 1.0 / P.z, k1 = 1.0 / Q.z;
  // Nothing past the edge of the picture can be found.
  vec2 dir = a1 - a0;
  vec2 room = vec2(dir.x > 0.0 ? 1.0 - a0.x : a0.x, dir.y > 0.0 ? 1.0 - a0.y : a0.y);
  float cut = min(1.0, min(room.x / max(abs(dir.x), 1e-5), room.y / max(abs(dir.y), 1e-5)));
  int steps = int(uSsr.x);
  float start = dither(gl_FragCoord.xy, 11.0);
  float before = 0.0;
  float found = -1.0;
  // The plane it starts from. At a flat angle one pixel of a river is six
  // metres of it, and a ray that has gone two of them would find itself
  // under the water it has just left.
  vec3 own = dot(N, U) > 0.7 ? U : N;
  float ownAt = dot(own, P);
  for (int i = 0; i < steps; i++) {
    float t = (float(i) + 0.35 + 0.65 * start) / float(steps);
    t = t * mix(t, 1.0, 0.35) * cut;
    vec2 q = a0 + dir * t;
    float rz = 1.0 / mix(k0, k1, t);
    float sz = linearZ(textureLod(uDepth, q, 0.0).r);
    float gap = rz - sz;
    float thick = 0.35 + abs(rz - 1.0 / mix(k0, k1, before)) * 1.3 + rz * 0.02;
    float off = dot(own, vec3((q * 2.0 - 1.0) * uLens.xy * sz, sz)) - ownAt;
    if (gap > 0.02 + rz * 0.002 && gap < thick && off > 0.03 + sz * 0.003) {
      float lo = before, hi = t;
      for (int j = 0; j < 5; j++) {
        float m = (lo + hi) * 0.5;
        float mz = 1.0 / mix(k0, k1, m);
        if (mz > linearZ(textureLod(uDepth, a0 + dir * m, 0.0).r)) hi = m; else lo = m;
      }
      found = hi;
      break;
    }
    before = t;
  }
  vec2 hit;
  if (found < 0.0) {
    // Nothing in the way. If the ray ends in a piece of sky that is in the
    // picture, clouds and all, that is what it sees.
    if (R.z < 0.02) return;
    hit = onScreen(R);
    if (hit.x < 0.0 || hit.y < 0.0 || hit.x > 1.0 || hit.y > 1.0 || textureLod(uDepth, hit, 0.0).r < 1.0) return;
    outReach = 2000.0;
  } else {
    hit = a0 + dir * found;
    // Not off the back of something.
    vec4 hg = textureLod(uG1, hit, 0.0);
    if (hg.a > 0.9) return;
    vec3 hn = mat3(uView) * octDecode(hg.xy);
    hn.z = -hn.z;
    if (dot(hn, R) > 0.25) return;
    float hz = 1.0 / mix(k0, k1, found);
    outReach = min(length(vec3((hit * 2.0 - 1.0) * uLens.xy * hz, hz) - P), 2000.0);
  }
  // Fading out towards the picture's edge.
  vec2 e = min(hit, 1.0 - hit);
  float sure = smoothstep(0.0, 0.07, min(e.x, e.y)) * fade;
  vec3 c = textureLod(uLit, hit, 0.0).rgb;
  outColour = vec4(c * min(1.0, 24.0 / max(max(c.r, c.g), max(c.b, 1e-4))) * sure, sure);
}
`;

// One ray a pixel says little. The neighbours' rays landed as far apart as the
// surface is rough, so they are asked as well, and so are the frames before.
// What a mirror shows is not where the mirror is: it stands behind it as far
// as it is in front of it, and that is the place looked up in the past.

export const SSR_REST_FS = `${HEAD}
${DEPTH}
${DITHER}
${GBUFFER_IN}
in vec2 vUv;
uniform sampler2D uG1;
uniform sampler2D uRay;
uniform sampler2D uReach;
uniform sampler2D uPast;
uniform mat4 uRelNow;
uniform mat4 uRelPast;
uniform vec3 uMoved;
uniform vec2 uFull;
uniform vec4 uSsr;         // x how many neighbours, y how rough it may be, z 1 when there is no past
layout(location = 0) out vec4 outColour;

// Bright rays count for less while they are averaged, or one lamp caught by
// one ray in twenty is a white dot that jumps about.
vec4 squash(vec4 c) { return vec4(c.rgb / (1.0 + 0.2 * max(c.r, max(c.g, c.b))), c.a); }
vec4 unsquash(vec4 c) { return vec4(c.rgb / max(1.0 - 0.2 * max(c.r, max(c.g, c.b)), 0.02), c.a); }

void main() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  ivec2 end = ivec2(uFull) - 1, last = textureSize(uRay, 0) - 1;
  ivec2 at = min(px * 2 + 1, end);
  float d = texelFetch(uDepth, at, 0).r;
  vec4 g = texelFetch(uG1, at, 0);
  float rough = roughOf(g);
  outColour = vec4(0.0);
  if (d >= 1.0 || rough > uSsr.y || kindOf(g) > 1) return;
  float z = linearZ(d);
  vec3 n = octDecode(g.xy);
  vec3 rel = placeAt((vec2(at) + 0.5) / uFull, d);
  float dist = length(rel);
  float reach = texelFetch(uReach, px, 0).r;
  float ahead = reach > 0.0 ? reach / (dist + reach) : 0.5;
  float wide = min(rough * rough * ahead / (2.0 * uLens.y) * uFull.y * 0.55, 18.0);
  float walk = max(wide, 1.4);
  vec4 mid = squash(texelFetch(uRay, px, 0));
  vec4 sum = mid, m1 = mid, m2 = mid * mid;
  float all = 1.0, count = 1.0;
  float far = reach, fars = reach > 0.0 ? 1.0 : 0.0;
  float turn = dither(gl_FragCoord.xy, 2.0) * 6.2831853;
  int taps = int(uSsr.x);
  for (int i = 0; i < taps; i++) {
    float r = sqrt((float(i) + 0.7) / float(taps));
    float a = float(i) * 2.3999632 + turn;
    ivec2 q = clamp(px + ivec2(round(vec2(cos(a), sin(a)) * r * walk)), ivec2(0), last);
    ivec2 qf = min(q * 2 + 1, end);
    vec4 gq = texelFetch(uG1, qf, 0);
    float rq = roughOf(gq);
    if (rq > uSsr.y || kindOf(gq) > 1) continue;
    float zq = linearZ(texelFetch(uDepth, qf, 0).r);
    float like = exp(-abs(zq - z) * 8.0 / (z * 0.8 + 1.0) - abs(rq - rough) * 14.0)
      * pow(max(dot(n, octDecode(gq.xy)), 0.0), 40.0);
    vec4 c = squash(texelFetch(uRay, q, 0));
    m1 += c * like; m2 += c * c * like; count += like;
    float w = like * exp(-0.7 * r * r * walk * walk / max(wide * wide, 0.12));
    sum += c * w; all += w;
    float rr = texelFetch(uReach, q, 0).r;
    if (rr > 0.0) { far += rr * like; fars += like; }
  }
  vec4 now = sum / all;
  // Where that stood a frame ago.
  float behind = fars > 0.0 ? far / fars * (1.0 - smoothstep(0.12, 0.40, rough)) : 0.0;
  vec3 virt = rel * (1.0 + behind / max(dist, 0.01));
  vec4 a = uRelNow * vec4(rel, 1.0), b = uRelPast * vec4(virt + uMoved, 1.0);
  vec2 uvPast = b.w > 0.01 ? vUv + (b.xy / b.w - a.xy / a.w) * 0.5 : vec2(-1.0);
  if (uSsr.z > 0.5 || uvPast.x < 0.0 || uvPast.y < 0.0 || uvPast.x > 1.0 || uvPast.y > 1.0) { outColour = unsquash(now); return; }
  vec4 mean = m1 / count;
  vec4 dev = sqrt(max(m2 / count - mean * mean, vec4(0.0))) * 1.5 + 0.004;
  vec4 old = clamp(squash(textureLod(uPast, uvPast, 0.0)), min(mean - dev, now), max(mean + dev, now));
  float speed = length((uvPast - vUv) * uFull);
  outColour = unsquash(mix(old, now, mix(0.09, 0.25, clamp(speed / 30.0, 0.0, 1.0))));
}
`;

// ---------------------------------------------------------------------------
// The sun in the air: a walk along the line of sight that asks at each step
// whether the sun gets there. It is what makes shafts out of a row of trees.

export const SHAFT_FS = `${HEAD}
${SKY_PARTS}
${DEPTH}
${DITHER}
uniform highp sampler2DShadow uShadow0;
uniform highp sampler2DShadow uShadow1;
uniform vec2 uFull;
uniform vec4 uShaft;       // x steps, y metres, z strength, w every how many pixels
layout(location = 0) out vec4 outColour;

float lit(vec3 world, float dist) {
  vec4 p = dist < uShadowSplit.x ? uShadowMat0 * vec4(world, 1.0) : uShadowMat1 * vec4(world, 1.0);
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;
  return dist < uShadowSplit.x ? texture(uShadow0, p.xyz) : texture(uShadow1, p.xyz);
}

void main() {
  vec2 uv = (floor(gl_FragCoord.xy) + 0.5) * uShaft.w / uFull;
  float d = textureLod(uDepth, uv, 0.0).r;
  vec3 rel = placeAt(uv, d);
  float dist = length(rel);
  vec3 ray = rel / max(dist, 1e-4);
  float end = min(dist, uShaft.y);
  int steps = int(uShaft.x);
  float turn = dither(gl_FragCoord.xy, 13.0);
  float dt = end / float(steps);
  float sum = 0.0, clear_ = 1.0;
  for (int i = 0; i < steps; i++) {
    float t = (float(i) + turn) * dt;
    vec3 world = uCamPos.xyz + ray * t;
    // Thicker towards the street, where the dust and the damp are.
    float thick = (0.0003 + uFog.x * 0.55) * exp(-max(world.y, 0.0) * 0.022);
    sum += lit(world, t) * thick * dt * clear_;
    clear_ *= exp(-thick * dt);
  }
  // Mostly on the way it was going, some of it everywhere.
  float c = dot(ray, uSunDir.xyz);
  float g = 0.62;
  float ahead = (1.0 - g * g) / pow(max(1.0 + g * g - 2.0 * g * c, 1e-3), 1.5) * 0.25;
  float phase = mix(0.28, ahead, 0.72);
  sum *= cloudShade(uCamPos.xyz + ray * end * 0.5);
  outColour = vec4(uSunColour.rgb * uSunColour.w * sum * phase * uShaft.z, 1.0);
}
`;

// ---------------------------------------------------------------------------
// The reflections and the air, laid over the lit picture in one go: what
// comes out is added, and what was there is multiplied by the alpha.

export const AIR_FS = `${HEAD}
${NOISE}
${SKY_NEXT}
${DEPTH}
${GBUFFER_IN}
${HELD_IN}
${BRDF}
${AMBIENT}
in vec2 vUv;
uniform sampler2D uG0;
uniform sampler2D uG1;
uniform sampler2D uAo;
uniform sampler2D uSsrTex;
uniform sampler2D uShaftTex;
uniform vec4 uHave;        // x reflections, y shafts, z every how many pixels a shaft is, w occlusion
uniform vec2 uFull;
layout(location = 0) out vec4 outColour;

// What is there to be seen where no ray came back with an answer: sky over
// a skyline. In a street there is always a frontage opposite.
vec3 skyBehind(vec3 dir, float rough) {
  vec3 up = normalize(vec3(dir.x, max(dir.y, 0.02), dir.z));
  vec4 over = cloudsAt(up, rough);
  vec3 s = airAt(up, rough) * over.a + over.rgb;
  vec3 town = skyLight(vec3(0.0, 0.0, 1.0)) * 0.20 + uSunColour.rgb * 0.035;
  float roofs = 0.13 + 0.05 * vnoise(vec2(atan(dir.z, dir.x) * 9.0, 3.0));
  return mix(town, s, smoothstep(roofs - 0.03 - rough * 0.3, roofs + 0.03 + rough * 0.3, dir.y));
}

// Depth aware, so a shaft does not bleed round the edge of what it is behind.
vec3 upsample(sampler2D tex, float every, float z) {
  vec2 at = gl_FragCoord.xy / every - 0.5;
  ivec2 base = ivec2(floor(at));
  vec2 f = at - vec2(base);
  ivec2 last = textureSize(tex, 0) - 1;
  vec3 sum = vec3(0.0);
  float all = 0.0;
  for (int i = 0; i < 4; i++) {
    ivec2 o = ivec2(i & 1, i >> 1);
    ivec2 q = clamp(base + o, ivec2(0), last);
    float zq = linearZ(textureLod(uDepth, (vec2(q) + 0.5) * every / uFull, 0.0).r);
    float w = (o.x == 0 ? 1.0 - f.x : f.x) * (o.y == 0 ? 1.0 - f.y : f.y);
    w = (w + 0.02) / (0.05 + abs(zq - z) / (z * 0.08 + 0.3));
    sum += texelFetch(tex, q, 0).rgb * w;
    all += w;
  }
  return sum / max(all, 1e-5);
}

// The reflections are half the size as well, and a window pane must not take
// its answer from the plaster next to it.
vec4 mirrorAt(float z, vec3 n, float rough) {
  vec2 at = (gl_FragCoord.xy - 1.5) * 0.5;
  ivec2 base = ivec2(floor(at)), last = textureSize(uSsrTex, 0) - 1, end = ivec2(uFull) - 1;
  vec2 f = at - vec2(base);
  vec4 sum = vec4(0.0);
  float all = 1e-5;
  for (int i = 0; i < 4; i++) {
    ivec2 o = ivec2(i & 1, i >> 1);
    ivec2 q = clamp(base + o, ivec2(0), last), qf = min(q * 2 + 1, end);
    vec4 g = texelFetch(uG1, qf, 0);
    float zq = linearZ(texelFetch(uDepth, qf, 0).r);
    float w = (o.x == 0 ? 1.0 - f.x : f.x) * (o.y == 0 ? 1.0 - f.y : f.y) + 0.02;
    w *= pow(max(dot(n, octDecode(g.xy)), 0.0), 12.0) + 0.001;
    w /= (0.03 + abs(zq - z) / (z * 0.05 + 0.1)) * (0.02 + abs(roughOf(g) - rough));
    sum += texelFetch(uSsrTex, q, 0) * w;
    all += w;
  }
  return sum / all;
}

void main() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  float d = texelFetch(uDepth, px, 0).r;
  vec3 rel = placeAt(vUv, d);
  float dist = length(rel);
  vec3 dir = rel / max(dist, 1e-4);
  float z = linearZ(d);
  vec3 shaft = uHave.y > 0.5 ? upsample(uShaftTex, uHave.z, z) : vec3(0.0);
  if (d >= 1.0) { outColour = vec4(shaft, 1.0); return; }

  vec4 g0 = texelFetch(uG0, px, 0);
  vec4 g1 = texelFetch(uG1, px, 0);
  int kind = kindOf(g1);
  vec3 n = octDecode(g1.xy);
  float rough = max(roughOf(g1), 0.02);
  bool held = kind == 3;
  vec3 V = -dir;
  if (held) { dist = 0.6; V = -normalize(transpose(mat3(uView)) * heldAt(vUv, d)); }
  // A crown is lit as a ball, but no leaf at the edge of it is held edge on
  // because the ball is.
  float nv = max(dot(n, V), kind == 2 ? 0.55 : 1e-3);
  vec3 f0 = kind == 1 || held && heldMetal(g0) ? max(g0.rgb, vec3(0.04)) : vec3(0.04);
  vec2 share = envShare(rough, nv);
  vec3 R = reflect(-V, n);
  if (n.y > 0.7 && !held) R.y = abs(R.y);
  vec3 seenThere = skyBehind(R, rough);
  if (uHave.x > 0.5 && rough < 0.45 && kind != 3) {
    vec4 hit = mirrorAt(z, n, rough);
    seenThere = seenThere * (1.0 - hit.a) + hit.rgb;
  }
  float occ = held ? heldShade(g0) : (uHave.w > 0.5 ? texture(uAo, vUv).a : 1.0) * g0.a;
  // A smooth surface sees one direction only, so what shades the hemisphere
  // shades it less.
  float open_ = clamp(pow(nv + occ, exp2(-16.0 * rough - 1.0)) - 1.0 + occ, 0.0, 1.0);
  vec3 mirrored = seenThere * (f0 * share.x + share.y) * open_;
  if (kind == 2) mirrored *= 0.35;

  // The haze, the same sums as in the forward shaders.
  float f = 0.0;
  if (kind != 3 && dist > uFog.z) {
    float run = dist - uFog.z;
    float hEye = max(uCamPos.y, 0.0);
    f = abs(dir.y) < 1e-4
      ? uFog.x * exp(-uFog.y * hEye) * run
      : (uFog.x / (uFog.y * dir.y)) * exp(-uFog.y * hEye) * (1.0 - exp(-uFog.y * dir.y * run));
    f = 1.0 - exp(-max(f, 0.0));
  }
  outColour = vec4(mirrored * (1.0 - f) + hazeAt(dir) * f + (kind == 3 ? vec3(0.0) : shaft), 1.0 - f);
}
`;

// ---------------------------------------------------------------------------
// Looking back: this frame's few samples on top of what the last frames saw
// in the same place, at the size of the screen whatever size they were drawn.

export const TAA_FS = `${HEAD}
${DEPTH}
${GBUFFER_IN}
${HELD_IN}
in vec2 vUv;
uniform sampler2D uNow;
uniform sampler2D uPast;
uniform sampler2D uG1;
uniform sampler2D uMotion; // how far those with bones have come over the screen
uniform float uTold;       // 1 when there is anybody in that
uniform mat4 uRelNow;      // metres from the eye to clip space, unshaken
uniform mat4 uRelPast;     // the same, a frame ago
uniform mat4 uHandPast;    // where what you hold is now, as the eye has it, to where it was on the screen
uniform vec3 uMoved;       // how far the eye has come since
uniform vec2 uShake;       // this frame's offset, in pixels of the small picture
uniform vec2 uFull;        // the small picture
uniform vec2 uOut;         // the screen
uniform float uFresh;      // 1 when there is nothing to look back at
// Written twice: once to be looked back at in the next frame, and once to
// have the sparks and the rain laid over it, which must not be remembered.
layout(location = 0) out vec4 outPast;
layout(location = 1) out vec4 outColour;

vec3 toY(vec3 c) { return vec3(dot(c, vec3(0.25, 0.5, 0.25)), dot(c, vec3(0.5, 0.0, -0.5)), dot(c, vec3(-0.25, 0.5, -0.25))); }
vec3 fromY(vec3 y) { return vec3(y.x + y.y - y.z, y.x + y.z, y.x - y.y - y.z); }
// Bright things squashed down while the averaging goes on, or one spark
// outvotes every dark frame there ever was.
vec3 squash(vec3 c) { return c / (1.0 + max(c.r, max(c.g, c.b))); }
vec3 unsquash(vec3 c) { return c / max(1.0 - max(c.r, max(c.g, c.b)), 1.0e-4); }

// The past, through a filter that does not soften it a little more every
// time it is looked up.
vec3 past(vec2 uv) {
  vec2 p = uv * uOut;
  vec2 c = floor(p - 0.5) + 0.5;
  vec2 f = p - c;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 t0 = (c - 1.0) / uOut, t3 = (c + 2.0) / uOut, t12 = (c + w2 / w12) / uOut;
  vec3 s = textureLod(uPast, vec2(t12.x, t0.y), 0.0).rgb * w12.x * w0.y
    + textureLod(uPast, vec2(t0.x, t12.y), 0.0).rgb * w0.x * w12.y
    + textureLod(uPast, vec2(t12.x, t12.y), 0.0).rgb * w12.x * w12.y
    + textureLod(uPast, vec2(t3.x, t12.y), 0.0).rgb * w3.x * w12.y
    + textureLod(uPast, vec2(t12.x, t3.y), 0.0).rgb * w12.x * w3.y;
  float w = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
  return max(s / w, vec3(0.0));
}

void main() {
  vec2 at = vUv * uFull;
  // The nearest thing drawn to this pixel of the screen, given where the
  // picture was held this frame.
  ivec2 k = ivec2(floor(at + uShake));
  ivec2 last = ivec2(uFull) - 1;
  float up = clamp(uOut.x / uFull.x, 1.0, 2.0);
  vec3 m1 = vec3(0.0), m2 = vec3(0.0), sum = vec3(0.0), lo = vec3(1e9), hi = vec3(-1e9);
  float all = 0.0, best = 0.0;
  float nearest = 2.0;
  ivec2 where = clamp(k, ivec2(0), last);
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      ivec2 q = clamp(k + ivec2(x, y), ivec2(0), last);
      vec3 c = toY(squash(min(max(texelFetch(uNow, q, 0).rgb, vec3(0.0)), vec3(6.0e4))));
      vec2 off = (vec2(k + ivec2(x, y)) + 0.5 - uShake - at) * up;
      float w = exp(-1.9 * dot(off, off));
      sum += c * w;
      all += w;
      best = max(best, w);
      m1 += c;
      m2 += c * c;
      lo = min(lo, c);
      hi = max(hi, c);
      float dq = texelFetch(uDepth, q, 0).r;
      if (dq < nearest) { nearest = dq; where = q; }
    }
  }
  vec3 now = sum / max(all, 1e-4);
  vec4 what = texelFetch(uG1, where, 0);
  bool hand = kindOf(what) == 3 && nearest < 1.0;
  bool moves = movesOf(what) && nearest < 1.0;
  vec2 uvPast = vUv;
  // Who moves of his own accord and says how is looked for where he was, and
  // is as good to look back at as a wall.
  vec2 come = moves && !hand && uTold > 0.5 ? texelFetch(uMotion, where, 0).rg : vec2(${MOTION_UNKNOWN}.0);
  bool told = come.x < ${MOTION_UNKNOWN - 1}.0;
  if (told) {
    uvPast = vUv - come;
  } else if (!hand) {
    vec3 rel = placeAt((vec2(where) + 0.5) / uFull, nearest);
    vec4 a = uRelNow * vec4(rel, 1.0);
    vec4 b = uRelPast * vec4(rel + uMoved, 1.0);
    if (b.w > 0.01) uvPast = vUv - (a.xy / a.w - b.xy / b.w) * 0.5;
  } else if (!moves) {
    vec3 v = heldAt((vec2(where) + 0.5) / uFull, nearest);
    vec4 b = uHandPast * vec4(v, 1.0);
    if (b.w > 0.001) uvPast = vUv - (v.xy / (uHand.xy * -v.z) - b.xy / b.w) * 0.5;
  }
  if (uFresh > 0.5 || uvPast.x < 0.0 || uvPast.y < 0.0 || uvPast.x > 1.0 || uvPast.y > 1.0) {
    outPast = vec4(unsquash(max(fromY(now), vec3(0.0))), 0.0);
    outColour = vec4(outPast.rgb, 1.0);
    return;
  }
  vec3 old = toY(squash(past(uvPast)));
  // What was there before may have gone. It is pulled back to what the
  // pixels round here look like now, and no further than it has to be.
  float speed = length((vUv - uvPast) * uOut);
  vec3 mean = m1 / 9.0;
  vec3 dev = sqrt(max(m2 / 9.0 - mean * mean, vec3(0.0))) * mix(1.35, 0.85, clamp(speed / 24.0, 0.0, 1.0)) + 1e-4;
  vec3 bmin = max(mean - dev, lo), bmax = min(mean + dev, hi);
  vec3 mid = (bmin + bmax) * 0.5, ext = (bmax - bmin) * 0.5 + 1e-4;
  vec3 v = (old - mid) / ext;
  float out_ = max(abs(v.x), max(abs(v.y), abs(v.z)));
  if (out_ > 1.0) old = mid + (old - mid) / out_;
  // A pixel of the screen no sample fell near this frame learns less from it.
  float share = mix(0.055, 0.16, clamp(speed / 30.0, 0.0, 1.0)) * mix(0.35, 1.0, smoothstep(0.1, 0.8, best));
  // Light runs over a sleeve faster than it does over a house.
  if (told) share = max(share, 0.075);
  // A flash is there for a frame or two and has to be seen in them.
  else if (moves) share = hand ? 0.6 : 0.22;
  else if (hand) share = max(share, 0.11);
  // And a flicker between two values is left where it is.
  float d_ = abs(now.x - old.x) / max(max(now.x, old.x), 0.12);
  share *= mix(1.0, 0.75, d_);
  // Where somebody stood in the way a frame ago there is nothing to remember
  // but him. How fast he was going is kept beside the colour for that.
  if (!moves) share = mix(share, 0.92, textureLod(uPast, uvPast, 0.0).a);
  outPast = vec4(unsquash(max(fromY(mix(old, now, share)), vec3(0.0))), told ? clamp(length(come * uOut) * 0.5, 0.0, 1.0) : 0.0);
  outColour = vec4(outPast.rgb, 1.0);
}
`;

// ---------------------------------------------------------------------------
// The glow round bright things, over six sizes, each half the last.

export const DOWN_FS = `${VERSION}
precision highp float;
in vec2 vUv;
uniform sampler2D uSource;
uniform vec2 uTexel;
uniform float uFirst;
layout(location = 0) out vec4 outColour;
float weight(vec3 c) { return 1.0 / (1.0 + max(c.r, max(c.g, c.b))); }
vec3 tap(float x, float y) { return textureLod(uSource, vUv + vec2(x, y) * uTexel, 0.0).rgb; }
void main() {
  // Thirteen taps, five overlapping boxes of four.
  vec3 a = tap(-2.0, 2.0), b = tap(0.0, 2.0), c = tap(2.0, 2.0);
  vec3 d = tap(-2.0, 0.0), e = tap(0.0, 0.0), f = tap(2.0, 0.0);
  vec3 g = tap(-2.0, -2.0), h = tap(0.0, -2.0), i = tap(2.0, -2.0);
  vec3 j = tap(-1.0, 1.0), k = tap(1.0, 1.0), l = tap(-1.0, -1.0), m = tap(1.0, -1.0);
  if (uFirst > 0.5) {
    // On the way out of the picture each box is weighted down by how bright
    // it is, so a single hot pixel does not light up a tenth of the screen
    // and go out again.
    vec3 g0 = (j + k + l + m) * 0.25, g1 = (a + b + d + e) * 0.25, g2 = (b + c + e + f) * 0.25;
    vec3 g3 = (d + e + g + h) * 0.25, g4 = (e + f + h + i) * 0.25;
    float w0 = weight(g0) * 0.5, w1 = weight(g1) * 0.125, w2 = weight(g2) * 0.125;
    float w3 = weight(g3) * 0.125, w4 = weight(g4) * 0.125;
    outColour = vec4((g0 * w0 + g1 * w1 + g2 * w2 + g3 * w3 + g4 * w4) / (w0 + w1 + w2 + w3 + w4), 1.0);
    return;
  }
  outColour = vec4(e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125, 1.0);
}
`;

export const UP_FS = `${VERSION}
precision highp float;
in vec2 vUv;
uniform sampler2D uSource;
uniform vec2 uTexel;
uniform float uShare;
layout(location = 0) out vec4 outColour;
vec3 tap(float x, float y) { return textureLod(uSource, vUv + vec2(x, y) * uTexel, 0.0).rgb; }
void main() {
  vec3 s = tap(0.0, 0.0) * 4.0;
  s += (tap(-1.0, 0.0) + tap(1.0, 0.0) + tap(0.0, -1.0) + tap(0.0, 1.0)) * 2.0;
  s += tap(-1.0, -1.0) + tap(1.0, -1.0) + tap(-1.0, 1.0) + tap(1.0, 1.0);
  outColour = vec4(s / 16.0, uShare);
}
`;

// How bright the picture is, as an eye takes it: slowly, and looking mostly
// at the middle. One pixel, kept from frame to frame.
export const EYE_FS = `${VERSION}
precision highp float;
uniform sampler2D uSource;
uniform sampler2D uPast;
uniform vec4 uEye;         // x seconds since last time, y 1 to start over, z darkest, w brightest it will go
uniform float uKey;
layout(location = 0) out vec4 outColour;
void main() {
  float s = 0.0, w = 0.0;
  for (int y = 0; y < 6; y++) {
    for (int x = 0; x < 9; x++) {
      vec2 uv = (vec2(float(x), float(y)) + 0.5) / vec2(9.0, 6.0);
      vec2 d = uv - vec2(0.5, 0.46);
      float k = exp(-dot(d, d) * 3.2);
      vec3 c = textureLod(uSource, uv, 0.0).rgb;
      s += log2(max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-4)) * k;
      w += k;
    }
  }
  float is = exp2(s / w);
  // Half of the way to an even grey: noon stays brighter than midnight.
  float want = clamp(pow(uKey / is, 0.5), uEye.z, uEye.w);
  float was = texelFetch(uPast, ivec2(0), 0).r;
  float rate = want < was ? 3.2 : 1.1;
  float now = uEye.y > 0.5 || was <= 0.0 ? want : mix(was, want, 1.0 - exp(-uEye.x * rate));
  outColour = vec4(now, is, 0.0, 1.0);
}
`;

// ---------------------------------------------------------------------------
// The picture as it goes on the screen.

/** The film: AgX, in the form that needs no lookup table. */
export const FILM = `
vec3 agxCurve(vec3 x) {
  vec3 x2 = x * x;
  vec3 x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}
// Linear in, linear out. Colours lose their colour as they get brighter, the
// way they do on film and in the eye, instead of each channel stopping where
// it stops: a fire goes orange, yellow, white, and never magenta.
vec3 film(vec3 c, float punch, float colourful) {
  const mat3 toWide = mat3(0.6274, 0.0691, 0.0164, 0.3293, 0.9195, 0.0880, 0.0433, 0.0113, 0.8956);
  const mat3 fromWide = mat3(1.6605, -0.1246, -0.0182, -0.5876, 1.1329, -0.1006, -0.0728, -0.0083, 1.1187);
  const mat3 inset = mat3(0.856627153315983, 0.137318972929847, 0.11189821299995,
    0.0951212405381588, 0.761241990602591, 0.0767994186031903,
    0.0482516061458583, 0.101439036467562, 0.811302368396859);
  const mat3 outset = mat3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826,
    -0.11060664309660323, 1.157823702216272, -0.11060664309660294,
    -0.016493938717834573, -0.016493938717834257, 1.2519364065950405);
  c = inset * (toWide * c);
  c = clamp((log2(max(c, 1e-10)) + 12.47393) / 16.5, 0.0, 1.0);
  c = agxCurve(c);
  // The look on top of it: a little more contrast and colour than the plain
  // curve, which on its own is meant to be graded and looks like it.
  c = pow(max(c, vec3(0.0)), vec3(punch));
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = l + colourful * (c - l);
  c = outset * c;
  c = pow(max(c, vec3(0.0)), vec3(2.2));
  return clamp(fromWide * c, 0.0, 1.0);
}
vec3 toScreen(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}
`;

export const FINISH_FS = `${HEAD}
${FILM}
in vec2 vUv;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform sampler2D uEyeTex;
uniform vec2 uTexel;
uniform float uExposure;
uniform float uBloomShare;
uniform float uSharp;
uniform vec2 uFilm;        // contrast, colour
uniform float uGrain;
uniform float uFringe;
uniform float uVignette;
uniform float uSlow;
uniform float uFlash;
uniform vec3 uFlashTint;
layout(location = 0) out vec4 fragColour;

float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
vec3 pull(vec3 c) { return c / (1.0 + max(c.r, max(c.g, c.b))); }
vec3 push(vec3 c) { return c / max(1.0 - max(c.r, max(c.g, c.b)), 1.0e-4); }

void main() {
  vec2 d = vUv - 0.5;
  // Sharpened by as much as the averaging over the frames softened it, and
  // never past what the neighbours already are, so no edge grows a halo.
  vec3 e = pull(textureLod(uScene, vUv, 0.0).rgb);
  vec3 b = pull(textureLod(uScene, vUv + vec2(0.0, -uTexel.y), 0.0).rgb);
  vec3 h = pull(textureLod(uScene, vUv + vec2(0.0, uTexel.y), 0.0).rgb);
  vec3 l = pull(textureLod(uScene, vUv + vec2(-uTexel.x, 0.0), 0.0).rgb);
  vec3 r = pull(textureLod(uScene, vUv + vec2(uTexel.x, 0.0), 0.0).rgb);
  vec3 lo = min(e, min(min(b, h), min(l, r))), hi = max(e, max(max(b, h), max(l, r)));
  vec3 amp = sqrt(clamp(min(lo, 1.0 - hi) / max(hi, vec3(1e-4)), 0.0, 1.0));
  float w = -amp.g / mix(8.0, 5.0, uSharp) * step(0.001, uSharp);
  vec3 c = push(clamp((e + (b + h + l + r) * w) / (1.0 + 4.0 * w), 0.0, 0.99999));
  // The rim of a lens bends red and blue by different amounts.
  if (uFringe > 0.0) {
    vec2 off = d * dot(d, d) * uFringe;
    c.r = mix(c.r, textureLod(uScene, vUv + off, 0.0).r, 0.75);
    c.b = mix(c.b, textureLod(uScene, vUv - off, 0.0).b, 0.75);
  }
  c = mix(c, textureLod(uBloom, vUv, 0.0).rgb, uBloomShare);
  // By night the eye sees shapes and next to no colour, and what is left of
  // it leans to the blue. Where a lamp shines there are colours again.
  if (uSkyZenith.w > 0.0) {
    float y = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(c, y * vec3(0.84, 0.99, 1.28), (1.0 - smoothstep(0.004, 0.055, y)) * 0.66 * uSkyZenith.w);
  }
  c *= uExposure * texelFetch(uEyeTex, ivec2(0), 0).r;
  c *= clamp(1.0 - dot(d, d) * uVignette, 0.0, 1.0);
  c = film(c, uFilm.x, uFilm.y);

  if (uSlow > 0.001) {
    float g = luma(c);
    vec3 cold = mix(vec3(g), vec3(g * 0.72, g * 0.86, g * 1.22), 0.65);
    c = mix(c, cold, uSlow * 0.8);
    c *= clamp(1.0 - dot(d, d) * 2.1 * uSlow, 0.0, 1.0);
    c *= 1.0 + uSlow * 0.05 * sin(vUv.y * 140.0);
  }
  if (uFlash > 0.001) {
    float fall = 1.0 - dot(d, d) * 0.9;
    c = mix(c, uFlashTint, clamp(uFlash * fall, 0.0, 1.0));
  }
  c = toScreen(c);
  // Grain, and under it the last half of a bit, which is what keeps a clear
  // evening sky from coming out in bands.
  vec3 p3 = fract(vec3(gl_FragCoord.xyx) * 0.1031 + fract(uNext.w * 0.6180340));
  p3 += dot(p3, p3.yzx + 33.33);
  float n1 = fract((p3.x + p3.y) * p3.z);
  p3 = fract(p3 * 1.7 + 0.37);
  float n2 = fract((p3.x + p3.z) * p3.y * 7.3);
  c += (n1 + n2 - 1.0) * (uGrain * (0.35 + 0.65 * (1.0 - luma(c))) + 1.0 / 255.0);
  fragColour = vec4(c, 1.0);
}
`;
