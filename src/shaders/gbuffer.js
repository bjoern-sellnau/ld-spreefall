// What a surface is, written down before anything lights it.
//
// The first renderer lit every fragment in the shader that drew it, which is
// simple and is what the two lower tiers still do. It means that whatever
// lights the city has to be known to every material, so there was one sun and
// nothing else: an explosion was a bright picture of an explosion, and the
// wall beside it stayed dark. Here the materials say only what they are, in
// three small targets and the depth buffer, and the light is worked out
// afterwards, once a pixel, by passes that know nothing about materials.
//
// The layout, sixteen bytes a pixel with the depth:
//   0  RGBA8 (sRGB)  the albedo, and how much of the sky the surface sees
//   1  RGB10_A2      the normal folded onto an octahedron, the roughness
//                    with a bit for what moves of its own accord, and in the
//                    last two bits what kind of surface it is
//   2  R11G11B10F    the light it gives off itself
//   3  RG16F         how far over the screen it has come since the last frame,
//                    from those who know: everybody with bones. It is only
//                    there while they are drawn, and says MOTION_UNKNOWN where
//                    nobody has written it.
//
// The sources are shared with the forward tiers: the same shader is built a
// second time with GBUFFER defined, so a brick is the same brick in both.

/** The kinds, two bits of them, and four on top for a thing that moves. */
export const SURFACE_KIND = { PLAIN: 0, METAL: 1, LEAF: 2, HAND: 3, MOVES: 4 };

/** More than the whole screen in a frame, which nothing moves. */
export const MOTION_UNKNOWN = 9;

export const GBUFFER_OUT = `
#ifdef GBUFFER
layout(location = 0) out vec4 gAlbedo;
layout(location = 1) out vec4 gNormal;
layout(location = 2) out vec4 gEmissive;

vec2 octEncode(vec3 n) {
  n /= abs(n.x) + abs(n.y) + abs(n.z);
  vec2 e = n.xz;
  if (n.y < 0.0) e = (1.0 - abs(n.zx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.z >= 0.0 ? 1.0 : -1.0);
  return e * 0.5 + 0.5;
}

/** Everything the lighting needs to know, in one call. */
void writeSurface(vec3 albedo, float seen, vec3 n, float rough, float kind, vec3 emissive) {
  float moves = step(3.5, kind);
  gAlbedo = vec4(clamp(albedo, 0.0, 1.0), clamp(seen, 0.0, 1.0));
  gNormal = vec4(octEncode(n), (floor(clamp(rough, 0.0, 1.0) * 511.0 + 0.5) + moves * 512.0) / 1023.0,
    (kind - moves * 4.0) / 3.0);
  gEmissive = vec4(max(emissive, vec3(0.0)), 1.0);
}
#else
layout(location = 0) out vec4 fragColour;
#endif
`;

/** The way back, for the passes that read it. */
export const GBUFFER_IN = `
vec3 octDecode(vec2 e) {
  e = e * 2.0 - 1.0;
  vec3 n = vec3(e.x, 1.0 - abs(e.x) - abs(e.y), e.y);
  float t = max(-n.y, 0.0);
  n.x += n.x >= 0.0 ? -t : t;
  n.z += n.z >= 0.0 ? -t : t;
  return normalize(n);
}
int kindOf(vec4 g) { return int(g.a * 3.0 + 0.5); }
float roughOf(vec4 g) {
  float v = floor(g.b * 1023.0 + 0.5);
  return (v >= 511.5 ? v - 512.0 : v) / 511.0;
}
bool movesOf(vec4 g) { return g.b * 1023.0 > 511.5; }
`;

/** The lens what you hold is seen through, which is not the city's: degrees up and down, and metres. */
export const HELD_LENS = { fov: 55, near: 0.004, far: 6 };

// What you hold is drawn through that lens and has the nearest share of the
// depth to itself. This is the way back to where it is, as the eye has it.
// It needs none of the street's maps to know how much of the sky it sees, so
// that number says two things of it: how much light gets there, and in its
// upper half that it is a metal.
export const HELD_IN = `
uniform vec4 uHand;        // the half angles of its lens as tangents, and its share of the depth
vec3 heldAt(vec2 uv, float d) {
  float z = ${(2 * HELD_LENS.far * HELD_LENS.near).toFixed(6)} / (${(HELD_LENS.far + HELD_LENS.near).toFixed(6)} - (min(d / uHand.z, 1.0) * 2.0 - 1.0) * ${(HELD_LENS.far - HELD_LENS.near).toFixed(6)});
  return vec3((uv * 2.0 - 1.0) * uHand.xy * z, -z);
}
bool heldMetal(vec4 g0) { return g0.a > 0.5; }
float heldShade(vec4 g0) { return clamp((g0.a > 0.5 ? g0.a - 0.506 : g0.a) / 0.494, 0.0, 1.0); }
`;

/** The same source, built to write the surface down instead of lighting it. */
export const toGBuffer = (src) => src.replace('#version 300 es\n', '#version 300 es\n#define GBUFFER 1\n');

// What is see through is drawn after the looking back is done, at the size of
// the screen: a tracer is somewhere for one frame, and a picture that is made
// of a twentieth of each frame would show a twentieth of it. There is no
// depth buffer of that size, so those shaders look the depth up themselves,
// which also lets them fade as they come up against something instead of being
// cut off by it in a straight line.
export const SOFT_DEPTH = `
#ifdef NEXT
uniform highp sampler2D uSceneDepth;
uniform vec4 uSoftLens;   // near, far, and one pixel of the screen
uniform vec2 uSoftShake;  // where the small picture was held this frame
float eyeDepth(float d) { return uSoftLens.x * uSoftLens.y / (uSoftLens.y - d * (uSoftLens.y - uSoftLens.x)); }
/**
 * 1 well in front of what is solid here, 0 behind it. Asked of the four
 * nearest pixels of the small picture and mixed after, not before: smoke
 * behind a tree would otherwise be cut out in steps as large as those pixels.
 */
float inFront(float soft) {
  ivec2 size = textureSize(uSceneDepth, 0), most = size - 1;
  vec2 at = (gl_FragCoord.xy * uSoftLens.zw + uSoftShake) * vec2(size) - 0.5;
  vec2 f = fract(at);
  ivec2 p = ivec2(floor(at));
  float mine = eyeDepth(gl_FragCoord.z);
  vec4 there;
  for (int i = 0; i < 4; i++) {
    float solid = eyeDepth(texelFetch(uSceneDepth, clamp(p + ivec2(i & 1, i >> 1), ivec2(0), most), 0).r);
    there[i] = clamp((solid - mine) / soft, 0.0, 1.0);
  }
  vec2 row = mix(there.xz, there.yw, f.x);
  return mix(row.x, row.y, f.y);
}
#endif
`;

/** The same source, built to look the depth up for itself. */
export const toNext = (src) => src.replace('#version 300 es\n', '#version 300 es\n#define NEXT 1\n');
