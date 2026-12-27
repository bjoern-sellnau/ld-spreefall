// The second renderer: write down what is seen, then light it.
//
// src/render/renderer.js still owns the sky, the shadow maps, the uniform
// block and the order things are drawn in, for every tier. The two lower
// tiers light each fragment as they draw it, as this game always has. The two
// upper ones hand the frame to this file instead, which draws the same city
// with the same shaders built to write their surface down, and works the
// light out afterwards in passes over the screen:
//
//   surfaces      three targets and the depth, src/shaders/gbuffer.js, and a
//                 fourth for those with bones: how far they have come
//   occlusion     how much of the sky each point sees, and what light comes
//                 back to it off the rest, at half the size
//   light         the sun with its shadows, the sky, what glows
//   lamps         every other light, a box round each, added on
//   reflections   for what is smooth, at half the size, one ray a pixel and
//                 then what the neighbours and the last frames found
//   shafts        the sun in the air, at a quarter
//   air           reflections, haze and shafts laid over it
//   looking back  this frame on top of the last ones, at the screen's size
//   smoke         what hangs in the air, at half the size (render/smoke.js)
//   over          sparks, rain: once each, never remembered
//   glow, eye, finish
//
// The picture is drawn smaller than the screen, seven tenths of it at the
// high tier, and held a fraction of a pixel to one side, another one every
// frame. The looking back puts those together into one of the full size. It
// is what pays for the rest.
//
// The sources of the methods and their numbers are in docs/PLAN.md, 151 on.

import { createProgram, settleAll, createTexture } from '../../engine/gl.js';
import { mat4 } from '../../engine/math.js';
import { MAX_LAMPS } from '../lights.js';
import { NextSky } from './sky.js';
import { signTexture } from './signs.js';
import { Woods } from './woods.js';
import { Lawn } from './lawn.js';
import { toGBuffer, toNext, HELD_LENS, MOTION_UNKNOWN } from '../../shaders/gbuffer.js';
import { WORLD_VS, WORLD_FS, EARLY_VS, SHADOW_FS } from '../../shaders/world.js';
import { BEDROCK_VS, BEDROCK_FS } from '../../shaders/bedrock.js';
import {
  FULLSCREEN_VS, AO_FS, AO_BLUR_FS, BOUNCE_BLUR_FS, LIGHT_FS, LAMP_VS, LAMP_FS, SSR_FS,
  SSR_REST_FS, SHAFT_FS, AIR_FS, TAA_FS, DOWN_FS, UP_FS, EYE_FS, FINISH_FS,
} from '../../shaders/next.js';

/** The weapon in your hands gets this much of the depth buffer to itself. */
const HAND_DEPTH = 0.05;
const HAND_TALL = Math.tan(HELD_LENS.fov * Math.PI / 360);
const LEVELS = 6;

/** The nth number of the sequence that fills an interval evenly from the start. */
export function halton(i, base) {
  let f = 1, r = 0;
  while (i > 0) {
    f /= base;
    r += f * (i % base);
    i = Math.floor(i / base);
  }
  return r;
}

/** Some textures drawn into together, and maybe a depth buffer they share. */
class Target {
  constructor(gl, width, height, colours, depth = null) {
    this.gl = gl;
    this.width = width;
    this.height = height;
    this.handle = gl.createFramebuffer();
    this.colours = colours;
    this.own = [];
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.handle);
    const list = [];
    colours.forEach((c, i) => {
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, c, 0);
      list.push(gl.COLOR_ATTACHMENT0 + i);
    });
    gl.drawBuffers(list);
    if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error(`render target incomplete: 0x${status.toString(16)} (${width} by ${height}, ${colours.length})`);
    }
  }

  bind() {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.handle);
    gl.viewport(0, 0, this.width, this.height);
  }

  dispose() { this.gl.deleteFramebuffer(this.handle); }
}

export class NextPipeline {
  /** Whether this card can draw into the formats all of this needs. */
  static possible(caps) {
    return !!caps.colourBufferFloat && caps.maxTextureSize >= 4096;
  }

