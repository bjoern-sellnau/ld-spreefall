// The clouds of the second renderer, and how its passes look up the sky.
//
// Clouds are worked out as what they are, a layer of the air with water in
// it, and walked through. That costs too much to do for every pixel of every
// frame, and it need not be: they are over a kilometre up, so from anywhere
// in a street they look the same, and they take minutes to change. So they
// are drawn into a map of the whole sky, a strip a frame, and by the time it
// is full the sky fades from the last map to this one. What looks at the sky
// looks at the map: the sky itself, a puddle, a window, in any direction,
// whether it is in the picture or not.
//
// Where the shapes and the sums are from is in docs/PLAN.md, phase 155.

import { VERSION, CAMERA_BLOCK } from './common.js';

const HEAD = `${VERSION}
precision highp float;
precision highp int;
precision highp sampler3D;
`;

// ---------------------------------------------------------------------------
// The noise clouds are cut out of: one slice of a block that repeats.
//
// Worley's noise, how near one is to the closest of a scatter of points,
// makes the heads of a cauliflower. Perlin's makes one connected mass. The
// one blown up by the other makes a cloud.

export const NOISE3_FS = `${HEAD}
uniform float uSlice;      // 0 to 1
uniform float uFine;       // 1 for the small block that frays the edges
in vec2 vUv;
layout(location = 0) out vec4 outColour;

uvec3 scramble(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
vec3 toss(ivec3 p, int n, int seed) {
  ivec3 q = ((p % n) + n) % n;
  return vec3(scramble(uvec3(q) + uvec3(uint(seed * 101), uint(seed * 57 + 13), uint(seed * 31 + 7)))) / 4294967295.0;
}
// One in the middle of a cell and nought on the walls between.
float worley(vec3 p, int n, int seed) {
  p *= float(n);
  ivec3 i = ivec3(floor(p));
  vec3 f = fract(p);
  float best = 1.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec3 g = ivec3(x, y, z);
    vec3 o = vec3(g) + toss(i + g, n, seed) - f;
    best = min(best, dot(o, o));
  }
  return 1.0 - sqrt(best);
}
float perlin(vec3 p, int n, int seed) {
  p *= float(n);
  ivec3 i = ivec3(floor(p));
  vec3 f = fract(p);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float s = 0.0;
  for (int z = 0; z <= 1; z++) for (int y = 0; y <= 1; y++) for (int x = 0; x <= 1; x++) {
    ivec3 g = ivec3(x, y, z);
    vec3 a = normalize(toss(i + g, n, seed) * 2.0 - 1.0);
    vec3 w = mix(1.0 - u, u, vec3(g));
    s += dot(a, f - vec3(g)) * w.x * w.y * w.z;
  }
  return s;
}
float remap(float v, float a, float b, float c, float d) { return c + (v - a) / (b - a) * (d - c); }

void main() {
  vec3 p = vec3(vUv, uSlice);
  if (uFine > 0.5) {
    float w = worley(p, 4, 11) * 0.625 + worley(p, 8, 12) * 0.25 + worley(p, 16, 13) * 0.125;
    // Spread out from where nearly all of it lies to the whole of a byte.
    outColour = vec4(clamp((w - 0.21) / 0.53, 0.0, 1.0), 0.0, 0.0, 1.0);
    return;
  }
  float f = perlin(p, 4, 1) + perlin(p, 8, 2) * 0.5 + perlin(p, 16, 3) * 0.25;
  float body = clamp(f * 0.62 + 0.5, 0.0, 1.0);
  float heads = worley(p, 4, 4) * 0.625 + worley(p, 8, 5) * 0.25 + worley(p, 16, 6) * 0.125;
  float both = remap(body, 0.0, 1.0, heads, 1.0);
  float small = worley(p, 8, 7) * 0.625 + worley(p, 16, 8) * 0.25 + worley(p, 32, 9) * 0.125;
  float shape = clamp((remap(both, small - 1.0, 1.0, 0.0, 1.0) - 0.66) / 0.29, 0.0, 1.0);
  // And a plain rolling field beside it, which says where there are any.
  float field = perlin(p, 3, 21) + perlin(p, 6, 22) * 0.5 + perlin(p, 12, 23) * 0.25;
  outColour = vec4(shape, clamp(field * 0.85 + 0.5, 0.0, 1.0), 0.0, 1.0);
}
`;

// ---------------------------------------------------------------------------
// How much cloud there is at a point. Kilometres, y above the street.

