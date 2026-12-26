// How many finished frames may wait for the card before the game waits with
// them.
//
// The draw calls of a frame return long before the card has drawn it, and it
// is the browser's business to hold the next frame back until the card has
// caught up. It does, nearly always. Where it does not, nothing in the page
// notices: the frames keep coming, each keeps a copy of every buffer that was
// written for it, and what is on the screen is what was going on a while ago.
// Measured in Chromium with a card made of software and twenty buildings
// down: 443 frames waiting, the oldest of them for 62 seconds.
//
// So a fence goes behind every frame, and with three of them still standing
// the game lets a callback of the browser go by. The clock is not lost: the
// next frame is as long as the wait was, which is also how the dynamic
// resolution and the choice of the tier come to know how slow the card is.
//
// A driver that never answers must not stop the game, and at first it cannot
// be told from one that is busy: the first frame of a tier has all its programs
// to translate. So while nothing has come back a frame goes past the gate every
// second, after a third of a minute of that there is no gate, and with a card
// that has answered before it is one in ten seconds. No fence is forgotten over
// that. They were, once, and then three more frames were let in: a card that
// was more than a second behind had every fence taken away before it got to it,
// so it was never heard and the frames piled up for good.

/** Fences that are kept at once. A frame past that has none. */
const KEPT = 64;

export class FrameGate {
  /**
   * @param {WebGL2RenderingContext} gl
   * @param {number} [most] frames that may be under way
   */
  constructor(gl, most = 3) {
    this.gl = gl;
    this.most = most;
    this.waiting = [];       // the oldest first
    this.last = -Infinity;   // when a frame was last drawn
    this.answered = false;   // has any fence ever come down
    this.held = 0;           // callbacks let go by, for the debug panel
  }

  /** After the last draw call of a frame. */
  mark(now = performance.now()) {
    const { gl } = this;
    this.last = now;
    // Frames drawn by hand, as the checks do, are never asked for in full().
    if (this.waiting.length >= KEPT) return;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (sync) this.waiting.push({ sync, at: now });
  }

  /** Whether the card has as much in front of it as it should have. */
  full(now = performance.now()) {
    const { gl, waiting } = this;
    // The newest that is down takes all before it along, answered or not.
    for (let i = waiting.length - 1; i >= 0; i--) {
      const state = gl.getSyncParameter(waiting[i].sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) continue;
      // Done, or lost together with the context: gone either way.
      if (state === gl.SIGNALED) this.answered = true;
      for (const w of waiting.splice(0, i + 1)) gl.deleteSync(w.sync);
      break;
    }
    if (waiting.length < this.most) return false;
    if (now - this.last > (this.answered ? 10000 : 1000)) return false;
    if (!this.answered && now - waiting[0].at > 20000) return false;
    this.held++;
    return true;
  }
}
