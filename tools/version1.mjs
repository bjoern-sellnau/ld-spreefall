// Version 1 of the game, to lie beside version 2 on the same site, in v1/.
//
//   node tools/version1.mjs                    whatever there is an extract of
//   node tools/version1.mjs --district=core    only that one
//   node tools/version1.mjs --pages            and the middle as the site had it, for the deploy
//
// Version 1 is the commit the branch before this one ended on, which is what was
// on the site. Its code comes out of git and is not touched. Its city is built
// with the tools it had, from the same extracts of the map as that of version 2,
// so a street that is new is new in both.
//
// Two things have to be done to it from outside, and both are done in its page:
//
// - Two cities do not fit on a site that may hold a gigabyte. The one of version
//   1 was 947 MB of it, because it lay there as the card reads it. Zipped it is a
//   third, and src/ui/version1.js unzips it on the way in.
// - It needs a way to version 2. The same file puts that on its title and in its
//   pause.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { spawnSync } from 'node:child_process';
import { copyInto } from './build-dist.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const WORK = path.join(ROOT, '.scratch', 'version1');
export const OUT = path.join(ROOT, 'v1');

/** Where version 1 ended: phase 150 and the checks after it, on 7 November 2026. */
export const COMMIT = '1954094303f1db283d914fe075d5ee9b35ecb8ca';
/** What of it is the game, and the tools that build its city. */
const PARTS = ['index.html', 'src', 'tools', 'package.json', 'manifest.webmanifest',
  'icon-180.png', 'icon-192.png', 'icon-512.png'];
/** Of those, what goes to the browser. */
const PAGE = ['src', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
/** The districts its site had in full detail, with the plain one for flights: the last deploy, run 42401755767. */
const FULL = ['core', 'c2r1'];

const gzip = promisify(zlib.gzip);

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { cwd: ROOT, stdio: 'inherit', ...opts });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`${path.basename(cmd)} ${args.slice(0, 3).join(' ')} ended with ${r.status}`);
  return r;
}

/** The commit, fetched if this is a clone that has only the newest one, as those on GitHub's machines are. */
function commit() {
  const there = () => spawnSync('git', ['cat-file', '-e', `${COMMIT}^{commit}`], { cwd: ROOT, stdio: 'ignore' }).status === 0;
  if (there()) return;
  console.log(`fetching ${COMMIT.slice(0, 7)}, which this clone does not have`);
  run('git', ['fetch', '--quiet', '--no-tags', '--depth=1', 'origin', COMMIT]);
  if (!there()) throw new Error(`there is no commit ${COMMIT} here, and version 1 is that commit`);
}

/**
 * The page of version 1 with its two additions. Each of them hangs on a line
 * that is looked for, and a page without that line is not this page.
 *
 * @param {string} html its index.html
 * @returns {string}
 */
export function pageOf(html) {
  const put = (text, line, what) => {
    const at = text.split(line);
    if (at.length !== 2) throw new Error(`version 1 has ${at.length - 1} lines that read ${line}`);
    return at[0] + what(line) + at[1];
  };
  let out = put(html, '<title>SPREE|FALL</title>', () => '<title>SPREE|FALL, Version 1</title>');
  out = put(out, '<link rel="stylesheet" href="src/ui/style.css">',
    (line) => `${line}\n<link rel="stylesheet" href="../src/ui/versions.css">`);
  // Before its own code, because that asks for the city as soon as it runs.
  return put(out, '<script type="module" src="src/main.js"></script>',
    (line) => `<script type="module" src="../src/ui/version1.js"></script>\n${line}`);
}

/**
 * What a phone is told when somebody puts version 1 on its home screen: its own
 * name, and that version 2 next door belongs to it, or the way there would open
 * a browser over the game.
 */
export function manifestOf(text) {
  const m = JSON.parse(text);
  return JSON.stringify({ ...m, name: `${m.name}, Version 1`, short_name: `${m.short_name} 1`, scope: '../' });
}

/** Everything in a folder, with its size. */
export function weigh(dir) {
  let bytes = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    bytes += e.isDirectory() ? weigh(p) : fs.statSync(p).size;
  }
  return bytes;
}

