// The renderer. Owns the GL state, the shadow cascades, the render queue and
// the post chain, and nothing else.
//
// There are two ways from the queue to the screen. The low and medium tiers
// light every fragment in the shader that draws it, below. The high and ultra
// tiers write the surfaces down first and light them after, which is
// src/render/next/pipeline.js; it asks this file for the sky, the shadows and
// the draw calls, and does the rest itself.

import {
  createProgram, settleAll, UniformBlock, UBO_CAMERA, Framebuffer, createTexture,
} from '../engine/gl.js';
import { mat4, vec3, Frustum, clamp } from '../engine/math.js';
import { SKY_VS, SKY_FS } from '../shaders/sky.js';
import { BEDROCK_VS, BEDROCK_FS } from '../shaders/bedrock.js';
import { Wreck, BODY_UNIT } from './wreck.js';
import { WORLD_VS, WORLD_FS, SHADOW_VS, SHADOW_FS, MAX_COLLAPSE } from '../shaders/world.js';
import { TREE_VS, TREE_FS, TREE_SHADOW_VS, TREE_SHADOW_FS, MAX_FIRES } from '../shaders/trees.js';
import { FULLSCREEN_VS, BRIGHT_FS, BLUR_FS, COMPOSITE_FS } from '../shaders/post.js';
import { sunDirection, sunColour, moonDirection, berlinDate } from './sun.js';
import { Actors } from './actors.js';
import { ForceField } from './field.js';
import { Precip } from './precip.js';
import { NextPipeline } from './next/pipeline.js';
import { Lamps } from './lights.js';
import { Smoke } from './smoke.js';
import { buildSurfaceMaps } from '../engine/surfaces.js';

// std140 layout, see src/shaders/common.js
const CAM_FLOATS = 124;
const OFF = {
  viewProj: 0, view: 16, invViewProj: 32,
  camPos: 48, sunDir: 52, sunColour: 56,
  skyZenith: 60, skyHorizon: 64, fog: 68,
  shadowMat0: 72, shadowMat1: 88, shadowSplit: 104, misc: 108, weather: 112, next: 116, skySun: 120,
};

export const QUALITY = {
  // Trees are drawn whole out to treeDist and as their crown alone, one
  // billboard and two triangles, out to farTreeDist, so a wood past the
  // first does not turn into a lawn. Of a house that comes down no more than
  // so many pieces are drawn at once, and the rubble with a corner every one
  // or two metres and so many lumps to a square of it. Of smoke there are no
  // more puffs in the air than that, and no more layers over the screen. The
  // people nearer than the two numbers of metres are in the finest shape
  // there is of them and in the one after it. The cars have four nets, and
  // the last number is how far off one is still drawn.
  low: { shadow0: 1024, shadow1: 1024, bloom: false, fxaa: false, scale: 0.72, shadows: true, lamps: 3, people: [0, 8], cars: [0, 9, 34, 420], treeDist: 240, farTreeDist: 700, pieces: 128, rubble: { fine: 1, lumps: 0.5 }, puffs: 160, layers: 6 },
  medium: { shadow0: 1536, shadow1: 1024, bloom: true, fxaa: true, scale: 0.9, shadows: true, lamps: 6, people: [4, 14], cars: [6, 18, 60, 600], treeDist: 420, farTreeDist: 1100, pieces: 256, rubble: { fine: 2, lumps: 0.7 }, puffs: 320, layers: 11 },
  // From here on the frame goes through the second renderer. The scale is
  // smaller because the picture is put together again out of several frames
  // at the size of the screen.
  high: {
    next: true, scale: 0.7, shadows: true, shadow0: 2048, shadow1: 1536, shadowN: 1536, shadowTaps: 8, contact: 6,
    aoSlices: 1, aoSteps: 5, aoRadius: 1.7, bounce: 7, lamps: 32, lampSteps: 0, ssrSteps: 16, ssrTaps: 7, shaftSteps: 7,
    skyWidth: 1536, skyHeight: 384, skySteps: 60, skyLight: 5,
    treeTufts: 42, treeDist: 700, farTreeDist: 1600, lawnReach: 16, lawnThick: 0.42, lawnMap: 224,
    pieces: 512, rubble: { fine: 2, lumps: 1 }, people: [8, 22], cars: [9, 26, 80, 800],
    puffs: 700, layers: 42, smokePixels: 0.55e6, veil: 256,
  },
  ultra: {
    next: true, scale: 1.0, shadows: true, shadow0: 2048, shadow1: 2048, shadowN: 2048, shadowTaps: 14, contact: 12,
    aoSlices: 2, aoSteps: 6, aoRadius: 2.2, bounce: 10, lamps: 64, lampSteps: 8, ssrSteps: 28, ssrTaps: 12, shaftSteps: 14,
    skyWidth: 2560, skyHeight: 640, skySteps: 84, skyLight: 6,
    treeTufts: 64, treeDist: 900, farTreeDist: 2200, lawnReach: 34, lawnThick: 1, lawnMap: 448,
    pieces: 640, rubble: { fine: 2, lumps: 1.5 }, people: [13, 34], cars: [14, 36, 110, 880],
    puffs: 1200, layers: 90, smokePixels: 1.0e6, veil: 384,
  },
};

/** The best the first renderer can do, for a card that cannot run the second. */
const PLAIN_HIGH = { shadow0: 2048, shadow1: 1536, bloom: true, fxaa: true, scale: 1.0, shadows: true, lamps: 8, people: [8, 22], cars: [9, 26, 80, 800], treeDist: 700, farTreeDist: 1600, pieces: 384, rubble: { fine: 2, lumps: 1 }, puffs: 480, layers: 16 };

const lum3 = (c) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
/** The moon against it, far brighter than it is, as the eye has it after an hour in the dark. */
const MOON = [0.050, 0.064, 0.096];

/** What a street gives back of the light that falls on it, as in the shaders. */
const STREET = [0.200, 0.186, 0.164];

/** How far round you the near shadow map reaches, in metres. */
const NEAR_REACH = 22;
/** How deep a cascade of this radius is, from the light, in metres. */
const cascadeDepth = (radius) => (radius * 2.4 + 260) * 2 + 599;

