// What the graphics page sets: which tier, what of it is left out, how finely
// the picture is drawn, and what of all that is still so the next time.
//
// Nothing here touches the page or the card, so the checks can read it. The
// page itself is src/ui/graphicspage.js, and what a switch does is up to the
// renderer, which has a field of the same name in `options`.

import { TIERS } from './tiers.js';

/** Under this name in the browser's own storage. */
export const KEY = 'spreefall.graphics';

/** What the page calls the tiers, and says of them. */
export const TIER_TEXT = {
  auto: ['Automatisch', 'Das Spiel misst die ersten Sekunden und nimmt die Stufe, die auf diesem Gerät flüssig läuft.'],
  low: ['Niedrig', 'Der einfache Renderer, in einem kleineren Bild gerechnet. Für ältere Rechner und Telefone.'],
  medium: ['Mittel', 'Der einfache Renderer mit glatten Kanten, mehr Lampen und mehr Bäumen.'],
  high: ['Hoch', 'Der neue Renderer: Wolken, Spiegelungen, Räume hinter den Fenstern, und jedes Feuer beleuchtet die Straße.'],
  ultra: ['Ultra', 'Dasselbe in voller Auflösung, mit mehr Gras, mehr Rauch und feineren Schatten. Für starke Grafikkarten.'],
};

/**
 * What can be left out.
 *
 * text: what the page calls it. more: what one should know before doing it.
 * from: the lowest tier that has any. has: whether a row of the quality table
 * does, which is asked and not worked out from the name, because a card that
 * cannot run the second renderer draws the upper tiers with the first.
 */
export const SWITCHES = [
  { id: 'shadows', text: 'Schatten', from: 'low', has: (q) => !!q.shadows },
  { id: 'smoke', text: 'Rauch und Staub', more: 'Feuer, Giftgas und Wirbelstürme bleiben immer zu sehen.', from: 'low', has: (q) => q.puffs > 0 },
  { id: 'bloom', text: 'Schein um helles Licht', from: 'medium', has: (q) => !!(q.next || q.bloom) },
  { id: 'clouds', text: 'Wolken', from: 'high', has: (q) => !!q.next },
  { id: 'reflections', text: 'Spiegelungen', from: 'high', has: (q) => !!q.next },
  { id: 'shafts', text: 'Lichtstrahlen im Dunst', from: 'high', has: (q) => !!q.next },
  { id: 'occlusion', text: 'Dunkle Ecken und Fugen', from: 'high', has: (q) => !!q.next },
  { id: 'bounce', text: 'Licht, das Wände zurückwerfen', from: 'high', has: (q) => !!q.next },
  { id: 'grass', text: 'Gras', from: 'high', has: (q) => !!q.next },
  { id: 'grain', text: 'Filmkorn und Linse', from: 'high', has: (q) => !!q.next },
];

/** How small the picture may be drawn before it is blown up to the screen. */
export const FINENESS = { least: 0.5, most: 1 };

/** How long a tier that was measured counts, in milliseconds: two weeks. */
export const KEEP = 14 * 86400e3;

export class Graphics {
  /** @param {Storage|null} [storage] where it is kept, or null for nowhere */
  constructor(storage = null) {
    this.storage = storage;
    /** The tier somebody has picked, or null to have it measured. */
    this.tier = null;
    /** What the measuring came to the last time: {tier, card, at}. */
    this.found = null;
    /** What has been switched off. */
    this.off = new Set();
    this.fineness = 1;
    /** Whether the picture may be drawn smaller for a while when it gets too much. */
    this.adapt = true;
    this.load();
  }

  load() {
    let kept = null;
    try { kept = JSON.parse(this.storage.getItem(KEY)); } catch { /* none, or not ours */ }
    if (!kept || typeof kept !== 'object') return;
    if (TIERS.includes(kept.tier)) this.tier = kept.tier;
    const f = kept.found;
    if (f && TIERS.includes(f.tier) && typeof f.card === 'string' && Number.isFinite(f.at)) this.found = { tier: f.tier, card: f.card, at: f.at };
    if (Array.isArray(kept.off)) this.off = new Set(kept.off.filter((id) => SWITCHES.some((s) => s.id === id)));
    if (Number.isFinite(kept.fineness)) this.fineness = Math.min(FINENESS.most, Math.max(FINENESS.least, kept.fineness));
    if (typeof kept.adapt === 'boolean') this.adapt = kept.adapt;
  }

  save() {
    const { tier, found, fineness, adapt } = this;
    try {
      this.storage.setItem(KEY, JSON.stringify({ tier, found, off: [...this.off], fineness, adapt }));
    } catch { /* nowhere to keep it: then it is so until the page is closed */ }
  }

  /**
   * The tier to start in, if it is known already: the one that was picked, or
   * the one this very card was measured to manage not long ago, so that the
   * game does not stutter through the first seconds of every visit. Not for
   * ever: a machine can have had a bad day.
   *
   * @param {string} card what the browser calls the card
   * @returns {string|null}
   */
  known(card, now = Date.now()) {
    if (this.tier) return this.tier;
    const f = this.found, age = f ? now - f.at : 0;
    return f && f.card === card && age >= 0 && age < KEEP ? f.tier : null;
  }

  /** The first seconds have shown which one it is. */
  measured(tier, card, now = Date.now()) {
    // The day it was first found, or it would never be looked at again.
    if (this.known(card, now) === tier) return;
    this.found = { tier, card, at: now };
    this.save();
  }

  /** Picked by hand, or null to have it measured again. */
  pick(tier) {
    this.tier = tier;
    if (!tier) this.found = null;
    this.save();
  }

  /** Switches one of them on or off. */
  set(id, on) {
    if (on) this.off.delete(id); else this.off.add(id);
    this.save();
  }

  /** As it came, but for the tier that was measured. */
  reset() {
    this.tier = null; this.off.clear(); this.fineness = 1; this.adapt = true;
    this.save();
  }

  /** Tells a renderer. Which tier it draws in is not said here, because that can be measured. */
  tell(renderer) {
    for (const { id } of SWITCHES) renderer.options[id] = !this.off.has(id);
    renderer.fineness = this.fineness;
    renderer.dynamicEnabled = this.adapt;
  }
}
