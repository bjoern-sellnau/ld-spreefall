// Trees for the second renderer: what the card has to be given for them.
//
//   the table      tufts and tubes of every kind of tree, src/render/next/grow.js
//   the leaves     four small pictures of a tuft, painted when the page starts
//   the pictures   every kind of tree from eighteen sides, taken once
//   who is near    the trees round you, in order of how far they are
//
// Near you a tree is limbs and tufts, some two thousand triangles of it under
// your nose and a few hundred across the street. Past that it is one square
// with a picture on it, which is a tenth of what the three flat discs of the
// first renderer took, and it throws its own shade. The shaders are in
// src/shaders/woods.js.

import { createProgram } from '../../engine/gl.js';
import { FULLSCREEN_VS } from '../../shaders/common.js';
import {
  TUFT_VS, TUFT_FS, LIMB_VS, LIMB_FS, BARK_FS, SHRINK_FS, PICTURE_VS, PICTURE_FS, SIDES, HEIGHTS, HEIGHT_ANGLES, SPAN,
  BARK_LAYER, forPictures, forShadows,
} from '../../shaders/woods.js';
import { growTable, tuftsAt, limbsAt, dice, KINDS, TUFTS, LIMBS, LIMB_SIDES, LIMB_RINGS } from './grow.js';

/** Texels a side of one of the pictures, and how much larger it is taken. */
const PICTURE = 192, FINER = 2;
/** Texels a side of a tuft. */
const LEAVES = 512;
/** The most trees that are ever made of tufts at once. */
const MOST = 1024;
/** How wide the change from tufts to pictures is, in metres. */
const CHANGE = 7;
const PER_LIMB = LIMB_SIDES * LIMB_RINGS * 6;

/**
 * One tuft: a few hundred leaves on a round patch. In red and green goes how
 * each leaf lies, in blue how much light it gets where it is in the heap, in
 * alpha whether there is one.
 */
function paintTuft(g, size, roll, lime) {
  g.clearRect(0, 0, size, size);
  const wave = roll() * 7, other = roll() * 7;
  const byte = (v) => Math.round(255 * Math.min(1, Math.max(0, v)));
  const colour = (nx, ny, light) => `rgb(${byte(0.5 + nx * 0.5)},${byte(0.5 + ny * 0.5)},${byte(light)})`;
  // The twigs, which show where the leaves let them.
  g.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    const a = (i + roll() * 0.7) / 9 * Math.PI * 2, r = size * (0.24 + 0.16 * roll());
    g.strokeStyle = colour(0, 0, 0.20);
    g.lineWidth = size * 0.008;
    g.beginPath();
    g.moveTo(size / 2, size / 2);
    g.quadraticCurveTo(size / 2 + Math.cos(a + 0.3) * r * 0.6, size / 2 + Math.sin(a + 0.3) * r * 0.6,
      size / 2 + Math.cos(a) * r, size / 2 + Math.sin(a) * r);
    g.stroke();
  }
  const many = lime ? 560 : 660;
  for (let i = 0; i < many; i++) {
    const a = roll() * Math.PI * 2;
    const rim = 0.385 + 0.045 * Math.sin(a * 3 + wave) + 0.035 * Math.sin(a * 7 + other);
    const r = Math.pow(roll(), 0.62) * rim * size;
    // Eight centimetres or so, on a tree of fourteen metres.
    const long = size * (0.046 + 0.024 * roll()), wide = long * (lime ? 0.50 : 0.36);
    const way = a + (roll() - 0.5) * 2.4;
    const light = 0.10 + 0.78 * Math.pow(i / many, 1.1) + (roll() - 0.5) * 0.24;
    const tx = (roll() - 0.5) * 0.9, ty = (roll() - 0.5) * 0.9;
    g.save();
    g.translate(size / 2 + Math.cos(a) * r, size / 2 + Math.sin(a) * r);
    g.rotate(way);
    // Folded a little along the middle, so the two halves lie differently.
    for (const half of [-1, 1]) {
      const fx = -Math.sin(way) * half * 0.34, fy = Math.cos(way) * half * 0.34;
      g.fillStyle = colour(tx + fx, ty + fy, light * (half > 0 ? 1 : 0.88));
      g.beginPath();
      g.moveTo(-long * 0.5, 0);
      if (lime) g.bezierCurveTo(-long * 0.62, wide * 1.15 * half, long * 0.02, wide * 0.95 * half, long * 0.5, 0);
      else g.bezierCurveTo(-long * 0.30, wide * 1.05 * half, long * 0.12, wide * 0.70 * half, long * 0.5, 0);
      g.closePath();
      g.fill();
    }
    g.restore();
  }
}

