// The sky of the second renderer: the table of the air, the maps of the
// clouds and the shadow they throw, and what all of it gives a wall.
//
// The sums of the air are in atmosphere.js and those of the clouds in
// src/shaders/clouds.js. This file decides when any of it is worked out, and
// lays over it what is not the sun's doing: the weather, the lamps of the
// city at night, a flash of lightning, the end of the world.
//
// There are three maps of the clouds. Two are looked at, an older and a newer
// one, and the third is being drawn, a strip a frame. Over the time that takes
// the sky fades from the older to the newer, so that when the third is done
// nothing is left of the first, and that is the one drawn into next.

import { createProgram, createTexture } from '../../engine/gl.js';
import { FULLSCREEN_VS } from '../../shaders/common.js';
import { NOISE3_FS, CLOUD_FS, CLOUD_SHADE_FS } from '../../shaders/clouds.js';
import { AIR, SkyTable, skyHarmonics, harmonicsAt, sunlight, transmittance } from './atmosphere.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lum = (c) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;

export const SKY = {
  // The block of noise the clouds are cut from, and the small one.
  shape: 128,
  fray: 32,
  slices: 4,              // of the noise a frame, until it is all there
  strips: 96,             // a map of the sky is drawn in so many frames
  keep: 0.62,             // how much of the map before goes into the next one
  shade: 256,             // the shadow map, this many across
  shadeKm: 12,            // over so many kilometres
  shadeEvery: 24,         // frames
  // What the lamps of a city of four million send up at night.
  city: [0.050, 0.040, 0.031],
  // And what of that reaches the bottom of a street from everywhere at once:
  // off walls, out of windows, down from the haze. It is what you see by
  // under a tree, where neither the moon nor the sky gets to.
  town: [0.036, 0.032, 0.029],
  // The night itself, straight up and low over the roofs.
  nightTop: [0.008, 0.012, 0.026],
  nightRim: [0.032, 0.035, 0.050],
  // The sky after the end of the world, and its sun.
  ashTop: [0.055, 0.050, 0.058],
  ashRim: [0.34, 0.15, 0.085],
  ashSun: [1.9, 0.80, 0.40],
};

/**
 * The layer of cloud a weather has.
 *
 * On a clear day a few heaps with flat undersides over a kilometre up. The
 * greyer it gets the more of them, the lower and the thicker, until they are
 * one ceiling. Kilometres, and what a kilometre of it takes from the light.
 * @param {number} cloud how grey the weather is, nought to one
 * @param {number} dark how much light its cloud takes away
 */
export function layerFor(cloud, dark, out = [0, 0, 0, 0]) {
  const c = clamp(cloud, 0, 1), c2 = c * c;
  out[0] = 1.30 - 0.62 * c;
  out[1] = 0.95 + 0.75 * c + 1.6 * clamp(dark - 0.4, 0, 1);
  // Past one there is not only cloud everywhere, it is thick everywhere.
  out[2] = 0.24 + 0.70 * c + 0.42 * c2 * c2 * c2;
  out[3] = 26 - 8 * c;
  return out;
}

