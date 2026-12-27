// Makes weapons, one at a time, in the order they were asked for.
import { packed } from './held.js';

self.onmessage = (e) => {
  const made = packed(e.data);
  self.postMessage(made, [made.corners, made.order.buffer]);
};
