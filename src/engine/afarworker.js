// Makes the lists for afar, one tile at a time, while the game goes on.
import { lists } from './afar.js';

self.onmessage = ({ data }) => {
  const { all, sizes } = lists(data.corners, data.i32 ? new Uint32Array(data.order) : new Uint16Array(data.order));
  self.postMessage({ index: data.index, turn: data.turn, all, sizes }, [all.buffer]);
};
