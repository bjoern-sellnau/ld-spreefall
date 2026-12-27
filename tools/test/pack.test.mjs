// How a district travels: src/shared/pack.js, src/engine/inflate.js and
// src/engine/unwrap.js. What comes out has to be what went in, to the byte.

import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';

import { pack, unpack, PACKED } from '../../src/shared/pack.js';
import { inflate, unzip } from '../../src/engine/inflate.js';
import { opened, unwrap } from '../../src/engine/unwrap.js';
import { World } from '../../src/engine/world.js';
import { town } from './town.mjs';

/** Numbers that are the same every time. */
function dice(seed) { let s = seed >>> 0; return () => { s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9 >>> 0; return ((s ^ (s >>> 13)) >>> 0) / 4294967296; }; }

/** A district of tiles with anything at all in them, laid out as the builder does. */
function district(seed, many = 6, wild = false) {
  const r = dice(seed), tiles = [], parts = [];
  let at = 0;
  const put = (b) => { parts.push(b); at += b.length; };
  for (let t = 0; t < many; t++) {
    const rec = {}, empty = r() < 0.2, n = empty ? 0 : 3 + Math.floor(r() * 400), i32 = !empty && r() < 0.3 ? 1 : 0;
    const v = Buffer.alloc(n * 20);
    for (let i = 0; i < v.length; i++) v[i] = wild ? r() * 256 : (i % 20) * 3 + (r() < 0.1 ? 1 : 0);
    rec.vOff = at; rec.vCount = n; put(v);
    const m = empty ? 0 : 3 * Math.floor(r() * 500), ib = Buffer.alloc(m * (i32 ? 4 : 2));
    for (let i = 0, top = 0; i < m; i++) {
      // Mostly the next one that is new, now and then any, and past the highest one so far.
      const k = r() < 0.4 ? Math.min(n - 1, top) : Math.floor(r() * n);
      if (k >= top) top = k + 1;
      if (i32) ib.writeUInt32LE(k + (wild ? 70000 : 0), i * 4); else ib.writeUInt16LE(k, i * 2);
    }
    rec.iOff = at; rec.iCount = m; rec.i32 = i32; put(ib);
    const segs = Math.floor(r() * 40), side = 2 + Math.floor(r() * 9), c = Buffer.alloc(4 + segs * 12 + side * side * 2);
    for (let i = 0; i < c.length; i++) c[i] = r() * 256;
    c.writeUInt16LE(segs, 0); c.writeUInt16LE(side, 2);
    rec.cOff = at; rec.cLen = c.length; rec.segs = segs; put(c);
    rec.trOff = at; rec.trCount = r() < 0.5 ? Math.floor(r() * 30) : 0;
    const tr = Buffer.alloc(rec.trCount * 8);
    for (let i = 0; i < tr.length; i++) tr[i] = r() * 256;
    put(tr);
    tiles.push(rec);
  }
  const ground = Buffer.alloc(101);
  for (let i = 0; i < ground.length; i++) ground[i] = r() * 5;
  const surfaceGrid = { offset: at, length: ground.length };
  put(ground);
  return { flat: new Uint8Array(Buffer.concat(parts)), manifest: { packed: 1, bytes: at, tiles, surfaceGrid } };
}
const same = (a, b) => Buffer.compare(Buffer.from(a.buffer || a, a.byteOffset || 0, a.byteLength), Buffer.from(b.buffer, b.byteOffset, b.byteLength)) === 0;

test('a district comes out of its packing as it went in', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const { flat, manifest } = district(seed, 1 + seed % 9, seed % 2 === 0), was = flat.slice();
    const packed = pack(flat, manifest);
    assert.ok(same(flat, was), 'and nothing happens to what is packed');
    assert.ok(same(unpack(packed, manifest), was), `seed ${seed}`);
  }
});

test('and one that has lost some on the way does not come out at all', () => {
  const { flat, manifest } = district(5), packed = pack(flat, manifest);
  assert.throws(() => unpack(packed.subarray(0, packed.length - 1), manifest), /has come with/);
});

test('a town packs down to a good deal less than it does as it lies', () => {
  const w = town((t) => { for (let i = 0; i < 12; i++) t.house(6 + (i % 4) * 22, 6 + (i >> 2) * 24, 22 + (i % 4) * 22, 24 + (i >> 2) * 24); }, 1), d = w.districts.get('town');
  const manifest = { ...d.manifest, bytes: d.bytes.length }, flat = new Uint8Array(d.bytes.length);
  flat.set(d.bytes);
  const asItLies = zlib.gzipSync(flat, { level: 9 }).length, packed = zlib.gzipSync(pack(flat, manifest), { level: 9 }).length;
  assert.ok(packed < asItLies * 0.6, `${packed} of ${asItLies}`);
  assert.ok(same(unpack(pack(flat, manifest), manifest), flat));
});

test('unzips whatever zlib has zipped', () => {
  const r = dice(3);
  const kinds = {
    nothing: new Uint8Array(0),
    one: new Uint8Array([7]),
    noise: Uint8Array.from({ length: 70001 }, () => r() * 256),
    noughts: new Uint8Array(200000),
    words: new Uint8Array(Buffer.from('Unter den Linden, unter den Linden. '.repeat(3000))),
    both: new Uint8Array(Buffer.concat([1, 2, 3, 4, 5].map((k) => Buffer.concat([Buffer.from(`${k} Friedrichstrasse `.repeat(400 * k)), Buffer.from(Uint8Array.from({ length: 60000 + k }, () => r() * 256))])))),
    slope: Uint8Array.from({ length: 300000 }, (_, i) => (i >> 7) + (r() < 0.05 ? 1 : 0)),
  };
  for (const [name, bytes] of Object.entries(kinds)) {
    for (const level of [0, 1, 6, 9]) {
      for (const strategy of [zlib.constants.Z_DEFAULT_STRATEGY, zlib.constants.Z_FIXED, zlib.constants.Z_HUFFMAN_ONLY, zlib.constants.Z_RLE]) {
        assert.ok(same(inflate(new Uint8Array(zlib.gzipSync(bytes, { level, strategy }))), bytes), `${name} at ${level}, ${strategy}`);
      }
    }
  }
});

