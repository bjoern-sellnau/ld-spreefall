// Grass, for the second renderer: blades of it round your feet.
//
// The city says of its ground only that this piece is a lawn. So first a map
// is drawn, straight down from above and with the ground itself: how high it
// lies here, whether grass grows on it, whether it is burnt. The blades look
// themselves up in that, and so none stands on a path, over a crater, on a
// roof or in the Spree, and all of them follow the ground wherever a blast
// has moved it.
//
// Nothing is stored for a blade. Where it stands, how long it is and which
// way it leans comes out of its number and the patch it is in, and the same
// two always say the same. The further off, the fewer there are and the
// broader, until the ground alone does.
//
// Where the idea is from is in docs/PLAN.md, phase 156.

import { VERSION, CAMERA_BLOCK, NOISE } from './common.js';
import { GBUFFER_OUT } from './gbuffer.js';
import { COLLAPSE } from './world.js';
import { LAWN_GREEN } from './green.js';
import { MAT, POS_SCALE, HEIGHT_SCALE, FACADE_FLAG } from '../shared/constants.js';

/** How large a patch is, in metres. */
export const PATCH = 2;

export const LAWN_MAP_VS = `${VERSION}
precision highp float;
precision highp int;
layout(location = 0) in ivec3 aPos;
layout(location = 3) in uvec4 aPacked;
layout(location = 4) in uint aHeight;
uniform vec3 uTileOrigin;
uniform vec4 uMapAt;      // xz of its middle, half its size, and the height it counts from
${COLLAPSE}
flat out uint vMat;
out float vHigh;
out float vBurnt;
void main() {
  vec3 p = vec3(aPos) * ${(1 / POS_SCALE).toFixed(8)} + uTileOrigin;
  vec3 n = vec3(0.0, 1.0, 0.0);
  bool ground = (aPacked.w & ${FACADE_FLAG.GROUND}u) != 0u;
  if (uCollapseCount > 0 && !((aPacked.w & ${FACADE_FLAG.RUBBLE}u) != 0u && !ground)) {
    applyCollapse(p, n, ground, float(aHeight) * ${(1 / HEIGHT_SCALE).toFixed(8)});
  }
  vMat = aPacked.x;
  vHigh = p.y - uMapAt.w;
  vBurnt = ground ? float(aPacked.z) / 255.0 : 0.0;
  // From straight above, the highest thing first.
  gl_Position = vec4((p.xz - uMapAt.xy) / uMapAt.z, clamp(-vHigh / 200.0, -1.0, 1.0), 1.0);
}
`;

export const LAWN_MAP_FS = `${VERSION}
precision highp float;
precision highp int;
flat in uint vMat;
in float vHigh;
in float vBurnt;
layout(location = 0) out vec4 outMap;   // how high, how much grass, whether it is the floor of a wood, burnt
void main() {
  bool lawn = vMat == ${MAT.GRASS}u, wood = vMat == ${MAT.WOODLAND}u;
  outMap = vec4(vHigh, lawn || wood ? 1.0 : 0.0, wood ? 1.0 : 0.0, vBurnt);
}
`;