export class NextSky {
  /** @param {WebGL2RenderingContext} gl */
  constructor(gl) {
    this.gl = gl;
    this.progNoise = createProgram(gl, FULLSCREEN_VS, NOISE3_FS, 'noise');
    this.progCloud = createProgram(gl, FULLSCREEN_VS, CLOUD_FS, 'clouds');
    this.progShade = createProgram(gl, FULLSCREEN_VS, CLOUD_SHADE_FS, 'clouds.shade');

    this.table = new SkyTable();
    this.dressed = new Float32Array(this.table.clear.length);
    this.tex = createTexture(gl, {
      width: this.table.across * 2, height: this.table.up,
      internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.FLOAT,
    });

    this.shape = this._block(SKY.shape, gl.RG8, gl.RG);
    this.fray = this._block(SKY.fray, gl.R8, gl.RED);
    this.fbo = gl.createFramebuffer();
    this.done = 0;               // slices of the noise so far

    this.width = 0; this.height = 0;
    this.maps = [];
    this.turn = 0;               // which map is being drawn; the next one is the older, then the newer
    this.strip = 0;
    this.count = 0;              // maps since the start, to turn the noise
    this.fresh = true;           // nothing drawn yet that could be shown
    this.shadeMap = createTexture(gl, {
      width: SKY.shade, height: SKY.shade, internalFormat: gl.R8, format: gl.RED, type: gl.UNSIGNED_BYTE,
    });
    this.shadeAge = Infinity;
    this.shadeAt = [0, 0, 0, 0];
    this.shadeFrom = [0, 0];

    /** Whether there are clouds at all. */
    this.clouds = true;
    // How far the wind has taken them, in kilometres. Where that starts is
    // which sky one gets, and it is the same one every time.
    this.drift = [1.3, 12.9];
    this.driftHigh = [40, 7];
    this.wind = [0, 0];

    // What follows from all of it, for the renderer and the shaders.
    this.zenith = [0, 0, 0];
    this.horizon = [0, 0, 0];
    this.sun = [0, 0, 0];             // on the ground, behind whatever weather there is
    this.light = [0, 0, 0];           // and on top of the clouds
    this.above = [0, 0, 0];           // the sky over them
    this.below = [0, 0, 0];           // the city under them
    this.around = new Float32Array(27);
    this.layer = [0, 0, 0, 0];
    this.wanted = [0, 0, 0, 0];
    this.haze = AIR.haze;
    this.shadeShare = 0;
    this._key = '';
    this._h = new Float32Array(27);
  }

