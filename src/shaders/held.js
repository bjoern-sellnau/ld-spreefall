// What you hold and the hands that hold it, drawn from half a metre away and
// in every picture of the game.
//
// The shapes come with their edges taken off (src/render/forge.js) and with
// how much of the light gets to each corner. What a thing is made of is said
// here, by number, and worked out where it is: a weave in the cloth, a grain
// in the wood, dirt where no thumb gets to and bare metal where every thumb
// does. No picture is read for any of it.

import { VERSION, CAMERA_BLOCK, NOISE } from './common.js';
import { GBUFFER_OUT } from './gbuffer.js';
import { HELD_REACH } from '../render/held.js';

/** How many parts of a weapon can move on their own, the still ones being the first. */
export const HELD_MOVES = 10;

export const HELD_VS = `${VERSION}
precision highp float;
${CAMERA_BLOCK}
layout(location = 0) in vec4 aPos;    // of ${HELD_REACH} metres, and how much of it goes with its own part
layout(location = 1) in vec4 aNormal;
layout(location = 2) in vec4 aInfo;   // x what it is made of, y what it moves with, z how much light gets there, w what the rest of it moves with

uniform mat4 uViewModelProj;
uniform mat4 uViewModelMat;
uniform mat4 uMoves[${HELD_MOVES}];

out vec3 vLocal;
out vec3 vModel;
out vec3 vNormal;
out vec3 vRaw;
out float vShade;
flat out float vPart;

void main() {
  // A sleeve goes with the hand at one end and with the arm at the other.
  mat4 at = uViewModelMat * (uMoves[int(aInfo.y + 0.5)] * aPos.w + uMoves[int(aInfo.w + 0.5)] * (1.0 - aPos.w));
  // Where it was made, so that a pattern stays on the thing that has it.
  vModel = aPos.xyz * ${HELD_REACH.toFixed(1)};
  vec4 p = at * vec4(vModel, 1.0);
  vLocal = p.xyz;
  // The flash carries where on it a vertex is in the normal slot.
  vRaw = aNormal.xyz;
  vNormal = mat3(at) * aNormal.xyz;
  vPart = aInfo.x;
  vShade = aInfo.z / 255.0;
  gl_Position = uViewModelProj * p;
}
`;

