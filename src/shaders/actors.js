import { VERSION, CAMERA_BLOCK, NOISE, FOG, SHADOW, LAMPS } from './common.js';
import { GBUFFER_OUT, SOFT_DEPTH } from './gbuffer.js';

// Drones are one generated mesh drawn instanced, with a per instance transform
// packed into two vec4s: position and yaw, then tilt, roll, hit flash and state.

export const DRONE_VS = `${VERSION}
precision highp float;
${CAMERA_BLOCK}
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aInfo;     // x part id, y rotor phase weight
layout(location = 5) in vec4 iPosYaw;   // xyz world position, w yaw
layout(location = 6) in vec4 iState;    // x tilt, y roll, z hit flash, w rotor angle
// A vehicle's damage, which only vehicles send: how far each side is pushed
// in (nose, tail, left, right), then what has broken as bits, half its
// length and width, and how many rounds have gone into each side, four bits
// a side. Anything else reads nought from both.
layout(location = 7) in vec4 iDent;
layout(location = 8) in vec4 iWreck;

out vec3 vWorld;
out vec3 vNormal;
flat out float vPart;
flat out float vFlash;
out float vViewDist;
out vec2 vScuff;

mat3 rotY(float a) {
  float c = cos(a), s = sin(a);
  return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
}
mat3 rotX(float a) {
  float c = cos(a), s = sin(a);
  return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c);
}
mat3 rotZ(float a) {
  float c = cos(a), s = sin(a);
  return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0);
}

void main() {
  vec3 p = aPos;
  // Rotor discs spin about their own centre before the body transform. Only
  // part three does: the same shader draws soldiers and the things you throw,
  // and none of those have rotors.
  if (aInfo.x > 2.5 && aInfo.x < 3.5) {
    vec3 hub = vec3(sign(p.x) * 0.62, p.y, sign(p.z) * 0.62);
    p = hub + rotY(iState.w * (sign(p.x) * sign(p.z) > 0.0 ? 1.0 : -1.0)) * (p - hub);
  }
  // The helicopter's blades. Its mesh is built with the mast on the origin,
  // so the main rotor turns about the origin; the tail rotor turns about its
  // own hub at the end of the boom, faster, on its side.
  if (aInfo.x > 36.5 && aInfo.x < 37.5) p = rotY(iState.w) * p;
  if (aInfo.x > 37.5 && aInfo.x < 38.5) {
    vec3 hub = vec3(p.x, 2.75, 6.3);
    p = hub + rotX(iState.w * 2.3) * (p - hub);
  }
  // A fighter's wheels: down while the channel says two, folded up into the
  // belly otherwise.
  if (aInfo.x > 43.5 && aInfo.x < 44.5 && iState.w < 1.5) p = vec3(p.x * 0.5, -0.2, p.z);
  // A tank's turret, parts 45 to 47: turned about the turret ring by the
  // angle the instance carries, then drawn as the olive, the gun and the
  // dark metal it is made of.
  vec3 nrm = aNormal;
  float part = aInfo.x;
  if (part > 44.5 && part < 47.5) {
    mat3 t = rotY(iState.w);
    vec3 ring = vec3(0.0, 0.0, 0.3);
    p = ring + t * (p - ring);
    nrm = t * nrm;
    part = part < 45.5 ? 31.0 : (part < 46.5 ? 8.0 : 2.0);
  }
  // A city car's paint, one of six by the rotor channel, which a car has no
  // other use for.
  if (part > 89.5 && part < 90.5) part = 90.0 + clamp(floor(iState.w + 0.5), 0.0, 5.0);
  // A traffic light's three lamps, parts 101 to 103, lit by what the
  // instance says it shows: 0 red, 1 red and amber, 2 green, 3 amber, 4 dark.
  if (part > 100.5 && part < 103.5) {
    int st = int(iState.w + 0.5);
    bool lit = (part < 101.5 && (st == 0 || st == 1))
      || (part > 101.5 && part < 102.5 && (st == 1 || st == 3))
      || (part > 102.5 && st == 2);
    if (lit) part += 3.0;
  }
  // A cover in the road: red hot and hissing before it goes, a black hole
  // where it was after.
  if (part > 106.5 && part < 107.5) {
    int st = int(iState.w + 0.5);
    if (st == 2) part = 108.0;
    else if (st == 3) part = 109.0;
  }
  // A camp's three switches, in the rotor channel: taken, radio down, alarm.
  if (part > 63.5 && part < 72.5) {
    int st = int(iState.w + 0.5);
    if ((st & 2) != 0 && part > 66.5 && part < 69.5) p = vec3(6.5, -0.5, -5.0);
    if ((st & 1) != 0 && part > 70.5 && part < 71.5) part = 73.0;
    if ((st & 4) != 0 && part > 71.5) part = 74.0;
  }
  // The camp's alarm box: gone once it is broken, its lamp lit while the
  // alarm sounds.
  if (part > 84.5 && part < 86.5) {
    int st = int(iState.w + 0.5);
    if ((st & 8) != 0) p = vec3(-6.2, -0.5, -3.3);
    else if ((st & 4) != 0 && part > 85.5) part = 87.0;
  }
  // A nest: dead, it slumps and its heart goes dark; awake, the heart beats.
  if (part > 74.5 && part < 77.5) {
    int st = int(iState.w + 0.5);
    if ((st & 1) != 0) {
      p.y *= 0.3;
      if (part > 76.5) part = 78.0;
    } else if ((st & 2) != 0 && part > 76.5) {
      part = 79.0;
      p *= 1.0 + 0.08 * max(0.0, sin(uCamPos.w * 7.0));
    }
  }
  // A power box: crackling blue before it goes, its lamp blinking red while a
  // trap is set, burnt black once it has gone.
  if (part > 109.5 && part < 111.5) {
    int st = int(iState.w + 0.5);
    if (st == 1) part = 112.0;
    else if (st == 3) part = 113.0;
    else if (st == 2 && part > 110.5) part = 114.0;
  }
  // An ATM's screen: lit, throwing cash, or dead.
  if (part > 115.5 && part < 116.5) {
    int st = int(iState.w + 0.5);
    if (st == 1) part = 117.0;
    else if (st == 2) part = 118.0;
  }
  // A road blocker sinks into the road by as much as it is not up.
  if (part > 118.5 && part < 120.5) p.y -= (1.0 - clamp(iState.w, 0.0, 1.0)) * 0.96;
  // A shelter brought down: the glass gone, the roof and the awning tipped
  // down onto one end, the frame leaning, and the lit poster dark.
  if (part > 124.5 && part < 133.5 && iState.w > 0.5) {
    if (part > 126.5 && part < 127.5) p = vec3(0.0, -50.0, 0.0);
    else if ((part > 125.5 && part < 126.5) || part > 132.5) p.y = 0.35 + (p.x + 2.4) * 0.32 + (p.y - 2.4) * 0.3;
    else if (part > 124.5 && part < 125.5 && p.y > 0.6) p.x += (p.y - 0.6) * 0.35;
    if (part > 129.5 && part < 130.5) part = 126.0;
  }
  // A vehicle's damage. Each side goes in by as much as it has taken, most
  // at its edge and nothing past a third of the way across, with a wobble
  // from the corner's own position so a dented panel is not a flat panel
  // moved; the nose and the tail sag as they go. The glass, the lights and
  // the bumpers go by what has broken.
  vScuff = vec2(0.0);
  if (iWreck.y > 0.5) {
    float hl = iWreck.y, hw = iWreck.z;
    int bits = int(iWreck.x + 0.5);
    // Which pane, by the way it faces and which half it is in, before
    // anything moves: the windscreen is laminated and crazes in its frame,
    // the rest are toughened and go.
    if (part > 23.5 && part < 24.5) {
      int pane = abs(aNormal.z) > abs(aNormal.x) ? (aPos.z < 0.0 ? 1 : 2) : (aPos.x < 0.0 ? 4 : 8);
      if ((bits & pane) != 0) {
        if (pane == 1) part = 124.0;
        else part = -1.0;
      }
    }
    if (part > 33.5 && part < 34.5 && (bits & 16) != 0) part = 2.0;
    if (part > 98.5 && part < 99.5 && (bits & 32) != 0) part = 2.0;
    if (part > 121.5 && part < 122.5) part = (bits & 64) != 0 ? -1.0 : 2.0;
    if (part > 122.5 && part < 123.5) part = (bits & 128) != 0 ? -1.0 : 2.0;
    float fz = clamp(-aPos.z / hl, -1.0, 1.0), fx = clamp(aPos.x / hw, -1.0, 1.0);
    float wF = smoothstep(0.3, 1.0, fz), wB = smoothstep(0.3, 1.0, -fz);
    float wL = smoothstep(0.35, 1.0, -fx), wR = smoothstep(0.35, 1.0, fx);
    float seed = fract(iPosYaw.x * 0.37 + iPosYaw.z * 0.11) * 7.0;
    float wob = 0.6 + 0.8 * fract(sin(dot(floor(aPos * 2.7) + seed, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    vec3 push = vec3(0.0, -(iDent.x * wF + iDent.y * wB) * 0.25,
      (iDent.x * wF - iDent.y * wB) * hl * 0.26);
    push.x = (iDent.z * wL - iDent.w * wR) * hw * 0.42;
    p += push * wob;
    float here = iDent.x * wF + iDent.y * wB + iDent.z * wL + iDent.w * wR;
    // The rounds in each side, four bits a side, as a share of fifteen.
    float packed = iWreck.w;
    float hF = mod(packed, 16.0), hB = mod(floor(packed / 16.0), 16.0);
    float hLft = mod(floor(packed / 256.0), 16.0), hRt = floor(packed / 4096.0);
    float holes = (hF * wF + hB * wB + hLft * wL + hRt * wR) / 15.0;
    vScuff = vec2(clamp(here, 0.0, 1.0), clamp(holes * 1.6, 0.0, 1.0));
    nrm = normalize(nrm + (vec3(wob, 1.7 - wob, wob * 0.7) - 0.85) * here * 0.9);
    // Gone: folded away under the road where nobody sees it.
    if (part < 0.0) { p = vec3(0.0, -50.0, 0.0); part = 2.0; }
  }
  mat3 body = rotY(-iPosYaw.w) * rotZ(iState.y) * rotX(iState.x);
  vec3 world = body * p + iPosYaw.xyz;
  vWorld = world;
  vNormal = normalize(body * nrm);
  vPart = part;
  vFlash = iState.z;
  vViewDist = length(world - uCamPos.xyz);
  gl_Position = uViewProj * vec4(world, 1.0);
}
`;

