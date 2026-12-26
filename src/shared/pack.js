// How a district travels: the same bytes the game reads, put in an order that
// packs down to a third of what they pack down to as they lie.
//
// A corner is twenty bytes of quite different things. One behind the other they
// are noise to a packer; each kind by itself, and only what has changed since the
// corner before, is mostly noughts. The numbers of a triangle's corners are
// counted down from the highest there has been, so a corner that is new is a
// nought as well. Packers that are made for anything at all do not see either
// of the two (meshoptimizer has codecs of its own for that reason), so it is
// written out here for the one layout there is. Nothing is lost: what comes out
// is what went in, to the byte.
//
// The builder packs (tools/build-world.mjs) and the game unpacks, on the side
// (src/engine/unwrap.js). Where everything goes stands in the tiles' records in
// the manifest, which is not packed, and `packed` there is the number of this
// way of doing it: whoever changes the order of anything here counts it up.

import { VERTEX_STRIDE } from './constants.js';

/** Which way of packing this is. */
export const PACKED = 1;

/** The numbers of sixteen bits in a corner and in a tree, by where they start, and the bytes. */
const CORNER = { size: VERTEX_STRIDE, wide: [0, 2, 4, 10, 12, 18], thin: [6, 7, 8, 9, 14, 15, 16, 17] };
const TREE = { size: 8, wide: [0, 2, 4], thin: [6, 7] };

const zig = (v) => { const d = v << 16 >> 16; return ((d << 1) ^ (d >> 31)) & 0xffff; };
const zag = (z) => (z >>> 1) ^ -(z & 1);

/** How many of everything there is: both ways need to know where each part of the packed bytes begins. */
function count(manifest) {
  let corners = 0, turns = 0, walls = 0, trees = 0, high = 0;
  for (const t of manifest.tiles) {
    corners += t.vCount; turns += t.iCount; trees += t.trCount || 0;
    walls += t.segs; high += (t.cLen - 4 - t.segs * 12) >> 1;
  }
  const grid = manifest.surfaceGrid;
  const total = corners * CORNER.size + turns * 3 + walls * 12 + high * 2 + trees * TREE.size + manifest.tiles.length * 4 + grid.length;
  return { corners, turns, walls, trees, high, total, grid };
}

/**
 * Walks through a district once, part by part, and hands every number to `go`:
 * both ways are the same walk, one reads where the other one writes.
 */
class Walk {
  constructor(flat, packed) {
    this.b = flat; this.w = new Uint16Array(flat.buffer, flat.byteOffset, flat.byteLength >> 1); this.p = packed; this.at = 0;
  }

  /** Records of one size, tile by tile: each kind of number by itself, against the record before. */
  records(tiles, kind, off, many, back) {
    const { b, w, p } = this, half = kind.size >> 1;
    let all = 0;
    for (const t of tiles) all += many(t);
    for (const f of kind.wide) {
      let lo = this.at, hi = this.at + all;
      for (const t of tiles) {
        const n = many(t);
        let o = (off(t) + f) >> 1, was = 0;
        if (back) for (let i = 0; i < n; i++, o += half) { was = (was + zag(p[lo++] | p[hi++] << 8)) & 0xffff; w[o] = was; }
        else for (let i = 0; i < n; i++, o += half) { const v = w[o], z = zig(v - was); p[lo++] = z; p[hi++] = z >> 8; was = v; }
      }
      this.at += all * 2;
    }
    for (const f of kind.thin) {
      let lo = this.at;
      for (const t of tiles) {
        const n = many(t);
        let o = off(t) + f, was = 0;
        if (back) for (let i = 0; i < n; i++, o += kind.size) { was = (was + p[lo++]) & 255; b[o] = was; }
        else for (let i = 0; i < n; i++, o += kind.size) { const v = b[o]; p[lo++] = v - was; was = v; }
      }
      this.at += all;
    }
  }

