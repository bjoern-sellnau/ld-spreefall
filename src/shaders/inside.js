// What a house is on the inside, once it has been torn open.
//
// Nothing in the bundles says anything about that. The cutter
// (src/game/cut.js) puts the floors, the ceilings and the walls between the
// rooms where a gap lets you see them, and says of each only which room it
// belongs to. What hangs on it is made up here: every room has a paper of its
// own, or tiles if it is a kitchen, boards or a carpet, a door, the pale patch
// where a cupboard stood, and over all of it the dust of the rest of the
// house. That is what a street looks like the morning after: five storeys of
// other people's wallpaper.
//
// And there is the break itself: courses of brick, blocks of stone, or
// concrete with the steel sticking out of it, and the heap at the foot.

export const INSIDE = `
// The pieces of an inside, in the low bits of the flags: PART in game/cut.js.
const int PART_FLOOR = 0;
const int PART_CEILING = 1;
const int PART_WALL = 2;
const int PART_BREAK = 3;
const int PART_BASE = 4;
const int PART_HEAP = 5;

// What people put on a wall. Louder than what one sees from the street
// through a window: nobody painted these for the street.
vec3 paperOf(float r) {
  return r < 0.20 ? vec3(0.62, 0.59, 0.51) : r < 0.32 ? vec3(0.60, 0.47, 0.24)
    : r < 0.43 ? vec3(0.27, 0.42, 0.34) : r < 0.54 ? vec3(0.25, 0.37, 0.50)
    : r < 0.64 ? vec3(0.52, 0.25, 0.19) : r < 0.73 ? vec3(0.56, 0.41, 0.40)
    : r < 0.82 ? vec3(0.46, 0.48, 0.30) : r < 0.91 ? vec3(0.33, 0.27, 0.36) : vec3(0.66, 0.65, 0.61);
}

// A wall with a room on this side of it. at is along it and up it from the
// floor, tall how high the room is, look the number of the room.
vec3 paperWall(vec2 at, float tall, float look, float px, out float rough) {
  float r1 = fract(look * 7.13 + 0.11), r2 = fract(look * 23.7), r3 = fract(look * 61.9);
  vec3 c = paperOf(r1);
  rough = 0.9;
  float fine = 1.0 - smoothstep(0.03, 0.14, px);
  if (r3 < 0.18) {
    // A kitchen or a bath: tiles to the shoulder, paint over them.
    if (at.y < 1.62) {
      vec2 t = at / 0.15, f = fract(t);
      float joint = smoothstep(0.0, 0.05 + px * 5.0, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
      vec3 glaze = r2 < 0.5 ? vec3(0.64, 0.65, 0.62) : r2 < 0.7 ? vec3(0.36, 0.52, 0.48) : r2 < 0.85 ? vec3(0.60, 0.54, 0.36) : vec3(0.30, 0.40, 0.52);
      c = glaze * mix(1.0, 0.90 + 0.16 * hash12(floor(t) + look * 91.0), fine);
      c = mix(c * 0.62, c, mix(0.85, joint, fine));
      rough = 0.35;
    } else {
      c = vec3(0.64, 0.63, 0.58);
    }
  } else if (r2 < 0.30) {
    // Stripes.
    c *= mix(0.92, step(0.5, fract(at.x / 0.17)) * 0.20 + 0.82, fine);
  } else if (r2 < 0.62) {
    // A pattern, every other one set half a step on.
    vec2 t = at / vec2(0.36, 0.42);
    t.x += floor(t.y) * 0.5;
    vec2 f = fract(t) - 0.5;
    float leaf = smoothstep(0.06, 0.0, abs(length(f * vec2(1.0, 0.8)) - 0.24 - 0.07 * cos(atan(f.y, f.x) * 5.0)));
    leaf = max(leaf, smoothstep(0.10, 0.06, length(f)));
    c = mix(c, r3 > 0.6 ? c * 0.55 : min(c * 1.45, vec3(0.8)), leaf * 0.6 * fine);
  } else if (r2 < 0.74 && at.y < 1.05) {
    // Boards up to the waist.
    c = mix(vec3(0.30, 0.19, 0.11), vec3(0.60, 0.58, 0.53), step(0.5, r3)) * mix(1.0, smoothstep(0.0, 0.05, abs(fract(at.x / 0.14) - 0.5) * 0.28) * 0.35 + 0.65, fine);
  }
  // Where the furniture stood, and where a picture hung, it kept its colour.
  vec2 p = abs(at - vec2(0.9 + 2.1 * r1, 0.55 + 0.75 * r3)) - vec2(0.42 + 0.35 * r2, 0.55 + 0.75 * r3);
  c *= max(p.x, p.y) < 0.0 && at.y > 0.09 ? 1.13 : 1.0;
  p = abs(at - vec2(0.6 + 2.8 * r2, 1.66)) - vec2(0.18 + 0.2 * r1, 0.16 + 0.14 * r3);
  float frame = max(p.x, p.y);
  if (frame < 0.0 && r1 > 0.45) c = frame > -0.035 ? vec3(0.12, 0.08, 0.05) : mix(vec3(0.32, 0.30, 0.22), vec3(0.16, 0.24, 0.30), hash12(floor(at * 7.0) + look * 13.0));
  // A door, shut or gone.
  float door = abs(at.x - (r2 < 0.5 ? 0.85 : 3.05));
  if (r3 > 0.52 && door < 0.52 && at.y < 2.10) {
    if (door > 0.44 || at.y > 2.02) c = vec3(0.58, 0.56, 0.50);
    else {
      vec2 leaf = abs(vec2(door, mod(at.y, 0.98) - 0.52)) - vec2(0.29, 0.36);
      c = r1 < 0.35 ? vec3(0.02, 0.018, 0.016) : mix(vec3(0.54, 0.51, 0.45), vec3(0.28, 0.16, 0.08), step(0.7, r1)) * (abs(max(leaf.x, leaf.y)) < 0.02 ? 0.62 : 1.0);
    }
  } else if (at.y < 0.085) c = r2 < 0.5 ? vec3(0.52, 0.50, 0.45) : vec3(0.17, 0.10, 0.06);
  else if (at.y > tall - 0.07 && tall > 1.0) c = vec3(0.60, 0.59, 0.55);
  return c;
}

// The stuff a house is made of, where it has broken. q is metres on the break,
// kind 0 brick, 1 stone, 2 concrete, 3 a frame of steel and concrete.
vec3 brokenStuff(vec2 q, uint kind, float px, out vec2 lean, out float rough) {
  rough = 0.95;
  lean = vec2(0.0);
  float grit = vnoise(q * 23.0) * 0.6 + vnoise(q * 61.0) * 0.4;
  float fine = 1.0 - smoothstep(0.02, 0.12, px);
  if (kind == 0u) {
    // Whole bricks and halves of them, each sheared off somewhere else.
    vec2 t = q / vec2(0.24, 0.077);
    t.x += floor(t.y) * 0.5;
    vec2 id = floor(t), f = fract(t);
    float own = hash12(id + 7.0), joint = min(min(f.x, 1.0 - f.x) * 3.0, min(f.y, 1.0 - f.y));
    vec3 c = mix(vec3(0.33, 0.135, 0.085), own > 0.7 ? vec3(0.42, 0.29, 0.17) : vec3(0.23, 0.095, 0.065), fract(own * 5.3));
    c *= mix(1.0, 0.45 + 0.85 * fract(own * 9.7), fine);
    lean = (hash22(id) - 0.5) * 0.95 * fine;
    return mix(c, mix(vec3(0.36, 0.34, 0.30), c, smoothstep(0.02, 0.16 + px * 6.0, joint)), fine) * (0.75 + 0.5 * grit);
  }
  if (kind == 1u) {
    vec3 cell = cells(q * 1.9);
    lean = (hash22(vec2(cell.z * 91.0, cell.z * 17.0)) - 0.5) * 0.8 * fine;
    return mix(vec3(0.26, 0.235, 0.19), vec3(0.45, 0.405, 0.31), cell.z) * (0.62 + 0.38 * smoothstep(0.0, 0.10, cell.y)) * (0.78 + 0.44 * grit);
  }
  // Concrete, pebbles and all, with the bars that were in it.
  vec3 cell = cells(q * 14.0);
  vec3 c = mix(vec3(0.255, 0.25, 0.24), vec3(0.36, 0.34, 0.31), cell.z * fine) * (0.72 + 0.5 * grit);
  lean = (vec2(vnoise(q * 9.0), vnoise(q * 9.0 + 40.0)) - 0.5) * 0.9 * fine;
  float bar = abs(fract(q.x / 0.19) - 0.5) * 0.19;
  if (bar < 0.012 + px * 0.5 && vnoise(vec2(floor(q.x / 0.19) * 3.7, q.y * 1.3)) > 0.42) { c = vec3(0.17, 0.085, 0.045); rough = 0.7; }
  if (kind == 3u) c = mix(c, vec3(0.20, 0.21, 0.22), step(0.62, vnoise(q * 0.9)));
  return c;
}

Surface insideOf() {
  Surface s;
  s.metallic = 0.0;
  s.emissive = vec3(0.0);
  s.normal = vNormal;
  s.roughness = 0.92;
  int part = int(vFlags & 7u);
  float look = (float(vSeed) + 0.5) / 256.0, px = max(fwidth(vUv.x), fwidth(vUv.y));
  float r1 = fract(look * 11.3), r2 = fract(look * 37.7);
  vec2 lean = vec2(0.0);
  // What is laid out by where it is in the world would swim over a piece that
  // is on its way through it, so a piece has its own chart.
  bool loose = (vFlags & FLAG_WRECK) != 0u;
  vec3 at = loose && part != PART_HEAP ? vec3(vUv.x, look * 37.0, vUv.y) : vWorld;
  // How much of the rest of the house has settled on it.
  float dust = vnoise(at.xz * 0.9 + at.y * 0.7) * 0.6 + vnoise(at.xz * 4.3 + at.y * 3.1) * 0.4;
  vec3 grey = vec3(0.31, 0.295, 0.27);
  if (part == PART_FLOOR || part == PART_BASE) {
    vec3 c;
    if (r1 < 0.62) {
      vec2 b = vec2(floor(vUv.x / 0.14), 0.0);
      b.y = floor(vUv.y / 1.9 + hash11(b.x + 3.0) * 3.0);
      c = mix(vec3(0.17, 0.095, 0.045), vec3(0.34, 0.21, 0.105), hash12(b + 9.0));
      c *= mix(1.0, smoothstep(0.0, 0.06, min(fract(vUv.x / 0.14), 1.0 - fract(vUv.x / 0.14))) * 0.5 + 0.5, 1.0 - smoothstep(0.02, 0.08, px));
    } else if (r1 < 0.82) {
      c = paperOf(r2) * 0.62 * (0.85 + 0.3 * vnoise(vUv * 31.0));
    } else {
      vec2 t = vUv / 0.30;
      c = mix(vec3(0.36, 0.35, 0.32), r2 < 0.5 ? vec3(0.09, 0.09, 0.09) : vec3(0.27, 0.16, 0.11), step(0.5, fract((floor(t.x) + floor(t.y)) * 0.5)));
    }
    s.albedo = mix(c, grey, smoothstep(0.30, 0.78, dust) * 0.85);
    lean = (vec2(vnoise(vUv * 7.0), vnoise(vUv * 7.0 + 19.0)) - 0.5) * 0.5 * smoothstep(0.35, 0.8, dust);
  } else if (part == PART_CEILING) {
    // Whitewash, and where it has come off what it was put on.
    float off = smoothstep(0.60, 0.64, vnoise(vUv * 0.8 + look * 31.0) * 0.7 + vnoise(vUv * 3.7) * 0.3);
    // Over laths, or on the bare concrete.
    float lath = mix(step(0.4, fract(vUv.x / 0.045)), 0.6, smoothstep(0.008, 0.024, px));
    vec3 under = vLevels == 0u ? mix(vec3(0.20, 0.13, 0.08), vec3(0.30, 0.22, 0.14), lath) : vec3(0.29, 0.28, 0.265);
    float crack = 1.0 - smoothstep(0.0, 0.02 + px, abs(vnoise(vUv * 1.3 + 7.0) - 0.5) * 0.4);
    s.albedo = mix(vec3(0.60, 0.59, 0.55) * (1.0 - 0.45 * crack) * (0.85 + 0.2 * dust), under, off);
  } else if (part == PART_WALL) {
    float rough;
    vec3 c = paperWall(vUv, vHeight, look, px, rough);
    // Streaks of it run down from every crack above.
    float run = vnoise(vec2(vUv.x * 2.3 + look * 50.0, vUv.y * 0.35)) * 0.7 + vnoise(vec2(vUv.x * 9.0, vUv.y * 0.9)) * 0.3;
    float bare = smoothstep(0.71, 0.74, vnoise(vUv * 1.7 + look * 77.0) * 0.75 + vnoise(vUv * 7.0) * 0.25);
    vec3 plaster = vec3(0.42, 0.40, 0.36);
    c = mix(c, plaster, bare);
    s.albedo = mix(c, grey, smoothstep(0.42, 0.85, run) * 0.45 + 0.12 + 0.20 * (1.0 - smoothstep(0.0, 0.7, vUv.y)));
    s.roughness = mix(rough, 0.92, 0.5);
  } else if (part == PART_HEAP) {
    // Bricks, lumps of plaster and concrete, a beam here and there, all of it
    // in the powder of itself.
    vec3 big = cells(vWorld.xz * 1.35 + vWorld.y * 0.6), small = cells(vWorld.xz * 5.2 + vWorld.y * 2.1);
    float own = mix(big.z, small.z, step(0.36, big.x));
    vec3 brick = mix(vec3(0.30, 0.135, 0.09), vec3(0.37, 0.25, 0.16), fract(own * 7.7));
    vec3 lump = mix(vec3(0.22, 0.215, 0.205), vec3(0.42, 0.40, 0.36), fract(own * 3.1));
    vec3 c = own < (vLevels == 0u ? 0.52 : vLevels == 1u ? 0.10 : 0.06) ? brick : own > 0.93 ? vec3(0.15, 0.095, 0.055) : lump;
    if (vLevels == 1u) c = mix(c, vec3(0.42, 0.375, 0.29), 0.5);
    float far = smoothstep(0.06, 0.35, groundFootprint());
    float deep = smoothstep(0.0, 0.16, min(big.y, small.y * 0.6));
    c *= mix(mix(0.42, 1.0, deep), 0.82, far);
    s.albedo = mix(c, grey, 0.30 + 0.45 * smoothstep(0.35, 0.8, dust));
    lean = (hash22(vec2(floor(big.z * 997.0), floor(small.z * 997.0))) - 0.5) * 1.5 * (1.0 - far);
  } else {
    // The break. Along it runs the first number, through it the second; laid
    // out by where it is in the world, so the courses go on from the wall.
    vec2 q = loose ? vUv : abs(vNormal.y) > 0.6 ? vWorld.xz : vec2(vUv.y + dot(vWorld.xz, vec2(0.7, 0.3)), vWorld.y);
    s.albedo = brokenStuff(q, vLevels, px, lean, s.roughness);
    s.albedo = mix(s.albedo, grey, 0.22 * dust);
  }
  if (abs(vNormal.y) < 0.8) s.normal = bend(vNormal, lean);
  else s.normal = normalize(vNormal + vec3(lean.x, 0.0, lean.y));
  return s;
}
`;