const bodyFS = (charred) => `${VERSION}
precision highp float;
${CAMERA_BLOCK}
${NOISE}
${SHADOW}
${FOG}
${LAMPS}
in vec3 vWorld;
in vec3 vNormal;
flat in float vPart;
flat in float vFlash;
in float vViewDist;
${GBUFFER_OUT}
${charred}

void main() {
  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) n = -n;
  vec3 albedo;
  vec3 emissive = vec3(0.0);
  float rough = 0.45;
  float metal = 0.55;

  if (vPart < 0.5) {
    // Hull: dark anodised shell with a panel line or two.
    float panel = smoothstep(0.0, 0.02, abs(fract(vWorld.y * 6.0) - 0.5) * 0.4);
    albedo = vec3(0.055, 0.060, 0.070) * (0.7 + 0.5 * panel);
  } else if (vPart < 1.5) {
    // The core, which is the thing worth aiming at.
    albedo = vec3(0.02);
    float pulse = 0.62 + 0.38 * sin(uCamPos.w * 6.0 + vWorld.x);
    emissive = vec3(1.0, 0.24, 0.12) * 5.2 * pulse;
    rough = 0.1;
  } else if (vPart < 2.5) {
    // Arms.
    albedo = vec3(0.085, 0.090, 0.100);
    rough = 0.38;
  } else if (vPart < 3.5) {
    // Rotor discs: a thin blurred ring rather than modelled blades.
    albedo = vec3(0.13, 0.14, 0.16);
    rough = 0.7;
    metal = 0.2;
  } else if (vPart < 4.5) {
    // Soldier cloth. Field grey, matte, with a little variation so a squad
    // does not look like one object drawn six times.
    float v = hash11(floor(vWorld.x * 0.7) + floor(vWorld.z * 0.7) * 31.0);
    albedo = vec3(0.085, 0.092, 0.078) * (0.85 + 0.3 * v);
    rough = 0.92;
    metal = 0.02;
  } else if (vPart < 5.5) {
    // Helmet and visor.
    albedo = vec3(0.035, 0.038, 0.040);
    rough = 0.35;
    metal = 0.3;
    // The visor catches the sun, which is what picks them out of a street.
    emissive = vec3(0.9, 0.22, 0.12) * 0.7;
  } else if (vPart < 6.5) {
    // Webbing, boots, pouches.
    albedo = vec3(0.045, 0.043, 0.038);
    rough = 0.95;
    metal = 0.05;
  } else if (vPart < 7.5) {
    // The rifle they carry.
    albedo = vec3(0.05, 0.052, 0.058);
    rough = 0.4;
    metal = 0.7;
  } else if (vPart < 8.5) {
    // Ordnance steel: rocket bodies, grenade shells.
    albedo = vec3(0.07, 0.078, 0.062);
    rough = 0.5;
    metal = 0.6;
  } else if (vPart < 9.5) {
    // Plastic explosive, with the detonator light blinking on top of it.
    albedo = vec3(0.68, 0.66, 0.60);
    rough = 0.85;
    metal = 0.02;
    float blink = step(0.5, fract(uCamPos.w * 1.6));
    emissive = vec3(1.0, 0.1, 0.06) * 3.0 * blink;
  } else if (vPart < 10.5) {
    // A banana.
    albedo = vec3(0.86, 0.72, 0.13);
    rough = 0.6;
    metal = 0.05;
  } else if (vPart < 11.5) {
    // Energy: a plasma bolt or a dart in flight. Its own light source, so it
    // reads at a hundred metres against a grey street.
    albedo = vec3(0.02);
    float pulse = 0.75 + 0.25 * sin(uCamPos.w * 22.0 + vWorld.x * 3.0);
    emissive = vec3(0.25, 0.8, 1.0) * 3.2 * pulse;
    rough = 0.1;
    metal = 0.0;
  } else if (vPart < 12.5) {
    // The pad a pickup stands on: a scuffed steel plate, no light of its own.
    albedo = vec3(0.10, 0.105, 0.115);
    rough = 0.55;
    metal = 0.6;
  } else if (vPart < 17.5) {
    // The five pickups. Each has its own colour and each throbs, because the
    // one thing they all have to do is be seen down a street.
    vec3 tint = vec3(1.0);
    float force = 3.0;
    // The tints are deliberately near zero in two channels. An emissive that is
    // bright in all three comes out of the tone map white, whatever colour it
    // started as, and five white shapes in a street tell you nothing.
    if (vPart < 13.5) {
      tint = vec3(1.0, 0.46, 0.05);            // ammunition, amber on olive
      albedo = vec3(0.13, 0.15, 0.08);
      force = 1.5;
    } else if (vPart < 14.5) {
      tint = vec3(1.0, 0.045, 0.03);           // the medical cross
      albedo = vec3(0.30, 0.04, 0.035);
      force = 3.4;
    } else if (vPart < 15.5) {
      tint = vec3(0.045, 0.22, 1.0);           // quad damage
      albedo = vec3(0.02, 0.04, 0.18);
      force = 4.2;
    } else if (vPart < 16.5) {
      tint = vec3(1.0, 0.62, 0.02);            // ultrashield
      albedo = vec3(0.18, 0.13, 0.03);
      force = 3.6;
    } else {
      tint = vec3(0.10, 1.0, 0.22);            // overload
      albedo = vec3(0.03, 0.15, 0.05);
      force = 3.6;
    }
    float pulse = 0.68 + 0.32 * sin(uCamPos.w * 3.4 + vPart);
    emissive = tint * force * pulse;
    rough = 0.25;
    metal = 0.2;
  } else if (vPart < 18.5) {
    // A hazard stripe. Painted, not lit: the band round a warhead reads from
    // the colour and the contrast, and a bomb that glows looks like a toy.
    float band = step(0.5, fract((vWorld.x + vWorld.y + vWorld.z) * 2.2));
    albedo = mix(vec3(0.52, 0.30, 0.03), vec3(0.06, 0.06, 0.07), band);
    rough = 0.6;
    metal = 0.15;
  } else if (vPart < 19.5) {
    // Flesh. Dark, wet and not very red, because blood on a dull street at
    // four in the afternoon is nearly black and the bright version looks
    // like paint.
    float v = hash11(floor(vWorld.x * 9.0) + floor(vWorld.z * 9.0) * 17.0);
    albedo = vec3(0.19, 0.030, 0.028) * (0.7 + 0.6 * v);
    rough = 0.32;
    metal = 0.0;
  } else if (vPart < 20.5) {
    // Bone and torn webbing, the pale pieces, so a burst of gibs is not one
    // uniform colour.
    albedo = vec3(0.56, 0.52, 0.45);
    rough = 0.8;
    metal = 0.02;
  } else if (vPart < 21.5) {
    // Broken render and concrete, off a building that came down.
    float v = hash11(floor(vWorld.x * 3.0) + floor(vWorld.z * 3.0) * 23.0);
    albedo = vec3(0.30, 0.285, 0.262) * (0.6 + 0.7 * v);
    rough = 0.96;
    metal = 0.0;
  } else if (vPart < 22.5) {
    // Brick out of the same wall.
    float v = hash11(floor(vWorld.x * 3.0) + floor(vWorld.y * 7.0));
    albedo = vec3(0.26, 0.115, 0.082) * (0.7 + 0.6 * v);
    rough = 0.93;
    metal = 0.0;
  } else if (vPart < 23.5) {
    // Bone. Only ever visible on somebody who has been burnt down to it, and
    // the charring above takes it the rest of the way to black.
    albedo = vec3(0.50, 0.47, 0.41);
    rough = 0.72;
    metal = 0.0;
  } else if (vPart < 26.5) {
    // Glass, in a windscreen or a canopy. Dark and sharp, with the sky in it.
    // This runs to 26 rather than to the end of the list because a machine
    // reads its skull and its rifle out of 25 and 26 and everything that is
    // not a machine has always had them as glass.
    albedo = vec3(0.022, 0.030, 0.038);
    rough = 0.06;
    metal = 0.85;
  } else if (vPart < 27.5) {
    // S-Bahn red. The lower half of a Berlin carriage, which has been this
    // colour since the twenties.
    albedo = vec3(0.34, 0.055, 0.045);
    rough = 0.52;
    metal = 0.05;
  } else if (vPart < 28.5) {
    // And the ochre above the waist.
    albedo = vec3(0.56, 0.38, 0.09);
    rough = 0.55;
    metal = 0.05;
  } else if (vPart > 29.5 && vPart < 30.5) {
    // The void cannon's green, in its cell and in the ball it fires. Brighter
    // and slower to pulse than plasma, because there is a lot more of it.
    albedo = vec3(0.02);
    // Kept low in red and blue for the same reason as blast plasma's orange:
    // at nine times over, the tonemapper had it white from across a square.
    float pulse = 0.75 + 0.25 * sin(uCamPos.w * 9.0 + vWorld.y * 2.0);
    float face = abs(dot(n, normalize(uCamPos.xyz - vWorld)));
    emissive = mix(vec3(0.0, 1.7, 0.05), vec3(0.3, 3.0, 0.2), face * face) * pulse;
    rough = 0.1;
    metal = 0.0;
  } else if (vPart > 30.5 && vPart < 31.5) {
    // Olive drab, on the jeep and the tank: flat paint with the dust of the
    // street in it, lighter on top where the sun has had it.
    float v = vnoise(vWorld.xz * 1.7 + vWorld.y) * 0.25;
    albedo = vec3(0.20, 0.215, 0.13) * (0.85 + v + 0.12 * max(n.y, 0.0));
    rough = 0.78;
    metal = 0.08;
  } else if (vPart > 31.5 && vPart < 32.5) {
    // Tyres and track pads: rubber, nearly black, no shine.
    albedo = vec3(0.028, 0.027, 0.026);
    rough = 0.95;
    metal = 0.0;
  } else if (vPart > 32.5 && vPart < 33.5) {
    // The air superiority grey a fighter is painted, with the panel lines.
    float panel = smoothstep(0.0, 0.03, abs(fract(vWorld.z * 0.9) - 0.5));
    albedo = vec3(0.30, 0.32, 0.35) * (0.86 + 0.14 * panel);
    rough = 0.48;
    metal = 0.3;
  } else if (vPart > 33.5 && vPart < 34.5) {
    // Headlights.
    albedo = vec3(0.6);
    emissive = vec3(1.0, 0.93, 0.78) * 2.2;
    rough = 0.2;
  } else if (vPart > 34.5 && vPart < 35.5) {
    // The afterburner: orange in the middle of the nozzle.
    albedo = vec3(0.02);
    float flick = 0.8 + 0.2 * sin(uCamPos.w * 40.0);
    emissive = vec3(1.0, 0.45, 0.12) * 6.0 * flick;
    rough = 0.2;
    metal = 0.0;
  } else if (vPart > 35.5 && vPart < 36.5) {
    // The gunship's dark green.
    float v = vnoise(vWorld.xz * 2.1 + vWorld.y) * 0.2;
    albedo = vec3(0.10, 0.125, 0.095) * (0.9 + v);
    rough = 0.62;
    metal = 0.15;
  } else if (vPart > 36.5 && vPart < 38.5) {
    // Rotor blades.
    albedo = vec3(0.045, 0.047, 0.05);
    rough = 0.55;
    metal = 0.3;
  } else if (vPart > 38.5 && vPart < 39.5) {
    // Wheel hubs and road wheels, a shade lighter than the hull round them.
    albedo = vec3(0.15, 0.155, 0.12);
    rough = 0.6;
    metal = 0.35;
  } else if (vPart > 49.5 && vPart < 62.5) {
    // Mech paint. Ten liveries for yours, one per chassis, then theirs, then
    // the two trims. Flat military paint with a little wear on the edges the
    // light catches.
    int k = int(vPart + 0.5) - 50;
    vec3 c = vec3(0.30, 0.33, 0.37);                     // Warden, steel blue
    if (k == 1) c = vec3(0.34, 0.24, 0.14);              // Bruin, bear brown
    else if (k == 2) c = vec3(0.62, 0.63, 0.62);         // Heron, pale grey
    else if (k == 3) c = vec3(0.55, 0.45, 0.28);         // Lynx, sand
    else if (k == 4) c = vec3(0.24, 0.27, 0.16);         // Bastion, olive
    else if (k == 5) c = vec3(0.10, 0.10, 0.10);         // Hornet, black
    else if (k == 6) c = vec3(0.36, 0.09, 0.07);         // Colossus, oxblood
    else if (k == 7) c = vec3(0.11, 0.30, 0.30);         // Mantis, teal
    else if (k == 8) c = vec3(0.62, 0.30, 0.08);         // Ram, signal orange
    else if (k == 9) c = vec3(0.075, 0.07, 0.095);       // Wraith, dark violet
    else if (k == 10) c = vec3(0.11, 0.115, 0.125);      // theirs: gunmetal
    else if (k == 11) c = vec3(0.70, 0.56, 0.10);        // your trim: yellow
    else if (k == 12) c = vec3(0.55, 0.04, 0.03);        // their trim: red
    float wear = vnoise(vWorld.xz * 2.3 + vWorld.y * 1.7);
    albedo = c * (0.82 + 0.3 * wear);
    rough = k == 9 ? 0.85 : 0.6;
    metal = 0.25;
    if (k == 12) emissive = vec3(0.35, 0.02, 0.01);
  } else if (vPart > 43.5 && vPart < 44.5) {
    // Undercarriage legs and wheels.
    albedo = vec3(0.12, 0.125, 0.13);
    rough = 0.5;
    metal = 0.5;
  } else if (vPart > 39.5 && vPart < 42.5) {
    // A demon: hide, horn and eyes. Which demon is in the machine channel:
    // nought for the floating one, two the ghoul, three the brute, four the
    // tyrant, whose cracks have fire in them.
    int kind = int(vMachine + 0.5);
    float v = vnoise(vWorld.xz * 4.0 + vWorld.y * 3.0);
    float vein = smoothstep(0.66, 0.71, vnoise(vec2(vWorld.x + vWorld.z, vWorld.y) * 9.0))
      * smoothstep(0.35, 0.6, vnoise(vec2(vWorld.x - vWorld.z, vWorld.y) * 2.0));
    rough = 0.7;
    metal = 0.05;
    bool ceph = kind == 5 || kind == 6;
    if (vPart < 40.5) {
      vec3 hide = kind == 3 ? vec3(0.50, 0.16, 0.14)
        : (kind == 4 ? vec3(0.07, 0.05, 0.045)
        : (kind == 2 ? vec3(0.30, 0.17, 0.09)
        // Theirs: a dark shell, blue black for the grunt, grey for the
        // stalker, with light running in the seams.
        : (kind == 5 ? vec3(0.06, 0.07, 0.09)
        : (kind == 6 ? vec3(0.16, 0.17, 0.19) : vec3(0.42, 0.10, 0.07)))));
      albedo = hide * (0.75 + 0.45 * v);
      if (kind == 4) emissive = vec3(2.6, 0.55, 0.05) * vein;
      else if (ceph) {
        emissive = (kind == 5 ? vec3(0.25, 1.4, 2.4) : vec3(1.6, 0.4, 2.2)) * vein;
        metal = 0.55;
        rough = 0.35;
      }
      else albedo *= 1.0 - 0.35 * vein;
    } else if (vPart < 41.5) {
      albedo = vec3(0.10, 0.085, 0.07) * (0.8 + 0.3 * v);
      rough = 0.4;
      metal = 0.1;
    } else {
      albedo = vec3(0.05);
      emissive = kind == 0 ? vec3(3.2, 1.6, 0.1)
        : (kind == 5 ? vec3(0.6, 2.6, 3.6) : (kind == 6 ? vec3(3.6, 0.5, 2.4) : vec3(3.4, 1.2, 0.05)));
      rough = 0.2;
    }
    // Reeling: it glows from inside, which is the cue to finish it.
    emissive += vec3(1.4, 0.55, 0.08) * vStun * (0.6 + 0.4 * sin(uCamPos.w * 12.0));
  } else if (vPart > 89.5 && vPart < 99.5) {
    // The city's traffic: six car paints (white, black, silver, blue, red
    // and the ivory of a Berlin taxi), the bus's yellow, its dark skirt, its
    // lit destination board, and red tail lights on both.
    int k = int(vPart + 0.5);
    rough = 0.32; metal = 0.45;
    albedo = vec3(0.5);
    if (k == 90) albedo = vec3(0.72, 0.73, 0.74);
    else if (k == 91) albedo = vec3(0.025, 0.026, 0.03);
    else if (k == 92) albedo = vec3(0.36, 0.37, 0.39);
    else if (k == 99) { albedo = vec3(0.2, 0.01, 0.01); emissive = vec3(0.9, 0.04, 0.02); rough = 0.3; }
    else if (k == 93) albedo = vec3(0.05, 0.09, 0.2);
    else if (k == 94) albedo = vec3(0.42, 0.05, 0.04);
    else if (k == 95) albedo = vec3(0.78, 0.72, 0.56);
    else if (k == 96) { albedo = vec3(0.86, 0.66, 0.05); rough = 0.4; metal = 0.25; }
    else if (k == 97) { albedo = vec3(0.04, 0.04, 0.045); rough = 0.7; metal = 0.2; }
    else if (k == 98) { albedo = vec3(0.1); emissive = vec3(1.6, 0.9, 0.1); rough = 0.3; }
  } else if (vPart > 109.5 && vPart < 120.5) {
    // The phone's street furniture. A power box in grey green with a green
    // lamp; crackling blue before it goes; burnt black after; its lamp red
    // and blinking while a trap is set. An ATM in brushed steel with its
    // screen lit, green and flickering while it throws its notes, dead once
    // empty. A road blocker in grey steel with a red reflective band.
    int k = int(vPart + 0.5);
    rough = 0.5; metal = 0.5;
    if (k == 110) albedo = vec3(0.16, 0.19, 0.17);
    else if (k == 111) { albedo = vec3(0.02, 0.1, 0.03); emissive = vec3(0.1, 1.2, 0.2); rough = 0.2; }
    else if (k == 112) {
      float c = step(0.5, fract(sin(uCamPos.w * 53.0 + vWorld.y * 9.0) * 43758.5));
      albedo = vec3(0.12, 0.14, 0.16);
      emissive = vec3(0.5, 0.75, 1.8) * (0.4 + c * 1.6);
    }
    else if (k == 113) { albedo = vec3(0.015); rough = 1.0; metal = 0.0; }
    else if (k == 114) {
      albedo = vec3(0.2, 0.01, 0.01);
      emissive = vec3(3.0, 0.1, 0.05) * step(0.5, fract(uCamPos.w * 2.0));
      rough = 0.2;
    }
    else if (k == 115) { albedo = vec3(0.3, 0.31, 0.33); rough = 0.35; metal = 0.8; }
    else if (k == 116) { albedo = vec3(0.02, 0.04, 0.08); emissive = vec3(0.25, 0.6, 1.4); rough = 0.15; metal = 0.0; }
    else if (k == 117) {
      albedo = vec3(0.02, 0.08, 0.03);
      emissive = vec3(0.3, 2.2, 0.5) * (0.6 + 0.4 * sin(uCamPos.w * 18.0));
      rough = 0.15; metal = 0.0;
    }
    else if (k == 118) { albedo = vec3(0.01); rough = 0.3; metal = 0.0; }
    else if (k == 119) albedo = vec3(0.18, 0.18, 0.19);
    else { albedo = vec3(0.5, 0.04, 0.03); emissive = vec3(0.6, 0.03, 0.02); rough = 0.3; metal = 0.1; }
  } else if (vPart > 124.5 && vPart < 133.5) {
    // A shelter: the steel frame and bench, the roof, the glass, the stop's
    // yellow disc and green H, the poster lit from inside (more at night),
    // a kiosk's green paint and its red and white awning.
    int k = int(vPart + 0.5);
    rough = 0.5; metal = 0.3;
    if (k == 125) { albedo = vec3(0.19, 0.2, 0.21); metal = 0.75; rough = 0.35; }
    else if (k == 126) { albedo = vec3(0.1, 0.105, 0.11); rough = 0.6; }
    else if (k == 127) { albedo = vec3(0.04, 0.055, 0.065); rough = 0.04; metal = 0.9; }
    else if (k == 128) { albedo = vec3(0.86, 0.68, 0.04); emissive = vec3(0.12, 0.09, 0.0); rough = 0.4; metal = 0.1; }
    else if (k == 129) { albedo = vec3(0.02, 0.32, 0.12); rough = 0.4; metal = 0.1; }
    else if (k == 130) { albedo = vec3(0.55, 0.55, 0.5); emissive = vec3(1.1, 1.05, 0.9) * (0.25 + uMisc.y * 1.3); rough = 0.2; metal = 0.0; }
    else if (k == 131) { albedo = vec3(0.16, 0.34, 0.22); rough = 0.55; metal = 0.1; }
    else {
      float stripe = step(0.5, fract((vWorld.x + vWorld.z) * 1.6));
      albedo = mix(vec3(0.62, 0.05, 0.04), vec3(0.85, 0.84, 0.8), stripe);
      rough = 0.8; metal = 0.0;
    }
  } else if (vPart > 123.5 && vPart < 124.5) {
    // A windscreen that has been hit: laminated, so it stays in its frame,
    // crazed white round where it was struck and in long cracks out from
    // there, with the film between the sheets holding it together.
    vec2 q = vWorld.xz * 3.1 + vWorld.y * 2.3;
    vec3 c = cells(q);
    float crack = 1.0 - smoothstep(0.0, 0.06, c.y);
    albedo = mix(vec3(0.05, 0.06, 0.07), vec3(0.62, 0.66, 0.7), crack * 0.9 + 0.12);
    rough = mix(0.08, 0.6, crack);
    metal = 0.3;
  } else if (vPart > 120.5 && vPart < 121.5) {
    // The combo rifle's ball: violet, and never still.
    albedo = vec3(0.02);
    float pulse = 0.75 + 0.25 * sin(uCamPos.w * 14.0 + vWorld.y * 5.0);
    emissive = vec3(1.1, 0.35, 2.4) * pulse;
    rough = 0.1;
    metal = 0.0;
  } else if (vPart > 106.5 && vPart < 109.5) {
    // The cover: cast iron with a raised grid you can see, red hot about to
    // go, and a hole once it has.
    int k = int(vPart + 0.5);
    float grid = step(0.5, fract(vWorld.x * 5.0)) * step(0.5, fract(vWorld.z * 5.0));
    albedo = vec3(0.075, 0.07, 0.066) * (0.8 + 0.5 * grid);
    rough = 0.55; metal = 0.75;
    if (k == 108) {
      albedo = vec3(0.12, 0.03, 0.01);
      emissive = vec3(2.6, 0.45, 0.04) * (0.6 + 0.4 * sin(uCamPos.w * 22.0));
    } else if (k == 109) {
      albedo = vec3(0.008); rough = 1.0; metal = 0.0;
    }
  } else if (vPart > 99.5 && vPart < 106.5) {
    // A traffic light: the mast and the housing near black, three lamps
    // dark, and lit. The tonemapper keeps a colour only if the other
    // channels stay low, so each lit one is carried by its ratio.
    int k = int(vPart + 0.5);
    rough = 0.55; metal = 0.3;
    albedo = vec3(0.045, 0.048, 0.05);
    if (k == 101) { albedo = vec3(0.1, 0.02, 0.02); rough = 0.2; }
    else if (k == 102) { albedo = vec3(0.1, 0.07, 0.02); rough = 0.2; }
    else if (k == 103) { albedo = vec3(0.02, 0.08, 0.05); rough = 0.2; }
    else if (k == 104) { albedo = vec3(0.3, 0.02, 0.01); emissive = vec3(4.2, 0.1, 0.03); rough = 0.2; }
    else if (k == 105) { albedo = vec3(0.3, 0.16, 0.01); emissive = vec3(3.8, 1.25, 0.03); rough = 0.2; }
    else if (k == 106) { albedo = vec3(0.02, 0.3, 0.14); emissive = vec3(0.08, 3.4, 1.1); rough = 0.2; }
  } else if (vPart > 84.5 && vPart < 87.5) {
    // A camp's alarm box: yellow and black, a red lamp, the lamp lit and
    // flashing while the alarm sounds.
    int k = int(vPart + 0.5);
    rough = 0.5; metal = 0.4;
    if (k == 85) {
      float stripe = step(0.5, fract((vWorld.x + vWorld.y + vWorld.z) * 4.0));
      albedo = mix(vec3(0.62, 0.48, 0.04), vec3(0.03), stripe * step(vWorld.y - floor(vWorld.y), 0.25));
    } else if (k == 86) {
      albedo = vec3(0.35, 0.03, 0.02);
      emissive = vec3(0.4, 0.02, 0.01);
    } else {
      albedo = vec3(0.1, 0.01, 0.01);
      emissive = vec3(4.5, 0.1, 0.03) * step(0.5, fract(uCamPos.w * 3.0));
    }
  } else if (vPart > 79.5 && vPart < 84.5) {
    // The Warlord: near black hide with fire in its cracks, horn, the iron
    // bolted to it, and the heart and eyes, which are what to shoot.
    int k = int(vPart + 0.5);
    float v = vnoise(vWorld.xz * 1.6 + vWorld.y * 1.3);
    float crack = smoothstep(0.72, 0.76, vnoise(vec2(vWorld.x + vWorld.z, vWorld.y) * 7.0))
      * smoothstep(0.45, 0.7, vnoise(vec2(vWorld.x - vWorld.z, vWorld.y) * 1.3));
    rough = 0.72;
    metal = 0.05;
    if (k == 80) {
      albedo = vec3(0.075, 0.045, 0.038) * (0.7 + 0.5 * v);
      emissive = vec3(1.7, 0.3, 0.03) * crack * (0.75 + 0.25 * sin(uCamPos.w * 1.7 + vWorld.y));
    } else if (k == 81) {
      albedo = vec3(0.16, 0.13, 0.10) * (0.8 + 0.3 * v);
      rough = 0.45;
    } else if (k == 83) {
      float band = smoothstep(0.0, 0.03, abs(fract(vWorld.y * 2.5) - 0.5) * 0.3);
      albedo = vec3(0.06, 0.058, 0.055) * (0.75 + 0.35 * band + 0.2 * v);
      rough = 0.5;
      metal = 0.8;
    } else {
      albedo = vec3(0.08, 0.01, 0.005);
      float rate = k == 84 ? 9.0 : 4.0;
      float pulse = 0.6 + 0.4 * sin(uCamPos.w * rate);
      emissive = (k == 84 ? vec3(5.4, 0.55, 0.04) : vec3(4.0, 0.45, 0.04)) * pulse;
      rough = 0.2;
    }
  } else if (vPart > 74.5 && vPart < 79.5) {
    // A nest: flesh with red running in it, bone, and the heart.
    int k = int(vPart + 0.5);
    float v = vnoise(vWorld.xz * 2.3 + vWorld.y * 1.9);
    float vein = smoothstep(0.62, 0.7, vnoise(vWorld.xz * 6.0 + vWorld.y * 4.0));
    rough = 0.55;
    metal = 0.02;
    if (k == 75) {
      albedo = vec3(0.30, 0.06, 0.05) * (0.7 + 0.5 * v);
      emissive = vec3(1.4, 0.08, 0.02) * vein * (0.6 + 0.4 * sin(uCamPos.w * 2.0));
    } else if (k == 76) {
      albedo = vec3(0.58, 0.52, 0.42) * (0.8 + 0.3 * v);
      rough = 0.6;
    } else if (k == 77) {
      albedo = vec3(0.1, 0.01, 0.01);
      emissive = vec3(2.6, 0.32, 0.04) * (0.7 + 0.3 * sin(uCamPos.w * 2.5));
    } else if (k == 78) {
      albedo = vec3(0.07, 0.03, 0.025);
      rough = 0.9;
    } else {
      albedo = vec3(0.1, 0.01, 0.01);
      emissive = vec3(4.2, 0.5, 0.05) * (0.55 + 0.45 * sin(uCamPos.w * 7.0));
    }
  } else if (vPart > 63.5 && vPart < 74.5) {
    // A camp. Sandbags, canvas, crates, the radio and its mast, poles, the
    // flag in their red or, once the camp is yours, in blue, and the siren.
    int k = int(vPart + 0.5);
    float v = vnoise(vWorld.xz * 3.1 + vWorld.y * 2.3);
    rough = 0.9;
    metal = 0.02;
    if (k == 64) albedo = vec3(0.40, 0.35, 0.24) * (0.8 + 0.35 * v);
    else if (k == 65) albedo = vec3(0.20, 0.22, 0.14) * (0.85 + 0.3 * v);
    else if (k == 66) {
      float plank = smoothstep(0.42, 0.5, abs(fract(vWorld.y * 3.0 + vWorld.x * 0.2) - 0.5));
      albedo = vec3(0.34, 0.23, 0.12) * (0.75 + 0.3 * v) * (1.0 - 0.35 * plank);
    } else if (k == 67) {
      albedo = vec3(0.10, 0.12, 0.085);
      emissive = vec3(0.1, 0.9, 0.25) * 0.5 * step(0.55, fract(vWorld.y * 9.0));
      rough = 0.6; metal = 0.3;
    } else if (k == 68 || k == 70) {
      albedo = vec3(0.30, 0.31, 0.32);
      rough = 0.45; metal = 0.7;
    } else if (k == 69) {
      albedo = vec3(0.05);
      emissive = vec3(3.0, 0.08, 0.04) * step(0.5, fract(uCamPos.w * 0.9));
    } else if (k == 71) {
      albedo = vec3(0.55, 0.05, 0.04) * (0.85 + 0.3 * v);
    } else if (k == 73) {
      albedo = vec3(0.06, 0.20, 0.62) * (0.85 + 0.3 * v);
    } else if (k == 72) {
      albedo = vec3(0.30, 0.20, 0.05);
      emissive = vec3(0.35, 0.18, 0.02);
      rough = 0.4;
    } else {
      // The siren while the alarm is on: a red that turns, which is what a
      // rotating beacon looks like from a hundred metres.
      albedo = vec3(0.1, 0.01, 0.01);
      float turn = 0.5 + 0.5 * sin(uCamPos.w * 9.0 + atan(vNormal.z, vNormal.x) * 1.0);
      emissive = vec3(4.0, 0.12, 0.04) * (0.25 + 0.75 * turn);
      rough = 0.3;
    }
  } else if (vPart > 47.5 && vPart < 48.5) {
    // Blast plasma: the hard kind, which does not bounce and does ten times
    // the harm, and burns a very bright orange rather than cyan so you know
    // which one is coming down on you.
    albedo = vec3(0.02);
    // The tonemapper turns anything this bright white unless the green and
    // blue stay low, so the colour is carried by the ratio rather than the
    // level: an orange rim and a hotter, yellower heart where it faces you.
    float pulse = 0.85 + 0.15 * sin(uCamPos.w * 30.0 + vWorld.y * 4.0);
    float face = abs(dot(n, normalize(uCamPos.xyz - vWorld)));
    emissive = mix(vec3(3.4, 0.38, 0.0), vec3(5.0, 0.75, 0.0), face * face) * pulse;
    rough = 0.1;
    metal = 0.0;
  } else {
    // Glass, in a windscreen or a canopy. Dark and sharp, with the sky in it.
    albedo = vec3(0.022, 0.030, 0.038);
    rough = 0.06;
    metal = 0.85;
  }

  // Somebody who lives here, in the clothes he left the house in. The cloth
  // and the boots take a colour of their own, four coats picked per person
  // out of the fraction the instance carries, so a pavement with a dozen
  // people on it is not a squad in uniform. Everything else about the figure
  // is the same figure, which is the whole reason they cost one draw call.
  if (vCivil > 0.5 && vPart > 3.5 && vPart < 6.5) {
    float who = fract(vCivil);
    vec3 coat = vec3(0.21, 0.19, 0.17);
    if (who < 0.25) coat = vec3(0.26, 0.11, 0.09);
    else if (who < 0.5) coat = vec3(0.09, 0.14, 0.24);
    else if (who < 0.75) coat = vec3(0.23, 0.21, 0.13);
    albedo = vPart < 4.5 ? coat : coat * 0.4;
    rough = 0.93;
    metal = 0.0;
    emissive = vec3(0.0);
  }

  // A dented panel: the paint scraped to the metal along the creases and
  // darker in the folds, the further in the more. And a panel that has been
  // shot: holes where the rounds went in, each with a ring of bright metal
  // where the paint came off round it, more of them the more rounds.
  if (vScuff.x > 0.02) {
    float scrape = vnoise(vWorld.xz * 7.0 + vWorld.y * 5.0);
    albedo = mix(albedo, vec3(0.33, 0.33, 0.34), smoothstep(0.55, 0.85, scrape) * vScuff.x * 0.85);
    rough = mix(rough, 0.75, vScuff.x * 0.5);
    albedo *= 1.0 - vScuff.x * 0.25;
  }
  if (vScuff.y > 0.02) {
    vec3 hc = cells(vWorld.xz * 5.0 + vec2(vWorld.y * 5.0, -vWorld.y * 3.0));
    float pick = step(1.0 - vScuff.y * 0.8, hc.z);
    float hole = step(hc.x, 0.075) * pick;
    float ring = step(hc.x, 0.13) * pick * (1.0 - hole);
    albedo = mix(albedo, vec3(0.42, 0.42, 0.44), ring * 0.8);
    albedo = mix(albedo, vec3(0.008), hole);
    emissive *= 1.0 - hole;
  }

#ifdef GBUFFER
  // The same changes the lit build makes to the finished colour, made here to
  // what the surface is instead, so that the light is still to come.
  if (vCharred > 0.001) {
    float crack = hash11(floor(vWorld.y * 14.0) + floor(vWorld.x * 9.0) * 7.0);
    albedo = mix(albedo, vec3(0.030, 0.026, 0.023), vCharred);
    emissive = mix(emissive, vec3(1.0, 0.22, 0.03) * step(0.88, crack) * 1.4, vCharred);
    rough = mix(rough, 0.95, vCharred);
    metal *= 1.0 - vCharred;
  }
  if (vMachine > 0.5 && vMachine < 1.5) {
    albedo = vec3(0.34, 0.36, 0.39);
    rough = 0.32;
    metal = 1.0;
    emissive = vec3(0.0);
    if (vPart > 24.5 && vPart < 25.5) {
      float facing = clamp(-normalize(vNormal).z, 0.0, 1.0);
      albedo *= 0.55;
      emissive = vec3(3.4, 0.04, 0.03) * (0.35 + 0.65 * facing) * (1.0 - vStun);
    }
    if (vPart > 25.5 && vPart < 26.5) albedo *= 0.45;
    if (vPart > 26.5) emissive = vec3(3.0, 0.07, 0.04) * (1.0 - vStun);
    albedo = mix(albedo, albedo * vec3(0.5, 0.7, 1.4), vStun * 0.8);
  }
  float hitNow = max(vFlash, 0.0) * 0.75;
  float burntNow = max(-vFlash, 0.0) * 0.92;
  albedo = mix(albedo, vec3(0.034, 0.030, 0.026) + albedo * 0.06, burntNow);
  rough = mix(rough, 0.95, burntNow);
  emissive = emissive * (1.0 - burntNow) * (1.0 - hitNow) + vec3(3.0, 2.4, 1.6) * hitNow;
  writeSurface(albedo, 1.0, n, rough, metal > 0.6 ? 5.0 : 4.0, emissive);
#else
  vec3 L = uSunDir.xyz;
  float ndl = max(dot(n, L), 0.0);
  float shadow = shadowFactor(vWorld, ndl, vViewDist);
  float upness = n.y * 0.5 + 0.5;
  vec3 dome = mix(uSkyHorizon.rgb, uSkyZenith.rgb, upness);
  float domeLum = dot(dome, vec3(0.2126, 0.7152, 0.0722));
  dome = mix(dome, vec3(domeLum), 0.42) * 2.0;
  vec3 ambient = dome * (0.34 + 0.66 * upness);

  vec3 V = normalize(uCamPos.xyz - vWorld);
  vec3 H = normalize(L + V);
  float gloss = pow(max(1.0 - rough, 0.001), 2.0) * 512.0 + 2.0;
  float spec = pow(max(dot(n, H), 0.0), gloss) * (1.0 - rough) * shadow;

  vec3 colour = albedo * (uSunColour.rgb * ndl * shadow + ambient + lampLight(vWorld - uCamPos.xyz, n))
              + uSunColour.rgb * spec * mix(0.08, 1.2, metal)
              + emissive;
  // Burnt. Everything goes to charcoal and what little light is left in it
  // comes out of the cracks rather than off the surface.
  if (vCharred > 0.001) {
    float crack = hash11(floor(vWorld.y * 14.0) + floor(vWorld.x * 9.0) * 7.0);
    colour = mix(colour, vec3(0.020, 0.017, 0.015), vCharred);
    colour += vec3(1.0, 0.22, 0.03) * step(0.88, crack) * vCharred * 0.9;
  }
  // A machine is the same skeleton in steel: cold, a little shiny along the
  // bones, with one red eye in the skull. Stunned, the eye goes out and the
  // steel picks up the blue of whatever hit it.
  if (vMachine > 0.5 && vMachine < 1.5) {
    float sheen = pow(clamp(dot(normalize(vNormal), normalize(vec3(0.3, 0.9, 0.2))), 0.0, 1.0), 3.0);
    colour = mix(vec3(0.085, 0.092, 0.105), vec3(0.42, 0.46, 0.52), sheen);
    // The skull, part 23, carries the eye: a red that is bright from the
    // front and still visible from the side, so a machine reads as a machine
    // across a square and not only when it is looking at you. The other two
    // channels are nearly nothing, which is what keeps the tonemapper from
    // turning it white.
    if (vPart > 24.5 && vPart < 25.5) {
      float facing = clamp(-normalize(vNormal).z, 0.0, 1.0);
      colour = mix(colour * 0.5, colour, 0.4);
      colour += vec3(2.4, 0.03, 0.02) * (0.35 + 0.65 * facing) * (1.0 - vStun);
    }
    // The rifle is darker than the frame, and its emitter carries the same
    // red as the eye, so you can see which end of a machine to stand behind.
    if (vPart > 25.5 && vPart < 26.5) colour *= 0.55;
    if (vPart > 26.5) colour += vec3(2.2, 0.05, 0.03) * (1.0 - vStun);
    colour = mix(colour, colour * vec3(0.5, 0.7, 1.4), vStun * 0.8);
  }
  // A white flash on the frame it takes a hit, so a connect is unmistakable.
  colour = mix(colour, vec3(3.0, 2.4, 1.6), max(vFlash, 0.0) * 0.75);
  // Below nought it is how burnt it is: a vehicle on fire goes black, and a
  // shell is all but black, with a little of the paint's warmth left in it.
  float burnt = max(-vFlash, 0.0);
  colour = mix(colour, vec3(0.03, 0.026, 0.022) + colour * 0.06, burnt * 0.92);
  colour = applyFog(colour, vWorld, uCamPos.xyz, uSunDir.xyz,
                    uSkyHorizon.rgb, uSkyZenith.rgb, uFog, uSkyZenith.w);
  fragColour = vec4(colour, 1.0);
#endif
}
`;

