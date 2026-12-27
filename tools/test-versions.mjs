// From version 2 to version 1 and back, in a real browser: the two names on the
// title, the line in the pause, and what goes along. Version 1 has to lie beside
// this one for it (npm run v1). Fails on any console error in either of them.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';
import { COMMIT } from './version1.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const SHOTS = path.join(ROOT, 'docs', 'screenshots');
const URL_BASE = process.env.SPREEFALL_URL || 'http://localhost:8080/';
const OLD = `${URL_BASE}v1/`;

const checks = [];
function check(name, ok, detail = '') {
  checks.push({ name, ok, detail });
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}${detail ? `  ${detail}` : ''}`);
}

const errors = [];
/** A browser window of its own that writes down what goes wrong in it. */
async function open(browser, options) {
  const context = await browser.newContext(options);
  context.setDefaultTimeout(180000);
  const page = await context.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${page.url()}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`${page.url()}: pageerror: ${e.message}`));
  return page;
}

/**
 * The title is up, of whichever version, drawn as cheaply as it can be. Until it
 * is, the window is small: a processor that has to draw the city itself takes a
 * minute to the title of version 1 in one of this size and two seconds in that.
 */
const DESK = { width: 800, height: 600 }, SMALL = { width: 320, height: 180 }, PHONE = { width: 667, height: 331 };
async function titleUp(page, size = DESK) {
  await page.waitForFunction(() => window.spreefall && !document.getElementById('title').classList.contains('hidden'));
  await page.evaluate(() => window.spreefall.setQuality('low'));
  await page.setViewportSize(size);
}
/** Does what leads to the other version, in a window that is small again. */
async function leave(page, how) {
  await page.setViewportSize(SMALL);
  await how();
}

/** What the title says about where one is and where one can go. */
const names = (page) => page.evaluate(() => {
  const box = (e) => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; };
  const v = [...document.querySelectorAll('.version')];
  const apart = (a, b) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
  const all = [...document.querySelectorAll('#tpmain .blurb, #tpmain .play, #tpmain .hint, #tpmain .buildline, #tpmain .version')].filter((e) => e.offsetParent);
  return {
    text: v.map((e) => e.textContent), here: v.filter((e) => e.classList.contains('on')).map((e) => e.textContent),
    leads: v.filter((e) => e.href).map((e) => e.textContent),
    seen: v.length > 0 && v.every((e) => { const r = box(e); return r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth; }),
    high: Math.min(...v.map((e) => { const r = box(e); return Math.round(Math.min(r.bottom - r.top, r.right - r.left)); })),
    clear: all.every((a, i) => all.every((b, k) => k <= i || apart(box(a), box(b)))),
    fits: document.getElementById('title').scrollHeight <= innerHeight, hint: !!document.getElementById('homehint').offsetParent,
    title: document.title, old: !document.getElementById('titlegfx'),
  };
});

/** Where one stands, looks and what one is playing. */
const stand = (page) => page.evaluate(() => {
  const s = window.spreefall;
  return { x: s.player.x, z: s.player.z, yaw: s.camera.yaw, pitch: s.camera.pitch, tod: s.renderer.timeOfDay,
    page: s.state.titlePage, game: document.getElementById('modename').textContent, mode: s.state.mode, peaceful: !!s.state.peaceful };
});
const turn = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const same = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) < 0.2 && turn(a.yaw, b.yaw) < 0.004 && Math.abs(a.pitch - b.pitch) < 0.004
  && Math.abs(a.tod - b.tod) < 0.02;
const brief = (s) => `${s.x.toFixed(1)}, ${s.z.toFixed(1)}, ${(s.yaw * 180 / Math.PI).toFixed(1)} degrees, ${s.tod.toFixed(2)} h, ${s.game}`;

/** Whether one is in a house there, and the nearest house to a place, by the question version 2 asks and version 1 cannot. */
const housed = (page) => page.evaluate(async () => {
  const { indoors } = await import(new URL(location.pathname.includes('/v1/') ? '../src/engine/outlines.js' : 'src/engine/outlines.js', location.href));
  const s = window.spreefall;
  return indoors(s.world, s.player.x, s.player.z);
});
const houseBy = (page, x, z) => page.evaluate(async ([x, z]) => {
  const { indoors } = await import(new URL(location.pathname.includes('/v1/') ? '../src/engine/outlines.js' : 'src/engine/outlines.js', location.href));
  const w = window.spreefall.world;
  const all = (px, pz) => [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]].every(([a, b]) => indoors(w, px + a, pz + b));
  for (let r = 5; r < 400; r += 5) for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
    if (all(px, pz)) return { x: Math.round(px), z: Math.round(pz) };
  }
  return null;
}, [x, z]);
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** Puts one down somewhere, waits until the address knows, and stops the game. */
async function goAndPause(page, x, z, yaw, pitch, tod) {
  await page.evaluate(([a, b, c, d, t]) => {
    const s = window.spreefall;
    s.teleport(a, b); s.look(c, d); s.setTime(t);
  }, [x, z, yaw, pitch, tod]);
  await page.waitForFunction(([a, b, t]) => {
    const p = location.hash.slice(1).split(',').map(Number);
    return Math.hypot(p[0] - a, p[1] - b) < 3 && Math.abs(p[4] - t) < 0.02;
  }, [x, z, tod]);
  await page.evaluate(() => window.spreefall.openPause());
  return stand(page);
}

async function run() {
  fs.mkdirSync(SHOTS, { recursive: true });
  const head = await fetch(`${OLD}version.json`);
  if (!head.ok) { console.error(`there is no version 1 at ${OLD}. Run: npm run v1`); process.exit(1); }
  const made = await head.json();
  check('what lies beside this one is the commit version 1 ended on', COMMIT.startsWith(made.commit) && made.commit.length >= 7, made.commit);
  const middle = Buffer.from(await (await fetch(`${OLD}public/world-core.bin`)).arrayBuffer());
  const zipped = middle[0] === 0x1f && middle[1] === 0x8b, bin = zipped ? zlib.gunzipSync(middle) : middle;
  const print = createHash('sha256').update(bin).digest('hex');
  check('and its city lies there zipped', zipped, `the middle is ${(middle.length / 1e6).toFixed(2)} MB of ${(bin.length / 1e6).toFixed(2)}`);

  const preinstalled = '/opt/pw-browsers/chromium';
  const browser = await chromium.launch({
    executablePath: fs.existsSync(preinstalled) ? preinstalled : undefined,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist', '--no-sandbox', '--disable-dev-shm-usage',
      '--autoplay-policy=no-user-gesture-required'],
  });

  // --- there ---------------------------------------------------------------
  const page = await open(browser, { viewport: SMALL });
  await page.goto(URL_BASE);
  await titleUp(page);
  await page.waitForSelector('.versions');
  const two = await names(page);
  check('the title of version 2 has both names on it, and the one it is in marked',
    two.text.join() === 'Version 1,Version 2' && two.here.join() === 'Version 2' && two.leads.join() === 'Version 1' && !two.old,
    JSON.stringify(two.text));
  check('all of it on the screen, and nothing over anything else', two.seen && two.clear && two.fits, JSON.stringify(two));
  await page.screenshot({ path: path.join(SHOTS, 'versions-01-title-2.png') });

  // The game hears Enter on its title from anywhere, and starts.
  const started = await page.evaluate(() => {
    const a = document.getElementById('otherversion');
    a.focus();
    a.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter', key: 'Enter', bubbles: true }));
    return window.spreefall.state.mode;
  });
  check('Enter on the other name is not taken for a start of the game', started === 'title', started);

  await leave(page, () => page.keyboard.press('Enter'));
  await page.waitForURL(`${OLD}**`);
  await titleUp(page);
  const one = await names(page);
  check('and follows it, to version 1 as it was, which has no page for its graphics',
    one.old && one.text.join() === 'Version 1,Version 2' && one.here.join() === 'Version 1' && one.leads.join() === 'Version 2'
      && one.title === 'SPREE|FALL, Version 1', `${one.title}; ${JSON.stringify(one.text)}`);
  check('there as well all of it on the screen, and nothing over anything else', one.seen && one.clear && one.fits, JSON.stringify(one));
  await page.waitForFunction(() => window.spreefall.renderer.stats.triangles > 1000);
  const city = await page.evaluate(async () => {
    const s = window.spreefall, d = s.world.districts.get('core');
    const print = [...new Uint8Array(await crypto.subtle.digest('SHA-256', d.bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
    return { bytes: d.bytes.length, print, houses: s.world.manifest.totals.buildings, triangles: s.renderer.stats.triangles };
  });
  check('its city comes out of the zip as it was, to the last bit, and is drawn',
    city.print === print && city.houses > 500 && city.triangles > 1000, `${city.bytes} bytes, ${city.houses} houses, ${city.triangles} triangles`);
  await page.screenshot({ path: path.join(SHOTS, 'versions-02-title-1.png') });

  // --- back, out of a game -------------------------------------------------
  await page.click('#newgame');
  await page.click('#tpmodes [data-mode="berlin"]');
  await page.click('#diffblock [data-diff="hard"]');
  await page.click('#tpmode .tback');
  await page.click('#tpmodes [data-mode="walk"]');
  await page.click('#playbtn');
  await page.evaluate(() => { const s = window.spreefall; if (s.state.mode !== 'walk') s.skipToWalk(); });
  const left = await goAndPause(page, 60, 4, -90, 2, 15.25);
  const line = await page.evaluate(() => ({ text: document.getElementById('pauseversion').textContent,
    under: document.getElementById('pauseversion').previousElementSibling.id }));
  check('its pause says where else one can go', line.text === 'Zu Version 2' && line.under === 'pauseresume', JSON.stringify(line));
  await page.screenshot({ path: path.join(SHOTS, 'versions-03-pause-1.png') });
  await leave(page, () => page.click('#pauseversion'));
  await page.waitForURL((u) => !u.pathname.includes('/v1/'));
  await titleUp(page);
  await page.waitForFunction(() => window.spreefall.state.titlePage === 'tpmode');
  const came = await stand(page);
  check('one comes out in version 2 at the same place, looking the same way at the same hour', same(left, came), `${brief(left)} | ${brief(came)}`);
  check('with the same game picked, one click from going on', came.page === 'tpmode' && came.game === 'Just a Walk' && came.mode === 'title', JSON.stringify(came.game));
  const hard = await page.evaluate(() => window.spreefall.combat.rules.name);
  check('what was set in the one is set in the other', hard === 'hard', hard);
  await page.click('#playbtn');
  await page.waitForFunction(() => window.spreefall.state.mode === 'walk');
  const on = await stand(page);
  check('and that click goes on there, without the flight in', on.peaceful && Math.hypot(on.x - left.x, on.z - left.z) < 0.5, brief(on));

  // --- and there again -----------------------------------------------------
  const again = await goAndPause(page, 75, 4, 45, -3, 9.5);
  const way = await page.evaluate(() => ({ text: document.getElementById('pauseversion').textContent,
    under: document.getElementById('pauseversion').previousElementSibling.id }));
  check('the pause of version 2 has the way as well', way.text === 'Zu Version 1' && way.under === 'pausegfx', JSON.stringify(way));
  await page.screenshot({ path: path.join(SHOTS, 'versions-04-pause-2.png') });
  await leave(page, () => page.click('#pauseversion'));
  await page.waitForURL(`${OLD}**`);
  await titleUp(page);
  await page.waitForFunction(() => window.spreefall.state.titlePage === 'tpmode');
  const there = await stand(page);
  check('and version 1 opens where one stood in version 2', same(again, there) && there.game === 'Just a Walk', `${brief(again)} | ${brief(there)}`);
  // The game that went along is for that one time.
  await leave(page, () => page.reload());
  await titleUp(page);
  const later = await stand(page);
  check('who loads the page again is on the title, not in that game', later.page !== 'tpmode' && same(again, later), `${later.page}; ${brief(later)}`);

  // --- over the roofs ------------------------------------------------------
  // The address says where and not how high, and the landmarks stand elsewhere in
  // version 2. So what is the open in one can be the inside of a house in the other.
  const play = async () => {
    await page.evaluate(() => { document.getElementById('newgame').click(); document.querySelector('#tpmodes [data-mode="walk"]').click(); document.getElementById('playbtn').click(); });
    await page.waitForFunction(() => window.spreefall.state.mode === 'walk');
  };
  await play();
  const roof = await houseBy(page, 75, 4);
  const up = await goAndPause(page, roof.x, roof.z, 45, 0, 9.5);
  const over = await housed(page);
  await leave(page, () => page.click('#pauseversion'));
  await page.waitForURL((u) => !u.pathname.includes('/v1/'));
  await titleUp(page, SMALL);
  const down = await stand(page), out = !await housed(page);
  check('who was over a house in version 1 comes out in the street beside it', over && out && far(up, down) > 1 && far(up, down) < 160 && turn(up.yaw, down.yaw) < 0.004,
    `${far(up, down).toFixed(1)} m from ${roof.x}, ${roof.z}`);
  await page.waitForFunction(() => window.spreefall.state.titlePage === 'tpmode');
  await page.evaluate(() => document.getElementById('playbtn').click());
  await page.waitForFunction(() => window.spreefall.state.mode === 'walk');
  const up2 = await goAndPause(page, roof.x, roof.z, 45, 0, 9.5);
  await leave(page, () => page.click('#pauseversion'));
  await page.waitForURL(`${OLD}**`);
  await titleUp(page, SMALL);
  const down2 = await stand(page), out2 = !await housed(page);
  check('and the same the other way, though version 1 does not know what a house is', out2 && far(up2, down2) > 1 && far(up2, down2) < 160,
    `${far(up2, down2).toFixed(1)} m from ${roof.x}, ${roof.z}`);
  await page.context().close();

  // --- on a phone ----------------------------------------------------------
  // The least room there is: an iPhone on its side with the bars of its browser,
  // which cannot give a page the whole screen and has a hint about that on the
  // title. And one too old to unzip by itself.
  const phone = await open(browser, { viewport: PHONE, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await phone.addInitScript(() => {
    delete window.DecompressionStream;
    for (const n of ['fullscreenEnabled', 'webkitFullscreenEnabled']) Object.defineProperty(Document.prototype, n, { get: () => false });
  });
  await phone.goto(URL_BASE);
  await titleUp(phone, PHONE);
  await phone.waitForSelector('.versions');
  const small = await names(phone);
  check('on a phone on its side both names are on the screen, clear of the rest and as big as a thumb', small.seen && small.clear && small.high >= 48, JSON.stringify(small));
  check('and all of the title with them, the hint of an iPhone as well', small.fits && small.hint, `${small.fits}, ${small.hint}`);
  await phone.screenshot({ path: path.join(SHOTS, 'versions-05-phone.png') });
  // Phones have letters of their own. The widest a machine is likely to have take a
  // tenth more room than the narrowest, and with those the buttons once broke in two rows.
  const wider = (on) => phone.evaluate((on) => {
    for (const e of document.querySelectorAll('#title .blurb, #title .play, #title .hint, #title .buildline, #title .version, #title .wordmark')) {
      e.style.letterSpacing = '';
      if (on) { const c = getComputedStyle(e), px = parseFloat(c.fontSize); e.style.letterSpacing = `${(parseFloat(c.letterSpacing) || 0) + 0.09 * px}px`; }
    }
  }, on);
  await wider(true);
  const wide = await names(phone);
  await wider(false);
  check('nor does a wider letter push any of it off the screen', wide.seen && wide.clear && wide.fits && wide.high >= 48 && wide.high < 60, JSON.stringify(wide));
  const tall = [];
  for (const [width, height] of [[390, 664], [375, 553], [360, 640]]) {
    await phone.setViewportSize({ width, height });
    tall.push(await names(phone));
  }
  await phone.setViewportSize(PHONE);
  check('and held upright both names are on the screen too', tall.every((t) => t.seen && t.clear && t.high >= 48), JSON.stringify(tall.map((t) => [t.seen, t.clear, t.high])));
  await phone.tap('#otherversion');
  await phone.waitForURL(`${OLD}**`);
  await titleUp(phone, PHONE);
  const own = await phone.evaluate(async () => {
    const d = window.spreefall.world.districts.get('core');
    return { can: typeof DecompressionStream, print: [...new Uint8Array(await crypto.subtle.digest('SHA-256', d.bytes))].map((b) => b.toString(16).padStart(2, '0')).join('') };
  });
  check('one that cannot unzip plays version 1 all the same', own.can === 'undefined' && own.print === print, `${own.can}, ${own.print.slice(0, 8)} and ${print.slice(0, 8)}`);
  const old = await names(phone);
  check('and has the way back under its thumb', old.seen && old.clear && old.high >= 48 && old.fits && old.leads.join() === 'Version 2', JSON.stringify(old));
  await phone.context().close();

  // --- alone ---------------------------------------------------------------
  const alone = await open(browser, { viewport: SMALL });
  await alone.route('**/version.json', (r) => r.fulfill({ json: { build: 'dev', commit: 'abc', time: null, v1: false } }));
  await alone.goto(URL_BASE);
  await titleUp(alone, SMALL);
  await alone.waitForFunction(() => /^build \S+/.test(document.getElementById('buildline').textContent));
  const none = await alone.evaluate(() => ({ title: document.querySelectorAll('.version').length, pause: !!document.getElementById('pauseversion') }));
  check('where there is no version 1 nothing leads to it', none.title === 0 && !none.pause, JSON.stringify(none));

  await browser.close();
  const failed = checks.filter((c) => !c.ok);
  if (errors.length) {
    console.error(`\n${errors.length} console errors:`);
    for (const e of errors.slice(0, 10)) console.error(`  ${e}`);
  }
  console.log(`\n${checks.length - failed.length} of ${checks.length} checks passed`);
  if (failed.length || errors.length) process.exit(1);
}

run().catch((e) => { console.error(e); process.exit(1); });