export class Renderer {
  /** @param {string} [quality] the tier to start in */
  constructor(gl, caps, world, tiles, quality = 'high') {
    this.gl = gl;
    this.caps = caps;
    this.world = world;
    this.tiles = tiles;
    this.quality = quality;
    this.q = QUALITY.medium;
    // The second renderer, made the first time a tier asks for it: a phone
    // that never does should not wait for its shaders.
    this.next = null;
    this.nextFailed = !NextPipeline.possible(caps);
    // What may be left out, from the graphics page (src/render/graphics.js).
    this.options = {
      shadows: true, smoke: true, bloom: true, clouds: true, reflections: true, shafts: true, occlusion: true, bounce: true, grass: true, grain: true,
    };
    // How bright the picture is held, and how far the eye may go to hold it.
    this.eyeKey = 0.22;
    this.eyeRange = [0.42, 3.2];
    this.shaftStrength = 0.8;
    this.film = [1.28, 1.24];     // contrast and colour on top of the plain curve
    this.stats = { drawCalls: 0, triangles: 0, tiles: 0, shadowDraws: 0 };

    this.camBlock = new UniformBlock(gl, CAM_FLOATS, UBO_CAMERA);
    this.cam = this.camBlock.data;

    this.progWorld = createProgram(gl, WORLD_VS, WORLD_FS, 'world');
    this.progSky = createProgram(gl, SKY_VS, SKY_FS, 'sky');
    this.progBedrock = createProgram(gl, BEDROCK_VS, BEDROCK_FS, 'bedrock');
    // Where the floor of last resort lies, set by the game layer when a
    // district arrives: {y, minX, minZ, maxX, maxZ}. Null draws nothing.
    this.bedrock = null;
    this.progShadow = createProgram(gl, SHADOW_VS, SHADOW_FS, 'shadow');
    this.progTree = createProgram(gl, TREE_VS, TREE_FS, 'tree');
    this.progTreeShadow = createProgram(gl, TREE_SHADOW_VS, TREE_SHADOW_FS, 'treeShadow');
    this.progBright = createProgram(gl, FULLSCREEN_VS, BRIGHT_FS, 'bright');
    this.progBlur = createProgram(gl, FULLSCREEN_VS, BLUR_FS, 'blur');
    this.progComposite = createProgram(gl, FULLSCREEN_VS, COMPOSITE_FS, 'composite');

    this.emptyVao = gl.createVertexArray();
    // What has come off a house: src/render/wreck.js.
    this.wreck = new Wreck(gl);
    this.progShadow.first((p) => p.int('uBodies', BODY_UNIT).int('uPieces', 0));

    const pal = new Float32Array(64 * 3);
    const src = world.manifest.facadePalette || [];
    for (let i = 0; i < 64; i++) {
      const c = src[i % Math.max(1, src.length)] || [200, 190, 170];
      // sRGB to linear, so the lighting maths is done in the right space.
      for (let k = 0; k < 3; k++) {
        const v = c[k] / 255;
        pal[i * 3 + k] = v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
      }
    }
    this.palette = pal;
    this.debugMode = 0;
    // One white pixel, for a pass that has been told to leave something out.
    this.white = createTexture(gl, {
      width: 1, height: 1, internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE,
      data: new Uint8Array([255, 255, 255, 255]), min: gl.NEAREST, mag: gl.NEAREST,
    });
    // The surface maps, built here rather than downloaded. One array texture
    // with a mip chain, which is what lets a road keep its grain at a hundred
    // metres instead of going smooth: the card averages the chippings down
    // for us, and a fractal noise evaluated per pixel cannot.
    this.surfaces = this._buildSurfaces();
    this.setUpWorld(this.progWorld);
    this.litSet = { world: this.progWorld, tree: this.progTree, bedrock: this.progBedrock, actors: null };
    // The sky pass. Off, every hole in the world is black, which is how the
    // checks tell a hole from the Spree.
    this.drawSky = true;
    // Tiles a blast has taken a bite out of. They are drawn a second time,
    // inside out, so that a hole shows the inside of the world rather than
    // the sky. main.js marks them; nothing else here knows about damage.
    this.scarredTiles = new Set();
    this.progTree.first((p) => p.int('uShadow0', 4).int('uShadow1', 5));

    this.actors = new Actors(gl, caps);
    // Every light that is not the sun, see src/render/lights.js. The game
    // layer says where its lists are.
    this.lamps = new Lamps(tiles);
    this.airLight = new Float32Array([1, 1, 1]);
    // What hangs in the air, see src/render/smoke.js.
    this.smoke = new Smoke(gl, this.lamps);
    this.smoke.prog.first((p) => p.int('uShadow0', 4).int('uShadow1', 5));
    this.actors.lightAt = (x, y, z, out) => this.lightAt(x, y, z, out);
    this._lampsWere = 0;
    // The dome over the memorial, see src/render/field.js.
    this.field = new ForceField(gl);
    this.precip = new Precip(gl);
    // Everything is ordered; now see what came of it, while nothing is on the
    // screen that could stand still for it.
    settleAll(gl);
    this.drawActors = true;
    this.viewmodel = null;      // set by the game layer each frame, or null
    this.reflex = 0;            // 0 to 1, how far into slowed time we are
    this.flash = 0;             // 0 to 1, a detonation washing the frame out
    this.flashTint = [1.0, 0.985, 0.94];

    // Blast marks on the city. A fixed ring: the sixteen most recent, oldest
    // overwritten, because the alternative is a city that accumulates damage
    // for an hour and a fragment shader that loops over all of it.
    // What has come down. Two vec4s a site, uploaded to both the colour pass
    // and the shadow pass, and only when there is something to say.
    this.MAX_COLLAPSE = MAX_COLLAPSE;
    this.collapse = new Float32Array(MAX_COLLAPSE * 4);
    this.collapseInfo = new Float32Array(MAX_COLLAPSE * 4);
    this.collapseCount = 0;
    // Trees on fire. Two small arrays, uploaded to the tree pass and its
    // shadow, and only when something is actually alight.
    this.MAX_FIRES = MAX_FIRES;
    this.fires = new Float32Array(MAX_FIRES * 4);
    this.fireInfo = new Float32Array(MAX_FIRES * 2);
    this.fireCount = 0;
    this.MAX_SCARS = 16;
    // Blood splats on walls and streets, a ring of their own.
    this.MAX_BLOOD = 24;
    this.blood = new Float32Array(this.MAX_BLOOD * 4);
    this.bloodCount = 0;
    this._bloodNext = 0;
    this.scars = new Float32Array(this.MAX_SCARS * 4);
    this.scarInfo = new Float32Array(this.MAX_SCARS * 4);
    this.scarCount = 0;
    this._scarNext = 0;

    this.shadowFbo = [];
    this.shadowNear = null;
    this.nearMat = mat4.create();
    this.nearInfo = [NEAR_REACH, 1 / 1024, 1, 1];
    this.softInfo = [1, 1];
    this.sceneFbo = null;
    this.bloomFbo = [];
    this.width = 1; this.height = 1;
    this.renderScale = 1;
    // And of that so much, from the same page.
    this.fineness = 1;
    // Dynamic resolution. The scene is drawn into a target that shrinks when
    // frames get expensive and grows back when they are cheap, while the
    // interface stays at native size because text at 62 per cent looks broken
    // in a way a slightly softer skyline does not.
    this.dynamicScale = 1;
    this.targetFrameMs = 1000 / 60;
    this.dynamicRange = { min: 0.55, max: 1 };
    this.dynamicEnabled = true;
    this._frameAvg = this.targetFrameMs;
    this._scaleHoldMs = 0;
    this.frameIndex = 0;

    this.sunDir = new Float32Array(3);
    // Where the light comes from that throws the shadows: the sun, or once it
    // is down, in the upper tiers, the moon.
    this.keyDir = new Float32Array(3);
    this.keyAltitude = 1;
    this.sunCol = new Float32Array(3);
    this.lightView = mat4.create();
    this.lightProj = mat4.create();
    this.lightVp = [mat4.create(), mat4.create(), mat4.create()];
    this.biasMat = new Float32Array([
      0.5, 0, 0, 0, 0, 0.5, 0, 0, 0, 0, 0.5, 0, 0.5, 0.5, 0.5, 1,
    ]);
    this.shadowMat = [mat4.create(), mat4.create()];
    this._tmp = mat4.create();
    this._boxTiles = [];
    this.shadowSplits = [110, 460];
    this.timeOfDay = 17.4;
    this.dayOfYear = 166;
    this.exposure = 1.70;
    this.fogDensity = 0.00075;
    // Rise of the Machines: the sun is behind something that was not there
    // before, so the sky loses its blue, the horizon goes the colour of a
    // fire a long way off, and the light that is left is orange and thin.
    this.armageddon = 0;
    // How much of the light in the windows and the lamps is out, 0 to 1 (.BACKDOOR).
    this.blackout = 0;
    // The weather's amounts now (game/weather.js), or none for a clear day.
    this.weather = null;
    // Which way the wind drives the rain and the snow, radians.
    this.windYaw = 0.9;
    this.shadowsEnabled = true;

    this.setQuality(quality);
  }

