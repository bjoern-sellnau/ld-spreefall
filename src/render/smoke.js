// Draws what is in the air: src/game/puffs.js says where it is,
// src/engine/puffmaps.js what it looks like, src/shaders/smoke.js how it is
// lit. Here it is put in order from the back to the front, given the light
// that reaches it, and held to what the tier can afford.
//
// What smoke costs is not how many puffs there are but how much of the screen
// they cover, one over the other: a cloud that is all round you is a hundred
// layers of it. So the puffs are counted from the front to the back in
// screens, and where the tier's share is used up the ones behind are left
// out. They are behind so many others that nobody misses them.

import { createProgram } from '../engine/gl.js';
import { PuffMaps, PUFFS } from '../engine/puffmaps.js';
import { SMOKE, SMOKE_OVER_FS, VEIL } from '../shaders/smoke.js';
import { FULLSCREEN_VS } from '../shaders/common.js';
import { toNext } from '../shaders/gbuffer.js';
import { fireOf } from './lights.js';

const FLOATS = 24;
/** The same source, with the small lumps lit as well. */
const toFine = (src) => src.replace('#version 300 es\n', '#version 300 es\n#define FINE 1\n');
export const MOST_PUFFS = 1600;

/** What harms you, and so is there to be seen whatever has been switched off. */
const HARMS = new Set(['gas', 'steam']);

/**
 * How much of a puff is left with smoke and dust switched off, nought to one.
 * All of what burns, which goes as it cools, all of the gas and the steam out
 * of a burst pipe, of a tornado and of the head of a warhead's cloud: nobody
 * should walk into those because of a box that was not ticked.
 */
export const leftBare = (p) => (HARMS.has(p.kind) || p.ring || p.whirl ? 1 : Math.min(1, p.heat * 5));

export class Smoke {
  /**
   * @param {WebGL2RenderingContext} gl
   * @param {{toward: Function}} lamps what the fires and lamps put on a place
   */
  constructor(gl, lamps) {
    this.gl = gl;
    this.lamps = lamps;
    /** The puffs themselves: set by the game. */
    this.source = null;
    /** Whether smoke and dust are switched off, on the graphics page. */
    this.bare = false;
    /** What the sun gives, for the light in a cloud the eye is in. */
    this.sun = new Float32Array(3);
    /** The light from above, from round about and from the street, worked out by the renderer. */
    this.top = new Float32Array(3);
    this.side = new Float32Array(3);
    this.foot = new Float32Array(3);
    this.prog = createProgram(gl, SMOKE.vs, SMOKE.fs, 'smoke');
    this.next = null;
    this.over = null;
    /** The shadow of it all: the map, where it lies and how far it reaches. */
    this.veil = { prog: null, tex: null, fbo: null, size: 0, vao: null, vbo: null, data: null, count: 0, half: 0, deep: 1,
      at: [0, 0, 0], right: [1, 0, 0], up: [0, 1, 0] };
    this.maps = new PuffMaps();
    this.a = this.b = this.n = null;
    this.data = new Float32Array(MOST_PUFFS * FLOATS);
    this.count = 0;
    this.murk = [0, 0, 0, 0];
    this.box = [0, 0, 1, 1];        // the part of the screen that has any, nought to one
    this.stats = { shown: 0, screens: 0, left: 0 };
    this._keys = new Float64Array(MOST_PUFFS);
    this._lit = new Float32Array(6);
    this._fire = [0, 0, 0];

    this.vao = gl.createVertexArray();
    this.vbo = gl.createBuffer();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 6; i++) {
      gl.enableVertexAttribArray(5 + i);
      gl.vertexAttribPointer(5 + i, 4, gl.FLOAT, false, FLOATS * 4, i * 16);
      gl.vertexAttribDivisor(5 + i, 1);
    }
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  /** The second renderer's own two programs, ordered when it is made. */
  order() {
    if (this.next) return;
    this.next = createProgram(this.gl, toNext(SMOKE.vs), toFine(toNext(SMOKE.fs)), 'smoke.next');
    this.over = createProgram(this.gl, FULLSCREEN_VS, SMOKE_OVER_FS, 'smoke.over');
    this.veil.prog = createProgram(this.gl, VEIL.vs, VEIL.fs, 'smoke.veil');
  }

