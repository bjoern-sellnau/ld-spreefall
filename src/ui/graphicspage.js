// The graphics page: the tiers, the resolution and the switches, down the left
// edge of the screen, where the menu it is opened from was, and beside it the
// city as it is drawn at that moment, so that what a switch does can be seen
// and does not have to be believed.
//
// What it sets is in src/render/graphics.js. This file only shows it, and says
// when something has been changed.

import { FINENESS, SWITCHES, TIER_TEXT } from '../render/graphics.js';
import { TIERS } from '../render/tiers.js';

/** One element with what it says and what it is called. */
function make(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export class GraphicsPage {
  /**
   * @param {HTMLElement} root the element the page lies in
   * @param {import('../render/graphics.js').Graphics} graphics
   * @param {object} on
   * @param {(tier: string|null) => void} on.tier one was picked, null to have it measured
   * @param {() => void} on.change anything else was changed
   * @param {() => void} on.close it has been closed
   * @param {() => {tier:string, q:object, nextFailed:boolean, width:number, height:number, wide:number, high:number, fps:number}} on.now
   *   what is being drawn at the moment, and how fast
   */
  constructor(root, graphics, on) {
    this.root = root;
    this.graphics = graphics;
    this.on = on;
    this.open = false;
    const bar = make('div', 'gfxbar');
    bar.append(make('h2', 'gfxname', 'Grafik'));

    this.tiers = make('div', 'gfxtiers');
    this.tiers.setAttribute('role', 'radiogroup');
    this.tiers.setAttribute('aria-label', 'Stufe');
    for (const t of ['auto', ...TIERS]) {
      const b = make('button', 'gfxtier', TIER_TEXT[t][0]);
      b.type = 'button';
      b.dataset.tier = t;
      b.setAttribute('role', 'radio');
      b.addEventListener('click', () => { on.tier(t === 'auto' ? null : t); this.show(); });
      this.tiers.append(b);
    }
    this.note = make('p', 'gfxnote');
    bar.append(this.tiers, this.note);

    bar.append(make('h3', 'gfxhead', 'Auflösung'));
    const fine = make('label', 'gfxrow wide');
    this.fine = make('input');
    Object.assign(this.fine, { type: 'range', min: FINENESS.least * 100, max: FINENESS.most * 100, step: 5 });
    this.fine.setAttribute('aria-label', 'Auflösung in Prozent dessen, was die Stufe vorsieht');
    this.fineSays = make('b');
    this.fine.addEventListener('input', () => {
      graphics.fineness = Number(this.fine.value) / 100;
      graphics.save();
      on.change();
      this.show();
    });
    fine.append(this.fine, this.fineSays);
    this.adapt = this._switch('Kleiner rechnen, wenn es stockt', '', (yes) => { graphics.adapt = yes; graphics.save(); });
    bar.append(fine, this.adapt.row);

    bar.append(make('h3', 'gfxhead', 'Was gezeichnet wird'));
    this.switches = new Map();
    for (const s of SWITCHES) {
      const row = this._switch(s.text, s.more || '', (yes) => graphics.set(s.id, yes));
      row.box.dataset.option = s.id;
      this.switches.set(s.id, row);
      bar.append(row.row);
    }

    this.line = make('p', 'gfxline');
    const foot = make('div', 'gfxfoot');
    const reset = make('button', 'gfxbutton', 'Zurücksetzen'), back = make('button', 'gfxbutton main', 'Zurück');
    reset.type = back.type = 'button';
    reset.id = 'gfxreset'; back.id = 'gfxback';
    reset.addEventListener('click', () => { graphics.reset(); on.change(); on.tier(null); this.show(); });
    back.addEventListener('click', () => this.hide());
    foot.append(this.line, reset, back);
    root.append(bar, foot);
    // A click beside it is a click back.
    root.addEventListener('click', (ev) => { if (ev.target === root) this.hide(); });
  }

  /** A row with a box to tick. */
  _switch(text, more, changed) {
    const row = make('label', 'gfxrow'), says = make('span', '', text), box = make('input'), from = make('i');
    if (more) says.append(make('small', '', more));
    box.type = 'checkbox';
    box.addEventListener('change', () => { changed(box.checked); this.on.change(); this.show(); });
    row.append(says, from, box);
    return { row, box, from };
  }

  /** Everything as it is at the moment. */
  show() {
    const g = this.graphics, now = this.on.now(), picked = g.tier || 'auto';
    for (const b of this.tiers.children) {
      const it = b.dataset.tier === picked;
      b.classList.toggle('on', it);
      b.setAttribute('aria-checked', String(it));
      // With the tier measured, the one it came to is marked too.
      b.classList.toggle('now', !it && b.dataset.tier === now.tier);
    }
    const plain = now.nextFailed && TIERS.indexOf(now.tier) >= TIERS.indexOf('high');
    this.note.textContent = plain
      ? 'Der neue Renderer läuft auf diesem Gerät nicht. Hier zeichnet der einfache, so gut er kann.'
      : TIER_TEXT[picked][1] + (picked === 'auto' ? ` Im Augenblick: ${TIER_TEXT[now.tier][0]}.` : '');
    this.fine.value = String(Math.round(g.fineness * 100));
    this.fineSays.textContent = `${Math.round(g.fineness * 100)} %`;
    this.adapt.box.checked = g.adapt;
    for (const s of SWITCHES) {
      const { row, box, from } = this.switches.get(s.id), has = s.has(now.q);
      box.checked = has && !g.off.has(s.id);
      box.disabled = !has;
      row.classList.toggle('without', !has);
      from.textContent = has ? '' : plain ? 'hier nicht' : `ab ${TIER_TEXT[s.from][0]}`;
    }
    this.tick();
  }

  /** What it costs, a few times a second while the page is open. */
  tick() {
    if (!this.open) return;
    const { fps, width, height, wide, high } = this.on.now();
    const speed = fps >= 10 ? Math.round(fps) : fps.toFixed(1).replace('.', ',');
    this.line.textContent = `${speed} Bilder pro Sekunde, gerechnet mit ${width} mal ${height}`
      + (width === wide && height === high ? ' Punkten' : ` Punkten, gezeigt mit ${wide} mal ${high}`);
  }

  enter() {
    if (this.open) return;
    this.open = true;
    this.root.classList.remove('hidden');
    document.body.classList.add('gfxup');
    this.show();
    this._clock = setInterval(() => this.tick(), 400);
  }

  hide() {
    if (!this.open) return;
    this.open = false;
    clearInterval(this._clock);
    this.root.classList.add('hidden');
    document.body.classList.remove('gfxup');
    this.on.close();
  }
}
