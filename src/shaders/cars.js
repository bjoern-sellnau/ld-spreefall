// The cars, driving and parked: paint, glass, and what is behind the glass.
//
// The shape comes out of src/render/coach.js and has nothing on it. Everything
// one would call the design is painted on here by formula, in metres of the car:
// the gaps round the doors, the lamps and what is in them, the grille, the
// rubber round the windows, the spokes from further off. A line of the car is
// as sharp from a hand's breadth as it is from across the street, and there is
// no picture of any of it anywhere.
//
// A window is looked through. The ray that meets the glass goes on into a room
// with a dashboard, a wheel, seats and perhaps somebody in one of them, and out
// again on the other side if nothing is in its way. What the glass mirrors on
// top of that is the light's business and not done here, in the second renderer;
// the first one has a street of its own to mirror.
//
// What has happened to a car is on it: panels pushed in, holes where they were
// shot, glass that has gone, bumpers that lie in the road, and when it has
// burnt, no paint, no glass and no tyres.
//
// Built twice like everything else. The sources are in docs/PLAN.md, phase 162.

import { VERSION, CAMERA_BLOCK, NOISE, SHADOW, FOG, LAMPS } from './common.js';
import { GBUFFER_OUT } from './gbuffer.js';
import { RELIEF } from './relief.js';
import { PANEL as Q, COACH_REACH, COACH_ALONG } from '../render/coach.js';

/** How many places on one car can be marked, and by how many cars. */
export const MARKS = 12, MARKED = 64;
/** What a car can have on it or do, a bit each. */
export const CARRIES = { LAMPS: 1, BRAKE: 2, LEFT: 4, RIGHT: 8, TAXI: 16, DRIVER: 32, MOVES: 64, SKY: 128, BLACKRIM: 256 };
/** Over those bits, the wheel it has lost, from one to four, or nought. */
export const LOST = 512;
/** After what has broken, as src/game/dents.js has it, the bit that says something has driven over it. */
export const FLAT = 256;
/** Lines of numbers the shader paints a car by: formOf in src/render/coach.js. */
const FORM = 14;
/** The letters and figures of the plates, in one small picture: how many to a line, and how many lines. */
export const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789', GLYPH_COLS = 8, GLYPH_ROWS = 5;

const CHASSIS = `
layout(location = 0) in vec3 aPos;       // of ${COACH_REACH} metres
layout(location = 1) in float aKind;     // what it belongs to, and on which wheel
layout(location = 2) in vec4 aNormal;
layout(location = 3) in vec2 aOn;        // whereabouts on it, of ${COACH_ALONG}
layout(location = 4) in vec4 iPlace;     // where it stands, and which way it faces
layout(location = 5) in vec4 iLean;      // nose up, over to the right, how far its wheels have turned, how they steer
layout(location = 6) in vec4 iBody;      // the body on its springs: up, nose up, over; and how much of the tyres is left
layout(location = 7) in vec4 iLook;      // its paint, and how much metal is in it
layout(location = 8) in vec4 iWho;       // a number of its own, its plates, its row of marks, and what it carries
layout(location = 9) in vec4 iState;     // how burnt, how it glows, what has broken, how dirty
layout(location = 10) in vec4 iDent;     // how far in the nose, the tail, the left and the right are
layout(location = 11) in vec4 iPast;     // where it was a frame ago
layout(location = 12) in vec4 iPastLean;
uniform vec4 uForm[${FORM}];
uniform highp sampler2D uMarks;

mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
mat3 rotZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }
bool has(float bits, int what) { return (int(bits + 0.5) & what) != 0; }

float knot(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float bumps(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(knot(i), knot(i + vec3(1, 0, 0)), f.x), mix(knot(i + vec3(0, 1, 0)), knot(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(knot(i + vec3(0, 0, 1)), knot(i + vec3(1, 0, 1)), f.x), mix(knot(i + vec3(0, 1, 1)), knot(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}

/** A corner of a wheel, which turns and steers, and goes in with the side it is on. */
vec3 rolled(vec3 p, int wheel, float spin, float steer, inout vec3 n) {
  float side = sign(p.x), in_ = side < 0.0 ? iDent.z : iDent.w;
  vec3 hub = vec3(side * (uForm[0].y - 0.12), uForm[1].z, wheel < 3 ? uForm[1].x : uForm[1].y);
  mat3 turn = rotX(spin);
  if (wheel < 3) turn = rotY(steer) * turn;
  turn = rotZ(side * in_ * 0.20) * turn;
  n = turn * n;
  return hub + turn * (p - hub) + vec3(-side * in_ * uForm[0].y * 0.30, 0.0, wheel < 3 ? iDent.x * 0.07 : -iDent.y * 0.05);
}

/** The place of a corner in its own car, with everything that has happened to it. hurt is how badly it is bent there. */
vec3 bent(vec3 p, inout vec3 n, int part, int wheel, out float hurt) {
  hurt = 0.0;
  bool rolls = wheel > 0;
  // What is not there: a sign that is not a taxi's, mirrors that were driven off or have melted.
  bool off = part == ${Q.SIGN} && (!has(iWho.w, ${CARRIES.TAXI}) || iState.x > 0.6);
  if (part == ${Q.MIRROR} || part == ${Q.BACKGLASS}) off = off || iState.x > 0.85 || (p.x > 0.5 && iDent.w > 0.65) || (p.x < -0.5 && iDent.z > 0.65);
  // A wheel that has been blown off leaves the disc it was bolted to.
  if (rolls && part != ${Q.DISC} && wheel == (int(iWho.w + 0.5) / ${LOST}) % 8) off = true;
  if (off) return vec3(0.0, 0.4, 0.0);
  if (rolls) {
    // Without its tyre it stands on the rim.
    vec2 hub = vec2(uForm[1].z, wheel < 3 ? uForm[1].x : uForm[1].y);
    if (part == ${Q.TYRE}) p.yz = hub + (p.yz - hub) * mix(0.69, 1.0, iBody.w);
    return rolled(p, wheel, iLean.z, iLean.w, n);
  }
  // A side goes in by as much as it has taken, most at its edge, and not evenly.
  if (dot(iDent, vec4(1.0)) > 0.001) {
    float fz = clamp(-p.z / uForm[0].x, -1.0, 1.0), fx = clamp(p.x / uForm[0].y, -1.0, 1.0);
    vec4 w = vec4(smoothstep(0.3, 1.0, fz), smoothstep(0.3, 1.0, -fz), smoothstep(0.35, 1.0, -fx), smoothstep(0.35, 1.0, fx));
    vec4 d = iDent * w;
    vec3 q = p * vec3(3.3, 4.6, 3.3) + iWho.x * 31.0;
    float wob = 0.35 + 1.25 * bumps(q);
    p += vec3((d.z - d.w) * uForm[0].y * 0.40, -(d.x + d.y) * 0.16 * p.y, (d.x - d.y) * uForm[0].x * 0.24) * wob;
    hurt = clamp(d.x + d.y + d.z + d.w, 0.0, 1.0);
    n = normalize(n + (vec3(bumps(q * 1.7), bumps(q * 1.7 + 9.0), bumps(q * 1.7 + 23.0)) - 0.5) * hurt * 1.5);
  }
  int row = int(iWho.z);
  if (row >= 0) {
    for (int i = 0; i < ${MARKS}; i++) {
      vec4 m = texelFetch(uMarks, ivec2(i, row), 0);
      if (m.w <= 0.0) break;
      if (m.w < 0.05) continue;
      int side = int(m.z + 0.5);
      vec3 out_ = side == 0 ? vec3(0.0, 0.0, -1.0) : side == 1 ? vec3(0.0, 0.0, 1.0) : side == 2 ? vec3(-1.0, 0.0, 0.0) : vec3(1.0, 0.0, 0.0);
      if (dot(n, out_) < 0.1) continue;
      vec2 q = vec2(side < 2 ? p.x : p.z, p.y) - m.xy;
      float k = 1.0 - dot(q, q) / (m.w * m.w);
      if (k > 0.0) p -= out_ * min(0.11, m.w * 0.26) * k * k;
    }
  }
  // Something has driven over it: the cabin is gone and the rest is half as high.
  if (has(iState.z, ${FLAT})) {
    float belt = uForm[12].w;
    p.x *= 1.0 + 0.07 * smoothstep(0.2, 0.7, p.y);
    p.y = min(p.y, belt) * 0.62 + max(p.y - belt, 0.0) * 0.14;
    hurt = max(hurt, 0.8);
  }
  // Burnt out, the roof hangs.
  p.y -= smoothstep(0.5, 1.0, iState.x) * smoothstep(uForm[12].w, uForm[10].x + 3.0, p.y) * 0.25 * (1.0 - p.x * p.x / (uForm[0].y * uForm[0].y));
  // The body on its springs.
  vec3 c = vec3(0.0, 0.5, 0.0);
  mat3 sway = rotZ(iBody.z) * rotX(iBody.y);
  n = sway * n;
  return c + sway * (p - c) + vec3(0.0, iBody.x, 0.0);
}
`;