  /** The units and the palette every build of the city's shader needs. */
  setUpWorld(prog) {
    prog.first((p) => {
      const loc = p.loc('uPalette');
      if (loc) this.gl.uniform3fv(loc, this.palette);
      p.int('uShadow0', 4).int('uShadow1', 5).int('uDebugMode', 0).int('uSurf', 6).int('uBodies', BODY_UNIT).int('uPieces', 0);
    });
  }

  /** Whether the second renderer is there, building it the first time. */
  _nextReady() {
    if (this.next || this.nextFailed) return !!this.next;
    try {
      this.next = new NextPipeline(this);
    } catch (err) {
      // A driver that will not take one of the shaders costs you the upper
      // tiers and not the game.
      this.nextFailed = true;
      console.error('the second renderer is not available here:', err.message);
    }
    return !!this.next;
  }

  setQuality(name) {
    let q = QUALITY[name] || QUALITY.high;
    if (q.next && !this._nextReady()) q = PLAIN_HIGH;
    this.quality = name;
    this.q = q;
    this.renderScale = q.scale;
    this.actors.crowd.reach = q.people;
    this.actors.carpark.reach = q.cars;
    this.tiles.setQuality(name);
    this._buildShadowTargets();
    // Neither way keeps its targets while the other one is drawing.
    if (q.next) this._dropForward();
    else if (this.next) this.next.dispose();
    if (this.width > 1) this.resize(this.cssWidth, this.cssHeight, this.dpr);
  }

  _buildShadowTargets() {
    const gl = this.gl;
    for (const f of this.shadowFbo) f.dispose();
    this.shadowFbo = [];
    const map = (size) => new Framebuffer(gl, size, size, { colour: false, depth: true, compareDepth: true });
    for (const size of [this.q.shadow0, this.q.shadow1]) this.shadowFbo.push(map(size));
    if (this.shadowNear) this.shadowNear.dispose();
    this.shadowNear = this.q.next ? map(this.q.shadowN) : null;
  }

  /**
   * Folds one frame's cost into the running average and decides whether the
   * scene target should shrink or grow. Called once a frame with the real
   * elapsed milliseconds.
   *
   * The average is heavily smoothed and every change is followed by a hold,
   * because a controller that reacts to a single frame will oscillate: it
   * shrinks, the frame gets cheap, it grows, the frame gets dear, for ever.
   *
   * @returns {boolean} true when the target needs rebuilding
   */
  updateDynamicScale(frameMs) {
    if (!this.dynamicEnabled) return false;
    this._frameAvg = this._frameAvg * 0.88 + frameMs * 0.12;
    // The hold is a duration rather than a count of frames: on a machine at
    // four frames a second, thirty frames is seven seconds of sitting at the
    // wrong resolution.
    this._scaleHoldMs -= frameMs;
    if (this._scaleHoldMs > 0) return false;

    const target = this.targetFrameMs;
    const r = this.dynamicRange;
    let next = this.dynamicScale;
    // Twenty per cent over budget: give up pixels. Thirty per cent under, and
    // the average is steady: take some back, in smaller steps than it gave.
    if (this._frameAvg > target * 1.2 && this.dynamicScale > r.min) {
      next = Math.max(r.min, this.dynamicScale - 0.08);
    } else if (this._frameAvg < target * 0.7 && this.dynamicScale < r.max) {
      next = Math.min(r.max, this.dynamicScale + 0.04);
    }
    if (Math.abs(next - this.dynamicScale) < 0.001) return false;
    this.dynamicScale = next;
    this._scaleHoldMs = 450;       // settle before moving again
    return true;
  }

  /**
   * How much smaller than the screen the city is drawn, each way: what the
   * tier has it at, what the page takes off, and what the frame rate does.
   * With less than a third there is nothing left to make a picture of.
   */
  get effectiveScale() {
    return Math.max(0.35, this.renderScale * this.fineness * (this.dynamicEnabled ? this.dynamicScale : 1));
  }

  /**
   * Marks the city where something went off.
   * @param {number} radius how far the soot reaches, usually the blast radius
   * @param {number} severity 0 to 1, how black it goes
   */
  /**
   * A mark on whatever is still standing, and the hole in it.
   *
   * `punch` is the radius of the hole, in metres, and nought for a mark that
   * only sooted the wall. What punches is a shell or a rocket; a rifle round
   * scorches and no more, which is the difference between a fight in a street
   * and a building coming apart.
   */
  addScar(x, y, z, radius, severity = 1, punch = 0) {
    const i = this._scarNext;
    this.scars[i * 4] = x;
    this.scars[i * 4 + 1] = y;
    this.scars[i * 4 + 2] = z;
    this.scars[i * 4 + 3] = radius;
    this.scarInfo[i * 4] = Math.max(0, Math.min(1, severity));
    this.scarInfo[i * 4 + 1] = 0;
    this.scarInfo[i * 4 + 2] = Math.max(0, punch);
    this._scarNext = (i + 1) % this.MAX_SCARS;
    this.scarCount = Math.min(this.MAX_SCARS, this.scarCount + 1);
  }

  /**
   * Takes the live collapse sites. Called every frame while anything is
   * falling; a city nobody has knocked down leaves the count at zero and the
   * vertex shader skips the loop entirely.
   *
   * @param {Array} sites entries from the demolition layer
   */
  setCollapses(sites) {
    const n = Math.min(this.MAX_COLLAPSE, sites.length);
    for (let i = 0; i < n; i++) {
      const s = sites[i];
      this.collapse[i * 4] = s.x;
      this.collapse[i * 4 + 1] = s.y;
      this.collapse[i * 4 + 2] = s.z;
      this.collapse[i * 4 + 3] = s.radius;
      this.collapseInfo[i * 4] = s.shown;
      this.collapseInfo[i * 4 + 1] = s.depth;
      this.collapseInfo[i * 4 + 2] = s.craterRadius;
      this.collapseInfo[i * 4 + 3] = 0;
    }
    this.collapseCount = n;
    let spared = 0;
    for (let i = 0; i < n; i++) if (sites[i].spared) spared |= 1 << i;
    this.collapseSpared = spared;
  }

  /**
   * Takes the live fires. Called every frame while anything is burning; an
   * unburnt city leaves the count at zero and the tree shader skips the loop.
   *
   * @param {Array} sites entries from the fire layer
   */
  setFires(sites) {
    const n = Math.min(this.MAX_FIRES, sites.length);
    for (let i = 0; i < n; i++) {
      const s = sites[i];
      this.fires[i * 4] = s.x;
      this.fires[i * 4 + 1] = s.y;
      this.fires[i * 4 + 2] = s.z;
      this.fires[i * 4 + 3] = s.radius;
      this.fireInfo[i * 2] = s.age;
      this.fireInfo[i * 2 + 1] = s.strength;
    }
    this.fireCount = n;
  }

