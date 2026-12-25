import { VERSION, CAMERA_BLOCK, NOISE, FOG, SHADOW, LAMPS } from './common.js';
import { GBUFFER_OUT } from './gbuffer.js';
import { MAT, POS_SCALE, UV_SCALE, HEIGHT_SCALE, FACADE_FLAG } from '../shared/constants.js';
import { SURFACE_LAYER as SL, SURFACE_SCALE as SS } from '../engine/surfaces.js';
import { ROOMS } from './rooms.js';
import { LAWN_GREEN } from './green.js';

// What a blast does to the shape of the city, shared by the colour pass and
// the shadow pass so a flattened building does not go on casting a standing
// shadow.
//
// A site is a circle on the ground with a progress from zero to one. Inside
// it, anything that is not ground is pulled down towards the ground and
// pushed outward, which is a building folding in on itself; the ground itself
// is pulled into a bowl, which is a crater. The profile is deliberately
// simple and is mirrored exactly in src/game/demolition.js, because the
// collision has to agree with what you can see: if the two drift, you fall
// through a street that looks solid or walk on air over a crater.
export const MAX_COLLAPSE = 16;

export const COLLAPSE = `
uniform vec4 uCollapse[${16}];      // xyz centre at ground level, w collapse radius
uniform vec4 uCollapseInfo[${16}];  // x level, y crater depth, z crater radius, w heap (negative: crater only)
uniform int uCollapseCount;
uniform vec4 uShield;    // xy the middle of the memorial's force field, z its radius, w 1 while open
// The sites the memorial has been put back from since they opened, a bit
// each: under an open field they are left out.
uniform int uSpared;

// How far the fall runs ahead of itself at the middle of a site. A whole
// district does not come down in one piece: the centre goes first and the
// edge follows a beat later.
const float COLLAPSE_WAVE = 0.7;
// The furthest a falling vertex is thrown sideways, in metres of fall. See
// SCATTER_FALL in src/game/bake.js, which this has to match.
const float SCATTER_FALL = 10.0;
// The ejecta ring around a crater, as a share of its depth, and how far out
// it reaches as a multiple of its radius.
const float CRATER_RIM = 0.18;
const float CRATER_RIM_OUT = 1.75;

// A cheap deterministic value in 0..1 from a position, so two vertices in the
// same place agree and a wall does not tear as it comes down.
float collapseHash(vec3 p) {
  return fract(sin(dot(floor(p * 2.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
}

// Which four metre column of a frontage a point stands in, as a number from
// nought to one. Whole numbers on purpose, small enough to be exact in a
// float, so the JavaScript in src/game/bake.js gets the same answer.
float columnHash(vec2 xz) {
  vec2 c = floor(xz / 4.0);
  return fract(mod(c.x * 73.0 + c.y * 151.0, 257.0) * 0.618034 + 0.1);
}

// Whether a column comes down or stays up, as a sharp step with a ragged edge.
// It was the distance from the middle of the site, smoothly, and a frontage
// cut back by a smooth share of its height became a ramp: the roof slid down
// into a slope, the windows smeared along it, and a block of flats looked
// like a tent. A building does not fail by degrees across its width. A
// column of it goes or it does not.
float columnShare(float bite, float h) {
  return smoothstep(0.3, 0.55, bite * (0.6 + 0.8 * h));
}

// How far into a site a point is: one at the middle, zero at the rim.
float collapseBite(vec3 p, vec4 site) {
  float d = length(p.xz - site.xz);
  return 1.0 - smoothstep(site.w * 0.30, site.w, d);
}

// The level this particular point has reached. The middle of a site is ahead
// of the edge, so a big collapse rolls outward instead of dropping flat.
float collapseLocal(float level, float bite) {
  return clamp(level * (1.0 + COLLAPSE_WAVE) - COLLAPSE_WAVE * (1.0 - bite), 0.0, 1.0) * bite;
}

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
 * Moves one vertex. Returns how far gone it is, 0 to 1, which the colour pass
 * uses to turn a facade into rubble. A vertex below the line the building has
 * been cut back to does not move and does not get marked, so a block that has
 * lost its top two storeys is still a block for the two below them.
 *
 * @param height the building's own height, from the vertex attribute
 */
float applyCollapse(inout vec3 p, inout vec3 n, bool isGround, float height) {
  float worst = 0.0;
  // Under the force field nothing moves while it holds, whatever went off
  // outside it. Open, with you inside, only what has happened since.
  bool inField = uShield.z > 0.0 && length(p.xz - uShield.xy) < uShield.z;
  if (inField && uShield.w < 0.5) return 0.0;
  // Every site is read from where the vertex was built, and a wall takes the
  // one site that brings it furthest down rather than every site in turn.
  // Taking them in turn moved each corner from where the last site had left
  // it: a dozen shells into one frontage threw its top a few metres a shell
  // and left its foot where it was, and the frontage came down as spikes
  // twenty metres long. A column falls once.
  vec3 p0 = p;
  vec2 cell = (floor(p0.xz / 4.0) + 0.5) * 4.0;
  vec3 move = vec3(0.0);
  float most = 0.0;
  for (int i = 0; i < ${16}; i++) {
    if (i >= uCollapseCount) break;
    if (inField && ((uSpared >> i) & 1) != 0) continue;
    vec4 site = uCollapse[i];
    if (site.w <= 0.0) continue;
    if (uCollapseInfo[i].x <= 0.0) continue;

    if (isGround) {
      if (collapseBite(p0, site) <= 0.0) continue;
      p.y += craterAt(p0.xz, site, uCollapseInfo[i].y, uCollapseInfo[i].z,
                      min(1.0, uCollapseInfo[i].x));
      continue;
    }
    // A wall is read by the four metre column it stands in, not corner by
    // corner. Every corner of a piece used to take its own bite, its own
    // heap and its own throw, and the corners of one piece landed metres
    // apart. The pieces are cut on these lines (src/game/remesh.js), so
    // every corner of one now moves with the rest of it.
    float bite = collapseBite(vec3(cell.x, p0.y, cell.y), site);
    if (bite <= 0.0) continue;
    // A column that goes comes all the way down; one that stays loses its
    // broken top, more of it near the middle.
    float colH = columnHash(cell);
    float share = columnShare(bite, colH);
    float level = collapseLocal(uCollapseInfo[i].x, max(share, bite * 0.45 * (0.6 + 0.8 * colH)));
    if (level <= 0.0) continue;

    // A negative heap means this site digs its crater and leaves every wall
    // in it standing: the buildings switch in the cheat menu was off when it
    // opened. The sign carries it because both uniform vectors are full and
    // a heap of rubble is never less than nothing.
    if (uCollapseInfo[i].w < 0.0) continue;

    // Where this building has been cut back to. At a quarter gone it is the
    // top quarter that is missing; at one it is the whole thing.
    float above = p0.y - site.y;
    if (above <= 0.001) continue;
    float full = max(height, above);
    float cut = full * (1.0 - level);
    // A roof has no wall under it but at the edge: inside, the column it
    // stands in is air from the roof to the street. A column that has
    // started to go takes its roof all the way down to the heap, or the
    // inside of a ruin is a stack of roofs hanging at each column's height.
    if (n.y > 0.5 && above > full * 0.75) cut = 0.0;
    if (above <= cut) continue;

    float jitter = collapseHash(vec3(cell.x, 0.0, cell.y));
    float heap = uCollapseInfo[i].w * (0.3 + jitter * 0.8) * bite;
    // Each storey lands on the one under it as a thin slab, so what came
    // down is a stack of floors and not one long sheet. Up to a metre of
    // stack: past that a tower is rubble like anything else, and a heap you
    // cannot climb over is a wall.
    float landed = min(above, cut + heap + min((above - cut) * 0.08, 1.0));
    float fell = above - landed;
    worst = max(worst, clamp(fell / max(1.0, above), 0.0, 1.0));
    if (fell <= most) continue;
    most = fell;
    // What fell spreads out as it lands, by how far it fell rather than by
    // how tall the building was, so a top storey coming off scatters and a
    // whole block folding in piles up. Up to a point: past SCATTER_FALL it
    // is rubble, and a landmark forty metres up is not thrown four times as
    // far as a house, it is pulled apart into sheets.
    float spread = min(fell, SCATTER_FALL);
    vec2 away = cell - site.xz;
    float l = max(0.001, length(away));
    vec2 throwXZ = (away / l) * spread * (0.09 + jitter * 0.13);
    throwXZ.x += (jitter - 0.5) * spread * 0.30;
    throwXZ.y += (collapseHash(vec3(cell.y, 1.0, cell.x)) - 0.5) * spread * 0.30;
    move = vec3(throwXZ.x, -fell, throwXZ.y);
  }
  p += move;
  // Rubble has no walls left in it: the normals go flat as the fall completes,
  // or a collapsed facade lights like a facade lying down.
  // An underside turned towards up passes through nothing on the way, and
  // normalising nothing is not a number: that drew the crumpled top of a
  // building caving in as a black seam down its corner.
  if (worst > 0.0 && !isGround) {
    vec3 m = mix(n, vec3(0.0, 1.0, 0.0), worst * 0.8);
    n = dot(m, m) > 1e-6 ? normalize(m) : vec3(0.0, 1.0, 0.0);
  }
  return worst;
}
`;