export const CARS_VS = `${VERSION}
precision highp float;
precision highp int;
${CAMERA_BLOCK}
${CHASSIS}
out vec4 vWorld;         // and how far off it is
out vec4 vNormal;        // and what it belongs to
out vec4 vFaces;         // the way it faced when it was built, and how bent it is
out vec3 vBind;
out vec2 vOn;
flat out vec3 vEye;      // where the eye is, as the car has it
flat out vec4 vLook;
flat out vec4 vWho;
flat out vec4 vState;
#ifdef GBUFFER
uniform mat4 uRelNow;    // metres from the eye to the screen, unshaken
uniform mat4 uRelPast;   // the same, a frame ago
uniform vec3 uEyePast;   // and where the eye was
out vec3 vHere;
out vec3 vWas;
#endif

void main() {
  int kind = int(aKind + 0.5), part = kind & 31, wheel = kind >> 5;
  vec3 p = aPos * ${COACH_REACH.toFixed(1)}, n = aNormal.xyz;
  vBind = p;
  vOn = aOn * ${COACH_ALONG.toFixed(1)};
  vLook = iLook; vWho = iWho; vState = iState;
  float hurt;
  vec3 q = bent(p, n, part, wheel, hurt);
  vFaces = vec4(aNormal.xyz, hurt);
  mat3 body = rotY(-iPlace.w) * rotZ(iLean.y) * rotX(iLean.x);
  vec3 world = body * q + iPlace.xyz;
  vWorld = vec4(world, length(world - uCamPos.xyz));
  vNormal = vec4(body * n, float(part));
  // Into the car with it, off its springs again.
  vec3 c = vec3(0.0, 0.5, 0.0);
  vEye = transpose(rotZ(iBody.z) * rotX(iBody.y)) * (transpose(body) * (uCamPos.xyz - iPlace.xyz) - c - vec3(0.0, iBody.x, 0.0)) + c;
  gl_Position = uViewProj * vec4(world, 1.0);
#ifdef GBUFFER
  vec3 was = world;
  if (has(iWho.w, ${CARRIES.MOVES})) {
    vec3 r = q, m = n;
    if (wheel > 0) r = rolled(p, wheel, iPastLean.z, iPastLean.w, m);
    was = rotY(-iPast.w) * rotZ(iPastLean.y) * rotX(iPastLean.x) * r + iPast.xyz;
  }
  vHere = (uRelNow * vec4(world - uCamPos.xyz, 1.0)).xyw;
  vWas = (uRelPast * vec4(was - uEyePast, 1.0)).xyw;
#endif
}
`;

export const CARS_SHADOW_VS = `${VERSION}
precision highp float;
precision highp int;
${CHASSIS}
uniform mat4 uLightViewProj;
void main() {
  int kind = int(aKind + 0.5);
  vec3 n = aNormal.xyz;
  float hurt;
  vec3 q = bent(aPos * ${COACH_REACH.toFixed(1)}, n, kind & 31, kind >> 5, hurt);
  gl_Position = uLightViewProj * vec4(rotY(-iPlace.w) * rotZ(iLean.y) * rotX(iLean.x) * q + iPlace.xyz, 1.0);
}
`;

// ---------------------------------------------------------------------------
// The dark under a car. In the shade there is no shadow to say that it stands
// on the ground, only that hardly any of the sky gets in under it.

export const CARS_DARK_VS = `${VERSION}
precision highp float;
${CAMERA_BLOCK}
layout(location = 0) in vec4 iPlace;     // where it stands, and which way it faces
layout(location = 1) in vec4 iLean;      // nose up, over to the right; half its width and length
out vec2 vAt;
flat out vec3 vCar;
const float ROUND = 0.8;                 // metres round it that still know of it

mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
mat3 rotZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }

void main() {
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
  vAt = q * (iLean.zw + ROUND);
  vec3 world = rotY(-iPlace.w) * rotZ(iLean.y) * rotX(iLean.x) * vec3(vAt.x, 0.01, vAt.y) + iPlace.xyz, to = uCamPos.xyz - world;
  float far = length(to);
  vCar = vec3(iLean.zw, 1.0 - smoothstep(80.0, 110.0, far));
  gl_Position = uViewProj * vec4(world, 1.0);
  // With two wheels on a kerb there is ground over the plane they stand in. It
  // is as dark there, so the sheet stays where it is and only counts as nearer.
  vec4 near = uViewProj * vec4(world + to / far * min(0.40, far * 0.2), 1.0);
  gl_Position.z = near.z / near.w * gl_Position.w;
}
`;

export const CARS_DARK_FS = `${VERSION}
precision highp float;
in vec2 vAt;
flat in vec3 vCar;
#ifdef GBUFFER
layout(location = 0) out vec4 gAlbedo;
layout(location = 1) out vec4 gNormal;
layout(location = 2) out vec4 gEmissive;
#else
layout(location = 0) out vec4 fragColour;
#endif
void main() {
  vec2 q = abs(vAt) - vCar.xy + 0.30;
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.24;
  // Beside it its flank takes half of the sky and less from further off; under it
  // what is left comes in over the ground, through a gap a hand high.
  float sky = d > 0.0 ? 1.0 - 0.5 * (1.0 - d / sqrt(d * d + 1.1)) * (1.0 - smoothstep(0.30, 0.78, d)) : 0.5 * (1.0 + d / sqrt(d * d + 0.05));
#ifdef GBUFFER
  // All of the light of the sky goes by the last number of the first picture. The rest is multiplied by one.
  gAlbedo = vec4(vec3(1.0), mix(1.0, max(sky, 0.05), vCar.z));
  gNormal = vec4(1.0); gEmissive = vec4(1.0);
#else
  // Here the light is mixed already, and next to a car half of it is the sun's.
  fragColour = vec4(vec3(mix(1.0, d > 0.0 ? mix(1.0, sky, 0.7) : max(sky * 0.92, 0.12) + 0.19 * smoothstep(-0.10, 0.0, d), vCar.z)), 1.0);
#endif
}
`;

