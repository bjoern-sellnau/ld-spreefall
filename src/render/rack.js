// Where the weapons hang: each is made when it is first wanted, by somebody
// who is not drawing the city at the time, and hangs there ready from then on.
//
// A rifle with two hands on it is twenty thousand corners and a sixth of a
// second of work, most of it the shade between its parts. Fifty of them on
// the way into the game would be half a minute of loading for things most
// rounds never see, and one in the middle of a frame is ten frames.

import { packed, HELD, HELD_CORNER } from './held.js';

/** Milliseconds one waits for a weapon before it is made on the spot, however long that takes. */
const PATIENCE = 4000;
/** And how long whoever makes them rests before the next one that nobody is waiting for. */
const REST = 300;

export class Rack {
  /** @param {WebGL2RenderingContext} gl @param {boolean} [alone] make them here and now, with nobody to help */
  constructor(gl, alone = false) {
    this.gl = gl;
    this.hung = new Map();
    this.asked = new Map();      // name to when
    this.done = -Infinity;       // when the last one came
    this.hand = null;
    if (!alone && typeof Worker === 'function') {
      try {
        this.hand = new Worker(new URL('./rackworker.js', import.meta.url), { type: 'module' });
        this.hand.onmessage = (e) => { if (!this.hung.has(e.data.name)) this._hang(e.data); };
        // Some browsers have workers and not this kind of them.
        this.hand.onerror = () => { this.hand = null; };
      } catch { this.hand = null; }
    }
  }

  /** The name it is made under. */
  static known(name) { return HELD[name] ? name : 'm16'; }

  /** Has it made, whenever there is time. */
  order(name) {
    const id = Rack.known(name);
    if (this.hung.has(id) || this.asked.has(id)) return;
    this.asked.set(id, performance.now());
    if (this.hand) this.hand.postMessage(id);
  }

  /**
   * Has the first of these made that is not there yet, unless there is work
   * already. Asked for in every picture, that fills the rack one after the
   * other, and whatever is wanted in the meantime waits for one at the most.
   * With a rest in between, because a telephone has other things to do.
   */
  stock(names) {
    if (!this.hand || this.asked.size || performance.now() - this.done < REST) return;
    for (const name of names) {
      const id = Rack.known(name);
      if (!this.hung.has(id)) { this.order(id); return; }
    }
  }

  /** What to draw for it, or null while it is still being made. */
  get(name) {
    const id = Rack.known(name), there = this.hung.get(id);
    if (there) return there;
    this.order(id);
    // Whoever makes them has never needed that long. Then nobody is there.
    if (this.hand && performance.now() - this.asked.get(id) < PATIENCE) return null;
    return this._hang(packed(id));
  }

  /** The places by which something is worked, or null while it is still being made. */
  notes(name) { const mesh = this.hung.get(Rack.known(name)); return mesh ? mesh.notes : null; }

  /** Where its muzzle is, or null. */
  flash(name) { const mesh = this.hung.get(Rack.known(name)); return mesh ? mesh.flash : null; }

  _hang({ name, corners, order, count, flash, notes }) {
    const gl = this.gl, vao = gl.createVertexArray(), vbo = gl.createBuffer(), ibo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, corners, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.SHORT, true, HELD_CORNER, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.INT_2_10_10_10_REV, true, HELD_CORNER, 8);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, false, HELD_CORNER, 12);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, order, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    const mesh = { vao, vbo, ibo, count, flash, notes, indexType: order instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT };
    this.hung.set(name, mesh);
    this.asked.delete(name);
    this.done = performance.now();
    return mesh;
  }

  dispose() {
    const gl = this.gl;
    if (this.hand) this.hand.terminate();
    for (const mesh of this.hung.values()) { gl.deleteVertexArray(mesh.vao); gl.deleteBuffer(mesh.vbo); gl.deleteBuffer(mesh.ibo); }
    this.hung.clear();
  }
}
