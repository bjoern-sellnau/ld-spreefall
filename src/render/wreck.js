// What has come off a house, on the card: the pieces in the air, and what lies
// about where they came down.
//
// A piece in the air is a handful of triangles in one large buffer that all of
// them share, counted from the middle of the piece, with the number of the
// piece in every corner. How each one is turned and where it is at the moment
// is in a small texture that is sent once a frame, so a house coming down in
// three hundred pieces is one draw. The buffer is a ring: pieces are put in at
// one end and are let go at the other, and one that has gone before those in
// front of it is drawn as nothing until its turn comes.
//
// What has come to rest goes into the tile it lies in: a buffer of its own
// beside the tile's, in the same twenty bytes to the corner, so a landing does
// not send the whole street to the card again.
//
// Both are drawn by the shader that draws the city, in both renderers and in
// the shadow maps.

import { VERTEX_STRIDE } from '../shared/constants.js';
import { cityLayout } from '../engine/tiles.js';
import { BODY_SLOT } from '../shaders/world.js';

/** The unit the places of the pieces are read from. */
export const BODY_UNIT = 9;
/** How many pieces there can be at once. */
export const MOST_BODIES = 1024;
const WIDE = 64;

export class Wreck {
  /** @param {WebGL2RenderingContext} gl @param {number} corners room for so many */
  constructor(gl, corners = 1 << 17) {
    this.gl = gl;
    this.most = corners;
    this.mostI = corners * 3;
    const rows = MOST_BODIES / WIDE;
    /** Two texels a piece: how it is turned, then where it is and how large. */
    this.places = new Float32Array(WIDE * 2 * rows * 4);
    this.texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, WIDE * 2, rows);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindTexture(gl.TEXTURE_2D, null);
    // A tile has no pieces in it, so its corners read this instead, and it
    // has to be a whole number or the card will not draw.
    gl.vertexAttribI4ui(BODY_SLOT, 0, 0, 0, 0);
    this.vao = null;
    this.runs = [];          // what is in the ring, oldest first: {v, vn, i, in, live}
    this.free = [];          // numbers of pieces nobody has
    for (let i = MOST_BODIES - 1; i >= 0; i--) this.free.push(i);
    this.high = 0;           // one past the highest number in use
    this.litter = new Map(); // tile index -> what lies in it
    this.changed = false;
    this.stats = { pieces: 0, corners: 0, litter: 0 };
  }

  /** The buffers, made when the first house comes down and not before. */
  _open() {
    const gl = this.gl;
    this.vao = gl.createVertexArray();
    this.vbo = gl.createBuffer(); this.who = gl.createBuffer(); this.ibo = gl.createBuffer();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.most * VERTEX_STRIDE, gl.DYNAMIC_DRAW);
    cityLayout(gl);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.who);
    gl.bufferData(gl.ARRAY_BUFFER, this.most * 2, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(BODY_SLOT);
    gl.vertexAttribIPointer(BODY_SLOT, 1, gl.UNSIGNED_SHORT, 2, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.mostI * 4, gl.DYNAMIC_DRAW);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  /** A stretch of the ring, or nothing if there is none long enough. */
  _stretch(vn, inn) {
    while (this.runs.length && !this.runs[0].live) this.runs.shift();
    if (!this.runs.length) return vn <= this.most && inn <= this.mostI ? { v: 0, i: 0 } : null;
    const first = this.runs[0], last = this.runs[this.runs.length - 1];
    const v = last.v + last.vn, i = last.i + last.in;
    if (last.v >= first.v) {
      if (v + vn <= this.most && i + inn <= this.mostI) return { v, i };
      // Round to the front again, if those in front have gone.
      return vn <= first.v && inn <= first.i ? { v: 0, i: 0 } : null;
    }
    return v + vn <= first.v && i + inn <= first.i ? { v, i } : null;
  }

  /**
   * Takes a piece on.
   * @param {{bytes: Uint8Array, idx: Uint32Array, n: number, m: number}} mesh corners counted from its middle
   * @returns {null | {id: number}} what to call it by, or nothing if there is no room
   */
  add(mesh) {
    if (!mesh.n || !mesh.m || !this.free.length) return null;
    const at = this._stretch(mesh.n, mesh.m);
    if (!at) return null;
    if (!this.vao) this._open();
    const gl = this.gl, id = this.free.pop();
    const run = { v: at.v, vn: mesh.n, i: at.i, in: mesh.m, live: true, id };
    this.runs.push(run);
    const who = new Uint16Array(mesh.n).fill(id), idx = new Uint32Array(mesh.m);
    for (let k = 0; k < mesh.m; k++) idx[k] = mesh.idx[k] + at.v;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, at.v * VERTEX_STRIDE, mesh.bytes, 0, mesh.n * VERTEX_STRIDE);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.who);
    gl.bufferSubData(gl.ARRAY_BUFFER, at.v * 2, who);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
    gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, at.i * 4, idx);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    this.high = Math.max(this.high, id + 1);
    this.place(id, 0, 0, 0, 1, 0, -1000, 0, 0);
    return run;
  }

  /** Says where a piece is now. */
  place(id, qx, qy, qz, qw, x, y, z, size = 1) {
    const o = id * 8, p = this.places;
    p[o] = qx; p[o + 1] = qy; p[o + 2] = qz; p[o + 3] = qw;
    p[o + 4] = x; p[o + 5] = y; p[o + 6] = z; p[o + 7] = size;
    this.changed = true;
  }

  /** Lets a piece go. */
  drop(run) {
    if (!run.live) return;
    run.live = false;
    this.place(run.id, 0, 0, 0, 1, 0, -1000, 0, 0);
    this.free.push(run.id);
  }

  /** Whether there is anything to draw. */
  get any() { return this.litter.size > 0 || this.runs.length > 0; }

  /**
   * What lies in a tile, instead of what lay there.
   * @param {object} mesh with the lowest and the highest of it in minY, maxY
   */
  lay(index, ox, oz, mesh) {
    const gl = this.gl;
    let l = this.litter.get(index);
    if (!mesh || !mesh.m) { if (l) this._sweep(index, l); return; }
    if (!l) {
      l = { vao: gl.createVertexArray(), vbo: gl.createBuffer(), ibo: gl.createBuffer(), count: 0, corners: 0, ox, oz };
      gl.bindVertexArray(l.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, l.vbo);
      cityLayout(gl);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, l.ibo);
      this.litter.set(index, l);
    } else gl.bindVertexArray(l.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, l.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.bytes.subarray(0, mesh.n * VERTEX_STRIDE), gl.DYNAMIC_DRAW);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.idx.subarray(0, mesh.m), gl.DYNAMIC_DRAW);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    this.stats.litter += mesh.n - l.corners;
    l.count = mesh.m; l.corners = mesh.n;
    l.minY = mesh.minY === undefined ? -30 : mesh.minY; l.maxY = mesh.maxY === undefined ? 60 : mesh.maxY;
  }

  _sweep(index, l) {
    const gl = this.gl;
    gl.deleteVertexArray(l.vao); gl.deleteBuffer(l.vbo); gl.deleteBuffer(l.ibo);
    this.stats.litter -= l.corners;
    this.litter.delete(index);
  }

  /** Everything off the card, for a new game. */
  clear() {
    for (const [index, l] of [...this.litter]) this._sweep(index, l);
    for (const run of this.runs) this.drop(run);
    this.runs.length = 0;
    this.high = 0;
  }

  /** Sends where everything is, once a frame, before anything is drawn. */
  update() {
    const gl = this.gl;
    if (!this.changed) return;
    this.changed = false;
    while (this.runs.length && !this.runs[0].live) this.runs.shift();
    if (!this.runs.length) this.high = 0;
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    const rows = Math.max(1, Math.ceil(this.high / WIDE));
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, WIDE * 2, rows, gl.RGBA, gl.FLOAT, this.places);
    gl.bindTexture(gl.TEXTURE_2D, null);
    this.stats.pieces = this.runs.length;
  }

  /** The places of the pieces onto their unit, for whichever pass comes next. */
  bind() {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + BODY_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.activeTexture(gl.TEXTURE0);
  }

  /**
   * Draws all of it with a program that is set up already. Both sides, because
   * what has come down lies any way up.
   * @param {(index: number) => boolean} seen whether a tile is wanted
   */
  draw(prog, seen) {
    const gl = this.gl;
    let draws = 0, tris = 0;
    if (this.litter.size) {
      for (const [index, l] of this.litter) {
        if (!seen(index, l)) continue;
        prog.vec3('uTileOrigin', l.ox, 0, l.oz);
        gl.bindVertexArray(l.vao);
        gl.drawElements(gl.TRIANGLES, l.count, gl.UNSIGNED_INT, 0);
        draws++; tris += l.count / 3;
      }
    }
    if (this.runs.length) {
      prog.int('uPieces', 1);
      gl.bindVertexArray(this.vao);
      // The ring in one stretch, or in two where it goes round.
      let from = this.runs[0], last = from;
      const send = () => {
        const n = last.i + last.in - from.i;
        gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_INT, from.i * 4);
        draws++; tris += n / 3;
      };
      for (let k = 1; k < this.runs.length; k++) {
        const r = this.runs[k];
        if (r.i < last.i) { send(); from = r; }
        last = r;
      }
      send();
      prog.int('uPieces', 0);
    }
    return { draws, tris };
  }
}
