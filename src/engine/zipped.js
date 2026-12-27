// The city of version 1 lies zipped on the server (tools/version1.mjs), and
// version 1 does not know. This is a fetch that gives it the files as they were.

import { inflate } from './inflate.js';

const CITY = /(^|\/)public\//;

/**
 * Whether a file is zipped is asked of the file: it begins with 1f 8b if it is.
 * A server that unzips by itself, or a city nobody has zipped, comes through as
 * it is. How long the file will be is not said, because only its end knows;
 * version 1 then goes by the length its index has for it, which is the right one.
 *
 * @param {typeof fetch} plain the browser's own
 * @returns {typeof fetch}
 */
export function unzipping(plain) {
  return async (what, how) => {
    const res = await plain(what, how);
    const address = typeof what === 'string' ? what : what.url || String(what);
    if (!res.ok || !res.body || !CITY.test(address)) return res;
    const from = res.body.getReader(), begun = [];
    let got = 0, over = false;
    const more = async () => {
      const { done, value } = await from.read();
      over = done;
      if (value) { begun.push(value); got += value.length; }
    };
    while (got < 2 && !over) await more();
    const head = new Uint8Array(2);
    for (let i = 0, n = 0; i < begun.length && n < 2; i++) for (let k = 0; k < begun[i].length && n < 2; k++) head[n++] = begun[i][k];
    const zipped = head[0] === 0x1f && head[1] === 0x8b;
    const as = { headers: { 'content-type': res.headers.get('content-type') || 'application/octet-stream' } };
    if (zipped && typeof DecompressionStream !== 'function') {
      while (!over) await more();
      const zip = new Uint8Array(got);
      let at = 0;
      for (const c of begun) { zip.set(c, at); at += c.length; }
      return new Response(inflate(zip), as);
    }
    const all = new ReadableStream({
      async pull(to) {
        if (!begun.length && !over) await more();
        if (begun.length) to.enqueue(begun.shift());
        else to.close();
      },
      cancel: (why) => from.cancel(why),
    });
    return new Response(zipped ? all.pipeThrough(new DecompressionStream('gzip')) : all, as);
  };
}
