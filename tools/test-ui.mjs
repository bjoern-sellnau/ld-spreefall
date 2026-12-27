// Exercises the game layer in a real browser: the intro, the landmark cards,
// the enlarged map, photo mode and its PNG download, the shareable URL, the
// audio graph, and the completion screen. Fails on any console error.

import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const ROOT = path.resolve(import.meta.dirname, '..');
const SHOTS = path.join(ROOT, 'docs', 'screenshots');
const URL_BASE = process.env.SPREEFALL_URL || 'http://localhost:8080/';

const checks = [];
function check(name, ok, detail = '') {
  checks.push({ name, ok, detail });
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}${detail ? `  ${detail}` : ''}`);
}

/**
 * Wait for the simulation to run, not for the clock to pass. Under the
 * software rasteriser a single frame can take longer than a second, and a
 * check that slept for 1.4 s and then read the screen was reading it before
 * one fixed step had happened at the new position.
 */
async function simulate(page, seconds) {
  await page.evaluate(() => { window.__simFrom = window.spreefall.state.time; });
  await page.waitForFunction(
    (s) => window.spreefall.state.time - window.__simFrom >= s,
    seconds, { timeout: 120000 },
  );
}

/**
 * Written down in the page from the first call on: for every program, when it
 * draws for the first time, which of the maps it reads nobody has told it the
 * place of. Such a map is on place nought, and shows whatever happens to lie
 * there: once that was the shape of a puff where the sky should have been, and
 * all smoke was green. No error comes of it.
 */
function watchMaps() {
  const P = WebGL2RenderingContext.prototype, whose = new WeakMap(), told = new WeakMap(), drawn = new Set(), untold = [];
  const MAPS = new Set(['SAMPLER_2D', 'SAMPLER_3D', 'SAMPLER_CUBE', 'SAMPLER_2D_SHADOW', 'SAMPLER_2D_ARRAY', 'SAMPLER_2D_ARRAY_SHADOW',
    'INT_SAMPLER_2D', 'UNSIGNED_INT_SAMPLER_2D'].map((k) => P[k]));
  let now = null;
  const wrap = (name, f) => { const was = P[name]; P[name] = function (...a) { return f.call(this, was, a); }; };
  const bare = (name) => name.replace(/\[0\]$/, '');
  wrap('getUniformLocation', function (was, a) { const at = was.apply(this, a); if (at) whose.set(at, a); return at; });
  for (const name of ['uniform1i', 'uniform1iv']) {
    wrap(name, function (was, a) {
      const [prog, uniform] = whose.get(a[0]) || [];
      if (prog) told.set(prog, (told.get(prog) || new Set()).add(bare(uniform)));
      return was.apply(this, a);
    });
  }
  wrap('useProgram', function (was, a) { now = a[0]; return was.apply(this, a); });
  for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
    wrap(name, function (was, a) {
      if (now && !drawn.has(now)) {
        drawn.add(now);
        const heard = told.get(now) || new Set();
        for (let i = 0, n = this.getProgramParameter(now, this.ACTIVE_UNIFORMS); i < n; i++) {
          const u = this.getActiveUniform(now, i);
          if (MAPS.has(u.type) && !heard.has(bare(u.name))) untold.push(u.name);
        }
      }
      return was.apply(this, a);
    });
  }
  window.maps = { untold, get programs() { return drawn.size; }, drew: (prog) => !!prog && drawn.has(prog.handle) };
}

async function run() {
  fs.mkdirSync(SHOTS, { recursive: true });
  const preinstalled = '/opt/pw-browsers/chromium';
  const browser = await chromium.launch({
    executablePath: fs.existsSync(preinstalled) ? preinstalled : undefined,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist', '--no-sandbox', '--disable-dev-shm-usage',
      '--autoplay-policy=no-user-gesture-required'],
  });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  const page = await context.newPage();
  await page.addInitScript(watchMaps);
  // A software rasteriser needs longer than the thirty second default to hand
  // back a frame, on this machine and on a CI runner alike.
  context.setDefaultTimeout(180000);
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));

  await page.goto(URL_BASE, { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => !!window.spreefall, null, { timeout: 120000 });

  // --- title and intro ----------------------------------------------------
  check('title screen is shown', await page.isVisible('#title'));
  // The start: the name, what this is, one button, and which build.
  await page.waitForFunction(() => /^build \S+/.test(document.getElementById('buildline').textContent), null, { timeout: 10000 }).catch(() => {});
  const start = await page.evaluate(() => ({
    main: !document.getElementById('tpmain').classList.contains('hidden'),
    modes: !document.getElementById('tpmodes').classList.contains('hidden'),
    button: document.getElementById('newgame').textContent,
    build: document.getElementById('buildline').textContent,
    word: document.querySelector('#title .wordmark').textContent,
  }));
  await page.screenshot({ path: path.join(SHOTS, 'ui-01-title.png') });
  check('the title opens on the name, a line on what this is, Neues Spiel and the build',
    start.main && !start.modes && start.button === 'Neues Spiel' && start.word === 'SPREE|FALL.'
      && /^build \S+( \| \d{2}\.\d{2}\.\d{4} um \d{2}:\d{2})?$/.test(start.build), JSON.stringify(start));

  // Grafik, from here: over the city and not over the title, and Enter is not
  // the start of a game while it is open.
  await page.click('#titlegfx');
  const drawn = await page.evaluate(() => ({
    page: !document.getElementById('gfx').classList.contains('hidden'),
    title: getComputedStyle(document.getElementById('title')).visibility,
    tiers: [...document.querySelectorAll('.gfxtier')].map((b) => b.textContent),
    on: document.querySelector('.gfxtier.on').dataset.tier,
    now: (document.querySelector('.gfxtier.now') || { dataset: {} }).dataset.tier,
    tier: window.spreefall.renderer.quality,
    boxes: document.querySelectorAll('#gfx [data-option]').length,
  }));
  await page.screenshot({ path: path.join(SHOTS, 'ui-01c-graphics.png') });
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  const shut = await page.evaluate(() => ({ page: !document.getElementById('gfx').classList.contains('hidden'),
    title: getComputedStyle(document.getElementById('title')).visibility, mode: window.spreefall.state.mode }));
  check('Grafik opens over the city, with the tier measured and marked, and Esc goes back to the title',
    drawn.page && drawn.title === 'hidden' && drawn.tiers.join() === 'Automatisch,Niedrig,Mittel,Hoch,Ultra' && drawn.on === 'auto'
      && drawn.now === drawn.tier && drawn.boxes === 10 && !shut.page && shut.title === 'visible' && shut.mode === 'title',
    JSON.stringify([drawn, shut]));

  // Neues Spiel: the games, one under another, and the way back.
  await page.click('#newgame');
  const modes = await page.evaluate(() => ({
    shown: !document.getElementById('tpmodes').classList.contains('hidden'),
    main: !document.getElementById('tpmain').classList.contains('hidden'),
    items: [...document.querySelectorAll('#tpmodes .diff.mode')].map((b) => b.textContent),
  }));
  await page.screenshot({ path: path.join(SHOTS, 'ui-01b-modes.png') });
  await page.click('#tpmodes .tback');
  const backToStart = await page.evaluate(() => !document.getElementById('tpmain').classList.contains('hidden')
    && document.getElementById('tpmodes').classList.contains('hidden'));
  check('Neues Spiel lists the seven games, and Zurück goes back to the start',
    modes.shown && !modes.main && backToStart && modes.items.join('|')
      === 'Berlin Phototour|Rise of the Machines|Just a Walk|Tactics|Slayer|The Hunt|.BACKDOOR',
    modes.items.join(', '));

  // One game: what it is, what can be set, Spielen and Zurück.
  await page.click('#newgame');
  await page.click('#tpmodes .diff.mode[data-mode=walk]');
  const walkPage = await page.evaluate(() => ({
    name: document.getElementById('modename').textContent,
    note: document.getElementById('modenote').textContent,
    diff: !document.getElementById('diffblock').classList.contains('hidden'),
  }));
  await page.click('#tpmode .tback');
  await page.click('#tpmodes .diff.mode[data-mode=berlin]');
  const modePage = await page.evaluate(() => ({
    shown: !document.getElementById('tpmode').classList.contains('hidden'),
    name: document.getElementById('modename').textContent,
    note: document.getElementById('modenote').textContent.length,
    time: !document.getElementById('timepick').classList.contains('hidden'),
    diff: !document.getElementById('diffblock').classList.contains('hidden'),
    play: document.getElementById('playbtn').textContent,
    back: document.querySelector('#tpmode .tback').textContent,
  }));
  await page.screenshot({ path: path.join(SHOTS, 'ui-01c-mode.png') });
  check('a game opens on its page: its name, what it is, its settings, Spielen and Zurück',
    modePage.shown && modePage.name === 'Berlin Phototour' && modePage.note > 10 && modePage.time && modePage.diff
      && modePage.play === 'Spielen' && modePage.back === 'Zurück' && walkPage.name === 'Just a Walk' && !walkPage.diff,
    JSON.stringify({ modePage, walkPage: { name: walkPage.name, diff: walkPage.diff } }));
  // The hour it starts at, for every game, shown on the city behind the title.
  const startTime = await page.evaluate(() => {
    const s = window.spreefall;
    const slider = document.getElementById('modetime');
    slider.value = '21.5';
    slider.dispatchEvent(new Event('input'));
    const out = { label: document.getElementById('modetimelabel').textContent, tod: s.renderer.timeOfDay };
    slider.value = '17.4';
    slider.dispatchEvent(new Event('input'));
    return out;
  });
  check('and the time of day it starts at can be picked for it', startTime.label === '21:30' && startTime.tod === 21.5,
    JSON.stringify(startTime));

  await page.click('#playbtn');
  await page.waitForTimeout(2500);
  const mode = await page.evaluate(() => window.spreefall.state.mode);
  check('pressing play starts the drone intro', mode === 'intro' || mode === 'landing', `mode ${mode}`);
  await page.screenshot({ path: path.join(SHOTS, 'ui-02-intro.png') });

  // Clicking skips the intro and lands the camera. How long the landing takes
  // is not a fixed number of seconds here: the software rasteriser hands back
  // frames when it is ready, and a heavier first district makes it slower
  // still. Waiting for the mode rather than for a stopwatch is what stops the
  // checks below from running against a camera that is still coming down, and
  // the walk begins by forgetting every landmark, which used to wipe the card
  // this suite had just gone to fetch.
  await page.mouse.click(640, 400);
  const mode2 = await page.waitForFunction(
    () => (window.spreefall.state.mode === 'walk' ? 'walk' : false),
    null, { timeout: 90000 },
  ).then(() => 'walk', () => 'still not walking');
  check('clicking lands the camera and starts the walk', mode2 === 'walk', `mode ${mode2}`);

  // This suite is about the interface, so the fight is switched off for it.
  // On the live city it is not, and the first run of this file there ended with
  // the player shot dead halfway through: the systems down panel came up over
  // the whole screen and every later click landed on that instead of on what it
  // was aimed at.
  await page.evaluate(() => {
    const s = window.spreefall;
    s.drones.enabled = false; s.drones.reset();
    s.soldiers.enabled = false; s.soldiers.reset();
    s.combat.reset();
  });

  // --- landmark cards ------------------------------------------------------
  await page.evaluate(() => {
    const s = window.spreefall;
    // The spawn is inside the Gate's own radius, so by now it has already been
    // found and its card has already come and gone: a card lasts nine seconds
    // and the intro, the landing and the checks above take longer than that.
    // Forgetting it is what makes this a check of the card rather than a race
    // against how long the first district took to arrive.
    s.landmarks.reset();
    document.getElementById('cardhost').innerHTML = '';
    const l = s.world.manifest.landmarks.find((x) => x.key === 'brandenburg_gate');
    s.teleport(l.x + 8, l.z + 8);
  });
  await simulate(page, 0.5);
  const cardText = await page.textContent('#cardhost').catch(() => '');
  check('walking up to the Gate slides a card in', /Brandenburg/i.test(cardText || ''), (cardText || '').slice(0, 40));
  await page.screenshot({ path: path.join(SHOTS, 'ui-03-card.png') });

  // --- minimap ------------------------------------------------------------
  await page.keyboard.press('KeyM');
  // Drawn at least twice before it is measured: the canvas is still its
  // small size on the frame the map opens on, and the view the map reports
  // is the one the last draw used.
  await simulate(page, 0.6);
  check('M enlarges the map', await page.evaluate(() => document.getElementById('minimap').classList.contains('big')));
  // It opens on the streets you are standing in rather than on the whole of
  // Berlin, and once it is in that far the names are worth writing.
  const mapView = await page.evaluate(() => {
    const s = window.spreefall;
    const v = s.minimap._view;
    return {
      span: v ? Math.round(s.minimap.canvas.width / v.scale) : 0,
      labels: s.minimap.labelsDrawn,
      known: s.world.manifest.streets.length,
      names: [...new Set(s.world.manifest.streets.map((l) => l.n))].length,
    };
  });
  check('and it opens on the streets around you rather than on all of Berlin',
    mapView.span > 450 && mapView.span < 1000, `${mapView.span} m across the canvas`);
  check('with their names written along them',
    mapView.labels > 4 && mapView.names > 8,
    `${mapView.labels} of ${mapView.known} labels drawn, ${mapView.names} streets named`);
  await page.screenshot({ path: path.join(SHOTS, 'ui-04-map.png') });

  // --- and the way back out to the whole of it -----------------------------
  // The wheel could always zoom this map. What it could not do was get back:
  // it opens on a few hundred metres around you, the whole city is zoom one,
  // and that is twenty eight turns of the wheel away.
  check('the big map has its own controls', await page.isVisible('#maptools'));
  await page.click('#mapfit');
  await simulate(page, 0.3);
  const fitted = await page.evaluate(() => {
    const s = window.spreefall;
    const v = s.minimap._view;
    return {
      zoom: s.minimap.zoom,
      span: v ? Math.round(s.minimap.canvas.width / v.scale) : 0,
      label: document.getElementById('mapzoom').textContent,
      width: Math.round(s.world.maxX - s.world.minX),
    };
  });
  check('and one of them puts the whole of Berlin on the screen',
    fitted.zoom === 1 && fitted.span > fitted.width,
    `${(fitted.span / 1000).toFixed(1)} km across a city ${(fitted.width / 1000).toFixed(1)} km wide`);
  check('and the readout says how far out you are and how wide the window is',
    /x/.test(fitted.label) && /km|m/.test(fitted.label), fitted.label.trim());
  await page.click('#maphere');
  await simulate(page, 0.3);
  const back = await page.evaluate(() => {
    const s = window.spreefall;
    const v = s.minimap._view;
    return { span: v ? Math.round(s.minimap.canvas.width / v.scale) : 0,
      off: Math.round(Math.hypot(s.minimap.centre.x - s.player.x, s.minimap.centre.z - s.player.z)) };
  });
  check('and another brings it back onto the street you are standing in',
    back.span < 2000 && back.off < 2,
    `${back.span} m across, ${back.off} m off you`);
  await page.screenshot({ path: path.join(SHOTS, 'ui-08-map-all.png') });

  await page.keyboard.press('KeyM');
  await page.waitForTimeout(400);
  check('and the controls go away with the map', await page.isHidden('#maptools'));

  // --- photo mode ----------------------------------------------------------
  await page.evaluate(() => { const s = window.spreefall; s.teleport(1560, -180); s.look(-58, 22); });
  await page.waitForTimeout(2500);
  await page.keyboard.press('KeyP');
  await page.waitForTimeout(600);
  check('P opens photo mode and hides the interface',
    await page.isHidden('#hud') && await page.isVisible('#photo'));

  await page.evaluate(() => {
    const el = document.getElementById('tod');
    el.value = '6.4';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForTimeout(1200);
  const todLabel = await page.textContent('#todlabel');
  check('the time slider moves the sun', todLabel === '06:24', `label ${todLabel}`);
  await page.screenshot({ path: path.join(SHOTS, 'ui-05-photo.png') });

  const download = page.waitForEvent('download', { timeout: 30000 });
  await page.click('#shoot');
  let saved = null;
  try {
    const d = await download;
    saved = await d.path();
    check('save PNG produces a download', !!saved, d.suggestedFilename());
  } catch (e) {
    check('save PNG produces a download', false, e.message);
  }
  if (saved) {
    const size = fs.statSync(saved).size;
    check('the saved PNG has real content', size > 40000, `${(size / 1024).toFixed(0)} kB`);
    fs.copyFileSync(saved, path.join(SHOTS, 'ui-06-saved-photo.png'));
  }

  await page.keyboard.press('KeyP');
  await page.waitForTimeout(400);

  // --- shareable URL -------------------------------------------------------
  // The pointer is locked, and a synthetic click jumps the mouse across the
  // page, which the game reads as an enormous look. That is right for a game
  // and wrong for a test, so the lock goes before anything is clicked and the
  // view is set after.
  // Letting the mouse go opens the pause, as Esc would, so it is closed again
  // without asking for the mouse back.
  await page.evaluate(() => { window.spreefall.input.exitLock(); });
  await page.waitForTimeout(300);
  await page.evaluate(() => window.spreefall.closePause(false));
  await page.evaluate(async () => {
    const s = window.spreefall;
    // Every synthetic click so far moved the mouse across the page, and while
    // the pointer was locked each of those was a look. The deltas sit in the
    // accumulator until a simulation step takes them, so on a machine running
    // at four frames a second there can still be a whole screen of turn
    // waiting when the view is set, and it lands a frame later on top of it.
    // Three frames of draining with the lock already released empties it and
    // nothing can arrive afterwards.
    for (let i = 0; i < 3; i++) {
      s.input.takeLook();
      await window.spreefall.frames();
    }
    s.input.takeLook();
    s.teleport(420, -40); s.look(-88, 3); s.setTime(12.25);
  });
  // Wait for the heading that was asked for rather than for any URL at all,
  // so a stale write from before the view was set cannot be read as the
  // answer.
  await page.waitForFunction(() => /^#4[12]\d(\.\d)?,-?\d+(\.\d+)?,-88,/.test(location.hash),
    null, { timeout: 20000 }).catch(() => {});
  const hash = await page.evaluate(() => location.hash);
  check('the URL carries the position, heading and time', /^#-?\d+(\.\d+)?,/.test(hash), hash);

  const page2 = await context.newPage();
  page2.on('pageerror', (e) => errors.push(`pageerror(2): ${e.message}`));
  await page2.goto(URL_BASE + hash, { waitUntil: 'load', timeout: 90000 });
  await page2.waitForFunction(() => !!window.spreefall, null, { timeout: 120000 });
  const restored = await page2.evaluate(() => ({
    x: window.spreefall.player.x, z: window.spreefall.player.z,
    yaw: window.spreefall.camera.yaw * 180 / Math.PI,
    tod: window.spreefall.renderer.timeOfDay,
  }));
  check('opening that link restores the same view',
    Math.abs(restored.x - 420) < 2 && Math.abs(restored.z + 40) < 2
    && Math.abs(restored.tod - 12.25) < 0.02 && Math.abs(restored.yaw + 88) < 1,
    JSON.stringify(restored));
  await page2.close();

  // --- audio ---------------------------------------------------------------
  const audio = await page.evaluate(() => {
    const a = window.spreefall.audio;
    return { hasContext: !!a.ctx, state: a.ctx ? a.ctx.state : null, enabled: a.enabled, beds: a.beds ? Object.keys(a.beds).length : 0 };
  });
  check('the audio graph is built after the first gesture',
    audio.hasContext && audio.beds >= 5, JSON.stringify(audio));

  await page.click('#btnsound');
  await page.waitForTimeout(300);
  const muted = await page.evaluate(() => window.spreefall.audio.enabled);
  check('the sound button mutes', muted === false);
  await page.click('#btnsound');

  // --- completion ----------------------------------------------------------
  await page.evaluate(async () => {
    const s = window.spreefall;
    for (const l of s.world.manifest.landmarks) {
      if (!l.text) continue;
      s.teleport(l.x, l.z);
      s.landmarks.update(l.x, l.z, 0.016, s.player.distanceWalked);
    }
  });
  await page.waitForTimeout(2200);
  const done = await page.evaluate(() => ({
    found: window.spreefall.landmarks.found.size,
    total: window.spreefall.landmarks.total,
    shown: !document.getElementById('completion').classList.contains('hidden'),
    text: document.getElementById('completiontext').textContent,
  }));
  check('finding every landmark shows the completion screen',
    done.found === done.total && done.shown, `${done.found}/${done.total}`);
  check('the completion screen reports time and distance',
    /kilometres/.test(done.text) && /minutes/.test(done.text), done.text.slice(0, 70));
  await page.screenshot({ path: path.join(SHOTS, 'ui-07-completion.png') });

  // --- help and quality ----------------------------------------------------
  await page.evaluate(() => document.getElementById('completionclose').click());
  await page.keyboard.press('KeyH');
  await page.waitForTimeout(400);
  check('H opens the help panel', await page.isVisible('#helppanel'));
  await page.keyboard.press('KeyH');

  // The number row carries the weapons now, so the tiers are on the function
  // keys, and the number row is checked for what it actually does.
  // Smoke in front of you, so that what draws it is drawn on this tier too.
  const smoke = () => page.evaluate(() => {
    const s = window.spreefall, f = s.camera.forward, x = s.camera.position[0] + f[0] * 14, z = s.camera.position[2] + f[2] * 14;
    for (let i = 0; i < 6; i++) s.effects.smoke(x, s.camera.position[1] + 1, z, i / 6, 3);
  });
  await page.keyboard.press('F1');
  await smoke();
  await page.waitForTimeout(1400);
  // On a slow machine that is one picture, begun before there was any smoke.
  await page.evaluate(() => window.spreefall.frames(3));
  check('F1 drops to the low quality tier',
    await page.evaluate(() => window.spreefall.renderer.quality) === 'low');
  await page.keyboard.press('F3');
  await page.waitForTimeout(1400);
  check('F3 returns to high',
    await page.evaluate(() => window.spreefall.renderer.quality) === 'high');
  // High and ultra are the second renderer. It has to be there, and it has
  // to have put a city on the screen rather than nothing.
  await page.keyboard.press('F8');
  await smoke();
  await page.waitForTimeout(2600);
  const upper = await page.evaluate(() => {
    const { renderer: r } = window.spreefall;
    const c = document.createElement('canvas');
    c.width = 48; c.height = 27;
    const g = c.getContext('2d');
    g.drawImage(document.getElementById('view'), 0, 0, 48, 27);
    const d = g.getImageData(0, 0, 48, 27).data;
    let lo = 255, hi = 0;
    for (let i = 0; i < d.length; i += 4) { lo = Math.min(lo, d[i + 1]); hi = Math.max(hi, d[i + 1]); }
    return {
      quality: r.quality, second: !!r.next && !r.nextFailed && !r.sceneFbo, passes: r.next && r.next.stats.passes,
      error: r.gl.getError(), lo, hi,
    };
  });
  check('F8 goes to ultra, which draws the city through the second renderer without an error',
    upper.quality === 'ultra' && upper.second && upper.passes > 12 && upper.error === 0 && upper.hi - upper.lo > 60,
    JSON.stringify(upper));
  await smoke();
  const maps = await page.evaluate(async () => {
    await window.spreefall.frames(3);
    const r = window.spreefall.renderer, S = r.smoke, m = window.maps;
    return { programs: m.programs, untold: m.untold, smoke: [S.prog, S.next, S.over, S.veil.prog].map(m.drew), error: r.gl.getError() };
  });
  check('every program that has drawn anything was told where each of its maps lies, those of the smoke on low and on ultra among them',
    maps.programs > 30 && maps.untold.length === 0 && maps.smoke.every(Boolean) && maps.error === 0, JSON.stringify(maps));
  // Back down: the rest of this is about the page.
  await page.keyboard.press('F1');
  await page.waitForTimeout(600);
  check('and back at the bottom the second renderer has let go of its targets',
    await page.evaluate(() => {
      const { renderer: r } = window.spreefall;
      return r.quality === 'low' && r.next.width === 0 && !!r.sceneFbo;
    }));

  await page.keyboard.press('Digit2');
  await page.waitForTimeout(500);
  check('2 brings up the shotgun',
    await page.evaluate(() => window.spreefall.weapon.id) === 'shotgun');
  // The number row is groups since phase 121: 4 is the thrown things, and
  // pressed again it goes on through them to the banana.
  const went = [];
  for (let i = 0; i < 4 && went[went.length - 1] !== 'banana'; i++) {
    await page.keyboard.press('Digit4');
    await page.waitForTimeout(400);
    went.push(await page.evaluate(() => window.spreefall.weapon.id));
  }
  const banana = await page.evaluate(() => ({
    id: window.spreefall.weapon.id,
    label: document.getElementById('weaponname').textContent,
  }));
  check('4 again and again goes through the thrown things to the banana, and the interface says so',
    went[0] === 'grenade' && banana.id === 'banana' && banana.label === 'BANANA',
    `${went.join(' > ')}; ${JSON.stringify(banana)}`);
  await page.keyboard.press('KeyQ');
  await page.waitForTimeout(500);
  check('Q goes back to what you had before',
    await page.evaluate(() => window.spreefall.weapon.id) === went[went.length - 2]);

  // The three that do not fit on the number row. Each is pressed for real,
  // because a second case for a key already used in the same switch is never
  // reached and nothing else would notice.
  await page.evaluate(() => window.spreefall.weapon.giveAll());
  for (const [key, id] of [['KeyZ', 'flamer'], ['KeyB', 'incendiary'], ['KeyX', 'emp']]) {
    await page.keyboard.press(key);
    await page.waitForTimeout(400);
    const got = await page.evaluate(() => window.spreefall.weapon.id);
    check(`${key.slice(3)} brings up the ${id}`, got === id, got);
  }
  // And G still holsters rather than selecting anything.
  await page.keyboard.press('KeyG');
  await page.waitForTimeout(300);
  check('G still holsters the weapon',
    await page.evaluate(() => window.spreefall.state.holstered) === true);
  await page.keyboard.press('KeyG');

  // --- the street you are standing in --------------------------------------
  // Named on the screen, under the crosshair. The name is measured to the
  // centreline rather than to a map label, because a label is a point every
  // two hundred and forty metres and the nearest one is routinely on the next
  // street over.
  const street = await page.evaluate(async () => {
    const s = window.spreefall;
    const el = document.getElementById('streetname');
    const settle = async () => {
      for (let i = 0; i < 40; i++) s.fixedForTest(1 / 60);
      await window.spreefall.frames();
    };
    // Unter den Linden, which this city has by name whether it was built from
    // the live map or from the fallback.
    s.teleport(319, -22);
    await settle();
    const linden = { text: el.textContent, up: !el.classList.contains('hidden'),
      fresh: el.classList.contains('fresh') };
    // Somewhere else with a different name, found by asking rather than by
    // guessing at a coordinate.
    const other = s.world.manifest.roadLines
      .find((r) => r.n && r.n !== linden.text && r.pts.length >= 4);
    if (!other) return { skip: true, why: 'only one named street in memory' };
    s.teleport((other.pts[0] + other.pts[2]) / 2, (other.pts[1] + other.pts[3]) / 2);
    await settle();
    const moved = { text: el.textContent, fresh: el.classList.contains('fresh') };
    // And the bright version goes out again, leaving the faint one up.
    for (let i = 0; i < 60 * 5; i++) s.fixedForTest(1 / 60);
    await window.spreefall.frames();
    const settled = { text: el.textContent, up: !el.classList.contains('hidden'),
      fresh: el.classList.contains('fresh') };
    return { skip: false, linden, other: other.n, moved, settled };
  });
  check('the street you are standing in is named in the middle of the screen',
    !street.skip && street.linden.up && street.linden.text === 'Unter den Linden',
    street.skip ? street.why : `"${street.linden.text}"`);
  check('and crossing into another one changes it, and brings it up',
    !street.skip && street.moved.text === street.other && street.moved.fresh,
    street.skip ? '' : `became "${street.moved.text}"${street.moved.fresh ? ', up' : ', not up'}`);
  check('and it settles back to the faint version rather than staying bright',
    !street.skip && street.settled.up && !street.settled.fresh,
    street.skip ? '' : `${street.settled.up ? 'still up' : 'gone'}, ${street.settled.fresh ? 'bright' : 'faint'}`);

  // --- the pause, on Esc ---------------------------------------------------
  // Esc stops the world and puts a menu down the left edge: carry on, any of
  // the seven games straight away from where you stand, or the title.
  await page.evaluate(() => window.spreefall.teleport(319, -22));
  await simulate(page, 0.2);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const paused = await page.evaluate(async () => {
    const s = window.spreefall;
    const from = s.state.time;
    // The real loop, not the test's own steps: a second and a half of it.
    await new Promise((r) => setTimeout(r, 1500));
    // Where it is laid out, not where its slide in has got to: that is a
    // sixth of a second on a clock that moves a frame at a time, and in the
    // live city at the high tier a frame on the runner's software GL can
    // take longer than this whole wait, which once read it still 24 px out.
    const bar = document.querySelector('#pause .pausebar');
    return {
      shown: !document.getElementById('pause').classList.contains('hidden'),
      paused: s.state.paused, moved: s.state.time - from,
      left: bar.offsetLeft, width: bar.offsetWidth,
      games: [...document.querySelectorAll('#pausemodes .pitem')].map((b) => b.dataset.mode),
      on: (document.querySelector('#pausemodes .pitem.on') || {}).dataset?.mode,
    };
  });
  check('Esc in the street opens the pause down the left edge',
    paused.shown && paused.paused && paused.left === 0 && paused.width > 200 && paused.width < 400,
    `shown ${paused.shown}, bar at ${paused.left} px, ${paused.width} px wide`);
  check('and the world stands still behind it', paused.moved === 0, `${paused.moved.toFixed(3)} s went by`);
  check('with all seven games in it, the one being played marked',
    paused.games.join(',') === 'berlin,machines,walk,tactics,slayer,hunt,backdoor' && paused.on === 'berlin',
    `${paused.games.join(',')}; on ${paused.on}`);
  await page.screenshot({ path: path.join(SHOTS, 'ui-09-pause.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const resumed = await page.evaluate(() => ({ shown: !document.getElementById('pause').classList.contains('hidden'),
    paused: window.spreefall.state.paused }));
  await simulate(page, 0.1);
  check('Esc again carries on', !resumed.shown && !resumed.paused, JSON.stringify(resumed));
  await page.evaluate(() => window.spreefall.openPause());
  await page.click('#pauseresume');
  await page.waitForTimeout(300);
  check('and so does Weiter', await page.evaluate(() => !window.spreefall.state.paused
    && document.getElementById('pause').classList.contains('hidden')));

  // The graphics page, from the pause. What it sets can be seen beside it at
  // once, the game stands still all the while, and Esc is one step back.
  const look = () => page.evaluate(async () => {
    await window.spreefall.frames(3);
    const c = document.createElement('canvas');
    c.width = 64; c.height = 36;
    const g = c.getContext('2d');
    g.drawImage(document.getElementById('view'), 0, 0, 64, 36);
    return [...g.getImageData(0, 0, 64, 36).data];
  });
  const apart = (a, b) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;
  await page.evaluate(() => window.spreefall.openPause());
  await page.click('#pausegfx');
  const lit = await look();
  await page.click('#gfx [data-option=shadows]');
  const unlit = await look();
  await page.evaluate(() => { const f = document.querySelector('#gfx input[type=range]'); f.value = 50; f.dispatchEvent(new Event('input')); });
  const set = await page.evaluate(() => {
    const { renderer: r } = window.spreefall, row = (id) => document.querySelector(`#gfx [data-option=${id}]`);
    return { on: document.querySelector('.gfxtier.on').dataset.tier, tier: r.quality, shadows: r.options.shadows, smoke: r.options.smoke,
      wide: r.width / document.getElementById('view').width, clouds: row('clouds').disabled, says: row('clouds').previousSibling.textContent,
      line: document.querySelector('.gfxline').textContent, paused: window.spreefall.state.paused };
  });
  check('Grafik in the pause: a box taken out can be seen in the picture, the slider makes it smaller, and what this tier has none of says so',
    set.on === 'low' && set.tier === 'low' && !set.shadows && set.smoke && apart(lit, unlit) > 0.5 && set.wide > 0.3 && set.wide < 0.4
      && set.clouds && set.says === 'ab Hoch' && /^[\d,]+ Bilder pro Sekunde, gerechnet mit \d+ mal \d+ Punkten, gezeigt mit/.test(set.line) && set.paused,
    `${apart(lit, unlit).toFixed(2)} of 255 apart; ${JSON.stringify(set)}`);
  await page.click('.gfxtier[data-tier=medium]');
  await page.screenshot({ path: path.join(SHOTS, 'ui-10-graphics.png') });
  await page.keyboard.press('Escape');
  const stepped = await page.evaluate(() => ({ tier: window.spreefall.renderer.quality, page: window.document.body.classList.contains('gfxup'),
    paused: window.spreefall.state.paused, menu: getComputedStyle(document.getElementById('pause')).visibility }));
  check('another tier is there as soon as it is picked, and Esc goes back to the pause and not into the game',
    stepped.tier === 'medium' && !stepped.page && stepped.paused && stepped.menu === 'visible', JSON.stringify(stepped));
  // And the next visit starts the way this one was left.
  const again = await context.newPage();
  await again.goto(URL_BASE, { waitUntil: 'load', timeout: 90000 });
  await again.waitForFunction(() => !!window.spreefall, null, { timeout: 90000 });
  const state = () => again.evaluate(() => { const { renderer: r, state: s } = window.spreefall;
    return { tier: r.quality, off: Object.keys(r.options).filter((k) => !r.options[k]).join(), fineness: r.fineness, measured: !s.autoQualityDone }; });
  const left = await state();
  await again.click('#titlegfx');
  await again.click('#gfxreset');
  const fresh = await state();
  await again.close();
  check('the next visit starts with what was picked, and Zurücksetzen has it measured again with everything on',
    left.tier === 'medium' && left.off === 'shadows' && left.fineness === 0.5 && !left.measured
      && fresh.off === '' && fresh.fineness === 1 && fresh.measured, JSON.stringify([left, fresh]));
  await page.evaluate(() => { const s = window.spreefall; s.renderer.options.shadows = true; s.renderer.fineness = 1; s.setQuality('low'); });
  await page.click('#pauseresume');
  await page.waitForTimeout(300);

  // Another game from the pause starts where you stand, with no title and no
  // flight in.
  const before = await page.evaluate(() => ({ x: window.spreefall.player.x, z: window.spreefall.player.z }));
  await page.evaluate(() => window.spreefall.openPause());
  await page.click('#pausemodes .pitem[data-mode="backdoor"]');
  await simulate(page, 0.2);
  const switched = await page.evaluate((b) => {
    const s = window.spreefall;
    return { mode: s.state.mode, backdoor: !!s.state.backdoor, paused: s.state.paused,
      title: !document.getElementById('title').classList.contains('hidden'),
      phone: !document.getElementById('phone').classList.contains('hidden'),
      moved: Math.hypot(s.player.x - b.x, s.player.z - b.z) };
  }, before);
  check('a game picked there starts at once, where you stand',
    switched.mode === 'walk' && switched.backdoor && !switched.paused && !switched.title && switched.phone && switched.moved < 5,
    JSON.stringify(switched));
  await page.evaluate(() => window.spreefall.openPause());
  const marked = await page.evaluate(() => (document.querySelector('#pausemodes .pitem.on') || {}).dataset?.mode);
  await page.click('#pausemodes .pitem[data-mode="berlin"]');
  await simulate(page, 0.2);
  const home = await page.evaluate(() => ({ backdoor: !!window.spreefall.state.backdoor,
    phone: !document.getElementById('phone').classList.contains('hidden'), mode: window.spreefall.state.mode }));
  check('and the pause knows which one it is, and goes back the same way',
    marked === 'backdoor' && !home.backdoor && !home.phone && home.mode === 'walk',
    `marked ${marked}; ${JSON.stringify(home)}`);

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
