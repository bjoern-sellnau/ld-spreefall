import { VERSION, CAMERA_BLOCK, NOISE, FOG, SHADOW, LAMPS } from './common.js';
import { GBUFFER_OUT } from './gbuffer.js';
import { MAT, POS_SCALE, UV_SCALE, HEIGHT_SCALE, FACADE_FLAG, DRESS, LINES } from '../shared/constants.js';
import { SURFACE_LAYER as SL, SURFACE_SCALE as SS } from '../engine/surfaces.js';
import { ROOMS } from './rooms.js';
import { INSIDE } from './inside.js';
import { LAWN_GREEN } from './green.js';

// What a blast does to the ground, shared by the colour pass, the shadow pass
// and the map of the lawn.
//
// A site is a circle on the ground with a progress from zero to one, and the
// ground in it is pulled into a bowl. The profile is mirrored exactly in
// src/shared/crater.js, because the collision has to agree with what you can
// see: if the two drift, you fall through a street that looks solid or walk on
// air over a crater. What a blast does to a house is not done here at all any
// more: a house loses cells, and its tile is put together again without them
// (src/game/lattice.js and cut.js).
export const MAX_COLLAPSE = 16;

export const COLLAPSE = `
uniform vec4 uCollapse[${16}];      // xyz centre at ground level, w how far it reaches
uniform vec4 uCollapseInfo[${16}];  // x level, y crater depth, z crater radius
uniform int uCollapseCount;
uniform vec4 uShield;    // xy the middle of the memorial's force field, z its radius, w 1 while open
// The sites the memorial has been put back from since they opened, a bit
// each: under an open field they are left out.
uniform int uSpared;

// The ejecta ring around a crater, as a share of its depth, and how far out
// it reaches as a multiple of its radius.
const float CRATER_RIM = 0.18;
const float CRATER_RIM_OUT = 1.75;

/**
 * What the ground does: a bowl inside the crater radius and a raised ring of
 * thrown up earth just outside it. Everything beyond that is untouched, which
 * is the point. A warhead with a blast radius of a hundred and seventy metres
 * does not leave a hundred and seventy metre hole; it knocks a district down
 * and digs a crater a fraction of that across in the middle of it.
 */
float craterAt(vec2 p, vec4 site, float depth, float craterRadius, float level) {
  if (craterRadius <= 0.0 || depth <= 0.0) return 0.0;
  float r = length(p - site.xz);
  // Not named out: that is a reserved word in GLSL and the compiler says so
  // in a way that takes a minute to read.
  float outer = craterRadius * CRATER_RIM_OUT;
  if (r >= outer) return 0.0;
  if (r < craterRadius) {
    float k = 1.0 - smoothstep(0.0, craterRadius, r);
    return -depth * k * k * level;
  }
  float t = (r - craterRadius) / (outer - craterRadius);
  return depth * CRATER_RIM * sin(3.14159265 * t) * level;
}

/**
 * What all the holes that are being dug have done to a point of the ground so
 * far: how far it has moved, and how much it has been turned over, which is
 * craterBurn() in src/game/ground.js.
 */
vec2 craterDoes(vec2 p) {
  // Under the force field nothing moves while it holds, whatever went off
  // outside it. Open, with you inside, only what has happened since.
  bool inField = uShield.z > 0.0 && length(p - uShield.xy) < uShield.z;
  if (inField && uShield.w < 0.5) return vec2(0.0);
  vec2 does = vec2(0.0);
  for (int i = 0; i < ${16}; i++) {
    if (i >= uCollapseCount) break;
    if (inField && ((uSpared >> i) & 1) != 0) continue;
    if (uCollapse[i].w <= 0.0 || uCollapseInfo[i].x <= 0.0) continue;
    float level = min(1.0, uCollapseInfo[i].x), wide = max(uCollapseInfo[i].z, 0.01);
    does.x += craterAt(p, uCollapse[i], uCollapseInfo[i].y, uCollapseInfo[i].z, level);
    does.y = max(does.y, (1.0 - smoothstep(0.45, 1.6, length(p - uCollapse[i].xz) / wide)) * level);
  }
  return does;
}
float craterShift(vec2 p) { return craterDoes(p).x; }
`;

// What is on its way down: src/game/falling.js. A piece of a house keeps the
// corners it was cut with, counted from its own middle, and how it is turned
// and where it is comes out of a small texture, two texels a piece. It is the
// same shader as for the house, so a wall that falls is the wall that stood.
//
// The slot is one nobody else has: the men and machines set the plain value of
// theirs, and a value of the wrong sort in this one is a tile not drawn.
export const BODY_SLOT = 15;
export const PIECES = `
layout(location = ${BODY_SLOT}) in uint aBody;
uniform int uPieces;                  // 1 while what is falling is drawn
uniform highp sampler2D uBodies;      // how it is turned, then where it is and how bent
vec3 turnBy(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void placePiece(inout vec3 p, inout vec3 n) {
  ivec2 at = ivec2(int(aBody & 63u) * 2, int(aBody >> 6u));
  vec4 turned = texelFetch(uBodies, at, 0), to = texelFetch(uBodies, at + ivec2(1, 0), 0);
  // What has hit something is not square any more: bent() in game/falling.js
  // says the same. Nought is a piece that is not there yet.
  float own = float(aBody);
  if (to.w > 1.0) p += (to.w - 1.0) * sin(vec3(p.y * 1.7 + p.z * 1.1, p.x * 1.3 + p.z * 1.9, p.x * 1.5 + p.y * 1.2) + own * vec3(0.7, 1.3, 2.1));
  p = turnBy(turned, p) * min(to.w, 1.0) + to.xyz;
  n = turnBy(turned, n);
}
`;

export const WORLD_VS = `${VERSION}
precision highp float;
precision highp int;
${CAMERA_BLOCK}
layout(location = 0) in ivec3 aPos;
layout(location = 1) in vec4 aNormal;
layout(location = 2) in ivec2 aUv;
layout(location = 3) in uvec4 aPacked;
layout(location = 4) in uint aHeight;

uniform vec3 uTileOrigin;
uniform float uInside;    // 1 while the damaged tiles are drawn inside out
${COLLAPSE}
${PIECES}

out vec3 vWorld;
out vec3 vNormal;
out vec2 vUv;
flat out uint vMat;
flat out uint vSeed;
flat out uint vLevels;
flat out uint vFlags;
flat out float vHeight;
out float vAo;
// How burnt the ground is here, kept in the storeys byte of a ground vertex,
// which a street has no use for. Written once by the bake when a crater has
// finished, so the mark stays after the ring of sixteen blast marks has
// moved on. Interpolated, so the edge of the burn is soft across the fine
// pieces a crater is cut into.
out float vBurnt;

void main() {
  vec3 p = vec3(aPos) * ${(1 / POS_SCALE).toFixed(8)};
  vec3 nrm = normalize(aNormal.xyz);
  if (uPieces != 0) placePiece(p, nrm); else p += uTileOrigin;
  // Bit 16 is FACADE_FLAG.GROUND. It used to read bit 1, which is the shop
  // window band at the bottom of a wall, so streets were treated as walls and
  // never moved: the collision had a crater in it and the picture did not.
  bool street = (aPacked.w & ${FACADE_FLAG.GROUND}u) != 0u;
  vBurnt = street ? float(aPacked.z) / 255.0 : 0.0;
  if (uCollapseCount > 0 && street) {
    vec2 does = craterDoes(p.xz);
    p.y += does.x;
    vBurnt = max(vBurnt, does.y);
  }
  // The fallback plane, pushed down by about what the depth buffer loses at
  // this distance. A twenty four bit buffer resolves roughly the square of
  // the distance over the near plane, so the correction is quadratic too: a
  // couple of centimetres down the street, a quarter of a metre at three
  // hundred, and never more than a metre and a half. Nothing is ever meant to
  // see this plane, and where it is exposed it is the ground far enough away
  // that a metre of it is a pixel.
  if ((aPacked.w & ${FACADE_FLAG.BASE}u) != 0u) {
    float away = distance(p.xz, uCamPos.xz);
    p.y -= min(1.5, away * away * 2.5e-6);
  }
  vWorld = p;
  vNormal = nrm;
  vAo = clamp(aNormal.w * 2.0, 0.0, 1.0);
  vUv = vec2(aUv) * ${(1 / UV_SCALE).toFixed(8)};
  vMat = aPacked.x;
  vSeed = aPacked.y;
  vLevels = aPacked.z;
  vFlags = aPacked.w;
  vHeight = float(aHeight) * ${(1 / HEIGHT_SCALE).toFixed(8)};
  // The rooms of a torn house are cut to the very plane of the front they lie
  // behind, and a corner is only kept to a sixty fourth of a metre, so all
  // along a storey a hair of floor stuck out through the wall. They are drawn
  // a hand's breadth further off than they are, straight away from the eye:
  // that way nothing moves in the picture and the front covers them.
  if (aPacked.x >= ${MAT.INSIDE}u && (aPacked.w & ${FACADE_FLAG.WRECK}u) == 0u) {
    uint part = aPacked.x == ${MAT.INSIDE}u ? aPacked.w & 7u : 2u;
    vec3 away = p - uCamPos.xyz;
    p += away * (part == 5u ? 0.0 : part == 4u ? 0.03 : 0.08) / max(length(away), 0.4);
    // They have two sides already and need no lining.
    if (uInside > 0.5) p = uCamPos.xyz;
  }
  gl_Position = uViewProj * vec4(p, 1.0);
}
`;

