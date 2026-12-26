// Unzips, for browsers that cannot do it by themselves.
//
// DecompressionStream has been in all of them since the spring of 2023. A
// telephone that got its last update before that can still play this, so here is
// the other end of gzip as RFC 1951 and 1952 describe it: stored blocks, blocks
// with the codes that are fixed, and blocks that bring their own.

const LENGTH = [], REACH = [];
{
  let l = 3, r = 1;
  for (let i = 0; i < 28; i++) { const more = i < 8 ? 0 : (i >> 2) - 1; LENGTH.push([l, more]); l += 1 << more; }
  LENGTH.push([258, 0]);
  for (let i = 0; i < 30; i++) { const more = i < 4 ? 0 : (i >> 1) - 1; REACH.push([r, more]); r += 1 << more; }
}
const ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

/** A table that has, for the next bits of the stream as they lie, what they mean and how many of them do. */
function table(lengths) {
  let bits = 1;
  for (const l of lengths) if (l > bits) bits = l;
  const many = new Uint16Array(bits + 2), next = new Uint16Array(bits + 2), out = new Uint32Array(1 << bits);
  for (const l of lengths) if (l) many[l]++;
  for (let l = 1, code = 0; l <= bits; l++) { code = (code + (l > 1 ? many[l - 1] : 0)) << 1; next[l] = code; }
  for (let s = 0; s < lengths.length; s++) {
    const l = lengths[s];
    if (!l) continue;
    let code = next[l]++, back = 0;
    for (let i = 0; i < l; i++) { back = back << 1 | (code & 1); code >>= 1; }
    for (let i = back; i < out.length; i += 1 << l) out[i] = s << 4 | l;
  }
  return { out, bits };
}

let fixed = null;
const standard = () => fixed || (fixed = [
  table(Array.from({ length: 288 }, (_, i) => (i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8))), table(new Array(30).fill(5)),
]);

/**
 * @param {Uint8Array} zip a gzip file
 * @returns {Uint8Array} what is in it
 */
export function inflate(zip) {
  if (zip[0] !== 0x1f || zip[1] !== 0x8b || zip[2] !== 8) throw new Error('not a gzip file');
  let at = 10;
  if (zip[3] & 4) at += 2 + (zip[at] | zip[at + 1] << 8);
  if (zip[3] & 8) while (zip[at++]);
  if (zip[3] & 16) while (zip[at++]);
  if (zip[3] & 2) at += 2;
  const end = zip.length - 8, size = (zip[end + 4] | zip[end + 5] << 8 | zip[end + 6] << 16 | zip[end + 7] << 24) >>> 0;
  const out = new Uint8Array(size);
  let o = 0, hold = 0, have = 0;
  const need = (n) => { while (have < n) { hold |= (at < zip.length ? zip[at] : 0) << have; at++; have += 8; } };
  const take = (n) => { if (!n) return 0; need(n); const v = hold & ((1 << n) - 1); hold >>>= n; have -= n; return v; };
  const read = (t) => {
    need(t.bits);
    const e = t.out[hold & ((1 << t.bits) - 1)], l = e & 15;
    if (!l) throw new Error('a gzip file with a hole in it');
    hold >>>= l; have -= l;
    return e >> 4;
  };
  for (let last = 0; !last;) {
    last = take(1);
    const kind = take(2);
    if (kind === 0) {
      // As it is. Whole bytes that have been read ahead are given back.
      at -= have >> 3; hold = 0; have = 0;
      const n = zip[at] | zip[at + 1] << 8;
      out.set(zip.subarray(at + 4, at + 4 + n), o);
      at += 4 + n; o += n;
      continue;
    }
    if (kind === 3) throw new Error('a gzip file with a block nobody knows');
    let codes = null;
    if (kind === 1) codes = standard();
    else {
      const nl = take(5) + 257, nr = take(5) + 1, nc = take(4) + 4, small = new Array(19).fill(0), all = [];
      for (let i = 0; i < nc; i++) small[ORDER[i]] = take(3);
      const t = table(small);
      while (all.length < nl + nr) {
        const s = read(t);
        if (s < 16) all.push(s);
        else {
          const v = s === 16 ? all[all.length - 1] : 0;
          for (let n = s === 16 ? 3 + take(2) : s === 17 ? 3 + take(3) : 11 + take(7); n > 0; n--) all.push(v);
        }
      }
      codes = [table(all.slice(0, nl)), table(all.slice(nl))];
    }
    for (;;) {
      const s = read(codes[0]);
      if (s < 256) { out[o++] = s; continue; }
      if (s === 256) break;
      const [l, more] = LENGTH[s - 257], n = l + take(more), [r, far] = REACH[read(codes[1])], from = o - r - take(far);
      if (from < 0) throw new Error('a gzip file that looks back before its beginning');
      for (let i = 0; i < n; i++) out[o++] = out[from + i];
    }
  }
  if (o !== size) throw new Error(`a gzip file of ${size} bytes ended after ${o}`);
  return out;
}

/** The same, by the browser itself if it can. */
export async function unzip(zip) {
  if (typeof DecompressionStream !== 'function') return inflate(zip);
  const out = new Blob([zip]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(out).arrayBuffer());
}