// The pieces. One mesh, drawn instanced, with the chunk's size and what it is
// made of carried per instance rather than baked into the geometry, so a burst
// of a dozen different looking chunks is still a single draw call.
export const GIB_VS = `${VERSION}
precision highp float;
${CAMERA_BLOCK}
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aInfo;
layout(location = 5) in vec4 iPosYaw;   // xyz world position, w yaw
layout(location = 6) in vec4 iState;    // x pitch, y roll, z scale, w part id

out vec3 vWorld;
out vec3 vNormal;
flat out float vPart;
flat out float vFlash;
out float vViewDist;

mat3 rotY(float a) {
  float c = cos(a), s = sin(a);
  return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
}
mat3 rotX(float a) {
  float c = cos(a), s = sin(a);
  return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c);
}
mat3 rotZ(float a) {
  float c = cos(a), s = sin(a);
  return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0);
}

void main() {
  mat3 r = rotY(iPosYaw.w) * rotZ(iState.y) * rotX(iState.x);
  vec3 world = r * (aPos * iState.z) + iPosYaw.xyz;
  vWorld = world;
  vNormal = normalize(r * aNormal);
  // Each chunk declares what it is made of, so one mesh covers flesh, cloth,
  // a helmet and a piece of rifle without four meshes and four draw calls.
  vPart = iState.w;
  vFlash = 0.0;
  vViewDist = length(world - uCamPos.xyz);
  gl_Position = uViewProj * vec4(world, 1.0);
}
`;

