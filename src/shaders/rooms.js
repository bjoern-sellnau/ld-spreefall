// What is behind the windows, for the second renderer.
//
// The builder sends a wall as four corners and a number of storeys, and the
// first renderer paints windows on it: dark by day, and at night an even
// yellow. Here a window is a hole. It has a reveal as deep as the wall, a
// frame set back in it, a pane that mirrors the street, and behind the pane a
// room: the ray that hits the glass goes on, through a box as big as the bay
// and the storey, and ends on a wall, a floor, a cupboard or the lamp. No
// room is stored anywhere and none is drawn unless somebody looks at it, and
// walking past it moves as a room does.
//
// The ground floor is shops or it is a house door between two flats, and the
// shops have a board over them that says what they are. The words come out of
// one small picture, src/render/next/signs.js.
//
// The light in there cannot come from the passes, which only know what is on
// the outside of the glass. So it is worked out here, in the same measure:
// what the sky sends in through the window, the patch the sun throws on the
// floor, and by night the lamp. It goes out as light the wall gives off.
//
// Where the idea and the numbers are from is in docs/PLAN.md, phase 156.

import { SURFACE_LAYER as SL, SURFACE_SCALE as SS } from '../engine/surfaces.js';

/** How the picture with the words is laid out: src/render/next/signs.js. */
export const SIGN_COLS = 2;
export const SIGN_ROWS = 16;

// How high the storey with the shops is. The band the builder puts over them
// sits at 3.9 metres (tools/geometry.mjs).
const SHOP_STOREY = '3.90';
// How far a wall is carried on below the street.
const SKIRT = '1.20';

