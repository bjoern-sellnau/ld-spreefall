// How a puff of smoke is drawn, and how all of them come back into the picture.
//
// A puff is a square turned towards the eye with a picture on it, and the
// picture does not say what colour the puff is but how much of the light from
// each of six sides comes back from it (src/engine/puffmaps.js). So here the
// light that is really there is taken apart along the six axes of the picture:
// the sun, as far as the houses and the rest of the cloud let it through, the
// sky above, the street below, and the nearest fires and lamps.
//
// The tiers that have a second renderer draw them half the size and look the
// depth up themselves. A puff is taken for the ball it is a picture of: what
// counts is how much of the way through that ball lies in front of the wall
// behind it, and behind the eye that is in it. So nothing is cut off in a
// straight line, neither where smoke meets the street nor where you walk into
// it. The other tiers have the depth buffer and only make sure that a puff
// thins out towards the ground.

import { VERSION, CAMERA_BLOCK, SHADOW, FOG } from './common.js';
import { SKY_PARTS } from './clouds.js';

const SIX = `
// What comes back of light from this way, by the six answers of the picture.
float six(vec3 way, vec4 a, vec4 b) {
  vec3 w = way * way, from = mix(b.rgb, a.rgb, step(0.0, way));
  return dot(w, from);
}
`;

