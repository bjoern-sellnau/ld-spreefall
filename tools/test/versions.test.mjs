// Version 1 beside version 2: what is done to its page and its city from
// outside, and the way from one to the other.

import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';

import { wayFrom } from '../../src/ui/versions.js';
import { unzipping } from '../../src/engine/zipped.js';
import { decodeState, encodeState } from '../../src/game/state.js';
import { pageOf, manifestOf, COMMIT } from '../version1.mjs';

test('each lies where the other looks for it, and the place one is at goes along', () => {
  const hash = encodeState({ x: -162.44, z: 3.3, yaw: -Math.PI / 2, pitch: 0.1, tod: 17.4, doy: 166 });
  const at = (page, way) => new URL(way, page);
  const root = 'https://somebody.example/game/';
  const there = at(root, wayFrom(2, hash));
  assert.equal(there.href, `${root}v1/${hash}`);
  assert.deepEqual(decodeState(there.hash), decodeState(hash));
  const back = at(there.href, wayFrom(1, there.hash));
  assert.equal(back.href, `${root}${hash}`, 'and back again is where one came from');
  // Opened with the file's name, as from a disk or a server without an index.
  assert.equal(at(`${root}index.html`, wayFrom(2)).href, `${root}v1/`);
  assert.equal(at(`${root}v1/index.html`, wayFrom(1)).href, root);
});

test('what stands in the address and is not a place does not go along', () => {
  for (const hash of ['', '#', '#title', '#1,2,<b>', '#javascript:alert(1)']) assert.equal(wayFrom(2, hash), 'v1/');
});

/** A server with these files, which says how often it was asked, and gives them in pieces of that many bytes. */
function server(files, { piece = Infinity, headers = {} } = {}) {
  const asked = [];
  const serve = async (what) => {
    const name = typeof what === 'string' ? what : what.url;
    asked.push(name);
    const file = files[name];
    if (!file) return new Response('gone', { status: 404 });
    let at = 0;
    const body = new ReadableStream({
      pull(to) {
        if (at >= file.length) { to.close(); return; }
        to.enqueue(new Uint8Array(file.subarray(at, at + piece)));
        at += piece;
      },
    });
    return new Response(body, { headers: { 'content-type': 'application/octet-stream', 'content-length': String(file.length), ...headers } });
  };
  return { serve, asked };
}
const bytes = async (res) => Buffer.from(await res.arrayBuffer());
const plain = Buffer.from(Array.from({ length: 70000 }, (_, i) => (i * i >> 5) & 255));

test('a zipped city arrives as it was, in whatever pieces it comes', async () => {
  const zip = zlib.gzipSync(plain);
  for (const piece of [1, 2, 7, 4096, Infinity]) {
    const { serve, asked } = server({ 'public/world-core.bin': zip }, { piece });
    const res = await unzipping(serve)('public/world-core.bin');
    assert.ok(res.ok && res.body, 'and it can be read bit by bit, for the bar');
    assert.ok((await bytes(res)).equals(plain), `in pieces of ${piece}`);
    assert.equal(asked.length, 1);
  }
});

test('how long it is zipped is not passed off as how long it is', async () => {
  const { serve } = server({ 'public/world-core.bin': zlib.gzipSync(plain) });
  const res = await unzipping(serve)('public/world-core.bin');
  assert.equal(res.headers.get('content-length'), null, 'version 1 takes the length out of its index then');
  await res.arrayBuffer();
});

test('what is not zipped comes through as it is, and so does what is not of the city', async () => {
  const small = Buffer.from([0x1f]), none = Buffer.alloc(0), zip = zlib.gzipSync(plain);
  const { serve } = server({ 'public/a.bin': plain, 'public/b.bin': small, 'public/c.bin': none, 'version.json': zip, 'https://x.example/v1/public/d.bin': zip });
  const get = unzipping(serve);
  assert.ok((await bytes(await get('public/a.bin'))).equals(plain));
  assert.ok((await bytes(await get('public/b.bin'))).equals(small), 'a single byte that could be the beginning of a zip');
  assert.equal((await bytes(await get('public/c.bin'))).length, 0);
  assert.ok((await bytes(await get('version.json'))).equals(zip), 'only the city is looked into');
  assert.ok((await bytes(await get({ url: 'https://x.example/v1/public/d.bin' }))).equals(plain), 'asked for with a Request');
  assert.equal((await get('public/nowhere.bin')).status, 404);
});

test('the index can still be read as what it is', async () => {
  const index = { districts: [{ id: 'core' }] };
  const { serve } = server({ 'public/world.json': zlib.gzipSync(JSON.stringify(index)) });
  assert.deepEqual(await (await unzipping(serve)('public/world.json')).json(), index);
});

test('a browser that cannot unzip has it done for it', async () => {
  const kept = globalThis.DecompressionStream;
  try {
    globalThis.DecompressionStream = undefined;
    const { serve } = server({ 'public/world-core.bin': zlib.gzipSync(plain) }, { piece: 1000 });
    assert.ok((await bytes(await unzipping(serve)('public/world-core.bin'))).equals(plain));
  } finally { globalThis.DecompressionStream = kept; }
});

test('a file that breaks off is an error and not half a city', async () => {
  const zip = zlib.gzipSync(plain);
  const { serve } = server({ 'public/world-core.bin': zip.subarray(0, zip.length >> 1) });
  await assert.rejects(async () => bytes(await unzipping(serve)('public/world-core.bin')));
});

const PAGE = `<head>
<title>SPREE|FALL</title>
<link rel="stylesheet" href="src/ui/style.css">
</head>
<body>
<script type="module" src="src/main.js"></script>
</body>`;

test('the page of version 1 gets its two additions, before its own code, and nothing else', () => {
  const page = pageOf(PAGE);
  assert.ok(page.indexOf('../src/ui/version1.js') < page.indexOf('src="src/main.js"'), 'the city is asked for by the second of them');
  assert.ok(page.indexOf('href="src/ui/style.css"') < page.indexOf('../src/ui/versions.css'));
  const back = page.replace('<script type="module" src="../src/ui/version1.js"></script>\n', '')
    .replace('\n<link rel="stylesheet" href="../src/ui/versions.css">', '').replace(', Version 1</title>', '</title>');
  assert.equal(back, PAGE);
});

test('a page that is not the one that is expected is not patched somehow', () => {
  assert.throws(() => pageOf(PAGE.replace('src="src/main.js"', 'src="src/start.js"')), /0 lines/);
  assert.throws(() => pageOf(PAGE + PAGE), /2 lines/);
});

test('on a home screen it has its own name and the way to version 2 stays in the game', () => {
  const m = JSON.parse(manifestOf(JSON.stringify({ name: 'SPREE|FALL', short_name: 'SPREEFALL', start_url: './', scope: './' })));
  assert.equal(m.name, 'SPREE|FALL, Version 1');
  const at = 'https://somebody.example/game/v1/manifest.webmanifest';
  assert.equal(new URL(m.start_url, at).href, 'https://somebody.example/game/v1/');
  assert.ok('https://somebody.example/game/'.startsWith(new URL(m.scope, at).href));
});

test('version 1 is named by a whole commit, which is what a server hands out', () => {
  assert.match(COMMIT, /^[0-9a-f]{40}$/);
});
