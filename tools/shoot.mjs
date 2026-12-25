// One screenshot of one view, at one quality tier, for comparing renderers.
//
//   node tools/shoot.mjs --out=/tmp/a --tier=ultra --views=gate,linden
//   node tools/shoot.mjs --out=/tmp/a --tier=low --size=960x540 --hour=22
//   node tools/shoot.mjs --out=/tmp/a --views=lindennight --act=blast
//   node tools/shoot.mjs --out=/tmp/a --ask='spreefall.renderer.lamps.stats'
//   node tools/shoot.mjs --out=/tmp/a --move=0.5,0.08
//
// tools/verify.mjs walks the fixed viewpoints and checks the city is there.
// This is the other thing: the same few views again and again while a shader
// is being written, at whatever tier, hour and weather is asked for.
//
// The game's own loop is stopped and the frames are driven from here, one at
// a time and a sixtieth of a second apart. That is what makes two pictures
// differ by what changed and nothing else, and it is also the only way this
// works at all on a software rasteriser: left to run, a page drawing six
// frames a second spends every moment inside a frame, and nothing asked of
// it from outside is ever answered.

import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const arg = (name, or) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : or;
};

/** The views, in metres and degrees, with the hour each is worth seeing at. */
export const VIEWS = {
  gate: { x: 81, z: 0, yaw: 90, pitch: -1, hour: 17.9 },
  linden: { x: 560, z: -52, yaw: -88, pitch: 3, hour: 16.5 },
  lindennight: { x: 560, z: -52, yaw: -88, pitch: 1, hour: 23.2 },
  street: { x: 420, z: 120, yaw: 20, pitch: 2, hour: 15.5 },
  memorial: { x: 45, z: 260, yaw: 20, pitch: -4, hour: 13 },
  spree: { x: 830, z: -522, yaw: 0, pitch: -3, hour: 7.6 },
  tower: { x: 1560, z: -180, yaw: -58, pitch: 22, hour: 19.4 },
  dawn: { x: -34, z: 4, yaw: -90, pitch: 1, hour: 6.2 },
  facade: { x: 700, z: -66, yaw: 175, pitch: 8, hour: 14.5 },
  gendarmen: { x: 1040, z: 300, yaw: 0, pitch: 6, hour: 11.2 },
  park: { x: -420, z: 180, yaw: 80, pitch: 2, hour: 15 },
};

/**
 * Things to have happening in the picture. Each is run in the page, with the
 * test hook, once the view has settled, and is given the frames it asks for.
 */