  /** A block of noise with nothing in it yet. */
  _block(n, internalFormat, format) {
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_3D, t);
    gl.texStorage3D(gl.TEXTURE_3D, Math.log2(n) + 1, internalFormat, n, n, n);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, w, gl.REPEAT);
    gl.bindTexture(gl.TEXTURE_3D, null);
    return t;
  }

  /** Maps of this size, thrown away and made again if it is another. */
  fit(width, height) {
    if (width === this.width) return;
    const gl = this.gl;
    this._dropMaps();
    this.width = width; this.height = height;
    for (let i = 0; i < 3; i++) {
      const tex = createTexture(gl, {
        width, height, internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT,
        min: gl.LINEAR_MIPMAP_LINEAR,
      });
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.bindTexture(gl.TEXTURE_2D, null);
      this.maps.push({ tex, drift: [0, 0], high: [0, 0], eye: [0, 0], height: 1 });
    }
    this.fresh = true;
  }

  _dropMaps() {
    for (const m of this.maps) this.gl.deleteTexture(m.tex);
    this.maps.length = 0;
    this.width = 0;
  }

  /** The bytes of all of it. */
  get bytes() {
    return SKY.shape ** 3 * 2 * 8 / 7 + SKY.fray ** 3 * 8 / 7 + this.width * this.height * 8 * 3 * 4 / 3 + SKY.shade ** 2;
  }

  // -------------------------------------------------------------------------

  /**
   * Where the sun is and what the weather does, once a frame, before anything
   * is lit by it.
   *
   * @param {{altitude:number, sunDir:ArrayLike<number>, night:number, weather:object|null,
   *   armageddon:number, blackout:number}} o
   */
  follow(o) {
    const W = o.weather, A = o.armageddon || 0;
    const cloud = W ? Math.min(1, W.cloud) : 0, dark = W ? W.dark || 0 : 0;
    const jumped = Math.abs(o.altitude - this.table.altitude);
    const moved = this.table.follow(o.altitude, 3);
    if (!(jumped < 0.05)) this.fresh = true;
    const tint = W && W.tint && W.tint[3] > 0 ? W.tint : null;
    const flash = W ? W.flash || 0 : 0;
    const extinction = W ? W.extinction || 0 : 0;
    const key = `${o.night.toFixed(4)},${cloud.toFixed(3)},${dark.toFixed(3)},${flash.toFixed(3)},${extinction.toFixed(5)},`
      + `${A.toFixed(3)},${(o.blackout || 0).toFixed(2)},${tint ? tint.map((v) => v.toFixed(3)).join() : ''},${o.sunDir[0].toFixed(3)}`;
    if (!moved && key === this._key) return this;
    this._key = key;

    // After the end of the world it is smoke, and there is a lot of it.
    layerFor(Math.max(cloud, 0.74 * A), Math.max(dark, 0.5 * A), this.wanted);
    // Another weather altogether, not the way there: no fading into that.
    if (Math.abs(this.wanted[2] - this.layer[2]) > 0.2) this.fresh = true;
    for (let i = 0; i < 4; i++) this.layer[i] = this.wanted[i];

    // The haze that is in the way of the clouds. What the weather's
    // visibility asks for lies low, a sixth of a kilometre of it.
    this.haze = AIR.haze + Math.min(6, extinction * 160);

    const up = Math.sin(o.altitude), day = Math.max(0, up);
    const S = sunlight(o.altitude, this.sun);
    const L = transmittance(this.layer[0] + this.layer[1] * 0.5, up, this.light);
    const outside = sunlight(Math.PI / 2, [0, 0, 0]), clean = transmittance(0.05, 1, [0, 0, 0]);
    for (let i = 0; i < 3; i++) L[i] *= outside[i] / clean[i];
    this._harmonics(this.table.clear, o.sunDir, this._h);
    harmonicsAt(this._h, 0, 1, 0, this.above);

    this._dress(o, { cloud, dark, tint, flash, A, day });

    // Under a closed ceiling there is no sun, and next to none of what comes
    // through has a direction left. What is kept of one gives a street under
    // an even grey some shape.
    const warm = 1 - smooth(0, 1, A);
    const rise = clamp((o.altitude + 0.03) / 0.05, 0, 1);
    for (let i = 0; i < 3; i++) {
      S[i] = (S[i] * warm + SKY.ashSun[i] * (1 - warm) * rise) * (1 - cloud * 0.86);
      L[i] = L[i] * warm + SKY.ashSun[i] * (1 - warm) * rise * 0.42;
      this.above[i] = this.above[i] * warm + SKY.ashTop[i] * 1.6 * (1 - warm);
      if (tint) {
        S[i] *= 1 + (tint[i] * 1.5 - 1) * tint[3];
        L[i] *= 1 + (tint[i] * 1.5 - 1) * tint[3];
        this.above[i] *= 1 + (tint[i] * 1.5 - 1) * tint[3];
      }
      this.above[i] += SKY.nightTop[i] * o.night;
      this.below[i] = AIR.street * (S[i] * day + this.above[i]) * 0.8
        + SKY.city[i] * o.night * (1 - (o.blackout || 0)) + SKY.ashRim[i] * (1 - warm) * 0.8;
    }
    // Their shadows, as long as the sun is high enough to throw them near, and
    // there are gaps between them for it to shine through.
    this.shadeShare = smooth(0.09, 0.26, o.altitude) * (1 - smooth(0.35, 0.8, cloud)) * (1 - A);
    return this;
  }

  /** The table with everything on it that is not the sun's doing. */
  _dress(o, w) {
    const { across, up, clear } = this.table;
    const out = this.dressed, half = across * 4;
    const { cloud, dark, tint, flash, A } = w;
    const W = o.weather;
    // How much of the blue the cloud takes, and the murk under it.
    const g = Math.max(smooth(0.2, 1.0, cloud), 1 - Math.exp(-(this.haze - AIR.haze) * 1.2));
    // What comes down through a closed ceiling: a sixth of the sun and half
    // of the sky, from everywhere, a little more of it from straight above.
    const under = (0.16 * lum(this.sun) * w.day + 0.55 * lum(this.above)) * (1 - Math.min(1, dark) * 0.5);
    const greys = [0.95, 0.99, 1.06];
    const fc = (W && W.flashTint) || [0.22, 0.24, 0.32];
    const power = 1 - (o.blackout || 0);
    const v = [0, 0, 0];
    for (let j = 0; j < up; j++) {
      const s = Math.sin((j / (up - 1)) ** 2 * Math.PI / 2);
      const rim = (1 - s) ** 4;
      for (let i = 0; i < across; i++) {
        const a = (j * across * 2 + i) * 4, b = a + half;
        for (let k = 0; k < 3; k++) {
          const night = SKY.nightTop[k] + (SKY.nightRim[k] - SKY.nightTop[k]) * rim;
          v[k] = clear[a + k] * (1 - g) + under * (0.68 + 0.48 * s) * greys[k] * g
            + (night * (1 - g) + SKY.city[k] * 0.7 * power * g) * o.night;
          out[b + k] = clear[b + k] * (1 - g) * (1 - A);
        }
        if (tint) {
          const l = lum(v) * 1.8;
          for (let k = 0; k < 3; k++) {
            v[k] += (tint[k] * l - v[k]) * tint[3];
            out[b + k] *= 1 - tint[3] * 0.8;
          }
        }
        for (let k = 0; k < 3; k++) {
          const ash = SKY.ashTop[k] + (SKY.ashRim[k] - SKY.ashTop[k]) * (1 - s) ** 3;
          out[a + k] = v[k] * (1 - A) + ash * A + flash * fc[k] * (1.15 - 0.3 * s);
        }
        out[a + 3] = 1; out[b + 3] = 1;
      }
    }
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, across * 2, up, gl.RGBA, gl.FLOAT, out);
    gl.bindTexture(gl.TEXTURE_2D, null);

    // Straight up, and the mean all round, a few degrees over the roofs.
    this.table.look(out, 1, 0, Math.sin(o.altitude), this.zenith);
    const row = Math.round(Math.sqrt(4 / 90) * (up - 1));
    for (let k = 0; k < 3; k++) {
      let sum = 0;
      for (let i = 0; i < across; i++) {
        const a = (row * across * 2 + i) * 4;
        sum += out[a + k] + out[a + half + k] * 0.0796;
      }
      this.horizon[k] = sum / across;
    }

    // What a wall gets of it. Paler than the sky itself: some of what is
    // up there is cloud, and most of what a street sees is other houses.
    this._harmonics(out, o.sunDir, this.around);
    for (let k = 0; k < 9; k++) {
      const q = k * 3;
      const l = this.around[q] * 0.2126 + this.around[q + 1] * 0.7152 + this.around[q + 2] * 0.0722;
      for (let c = 0; c < 3; c++) this.around[q + c] += (l - this.around[q + c]) * 0.42;
    }
    for (let c = 0; c < 3; c++) this.around[c] += SKY.town[c] * o.night * power * (1 - A) / 0.282095;
  }

  _harmonics(table, sunDir, out) {
    const az = Math.atan2(sunDir[2], sunDir[0]);
    return skyHarmonics((x, y, z, c) => this.table.look(table, y, Math.atan2(z, x) - az,
      x * sunDir[0] + y * sunDir[1] + z * sunDir[2], c), out);
  }

  /** Lets the wind blow. @param {number} wind nought to one @param {number} yaw */
  blow(dt, wind, yaw) {
    const speed = (7 + 20 * wind) / 1000;
    this.wind[0] = Math.sin(yaw) * speed; this.wind[1] = Math.cos(yaw) * speed;
    this.drift[0] += this.wind[0] * dt; this.drift[1] += this.wind[1] * dt;
    // High up it blows harder and not quite the same way.
    this.driftHigh[0] += Math.sin(yaw + 0.35) * 0.024 * dt;
    this.driftHigh[1] += Math.cos(yaw + 0.35) * 0.024 * dt;
  }

  // -------------------------------------------------------------------------

  /**
   * This frame's share of the drawing. Depth, blending and culling are off
   * and an empty vertex array is bound.
   *
   * @param {number[]} eye metres
   * @param {{skyWidth:number, skyHeight:number, skySteps:number, skyLight:number}} q
   */
  draw(eye, q, fbo) {
    if (!this.clouds) return;
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    if (this.done < SKY.shape + SKY.fray) this._noise(this.fresh ? Infinity : SKY.slices);
    this.fit(q.skyWidth, q.skyHeight);
    const at = [eye[0] / 1000, eye[2] / 1000];
    // Another part of the city: the clouds there are other clouds.
    const last = this.maps[(this.turn + 2) % 3];
    if (Math.hypot(at[0] - last.eye[0], at[1] - last.eye[1]) > 4) this.fresh = true;

    if (this.fresh) {
      // All at once, twice over, so that there is something to fade between.
      for (let i = 0; i < 2; i++) {
        this.strip = 0;
        this._begin(at);
        this._strips(SKY.strips, q, i === 0 ? 0 : SKY.keep);
        this._end();
      }
      this.shadeAge = Infinity;
      this.fresh = false;
    }
    if (this.strip === 0) this._begin(at);
    this._strips(1, q, SKY.keep);
    if (this.strip >= SKY.strips) this._end();

    if (++this.shadeAge > SKY.shadeEvery && this.shadeShare > 0) this._shade(at);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** A few slices of the noise. */
  _noise(n) {
    const gl = this.gl;
    this.progNoise.use();
    for (; n > 0 && this.done < SKY.shape + SKY.fray; n--) {
      const fine = this.done >= SKY.shape, size = fine ? SKY.fray : SKY.shape;
      const k = fine ? this.done - SKY.shape : this.done;
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, fine ? this.fray : this.shape, 0, k);
      gl.viewport(0, 0, size, size);
      this.progNoise.float('uSlice', (k + 0.5) / size).float('uFine', fine ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      this.done++;
      if (k === size - 1) {
        gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, null, 0, 0);
        gl.bindTexture(gl.TEXTURE_3D, fine ? this.fray : this.shape);
        gl.generateMipmap(gl.TEXTURE_3D);
        gl.bindTexture(gl.TEXTURE_3D, null);
      }
    }
  }

  /** What the third map shows: the sky as it stands now, for all its strips. */
  _begin(at) {
    const m = this.maps[this.turn];
    m.drift[0] = this.drift[0]; m.drift[1] = this.drift[1];
    m.high[0] = this.driftHigh[0]; m.high[1] = this.driftHigh[1];
    m.eye[0] = at[0]; m.eye[1] = at[1];
    m.height = this.layer[0] + this.layer[1] * 0.3;
  }

  _strips(n, q, keep) {
    const gl = this.gl;
    const m = this.maps[this.turn], was = this.maps[(this.turn + 2) % 3];
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, m.tex, 0);
    gl.viewport(0, 0, this.width, this.height);
    const p = this.progCloud.use();
    this._bind(p, [['uShape', gl.TEXTURE_3D, this.shape], ['uFray', gl.TEXTURE_3D, this.fray],
      ['uSkyMap', gl.TEXTURE_2D, this.tex], ['uPast', gl.TEXTURE_2D, was.tex]]);
    p.vec4('uLayer', ...this.layer)
      .vec4('uDrift', m.drift[0], m.drift[1], m.high[0], m.high[1])
      .vec4('uPastMove', m.drift[0] - was.drift[0] - (m.eye[0] - was.eye[0]),
        m.drift[1] - was.drift[1] - (m.eye[1] - was.eye[1]), keep, m.height)
      .vec4('uWalk', q.skySteps, q.skyLight, this.count % 64, 0)
      .vec3('uLight', ...this.light).vec3('uAbove', ...this.above).vec3('uBelow', ...this.below)
      .vec2('uEyeKm', m.eye[0], m.eye[1])
      .float('uIce', 0.5 * (1 - this.shadeCloud()))
      .vec4('uAirThick', AIR.rayleigh[0], AIR.rayleigh[1], AIR.rayleigh[2], this.haze);
    const x0 = Math.round(this.width * this.strip / SKY.strips);
    const x1 = Math.round(this.width * Math.min(SKY.strips, this.strip + n) / SKY.strips);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(x0, 0, x1 - x0, this.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.SCISSOR_TEST);
    this.strip += n;
  }

  /** How much of the sky is behind the lower cloud, more or less. */
  shadeCloud() { return smooth(0.3, 0.9, this.layer[2]); }

  _end() {
    const gl = this.gl;
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.maps[this.turn].tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindTexture(gl.TEXTURE_2D, null);
    this.turn = (this.turn + 1) % 3;
    this.strip = 0;
    this.count++;
  }

  _shade(at) {
    const gl = this.gl;
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.shadeMap, 0);
    gl.viewport(0, 0, SKY.shade, SKY.shade);
    // On a grid of its own texels, or every edge would crawl as you walk.
    const step = SKY.shadeKm / SKY.shade;
    this.shadeAt[0] = Math.round(at[0] / step) * step;
    this.shadeAt[1] = Math.round(at[1] / step) * step;
    this.shadeAt[2] = SKY.shadeKm;
    this.shadeFrom[0] = this.drift[0]; this.shadeFrom[1] = this.drift[1];
    const p = this.progShade.use();
    this._bind(p, [['uShape', gl.TEXTURE_3D, this.shape], ['uFray', gl.TEXTURE_3D, this.fray]]);
    p.vec4('uLayer', ...this.layer)
      .vec4('uDrift', this.drift[0], this.drift[1], this.driftHigh[0], this.driftHigh[1])
      .vec4('uShadeAt', this.shadeAt[0], this.shadeAt[1], this.shadeAt[2], 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
    this.shadeAge = 0;
  }

  _bind(prog, list) {
    const gl = this.gl;
    list.forEach(([name, target, tex], i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(target, tex);
      gl.bindSampler(i, null);
      prog.int(name, i);
    });
    gl.activeTexture(gl.TEXTURE0);
  }

  /** What the sky gives a surface facing this way, as skyAround() in the shaders; nought for the mean of all of them. */
  gives(x, y, z, out) {
    const L = this.around;
    for (let c = 0; c < 3; c++) {
      out[c] = Math.max(0, L[c] * 0.282095
        + (L[3 + c] * y + L[6 + c] * z + L[9 + c] * x) * 0.488603
        + (L[12 + c] * x * y + L[15 + c] * y * z + L[21 + c] * x * z) * 1.092548
        + (x || y || z ? L[18 + c] * 0.315392 * (3 * z * z - 1) : 0) + L[24 + c] * 0.546274 * (x * x - y * y));
    }
    return out;
  }

  /** The textures a pass needs to look at the sky, by the names it knows them. */
  textures() {
    const older = this.maps[(this.turn + 1) % 3], newer = this.maps[(this.turn + 2) % 3];
    return {
      uSkyMap: this.tex, uCloudOld: older ? older.tex : this.tex, uCloudNew: newer ? newer.tex : this.tex,
      uShadeMap: this.shadeMap,
    };
  }

  /** And everything else it needs. */
  give(prog, eye) {
    const older = this.maps[(this.turn + 1) % 3], newer = this.maps[(this.turn + 2) % 3];
    const have = this.clouds && older && !this.fresh ? 1 : 0;
    if (have) {
      const x = eye[0] / 1000, z = eye[2] / 1000;
      prog.vec4('uCloudMove',
        this.drift[0] - older.drift[0] - (x - older.eye[0]), this.drift[1] - older.drift[1] - (z - older.eye[1]),
        this.drift[0] - newer.drift[0] - (x - newer.eye[0]), this.drift[1] - newer.drift[1] - (z - newer.eye[1]));
    }
    // The last levels are a handful of texels for the whole sky.
    const levels = Math.max(0, Math.floor(Math.log2(Math.max(1, this.width))) - 3);
    return prog
      .vec4('uCloudMix', this.strip / SKY.strips, have, have ? newer.height : 1, levels)
      .vec4('uShadeAt', this.shadeAt[0] + this.drift[0] - this.shadeFrom[0],
        this.shadeAt[1] + this.drift[1] - this.shadeFrom[1], this.shadeAt[2] || 1, have ? this.shadeShare : 0)
      .vec3v('uSkyLight', this.around);
  }

  dispose() {
    const gl = this.gl;
    this._dropMaps();
    for (const t of [this.tex, this.shape, this.fray, this.shadeMap]) gl.deleteTexture(t);
    gl.deleteFramebuffer(this.fbo);
  }
}