// Pickups ride the drone's fragment shader too. What is different is the
// motion: the pad stays flat on the pavement while the thing standing on it
// turns and bobs. Which is which comes from the mesh itself, in the second
// component of the vertex info, so one instanced draw carries both.
export const PICKUP_VS = `${VERSION}
precision highp float;
${CAMERA_BLOCK}
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aInfo;     // x part id, y 1 if this part floats
layout(location = 5) in vec4 iPosYaw;   // xyz pad position, w spin
layout(location = 6) in vec4 iState;    // x bob height, y unused, z flash, w unused

out vec3 vWorld;
out vec3 vNormal;
flat out float vPart;
flat out float vFlash;
out float vViewDist;

void main() {
  vec3 p = aPos;
  vec3 n = aNormal;
  if (aInfo.y > 0.5) {
    float c = cos(iPosYaw.w), s = sin(iPosYaw.w);
    mat3 spin = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
    p = spin * p;
    n = spin * n;
    p.y += iState.x;
  }
  vec3 world = p + iPosYaw.xyz;
  vWorld = world;
  vNormal = normalize(n);
  vPart = aInfo.x;
  vFlash = iState.z;
  vViewDist = length(world - uCamPos.xyz);
  gl_Position = uViewProj * vec4(world, 1.0);
}
`;

