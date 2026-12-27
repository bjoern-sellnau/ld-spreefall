// What the page of version 1 loads before its own code; tools/version1.mjs puts
// the line there. Everything else on that page is as it was.

import { unzipping } from '../engine/zipped.js';
import { openNear } from '../engine/outlines.js';
import { addSwitch, onceShown } from './versions.js';

window.fetch = unzipping(window.fetch.bind(window));
addSwitch(1);
// It puts one down wherever the address says, and where version 2 has a square it
// may have a house.
onceShown(document.getElementById('title'), () => {
  const { world, player, teleport } = window.spreefall, at = openNear(world, player.x, player.z);
  if (at.x !== player.x || at.z !== player.z) teleport(at.x, at.z);
});