const SMOKE_VS = `${VERSION}
precision highp float;
precision highp sampler2DShadow;
${CAMERA_BLOCK}
${SHADOW}
#ifdef NEXT
${SKY_PARTS}
#else
${FOG}
#endif
layout(location = 5) in vec4 iA;    // xyz where, w from the middle to the edge
layout(location = 6) in vec4 iB;    // x turned by, y how tall for its width, z picture and seed, w how high the street is
layout(location = 7) in vec4 iC;    // rgb what it throws back, w how much it hides
layout(location = 8) in vec4 iD;    // rgb its own light, w its age
layout(location = 9) in vec4 iE;    // rgb the lamps, w what of the sun gets through the cloud
layout(location = 10) in vec4 iF;   // xyz the way to the lamps, w what of the sky does
uniform vec3 uAirTop;     // the light from above, from round about, and from the street
uniform vec3 uAirSide;
uniform vec3 uAirFoot;

out vec2 vQ;
out vec3 vRel;
out vec3 vSun;
out vec4 vHaze;
out float vDeep;
flat out vec4 vPart;      // xy the corner of the picture, z how far it is, w its size
flat out vec4 vBack;      // rgb what it throws back, w how much it hides
flat out vec4 vGlow;      // rgb its own light, w how cold its skin is
flat out vec4 vWay;       // xyz to the sun, in the picture, w its age
flat out vec3 vUpWay;
flat out vec3 vTop;
flat out vec3 vSide;
flat out vec3 vFoot;
flat out vec3 vLamp;
flat out vec4 vLampWay;   // w whether it is a flame
flat out vec4 vGrain;     // xy where in the small lumps, z how many of them, w how far they push
flat out float vStreet;   // how high the street is

void main() {
  // Four triangles round the middle, so that a puff that is half in the shade
  // of a house is dark on that half.
  int t = gl_VertexID / 3, k = gl_VertexID % 3;
  int c = (t + k + 3) % 4;
  vec2 q = k == 0 ? vec2(0.0) : vec2(c == 1 || c == 2 ? 1.0 : -1.0, c > 1 ? 1.0 : -1.0);
  float size = iA.w;
  vec3 rel = iA.xyz - uCamPos.xyz;
  float far = max(length(rel), 0.02);
  vec3 back = -rel / far;
  // Turned towards the eye and not to the screen: a cloud must not roll when
  // the head does. Straight above there is no such thing as upright, and the
  // screen has to do.
  vec3 across = vec3(uView[0][0], uView[1][0], uView[2][0]);
  vec3 level = vec3(back.z, 0.0, -back.x);
  float l = length(level);
  across = normalize(across - back * dot(across, back));
  vec3 right = normalize(mix(across, level / max(l, 1e-4), smoothstep(0.05, 0.3, l)));
  vec3 up = cross(back, right);
  float co = cos(iB.x), si = sin(iB.x);
  vec3 X = right * co + up * si, Y = up * co - right * si;

  vec3 off = (X * q.x + Y * q.y * iB.y) * size;
  vec3 world = iA.xyz + off;
  gl_Position = uViewProj * vec4(world, 1.0);
  vQ = q;
  vRel = rel + off;
  vDeep = gl_Position.w;

  float picture = floor(iB.z), seed = fract(iB.z);
  bool flame = picture > 11.5;
  vPart = vec4(mod(picture, 4.0), floor(picture * 0.25), far, size);
  vBack = vec4(iC.rgb, iC.w);

  // The heat it shows is all of it when it is young, and later only what is
  // left in the folds.
  float heat = max(iD.r, max(iD.g, iD.b));
  vGlow = vec4(iD.rgb, flame ? 2.6 : 2.4 + 11.0 * (1.0 - clamp(pow(heat * 0.08, 0.42), 0.0, 1.0)));

  vec3 sun = uSunDir.xyz;
  vWay = vec4(dot(sun, X), dot(sun, Y), dot(sun, back), iD.w);
  vUpWay = vec3(X.y, Y.y, back.y);
  vec3 at = iA.xyz + off * 0.6 + sun * size * 0.35;
  float lit = shadowFactor(at, 1.0, far) * iE.w;
#ifdef NEXT
  lit *= cloudShade(at);
#endif
  vSun = uSunColour.rgb * lit * smoothstep(-0.02, 0.05, sun.y);
  // What gets deep into a cloud has been thrown about in it many times and has
  // the colour of the cloud by then, not that of the sky.
  vec3 own = iC.rgb / max(max(iC.r, iC.g), max(iC.b, 1e-3)), LUM = vec3(0.2126, 0.7152, 0.0722);
  float fresh = 0.15 + 0.65 * iF.w;
  vTop = mix(dot(uAirTop, LUM) * own, uAirTop, fresh) * iF.w;
  vSide = mix(dot(uAirSide, LUM) * own, uAirSide, fresh) * (0.35 + 0.65 * iF.w);
  vFoot = uAirFoot * (0.5 + 0.5 * iE.w);
  vLamp = iE.rgb;
  float ll = length(iF.xyz);
  vec3 lw = ll > 0.05 ? iF.xyz / ll : vec3(0.0, 1.0, 0.0);
  vLampWay = vec4(dot(lw, X), dot(lw, Y), dot(lw, back), flame ? 1.0 : 0.0);

  // More lumps on a large one, and they move: in a flame upwards, in smoke
  // round and about.
  float lumps = flame ? 0.42 : clamp(0.26 + size * 0.022, 0.26, 0.60);
  float time = uCamPos.w;
  vec2 run = flame ? vec2(seed * 0.2 - 0.1, -1.0) * time * (0.55 + 0.35 * seed) : vec2(sin(seed * 91.0), cos(seed * 57.0)) * time * 0.018;
  vGrain = vec4(vec2(seed * 7.31, seed * 3.77) + run, lumps, flame ? 0.34 : 0.17);
  vStreet = iB.w;

#ifdef NEXT
  vec3 dir = vRel / max(length(vRel), 1e-3);
  float dist = length(vRel), f = 0.0;
  if (dist > uFog.z) {
    float way = dist - uFog.z, hEye = max(uCamPos.y, 0.0);
    f = abs(dir.y) < 1e-4
      ? uFog.x * exp(-uFog.y * hEye) * way
      : (uFog.x / (uFog.y * dir.y)) * exp(-uFog.y * hEye) * (1.0 - exp(-uFog.y * dir.y * way));
    f = 1.0 - exp(-max(f, 0.0));
  }
  vHaze = vec4(f > 0.0 ? hazeAt(dir) * f : vec3(0.0), 1.0 - f);
#else
  vec3 none = applyFog(vec3(0.0), world, uCamPos.xyz, uSunDir.xyz, uSkyHorizon.rgb, uSkyZenith.rgb, uFog, uSkyZenith.w);
  vec3 all = applyFog(vec3(1.0), world, uCamPos.xyz, uSunDir.xyz, uSkyHorizon.rgb, uSkyZenith.rgb, uFog, uSkyZenith.w);
  vHaze = vec4(none, all.r - none.r);
#endif
}
`;