const DENSITY = `
uniform sampler3D uShape;
uniform sampler3D uFray;
uniform vec4 uLayer;       // x where the layer starts, y how thick it is, z how much of the sky, w how dense
uniform vec4 uDrift;       // xy how far the wind has taken it, zw the same for what is high up

float remap01(float v, float a, float b) { return clamp((v - a) / (b - a), 0.0, 1.0); }

// Where there is any, nought to one, from under a kilometre to tens of them
// across. The field lies about evenly between its ends, so the share that is
// over the line is the share of the sky that is asked for.
// The second number is the field itself, for how much water there is in it.
vec2 cover(vec2 q) {
  float a = textureLod(uShape, vec3(q / 29.0, 0.13), 0.0).g;
  float b = textureLod(uShape, vec3(q.yx / 8.3, 0.57), 0.0).g;
  float f = smoothstep(0.26, 0.74, mix(b, a, 0.36 + 0.3 * uLayer.z));
  float line = 1.0 - uLayer.z;
  return vec2(remap01(f, line - 0.05, line + 0.34), f);
}

float cloudAt(vec3 p, float lod, bool fine) {
  float h = (p.y - uLayer.x) / uLayer.y;
  if (h <= 0.0 || h >= 1.0) return 0.0;
  vec2 q = p.xz - uDrift.xy;
  vec2 there = cover(q);
  float c = there.x;
  if (c <= 0.0) return 0.0;
  // Flat underneath, where the air is just cold enough, and as tall as there
  // is water for: the edge of a cloud is low.
  float hh = h / mix(0.20, 1.0, c);
  if (hh >= 1.0) return 0.0;
  float body = smoothstep(0.0, 0.10, hh) * (1.0 - hh * hh * hh * 0.75);
  // The wind blows harder higher up, so a cloud leans.
  vec3 s = vec3(q.x - h * 0.30, p.y, q.y - h * 0.19);
  float d = textureLod(uShape, s.xzy / 2.9, lod).r * body;
  // Asked for more than all of the sky, the holes between them close as well.
  d = remap01(d, 0.80 - 0.62 * c - max(uLayer.z - 0.9, 0.0) * 0.8, 1.0);
  if (d <= 0.0) return 0.0;
  // Frayed: threads at the bottom, small heads at the top.
  if (fine) {
    float e = textureLod(uFray, s.xzy / 0.53, lod).r;
    e = mix(1.0 - e, e, clamp(hh * 5.0, 0.0, 1.0));
    d = remap01(d, (1.0 - e) * 0.42, 1.0);
  }
  // A closed ceiling is not the same all over: darker where it is heavy.
  return min(d * 1.7, 1.0) * mix(1.0, 0.35 + 1.4 * there.y * there.y, smoothstep(0.7, 1.1, uLayer.z));
}
`;

const PHASES = `
float hg(float c, float g) { float k = 1.0 + g * g - 2.0 * g * c; return (1.0 - g * g) / (12.5663706 * k * sqrt(k)); }
`;

// ---------------------------------------------------------------------------
// Which place in the map a direction is. Round it goes across, and up from
// the horizon, where there is the most to see, in the finer steps.

const DOME = `
vec2 toDome(vec3 dir) {
  float e = asin(clamp(dir.y, 0.0, 1.0)) * 0.636619772;
  return vec2(atan(dir.z, dir.x) * 0.159154943 + 0.5, pow(e, 0.6666667));
}
vec3 fromDome(vec2 uv) {
  float e = pow(uv.y, 1.5) * 1.57079633, a = (uv.x - 0.5) * 6.28318531;
  return vec3(cos(a) * cos(e), sin(e), sin(a) * cos(e));
}
// What is seen this way now was seen that way when the clouds stood
// elsewhere by so many kilometres.
vec3 blown(vec3 dir, vec2 km, float height) {
  float y = max(dir.y, 0.015);
  vec3 p = dir * (height / y);
  p.xz -= km;
  return normalize(p);
}
`;