  /** The corners of the triangles, counted down from the first one that has not been used. */
  turns(tiles, all, back) {
    const { w, p } = this;
    let a = this.at, b = a + all, c = b + all;
    for (const t of tiles) {
      let top = 0, o = t.iOff >> 1;
      for (let i = 0; i < t.iCount; i++) {
        let v;
        if (back) {
          v = top - zag(p[a++] | p[b++] << 8 | p[c++] << 16);
          w[o++] = v; if (t.i32) w[o++] = v >>> 16;
        } else {
          v = w[o++]; if (t.i32) v += w[o++] * 65536;
          const d = top - v, z = d < 0 ? -d * 2 - 1 : d * 2;
          p[a++] = z; p[b++] = z >> 8; p[c++] = z >> 16;
        }
        if (v >= top) top = v + 1;
      }
    }
    this.at += all * 3;
  }

  /** The walls one bumps into. Most begin where the last one ended. */
  walls(tiles, all, back) {
    const { w, p } = this, s = this.at;
    let k = 0;
    const one = (f, was, o) => {
      const lo = s + f * 2 * all + k, hi = lo + all;
      if (back) { const v = (was + zag(p[lo] | p[hi] << 8)) & 0xffff; w[o] = v; return v; }
      const v = w[o], z = zig(v - was);
      p[lo] = z; p[hi] = z >> 8;
      return v;
    };
    for (const t of tiles) {
      let o = (t.cOff + 4) >> 1, x = 0, z = 0, low = 0, top = 0;
      for (let i = 0; i < t.segs; i++, k++, o += 6) {
        x = one(0, x, o); z = one(1, z, o + 1); x = one(2, x, o + 2); z = one(3, z, o + 3); low = one(4, low, o + 4); top = one(5, top, o + 5);
      }
    }
    this.at += all * 12;
  }

  /** How high the ground is: against the place before, and at the start of a row against the row before. */
  ground(tiles, all, back) {
    const { w, p } = this;
    let lo = this.at, hi = lo + all;
    for (const t of tiles) {
      const n = (t.cLen - 4 - t.segs * 12) >> 1, side = Math.round(Math.sqrt(n));
      let o = (t.cOff + 4 + t.segs * 12) >> 1;
      for (let i = 0; i < n; i++, o++) {
        const was = i % side ? w[o - 1] : i ? w[o - side] : 0;
        if (back) w[o] = was + zag(p[lo++] | p[hi++] << 8);
        else { const z = zig(w[o] - was); p[lo++] = z; p[hi++] = z >> 8; }
      }
    }
    this.at += all * 2;
  }

  /** A few bytes as they are. */
  plain(from, n, back) {
    if (back) this.b.set(this.p.subarray(this.at, this.at + n), from);
    else this.p.set(this.b.subarray(from, from + n), this.at);
    this.at += n;
  }

  all(manifest, n, back) {
    const T = manifest.tiles;
    this.records(T, CORNER, (t) => t.vOff, (t) => t.vCount, back);
    this.turns(T, n.turns, back);
    for (const t of T) this.plain(t.cOff, 4, back);
    this.walls(T, n.walls, back);
    this.ground(T, n.high, back);
    this.records(T, TREE, (t) => t.trOff, (t) => t.trCount || 0, back);
    this.plain(n.grid.offset, n.grid.length, back);
  }
}

/** @param {Uint8Array} flat the district as the game reads it @returns {Uint8Array} */
export function pack(flat, manifest) {
  const n = count(manifest), out = new Uint8Array(n.total);
  new Walk(flat, out).all(manifest, n, false);
  return out;
}

/** @param {Uint8Array} packed what `pack` made of it @returns {Uint8Array} the district as the game reads it */
export function unpack(packed, manifest) {
  const n = count(manifest);
  if (packed.length !== n.total) throw new Error(`a district of ${n.total} bytes has come with ${packed.length}`);
  const out = new Uint8Array(manifest.bytes);
  new Walk(out, packed).all(manifest, n, true);
  return out;
}
