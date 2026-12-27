// Makes of a district as it comes over the line what the game reads: unzipped,
// and with everything back in its place (src/shared/pack.js). On the side, because
// the middle of the city is thirty megabytes of numbers and somebody may be
// running down a street while the next district comes in.

import { unpack, PACKED } from '../shared/pack.js';
import { unzip } from './inflate.js';

/** Here and now. @param {ArrayBuffer} bytes the file @param {object} manifest what goes with it */
export async function opened(bytes, manifest) {
  return unpack(await unzip(new Uint8Array(bytes)), manifest).buffer;
}

let hand = null, tried = false, number = 0;
const waiting = new Map();

function worker() {
  if (tried) return hand;
  tried = true;
  if (typeof Worker !== 'function' || typeof document === 'undefined') return null;
  const give = (up) => { hand = null; for (const w of waiting.values()) w.failed(up); waiting.clear(); };
  try {
    hand = new Worker(new URL('./unwrapworker.js', import.meta.url), { type: 'module' });
    hand.onmessage = ({ data }) => {
      const w = waiting.get(data.id);
      if (!w) return;
      waiting.delete(data.id);
      if (data.error) w.failed(new Error(data.error)); else w.done(data.buffer);
    };
    // Some browsers have workers and not this kind of them.
    hand.onerror = () => give(null);
  } catch { hand = null; }
  return hand;
}

/**
 * @param {ArrayBuffer} bytes the file as it came
 * @param {object} manifest the one that goes with it
 * @returns {Promise<ArrayBuffer>} the district as the game reads it
 */
export async function unwrap(bytes, manifest) {
  // One that was built before there was any of this comes as it is.
  if (!manifest.packed) return bytes;
  if (manifest.packed !== PACKED) throw new Error(`a district packed in a way this game does not know, ${manifest.packed}`);
  const by = worker();
  if (by) {
    // Only what says where everything goes, and a copy of the bytes: if it
    // cannot be done over there it is done here.
    const plan = {
      bytes: manifest.bytes, surfaceGrid: manifest.surfaceGrid,
      tiles: manifest.tiles.map(({ vOff, vCount, iOff, iCount, i32, cOff, cLen, segs, trOff, trCount }) => ({ vOff, vCount, iOff, iCount, i32, cOff, cLen, segs, trOff, trCount })),
    };
    const got = await new Promise((done, failed) => { const id = ++number; waiting.set(id, { done, failed }); by.postMessage({ id, bytes, plan }); })
      .catch((e) => { if (e) throw e; return null; });
    if (got) return got;
  }
  return opened(bytes, manifest);
}