// The air, out of the table src/render/next/atmosphere.js fills.
const AIR = `
uniform sampler2D uSkyMap;
float hazePhase(float c) {
  const float g = 0.76;
  float k = max(1.0 + g * g - 2.0 * g * c, 1e-5);
  return 0.119366207 * (1.0 - g * g) * (1.0 + c * c) / ((2.0 + g * g) * k * sqrt(k));
}
vec3 airAt(vec3 dir, float soft) {
  float v = sqrt(asin(clamp(dir.y, 0.0, 1.0)) * 0.636619772);
  vec2 d = dir.xz, s = uSkySun.xz;
  float u = acos(clamp(dot(d, s) / max(sqrt(dot(d, d) * dot(s, s)), 1e-6), -1.0, 1.0)) / 3.14159265;
  vec2 size = vec2(textureSize(uSkyMap, 0));
  vec2 at = vec2((u * (size.x * 0.5 - 1.0) + 0.5) / size.x, (v * (size.y - 1.0) + 0.5) / size.y);
  vec3 a = textureLod(uSkyMap, at, 0.0).rgb, b = textureLod(uSkyMap, at + vec2(0.5, 0.0), 0.0).rgb;
  float c = dot(dir, uSkySun.xyz);
  return a + b * mix(hazePhase(c), 0.0796, soft);
}
vec3 airAt(vec3 dir) { return airAt(dir, 0.0); }
`;

// ---------------------------------------------------------------------------
// One strip of the map.

export const CLOUD_FS = `${HEAD}
${CAMERA_BLOCK}
${DENSITY}
${PHASES}
${DOME}
${AIR}
uniform sampler2D uPast;   // the map before this one
uniform vec4 uPastMove;    // xy how far the clouds have moved since, z how much of it to keep, w the height
uniform vec4 uWalk;        // x steps, y steps towards the light, z something that is different for every map
uniform vec3 uLight;       // what comes down on the clouds
uniform vec3 uAbove;       // the sky over them
uniform vec3 uBelow;       // and the city under them
uniform vec2 uEyeKm;
uniform float uIce;        // how much of the high cloud
uniform vec4 uAirThick;    // rgb what the air takes a kilometre, w what the haze takes from straight above
in vec2 vUv;
layout(location = 0) out vec4 outColour;

const float R0 = 6360.0;

// How far to a shell this high, from the street.
float toShell(float y, float h) {
  float b = R0 * y;
  return -b + sqrt(max(b * b + 2.0 * R0 * h + h * h, 0.0));
}

float noiseAt(vec2 px) { return fract(52.9829189 * fract(dot(px, vec2(0.06711056, 0.00583715)))); }

// What is left of the light of something this far off and this high up. The
// haze lies in the lowest kilometre or two and the air thins out over eight.
vec3 through(float t, float h) {
  return exp(-t / h * (uAirThick.w * (1.0 - exp(-h / 1.2)) + uAirThick.rgb * 8.0 * (1.0 - exp(-h / 8.0))));
}

void main() {
  vec3 dir = fromDome(vUv);
  float t0 = toShell(dir.y, uLayer.x), t1 = toShell(dir.y, uLayer.x + uLayer.y);
  float turn = fract(noiseAt(gl_FragCoord.xy) + uWalk.z * 0.61803399);
  int steps = int(uWalk.x), towards = int(uWalk.y);
  // Never more than so much of it at a flat angle: what is behind that is
  // behind the haze.
  t1 = min(t1, t0 + 26.0);
  float dt = (t1 - t0) / float(steps);
  float c = dot(dir, uSunDir.xyz);
  vec3 light = vec3(0.0);
  float left = 1.0, far = 0.0, seen = 0.0;
  float t = t0 + dt * turn;
  for (int i = 0; i < steps && left > 0.012; i++, t += dt) {
    if (t > 130.0) break;
    vec3 p = dir * t;
    // Over a round earth.
    float h = p.y + dot(p.xz, p.xz) / (2.0 * R0);
    vec3 at = vec3(p.x + uEyeKm.x, h, p.z + uEyeKm.y);
    float lod = clamp(log2(t * 0.045 + 0.4), 0.0, 4.0);
    float d = cloudAt(at, lod, t < 24.0);
    if (d <= 0.0) continue;
    // What is between here and the light, in steps that get longer.
    float deep = 0.0, was = 0.0;
    for (int k = 1; k <= towards; k++) {
      float s = 0.055 * (exp2(float(k)) - 1.0);
      deep += cloudAt(at + uSunDir.xyz * (s + was) * 0.5, lod + float(k) * 0.4, false) * (s - was);
      was = s;
    }
    deep *= uLayer.w;
    // Light that has been thrown about in there gets further than light that
    // has not, and has forgotten where it came from: each time round counts
    // for half, fades half as fast and is half as lopsided.
    float sun = 0.0, share = 1.0;
    for (int k = 0; k < 4; k++) {
      sun += share * exp(-deep * share) * mix(hg(c, 0.80 * share), hg(c, -0.18 * share), 0.32);
      share *= 0.5;
    }
    float hh = clamp((h - uLayer.x) / uLayer.y, 0.0, 1.0);
    // In a thin edge there is less to be thrown about in.
    float thick = 1.0 - 0.55 * exp(-d * 7.0) * smoothstep(0.6, -0.4, c);
    // And what has found its way through all of it comes out underneath, from
    // every side alike: less the thicker it is, but far from nothing.
    float soaked = 0.44 * max(uSunDir.y, 0.03) / (1.0 + 0.22 * deep);
    vec3 glow = uLight * (3.14159265 * 1.55 * sun * thick + soaked)
      + uAbove * mix(0.22, 0.92, hh) + uBelow * mix(0.55, 0.12, hh);
    float gone = exp(-d * uLayer.w * dt);
    light += left * (1.0 - gone) * glow;
    far += left * (1.0 - gone) * t;
    seen += left * (1.0 - gone);
    left *= gone;
  }
  far = seen > 0.0 ? far / seen : t0;
  // As good as closed is closed, or the sun would still show through it.
  left = max(0.0, (left - 0.013) / 0.987);

  // The air between here and there: it takes some of their light and puts its
  // own in its place, until they are gone in it at the horizon.
  vec3 air = airAt(dir);
  vec3 thru = through(far, uLayer.x + uLayer.y * 0.3);
  light = light * thru + air * (1.0 - left) * (1.0 - thru);

  // Ice, very high up and very thin, drawn out by the wind.
  float ice = toShell(dir.y, 8.6);
  vec2 q = (dir.xz * ice + uEyeKm - uDrift.zw);
  vec2 warp = textureLod(uShape, vec3(q / 90.0, 0.31), 0.0).rg - 0.5;
  vec2 along = vec2(q.x * 0.83 + q.y * 0.56, q.y * 0.83 - q.x * 0.56);
  float veil = textureLod(uShape, vec3(along / vec2(64.0, 17.0) + warp * 0.55, 0.77), 0.0).g;
  float wisp = textureLod(uShape, vec3(along / vec2(23.0, 5.0) + warp * 0.9, 0.43), 0.0).g;
  veil = smoothstep(0.50, 0.92, veil * 0.62 + wisp * 0.46) * uIce;
  vec3 iced = uLight * 3.14159265 * (0.10 + 0.55 * hg(c, 0.70)) + uAbove * 0.7;
  thru = through(ice, 8.6);
  light += left * veil * (iced * thru + air * (1.0 - thru));
  outColour = vec4(light, left * (1.0 - veil));
  float low = smoothstep(0.0, 0.035, dir.y);
  outColour = mix(vec4(0.0, 0.0, 0.0, 1.0), outColour, low);

  if (uPastMove.z > 0.0) {
    vec4 old = textureLod(uPast, toDome(blown(dir, uPastMove.xy, uPastMove.w)), 0.0);
    outColour = mix(outColour, old, uPastMove.z);
  }
}
`;

