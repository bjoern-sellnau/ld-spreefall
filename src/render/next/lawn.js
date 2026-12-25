// Grass for the second renderer: the map of where it grows and the patches
// that are drawn. The shaders and the reasons are in src/shaders/lawn.js.

import { createProgram, createTexture } from '../../engine/gl.js';
import { tileMesh } from '../../engine/world.js';
import { LAWN_MAP_VS, LAWN_MAP_FS, BLADE_VS, BLADE_FS, PATCH } from '../../shaders/lawn.js';
import { MAT, VERTEX_STRIDE } from '../../shared/constants.js';

/** Blades to a patch where they are thickest, at the full amount: six hundred to the square metre. */
const BLADES = 2400;
/** Up to how far off a blade has this many joints. */
const JOINTS = [[4, 3], [11, 2], [Infinity, 1]];
/** How many patches there can be. */
const MOST = 4096;
/** How far you walk before the map is drawn again, and how many frames it is good for. */
const STRIDE = 3, KEEPS = 40;
/** The byte of a vertex that says what it is made of. */
const MATERIAL = 14;

/** Of the blades of a patch, how many are left this far off: the same sum as in the shader. */
export const keptAt = (d) => Math.min(1, Math.pow(4 / Math.max(d, 0.1), 1.3));

/** Whether anything grows on a tile. Looked up once, and again when it was cut. */
export function hasGreen(mesh) {
  const bytes = new Uint8Array(mesh.buffer, mesh.vOff, mesh.vCount * VERTEX_STRIDE);
  for (let i = MATERIAL; i < bytes.length; i += VERTEX_STRIDE) {
    if (bytes[i] === MAT.GRASS || bytes[i] === MAT.WOODLAND) return true;
  }
  return false;
}

/**
 * The patches round the eye that can be in the picture, near ones first.
 *
 * @param {number[]} eye @param {number[]} ahead where the camera looks @param {number} cosine
 *   of the widest angle anything in the picture is off that
 * @param {number} reach how far the grass goes
 * @param {Float32Array} out two numbers a patch
 * @returns {{rings: {from: number, count: number, near: number}[], count: number}}
 */
export function patchesRound(eye, ahead, cosine, reach, out) {
  const edges = [0, 2, 4, 6, 8, 11, 15, 20, 27, 36, Infinity];
  const rings = edges.slice(0, -1).map((near) => ({ near, list: [] }));
  const x0 = Math.floor((eye[0] - reach) / PATCH), x1 = Math.floor((eye[0] + reach) / PATCH);
  const z0 = Math.floor((eye[2] - reach) / PATCH), z1 = Math.floor((eye[2] + reach) / PATCH);
  const round = PATCH * 0.7072;
  const flat = Math.hypot(ahead[0], ahead[2]);
  for (let z = z0; z <= z1; z++) {
    for (let x = x0; x <= x1; x++) {
      const dx = (x + 0.5) * PATCH - eye[0], dz = (z + 0.5) * PATCH - eye[2];
      const d = Math.hypot(dx, dz), near = Math.max(0, d - round);
      if (near > reach) continue;
      // Behind you, or off to the side. Looking steeply up or down there is
      // no side.
      if (d > round * 2 && flat > 0.75) {
        const away = (dx * ahead[0] + dz * ahead[2]) / (d * flat);
        const slack = round / d;
        if (away < cosine - slack) continue;
      }
      let k = 0;
      while (near >= edges[k + 1]) k++;
      rings[k].list.push(x * PATCH, z * PATCH);
    }
  }
  let count = 0;
  const full = [];
  for (const ring of rings) {
    const n = Math.min(ring.list.length / 2, out.length / 2 - count);
    if (n <= 0) continue;
    for (let i = 0; i < n * 2; i++) out[count * 2 + i] = ring.list[i];
    full.push({ from: count, count: n, near: ring.near });
    count += n;
  }
  return { rings: full, count };
}