  clearFires() {
    this.fireCount = 0;
    this.fires.fill(0);
    this.fireInfo.fill(0);
  }

  _uploadFires(prog) {
    const gl = this.gl;
    prog.int('uFireCount', this.fireCount);
    if (!this.fireCount) return;
    const a = prog.loc('uFires');
    const b = prog.loc('uFireInfo');
    if (a) gl.uniform4fv(a, this.fires);
    if (b) gl.uniform2fv(b, this.fireInfo);
  }

  clearCollapses() {
    this.collapseCount = 0;
    this.collapse.fill(0);
    this.collapseInfo.fill(0);
  }

  _uploadCollapses(prog) {
    const gl = this.gl;
    prog.int('uCollapseCount', this.collapseCount);
    if (!this.collapseCount) return;
    // The memorial's field, where no collapse reaches. The first dome is the
    // one there is.
    const f = this.field.domes[0];
    prog.vec4('uShield', f ? f.x : 0, f ? f.z : 0, f ? f.radius : 0, this.field.open ? 1 : 0);
    prog.int('uSpared', this.collapseSpared || 0);
    const a = prog.loc('uCollapse');
    const b = prog.loc('uCollapseInfo');
    if (a) gl.uniform4fv(a, this.collapse);
    if (b) gl.uniform4fv(b, this.collapseInfo);
  }

  /**
   * Takes the scorch marks off a circle, for the memorial when you leave its
   * field. @returns {number} how many there were
   */
  clearScarsIn(x, z, r) {
    let n = 0;
    for (let i = 0; i < this.MAX_SCARS; i++) {
      const sr = this.scars[i * 4 + 3];
      if (!(sr > 0)) continue;
      if (Math.hypot(this.scars[i * 4] - x, this.scars[i * 4 + 2] - z) >= r) continue;
      this.scars[i * 4 + 3] = 0;
      n++;
    }
    return n;
  }

  clearScars() {
    this.scarCount = 0;
    this._scarNext = 0;
    this.scars.fill(0);
    this.scarInfo.fill(0);
  }

  /** A splat of blood against a wall or the street. */
  addBloodSplat(x, y, z, radius) {
    const i = this._bloodNext;
    this.blood[i * 4] = x; this.blood[i * 4 + 1] = y; this.blood[i * 4 + 2] = z; this.blood[i * 4 + 3] = radius;
    this._bloodNext = (i + 1) % this.MAX_BLOOD;
    this.bloodCount = Math.min(this.MAX_BLOOD, this.bloodCount + 1);
  }

  clearBlood() { this.blood.fill(0); this.bloodCount = 0; this._bloodNext = 0; }

  _uploadScars(prog) {
    const gl = this.gl;
    prog.int('uScarCount', this.scarCount);
    if (!this.scarCount) return;
    const a = prog.loc('uScars');
    const b = prog.loc('uScarInfo');
    if (a) gl.uniform4fv(a, this.scars);
    if (b) gl.uniform4fv(b, this.scarInfo);
  }

  resize(cssWidth, cssHeight, dpr) {
    this.cssWidth = cssWidth;
    this.cssHeight = cssHeight;
    this.dpr = dpr;
    const scale = this.effectiveScale;
    this.width = Math.max(2, Math.round(cssWidth * dpr * scale));
    this.height = Math.max(2, Math.round(cssHeight * dpr * scale));
  }

  /** Whether the first renderer puts a glow round what is bright. */
  get hasBloom() { return !!this.q.bloom && this.options.bloom; }

  _dropForward() {
    if (this.sceneFbo) this.sceneFbo.dispose();
    this.sceneFbo = null;
    for (const f of this.bloomFbo) f.dispose();
    this.bloomFbo = [];
  }

  /** The first renderer's targets, at the size they have to be this frame. */
  _fitForward() {
    const gl = this.gl;
    const w = this.width, h = this.height;
    if (this.sceneFbo && this.sceneFbo.width === w && this.sceneFbo.height === h
      && this.bloomFbo.length === (this.hasBloom ? 2 : 0)) return;
    this._dropForward();
    const halfFloat = this.caps.colourBufferHalfFloat || this.caps.colourBufferFloat;
    this.sceneFbo = new Framebuffer(gl, w, h, {
      internalFormat: halfFloat ? gl.RGBA16F : gl.RGBA8,
      format: gl.RGBA,
      type: halfFloat ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE,
      depthBuffer: true,
    });
    this.bloomFbo = [];
    if (this.hasBloom) {
      const bw = Math.max(2, w >> 2), bh = Math.max(2, h >> 2);
      for (let i = 0; i < 2; i++) {
        this.bloomFbo.push(new Framebuffer(gl, bw, bh, {
          internalFormat: halfFloat ? gl.RGBA16F : gl.RGBA8,
          format: gl.RGBA,
          type: halfFloat ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE,
        }));
      }
    }
  }

  /** Sun, sky and fog for the current time of day. */
  updateSky(camera, time) {
    const date = berlinDate(this.dayOfYear, this.timeOfDay);
    const { altitude } = sunDirection(date, 52.5163, 13.3777, this.sunDir);
    sunColour(altitude, this.sunCol);
    const night = clamp((0.06 - altitude) / 0.30, 0, 1);
    const dusk = clamp(1 - Math.abs(altitude) / 0.22, 0, 1);

    // Zenith goes from a deep daylight blue to near black, the horizon warms
    // through the golden hour and then cools off.
    const dayZ = [0.085, 0.170, 0.340];
    const nightZ = [0.008, 0.012, 0.028];
    const dayH = [0.60, 0.72, 0.88];
    const duskH = [0.72, 0.36, 0.17];
    const nightH = [0.030, 0.038, 0.062];
    const zen = [0, 0, 0], hor = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      zen[i] = dayZ[i] * (1 - night) + nightZ[i] * night;
      const warm = dayH[i] * (1 - dusk) + duskH[i] * dusk;
      hor[i] = warm * (1 - night) + nightH[i] * night;
    }

    // The end of the world is a blend over whatever the sky was doing anyway,
    // so the time of day still reads: noon under it is a brown glare and
    // midnight under it is nearly black.
    if (this.armageddon > 0) {
      const k = this.armageddon;
      const ashZ = [0.055, 0.050, 0.058];
      const ashH = [0.34, 0.15, 0.085];
      for (let i = 0; i < 3; i++) {
        zen[i] = zen[i] * (1 - k) + ashZ[i] * k;
        hor[i] = hor[i] * (1 - k) + ashH[i] * k;
      }
      this.sunCol[0] = this.sunCol[0] * (1 - k) + 0.95 * k;
      this.sunCol[1] = this.sunCol[1] * (1 - k) + 0.40 * k;
      this.sunCol[2] = this.sunCol[2] * (1 - k) + 0.20 * k;
    }