// ---------------------------------------------------------------------------
// The shadows they throw: how much of the sun gets through to each place on
// the ground, for some kilometres round.

export const CLOUD_SHADE_FS = `${HEAD}
${CAMERA_BLOCK}
${DENSITY}
uniform vec4 uShadeAt;     // xy the middle in kilometres, z how far across
in vec2 vUv;
layout(location = 0) out vec4 outColour;
void main() {
  vec2 at = uShadeAt.xy + (vUv - 0.5) * uShadeAt.z;
  vec3 up = uSunDir.xyz / max(uSunDir.y, 0.06);
  vec3 p = vec3(at.x, 0.0, at.y) + up * uLayer.x;
  const int STEPS = 14;
  float dt = uLayer.y / float(STEPS);
  float run = min(length(up), 5.0) * dt;
  float deep = 0.0;
  for (int i = 0; i < STEPS; i++) deep += cloudAt(p + up * (float(i) + 0.5) * dt, 1.0, false);
  // Not black under one: a good part of what goes in comes out underneath.
  float t = exp(-deep * run * uLayer.w * 0.45);
  outColour = vec4(mix(0.10, 1.0, t), 0.0, 0.0, 1.0);
}
`;

// ---------------------------------------------------------------------------
// What the passes of the second renderer include to look at the sky.

