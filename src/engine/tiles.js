// Tile streaming. Uploads the tiles around the player, evicts the ones behind,
// and hands the renderer a frustum culled list every frame.

import { VERTEX_STRIDE } from '../shared/constants.js';
import { tileMesh } from './world.js';
import { AFAR, TOO_FEW } from './afar.js';

export const ATTRIB = {
  POSITION: 0,
  NORMAL: 1,
  UV: 2,
  PACKED: 3,
  HEIGHT: 4,
  INSTANCE: 5,
};

/** How much sooner a tile is drawn with fewer triangles in the smaller pictures, and later in the biggest. */
const SOONER = { low: 0.7, medium: 0.85, high: 1, ultra: 1.3 };
/** What the distances in AFAR are for: the picture as wide as it is without a scope. */
const PLAIN = Math.tan(34 * Math.PI / 180);
/** So many tiles are with whoever makes the lists at a time, and so many bytes of lists go to the card in one picture. */
const WAITING = 3, AT_ONCE = 400000;
/** The sun is half a degree wide: so much softer a shadow gets with every metre it has come. */
const SOFTER = 0.0093;

/** Which attribute is which in the twenty bytes of a corner. */
export function cityLayout(gl) {
  gl.enableVertexAttribArray(ATTRIB.POSITION);
  gl.vertexAttribIPointer(ATTRIB.POSITION, 3, gl.SHORT, VERTEX_STRIDE, 0);
  gl.enableVertexAttribArray(ATTRIB.NORMAL);
  gl.vertexAttribPointer(ATTRIB.NORMAL, 4, gl.BYTE, true, VERTEX_STRIDE, 6);
  gl.enableVertexAttribArray(ATTRIB.UV);
  gl.vertexAttribIPointer(ATTRIB.UV, 2, gl.SHORT, VERTEX_STRIDE, 10);
  gl.enableVertexAttribArray(ATTRIB.PACKED);
  gl.vertexAttribIPointer(ATTRIB.PACKED, 4, gl.UNSIGNED_BYTE, VERTEX_STRIDE, 14);
  gl.enableVertexAttribArray(ATTRIB.HEIGHT);
  gl.vertexAttribIPointer(ATTRIB.HEIGHT, 1, gl.UNSIGNED_SHORT, VERTEX_STRIDE, 18);
}

export class TileManager {
  constructor(gl, world, opts = {}) {
    this.gl = gl;
    this.world = world;
    this.resident = new Map();          // index -> gpu tile
    this.uploadRadius = opts.uploadRadius || 760;
    this.evictRadius = opts.evictRadius || 1000;
    this.quality = 'high';
    this.flying = false;
    this.maxResident = opts.maxResident || 520;
    this.uploadsPerFrame = opts.uploadsPerFrame || 6;
    this.visible = [];
    // Goes up by one whenever a tree comes or goes, so that whoever keeps a
    // list of them knows when to make it again (src/render/next/woods.js).
    this.treeTurn = 0;
    this.stats = { resident: 0, visible: 0, uploads: 0, triangles: 0, whole: 0, bytes: 0, skyline: 0 };
    this._queue = [];
    // Whoever makes the lists for afar (afar.js). Without them everything is
    // drawn as it is, which costs more and is never wrong.
    this.eye = [0, 0, 0];
    this.nearer = 1;
    this._turn = 0;
    this._asked = 0;
    this._made = [];
    this.hand = null;
    if (typeof Worker === 'function' && typeof document !== 'undefined') {
      try {
        this.hand = new Worker(new URL('./afarworker.js', import.meta.url), { type: 'module' });
        this.hand.onmessage = (e) => this._made.push(e.data);
        this.hand.onerror = () => { this.hand = null; };
      } catch { this.hand = null; }
    }

    // Tiles carrying something tall enough to be part of the skyline stay
    // resident wherever the player is. Without this the Fernsehturm, which is
    // two kilometres from the Gate, simply is not there when you look east, and
    // that view is the whole point of the fog. There are only a couple of dozen
    // of them and they cost about twelve thousand triangles in total.
    this.skyline = [];
    this.skylineSet = new Set();
    // Tiles the city does not have in memory yet. Without this the uploader
    // spends every frame queueing the same two hundred holes in the grid where
    // a district has not arrived.
    this.absent = new Set();
    this.addSkyline(world.tiles);
    // Districts come and go while the game runs, so the skyline grows with
    // them and whatever is on the card for a district that goes is freed.
    world.onDistrict = (district) => {
      for (const t of district.indices) this.absent.delete(t);
      this.addSkyline(district.manifest.tiles);
      for (const index of this.skyline) {
        if (!this.resident.has(index)) this.upload(index);
      }
    };
    world.onDrop = (district, indices) => {
      for (const t of indices) {
        this.evict(t);
        this.absent.delete(t);
        if (this.skylineSet.has(t)) {
          this.skylineSet.delete(t);
          const at = this.skyline.indexOf(t);
          if (at >= 0) this.skyline.splice(at, 1);
        }
      }
      this.stats.skyline = this.skyline.length;
    };
  }

