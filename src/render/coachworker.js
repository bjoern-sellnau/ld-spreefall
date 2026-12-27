// Makes the bodies of the cars, one at a time, in the order they were asked for.
import { coach } from './coach.js';

self.onmessage = (e) => {
  const made = coach(e.data.name, e.data.level);
  self.postMessage(made, [made.corners, made.order.buffer]);
};