// The drones and everything else that is not a soldier can never be charred,
// so their build of the shader has the term compiled out rather than reading
// a varying nothing writes.
export const DRONE_FS = bodyFS(
  '#define vCharred 0.0\n#define vMachine 0.0\n#define vStun 0.0\n#define vCivil 0.0\nin vec2 vScuff;');
// The same for everything drawn with it that is never a vehicle: the mechs,
// the pickups and the pieces.
export const BODY_FS = bodyFS(
  '#define vCharred 0.0\n#define vMachine 0.0\n#define vStun 0.0\n#define vCivil 0.0\n#define vScuff vec2(0.0)');
export const SOLDIER_FS = bodyFS(
  'flat in float vCharred;\nflat in float vMachine;\nflat in float vStun;\nflat in float vCivil;\n#define vScuff vec2(0.0)');

// Soldiers share the drone's fragment shader and its instance layout, and
// differ only in what the vertex stage does with the transform: a walk cycle
// that swings the limbs, and a fall that lays the whole body down. The limbs
// know which they are from their own position rather than from an extra
// attribute, which keeps the vertex format the same as everything else here.
export const SOLDIER_VS = `${VERSION}
precision highp float;
${CAMERA_BLOCK}
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aInfo;     // x part id
layout(location = 5) in vec4 iPosYaw;   // xyz feet position, w yaw
layout(location = 6) in vec4 iState;    // x fall, y roll, z hit flash, w walk phase
layout(location = 7) in vec4 iExtra;    // x charred 0..1, y machine, z stunned,
                                        // w nought for a soldier, one plus
                                        // which coat he has on for somebody
                                        // who lives here

out vec3 vWorld;
out vec3 vNormal;
flat out float vPart;
flat out float vFlash;
flat out float vCharred;
flat out float vMachine;
flat out float vStun;
flat out float vCivil;
out float vViewDist;

mat3 rotY(float a) {
  float c = cos(a), s = sin(a);
  return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
}
mat3 rotX(float a) {
  float c = cos(a), s = sin(a);
  return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c);
}
mat3 rotZ(float a) {
  float c = cos(a), s = sin(a);
  return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0);
}

void main() {
  vec3 p = aPos;
  vec3 n = aNormal;
  float walk = iState.w;
  float charred = iExtra.x;
  vCharred = charred;
  vMachine = iExtra.y;
  vStun = iExtra.z;
  vCivil = iExtra.w;

  // Burnt to the bone. The cloth, the webbing and the helmet shrink into
  // nothing and the skeleton inside them comes out. Both sets of parts are in
  // the one mesh and one of them is always collapsed to a point, which costs
  // a few dozen triangles and no draw calls at all.
  bool bone = aInfo.x > 22.5;
  float keep = bone ? charred : 1.0 - charred;
  // Parts 26 and 27 are the beam rifle, and only a machine carries one. A
  // soldier burnt to the skeleton by the ion cannon is still a dead man, not
  // a machine, and does not stand there holding a gun he never had.
  float kind = iExtra.y;
  bool demon = kind > 1.5;
  if (aInfo.x > 25.5 && aInfo.x < 27.5) keep = (kind > 0.5 && kind < 1.5) ? 1.0 : 0.0;
  // A demon's horns, and no rifle in its hands.
  if (aInfo.x > 28.5 && aInfo.x < 29.5) keep = demon ? 1.0 - charred : 0.0;
  // A grunt of theirs carries a gun; nothing else in a hide does.
  if (demon && aInfo.x > 6.5 && aInfo.x < 7.5 && (kind < 4.5 || kind > 5.5)) keep = 0.0;
  // Somebody on his way to work carries no rifle and wears no helmet. Both
  // shrink into the figure the same way the cloth does on a man who burns,
  // which costs nothing: the parts are in the mesh either way.
  if (iExtra.w > 0.5 && (aInfo.x > 4.5 && aInfo.x < 5.5)) keep = 0.0;
  if (iExtra.w > 0.5 && (aInfo.x > 6.5 && aInfo.x < 7.5)) keep = 0.0;
  if (keep < 0.999) {
    // Collapse towards the body's own centre line rather than towards the
    // origin, so what shrinks goes into the figure instead of into its feet.
    vec3 core = vec3(0.0, p.y, 0.0);
    p = core + (p - core) * keep;
    p.y = mix(p.y, 0.0, (1.0 - keep) * 0.0);
  }
  if (keep <= 0.001) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }

  // Legs swing about the hip, arms about the shoulder, in opposition. Anything
  // above the belt and inboard of the shoulders is the trunk and stays put.
  float swing = sin(walk) * 0.5;
  if (p.y < 0.86) {
    // A leg. Which one decides the phase.
    float side = p.x < 0.0 ? 1.0 : -1.0;
    vec3 hip = vec3(p.x, 0.86, 0.0);
    mat3 r = rotX(swing * side);
    p = hip + r * (p - hip);
    n = r * n;
  } else if (abs(p.x) > 0.22 && p.y > 0.86 && p.y < 1.5) {
    // An arm, swinging the other way to the leg on the same side.
    float side = p.x < 0.0 ? -1.0 : 1.0;
    vec3 shoulder = vec3(p.x, 1.42, 0.0);
    mat3 r = rotX(swing * side * 0.6);
    p = shoulder + r * (p - shoulder);
    n = r * n;
  }

  // A demon is drawn bigger than a man: a ghoul a little, a brute by two
  // thirds, the tyrant three and a half times over.
  float size = kind > 5.5 ? 1.15 : (kind > 4.5 ? 1.22 : (kind > 3.5 ? 3.5 : (kind > 2.5 ? 1.65 : (kind > 1.5 ? 1.08 : 1.0))));
  p *= size;

  // The fall: rotate the whole body about the feet. This is death, and it is
  // also what a banana does to you. The roll is zero unless the ragdoll cheat
  // is on, and then it carries whichever way the hit turned them, which is the
  // difference between a body that lies down and one that is knocked over.
  mat3 fall = rotZ(iState.y) * rotX(-iState.x);
  p = fall * p;
  n = fall * n;

  mat3 body = rotY(-iPosYaw.w);
  vec3 world = body * p + iPosYaw.xyz;
  vWorld = world;
  vNormal = normalize(body * n);
  // A demon is the same body in hide and horn: cloth and webbing become
  // hide, the helmet horn, and the visor a pair of eyes.
  float part = aInfo.x;
  if (demon) {
    if ((part > 3.5 && part < 4.5) || (part > 5.5 && part < 6.5)) part = 40.0;
    else if (part > 4.5 && part < 5.5) {
      bool visor = aPos.z < -0.11 && abs(aPos.x) < 0.125 && aPos.y < 1.64;
      part = visor ? 42.0 : 41.0;
    } else if (part > 28.5 && part < 29.5) part = 41.0;
  }
  vPart = part;
  vFlash = iState.z;
  vViewDist = length(world - uCamPos.xyz);
  gl_Position = uViewProj * vec4(world, 1.0);
}
`;