/** The source of version 1, in a folder of its own, with the extracts of this one. */
function unpack() {
  commit();
  fs.rmSync(WORK, { recursive: true, force: true });
  fs.mkdirSync(path.join(WORK, 'data'), { recursive: true });
  const tar = path.join(WORK, 'source.tar');
  run('git', ['archive', '--format=tar', '-o', tar, COMMIT, ...PARTS]);
  run('tar', ['-xf', 'source.tar'], { cwd: WORK });
  fs.rmSync(tar);
  fs.symlinkSync(path.join(ROOT, 'data', 'raw'), path.join(WORK, 'data', 'raw'), 'junction');
}

/** Its city, by its own tools: all of it, or the districts that are named. */
function build(pages, only) {
  const world = (...args) => run(process.execPath, ['--max-old-space-size=6144', 'tools/build-world.mjs', ...args], { cwd: WORK });
  for (const one of only.length ? only : ['--all']) world(one);
  if (!pages) return;
  const built = new Set(JSON.parse(fs.readFileSync(path.join(WORK, 'public', 'world.json'), 'utf8'))
    .districts.filter((d) => d.built !== false).map((d) => d.id));
  for (const id of FULL) if (built.has(id)) world(`--district=${id}`, '--tier=0', '--over=2');
}

/** The index and what it lists, zipped, under the names they have. */
async function pack() {
  const from = path.join(WORK, 'public'), to = path.join(OUT, 'public');
  const index = JSON.parse(fs.readFileSync(path.join(from, 'world.json'), 'utf8'));
  const built = index.districts.filter((d) => d.built !== false && d.bin && d.json);
  const names = ['world.json'];
  for (const d of built) names.push(d.bin, d.json, ...(d.lo ? [d.lo.bin, d.lo.json] : []));
  fs.mkdirSync(to, { recursive: true });
  let raw = 0, zipped = 0;
  const next = async () => {
    for (let name = names.pop(); name; name = names.pop()) {
      const plain = await fs.promises.readFile(path.join(from, name));
      const zip = await gzip(plain, { level: 9 });
      if (!zlib.gunzipSync(zip).equals(plain)) throw new Error(`${name} does not come out of its zip as it went in`);
      await fs.promises.writeFile(path.join(to, name), zip);
      raw += plain.length; zipped += zip.length;
    }
  };
  await Promise.all([next(), next(), next(), next()]);
  return { built: built.length, of: index.districts.length, raw, zipped };
}

async function main() {
  // What is in the way is only cleared if it is a version 1 this has made.
  if (fs.existsSync(OUT) && !fs.existsSync(path.join(OUT, 'version.json'))) {
    throw new Error(`${OUT} is not mine, there is no version.json in it`);
  }
  unpack();
  build(process.argv.includes('--pages'), process.argv.filter((a) => a.startsWith('--district=')));
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  for (const name of PAGE) copyInto(path.join(WORK, name), path.join(OUT, name));
  const text = (name) => fs.readFileSync(path.join(WORK, name), 'utf8');
  fs.writeFileSync(path.join(OUT, 'index.html'), pageOf(text('index.html')));
  fs.writeFileSync(path.join(OUT, 'manifest.webmanifest'), manifestOf(text('manifest.webmanifest')));
  const city = await pack();
  // Last, because it is what says that the rest is there.
  fs.writeFileSync(path.join(OUT, 'version.json'), JSON.stringify({
    build: process.env.GITHUB_RUN_NUMBER || 'local', commit: COMMIT.slice(0, 7), time: new Date().toISOString(),
  }));
  fs.rmSync(WORK, { recursive: true, force: true });
  console.log('');
  console.log(`version 1      ${city.built} of ${city.of} districts, ${(city.raw / 1e6).toFixed(2)} MB of city in ${(city.zipped / 1e6).toFixed(2)} MB`);
  console.log(`in v1/         ${(weigh(OUT) / 1e6).toFixed(2)} MB`);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e.message); process.exit(1); });
