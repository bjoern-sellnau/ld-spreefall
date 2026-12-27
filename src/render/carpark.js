// Every car there is, parked or driving, drawn: which sort it is, how fine a
// net it gets, how it stands, and what has happened to it.
//
// The parked ones were boxes in the tiles and are a list now
// (src/engine/unpark.js), the driving ones are vehicles of the game. Here they
// are the same thing: a row of numbers that says where a car is, what it looks
// like and what is broken, and one draw call for all of a sort that are about as
// far away. A car stands on its four wheels, so on a kerb it leans; its body
// hangs on springs, so it dips its nose when it brakes and leans out of a bend;
// the wheels turn by as far as it has come and steer the way it goes. The game
// knows none of this.
//
// The nets are made by a worker that has nothing else to do and goes when it is
// done, coarse ones first. Until one is there the next coarser is drawn, and
// until there is any a driving car is the box it was.

import { NETS, COACH_CORNER, coach, formOf } from './coach.js';
import { COACHES, carOf } from '../game/coaches.js';
import { MARKS, MARKED, CARRIES, FLAT, GLYPHS, GLYPH_COLS, GLYPH_ROWS, LOST } from '../shaders/cars.js';

/** The texture units the marks and the letters are on, which nothing else is. */
export const MARK_UNIT = 12, GLYPH_UNIT = 13;
/** Numbers a car, nine to a thing the shader is told, four at a time. */
export const CAR_ROW = 36;
/** As many cars as are looked after at a time. */
const ROWS = 1600;
/** How far off the ground under each wheel is still asked for as it is drawn. */
const STANDS = 70;
const SORTS = Object.keys(COACHES), LEVELS = NETS.length;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrap = (a) => ((a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;

export class Carpark {
  /** @param {WebGL2RenderingContext} gl @param {boolean} [alone] make the nets here and now, with nobody to help */
  constructor(gl, alone = false) {
    this.gl = gl;
    this.nets = new Map(SORTS.map((s) => [s, new Array(LEVELS).fill(null)]));
    this.forms = new Map(SORTS.map((s) => [s, formOf(s)]));
    this.looks = new WeakMap();      // a car to what it looks like and how it moves
    /** The parked cars, whoever has them. */
    this.parked = () => [];
    /** How high the ground is that is drawn. */
    this.ground = null;
    /** Metres up to which each net but the last is used, and how far off a car is drawn at all. */
    this.reach = [9, 26, 80, 640];
    this.marks = new Float32Array(MARKS * MARKED * 4);
    this.rows = new Array(MARKED).fill(null);
    this.next = 0;
    this.fresh = false;              // whether a mark has been made since they were last sent
    this.data = new Float32Array(CAR_ROW * ROWS);
    this.list = [];                  // everybody who is near enough, for the picture and for the shadows
    this.pool = [];
    this.frame = 0;
    this.time = null;
    this.stats = { cars: 0, seen: 0, moving: 0, tris: 0, draws: 0 };
    this.sent = [0, 1, 2, 3].map(() => ({ buffer: gl.createBuffer(), data: new Float32Array(CAR_ROW * 128), size: 0 }));
    this.dark = { vao: gl.createVertexArray(), buffer: gl.createBuffer(), data: new Float32Array(8 * 256) };
    gl.bindVertexArray(this.dark.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dark.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.dark.data.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 2; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16); gl.vertexAttribDivisor(i, 1); }
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.activeTexture(gl.TEXTURE0 + MARK_UNIT);
    this.markTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.markTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, MARKS, MARKED);
    plain(gl, gl.NEAREST, gl.NEAREST);
    gl.activeTexture(gl.TEXTURE0 + GLYPH_UNIT);
    this.glyphTex = letters(gl);
    gl.activeTexture(gl.TEXTURE0);
    // The coarse ones of every sort first, because a street without a car in it is wrong from the first moment.
    this.left = 0;
    this.queue = [];
    for (let level = LEVELS - 1; level >= 0; level--) for (const s of SORTS) { this.queue.push([s, level]); this.left++; }
    this.hand = null;
    if (!alone && typeof Worker === 'function') {
      try {
        this.hand = new Worker(new URL('./coachworker.js', import.meta.url), { type: 'module' });
        this.hand.onmessage = (e) => this.keep(e.data);
        this.hand.onerror = () => { this.hand = null; };
        for (const [name, level] of this.queue) this.hand.postMessage({ name, level });
      } catch { this.hand = null; }
    }
  }

  // --- the nets --------------------------------------------------------------

  keep({ name, level, corners, order, count }) {
    const all = this.nets.get(name);
    if (all[level]) return;
    const gl = this.gl, vao = gl.createVertexArray(), vbo = gl.createBuffer(), ibo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, corners, gl.STATIC_DRAW);
    for (let i = 0; i < 4 + CAR_ROW / 4; i++) { gl.enableVertexAttribArray(i); if (i > 3) gl.vertexAttribDivisor(i, 1); }
    gl.vertexAttribPointer(0, 3, gl.SHORT, true, COACH_CORNER, 0);
    gl.vertexAttribPointer(1, 1, gl.SHORT, false, COACH_CORNER, 6);
    gl.vertexAttribPointer(2, 4, gl.INT_2_10_10_10_REV, true, COACH_CORNER, 8);
    gl.vertexAttribPointer(3, 2, gl.SHORT, true, COACH_CORNER, 12);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, order, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    all[level] = { name, level, vao, count, who: [] };
    this.left--;
    if (!this.left && this.hand) { this.hand.terminate(); this.hand = null; }
  }

  /** Without anybody to make them: one a frame, whichever is next. */
  _stock() {
    if (this.hand || !this.left) return;
    while (this.queue.length) {
      const [name, level] = this.queue.shift();
      if (this.nets.get(name)[level]) continue;
      this.keep(coach(name, level));
      return;
    }
  }

  /** The net of that fineness or the nearest there is, a coarser one first. */
  _at(name, level) {
    const m = this.nets.get(name);
    for (let k = 0; k < LEVELS; k++) { const a = m[level + k] || m[level - k]; if (a) return a; }
    return null;
  }

  /** Whether a car can be drawn as one: there is some net of every sort. */
  get ready() {
    if (this._ready) return true;
    for (const m of this.nets.values()) if (!m.some(Boolean)) return false;
    return (this._ready = true);
  }

  // --- what each of them looks like ------------------------------------------

  /** What a car looks like and how it hangs on its springs, worked out once. */
  lookOf(car) {
    let k = this.looks.get(car);
    const d = carOf(car);
    if (k && k.d === d) return k;
    if (k) this.mend(car);
    k = {
      d, sort: d.sort, form: this.forms.get(d.sort), level: LEVELS - 1,
      // How it stands, what its wheels do, and the body over them.
      spin: d.seed * 7, steer: (d.rim - 0.5) * 0.7, stand: null, asked: 0, lean: [0, 0], y: null, out: [0, 0, 0], go: [0, 0, 0], awake: 0,
      // Where it was, for how it moves.
      spot: null, speed: 0, quick: 0, brake: 0, blink: 0, past: new Float32Array(8), stamp: -9,
      burnt: car.blown ? 1 : 0, glow: 0, row: -1, marked: 0,
    };
    this.looks.set(car, k);
    return k;
  }

  /**
   * How a thing on four wheels stands where it is: how high, how far its nose is
   * up and how far its right side is.
   */
  stand(form, x, z, yaw, base) {
    const c = Math.cos(yaw), s = Math.sin(yaw), wide = form[1] - 0.12;
    // A wheel does not hang over a hole or climb on what has been thrown there.
    const at = (lx, a) => clamp(this.ground(x + c * lx + s * a, z - s * lx + c * a), base - 0.35, base + 0.35);
    const fr = at(wide, form[4]), fl = at(-wide, form[4]), rr = at(wide, form[5]), rl = at(-wide, form[5]);
    const long = form[5] - form[4], front = (fr + fl) / 2, back = (rr + rl) / 2;
    return [front + (back - front) * -form[4] / long, Math.atan2(front - back, long), Math.atan2((fr + rr - fl - rl) / 2, 2 * wide)];
  }

  /**
   * Something has hit a car: a hole, or a dent that wide.
   * @param {object} car @param {number} side as in dents.js, 0 nose, 1 tail, 2 left, 3 right
   * @param {number} a where across it, or along the car for its sides @param {number} y how high
   * @param {number} size metres: under five centimetres it is a hole
   */
  mark(car, side, a, y, size) {
    const k = this.lookOf(car);
    if (k.row < 0) {
      let row = this.rows.indexOf(null);
      if (row < 0) { row = this.next; this.next = (this.next + 1) % MARKED; this.mend(this.rows[row]); }
      this.rows[row] = car; k.row = row; k.marked = 0;
    }
    const o = (k.row * MARKS + k.marked % MARKS) * 4;
    this.marks[o] = a; this.marks[o + 1] = y; this.marks[o + 2] = side; this.marks[o + 3] = size;
    k.marked++;
    this.fresh = true;
  }

  /** How a car is drawn against where the game has it: metres up, nose up, over. */
  stands(car) {
    const k = this.looks.get(car);
    return k ? [(k.stand ? k.stand[0] : k.y ?? car.y) - car.y, k.lean[0], k.lean[1]] : [0, 0, 0];
  }

  /** Takes the marks off it again. */
  mend(car) {
    const k = this.looks.get(car);
    if (!k || k.row < 0) return;
    this.rows[k.row] = null;
    this.marks.fill(0, k.row * MARKS * 4, (k.row + 1) * MARKS * 4);
    this.fresh = true;
    k.row = -1; k.marked = 0;
  }

  /** Everything as it was before anybody shot at it. */
  clear() {
    this.rows.fill(null);
    this.marks.fill(0);
    this.fresh = true;
    this.looks = new WeakMap();
  }

  // --- who is where ----------------------------------------------------------

  /**
   * Works out how every car near enough to be seen stands now.
   * @param {object[]} vehicles of the game, of which it takes the cars
   * @param {{position, frustum}} camera @param {number} time seconds of the world
   */
  update(vehicles, camera, time) {
    this._stock();
    const dt = this.time === null ? 0 : clamp(time - this.time, 0, 0.25), eye = camera.position, list = this.list, st = this.stats;
    this.time = time; this.frame++;
    list.length = 0;
    st.cars = st.seen = st.moving = 0;
    if (!this.ready) return;
    const far = this.reach[LEVELS - 1], far2 = far * far;
    for (const v of vehicles) if (v.alive && v.type === 'car') this._drive(v, eye, dt, far2);
    for (const car of this.parked()) {
      const dx = car.x - eye[0], dz = car.z - eye[2], d2 = dx * dx + dz * dz;
      if (d2 < far2) this._park(car, Math.sqrt(d2 + (car.y - eye[1]) * (car.y - eye[1])), dt);
    }
    st.cars = list.length;
    for (const e of list) {
      e.seen = camera.frustum.containsAabb(e.x - 2.7, e.y - 0.6, e.z - 2.7, e.x + 2.7, e.y + 2.4, e.z + 2.7);
      if (e.seen) { st.seen++; if (e.moves) st.moving++; }
      // A little further out than in, so that nobody changes back and forth.
      const k = e.k, r = this.reach;
      let level = 0;
      while (level < LEVELS - 1 && e.far >= r[level] * (k.level <= level ? 1.12 : 1)) level++;
      k.level = level;
    }
    if (this.fresh) {
      const gl = this.gl;
      this.fresh = false;
      gl.activeTexture(gl.TEXTURE0 + MARK_UNIT);
      gl.bindTexture(gl.TEXTURE_2D, this.markTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, MARKS, MARKED, gl.RGBA, gl.FLOAT, this.marks, 0);
      gl.activeTexture(gl.TEXTURE0);
    }
  }

  /** One more for this frame, as long as there is room for it. */
  _put(car, k, x, y, z, far, bits, burnt, glow) {
    const n = this.list.length;
    if (n >= ROWS) return;
    const e = this.pool[n] || (this.pool[n] = {});
    // The tyres burn off it, and it comes down on its rims and hangs on what the fire has left of its springs.
    const left = 1 - clamp((burnt - 0.6) / 0.35, 0, 1), form = k.form, d = this.data, o = n * CAR_ROW, p = k.d.paint, dent = car.dent;
    y -= (1 - left) * form[6] * 0.31;
    e.k = k; e.x = x; e.y = y; e.z = z; e.far = far; e.o = o; e.moves = (bits & CARRIES.MOVES) !== 0; e.off = !!car.airborne;
    this.list.push(e);
    if (k.d.taxi) bits |= CARRIES.TAXI;
    if (k.d.trim > 0.72) bits |= CARRIES.SKY;
    if (k.d.rim > 0.70) bits |= CARRIES.BLACKRIM;
    // What goes up may lose a wheel, and then it hangs over that corner.
    const lost = car.blown ? k.d.lost : -1, down = lost < 0 ? 0 : clamp((burnt - 0.5) / 0.4, 0, 1);
    if (lost >= 0) bits += LOST * (lost + 1);
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = -car.yaw;
    d[o + 4] = k.lean[0]; d[o + 5] = k.lean[1]; d[o + 6] = k.spin; d[o + 7] = k.steer;
    d[o + 8] = k.out[0] - clamp((burnt - 0.5) / 0.5, 0, 1) * 0.055; d[o + 9] = k.out[1] + (lost < 2 ? -0.021 : 0.021) * down; d[o + 10] = k.out[2] + (lost & 1 ? 0.038 : -0.038) * down; d[o + 11] = left;
    d[o + 12] = p.rgb[0]; d[o + 13] = p.rgb[1]; d[o + 14] = p.rgb[2]; d[o + 15] = p.flakes;
    d[o + 16] = k.d.seed; d[o + 17] = k.d.plate; d[o + 18] = k.row; d[o + 19] = bits;
    d[o + 20] = burnt; d[o + 21] = glow; d[o + 22] = (car.broke || 0) + (car.flat ? FLAT : 0); d[o + 23] = 0.10 + 0.75 * k.d.dirt;
    for (let i = 0; i < 4; i++) d[o + 24 + i] = dent ? dent[i] : 0;
    // Where it was a frame ago, if it was anywhere.
    const was = k.stamp === this.frame - 1;
    for (let i = 0; i < 8; i++) { d[o + 28 + i] = was ? k.past[i] : d[o + i]; k.past[i] = d[o + i]; }
    k.stamp = this.frame;
  }

  _park(car, far, dt) {
    const k = this.lookOf(car);
    if (far < STANDS && this.ground && (!k.stand || k.asked < this.frame)) {
      // Asked again now and then: the street under it may have been dug up, or was not known yet.
      k.stand = this.stand(k.form, car.x, car.z, car.yaw, car.y);
      k.asked = this.frame + 12 + (car.index || 0) % 7;
      k.lean[0] = k.stand[1]; k.lean[1] = k.stand[2];
    }
    // It rocks when it is hit, and comes to rest again.
    const hit = car.knock;
    if (hit) { for (let i = 0; i < 3; i++) k.go[i] += hit[i]; car.knock = null; k.awake = 2.5; }
    if (k.awake > 0) { k.awake -= dt; this._springs(k, 0, 0, dt); }
    // It catches fire and burns, and then it goes up, and is a shell.
    if (!car.dead) { k.burnt = 0; k.glow = 0; } else if (!car.blown) { k.burnt = Math.min(0.55, k.burnt + dt * 0.18); k.glow = 1; } else { k.burnt = Math.min(1, k.burnt + dt * 0.8); k.glow = Math.max(0, k.glow - dt * 0.05); }
    this._put(car, k, car.x, k.stand ? k.stand[0] : car.y, car.z, far, 0, k.burnt, k.glow);
  }

  _drive(v, eye, dt, far2) {
    const dx = v.x - eye[0], dz = v.z - eye[2], d2 = dx * dx + dz * dz;
    if (d2 > far2) return;
    const k = this.lookOf(v), form = k.form, far = Math.sqrt(d2 + (v.y - eye[1]) * (v.y - eye[1])), alive = v.health > 0;
    if (!k.spot) k.spot = [v.x, v.z, v.yaw];
    else if (dt > 0) {
      // How far it has come along its own nose is how far its wheels have turned.
      const went = -((v.x - k.spot[0]) * Math.sin(v.yaw) + (v.z - k.spot[1]) * Math.cos(v.yaw));
      if (Math.abs(went) < 6) {
        const speed = went / dt, turned = wrap(v.yaw - k.spot[2]) / dt;
        k.spin -= went / form[6];
        const want = Math.abs(speed) > 0.6 ? clamp(Math.atan(turned * (form[5] - form[4]) / speed), -0.6, 0.6) : k.steer;
        k.steer += (want - k.steer) * (1 - Math.exp(-dt * 9));
        k.quick += (clamp((speed - k.speed) / dt, -14, 14) - k.quick) * (1 - Math.exp(-dt * 7));
        k.speed = speed;
        // Its nose goes down when it brakes, and it leans out of a bend.
        this._springs(k, k.quick * 0.0042, -clamp(turned * speed, -9, 9) * 0.0050, dt);
        k.brake = (v.ai && v.ai.brake) || k.quick < -1.6 ? 0.25 : Math.max(0, k.brake - dt);
        k.blink = Math.abs(k.steer) > 0.16 && Math.abs(speed) > 1 ? Math.sign(k.steer) * 1.2 : Math.sign(k.blink) * Math.max(0, Math.abs(k.blink) - dt);
      }
      k.spot[0] = v.x; k.spot[1] = v.z; k.spot[2] = v.yaw;
    }
    if (v.airborne || !this.ground || far > STANDS) { k.lean[0] = v.pitch; k.lean[1] = v.roll; k.y = null; } else {
      const s = this.stand(form, v.x, v.z, v.yaw, v.y), soft = k.y === null ? 1 : 1 - Math.exp(-dt * 14);
      k.y = k.y === null ? s[0] : k.y + (s[0] - k.y) * soft;
      k.lean[0] += (s[1] - k.lean[0]) * soft; k.lean[1] += (s[2] - k.lean[1]) * soft;
    }
    let bits = CARRIES.MOVES;
    const t = v.traffic;
    // As in src/render/lights.js, which lights the street in front of it.
    if (alive && (v.occupied || v.ai || v.hostile || (t && !(t.stalled > 0) && !t.crashed))) bits |= CARRIES.LAMPS;
    if (alive && (v.occupied || t || (v.ai && !v.hacked))) bits |= CARRIES.DRIVER;
    if (alive && k.brake > 0) bits |= CARRIES.BRAKE;
    if (alive && k.blink) bits |= k.blink > 0 ? CARRIES.LEFT : CARRIES.RIGHT;
    this._put(v, k, v.x, k.y ?? v.y, v.z, far, bits, alive ? 0 : clamp(0.25 + (v.dying || 0) / 2.5, 0, 1), alive ? v.hitFlash || 0 : clamp(1.4 - (v.dying || 0) * 0.12, 0, 1));
  }

  /** The body on its springs: it goes where it is pushed, past that, and back. */
  _springs(k, nose, over, dt) {
    const n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n;
    for (let s = 0; s < n; s++) {
      for (let i = 0; i < 3; i++) {
        k.go[i] += (((i === 1 ? nose : i === 2 ? over : 0) - k.out[i]) * 130 - k.go[i] * 7.5) * h;
        k.out[i] = clamp(k.out[i] + k.go[i] * h, -0.12, 0.12);
      }
    }
  }

  // --- the card --------------------------------------------------------------

  /** Those of the list that somebody wants, each in the net they want it in, and one call for all of a kind. */
  _draw(prog, slot, pick) {
    let n = 0;
    for (const e of this.list) {
      const level = pick(e);
      if (level < 0) continue;
      const net = this._at(e.k.sort, level);
      if (net) { net.who.push(e.o); n++; }
    }
    if (!n) return 0;
    const gl = this.gl, s = this.sent[slot], from = this.data;
    if (s.data.length < n * CAR_ROW) s.data = new Float32Array(Math.ceil(n * 1.5) * CAR_ROW);
    // The fine ones first, which are the near ones and hide the rest.
    let at = 0;
    for (let level = 0; level < LEVELS; level++) {
      for (const m of this.nets.values()) {
        if (!m[level]) continue;
        for (const o of m[level].who) for (let i = 0; i < CAR_ROW; i++) s.data[at++] = from[o + i];
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, s.buffer);
    if (s.size < at * 4) { s.size = s.data.byteLength; gl.bufferData(gl.ARRAY_BUFFER, s.size, gl.DYNAMIC_DRAW); }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, s.data, 0, at);
    gl.activeTexture(gl.TEXTURE0 + MARK_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, this.markTex);
    if (!slot) { gl.activeTexture(gl.TEXTURE0 + GLYPH_UNIT); gl.bindTexture(gl.TEXTURE_2D, this.glyphTex); }
    gl.activeTexture(gl.TEXTURE0);
    prog.use();
    let draws = 0, first = 0;
    for (let level = 0; level < LEVELS; level++) {
      for (const [name, m] of this.nets) {
        const net = m[level], many = net ? net.who.length : 0;
        if (!many) continue;
        net.who.length = 0;
        prog.vec4v('uForm', this.forms.get(name));
        if (!slot) { prog.int('uNet', level); this.stats.tris += net.count / 3 * many; }
        gl.bindVertexArray(net.vao);
        for (let a = 0; a < CAR_ROW / 4; a++) gl.vertexAttribPointer(4 + a, 4, gl.FLOAT, false, CAR_ROW * 4, first * CAR_ROW * 4 + a * 16);
        gl.drawElementsInstanced(gl.TRIANGLES, net.count, gl.UNSIGNED_SHORT, 0, many);
        first += many;
        draws++;
      }
    }
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    return draws;
  }

  /** Whether one that moves is in the picture. */
  get inSight() { return this.stats.moving > 0; }

  draw(prog) {
    this.stats.tris = 0;
    return (this.stats.draws = this._draw(prog, 0, (e) => (e.seen ? e.k.level : -1)));
  }

  /**
   * The dark on the ground under every car in the picture, over whatever the
   * ground is and before the cars themselves.
   */
  darken(prog) {
    let n = 0;
    const d = this.dark.data;
    for (const e of this.list) {
      if (!e.seen || e.far > 110 || e.off) continue;
      if ((n + 1) * 8 > d.length) break;
      const o = n++ * 8, f = this.data, a = e.o, form = e.k.form;
      d[o] = e.x; d[o + 1] = e.y; d[o + 2] = e.z; d[o + 3] = f[a + 3];
      d[o + 4] = f[a + 4]; d[o + 5] = f[a + 5]; d[o + 6] = form[1]; d[o + 7] = form[0];
    }
    if (!n) return 0;
    const gl = this.gl;
    prog.use();
    gl.bindVertexArray(this.dark.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dark.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, d, 0, n * 8);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.ZERO, gl.SRC_COLOR, gl.ZERO, gl.SRC_ALPHA);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    gl.enable(gl.CULL_FACE);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
    return 1;
  }

  /**
   * Into a shadow map: everybody who stands where it is, seen or not.
   * @param {Float32Array} light the way into the map @param {number} which 0 the wide one, 1 the far one, 2 the one right round you
   */
  shade(prog, light, which) {
    if (!this.list.length) return 0;
    const wx = 1 + 2.8 * Math.hypot(light[0], light[4], light[8]), wy = 1 + 2.8 * Math.hypot(light[1], light[5], light[9]);
    prog.use().mat4('uLightViewProj', light);
    return this._draw(prog, which + 1, (e) => {
      if (Math.abs(light[0] * e.x + light[4] * (e.y + 0.7) + light[8] * e.z + light[12]) > wx || Math.abs(light[1] * e.x + light[5] * (e.y + 0.7) + light[9] * e.z + light[13]) > wy) return -1;
      return which === 2 ? Math.min(1, e.k.level) : which === 0 ? Math.max(2, e.k.level) : LEVELS - 1;
    });
  }
}