// A mech. The transform is the point of this shader: the legs swing about the
// hips and the torso turns and pitches about the same line, so the thing can
// walk one way and shoot another. Everything else, the materials and the fog
// and the shadows, is the shared body shader.
export const MECH_VS = `${VERSION}
precision highp float;
${CAMERA_BLOCK}
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aInfo;     // x part id
layout(location = 5) in vec4 iPosYaw;   // xyz feet position, w leg yaw
layout(location = 6) in vec4 iState;    // x stride, y torso yaw, z hit flash, w torso pitch
layout(location = 7) in vec4 iExtra;    // x mine, y dying, z boost

out vec3 vWorld;
out vec3 vNormal;
flat out float vPart;
flat out float vFlash;
out float vViewDist;

// Where the legs stop, whether there are two or four of them, and for four
// how far fore and aft of the middle their roots are. The chassis' own, set
// for each chassis' draw.
uniform float uHip;
uniform float uGait;
uniform float uHipZ;

mat3 rotY(float a) {
  float c = cos(a), s = sin(a);
  return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
}
mat3 rotX(float a) {
  float c = cos(a), s = sin(a);
  return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c);
}
mat3 rotZ(float a) {
  float c = cos(a), s = sin(a);
  return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0);
}

void main() {
  vec3 p = aPos;
  vec3 n = aNormal;
  float stride = iState.x;
  float swing = sin(stride) * 0.38;

  if (p.y < uHip) {
    // A leg. The two of them are in opposition, and the lower half of each
    // swings a little further than the upper, which is enough of a knee.
    // With four, the diagonals go together, the way a dog walks, and each
    // leg swings about its own root rather than about the middle.
    float side = p.x < 0.0 ? 1.0 : -1.0;
    if (uGait > 0.5) side *= p.z < 0.0 ? 1.0 : -1.0;
    vec3 hip = vec3(p.x, uHip, uGait > 0.5 ? sign(p.z) * uHipZ : 0.0);
    float amount = swing * side * (p.y < uHip * 0.62 ? 1.25 : 1.0);
    mat3 r = rotX(amount);
    p = hip + r * (p - hip);
    n = r * n;
  } else {
    // The torso, which is where the guns are. It turns relative to the legs
    // and it pitches, and both happen about the hip line so that nothing
    // tears at the waist.
    vec3 base = vec3(0.0, uHip, 0.0);
    mat3 t = rotY(iState.y) * rotX(iState.w);
    p = base + t * (p - base);
    n = t * n;
  }

  // The body rises and falls twice a stride, which is most of what makes a
  // walk read as weight.
  p.y += sin(stride * 2.0) * 0.14;

  // Going over, once it is dead.
  float down = clamp(iExtra.y, 0.0, 1.0);
  mat3 fall = rotZ(down * 0.35) * rotX(-down * 1.35);
  p = fall * p;
  n = fall * n;

  mat3 body = rotY(-iPosYaw.w);
  vec3 world = body * p + iPosYaw.xyz;
  vWorld = world;
  vNormal = normalize(body * n);
  // The eye and the reactor are part 1, the red core material. Yours burns
  // blue instead, which is part 11, and that is the only thing that tells the
  // two apart at a distance.
  vPart = (aInfo.x < 1.5 && aInfo.x > 0.5 && iExtra.x > 0.5) ? 11.0 : aInfo.x;
  // Theirs are all in one livery, whichever chassis it is: gunmetal where
  // yours carries its own colour, and red where yours has its trim.
  if (iExtra.x < 0.5 && aInfo.x > 49.5 && aInfo.x < 59.5) vPart = 60.0;
  if (iExtra.x < 0.5 && aInfo.x > 60.5 && aInfo.x < 61.5) vPart = 62.0;
  // The Warlord's heart and eyes burn hotter once it is angry.
  if (aInfo.x > 81.5 && aInfo.x < 82.5 && iExtra.w > 0.5) vPart = 84.0;
  vFlash = iState.z;
  vViewDist = length(world - uCamPos.xyz);
  gl_Position = uViewProj * vec4(world, 1.0);
}
`;

export const DRONE_SHADOW_VS = `${VERSION}
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 2) in vec2 aInfo;
layout(location = 5) in vec4 iPosYaw;
layout(location = 6) in vec4 iState;
uniform mat4 uLightViewProj;
void main() {
  vec3 p = aPos;
  // A tank's turret casts its shadow where it is pointing.
  if (aInfo.x > 44.5 && aInfo.x < 47.5) {
    float tc = cos(iState.w), ts = sin(iState.w);
    vec3 ring = vec3(0.0, 0.0, 0.3);
    p = ring + mat3(tc, 0.0, -ts, 0.0, 1.0, 0.0, ts, 0.0, tc) * (p - ring);
  }
  // A camp's radio, once it is in pieces, casts nothing.
  if (aInfo.x > 66.5 && aInfo.x < 69.5 && (int(iState.w + 0.5) & 2) != 0) p = vec3(6.5, -0.5, -5.0);
  // Nor its alarm box.
  if (aInfo.x > 84.5 && aInfo.x < 86.5 && (int(iState.w + 0.5) & 8) != 0) p = vec3(-6.2, -0.5, -3.3);
  float c = cos(-iPosYaw.w), s = sin(-iPosYaw.w);
  mat3 rot = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
  gl_Position = uLightViewProj * vec4(rot * p + iPosYaw.xyz, 1.0);
}
`;