export const ROOMS = `
uniform mediump sampler2D uSigns;

// A pane is wet when it rains and stays what it is.
bool isPane = false;

// Where on a wall a pixel is and how it is looked at, in the wall's own
// measure: along it, up it, and through it.
struct Wall {
  vec3 run;      // the way vUv.x runs, in the world
  vec3 look;     // the way the eye looks: along, up, in
  vec3 sun;      // the way to the light: along, up, out
  float lit;     // how much of that light gets to this bit of wall
  float px;      // metres to the pixel
  vec4 step_;    // how vUv goes on from one pixel to the next, two ways
  vec3 sky;      // what the sky and the street send against it
  vec3 bent;     // its normal, with the grain of what it is made of
};

Wall wallHere() {
  Wall w;
  vec3 n = vNormal;
  w.run = normalize(vec3(-n.z, 0.0, n.x));
  // The builder runs along a wall this way round. Some things are built the
  // other way, and words have to be the right way round on them too.
  vec3 ax = dFdx(vWorld), ay = dFdy(vWorld);
  vec2 du = vec2(dFdx(vUv.x), dFdy(vUv.x));
  if (dot(ax, w.run) * du.x + dot(ay, w.run) * du.y < 0.0) w.run = -w.run;
  vec3 v = normalize(vWorld - uCamPos.xyz);
  // Never quite nought in any of the three, they are divided by.
  vec3 up = vec3(0.0, 1.0, 0.0);
  if ((vFlags & FLAG_WRECK) != 0u) {
    // It can lie any way up, so which way is up on it comes from the chart.
    vec2 dv = vec2(dFdx(vUv.y), dFdy(vUv.y));
    vec3 along = (ax * dv.y - ay * dv.x) * sign(du.x * dv.y - du.y * dv.x);
    if (dot(along, along) > 1e-12) { w.run = normalize(along - n * dot(along, n)); up = cross(n, w.run); up *= dot(ax, up) * dv.x + dot(ay, up) * dv.y < 0.0 ? -1.0 : 1.0; }
  }
  w.look = vec3(dot(v, w.run), dot(v, up), max(-dot(v, n), 0.03));
  w.look.xy += vec2(w.look.x < 0.0 ? -1e-4 : 1e-4, w.look.y < 0.0 ? -1e-4 : 1e-4);
  w.sun = vec3(dot(uSunDir.xyz, w.run), dot(uSunDir.xyz, up), dot(uSunDir.xyz, n));
  w.step_ = vec4(dFdx(vUv), dFdy(vUv));
  w.px = max(fwidth(vUv.x), fwidth(vUv.y));
  w.bent = n;
  w.lit = 0.0;
  w.sky = mix(uSkyZenith.rgb, uSkyHorizon.rgb, 0.55) * 0.62;
  return w;
}

// The first of the walls of a box a ray from inside it comes to.
float outOf(vec3 p, vec3 d, vec3 box, out vec3 n) {
  vec3 far = (step(vec3(0.0), d) * box - p) / d;
  float t = min(far.x, min(far.y, far.z));
  n = t == far.z ? vec3(0.0, 0.0, -1.0)
    : t == far.x ? vec3(-sign(d.x), 0.0, 0.0) : vec3(0.0, -sign(d.y), 0.0);
  return t;
}

// A box that stands in the room: how far along the ray, or as good as never.
float meets(vec3 p, vec3 d, vec3 lo, vec3 hi, out vec3 n) {
  vec3 a = (lo - p) / d, b = (hi - p) / d;
  vec3 t0 = min(a, b), t1 = max(a, b);
  float near = max(t0.x, max(t0.y, t0.z)), far = min(t1.x, min(t1.y, t1.z));
  n = near == t0.z ? vec3(0.0, 0.0, -1.0)
    : near == t0.x ? vec3(-sign(d.x), 0.0, 0.0) : vec3(0.0, -sign(d.y), 0.0);
  return near < far && near > 0.0 ? near : 1e9;
}

// What people paint a room: white, mostly.
vec3 paintOf(float r) {
  return r < 0.50 ? vec3(0.70, 0.68, 0.63) : r < 0.63 ? vec3(0.72, 0.63, 0.44)
    : r < 0.73 ? vec3(0.47, 0.57, 0.45) : r < 0.83 ? vec3(0.42, 0.52, 0.62)
    : r < 0.92 ? vec3(0.62, 0.38, 0.27) : vec3(0.36, 0.35, 0.40);
}

// And what they buy: any colour, not all of them loud.
vec3 goods(float r) {
  vec3 c = 0.5 + 0.5 * cos(6.2832 * (r * 3.7 + vec3(0.0, 0.33, 0.67)));
  return mix(vec3(0.46, 0.43, 0.39), c, 0.12 + 0.42 * fract(r * 13.7) * fract(r * 13.7)) * (0.16 + 0.58 * fract(r * 7.3));
}

// The light at a place in a room: through the window, which is pane (its
// middle along the wall, its sill, half its width and its height), and from
// the lamp under the ceiling.
vec3 roomLight(vec3 q, vec3 n, vec3 box, vec4 pane, float bay, vec3 bulb, vec3 lamp, Wall w) {
  vec3 to = vec3(pane.x, pane.y + pane.w * 0.5, 0.0) - q;
  float d2 = dot(to, to) + 0.15;
  // The share of what this place sees that is window.
  float open_ = 2.0 * pane.z * pane.w * max(dot(n, to), 0.0) * q.z / (3.14159 * d2 * d2);
  vec3 e = w.sky * (open_ / (1.0 + open_) + 0.035);
  // And where the sun falls in, the patch of it, with the bar across.
  if (w.lit > 0.01 && w.sun.z > 0.03) {
    vec2 at = q.xy + w.sun.xy * (q.z / w.sun.z);
    float c = bay > 0.0 ? (fract(at.x / bay) - 0.5) * bay : at.x - pane.x;
    float in_ = step(abs(c), pane.z - 0.07) * step(0.045, abs(c)) * step(0.0, at.x) * step(at.x, box.x)
      * step(pane.y + 0.06, at.y) * step(at.y, pane.y + pane.w - 0.06);
    e += uSunColour.rgb * (0.72 * in_ * w.lit * max(dot(n, vec3(w.sun.xy, -w.sun.z)), 0.0));
    // What the patch sends round the room.
    e += uSunColour.rgb * (w.lit * w.sun.z * 0.018);
  }
  vec3 tl = bulb - q;
  float l2 = dot(tl, tl);
  return e + lamp * (0.32 + 1.5 * max(dot(n, tl), 0.0) * inversesqrt(l2 + 0.01) / (0.7 + l2));
}

/**
 * What comes out of a room through its window.
 * p where the pane is looked through, in the room; own three numbers of its own.
 */
vec3 roomSeen(vec3 p, vec3 d, vec3 box, vec4 pane, float bay, vec3 own, vec3 lamp, Wall w) {
  vec3 n;
  float t = outOf(p, d, box, n);
  vec3 q = p + d * t;
  vec3 paint = paintOf(own.x);
  vec3 a = paint;
  if (n.z < -0.5) {
    // The back wall: a door, and something in a frame.
    float door = q.x - box.x * (0.18 + 0.64 * own.y);
    if (abs(door) < 0.46 && q.y < 2.06) {
      a = vec3(0.60, 0.58, 0.53) * (abs(door) > 0.40 || q.y > 2.0 ? 0.62 : 1.0);
    } else {
      vec2 at = vec2(q.x - box.x * fract(own.y * 3.7 + 0.55), q.y - 1.62);
      vec2 size = vec2(0.22 + 0.42 * own.z, 0.20 + 0.28 * fract(own.z * 5.3));
      if (abs(at.x) < size.x && abs(at.y) < size.y) {
        bool rim = abs(at.x) > size.x - 0.04 || abs(at.y) > size.y - 0.04;
        a = rim ? vec3(0.10, 0.08, 0.06) : goods(hash12(floor(at * 5.0) + own.xy * 31.0));
      }
    }
  } else if (n.y > 0.5) {
    // Boards, and a rug on them.
    vec2 b = vec2(floor(q.x / 0.14), 0.0);
    b.y = floor(q.z / 1.4 + hash11(b.x + 3.0) * 3.0);
    a = mix(vec3(0.20, 0.115, 0.055), vec3(0.36, 0.23, 0.12), hash12(b));
    vec2 rug = abs(q.xz - box.xz * vec2(0.5, 0.45)) - vec2(1.0, 0.8);
    if (max(rug.x, rug.y) < 0.0) a = goods(own.z + 0.21) * (max(rug.x, rug.y) > -0.12 ? 0.6 : 1.0);
  } else if (n.y < -0.5) {
    a = vec3(0.74, 0.73, 0.70);
  }

  // Something tall against the back wall, with books in it or doors on it.
  vec3 m;
  float wide = 0.9 + 1.1 * own.y, tall = 1.25 + 0.95 * own.z;
  float x0 = max(0.0, box.x - wide) * fract(own.x * 9.1);
  float s = meets(p, d, vec3(x0, 0.0, box.z - 0.42), vec3(x0 + wide, tall, box.z), m);
  if (s < t) {
    t = s; n = m; q = p + d * t;
    bool shelf = own.y > 0.45;
    a = shelf ? vec3(0.26, 0.16, 0.09) : vec3(0.44, 0.40, 0.34);
    if (n.z < -0.5) {
      vec2 at = vec2(q.x - x0, q.y);
      if (shelf) {
        float row = floor(at.y / 0.33), book = floor(at.x / 0.045);
        float r = hash12(vec2(book, row) + own.xy * 17.0);
        float up = fract(at.y / 0.33);
        a = up < 0.08 ? a : up < 0.60 + 0.30 * r ? goods(r) : vec3(0.05, 0.035, 0.025);
      } else {
        a *= abs(fract(at.x / 0.5) - 0.5) > 0.47 ? 0.45 : 1.0;
      }
    }
  }
  // And something low in the middle: a table or the back of a sofa.
  float x1 = max(0.0, box.x - 1.8) * own.z;
  bool sofa = own.x > 0.5;
  float high = sofa ? 0.82 : 0.74;
  s = meets(p, d, vec3(x1, sofa ? 0.0 : 0.68, 1.15), vec3(x1 + 1.7, high, sofa ? 1.95 : 1.95), m);
  if (s < t) {
    t = s; n = m; q = p + d * t;
    a = sofa ? goods(own.y + 0.4) * 0.8 : vec3(0.34, 0.21, 0.11);
  }

  vec3 bulb = vec3(box.x * 0.5, box.y - 0.62, box.z * 0.42);
  vec3 c = a * roomLight(q, n, box, pane, bay, bulb, lamp, w);
  // The lamp itself, if nothing stands in front of it.
  vec3 tb = bulb - p;
  float along = dot(tb, d);
  if (along > 0.0 && along < t) {
    float off = length(tb - d * along);
    c += lamp * (7.0 * smoothstep(0.19, 0.16, off) + 0.05 / (off * off + 0.05));
  }
  return c;
}

// What hangs in the window, and in the last number how much of the room it
// hides. at is from the middle of the window and from its sill.
vec4 curtainAt(vec2 at, float halfW, float tall, vec2 own, vec3 lamp, Wall w) {
  vec3 cloth = vec3(0.66, 0.64, 0.59);
  float hides = 0.0;
  float fold = 0.74 + 0.26 * sin(at.x * 47.0 + 2.5 * sin(at.x * 11.0 + own.x * 40.0) + own.y * 9.0);
  bool dark = max(lamp.r, max(lamp.g, lamp.b)) > 0.0;
  if (own.x < 0.24) {
    return vec4(0.0);
  } else if (own.x < 0.60) {
    // Two of them at the sides, or drawn, which more are once the light is on.
    float gap = dark && own.y < 0.38 ? 0.02 : mix(0.42, 0.88, own.y);
    hides = step(gap, abs(at.x) / halfW);
    cloth = own.y < 0.55 ? cloth : goods(own.x * 5.0 + own.y) * 1.1 + 0.08;
  } else if (own.x < 0.82) {
    // The net half of Germany has in the window.
    float top = own.y < 0.5 ? tall : tall * 0.52;
    hides = step(at.y, top) * (0.50 + 0.28 * fold);
    cloth = vec3(0.78);
  } else {
    // A blind, let down so far.
    float to = tall * mix(0.15, 0.95, own.y);
    hides = step(to, at.y);
    fold = 0.70 + 0.30 * smoothstep(0.0, 0.7, fract(at.y / 0.055));
    cloth = vec3(0.60, 0.60, 0.58);
  }
  vec3 front = w.sky * 0.62 + uSunColour.rgb * (w.lit * max(w.sun.z, 0.0) * 0.72);
  // From behind the lamp shines through it, and turns it the lamp's colour.
  return vec4(cloth * fold * (front + lamp * 0.62), hides);
}

// Is the light of a lamp somewhere in the evening on? Rooms of one flat are
// next to each other, and somebody is watching something in the dark.
vec3 lampOf(vec2 cell, float id, float share) {
  float flat_ = hash12(vec2(floor(cell.x * 0.34), cell.y) + id * 71.0);
  float room = hash12(cell * vec2(1.0, 1.7) + id * 37.0);
  if (uMisc.y <= 0.0) return vec3(0.0);
  float kind = fract(room * 19.7);
  if (flat_ * 0.55 + room * 0.45 > share) {
    if (kind > 0.93) {
      float f = vnoise(vec2(uCamPos.w * 3.1, room * 91.0)) * 0.6 + vnoise(vec2(uCamPos.w * 9.0, room * 13.0)) * 0.4;
      return vec3(0.30, 0.48, 1.0) * (0.02 + 0.07 * f) * uMisc.y;
    }
    return vec3(0.0);
  }
  vec3 tint = kind < 0.62 ? vec3(1.0, 0.72, 0.42) : kind < 0.88 ? vec3(1.0, 0.82, 0.60) : vec3(0.88, 0.94, 1.0);
  return tint * (0.13 + 0.11 * fract(room * 7.9)) * uMisc.y;
}

// The pane: what it mirrors, and what is seen through it. Box windows with
// two panes, one behind the other, send back about a seventh, a single one a
// twelfth. No two hang quite straight, so no two mirror quite the same.
Surface paneOf(vec3 seen, float mirrors, vec2 hang, float wave) {
  Surface s;
  s.albedo = vec3(mirrors) * vec3(0.94, 1.0, 1.03);
  s.metallic = 1.0;
  s.roughness = 0.035;
  s.emissive = seen * (1.0 - mirrors * 1.4) * vec3(0.93, 1.0, 0.96);
  isPane = true;
  vec3 n = vNormal, run = normalize(vec3(-n.z, 0.0, n.x));
  // Old glass was drawn, not floated: it is not flat.
  vec2 bent = wave > 0.0 ? (vec2(vnoise(vUv * 5.1), vnoise(vUv * 5.1 + 31.0)) - 0.5) * wave : vec2(0.0);
  s.normal = normalize(n + run * (hang.x + bent.x) + vec3(0.0, hang.y + bent.y, 0.0));
  return s;
}

// The inside of the opening, or the frame: anything that is not the wall and
// not the glass. The sun does not get to the part of it the wall stands in
// front of, and the passes that throw shadows cannot know that.
Surface trimOf(vec3 colour, vec3 n, float rough, float shaded, Wall w) {
  Surface s;
  s.albedo = colour * (1.0 - 0.72 * shaded * w.lit * step(0.0, w.sun.z)) * (1.0 - 0.25 * shaded);
  s.metallic = 0.0;
  s.roughness = rough;
  s.emissive = vec3(0.0);
  s.normal = n;
  return s;
}

// Goes into an opening from the wall. at is where the ray meets the wall, from
// the middle of the opening and from its foot. If it comes to the side of the
// opening before it is through, that is what there is; else at is moved on to
// where it comes to what is set back in it.
bool reveal(inout vec2 at, float halfW, float tall, float deep, vec3 look, out vec3 side) {
  vec2 on = at + look.xy * (deep / look.z);
  side = vec3(0.0);
  if (abs(on.x) <= halfW && on.y >= 0.0 && on.y <= tall) { at = on; return false; }
  vec2 far = (vec2(look.x > 0.0 ? halfW : -halfW, look.y > 0.0 ? tall : 0.0) - at) / look.xy;
  side = far.x < far.y ? vec3(-sign(look.x), 0.0, 0.0) : vec3(0.0, -sign(look.y), 0.0);
  at += look.xy * min(far.x, far.y);
  return true;
}

// How much of the sun the wall keeps off a place set back in an opening.
float shadedBy(vec2 at, float halfW, float tall, float deep, vec3 sun) {
  if (sun.z <= 0.0) return 0.0;
  vec2 from = at + sun.xy * (deep / max(sun.z, 0.05));
  vec2 out_ = max(abs(from - vec2(0.0, tall * 0.5)) - vec2(halfW, tall * 0.5), 0.0);
  return smoothstep(0.0, 0.03, max(out_.x, out_.y));
}

// ---------------------------------------------------------------------------
// A shop, two bays wide.

// What is on the board: white on dark, or dark on light, and by night the
// letters are lit.
vec3 boardOf(float r) {
  return r < 0.16 ? vec3(0.022, 0.060, 0.036) : r < 0.32 ? vec3(0.030, 0.036, 0.075) : r < 0.46 ? vec3(0.022)
    : r < 0.58 ? vec3(0.26, 0.030, 0.026) : r < 0.70 ? vec3(0.60, 0.57, 0.50) : r < 0.80 ? vec3(0.62, 0.42, 0.05)
    : r < 0.90 ? vec3(0.055, 0.050, 0.046) : vec3(0.10, 0.045, 0.030);
}

// Somebody made of plastic, standing at nought with a hand on the hip, and
// what they have on. The last number says whether there is anything here.
vec4 dummy(vec2 p, float r) {
  float y = p.y, side = abs(p.x);
  bool dress = r > 0.55;
  // How wide they are at this height: hips, waist, shoulders, neck, head.
  float body = y < 0.93 ? mix(dress ? 0.235 : 0.150, 0.165, smoothstep(0.50, 0.93, y))
    : y < 1.13 ? mix(0.165, 0.118, smoothstep(0.93, 1.13, y))
    : y < 1.42 ? mix(0.118, 0.195, smoothstep(1.13, 1.42, y))
    : y < 1.49 ? mix(0.195, 0.045, smoothstep(1.42, 1.49, y)) : 0.0;
  float head = 0.078 * sqrt(max(1.0 - pow((y - 1.655) / 0.115, 2.0), 0.0));
  if (y > 1.49) body = max(head, y < 1.60 ? 0.040 : 0.0);
  float hem = dress ? 0.50 : 0.10;
  bool in_ = side < body && y > hem;
  if (!dress && y < 0.82 && side < 0.014 + 0.03 * (0.82 - y)) in_ = false;
  bool leg = y > 0.03 && y <= hem && abs(side - 0.07) < 0.036;
  // One arm hangs, the other is bent.
  vec2 q = p.x < 0.0 ? vec2(side - 0.205 - 0.05 * (1.40 - y), y) : vec2(side - (y > 1.17 ? 0.20 + 0.50 * (1.40 - y) : 0.315 - 0.62 * (1.17 - y)), y);
  bool arm = abs(q.x) < 0.030 && y < 1.42 && y > (p.x < 0.0 ? 0.86 : 0.97);
  if (!in_ && !leg && !arm) return vec4(0.0);
  vec3 cloth = goods(r) * 1.25 + 0.015, other = goods(fract(r * 5.7 + 0.31)) * 1.1 + 0.015;
  vec3 c = y > 1.47 || leg ? vec3(0.52, 0.49, 0.45) : arm ? (y < 1.0 ? vec3(0.52, 0.49, 0.45) : cloth * 0.85)
    : dress || y > 0.99 ? cloth : other;
  float round_ = in_ ? side / max(body, 0.01) : 0.4;
  return vec4(c * (1.0 - 0.45 * round_ * round_), 1.0);
}

vec3 shopSeen(vec3 p, vec3 d, vec3 box, int sort, vec3 own, vec3 lamp, Wall w) {
  vec3 n, m;
  float t = outOf(p, d, box, n);
  vec3 q = p + d * t;
  vec3 a = sort == 1 ? vec3(0.30, 0.19, 0.12) : sort == 0 ? vec3(0.52, 0.52, 0.50) : paintOf(own.x * 0.8);
  float glow = 0.0;
  if (abs(n.y) < 0.5) {
    vec2 at = vec2(n.z < -0.5 ? q.x : q.z, q.y);
    if (sort == 0 || (sort == 2 && own.y > 0.6)) {
      // Shelves up to the ceiling, and something on every one of them.
      float row = floor(at.y / 0.38), up = fract(at.y / 0.38);
      float size = 0.10 + 0.10 * hash11(row + own.x * 40.0);
      float r = hash12(vec2(floor(at.x / size), row) + own.xy * 23.0);
      if (at.y < 2.3) a = up < 0.10 ? vec3(0.55) : up < 0.62 + 0.26 * r ? goods(r) * 1.3 : vec3(0.07);
    } else if (sort == 1) {
      // A board with what there is on it, and bottles.
      vec2 b = at - vec2(box.x * 0.5, 2.0);
      if (n.z < -0.5 && abs(b.x) < 1.3 && abs(b.y) < 0.42) {
        float line = step(0.55, fract(b.y / 0.12)) * step(hash12(vec2(floor(b.x / 0.07), floor(b.y / 0.12)) + own.x * 9.0), 0.7);
        a = mix(vec3(0.03, 0.035, 0.032), vec3(0.55), line * 0.7);
      } else if (at.y > 1.1 && at.y < 1.5) {
        a = goods(hash12(vec2(floor(at.x / 0.09), 5.0) + own.y * 51.0)) * step(0.25, fract(at.x / 0.09));
      } else if (at.y < 1.0) {
        a *= 0.8 + 0.2 * step(0.06, fract(at.x / 0.16));
      }
    } else if (at.y > 0.85 && at.y < 1.75 && own.z > 0.35) {
      // Clothes on a rail, or a row of mirrors.
      a = sort == 2 ? goods(hash12(vec2(floor(at.x / 0.07), 2.0) + own.x * 77.0)) : vec3(0.30, 0.34, 0.36) * step(0.12, fract(at.x / 1.1));
    }
  } else if (n.y > 0.5) {
    vec2 tile = floor(q.xz / 0.45);
    a = sort == 1 ? mix(vec3(0.20, 0.12, 0.06), vec3(0.32, 0.20, 0.11), hash12(vec2(floor(q.x / 0.13), 1.0)))
      : vec3(0.42, 0.40, 0.37) * (0.85 + 0.15 * hash12(tile));
  } else {
    a = vec3(0.62);
    // What lights it: rows of tubes, or spots.
    vec2 g = fract(q.xz / vec2(1.3, 1.1)) - 0.5;
    glow = sort == 0 ? step(abs(g.y), 0.07) * step(abs(g.x), 0.42) : sort == 1 ? 0.0 : step(length(g * vec2(1.3, 1.1)), 0.075);
  }

  // The counter, across the back.
  float x0 = box.x * (0.12 + 0.3 * own.y);
  float s = meets(p, d, vec3(x0, 0.0, box.z * 0.62), vec3(x0 + box.x * 0.48, 1.06, box.z * 0.62 + 0.6), m);
  if (s < t) { t = s; n = m; q = p + d * t; a = sort == 1 ? vec3(0.16, 0.09, 0.05) : vec3(0.36, 0.34, 0.31); glow = 0.0; }
  if (sort == 1) {
    // Tables, one by the window for two.
    for (int k = 0; k < 2; k++) {
      float x1 = box.x * (0.14 + 0.44 * float(k)) + own.z * 0.5;
      s = meets(p, d, vec3(x1, 0.71, 0.55), vec3(x1 + 0.8, 0.76, 1.25), m);
      if (s < t) { t = s; n = m; q = p + d * t; a = vec3(0.40, 0.27, 0.15); glow = 0.0; }
      s = meets(p, d, vec3(x1 + 0.36, 0.0, 0.86), vec3(x1 + 0.44, 0.71, 0.94), m);
      if (s < t) { t = s; n = m; q = p + d * t; a = vec3(0.04); glow = 0.0; }
    }
  }

  // What stands in the window itself, cut out of cardboard half a metre in.
  float z = 0.50, f = (z - p.z) / d.z;
  if (f < t) {
    vec2 at = p.xy + d.xy * f;
    if (sort == 2 && own.y <= 0.6) {
      float each = 1.15, k = floor(at.x / each);
      float r = hash12(vec2(k, 7.0) + own.x * 61.0);
      vec4 who = r > 0.25 ? dummy(vec2(at.x - (k + 0.5) * each - (r - 0.6) * 0.3, at.y - 0.12), fract(r * 9.1)) : vec4(0.0);
      if (who.a > 0.5) { t = f; n = vec3(0.0, 0.0, -1.0); q = p + d * t; glow = 0.0; a = who.rgb; }
    } else if (sort != 1) {
      // Crates of it, piled up to the knee, or books on a step.
      float size = sort == 0 ? 0.42 : 0.26;
      float k = floor(at.x / size), r = hash12(vec2(k, 3.0) + own.x * 33.0);
      float high = (sort == 3 ? 0.35 : 0.55) + 0.45 * r;
      if (at.y < high && r > 0.12) {
        t = f; n = vec3(0.0, 0.0, -1.0); q = p + d * t; glow = 0.0;
        a = goods(r) * (0.65 + 0.7 * hash12(floor(at * 14.0) + k)) * step(0.05, fract(at.x / size));
      }
    }
  }

  vec3 e = lamp * (0.80 + 0.35 * max(n.y, 0.0) - 0.25 * max(-n.z, 0.0) * step(1.0, q.z)) * (1.0 - 0.25 * q.z / box.z)
    + w.sky * (0.30 / (1.0 + q.z * q.z * 0.6) + 0.03);
  if (w.lit > 0.01 && w.sun.z > 0.03) {
    vec2 at = q.xy + w.sun.xy * (q.z / w.sun.z);
    float in_ = step(0.3, at.x) * step(at.x, box.x - 0.3) * step(0.45, at.y) * step(at.y, 2.8);
    e += uSunColour.rgb * (0.75 * in_ * w.lit * max(dot(n, vec3(w.sun.xy, -w.sun.z)), 0.0));
  }
  vec3 c = a * e + lamp * 9.0 * glow;
  if (sort == 1) {
    // Three lamps on long cords over the tables.
    for (int k = 0; k < 3; k++) {
      vec3 tb = vec3(box.x * (0.2 + 0.3 * float(k)), 2.05, 1.3) - p;
      float along = dot(tb, d);
      if (along > 0.0 && along < t) {
        float off = length(tb - d * along);
        c += lamp * vec3(1.0, 0.72, 0.42) * (9.0 * smoothstep(0.13, 0.10, off) + 0.05 / (off * off + 0.05));
      }
    }
  }
  return c;
}

// The storey at the street. x runs along the wall, h is up from the street.
Surface shopFront(vec3 wall, float rough, float x, float h, float bay, float id, Wall w) {
  w.lit = w.px < 0.30 && w.sun.z > 0.0 ? shadowFactor(vWorld, w.sun.z, vViewDist) : 0.0;
  float wide = bay * 2.0, k = floor(x / wide), X = x - k * wide;
  vec3 own = vec3(hash12(vec2(k + 0.37, id * 91.7)), hash12(vec2(k + 5.11, id * 53.1)), hash12(vec2(k + 9.73, id * 17.9)));
  int sort = int(own.x * 3.999);
  vec3 more = fract(own * vec3(17.3, 23.1, 11.7));
  bool open_ = more.x < 0.72;
  Surface s = trimOf(wall, w.bent, rough, 0.0, w);
  const float PIER = 0.30, TOP = 2.86;
  float mid = X - wide * 0.5, halfW = wide * 0.5 - PIER;

  if (bare < 2 && h > 2.98 && h < 3.72 && abs(mid) < halfW + 0.06) {
    // The board. Letters stand out from it a little, so the light catches them.
    vec3 back = boardOf(more.y), ink = dot(back, vec3(0.33)) > 0.25 ? vec3(0.03, 0.03, 0.035)
      : more.z < 0.55 ? vec3(0.78, 0.76, 0.70) : more.z < 0.8 ? vec3(0.80, 0.55, 0.12) : vec3(0.70, 0.10, 0.07);
    float way = dot(w.run, cross(vec3(0.0, 1.0, 0.0), vNormal)) > 0.0 ? 1.0 : -1.0;
    int word = sort * 8 + int(own.y * 7.999);
    // A cell of the picture is eight times as wide as it is high.
    vec2 at = vec2(mid * way / 4.96 + 0.5, (h - 3.04) / 0.62);
    float ink_ = 0.0;
    if (at.x > 0.0 && at.x < 1.0 && at.y > 0.0 && at.y < 1.0) {
      vec2 cell = vec2(float(word % ${SIGN_COLS}), float(word / ${SIGN_COLS}));
      vec2 size = vec2(way / 4.96, -1.0 / 0.62) / vec2(${SIGN_COLS}.0, ${SIGN_ROWS}.0);
      ink_ = textureGrad(uSigns, (cell + vec2(at.x, 1.0 - at.y)) / vec2(${SIGN_COLS}.0, ${SIGN_ROWS}.0),
        w.step_.xy * size, w.step_.zw * size).r;
    }
    float edge = smoothstep(0.0, 0.03, min(min(h - 2.98, 3.72 - h), halfW + 0.06 - abs(mid)));
    s.albedo = mix(back * (0.7 + 0.3 * edge), ink, ink_);
    s.roughness = 0.42;
    float on = uMisc.y * step(more.x, 0.80);
    s.emissive = on * (ink * ink_ * 0.75 + back * 0.10);
    return s;
  }
  if (h > TOP || abs(mid) > halfW) return s;

  vec2 at = vec2(mid, h);
  vec3 side;
  if (h < 0.0) return s;
  if (!gl_FrontFacing) { if (h > 0.46) discard; return s; }
  if (w.px < 0.22 && reveal(at, halfW, TOP, 0.24, w.look, side)) {
    vec3 n = side.x != 0.0 ? w.run * side.x : side;
    return trimOf(wall * 0.92, n, rough, 0.6, w);
  }
  // A door at one end, glass in the rest, a low wall under that.
  bool left = own.z < 0.5;
  float doorAt = left ? -halfW + 0.56 : halfW - 0.56;
  bool inDoor = abs(at.x - doorAt) < 0.56;
  float glassMid = left ? 0.56 : -0.56, glassHalf = halfW - 0.56;
  float parts = glassHalf > 1.7 ? 2.0 : 1.0;
  vec3 frame = more.y < 0.4 ? vec3(0.045, 0.047, 0.050) : more.y < 0.62 ? vec3(0.030, 0.075, 0.050)
    : more.y < 0.82 ? vec3(0.16, 0.085, 0.040) : vec3(0.50, 0.50, 0.48);
  float shaded = shadedBy(at, halfW, TOP, 0.24, w.sun);
  bool bar;
  if (inDoor) {
    float dx = abs(at.x - doorAt);
    bar = dx > 0.47 || at.y < 0.12 || abs(at.y - 2.18) < 0.05 || at.y > TOP - 0.07;
    // The handle, a bar as long as an arm.
    if (abs(at.x - doorAt - (left ? 0.36 : -0.36)) < 0.018 && at.y > 0.75 && at.y < 1.45) {
      return trimOf(vec3(0.55), vNormal, 0.3, shaded, w);
    }
  } else {
    float gx = (at.x - glassMid + glassHalf) / (2.0 * glassHalf) * parts;
    float edge = min(fract(gx), 1.0 - fract(gx)) * 2.0 * glassHalf / parts;
    if (at.y < 0.46) return trimOf(mix(wall * 0.55, frame, 0.5), vNormal, 0.6, shaded, w);
    bar = edge < 0.045 || at.y < 0.53 || at.y > TOP - 0.07;
  }
  if (bar) return trimOf(frame, vNormal, 0.45, shaded, w);
  // The glass of a shop is the first to go, and it goes all at once.
  if (bare > 0) discard;

  // Shops keep their lights on by day as well. It is only that nobody sees.
  vec3 tint = sort == 1 ? vec3(1.0, 0.70, 0.40) : sort == 0 ? vec3(0.92, 1.0, 1.0) : vec3(1.0, 0.86, 0.68);
  vec3 lamp = tint * (open_ ? mix(0.05, 0.26 + 0.10 * more.z, uMisc.y) : 0.012 * uMisc.y);
  vec3 seen;
  float fine = 1.0 - smoothstep(0.10, 0.30, w.px);
  if (fine > 0.0) {
    seen = shopSeen(vec3(at.x + wide * 0.5, at.y, 0.0), w.look, vec3(wide, 3.15, 6.5), sort, own, lamp, w);
  }
  vec3 mean = lamp * vec3(0.30, 0.28, 0.25) + w.sky * 0.03;
  return paneOf(fine > 0.0 ? mix(mean, seen, fine) : mean, 0.085, (vec2(own.y, own.z) - 0.5) * 0.006, 0.0);
}

// The storey at the street of a house nobody sells anything in: a door every
// few bays. Says whether this is it.
bool houseDoor(float x, float h, float bay, float id, vec3 wall, float rough, Wall w, out Surface s) {
  float every = bay * 5.0, k = floor(x / every);
  float mid = x - (k + 0.5) * every;
  const float HALF = 0.78, TOP = 2.75;
  s = trimOf(wall, w.bent, rough, 0.0, w);
  if (h < 0.0 || h > TOP + 0.14 || abs(mid) > HALF + 0.14 || !gl_FrontFacing) return false;
  w.lit = w.px < 0.30 && w.sun.z > 0.0 ? shadowFactor(vWorld, w.sun.z, vViewDist) : 0.0;
  if (abs(mid) > HALF || h > TOP) { s.albedo = mix(wall, vec3(0.52, 0.50, 0.46), 0.6); return true; }
  vec2 at = vec2(mid, h);
  vec3 side;
  if (reveal(at, HALF, TOP, 0.30, w.look, side)) {
    s = trimOf(wall * 0.85, side.x != 0.0 ? w.run * side.x : side, rough, 0.6, w);
    return true;
  }
  float r = hash12(vec2(k, id * 43.0));
  vec3 wood = r < 0.35 ? vec3(0.10, 0.045, 0.022) : r < 0.6 ? vec3(0.022, 0.060, 0.038) : r < 0.8 ? vec3(0.055, 0.075, 0.095) : vec3(0.16, 0.10, 0.055);
  float shaded = shadedBy(at, HALF, TOP, 0.30, w.sun);
  float half_ = abs(at.x);                          // from the middle, where the two wings meet
  vec2 leaf = vec2(abs(half_ - 0.40), abs(at.y - 1.52));
  bool glass = (leaf.x < 0.20 && leaf.y < 0.42) || (at.y > 2.28 && at.y < 2.66 && half_ < 0.70);
  if (glass && bare > 0) discard;
  if (glass) {
    // The stairs behind it, with a light on a timer.
    float on = step(0.45, hash12(vec2(k + floor(uCamPos.w / 47.0), id * 7.0)));
    vec3 hall = vec3(1.0, 0.78, 0.50) * (0.09 * on * uMisc.y) + w.sky * 0.04;
    s = paneOf(hall * (0.6 + 0.4 * at.y / TOP), 0.085, vec2(0.0), 0.02);
    return true;
  }
  float panel = smoothstep(0.0, 0.025, abs(max(leaf.x - 0.27, abs(at.y - 0.55) - 0.36)));
  float seam = smoothstep(0.004, 0.014, half_) * smoothstep(0.0, 0.03, abs(at.y - 2.2));
  s = trimOf(wood * mix(0.55, 1.0, panel * seam), vNormal, 0.42, shaded, w);
  if (length(at - vec2(0.09, 1.05)) < 0.032) { s.albedo = vec3(0.60, 0.44, 0.16); s.metallic = 1.0; s.roughness = 0.25; }
  return true;
}

// ---------------------------------------------------------------------------
// And the whole of it.

Surface facade(vec3 base, int wallKind) {
  float seedF = float(vSeed >> 6u);
  float rnd = hash11(seedF * 7.31 + float(vSeed & 63u) * 1.13 + 0.5);
  // Which house this is. There is no number for that in what is drawn, but
  // hardly two in a street have the colour, the height and the storeys alike.
  float id = hash12(vec2(float(vSeed) + 0.5, vHeight * 3.1 + float(vLevels)));
  bool mon = (vFlags & FLAG_LANDMARK) != 0u;
  float total = max(vHeight, 3.0), levels = max(float(vLevels), 1.0);
  // What stands on the street is carried on a little below it.
  // A piece that has come off cannot be asked where it is: it was written
  // down on it when it was cut.
  bool street = (vFlags & FLAG_WRECK) != 0u ? (vFlags & 1u) != 0u : vUv.y - vWorld.y > 0.35;
  float x = vUv.x, y = vUv.y - (street ? ${SKIRT} : 0.0);

  // --- the wall itself -----------------------------------------------------
  int wallLayer = wallKind == 1 ? ${SL.stone} : wallKind == 2 ? ${SL.brick} : ${SL.plaster};
  float wallMap = wallKind == 1 ? ${SS.stone.toFixed(2)} : wallKind == 2 ? ${SS.brick.toFixed(2)} : ${SS.plaster.toFixed(2)};
  Grain wg = grainAt(wallLayer, vUv, wallMap, wallKind == 2 ? 0.8 : 0.6);
  vec3 wall = base;
  float rough = 0.86;
  if (wallKind == 1) {
    vec2 p = vUv / 0.82;
    p.x += floor(p.y) * 0.5;
    vec2 f = fract(p);
    float line = smoothstep(0.0, 0.05, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
    wall = base * (0.92 + 0.14 * hash12(floor(p)));
    wall = mix(wall * 0.70, wall, line);
    rough = 0.84;
  } else if (wallKind == 2) {
    vec2 p = vUv / vec2(0.24, 0.083);
    p.x += floor(p.y) * 0.5;
    vec2 f = fract(p);
    float line = smoothstep(0.0, 0.14, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
    float fine = detailFadeUv(0.10);
    wall = base * mix(1.0, 0.86 + 0.28 * hash12(floor(p)), fine);
    wall = mix(wall, mix(base * 0.55 + vec3(0.06), wall, line), fine);
    rough = 0.92;
  } else if (wallKind == 3) {
    wall = base * mix(0.9, 1.0, smoothstep(0.0, 0.035, abs(fract(vUv.y / 1.2) - 0.5) * 1.2));
    rough = 0.9;
  } else {
    wall = base * (1.0 - fbm(vec2(x * 0.5, y * 0.5) + seedF * 3.0) * 0.14);
  }
  if (bare == 2) { wall = base; rough = 0.92; }
  wall *= wg.albedo * (0.88 + 0.12 * wg.ao);
  // Where the street splashes it, and where nothing washes it under the eaves.
  if (street) wall *= mix(0.72, 1.0, smoothstep(0.0, 1.3, y + (wg.albedo - 1.0) * 0.6));
  float shade = 0.72 + 0.28 * vAo;
  vec3 bent = bend(vNormal, wg.slope);
  // The pavement is a plate a hand above the road with nothing under its
  // edge, and through that crack you see the wall behind it go on down. So
  // down there it is a kerb: grey stones, a joint every metre.
  if (street && y < 0.0) {
    wall = vec3(0.225, 0.222, 0.215) * (0.86 + 0.28 * hash11(floor(x) + seedF)) * mix(0.55, 1.0, smoothstep(0.0, 0.03 + fwidth(x), 0.5 - abs(fract(x) - 0.5)));
    rough = 0.72;
    bent = vNormal;
  }

  Wall w = wallHere();
  w.bent = bent;
  Surface s = trimOf(wall * shade, bent, rough, 0.0, w);

  // --- what kind of house it is --------------------------------------------
  float bay = mon ? mix(5.0, 7.0, rnd) : mix(2.5, 3.6, rnd);
  // The old ones have tall windows with a moulding round them, the ones from
  // after the war wide ones without.
  bool old = !mon && wallKind != 3 && id < 0.64;
  bool house = !mon && street && total > 5.0;
  // Shops are where there are flats over them, and seldom in an old front of
  // stone, which here is a bank or a ministry.
  bool shops = house && total > 9.5 && fract(id * 7.7) < (wallKind == 1 ? 0.25 : 0.58);
  float foot = house ? min(${SHOP_STOREY}, total * 0.6) : 0.0;
  float storey = house && levels > 1.5 ? clamp((total - foot) / (levels - 1.0), 2.6, 4.6)
    : clamp(total / levels, mon ? 4.5 : 2.7, mon ? 60.0 : 5.0);

  // Too far off to make out a window: the wall, and the share of it that is
  // glass, and by night the share of that that is lit.
  float halfW = (mon ? mix(0.085, 0.130, hash11(seedF * 3.7 + 1.9)) : old ? mix(0.17, 0.215, fract(id * 31.0)) : mix(0.24, 0.36, fract(id * 31.0))) * bay;
  float tall = (mon ? mix(0.44, 0.60, hash11(seedF * 5.1 + 2.3)) : old ? mix(0.52, 0.60, fract(id * 13.0)) : mix(0.40, 0.48, fract(id * 13.0))) * storey;
  float sill = mon ? 0.22 * storey : old ? mix(0.24, 0.28, fract(id * 5.0)) * storey : 0.30 * storey;
  // In between it is one or the other, by chance and another one each frame,
  // which the looking back puts together.
  float resolved = 1.0 - smoothstep(0.55, 1.7, w.px);
  float chance = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * mod(uNext.w, 64.0), vec2(0.06711056, 0.00583715))));
  float share = 2.0 * halfW * tall / (bay * storey);
  vec3 meanLamp = vec3(1.0, 0.76, 0.48) * (0.055 * 0.40 * uMisc.y);
  if (resolved <= chance) {
    s.albedo = mix(s.albedo, vec3(0.05), share);
    s.roughness = mix(rough, 0.45, share);
    s.emissive = meanLamp * share;
    s.normal = vNormal;
    return s;
  }

  if (house && y < foot) {
    if (shops) return shopFront(wall * shade, rough, x, y, bay, id, w);
    Surface d;
    if (houseDoor(x, y, bay, id, wall * shade, rough, w, d)) return d;
    // A flat on the ground floor, its sill above the heads of who walks by.
    storey = foot; sill = 1.25; tall = min(tall, foot - 1.25 - 0.75);
  }
  float up = house ? y - (y < foot ? 0.0 : foot) : y;
  float row = floor(up / storey) + (house && y >= foot ? 1.0 : 0.0);
  float col = floor(x / bay);
  vec2 at = vec2((fract(x / bay) - 0.5) * bay, fract(up / storey) * storey - sill);
  // None over the last cornice, and none cut off by the roof.
  bool there = y + storey - (at.y + sill) < total + 0.30 && y > 0.0;
  // Not behind the door of the house.
  if (house && y < foot && abs(x - (floor(x / (bay * 5.0)) + 0.5) * bay * 5.0) < 0.78 + 0.14 + halfW) there = false;

  float reach = halfW;
  if (mon && at.y > tall * 0.74) {
    float t = clamp((at.y - tall * 0.74) / (tall * 0.26), 0.0, 1.0);
    reach = halfW * sqrt(max(1.0 - t * t, 0.0));
  }
  bool inside_ = there && abs(at.x) < reach && at.y > 0.0 && at.y < tall;
  // From behind it is a hole, and what one sees through it is the street.
  if (!gl_FrontFacing) { if (inside_) discard; return s; }
  if (!inside_) {
    vec3 c = s.albedo;
    if (bare == 2) {
      // A window board, and a radiator under it.
      if (there && abs(at.x) < halfW + 0.05 && at.y < 0.0 && at.y > -0.05) c = vec3(0.60, 0.58, 0.54);
      else if (there && abs(at.x) < halfW * 0.86 && at.y < -0.14 && at.y > -0.74) c = vec3(0.52, 0.51, 0.47) * (abs(fract(at.x / 0.055) - 0.5) > 0.32 ? 0.5 : 1.0);
      s.albedo = c;
      return s;
    }
    if (there && w.px < 0.12) {
      // Round an old window a moulding, over it a ledge, under it a sill, and
      // under that what the rain has carried off it.
      vec2 off = vec2(abs(at.x) - halfW, max(-at.y, at.y - tall));
      float round_ = max(off.x, off.y);
      if (old && round_ < 0.15) c = mix(c, vec3(0.56, 0.54, 0.49), 0.42) * (round_ < 0.02 ? 0.72 : round_ > 0.13 ? 0.80 : 1.0);
      if (old && at.y > tall + 0.15 && at.y < tall + 0.30 && off.x < 0.24) c = mix(c, vec3(0.58, 0.56, 0.51), 0.5) * (at.y < tall + 0.18 ? 0.55 : 1.05);
      if (at.y < 0.0 && at.y > -0.07 && off.x < 0.08) c = mix(c, vec3(0.50, 0.49, 0.46), 0.6) * (at.y < -0.055 ? 0.6 : 1.12);
      float run = smoothstep(-1.1, -0.08, at.y) * step(at.y, -0.07) * smoothstep(0.10, 0.0, abs(abs(at.x) - halfW));
      c *= 1.0 - 0.26 * run * vnoise(vec2(x * 19.0, col));
    }
    // A band between the storeys of an old house.
    if (old && up > 0.0 && y > foot - 0.01) {
      float band = fract(up / storey) * storey;
      if (band < 0.13) c *= band < 0.03 ? 0.62 : 1.08;
    }
    s.albedo = c;
    return s;
  }

  // --- a window ------------------------------------------------------------
  vec2 cell = vec2(col, row);
  vec3 own = vec3(hash12(cell + id * 17.0), hash12(cell * 1.31 + id * 29.0 + 4.0), hash12(cell * 0.77 + id * 41.0 + 9.0));
  float deep = mon ? 0.35 : old ? 0.17 : 0.11;
  w.lit = w.px < 0.30 && w.sun.z > 0.0 ? shadowFactor(vWorld, w.sun.z, vViewDist) : 0.0;
  vec3 side;
  if (bare == 2) deep = 0.26;
  if (w.px < 0.10 && !(mon && at.y > tall * 0.70) && reveal(at, halfW, tall, deep, w.look, side)) {
    vec3 n = side.x != 0.0 ? w.run * side.x : side;
    vec3 c = side.y > 0.5 ? vec3(0.42, 0.42, 0.41) : mix(wall, vec3(0.60, 0.58, 0.54), 0.35);
    return trimOf(c * shade, n, 0.8, side.y > 0.5 ? 0.3 : 0.6, w);
  }
  float shaded = shadedBy(at, halfW, tall, deep, w.sun);
  // Two wings under a light, or on the wide ones a bar or two.
  vec3 paint = mon ? vec3(0.16, 0.12, 0.08) : fract(id * 19.0) < 0.70 ? vec3(0.66, 0.65, 0.62)
    : fract(id * 19.0) < 0.86 ? vec3(0.17, 0.095, 0.050) : vec3(0.075, 0.080, 0.086);
  float cross_ = old ? tall * 0.66 : tall * 2.0;
  float parts = old || mon ? 2.0 : halfW > 0.95 ? 3.0 : 2.0;
  float gx = (at.x / halfW * 0.5 + 0.5) * parts;
  float edge = min(fract(gx), 1.0 - fract(gx)) * 2.0 * halfW / parts;
  float rim = min(halfW - abs(at.x), min(at.y, tall - at.y));
  float thick = max(0.032, w.px * 0.35);
  // Glass near a blast is gone, but for what sticks in the frame, and the
  // frame of one in two of what came down with its wall.
  float splinter = 0.05 + 0.20 * vnoise(at * 6.5 + own.xy * 43.0);
  bool out_ = bare > 0 || shattered > 0.12 + 0.55 * own.y;
  if (bare == 1 && own.x < 0.5) discard;
  if (rim < 0.055 || edge < thick || abs(at.y - cross_) < thick * 1.2) {
    vec3 n = normalize(vNormal + w.run * clamp((edge - 0.018) * 9.0, -0.3, 0.3) * step(0.055, rim));
    return trimOf(paint, n, 0.5, shaded, w);
  }

  if (bare > 0) discard;

  vec3 lamp = lampOf(cell, id, mon ? 0.55 : 0.40) * (out_ ? 0.0 : 1.0);
  vec3 seen = lamp * 0.30 + w.sky * 0.022;
  float fine = 1.0 - smoothstep(0.07, 0.22, w.px);
  if (fine > 0.0) {
    // A room has one window or two.
    float two = mon ? 1.0 : hash12(vec2(floor(col * 0.5), row) + id * 3.0) < 0.42 ? 2.0 : 1.0;
    float first = two > 1.5 ? floor(col * 0.5) * 2.0 : col;
    if (two > 1.5) {
      vec2 room = vec2(first, row);
      lamp = lampOf(room, id, 0.40) * (out_ ? 0.0 : 1.0);
      own.z = hash12(room * 0.77 + id * 41.0 + 9.0);
    }
    vec3 box = vec3(bay * two, storey - 0.28, mon ? 9.0 : 3.6 + 1.6 * own.z);
    vec3 rm = vec3(hash12(vec2(first, row) * 1.9 + id * 7.0), hash12(vec2(first, row) * 2.3 + id * 11.0), own.z);
    vec4 pane = vec4((col - first + 0.5) * bay, sill, halfW, tall);
    vec3 from = vec3(pane.x + at.x, sill + at.y, 0.0);
    vec3 room = roomSeen(from, w.look, box, pane, bay, rm, lamp, w);
    // The cloth hangs a hand behind the glass.
    vec4 cloth = curtainAt(at + w.look.xy * (0.09 / w.look.z), halfW, tall, own.xy, lamp, w);
    seen = mix(seen, mix(room, cloth.rgb, cloth.a), fine);
  }
  if (out_ && min(rim, edge) - 0.05 > splinter) {
    s = trimOf(vec3(0.0), vNormal, 1.0, 0.0, w);
    s.emissive = seen * 0.8;
    isPane = true;
    return s;
  }
  float mirrors = old ? 0.15 : 0.13;
  return paneOf(seen, mirrors, (own.yz - 0.5) * (old ? 0.022 : 0.010), old ? 0.030 : 0.0);
}

// A window of a landmark, which is a real opening with a real pane in it: only
// what is behind that is still to do, a hall as high as they were built.
Surface hallWindow() {
  Wall w = wallHere();
  vec2 cell = floor(vUv / 16.0), at = vUv - cell * 16.0 - vec2(8.0, 0.0);
  float id = hash12(vec2(float(vSeed & 63u) + 0.5, 7.3));
  vec3 own = vec3(hash12(cell + id * 17.0), hash12(cell * 1.31 + id * 29.0 + 4.0), hash12(cell * 0.77 + id * 41.0 + 9.0));
  if (bare > 0) discard;
  bool out_ = shattered > 0.12 + 0.55 * own.y;
  vec3 lamp = lampOf(cell, id, 0.55) * (out_ ? 0.0 : 1.0);
  vec3 seen = lamp * 0.30 + w.sky * 0.022;
  float fine = 1.0 - smoothstep(0.07, 0.22, w.px);
  if (fine > 0.0) {
    w.lit = w.sun.z > 0.0 ? shadowFactor(vWorld, w.sun.z, vViewDist) : 0.0;
    seen = mix(seen, roomSeen(vec3(3.6 + at.x, 0.8 + at.y, 0.0), w.look, vec3(7.2, 6.4, 9.0), vec4(3.6, 0.8, 0.8, 3.0), 7.2, own, lamp, w), fine);
  }
  if (out_ && 0.05 + 0.20 * vnoise(at * 6.5 + own.xy * 43.0) < 0.17) {
    Surface s = trimOf(vec3(0.0), vNormal, 1.0, 0.0, w);
    s.emissive = seen * 0.8;
    isPane = true;
    return barred(s, cell, at);
  }
  return barred(paneOf(seen, 0.14, (own.yz - 0.5) * 0.014, 0.016), cell, at);
}

// A wall of glass: floors with a ceiling full of lights, seen from below, and
// between them the edge of the floor. The pane is coated and keeps the sun
// out, so it sends back twice what a window does.
Surface glassPanel() {
  if (ownWindow()) return hallWindow();
  Surface s;
  vec2 p = vec2(vUv.x / 1.5, vUv.y / 3.4), f = fract(p);
  Wall w = wallHere();
  if (bare > 0 && min(f.x, 1.0 - f.x) > 0.04 && min(f.y, 1.0 - f.y) > 0.03) discard;
  float edge = min(min(f.x, 1.0 - f.x) * 1.5, min(f.y, 1.0 - f.y) * 3.4);
  s.metallic = 0.0; s.emissive = vec3(0.0); s.normal = vNormal;
  // Small things of glass, lanterns and shelters, have no floors in them.
  bool tower = (vFlags & FLAG_NO_WINDOWS) == 0u && vHeight > 6.0 && gl_FrontFacing && abs(vNormal.y) < 0.4;
  float mull = smoothstep(0.02, 0.035 + w.px, edge);
  if (!tower) {
    s.albedo = mix(vec3(0.20, 0.21, 0.22), vec3(0.030, 0.044, 0.054), mull);
    s.emissive = vec3(1.0, 0.86, 0.64) * 1.6 * step(0.6, hash12(floor(p))) * uMisc.y * mull;
    s.roughness = mix(0.5, 0.08, mull);
    s.metallic = 0.25 * mull;
    return s;
  }
  float id = hash12(vec2(float(vSeed) + 0.5, vHeight * 3.1));
  vec2 pane = floor(p);
  float office = floor(pane.x / 4.0), lit = hash12(vec2(office, pane.y) + id * 23.0);
  float half_ = hash12(vec2(pane.y, id * 9.0));
  vec3 lamp = vec3(0.93, 0.97, 1.0) * mix(0.03, step(lit, 0.18 + 0.45 * half_) * 0.17, uMisc.y);
  vec3 seen = lamp * 0.35 + w.sky * 0.02;
  float fine = 1.0 - smoothstep(0.12, 0.45, w.px);
  if (fine > 0.0) {
    vec3 box = vec3(6.0, 3.05, 7.0), n;
    vec3 from = vec3(vUv.x - office * 6.0, f.y * 3.4, 0.0);
    vec3 c = vec3(0.0);
    if (from.y < box.y) {
      float t = outOf(from, w.look, box, n);
      vec3 q = from + w.look * t, a = n.y > 0.5 ? vec3(0.16, 0.17, 0.19) : n.y < -0.5 ? vec3(0.66) : vec3(0.56, 0.57, 0.56);
      vec2 g = fract(q.xz / vec2(1.5, 2.2)) - 0.5;
      float tube = n.y < -0.5 ? step(abs(g.x), 0.40) * step(abs(g.y), 0.045) : 0.0;
      vec3 m;
      for (int k = 0; k < 2; k++) {
        float x1 = 0.6 + 2.9 * float(k) + lit;
        float d = meets(from, w.look, vec3(x1, 0.68, 0.7), vec3(x1 + 1.6, 0.73, 1.5), m);
        if (d < t) { t = d; q = from + w.look * t; n = m; a = vec3(0.50, 0.48, 0.44); tube = 0.0; }
        d = meets(from, w.look, vec3(x1 + 0.5, 0.80, 1.15), vec3(x1 + 1.1, 1.16, 1.19), m);
        if (d < t) { t = d; q = from + w.look * t; n = m; a = vec3(0.03); tube = 0.0; }
      }
      c = a * (lamp * (0.9 - 0.3 * q.z / box.z) + w.sky * (0.40 / (1.0 + q.z * q.z * 0.5) + 0.03)) + lamp * 7.0 * tube;
    }
    seen = mix(seen, c, fine);
  }
  // The edge of the floor, behind the same glass.
  if (f.y > 0.90) seen = w.sky * 0.03;
  vec2 hang = (vec2(hash12(pane + id * 5.0), hash12(pane + id * 13.0)) - 0.5) * 0.010;
  s = paneOf(seen, 0.22, hang, 0.0);
  s.albedo *= vec3(0.86, 0.96, 1.06);
  if (mull < 0.5) { s.albedo = vec3(0.16, 0.17, 0.18); s.metallic = 0.0; s.roughness = 0.4; s.emissive = vec3(0.0); s.normal = vNormal; }
  return s;
}
`;
