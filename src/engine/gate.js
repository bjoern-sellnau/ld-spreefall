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

export class FrameGate {
  /**
   * @param {WebGL2RenderingContext} gl
   * @param {number} [most] frames that may be under way
   */
  constructor(gl, most = 3) {
    this.gl = gl;
    this.most = most;
    this.waiting = [];
    this.answered = false;   // has any fence ever come down
    this.held = 0;           // callbacks let go by, for the debug panel
  }

  /** After the last draw call of a frame. */
  mark(now = performance.now()) {
    const { gl } = this;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) return;
    this.waiting.push({ sync, at: now });
    // Frames drawn by hand, as the checks do, are never asked for in full().
    if (this.waiting.length > 64) gl.deleteSync(this.waiting.shift().sync);
  }

  /** Whether the card has as much in front of it as it should have. */
  full(now = performance.now()) {
    const { gl, waiting } = this;
    while (waiting.length) {
      const state = gl.getSyncParameter(waiting[0].sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) break;
      // Done, or lost together with the context: gone either way.
      if (state === gl.SIGNALED) this.answered = true;
      gl.deleteSync(waiting.shift().sync);
    }
    if (waiting.length < this.most) return false;
    // A driver that never answers must not stop the game: a second for one
    // that has yet to answer at all, ten for one that has and may be slow.
    if (now - waiting[0].at > (this.answered ? 10000 : 1000)) {
      for (const w of waiting) gl.deleteSync(w.sync);
      waiting.length = 0;
      return false;
    }
    this.held++;
    return true;
  }
}