    // The weather over it. Cloud takes the blue out of the sky and most of
    // the sun out of the light, so an overcast day is grey and has no
    // shadows to speak of; rain and snow make it darker again; a lightning
    // flash lights the whole sky, and with it everything the sky lights.
    const W = this.weather;
    let fogDensity = this.fogDensity;
    let shadowShare = 1;
    if (W) {
      const grey = Math.min(1, W.cloud);
      const dim = 1 - Math.min(1, W.dark) * 0.5;
      const lz = zen[0] * 0.2126 + zen[1] * 0.7152 + zen[2] * 0.0722;
      const lh = hor[0] * 0.2126 + hor[1] * 0.7152 + hor[2] * 0.0722;
      const tint = [0.94, 0.98, 1.06];
      for (let i = 0; i < 3; i++) {
        zen[i] = (zen[i] * (1 - grey * 0.9) + (lz * 1.6 + lh * 0.4) * 0.5 * tint[i] * grey * 0.9) * dim;
        hor[i] = (hor[i] * (1 - grey * 0.85) + lh * 0.9 * tint[i] * grey * 0.85) * dim;
        // An extreme weather's colour over the whole sky: green yellow under
        // acid, violet in an ion storm, orange over a firestorm.
        if (W.tint && W.tint[3] > 0) {
          const lum = (lz + lh) * 0.5 + 0.02;
          zen[i] += (W.tint[i] * lum * 1.6 - zen[i]) * W.tint[3];
          hor[i] += (W.tint[i] * lum * 2.0 - hor[i]) * W.tint[3];
        }
        // Lit, not washed out: the channel itself has to stay the brightest
        // thing in the sky.
        const fc = W.flashTint || [0.22, 0.24, 0.32];
        zen[i] += W.flash * fc[i];
        hor[i] += W.flash * fc[i] * 1.2;
        this.sunCol[i] *= 1 - grey * 0.78;
      }
      shadowShare = 1 - grey * 0.85;
      // Haze is drawn with the extinction the weather's visibility asks for,
      // never less than the city's own.
      fogDensity = Math.max(this.fogDensity, W.extinction || 0);
    }

    this.keyDir.set(this.sunDir);
    this.keyAltitude = altitude;
    let moon = 0;
    if (this.q.next && this.next && !this.debugMode) {
      // The second renderer has none of that mixed by hand: what the air does
      // to the light is worked out, and the weather comes over it as cloud.
      const S = this.next.sky;
      S.follow({
        altitude, sunDir: this.sunDir, night, weather: W, armageddon: this.armageddon, blackout: this.blackout || 0,
      });
      for (let i = 0; i < 3; i++) { zen[i] = S.zenith[i]; hor[i] = S.horizon[i]; this.sunCol[i] = S.sun[i]; }
      if (altitude < -0.05 && this.armageddon < 1) {
        moon = clamp((-0.05 - altitude) / 0.07, 0, 1) * (1 - this.armageddon);
        this.keyAltitude = moonDirection(this.sunDir, this.keyDir);
        const through = 1 - (W ? Math.min(1, W.cloud) : 0) * 0.92;
        for (let i = 0; i < 3; i++) {
          this.sunCol[i] = MOON[i] * moon * through + this.sunCol[i] * (this.armageddon > 0 ? 1 : 0);
          S.light[i] = MOON[i] * moon;
        }
      }
    }

    // What smoke stands in, for lightAt: greyer than the sky itself, since
    // it is lit from every side of it at once.
    const lz = lum3(zen), lh = lum3(hor), ls = lum3(this.sunCol);
    for (let i = 0; i < 3; i++) {
      const sky = (zen[i] + hor[i]) * 0.2 + (lz + lh) * 0.3;
      const sun = this.sunCol[i] * 0.6 + ls * 0.4;
      this.airLight[i] = 0.72 * sky / 0.435 + 0.28 * sun / 1.19;
    }

    this._lightSmoke(zen, hor);

