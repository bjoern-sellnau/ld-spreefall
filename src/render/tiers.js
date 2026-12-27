// Which quality tier the game starts in, and when it gives one up again.
//
// Nothing here touches the page or the card, so the checks can read it. What
// goes in is what the browser says the card is called, whether there is a
// thumb instead of a mouse, and what the player chose last time; what comes
// out is a name from the list.

/** From the least to the most. low and medium are the first renderer. */
export const TIERS = ['low', 'medium', 'high', 'ultra'];

// Browsers without a card draw with the processor. That is a few frames a
// second in the lowest tier and none to speak of in the others.
const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render|\bwarp\b/i;

// Cards that have room for all of it at a full HD screen. Everything else,
// and everything a browser will not name, starts one lower and is not asked
// to try: a game that starts by stuttering has already lost.
const STRONG = new RegExp([
  String.raw`\bRTX\s?(A?\d{4}|\d{3,4})`,           // NVIDIA, Turing and later
  String.raw`\bGTX\s?(1070|1080|1660)`,
  String.raw`\bRadeon\b.*\bRX\s?(5[67]|6[6-9]|7[6-9]|90)\d{2}`,
  String.raw`\bArc(\(TM\))?\s?(A7|B5|B7)\d{2}`,
  String.raw`\bApple M\d+ (Pro|Max|Ultra)`,
].join('|'), 'i');

/**
 * @param {object} about
 * @param {string} [about.card] what the browser calls the card
 * @param {boolean} [about.touch] a phone or a tablet
 * @param {string} [about.phone] the tier a phone starts in
 * @param {string|null} [about.chosen] what the player picked, or null
 * @returns {string} one of TIERS
 */
export function startTier({ card = '', touch = false, phone = 'medium', chosen = null } = {}) {
  if (chosen && TIERS.includes(chosen)) return chosen;
  if (SOFTWARE.test(card)) return 'low';
  if (touch) return phone;
  return STRONG.test(card) ? 'ultra' : 'high';
}

/** How long a tier is watched before it is judged, in seconds, and in frames. */
export const JUDGE = { seconds: 3.2, frames: 20, last: 90 };

/**
 * What to do after a few seconds of real frames.
 *
 * By then the dynamic resolution has already given up what it can, so a
 * frame that still takes too long is a tier that is too much. Past two
 * frames of a sixty hertz screen it is far too much, and there is no sense in
 * stuttering through the one in between.
 *
 * @param {string} tier the one being drawn
 * @param {number} median milliseconds a frame
 * @returns {string} the one to draw from here on, the same one if all is well
 */
export function afterFrames(tier, median) {
  const i = Math.max(0, TIERS.indexOf(tier));
  if (median > 48) return TIERS[0];
  if (median > 27) return TIERS[Math.max(0, i - 2)];
  if (median > 18.5) return TIERS[Math.max(0, i - 1)];
  return tier;
}

/** The middle of the last frames, in milliseconds. */
export function medianMs(samples, last = JUDGE.last) {
  if (!samples.length) return 0;
  const sorted = samples.slice(-last).sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] * 1000;
}