const SMOKE_FS = `${VERSION}
precision highp float;
${CAMERA_BLOCK}
${SIX}
in vec2 vQ;
in vec3 vRel;
in vec3 vSun;
in vec4 vHaze;
in float vDeep;
flat in vec4 vPart;
flat in vec4 vBack;
flat in vec4 vGlow;
flat in vec4 vWay;
flat in vec3 vUpWay;
flat in vec3 vTop;
flat in vec3 vSide;
flat in vec3 vFoot;
flat in vec3 vLamp;
flat in vec4 vLampWay;
flat in vec4 vGrain;
flat in float vStreet;
uniform sampler2D uPuffA;
uniform sampler2D uPuffB;
uniform sampler2D uPuffN;
#ifdef NEXT
uniform highp sampler2D uSceneDepth;
uniform vec4 uSoftLens;   // near, far, and one pixel of what is drawn into
uniform vec2 uSoftShake;
#endif
layout(location = 0) out vec4 outColour;

void main() {
  float r2 = dot(vQ, vQ);
  if (r2 >= 0.999) discard;
  bool flame = vLampWay.w > 0.5;
  float size = vPart.w, half_ = size * sqrt(1.0 - r2);

  // How much of the way through it there is to be seen.
#ifdef NEXT
  float dist = length(vRel);
  float d = textureLod(uSceneDepth, gl_FragCoord.xy * uSoftLens.zw + uSoftShake, 0.0).r;
  float solid = uSoftLens.x * uSoftLens.y / (uSoftLens.y - d * (uSoftLens.y - uSoftLens.x)) * dist / max(vDeep, 1e-3);
  float from = max(vPart.z - half_, 0.15), to = min(vPart.z + half_, solid);
  float share = clamp((to - from) / (2.0 * half_), 0.0, 1.0);
#else
  float share = smoothstep(-0.02, 0.45, (vRel.y + uCamPos.y - vStreet) / size);
#endif
  // What is on top of the eye is not in front of it.
  share *= smoothstep(0.15, 1.1, vPart.z / size);
  if (share <= 0.002) discard;

  // The air in it turns, and takes the picture with it, so that no two of the
  // same are the same and none of them stands still.
  vec2 on = vQ * vGrain.z + vGrain.xy;
  vec2 turn = texture(uPuffN, on * 0.55).rg * 2.0 - 1.0;
  float hold = flame ? smoothstep(-0.95, 0.5, vQ.y) : 1.0;
  vec2 q = vQ + turn * vGrain.w * hold;
  vec2 uv = (vPart.xy + 0.5 + 0.5 * clamp(q, -0.97, 0.97)) * 0.25;
  vec4 a = texture(uPuffA, uv), b = texture(uPuffB, uv);
  // The pictures are of clouds ten metres across. There is not as much in a
  // small one, and what comes from behind gets through all of it and not only
  // through the rim.
  float full = clamp(0.15 + size * 0.14, 0.0, 1.0);
  b.b = mix((a.r + a.g + b.r + b.g) * 0.25, b.b, full);
  vec2 there = on + turn * 0.045;
  vec4 n = texture(uPuffN, there);
#ifdef FINE
  // How the lumps stand to the sun: a step towards it, and is it up or down.
  float bump = clamp(1.0 + (n.b - texture(uPuffN, there + vWay.xy * 0.014).b) * 4.2, 0.35, 1.8);
#else
  float bump = 1.0;
#endif

  // As it gets old it is eaten away, first where there was little of it.
  float body = a.a, eaten = smoothstep(0.25, 1.0, vWay.w);
  float edge = eaten * (0.10 + 1.30 * (1.0 - n.a));
  float left = smoothstep(edge - 0.22, edge + 0.42, body);
  float thick = -log(1.0 - min(body, 0.996)) * vBack.w * share * left;
  // And it comes into being, rather than being there.
  thick *= smoothstep(0.0, 0.04, vWay.w);
  float alpha = 1.0 - exp(-thick);
  if (alpha < 0.004) discard;

  // The light. A lump throws it back towards where it came from, and the next
  // lump stands in its shade.
  float folds = 0.66 + 0.50 * n.b;
  float sun = six(vWay.xyz, a, b) * bump * folds;
  // Looking into the sun through the thin parts: small things in the air
  // throw most of the light on, not back.
  vec3 dir = vRel / max(length(vRel), 1e-3);
  float into = max(dot(dir, uSunDir.xyz), 0.0);
  sun += pow(into, 7.0) * 1.5 * exp(-thick * 1.1 * full);
  float all = (a.r + a.g + a.b + b.r + b.g + b.b) * 0.16667;
  vec3 light = vSun * sun
    + (vTop * six(vUpWay, a, b) + vSide * all + vFoot * six(-vUpWay, a, b)) * folds
    + vLamp * six(vLampWay.xyz, a, b) * folds;
  vec3 rgb = vBack.rgb * light;

  // Its own light. What stands out has gone cold first; in the folds it is
  // hot for longest, and what is less hot is not only darker but redder.
  if (vGlow.r + vGlow.g + vGlow.b > 0.002) {
    float fold = flame ? 0.75 - 0.55 * vQ.y + body * 0.35 : b.a * 1.25;
    float cold = max(1.0 - fold + (n.b - 0.5) * 0.85, 0.0);
    rgb += vGlow.rgb * exp(-cold * cold * vGlow.w * vec3(0.8, 1.45, 2.4));
  }

  outColour = vec4((rgb * vHaze.a + vHaze.rgb) * alpha, alpha);
}
`;