// The same for anything that also leans: a car on a kerb, an aircraft in a
// bank, a piece of a wall tumbling. A piece carries its size where the rest
// carry a flash, and turns the other way.
export const BODY_SHADOW_VS = `${VERSION}
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 2) in vec2 aInfo;
layout(location = 5) in vec4 iPosYaw;
layout(location = 6) in vec4 iState;
uniform mat4 uLightViewProj;
uniform float uGib;
mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
mat3 rotZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }
void main() {
  vec3 p = aPos;
  if (uGib < 0.5) {
    if (aInfo.x > 44.5 && aInfo.x < 47.5) {
      vec3 ring = vec3(0.0, 0.0, 0.3);
      p = ring + rotY(iState.w) * (p - ring);
    }
    if (aInfo.x > 36.5 && aInfo.x < 37.5) p = rotY(iState.w) * p;
  } else {
    p *= iState.z;
  }
  mat3 body = rotY(uGib < 0.5 ? -iPosYaw.w : iPosYaw.w) * rotZ(iState.y) * rotX(iState.x);
  gl_Position = uLightViewProj * vec4(body * p + iPosYaw.xyz, 1.0);
}
`;

export const DRONE_SHADOW_FS = `${VERSION}
precision highp float;
void main() {}
`;

// A soldier's shadow has to lie down when they do, or a dead man goes on
// casting a standing shadow on the pavement next to his own body.
export const SOLDIER_SHADOW_VS = `${VERSION}
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 5) in vec4 iPosYaw;
layout(location = 6) in vec4 iState;
layout(location = 7) in vec4 iExtra;
uniform mat4 uLightViewProj;
void main() {
  float fc = cos(-iState.x), fs = sin(-iState.x);
  mat3 pitch = mat3(1.0, 0.0, 0.0, 0.0, fc, fs, 0.0, -fs, fc);
  float rc = cos(iState.y), rs = sin(iState.y);
  mat3 fall = mat3(rc, rs, 0.0, -rs, rc, 0.0, 0.0, 0.0, 1.0) * pitch;
  float c = cos(-iPosYaw.w), s = sin(-iPosYaw.w);
  mat3 rot = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
  // A demon's shadow is as big as the demon.
  float kind = iExtra.y;
  float size = kind > 5.5 ? 1.15 : (kind > 4.5 ? 1.22 : (kind > 3.5 ? 3.5 : (kind > 2.5 ? 1.65 : (kind > 1.5 ? 1.08 : 1.0))));
  gl_Position = uLightViewProj * vec4(rot * (fall * (aPos * size)) + iPosYaw.xyz, 1.0);
}
`;

// ---------------------------------------------------------------------------
// Tracers and impact sparks, drawn as camera facing quads with additive blend.

export const SPARK_VS = `${VERSION}
precision highp float;
${CAMERA_BLOCK}
layout(location = 5) in vec4 iA;    // xyz start, w kind
layout(location = 6) in vec4 iB;    // xyz end or spread, w life 0..1
layout(location = 7) in vec4 iC;    // rgb colour, w width
// Kinds: 0 tracer, 1 spark, 2 muzzle or blast flash, 3 blood, 4 a pool of it
// on the ground, 5 a column of light standing on the street, 6 smoke. Three,
// four and six are drawn in a second pass with an ordinary alpha blend; the
// rest are additive.

out vec2 vUv;
flat out float vKind;
flat out float vLife;
flat out float vSeed;
flat out vec3 vColour;

void main() {
  int corner = gl_VertexID % 6;
  vec2 c = vec2(float((corner == 1 || corner == 2 || corner == 4) ? 1 : 0),
                float((corner == 2 || corner == 4 || corner == 5) ? 1 : 0));
  vUv = c;
  vKind = iA.w;
  vLife = iB.w;
  vSeed = iB.z;
  vColour = iC.rgb;

  vec3 pos;
  if (iA.w < 0.5) {
    // Tracer: a ribbon from start to end, always turned to face the eye.
    vec3 a = iA.xyz, b = iB.xyz;
    vec3 axis = b - a;
    vec3 mid = (a + b) * 0.5;
    vec3 toEye = normalize(uCamPos.xyz - mid);
    vec3 side = normalize(cross(normalize(axis), toEye)) * iC.w;
    pos = a + axis * c.x + side * (c.y - 0.5) * 2.0;
  } else if (iA.w > 4.5 && iA.w < 5.5) {
    // A column standing on the ground, turned to face the eye. iB.x is how
    // tall it is and iC.w how wide.
    vec3 base = iA.xyz;
    vec3 toEye = uCamPos.xyz - base;
    toEye.y = 0.0;
    float l = length(toEye);
    vec3 fwd = l > 0.001 ? toEye / l : vec3(0.0, 0.0, 1.0);
    vec3 right = normalize(vec3(fwd.z, 0.0, -fwd.x));
    pos = base + right * (c.x - 0.5) * 2.0 * iC.w + vec3(0.0, c.y * iB.x, 0.0);
  } else if (iA.w > 3.5 && iA.w < 4.5) {
    // A pool on the pavement: flat, not turned to face anybody, growing to its
    // full size over the first second.
    vec3 centre = iA.xyz;
    float s = iC.w * mix(0.35, 1.0, iB.x);
    if (iB.y > 0.5) {
      // A footprint: the same ragged disc, long and narrow along the way the
      // foot was pointing. The heading is carried ten up.
      float yaw = iB.y - 10.0;
      vec2 along = vec2(-sin(yaw), -cos(yaw));
      vec2 across = vec2(along.y, -along.x);
      vec2 o = along * (c.y - 0.5) * 2.0 * s + across * (c.x - 0.5) * 2.0 * s * 0.42;
      pos = centre + vec3(o.x, 0.0, o.y);
    } else {
      pos = centre + vec3((c.x - 0.5) * 2.0 * s, 0.0, (c.y - 0.5) * 2.0 * s);
    }
  } else {
    // Spark, flash or a drop of blood: a billboard at a point.
    vec3 centre = iA.xyz;
    vec3 fwd = normalize(uCamPos.xyz - centre);
    vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), fwd));
    vec3 up = cross(fwd, right);
    float s = iC.w;
    // Smoke spreads as it rises: three times the size by the time it goes.
    if (iA.w > 5.5) s *= mix(3.0, 1.0, iB.w);
    pos = centre + right * (c.x - 0.5) * 2.0 * s + up * (c.y - 0.5) * 2.0 * s;
  }
  gl_Position = uViewProj * vec4(pos, 1.0);
}
`;

export const SPARK_FS = `${VERSION}
precision highp float;
${CAMERA_BLOCK}
in vec2 vUv;
flat in float vKind;
flat in float vLife;
flat in float vSeed;
flat in vec3 vColour;
layout(location = 0) out vec4 fragColour;
${SOFT_DEPTH}

void shade() {
  float a;
  if (vKind > 5.5) {
    // Smoke: a soft round puff, coming in quickly and thinning out slowly,
    // with a little grain so a column of them is not a stack of discs.
    vec2 d = vUv - 0.5;
    float r = length(d) * 2.0;
    float grain = 0.8 + 0.2 * sin(vSeed * 37.0 + d.x * 9.0) * sin(d.y * 11.0 - vSeed * 13.0);
    a = pow(max(0.0, 1.0 - r), 1.6) * grain * smoothstep(1.0, 0.85, vLife) * vLife * 0.75;
    if (a < 0.01) discard;
    fragColour = vec4(vColour, a);
    return;
  }
  if (vKind < 0.5) {
    // Tracer: bright core with a soft edge, fading towards the tail.
    float across = 1.0 - abs(vUv.y - 0.5) * 2.0;
    a = pow(across, 2.2) * mix(0.15, 1.0, vUv.x);
  } else if (vKind > 4.5) {
    // A column. Hard bright core, soft shoulders, and it thins as it goes up
    // so the top of it disappears into the sky rather than being cut off.
    float across = abs(vUv.x - 0.5) * 2.0;
    float core = pow(max(0.0, 1.0 - across), 7.0);
    float glow = pow(max(0.0, 1.0 - across), 1.6) * 0.42;
    float up = 1.0 - smoothstep(0.35, 1.0, vUv.y) * 0.75;
    float pulse = 0.88 + 0.12 * sin(vSeed * 40.0 + vUv.y * 24.0);
    // Not faded by its life: a beam is on or it is not.
    float a = (core + glow) * up * pulse;
    if (a < 0.004) discard;
    fragColour = vec4(vColour * a, a);
    return;
  } else if (vKind > 3.5) {
    // A pool. A disc with a ragged edge, because a round one looks painted on.
    vec2 d = vUv - 0.5;
    float ang = atan(d.y, d.x);
    float edge = 0.46 + 0.045 * sin(ang * 5.0 + vSeed) + 0.03 * sin(ang * 9.0 - vSeed * 2.0);
    a = smoothstep(edge, edge - 0.09, length(d));
    // It dries from the rim inward over the last few seconds rather than
    // fading out as a whole, which is what a drying stain does.
    a *= smoothstep(0.0, 0.12, vLife);
    if (a < 0.01) discard;
    fragColour = vec4(vColour, a * 0.88);
    return;
  } else {
    vec2 d = vUv - 0.5;
    float r = length(d) * 2.0;
    a = pow(max(0.0, 1.0 - r), 2.4);
  }
  a *= vLife;
  if (a < 0.004) discard;
  // Blood is the one thing here that is darker than what is behind it, so it
  // is written as a colour with an alpha rather than as light to be added.
  if (vKind > 2.5) { fragColour = vec4(vColour, a); return; }
  fragColour = vec4(vColour * a, a);
}

void main() {
  shade();
#ifdef NEXT
  // What lies on the ground lies on it; the rest fades as it nears it.
  bool flat_ = vKind > 3.5 && vKind < 4.5;
  float show = flat_ ? step(-0.06, eyeDepth(textureLod(uSceneDepth, gl_FragCoord.xy * uSoftLens.zw + uSoftShake, 0.0).r) - eyeDepth(gl_FragCoord.z))
    : inFront(vKind > 5.5 ? 1.1 : vKind > 4.5 ? 0.6 : vKind > 2.5 ? 0.05 : vKind > 1.5 ? 0.7 : 0.10);
  if (show <= 0.0) discard;
  // The second pass is laid over, the first is added on.
  if (vKind > 2.5) fragColour.a *= show;
  else fragColour *= show;
#endif
}
`;