export const WORLD_FS = `${VERSION}
precision highp float;
precision highp int;
${CAMERA_BLOCK}
${NOISE}
${SHADOW}
${FOG}
${LAMPS}

in vec3 vWorld;
in vec3 vNormal;
in vec2 vUv;
flat in uint vMat;
flat in uint vSeed;
flat in uint vLevels;
flat in uint vFlags;
flat in float vHeight;
in float vAo;
in float vBurnt;

// Distance to the eye, per fragment. It used to be a varying, which is wrong the
// moment a triangle is large: a square the size of Pariser Platz has its corners
// a hundred metres away, so the interpolated distance under your feet came out
// as ninety metres and every distance based effect, the shadow cascade choice
// included, used that. It costs one length() to get it right.
float vViewDist;

uniform vec3 uPalette[64];
// Blast marks. Up to sixteen of them, newest first, each a centre and a radius
// with a severity. The loop only runs as far as uScarCount, so a city nobody
// has fired at costs nothing at all for this.
#define MAX_SCARS 16
uniform vec4 uScars[MAX_SCARS];      // xyz centre, w radius
uniform vec4 uScarInfo[MAX_SCARS];   // x severity 0..1, y age in seconds, z hole radius
uniform int uScarCount;
// Blood thrown against the city by the comic book gore: a splat a centre and
// a radius, newest last, and nothing to pay when there is none.
#define MAX_BLOOD 24
uniform vec4 uBlood[MAX_BLOOD];
uniform int uBloodCount;
uniform int uDebugMode;   // 0 off, 1 material, 2 normals, 3 uv, 4 world position
// 1 while the damaged tiles are drawn inside out, to fill the holes a blast
// leaves in one sided geometry. See Renderer.renderScene.
uniform float uInside;
uniform highp int uPieces;      // 1 while what is falling is drawn
// The surface maps, built when the page loaded: one layer a material, with a
// slope in the first two channels, a multiplier on the albedo in the third
// and how buried the point is in its own relief in the fourth.
uniform mediump sampler2DArray uSurf;

${GBUFFER_OUT}

// Bit 1 is the shop window storey at the bottom of a building. Bit 16 is the
// ground itself, the street you walk on. They are not the same thing and the
// names here used to say they were: this one was called FLAG_GROUND, and the
// first thing written against it read it as the street and got the shopfronts
// instead. The vertex shader carries the same warning at the collapse.
const uint FLAG_GROUND_FLOOR = 1u;
const uint FLAG_LANDMARK = 2u;
const uint FLAG_ROOF_SLOPE = 4u;
const uint FLAG_NO_WINDOWS = 8u;
const uint FLAG_IS_GROUND = ${FACADE_FLAG.GROUND}u;
const uint FLAG_PAINTED = ${FACADE_FLAG.PAINTED}u;   // on the ground only
const uint FLAG_RUBBLE = ${FACADE_FLAG.RUBBLE}u;
const uint FLAG_WRECK = ${FACADE_FLAG.WRECK}u;

// What is behind the windows of the wall at hand. 0: glass, and a room. 1:
// nothing, because it is seen from behind or has come off its house. 2: the
// street, because this is the wall as the room behind it has it.
int bare = 0;
// How much of the glass here a blast has had, 0 to 1.
float shattered = 0.0;

// Procedural detail has no mip chain, so it has to be faded by hand or it turns
// into moire the moment a pixel covers more than about half a feature. These
// measure the pixel footprint in metres, in world space for the ground and in
// facade space for walls, and fade a pattern out as its features go sub pixel.
// That is what a mip chain would do, and it is a lot cheaper than distance
// thresholds picked by eye, which are wrong at every grazing angle.
// The isotropic equivalent pixel footprint on the ground, in metres. The
// geometric mean rather than the maximum, because a road seen edge on has a
// footprint a metre long and a centimetre wide, and the maximum would throw
// away detail that is still perfectly resolved across the road.
float groundFootprint() {
  return sqrt(max(fwidth(vWorld.x), 1e-5) * max(fwidth(vWorld.z), 1e-5));
}

float detailFade(float featureSize) {
  return 1.0 - smoothstep(featureSize * 0.7, featureSize * 2.6, groundFootprint());
}

float detailFadeUv(float featureSize) {
  float px = max(fwidth(vUv.x), fwidth(vUv.y));
  return 1.0 - smoothstep(featureSize * 0.7, featureSize * 2.6, px);
}

struct Surface {
  vec3 albedo;
  float roughness;
  float metallic;
  vec3 emissive;
  vec3 normal;
};

// What a surface does to the light where you are standing on it. The grain
// used to be a fractal noise run per pixel, which has no mip chain, so it had
// to be faded out by hand as its features went sub pixel and the middle
// distance of this city went to flat colour at about thirty metres. Now it is
// read out of a map, and the card averages it down for free: a road keeps its
// chippings all the way to the horizon, and it costs one tap instead of a
// dozen rounds of value noise.
struct Grain {
  vec2 slope;    // how the surface leans, in tangent space
  float albedo;  // a multiplier, around one
  float ao;      // how buried this point is in its own relief
};

Grain grainAt(int layer, vec2 uv, float scale, float depth) {
  vec4 t = texture(uSurf, vec3(uv / scale, float(layer)));
  Grain g;
  g.slope = (t.xy - 0.5) * 2.0 * depth;
  g.albedo = 1.0 + (t.z - 0.5) * 2.0;
  g.ao = t.w;
  return g;
}

/**
 * Leans a normal by the slope out of a map.
 *
 * The frame is taken off the face itself: on the ground it is simply east and
 * north, and on a wall it is across the face and up it, so that a frontage, a
 * gable and a pavement all lean the same way rather than each in some
 * direction of its own.
 */
vec3 bend(vec3 n, vec2 slope) {
  if (abs(n.y) > 0.80) return normalize(n + vec3(slope.x, 0.0, slope.y));
  vec3 t = normalize(cross(vec3(0.0, 1.0, 0.0), n));
  vec3 b = cross(n, t);
  return normalize(n + t * slope.x + b * slope.y);
}

// A window that was cut out of the wall of a landmark. Each is a square of
// sixteen metres in the chart, the middle of its sill at (8, 0), so every one
// of them knows which it is and where on it a pixel lies (tools/masonry.mjs).
bool ownWindow() {
  return (vFlags & FLAG_LANDMARK) != 0u && (vFlags & FLAG_NO_WINDOWS) != 0u && (vSeed >> 6u) == ${DRESS.CARVED}u;
}

// The bars of such a window where the builder has not made any of its own, and
// painted what the house has them painted: how much of this pixel they fill.
Surface barred(Surface s, vec2 cell, vec2 at) {
  if (cell.y >= 64.0) return s;
  vec2 size = vec2(0.72, 1.05), g = at / size, k = floor(g + 0.5), d = abs(g - k) * size;
  vec2 wide = vec2(k.x == 0.0 ? 0.045 : 0.024, k.y < 0.5 ? 0.0 : 0.027), px = max(fwidth(vUv), vec2(1e-4)) * 0.5;
  vec2 on = max(min(d + px, wide) - max(d - px, -wide), 0.0) / (2.0 * px);
  float b = max(on.x, on.y);
  s.albedo = mix(s.albedo, (vSeed & 1u) == 1u ? vec3(0.055, 0.048, 0.042) : vec3(0.60, 0.585, 0.55), b);
  s.metallic = mix(s.metallic, 0.0, b);
  s.roughness = mix(s.roughness, 0.5, b);
  s.emissive *= 1.0 - b;
  return s;
}

// ---------------------------------------------------------------------------
// Facades. The window grid is derived from the level count so a five storey
// block gets five rows of windows, and every building has its own rhythm.
// The second renderer has its own, with rooms behind them: shaders/rooms.js.

#ifdef GBUFFER
${ROOMS}
#else
Surface facade(vec3 base, int wallKind) {
  Surface s;
  s.normal = vNormal;
  s.roughness = 0.86;
  s.metallic = 0.0;
  s.emissive = vec3(0.0);

  float seedF = float(vSeed >> 6u);
  float rnd = hash11(seedF * 7.31 + float(vSeed & 63u) * 1.13 + 0.5);
  float levels = max(float(vLevels), 1.0);
  float total = max(vHeight, 3.0);
  // A landmark is not a block of flats. Its openings are fewer, taller, wider
  // apart and arched, and it has a rusticated base rather than shopfronts.
  bool mon = (vFlags & FLAG_LANDMARK) != 0u;
  float floorH = mon ? max(total / levels, 4.5) : clamp(total / levels, 2.7, 5.4);
  float groundH = mon ? min(floorH * 1.05, total * 0.42)
                      : min(max(floorH * 1.22, 3.6), total * 0.6);

  float y = vUv.y;
  float x = vUv.x;

  // The wall itself, before any openings are cut into it. Whatever it is
  // made of, it has a surface: render, brick, stone or shuttered concrete,
  // each with its own map, and the normal leans with it. It is the one thing
  // you are looking at for most of this game, so it is worth the tap.
  int wallLayer = wallKind == 1 ? ${SL.stone}
                : wallKind == 2 ? ${SL.brick} : ${SL.plaster};
  float wallMap = wallKind == 1 ? ${SS.stone.toFixed(2)}
                : wallKind == 2 ? ${SS.brick.toFixed(2)} : ${SS.plaster.toFixed(2)};
  Grain wg = grainAt(wallLayer, vUv, wallMap, wallKind == 2 ? 0.8 : 0.6);
  vec3 wall = base;
  float wallRough = 0.86;
  if (wallKind == 1) {
    // Coursed stone.
    vec2 p = vUv / 0.82;
    p.x += floor(p.y) * 0.5;
    vec2 f = fract(p);
    float joint = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
    float line = smoothstep(0.0, 0.05, joint);
    wall = base * (0.92 + 0.14 * hash12(floor(p)));
    wall = mix(wall * 0.70, wall, line);
    wallRough = 0.84;
  } else if (wallKind == 2) {
    // Brickwork, Berlin uses a lot of it north of the Spree.
    vec2 p = vUv / vec2(0.24, 0.083);
    p.x += floor(p.y) * 0.5;
    vec2 f = fract(p);
    float joint = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
    float line = smoothstep(0.0, 0.14, joint);
    wall = base * (0.86 + 0.28 * hash12(floor(p)));
    wall = mix(base * 0.55 + vec3(0.06), wall, line);
    wallRough = 0.92;
  } else if (wallKind == 3) {
    float board = smoothstep(0.0, 0.035, abs(fract(vUv.y / 1.2) - 0.5) * 1.2);
    wall = base * mix(0.9, 1.0, board);
    wallRough = 0.9;
  } else {
    // Render, with a little grime running down from the sills. The grime is
    // still noise and not a map: it is metres long, and a map that size would
    // repeat down a frontage where anybody could see it.
    float grime = fbm(vec2(x * 0.5, y * 0.5) + seedF * 3.0) * 0.14;
    wall = base * (1.0 - grime);
  }
  wall *= wg.albedo * (0.88 + 0.12 * wg.ao);
  s.normal = bend(vNormal, wg.slope);
  if (bare == 2) wall = base;

  // How wide and how tall the openings on this building are, as a share of a
  // bay and of a storey. Worked out here rather than where they are used,
  // because the fade below needs them too.
  float wWide = mon ? mix(0.085, 0.130, hash11(seedF * 3.7 + 1.9))
                    : mix(0.155, 0.245, hash11(seedF * 3.7 + 1.9));
  float wTall = mon ? mix(0.44, 0.60, hash11(seedF * 5.1 + 2.3))
                    : mix(0.30, 0.44, hash11(seedF * 5.1 + 2.3));

  // A frontage too far away to resolve a window is drawn as the average of
  // one instead of as a pattern nobody can see.
  //
  // Everything else in this shader has been widened to the pixel footprint
  // for years; the facade never was, and it is the one pattern made of hard
  // edges rather than smoothsteps, so it is the one that shimmers. A storey
  // is about three metres and a bay about three, so once a pixel covers a
  // storey there is nothing left to draw but the mean: the wall, darkened by
  // the share of it that is glass. That is what a mip chain would give, and
  // it is what makes the window shader affordable out past the ring, where a
  // block is a few pixels tall and used to flicker as you walked.
  float facadePx = max(fwidth(vUv.x), fwidth(vUv.y));
  float resolved = 1.0 - smoothstep(floorH * 0.42, floorH * 1.30, facadePx);
  if (resolved < 0.015) {
    float glassShare = clamp(2.0 * wWide * wTall * 2.2, 0.0, 0.55);
    s.albedo = mix(wall, vec3(0.085, 0.100, 0.120), glassShare) * (0.74 + 0.26 * vAo);
    s.roughness = mix(wallRough, 0.45, glassShare);
    return s;
  }

  // Plinth.
  if (y < 1.05) {
    s.albedo = mix(wall * 0.58, vec3(0.30, 0.29, 0.275), 0.5) * (0.7 + 0.3 * vAo);
    s.roughness = 0.92;
    return s;
  }

  float bandW = mon ? mix(5.0, 7.0, rnd) : mix(2.5, 3.6, rnd);
  float colIndex = floor(x / bandW);
  float fx = fract(x / bandW);

  if (y < groundH && mon) {
    // A rusticated plinth storey with deep horizontal channels.
    float course = fract(y / 1.05);
    float channel = smoothstep(0.0, 0.10, min(course, 1.0 - course));
    vec3 col = wall * mix(0.66, 1.04, channel);
    float opening = step(0.5 - 0.10, fx) * step(fx, 0.5 + 0.10)
                  * step(1.3, y) * step(y, groundH - 1.0);
    if (bare > 0 && opening > 0.5) discard;
    col = mix(col, vec3(0.045, 0.052, 0.062), opening);
    s.albedo = col * (0.74 + 0.26 * vAo);
    s.roughness = opening > 0.5 ? 0.2 : wallRough;
    s.emissive = vec3(1.0, 0.84, 0.6) * 1.1 * opening * uMisc.y;
    return s;
  }

  if (y < groundH) {
    // Shopfronts: a wide glazed bay with a mullion, a stall riser and a fascia.
    float bay = fract(x / (bandW * 1.5));
    float fascia = smoothstep(groundH - 0.78, groundH - 0.58, y);
    if (y > 1.05 && y < groundH - 0.85 && bay > 0.12 && bay < 0.88) {
      if (bare > 0) discard;
      float lit = step(0.42, hash12(vec2(colIndex, 3.0) + seedF));
      s.emissive = vec3(1.0, 0.86, 0.62) * 2.2 * lit * uMisc.y;
      s.albedo = vec3(0.055, 0.070, 0.085);
      s.roughness = 0.14;
      s.metallic = 0.08;
      return s;
    }
    s.albedo = mix(wall * 0.90, vec3(0.36, 0.34, 0.32), fascia * 0.55) * (0.72 + 0.28 * vAo);
    s.roughness = wallRough;
    return s;
  }

  float upper = y - groundH;
  float rowIndex = floor(upper / floorH);
  float fy = fract(upper / floorH);

  // The openings themselves are about a third of a bay wide and about half a
  // storey tall, which is roughly the proportion of a Berlin Gruenderzeit
  // window. Their size was worked out above, where the fade needed it.
  float dx = abs(fx - 0.5);
  float dy = fy - (mon ? 0.22 : 0.30);
  float widthHere = wWide;
  if (mon) {
    // Round the head of the opening into an arch over its top quarter.
    float archStart = wTall * 0.74;
    if (dy > archStart) {
      float t = clamp((dy - archStart) / max(wTall - archStart, 1e-4), 0.0, 1.0);
      widthHere = wWide * sqrt(max(1.0 - t * t, 0.0));
    }
  }
  bool inOpening = dx < widthHere && dy > 0.0 && dy < wTall;

  float eaves = smoothstep(total - groundH - 1.0, total - groundH - 0.6, upper);
  float cornice = 1.0 - smoothstep(0.0, 0.18, upper);

  if (inOpening && eaves < 0.5) {
    float roll = hash12(vec2(colIndex, rowIndex) + seedF * 17.0);
    // A reveal of a few centimetres, so the frame catches the sun.
    bool inGlass = dx < widthHere - (mon ? 0.020 : 0.030) && dy > 0.035 && dy < wTall - (mon ? 0.020 : 0.035);
    if (!inGlass) {
      s.albedo = mix(wall, vec3(0.86, 0.85, 0.82), 0.55) * (0.8 + 0.2 * vAo);
      s.roughness = 0.6;
      return s;
    }
    // A transom bar across the top third of the sash.
    bool bar = (!mon && abs(dy - wTall * 0.66) < 0.012) || abs(dx) < (mon ? 0.008 : 0.010);
    if (bar) {
      s.albedo = vec3(0.62, 0.61, 0.58);
      s.roughness = 0.55;
      return s;
    }
    if (bare > 0) discard;
    s.albedo = vec3(0.050, 0.064, 0.082) * (0.6 + 0.8 * roll);
    s.roughness = 0.10;
    s.metallic = 0.06;
    s.emissive = vec3(1.0, 0.83, 0.58) * 2.0 * step(0.55, roll) * uMisc.y;
    return s;
  }

  // Sill and lintel bands, and the string course between the storeys.
  float sill = smoothstep(0.020, 0.0, abs(dy + 0.022)) * step(dx, wWide + 0.035);
  float band = 1.0 - cornice * 0.14 - eaves * 0.08;
  vec3 col = wall * band;
  col = mix(col, col * 1.22, sill);
  col *= 1.0 - clamp((1.0 - y / max(total, 1.0)) * 0.08, 0.0, 0.08);
  s.albedo = col * (0.72 + 0.28 * vAo);
  s.roughness = wallRough;
  return s;
}
#endif

// ---------------------------------------------------------------------------
// Ground surfaces.

Surface asphalt() {
  Surface s;
  s.metallic = 0.0;
  s.emissive = vec3(0.0);
  Grain g = grainAt(${SL.asphalt}, vWorld.xz, ${SS.asphalt.toFixed(2)}, 1.0);
  s.normal = bend(vNormal, g.slope);
  vec3 col = vec3(0.088, 0.090, 0.096) * g.albedo * (0.80 + 0.20 * g.ao);
  float across = vUv.x, along = vUv.y, halfW = max(vHeight * 0.5, 0.5);
  // What is painted on it came with it, in one byte: LINES in shared/constants.js.
  uint how = (vFlags & FLAG_PAINTED) != 0u ? vSeed : 0u;
  float lanes = float(how & ${LINES.LANES}u), paint = 0.0;
  // How much of a pixel a line fills, not whether its middle is on one: seen
  // almost edge on a street would be an interference pattern otherwise.
  float wAcross = max(fwidth(across), 0.0005), wAlong = max(fwidth(along), 0.0005);
  if (lanes > 1.5) {
    float pitch = 2.0 * halfW / lanes, k = clamp(floor((across + halfW) / pitch + 0.5), 1.0, lanes - 1.0);
    float off = abs(across + halfW - k * pitch);
    // Three metres of it and six of none.
    vec2 at = (along + vec2(-0.5, 0.5) * wAlong) / 9.0, upTo = floor(at) + min(fract(at) * 3.0, 1.0);
    float there = clamp((upTo.y - upTo.x) * 3.0 / wAlong, 0.0, 1.0);
    // Between those who go one way and those who go the other, two unbroken
    // ones if there are four lanes or more.
    if ((how & ${LINES.ONE_WAY}u) == 0u && lanes > 3.5 && k == floor(lanes * 0.5 + 0.5)) { off = abs(off - 0.12); there = 1.0; }
    paint = clamp((min(off + wAcross * 0.5, 0.06) - max(off - wAcross * 0.5, -0.06)) / wAcross, 0.0, 1.0) * there;
  }
  // The bar over the lanes of whoever has to wait. Going along it the right
  // hand side of a street is the one below nought.
  bool bar = (how & ${LINES.STOP_RIGHT}u) != 0u && across < -0.15 || (how & ${LINES.STOP_LEFT}u) != 0u && across > 0.15;
  if (bar) paint = max(paint, smoothstep(0.0, 0.05 + wAcross, halfW - 0.25 - abs(across)));
  // Paint wears where the wheels run, and the wear is the same grain the
  // road itself has: the bitumen shows through where the chippings stand up.
  float wear = 0.62 + 0.52 * (g.albedo - 1.0 + 0.5);
  col = mix(col, vec3(0.74, 0.72, 0.66) * wear, paint * 0.9);
  // And a painted line is smooth, so it stops leaning with the road under it.
  s.normal = normalize(mix(s.normal, vNormal, paint * 0.8));
  s.albedo = col;
  s.roughness = mix(0.72, 0.5, paint);
  return s;
}

Surface cobble() {
  Surface s;
  s.metallic = 0.0;
  s.emissive = vec3(0.0);
  // Berlin sett is a granite cube about a hand across, so ten centimetres.
  const float stone = 9.5;
  vec3 c = cells(vWorld.xz * stone);
  float fp = groundFootprint() * stone;
  float joint = smoothstep(0.0, max(0.16, fp * 1.3), c.y);
  float toneFade = 1.0 - smoothstep(0.5, 1.7, fp);
  float tone = mix(1.0, 0.56 + 0.42 * c.z, toneFade);
  Grain gr = grainAt(${SL.cobble}, vWorld.xz, ${SS.cobble.toFixed(2)}, 0.7);
  vec3 col = vec3(0.215, 0.210, 0.203) * tone * gr.albedo;
  col = mix(vec3(0.062, 0.062, 0.058), col, joint);
  // Two things lean a sett: the curve of the stone, which the shader knows
  // because it laid them out, and the pitting on its face, which it does not.
  vec2 g = vec2(dFdx(c.x), dFdy(c.x)) * 3.0 * toneFade;
  s.normal = bend(normalize(vNormal + vec3(g.x, 0.0, g.y) * joint), gr.slope);
  s.albedo = col * (0.84 + 0.16 * gr.ao);
  s.roughness = mix(0.55, 0.86, joint);
  return s;
}

// A pavement as this city lays them: a kerb, small stones, slabs standing on
// their corners between two rows of stones with a point like a mitre, and small
// stones again. Its chart begins at the kerb and runs along with it.
Surface walk() {
  Surface s;
  s.metallic = 0.0;
  s.emissive = vec3(0.0);
  float d = vUv.x + vHeight * 0.5, along = vUv.y, px = max(max(fwidth(d), fwidth(along)), 0.0005);
  bool face = abs(vNormal.y) < 0.5;
  Grain g = grainAt(${SL.pavement}, face ? vec2(along, vWorld.y) : vWorld.xz, ${SS.pavement.toFixed(2)}, 0.8);
  // How far it is to the next joint, in metres, how wide that is, and which stone this is.
  float joint, gap = 0.006, id;
  vec3 col;
  const float SLAB = 0.35, POINT = 0.49497, MIDDLE = 1.80, HALF = 2.0 * POINT, MITRE = 0.11;
  float q = d - MIDDLE, e = abs(q);
  if (d < 0.15) {
    // Granite, a metre a piece.
    joint = min((0.5 - abs(fract(along) - 0.5)), face ? 1.0 : 0.15 - d);
    id = hash12(vec2(floor(along), 3.0));
    col = vec3(0.262, 0.258, 0.252) * (0.90 + 0.20 * id);
  } else if (e < HALF + MITRE) {
    vec2 r = vec2(min(e, HALF - 0.01) * sign(q) + along, min(e, HALF - 0.01) * sign(q) - along) * 0.70711 / SLAB, f = abs(fract(r) - 0.5);
    joint = e < HALF ? (0.5 - max(f.x, f.y)) * SLAB : (0.5 - abs(fract(along / POINT) - 0.5)) * POINT;
    joint = min(joint, HALF + MITRE - e);
    id = hash12(floor(r) + 11.0);
    col = vec3(0.236, 0.229, 0.214) * mix(1.0, 0.84 + 0.26 * id, 1.0 - smoothstep(0.12, 0.40, px));
  } else {
    const float STONES = 17.0;
    float far = smoothstep(0.35, 1.3, px * STONES);
    col = vec3(0.150, 0.148, 0.143);
    joint = 1.0;
    if (far < 1.0) {
      vec3 c = cells(vWorld.xz * STONES);
      joint = c.y / STONES;
      gap = 0.009;
      col = mix(col * (0.72 + 0.72 * c.z), col, far);
      vec2 lean = vec2(dFdx(c.x), dFdy(c.x)) * 2.0 * (1.0 - far);
      g.slope += lean;
    } else joint = 1.0;
  }
  float line = mix(smoothstep(0.0, gap + px, joint), 1.0, smoothstep(0.02, 0.10, px));
  col *= g.albedo;
  s.albedo = mix(col * 0.38, col, line) * (0.86 + 0.14 * g.ao);
  s.normal = bend(vNormal, g.slope);
  s.roughness = d < 0.15 ? 0.70 : 0.86;
  return s;
}

Surface pavement() {
  if ((vFlags & FLAG_PAINTED) != 0u) return walk();
  Surface s;
  s.metallic = 0.0;
  s.emissive = vec3(0.0);
  const float slab = 0.75;
  vec2 p = vWorld.xz / slab;
  vec2 cell = floor(p);
  vec2 f = fract(p);
  float joint = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
  // The joint is widened to the pixel footprint rather than faded out, so it
  // blurs into a soft band at distance instead of turning into moire.
  float fp = groundFootprint() / slab;
  float line = smoothstep(0.0, max(0.035, fp * 1.6), joint);
  float cellFade = 1.0 - smoothstep(0.55, 1.6, fp);
  float tone = mix(1.0, 0.80 + 0.22 * hash12(cell), cellFade);
  Grain g = grainAt(${SL.pavement}, vWorld.xz, ${SS.pavement.toFixed(2)}, 0.8);
  vec3 col = vec3(0.215, 0.208, 0.196) * tone * g.albedo;
  col = mix(col * 0.42, col, line);
  s.normal = bend(vNormal, g.slope);
  s.albedo = col * (0.86 + 0.14 * g.ao);
  s.roughness = 0.86;
  return s;
}

#ifdef GBUFFER
${LAWN_GREEN}
#endif

Surface grass() {
  Surface s;
  s.metallic = 0.0;
  s.emissive = vec3(0.0);
#ifdef GBUFFER
  // What is under the blades of it and what is beyond them: shaders/lawn.js.
  // Close to, it is what you see between them, and that is dark.
  Grain gb = grainAt(${SL.grass}, vWorld.xz, ${SS.grass.toFixed(2)}, 0.8);
  float deepIn = 1.0 - smoothstep(6.0, 26.0, vViewDist);
  s.normal = bend(vNormal, gb.slope);
  s.albedo = lawnGreen(vWorld.xz) * gb.albedo * (0.70 + 0.30 * gb.ao) * mix(0.92, 0.42, deepIn);
  s.roughness = 0.95;
  // Light goes through it as it goes through a leaf: main() writes it down
  // as that.
  s.metallic = -1.0;
  return s;
#endif
  // The slow change of colour across a lawn is still noise, because it is
  // metres across and a tiling map would repeat where you could see it. The
  // tufts come out of the map, which is what the mip chain is for.
  float n = fbm(vWorld.xz * 2.3);
  Grain g = grainAt(${SL.grass}, vWorld.xz, ${SS.grass.toFixed(2)}, 0.8);
  vec3 a = vec3(0.098, 0.156, 0.068);
  vec3 b = vec3(0.150, 0.218, 0.094);
  vec3 col = mix(a, b, n) * g.albedo;
  s.normal = bend(vNormal, g.slope);
  s.albedo = col * (0.78 + 0.22 * g.ao);
  s.roughness = 0.95;
  return s;
}

Surface woodland() {
  Surface s;
  s.metallic = 0.0;
  s.emissive = vec3(0.0);
  // Under a closed canopy there is no lawn: leaf litter and moss in the
  // shade. And trees are drawn only so far out (240 to 700 m by the quality
  // tier), past which a wood on lawn coloured ground was a lawn. So with
  // distance the floor turns into the dark, mottled green of the crowns
  // that stand on it, and a wood still reads as a wood from the air.
  float n = fbm(vWorld.xz * 0.9);
  float crowns = fbm(vWorld.xz * 0.12 + 3.7);
  Grain g = grainAt(${SL.grass}, vWorld.xz, ${SS.grass.toFixed(2)}, 0.8);
  vec3 litter = vec3(0.082, 0.072, 0.046);
  vec3 moss = vec3(0.058, 0.094, 0.038);
  vec3 near = mix(litter, moss, n) * g.albedo;
  vec3 canopy = mix(vec3(0.040, 0.074, 0.030), vec3(0.082, 0.128, 0.052), crowns);
  float far = smoothstep(160.0, 420.0, vViewDist);
  s.normal = bend(vNormal, g.slope * (1.0 - far));
  s.albedo = mix(near * (0.78 + 0.22 * g.ao), canopy, far);
  s.roughness = 0.95;
  return s;
}

Surface gravel() {
  Surface s;
  s.metallic = 0.0;
  s.emissive = vec3(0.0);
  // Every stone of it is in the map, with the slope of its own shoulder, so
  // a railway bed catches the low sun the way ballast does.
  Grain g = grainAt(${SL.gravel}, vWorld.xz, ${SS.gravel.toFixed(2)}, 0.9);
  vec3 col = vec3(0.26, 0.245, 0.225) * g.albedo;
  s.normal = bend(vNormal, g.slope);
  s.albedo = col * (0.72 + 0.28 * g.ao);
  s.roughness = 0.94;
  return s;
}

// How much of what is here is bare earth, nought to one.
float fresh = 0.0;

// Where the ground has been dug up. What was laid on it has gone, a slab, a
// stone or a plate at a time; what is left round the hole has been lifted and
// lies askew with gaps in between; and what comes to light is what this city
// was built on, which is sand. Some of it lies about on the street as well.
void dugUp(inout Surface s, uint m) {
  vec2 gx = dFdx(vWorld.xz), gy = dFdy(vWorld.xz);
  if (vBurnt < 0.03) return;
  float px = sqrt(max(length(gx) * length(gy), 1e-8));
  float own, seam = 1.0;
  if (m == ${MAT.PAVEMENT}u) {
    vec2 p = vWorld.xz / 0.75, f = min(fract(p), 1.0 - fract(p));
    own = hash12(floor(p) + 7.7);
    seam = min(f.x, f.y) * 0.75;
  } else if (m == ${MAT.GRASS}u || m == ${MAT.WOODLAND}u || m == ${MAT.GRAVEL}u) {
    own = vnoise(vWorld.xz * 1.9) * 0.55 + vnoise(vWorld.xz * 6.3) * 0.45;
  } else {
    float to = m == ${MAT.COBBLE}u ? 9.5 : 0.95;
    vec3 c = cells(vWorld.xz * to);
    own = c.z;
    seam = c.y / to * 0.6;
  }
  float at = vBurnt + (own - 0.5) * 0.40;
  fresh = smoothstep(0.60, 0.62 + px * 0.6, at);
  float loose = smoothstep(0.20, 0.55, at) * (1.0 - fresh);
  s.normal = normalize(s.normal + vec3(fract(own * 57.0) - 0.5, 0.0, fract(own * 91.0) - 0.5) * 0.55 * loose);
  fresh = max(fresh, loose * (1.0 - smoothstep(0.012, 0.045 + px, seam)));
  float lump = vnoise(vWorld.xz * 0.9) * 0.6 + vnoise(vWorld.xz * 3.7) * 0.4;
  float crumbs = mix(vnoise(vWorld.xz * 11.0) * 0.6 + vnoise(vWorld.xz * 27.0) * 0.4, 0.5, smoothstep(0.012, 0.06, px));
  fresh = max(fresh, smoothstep(0.80, 1.0, lump * 0.55 + crumbs * 0.5 + vBurnt * 0.55) * smoothstep(0.02, 0.2, vBurnt) * 0.85);
  if (fresh < 0.003) return;
  vec4 g = textureGrad(uSurf, vec3(vWorld.xz / ${SS.gravel.toFixed(2)}, float(${SL.gravel})), gx / ${SS.gravel.toFixed(2)}, gy / ${SS.gravel.toFixed(2)});
  // Damp and dark further down, dry and pale where it was thrown.
  vec3 earth = mix(vec3(0.235, 0.190, 0.130), vec3(0.105, 0.081, 0.056), clamp(smoothstep(0.62, 1.0, vBurnt) * 0.7 + (lump - 0.5) * 0.8, 0.0, 1.0));
  earth *= (0.35 + 1.3 * g.z) * (0.55 + 0.45 * g.w) * (0.82 + 0.36 * crumbs);
  s.albedo = mix(s.albedo, earth, fresh);
  s.normal = normalize(mix(s.normal, bend(vNormal, (g.xy - 0.5) * 2.6 + (vec2(lump, own) - 0.5) * 0.35), fresh));
  s.roughness = mix(s.roughness, 0.97, fresh);
}

// The river's surface, in metres above where it lies flat: four trains of
// waves running into each other, each shorter and lower than the last.
float swell(vec2 p, float t) {
  float h = vnoise(p * 0.33 + vec2(t * 0.24, t * 0.09)) * 0.085;
  h += vnoise(p * 0.87 - vec2(t * 0.22, t * 0.31)) * 0.036;
  h += vnoise(p * 2.10 + vec2(-t * 0.47, t * 0.40)) * 0.0125;
  h += vnoise(p * 4.90 + vec2(t * 0.70, -t * 0.62)) * 0.0042;
  return h;
}

// Rings where the drops land, as a lean of the surface. Every cell of two
// grids has a drop of its own on its own clock, and lands the next one
// somewhere else in the cell.
vec2 rainRings(vec2 p, float t) {
  vec2 lean = vec2(0.0);
  for (int k = 0; k < 2; k++) {
    vec2 q = p * (k == 0 ? 2.6 : 4.3) + float(k) * 17.3;
    vec2 cell = floor(q);
    float own = hash12(cell + 3.7);
    float clock = t * (1.1 + 0.7 * own) + own * 9.0;
    float age = fract(clock);
    vec2 at = 0.5 + (hash22(cell + floor(clock) * 7.13) - 0.5) * 0.5;
    vec2 d = fract(q) - at;
    float r = max(length(d), 1e-3);
    float front = age * 0.46;
    lean += d / r * sin((r - front) * 75.0) * smoothstep(0.075, 0.0, abs(r - front)) * (1.0 - age);
  }
  return lean;
}

Surface water() {
  Surface s;
  s.metallic = 0.0;
  s.emissive = vec3(0.0);
  float t = uCamPos.w;
  vec2 p = vWorld.xz;
  // The slope is taken off the waves themselves, over a step no shorter than
  // the pixel. It used to come from the screen derivatives of a noise, which
  // the card works out for two by two pixels at a time: the river was white
  // and black stripes from one bank to the other.
  float foot = groundFootprint();
  float e = max(0.07, foot * 1.5);
  float h = swell(p, t);
  vec2 slope = vec2(swell(p + vec2(e, 0.0), t) - h, swell(p + vec2(0.0, e), t) - h) / e;
  // Waves too small for the pixel cannot be drawn as a slope any more. What
  // is left of them is that the surface is rougher.
  float gone = smoothstep(0.05, 1.6, foot);
  slope *= 1.0 - gone * 0.86;
  if (uNext.x > 0.01) {
    slope += rainRings(p, t) * 0.14 * min(uNext.x, 1.0) * (1.0 - smoothstep(0.010, 0.05, foot));
  }
  vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
  s.normal = n;
  vec3 deep = vec3(0.022, 0.040, 0.040);
#ifdef GBUFFER
  s.albedo = deep;
  // Rings too small to be drawn roughen it as well.
  s.roughness = mix(0.035, 0.22, max(gone, 0.45 * min(uNext.x, 1.0) * smoothstep(0.010, 0.05, foot)));
#else
  vec3 view = normalize(uCamPos.xyz - vWorld);
  vec3 refl = reflect(-view, n);
  // Sky approximation: the horizon colour near the horizon, zenith above.
  vec3 sky = mix(uSkyHorizon.rgb, uSkyZenith.rgb, clamp(refl.y * 1.6, 0.0, 1.0));
  float fres = pow(1.0 - clamp(dot(view, n), 0.0, 1.0), 4.0);
  fres = mix(0.035, 1.0, fres);
  s.albedo = mix(deep, sky * 0.62, fres * 0.86);
  // A specular glint off the sun, which is what sells moving water.
  float spec = pow(max(dot(refl, uSunDir.xyz), 0.0), 220.0);
  s.emissive = uSunColour.rgb * spec * 3.4;
  s.roughness = 0.06;
#endif
  return s;
}

// The four roof tones, chosen in the builder from roof:material and
// roof:colour and carried in the two bits above the palette index. Four is
// what you can tell apart from a street: the dark tile most of this city is
// under, the red tile of the older blocks, grey slate, and copper gone green.
const vec3 ROOF_TONE[4] = vec3[4](
  vec3(0.128, 0.098, 0.092),
  vec3(0.196, 0.086, 0.060),
  vec3(0.104, 0.112, 0.118),
  vec3(0.074, 0.152, 0.126));

Surface roofTiles() {
  Surface s;
  s.metallic = 0.0;
  s.emissive = vec3(0.0);
  vec2 p = vUv * vec2(2.6, 2.2);
  float rows = fract(p.y);
  float line = smoothstep(0.0, 0.07, rows) * smoothstep(0.0, 0.07, 1.0 - rows);
  float tone = 0.75 + 0.35 * hash12(floor(p));
  Grain g = grainAt(${SL.roof}, vUv, ${SS.roof.toFixed(2)}, 0.8);
  vec3 col = ROOF_TONE[int((vSeed >> 6u) & 3u)] * tone * g.albedo;
  col = mix(col * 0.6, col, line);
  s.normal = bend(vNormal, g.slope);
  s.albedo = col * (0.84 + 0.16 * g.ao);
  s.roughness = 0.88;
  return s;
}

Surface stone(vec3 tint, float rough, float blockScale, int layer, float mapScale) {
  Surface s;
  s.metallic = 0.0;
  s.emissive = vec3(0.0);
  vec2 p = vUv / blockScale;
  p.x += floor(p.y) * 0.5;
  vec2 cell = floor(p);
  vec2 f = fract(p);
  float joint = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
  float fade = detailFadeUv(0.045);
  float line = mix(1.0, smoothstep(0.0, 0.04, joint), fade);
  float tone = mix(1.0, 0.9 + 0.16 * hash12(cell), fade);
  Grain g = grainAt(layer, vUv, mapScale, 0.75);
  vec3 col = tint * tone * g.albedo;
  col = mix(col * 0.72, col, line);
  // The joint is a groove, so the face leans into it as well as darkening.
  s.normal = bend(vNormal, g.slope);
  s.albedo = col * (0.74 + 0.26 * vAo) * (0.84 + 0.16 * g.ao);
  s.roughness = rough;
  return s;
}

// Blotches, as weather leaves them. The first renderer is there for what has
// little to spare, and two rounds of noise look like four of them from any
// distance at which one sees the whole of a blotch.
#ifdef GBUFFER
float blot(vec2 p) { return fbm(p); }
#else
float blot(vec2 p) { return vnoise(p) * 0.62 + vnoise(p * 2.03) * 0.32; }
#endif

// The stone of what people come to see, which is dressed and not just laid:
// how is in the top two bits of its seed (DRESS in shared/constants.js).
// Courses of blocks, drums one on another, a moulding cut out of one piece,
// or red granite with a polish on it.
Surface dressed() {
  Surface s;
  uint how = vSeed >> 6u;
  s.metallic = 0.0;
  s.emissive = vec3(0.0);
  s.normal = vNormal;
  if (how == ${DRESS.POLISHED}u) {
    vec2 p = vUv / vec2(1.9, 0.95);
    p.x += floor(p.y) * 0.5;
    vec2 f = abs(fract(p) - 0.5);
    float seam = max(smoothstep(0.494, 0.499, f.x), smoothstep(0.488, 0.498, f.y)) * detailFadeUv(0.03);
    float near = detailFadeUv(0.02);
    float fleck = mix(0.5, vnoise(vUv * 43.0), near), dark = vnoise(vUv * 31.0 + 7.0);
    vec3 col = mix(vec3(0.225, 0.094, 0.072), vec3(0.345, 0.172, 0.138), fleck);
    col = mix(col, vec3(0.050, 0.043, 0.042), smoothstep(0.64, 0.80, dark) * near);
    s.albedo = col * (0.88 + 0.2 * hash12(floor(p))) * mix(1.0, 0.45, seam) * (0.70 + 0.30 * vAo);
    s.roughness = 0.24 + 0.4 * seam;
    return s;
  }
  vec3 tint = vec3(0.545, 0.482, 0.366);
  Grain g = grainAt(${SL.stone}, vUv, ${SS.stone.toFixed(2)}, 0.62);
  float line = 1.0;
  vec2 lean = vec2(0.0);
  bool marked = vHeight > 0.5;
  if (marked && how == ${DRESS.CARVED}u) {
    // A row of balusters, cut out of one face: u runs along it, v from its foot
    // to its head. Too far off to tell one from the next it is half dark.
    float fade = detailFadeUv(0.20), t = vUv.y, x = fract(vUv.x / 0.38) - 0.5;
    float r = t < 0.09 || t > 0.90 ? 0.40 : 0.155 + 0.26 * exp(-pow((t - 0.33) / 0.17, 2.0)) + 0.06 * exp(-pow((t - 0.76) / 0.05, 2.0));
    if (fade > 0.35 && abs(x) > r) discard;
    float k = clamp(x / r, -0.95, 0.95) * step(0.35, fade);
    lean = vec2(k / sqrt(1.0 - k * k), 0.0) * (t < 0.09 || t > 0.90 ? 0.2 : 1.0);
    line = fade > 0.35 ? 1.0 - 0.45 * k * k : 0.35;
  } else if (marked && how == ${DRESS.ASHLAR}u) {
    // Courses with joints one could put a hand in, each stone rounded to them.
    vec2 size = vec2(1.50, 0.75), p = vUv / size;
    p.x += floor(p.y) * 0.5;
    vec2 cell = floor(p), f = fract(p), edge = min(f, 1.0 - f) * size, near = clamp(1.0 - edge / 0.075, 0.0, 1.0);
    float fade = detailFadeUv(0.10);
    line = mix(0.86, 1.0 - 0.80 * smoothstep(0.42, 0.72, max(near.x, near.y)), fade);
    lean = sign(f - 0.5) * near * near * 1.5 * fade;
    tint *= mix(1.0, 0.86 + 0.22 * hash12(cell + 5.1), 0.4 + 0.6 * fade);
  } else if (how != ${DRESS.CARVED}u) {
    vec2 size = how == ${DRESS.DRUM}u ? vec2(400.0, 1.62) : vec2(1.62, 0.66);
    vec2 p = vUv / size;
    p.x += floor(p.y) * 0.5;
    vec2 cell = floor(p), f = fract(p);
    vec2 edge = min(f, 1.0 - f) * size;
    float fade = detailFadeUv(0.030);
    line = mix(1.0, smoothstep(0.004, 0.020, min(edge.x, edge.y)), fade);
    // No two blocks are out of the same part of the quarry.
    float a = hash12(cell), b = hash12(cell + 17.3);
    tint *= mix(vec3(1.0), (0.90 + 0.20 * a) * mix(vec3(1.03, 1.0, 0.94), vec3(0.96, 1.0, 1.05), b), 0.35 + 0.65 * fade);
  }
  // What two hundred years of coal and rain leave: pale where the rain gets
  // to it, streaks below a ledge, and black in the hollows it never washes.
  float run = blot(vec2(vUv.x * 1.9, vUv.y * 0.16)) * 0.65 + blot(vUv * 0.42 + 3.1) * 0.35;
  float wash = clamp(0.5 + 0.5 * vNormal.y, 0.0, 1.0);
  tint *= mix(vec3(0.80, 0.79, 0.77), vec3(1.05, 1.045, 1.03), smoothstep(0.28, 0.68, run + 0.22 * wash));
  tint *= mix(vec3(0.42, 0.40, 0.385), vec3(1.0), smoothstep(0.30, 0.92, vAo));
  s.albedo = tint * g.albedo * mix(0.50, 1.0, line) * (0.82 + 0.18 * g.ao);
  s.normal = bend(vNormal, g.slope + lean);
  s.roughness = 0.86;
  return s;
}

Surface brick() {
  return stone(vec3(0.360, 0.170, 0.120), 0.9, 0.24,
    ${SL.brick}, ${SS.brick.toFixed(2)});
}

Surface concrete() {
  Surface s;
  s.metallic = 0.0;
  s.emissive = vec3(0.0);
  Grain g = grainAt(${SL.plaster}, vUv, ${SS.plaster.toFixed(2)}, 0.6);
  vec3 col = vec3(0.310, 0.305, 0.292) * g.albedo;
  // Shuttering marks.
  float board = smoothstep(0.0, 0.035, abs(fract(vUv.y / 1.2) - 0.5) * 1.2);
  col *= mix(0.9, 1.0, board);
  s.normal = bend(vNormal, g.slope);
  s.albedo = col * (0.72 + 0.28 * vAo) * (0.88 + 0.12 * g.ao);
  s.roughness = 0.88;
  return s;
}

// Eisenman's stelae are dark grey precast concrete, near enough charcoal in
// daylight, with the shutter marks and the pour lines still showing.
Surface stele() {
  Surface s;
  s.metallic = 0.0;
  s.emissive = vec3(0.0);
  float fade = detailFadeUv(0.060);
  Grain g = grainAt(${SL.plaster}, vUv, ${SS.plaster.toFixed(2)}, 0.5);
  vec3 col = vec3(0.108, 0.106, 0.104) * g.albedo;
  // The horizontal joint where each block was cast.
  float pour = smoothstep(0.0, 0.030, abs(fract(vUv.y / 1.15) - 0.5) * 1.15);
  col *= mix(0.82, 1.0, mix(1.0, pour, fade));
  // Weathering runs down the faces. Still noise rather than a map, because a
  // run of dirt is metres long and would repeat where you could see it.
  col *= 1.0 - fbm(vec2(vUv.x * 6.0, vUv.y * 0.7)) * 0.12;
  s.normal = bend(vNormal, g.slope);
  s.albedo = col * (0.70 + 0.30 * vAo) * (0.90 + 0.10 * g.ao);
  s.roughness = 0.92;
  return s;
}

// Copper that has been out in the rain since before anybody here was born:
// pale green where the rain runs over it, darker under that, and brown yet in
// the folds and in the streaks where it never dries the same way twice.
Surface copper() {
  Surface s;
  float n = blot(vUv * 0.9), run = blot(vec2(vUv.x * 4.6, vUv.y * 0.5) + 5.0);
  float open = smoothstep(-0.45, 0.75, vNormal.y);
  vec3 col = mix(vec3(0.098, 0.232, 0.188), vec3(0.232, 0.408, 0.334), clamp(open * 0.75 + n * 0.62 - 0.12, 0.0, 1.0));
  float bare_ = smoothstep(0.52, 0.80, run) * 0.42 * (1.0 - open) + (1.0 - smoothstep(0.30, 0.95, vAo)) * 0.62;
  col = mix(col, vec3(0.062, 0.050, 0.038), clamp(bare_, 0.0, 0.85));
  s.albedo = col * (0.88 + 0.2 * blot(vUv * 6.0));
  s.roughness = 0.60;
  s.metallic = 0.10;
  s.emissive = vec3(0.0);
  s.normal = vNormal;
  return s;
}

// Gilded bronze. Copper is the same metal left to go green; this is the one
// that was kept, which in this city is the Victoria on her column and the
// cannon barrels set into it. Bright, properly metallic, and with enough
// roughness that it reads as beaten leaf rather than chrome.
Surface gilt() {
  Surface s;
  float n = fbm(vUv * 5.0);
  s.albedo = mix(vec3(0.62, 0.46, 0.14), vec3(0.78, 0.62, 0.24), n);
  s.roughness = 0.26 + 0.12 * n;
  s.metallic = 0.92;
  // A little of its own light, so it still catches the eye against a grey sky
  // from the far end of a two kilometre avenue, which is the whole point of it.
  s.albedo *= mix(0.42, 1.0, smoothstep(0.30, 0.95, vAo));
  s.emissive = s.albedo * 0.05;
  s.normal = vNormal;
  return s;
}

// Panes one sees through, out in front of what is behind them. A share of the
// pixels is glass and the others are left out, more of it glass the flatter one
// looks along it. The second renderer leaves out other ones in every picture
// and they run into one; the first keeps to a fixed grid of four by four.
// Marked, it is a mirror.
Surface clearGlass() {
  Surface s;
  s.normal = vNormal;
  s.emissive = vec3(0.0);
  if (vHeight > 0.5) {
    s.albedo = vec3(0.74, 0.78, 0.80);
    s.roughness = 0.06;
    s.metallic = 0.94;
    s.emissive = vec3(1.0, 0.84, 0.60) * 0.55 * uMisc.y;
    return s;
  }
  if (bare > 0 || shattered > 0.10 + 0.5 * hash12(floor(vUv / 16.0) + 3.0)) discard;
  float away = 1.0 - abs(dot(normalize(vWorld - uCamPos.xyz), vNormal)), back = 0.10 + 0.90 * away * away * away * away * away;
  float share = 0.30 + 0.70 * back;
#ifdef GBUFFER
  float toss = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * mod(uNext.w, 64.0), vec2(0.06711056, 0.00583715))));
  s.albedo = vec3(0.90, 0.98, 1.0) * back / share;
  s.metallic = 1.0;
  s.roughness = 0.03;
  isPane = true;
#else
  ivec2 at = ivec2(gl_FragCoord.xy) & 3;
  int two = (at.x ^ at.y) & 1, four = (at.x ^ at.y) >> 1;
  float toss = (float(two * 8 + (at.y & 1) * 4 + four * 2 + (at.y >> 1)) + 0.5) / 16.0;
  s.albedo = vec3(0.075, 0.095, 0.108) + vec3(0.20) * back;
  s.metallic = 0.06;
  s.roughness = 0.08;
#endif
  if (toss > share) discard;
  return s;
}

// Small squares of coloured glass: men in coats of one colour each, before gold.
Surface mosaic() {
  Surface s;
  vec2 p = vUv / 0.045, c = floor(p);
  float fine = detailFadeUv(0.045), sway = vnoise(vec2(vUv.y * 1.1, floor(vUv.x * 0.4)));
  float who = floor(vUv.x / 0.74 + 0.5 * sway), high = 1.65 + 1.5 * hash11(who * 3.7);
  float y = vUv.y - floor(vUv.y / 4.0) * 4.0, x = abs(fract(vUv.x / 0.74 + 0.5 * sway) - 0.5);
  bool man = y < high && x < 0.46 - 0.16 * smoothstep(high - 0.7, high - 0.3, y);
  float pick = hash11(who * 7.3 + floor(y * 0.9 + sway) * 2.1);
  vec3 coat = pick < 0.22 ? vec3(0.33, 0.035, 0.040) : pick < 0.45 ? vec3(0.030, 0.070, 0.24) : pick < 0.60 ? vec3(0.46, 0.44, 0.40)
    : pick < 0.74 ? vec3(0.055, 0.15, 0.085) : pick < 0.88 ? vec3(0.045, 0.043, 0.046) : vec3(0.33, 0.20, 0.09);
  if (y > high - 0.30) coat = vec3(0.42, 0.27, 0.19);
  vec3 col = man ? coat : vec3(0.52, 0.37, 0.12);
  col *= mix(1.0, 0.66 + 0.68 * hash12(c), fine);
  vec2 f = abs(fract(p) - 0.5);
  float seam = smoothstep(0.40, 0.48, max(f.x, f.y)) * fine;
  s.albedo = mix(col, vec3(0.17, 0.16, 0.15), seam) * (0.6 + 0.4 * vAo);
  s.metallic = man ? 0.0 : 0.55 * (1.0 - seam);
  s.roughness = mix(0.30, 0.85, seam);
  s.emissive = vec3(0.0);
  s.normal = vNormal;
  return s;
}

#ifndef GBUFFER
Surface glassPanel() {
  Surface s;
  if (ownWindow()) {
    vec2 cell = floor(vUv / 16.0);
    float roll = hash12(cell + float(vSeed & 63u) * 1.7);
    bool out_ = shattered > 0.12 + 0.55 * roll;
    if (bare > 0) discard;
    s.albedo = vec3(0.050, 0.064, 0.082) * (0.6 + 0.8 * roll) * (out_ ? 0.3 : 1.0);
    s.roughness = out_ ? 0.9 : 0.10;
    s.metallic = 0.06;
    s.emissive = vec3(1.0, 0.83, 0.58) * 2.0 * step(0.55, roll) * uMisc.y * (out_ ? 0.0 : 1.0);
    s.normal = vNormal;
    return barred(s, cell, vUv - cell * 16.0 - vec2(8.0, 0.0));
  }
  vec2 p = vec2(vUv.x / 1.5, vUv.y / 3.4);
  vec2 f = fract(p);
  float mull = smoothstep(0.0, 0.055, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
  if (bare > 0 && mull > 0.9) discard;
  vec3 view = normalize(uCamPos.xyz - vWorld);
  vec3 refl = reflect(-view, vNormal);
  vec3 sky = mix(uSkyHorizon.rgb, uSkyZenith.rgb, clamp(refl.y * 1.5, 0.0, 1.0));
  float fres = pow(1.0 - clamp(dot(view, vNormal), 0.0, 1.0), 3.0);
  vec3 col = mix(vec3(0.035, 0.052, 0.068), sky * 0.55, mix(0.16, 0.92, fres));
  col = mix(vec3(0.20, 0.21, 0.22), col, mull);
  float lit = step(0.6, hash12(floor(p)));
  s.emissive = vec3(1.0, 0.86, 0.64) * 1.6 * lit * uMisc.y * mull;
  s.albedo = col;
  s.roughness = mix(0.5, 0.08, mull);
  s.metallic = 0.25 * mull;
  s.normal = vNormal;
  return s;
}
#endif

Surface metalPanel() {
  Surface s;
  Grain g = grainAt(${SL.metal}, vUv, ${SS.metal.toFixed(2)}, 0.5);
  s.albedo = vec3(0.42, 0.44, 0.46) * g.albedo;
  s.roughness = 0.34;
  s.metallic = 0.7;
  s.emissive = vec3(0.0);
  s.normal = bend(vNormal, g.slope);
  uint how = (vFlags & FLAG_LANDMARK) != 0u ? vSeed >> 6u : 0u;
  if (how != 0u) {
    // Painted: the red and the white an aeroplane has to see, what is nearly
    // black on every old house, its bars and its letters, and its doors of oak.
    bool leaf = how == ${DRESS.CARVED}u && vHeight > 0.5;
    s.albedo = (leaf ? vec3(0.150, 0.082, 0.044) : how == ${DRESS.DRUM}u ? vec3(0.62, 0.61, 0.59) : how == ${DRESS.POLISHED}u ? vec3(0.44, 0.040, 0.028) : vec3(0.052, 0.046, 0.040)) * mix(1.0, g.albedo, 0.4);
    s.roughness = 0.45;
    s.metallic = how == ${DRESS.CARVED}u && !leaf ? 0.35 : 0.0;
  }
  return s;
}

${INSIDE}
// ---------------------------------------------------------------------------

void main() {
  vViewDist = length(vWorld - uCamPos.xyz);
  uint m = vMat;
  Surface s;
  bool ground = (vFlags & FLAG_IS_GROUND) != 0u;
  bool wreck = !ground && (vFlags & FLAG_WRECK) != 0u;
  if (wreck || !gl_FrontFacing) bare = 1;
  for (int i = 0; i < uScarCount; i++) {
    float t = 1.0 - length(vWorld - uScars[i].xyz) / max(uScars[i].w, 0.01);
    if (t > 0.0) shattered = max(shattered, smoothstep(0.1, 0.75, t) * uScarInfo[i].x);
  }
  // Anything with storeys and no explicit ban gets a facade cut into it, so a
  // stone or brick block is a building rather than a slab.
  bool wantWindows = (vFlags & FLAG_NO_WINDOWS) == 0u && vLevels > 0u && vHeight > 3.0;
  if (m == ${MAT.FACADE}u) {
    vec3 base = uPalette[int(vSeed & 63u)];
    if (wantWindows) s = facade(base, 0);
    else s = stone(base, 0.86, 0.9, ${SL.plaster}, ${SS.plaster.toFixed(2)});
  }
  else if (m == ${MAT.SANDSTONE}u && wantWindows) s = facade(vec3(0.470, 0.418, 0.318), 1);
  else if (m == ${MAT.BRICK}u && wantWindows) s = facade(vec3(0.360, 0.170, 0.120), 2);
  else if (m == ${MAT.CONCRETE}u && wantWindows) s = facade(vec3(0.310, 0.305, 0.292), 3);
  else if (m == ${MAT.ROOF}u) s = roofTiles();
  else if (m == ${MAT.ASPHALT}u) s = asphalt();
  else if (m == ${MAT.COBBLE}u) s = cobble();
  else if (m == ${MAT.PAVEMENT}u) s = pavement();
  else if (m == ${MAT.GRASS}u) s = grass();
  else if (m == ${MAT.WOODLAND}u) s = woodland();
  else if (m == ${MAT.WATER}u) s = water();
  else if (m == ${MAT.CONCRETE}u) s = concrete();
  else if (m == ${MAT.STELE}u) s = stele();
  else if (m == ${MAT.SANDSTONE}u && (vFlags & FLAG_LANDMARK) != 0u) s = dressed();
  else if (m == ${MAT.SANDSTONE}u) s = stone(vec3(0.560, 0.500, 0.386), 0.84, 1.35,
    ${SL.stone}, ${SS.stone.toFixed(2)});
  else if (m == ${MAT.COPPER}u) s = copper();
  else if (m == ${MAT.GOLD}u) s = gilt();
  else if (m == ${MAT.GLASS}u && (vFlags & FLAG_LANDMARK) != 0u && (vFlags & FLAG_NO_WINDOWS) != 0u && (vSeed >> 6u) == ${DRESS.POLISHED}u) s = mosaic();
  else if (m == ${MAT.GLASS}u && (vFlags & FLAG_LANDMARK) != 0u && (vFlags & FLAG_NO_WINDOWS) != 0u && (vSeed >> 6u) == ${DRESS.DRUM}u) s = clearGlass();
  else if (m == ${MAT.GLASS}u) s = glassPanel();
  else if (m == ${MAT.BRICK}u) s = brick();
  else if (m == ${MAT.GRAVEL}u) s = gravel();
  else if (m == ${MAT.METAL}u) s = metalPanel();
  else if (m == ${MAT.INSIDE}u) s = insideOf();
  else if (m >= ${MAT.LINING}u && m < ${MAT.LINING + 4}u) {
    // The wall to the street as the room has it: painted, with the windows
    // where the front has them.
    bare = 2;
    vec3 paint = mix(paperOf(fract(floor(vAo * 63.5 + 0.5) / 64.0 * 7.13 + 0.11)), vec3(0.31, 0.295, 0.27), 0.25);
    if (wantWindows) s = facade(paint, int(m) - ${MAT.LINING});
    else { s = stone(paint, 0.9, 0.9, ${SL.plaster}, ${SS.plaster.toFixed(2)}); }
  }
  else s = pavement();
  if (ground && m != ${MAT.WATER}u) dugUp(s, m);

#ifndef GBUFFER
  if (uDebugMode != 0) {
    vec3 d;
    if (uDebugMode == 1) {
      float f = float(m);
      d = vec3(fract(f * 0.2237), fract(f * 0.4013 + 0.33), fract(f * 0.7311 + 0.66));
      d = mix(d, s.albedo * 3.0, 0.15);
    } else if (uDebugMode == 2) {
      d = normalize(s.normal) * 0.5 + 0.5;
    } else if (uDebugMode == 3) {
      d = vec3(fract(vUv * 0.5), 0.0);
    } else if (uDebugMode == 4) {
      d = vec3(fract(vWorld.xz * 0.5), fract(vWorld.y * 0.5));
    } else if (uDebugMode == 5) {
      d = vec3(float(m) / 16.0);
    } else if (uDebugMode == 6) {
      d = vec3(detailFade(0.030));
    } else {
      d = vec3(clamp(vViewDist / 200.0, 0.0, 1.0));
    }
    fragColour = vec4(d, 1.0);
    return;
  }
#endif

  // Safe for a normal interpolated across a face folded back on itself.
  vec3 n = dot(s.normal, s.normal) > 1e-8 ? normalize(s.normal) : vec3(0.0, 1.0, 0.0);
  // The inside of a surface. Every wall and every street in this city is one
  // sided, so this is what you are looking at through a hole a blast has
  // made: the back of the ground, the back of a wall, the inside of a ruin.
  // It is lit with the normal turned round and then taken down to almost
  // nothing, because the inside of the world has no light in it, and a black
  // bite reads as damage where a bright one reads as a bug.
  // The back of a front is the far side of a house with its rooms gone: dim.
  float inside = (gl_FrontFacing && uInside < 0.5) || wreck ? 1.0 : wantWindows && abs(vNormal.y) < 0.5 ? 0.20 : 0.0;
  if (!gl_FrontFacing) n = -n;
#ifndef GBUFFER
  vec3 L = uSunDir.xyz;
  vec3 V = normalize(uCamPos.xyz - vWorld);
  float ndl = max(dot(n, L), 0.0);

  float shadow = shadowFactor(vWorld, ndl, vViewDist);
  vec3 direct = uSunColour.rgb * ndl * shadow;

  // Ambient. Sky irradiance is blue but nothing like as blue as the sky itself
  // looks, because most of the hemisphere is pale near the horizon, so the dome
  // term is pulled towards neutral before it is applied. Without that, every
  // shadow in the city reads as midnight blue.
  float upness = n.y * 0.5 + 0.5;
  vec3 dome = mix(uSkyHorizon.rgb, uSkyZenith.rgb, upness);
  float domeLum = dot(dome, vec3(0.2126, 0.7152, 0.0722));
  dome = mix(dome, vec3(domeLum), 0.42) * 2.00;
  // Light bounced off the street, warm and coming from below.
  vec3 bounce = vec3(0.20, 0.185, 0.160) * (uSunColour.r * 0.48 + 0.10);
  vec3 ambient = dome * (0.34 + 0.66 * upness) + bounce * (1.0 - upness * 0.7);
  ambient *= mix(0.62, 1.0, vAo);
  // Contact darkening near the ground so buildings sit on the street.
  ambient *= mix(0.80, 1.0, clamp(vWorld.y * 0.28, 0.0, 1.0));
  // Little of the sky gets into a room, even one with a wall missing.
  if (m >= ${MAT.INSIDE}u && !(m == ${MAT.INSIDE}u && int(vFlags & 7u) == PART_HEAP)) ambient *= 0.55;
#endif

  // --- what came down ------------------------------------------------------
  // A wall that has come off its house is under the powder of the rest of it,
  // which is paler than the wall it was, not darker.
  if (wreck && m != ${MAT.INSIDE}u) {
    if (!gl_FrontFacing) s.albedo = paperOf(fract(float(vSeed) * 0.0371 + vHeight * 0.13)) * 0.8;
    float grit = vnoise(vUv * 1.6 + float(vSeed)) * 0.6 + vnoise(vUv * 7.0) * 0.4;
    s.albedo = mix(s.albedo, vec3(0.31, 0.295, 0.27), 0.18 + 0.42 * smoothstep(0.35, 0.8, grit));
    s.roughness = mix(s.roughness, 0.95, 0.6);
    s.emissive = vec3(0.0);
  }
  // And a car that has burnt out: scale and rust, no paint and no glass.
  bool burntOut = !ground && (vFlags & FLAG_RUBBLE) != 0u;
  if (burntOut) {
    float rust = vnoise(vWorld.xz * 5.0 + vWorld.y * 7.0) * 0.6 + vnoise(vWorld.xz * 21.0 + vWorld.y * 17.0) * 0.4;
    s.albedo = mix(vec3(0.030, 0.027, 0.025), vec3(0.150, 0.072, 0.036), smoothstep(0.45, 0.75, rust));
    s.roughness = 0.88;
    s.metallic = 0.0;
    s.emissive = vec3(0.0);
  }

  // --- what the explosions did ---------------------------------------------
  // Scorching, cracked render and blown out windows around each blast, falling
  // off with distance from it. What moves is handled above; this is the mark
  // left on everything that is still standing.
  float scorch = 0.0;
  float shatter = 0.0;
  bool punchable = !ground && abs(vNormal.y) < 0.55;
  for (int i = 0; i < uScarCount; i++) {
    vec3 d = vWorld - uScars[i].xyz;
    float r = uScars[i].w;
    float dist = length(d);
    if (dist > r) continue;
    float t = 1.0 - dist / r;
    float sev = uScarInfo[i].x;
    // A ragged edge rather than a circle, from the same noise the facades use.
    float edge = vnoise(vWorld.xz * 1.7 + vWorld.y * 0.9 + float(i) * 17.0) * 0.35;
    // Soot. It was a threshold on that same fine noise, which over a
    // forty metre blast came out as a leopard print on every frontage. Smoke
    // rises, so on a wall it reaches further above the blast than below it
    // and runs in streaks up the face; on the ground it is a smooth stain
    // with a broad, slow variation in it, heaviest in the middle.
    float mark;
    if (punchable) {
      float up = clamp(d.y / r, -1.0, 1.0);
      float along = dot(vWorld.xz, normalize(vec2(vNormal.z, -vNormal.x) + 1e-4));
      float streak = vnoise(vec2(along * 1.1, vWorld.y * 0.12) + float(i) * 17.0);
      float body = vnoise(vec2(along * 0.25, vWorld.y * 0.25) + float(i) * 5.0);
      float reach = t + up * 0.22 * step(0.0, up) - max(-up, 0.0) * 0.25;
      mark = smoothstep(0.02, 0.75, reach * (0.55 + 0.6 * streak) + (body - 0.5) * 0.2);
    } else {
      float body = vnoise(vWorld.xz * 0.22 + float(i) * 5.0);
      mark = smoothstep(0.0, 0.85, t * (0.75 + 0.5 * body) + edge * 0.25 - 0.08);
    }
    mark *= sev;
    scorch = max(scorch, mark);
    shatter = max(shatter, smoothstep(0.1, 0.75, t) * sev);
  }
  // And the ground a crater was dug in, burnt for good. A ragged edge out of
  // the same noise as the blast marks, so the soot reads as thrown rather
  // than painted on with a compass.
  if (vBurnt > 0.002) {
    float rag = vnoise(vWorld.xz * 0.9) * 0.45 + vnoise(vWorld.xz * 3.1) * 0.2;
    scorch = max(scorch, smoothstep(0.05, 0.7, vBurnt + rag - 0.3) * 0.85);
  }
  // Earth that has been turned over is as much fresh as it is burnt.
  scorch *= 1.0 - fresh * 0.62;
  // What has come all the way down is under its own dust, which covers the
  // soot: a heap of rubble is pale, whatever the wall it was had on it. And
  // into the rooms round a hole not much of it gets.
  if (wreck) scorch *= 0.25;
  else if (m >= ${MAT.INSIDE}u) scorch *= m == ${MAT.INSIDE}u && int(vFlags & 7u) == PART_HEAP ? 0.3 : 0.6;
  if (scorch > 0.001) {
    // Soot: darker, rougher, and it kills the specular on whatever it is on.
    // Not black: burnt render is a dark warm grey with some of the wall
    // still in it, and only the heart of a blast goes nearly to black.
    vec3 soot = s.albedo * 0.22 + vec3(0.03, 0.027, 0.024);
    soot = mix(soot, vec3(0.018, 0.016, 0.015), smoothstep(0.75, 1.0, scorch));
    s.albedo = mix(s.albedo, soot, scorch * 0.88);
    s.roughness = mix(s.roughness, 0.98, scorch * 0.8);
    s.metallic = mix(s.metallic, 0.0, scorch);
    // Glass near a blast is gone: the lit window becomes a hole.
    s.emissive *= 1.0 - clamp(shatter * 1.4, 0.0, 1.0);
  }
  // Blood on the walls and the street: a splat with drops round it, and on a
  // wall runs down from it, wet and the red of a comic book.
  float gore = 0.0;
  for (int i = 0; i < uBloodCount; i++) {
    vec3 d = vWorld - uBlood[i].xyz;
    float r = uBlood[i].w;
    // On a wall it runs: further down than up, in streaks.
    float runs = punchable ? vnoise(vec2(dot(vWorld.xz, vec2(vNormal.z, -vNormal.x)) * 2.6, float(i) * 3.1)) : 0.0;
    float down = d.y < 0.0 ? d.y * (0.35 - 0.25 * runs) : d.y;
    float dist = length(vec3(d.x, down, d.z));
    if (dist > r * 1.2) continue;
    float t = 1.0 - dist / r;
    float n = vnoise(vWorld.xz * 2.7 + vWorld.y * 2.1 + float(i) * 13.0);
    float drops = smoothstep(0.78, 0.84, vnoise(vWorld.xz * 7.0 + vWorld.y * 6.0 + float(i) * 7.0))
      * smoothstep(-0.25, 0.2, t);
    gore = max(gore, max(smoothstep(0.1, 0.3, t + (n - 0.5) * 0.45), drops));
  }
  if (gore > 0.001) {
    s.albedo = mix(s.albedo, vec3(0.42, 0.012, 0.01), gore * 0.95);
    s.roughness = mix(s.roughness, 0.22, gore);
    s.metallic = mix(s.metallic, 0.0, gore);
    s.emissive *= 1.0 - gore;
  }

  // --- the weather on it ----------------------------------------------------
  // Rain darkens what it wets and makes it glossy enough to show the sky, most
  // of all what faces up, and on the street it stands in puddles in the dips
  // of a broad noise; a wall only darkens a little, the rain running off it.
  // Snow settles on whatever faces up, patchy at first and then all over,
  // and not on the water.
  if (m != ${MAT.WATER}u) {
    float faceUp = clamp(n.y, 0.0, 1.0);
#ifdef GBUFFER
    if (uWeather.y > 0.001 && !isPane) {
#else
    if (uWeather.y > 0.001) {
#endif
      bool soft = m == ${MAT.GRASS}u || m == ${MAT.WOODLAND}u;
      float wet = uWeather.y * mix(0.35, 1.0, smoothstep(0.5, 0.9, faceUp));
      s.albedo *= mix(1.0, soft ? 0.78 : 0.62, wet);
      s.roughness = mix(s.roughness, soft ? 0.6 : 0.18, wet * 0.85);
      if (ground && !soft && faceUp > 0.8) {
        float pool = smoothstep(0.6, 0.7, vnoise(vWorld.xz * 0.11) * 0.7 + vnoise(vWorld.xz * 0.45) * 0.3);
        pool *= smoothstep(0.35, 0.95, uWeather.y);
        s.albedo = mix(s.albedo, s.albedo * 0.35, pool);
        s.roughness = mix(s.roughness, 0.02, pool);
#ifdef GBUFFER
        // Standing water is flat, whatever the stones under it do, and it
        // rings where the rain lands in it.
        vec3 flat_ = vec3(0.0, 1.0, 0.0);
        if (uNext.x > 0.01) {
          float tiny = smoothstep(0.008, 0.035, groundFootprint());
          vec2 ring = rainRings(vWorld.xz, uCamPos.w) * 0.13 * min(uNext.x, 1.0) * (1.0 - tiny);
          flat_ = normalize(vec3(-ring.x, 1.0, -ring.y));
          s.roughness = mix(s.roughness, 0.14 * min(uNext.x, 1.0), pool * tiny * 0.8);
        }
        n = normalize(mix(n, flat_, pool));
#endif
      }
    }
    if (uWeather.w > 0.001) {
      float lie = smoothstep(0.55, 0.92, faceUp);
      float patchy = vnoise(vWorld.xz * 0.6) * 0.6 + vnoise(vWorld.xz * 3.1) * 0.4;
      float snow = lie * smoothstep(1.0 - uWeather.w, 1.25 - uWeather.w, patchy + uWeather.w * 0.35);
      s.albedo = mix(s.albedo, vec3(0.80, 0.82, 0.86), snow);
      s.roughness = mix(s.roughness, 0.75, snow);
      s.metallic = mix(s.metallic, 0.0, snow);
    }
  }

#ifdef GBUFFER
  // The back of the world is as good as black here too.
  s.albedo *= mix(0.09, 1.0, inside);
  s.emissive *= mix(0.09, 1.0, inside);
  float sky = m == ${MAT.WATER}u ? 1.0 : mix(0.55, 1.0, vAo);
  if (m >= ${MAT.LINING}u) sky = 0.30;
  else if (m == ${MAT.INSIDE}u && int(vFlags & 7u) != PART_HEAP) sky = mix(0.16, 0.62, vAo);
  writeSurface(s.albedo, sky, n, s.roughness,
    (s.metallic > 0.5 ? 1.0 : s.metallic < -0.5 ? 2.0 : 0.0) + (uPieces != 0 ? 4.0 : 0.0), s.emissive);
#else
  vec3 diffuse = s.albedo * (direct + ambient + lampLight(vWorld - uCamPos.xyz, n));

  // A single Blinn Phong lobe stands in for the specular. Cheap, and enough.
  vec3 H = normalize(L + V);
  float gloss = pow(max(1.0 - s.roughness, 0.001), 2.0) * 512.0 + 2.0;
  float spec = pow(max(dot(n, H), 0.0), gloss) * (1.0 - s.roughness) * shadow;
  vec3 specular = uSunColour.rgb * spec * mix(0.06, 1.0, s.metallic);
  // Sky reflection on wet looking or metallic surfaces.
  float fres = pow(1.0 - max(dot(n, V), 0.0), 5.0) * (1.0 - s.roughness);
  specular += mix(uSkyHorizon.rgb, uSkyZenith.rgb, upness) * fres * 0.30;

  vec3 colour = diffuse + specular + s.emissive;
  // Looking at the back of the world: the broken edge of a street or the
  // inside of a wall that has had a bite taken out of it. Nearly black, with
  // a little of the surface left so the shape is still readable, and the fog
  // still on top so a hole three streets away is not a black hole punched in
  // the picture.
  // Except in what has come down, where the pieces lie every way up and the
  // back of one is as much in the light as the front of the next.
  colour = mix(colour * 0.09, colour, inside);
  colour = applyFog(colour, vWorld, uCamPos.xyz, uSunDir.xyz,
                    uSkyHorizon.rgb, uSkyZenith.rgb, uFog, uSkyZenith.w);
  fragColour = vec4(colour, 1.0);
#endif
}
`;