export const CARS_FS = `${VERSION}
precision highp float;
precision highp int;
${CAMERA_BLOCK}
${NOISE}
${SHADOW}
${FOG}
${LAMPS}
in vec4 vWorld;
in vec4 vNormal;
in vec4 vFaces;
in vec3 vBind;
in vec2 vOn;
flat in vec3 vEye;
flat in vec4 vLook;
flat in vec4 vWho;
flat in vec4 vState;
uniform vec4 uForm[${FORM}];
uniform highp sampler2D uMarks;
uniform mediump sampler2D uGlyphs;
uniform int uNet;        // how fine the net is: what it has no corners for is painted
${GBUFFER_OUT}
#ifdef GBUFFER
in vec3 vHere;
in vec3 vWas;
layout(location = 3) out vec2 gMotion;
#endif
${RELIEF}

bool has(float bits, int what) { return (int(bits + 0.5) & what) != 0; }

// What this place is made of, as far as it has been found out.
vec3 albedo, emissive;
float rough, metal, high, open_;
vec3 pix;                // how far it is from one pixel to the next, across, up and along the car

float boxed(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
/** How much of a pixel lies within, d being how far outside it is. */
float in_(float d, float f) { return clamp(0.5 - d / max(f, 1e-4), 0.0, 1.0); }
/** And how much of it a line covers that is half so wide: paler and not thinner once it is less than a pixel. */
float thin(float d, float w, float f) { float k = max(w, f * 0.55); return clamp((k - abs(d)) / max(f, 1e-4) + 0.5, 0.0, 1.0) * w / k; }

// --- the weather of a street, for what looks at it through two windows or in a mirror
vec3 skyAt(float up) { return mix(uSkyHorizon.rgb, uSkyZenith.rgb, sqrt(clamp(up, 0.0, 1.0))); }
vec3 outside(vec3 d, float soft) {
  float turn = atan(d.x, d.z) * 4.0, i = floor(turn), f = fract(turn);
  float roofs = mix(0.17 + 0.17 * hash11(i + 3.0), 0.17 + 0.17 * hash11(i + 4.0), step(0.5, f));
  vec3 dome = mix(uSkyHorizon.rgb, uSkyZenith.rgb, 0.45);
  float lit = max(dot(normalize(vec2(d.x, d.z) + 1e-4), -uSunDir.xz), 0.0) * uSunColour.w;
  vec3 wall = vec3(0.30, 0.27, 0.23) * (uSunColour.rgb * lit * 0.55 + dome * 0.75);
  vec3 street = vec3(0.17, 0.16, 0.15) * (uSunColour.rgb * max(uSunDir.y, 0.0) * 0.6 + dome * 0.9);
  // By night the lamps and the windows do it.
  wall += vec3(0.034, 0.025, 0.014) * uSkyZenith.w * (0.4 + 1.6 * step(0.62, hash12(floor(vec2(turn * 5.0, d.y * 30.0)))));
  vec3 c = mix(street, wall, smoothstep(-0.12 - soft, 0.02 + soft, d.y));
  return mix(c, skyAt(d.y) * 1.25, smoothstep(roofs - 0.015 - soft, roofs + 0.015 + soft, d.y));
}

/** A block that leans back a little, for what is upholstered. */
float block(vec3 o, vec3 d, vec3 c, vec3 b, out vec3 n) {
  const mat3 lean = mat3(1.0, 0.0, 0.0, 0.0, 0.9781, 0.2079, 0.0, -0.2079, 0.9781);
  vec3 q = (o - c) * lean, e = d * lean, i = 1.0 / (abs(e) + 1e-5) * sign(e + 1e-9), k = abs(i) * b, a = -i * q - k, z = -i * q + k;
  float t = max(max(a.x, a.y), a.z);
  if (t > min(min(z.x, z.y), z.z) || t < 0.0) return 1e3;
  // Round at its edges as far as the light goes.
  vec3 at = (q + e * t) / b;
  n = lean * normalize(at * at * at * at * at + 0.001);
  return t;
}

float ball(vec3 o, vec3 d, vec3 c, vec3 r, out vec3 n) {
  vec3 q = (o - c) / r, e = d / r;
  float a = dot(e, e), b = dot(q, e), k = b * b - a * (dot(q, q) - 1.0);
  if (k < 0.0) return 1e3;
  float t = (-b - sqrt(k)) / a;
  if (t < 0.0) return 1e3;
  n = normalize((q + e * t) / r);
  return t;
}

/** Into the car through the glass at o, and what one sees there; out_ says that it is the street on the other side. */
vec3 cabin(vec3 o, vec3 d, out bool out_) {
  out_ = false;
  vec4 at = uForm[10], room = uForm[11];
  float belt = uForm[12].w, own = vWho.x, t = 1e3, k;
  bool burnt = vState.x > 0.3;
  vec3 dome = mix(uSkyHorizon.rgb, uSkyZenith.rgb, 0.4);
  // Half the sky comes in through the windows, and some of the sun off the seats.
  vec3 light = dome * 0.62 + uSunColour.rgb * max(uSunDir.y, 0.0) * 0.10 * uSunColour.w + vec3(0.030, 0.022, 0.013) * uSkyZenith.w;
  vec3 cloth = burnt ? vec3(0.050, 0.044, 0.040) : own < 0.72 ? vec3(0.030, 0.031, 0.034) : own < 0.90 ? vec3(0.085, 0.082, 0.078) : vec3(0.215, 0.165, 0.110);
  vec3 c = vec3(0.0), n = vec3(0.0, 1.0, 0.0), m;
  float inner = room.w, back = uForm[7].w - 0.10;
  // The room itself: whichever wall the ray leaves it by.
  vec3 lo = vec3(-inner, room.x, at.x - 0.75), hi = vec3(inner, room.z, back), e = ((mix(lo, hi, step(0.0, d))) - o) / (abs(d) + 1e-5) * sign(d + 1e-9);
  e = max(e, vec3(0.0));
  float leave = min(e.x, min(e.y, e.z));
  vec3 q = o + d * leave;
  if (leave == e.x) {
    bool pane = q.y > belt + 0.01 && q.y < room.z - 0.05 && abs(q.z - uForm[2].y) > 0.05 && abs(q.z - uForm[2].z - 0.12) > 0.05 && q.z > at.x - 0.35;
    if (pane) { c = outside(d, 0.03) * (burnt ? 1.0 : 0.62); out_ = true; }
    else c = (q.y < belt ? vec3(0.030) : vec3(0.075)) * light * (0.5 + 0.5 * smoothstep(room.x, belt, q.y));
  } else if (leave == e.y) c = d.y > 0.0 ? (burnt ? vec3(0.06, 0.05, 0.045) : vec3(0.300, 0.290, 0.270)) * light * 0.7 : vec3(0.012) * light;
  else if (d.z > 0.0) { out_ = q.y > belt + 0.02 && abs(q.x) < inner - 0.10; c = out_ ? outside(d, 0.03) * (burnt ? 1.0 : 0.55) : cloth * light * 0.6; }
  else { out_ = q.y > at.y; c = out_ ? outside(d, 0.03) * 0.68 : vec3(0.018) * light; }
  t = leave;
  // The dashboard, with a shine along the top of it.
  k = (at.y - o.y) / d.y;
  if (d.y < 0.0 && k > 0.0 && k < t && o.z + d.z * k < at.x) { t = k; vec3 g = o + d * k; c = vec3(0.026) * light * (0.8 + 0.5 * smoothstep(0.02, 0.0, abs(g.z - at.x + 0.05))); }
  k = (at.x - o.z) / d.z;
  if (k > 0.0 && k < t && o.y + d.y * k < at.y) {
    t = k; vec3 g = o + d * k; c = vec3(0.020) * light;
    float screen = boxed(vec2(g.x, g.y - at.y + 0.115), vec2(0.13, 0.055), 0.01);
    if (screen < 0.0) c = vec3(0.004) + (has(vWho.w, ${CARRIES.DRIVER}) ? vec3(0.10, 0.17, 0.26) * (0.4 + 0.6 * hash12(floor(g.xy * 60.0))) : vec3(0.0));
  }
  // The wheel stands on the left.
  if (!burnt || own > 0.3) {
    vec3 hub = vec3(-room.y, at.y - 0.01, at.x + 0.16), face = vec3(0.0, 0.40, 0.916);
    k = dot(hub - o, face) / dot(d, face);
    if (k > 0.0 && k < t) {
      vec3 g = o + d * k - hub; float r = length(g);
      vec2 s = vec2(g.x, dot(g, vec3(0.0, 0.916, -0.40)));
      if (abs(r - 0.178) < 0.013 || r < 0.055 || (r < 0.178 && (abs(s.y) < 0.015 || (abs(s.x) < 0.015 && s.y < 0.0)))) { t = k; c = vec3(0.022) * light * 1.2; }
    }
  }
  // Seats: a back and a rest for the head, in front and behind.
  for (int i = 0; i < 4; i++) {
    float x = (i & 1) == 0 ? -room.y : room.y, z = i < 2 ? at.z : at.w;
    if (z > back - 0.10) continue;
    k = block(o, d, vec3(x, belt - 0.13, z), vec3(i < 2 ? 0.225 : 0.29, 0.330, 0.060), m);
    if (k < t) { t = k; n = m; c = cloth * light * (0.55 + 0.45 * m.y) * (burnt ? 0.6 + 0.8 * step(0.5, fract((o.y + d.y * k) * 24.0)) : 1.0); }
    if (burnt) continue;
    k = block(o, d, vec3(x, belt + 0.275, z + 0.090), vec3(0.125, 0.062, 0.040), m);
    if (k < t) { t = k; n = m; c = cloth * light * (0.60 + 0.40 * m.y); }
  }
  // And whoever is driving.
  if (has(vWho.w, ${CARRIES.DRIVER})) {
    float u = fract(own * 17.3);
    vec3 coat = u < 0.4 ? vec3(0.045, 0.055, 0.085) : u < 0.7 ? vec3(0.110, 0.100, 0.090) : vec3(0.160, 0.055, 0.045);
    vec3 skin = mix(vec3(0.45, 0.27, 0.19), vec3(0.16, 0.085, 0.055), fract(own * 5.9));
    k = ball(o, d, vec3(-room.y, belt - 0.13, at.z - 0.13), vec3(0.215, 0.310, 0.130), m);
    if (k < t) { t = k; c = coat * light * (0.55 + 0.45 * m.y); }
    k = ball(o, d, vec3(-room.y, belt + 0.255, at.z - 0.115), vec3(0.078, 0.115, 0.098), m);
    if (k < t) { t = k; vec3 g = o + d * k; c = (m.z > 0.1 - 0.6 * m.y || m.y > 0.62 ? vec3(0.050, 0.034, 0.022) : skin) * light * (0.60 + 0.40 * m.y); }
    k = ball(o, d, vec3(-room.y - 0.15, at.y + 0.035, at.x + 0.19), vec3(0.045, 0.040, 0.050), m);
    if (k < t) { t = k; c = skin * light; }
  }
  out_ = out_ && t == leave;
  return c;
}

/** The numbers and letters: how much of one covers this place, q in millimetres from the plate's lower left corner. */
float glyph(int g, vec2 q, vec2 size, float lod) {
  vec2 f = q / size;
  if (f.x < 0.0 || f.y < 0.0 || f.x > 1.0 || f.y > 1.0) return 0.0;
  vec2 cell = vec2(float(g % ${GLYPH_COLS}), float(g / ${GLYPH_COLS}));
  return textureLod(uGlyphs, (cell + 0.06 + 0.88 * vec2(f.x, 1.0 - f.y)) / vec2(${GLYPH_COLS}.0, ${GLYPH_ROWS}.0), lod).r;
}

void plate(vec2 at) {
  vec2 q = at * vec2(520.0, 110.0);
  float mm = length(fwidth(q)) * 0.7, lod = log2(max(mm * 64.0 / 48.0, 1.0));
  albedo = vec3(0.74, 0.74, 0.71); rough = 0.42;
  float edge = boxed(q - vec2(260.0, 55.0), vec2(256.0, 51.0), 8.0);
  int code = int(vWho.y + 0.5);
  float ink = 0.0;
  ink = max(ink, glyph(1, q - vec2(58.0, 17.0), vec2(47.0, 76.0), lod));
  ink = max(ink, glyph(code % 26, q - vec2(160.0, 17.0), vec2(47.0, 76.0), lod));
  ink = max(ink, glyph((code / 26) % 26, q - vec2(210.0, 17.0), vec2(47.0, 76.0), lod));
  int n = code / 676 + 1000;
  int d0 = n / 1000, d1 = (n / 100) % 10, d2 = (n / 10) % 10, d3 = n % 10;
  float s = floor((q.x - 285.0) / 53.0);
  if (s >= 0.0 && s < 4.0) ink = max(ink, glyph(26 + (s < 1.0 ? d0 : s < 2.0 ? d1 : s < 3.0 ? d2 : d3), q - vec2(285.0 + s * 53.0, 17.0), vec2(47.0, 76.0), lod));
  albedo = mix(albedo, vec3(0.010), ink);
  // The two seals between the town and the letters.
  float seal = min(length(q - vec2(133.0, 74.0)) - 17.0, length(q - vec2(133.0, 33.0)) - 15.0);
  albedo = mix(albedo, q.y > 55.0 ? vec3(0.10, 0.36, 0.20) : vec3(0.42, 0.44, 0.46), in_(seal, mm) * 0.9);
  // The blue end of it: a ring of stars over a D.
  float blue = in_(q.x - 45.0, mm);
  albedo = mix(albedo, vec3(0.010, 0.040, 0.300), blue);
  if (q.x < 46.0) {
    vec2 r = q - vec2(24.0, 74.0); float a = atan(r.y, r.x) / 6.2831853 * 12.0;
    float star = length(vec2(length(r) - 13.0, (fract(a) - 0.5) * 6.8)) - 2.3;
    albedo = mix(albedo, vec3(0.80, 0.62, 0.02), in_(star, mm));
    albedo = mix(albedo, vec3(0.75), glyph(3, q - vec2(13.0, 14.0), vec2(22.0, 32.0), lod));
  }
  albedo = mix(albedo, vec3(0.015), clamp(in_(-edge - 3.0, mm), 0.0, 1.0));
}

void paint(vec3 p, float nv, float near) {
  // Metal in the base coat throws the light back where it came from, and hardly to the side.
  float flakes = vLook.w;
  albedo = vLook.rgb * mix(1.0, 0.62 + 0.62 * nv * nv, flakes * 0.8);
  albedo *= 1.0 + flakes * near * 0.7 * (grit(floor(p * 850.0)) - 0.5);
  rough = 0.085; metal = 0.0;
}
void plastic(float dark) { albedo = vec3(dark); rough = 0.58; metal = 0.0; }
void chrome() { albedo = vec3(0.72, 0.73, 0.74); rough = 0.13; metal = 1.0; }

/** A step in the skin, one up below d of nought: never narrower than a pixel or two, or it would be a row of dots. */
float step_(float d, float w, float f) { return smoothstep(w + f * 1.6, -w - f * 1.6, d); }

/** A web of cracks in a pane, q from where it was hit: rays that are not quite straight, and chords from one to the next. */
float web(vec2 q, float seed, float size, float f) {
  const float N = 21.0;
  float r = length(q) + 1e-4, a = fract(atan(q.y, q.x) / 6.2831853 + 0.5) * N + 0.9 * (lumps(vec3(q * 5.0 / size, seed)) - 0.5), i = floor(a), u = a - i;
  float here = 0.55 * grit(vec3(mod(i + N, N), seed, 3.0)), next = 0.55 * grit(vec3(mod(i + 1.0 + N, N), seed, 3.0)), sector = mod(i - step(u, here) + N, N);
  float ray = thin(min(abs(u - here), abs(1.0 + next - u)) * r * 6.2831853 / N, 0.0010, f) * smoothstep(size * (0.55 + 0.45 * grit(vec3(sector, seed, 7.0))), size * 0.30, r);
  float k = log2(r / (0.045 * size)) * 1.7 + 0.9 * grit(vec3(sector, seed, 11.0)), ring = thin((0.5 - abs(fract(k) - 0.5)) * r * 0.41, 0.0008, f) * smoothstep(size * 0.62, size * 0.22, r);
  return max(ray, ring) + 0.45 * smoothstep(size * 0.16, size * 0.02, r);
}

/** A lamp is no brighter by day than by night, but the street is, and what burns red against the sun would be seen as pink. */
float byDay(float least) { return mix(least, 1.0, uSkyZenith.w); }

/** What is under the cover of a lamp: where in it, how large it is, and which way one looks into it. */
void headlamp(vec2 q, vec2 b, vec2 look, float d, float side, float f) {
  bool on = has(vWho.w, ${CARRIES.LAMPS}), broken = has(vState.z, 16);
  vec2 s = q + look * 0.045;
  // A dark tub, brushed towards its rim, with two lenses in it or one.
  float shade = 0.5 + 0.5 * sin(s.x * 90.0 + s.y * 40.0);
  albedo = vec3(0.030) + vec3(0.115) * smoothstep(-0.9 * b.y, 0.6 * b.y, s.y) * shade * 0.6;
  emissive = skyAt(0.4) * 0.05 * smoothstep(-0.3 * b.y, b.y, s.y);
  rough = 0.06; metal = 0.0;
  for (int i = 0; i < 2; i++) {
    vec2 c = vec2((float(i) - 0.42) * b.x * 0.72, 0.004);
    float r = min(b.y * 0.72, 0.036), l = length(s - c) / r;
    if (l > 1.25) continue;
    float ring = smoothstep(1.24, 1.12, l) * smoothstep(0.92, 1.02, l);
    albedo = mix(albedo, vec3(0.42), ring);
    if (l < 1.0) {
      vec3 g = vec3((s - c) / r, sqrt(1.0 - l * l));
      albedo = vec3(0.02);
      emissive = skyAt(0.5) * (0.06 + 0.42 * pow(max(dot(g, normalize(vec3(0.25, 0.75, 0.6))), 0.0), 14.0));
      if (on && !broken) emissive = vec3(1.0, 0.95, 0.84) * mix(3.0, 15.0, smoothstep(0.9, 0.2, l)) * (i == 0 || uSkyZenith.w > 0.4 ? 1.0 : 0.35);
    }
  }
  // The line of light along the foot of it that burns by day.
  float strip = thin(d + 0.0105, 0.0042, f) * smoothstep(0.35 * b.y, -0.25 * b.y, q.y);
  albedo = mix(albedo, vec3(0.46), strip);
  if (on && !broken) {
    bool blink = has(vWho.w, side > 0.0 ? ${CARRIES.RIGHT} : ${CARRIES.LEFT}) && fract(uCamPos.w * 1.5) < 0.5;
    emissive = mix(emissive, blink ? vec3(7.0, 2.1, 0.08) * byDay(0.45) : vec3(4.6, 4.8, 5.0), strip);
  }
  albedo = mix(albedo, vec3(0.008), smoothstep(-0.0045, 0.0, d));
  if (broken) { albedo = vec3(0.016) + 0.14 * step(0.90, grit(floor(vec3(q * 130.0, 3.0)))); emissive = vec3(0.0); rough = 0.75; high -= 0.012; }
}

void taillamp(vec2 q, vec2 b, vec2 look, float d, float side, float f) {
  bool on = has(vWho.w, ${CARRIES.LAMPS}) && uSkyZenith.w > 0.25, brake = has(vWho.w, ${CARRIES.BRAKE}), broken = has(vState.z, 32);
  vec2 s = q + look * 0.028;
  float cells_ = smoothstep(0.10, 0.34, abs(fract(s.x * 62.0) - 0.5)) * smoothstep(0.10, 0.34, abs(fract(s.y * 62.0) - 0.5));
  float ring = thin(d + 0.017, 0.006, f);
  albedo = mix(vec3(0.090, 0.003, 0.003), vec3(0.250, 0.008, 0.006), cells_);
  albedo = mix(albedo, vec3(0.330, 0.016, 0.012), ring);
  // The clear end of it, towards the middle, is the one that blinks.
  float clear_ = b.x > b.y ? in_(q.x + b.x * 0.52, f) * in_(abs(q.y) - b.y * 0.42, f) : in_(abs(q.y + b.y * 0.30) - b.y * 0.22, f);
  albedo = mix(albedo, vec3(0.34, 0.33, 0.31) * (0.6 + 0.4 * cells_), clear_);
  rough = 0.06; metal = 0.0;
  emissive = vec3(0.0);
  if (!broken) {
    if (on) emissive = vec3(1.9, 0.035, 0.020) * (ring * 1.6 + 0.12) * (1.0 - clear_);
    if (brake) emissive += vec3(6.5, 0.12, 0.06) * byDay(0.30) * (0.35 + 0.65 * cells_) * (1.0 - clear_);
    if (has(vWho.w, side > 0.0 ? ${CARRIES.RIGHT} : ${CARRIES.LEFT}) && fract(uCamPos.w * 1.5) < 0.5) emissive += vec3(6.0, 1.7, 0.05) * byDay(0.45) * clear_;
  } else { albedo = mix(vec3(0.018), vec3(0.20, 0.01, 0.01), step(0.80, grit(floor(vec3(q * 110.0, 5.0))))); rough = 0.7; high -= 0.010; }
  albedo = mix(albedo, vec3(0.008), smoothstep(-0.0035, 0.0, d));
}

/** An opening with something across it: 0 slats, 1 bars that stand, 2 a mesh, 3 slats with a bright one along the top, 4 a mesh and nothing bright. */
void grille(vec2 q, vec2 b, float d, int sort, float f) {
  albedo = vec3(0.010); rough = 0.55; metal = 0.0;
  float bar = 0.0;
  if (sort == 1) bar = thin(fract(q.x * 21.0) - 0.5, 0.15, f * 21.0);
  else if (sort == 2 || sort == 4) {
    vec2 g = vec2(q.x * 27.0, q.y * 31.0); g.x += 0.5 * mod(floor(g.y), 2.0);
    bar = 1.0 - smoothstep(0.30 - f * 14.0, 0.36 + f * 14.0, length((fract(g) - 0.5) * vec2(1.0, 0.95)));
    bar = 1.0 - bar;
  } else bar = thin(fract(q.y * 27.0) - 0.5, 0.14, f * 27.0);
  albedo = mix(albedo, vec3(0.034), bar);
  high += 0.004 * bar;
  if (sort > 0 && sort < 4) {
    float rim = sort == 3 ? thin(q.y - b.y + 0.007, 0.0045, f) : thin(d + 0.006, 0.0055, f);
    if (rim > 0.5) chrome();
  }
}

/** All of the skin: what is on it goes by where on the car it is. */
void skin(vec3 p, float round_, float nv, float near, vec2 look) {
  float y = p.y, a = abs(round_), r = uForm[0].z - a, side = sign(p.x), f = max(pix.y, max(pix.x, pix.z) * 0.6), fs = max(pix.x, pix.z);
  vec4 wheel = uForm[1], doors = uForm[2], eyes = uForm[5], tails = uForm[6], more = uForm[7], mouth = uForm[8], chin = uForm[9];
  float dF = length(vec2(p.z - wheel.x, y - wheel.z)), dR = length(vec2(p.z - wheel.y, y - wheel.z)), belt = uForm[12].w;
  bool ahead = p.z < wheel.x, behind = p.z > wheel.y, flank = !ahead && !behind;
  paint(p, nv, near);
  float gap = 0.0;
  // A line one can feel along the flank, and one over the sill.
  float crest = belt - 0.165 + 0.030 * p.z / uForm[0].x, along = smoothstep(wheel.x - 0.75, wheel.x + 0.2, p.z) * smoothstep(wheel.y + 0.75, wheel.y + 0.1, p.z);
  high += 0.0042 * step_(y - crest, 0.011, pix.y) * along;
  high -= 0.0065 * step_(y - 0.30 * (belt - 0.96) - 0.362, 0.032, pix.y) * (1.0 - step_(y - 0.28, 0.02, pix.y)) * along * float(flank);
  float sill = uForm[0].w;
  if (p.z > doors.x - 0.1 && p.z < doors.z + 0.1) {
    float lean = 0.045 * (y - 0.6), foot = sill + 0.085;
    float one = max(max(doors.x + lean - p.z, p.z - doors.y), foot - y);
    float two = max(max(max(doors.y - p.z, p.z - doors.z - 0.10 * (y - 0.7)), foot - y), wheel.w + 0.065 - dR);
    gap = max(thin(one, 0.0024, fs), thin(two, 0.0024, fs));
  }
  // Where the tank is filled, on the right.
  if (side > 0.0 && behind) gap = max(gap, thin(boxed(vec2(p.z - wheel.y - 0.04, y - belt + 0.150), vec2(0.082, 0.072), 0.030), 0.0018, f));
  float bumper = eyes.y - eyes.w - 0.016, last = tails.y > 0.95 ? 0.665 : 0.560;
  if (ahead && dF > wheel.w) {
    // The nose.
    gap = max(gap, thin(y - bumper + 0.10 * (a - eyes.x), 0.0020, pix.y) * step(eyes.x + eyes.z * 0.72, a));
    vec2 q = vec2(a - eyes.x, y - eyes.y - more.x * (a - eyes.x)), b = vec2(eyes.z, eyes.w * (1.0 - 0.22 * (a - eyes.x) / eyes.z));
    float d = boxed(q, b, eyes.w * 0.80);
    vec2 m = vec2(round_, y - (mouth.y + mouth.z) * 0.5), mb = vec2(mouth.x * (1.0 - (mouth.w > 0.5 && mouth.w < 2.5 ? 0.20 : 0.0) * (mouth.z - y) / (mouth.z - mouth.y)), (mouth.z - mouth.y) * 0.5);
    float dm = boxed(m, mb, min(mb.y * 0.7, 0.035));
    vec2 c = vec2(round_, y - (chin.y + chin.z) * 0.5), cb = vec2(chin.x * (1.0 - 0.12 * (y - chin.y) / (chin.z - chin.y)), (chin.z - chin.y) * 0.5);
    float dc = boxed(c, cb, 0.035), low = chin.y + 0.045;
    float fog = boxed(vec2(a - chin.x - 0.125, y - (chin.y + chin.z) * 0.5 + 0.01), vec2(0.070, cb.y * 0.72), 0.02);
    if (dc < 0.0) grille(c, cb, dc, 4, f);
    else if (fog < 0.0 && chin.x < 0.71) { plastic(0.012); high -= 0.006 * smoothstep(0.0, -0.01, fog); float l = length(vec2(a - chin.x - 0.125, y - (chin.y + chin.z) * 0.5 + 0.01)) - 0.030; if (l < 0.0) { albedo = vec3(0.10); emissive = skyAt(0.4) * 0.07; rough = 0.08; } }
    if (dm < 0.0) grille(m, mb, dm, int(mouth.w + 0.5), f);
    if (d < 0.0) headlamp(q, b, look, d, side, f);
    gap = max(gap, max(thin(d, 0.0022, f), max(thin(dm, 0.0018, f), thin(dc, 0.0018, f))));
    // What the maker puts there: a ring with nothing in it that anybody owns.
    float mark = length(vec2(round_, y - (mouth.w > 0.5 && mouth.w < 2.5 ? mouth.z - 0.062 : (mouth.y + mouth.z) * 0.5)) * vec2(1.0, 1.15));
    if (mark < 0.043) { if (mark > 0.034 || abs(round_) < 0.0045) chrome(); else { albedo = vec3(0.012); rough = 0.10; metal = 0.0; } gap = 0.0; high += 0.004; }
    if (y < chin.y - 0.012) { plastic(more.z > 0.5 ? 0.18 : 0.020); if (more.z > 0.5) { metal = 1.0; albedo = vec3(0.45); rough = 0.35; } }
    // The bumper has gone: a beam, and the radiator behind it.
    if (has(vState.z, 64) && y < bumper + 0.10 * (eyes.x - a) - 0.004) {
      float beam = boxed(vec2(a, y - 0.47), vec2(0.62, 0.055), 0.02);
      gap = 0.0; emissive = vec3(0.0); high -= 0.05 * smoothstep(0.0, 0.012, beam);
      if (beam < 0.0) { albedo = vec3(0.30, 0.31, 0.32); rough = 0.45; metal = 1.0; }
      else { plastic(0.012); albedo += 0.030 * step(0.5, fract(y * 130.0)) * step(a, 0.55); }
    }
  } else if (behind && dR > wheel.w) {
    // The tail.
    float lid = doors.w > 0.5 ? 0.66 : 0.63, foot = doors.w > 0.5 ? last : last + 0.10;
    gap = max(gap, thin(y - last, 0.0020, pix.y));
    gap = max(gap, thin(max(r - lid - 0.08 * (y - 0.6), foot - y), 0.0024, f));
    vec2 q = vec2(r - tails.x, y - tails.y - more.y * (r - tails.x)), b = tails.zw;
    float d = boxed(q, b, min(b.x, b.y) * 0.55);
    if (d < 0.0) { taillamp(q, b, look, d, side, f); gap *= 0.6; }
    gap = max(gap, thin(d, 0.0020, f));
    float back = boxed(vec2(r - 0.67, y - 0.415), vec2(0.075, 0.011), 0.005);
    if (back < 0.0) { albedo = vec3(0.260, 0.006, 0.006); rough = 0.12; metal = 0.0; }
    // Black where stones hit it, with a step over that.
    high += 0.0050 * step_(y - last + 0.105, 0.014, pix.y);
    if (y < last - 0.185 - 0.05 * smoothstep(0.62, 0.86, r)) {
      plastic(0.020);
      float pipe = boxed(vec2(r - 0.52, y - last + 0.262), vec2(0.055, 0.026), 0.022);
      if (pipe < 0.0 && fract(vWho.x * 7.7) > 0.45) { if (pipe > -0.007) chrome(); else albedo = vec3(0.004); gap = 0.0; }
    }
    float mark = length(vec2(r, y - (doors.w > 0.5 ? tails.y : chin.w - 0.085)) * vec2(1.0, 1.15));
    if (mark < 0.041) { if (mark > 0.032 || r < 0.0045) chrome(); else { albedo = vec3(0.012); rough = 0.10; metal = 0.0; } gap = 0.0; high += 0.004; }
    if (has(vState.z, 128) && y < last - 0.004) {
      float beam = boxed(vec2(r, y - 0.46), vec2(0.60, 0.050), 0.02);
      gap = 0.0; emissive = vec3(0.0); high -= 0.05 * smoothstep(0.0, 0.012, beam);
      if (beam < 0.0) { albedo = vec3(0.30, 0.31, 0.32); rough = 0.45; metal = 1.0; } else plastic(0.014);
    }
  }
  // Plastic along the foot of it, and round the wheels of one that means to leave the road.
  if (flank && y < sill + 0.030) plastic(0.020);
  if (more.z > 0.5) { float d = min(dF, dR) - wheel.w - 0.052; if (d < 0.0 || (flank && y < sill + 0.115)) { plastic(0.022); high += 0.004 * smoothstep(0.0, -0.008, d); gap = 0.0; } }
  albedo = mix(albedo, vec3(0.004), gap * 0.94);
  if (gap > 0.5) { metal = 0.0; rough = 0.5; }
  emissive *= 1.0 - gap;
  high -= 0.0035 * gap * smoothstep(0.0040, 0.0010, f);
  open_ = 0.42 + 0.58 * smoothstep(0.05, 0.85, y);
}

/** How far outside the glass this place of the cabin is, less than nought within a pane; which: 0 in front, 1 at the side, 2 behind. */
float paneAt(float a, float t, out int which) {
  vec4 q = uForm[3], s = uForm[4], tall = uForm[12];
  float front = boxed(vec2(a, (t - 0.525) * tall.x), vec2(q.x - 0.012, 0.415 * tall.x), 0.07);
  float back = max(s.w - a, boxed(vec2(0.0, (t - 0.565) * tall.z), vec2(1.0, 0.355 * tall.z), 0.02));
  float h = (t - 0.525) * tall.y, d = 1e3;
  d = min(d, boxed(vec2(a - (q.y + q.z) * 0.5, h), vec2((q.z - q.y) * 0.5, 0.405 * tall.y), 0.035));
  d = min(d, boxed(vec2(a - (q.w + s.x) * 0.5, h), vec2((s.x - q.w) * 0.5, 0.405 * tall.y), 0.035));
  if (s.z - s.y > 0.10) d = min(d, boxed(vec2(a - (s.y + s.z) * 0.5, h), vec2((s.z - s.y) * 0.5, 0.385 * tall.y), 0.045));
  which = a < q.x + 0.05 ? 0 : a > s.w - 0.06 ? 2 : 1;
  return which == 0 ? front : which == 2 ? back : d;
}

void main() {
  int part = int(vNormal.w + 0.5);
  vec3 p = vBind, world = vWorld.xyz, n = normalize(vNormal.xyz), faces = normalize(vFaces.xyz), V = normalize(uCamPos.xyz - world);
  vec3 px = dFdx(world), py = dFdy(world), into = normalize(p - vEye);
  float dist = vWorld.w, nv = max(dot(n, V), 0.0), own = vWho.x, burnt = vState.x, hurt = vFaces.w;
  pix = fwidth(p);
  float fine = max(length(pix), 1e-4), near = smoothstep(0.012, 0.0020, fine), close = smoothstep(0.0024, 0.0005, fine);
  albedo = vec3(0.02); emissive = vec3(0.0); rough = 0.6; metal = 0.0; high = 0.0; open_ = 1.0;
  int broke = int(vState.z + 0.5);
  float dirt = 0.0, f = max(pix.y, fine * 0.5);
  bool glass = false, through = false;
  // Which way one looks at a thing that lies behind its own cover, across and up.
  vec3 t = normalize(cross(vec3(0.0, 1.0, 0.0), faces)) * (p.x > 0.0 ? -1.0 : 1.0);
  vec2 look = vec2(dot(into, t), into.y) / max(-dot(into, faces), 0.35);

  if (part == ${Q.SKIN}) {
    skin(p, vOn.x, nv, near, p.z > 0.0 ? vec2(-look.x, look.y) : look);
    dirt = vState.w * (smoothstep(0.62, 0.22, p.y) * 0.75 + 0.20 * smoothstep(0.55, 0.12, min(length(p.yz - uForm[1].zx), length(p.yz - uForm[1].zy)) - uForm[1].w));
  } else if (part == ${Q.DECK}) {
    paint(p, nv, near);
    float wide = abs(p.x) / max(abs(vOn.x), 0.02), v = vOn.y, cab = uForm[7].w + uForm[0].x, stand = uForm[2].y + uForm[0].x;
    // Where the windscreen stands on it, a black tray for the wipers.
    float glassAt = stand - (stand - uForm[13].x) * pow(1.0 - pow(min(abs(p.x) / uForm[13].y, 1.0), 3.2), 0.3125);
    float gap = 0.0;
    if (v < stand) {
      gap = thin(max((abs(vOn.x) - 0.925) * wide, 0.085 - v), 0.0024, fine) * step(v, glassAt + 0.10);
      high -= 0.0040 * step_(abs(p.x) - 0.30 - 0.20 * v, 0.014, fine);
      float tray = v - glassAt + 0.055;
      if (tray > 0.0) { plastic(0.018); high -= 0.006; gap = 0.0; albedo *= 0.7 + 0.6 * step(0.5, fract(p.x * 70.0)) * close; }
      else gap = max(gap, thin(tray, 0.0024, fine) * step(abs(vOn.x), 0.925));
    } else if (uForm[2].w < 0.5 && v > cab) gap = thin(max((abs(vOn.x) - 0.90) * wide, cab + 0.045 - v), 0.0024, fine);
    albedo = mix(albedo, vec3(0.004), gap * 0.94); high -= 0.0035 * gap * smoothstep(0.0040, 0.0010, fine);
    dirt = vState.w * 0.30;
  } else if (part == ${Q.CABIN}) {
    int which;
    float a = abs(vOn.x), d = paneAt(a, vOn.y, which);
    if (vOn.y > 1.0) d = 1.0;
    int bit = which == 0 ? 1 : which == 2 ? 2 : p.x < 0.0 ? 4 : 8;
    if (d < 0.0) {
      glass = true;
      through = (broke & bit) != 0 && which != 0 || burnt > 0.55;
      albedo = vec3(0.0); rough = 0.045;
      // The black edge the glass is glued on by, running out in dots.
      if (which != 1) {
        float dot_ = length(fract(vec2(vOn.x, vOn.y * uForm[12].x) * 95.0) - 0.5) * 2.0;
        float frit = max(in_(-d - 0.030, f), step(dot_, 1.5 - (-d - 0.030) * 60.0) * step(-d, 0.055) * near);
        if (frit > 0.5) { albedo = vec3(0.006); glass = through; }
      }
      if (which == 2 && glass && !through) albedo += vec3(0.05, 0.03, 0.02) * thin(fract(vOn.y * uForm[12].z * 30.0) - 0.5, 0.035, f * 30.0);
    } else {
      paint(p, nv, near);
      vec4 q = uForm[3], s = uForm[4];
      // Black between the doors and round every pane.
      if (which == 1 && vOn.y > 0.10 && vOn.y < 0.945 && (a > q.z - 0.01 && a < q.w + 0.01 || a > s.x - 0.01 && a < s.y + 0.01)) { albedo = vec3(0.008); rough = 0.14; }
      if (d < 0.011) { albedo = vec3(0.010); rough = 0.62; high += 0.0012; }
      else if (which == 1 && fract(own * 3.3) > 0.62 && d < 0.021 && vOn.y < 0.30) chrome();
      if (which == 1) { float g = thin((vOn.y - 1.02) * uForm[12].y, 0.0022, f); albedo = mix(albedo, vec3(0.004), g * 0.9); }
      dirt = vState.w * 0.12;
    }
  } else if (part == ${Q.ROOF}) {
    paint(p, nv, near);
    if (has(vWho.w, ${CARRIES.SKY}) && abs(vOn.x) < 0.80 && burnt < 0.3) { albedo = vec3(0.007); rough = 0.05; }
    high -= 0.0040 * step_(abs(abs(vOn.x) - 0.86) * uForm[11].w - 0.008, 0.004, fine);
    dirt = vState.w * 0.25;
  } else if (part == ${Q.UNDER}) { albedo = vec3(0.012); rough = 0.95; open_ = 0.10; }
  else if (part == ${Q.TYRE}) {
    float r = vOn.x, R = uForm[1].z;
    albedo = vec3(0.0165); rough = 0.86; open_ = 0.45;
    if (r > R - 0.012) {
      // Four grooves round it, and cuts across.
      float x = abs(p.x) * 30.0, cut = smoothstep(0.30, 0.44, abs(fract(x) - 0.5));
      float bar = smoothstep(0.34, 0.46, abs(fract(vOn.y * 11.0 + x * 0.35) - 0.5));
      high -= 0.004 * max(cut, bar * 0.7) * near; albedo *= 1.0 - 0.6 * max(cut, bar * 0.6) * near;
    } else {
      // Rings, and what is written on it, too worn to read.
      float word = step(0.45, fract(vOn.y * 1.2732)) * step(0.5, hash12(floor(vec2(vOn.y * 40.0, r * 150.0)))) * in_(abs(r - R + 0.055) - 0.010, f);
      high += (0.0006 * smoothstep(0.35, 0.5, abs(fract(r * 95.0) - 0.5)) + 0.0009 * word) * close;
    }
    dirt = 0.10 + vState.w * 0.8;
  } else if (part == ${Q.RIM} || part == ${Q.DISC}) {
    bool black = has(vWho.w, ${CARRIES.BLACKRIM});
    vec3 alloy = black ? vec3(0.020) : vec3(0.560, 0.565, 0.575);
    float r = vOn.x; open_ = 0.55;
    if (part == ${Q.RIM}) { albedo = alloy; rough = black ? 0.20 : 0.26; metal = black ? 0.0 : 1.0; }
    else if (uNet < 2) {
      // Through the spokes: the disc it is braked by.
      if (r < 0.135) { albedo = vec3(0.33, 0.32, 0.31) * (0.75 + 0.25 * fract(r * 420.0)); rough = 0.34; metal = 1.0; open_ = 0.35; } else { albedo = vec3(0.012); open_ = 0.2; }
    } else {
      float w = abs(fract(vOn.y / 6.2831853 * 5.0) - 0.5), spoke = smoothstep(0.20, 0.13, w) + smoothstep(0.80, 0.90, r / uForm[1].z * 1.45);
      albedo = mix(vec3(0.014), alloy * 0.8, clamp(spoke + step(r, 0.05), 0.0, 1.0)); rough = 0.4;
    }
    dirt = vState.w * 0.5 + 0.10;
  } else if (part == ${Q.TRIM}) { if (vOn.x > 0.5 && fract(own * 9.1) > 0.4) chrome(); else plastic(0.016); }
  else if (part == ${Q.MIRROR}) { paint(p, nv, near); if (fract(own * 6.1) > 0.75) { albedo = vec3(0.012); } }
  else if (part == ${Q.BACKGLASS}) { albedo = vec3(0.86); rough = 0.04; metal = 1.0; }
  else if (part == ${Q.PLATE}) { plate(vOn); dirt = vState.w * 0.35; }
  else if (part == ${Q.HANDLE}) { paint(p, nv, near); if (fract(own * 3.3) > 0.62) chrome(); }
  else if (part == ${Q.SIGN}) {
    albedo = vec3(0.70, 0.46, 0.03); rough = 0.35;
    float lit = 0.10 + 0.90 * uSkyZenith.w;
    if (vOn.x >= 0.0) {
      vec2 q = vec2(vOn.x * 490.0, vOn.y * 135.0); float mm = length(fwidth(q)) * 0.7, lod = log2(max(mm * 64.0 / 60.0, 1.0)), ink = 0.0;
      ink = max(ink, glyph(19, q - vec2(98.0, 26.0), vec2(62.0, 86.0), lod)); ink = max(ink, glyph(0, q - vec2(172.0, 26.0), vec2(62.0, 86.0), lod));
      ink = max(ink, glyph(23, q - vec2(246.0, 26.0), vec2(62.0, 86.0), lod)); ink = max(ink, glyph(8, q - vec2(320.0, 26.0), vec2(62.0, 86.0), lod));
      albedo = mix(albedo, vec3(0.010), ink); lit *= 1.0 - ink;
    }
    if (has(vWho.w, ${CARRIES.LAMPS})) emissive = vec3(1.55, 0.86, 0.08) * lit;
  }

  // Bent: the paint has come off along the creases, down to the metal and the filler.
  if (hurt > 0.02 && !glass && part != ${Q.UNDER} && part != ${Q.TYRE}) {
    vec3 at = p * vec3(4.1, 6.3, 4.1) + own * 9.0 + 0.35 * lumps(p * 17.0);
    float fold = crease(at), flaked = smoothstep(0.42, 0.66, lumps(p * 8.3 + own * 4.0));
    float worn = smoothstep(0.955 - 0.05 * hurt, 0.990, fold) * smoothstep(0.10, 0.45, hurt) * flaked;
    float chip = worn > 0.0 ? smoothstep(0.35, 0.60, lumps(p * 61.0) + 0.45 * worn) : 0.0, dull = smoothstep(0.50, 0.85, lumps(p * 3.7 + own * 2.0)) * hurt;
    albedo = mix(albedo, mix(vec3(0.30, 0.29, 0.28), vec3(0.09), lumps(p * 40.0)), chip * 0.8);
    albedo = mix(albedo, vec3(0.13, 0.12, 0.11), dull * 0.18);
    rough = mix(rough, 0.55, max(chip, dull * 0.35)); metal *= 1.0 - chip;
    high -= 0.013 * hurt * pow(fold, 3.0) + 0.004 * hurt * crease(p * vec3(11.0, 15.0, 11.0) + own * 5.0) * near;
  }
  // Where it was hit.
  int row = int(vWho.z);
  vec3 crazed = vec3(0.0); float white = 0.0;
  if (row >= 0) {
    for (int i = 0; i < ${MARKS}; i++) {
      vec4 m = texelFetch(uMarks, ivec2(i, row), 0);
      if (m.w <= 0.0) break;
      int side = int(m.z + 0.5);
      float to = side == 0 ? -faces.z : side == 1 ? faces.z : side == 2 ? -faces.x : faces.x;
      if (to < 0.12) continue;
      vec2 q = vec2(side < 2 ? p.x : p.z, p.y) - m.xy;
      float r = length(q);
      if (m.w >= 0.05) {
        float k = 1.0 - r * r / (m.w * m.w);
        if (k > 0.0) { high -= min(0.11, m.w * 0.26) * k * k * 0.75; float worn = smoothstep(0.35, 0.90, k) * smoothstep(0.945, 0.985, crease(p * 13.0)) * smoothstep(0.40, 0.60, lumps(p * 23.0)); albedo = mix(albedo, vec3(0.26, 0.25, 0.24), worn * 0.7); rough = mix(rough, 0.5, worn); }
        continue;
      }
      if (r > m.w * 26.0) continue;
      float ragged = m.w * (0.86 + 0.34 * grit(floor(vec3(atan(q.y, q.x) * 3.0, m.x * 50.0, m.y * 50.0))));
      if (glass) {
        white = max(white, web(q, 1.0 + 40.0 * grit(floor(vec3(m.xy * 90.0, 1.0))), m.w * 26.0, f));
        if (r < ragged) { albedo = vec3(0.0); rough = 0.9; }
        continue;
      }
      float chip = in_(r - ragged * 2.6, f), bare = in_(r - ragged * 1.7, f), hole = in_(r - ragged, f);
      albedo = mix(albedo, vec3(0.20, 0.19, 0.18), chip * 0.8);
      albedo = mix(albedo, vec3(0.50, 0.50, 0.52), bare); rough = mix(rough, 0.35, bare);
      albedo = mix(albedo, vec3(0.003), hole); high -= 0.004 * smoothstep(ragged * 2.6, ragged, r);
    }
  }

  // --- what is behind the glass
  if (glass) {
    bool beyond = false;
    vec3 behind = dist < 60.0 ? cabin(p, into, beyond) : mix(uSkyHorizon.rgb, uSkyZenith.rgb, 0.4) * 0.05;
    // Green glass, and a darker one behind the front seats of some.
    float tint = p.z > uForm[2].y && fract(own * 11.7) > 0.60 ? 0.30 : 0.80;
    emissive = through ? behind * 1.15 : behind * vec3(0.90, 0.98, 0.94) * tint;
    if (through) {
      // Nothing left of it but crumbs along the edge.
      int which; float d = paneAt(abs(vOn.x), vOn.y, which);
      float crumbs = step(-d, 0.010 + 0.030 * grit(floor(p * 34.0)) * step(burnt, 0.5));
      if (beyond && crumbs < 0.5) discard;
      rough = 0.95; albedo = vec3(0.12, 0.16, 0.15) * crumbs; emissive *= 1.0 - crumbs;
    } else if ((broke & 1) != 0 && vOn.y < 1.0 && abs(vOn.x) < uForm[3].x) {
      // The windscreen is two panes on a film: it goes white and stays where it is.
      vec2 g = vec2(vOn.x, vOn.y * uForm[12].x), one = vec2((fract(own * 23.0) - 0.5) * 0.8, 0.21 + 0.10 * fract(own * 41.0)), two = vec2(-one.x * 0.7 + 0.15, 0.34);
      white = max(white, max(web(g - one, own * 50.0, 0.85, f), 0.8 * web(g - two, own * 50.0 + 9.0, 0.50, f)));
      white = max(white, 0.05 + 0.30 * thin(cells(vec3(g * 27.0, own * 9.0)), 0.030, f * 27.0) * smoothstep(0.42, 0.10, length(g - one)));
    }
    albedo = mix(albedo, vec3(0.62, 0.66, 0.66), clamp(white, 0.0, 1.0)); rough = mix(rough, 0.6, clamp(white * 1.4, 0.0, 1.0)); emissive *= 1.0 - 0.85 * clamp(white, 0.0, 1.0);
  }

  // --- the street on it, and the weather
  dirt *= 0.45 + 0.90 * lumps(p * vec3(5.0, 9.0, 5.0) + own * 7.0);
  if (part == ${Q.SKIN}) dirt += vState.w * 0.25 * smoothstep(0.60, 0.80, lumps(vec3(p.x * 26.0, p.y * 3.0, p.z * 26.0))) * near;
  dirt = clamp(dirt, 0.0, 0.85);
  float wet = clamp(uWeather.y, 0.0, 1.0);
  albedo = mix(albedo, vec3(0.105, 0.094, 0.080), dirt);
  rough = mix(rough, 0.80, dirt); metal *= step(dirt, 0.6);
  if (!glass) { albedo *= 1.0 - 0.30 * wet * smoothstep(0.2, 0.8, rough); rough = mix(rough, min(rough, 0.16), wet * 0.8); }
  if (wet > 0.05 && close > 0.0 && part != ${Q.TYRE} && part != ${Q.UNDER}) {
    // Drops stand on it.
    vec3 q = p * 95.0, i = floor(q); vec3 at = i + 0.5 + (vec3(grit(i), grit(i + 7.0), grit(i + 19.0)) - 0.5) * 0.5;
    high += 0.0012 * wet * close * smoothstep(0.30 * grit(i + 3.0) + 0.05, 0.0, length(q - at)) * step(0.55, grit(i + 31.0));
  }

  // Snow lies on what faces up of one that stands there, the windscreen too. One
  // that drives has the wipers for that, a warm bonnet and a wind that leaves
  // some of it on the roof.
  if (uWeather.w > 0.001 && burnt < 0.25 && part != ${Q.TYRE} && part != ${Q.RIM} && part != ${Q.DISC} && part != ${Q.UNDER}) {
    float patchy = lumps(p * 2.1 + own * 6.0) * 0.6 + lumps(p * 9.0) * 0.4;
    float lies = smoothstep(0.34, 0.74, n.y) * smoothstep(1.0 - uWeather.w, 1.25 - uWeather.w, patchy + uWeather.w * 0.35);
    if (has(vWho.w, ${CARRIES.MOVES})) lies *= part == ${Q.ROOF} ? smoothstep(0.42, 0.58, patchy) : 0.0;
    lies *= 1.0 - 4.0 * burnt;
    albedo = mix(albedo, vec3(0.80, 0.82, 0.86), lies); rough = mix(rough, 0.80, lies); metal *= step(lies, 0.5); emissive *= 1.0 - lies;
    high = mix(high, 0.022 + 0.010 * patchy, lies * near);
  }

  // --- burnt out: no paint on it any more, ash where it was hottest, and rust
  if (burnt > 0.0 && !glass) {
    float soot = clamp(burnt * 2.2 - 0.5 * lumps(p * 3.0 + own) , 0.0, 1.0);
    // Hottest over the engine and high up: there it is pale. Rust comes in clouds, and runs down.
    float broad = lumps(p * vec3(2.3, 1.9, 2.3) + own * 3.0), mid = lumps(p * 7.1 + own * 8.0), small = lumps(p * 26.0), speck = lumps(p * 90.0);
    float streak = lumps(vec3(p.x * 21.0, p.y * 2.2, p.z * 21.0) + own), later = smoothstep(0.55, 1.0, burnt);
    float ash = smoothstep(0.44, 0.78, broad * 0.60 + mid * 0.25 + small * 0.15 + 0.10 * (p.y - 0.8)), rust = smoothstep(0.34, 0.74, (1.0 - broad) * 0.42 + mid * 0.26 + streak * 0.17 + small * 0.15);
    vec3 husk = mix(vec3(0.026, 0.023, 0.021), vec3(0.165, 0.152, 0.140), ash * later * (0.55 + 0.35 * small));
    husk = mix(husk, mix(vec3(0.052, 0.024, 0.014), vec3(0.128, 0.058, 0.028), smoothstep(0.25, 0.75, small * 0.6 + speck * 0.4)), rust * later * 0.85);
    husk *= 0.72 + 0.56 * speck;
    albedo = mix(albedo, husk, soot * 0.97); rough = mix(rough, 0.93, soot); metal *= step(soot, 0.5);
    high += 0.0015 * lumps(p * 38.0) * soot * near;
    emissive *= 1.0 - soot;
    // Embers, a point here and there, for as long as the street round it burns.
    if (vState.y > 0.0) emissive += vec3(1.1, 0.15, 0.010) * byDay(0.30) * vState.y * vState.y * soot * smoothstep(0.54, 0.80, lumps(p * 3.1 + own * 5.0)) * smoothstep(0.62, 0.78, small * 0.6 + lumps(p * 67.0 + own) * 0.4) * (0.5 + 0.5 * lumps(p * 3.0 + vec3(0.0, -uCamPos.w * 0.8, 0.0)));
  } else if (glass && burnt > 0.0 && vState.y > 0.0) {
    // What burns in there, a little way behind the opening: low down all of it, and tongues over that.
    vec3 q = p + into * 0.30;
    float licks = 0.65 * lumps(vec3(q.x * 6.0, q.y * 2.4 - uCamPos.w * 1.9, q.z * 6.0) + own * 9.0) + 0.35 * lumps(vec3(q.x * 15.0, q.y * 6.0 - uCamPos.w * 4.2, q.z * 15.0));
    float up = clamp((p.y - uForm[12].w) / 0.45, 0.0, 1.0), fire = smoothstep(0.20 + 0.32 * up, 0.62 + 0.26 * up, licks);
    emissive += mix(vec3(0.6, 0.06, 0.004), vec3(3.4, 1.15, 0.16), fire) * fire * vState.y * byDay(0.55);
  }
  // A blow lights it up for as long as it lasts.
  if (burnt <= 0.0) emissive += vec3(3.0, 2.4, 1.6) * max(vState.y, 0.0) * 0.12;

  vec3 smoothN = n;
  if (fine < 0.05) n = raised(n, high, px, py, 0.85);
  rough = clamp(rough, 0.035, 1.0);

#ifdef GBUFFER
  // Of the flakes, the light that comes back wide of the mirror.
  vec3 H = normalize(uSunDir.xyz + V);
  if (vLook.w > 0.0 && rough < 0.12 && !glass && metal < 0.5) albedo *= 1.0 + vLook.w * 0.85 * pow(max(dot(n, H), 0.0), 10.0) * uSunColour.w;
  bool moves = has(vWho.w, ${CARRIES.MOVES});
  writeSurface(albedo, open_, n, rough, (metal > 0.5 ? 1.0 : 0.0) + (moves ? 4.0 : 0.0), emissive);
  gMotion = vWas.z > 0.02 ? (vHere.xy / vHere.z - vWas.xy / vWas.z) * 0.5 : vec2(0.0);
#else
  vec3 L = uSunDir.xyz, H = normalize(L + V);
  nv = max(dot(n, V), 0.03);
  float nl = max(dot(n, L), 0.0), nh = max(dot(n, H), 0.0);
  float shadow = shadowFactor(world, max(dot(smoothN, L), 0.0), dist);
  if (vLook.w > 0.0 && rough < 0.12 && !glass) albedo *= 1.0 + vLook.w * 0.85 * pow(nh, 10.0) * shadow;
  float up = n.y * 0.5 + 0.5;
  vec3 dome = mix(uSkyHorizon.rgb, uSkyZenith.rgb, up);
  dome = mix(dome, vec3(dot(dome, vec3(0.2126, 0.7152, 0.0722))), 0.42) * 2.0;
  vec3 ambient = dome * (0.34 + 0.66 * up) * open_;
  vec3 f0 = mix(vec3(0.04), albedo, metal), body = albedo * (1.0 - metal);
  vec3 there = outside(reflect(-V, n), 0.02 + rough * 0.55);
  vec4 k = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  vec2 ab = vec2(-1.04, 1.04) * (min(k.x * k.x, exp2(-9.28 * nv)) * k.x + k.y) + k.zw;
  float a = max(rough * rough, 0.006), q = nh * nh * (a * a - 1.0) + 1.0;
  float shine = min(a * a / (q * q) * 0.25 / (max(nv, nl) * (1.0 - a * 0.5) + a * 0.5 + 0.05), 26.0);
  vec3 lamps = lampLight(world - uCamPos.xyz, n);
  vec3 sun = uSunColour.rgb * nl * shadow;
  vec3 colour = body * (sun + ambient + lamps) + there * (f0 * ab.x + ab.y) * mix(0.35, 1.0, open_)
    + (sun * shine + lamps * 0.35 * (1.0 - rough)) * (f0 + (1.0 - f0) * pow(1.0 - max(dot(V, H), 0.0), 5.0)) + emissive;
  colour = applyFog(colour, world, uCamPos.xyz, uSunDir.xyz, uSkyHorizon.rgb, uSkyZenith.rgb, uFog, uSkyZenith.w);
  fragColour = vec4(colour, 1.0);
#endif
}
`;
