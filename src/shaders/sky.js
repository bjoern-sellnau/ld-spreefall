import { VERSION, CAMERA_BLOCK, SKY, NOISE } from './common.js';

export const SKY_VS = `${VERSION}
precision highp float;
${CAMERA_BLOCK}
out vec3 vRay;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vec2 ndc = p * 2.0 - 1.0;
  vec4 far = uInvViewProj * vec4(ndc, 1.0, 1.0);
  vec4 near = uInvViewProj * vec4(ndc, -1.0, 1.0);
  vRay = far.xyz / far.w - near.xyz / near.w;
  // Sit exactly on the far plane so the sky never covers anything.
  gl_Position = vec4(ndc, 1.0, 1.0);
}
`;

// The whole sky in one direction: the gradient, the stars and the cloud. A
// function of its own because the second renderer has no sky pass; it asks
// this where the depth buffer says there is nothing.
export const SKY_FULL = `
vec3 fullSky(vec3 dir) {
  float overcast = uWeather.x;
  vec3 col = skyColour(dir, uSkySun.xyz, uSkyZenith.rgb, uSkyHorizon.rgb, uSkyZenith.w, overcast);
  // The moon, where the light comes from once the sun is gone: a disc half a
  // degree across with a few darker plains on it, and the air lit round it.
  float moon = uSkySun.w * (1.0 - overcast);
  if (moon > 0.001) {
    float c = dot(dir, uSunDir.xyz);
    float rim = smoothstep(0.999966, 0.999978, c);
    if (rim > 0.0) {
      vec3 side = normalize(cross(uSunDir.xyz, vec3(0.0, 1.0, 0.0)));
      vec2 on = vec2(dot(dir, side), dot(dir, cross(side, uSunDir.xyz))) * 230.0;
      float plains = smoothstep(0.42, 0.62, fbm(on * 1.6 + 7.0));
      col += vec3(1.0, 0.96, 0.88) * mix(2.6, 1.5, plains) * rim * moon;
    }
    col += vec3(0.42, 0.52, 0.72) * (0.055 * pow(max(c, 0.0), 1200.0) + 0.020 * pow(max(c, 0.0), 90.0)) * moon;
  }

  // Stars, only once the sun is well down, and none through the cloud.
  float night = uSkyZenith.w;
  if (night > 0.02 && dir.y > -0.02 && overcast < 0.9) {
    vec2 sp = dir.xz / max(dir.y + 0.35, 0.05) * 42.0;
    vec3 c = cells(sp);
    float star = smoothstep(0.055, 0.0, c.x) * step(0.86, c.z);
    float twinkle = 0.6 + 0.4 * sin(uCamPos.w * 2.7 + c.z * 43.0);
    col += vec3(0.85, 0.9, 1.0) * star * twinkle * night * 1.4 * smoothstep(-0.02, 0.18, dir.y) * (1.0 - overcast);
  }

  // Thin high cloud, drifting. Enough to break up an empty sky; with the
  // weather it thickens and lowers into a grey that takes the whole sky and
  // the sun with it, darker underneath where it is thickest.
  float cl = fbm(dir.xz / max(dir.y + 0.22, 0.06) * 0.55 + vec2(uCamPos.w * (0.0035 + overcast * 0.006), 0.0));
  float cover = smoothstep(mix(0.56, 0.12, overcast), mix(0.86, 0.6, overcast), cl) * smoothstep(-0.03, 0.16, dir.y);
  vec3 cloudLit = mix(uSkyHorizon.rgb, vec3(1.0, 0.96, 0.92) * (0.35 + uSunColour.r * 0.5), 0.55);
  float lum = dot(mix(uSkyHorizon.rgb, uSkyZenith.rgb, 0.5), vec3(0.2126, 0.7152, 0.0722));
  vec3 grey = vec3(0.92, 0.95, 1.0) * lum * (1.25 - 0.55 * cl);
  cloudLit = mix(cloudLit, grey, overcast);
  col = mix(col, cloudLit, cover * mix(0.42, 0.97, overcast) * (1.0 - night * 0.7 * (1.0 - overcast)));
  // A lightning flash lights the cloud from inside.
  col += vec3(0.75, 0.8, 1.0) * uWeather.z * (0.15 + 0.35 * cover);

  return col;
}
`;

export const SKY_FS = `${VERSION}
precision highp float;
${CAMERA_BLOCK}
${NOISE}
${SKY}
${SKY_FULL}
in vec3 vRay;
layout(location = 0) out vec4 fragColour;
void main() { fragColour = vec4(fullSky(normalize(vRay)), 1.0); }
`;