/** Codes from their lengths, as RFC 1951 has it: shorter ones first, and in order among those of one length. */
function codes(lengths) {
  const out = new Map();
  let code = 0;
  for (let l = 1; l < 16; l++) { lengths.forEach((n, s) => { if (n === l) out.set(s, [code++, l]); }); code <<= 1; }
  return out;
}

test('gives back what it has read ahead when a block of bytes as they are comes next', () => {
  // zlib never gets there: the end of a block always has a long code with it.
  // Here it has a code of one bit in a table of fifteen.
  for (let many = 1; many < 40; many++) {
    const out = [];
    let hold = 0, have = 0;
    const bits = (v, n) => { for (let i = 0; i < n; i++) { hold |= (v >> i & 1) << have; if (++have === 8) { out.push(hold); hold = have = 0; } } };
    const code = ([c, l]) => { for (let i = l - 1; i >= 0; i--) bits(c >> i & 1, 1); };
    const small = Array.from({ length: 19 }, (_, i) => (i < 13 ? 4 : 5)), tell = codes(small);
    const letters = Array.from({ length: 257 }, (_, i) => (i < 14 ? i + 2 : i === 14 ? 15 : i === 256 ? 1 : 0)), say = codes(letters);
    bits(0, 1); bits(2, 2); bits(0, 5); bits(0, 5); bits(15, 4);
    for (const i of [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]) bits(small[i], 3);
    for (let i = 0; i < 15; i++) code(tell.get(letters[i]));
    code(tell.get(18)); bits(138 - 11, 7); code(tell.get(18)); bits(103 - 11, 7);
    code(tell.get(1)); code(tell.get(1));
    const bytes = [];
    for (let i = 0; i < many; i++) { const s = (i * 7) % 15; bytes.push(s); code(say.get(s)); }
    code(say.get(256));
    bits(1, 1); bits(0, 2); while (have) bits(0, 1);
    const plain = [9, 200, 31, 4, 4, 77];
    out.push(plain.length, 0, 255 - plain.length, 255, ...plain);
    bytes.push(...plain);
    assert.deepEqual([...zlib.inflateRawSync(Buffer.from(out))], bytes, 'zlib can read it');
    const zip = Buffer.concat([Buffer.from([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 255]), Buffer.from(out), Buffer.from([0, 0, 0, 0, bytes.length, 0, 0, 0])]);
    assert.deepEqual([...inflate(new Uint8Array(zip))], bytes, `after ${many}`);
  }
});

test('and says so when that is not what it is', () => {
  assert.throws(() => inflate(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18])), /not a gzip file/);
  const zip = new Uint8Array(zlib.gzipSync(Buffer.from('a'.repeat(5000) + 'b'.repeat(77))));
  zip[zip.length - 4] ^= 1;
  assert.throws(() => inflate(zip), /ended after/);
});

test('a browser that cannot unzip gets the same city as one that can', async () => {
  const { flat, manifest } = district(11, 8), file = zlib.gzipSync(pack(flat, manifest), { level: 9 });
  const bytes = () => file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
  assert.ok(same(new Uint8Array(await opened(bytes(), manifest)), flat));
  const kept = globalThis.DecompressionStream;
  try {
    globalThis.DecompressionStream = undefined;
    assert.ok(same(await unzip(new Uint8Array(zlib.gzipSync(flat))), flat));
    assert.ok(same(new Uint8Array(await opened(bytes(), manifest)), flat));
  } finally { globalThis.DecompressionStream = kept; }
});

test('the order of the packed bytes is what it was when districts were packed with it', () => {
  // Bundles lie about for a week between one build of the city and the next.
  // If this fails, the way of packing has changed: count PACKED up and put the
  // new sum here.
  const { flat, manifest } = district(77, 5), sum = createHash('sha256').update(pack(flat, manifest)).digest('hex').slice(0, 16);
  assert.equal(`${PACKED} ${sum}`, '1 c1f971a73bcad041');
});

test('one that was packed in some other way is not taken for one of ours', async () => {
  const { flat, manifest } = district(3), file = zlib.gzipSync(pack(flat, manifest));
  await assert.rejects(unwrap(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), { ...manifest, packed: PACKED + 1 }), /does not know/);
});

test('what a district is in memory is what counts for how many are kept', () => {
  const world = { minX: 0, minZ: 0, maxX: 100, maxZ: 100, width: 100, depth: 100 };
  const w = new World({ tileSize: 100, tileCountX: 1, tileCountZ: 1, world, origin: { lat: 52.5, lon: 13.4 }, districts: [
    { id: 'a', bounds: world, bytes: 5e6, held: 41e6 }, { id: 'b', bounds: world, bytes: 9e6 }, { id: 'c', bounds: world, built: false }, { id: 'd', bounds: world, bytes: 90e6, held: 95e6, built: false },
  ] });
  assert.equal(w.heaviest, 41e6);
});

test('a district from before all this is taken as it is', async () => {
  const { flat, manifest } = district(2);
  delete manifest.packed;
  assert.equal(await unwrap(flat.buffer, manifest), flat.buffer);
});