  /**
   * Anything tall enough to be seen from the next district over stays
   * resident, wherever you are.
   *
   * @param {Array} records tile records, sparse or dense
   */
  addSkyline(records) {
    for (const rec of records) {
      if (!rec || rec.tris <= 0 || rec.max[1] <= 40) continue;
      const index = rec.t !== undefined ? rec.t : records.indexOf(rec);
      if (this.skylineSet.has(index)) continue;
      this.skyline.push(index);
      this.skylineSet.add(index);
    }
    this.stats.skyline = this.skyline.length;
  }

  /** Upload the skyline tiles once, before the first frame. */
  primeSkyline() {
    for (const index of this.skyline) if (!this.resident.has(index)) this.upload(index);
  }

  setQuality(tier) {
    this.quality = tier;
    if (tier === 'low') { this.uploadRadius = 460; this.evictRadius = 620; this.uploadsPerFrame = 3; }
    else if (tier === 'medium') { this.uploadRadius = 640; this.evictRadius = 860; this.uploadsPerFrame = 5; }
    else { this.uploadRadius = 900; this.evictRadius = 1200; this.uploadsPerFrame = 8; }
    if (this.flying) this._flightRadii();
  }

  /**
   * How far tiles come up while a fast travel flight is running.
   *
   * Nine hundred metres is a street. From four hundred metres up it is an
   * island: the camera looks down at about seventy five degrees and the
   * ground it can see runs to the horizon, so a disc of 1.8 km under it is
   * most of the view missing. The overflight build is what makes a bigger
   * disc affordable, at about twenty five thousand triangles a district.
   *
   * @param {boolean} on true while a flight is running
   */
  setFlying(on) {
    if (!!on === !!this.flying) return;
    this.flying = !!on;
    if (this.flying) this._flightRadii();
    else this.setQuality(this.quality || 'high');
  }

  _flightRadii() {
    const far = { low: 1600, medium: 2200 }[this.quality] || 2800;
    this.uploadRadius = far;
    this.evictRadius = far + 600;
    this.uploadsPerFrame = Math.max(this.uploadsPerFrame, 24);
  }

  upload(index) {
    const gl = this.gl;
    const world = this.world;
    const rec = world.tiles[index];
    if (!rec) { this.absent.add(index); return null; }
    const [ox, oz] = world.tileOrigin(index);
    // Its own buffer if the game has re-meshed it, the file's bytes if not.
    const m = tileMesh(rec);
    const tile = {
      index, ox, oz,
      minX: ox + m.min[0], minY: m.min[1], minZ: oz + m.min[2],
      maxX: ox + m.max[0], maxY: m.max[1], maxZ: oz + m.max[2],
      count: m.iCount,
      indexType: m.i32 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
      tris: m.tris,
      vao: null, vbo: null, ibo: null,
      treeVao: null, treeVbo: null, treeCount: 0, trees: null,
      // The lists for afar, where each begins and how long it is, once there
      // are any; which one it is drawn with; and whether they are being made.
      far: null, level: 0, cast: 0, asked: false, turn: ++this._turn,
      bytes: 0,
      lastUsed: 0,
    };

    if (m.iCount > 0) {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);

      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER,
        new Uint8Array(m.buffer, m.vOff, m.vCount * VERTEX_STRIDE), gl.STATIC_DRAW);

      cityLayout(gl);

