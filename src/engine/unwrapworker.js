// Unwraps districts, one at a time, while the game goes on.
import { opened } from './unwrap.js';

self.onmessage = async ({ data }) => {
  try {
    const buffer = await opened(data.bytes, data.plan);
    self.postMessage({ id: data.id, buffer }, [buffer]);
  } catch (e) {
    self.postMessage({ id: data.id, error: String(e && e.message || e) });
  }
};