// ---------------------------------------------------------------------------
// The weapon in your hands. Drawn after the scene with its own projection and a
// cleared depth buffer, which is how a viewmodel avoids clipping into walls.

export const VIEWMODEL_VS = `${VERSION}
precision highp float;
${CAMERA_BLOCK}
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aInfo;   // x part id

uniform mat4 uViewModelProj;
uniform mat4 uViewModelMat;

out vec3 vLocal;
out vec3 vModel;
out vec3 vNormal;
out vec3 vRaw;
flat out float vPart;

void main() {
  vec4 p = uViewModelMat * vec4(aPos, 1.0);
  vLocal = p.xyz;
  vModel = aPos;
  // The flash carries where on it a vertex is in the normal slot.
  vRaw = aNormal;
  vNormal = mat3(uViewModelMat) * aNormal;
  vPart = aInfo.x;
  gl_Position = uViewModelProj * p;
}
`;

export const VIEWMODEL_FS = `${VERSION}
precision highp float;
${CAMERA_BLOCK}
${NOISE}
in vec3 vLocal;
in vec3 vModel;
in vec3 vNormal;
in vec3 vRaw;
flat in float vPart;

uniform float uMuzzle;     // 0..1, decays after each shot
uniform float uMuzzleSeed; // a new one each shot, so no two flashes match
${GBUFFER_OUT}

void main() {
  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) n = -n;
  vec3 albedo;
  vec3 emissive = vec3(0.0);
  float rough = 0.42;
  float metal = 0.7;

  if (vPart < 0.5) {
    albedo = vec3(0.052, 0.055, 0.062);            // receiver
  } else if (vPart < 1.5) {
    albedo = vec3(0.075, 0.078, 0.086);            // barrel and handguard
    rough = 0.3;
  } else if (vPart < 2.5) {
    albedo = vec3(0.045, 0.040, 0.036);            // grip and stock, polymer
    rough = 0.72;
    metal = 0.05;
  } else if (vPart < 3.5) {
    albedo = vec3(0.10, 0.10, 0.11);               // sight
    rough = 0.25;
  } else if (vPart < 5.5) {
    // Plastic explosive in your hands, with the detonator light on it.
    albedo = vec3(0.70, 0.68, 0.62);
    rough = 0.85;
    metal = 0.02;
    float blink = step(0.5, fract(uCamPos.w * 1.6));
    emissive = vec3(1.0, 0.1, 0.06) * 2.0 * blink;
  } else if (vPart < 6.5) {
    // A banana. It has to read as one at a glance, so it is the one thing in
    // the hand that is not a shade of gunmetal.
    albedo = vec3(0.88, 0.74, 0.14);
    rough = 0.55;
    metal = 0.04;
  } else if (vPart > 30.5 && vPart < 31.5) {
    // The tech bow's carbon: black with a little blue in it, a weave you
    // can just see, and a soft sheen rather than the shine of steel.
    float weave = step(0.5, fract((vModel.x + vModel.y) * 140.0)) * 0.012;
    albedo = vec3(0.028, 0.031, 0.040) + weave;
    rough = 0.48;
    metal = 0.15;
  } else if (vPart > 31.5 && vPart < 32.5) {
    // Its light: cyan, breathing slowly, and bright for a moment after it
    // has loosed one.
    albedo = vec3(0.02);
    float breathe = 0.8 + 0.2 * sin(uCamPos.w * 2.2);
    emissive = vec3(0.18, 0.85, 1.0) * (1.2 + uMuzzle * 4.0) * breathe;
    rough = 0.2;
    metal = 0.0;
  } else if (vPart > 32.5 && vPart < 33.5) {
    // The tactic bow's riser: machined aluminium anodised olive drab.
    albedo = vec3(0.115, 0.118, 0.072);
    rough = 0.38;
    metal = 0.55;
  } else if (vPart > 33.5 && vPart < 34.5) {
    // A fibre sight pin: a bright point of green that gathers the light.
    albedo = vec3(0.02);
    emissive = vec3(0.35, 1.6, 0.25);
    rough = 0.3;
    metal = 0.0;
  } else if (vPart > 29.5 && vPart < 30.5) {
    // The void cannon's rings and cell: the same green the ball is, pulsing
    // slowly, and brighter for a moment after it fires.
    albedo = vec3(0.02);
    float pulse = 0.75 + 0.25 * sin(uCamPos.w * 5.0 + vModel.z * 30.0);
    emissive = vec3(0.30, 1.0, 0.25) * (1.6 + uMuzzle * 3.0) * pulse;
    rough = 0.2;
    metal = 0.0;
  } else if (vPart > 34.5 && vPart < 35.5) {
    // A hot orange: the flare in its chamber, the bolt's head, the hammer's
    // face, glowing harder for a moment after each one.
    albedo = vec3(0.02);
    emissive = vec3(2.6, 0.55, 0.06) * (0.9 + uMuzzle * 2.5);
    rough = 0.3;
    metal = 0.0;
  } else if (vPart > 35.5 && vPart < 36.5) {
    // Electricity: blue white, never still, and a crack of it on each shot.
    albedo = vec3(0.02);
    float crackle = step(0.45, fract(sin(uCamPos.w * 61.0 + vModel.z * 40.0) * 43758.5));
    emissive = vec3(0.55, 0.75, 1.6) * (0.8 + crackle * 0.9 + uMuzzle * 3.0);
    rough = 0.2;
    metal = 0.0;
  } else if (vPart > 36.5 && vPart < 37.5) {
    // The flare pistol's moulded orange red, so it is not mistaken for a gun.
    albedo = vec3(0.48, 0.10, 0.035);
    rough = 0.6;
    metal = 0.02;
  } else if (vPart > 37.5 && vPart < 38.5) {
    // Skin: the back of a hand and the knuckles, warm, with a little sheen.
    albedo = vec3(0.50, 0.33, 0.25);
    rough = 0.6;
    metal = 0.0;
  } else if (vPart > 38.5 && vPart < 39.5) {
    // Ash, the bat's wood: pale, the grain running along it.
    float grain = 0.035 * sin(vModel.z * 220.0 + sin(vModel.x * 90.0 + vModel.y * 70.0) * 2.0);
    albedo = vec3(0.60, 0.46, 0.29) + grain;
    rough = 0.45;
    metal = 0.0;
  } else if (vPart > 39.5 && vPart < 40.5) {
    // A ground steel edge, brighter than any gunmetal.
    albedo = vec3(0.55, 0.57, 0.60);
    rough = 0.18;
    metal = 0.95;
  } else if (vPart > 40.5 && vPart < 41.5) {
    // Leather and rubber: a boot, a grip, the tape on a handle, a cuff.
    albedo = vec3(0.035, 0.030, 0.028);
    rough = 0.8;
    metal = 0.0;
  } else if (vPart > 41.5 && vPart < 42.5) {
    // Trouser cloth, dark olive.
    albedo = vec3(0.07, 0.075, 0.055);
    rough = 0.9;
    metal = 0.0;
  } else if (vPart > 42.5 && vPart < 43.5) {
    // A boot's brown leather, worn.
    albedo = vec3(0.17, 0.10, 0.055);
    rough = 0.65;
    metal = 0.0;
  } else if (vPart > 44.5 && vPart < 45.5) {
    // The combo rifle's violet, brighter for a moment after each shot.
    albedo = vec3(0.02);
    emissive = vec3(0.75, 0.3, 1.6) * (1.0 + uMuzzle * 3.0) * (0.85 + 0.15 * sin(uCamPos.w * 6.0));
    rough = 0.2;
    metal = 0.0;
  } else if (vPart > 45.5 && vPart < 46.5) {
    // A pale shell, enamel over metal.
    albedo = vec3(0.34, 0.36, 0.40);
    rough = 0.3;
    metal = 0.35;
  } else {
    // The muzzle flash. It is geometry that exists all the time, so it takes
    // itself out of the picture between shots rather than drawing as a black
    // spike off the barrel. A real one is over in a frame or two and is never
    // the same shape twice: a white hot core, a ragged star of petals where
    // the flash hider splits the gas, and a short plume forward that is
    // orange at its edges. Every shot draws a new seed for the shape.
    if (uMuzzle < 0.02) discard;
    float mz = min(uMuzzle, 1.0);
    float seed = uMuzzleSeed * 61.7;
    float I;
    if (vPart < 7.5) {
      // The plume, seen from the side on the two crossed planes: narrow
      // where it leaves the muzzle, widest a third of the way out, and
      // shorter as it goes out.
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
    // White in the middle, orange through the body of it and a deep red at
    // the very edge, with the green and blue kept low out there so the
    // tonemapper leaves it orange rather than white.
    vec3 hot = vec3(6.0, 5.0, 3.2);
    vec3 mid = vec3(3.4, 1.05, 0.14);
    vec3 edge = vec3(1.5, 0.28, 0.02);
    vec3 c = I > 0.6 ? mix(mid, hot, (I - 0.6) / 0.4) : mix(edge, mid, (I - 0.12) / 0.48);
#ifdef GBUFFER
    writeSurface(vec3(0.0), 1.0, n, 1.0, 3.0, c);
#else
    fragColour = vec4(c, 1.0);
#endif
    return;
  }

#ifdef GBUFFER
  // In the city's own light, where you are standing: the normal goes from the
  // eye's space into the world's, which for a rotation is its transpose.
  // The flash lights the front of the gun for as long as it lasts.
  vec3 lit = vec3(1.0, 0.62, 0.3) * 2.2 * uMuzzle * smoothstep(-0.45, -0.85, vModel.z);
  writeSurface(albedo, metal > 0.6 ? 0.0 : 1.0, normalize(transpose(mat3(uView)) * n), rough, 3.0,
    emissive + albedo * lit);
#else
  // Lit from the sky and from the scene generally, not from the world sun
  // direction, because a viewmodel that goes black when you face away from the
  // sun reads as a bug.
  vec3 keyDir = normalize(vec3(-0.35, 0.72, 0.6));
  float ndl = max(dot(n, keyDir), 0.0);
  float rim = pow(1.0 - max(dot(n, normalize(-vLocal)), 0.0), 3.0);
  vec3 dome = mix(uSkyHorizon.rgb, uSkyZenith.rgb, n.y * 0.5 + 0.5);
  float domeLum = dot(dome, vec3(0.2126, 0.7152, 0.0722));
  dome = mix(dome, vec3(domeLum), 0.55) * 1.15;

  vec3 key = max(uSunColour.rgb, vec3(0.30)) * ndl * 0.75;
  // The flash lights the front of the gun for as long as it lasts.
  vec3 flashLit = vec3(1.0, 0.62, 0.3) * 2.2 * uMuzzle * smoothstep(-0.45, -0.85, vModel.z);
  vec3 colour = albedo * (key + dome + flashLit) + dome * rim * 0.5 * (1.0 - rough) + emissive;
  fragColour = vec4(colour, 1.0);
#endif
}
`;
