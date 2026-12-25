// Everybody you meet: a skin of corners on bones that move, and what it is
// made of.
//
// The corners come out of src/render/bodies.js with a number for the stuff
// they are of and the light that gets to them. The bones come every frame from
// src/render/motion.js and lie in a texture, a row to a figure, so that forty
// people in the same coat are one draw call. A pattern is worked out where the
// corner was when it was made and not where it has got to, or the weave would
// crawl over the cloth as somebody walks.
//
// Built twice like everything else, once to be lit here and once to write its
// surface down for the second renderer.

import { VERSION, CAMERA_BLOCK, NOISE, SHADOW, FOG, LAMPS } from './common.js';
import { GBUFFER_OUT } from './gbuffer.js';
import { RELIEF } from './relief.js';
import { BONES, BODY_REACH, EYES } from '../render/rigs.js';

/** How wide a figure's row is: three texels a bone, and three for how he is. */
export const ROW = BONES.length * 3 + 3;
/** The numbers the kinds of people go by here. */
export const KIND = { soldier: 0, machine: 1, ghoul: 2, brute: 3, tyrant: 4, grunt: 5, stalker: 6, passer: 7, bones: 8, elder: 9, woman: 10 };

const SKIN = `
layout(location = 0) in vec3 aPos;      // of ${BODY_REACH} metres
layout(location = 1) in vec2 aWhat;     // what it is made of, and how much light gets there
layout(location = 2) in vec4 aNormal;
layout(location = 3) in uvec4 aBones;
layout(location = 4) in vec4 aHold;     // how much each of them holds it

uniform highp sampler2D uBones;
uniform int uFirst;                     // whose row is the first of this draw

vec4 row0, row1, row2;
/** What his bones do to this corner, all four of them together. */
void bend(highp sampler2D bones, int who) {
  row0 = row1 = row2 = vec4(0.0);
  for (int i = 0; i < 4; i++) {
    float w = aHold[i];
    if (w <= 0.0) continue;
    int b = int(aBones[i]) * 3;
    row0 += w * texelFetch(bones, ivec2(b, who), 0);
    row1 += w * texelFetch(bones, ivec2(b + 1, who), 0);
    row2 += w * texelFetch(bones, ivec2(b + 2, who), 0);
  }
}
vec4 about(int who, int k) { return texelFetch(uBones, ivec2(${BONES.length * 3} + k, who), 0); }
`;

export const PEOPLE_VS = `${VERSION}
precision highp float;
precision highp int;
${CAMERA_BLOCK}
${SKIN}
out vec3 vWorld;
out vec3 vNormal;
out vec3 vBind;
out float vShade;
out float vViewDist;
flat out float vStuff;
flat out vec4 vHow;     // the flash of a hit, how burnt, what kind, how stunned
flat out vec4 vWho;     // which of many he is, a number of his own, whether he looks at his phone
#ifdef GBUFFER
// Where this corner was on the screen a frame ago: the looking back asks.
uniform highp sampler2D uBonesPast;
uniform mat4 uRelNow;      // metres from the eye to the screen, unshaken
uniform mat4 uRelPast;     // the same, a frame ago
uniform vec3 uEyePast;     // and where the eye was
out vec3 vHere;
out vec3 vWas;
#endif

void main() {
  int who = uFirst + gl_InstanceID;
  vec4 at = about(who, 0);              // where he stands, and which row he had the last time
  vHow = about(who, 1);
  vWho = about(who, 2);
  vStuff = aWhat.x;
  vShade = aWhat.y / 255.0;
  vBind = aPos * ${BODY_REACH.toFixed(1)};
  // Nobody has his phone out unless he is looking at it.
  if (aWhat.x > 23.5 && aWhat.x < 24.5 && vWho.z < 0.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  bend(uBones, who);
  vec4 p = vec4(vBind, 1.0);
  vec3 world = vec3(dot(row0, p), dot(row1, p), dot(row2, p)) + at.xyz;
  vWorld = world;
  vNormal = vec3(dot(row0.xyz, aNormal.xyz), dot(row1.xyz, aNormal.xyz), dot(row2.xyz, aNormal.xyz));
  vViewDist = length(world - uCamPos.xyz);
  gl_Position = uViewProj * vec4(world, 1.0);
#ifdef GBUFFER
  vec3 was = world;
  int row = int(at.w);
  if (row >= 0) {
    bend(uBonesPast, row);
    was = vec3(dot(row0, p), dot(row1, p), dot(row2, p)) + texelFetch(uBonesPast, ivec2(${BONES.length * 3}, row), 0).xyz;
  }
  vHere = (uRelNow * vec4(world - uCamPos.xyz, 1.0)).xyw;
  vWas = (uRelPast * vec4(was - uEyePast, 1.0)).xyw;
#endif
}
`;