export const SMOKE = { vs: SMOKE_VS, fs: SMOKE_FS };

/**
 * The shadow a cloud throws. The puffs once more, as the sun sees them, into a
 * small map: the colour is what gets through all of them, and the last channel
 * how far off the first of them is, because a wall that stands in front of the
 * cloud has its sun.
 */
export const VEIL = {
  vs: `${VERSION}
precision highp float;
layout(location = 0) in vec4 iA;    // xy where in the map, z how far from the sun, w from the middle to the edge
layout(location = 1) in vec4 iB;    // x turned by, y picture, z how much it hides, w its age
out vec2 vQ;
flat out vec4 vP;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  float c = cos(iB.x), s = sin(iB.x);
  gl_Position = vec4(iA.xy + q * iA.w, 0.0, 1.0);
  vQ = vec2(c * q.x + s * q.y, c * q.y - s * q.x);
  vP = vec4(mod(iB.y, 4.0), floor(iB.y * 0.25), iB.z * (1.0 - 0.85 * smoothstep(0.25, 1.0, iB.w)), iA.z);
}
`,
  fs: `${VERSION}
precision highp float;
in vec2 vQ;
flat in vec4 vP;
uniform sampler2D uPuffA;
layout(location = 0) out vec4 outVeil;
void main() {
  if (dot(vQ, vQ) >= 0.999) discard;
  float body = texture(uPuffA, (vP.xy + 0.5 + 0.485 * vQ) * 0.25).a;
  float thick = -log(1.0 - min(body, 0.996)) * vP.z;
  outVeil = vec4(vec3(exp(-thick * 0.6)), thick > 0.08 ? vP.w : 1.0);
}
`,
};

/** And how a surface asks for it. It needs the camera block. */
export const VEIL_IN = `
uniform sampler2D uVeil;
uniform vec4 uVeilAt;      // the middle of the map seen from the eye, and how far it reaches; nought for none
uniform vec4 uVeilRight;   // its two directions, and how deep it is to either side
uniform vec4 uVeilUp;
float veil(vec3 rel) {
  if (uVeilAt.w <= 0.0) return 1.0;
  vec3 p = rel - uVeilAt.xyz;
  vec2 at = vec2(dot(p, uVeilRight.xyz), dot(p, uVeilUp.xyz)) / uVeilAt.w;
  float edge = smoothstep(1.0, 0.94, max(abs(at.x), abs(at.y)));
  if (edge <= 0.0) return 1.0;
  vec4 s = textureLod(uVeil, at * 0.5 + 0.5, 0.0);
  float past = (0.5 - s.a) * 2.0 * uVeilRight.w - dot(p, uSunDir.xyz);
  // Light gets through the thickest cloud, on many roundabout ways.
  return mix(1.0, 0.14 + 0.86 * s.r, edge * smoothstep(0.0, 5.0, past));
}
`;

