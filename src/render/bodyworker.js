// Makes bodies, one at a time, in the order they were asked for.
import { body } from './bodies.js';

self.onmessage = (e) => {
  const made = body(e.data.name, e.data.level);
  self.postMessage(made, [made.corners, made.order.buffer]);
};