export const ACTS = {
  blast: {
    frames: 3,
    run: (s) => {
      const c = s.camera, f = c.forward;
      const x = c.position[0] + f[0] * 16, z = c.position[2] + f[2] * 16;
      s.effects.blast(x, s.world.groundHeight(x, z) + 1.2, z, 9);
    },
  },
  // The same half a second later, when it is mostly smoke.
  smoke: {
    frames: 30,
    run: (s) => {
      const c = s.camera, f = c.forward;
      const x = c.position[0] + f[0] * 16, z = c.position[2] + f[2] * 16;
      s.effects.blast(x, s.world.groundHeight(x, z) + 1.2, z, 9);
      for (let i = 0; i < 6; i++) s.effects.smoke(x + i * 0.5 - 1.5, s.world.groundHeight(x, z) + 1 + i * 0.8, z, 0, 1.4);
      s.effects.flame(x, s.world.groundHeight(x, z) + 0.5, z, 4, 1);
    },
  },
  // The trees ahead of you alight, some seconds on.
  burn: {
    frames: 6,
    run: (s) => {
      const c = s.camera, f = c.forward;
      const x = c.position[0] + f[0] * 22, z = c.position[2] + f[2] * 22;
      s.fires.ignite(x, s.world.groundHeight(x, z), z, 16, 1);
      for (let i = 0; i < 40; i++) s.fires.update(1 / 10, c.position);
    },
  },
  // And later on, when some of them have gone over and some have burst.
  fell: {
    frames: 10,
    run: (s) => {
      const c = s.camera, f = c.forward;
      const x = c.position[0] + f[0] * 22, z = c.position[2] + f[2] * 22;
      s.fires.ignite(x, s.world.groundHeight(x, z), z, 16, 1);
      for (let i = 0; i < 72; i++) s.fires.update(1 / 10, c.position);
    },
  },
  // The front ahead of you brought down and a hole in the ground before it,
  // all of it over: played through on the cheapest tier, looked at on yours.
  ruin: {
    frames: 14,
    run: (s) => {
      const c = s.camera, f = c.forward, p = c.position, tier = s.renderer.quality;
      const l = Math.hypot(f[0], f[2]), fx = f[0] / l, fz = f[2] / l;
      const met = s.world.raycast(p[0], p[1], p[2], fx, 0, fz, 90);
      const wall = met ? Math.max(8, met.t || met.distance || 30) : 30;
      const at = [s.player.x, s.player.z], had = s.cheats.godmode;
      s.cheats.godmode = true;
      s.setQuality('low');
      for (let i = 0; i < 5; i++) s.explode(p[0] + fx * wall, p[1] + 1, p[2] + fz * wall, { radius: 16, damage: 400 });
      s.explode(p[0] + fx * Math.min(9, wall * 0.5), s.world.groundHeight(p[0] + fx * 9, p[2] + fz * 9) + 0.2, p[2] + fz * Math.min(9, wall * 0.5), { radius: 9, damage: 120 });
      for (let i = 0; i < 60; i++) { s.demolition.update(1 / 12); s.effects.update(1 / 12); if (i % 6 === 0) window.drive(1); }
      window.drive(6);
      s.cheats.godmode = had;
      s.teleport(at[0], at[1]);
      s.setQuality(tier);
    },
  },
  // Two cars with their lamps on, one coming and one going.
  cars: {
    frames: 4,
    run: (s) => {
      const c = s.camera, f = c.forward, p = c.position;
      const l = Math.hypot(f[0], f[2]), fx = f[0] / l, fz = f[2] / l;
      const yaw = Math.atan2(-fx, -fz);
      for (const [ahead, side, turn] of [[17, 3.2, Math.PI], [9, -3.4, 0]]) {
        const v = s.vehicles.spawn('car', p[0] + fx * ahead - fz * side, p[2] + fz * ahead + fx * side, yaw + turn);
        if (v) v.occupied = true;
      }
    },
  },
};

