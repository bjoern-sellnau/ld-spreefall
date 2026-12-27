// Version 1 and version 2, and the way from one to the other.
//
// Both are on the same site, version 2 at its address and version 1 in v1/
// under it (tools/version1.mjs). This is what the two pages have in common: on
// the title both names with the one you are in marked, and a line in the pause.
//
// What goes along is where you are, which both write into the address while you
// play, and which game you are in. You arrive on its page with that place behind
// it, one click from going on. Settings, money and campaigns need not go along,
// because a browser keeps such things by the site and both of them read the same.

const OTHER = { 1: { is: 2, way: '../' }, 2: { is: 1, way: 'v1/' } };
const GAME = 'spreefall.switch';

/** A place as src/game/state.js writes it, and nothing else that may stand there. */
const place = (hash) => (/^#[-\d.,]+$/.test(hash) ? hash : '');

/**
 * @param {1|2} here which version one is in
 * @param {string} hash what the address has after it
 * @returns {string} the same place in the other one, seen from this page
 */
export function wayFrom(here, hash = '') { return OTHER[here].way + place(hash); }

/** Calls once the title is there to be clicked on, which is when it stops being hidden. */
export function onceShown(title, then) {
  if (!title.classList.contains('hidden')) { then(); return; }
  const eye = new MutationObserver(() => {
    if (title.classList.contains('hidden')) return;
    eye.disconnect();
    then();
  });
  eye.observe(title, { attributes: true, attributeFilter: ['class'] });
}

/**
 * Puts the way to the other version on this one's page.
 *
 * @param {1|2} here which version this is
 */
export function addSwitch(here) {
  const other = OTHER[here].is;
  // A browser that keeps nothing still switches, it only does not know the game.
  const kept = (what) => { try { return what(window.sessionStorage); } catch { return null; } };

  const names = document.createElement('nav');
  names.className = 'versions';
  names.lang = 'de';
  names.setAttribute('aria-label', 'Version wechseln');
  for (const v of [1, 2]) {
    const e = document.createElement(v === here ? 'span' : 'a');
    e.className = 'version';
    e.textContent = `Version ${v}`;
    if (v === here) {
      e.classList.add('on');
      e.setAttribute('aria-current', 'true');
    } else {
      e.id = 'otherversion';
      // Where one is may have changed since, so it is asked when it is wanted.
      const aim = () => { e.href = wayFrom(here, window.location.hash); };
      aim();
      for (const when of ['pointerdown', 'focus', 'click']) e.addEventListener(when, aim);
      e.addEventListener('click', () => kept((s) => s.removeItem(GAME)));
      // Enter on the title starts the game, whatever it is pressed on.
      e.addEventListener('keydown', (ev) => ev.stopPropagation());
    }
    names.append(e);
  }
  document.querySelector('#tpmain .playbuttons').after(names);

  const go = document.createElement('button');
  go.className = 'pitem';
  go.id = 'pauseversion';
  go.lang = 'de';
  go.textContent = `Zu Version ${other}`;
  go.addEventListener('click', () => {
    const on = document.querySelector('#pausemodes .pitem.on');
    kept((s) => s.setItem(GAME, on ? on.dataset.mode : ''));
    window.location.assign(wayFrom(here, window.location.hash));
  });
  (document.getElementById('pausegfx') || document.getElementById('pauseresume')).after(go);

  const game = kept((s) => { const g = s.getItem(GAME); s.removeItem(GAME); return g; });
  if (!game) return;
  onceShown(document.getElementById('title'), () => {
    const b = [...document.querySelectorAll('#tpmodes .mode')].find((x) => x.dataset.mode === game);
    if (b) b.click();
  });
}
