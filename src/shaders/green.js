// The green of a lawn, said once for its blades (shaders/lawn.js) and for the
// ground between and beyond them (shaders/world.js), so that where the blades
// end nothing changes but the blades.

/** What a lawn is made of, for its blades and for the ground between and beyond them. */
export const LAWN_GREEN = `
vec3 lawnGreen(vec2 at) {
  // Drier here, richer there, over some metres.
  float n = vnoise(at * 0.35) * 0.6 + vnoise(at * 1.3) * 0.4;
  return mix(vec3(0.044, 0.079, 0.013), vec3(0.074, 0.104, 0.021), n);
}
`;