export const BLADE_VS = `${VERSION}
precision highp float;
precision highp int;
${CAMERA_BLOCK}
${NOISE}
layout(location = 5) in vec2 iPatch;    // the corner of the patch it stands in
uniform highp sampler2D uLawn;
uniform vec4 uMapAt;      // the map: xz of its middle, half its size, the height it counts from
uniform vec4 uGrass;      // how far it reaches, blades to a patch, joints of a blade, metres to the pixel a metre away
uniform vec4 uBreeze;     // which way the wind goes, how strong

out vec3 vWorld;
out vec3 vNormal;
out float vUpIt;          // nought at the root, one at the tip
out vec2 vHead;           // where on the head of a flower, from its middle
flat out vec4 vBlade;     // numbers of its own, whether it flowers, whether it is in a wood

float keptAt(float d) { return min(1.0, pow(4.0 / max(d, 0.1), 1.3)); }

void main() {
  int joints = int(uGrass.z), per = joints * 6 - 3;
  int i = gl_VertexID / per, v = gl_VertexID % per;
  int joint = v / 6, corner = v % 6;
  // Two triangles a joint, and one for the tip.
  float side = (corner == 1 || corner == 2 || corner == 4) ? 1.0 : -1.0;
  float up = float(corner == 2 || corner == 4 || corner == 5);
  if (joint == joints - 1) { side = corner == 1 ? 1.0 : corner == 0 ? -1.0 : 0.0; up = corner == 2 ? 1.0 : 0.0; }
  float t = (float(joint) + up) / float(joints);

  vec2 seed = iPatch * 0.5 + 17.0;
  vec2 at = iPatch + hash22(vec2(float(i) * 0.731 + seed.x * 3.1, seed.y * 7.7 + float(i) * 0.137)) * ${PATCH}.0;
  vec4 own = vec4(hash22(at * 13.7 + 3.0), hash22(at * 29.3 + 11.0));

  vec4 map = textureLod(uLawn, (at - uMapAt.xy) / uMapAt.z * 0.5 + 0.5, 0.0);
  vec3 root = vec3(at.x, uMapAt.w + map.x, at.y);
  float d = distance(root, uCamPos.xyz);

  // Whether there is one at all: as many as this distance gets, none beyond
  // the end of it, none off the lawn, and few in a wood.
  float rank = (float(i) + 0.5) / uGrass.y, kept = keptAt(d);
  float grown = clamp((kept - rank) / (kept * 0.18), 0.0, 1.0) * (1.0 - smoothstep(uGrass.x * 0.72, uGrass.x, d));
  grown *= smoothstep(0.55, 0.80, map.y) * step(own.x, mix(1.0, 0.30, map.z)) * (1.0 - smoothstep(0.02, 0.22, map.w));

  // A lawn is mown, but not everywhere as short, and here and there it was let go.
  float wild = smoothstep(0.50, 0.72, vnoise(at * 0.045 + 5.0) * 0.7 + vnoise(at * 0.21) * 0.3);
  float high = mix(mix(0.055, 0.125, own.y), mix(0.14, 0.36, own.y), max(wild * 0.8, map.z * 0.55));
  // It grows in bunches, higher in the middle of them.
  float bunch = vnoise(at * 3.7);
  high *= 0.62 + 0.76 * bunch;
  high *= grown;
  // A few of them flower, in some places.
  float bloom = step(0.984, own.z) * step(0.50, vnoise(at * 0.11 + 31.0)) * (1.0 - map.z);
  // The last triangle of such a one is the head, and the others are its stem.
  bool head = bloom > 0.5 && joint == joints - 1;
  if (bloom > 0.5) t = head ? 1.0 : (float(joint) + up) / float(max(joints - 1, 1));
  high *= 1.0 + 0.30 * bloom;
  // Snow lies on it, and only what is longer than that is deep looks out.
  float deep = 0.13 * uWeather.w, out_ = clamp(1.0 - deep / max(high, 1e-3), 0.0, 1.0);
  t = mix(1.0 - out_, 1.0, t);

  // What grows in one bunch leans about the same way.
  float a = own.w * 3.4 + vnoise(at * 1.1 + 40.0) * 12.0;
  vec2 way = vec2(cos(a), sin(a));
  vec2 lean = way * (0.30 + 0.65 * own.x);
  // Gusts run over it.
  float gust = vnoise(at * 0.17 - uBreeze.xy * uCamPos.w * (0.7 + 1.8 * uBreeze.z)) + 0.4 * vnoise(at * 0.9 - uBreeze.xy * uCamPos.w * 2.6);
  lean += uBreeze.xy * gust * (0.18 + 1.25 * uBreeze.z);
  float bent = dot(lean, lean);

  // Broad side or narrow, it is at least most of a pixel wide: what would be
  // edge on turns a little.
  vec3 look = normalize(root - uCamPos.xyz);
  vec2 across = vec2(-way.y, way.x), right = normalize(vec2(-look.z, look.x) + 1e-5);
  float edge = dot(across, right);
  across = normalize(across + right * (edge < 0.0 ? -1.0 : 1.0) * (1.0 - abs(edge)) * 0.8);
  float wide = mix(0.0021, 0.0038, own.y) * (1.0 + 0.7 * wild) / pow(kept, 0.62);
  wide = max(wide, uGrass.w * d * 0.40);
  float taper = joint == joints - 1 && up > 0.5 ? 0.0 : 1.0 - t * t * 0.55;
  if (bloom > 0.5) taper = 0.55;

  vec3 p = root + vec3(lean.x, 0.0, lean.y) * high * t * t;
  p.y += high * (t - 0.32 * min(bent, 1.2) * t * t) - deep;
  p.xz += across * side * wide * taper;
  vWorld = p;
  vUpIt = t;
  // It is lit mostly as the lawn it stands in.
  vec3 along = normalize(vec3(lean.x * 2.0 * t, 1.0, lean.y * 2.0 * t));
  vec3 n = cross(vec3(across.x, 0.0, across.y), along);
  if (dot(n, look) > 0.0) n = -n;
  vNormal = normalize(n * 0.55 + vec3(0.0, 0.85, 0.0) + vec3(across.x, 0.0, across.y) * side * 0.25);
  vBlade = vec4(own.y, own.z, bloom, map.z);
  vHead = vec2(9.0);
  if (head) {
    // One triangle round a circle: the rest of it is cut away.
    vHead = corner == 0 ? vec2(-1.7321, -1.0) : corner == 1 ? vec2(1.7321, -1.0) : vec2(0.0, 2.0);
    vec3 up_ = normalize(vec3(lean.x * 0.7 - look.x * 0.35, 1.0, lean.y * 0.7 - look.z * 0.35));
    vec3 e1 = normalize(cross(up_, vec3(way.y, 0.0, way.x))), e2 = cross(up_, e1);
    p = root + vec3(lean.x * high, high * (1.0 - 0.32 * min(bent, 1.2)) - deep, lean.y * high);
    p += (e1 * vHead.x + e2 * vHead.y) * max(mix(0.010, 0.015, own.y), uGrass.w * d * 0.55);
    vWorld = p;
    vNormal = up_;
  }
  gl_Position = high * out_ > 0.004 ? uViewProj * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}
`;