  /** @param {import('../renderer.js').Renderer} r */
  constructor(r) {
    this.r = r;
    const gl = this.gl = r.gl;

    // The city's own shaders, built to write their surface down.
    this.set = {
      world: createProgram(gl, WORLD_VS, toGBuffer(WORLD_FS), 'world.g'),
      bedrock: createProgram(gl, BEDROCK_VS, toGBuffer(BEDROCK_FS), 'bedrock.g'),
      early: createProgram(gl, EARLY_VS, SHADOW_FS, 'early'),
      actors: r.actors.buildSet(toGBuffer, toNext),
    };
    r.setUpWorld(this.set.world);
    r.smoke.order();
    // The words over the shops: src/render/next/signs.js.
    this.signs = signTexture(gl);
    this.set.world.first((p) => p.int('uSigns', 8));
    this.woods = this.set.woods = new Woods(r, toGBuffer);
    this.lawn = this.set.lawn = new Lawn(r, toGBuffer);
    this.sky = new NextSky(gl);

    const pass = (fs, name, vs = FULLSCREEN_VS) => createProgram(gl, vs, fs, name);
    this.progAo = pass(AO_FS, 'occlusion');
    this.progAoBlur = pass(AO_BLUR_FS, 'occlusion.blur');
    this.progBounce = pass(BOUNCE_BLUR_FS, 'bounce.blur');
    this.progLight = pass(LIGHT_FS, 'light');
    this.progLamp = pass(LAMP_FS, 'lamps', LAMP_VS);
    this.progSsr = pass(SSR_FS, 'reflections');
    this.progSsrRest = pass(SSR_REST_FS, 'reflections.rest');
    this.progShaft = pass(SHAFT_FS, 'shafts');
    this.progAir = pass(AIR_FS, 'air');
    this.progTaa = pass(TAA_FS, 'lookback');
    this.progDown = pass(DOWN_FS, 'glow.down');
    this.progUp = pass(UP_FS, 'glow.up');
    this.progEye = pass(EYE_FS, 'eye');
    this.progFinish = pass(FINISH_FS, 'finish');
    // All of it is ordered. Only now is anybody asked how it went, and then
    // the trees have their pictures taken.
    settleAll(gl);
    this.woods.begin();

    // The shadow maps are read two ways: compared, by the hardware, and as
    // the plain depth of whatever threw the shadow, which says how far off
    // it is and so how soft its edge.
    this.plain = gl.createSampler();
    gl.samplerParameteri(this.plain, gl.TEXTURE_COMPARE_MODE, gl.NONE);
    gl.samplerParameteri(this.plain, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.samplerParameteri(this.plain, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.samplerParameteri(this.plain, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.samplerParameteri(this.plain, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    this.lampVao = gl.createVertexArray();
    this.lampVbo = gl.createBuffer();
    gl.bindVertexArray(this.lampVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lampVbo);
    gl.bufferData(gl.ARRAY_BUFFER, MAX_LAMPS * 48, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);

    this.width = 0; this.height = 0;
    this.outW = 0; this.outH = 0;
    this.small = [];      // what has to go when the small picture changes size
    this.large = [];      // and when the screen does
    this.turn = 0;        // which of the two histories is written next
    this.mirrorTurn = 0;  // and which of the two of the reflections
    this.mirrorFresh = true;
    this.fresh = true;    // nothing to look back at
    this.eyeFresh = true;
    this.shake = [0, 0];
    this.last = 0;
    this.stats = { lamps: 0, passes: 0 };

    this.rotView = mat4.create();
    this.rel = mat4.create();         // metres from the eye to clip space
    this.relShaken = mat4.create();
    this.invRel = mat4.create();
    this.relPast = mat4.create();
    this.shakenProj = mat4.create();
    this.heldName = null;
    this.heldPast = mat4.create();
    this.handPast = mat4.create();
    this.handTurn = mat4.create();
    this.pastEye = [0, 0, 0];

    // The eye is one pixel, and is kept whatever the size of the screen.
    this.eyes = [0, 1].map(() => {
      const t = createTexture(gl, {
        width: 1, height: 1, internalFormat: gl.RG16F, format: gl.RG, type: gl.HALF_FLOAT,
        min: gl.NEAREST, mag: gl.NEAREST,
      });
      return new Target(gl, 1, 1, [t]);
    });
    this.eyeTurn = 0;
  }

  _tex(internalFormat, format, type, w, h, filter) {
    const gl = this.gl;
    return createTexture(gl, { width: w, height: h, internalFormat, format, type, min: filter, mag: filter });
  }

  _drop(list) {
    const gl = this.gl;
    for (const t of list) { if (t instanceof Target) t.dispose(); else gl.deleteTexture(t); }
    list.length = 0;
  }

  /** Makes the targets the size they have to be. */
  _fit(w, h, outW, outH) {
    const gl = this.gl;
    const half = gl.HALF_FLOAT;
    if (w !== this.width || h !== this.height) {
      this._drop(this.small);
      this.width = w; this.height = h;
      const keep = (t) => { this.small.push(t); return t; };
      const tex = (...a) => keep(this._tex(...a));
      this.depth = tex(gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, w, h, gl.NEAREST);
      this.g0 = tex(gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, w, h, gl.NEAREST);
      this.g1 = tex(gl.RGB10_A2, gl.RGBA, gl.UNSIGNED_INT_2_10_10_10_REV, w, h, gl.NEAREST);
      this.g2 = tex(gl.R11F_G11F_B10F, gl.RGB, half, w, h, gl.NEAREST);
      this.surfaces = keep(new Target(gl, w, h, [this.g0, this.g1, this.g2], this.depth));
      // The same again with one more, for those who know how they have moved.
      this.motion = tex(gl.RG16F, gl.RG, half, w, h, gl.NEAREST);
      this.tracked = keep(new Target(gl, w, h, [this.g0, this.g1, this.g2, this.motion], this.depth));
      this.lit = tex(gl.RGBA16F, gl.RGBA, half, w, h, gl.LINEAR);
      this.light = keep(new Target(gl, w, h, [this.lit]));
      const hw = (w + 1) >> 1, hh = (h + 1) >> 1;
      this.ao = [0, 1].map(() => keep(new Target(gl, hw, hh, [tex(gl.RGBA16F, gl.RGBA, half, hw, hh, gl.LINEAR)])));
      this.ssr = keep(new Target(gl, hw, hh, [
        tex(gl.RGBA16F, gl.RGBA, half, hw, hh, gl.NEAREST), tex(gl.R16F, gl.RED, half, hw, hh, gl.NEAREST)]));
      this.mirror = [0, 1].map(() => keep(new Target(gl, hw, hh, [tex(gl.RGBA16F, gl.RGBA, half, hw, hh, gl.LINEAR)])));
      this.mirrorFresh = true;
      const every = 3;
      const qw = Math.ceil(w / every), qh = Math.ceil(h / every);
      this.shaftEvery = every;
      this.shaft = keep(new Target(gl, qw, qh, [tex(gl.R11F_G11F_B10F, gl.RGB, half, qw, qh, gl.NEAREST)]));
    }
    if (outW !== this.outW || outH !== this.outH) {
      this._drop(this.large);
      this.outW = outW; this.outH = outH;
      const keep = (t) => { this.large.push(t); return t; };
      const tex = (...a) => keep(this._tex(...a));
      this.shown = tex(gl.RGBA16F, gl.RGBA, half, outW, outH, gl.LINEAR);
      this.past = [0, 1].map(() => tex(gl.RGBA16F, gl.RGBA, half, outW, outH, gl.LINEAR));
      this.look = this.past.map((p) => keep(new Target(gl, outW, outH, [p, this.shown])));
      this.over = keep(new Target(gl, outW, outH, [this.shown]));
      this.smoke = null;
      this.glow = [];
      let bw = outW, bh = outH;
      for (let i = 0; i < LEVELS; i++) {
        bw = Math.max(2, bw >> 1); bh = Math.max(2, bh >> 1);
        this.glow.push(keep(new Target(gl, bw, bh, [tex(gl.R11F_G11F_B10F, gl.RGB, half, bw, bh, gl.LINEAR)])));
      }
      this.fresh = true;
    }
  }

  /** The bytes all of the targets come to, for the debug panel. */
  get bytes() {
    const px = this.width * this.height, out = this.outW * this.outH;
    return px * (4 + 4 + 4 + 4 + 4 + 8) + px / 4 * (16 + 10 + 16) + px / 9 * 4 + out * 24 + out * 4 / 3 + (this.smoke ? this.smoke.width * this.smoke.height * 8 : 0) + this.sky.bytes + this.signs.bytes + this.woods.bytes + this.lawn.bytes;
  }

  /** Another cut: a teleport, a mode, another tier. Nothing before it counts. */
  forget() { this.fresh = true; this.eyeFresh = true; }

  /**
   * Textures onto units from nought up, and their names onto the program.
   * @param {Record<string, WebGLTexture|[WebGLTexture, WebGLSampler]>} list
   */
  _give(prog, list) {
    const gl = this.gl;
    let unit = 0;
    for (const name in list) {
      const v = list[name];
      const tex = Array.isArray(v) ? v[0] : v;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.bindSampler(unit, Array.isArray(v) ? v[1] : null);
      prog.int(name, unit);
      unit++;
    }
    gl.activeTexture(gl.TEXTURE0);
    this._units = Math.max(this._units || 0, unit);
    return prog;
  }

  /** What every pass that goes from depth to a place needs. */
  _space(prog) {
    return prog.mat4('uInvRel', this.invRel)
      .vec4('uLens', this.lens[0], this.lens[1], this.lens[2], this.lens[3])
      .vec4('uHand', HAND_TALL * this.width / this.height, HAND_TALL, HAND_DEPTH, 0)
      .vec2('uFull', this.width, this.height);
  }

  _full(prog) {
    const gl = this.gl;
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.stats.passes++;
    return prog;
  }

  /** @param {number} outW the canvas @param {number} outH */
  render(camera, time, outW, outH) {
    const gl = this.gl, r = this.r, q = r.q;
    this._fit(r.width, r.height, outW, outH);
    const w = this.width, h = this.height;
    this.stats.passes = 0;

    // --- where the camera is, and where it is held ------------------------
    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;
    const eye = camera.position;
    const mx = eye[0] - this.pastEye[0], my = eye[1] - this.pastEye[1], mz = eye[2] - this.pastEye[2];
    // Further than anything flies in a frame is a cut, not a movement.
    if (mx * mx + my * my + mz * mz > 60 * 60) this.forget();
    const steps = q.scale < 0.95 ? 16 : 8;
    const i = (r.frameIndex % steps) + 1;
    this.shake[0] = halton(i, 2) - 0.5;
    this.shake[1] = halton(i, 3) - 0.5;
    this.rotView.set(camera.view);
    this.rotView[12] = 0; this.rotView[13] = 0; this.rotView[14] = 0;
    mat4.multiply(this.rel, camera.proj, this.rotView);
    const sx = this.shake[0] * 2 / w, sy = this.shake[1] * 2 / h;
    const shaken = (out, m) => {
      for (let c = 0; c < 4; c++) {
        out[c * 4] = m[c * 4] + sx * m[c * 4 + 3];
        out[c * 4 + 1] = m[c * 4 + 1] + sy * m[c * 4 + 3];
        out[c * 4 + 2] = m[c * 4 + 2];
        out[c * 4 + 3] = m[c * 4 + 3];
      }
      return out;
    };
    shaken(this.relShaken, this.rel);
    mat4.invert(this.invRel, this.relShaken);
    this.lens = [1 / camera.proj[0], 1 / camera.proj[5], camera.near, camera.far];

    // --- shadows, then the surfaces ---------------------------------------
    r.setCamera(shaken(this.shakenProj, camera.viewProj));
    r.camBlock.upload();
    r.renderShadows(camera);
    r.camBlock.upload();
    this.lawn.chart(eye, q);
    const visible = r.tiles.cull(camera.frustum, eye, camera.fov);

    const people = r.drawActors && r.actors.crowd.inSight, cars = r.actors.carpark.inSight, told = people || cars;
    if (told) {
      this.tracked.bind();
      gl.colorMask(true, true, true, true);
      gl.disable(gl.BLEND);
      gl.clearBufferfv(gl.COLOR, 3, [MOTION_UNKNOWN, 0, 0, 0]);
      for (const p of [people && this.set.actors.people, cars && this.set.actors.cars]) {
        if (p) p.use().mat4('uRelNow', this.rel).mat4('uRelPast', this.fresh ? this.rel : this.relPast)
          .vec3('uEyePast', eye[0] - (this.fresh ? 0 : mx), eye[1] - (this.fresh ? 0 : my), eye[2] - (this.fresh ? 0 : mz));
      }
    }
    r.actors.told = told ? (on) => (on ? this.tracked : this.surfaces).bind() : null;
    this.surfaces.bind();
    gl.colorMask(true, true, true, true);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 1]);
    gl.clearBufferfv(gl.COLOR, 1, [0.5, 1, 1, 0]);
    gl.clearBufferfv(gl.COLOR, 2, [0, 0, 0, 1]);
    gl.clearBufferfv(gl.DEPTH, 0, [1]);
    r.actors.useSet(this.set.actors);
    gl.activeTexture(gl.TEXTURE8);
    gl.bindTexture(gl.TEXTURE_2D, this.signs.texture);
    const early = this._early(visible);
    r.drawOpaque(camera, visible, this.set);
    r.stats.drawCalls += early;
    r.actors.told = null;
    r.drawHand(HAND_DEPTH, [sx, sy]);
    // How what you hold has moved, which is not how the city has.
    const held = r.actors.held;
    if (held.name) {
      if (held.name !== this.heldName) this.heldPast.set(held.at);
      mat4.invert(this.handPast, held.at);
      mat4.multiply(this.handTurn, this.heldPast, this.handPast);
      mat4.multiply(this.handPast, held.lens, this.handTurn);
      this.heldPast.set(held.at);
    }
    this.heldName = held.name;

    // --- over the screen ----------------------------------------------------
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.depthMask(false);
    gl.bindVertexArray(r.emptyVao);

    this.sky.blow(dt, r.cam[117], r.windYaw);
    this.sky.clouds = r.options.clouds;
    this.sky.draw(eye, q);
    const sky = this.sky.textures();

    let ao = r.white, bounce = 0;
    if (q.aoSlices > 0 && r.options.occlusion) {
      bounce = !this.fresh && r.options.bounce ? q.bounce || 0 : 0;
      this.ao[0].bind();
      this._space(this._give(this.progAo.use(), { uDepth: this.depth, uG1: this.g1, uPast: this.past[1 - this.turn] }))
        .mat4('uRelNow', this.rel).mat4('uRelPast', this.relPast).vec3('uMoved', mx, my, mz)
        .vec4('uAoShape', q.aoRadius, q.aoSlices, q.aoSteps, 1.25)
        .vec2('uBounce', bounce, 1);
      this._full();
      this.ao[1].bind();
      this._space(this._give(this.progAoBlur.use(), { uDepth: this.depth, uSource: this.ao[0].colours[0] }));
      this._full();
      ao = this.ao[1].colours[0];
      if (bounce) {
        this.ao[0].bind();
        this._space(this._give(this.progBounce.use(), { uDepth: this.depth, uG1: this.g1, uSource: ao }));
        this._full();
        ao = this.ao[0].colours[0];
      }
    }
    const haveAo = ao === r.white ? 0 : bounce ? 2 : 1;

    const near = r.shadowNear, s0 = r.shadowFbo[0], s1 = r.shadowFbo[1];
    const smoky = r.drawActors && r.options.shadows && r.smoke.shade(eye, r.keyDir, q.veil), veil = r.smoke.veil;
    gl.bindVertexArray(r.emptyVao);
    this.light.bind();
    this._space(this._give(this.progLight.use(), {
      uDepth: this.depth, uG0: this.g0, uG1: this.g1, uG2: this.g2, uAo: ao,
      uShadow0: s0.depth, uShadow1: s1.depth, uShadowN: near.depth,
      uShadow0Raw: [s0.depth, this.plain], uShadowNRaw: [near.depth, this.plain], uVeil: smoky ? veil.tex : r.white, ...sky,
    }))
      .vec4('uVeilAt', veil.at[0], veil.at[1], veil.at[2], smoky ? veil.half : 0)
      .vec4('uVeilRight', veil.right[0], veil.right[1], veil.right[2], veil.deep)
      .vec4('uVeilUp', veil.up[0], veil.up[1], veil.up[2], 0)
      .mat4('uNearMat', r.nearMat)
      .vec4('uNearInfo', r.nearInfo[0], r.nearInfo[1], r.nearInfo[2], r.nearInfo[3])
      .vec4('uSoft', q.shadowTaps, 1, r.softInfo[0], r.softInfo[1])
      .vec4('uContact', r.options.shadows ? q.contact : 0, 0.45, 0, 0)
      .float('uDrawSky', r.drawSky ? 1 : 0)
      .float('uHaveAo', haveAo);
    this.sky.give(this.progLight, eye);
    this._full();

    // --- every other light ---------------------------------------------------
    const lamps = r.lamps.gather(camera, q.lamps, r.lampSky());
    this.stats.lamps = lamps.count;
    gl.enable(gl.BLEND);
    if (lamps.count) {
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.FRONT);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.lampVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, lamps.data, 0, lamps.count * 12);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      this._space(this._give(this.progLamp.use(), { uDepth: this.depth, uG0: this.g0, uG1: this.g1 }))
        .mat4('uRel', this.relShaken)
        .vec4('uLampMode', r.options.shafts ? lamps.haze : 0, q.lampSteps, 0, 0);
      gl.bindVertexArray(this.lampVao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, lamps.count);
      this.stats.passes++;
      gl.cullFace(gl.BACK);
      gl.disable(gl.CULL_FACE);
      gl.bindVertexArray(r.emptyVao);
    }
    gl.disable(gl.BLEND);

    const ssr = q.ssrSteps > 0 && r.options.reflections;
    if (ssr) {
      this.ssr.bind();
      this._space(this._give(this.progSsr.use(), { uDepth: this.depth, uG1: this.g1, uLit: this.lit }))
        .vec4('uSsr', q.ssrSteps, 0.45, 60, 0);
      this._full();
      const mt = this.mirrorTurn;
      this.mirror[mt].bind();
      this._space(this._give(this.progSsrRest.use(), {
        uDepth: this.depth, uG1: this.g1, uRay: this.ssr.colours[0], uReach: this.ssr.colours[1],
        uPast: this.mirror[1 - mt].colours[0],
      }))
        .mat4('uRelNow', this.rel).mat4('uRelPast', this.relPast).vec3('uMoved', mx, my, mz)
        .vec4('uSsr', q.ssrTaps, 0.45, this.fresh || this.mirrorFresh ? 1 : 0, 0);
      this._full();
      this.mirrorTurn = 1 - mt;
    }
    this.mirrorFresh = !ssr;
    const mirrored = this.mirror[1 - this.mirrorTurn].colours[0];

    const shafts = q.shaftSteps > 0 && r.options.shafts && r.cam[59] > 0.02;
    if (shafts) {
      this.shaft.bind();
      this._space(this._give(this.progShaft.use(), {
        uDepth: this.depth, uShadow0: s0.depth, uShadow1: s1.depth, uShadeMap: sky.uShadeMap,
      })).vec4('uShaft', q.shaftSteps, 190, r.shaftStrength, this.shaftEvery);
      this.sky.give(this.progShaft, eye);
      this._full();
    }

    this.light.bind();
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.SRC_ALPHA);
    this._space(this._give(this.progAir.use(), {
      uDepth: this.depth, uG0: this.g0, uG1: this.g1, uAo: ao,
      uSsrTex: mirrored, uShaftTex: this.shaft.colours[0], ...sky,
    })).vec4('uHave', ssr ? 1 : 0, shafts ? 1 : 0, this.shaftEvery, haveAo);
    this.sky.give(this.progAir, eye);
    this._full();
    gl.disable(gl.BLEND);