async function run() {
  const out = arg('out', '/tmp/shoot');
  const tier = arg('tier', 'ultra');
  const [w, h] = arg('size', '960x540').split('x').map(Number);
  const names = arg('views', 'gate').split(',');
  const frames = parseInt(arg('frames', '14'), 10);
  const hour = arg('hour', '');
  const weather = arg('weather', '');
  const script = arg('eval', '');
  const act = arg('act', '');
  const ask = arg('ask', '');
  const move = arg('move', '');
  // Anywhere else: --views=at --at=x,z,yaw,pitch,hour, and metres up if asked.
  const [x, z, yaw, pitch, hr, up] = arg('at', '0,0,0,0,12').split(',').map(Number);
  const at = { x, z, yaw, pitch, hour: hr, up: up || 0 };
  const tag = arg('tag', tier);
  fs.mkdirSync(out, { recursive: true });
  const t0 = Date.now();
  const since = () => `${((Date.now() - t0) / 1000).toFixed(1)} s`;
  const pre = '/opt/pw-browsers/chromium';
  const browser = await chromium.launch({
    executablePath: fs.existsSync(pre) ? pre : undefined,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist', '--no-sandbox', '--disable-dev-shm-usage'],
  });
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text().slice(0, 1600)}`); });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}\n${(e.stack || '').slice(0, 800)}`));
  await page.addInitScript(() => {
    // Frames as timers, so a question from outside gets its turn between two.
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => raf(() => setTimeout(() => cb(performance.now()), 0));
  });
  await page.goto(process.env.SPREEFALL_URL || 'http://localhost:8080/', { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.spreefall, null, { polling: 100 });
  await page.evaluate(() => {
    const s = window.spreefall;
    s.loop.stop();
    s.setQuality('low');
    s.skipToWalk();
    s.state.holstered = true;
    s.drones.enabled = false;
    s.drones.reset();
    s.state.autoQualityDone = true;
    s.renderer.dynamicEnabled = false;
    // The interface is not what is being looked at.
    const css = document.createElement('style');
    css.textContent = '#hud, #toast, #combat, .toast, #controls { visibility: hidden !important; }';
    document.head.appendChild(css);
    let clock = performance.now();
    const px = new Uint8Array(4);
    /** Draw n frames, a sixtieth apart, and wait for the last of them. */
    window.drive = (n) => {
      const gl = s.renderer.gl;
      const a = performance.now();
      for (let i = 0; i < n; i++) {
        clock += 1000 / 60;
        s.loop.running = true;
        s.loop.last = s.loop.last || clock - 1000 / 60;
        if (window.eachFrame) window.eachFrame(s);
        s.loop._tick(clock);
        s.loop.stop();
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return performance.now() - a;
    };
  });
  if (script) await page.evaluate(script);
  for (const name of names) {
    const v = name === 'at' ? at : VIEWS[name];
    if (!v) { console.log(`no view called ${name}`); continue; }
    await page.evaluate(([vp, hr, sky]) => {
      const s = window.spreefall;
      s.setQuality('low');
      s.teleport(vp.x, vp.z);
      s.look(vp.yaw, vp.pitch);
      s.setTime(hr === '' ? vp.hour : parseFloat(hr));
      if (sky) { s.weather.setOff(false); s.weather.choose(sky); s.weather.snap(); }
      window.eachFrame = vp.up ? () => { s.player.y = vp.up; s.player.vy = 0; } : null;
    }, [v, hour, weather]);
    // Cheap frames until the city round the view has arrived and is on the
    // card at the radius the tier being looked at asks for.
    let quiet = 0;
    for (let i = 0; i < 200 && quiet < 4; i++) {
      const busy = await page.evaluate((q) => {
        const s = window.spreefall;
        s.tiles.setQuality(q);
        s.tiles.uploadsPerFrame = 600;
        window.drive(1);
        return s.tiles.stats.uploads > 0 || s.world.pending.size > 0;
      }, tier);
      quiet = busy ? 0 : quiet + 1;
      await page.waitForTimeout(40);
    }
    await page.evaluate((q) => { window.spreefall.setQuality(q); window.drive(1); }, tier);
    const ms = await page.evaluate((n) => window.drive(n) / n, frames);
    if (move) {
      // On the move: so many degrees and so many metres a frame.
      await page.evaluate(([turn, walk, vp]) => {
        let yaw = vp.yaw;
        window.eachFrame = (s) => {
          yaw += turn;
          s.look(yaw, vp.pitch);
          const f = s.camera.forward, l = Math.hypot(f[0], f[2]) || 1;
          s.player.x += f[0] / l * walk; s.player.z += f[2] / l * walk;
        };
      }, [...move.split(',').map(Number), v]);
      await page.evaluate((n) => window.drive(n), 12);
      await page.evaluate(() => { window.eachFrame = null; });
    }
    if (act && ACTS[act]) {
      await page.evaluate(`(${ACTS[act].run.toString()})(window.spreefall)`);
      await page.evaluate((n) => window.drive(n), ACTS[act].frames);
    }
    const file = path.join(out, `${name}${act ? `-${act}` : ''}-${tag}.png`);
    await page.screenshot({ path: file });
    const st = await page.evaluate(() => {
      const r = window.spreefall.renderer;
      return { q: r.quality, d: r.stats.drawCalls, t: r.stats.triangles, e: r.gl.getError() };
    });
    console.log(`${since().padStart(7)} ${name.padEnd(12)} ${st.q} ${ms.toFixed(0)} ms a frame, ${st.d} draws, ${st.t.toLocaleString()} tris${st.e ? `, GL ERROR ${st.e}` : ''} -> ${file}`);
    if (ask) console.log(JSON.stringify(await page.evaluate(ask), null, 1));
  }
  if (errors.length) console.log(`${errors.length} messages\n${[...new Set(errors)].slice(0, 12).join('\n')}`);
  await browser.close();
  process.exitCode = errors.some((e) => e.startsWith('error') || e.startsWith('pageerror')) ? 1 : 0;
}

if (process.argv[1] && process.argv[1].endsWith('shoot.mjs')) run();