export const WORLD_VS = `${VERSION}
precision highp float;
precision highp int;
${CAMERA_BLOCK}
layout(location = 0) in ivec3 aPos;
layout(location = 1) in vec4 aNormal;
layout(location = 2) in uvec2 aUv;
layout(location = 3) in uvec4 aPacked;
layout(location = 4) in uint aHeight;

uniform vec3 uTileOrigin;
${COLLAPSE}

out vec3 vWorld;
out vec3 vNormal;
out vec2 vUv;
flat out uint vMat;
flat out uint vSeed;
flat out uint vLevels;
flat out uint vFlags;
flat out float vHeight;
out float vAo;
out float vFall;
// How burnt the ground is here, kept in the storeys byte of a ground vertex,
// which a street has no use for. Written once by the bake when a crater has
// finished, so the mark stays after the ring of sixteen blast marks has
// moved on. Interpolated, so the edge of the burn is soft across the fine
// pieces a crater is cut into.
out float vBurnt;

void main() {
  vec3 p = vec3(aPos) * ${(1 / POS_SCALE).toFixed(8)} + uTileOrigin;
  vec3 nrm = normalize(aNormal.xyz);
  float bHeight = float(aHeight) * ${(1 / HEIGHT_SCALE).toFixed(8)};
  // Bit 16 is FACADE_FLAG.GROUND. It used to read bit 1, which is the shop
  // window band at the bottom of a wall, so streets were treated as walls and
  // never moved: the collision had a crater in it and the picture did not.
  // A wall that a finished site already put on the ground stays where it
  // was put: the sites still open read it from where it lies, which is not
  // the column it was cut in, and threw its corners apart a second time.
  bool baked = (aPacked.w & ${FACADE_FLAG.RUBBLE}u) != 0u
    && (aPacked.w & ${FACADE_FLAG.GROUND}u) == 0u;
  vFall = uCollapseCount > 0 && !baked
    ? applyCollapse(p, nrm, (aPacked.w & ${FACADE_FLAG.GROUND}u) != 0u, bHeight)
    : 0.0;
  // A ruin that was baked into the buffers is rubble for good, whether or not
  // the site that made it still has a slot.
  if ((aPacked.w & ${FACADE_FLAG.RUBBLE}u) != 0u) vFall = max(vFall, 1.0);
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
  vBurnt = (aPacked.w & ${FACADE_FLAG.GROUND}u) != 0u ? float(aPacked.z) / 255.0 : 0.0;
  vHeight = bHeight;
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
in float vFall;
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
  float across = vUv.x;
  float along = vUv.y;
  float halfW = max(vHeight * 0.5, 2.0);

  // Markings are widened to the pixel footprint across the road, and the dashes
  // dissolve into a continuous line once a pixel is longer than a gap. Drawn
  // any other way, a road seen almost edge on turns into an interference
  // pattern rather than a road.
  float wAcross = max(fwidth(across), 0.0005);
  float wAlong = max(fwidth(along), 0.0005);
  float centre = 1.0 - smoothstep(0.06, 0.13 + wAcross * 1.5, abs(across));
  float dashSoft = smoothstep(2.2, 4.5, wAlong);
  float dash = mix(step(0.42, fract(along / 9.0)), 0.58, dashSoft);
  float edge = 1.0 - smoothstep(0.09, 0.17 + wAcross * 1.5, abs(abs(across) - (halfW - 0.42)));
  float lanes = 0.0;
  if (halfW > 5.0) {
    float lanePitch = halfW / floor(halfW / 3.1);
    float d = abs(fract(across / lanePitch + 0.5) - 0.5) * lanePitch;
    lanes = (1.0 - smoothstep(0.06, 0.12 + wAcross * 1.5, d))
          * mix(step(0.5, fract(along / 7.0)), 0.5, dashSoft)
          * step(1.2, abs(across));
  }
  float paint = clamp(max(centre * dash, max(edge, lanes)), 0.0, 1.0);
  // Once the marking itself is thinner than a pixel there is nothing to draw.
  paint *= 1.0 - smoothstep(0.16, 0.55, wAcross);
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

Surface pavement() {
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

Surface copper() {
  Surface s;
  float n = fbm(vUv * 0.9);
  vec3 patina = mix(vec3(0.145, 0.330, 0.276), vec3(0.205, 0.400, 0.330), n);
  s.albedo = patina * (0.86 + 0.2 * fbm(vUv * 6.0));
  s.roughness = 0.55;
  s.metallic = 0.15;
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
  s.emissive = s.albedo * 0.05;
  s.normal = vNormal;
  return s;
}

#ifndef GBUFFER
Surface glassPanel() {
  Surface s;
  vec2 p = vec2(vUv.x / 1.5, vUv.y / 3.4);
  vec2 f = fract(p);
  float mull = smoothstep(0.0, 0.055, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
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
  return s;
}

// ---------------------------------------------------------------------------

void main() {
  vViewDist = length(vWorld - uCamPos.xyz);
  uint m = vMat;
  Surface s;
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
  else if (m == ${MAT.SANDSTONE}u) s = stone(vec3(0.560, 0.500, 0.386), 0.84, 1.35,
    ${SL.stone}, ${SS.stone.toFixed(2)});
  else if (m == ${MAT.COPPER}u) s = copper();
  else if (m == ${MAT.GOLD}u) s = gilt();
  else if (m == ${MAT.GLASS}u) s = glassPanel();
  else if (m == ${MAT.BRICK}u) s = brick();
  else if (m == ${MAT.GRAVEL}u) s = gravel();
  else if (m == ${MAT.METAL}u) s = metalPanel();
  else s = pavement();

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
  float inside = (gl_FrontFacing && uInside < 0.5) ? 1.0 : 0.0;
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
#endif

  // --- what came down ------------------------------------------------------
  // A fragment that has been moved by a collapse is no longer a facade. The
  // render goes to broken concrete and brick dust, the windows go with it, and
  // the whole thing roughens. This is the colour half of what the vertex
  // shader did to the shape.
  if (vFall > 0.001) {
    float grit = vnoise(vWorld.xz * 2.6 + vWorld.y * 1.4) * 0.5
               + vnoise(vWorld.xz * 11.0) * 0.25;
    // Dust grey: what comes down is coated in the powder of itself, which
    // is paler than the wall it was, not darker.
    vec3 rubble = vec3(0.235, 0.222, 0.204) * (0.6 + grit * 0.8);
    // Only what has properly come down. The share is interpolated across a
    // piece of wall, so a piece with one corner fallen and three standing
    // turned grey all over, and a frontage standing with its windows in it
    // read as a sheet of rubble standing on end.
    float down = smoothstep(0.2, 0.55, vFall);
    s.albedo = mix(s.albedo, rubble, down);
    s.roughness = mix(s.roughness, 0.97, vFall);
    s.metallic = mix(s.metallic, 0.0, vFall);
    s.emissive *= 1.0 - down;
  }

  // --- what the explosions did ---------------------------------------------
  // Scorching, cracked render and blown out windows around each blast, falling
  // off with distance from it. What moves is handled above; this is the mark
  // left on everything that is still standing.
  float scorch = 0.0;
  float shatter = 0.0;
  // A wall with a hole blown in it, which is the same loop. What stops a
  // shell is a frontage, so this is for frontages: not the ground, which
  // craters instead, and not a roof, because the inside of a building is
  // only drawn where a blast has already marked the tile and a hole in a
  // roof you can see down through from the air is a different piece of work.
  //
  // The inside out pass punches too, and it has to. It draws the same tile a
  // second time with the faces reversed, so without this the back of the very
  // wall you just blew open is drawn across the hole and the hole looks like
  // nothing happened. What you see through it is whatever is behind: the
  // inside of the far wall, or the floor of the building.
  bool punchable = (vFlags & FLAG_IS_GROUND) == 0u && abs(vNormal.y) < 0.55;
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
    // And the hole itself. The ragged edge is the same noise, so the rim of
    // the hole and the soot around it are the same shape, which is what makes
    // it read as torn rather than as a circle cut with a compass.
    float hole = uScarInfo[i].z;
    if (punchable && hole > 0.0 && dist < hole * (1.0 + edge * 0.9)) discard;
  }
  // And the ground a crater was dug in, burnt for good. A ragged edge out of
  // the same noise as the blast marks, so the soot reads as thrown rather
  // than painted on with a compass.
  if (vBurnt > 0.002) {
    float rag = vnoise(vWorld.xz * 0.9) * 0.45 + vnoise(vWorld.xz * 3.1) * 0.2;
    scorch = max(scorch, smoothstep(0.05, 0.7, vBurnt + rag - 0.3) * 0.85);
  }
  // What has come all the way down is under its own dust, which covers the
  // soot: a heap of rubble is pale, whatever the wall it was had on it.
  scorch *= 1.0 - smoothstep(0.45, 0.9, vFall) * 0.75;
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
      if ((vFlags & FLAG_IS_GROUND) != 0u && !soft && faceUp > 0.8) {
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
  // The back of the world is as good as black here too, except in a heap.
  float seen = max(inside, smoothstep(0.3, 0.8, vFall));
  s.albedo *= mix(0.09, 1.0, seen);
  s.emissive *= mix(0.09, 1.0, seen);
  writeSurface(s.albedo, m == ${MAT.WATER}u ? 1.0 : mix(0.55, 1.0, vAo), n, s.roughness,
    s.metallic > 0.5 ? 1.0 : s.metallic < -0.5 ? 2.0 : 0.0, s.emissive);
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
  // Except in a heap of rubble, where the pieces lie every way up and the
  // back of one is as much in the light as the front of the next.
  colour = mix(colour * 0.09, colour, max(inside, smoothstep(0.3, 0.8, vFall)));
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
layout(location = 4) in uint aHeight;
uniform mat4 uLightViewProj;
uniform vec3 uTileOrigin;
${COLLAPSE}
void main() {
  vec3 p = vec3(aPos) * ${(1 / POS_SCALE).toFixed(8)} + uTileOrigin;
  vec3 nrm = vec3(0.0, 1.0, 0.0);
  bool baked = (aPacked.w & ${FACADE_FLAG.RUBBLE}u) != 0u
    && (aPacked.w & ${FACADE_FLAG.GROUND}u) == 0u;
  if (uCollapseCount > 0 && !baked) {
    applyCollapse(p, nrm, (aPacked.w & ${FACADE_FLAG.GROUND}u) != 0u,
      float(aHeight) * ${(1 / HEIGHT_SCALE).toFixed(8)});
  }
  gl_Position = uLightViewProj * vec4(p, 1.0);
}
`;

export const SHADOW_FS = `${VERSION}
precision highp float;
void main() {}
`;