function plain(gl, small, large) {
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, small], [gl.TEXTURE_MAG_FILTER, large], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
}

/** The letters of the plates and of a taxi's sign, narrow and upright, drawn once into a small picture. */
function letters(gl) {
  const w = GLYPH_COLS * 64, h = GLYPH_ROWS * 102, t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  const pixels = new Uint8Array(w * h);
  const c = typeof document === 'undefined' ? null : document.createElement('canvas');
  if (c) { c.width = w; c.height = h; }
  const g = c && c.getContext('2d', { willReadFrequently: true });
  if (g) {
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.font = '700 118px "DIN 1451", "Bahnschrift", "Arial Narrow", "Liberation Sans Narrow", "Helvetica Neue", Arial, sans-serif';
    for (let i = 0; i < GLYPHS.length; i++) {
      const m = g.measureText(GLYPHS[i]), wide = m.width || 60, high = m.actualBoundingBoxAscent || 84;
      // As wide and as high as its field, whatever letters there are on this machine.
      g.save();
      g.translate((i % GLYPH_COLS) * 64 + 32, Math.floor(i / GLYPH_COLS) * 102 + 95);
      g.scale(Math.min(1.1, 54 / wide), 88 / high);
      g.fillText(GLYPHS[i], 0, 0);
      g.restore();
    }
    const got = g.getImageData(0, 0, w, h).data;
    for (let i = 0; i < pixels.length; i++) pixels[i] = got[i * 4 + 3];
  }
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texStorage2D(gl.TEXTURE_2D, 6, gl.R8, w, h);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RED, gl.UNSIGNED_BYTE, pixels);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  plain(gl, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR);
  return t;
}
