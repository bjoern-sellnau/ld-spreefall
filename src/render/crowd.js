// Everybody there is to be seen, drawn: who is in which shape, how fine a one,
// and in what pose.
//
// A shape is made when somebody turns up who needs it, by a worker, because it
// takes half a second and the city is being drawn at the time. Until it is
// there he is drawn as what he was before this, a man of boxes: see
// `updateSoldiers` in src/render/actors.js. The coarse one is made first, so
// that is not for long.
//
// The bones of all of them go to the card once a frame, in one texture with a
// row to each. Those in the same shape stand next to one another in it, and
// are one draw call. There are two such textures, written turn and turn about,
// so that the second renderer can ask where somebody was a frame ago.

import { BONES, BODY_CORNER, LEVELS, SHAPES, shapeOf, rigOf } from './rigs.js';
import { Mover, ready } from './motion.js';
import { KIND, ROW } from '../shaders/people.js';

/** As many as there can be at a time, with the skeletons of those who burn. */
const ROWS = 96;
/** The texture unit the bones are on, which nothing else is, and the one for those of a frame ago. */
export const BONE_UNIT = 10;
export const PAST_UNIT = 11;
/** Milliseconds between two shapes nobody is waiting for. */
const REST = 350;

export class Crowd {
  /** @param {WebGL2RenderingContext} gl @param {boolean} [alone] make them here and now, with nobody to help */
  constructor(gl, alone = false) {
    this.gl = gl;
    this.shapes = new Map();       // name to a mesh for each level, or null
    this.rigs = new Map();
    this.movers = new WeakMap();   // who to how he moves
    this.asked = null;             // the one that is being made
    this.queue = [];
    this.done = -Infinity;
    this.time = null;
    this.frame = 0;
    /** How high the ground is that is drawn, and how far that is over the one the game goes by. */
    this.ground = () => 0;
    this.over = () => 0;
    /** Who may turn up, made ahead of time. */
    this.expected = [];
    /** Metres up to which the finest and the middle shape are used. */
    this.reach = [13, 34];
    this.groups = [];
    this.stats = { people: 0, tris: 0, draws: 0 };
    this.data = new Float32Array(ROW * 4 * ROWS);
    // How large each of them is, and how far off for that.
    this.sizes = new Float32Array(ROWS);
    this.away = new Float32Array(ROWS);
    gl.activeTexture(gl.TEXTURE0 + BONE_UNIT);
    this.textures = [0, 1].map(() => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, ROW, ROWS);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      return t;
    });
    gl.activeTexture(gl.TEXTURE0);
    this.turn = 0;                 // which of them was written last
    this.stamp = [0, 0];           // and in which frame each was
    this.drawn = false;            // whether anybody has looked at it since
    this.hand = null;
    if (!alone && typeof Worker === 'function') {
      try {
        this.hand = new Worker(new URL('./bodyworker.js', import.meta.url), { type: 'module' });
        this.hand.onmessage = (e) => this._keep(e.data);
        // Without anybody to make them there are no shapes, and the men of
        // boxes stay: half a second in the middle of a fight is worse.
        this.hand.onerror = () => { this.hand = null; this.asked = null; this.queue.length = 0; };
      } catch { this.hand = null; }
    }
  }

  // --- shapes --------------------------------------------------------------

  rig(name) {
    let r = this.rigs.get(name);
    if (!r) { r = ready(rigOf(SHAPES[name].rig)); this.rigs.set(name, r); }
    return r;
  }

  /** Has one made, after those that were asked for before. */
  order(name, level, first = false) {
    const id = name + ':' + level;
    if (!this.hand || !SHAPES[name] || this.has(name, level) || this.asked === id || this.queue.includes(id)) return;
    if (first) this.queue.unshift(id); else this.queue.push(id);
    this._next();
  }

  has(name, level) { const m = this.shapes.get(name); return !!(m && m[level]); }

  _next() {
    if (this.asked || !this.queue.length || !this.hand) return;
    this.asked = this.queue.shift();
    const [name, level] = this.asked.split(':');
    this.hand.postMessage({ name, level: +level });
  }

  /** One after the other, whoever may turn up is made while nobody is waiting. */
  _stock(finest) {
    if (this.asked || this.queue.length || performance.now() - this.done < REST) return;
    for (let level = LEVELS.length - 1; level >= finest; level--) {
      for (const name of this.expected) if (SHAPES[name] && !this.has(name, level)) { this.order(name, level); return; }
    }
    // And what is in them, for when they burn.
    for (const name of this.expected) { const w = SHAPES[name] && SHAPES[name].within; if (w && !this.has(w, 1)) { this.order(w, 1); return; } }
  }

  /** Whether everybody who is here is drawn as he ought to be. */
  ready() { return !this.asked && !this.queue.length && !this.missing; }

  _keep({ name, level, corners, order, count }) {
    const gl = this.gl, vao = gl.createVertexArray(), vbo = gl.createBuffer(), ibo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, corners, gl.STATIC_DRAW);
    for (let i = 0; i < 5; i++) gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(0, 3, gl.SHORT, true, BODY_CORNER, 0);
    gl.vertexAttribPointer(1, 2, gl.UNSIGNED_BYTE, false, BODY_CORNER, 6);
    gl.vertexAttribPointer(2, 4, gl.INT_2_10_10_10_REV, true, BODY_CORNER, 8);
    gl.vertexAttribIPointer(3, 4, gl.UNSIGNED_BYTE, BODY_CORNER, 12);
    gl.vertexAttribPointer(4, 4, gl.UNSIGNED_BYTE, true, BODY_CORNER, 16);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, order, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    let all = this.shapes.get(name);
    if (!all) this.shapes.set(name, all = LEVELS.map(() => null));
    all[level] = { name, level, vao, vbo, ibo, count, indexType: order instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT };
    if (this.asked === name + ':' + level) this.asked = null;
    this.done = performance.now();
    this._next();
  }

  /** The shape at that level or the nearest there is, or null. */
  _at(name, level) {
    const m = this.shapes.get(name);
    if (!m) return null;
    for (let k = 0; k < LEVELS.length; k++) { const a = m[level + k] || m[level - k]; if (a) return a; }
    return null;
  }

  // --- who is where --------------------------------------------------------

  /**
   * Moves everybody on and lays their bones out for the card.
   *
   * @param {object[]} list the figures of the game: src/game/soldiers.js
   * @param {{position, frustum}} camera
   * @param {number} time seconds of the world, which stand still when it does
   * @returns {object[]} those there is no shape for yet
   */
  update(list, camera, time) {
    const dt = this.time === null ? 0 : Math.max(0, Math.min(1, time - this.time)), eye = camera.position;
    this.time = time;
    this.frame++;
    // What has not been looked at was not a picture: the one before it stays.
    if (this.drawn) this.turn = 1 - this.turn;
    this.drawn = false;
    const turn = this.turn, past = 1 - turn;
    this.stamp[turn] = this.frame;
    const left = [], all = this._all || (this._all = []);
    all.length = 0;
    this.missing = false;
    const finest = this.reach[0] > 0 ? 0 : 1;
    for (const s of list) {
      if (!s.alive) continue;
      const name = shapeOf(s), scale = s.scale || 1;
      if (!SHAPES[name] || all.length >= ROWS - 2) { left.push(s); continue; }
      const far = Math.hypot(s.x - eye[0], s.y + scale - eye[1], s.z - eye[2]) / scale;
      let m = this.movers.get(s);
      if (!m) { this.movers.set(s, m = new Mover()); m.out = new Float32Array(BONES.length * 12); m.owed = 0; m.level = 2; m.row = [-1, -1]; m.stamp = [-1, -1]; }
      // A little further out than in, so that nobody changes back and forth.
      const slack = (k) => this.reach[k] * (m.level <= k ? 1.12 : 1);
      const want = far < slack(0) ? 0 : far < slack(1) ? 1 : 2;
      m.level = want;
      if (!this.has(name, want)) {
        this.missing = true;
        if (!this.shapes.has(name)) this.order(name, 2, true);
        this.order(name, want);
      }
      const mesh = this._at(name, want);
      if (!mesh) { left.push(s); continue; }
      const r = 1.3 * scale, seen = camera.frustum.containsAabb(s.x - r, s.y - r, s.z - r, s.x + r, s.y + 2.1 * scale, s.z + r);
      m.owed += dt;
      // Who is behind you is moved on now and then, and so is who is far off.
      const wait = seen ? (far < 45 ? 1 : 2) : far < 10 ? 2 : 6;
      if (m.who !== s || m.seed !== s.seed || m.rig !== this.rig(name) || (this.frame + (m.id || (m.id = ++this.count | 0))) % wait === 0) {
        const shape = SHAPES[name], o = this._o || (this._o = {});
        // Not all of them are of a height, though the game would not know.
        o.size = s.civilian ? 0.955 + 0.09 * ((s.seed || 0) * 7.13 % 1) : 1;
        o.dt = m.owed; o.ground = this.ground; o.over = this.over(s.x, s.z); o.manner = shape.manner; o.eye = eye; o.gun = shape.gun || null;
        // Another one in his place has not come here from where he was.
        if (m.who !== s || m.seed !== s.seed) m.stamp[past] = -1;
        m.step(s, this.rig(name), o, m.out, 0);
        m.owed = 0;
        m.px = s.x; m.py = s.y; m.pz = s.z;
      }
      all.push({ s, m, mesh, name, seen, far });
      // Whoever burns shows what is in him, once there is a hole to see it through.
      if ((s.charred || 0) > 0.02 && !s.machine) {
        const bones = SHAPES[name].within;
        if (bones && SHAPES[bones]) {
          this.order(bones, 1, true);
          const b = s.charred > 0.2 ? this._at(bones, 1) : null;
          if (b) all.push({ s, m, mesh: b, name, seen, far, bones: true });
        }
      }
    }
    if (this.expected.length) this._stock(finest);

    all.sort((a, b) => (a.mesh === b.mesh ? b.seen - a.seen : a.mesh.name < b.mesh.name ? -1 : a.mesh.name > b.mesh.name ? 1 : a.mesh.level - b.mesh.level));
    const data = this.data, st = this.stats, groups = this.groups;
    groups.length = 0;
    st.people = 0; st.tris = 0;
    all.forEach(({ s, m, mesh, name, seen, far, bones }, row) => {
      let g = groups[groups.length - 1];
      if (!g || g.mesh !== mesh) groups.push(g = { mesh, first: row, count: 0, seen: 0, head: this._head(name), bare: !!bones });
      g.count++;
      if (seen) { g.seen++; st.tris += mesh.count / 3; }
      if (!bones) st.people++;
      const o = row * ROW * 4, e = o + BONES.length * 12;
      data.set(m.out, o);
      this.sizes[row] = s.scale || 1; this.away[row] = far;
      data[e] = m.px; data[e + 1] = m.py; data[e + 2] = m.pz;
      data[e + 3] = m.stamp[past] === this.stamp[past] ? m.row[past] : -1;
      if (!bones) { m.row[turn] = row; m.stamp[turn] = this.frame; }
      data[e + 4] = s.hitFlash || 0; data[e + 5] = s.charred || 0;
      data[e + 6] = bones ? KIND.bones : KIND[name] ?? KIND.passer;
      data[e + 7] = s.machine && s.stunLeft > 0 ? Math.min(1, s.stunLeft / 2) : s.demon && s.staggered > 0 ? 1 : 0;
      data[e + 8] = s.who || 0; data[e + 9] = s.seed || 0; data[e + 10] = m.w && m.w.phone > 0.3 ? 1 : 0; data[e + 11] = 0;
    });
    if (all.length) {
      const gl = this.gl;
      gl.activeTexture(gl.TEXTURE0 + BONE_UNIT);
      gl.bindTexture(gl.TEXTURE_2D, this.textures[turn]);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, ROW, all.length, gl.RGBA, gl.FLOAT, data, 0);
      gl.activeTexture(gl.TEXTURE0);
    }
    all.length = 0;
    return left;
  }

  count = 0;

  /** Where the middle of a face is, for what is painted on it, and whether it is a man's. */
  _head(name) {
    const t = this.rig(name).top, w = SHAPES[name].face ?? 1;
    return [t[0], t[1], t[2], w];
  }

  /** Where the end of what somebody holds is, or null if nobody is drawing him. */
  muzzleOf(s, into) {
    const m = this.movers.get(s);
    return m && m.who === s && m.seed === s.seed && !m.limp && SHAPES[shapeOf(s)] && SHAPES[shapeOf(s)].gun ? m.muzzleOf(s, into) : null;
  }

  /** Where the middle of his head is, for whoever shoots at it, or null in the same way. */
  headOf(s, into) {
    const m = this.movers.get(s);
    return m && m.who === s && m.seed === s.seed ? m.headOf(s, into) : null;
  }

  // --- the card ------------------------------------------------------------

  _bind(prog) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + PAST_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, this.textures[1 - this.turn]);
    gl.activeTexture(gl.TEXTURE0 + BONE_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, this.textures[this.turn]);
    gl.activeTexture(gl.TEXTURE0);
    return prog;
  }

  /** Whether there is anybody in the picture. */
  get inSight() { return this.groups.some((g) => g.seen > 0); }

  draw(prog) {
    const gl = this.gl;
    let draws = 0;
    this.drawn = true;
    for (const g of this.groups) {
      if (!g.seen) continue;
      if (!draws) this._bind(prog.use());
      prog.int('uFirst', g.first).vec4('uHead', g.head[0], g.head[1], g.head[2], g.head[3]);
      gl.bindVertexArray(g.mesh.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, g.mesh.count, g.mesh.indexType, 0, g.seen);
      draws++;
    }
    if (draws) gl.bindVertexArray(null);
    this.stats.draws = draws;
    return draws;
  }

  /**
   * A shadow is a coarser thing, and those behind you have one too: everybody
   * who stands where the map is, and not so far off that nobody would miss it.
   * @param {Float32Array} light the way into the map, all of it straight
   * @param {boolean} near whether it is the map of what is right round you:
   *   the other one has eight centimetres to a texel, and no fingers
   */
  shade(prog, light, near = false) {
    const gl = this.gl, wide = [0, 1].map((r) => Math.hypot(light[r], light[r + 4], light[r + 8])), last = LEVELS.length - 1, most = Math.max(40, this.reach[1] * 3);
    const falls = (row) => {
      if (this.away[row] > most) return false;
      const o = row * ROW * 4 + BONES.length * 12, k = this.sizes[row], x = this.data[o], y = this.data[o + 1] + 0.9 * k, z = this.data[o + 2];
      return wide.every((w, r) => Math.abs(light[r] * x + light[r + 4] * y + light[r + 8] * z + light[r + 12]) < 1 + 1.6 * k * w);
    };
    let draws = 0;
    for (const g of this.groups) {
      const mesh = this._at(g.mesh.name, near ? Math.min(last, g.mesh.level + 1) : last) || g.mesh;
      // Those who stand next to one another in the texture go in one go.
      for (let i = g.first, end = g.first + g.count; i < end; i++) {
        if (!falls(i)) continue;
        const from = i;
        while (i + 1 < end && falls(i + 1)) i++;
        if (!draws) this._bind(prog.use().mat4('uLightViewProj', light));
        prog.int('uFirst', from);
        gl.bindVertexArray(mesh.vao);
        gl.drawElementsInstanced(gl.TRIANGLES, mesh.count, mesh.indexType, 0, i + 1 - from);
        draws++;
      }
    }
    if (draws) gl.bindVertexArray(null);
    return draws;
  }

  dispose() {
    const gl = this.gl;
    if (this.hand) this.hand.terminate();
    for (const all of this.shapes.values()) for (const m of all) if (m) { gl.deleteVertexArray(m.vao); gl.deleteBuffer(m.vbo); gl.deleteBuffer(m.ibo); }
    this.shapes.clear();
    for (const t of this.textures) gl.deleteTexture(t);
  }
}