export const PEOPLE_SHADOW_VS = `${VERSION}
precision highp float;
precision highp int;
${SKIN}
uniform mat4 uLightViewProj;
void main() {
  int who = uFirst + gl_InstanceID;
  if (aWhat.x > 23.5 && aWhat.x < 24.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  bend(uBones, who);
  vec4 p = vec4(aPos * ${BODY_REACH.toFixed(1)}, 1.0);
  gl_Position = uLightViewProj * vec4(vec3(dot(row0, p), dot(row1, p), dot(row2, p)) + about(who, 0).xyz, 1.0);
}
`;

export const PEOPLE_FS = `${VERSION}
precision highp float;
precision highp int;
${CAMERA_BLOCK}
${NOISE}
${SHADOW}
${FOG}
${LAMPS}
in vec3 vWorld;
in vec3 vNormal;
in vec3 vBind;
in float vShade;
in float vViewDist;
flat in float vStuff;
flat in vec4 vHow;
flat in vec4 vWho;
uniform vec4 uHead;     // the middle of his head as he was made, and how large it is
${GBUFFER_OUT}
#ifdef GBUFFER
in vec3 vHere;
in vec3 vWas;
layout(location = 3) out vec2 gMotion;
#endif
${RELIEF}

vec3 coat(float t) {
  // What one wears in Berlin, and what the game has had on them before.
  if (t < 0.12) return vec3(0.026, 0.028, 0.033);
  if (t < 0.24) return vec3(0.036, 0.052, 0.105);
  if (t < 0.36) return vec3(0.105, 0.102, 0.052);
  if (t < 0.46) return vec3(0.215, 0.050, 0.042);
  if (t < 0.58) return vec3(0.165, 0.170, 0.178);
  if (t < 0.68) return vec3(0.350, 0.200, 0.045);
  if (t < 0.80) return vec3(0.330, 0.255, 0.165);
  if (t < 0.90) return vec3(0.030, 0.120, 0.130);
  return vec3(0.090, 0.140, 0.240);
}
vec3 skinOf(float t) {
  if (t < 0.40) return vec3(0.560, 0.345, 0.250);
  if (t < 0.62) return vec3(0.500, 0.290, 0.195);
  if (t < 0.78) return vec3(0.370, 0.195, 0.115);
  if (t < 0.90) return vec3(0.215, 0.105, 0.060);
  return vec3(0.105, 0.050, 0.030);
}
vec3 hairOf(float t, int kind) {
  // The years have been at it.
  if (kind == 9) return mix(vec3(0.140, 0.135, 0.130), vec3(0.420, 0.410, 0.395), t);
  if (t < 0.26) return vec3(0.013, 0.010, 0.009);
  if (t < 0.52) return vec3(0.036, 0.019, 0.011);
  if (t < 0.70) return vec3(0.085, 0.046, 0.023);
  if (t < 0.84) return vec3(0.290, 0.185, 0.085);
  if (t < 0.95) return vec3(0.150, 0.048, 0.018);
  return vec3(0.300, 0.290, 0.280);
}

void main() {
  int stuff = int(vStuff + 0.5), kind = int(vHow.z + 0.5);
  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) n = -n;
  vec3 p = vBind;
  vec3 px = dFdx(vWorld), py = dFdy(vWorld);
  float fine = sqrt(max(dot(px, px), dot(py, py)));       // metres to a pixel
  float shade = clamp(vShade, 0.0, 1.0);
  float big = lumps(p * 21.0 + vWho.y * 7.0), small = lumps(p * 95.0);
  // Whether a millimetre can be seen, and whether a centimetre can.
  float close = smoothstep(0.0012, 0.0004, fine), near = smoothstep(0.0080, 0.0025, fine);
  float who = vWho.x, own = vWho.y;

  // Burnt away, from wherever it caught, and glowing at the edge of that.
  float burnt = kind == 1 ? 0.0 : clamp(vHow.y, 0.0, 1.0), rim = 0.0;
  if (burnt > 0.0 && kind != 8) {
    float left = lumps(p * 9.0 + own * 31.0) * 0.55 + lumps(p * 31.0) * 0.30 + small * 0.15 - (burnt * 1.16 - 0.14);
    if (left < 0.0) discard;
    rim = smoothstep(0.075, 0.0, left);
  }

  vec3 albedo = vec3(0.1), emissive = vec3(0.0);
  float rough = 0.8, metal = 0.0, h = 0.0;
  float dirt = 0.0;                  // how much of the street is on it
  bool people = kind == 0 || kind == 7 || kind > 8;

  if (stuff == 1 || stuff == 2 || stuff == 22) {
    // Cloth. Somebody's field dress of no colour in particular, or whatever
    // he put on this morning.
    float thread = lumps(p * 1050.0), rub = lumps(p * 6.0 + own * 11.0);
    float wrinkle = pow(crease(p * vec3(19.0, 27.0, 19.0) + own * 5.0), 5.0);
    if (kind == 0) {
      albedo = mix(vec3(0.092, 0.099, 0.074), vec3(0.128, 0.118, 0.086), smoothstep(0.42, 0.62, lumps(p * 13.0 + own * 3.0)));
      albedo = mix(albedo, vec3(0.050, 0.056, 0.042), smoothstep(0.56, 0.64, lumps(p * 17.0 + 9.0 + own * 3.0)) * 0.75);
      if (stuff == 2) albedo *= vec3(0.92, 0.90, 0.90);
      rough = 0.93;
    } else if (stuff == 22) {
      // Jeans: a blue that is gone where he sits and kneels, and twill.
      float pick = fract(own * 5.3);
      vec3 dye = pick < 0.50 ? vec3(0.040, 0.066, 0.130) : pick < 0.72 ? vec3(0.020, 0.021, 0.025) : pick < 0.86 ? vec3(0.250, 0.195, 0.130) : vec3(0.070, 0.076, 0.084);
      float worn = smoothstep(0.14, 0.02, abs(p.y - 0.58)) * 0.6 + smoothstep(0.16, 0.02, abs(p.y - 0.80)) * 0.5;
      albedo = mix(dye, dye * 1.7 + 0.030, worn * smoothstep(0.35, 0.75, rub) * (pick < 0.5 ? 1.0 : 0.4));
      albedo *= 0.88 + 0.24 * step(0.5, fract((p.x + p.y + p.z) * 420.0)) * close;
      rough = 0.90;
    } else {
      float t = fract(who * 4.0);
      albedo = stuff == 1 ? coat(t) : coat(fract(own * 3.1)) * 0.55;
      albedo *= 0.94 + 0.12 * rub;
      rough = 0.88;
      if (stuff == 1 && p.z < -0.05) {
        if (kind == 7 && uHead.w > 0.99) {
          // The zip down the front of it.
          float line = abs(p.x);
          float zip = smoothstep(0.0055, 0.0040, line) * near;
          albedo = mix(albedo, vec3(0.23, 0.23, 0.24) * (0.55 + 0.45 * step(0.5, fract(p.y * 330.0))), zip);
          rough = mix(rough, 0.40, zip);
          h -= 0.0016 * smoothstep(0.016, 0.006, line) * smoothstep(0.004, 0.006, line);
        } else if (kind > 8 && p.y < 1.27 && p.y > 0.66) {
          // Or the buttons of a coat.
          float off = length(vec2(p.x - 0.030, (fract(p.y * 8.6) - 0.5) / 8.6));
          float button = smoothstep(0.0112, 0.0100, off) * near;
          albedo = mix(albedo, vec3(0.022, 0.018, 0.015), button);
          rough = mix(rough, 0.28, button);
          h += 0.0012 * smoothstep(0.0116, 0.0092, off) - 0.0010 * smoothstep(0.0040, 0.0025, off);
        }
      }
    }
    albedo *= (0.86 + 0.20 * big + 0.10 * thread * close) * (1.0 - 0.10 * wrinkle);
    h += 0.0017 * wrinkle + 0.00009 * thread * close;
    // The seams down the outside of a leg and an arm are where it is folded.
    dirt = smoothstep(0.62, 0.10, p.y) * smoothstep(0.30, 0.75, lumps(p * 15.0)) * 0.55;
  } else if (stuff == 3) {
    // Webbing: rows of it sewn on, a finger apart, every row tacked down again
    // and again.
    float row = fract(p.y * 38.0), tack = fract(p.x * 26.3 + 0.5);
    float strap = smoothstep(0.02, 0.10, row) * smoothstep(0.62, 0.54, row);
    float sewn = smoothstep(0.07, 0.03, abs(tack - 0.5));
    float front = smoothstep(0.35, 0.7, abs(vNormal.z) + abs(vNormal.x)) * near * smoothstep(1.06, 1.10, p.y);
    albedo = vec3(0.080, 0.076, 0.054) * (0.82 + 0.30 * big) * (1.0 - 0.22 * strap * front);
    h = 0.0016 * strap * (1.0 - 0.7 * sewn) * front + 0.00012 * lumps(p * 900.0) * close + 0.0006 * pow(crease(p * 30.0), 6.0);
    rough = 0.90;
    dirt = 0.16 * big;
  } else if (stuff == 4) {
    // Painted shell: a helmet, a pad for the knee.
    float scratch = smoothstep(0.90, 0.98, crease(p * vec3(34.0, 12.0, 34.0) + 4.0)) * smoothstep(0.5, 0.8, small) * near;
    albedo = kind == 0 ? vec3(0.074, 0.080, 0.060) : vec3(0.070, 0.072, 0.076);
    albedo = mix(albedo * (0.88 + 0.22 * big), vec3(0.19, 0.18, 0.15), scratch * 0.7);
    rough = 0.62 + 0.12 * small;
    h = 0.00007 * lumps(p * 700.0) * close;
    dirt = 0.10 * big + smoothstep(0.7, 0.3, p.y) * 0.35 * small;
  } else if (stuff == 5) {
    // Skin, and what a face has on it.
    vec3 f = (p - uHead.xyz) / max(abs(uHead.w), 0.01);
    float t = fract(who * 11.3 + own * 0.9);
    albedo = skinOf(t);
    float pale = step(t, 0.62), blood = 0.0;
    bool face = f.y > -0.13 && f.y < 0.13 && f.z < 0.0;
    if (face) {
      // Redder over the cheeks, the nose and the ears.
      blood = smoothstep(0.045, 0.012, length(vec2(abs(f.x) - 0.043, f.y + 0.024))) * 0.55
        + smoothstep(0.022, 0.006, length(vec2(f.x, f.y + 0.030))) * 0.45;
      // The brows, the lips and what has grown since this morning.
      float arch = f.y - 0.0270 + 0.0045 * abs(abs(f.x) - 0.034) / 0.014;
      float brow = smoothstep(0.0048, 0.0022, abs(arch)) * smoothstep(0.011, 0.015, abs(f.x)) * smoothstep(0.053, 0.044, abs(f.x));
      albedo = mix(albedo, hairOf(fract(own * 7.7), kind) * 1.3, brow * (0.55 + 0.45 * small) * 0.9);
      float mouth = smoothstep(0.0105, 0.0070, abs(f.y + 0.0628 + 12.0 * f.x * f.x * step(f.y, -0.0628))) * smoothstep(0.0245, 0.0195, abs(f.x));
      albedo = mix(albedo, albedo * vec3(0.92, 0.55, 0.52), mouth * 0.75);
      albedo *= 1.0 - 0.65 * smoothstep(0.0016, 0.0006, abs(f.y + 0.0630)) * smoothstep(0.0235, 0.0185, abs(f.x));
      if (uHead.w > 0.0) {
        float beard = smoothstep(-0.034, -0.058, f.y) * smoothstep(0.018, 0.034, abs(f.x) + max(0.0, -f.y - 0.074) * 2.0) * (1.0 - mouth);
        albedo = mix(albedo, albedo * vec3(0.55, 0.56, 0.60), beard * smoothstep(0.35, 0.8, fract(own * 13.1)) * (0.6 + 0.4 * lumps(p * 900.0)));
      }
      // The rims of the eyes.
      float eye = length(vec2(abs(f.x) - ${EYES[0]}, (f.y - ${EYES[1]}) * 1.7));
      albedo *= 1.0 - 0.45 * smoothstep(0.0190, 0.0130, eye);
    }
    albedo = mix(albedo, albedo * vec3(1.10, 0.74, 0.70), blood * pale);
    albedo *= 0.92 + 0.12 * big + 0.05 * small;
    rough = 0.46 + 0.14 * small;
    h = 0.00009 * lumps(p * 620.0) * close + 0.0004 * pow(crease(p * 70.0), 7.0) * near;
  } else if (stuff == 28) {
    // An eye: where it looks is straight ahead, and there is a lid over it.
    vec3 c = vec3((p.x < uHead.x ? -1.0 : 1.0) * ${EYES[0]}, ${EYES[1]}, ${EYES[2]});
    vec3 d = normalize((p - uHead.xyz) / max(abs(uHead.w), 0.01) - c);
    float off = acos(clamp(-d.z, -1.0, 1.0));
    float pick = fract(own * 9.1);
    vec3 iris = pick < 0.45 ? vec3(0.060, 0.026, 0.012) : pick < 0.75 ? vec3(0.060, 0.120, 0.190) : vec3(0.070, 0.095, 0.045);
    albedo = mix(vec3(0.56, 0.52, 0.49), iris, smoothstep(0.50, 0.44, off));
    albedo = mix(albedo, vec3(0.004), max(smoothstep(0.22, 0.18, off), smoothstep(0.05, 0.0, abs(off - 0.48)) * 0.5));
    // Everybody blinks, and not all of them at once.
    float lid = 0.46 - 1.3 * step(0.965, fract(uCamPos.w * 0.23 + own * 17.0));
    bool shut = d.y > lid || d.y < -0.62;
    if (shut) albedo = skinOf(fract(who * 11.3 + own * 0.9)) * 0.72;
    rough = shut ? 0.5 : 0.05;
  } else if (stuff == 6) {
    // Hair: strands that lie along the head.
    float strand = lumps(vec3(p.x * 620.0, p.y * 38.0, p.z * 620.0)), lock = lumps(vec3(p.x * 130.0, p.y * 14.0, p.z * 130.0));
    albedo = hairOf(fract(own * 7.7), kind) * (0.55 + 0.55 * strand + 0.45 * lock);
    rough = 0.40 + 0.20 * strand;
    h = 0.0016 * lock + 0.00022 * strand * close;
  } else if (stuff == 7) {
    float grain = lumps(p * 560.0);
    albedo = kind == 0 ? vec3(0.052, 0.043, 0.033) : mix(vec3(0.020, 0.019, 0.019), vec3(0.105, 0.052, 0.024), step(0.62, fract(own * 6.1)));
    // Laces, over the front of it.
    float lace = smoothstep(0.30, 0.42, abs(fract(p.y * 62.0) - 0.5)) * smoothstep(0.024, 0.016, abs(abs(p.x) - 0.234)) * step(p.z, 0.0) * step(0.075, p.y) * near;
    albedo = mix(albedo * (0.80 + 0.30 * big + 0.15 * grain * close), vec3(0.030, 0.028, 0.025), lace * 0.7);
    rough = 0.50 + 0.18 * grain;
    h = 0.00012 * grain * close + 0.0011 * pow(crease(p * 34.0), 6.0) + 0.0012 * lace;
    dirt = smoothstep(0.16, 0.02, p.y) * (0.35 + 0.5 * small);
  } else if (stuff == 8) {
    albedo = vec3(0.024, 0.023, 0.022) * (0.8 + 0.4 * big); rough = 0.88;
    h = 0.0022 * step(0.5, fract(p.z * 52.0)) * near;
    dirt = 0.5 * small;
  } else if (stuff == 9) {
    albedo = vec3(0.040, 0.041, 0.040) * (0.78 + 0.4 * big); rough = 0.84;
    h = 0.0007 * pow(crease(p * 62.0), 5.0) + 0.00012 * lumps(p * 1100.0) * close;
  } else if (stuff == 10 || stuff == 21) {
    // Phosphated steel, and what is left of that at the edges.
    albedo = stuff == 10 ? vec3(0.092, 0.092, 0.096) : vec3(0.40, 0.40, 0.41); metal = 1.0;
    rough = (stuff == 10 ? 0.44 : 0.30) + 0.12 * small;
    h = 0.000016 * lumps(p * 1500.0) * close;
  } else if (stuff == 11) {
    albedo = vec3(0.031, 0.032, 0.034) * (0.86 + 0.25 * big); rough = 0.58 + 0.10 * small;
    h = 0.00010 * smoothstep(0.3, 0.8, lumps(p * 640.0)) * close;
  } else if (stuff == 12) {
    // Smoked glass with the whole street in it.
    albedo = vec3(0.115, 0.120, 0.135); rough = 0.055; metal = 1.0;
  } else if (stuff == 13 || stuff == 23) {
    // Knitted: ribs that run up and down, and stitches in them.
    float a = atan(p.x, p.z - 0.01) * 24.0;
    float rib = abs(fract(a) - 0.5) * 2.0, stitch = abs(fract(p.y * 210.0 + 0.5 * step(0.5, fract(a))) - 0.5) * 2.0;
    albedo = stuff == 13 ? vec3(0.034, 0.035, 0.034) : coat(fract(own * 4.3 + 0.31));
    albedo *= 0.70 + 0.30 * rib + 0.20 * stitch * close;
    rough = 0.96;
    h = 0.0009 * rib * near + 0.0003 * stitch * close;
  } else if (stuff == 14 || stuff == 15) {
    // A machine: forged, ground where parts run on each other, and nobody
    // has wiped the oil off it.
    bool frame = stuff == 14;
    float ground = lumps(p * vec3(330.0, 46.0, 330.0)), stain = smoothstep(0.46, 0.72, lumps(p * 11.0 + own * 5.0));
    float seam = smoothstep(0.045, 0.0, cells(p * 13.0)) * near;
    albedo = frame ? mix(vec3(0.440, 0.455, 0.480), vec3(0.235, 0.225, 0.215), stain * 0.7) : vec3(0.075, 0.076, 0.082);
    albedo *= 1.0 - 0.45 * seam;
    metal = frame ? 1.0 : 0.0;
    rough = frame ? 0.27 + 0.10 * ground + 0.22 * stain : 0.52 + 0.1 * small;
    h = 0.00035 * (1.0 - seam) * near + 0.00003 * ground * close;
    if (!frame) h += 0.0013 * step(0.5, fract(p.y * 95.0)) * near;
    // Whatever hit it runs over the steel in blue.
    emissive = vec3(0.10, 0.42, 1.5) * vHow.w * smoothstep(0.80, 0.97, crease(p * 17.0 + vec3(0.0, uCamPos.w * 3.0, 0.0))) * 1.6;
  } else if (stuff == 16 || stuff == 30) {
    // The eye of it, and the end of its rifle: a red that is hardly anything
    // else, or it would come out of the lens white.
    albedo = vec3(0.02); rough = 0.10;
    emissive = (stuff == 16 ? vec3(4.6, 0.05, 0.035) : vec3(3.0, 0.07, 0.04)) * (1.0 - vHow.w);
  } else if (stuff == 17 || stuff == 26) {
    // Hide: grown in plates, with what runs under it showing between them.
    bool theirs = kind == 5 || kind == 6;
    float rate = theirs ? 26.0 : kind == 4 ? 17.0 : kind == 3 ? 24.0 : 38.0;
    float edge = cells(p * rate + own * 3.0), pore = lumps(p * 330.0);
    float seam = smoothstep(theirs ? 0.055 : 0.13, 0.0, edge);
    // Where it is thin, over the belly and inside the arms, there are none.
    float scaly = theirs ? 1.0 : smoothstep(0.36, 0.62, lumps(p * 6.5 + own * 13.0) * 0.65 + 0.35 * smoothstep(-0.8, 0.8, normalize(vNormal).z));
    vec3 hide = kind == 3 ? vec3(0.300, 0.088, 0.066) : kind == 4 ? vec3(0.062, 0.043, 0.038)
      : kind == 2 ? vec3(0.255, 0.165, 0.110) : kind == 5 ? vec3(0.056, 0.066, 0.086) : vec3(0.140, 0.150, 0.170);
    float soft = smoothstep(0.35, 0.70, lumps(p * 5.0 + own * 9.0));
    albedo = hide * (0.70 + 0.35 * big + 0.25 * soft) * (1.0 - (theirs ? 0.50 : 0.12 + 0.34 * scaly) * seam);
    // Paler where it is stretched and darker over the back.
    if (!theirs) albedo = mix(albedo, albedo * vec3(1.45, 1.20, 1.05), smoothstep(0.1, 0.9, -normalize(vNormal).z) * 0.4);
    rough = theirs ? 0.30 + 0.16 * small : 0.46 + 0.22 * pore;
    metal = 0.0;
    h = (theirs ? 0.0011 : 0.0004 + 0.0011 * scaly) * smoothstep(0.0, theirs ? 0.12 : 0.30, edge) + 0.00022 * pore * near
      + (theirs ? 0.0 : 0.0026 * pow(crease(p * vec3(12.0, 7.0, 12.0) + own), 4.0) + 0.0010 * pow(crease(p * 41.0 + own), 3.0));
    if (kind == 4) emissive = vec3(2.9, 0.50, 0.035) * seam * smoothstep(0.52, 0.70, lumps(p * 3.6 + vec3(0.0, uCamPos.w * 0.13, 0.0)))
      * (0.75 + 0.25 * sin(uCamPos.w * 2.1 + own * 6.0));
    if (theirs) emissive = (kind == 5 ? vec3(0.10, 0.95, 1.75) : vec3(1.35, 0.20, 1.60)) * seam
      * smoothstep(0.58, 0.74, lumps(p * 4.2 + vec3(0.0, -uCamPos.w * 0.35, 0.0)));
    // Reeling, it glows from inside: that is when to finish it.
    if (kind != 0) emissive += vec3(1.5, 0.55, 0.07) * vHow.w * (0.35 + 0.65 * seam) * (0.65 + 0.35 * sin(uCamPos.w * 12.0));
  } else if (stuff == 18) {
    // Horn, in rings, and lighter towards the point.
    float ring = lumps(vec3(p.x * 14.0, p.y * 150.0, p.z * 40.0));
    albedo = mix(vec3(0.075, 0.056, 0.040), vec3(0.300, 0.245, 0.165), ring * 0.7 + 0.2 * small);
    rough = 0.40 + 0.2 * small; h = 0.0009 * ring * near;
  } else if (stuff == 19) {
    // What burns in them.
    albedo = vec3(0.02); rough = 0.3;
    float pulse = 0.72 + 0.28 * sin(uCamPos.w * 3.0 + own * 6.0);
    emissive = (kind == 5 ? vec3(0.35, 2.4, 3.6) : kind == 6 ? vec3(3.4, 0.40, 2.6) : vec3(4.2, 1.10, 0.06)) * pulse;
  } else if (stuff == 27) {
    albedo = vec3(0.02); rough = 0.25;
    emissive = (kind == 5 ? vec3(0.18, 1.7, 2.9) : vec3(2.4, 0.35, 2.7)) * (0.55 + 0.45 * sin(uCamPos.w * 2.6 + p.y * 21.0));
  } else if (stuff == 20) {
    float crack = smoothstep(0.05, 0.0, cells(p * 46.0)) * near;
    albedo = mix(vec3(0.50, 0.44, 0.34), vec3(0.24, 0.17, 0.10), smoothstep(0.35, 0.8, big)) * (1.0 - 0.6 * crack);
    rough = 0.58 + 0.2 * small; h = 0.0004 * small;
  } else if (stuff == 25) {
    albedo = vec3(0.110, 0.016, 0.014) * (0.6 + 0.6 * small); rough = 0.22;
  } else if (stuff == 29) {
    albedo = coat(fract(own * 8.7 + 0.13)) * 0.8 * (0.86 + 0.25 * big); rough = 0.80;
    h = 0.0008 * pow(crease(p * 24.0), 5.0) + 0.00016 * lumps(p * 800.0) * close;
  } else if (stuff == 24) {
    // A telephone, with its light on his face.
    albedo = vec3(0.020); rough = 0.12;
    if (dot(normalize(vNormal), vec3(0.0, 1.0, 0.0)) > 0.15) emissive = vec3(0.55, 0.72, 0.95) * 0.9;
  }

  // The street on it, and the weather.
  albedo = mix(albedo, vec3(0.175, 0.160, 0.138), clamp(dirt, 0.0, 1.0) * (people ? 0.6 : 0.3));
  float wet = clamp(uWeather.y, 0.0, 1.0) * (stuff == 14 || stuff == 12 ? 0.3 : 1.0);
  albedo *= 1.0 - 0.42 * wet * (1.0 - metal);
  rough = mix(rough, rough * 0.62, wet);
  albedo *= 0.80 + 0.20 * shade;

  // Charred, by as much as it has burnt.
  if (burnt > 0.0) {
    float black = kind == 8 ? burnt : smoothstep(0.0, 0.45, burnt);
    float glow = kind == 8 ? smoothstep(0.88, 0.97, crease(p * 23.0 + own)) * 0.45 : rim;
    albedo = mix(albedo, vec3(0.026, 0.022, 0.019), black * 0.93);
    rough = mix(rough, 0.95, black);
    metal *= 1.0 - black;
    emissive = emissive * (1.0 - black) + vec3(3.6, 0.80, 0.09) * glow * (0.6 + 0.4 * lumps(p * 60.0 + vec3(0.0, uCamPos.w * 1.7, 0.0)));
  }
  // A blow is felt before it is seen: he lights up for as long as it lasts.
  emissive += vec3(3.0, 2.3, 1.5) * max(vHow.x, 0.0) * 0.26;

  vec3 smoothN = n;
  n = raised(n, h, px, py, 0.80);
  rough = clamp(rough, 0.04, 1.0);

#ifdef GBUFFER
  writeSurface(albedo, shade, n, rough, metal > 0.5 ? 5.0 : 4.0, emissive);
  gMotion = vWas.z > 0.02 ? (vHere.xy / vHere.z - vWas.xy / vWas.z) * 0.5 : vec2(0.0);
#else
  vec3 V = normalize(uCamPos.xyz - vWorld), L = uSunDir.xyz, H = normalize(L + V);
  float nl = max(dot(n, L), 0.0), nv = max(dot(n, V), 0.03), nh = max(dot(n, H), 0.0);
  float shadow = shadowFactor(vWorld, max(dot(smoothN, L), 0.0), vViewDist);
  float up = n.y * 0.5 + 0.5;
  vec3 dome = mix(uSkyHorizon.rgb, uSkyZenith.rgb, up);
  dome = mix(dome, vec3(dot(dome, vec3(0.2126, 0.7152, 0.0722))), 0.42) * 2.0;
  vec3 ambient = dome * (0.34 + 0.66 * up) * (0.25 + 0.75 * shade);
  vec3 f0 = mix(vec3(0.04), albedo, metal), body = albedo * (1.0 - metal);
  // What it mirrors: the sky as far down as the roofs, and the street.
  vec3 R = reflect(-V, n);
  float soft = 0.06 + rough * 0.5;
  vec3 there = mix(uSkyHorizon.rgb * 0.30, mix(uSkyHorizon.rgb, uSkyZenith.rgb, sqrt(max(R.y, 0.0))) * 1.6, smoothstep(-soft, soft, R.y));
  vec4 k = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  vec2 ab = vec2(-1.04, 1.04) * (min(k.x * k.x, exp2(-9.28 * nv)) * k.x + k.y) + k.zw;
  float a = max(rough * rough, 0.02), q = nh * nh * (a * a - 1.0) + 1.0;
  float shine = a * a / (q * q) * 0.25 / (max(nv, nl) * (1.0 - a * 0.5) + a * 0.5 + 0.05);
  vec3 lamps = lampLight(vWorld - uCamPos.xyz, n);
  vec3 sun = uSunColour.rgb * nl * shadow;
  vec3 colour = body * (sun + ambient + lamps)
    + there * (f0 * ab.x + ab.y) * shade * mix(1.0, 1.35, metal)
    + (sun * min(shine, 9.0) + lamps * 0.35) * (f0 + (1.0 - f0) * pow(1.0 - max(dot(V, H), 0.0), 5.0))
    + emissive;
  colour = applyFog(colour, vWorld, uCamPos.xyz, uSunDir.xyz, uSkyHorizon.rgb, uSkyZenith.rgb, uFog, uSkyZenith.w);
  fragColour = vec4(colour, 1.0);
#endif
}
`;

export const PEOPLE_SHADOW_FS = `${VERSION}
precision highp float;
void main() {}
`;