    // --- looking back ----------------------------------------------------------
    const to = this.turn, from = 1 - to;
    this.look[to].bind();
    this._space(this._give(this.progTaa.use(), {
      uDepth: this.depth, uNow: this.lit, uPast: this.past[from], uG1: this.g1, uMotion: this.motion,
    }))
      .float('uTold', told ? 1 : 0)
      .mat4('uRelNow', this.rel).mat4('uRelPast', this.relPast)
      .mat4('uHandPast', this.handPast)
      .vec3('uMoved', mx, my, mz)
      .vec2('uShake', this.shake[0], this.shake[1])
      .vec2('uOut', outW, outH)
      .float('uFresh', this.fresh ? 1 : 0);
    this._full();
    this.turn = from;
    this.fresh = false;
    this.relPast.set(this.rel);
    this.pastEye[0] = eye[0]; this.pastEye[1] = eye[1]; this.pastEye[2] = eye[2];

    // --- what is laid over it --------------------------------------------------
    // Drawn where the camera really is, not where it was held.
    r.setCamera(camera.viewProj);
    r.camBlock.upload();
    this._smoke(camera, sky, s0.depth, s1.depth);
    this.over.bind();
    this._give(this.progFinish, {});
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, this.depth);
    gl.bindSampler(7, null);
    gl.activeTexture(gl.TEXTURE0);
    r.lamps.toNear();
    r.drawOver((p) => {
      p.int('uSceneDepth', 7)
        .vec4('uSoftLens', camera.near, camera.far, 1 / outW, 1 / outH)
        .vec2('uSoftShake', this.shake[0] / w, this.shake[1] / h)
        .float('uPixel', 2 * this.lens[1] / outH);
      r.lamps.give(gl, p);
    });
    r.actors.useSet(null);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.depthMask(false);
    gl.bindVertexArray(r.emptyVao);

    // --- the glow, the eye, the film ---------------------------------------------
    const bloom = r.options.bloom;
    this.progDown.use();
    const levels = bloom ? LEVELS : 4;
    for (let k = 0; k < levels; k++) {
      const src = k === 0 ? this.shown : this.glow[k - 1].colours[0];
      const sw = k === 0 ? outW : this.glow[k - 1].width, sh = k === 0 ? outH : this.glow[k - 1].height;
      this.glow[k].bind();
      this._give(this.progDown, { uSource: src }).vec2('uTexel', 1 / sw, 1 / sh).float('uFirst', k === 0 ? 1 : 0);
      this._full();
    }
    const et = this.eyeTurn;
    this.eyes[et].bind();
    this._give(this.progEye.use(), { uSource: this.glow[3].colours[0], uPast: this.eyes[1 - et].colours[0] })
      .vec4('uEye', dt, this.eyeFresh ? 1 : 0, r.eyeRange[0], r.eyeRange[1])
      // Under a black cloud the eye opens, but not so far that it is not dark.
      .float('uKey', r.eyeKey * (1 - 0.36 * Math.min(1, (r.weather && r.weather.dark) || 0)));
    this._full();
    this.eyeTurn = 1 - et;
    this.eyeFresh = false;
    if (bloom) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      this.progUp.use();
      for (let k = LEVELS - 1; k > 0; k--) {
        this.glow[k - 1].bind();
        this._give(this.progUp, { uSource: this.glow[k].colours[0] })
          .vec2('uTexel', 1 / this.glow[k].width, 1 / this.glow[k].height).float('uShare', 0.68);
        this._full();
      }
      gl.disable(gl.BLEND);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, outW, outH);
    this._give(this.progFinish.use(), {
      uScene: this.shown, uBloom: this.glow[0].colours[0], uEyeTex: this.eyes[et].colours[0],
    })
      .vec2('uTexel', 1 / outW, 1 / outH)
      .float('uExposure', r.exposure)
      .float('uBloomShare', bloom ? 0.055 : 0)
      .float('uSharp', w < outW ? 0.8 : 0.45)
      .vec2('uFilm', r.film[0], r.film[1])
      .float('uGrain', r.options.grain ? 0.014 : 0)
      // Not in the rain: of a thread as thin as that it leaves a red and a blue one.
      .float('uFringe', r.options.grain && !(r.cam[116] > 0.02) ? 0.005 : 0)
      .float('uVignette', 0.42)
      .float('uSlow', r.reflex || 0)
      .float('uFlash', r.flash || 0)
      .vec3('uFlashTint', r.flashTint[0], r.flashTint[1], r.flashTint[2]);
    this._full();

    // Left as it was found: the forward passes bind their units themselves,
    // but nothing of theirs unbinds a sampler.
    for (let k = 0; k < this._units; k++) gl.bindSampler(k, null);
    gl.depthMask(true);
    gl.bindVertexArray(null);
  }

  /**
   * How far away the tiles close by are, before anything of them is drawn
   * (EARLY_VS). A little further off than they are, so that nobody has to rely on
   * two programs coming to the same number. @returns {number} in how many calls
   */
  _early(visible) {
    const r = this.r, gl = this.gl, prog = this.set.early.use();
    let draws = 0;
    r._uploadCollapses(prog);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.colorMask(false, false, false, false);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1, 2);
    for (const tile of visible) {
      if (!tile.vao || tile.level) continue;
      prog.vec3('uTileOrigin', tile.ox, 0, tile.oz);
      r.tiles.draw(tile);
      draws++;
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.colorMask(true, true, true, true);
    return draws;
  }

  /**
   * What hangs in the air: into a target of its own that is half as wide as
   * the screen or less, because it is layer upon layer and has no edges worth
   * more, and from there over the picture.
   */
  _smoke(camera, sky, shadow0, shadow1) {
    const gl = this.gl, r = this.r, q = r.q, S = r.smoke;
    this.stats.smoke = 0;
    if (!r.drawActors) return;
    // Its size first, for how much of it there may be depends on that. It gives
    // way with the rest of the picture when the machine cannot keep up.
    const { outW, outH } = this, ease = r.dynamicEnabled ? r.dynamicScale : 1, dots = q.smokePixels * ease * ease;
    const k = Math.max(2, Math.sqrt(outW * outH / dots));
    const w = Math.ceil(outW / k), h = Math.ceil(outH / k);
    const n = S.gather(camera, Math.min(q.layers * 2, q.layers * dots / (w * h)));
    this.stats.smoke = n;
    if (!n && !(S.murk[3] > 0)) return;
    if (!this.smoke || this.smoke.width !== w || this.smoke.height !== h) {
      if (this.smoke) {
        const gone = [this.smoke.colours[0], this.smoke];
        this.large = this.large.filter((x) => !gone.includes(x));
        this._drop(gone);
      }
      const tex = this._tex(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, w, h, gl.NEAREST);
      this.smoke = new Target(gl, w, h, [tex]);
      this.large.push(tex, this.smoke);
    }
    const T = this.smoke, sx = this.shake[0] / this.width, sy = this.shake[1] / this.height;
    T.bind();
    gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
    // Only where there is any: the rest of the screen is not asked.
    const all = S.murk[3] > 0 || !n, b = S.box, m = 3;
    const cut = (W, H) => {
      const x = Math.max(0, Math.floor(b[0] * W) - m), y = Math.max(0, Math.floor(b[1] * H) - m);
      gl.scissor(x, y, Math.max(1, Math.min(W, Math.ceil(b[2] * W) + m) - x), Math.max(1, Math.min(H, Math.ceil(b[3] * H) + m) - y));
    };
    gl.enable(gl.BLEND);
    if (n) {
      const p = S.give(S.next.use());
      const bind = (unit, name, tex) => {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.bindSampler(unit, null);
        p.int(name, unit);
      };
      bind(3, 'uSceneDepth', this.depth);
      bind(4, 'uShadow0', shadow0);
      bind(5, 'uShadow1', shadow1);
      bind(6, 'uShadeMap', sky.uShadeMap);
      bind(7, 'uSkyMap', sky.uSkyMap);
      p.int('uCloudOld', 7).int('uCloudNew', 7);
      gl.activeTexture(gl.TEXTURE0);
      p.vec4('uSoftLens', camera.near, camera.far, 1 / w, 1 / h).vec2('uSoftShake', sx, sy);
      this.sky.give(p, camera.position);
      S.draw();
      this.stats.passes++;
    }
    this.over.bind();
    if (!all) { gl.enable(gl.SCISSOR_TEST); cut(outW, outH); }
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(r.emptyVao);
    this._give(S.over.use(), { uSmoke: T.colours[0], uSceneDepth: this.depth, uKinds: this.g1 })
      .vec4('uSoftLens', camera.near, camera.far, 1 / outW, 1 / outH).vec2('uSoftShake', sx, sy)
      .vec4('uMurk', S.murk[0], S.murk[1], S.murk[2], S.murk[3]);
    this._full();
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
  }

  dispose() {
    this.lawn.dispose();
    this.sky.fresh = true;
    this.sky._dropMaps();
    this._drop(this.small);
    this._drop(this.large);
    this.width = 0; this.height = 0;
    this.outW = 0; this.outH = 0;
  }
}