    const c = this.cam;
    c.set(camera.viewProj, OFF.viewProj);
    c.set(camera.view, OFF.view);
    c.set(camera.invViewProj, OFF.invViewProj);
    c[OFF.camPos] = camera.position[0];
    c[OFF.camPos + 1] = camera.position[1];
    c[OFF.camPos + 2] = camera.position[2];
    c[OFF.camPos + 3] = time;
    c[OFF.sunDir] = this.keyDir[0];
    c[OFF.sunDir + 1] = this.keyDir[1];
    c[OFF.sunDir + 2] = this.keyDir[2];
    c[OFF.sunDir + 3] = this.keyAltitude;
    c[OFF.skySun] = this.sunDir[0];
    c[OFF.skySun + 1] = this.sunDir[1];
    c[OFF.skySun + 2] = this.sunDir[2];
    c[OFF.skySun + 3] = moon;
    c[OFF.sunColour] = this.sunCol[0];
    c[OFF.sunColour + 1] = this.sunCol[1];
    c[OFF.sunColour + 2] = this.sunCol[2];
    c[OFF.sunColour + 3] = this.shadowsEnabled && this.options.shadows && this.q.shadows ? clamp(this.keyAltitude * 6, 0, 1) * shadowShare : 0;
    c[OFF.skyZenith] = zen[0]; c[OFF.skyZenith + 1] = zen[1]; c[OFF.skyZenith + 2] = zen[2];
    c[OFF.skyZenith + 3] = night;
    c[OFF.skyHorizon] = hor[0]; c[OFF.skyHorizon + 1] = hor[1]; c[OFF.skyHorizon + 2] = hor[2];
    c[OFF.skyHorizon + 3] = dusk;
    // Fog tuned so the Fernsehturm is a silhouette from the Gate, 3.3 km away,
    // rather than either invisible or perfectly crisp.
    c[OFF.fog] = fogDensity;
    this.fogNow = fogDensity;
    c[OFF.fog + 1] = 0.030;
    c[OFF.fog + 2] = 26.0;
    c[OFF.fog + 3] = camera.far;
    c[OFF.misc] = this.exposure;
    // The lit windows and the lamps, unless the power is off.
    c[OFF.misc + 1] = clamp(night * 1.1 + dusk * 0.35, 0, 1) * (1 - clamp(this.blackout || 0, 0, 1));
    c[OFF.misc + 2] = this.quality === 'low' ? 0 : this.quality === 'medium' ? 1 : 2;
    c[OFF.misc + 3] = 1.0;
    c[OFF.weather] = W ? Math.min(1, W.cloud) : 0;
    c[OFF.weather + 1] = W ? W.wet : 0;
    c[OFF.weather + 2] = W ? W.flash : 0;
    c[OFF.weather + 3] = W ? W.cover : 0;
    c[OFF.next] = W ? W.rain || 0 : 0;
    c[OFF.next + 1] = W ? W.wind || 0 : 0;
    c[OFF.next + 2] = 0;
    c[OFF.next + 3] = this.frameIndex % 4096;
    this.night = night;
    this.dusk = dusk;
    this.sunAltitude = altitude;
  }

  /**
   * What a cloud gets from above, from round about and from the street under
   * it. The sun is not in it: that is worked out for each corner of a puff.
   */
  _lightSmoke(zen, hor) {
    const { top, side, foot, sun } = this.smoke;
    if (this.q.next && this.next && !this.debugMode) {
      this.next.sky.gives(0, 1, 0, top);
      this.next.sky.gives(0, 0, 0, side);
    } else {
      // The first renderer has two colours for the whole sky, and what is lit
      // by all of it at once is greyer than either.
      const grey = (lum3(zen) + lum3(hor)) * 0.5;
      for (let i = 0; i < 3; i++) {
        top[i] = (zen[i] * 0.45 + hor[i] * 0.55) * 0.6 + grey * 0.4;
        side[i] = (zen[i] * 0.25 + hor[i] * 0.75) * 0.6 + grey * 0.4;
      }
    }
    for (let i = 0; i < 3; i++) {
      sun[i] = this.sunCol[i];
      foot[i] = STREET[i] * (this.sunCol[i] * Math.max(0, this.keyDir[1]) * 0.75 + top[i]);
    }
  }

  /**
   * The light at a point in the air, for blood and other drops: the sky and
   * the sun, where one stands for a clear noon as the first renderer has it,
   * and the lamps on top.
   */
  lightAt(x, y, z, out) {
    out[0] = this.airLight[0]; out[1] = this.airLight[1]; out[2] = this.airLight[2];
    return this.lamps.onSmoke(x, y, z, out);
  }

  /** What the lamps need to know of the sky: how dark it is and what is in the air. */
  lampSky() {
    const c = this.cam;
    return { night: this.night, level: c[OFF.misc + 1], fog: this.fogNow, rain: c[OFF.next] };
  }

  /** The nearest lamps, handed to every shader of the first renderer. */
  _giveLamps(camera) {
    const L = this.lamps;
    const near = L.gather(camera, this.debugMode ? 0 : this.q.lamps || 0, this.lampSky()).toNear();
    // None now and none last frame: every program still has its nought.
    if (!near.count && !this._lampsWere) return;
    this._lampsWere = near.count;
    const A = this.actors;
    for (const p of [this.progWorld, this.progTree, A.progDrone, A.progSoldier, A.progPeople, A.progMech, A.progPickup, A.progGib, A.progCars]) {
      L.give(this.gl, p.use());
    }
  }

  /** Which way the camera looks from here on in the frame. */
  setCamera(viewProj) { this.cam.set(viewProj, OFF.viewProj); }

  /** Fit an orthographic light frustum around a slice of the view. */
  _fitCascade(camera, near, far, size, out) {
    // Centre the cascade on the middle of the slice, snapped to texels so the
    // shadow does not shimmer when the camera moves.
    const cx = camera.position[0] + camera.forward[0] * (near + far) * 0.5;
    const cz = camera.position[2] + camera.forward[2] * (near + far) * 0.5;
    const cy = camera.position[1];
    const radius = (far - near) * 0.62 + 12;

    const lx = this.keyDir[0], ly = Math.max(0.12, this.keyDir[1]), lz = this.keyDir[2];
    const dist = radius * 2.4 + 260;
    const eye = [cx + lx * dist, cy + ly * dist, cz + lz * dist];
    const up = Math.abs(ly) > 0.98 ? [0, 0, 1] : [0, 1, 0];
    mat4.lookAt(this.lightView, eye, [cx, cy, cz], up);

    const texel = (radius * 2) / size;
    // Snap the centre in light space.
    const centreLs = [0, 0, 0];
    vec3.transformMat4(centreLs, [cx, cy, cz], this.lightView);
    const sx = Math.round(centreLs[0] / texel) * texel - centreLs[0];
    const sy = Math.round(centreLs[1] / texel) * texel - centreLs[1];

    mat4.ortho(this.lightProj, -radius + sx, radius + sx, -radius + sy, radius + sy, 1, dist * 2 + 600);
    mat4.multiply(out, this.lightProj, this.lightView);
    return radius;
  }

  renderShadows(camera) {
    const gl = this.gl;
    const maps = this.shadowNear ? [...this.shadowFbo, this.shadowNear] : this.shadowFbo;
    if (!this.q.shadows || !this.shadowsEnabled || !this.options.shadows || this.keyAltitude < 0.02) {
      // Still clear so the sampler reads as fully lit.
      for (const f of maps) {
        f.bind();
        gl.clearDepth(1);
        gl.clear(gl.DEPTH_BUFFER_BIT);
      }
      for (let i = 0; i < 2; i++) mat4.identity(this.shadowMat[i]);
      mat4.identity(this.nearMat);
      return;
    }
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.colorMask(false, false, false, false);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    // The second renderer moves the point it asks about off the surface by
    // what a texel covers, so the map itself needs pushing back far less, and
    // a shadow starts where the thing that throws it stands.
    if (this.q.next) gl.polygonOffset(1.1, 2.0);
    else gl.polygonOffset(1.6, 3.0);
    gl.disable(gl.CULL_FACE);

    const ranges = [[0, this.shadowSplits[0]], [this.shadowSplits[0] * 0.75, this.shadowSplits[1]], [0, NEAR_REACH]];
    let draws = 0;
    for (let i = 0; i < maps.length; i++) {
      const size = maps[i].width;
      const radius = this._fitCascade(camera, ranges[i][0], ranges[i][1], size, this.lightVp[i]);
      mat4.multiply(i === 2 ? this.nearMat : this.shadowMat[i], this.biasMat, this.lightVp[i]);
      if (i === 0) this.softInfo = [radius * 2, cascadeDepth(radius)];
      if (i === 2) this.nearInfo = [NEAR_REACH, 1 / size, radius * 2, cascadeDepth(radius)];

      const f = maps[i];
      f.bind();
      gl.clearDepth(1);
      gl.clear(gl.DEPTH_BUFFER_BIT);

      const cx = camera.position[0] + camera.forward[0] * (ranges[i][0] + ranges[i][1]) * 0.5;
      const cz = camera.position[2] + camera.forward[2] * (ranges[i][0] + ranges[i][1]) * 0.5;
      const pad = radius + 240;
      let x0 = cx - pad, x1 = cx + pad, z0 = cz - pad, z1 = cz + pad;
      if (this.q.next) {
        // Only what stands between the patch and the sun can throw a shadow
        // on it: the patch itself, drawn out towards the light as far as a
        // hundred metre roof reaches at this height of the sun.
        const lean = Math.min(620, 100 / Math.max(0.12, this.keyDir[1]));
        const ex = this.keyDir[0] * lean, ez = this.keyDir[2] * lean;
        x0 = cx - radius + Math.min(0, ex); x1 = cx + radius + Math.max(0, ex);
        z0 = cz - radius + Math.min(0, ez); z1 = cz + radius + Math.max(0, ez);
      }
      const list = this.tiles.collectBox(x0, z0, x1, z1, this._boxTiles);

      this.progShadow.use().mat4('uLightViewProj', this.lightVp[i]);
      this.wreck.bind();
      this._uploadCollapses(this.progShadow);
      for (const tile of list) {
        if (!tile.vao) continue;
        this.progShadow.vec3('uTileOrigin', tile.ox, 0, tile.oz);
        gl.bindVertexArray(tile.vao);
        gl.drawElements(gl.TRIANGLES, tile.count, tile.indexType, 0);
        draws++;
      }

      if (this.wreck.any) {
        draws += this.wreck.draw(this.progShadow, (index, l) => !(l.ox + 104 < x0 || l.ox - 4 > x1 || l.oz + 104 < z0 || l.oz - 4 > z1)).draws;
      }

      draws += this.actors.carpark.shade(this.actors.progCarsShadow, this.lightVp[i], i);
      if (i !== 1 && this.drawActors) {
        draws += this.actors.drawDroneShadows(this.lightVp[i]);
        draws += this.actors.drawSoldierShadows(this.lightVp[i], i === 2);
        draws += this.actors.drawMechShadows(this.lightVp[i]);
        draws += this.actors.drawCampShadows(this.lightVp[i]);
        // And everything the first renderer lets off: the cars, the aircraft,
        // what is lying about and what is in the air.
        if (this.q.next) draws += this.actors.drawOtherShadows(this.lightVp[i]);
      }

      if (this.q.next && this.next) {
        const has = (tile) => !(tile.maxX < x0 || tile.minX > x1 || tile.maxZ < z0 || tile.minZ > z1);
        draws += this.next.woods.shade(this.lightVp[i], this.keyDir, i === 2, has, camera.position, this.q);
      } else if (i !== 1) {
        this.progTreeShadow.use().mat4('uLightViewProj', this.lightVp[i]);
        this._uploadFires(this.progTreeShadow);
        for (const tile of this.tiles.resident.values()) {
          if (!tile.treeVao) continue;
          if (tile.maxX < x0 || tile.minX > x1 || tile.maxZ < z0 || tile.minZ > z1) continue;
          gl.bindVertexArray(tile.treeVao);
          gl.drawArraysInstanced(gl.TRIANGLES, 0, 30, tile.treeCount);
          draws++;
        }
      }
    }
    gl.bindVertexArray(null);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.colorMask(true, true, true, true);
    gl.enable(gl.CULL_FACE);
    this.stats.shadowDraws = draws;

    const c = this.cam;
    c.set(this.shadowMat[0], OFF.shadowMat0);
    c.set(this.shadowMat[1], OFF.shadowMat1);
    c[OFF.shadowSplit] = this.shadowSplits[0];
    c[OFF.shadowSplit + 1] = this.shadowSplits[1];
    c[OFF.shadowSplit + 2] = 1 / this.q.shadow0;
    c[OFF.shadowSplit + 3] = 1 / this.q.shadow1;
  }

  /**
   * Builds the surface maps and hands them to the card as one array texture.
   *
   * Trilinear with a full mip chain, and anisotropic where the card offers
   * it, because every one of these is seen at a grazing angle for most of the
   * time it is on the screen: a road under your feet runs away to the horizon
   * and without anisotropy the far half of it is a smear.
   *
   * @returns {{texture: WebGLTexture, millis: number, bytes: number}}
   */
  _buildSurfaces() {
    const gl = this.gl;
    const built = buildSurfaceMaps();
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, built.size, built.size,
      built.layers, 0, gl.RGBA, gl.UNSIGNED_BYTE, built.data);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    if (aniso) {
      const most = gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
      gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT,
        Math.min(8, most));
    }
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    return { texture: tex, millis: built.millis, bytes: built.data.length, aniso: !!aniso };
  }

  /** The frame as the low and medium tiers draw it: lit as it goes. */
  renderScene(camera, visible) {
    const gl = this.gl;
    this._fitForward();
    this.sceneFbo.bind();
    gl.clearColor(0, 0, 0, 1);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this._giveLamps(camera);
    this.drawOpaque(camera, visible, this.litSet);

    // Sky last, depth equal to the far plane, so it only fills what is left.
    // Which is also what makes it worth being able to switch off: with no sky
    // drawn, whatever is left is the cleared frame, and a hole in the city
    // reads as black rather than as a nice day. The checks look for holes in
    // the ground that way, because against a blue sky a hole and the river
    // are the same handful of blue pixels.
    if (this.drawSky) {
      gl.depthFunc(gl.LEQUAL);
      this.progSky.use();
      gl.bindVertexArray(this.emptyVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      this.stats.drawCalls++;
    }
    this.drawSmoke(camera);
    this.drawOver();
    this.drawHand();
    gl.bindVertexArray(null);
  }

  /**
   * Everything solid, with whichever build of the shaders is handed over.
   * @param {{world, tree, bedrock}} set the programs
   */
  drawOpaque(camera, visible, set) {
    const gl = this.gl;
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.disable(gl.BLEND);

    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowFbo[0].depth);
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowFbo[1].depth);
    gl.activeTexture(gl.TEXTURE6);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.surfaces.texture);
    this.wreck.bind();

    let draws = 0, tris = 0;

    // The floor of last resort, under everything and before everything. Two
    // triangles; the city draws over all of it except where the city has a
    // hole, which is the entire point.
    if (this.bedrock) {
      const b = this.bedrock;
      set.bedrock.use()
        .vec4('uBedBox', b.minX, b.minZ, b.maxX, b.maxZ)
        .float('uBedY', b.y);
      gl.disable(gl.CULL_FACE);
      gl.bindVertexArray(this.emptyVao);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.enable(gl.CULL_FACE);
      draws++;
    }

    const prog = set.world.use();
    prog.int('uDebugMode', this.debugMode);
    this._uploadScars(prog);
    prog.int('uBloodCount', this.bloodCount);
    if (this.bloodCount) {
      const bl = prog.loc('uBlood');
      if (bl) this.gl.uniform4fv(bl, this.blood);
    }
    this._uploadCollapses(prog);
    for (const tile of visible) {
      if (!tile.vao) continue;
      prog.vec3('uTileOrigin', tile.ox, 0, tile.oz);
      gl.bindVertexArray(tile.vao);
      gl.drawElements(gl.TRIANGLES, tile.count, tile.indexType, 0);
      draws++;
      tris += tile.tris;
    }

    // The inside of the city, where a blast has taken a bite out of it.
    //
    // Every wall and every street here is a single surface with no thickness.
    // Once a bite is out of one, the back of the surface behind it faces you,
    // and a back face that is culled is a hole straight through the world:
    // you see the sky through the ground. So the tiles that have been hit are
    // drawn a second time with the front faces culled instead, which fills
    // exactly those holes and nothing else. It is the damaged tiles only, so
    // an undamaged city pays nothing at all, and inside a ruin it is a few
    // tiles of geometry rather than the whole street.
    if (this.scarredTiles && this.scarredTiles.size) {
      gl.cullFace(gl.FRONT);
      prog.use();
      prog.float('uInside', 1);
      for (const tile of visible) {
        if (!tile.vao || !this.scarredTiles.has(tile.index)) continue;
        prog.vec3('uTileOrigin', tile.ox, 0, tile.oz);
        gl.bindVertexArray(tile.vao);
        gl.drawElements(gl.TRIANGLES, tile.count, tile.indexType, 0);
        draws++;
        tris += tile.tris;
      }
      prog.float('uInside', 0);
      gl.cullFace(gl.BACK);
    }

    // What has come down and what is on its way, and the trees. Two sided, so
    // culling off.
    gl.disable(gl.CULL_FACE);
    if (this.wreck.any) {
      const at = camera.position, far = this.q.shadows ? 1400 : 700;
      const got = this.wreck.draw(prog.use(), (index, l) => camera.frustum.containsAabb(l.ox - 4, l.minY, l.oz - 4, l.ox + 104, l.maxY, l.oz + 104)
        && Math.hypot(l.ox + 50 - at[0], l.oz + 50 - at[2]) < far);
      draws += got.draws; tris += got.tris;
    }
    if (set.woods) {
      const w = set.woods.draw(camera, visible, this.q);
      const g = set.lawn.draw(camera, this.q, 2 / (camera.proj[5] * this.height));
      draws += w.draws + g.draws;
      tris += w.tris + g.tris;
    } else {
      set.tree.use();
      this._uploadFires(set.tree);
      const td = this.q.treeDist;
      const far = this.q.farTreeDist || td;
      for (const tile of visible) {
        if (!tile.treeVao || tile.dist > far) continue;
        gl.bindVertexArray(tile.treeVao);
        if (tile.dist <= td) {
          gl.drawArraysInstanced(gl.TRIANGLES, 0, 30, tile.treeCount);
          tris += tile.treeCount * 10;
        } else {
          // The middle one of the crown's three billboards, which is quad three
          // of the five the vertex shader makes out of gl_VertexID: starting the
          // draw at vertex eighteen hands the shader exactly those six. Past
          // the whole trees, a wood was a lawn, and the Tiergarten seen from
          // across it or from the air was bare.
          gl.drawArraysInstanced(gl.TRIANGLES, 18, 6, tile.treeCount);
          tris += tile.treeCount * 2;
        }
        draws++;
      }
    }
    gl.enable(gl.CULL_FACE);

    draws += this.actors.drawCars();
    tris += this.actors.carpark.stats.tris;

    // Drones, which are solid, then the sky, then the additive effects on top.
    if (this.drawActors) {
      gl.enable(gl.CULL_FACE);
      draws += this.actors.drawDrones();
      tris += this.actors.drone.instanceCount * (this.actors.drone.count / 3)
        + this.actors.gazer.instanceCount * (this.actors.gazer.count / 3);
      draws += this.actors.drawJets();
      tris += this.actors.jet.instanceCount * (this.actors.jet.count / 3);
      draws += this.actors.drawSoldiers();
      tris += this.actors.soldier.instanceCount * (this.actors.soldier.count / 3) + this.actors.crowd.stats.tris;
      draws += this.actors.drawMechs();
      tris += this.actors.mechStats.tris;
      draws += this.actors.drawProjectiles();
      for (const kind in this.actors.props) {
        const mesh = this.actors.props[kind];
        tris += mesh.instanceCount * (mesh.count / 3);
      }
      draws += this.actors.drawVehicles();
      draws += this.actors.drawCamps();
      tris += this.actors.camp.instanceCount * (this.actors.camp.count / 3)
        + this.actors.nest.instanceCount * (this.actors.nest.count / 3)
        + this.actors.signal.instanceCount * (this.actors.signal.count / 3)
        + this.actors.cover.instanceCount * (this.actors.cover.count / 3);
      for (const type in this.actors.vehicles) {
        const mesh = this.actors.vehicles[type];
        tris += mesh.instanceCount * (mesh.count / 3);
      }
      draws += this.actors.drawGibs();
      tris += this.actors.gib.instanceCount * (this.actors.gib.count / 3)
        + this.actors.rubble.instanceCount * (this.actors.rubble.count / 3);
      draws += this.actors.drawPickups();
      for (const kind in this.actors.pickups) {
        const mesh = this.actors.pickups[kind];
        tris += mesh.instanceCount * (mesh.count / 3);
      }
    }

    gl.bindVertexArray(null);
    this.stats.drawCalls = draws;
    this.stats.triangles = tris;
    this.stats.tiles = visible.length;
  }

  /** Smoke, dust and fire, as the first renderer draws them: against the depth buffer. */
  drawSmoke(camera) {
    if (!this.drawActors || !this.smoke.gather(camera, this.q.layers)) return;
    this.stats.drawCalls += this.smoke.drawPlain(this.shadowFbo[0].depth, this.shadowFbo[1].depth);
    this.gl.enable(this.gl.CULL_FACE);
  }

  /**
   * Everything see through, over the finished city.
   * @param {Function} [soft] hands a program the depth to look up, in the
   *   tiers where there is no depth buffer to test against
   */
  drawOver(soft = null) {
    const gl = this.gl;
    let draws = 0;
    // Rain or snow, after the sky so it falls in front of it.
    if (this.drawSky && this.weather) draws += this.precip.draw(this.weather, this.windYaw, soft);
    // The force field before the sparks, so a blast going off on it is drawn
    // over it rather than under.
    draws += this.field.draw(this._fieldTime || 0, 1 / 60, soft);
    if (this.drawActors) {
      gl.disable(gl.CULL_FACE);
      draws += this.actors.drawSparks(soft);
      gl.enable(gl.CULL_FACE);
    }
    this.stats.drawCalls += draws;
  }

  /**
   * The weapon in your hands, in its own projection: on a cleared depth
   * buffer, or in the nearest share of the one there is.
   */
  drawHand(near = 0, shake = null) {
    if (!this.viewmodel) { this.actors.held.name = null; return; }
    this.stats.drawCalls += this.actors.drawViewmodel(
      this.width / Math.max(1, this.height), this.viewmodel, this.viewmodel.muzzle, near, shake);
    this.stats.triangles += this.actors.held.triangles;
  }

  post(targetWidth, targetHeight) {
    const gl = this.gl;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(this.emptyVao);

    let bloomTex = this.sceneFbo.colour;
    if (this.hasBloom && this.bloomFbo.length === 2) {
      const [a, b] = this.bloomFbo;
      a.bind();
      this.progBright.use().float('uThreshold', 1.02).float('uKnee', 0.55).int('uScene', 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.sceneFbo.colour);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      this.progBlur.use().int('uSource', 0);
      for (let pass = 0; pass < 2; pass++) {
        b.bind();
        this.progBlur.vec2('uDirection', (1 / a.width) * (1 + pass), 0);
        gl.bindTexture(gl.TEXTURE_2D, a.colour);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        a.bind();
        this.progBlur.vec2('uDirection', 0, (1 / a.height) * (1 + pass));
        gl.bindTexture(gl.TEXTURE_2D, b.colour);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      bloomTex = a.colour;
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, targetWidth, targetHeight);
    this.progComposite.use()
      .int('uScene', 0).int('uBloom', 1)
      .vec2('uTexel', 1 / this.width, 1 / this.height)
      .float('uExposure', this.exposure)
      .float('uSlow', this.reflex || 0)
      .float('uFlash', this.flash || 0)
      .vec3('uFlashTint', this.flashTint[0], this.flashTint[1], this.flashTint[2])
      .float('uBloomAmount', this.hasBloom ? 0.62 : 0)
      .float('uVignette', 0.34)
      .float('uFxaa', this.q.fxaa && !this.debugMode ? 1 : 0)
      .float('uRaw', this.debugMode ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneFbo.colour);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.hasBloom ? bloomTex : this.sceneFbo.colour);
    gl.activeTexture(gl.TEXTURE0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }

  render(camera, time, targetWidth, targetHeight) {
    this._fieldTime = time;
    this.frameIndex++;
    this.updateSky(camera, time);
    this.wreck.update();
    this.smoke.bare = !this.options.smoke;
    // The debug views are the first renderer's: they show a shader's own
    // numbers, and there is nothing to light.
    if (this.q.next && this.next && !this.debugMode) {
      this.next.render(camera, time, targetWidth, targetHeight);
      return;
    }
    this.camBlock.upload();
    this.renderShadows(camera);
    this.camBlock.upload();
    const visible = this.tiles.cull(camera.frustum, camera.position[0], camera.position[2]);
    this.renderScene(camera, visible);
    this.post(targetWidth, targetHeight);
  }
}