  /** The bytes it holds, for the debug panel. */
  get bytes() { return (this.a ? 2 * this.maps.size * this.maps.size * 4 * 1.33 + PUFFS.relief * PUFFS.relief * 4 * 1.33 : 0) + this.data.byteLength + this.veil.size * this.veil.size * 4; }

  /** A bit of the pictures a frame until they are all there: a hundredth of a second each. */
  ready() {
    if (this.a) return true;
    if (!this.maps.step()) return false;
    const gl = this.gl, S = this.maps.size;
    const give = (size, data, wrap, levels) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, levels);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
      return t;
    };
    gl.activeTexture(gl.TEXTURE0);
    // Past the fourth level a picture has points of its neighbour in it.
    this.a = give(S, this.maps.a, gl.CLAMP_TO_EDGE, 4);
    this.b = give(S, this.maps.b, gl.CLAMP_TO_EDGE, 4);
    this.n = give(PUFFS.relief, this.maps.lumps, gl.REPEAT, 8);
    gl.bindTexture(gl.TEXTURE_2D, null);
    this.maps.a = this.maps.b = this.maps.lumps = null;
    return true;
  }

  /**
   * Puts what is to be seen in order and the light on it.
   * @param {{position:number[], forward:number[], proj:Float32Array, viewProj:Float32Array}} camera
   * @param {number} screens how many layers of the whole screen there may be
   * @returns {number} how many are to be drawn
   */
  gather(camera, screens) {
    this.count = 0;
    this.murk[3] = 0;
    this.stats.shown = 0; this.stats.screens = 0; this.stats.left = 0;
    const src = this.source;
    if (!this.ready() || !src || !src.count) return 0;
    const L = src.list, eye = camera.position, m = camera.viewProj, keys = this._keys;
    const wide = camera.proj[0], tall = camera.proj[5], bare = this.bare;
    let n = 0, x0 = 1, y0 = 1, x1 = -1, y1 = -1, murk = 0, mr = 0, mg = 0, mb = 0;
    for (let i = 0; i < L.length && n < MOST_PUFFS; i++) {
      const p = L[i];
      if (!p.alive || p.wait > 0) continue;
      const left = bare ? leftBare(p) : 1;
      if (left < 0.02) continue;
      const w = m[3] * p.x + m[7] * p.y + m[11] * p.z + m[15], R = p.size * Math.max(1, p.tall);
      if (w < -R) continue;
      const x = m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12], y = m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13];
      const rx = R * wide, ry = R * tall;
      if (x - rx * 1.5 > w || x + rx * 1.5 < -w || y - ry * 1.5 > w || y + ry * 1.5 < -w) {
        if (w > R) continue;
      }
      const dx = p.x - eye[0], dy = p.y - eye[1], dz = p.z - eye[2], d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d < p.size && p.kind !== 'tongue') {
        // The eye is in it: what a square cannot show is put over everything.
        const k = left * p.thick * 2.2 / p.size * (1 - (d * d) / (p.size * p.size)) * (1 - p.age * p.age);
        murk += k;
        const sky = 0.5 * p.sky, sun = 0.30 * p.sun;
        mr += k * p.r * (this.top[0] * sky + this.side[0] * 0.35 + this.sun[0] * sun);
        mg += k * p.g * (this.top[1] * sky + this.side[1] * 0.35 + this.sun[1] * sun);
        mb += k * p.b * (this.top[2] * sky + this.side[2] * 0.35 + this.sun[2] * sun);
      }
      // By how far off it is, with the place in the list in the last digits.
      keys[n++] = Math.round(Math.min(d, 20000) * 256) * 2048 + i;
    }
    if (murk > 0) {
      this.murk[0] = mr / murk; this.murk[1] = mg / murk; this.murk[2] = mb / murk;
      this.murk[3] = Math.min(0.5, murk);
    }
    if (!n) return 0;
    const order = keys.subarray(0, n).sort();

    // From the front, as many screens as there may be.
    let used = 0, shown = 0;
    for (; shown < n && used < screens; shown++) {
      const p = L[order[shown] % 2048];
      const w = Math.max(0.4, m[3] * p.x + m[7] * p.y + m[11] * p.z + m[15]);
      const rx = p.size * wide / w, ry = p.size * p.tall * tall / w;
      const x = (m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12]) / w, y = (m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13]) / w;
      const ax = Math.max(-1, x - rx), bx = Math.min(1, x + rx), ay = Math.max(-1, y - ry), by = Math.min(1, y + ry);
      if (bx <= ax || by <= ay) continue;
      used += (bx - ax) * (by - ay) * 0.2;
      // Turned, its corners reach further than its sides.
      const more = 1.42;
      x0 = Math.min(x0, x - rx * more); x1 = Math.max(x1, x + rx * more); y0 = Math.min(y0, y - ry * more); y1 = Math.max(y1, y + ry * more);
    }
    const D = this.data, lit = this._lit;
    let o = 0;
    for (let i = shown - 1; i >= 0; i--) {
      const p = L[order[i] % 2048];
      D[o] = p.x; D[o + 1] = p.y; D[o + 2] = p.z; D[o + 3] = p.size;
      D[o + 4] = p.turn; D[o + 5] = p.tall; D[o + 6] = p.tile + p.seed * 0.999; D[o + 7] = p.floor;
      D[o + 8] = p.r; D[o + 9] = p.g; D[o + 10] = p.b; D[o + 11] = bare ? p.thick * leftBare(p) : p.thick;
      const fire = fireOf(p, this._fire);
      D[o + 12] = fire[0]; D[o + 13] = fire[1]; D[o + 14] = fire[2]; D[o + 15] = p.age;
      lit[0] = lit[1] = lit[2] = lit[3] = lit[4] = lit[5] = 0;
      if (this.lamps) this.lamps.toward(p.x, p.y, p.z, lit, p.size);
      D[o + 16] = lit[0]; D[o + 17] = lit[1]; D[o + 18] = lit[2]; D[o + 19] = p.sun;
      D[o + 20] = lit[3]; D[o + 21] = lit[4]; D[o + 22] = lit[5]; D[o + 23] = p.sky;
      o += FLOATS;
    }
    this.count = shown;
    this.box[0] = Math.max(0, x0 * 0.5 + 0.5); this.box[1] = Math.max(0, y0 * 0.5 + 0.5);
    this.box[2] = Math.min(1, x1 * 0.5 + 0.5); this.box[3] = Math.min(1, y1 * 0.5 + 0.5);
    this.stats.shown = shown; this.stats.screens = used; this.stats.left = n - shown;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, D, 0, shown * FLOATS);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    return shown;
  }

  /**
   * The shadow the clouds throw: draws the puffs as the sun sees them into a
   * small map that lies over all of them. A cloud that is a street wide gets
   * all of the map and one as wide as a district too, and then the small puffs
   * in it are left out, because they would be smaller than its dots.
   * @param {number[]} eye
   * @param {number[]} sun the way to it
   * @param {number} size of the map, in dots
   * @returns {boolean} whether there is any
   */
  shade(eye, sun, size) {
    const V = this.veil, gl = this.gl, src = this.source;
    V.half = 0; V.count = 0;
    if (!size || !this.a || !src || !src.count || sun[1] < 0.04) return false;
    // Two directions across the way to the sun, the first of them level.
    const l = Math.hypot(sun[0], sun[2]);
    const rx = l > 1e-3 ? sun[2] / l : 1, rz = l > 1e-3 ? -sun[0] / l : 0;
    const ux = sun[1] * rz, uy = sun[2] * rx - sun[0] * rz, uz = -sun[1] * rx;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity, w0 = Infinity, w1 = -Infinity;
    const L = src.list, bare = this.bare, counts = (p) => p.alive && p.wait <= 0 && p.size > 0.5 && p.kind !== 'tongue' && (!bare || leftBare(p) > 0.3)
      && p.thick * (1 - p.age) > 0.03 && (p.x - eye[0]) ** 2 + (p.z - eye[2]) ** 2 < 810000;
    for (const p of L) {
      if (!counts(p)) continue;
      const u = p.x * rx + p.z * rz, v = p.x * ux + p.y * uy + p.z * uz, w = p.x * sun[0] + p.y * sun[1] + p.z * sun[2], s = p.size;
      if (u - s < u0) u0 = u - s; if (u + s > u1) u1 = u + s;
      if (v - s < v0) v0 = v - s; if (v + s > v1) v1 = v + s;
      if (w - s < w0) w0 = w - s; if (w + s > w1) w1 = w + s;
    }
    if (u1 <= u0) return false;
    // In steps, or the dots would crawl over the street as the cloud grows.
    const half = 2 ** (Math.ceil(Math.log2(Math.max(10, (u1 - u0) * 0.53, (v1 - v0) * 0.53)) * 4) / 4), grid = half / 16;
    const u = Math.round((u0 + u1) / 2 / grid) * grid, v = Math.round((v0 + v1) / 2 / grid) * grid, w = (w0 + w1) / 2;
    const deep = Math.max(20, (w1 - w0) * 0.5), least = half * 0.014;
    V.half = half; V.deep = deep;
    V.right[0] = rx; V.right[1] = 0; V.right[2] = rz;
    V.up[0] = ux; V.up[1] = uy; V.up[2] = uz;
    for (let i = 0; i < 3; i++) V.at[i] = V.right[i] * u + V.up[i] * v + sun[i] * w - eye[i];
    if (!V.data) this._makeVeil();
    if (V.size !== size) this._sizeVeil(size);
    const D = V.data;
    let n = 0;
    for (const p of L) {
      if (!counts(p) || p.size < least) continue;
      const o = n++ * 8;
      D[o] = (p.x * rx + p.z * rz - u) / half;
      D[o + 1] = (p.x * ux + p.y * uy + p.z * uz - v) / half;
      D[o + 2] = 0.5 - (p.x * sun[0] + p.y * sun[1] + p.z * sun[2] + p.size * 0.5 - w) / (2 * deep);
      D[o + 3] = p.size / half;
      D[o + 4] = p.turn; D[o + 5] = p.tile; D[o + 6] = p.thick; D[o + 7] = p.age;
    }
    V.count = n;
    gl.bindFramebuffer(gl.FRAMEBUFFER, V.fbo);
    gl.viewport(0, 0, size, size);
    gl.clearBufferfv(gl.COLOR, 0, [1, 1, 1, 1]);
    gl.enable(gl.BLEND);
    // What gets through the one has to get through the next as well.
    gl.blendFuncSeparate(gl.ZERO, gl.SRC_COLOR, gl.ONE, gl.ONE);
    gl.blendEquationSeparate(gl.FUNC_ADD, gl.MIN);
    gl.bindBuffer(gl.ARRAY_BUFFER, V.vbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, D, 0, n * 8);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.a);
    gl.bindSampler(0, null);
    V.prog.use().int('uPuffA', 0);
    gl.bindVertexArray(V.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    gl.bindVertexArray(null);
    gl.blendEquation(gl.FUNC_ADD);
    gl.disable(gl.BLEND);
    return true;
  }

  _makeVeil() {
    const gl = this.gl, V = this.veil;
    V.data = new Float32Array(MOST_PUFFS * 8);
    V.vao = gl.createVertexArray();
    V.vbo = gl.createBuffer();
    gl.bindVertexArray(V.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, V.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, V.data.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 2; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    V.fbo = gl.createFramebuffer();
  }

  _sizeVeil(size) {
    const gl = this.gl, V = this.veil;
    if (V.tex) gl.deleteTexture(V.tex);
    V.tex = gl.createTexture();
    V.size = size;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, V.tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, size, size);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) {
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    }
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, V.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, V.tex, 0);
  }

  /** What every program that draws them is told. Units nought to two are theirs. */
  give(prog) {
    const gl = this.gl;
    prog.vec3v('uAirTop', this.top).vec3v('uAirSide', this.side).vec3v('uAirFoot', this.foot);
    [['uPuffA', this.a], ['uPuffB', this.b], ['uPuffN', this.n]].forEach(([name, tex], i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.bindSampler(i, null);
      prog.int(name, i);
    });
    gl.activeTexture(gl.TEXTURE0);
    return prog;
  }

  /** All of them, the furthest first, into whatever is bound. */
  draw() {
    const gl = this.gl;
    gl.disable(gl.CULL_FACE);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    // Light is added, and what lies behind is let through by as much as the
    // puff does not hide: so fire and smoke can lie in one heap.
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(this.vao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 12, this.count);
    gl.bindVertexArray(null);
    return 1;
  }

  /** For the tiers that draw them straight into the picture, against its depth buffer. */
  drawPlain(shadow0, shadow1) {
    if (!this.count) return 0;
    const gl = this.gl, prog = this.give(this.prog.use());
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, shadow0);
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, shadow1);
    gl.activeTexture(gl.TEXTURE0);
    prog.int('uShadow0', 4).int('uShadow1', 5);
    this.draw();
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    return 1;
  }
}