/** @returns {{data: Uint8Array, size: number, layers: number}} */
export function paintLeaves(doc = document) {
  const canvas = doc.createElement('canvas');
  canvas.width = canvas.height = LEAVES;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const layers = 4, one = LEAVES * LEAVES * 4;
  const data = new Uint8Array(one * layers);
  const roll = dice(20);
  for (let k = 0; k < layers; k++) {
    paintTuft(g, LEAVES, roll, k > 1);
    const px = g.getImageData(0, 0, LEAVES, LEAVES).data;
    for (let i = 0; i < one; i += 4) {
      // Where there is no leaf there is still the colour of one, or every
      // leaf would have a dark rim as soon as the picture is made smaller.
      if (px[i + 3] < 8) { data[k * one + i] = 128; data[k * one + i + 1] = 128; data[k * one + i + 2] = 150; } else {
        data[k * one + i] = px[i]; data[k * one + i + 1] = px[i + 1]; data[k * one + i + 2] = px[i + 2];
      }
      data[k * one + i + 3] = px[i + 3];
    }
  }
  return { data, size: LEAVES, layers };
}

/**
 * Trees in the order of how far they are, on the card. There are two such
 * rows: all that are near, which throw shade whether you see them or not, and
 * of those the ones that can be in the picture.
 */
class Row {
  constructor(gl) {
    this.gl = gl;
    this.trees = new Float32Array(MOST * 5);
    this.off = new Float32Array(MOST);
    this.count = 0;
    this.vao = gl.createVertexArray();
    this.vbo = gl.createBuffer();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.trees.byteLength, gl.DYNAMIC_DRAW);
    for (const at of [5, 6]) { gl.enableVertexAttribArray(at); gl.vertexAttribDivisor(at, 1); }
    this._from(0);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  /** The trees from the nth on: this version of the card's language has no way to say so in the draw. */
  _from(n) {
    const gl = this.gl;
    gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 20, n * 20);
    gl.vertexAttribPointer(6, 1, gl.FLOAT, false, 20, n * 20 + 16);
  }

  upload() {
    if (!this.count) return;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.trees, 0, this.count * 5);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  /** In groups that are about as far off as each other. `vertices(off)` says how much of a tree they get. */
  inGroups(vertices) {
    const gl = this.gl;
    let from = 0, triangles = 0, draws = 0;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    while (from < this.count) {
      // Two metres nearer than when they were counted, at the most.
      const off = Math.max(0, this.off[from] - 2);
      let to = from + 1;
      while (to < this.count && (to - from < 4 || this.off[to] - 2 < off * 1.22 + 2)) to++;
      this._from(from);
      const n = vertices(off);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, n, to - from);
      triangles += n / 3 * (to - from);
      draws++;
      from = to;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindVertexArray(null);
    return { draws, triangles };
  }
}