export const HELD_FS = `${VERSION}
precision highp float;
${CAMERA_BLOCK}
${NOISE}
in vec3 vLocal;
in vec3 vModel;
in vec3 vNormal;
in vec3 vRaw;
in float vShade;
flat in float vPart;

uniform mat4 uViewModelMat;
uniform float uMuzzle;     // 0..1, decays after each shot
uniform float uMuzzleSeed; // a new one each shot, so no two flashes match
uniform vec3 uFlashAt;     // where the flash is, in the weapon's own terms
uniform vec3 uSuit;        // whether whoever holds it wears the suit, how hard that is, how far it hides them
${GBUFFER_OUT}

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

/** The flash of a shot. */
void flash() {
  // It is geometry that exists all the time, so it takes itself out of the
  // picture between shots rather than drawing as a black spike off the
  // barrel. A real one is over in a frame or two and is never the same shape
  // twice: a white hot core, a ragged star of petals where the flash hider
  // splits the gas, and a short plume forward that is orange at its edges.
  // Every shot draws a new seed for the shape.
  if (uMuzzle < 0.02) discard;
  float mz = min(uMuzzle, 1.0);
  float seed = uMuzzleSeed * 61.7;
  float I;
  if (vPart < 7.5) {
    // The plume, seen from the side on the two crossed planes: narrow where
    // it leaves the muzzle, widest a third of the way out, and shorter as it
    // goes out.
    float u = vRaw.z;
    float v = abs(vRaw.x);
    float reach = 0.45 + 0.55 * mz;
    float uu = u / reach;
    if (uu > 1.0) discard;
    float w = 0.16 + 0.84 * pow(sin(3.14159 * pow(uu, 0.6)), 1.3);
    w *= 0.6 + 0.8 * vnoise(vec2(u * 7.0 + seed, seed * 0.37));
    I = smoothstep(w, w * 0.3, v) * (1.0 - uu * 0.6);
  } else {
    // The star across the end of the barrel, which is most of what you see
    // of a flash from behind the gun: the flash hider's four slots give it
    // a cross, but the gas tears it into rays of every length, so the cross
    // is only half of it and the noise round the circle is the other half,
    // turned and drawn again each shot. A small white core sits in it.
    vec2 q = vRaw.xy;
    float r = length(q);
    float a = atan(q.y, q.x);
    float slots = pow(abs(cos(a * 2.0 + seed)), 6.0);
    float tear = vnoise(vec2(a * 3.2 + seed, seed * 1.3));
    tear *= 0.55 + 0.45 * vnoise(vec2(a * 7.0 - seed, seed * 0.7));
    float reach = (0.26 + 0.42 * slots + 0.7 * tear) * (0.5 + 0.5 * mz);
    I = max(smoothstep(reach, reach * 0.15, r) * 0.9, smoothstep(0.36, 0.0, r) * 1.1);
  }
  I *= pow(mz, 0.5);
  if (I < 0.12) discard;
  // White in the middle, orange through the body of it and a deep red at the
  // very edge, with the green and blue kept low out there so the tonemapper
  // leaves it orange rather than white.
  vec3 hot = vec3(6.0, 5.0, 3.2);
  vec3 mid = vec3(3.4, 1.05, 0.14);
  vec3 edge = vec3(1.5, 0.28, 0.02);
  vec3 c = I > 0.6 ? mix(mid, hot, (I - 0.6) / 0.4) : mix(edge, mid, (I - 0.12) / 0.48);
#ifdef GBUFFER
  writeSurface(vec3(0.0), 0.0, vec3(0.0, 1.0, 0.0), 1.0, 7.0, c);
#else
  fragColour = vec4(c, 1.0);
#endif
}

void main() {
  int part = int(vPart + 0.5);
  if (part == 7 || part == 8) { flash(); return; }

  vec3 emissive = vec3(0.0);
  if (part == 60) {
    // The glass of a sight that shows its mark as far away as the target is:
    // it lies in the direction the barrel points in, from wherever you look.
    vec3 off = cross(normalize(vLocal), -normalize(vec3(uViewModelMat[2])));
    float r = length(off), px = fwidth(r);
    float ring = 1.0 - smoothstep(0.0009, 0.0009 + px, abs(r - 0.0112));
    float spot = 1.0 - smoothstep(0.0014, 0.0014 + px, r);
    if (max(ring * 0.75, spot) < 0.5) discard;
#ifdef GBUFFER
    writeSurface(vec3(0.0), 0.0, vec3(0.0, 1.0, 0.0), 1.0, 3.0, vec3(7.0, 0.30, 0.12));
#else
    fragColour = vec4(2.6, 0.16, 0.08, 1.0);
#endif
    return;
  }

  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) n = -n;
  vec3 p = vModel;
  vec3 px = dFdx(vLocal), py = dFdy(vLocal);
  float fine = sqrt(max(dot(px, px), dot(py, py)));   // metres to a pixel
  // How sharply it bends here, one over metres, outwards being more than nothing.
  float bend = (dot(dFdx(vNormal), px) + dot(dFdy(vNormal), py)) / max(dot(px, px) + dot(py, py), 1e-12);
  float shade = clamp(vShade, 0.0, 1.0);
  float big = lumps(p * 55.0), small = lumps(p * 240.0);
  // Where hands and tables have been at it: at the edges, and not all along them.
  float worn = smoothstep(220.0, 620.0, bend) * smoothstep(0.34, 0.66, big * 0.55 + small * 0.45) * smoothstep(0.0024, 0.0010, fine);
  // And what gathers where no thumb gets to.
  float dirt = (1.0 - shade) * (0.55 + 0.45 * small);
  float close = smoothstep(0.0011, 0.0003, fine);     // whether a millimetre can be seen

  // Somebody the suit hides is still there for whoever looks along an edge of
  // them. It takes them from the picture in patches, and not all at once.
  float gone = 0.0;
  if (uSuit.z > 0.0) {
    float edge = pow(1.0 - abs(dot(normalize(vLocal), n)), 2.2);
    gone = smoothstep(0.0, 1.0, uSuit.z * 1.7 - lumps(p * 21.0) * 0.7) * (0.90 - 0.60 * edge);
#ifdef GBUFFER
    // So many of the points are left out, other ones in every picture, and
    // what is put together from a dozen of those one can see through.
    if (fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * mod(uNext.w, 64.0), vec2(0.06711056, 0.00583715)))) < gone) discard;
#endif
  }

  vec3 albedo = vec3(0.1);
  float rough = 0.5, metal = 0.0, h = 0.0;
  vec3 bare = vec3(0.46, 0.45, 0.43);                 // what is under the finish
  float bareRough = 0.34;

  if (uSuit.x > 0.5 && (part == 48 || part == 54 || part == 56 || part == 57 || part == 42 || part == 43)) {
    // The suit: bundles of fibre that run along the arm, plates where a blow
    // lands, and a light that wanders through what is between them. There is
    // more of it, and it is amber, while the suit takes the blows, and hardly
    // any while it hides one. It goes down with the dark, which makes a lamp
    // of what is a glimmer by day.
    float t = uCamPos.w, hard = uSuit.y;
    bool plate = part == 56 || part == 48 || part == 43;
    float to = cells(p * (plate ? vec3(46.0) : part == 54 ? vec3(210.0, 210.0, 120.0) : vec3(172.0, 172.0, 50.0)));
    float seam = 1.0 - smoothstep(0.0, plate ? 0.06 : 0.17, to);
    float vein = seam * smoothstep(mix(0.64, 0.48, hard), mix(0.94, 0.68, hard), lumps(p * vec3(30.0, 30.0, 15.0) + vec3(0.0, 0.0, t * mix(0.5, 1.6, hard))));
    float thread = lumps(p * vec3(1500.0, 1500.0, 160.0));
    albedo = mix(vec3(0.026, 0.029, 0.034), vec3(0.058, 0.055, 0.050), hard) * (0.70 + 0.35 * big + 0.35 * thread * close) * (1.0 - 0.75 * seam);
    if (plate) albedo *= 0.6;
    rough = mix(plate ? 0.24 : 0.46, 0.26, hard) + 0.14 * small; worn = 0.0;
    h = (plate ? 0.0004 : 0.0010 + 0.0005 * hard) * smoothstep(0.0, 0.40, to) + 0.00005 * thread * close;
    emissive = mix(vec3(0.10, 0.52, 0.72) * 0.40, vec3(1.10, 0.38, 0.06), hard) * vein * (1.0 - 0.85 * uSuit.z) * (plate ? 0.4 : 1.0)
      * mix(1.0, mix(0.22, 0.55, hard), uSkyZenith.w);
  } else if (part == 0) {                             // aluminium, anodised black
    albedo = vec3(0.080, 0.083, 0.090); rough = 0.44 + 0.10 * big; metal = 1.0;
    h = 0.000012 * lumps(p * 1500.0) * close;
  } else if (part == 1) {                             // a barrel, phosphated
    albedo = vec3(0.105, 0.104, 0.106); rough = 0.40 + 0.12 * small; metal = 1.0; worn *= 0.7;
    h = 0.000014 * lumps(p * 1700.0) * close;
  } else if (part == 2 || part == 52) {               // polymer, smooth and with a grip to it
    albedo = vec3(0.027, 0.028, 0.030) * (0.88 + 0.24 * big); rough = 0.52 + 0.10 * small;
    bare = vec3(0.075, 0.077, 0.080); bareRough = 0.42;
    h = 0.000030 * lumps(p * 1300.0) * close;
    if (part == 52) { h = 0.00022 * smoothstep(0.25, 0.8, lumps(p * 640.0)) * close; rough = 0.70; worn *= 0.4; }
  } else if (part == 3) {                             // a sight's housing
    albedo = vec3(0.060, 0.062, 0.067); rough = 0.36 + 0.08 * big; metal = 1.0;
  } else if (part == 50 || part == 40) {              // steel as it is: a bolt, and a ground edge
    float drawn = lumps(p * vec3(1500.0, 1500.0, 45.0));
    albedo = part == 50 ? vec3(0.44, 0.435, 0.425) : vec3(0.60, 0.61, 0.62);
    rough = (part == 50 ? 0.24 : 0.16) + 0.16 * drawn * close + 0.06 * big; metal = 1.0; worn = 0.0;
  } else if (part == 66) {                            // blued
    albedo = vec3(0.050, 0.058, 0.082) * (0.9 + 0.3 * big); rough = 0.17 + 0.07 * small; metal = 1.0;
  } else if (part == 67) {                            // chromed
    albedo = vec3(0.56, 0.56, 0.55); rough = 0.05 + 0.05 * big; metal = 1.0; worn = 0.0;
  } else if (part == 53) {                            // brass
    albedo = vec3(0.78, 0.56, 0.25) * (0.86 + 0.2 * big); rough = 0.20 + 0.14 * small; metal = 1.0; worn = 0.0;
  } else if (part == 70) {                            // copper
    albedo = vec3(0.84, 0.45, 0.28) * (0.86 + 0.2 * big); rough = 0.20 + 0.12 * small; metal = 1.0; worn = 0.0;
  } else if (part == 33) {                            // aluminium, anodised olive
    albedo = vec3(0.115, 0.120, 0.066); rough = 0.38 + 0.08 * big; metal = 1.0;
  } else if (part == 61 || part == 63 || part == 64 || part == 65 || part == 62) {
    // Paint, which goes at the edges and lets the metal through.
    albedo = part == 61 ? vec3(0.078, 0.086, 0.042) : part == 63 ? vec3(0.255, 0.185, 0.112)
      : part == 64 ? vec3(0.62, 0.61, 0.58) : vec3(0.44, 0.022, 0.016);
    if (part == 62) albedo = fract((p.z + p.y + p.x) * 32.0) < 0.5 ? vec3(0.60, 0.40, 0.012) : vec3(0.018);
    albedo *= 0.86 + 0.24 * big;
    rough = part >= 64 || part == 62 ? 0.36 + 0.1 * small : 0.56 + 0.1 * small;
    h = 0.000025 * lumps(p * 900.0) * close;
    bare = vec3(0.30, 0.30, 0.30);
    if (worn > 0.5) metal = 1.0;
  } else if (part == 51) {                            // walnut, oiled
    float ring = lumps(vec3(p.x * 160.0, p.y * 160.0, p.z * 9.0));
    float line = lumps(vec3(p.x * 900.0, p.y * 900.0, p.z * 22.0));
    albedo = mix(vec3(0.070, 0.026, 0.010), vec3(0.215, 0.100, 0.042), smoothstep(0.2, 0.85, ring * 0.7 + line * 0.3));
    rough = 0.30 + 0.12 * line; h = 0.00003 * line * close; bare = vec3(0.25, 0.14, 0.07); bareRough = 0.5; worn *= 0.6;
  } else if (part == 39) {                            // ash, what a bat is made of
    float ring = lumps(vec3(p.x * 120.0, p.y * 120.0, p.z * 6.0));
    albedo = mix(vec3(0.42, 0.27, 0.13), vec3(0.62, 0.45, 0.26), ring);
    rough = 0.34; worn = 0.0;
  } else if (part == 54) {                            // a glove: knitted, and creased where it bends
    albedo = vec3(0.034, 0.036, 0.040) * (0.75 + 0.5 * lumps(p * 1100.0) * close + 0.25 * big); rough = 0.90; worn = 0.0;
    h = 0.00085 * pow(crease(p * 62.0), 5.0) + 0.00011 * lumps(p * 1150.0) * close;
  } else if (part == 55 || part == 48) {              // leather
    float grain = lumps(p * 760.0);
    albedo = vec3(0.092, 0.060, 0.034) * (0.75 + 0.35 * big + 0.2 * grain * close); rough = 0.50 + 0.16 * grain;
    h = 0.00012 * grain * close + 0.0006 * pow(crease(p * 80.0), 6.0); bare = vec3(0.17, 0.12, 0.08); bareRough = 0.6; worn *= 0.7;
  } else if (part == 56) {                            // moulded guards on it
    albedo = vec3(0.019, 0.020, 0.022); rough = 0.40 + 0.14 * small; bare = vec3(0.06); bareRough = 0.5;
  } else if (part == 57) {
    // A sleeve in five colours, in spots that gather into patches: a fifth of
    // light olive, a third dark green, a fifth brown, a tenth black, and the
    // light green under it all.
    float dots = lumps(p * 330.0) - 0.5;
    float a = lumps(p * 41.0 + 3.1) + dots * 0.62;
    float b = lumps(p * 47.0 + 17.7) + dots * 0.62;
    float c = lumps(p * 52.0 + 41.3) + dots * 0.62;
    float e = lumps(p * 38.0 + 77.0) + dots * 0.62;
    albedo = vec3(0.150, 0.165, 0.088);
    if (e > 0.56) albedo = vec3(0.105, 0.105, 0.058);
    if (a > 0.53) albedo = vec3(0.034, 0.052, 0.026);
    if (b > 0.63) albedo = vec3(0.078, 0.038, 0.022);
    if (c > 0.72) albedo = vec3(0.012, 0.014, 0.013);
    // Washed a good many times.
    albedo = mix(albedo, vec3(dot(albedo, vec3(0.2126, 0.7152, 0.0722)) + 0.004), 0.22);
    rough = 0.90; worn = 0.0;
    // Folds that run round the arm, and the weave.
    h = 0.0030 * pow(crease(p * vec3(26.0, 26.0, 40.0)), 4.0) + 0.0012 * pow(crease(p * 75.0 + 9.0), 4.0)
      + 0.00007 * lumps(p * 1250.0) * close;
  } else if (part == 42) {                            // trouser cloth
    albedo = vec3(0.060, 0.064, 0.044) * (0.8 + 0.4 * big); rough = 0.92; worn = 0.0;
    h = 0.0026 * pow(crease(p * 24.0), 4.0) + 0.00009 * lumps(p * 1100.0) * close;
  } else if (part == 43) {                            // a boot
    albedo = vec3(0.100, 0.056, 0.030) * (0.7 + 0.6 * big); rough = 0.46 + 0.2 * small;
    h = 0.00012 * lumps(p * 700.0) * close; bare = vec3(0.21, 0.14, 0.09); bareRough = 0.7;
  } else if (part == 41) {                            // rubber, tape
    albedo = vec3(0.017, 0.016, 0.0155) * (0.85 + 0.3 * big); rough = 0.74 + 0.1 * small; worn *= 0.3; bare = vec3(0.05); bareRough = 0.8;
    h = 0.00004 * lumps(p * 1000.0) * close;
  } else if (part == 38) {                            // skin
    albedo = vec3(0.46, 0.275, 0.195) * (0.90 + 0.18 * big); albedo.gb *= 1.0 - 0.10 * smoothstep(0.45, 0.7, lumps(p * 90.0));
    rough = 0.44 + 0.12 * small; worn = 0.0;
    h = 0.00008 * lumps(p * 900.0) * close + 0.0004 * pow(crease(p * 110.0), 7.0);
  } else if (part == 31) {                            // carbon, woven and lacquered
    float weave = step(0.5, fract((p.x + p.y + p.z) * 230.0)) == step(0.5, fract((p.y - p.z - p.x) * 230.0)) ? 1.0 : 0.0;
    albedo = vec3(0.014, 0.015, 0.018) * (1.0 + 0.9 * weave * close); rough = 0.24 + 0.12 * weave; bare = vec3(0.05); bareRough = 0.3; worn *= 0.3;
  } else if (part == 46) {                            // a pale shell
    albedo = vec3(0.42, 0.435, 0.46) * (0.93 + 0.1 * big); rough = 0.26 + 0.1 * small; bare = vec3(0.16); worn *= 0.8;
  } else if (part == 69) {                            // cord
    albedo = vec3(0.17, 0.14, 0.085); rough = 0.9; worn = 0.0;
    h = 0.00025 * sin((p.x + p.y + p.z) * 3600.0) * close;
  } else if (part == 59) {                            // coated glass
    // Hardly anything comes back of it but what comes in flat.
    float skim = 1.0 - abs(dot(normalize(vLocal), n));
    albedo = mix(vec3(0.060, 0.026, 0.085), vec3(0.42, 0.24, 0.50), skim * skim); rough = 0.03; metal = 1.0; worn = 0.0; dirt = 0.0;
  } else if (part == 47) {                            // a screen that is on
    albedo = vec3(0.010); rough = 0.07; worn = 0.0; dirt = 0.0;
    emissive = vec3(0.030, 0.018, 0.070) * (0.85 + 0.15 * step(0.5, fract(p.y * 900.0)));
  } else if (part == 44) {                            // a toy for the bath
    albedo = vec3(0.78, 0.52, 0.030) * (0.96 + 0.06 * big); rough = 0.30 + 0.08 * small; worn = 0.0;
  } else if (part == 58) {                            // a hole
    albedo = vec3(0.0015); rough = 1.0; shade = 0.0; worn = 0.0;
  } else if (part == 5) {                             // plastic explosive in its paper
    albedo = vec3(0.60, 0.565, 0.48) * (0.88 + 0.2 * big); rough = 0.72; worn = 0.0; h = 0.0004 * crease(p * 70.0);
  } else if (part == 6) {                             // a banana
    float spots = smoothstep(0.70, 0.78, lumps(p * 210.0) * 0.6 + big * 0.4);
    albedo = mix(vec3(0.78, 0.55, 0.045), vec3(0.16, 0.075, 0.02), spots); rough = 0.42; worn = 0.0;
  } else if (part == 37) {                            // signal orange
    albedo = vec3(0.60, 0.105, 0.018) * (0.92 + 0.12 * big); rough = 0.44; bare = vec3(0.75, 0.30, 0.14); bareRough = 0.6; worn *= 0.5;
    h = 0.00003 * lumps(p * 1300.0) * close;
  } else {
    // What gives light of its own, and does not come loose in the hand.
    albedo = vec3(0.012); rough = 0.18; worn = 0.0; dirt = 0.0;
    float t = uCamPos.w;
    if (part == 30) emissive = vec3(0.30, 1.0, 0.25) * (1.6 + uMuzzle * 3.0) * (0.75 + 0.25 * sin(t * 5.0 + p.z * 30.0));
    else if (part == 32) emissive = vec3(0.18, 0.85, 1.0) * (1.2 + uMuzzle * 4.0) * (0.8 + 0.2 * sin(t * 2.2));
    else if (part == 34) emissive = vec3(0.35, 1.6, 0.25);
    else if (part == 35) emissive = vec3(2.6, 0.55, 0.06) * (0.9 + uMuzzle * 2.5);
    else if (part == 36) emissive = vec3(0.55, 0.75, 1.6) * (0.8 + 0.9 * step(0.45, fract(sin(floor(t * 24.0) * 7.1 + floor(p.z * 60.0)) * 43758.5)) + uMuzzle * 3.0);
    else if (part == 45) emissive = vec3(0.75, 0.3, 1.6) * (1.0 + uMuzzle * 3.0) * (0.85 + 0.15 * sin(t * 6.0));
    else if (part == 71) emissive = vec3(2.0, 0.85, 0.10) * (0.9 + uMuzzle * 2.0);
    else if (part == 72) emissive = vec3(2.6, 0.10, 0.06) * step(0.5, fract(t * 1.6));
  }

  albedo = mix(albedo, bare, worn * 0.85);
  rough = mix(rough, bareRough, worn);
  albedo *= 1.0 - 0.55 * dirt;
  rough = clamp(rough + dirt * 0.25, 0.03, 1.0);

  // The relief, out of the height and how it changes from pixel to pixel.
  float hx = dFdx(h), hy = dFdy(h);
  vec3 r1 = cross(py, n), r2 = cross(n, px);
  float det = dot(px, r1);
  vec3 lean = (hx * r1 + hy * r2) * (det < 0.0 ? -1.0 : 1.0) / max(abs(det), 1e-14);
  float steep = length(lean);
  n = normalize(n - lean * min(1.0, 0.85 / max(steep, 1e-5)));

  // The flash lights the hands and the front of the gun while it lasts.
  vec3 to = uFlashAt - vModel;
  float d2 = dot(to, to);
  vec3 lit = vec3(1.0, 0.62, 0.3) * uMuzzle * 0.075 / (d2 + 0.012)
    * (0.15 + 0.85 * max(dot(normalize(vRaw), to * inversesqrt(max(d2, 1e-6))), 0.0)) * shade;

#ifdef GBUFFER
  // In the city's own light, where you are standing: the normal goes from the
  // eye's space into the world's, which for a rotation is its transpose. A
  // thing in the hand needs no share of the sky from the street's maps, so
  // that number says how much light gets there and, in its upper half, that
  // it is a metal.
  writeSurface(albedo, metal > 0.5 ? 0.506 + 0.494 * shade : 0.494 * shade, normalize(transpose(mat3(uView)) * n), rough, 3.0,
    emissive + albedo * lit * (metal > 0.5 ? 0.5 : 1.0));
#else
  // Lit from the sky and from the scene generally, not from the world sun
  // direction, because a viewmodel that goes black when you face away from the
  // sun reads as a bug.
  mat3 back = transpose(mat3(uView));
  vec3 V = normalize(-vLocal), L = normalize(vec3(-0.35, 0.72, 0.6)), H = normalize(V + L);
  vec3 nw = back * n;
  float nl = max(dot(n, L), 0.0), nv = max(dot(n, V), 0.02), nh = max(dot(n, H), 0.0);
  vec3 key = max(uSunColour.rgb, vec3(0.30)) * (0.35 + 0.65 * shade);
  vec3 dome = mix(uSkyHorizon.rgb, uSkyZenith.rgb, nw.y * 0.5 + 0.5);
  dome = mix(dome, vec3(dot(dome, vec3(0.2126, 0.7152, 0.0722))), 0.55) * 1.15;
  vec3 f0 = metal > 0.5 ? albedo : vec3(0.04), body = metal > 0.5 ? vec3(0.0) : albedo;
  // What it mirrors: the sky as far down as the roofs, and the street.
  vec3 R = back * reflect(-V, n);
  float soft = 0.06 + rough * 0.5;
  vec3 there = mix(uSkyHorizon.rgb * 0.26, mix(uSkyHorizon.rgb, uSkyZenith.rgb, sqrt(max(R.y, 0.0))) * 1.25, smoothstep(-soft, soft, R.y));
  vec4 k = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  vec2 ab = vec2(-1.04, 1.04) * (min(k.x * k.x, exp2(-9.28 * nv)) * k.x + k.y) + k.zw;
  float a = max(rough * rough, 0.02), q = nh * nh * (a * a - 1.0) + 1.0;
  float shine = a * a / (q * q) * 0.25 / (max(nv, nl) * (1.0 - a * 0.5) + a * 0.5 + 0.05);
  float open_ = clamp(pow(nv + shade, exp2(-16.0 * rough - 1.0)) - 1.0 + shade, 0.0, 1.0);
  vec3 colour = body * (key * nl * 0.75 + dome * shade) + albedo * lit
    + there * (f0 * ab.x + ab.y) * open_ * (metal > 0.5 ? 1.7 : 1.0)
    + key * nl * min(shine, 9.0) * (f0 + (1.0 - f0) * pow(1.0 - max(dot(V, H), 0.0), 5.0)) * 0.8
    + emissive;
  fragColour = vec4(colour, 1.0 - gone);
#endif
}
`;
