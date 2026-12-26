// The houses with columns before them, from the Gendarmenmarkt to the
// Museumsinsel, and the palace: the other half of landmarks.test.mjs.

import { examine, porch } from './stand.mjs';

examine('konzerthaus', { doors: 5, out: 11.1, fine: 24000, far: 1100, up: porch(48, 23.1, 5.2, 10) });
examine('franz_dom', { doors: 3, out: 1.5, fine: 25600, far: 3900, up: porch(40, 15.6, 1.8, 10) });
examine('deutscher_dom', { doors: 3, out: 1.4, fine: 25600, far: 3800, up: porch(35, 11.2, 1.8, 10) });
examine('neue_wache', { doors: 5, out: 1.6, fine: 4800, far: 680, up: porch(34, 7.9, 0.9, 7.5) });
examine('staatsoper', { doors: 10, out: 2.0, fine: 23000, far: 750, also: [18.5] });
examine('hedwig', { doors: 3, out: 1.6, fine: 12200, far: 2550, up: porch(50, 28.6, 0.6, 10) });
examine('altes_museum', { doors: 3, out: 8.1, fine: 24500, far: 1600, up: porch(46, 21.5, 3.6, 30) });
// Its stairs are folded: along the front to a landing at either end, back to the
// one in the middle, round the king on his horse, and on up to the columns.
const F = 29.9, folded = (k) => [[k * 5, F + 15.25], [k * 17.8, F + 15.25], [k * 17.8, F + 9.1], [k * 4.2, F + 9.1], [k * 2.2, F + 7.4], [k * 2.2, F - 3], [k * 9, F - 3], [-k * 9, F - 3]];
examine('nationalgalerie', { doors: 2, out: 0.8, fine: 26700, far: 1550, up: [-1, 1].flatMap((k) => [[folded(k).slice(0, 3), 3], [folded(k).slice(0, 5), 6], [folded(k), 10], [[...folded(k).slice(0, 6), ...folded(k).slice(0, 5).reverse()], 0]]) });
examine('bode', { doors: 3, out: 1.45, fine: 29500, far: 3200 });
examine('humboldt_forum', { doors: 7, out: 3.2, fine: 36500, far: 3350 });
// A slice of a cylinder: the middle of its box is out in the open.
examine('bahntower', { doors: 0, out: 0.01, fine: 130, far: 130, shut: false });