export class Woods {
  /** @param {import('../renderer.js').Renderer} r @param {(src: string) => string} toGBuffer */
  constructor(r, toGBuffer) {
    this.r = r;
    const gl = this.gl = r.gl;
    const started = performance.now();
    const make = (vs, fs, name, how = (s) => s) => createProgram(gl, how(vs), how(fs), name);
    this.tufts = make(TUFT_VS, toGBuffer(TUFT_FS), 'tufts');
    this.limbs = make(LIMB_VS, toGBuffer(LIMB_FS), 'limbs');
    this.pictures = make(PICTURE_VS, toGBuffer(PICTURE_FS), 'pictures');
    this.tuftShade = make(TUFT_VS, TUFT_FS, 'tufts.shade', forShadows);
    this.limbShade = make(LIMB_VS, LIMB_FS, 'limbs.shade', forShadows);
    this.pictureShade = make(PICTURE_VS, PICTURE_FS, 'pictures.shade', forShadows);
    // These are only needed until the pictures are taken.
    this.bake = {
      bark: make(FULLSCREEN_VS, BARK_FS, 'bark'),
      tufts: make(TUFT_VS, TUFT_FS, 'tufts.picture', forPictures),
      limbs: make(LIMB_VS, LIMB_FS, 'limbs.picture', forPictures),
      shrink: make(FULLSCREEN_VS, SHRINK_FS, 'pictures.shrink'),
    };
    const onUnits = (p) => p.int('uGrown', 0).int('uLeaves', 1).int('uLook', 2).int('uShape', 3);
    for (const p of [this.tufts, this.limbs, this.pictures, this.tuftShade, this.limbShade, this.pictureShade,
      this.bake.tufts, this.bake.limbs, this.bake.shrink]) p.first(onUnits);

    const table = growTable();
    this.grown = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.grown);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, table.width, table.height, 0, gl.RGBA, gl.FLOAT, table.data);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);

    const leaves = paintLeaves(), stack = leaves.layers + 2;
    this.leaves = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.leaves);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.log2(LEAVES) + 1, gl.RGBA8, LEAVES, LEAVES, stack);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 0, LEAVES, LEAVES, leaves.layers, gl.RGBA, gl.UNSIGNED_BYTE, leaves.data);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);

    this.near = new Row(gl);
    this.seen = new Row(gl);
    this.gatheredAt = [1e9, 1e9];
    this.seenTurn = -1;
    this.range = 0;

    this.bytes = Math.round(table.data.byteLength + LEAVES * LEAVES * 4 * stack * 4 / 3
      + 2 * 4 * 4 / 3 * PICTURE * PICTURE * SIDES * HEIGHTS * KINDS.length);
    this.millis = Math.round(performance.now() - started);
  }

  /** What has to be drawn once, as soon as the programs are there. */
  begin() {
    const gl = this.gl, started = performance.now();
    this._paintBark();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.leaves);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    this._takePictures();
    for (const k in this.bake) gl.deleteProgram(this.bake[k].handle);
    this.bake = null;
    this.millis += Math.round(performance.now() - started);
  }

  _give() {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.leaves);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.look);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.shape);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.grown);
  }

  /** Two sorts of bark, into the last two of the small pictures. */
  _paintBark() {
    const gl = this.gl;
    const p = this.bake.bark.use();
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, LEAVES, LEAVES);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.colorMask(true, true, true, true);
    gl.bindVertexArray(this.r.emptyVao);
    for (let k = 0; k < 2; k++) {
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.leaves, 0, BARK_LAYER + k);
      p.float('uKind', k);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fbo);
  }

  /**
   * Every kind from every side. Each is taken larger than it is kept and then
   * made smaller, so that the edge of a leaf is a share of a texel and not a
   * step, and laid into one large sheet.
   */
  _takePictures() {
    const gl = this.gl, bake = this.bake;

    const sheet = (w, h, levels) => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA8, w, h);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      return tex;
    };
    const into = (a, b, depth) => {
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, a, 0);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, b, 0);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
      if (depth) gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      if (status !== gl.FRAMEBUFFER_COMPLETE) throw new Error(`pictures of trees: 0x${status.toString(16)}`);
      return fbo;
    };

    const large = PICTURE * FINER, cols = SIDES * HEIGHTS, rows = KINDS.length;
    const bigLook = sheet(large, large, 2), bigShape = sheet(large, large, 2);
    const depth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, large, large);
    const bigFbo = into(bigLook, bigShape, depth);
    this.look = sheet(PICTURE * cols, PICTURE * rows, 5);
    this.shape = sheet(PICTURE * cols, PICTURE * rows, 5);
    const fbo = into(this.look, this.shape, null);

    this._give();
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.colorMask(true, true, true, true);
    gl.bindVertexArray(this.r.emptyVao);
    const m = new Float32Array(16);
    for (let k = 0; k < rows; k++) {
      for (let c = 0; c < cols; c++) {
        const az = (c % SIDES) / SIDES * Math.PI * 2, el = HEIGHT_ANGLES[Math.floor(c / SIDES)];
        const dx = Math.sin(az) * Math.cos(el), dy = Math.sin(el), dz = Math.cos(az) * Math.cos(el);
        const l = Math.hypot(dz, dx);
        const rx = dz / l, rz = -dx / l;
        const ux = dy * rz, uy = dz * rx - dx * rz, uz = -dy * rx;
        // Looked at from far off, with the middle of the tree in the middle.
        m.set([rx / SPAN, ux / SPAN, -dx / 1.2, 0, 0, uy / SPAN, -dy / 1.2, 0,
          rz / SPAN, uz / SPAN, -dz / 1.2, 0, 0, -uy * 0.5 / SPAN, dy * 0.5 / 1.2, 1]);
        gl.bindFramebuffer(gl.FRAMEBUFFER, bigFbo);
        gl.viewport(0, 0, large, large);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        gl.depthMask(true);
        gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
        gl.clearBufferfv(gl.COLOR, 1, [0, 0, 0, 0]);
        gl.clearBufferfv(gl.DEPTH, 0, [1]);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.activeTexture(gl.TEXTURE3);
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.activeTexture(gl.TEXTURE0);
        for (const p of [bake.limbs, bake.tufts]) p.use().mat4('uInto', m).vec4('uFrom', dx, dy, dz, 1).float('uKind', k);
        bake.limbs.use();
        gl.drawArrays(gl.TRIANGLES, 0, LIMBS * PER_LIMB);
        bake.tufts.use();
        gl.drawArrays(gl.TRIANGLES, 0, TUFTS * 6);

        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, bigLook);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.activeTexture(gl.TEXTURE3);
        gl.bindTexture(gl.TEXTURE_2D, bigShape);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.viewport(c * PICTURE, k * PICTURE, PICTURE, PICTURE);
        gl.disable(gl.DEPTH_TEST);
        bake.shrink.use().float('uLevel', Math.log2(FINER));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    for (const tex of [this.look, this.shape]) {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindVertexArray(null);
    gl.deleteFramebuffer(bigFbo);
    gl.deleteFramebuffer(fbo);
    gl.deleteRenderbuffer(depth);
    gl.deleteTexture(bigLook);
    gl.deleteTexture(bigShape);
  }

  /** Who is near: asked every frame, answered again once you have walked two steps. */
  gather(eye, range) {
    const tiles = this.r.tiles;
    const mx = eye[0] - this.gatheredAt[0], mz = eye[2] - this.gatheredAt[1];
    if (mx * mx + mz * mz < 4 && tiles.treeTurn === this.seenTurn && range === this.range) return;
    this.gatheredAt[0] = eye[0]; this.gatheredAt[1] = eye[2];
    this.seenTurn = tiles.treeTurn;
    this.range = range;
    const reach = range + 2.5, r2 = reach * reach;
    const found = [];
    for (const tile of tiles.resident.values()) {
      const t = tile.trees;
      if (!t) continue;
      // A tree stands on its tile, but what the tile draws may end before it.
      if (tile.minX - 40 > eye[0] + reach || tile.maxX + 40 < eye[0] - reach
        || tile.minZ - 40 > eye[2] + reach || tile.maxZ + 40 < eye[2] - reach) continue;
      for (let i = 0; i < t.length; i += 5) {
        const dx = t[i] - eye[0], dz = t[i + 2] - eye[2], d2 = dx * dx + dz * dz;
        if (d2 < r2) found.push({ d2, t, i });
      }
    }
    found.sort((a, b) => a.d2 - b.d2);
    const near = this.near;
    near.count = Math.min(MOST, found.length);
    for (let k = 0; k < near.count; k++) {
      const { t, i, d2 } = found[k];
      near.trees.set(t.subarray(i, i + 5), k * 5);
      near.off[k] = Math.sqrt(d2);
    }
    near.upload();
  }

  /** Of the near ones, those that can be in the picture. A tree that falls may lie its own length away. */
  _look(camera) {
    const { trees, off, count } = this.near, seen = this.seen;
    const about = this.r.fireCount ? 1.15 : 0.62;
    seen.count = 0;
    for (let k = 0; k < count; k++) {
      const x = trees[k * 5], y = trees[k * 5 + 1], z = trees[k * 5 + 2], h = trees[k * 5 + 3], w = h * about;
      if (!camera.frustum.containsAabb(x - w, y - 1, z - w, x + w, y + h * 1.12, z + w)) continue;
      for (let i = 0; i < 5; i++) seen.trees[seen.count * 5 + i] = trees[k * 5 + i];
      seen.off[seen.count++] = off[k];
    }
    seen.upload();
  }

  /**
   * Into the surfaces, as the camera sees them.
   * @param {Array} visible the tiles in the picture
   */
  draw(camera, visible, q) {
    const gl = this.gl, r = this.r;
    this.gather(camera.position, q.treeTufts);
    this._look(camera);
    this._give();
    gl.disable(gl.CULL_FACE);
    let draws = 0, tris = 0;
    if (this.seen.count) {
      r._uploadFires(this.limbs.use().vec4('uRange', q.treeTufts, CHANGE, 0, 0));
      let got = this.seen.inGroups((off) => limbsAt(off) * PER_LIMB);
      draws += got.draws; tris += got.triangles;
      r._uploadFires(this.tufts.use().vec4('uRange', q.treeTufts, CHANGE, 0, 0).vec4('uFrom', 0, 0, 0, 0));
      got = this.seen.inGroups((off) => tuftsAt(off) * 6);
      draws += got.draws; tris += got.triangles;
    }
    r._uploadFires(this.pictures.use().vec4('uRange', q.treeTufts, CHANGE, 0, 0).vec4('uFrom', 0, 0, 0, 0));
    for (const tile of visible) {
      if (!tile.treeVao || tile.dist > q.farTreeDist) continue;
      gl.bindVertexArray(tile.treeVao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, tile.treeCount);
      draws++; tris += tile.treeCount * 2;
    }
    return { draws, tris };
  }

  /**
   * Into a shadow map. The one round your feet gets every tuft, so that the
   * light under a tree comes down in flecks; the others get the pictures,
   * looked at from where the light is.
   *
   * @param {Float32Array} into the light's matrix @param {boolean} close
   * @param {(tile: object) => boolean} within whether a tile matters to it
   */
  shade(into, light, close, within, eye, q) {
    const gl = this.gl, r = this.r;
    this.gather(eye, q.treeTufts);
    this._give();
    let draws = 0;
    const range = close ? q.treeTufts : 0;
    if (close && this.near.count) {
      r._uploadFires(this.limbShade.use().mat4('uInto', into).vec4('uRange', range, CHANGE, 0, 0));
      draws += this.near.inGroups((off) => limbsAt(off) * PER_LIMB).draws;
      r._uploadFires(this.tuftShade.use().mat4('uInto', into).vec4('uRange', range, CHANGE, 0, 0)
        .vec4('uFrom', light[0], light[1], light[2], 1));
      // Not a third of them: of the light that falls on a crown about a
      // seventh finds its way, and comes down in flecks.
      draws += this.near.inGroups((off) => Math.ceil(tuftsAt(off) * 0.27) * 6).draws;
    }
    r._uploadFires(this.pictureShade.use().mat4('uInto', into).vec4('uRange', range, CHANGE, 0, 0)
      .vec4('uFrom', light[0], light[1], light[2], 1));
    for (const tile of r.tiles.resident.values()) {
      if (!tile.treeVao || !within(tile)) continue;
      gl.bindVertexArray(tile.treeVao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, tile.treeCount);
      draws++;
    }
    return draws;
  }
}