export const SHADOW_VS = `${VERSION}
precision highp float;
precision highp int;
layout(location = 0) in ivec3 aPos;
layout(location = 3) in uvec4 aPacked;
uniform mat4 uLightViewProj;
uniform vec3 uTileOrigin;
${COLLAPSE}
${PIECES}
void main() {
  vec3 p = vec3(aPos) * ${(1 / POS_SCALE).toFixed(8)}, n = vec3(0.0, 1.0, 0.0);
  if (uPieces != 0) placePiece(p, n); else p += uTileOrigin;
  if (uCollapseCount > 0 && (aPacked.w & ${FACADE_FLAG.GROUND}u) != 0u) p.y += craterShift(p.xz);
  gl_Position = uLightViewProj * vec4(p, 1.0);
  // The light goes through clear glass.
  if (aPacked.x == ${MAT.GLASS}u && (aPacked.y >> 6u) == ${DRESS.DRUM}u && (aPacked.w & ${FACADE_FLAG.LANDMARK | FACADE_FLAG.NO_WINDOWS}u) == ${FACADE_FLAG.LANDMARK | FACADE_FLAG.NO_WINDOWS}u) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;

export const SHADOW_FS = `${VERSION}
precision highp float;
void main() {}
`;

// How far away the city is and nothing else, before anything of it is drawn, so
// that what stands behind something nearer costs only its corners. The second
// renderer does this with the tiles close by: a column stands in front of a
// wall, the wall in front of a court, and to say what a stone looks like is by
// far the dearest thing about it.
//
// Whatever one can see through or that may have a hole in it is left out here,
// and so is what the picture has somewhere else than it is: panes, balusters,
// the rooms of a torn house, and the floor under everything.
const LAND = FACADE_FLAG.LANDMARK | FACADE_FLAG.NO_WINDOWS;
export const EARLY_VS = `${VERSION}
precision highp float;
precision highp int;
${CAMERA_BLOCK}
layout(location = 0) in ivec3 aPos;
layout(location = 3) in uvec4 aPacked;
layout(location = 4) in uint aHeight;
uniform vec3 uTileOrigin;
${COLLAPSE}
void main() {
  vec3 p = vec3(aPos) * ${(1 / POS_SCALE).toFixed(8)} + uTileOrigin;
  if (uCollapseCount > 0 && (aPacked.w & ${FACADE_FLAG.GROUND}u) != 0u) p.y += craterShift(p.xz);
  gl_Position = uViewProj * vec4(p, 1.0);
  if (aPacked.x == ${MAT.GLASS}u || aPacked.x >= ${MAT.INSIDE}u || (aPacked.w & ${FACADE_FLAG.BASE | FACADE_FLAG.WRECK}u) != 0u
    || ((aPacked.w & ${LAND}u) == ${LAND}u && aPacked.x == ${MAT.SANDSTONE}u && (aPacked.y >> 6u) == ${DRESS.CARVED}u && aHeight > 0u)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;