      const ibo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      const ibytes = m.iCount * (m.i32 ? 4 : 2);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,
        new Uint8Array(m.buffer, m.iOff, ibytes), gl.STATIC_DRAW);

      gl.bindVertexArray(null);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);

      tile.vao = vao; tile.vbo = vbo; tile.ibo = ibo;
      tile.bytes = tile.meshBytes = m.vCount * VERTEX_STRIDE + ibytes;
    }

    const trees = world.trees(index);
    if (trees) {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, trees, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(ATTRIB.INSTANCE);
      gl.vertexAttribPointer(ATTRIB.INSTANCE, 4, gl.FLOAT, false, 20, 0);
      gl.vertexAttribDivisor(ATTRIB.INSTANCE, 1);
      gl.enableVertexAttribArray(ATTRIB.INSTANCE + 1);
      gl.vertexAttribPointer(ATTRIB.INSTANCE + 1, 1, gl.FLOAT, false, 20, 16);
      gl.vertexAttribDivisor(ATTRIB.INSTANCE + 1, 1);
      gl.bindVertexArray(null);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      tile.treeVao = vao;
      tile.treeVbo = vbo;
      tile.treeCount = trees.length / 5;
      tile.trees = trees;
      tile.bytes += trees.byteLength;
      this.treeTurn++;
    }

    this.resident.set(index, tile);
    return tile;
  }

  /**
   * The bytes of a tile changed under us, because a ruin was baked into them.
   * The simplest correct answer is to throw the tile away and upload it
   * again from the district buffer: it is one tile, it happens when a
   * building finishes falling, and anything cleverer would have to know which
   * vertices moved.
   *
   * @param {Iterable<number>} indices tiles whose bytes were rewritten
   */
  refresh(indices) {
    for (const index of indices) {
      if (!this.resident.has(index)) continue;
      this.evict(index);
      this.upload(index);
    }
  }

  /**
   * A tile was put together again (src/game/cut.js): its corners and triangles
   * go to the card in the place of the old ones. Its trees stay as they are,
   * and so does whoever keeps a list of them.
   */
  remesh(index) {
    const gl = this.gl, tile = this.resident.get(index), rec = this.world.tiles[index];
    if (!tile || !rec) return;
    const m = tileMesh(rec);
    if (!tile.vao || !m.iCount) { this.evict(index); this.upload(index); return; }
    const ibytes = m.iCount * (m.i32 ? 4 : 2);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, tile.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(m.buffer, m.vOff, m.vCount * VERTEX_STRIDE), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, tile.ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array(m.buffer, m.iOff, ibytes), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    tile.bytes += m.vCount * VERTEX_STRIDE + ibytes - (tile.meshBytes || 0);
    tile.meshBytes = m.vCount * VERTEX_STRIDE + ibytes;
    tile.count = m.iCount;
    tile.indexType = m.i32 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
    tile.tris = m.tris;
    // What was made for the way it was is of no use any more.
    tile.far = null; tile.turn = ++this._turn;
    tile.minX = tile.ox + m.min[0]; tile.minY = m.min[1]; tile.minZ = tile.oz + m.min[2];
    tile.maxX = tile.ox + m.max[0]; tile.maxY = m.max[1]; tile.maxZ = tile.oz + m.max[2];
  }

  /**
   * One tile's trees changed, because one of them burnt down. Only the
   * instance buffer is rebuilt; the tile's own geometry is untouched.
   */
  refreshTrees(index) {
    const gl = this.gl;
    const tile = this.resident.get(index);
    if (!tile) return;
    const trees = this.world.trees(index);
    tile.trees = trees;
    this.treeTurn++;
    if (!trees) {
      if (tile.treeVao) gl.deleteVertexArray(tile.treeVao);
      if (tile.treeVbo) gl.deleteBuffer(tile.treeVbo);
      tile.treeVao = null; tile.treeVbo = null; tile.treeCount = 0;
      return;
    }
    if (!tile.treeVbo) { this.evict(index); this.upload(index); return; }
    gl.bindBuffer(gl.ARRAY_BUFFER, tile.treeVbo);
    gl.bufferData(gl.ARRAY_BUFFER, trees, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    tile.treeCount = trees.length / 5;
  }

  evict(index) {
    const gl = this.gl;
    const tile = this.resident.get(index);
    if (!tile) return;
    if (tile.vao) gl.deleteVertexArray(tile.vao);
    if (tile.vbo) gl.deleteBuffer(tile.vbo);
    if (tile.ibo) gl.deleteBuffer(tile.ibo);
    if (tile.treeVao) gl.deleteVertexArray(tile.treeVao);
    if (tile.treeVbo) gl.deleteBuffer(tile.treeVbo);
    if (tile.trees) this.treeTurn++;
    this.resident.delete(index);
  }

  /** Queue the tiles near the player, nearest first, and evict the far ones. */
  updateResidency(px, pz, frame) {
    const world = this.world;
    const ts = world.tileSize;
    const r = Math.ceil(this.uploadRadius / ts);
    const ctx = Math.floor((px - world.minX) / ts);
    const ctz = Math.floor((pz - world.minZ) / ts);
    this._queue.length = 0;
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        const tx = ctx + dx, tz = ctz + dz;
        if (tx < 0 || tz < 0 || tx >= world.nx || tz >= world.nz) continue;
        const cx = world.minX + (tx + 0.5) * ts;
        const cz = world.minZ + (tz + 0.5) * ts;
        const d = Math.hypot(cx - px, cz - pz);
        if (d > this.uploadRadius) continue;
        const index = tz * world.nx + tx;
        const t = this.resident.get(index);
        if (t) { t.lastUsed = frame; continue; }
        if (this.absent.has(index)) continue;
        this._queue.push([d, index]);
      }
    }
    this._queue.sort((a, b) => a[0] - b[0]);
    let uploads = 0;
    for (const [, index] of this._queue) {
      if (uploads >= this.uploadsPerFrame) break;
      const t = this.upload(index);
      if (t) t.lastUsed = frame;
      uploads++;
    }
    this.stats.uploads = uploads;

    // Evict.
    if (this.resident.size > this.maxResident || uploads === 0) {
      for (const [index, tile] of this.resident) {
        if (this.skylineSet.has(index)) continue;
        const cx = tile.ox + ts * 0.5, cz = tile.oz + ts * 0.5;
        if (Math.hypot(cx - px, cz - pz) > this.evictRadius) this.evict(index);
      }
    }
    this.stats.resident = this.resident.size;
  }

  /**
   * Which list a tile is drawn with, by how far it is from the eye to the
   * nearest there is of it. The way back comes a little later than the way
   * there, so that nobody standing on the line sees it go to and fro.
   */
  _grade(tile) {
    const [x, y, z] = this.eye;
    const d = Math.hypot(Math.max(tile.minX - x, x - tile.maxX, 0), Math.max(tile.minY - y, y - tile.maxY, 0), Math.max(tile.minZ - z, z - tile.maxZ, 0)) * this.nearer;
    let level = 0;
    if (tile.tris >= TOO_FEW) while (level < AFAR.length && d > AFAR[level][0] * (tile.level > level ? 0.94 : 1)) level++;
    tile.level = level;
    if (level) this._want(tile);
  }

  _want(tile) {
    if (!tile.far && !tile.asked && this.hand && this._asked < WAITING) this._ask(tile);
  }

  _ask(tile) {
    const m = tileMesh(this.world.tiles[tile.index]), wide = m.i32 ? 4 : 2;
    const corners = m.buffer.slice(m.vOff, m.vOff + m.vCount * VERTEX_STRIDE), order = m.buffer.slice(m.iOff, m.iOff + m.iCount * wide);
    tile.asked = true;
    this._asked++;
    this.hand.postMessage({ index: tile.index, turn: tile.turn, corners, order, i32: !!m.i32 }, [corners, order]);
  }

  /** Lists that have been made go to the card, behind the one that has everything. */
  _take() {
    const gl = this.gl;
    let sent = 0;
    while (this._made.length && sent < AT_ONCE) {
      const { index, turn, all, sizes } = this._made.shift(), tile = this.resident.get(index);
      this._asked--;
      if (!tile || !tile.asked) continue;
      tile.asked = false;
      // Something has happened to it in the meantime: it asks again.
      if (tile.turn !== turn || !tile.ibo) continue;
      const m = tileMesh(this.world.tiles[index]), wide = m.i32 ? 4 : 2, whole = m.iCount * wide;
      gl.bindVertexArray(null);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, tile.ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, whole + all.byteLength, gl.STATIC_DRAW);
      gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, new Uint8Array(m.buffer, m.iOff, whole));
      gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, whole, all);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
      let at = whole;
      tile.far = sizes.map((n) => { const one = [at, n]; at += n * wide; return one; });
      tile.bytes += all.byteLength;
      tile.meshBytes += all.byteLength;
      sent += whole + all.byteLength;
    }
  }

  /** Draws a tile, with whichever list is the right one for how far away it is. @returns {number} how many triangles */
  draw(tile, level = tile.level) {
    const gl = this.gl, [first, count] = tile.far && level ? tile.far[level - 1] : [0, tile.count];
    gl.bindVertexArray(tile.vao);
    if (count) gl.drawElements(gl.TRIANGLES, count, tile.indexType, first);
    return count / 3;
  }

  /**
   * Frustum cull into this.visible, sorted near to far.
   * @param {number[]} eye where one looks from
   * @param {number} [fov] how much of the city is in the picture: through a scope everything is nearer
   */
  cull(frustum, eye, fov = 0) {
    const [px, , pz] = eye;
    this.eye = eye;
    this.nearer = (fov ? Math.tan(fov / 2) / PLAIN : 1) / (SOONER[this.quality] || 1);
    if (this._made.length) this._take();
    this.visible.length = 0;
    let tris = 0, whole = 0, bytes = 0;
    for (const tile of this.resident.values()) {
      if (!tile.vao && !tile.treeVao) continue;
      if (!frustum.containsAabb(tile.minX, tile.minY - 2, tile.minZ, tile.maxX, tile.maxY + 2, tile.maxZ)) continue;
      tile.dist = Math.hypot((tile.minX + tile.maxX) * 0.5 - px, (tile.minZ + tile.maxZ) * 0.5 - pz);
      this.visible.push(tile);
      if (tile.vao) this._grade(tile);
      tris += tile.far && tile.level ? tile.far[tile.level - 1][1] / 3 : tile.tris;
      whole += tile.tris;
      bytes += tile.bytes;
    }
    this.visible.sort((a, b) => a.dist - b.dist);
    this.stats.visible = this.visible.length;
    this.stats.triangles = tris;
    this.stats.whole = whole;
    this.stats.bytes = bytes;
    return this.visible;
  }

  /**
   * Every tile that throws a shadow on a square patch of the ground, and with
   * which of its lists it is to be drawn there (`tile.cast`).
   *
   * The middle of the patch goes towards the sun, and a tile is one of them if
   * it is in the way before that is above its roofs. So a row of houses is there
   * if it stands next to the patch, and a tower from half a kilometre off. What
   * has come a long way has soft edges: nothing in a tile has to be finer than
   * they are, nor than the map can show.
   *
   * @param {number} x the middle of the patch
   * @param {number} z
   * @param {number} half how far it goes to each side
   * @param {ArrayLike<number>} sun which way the light comes from
   * @param {number} texel how much ground a pixel of the map has, in metres
   * @param {Array} out
   */
  casters(x, z, half, sun, texel, out) {
    const lean = 1 / Math.max(0.12, sun[1]), ex = sun[0] * lean, ez = sun[2] * lean;
    out.length = 0;
    for (const tile of this.resident.values()) {
      if (!tile.vao) continue;
      let from = 0, to = tile.maxY - tile.minY + 6;
      for (let k = 0; k < 2; k++) {
        const at = k ? z : x, by = k ? ez : ex, lo = (k ? tile.minZ : tile.minX) - half, hi = (k ? tile.maxZ : tile.maxX) + half;
        if (Math.abs(by) < 1e-6) { if (at < lo || at > hi) to = -1; continue; }
        const p = (lo - at) / by, q = (hi - at) / by;
        from = Math.max(from, Math.min(p, q));
        to = Math.min(to, Math.max(p, q));
      }
      if (from > to) continue;
      this._grade(tile);
      const fine = Math.max(texel, from * lean * SOFTER);
      let cast = 0;
      if (tile.tris >= TOO_FEW) while (cast < AFAR.length && AFAR[cast][1] <= fine) cast++;
      tile.cast = Math.max(cast, tile.level);
      if (tile.cast) this._want(tile);
      out.push(tile);
    }
    return out;
  }

  /** Every resident tile that overlaps the box. */
  collectBox(minX, minZ, maxX, maxZ, out) {
    out.length = 0;
    for (const tile of this.resident.values()) {
      if (!tile.vao) continue;
      if (tile.maxX < minX || tile.minX > maxX || tile.maxZ < minZ || tile.minZ > maxZ) continue;
      this._grade(tile);
      out.push(tile);
    }
    return out;
  }

  disposeAll() {
    for (const index of [...this.resident.keys()]) this.evict(index);
  }
}