export const BLADE_FS = `${VERSION}
precision highp float;
precision highp int;
${CAMERA_BLOCK}
${NOISE}
${LAWN_GREEN}
in vec3 vWorld;
in vec3 vNormal;
in float vUpIt;
in vec2 vHead;
flat in vec4 vBlade;
${GBUFFER_OUT}
void main() {
  vec3 c = lawnGreen(vWorld.xz) * (0.80 + 0.45 * vBlade.x);
  c = mix(c, c * 0.72, vBlade.w);
  // Some have dried, and all of them are paler at the tip than where the
  // others keep the light off.
  c = mix(c, vec3(0.150, 0.128, 0.052), step(0.90, vBlade.y) * 0.55);
  c *= mix(0.22, 1.22, vUpIt);
  float rough = 0.62;
  if (vHead.x < 8.0) {
    // A daisy, or a dandelion.
    float r = length(vHead), petal = 0.5 + 0.5 * cos(atan(vHead.y, vHead.x) * 15.0);
    bool daisy = vBlade.x > 0.38;
    if (r > (daisy ? 0.84 + 0.16 * petal : 0.92)) discard;
    c = !daisy ? vec3(0.62, 0.40, 0.015) * (0.55 + 0.45 * r) : r < 0.34 ? vec3(0.58, 0.36, 0.02) : vec3(0.62, 0.62, 0.58) * (0.72 + 0.28 * petal);
    rough = 0.8;
  }
  c = mix(c, vec3(0.80, 0.82, 0.86), uWeather.w * 0.35);
  if (uWeather.y > 0.0) { c *= 1.0 - 0.22 * uWeather.y; rough = mix(rough, 0.42, uWeather.y); }
  writeSurface(c, mix(0.30, 1.0, vUpIt), normalize(vNormal), rough, 2.0, vec3(0.0));
}
`;