export class Lawn {
  /** @param {import('../renderer.js').Renderer} r @param {(src: string) => string} toGBuffer */
  constructor(r, toGBuffer) {
    this.r = r;
    const gl = this.gl = r.gl;
    this.map = createProgram(gl, LAWN_MAP_VS, LAWN_MAP_FS, 'lawn.map');
    this.blades = createProgram(gl, BLADE_VS, toGBuffer(BLADE_FS), 'lawn');
    this.blades.first((p) => p.int('uLawn', 0));
    this.at = [0, 0, 1, 0];
    this.size = 0;
    this.age = Infinity;
    this.seen = '';
    this.green = false;
    this.count = 0;
    this.patches = new Float32Array(MOST * 2);
    this.vao = gl.createVertexArray();
    this.vbo = gl.createBuffer();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.patches.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(5);
    gl.vertexAttribPointer(5, 2, gl.FLOAT, false, 8, 0);
    gl.vertexAttribDivisor(5, 1);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  get bytes() { return this.size * this.size * 12; }

  _fit(size) {
    if (size === this.size) return;
    this.dispose();
    const gl = this.gl;
    this.size = size;
    this.texture = createTexture(gl, {
      internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, width: size, height: size,
    });
    this.depth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, size, size);
    this.fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texture, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.depth);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.age = Infinity;
  }

  /**
   * Draws the map again if it has to be: before the surfaces, because it has
   * a target of its own.
   */
  chart(eye, q) {
    const reach = this.r.options.grass === false ? 0 : q.lawnReach || 0;
    this.on = false;
    // From a roof or a cockpit nobody sees a blade.
    if (!reach) return;
    const gl = this.gl, r = this.r;
    this._fit(q.lawnMap);
    const half = reach + STRIDE + 1;
    const moved = Math.max(Math.abs(eye[0] - this.at[0]), Math.abs(eye[2] - this.at[1]));
    this.age++;
    // What a site is doing to the ground right now is followed frame by frame.
    if (moved > STRIDE || half !== this.at[2] || this.age > KEEPS || r.collapseCount !== this.sites || (r.collapseCount && this.age > 2)) {
      this.age = 0;
      this.sites = r.collapseCount;
      const texel = half * 2 / this.size;
      // A whole number of texels on, or every blade would twitch.
      const x = Math.round(eye[0] / texel) * texel, z = Math.round(eye[2] / texel) * texel;
      this.at = [x, z, half, Math.round(eye[1])];
      const list = r.tiles.collectBox(x - half, z - half, x + half, z + half, this._list || (this._list = []));
      this.green = false;
      for (const tile of list) {
        if (tile.green === undefined) tile.green = !!tile.vao && hasGreen(tileMesh(r.tiles.world.tiles[tile.index]));
        this.green = this.green || tile.green;
      }
      if (this.green) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
        gl.viewport(0, 0, this.size, this.size);
        gl.colorMask(true, true, true, true);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
        gl.disable(gl.CULL_FACE);
        gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
        gl.clearBufferfv(gl.DEPTH, 0, [1]);
        this.map.use().vec4('uMapAt', this.at[0], this.at[1], this.at[2], this.at[3]);
        r._uploadCollapses(this.map);
        for (const tile of list) {
          if (!tile.vao) continue;
          this.map.vec3('uTileOrigin', tile.ox, 0, tile.oz);
          gl.bindVertexArray(tile.vao);
          gl.drawElements(gl.TRIANGLES, tile.count, tile.indexType, 0);
        }
        gl.bindVertexArray(null);
        gl.enable(gl.CULL_FACE);
      }
    }
    this.on = this.green;
  }

  /** The blades, into the surfaces. @returns {{draws: number, tris: number}} */
  draw(camera, q, pixel) {
    this.count = 0;
    if (!this.on) return { draws: 0, tris: 0 };
    const gl = this.gl, r = this.r, eye = camera.position;
    // Half of the picture from corner to corner, as an angle.
    const wide = Math.hypot(1 / camera.proj[0], 1 / camera.proj[5]);
    const got = patchesRound(eye, camera.forward, 1 / Math.hypot(1, wide), q.lawnReach, this.patches);
    if (!got.count) return { draws: 0, tris: 0 };
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.patches, 0, got.count * 2);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(this.vao);
    const p = this.blades.use().vec4('uMapAt', this.at[0], this.at[1], this.at[2], this.at[3])
      .vec4('uBreeze', Math.sin(r.windYaw), Math.cos(r.windYaw), r.weather ? r.weather.wind || 0 : 0.12, 0);
    const many = Math.round(BLADES * q.lawnThick);
    let draws = 0, tris = 0;
    for (const ring of got.rings) {
      const joints = JOINTS.find(([to]) => ring.near < to)[1];
      const blades = Math.ceil(many * keptAt(ring.near));
      p.vec4('uGrass', q.lawnReach, many, joints, pixel);
      gl.vertexAttribPointer(5, 2, gl.FLOAT, false, 8, ring.from * 8);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, blades * (joints * 6 - 3), ring.count);
      draws++;
      tris += blades * (joints * 2 - 1) * ring.count;
      this.count += blades * ring.count;
    }
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.enable(gl.CULL_FACE);
    return { draws, tris };
  }

  dispose() {
    const gl = this.gl;
    if (this.texture) gl.deleteTexture(this.texture);
    if (this.fbo) gl.deleteFramebuffer(this.fbo);
    if (this.depth) gl.deleteRenderbuffer(this.depth);
    this.texture = this.fbo = this.depth = null;
    this.size = 0;
  }
}