export const SKY_PARTS = `
${DOME}
${AIR}
uniform sampler2D uCloudOld;
uniform sampler2D uCloudNew;
uniform sampler2D uShadeMap;
uniform vec4 uCloudMix;    // x how far from the old map to the new, y how much of either, z the height, w the last mip
uniform vec4 uCloudMove;   // how far the clouds have moved since the old map was drawn, and since the new
uniform vec4 uShadeAt;     // xy the middle in kilometres, z how far across, w how dark

// What the clouds send down this way, and in alpha how much of what is behind
// them gets through. rough from nought, a mirror, to one.
vec4 cloudsAt(vec3 dir, float rough) {
  if (uCloudMix.y <= 0.0 || dir.y <= 0.0) return vec4(0.0, 0.0, 0.0, 1.0);
  float lod = rough * uCloudMix.w;
  vec4 a = textureLod(uCloudOld, toDome(blown(dir, uCloudMove.xy, uCloudMix.z)), lod);
  vec4 b = textureLod(uCloudNew, toDome(blown(dir, uCloudMove.zw, uCloudMix.z)), lod);
  return mix(vec4(0.0, 0.0, 0.0, 1.0), mix(a, b, uCloudMix.x), uCloudMix.y);
}

// The colour of the air towards the horizon that way: what haze looks like.
vec3 hazeAt(vec3 dir) {
  vec3 d = normalize(vec3(dir.x, clamp(dir.y, 0.03, 0.6), dir.z));
  return min(airAt(d, 0.35), vec3(6.0));
}

// How much of the sun gets past the clouds to here.
float cloudShade(vec3 world) {
  if (uShadeAt.w <= 0.0) return 1.0;
  vec2 g = (world.xz - uSunDir.xz / max(uSunDir.y, 0.06) * world.y) * 0.001;
  vec2 uv = (g - uShadeAt.xy) / uShadeAt.z + 0.5;
  vec2 e = min(uv, 1.0 - uv);
  float in_ = smoothstep(0.0, 0.08, min(e.x, e.y));
  return mix(1.0, textureLod(uShadeMap, uv, 0.0).r, uShadeAt.w * in_);
}
`;

// And all of it in one direction, for where there is nothing else to see.
// It needs the noise of common.js for the stars and the moon.
export const SKY_NEXT = `${SKY_PARTS}
vec3 skyNext(vec3 dir) {
  float night = uSkyZenith.w;
  vec3 col = airAt(dir);
  float c = dot(dir, uSkySun.xyz);
  // The sun is half a degree across, and there is nothing brighter.
  float disc = smoothstep(0.9999845, 0.9999915, c) * smoothstep(-0.010, 0.004, dir.y);
  col += uSunColour.rgb * disc * 2600.0 * step(uSkySun.w, 0.0);
  float moon = uSkySun.w;
  if (moon > 0.001) {
    float m = dot(dir, uSunDir.xyz);
    float rim = smoothstep(0.999966, 0.999978, m);
    if (rim > 0.0) {
      vec3 side = normalize(cross(uSunDir.xyz, vec3(0.0, 1.0, 0.0)));
      vec2 on = vec2(dot(dir, side), dot(dir, cross(side, uSunDir.xyz))) * 230.0;
      float plains = smoothstep(0.42, 0.62, fbm(on * 1.6 + 7.0));
      col += vec3(1.0, 0.96, 0.88) * mix(2.6, 1.5, plains) * rim * moon;
    }
    col += vec3(0.42, 0.52, 0.72) * (0.055 * pow(max(m, 0.0), 1200.0) + 0.020 * pow(max(m, 0.0), 90.0)) * moon;
  }
  if (night > 0.02 && dir.y > -0.02) {
    vec2 sp = dir.xz / max(dir.y + 0.35, 0.05) * 42.0;
    vec3 q = cells(sp);
    float star = smoothstep(0.055, 0.0, q.x) * step(0.86, q.z);
    float twinkle = 0.6 + 0.4 * sin(uCamPos.w * 2.7 + q.z * 43.0);
    col += vec3(0.85, 0.9, 1.0) * star * twinkle * night * night * 1.4 * smoothstep(-0.02, 0.18, dir.y);
  }
  vec4 over = cloudsAt(dir, 0.0);
  col = col * over.a + over.rgb;
  // A flash lights the cloud from inside, here more and there less.
  if (uWeather.z > 0.001) {
    float inside = 0.25 + 1.5 * fbm(dir.xz / (max(dir.y, 0.0) + 0.22) * 0.9 + floor(uCamPos.w * 0.5) * 3.7);
    col += vec3(0.75, 0.8, 1.0) * uWeather.z * (0.08 + 0.55 * (1.0 - over.a) * inside * inside);
  }
  // Under the horizon there is only the haze over the ground.
  vec3 ground = vec3(0.17, 0.16, 0.145) * (uSunColour.rgb * max(uSunDir.y, 0.0) + uSkyZenith.rgb);
  return mix(col, mix(hazeAt(dir), ground, 0.45), smoothstep(0.0, -0.09, dir.y));
}
`;