/**
 * From the small target into the picture. Of the four small points round a
 * large one those count that looked at the same thing: otherwise the smoke
 * behind a lamp post would have a rim of the wall in front of it.
 *
 * At the very edge of something the picture is half of it and half of what is
 * behind, a bright sky mostly, and that half has the smoke in front of it. So
 * there the smoke in front of the far one is taken, or every roof before a
 * cloud would have a line of light round it; but not all of it, or a post one
 * point wide would be gone.
 */
export const SMOKE_OVER_FS = `${VERSION}
precision highp float;
uniform sampler2D uSmoke;
uniform highp sampler2D uSceneDepth;
uniform highp sampler2D uKinds;   // says what moves
uniform vec4 uSoftLens;   // near, far, and one pixel of the screen
uniform vec2 uSoftShake;
uniform vec4 uMurk;       // the cloud the eye is in: its light, and how much of it to the metre
layout(location = 0) out vec4 outColour;

float eyeDepth(float d) { return uSoftLens.x * uSoftLens.y / (uSoftLens.y - d * (uSoftLens.y - uSoftLens.x)); }

void main() {
  ivec2 size = textureSize(uSmoke, 0), last = size - 1;
  vec2 uv = gl_FragCoord.xy * uSoftLens.zw, at = uv * vec2(size) - 0.5;
  ivec2 base = ivec2(floor(at));
  vec2 f = at - vec2(base);
  float z = eyeDepth(textureLod(uSceneDepth, uv + uSoftShake, 0.0).r);
  vec4 s[4];
  vec4 deep;
  for (int i = 0; i < 4; i++) {
    ivec2 p = clamp(base + ivec2(i & 1, i >> 1), ivec2(0), last);
    s[i] = texelFetch(uSmoke, p, 0);
    deep[i] = eyeDepth(textureLod(uSceneDepth, (vec2(p) + 0.5) / vec2(size) + uSoftShake, 0.0).r);
  }
  vec4 near = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y) + 0.004;
  vec4 w = near / (0.015 + abs(deep - z) / (z * 0.10 + 0.2));
  w /= w.x + w.y + w.z + w.w;
  vec4 sum = s[0] * w.x + s[1] * w.y + s[2] * w.z + s[3] * w.w;
  // And two points in on what flies, where the last few pictures still show
  // what was there before.
  vec2 c = uv + uSoftShake, o = (textureLod(uKinds, c, 0.0).b > 0.4998 ? 1.7 : 0.75) / vec2(textureSize(uSceneDepth, 0));
  float past = eyeDepth(max(max(textureLod(uSceneDepth, c + vec2(o.x, 0.0), 0.0).r, textureLod(uSceneDepth, c - vec2(o.x, 0.0), 0.0).r),
    max(textureLod(uSceneDepth, c + vec2(0.0, o.y), 0.0).r, textureLod(uSceneDepth, c - vec2(0.0, o.y), 0.0).r)));
  if (past > z * 1.1 + 0.3) {
    w = near / (0.015 + abs(deep - past) / (past * 0.10 + 0.2));
    w /= w.x + w.y + w.z + w.w;
    vec4 far = s[0] * w.x + s[1] * w.y + s[2] * w.z + s[3] * w.w;
    if (far.a > sum.a) sum = mix(sum, far, 0.85);
  }
  // In the thick of it there is nothing to see a few metres off, and that is
  // not something squares can do.
  if (uMurk.a > 0.0) {
    float hid = 1.0 - exp(-uMurk.a * min(z, 60.0));
    sum = vec4(sum.rgb + uMurk.rgb * hid * (1.0 - sum.a), sum.a + hid * (1.0 - sum.a));
  }
  outColour = sum;
}
`;
