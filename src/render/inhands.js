// What is in your hands in this picture: the weapon as far through a reload,
// a shot or a blow as it is, the other pistol, the other fist, and a boot.
//
// Where a weapon is held and what moves on it comes from its model and from
// src/render/handling.js. Here it is asked for, once a picture, and what is
// the same for everything one can hold is put on top: the step of somebody
// walking, the lag of a turn, the kick of a shot, and putting it away.

import { heldAt } from './held.js';
import { Handling, WORKED, facing, seen } from './handling.js';
import { moveCurve } from '../game/melee.js';
import { MOVES } from '../game/arsenal.js';

/** The viewmodel's own lens, half of it, as a tangent. */
const LENS = Math.tan(55 / 360 * Math.PI);
/** How far a bow is drawn by somebody who shoots it lightly, and by somebody who does not. */
const PULL = { light: 0.72, medium: 0.88, strong: 1 };
/** Something swung for as long as this at most, in seconds, however seldom one can do it. */
const SWUNG = 0.6;

const share = (left, whole) => (left > 0 && whole > 0 ? 1 - left / whole : 1);
/** The same on the other side of the nose. */
const mirrored = (p) => ({ ...p, x: -p.x, yaw: -p.yaw, roll: -p.roll });

export class InHands {
  /** @param {{notes: (name: string) => object|null}} rack where the models hang */
  constructor(rack) {
    this.rack = rack;
    this.right = new Handling();
    this.left = new Handling();
    this.fired = [-1e9, -1e9];     // of two pistols, when each went off last
    this.out = false;              // the shield is in the air
    this.caught = -1e9;
    this.last = null;              // what was drawn, for whoever asks where its muzzle is
    this.suit = [0, 0, 0];         // whether one wears it, how hard it is, how far it hides one
  }

  /** One of two pistols has gone off. */
  shot(left, time) { this.fired[left ? 1 : 0] = time; }

  /**
   * @param {{weapon: object, name: string, flat: boolean, bow: string, state: object, time: number, dt: number, pitch: number,
   *   turned: number[], bob: number[], away: boolean, suit: {armor: boolean, cloak: boolean}|null}} now
   *   name is what it is drawn as, flat a bow held on its side,
   *   bow the model of whichever bow one has;
   *   time runs with the world and dt with the picture; pitch and turned are where one looks and how far that has
   *   gone since the last picture; bob is the step; away is a thrown shield that has not come back; suit is what
   *   it is doing, for somebody who wears one
   */
  pose({ weapon, name, flat = false, bow = 'bowTactic', state, time, dt, pitch = 0, turned = [0, 0], bob = [0, 0], away = false, suit = null }) {
    const spec = weapon.spec, model = flat ? name + 'Flat' : name, notes = this.rack.notes(model), { hip, aim: aimed } = heldAt(name, flat), w = WORKED[name] || {};
    this.rack.stock([model, 'boot', 'fists', ...Object.keys(weapon.carried).map((id) => (id === 'bow' ? bow : id))]);
    if (this.out && !away) this.caught = time;
    this.out = away;
    const every = weapon.every || spec.fireInterval, swinging = state.swingId === weapon.id ? share(state.swingT, state.swingDur) : 1;
    const s = {
      load: weapon.state === 2 ? Math.max(0, Math.min(1, 1 - weapon.reloadLeft / (spec.reloadTime * weapon.reloadScale))) : null,
      shot: weapon.sinceShot, every, ammo: weapon.ammo, magazine: spec.magazine, endless: weapon.infiniteAmmo,
      empty: weapon.ammo <= 0 && !weapon.infiniteAmmo, aim: weapon.aimBlend, pull: PULL[weapon.draw] ?? 1, spin: weapon.spin || 0,
      swing: name === 'shieldsaw' ? Math.min(1, (time - this.caught) / 0.4) : spec.swing ? swinging : Math.min(1, weapon.sinceShot / Math.min(every, SWUNG)),
      turn: (spec.swing ? state.swings : weapon.shotsFired) || 0, bash: share(state.bashT, MOVES.bash.seconds), rise: weapon.swapBlend, time,
      hip, aimed, down: [0, -Math.cos(pitch), Math.sin(pitch)], lag: [turned[0] * 1.2, -turned[1] * 1.2, 0],
    };
    // What every picture adds. A weight left behind by the turn keeps its own
    // orientation, so in the eye's terms it turns against the look.
    const { sway } = state, gone = weapon.holsterBlend, still = 1 - 0.7 * weapon.aimBlend;
    const add = (p, kick, muzzle) => ({
      x: p.x + bob[0] + sway.x * 0.30 + Math.sin(time * 0.83) * 0.0007 * still,
      y: p.y + bob[1] - sway.y * 0.26 - gone * 0.34 + Math.sin(time * 1.57) * 0.0012 * still,
      z: p.z + kick * 0.030,
      pitch: p.pitch + kick * 0.075 - sway.y * 0.5 - gone * 0.95,
      yaw: p.yaw - sway.x * 0.8,
      roll: p.roll + sway.x * 0.45 + gone * 0.5,
      muzzle: muzzle * (1 - gone), seed: state.muzzleSeed || 0, weapon: name, mesh: model,
    });
    const extras = [];
    let pose;
    if (weapon.id === 'fists') {
      // One punches while the other waits. Both are worked out as if they were
      // the right one.
      const how = state.punchHook ? 'hook' : 'jab', idle = { ...s, swing: 1 };
      pose = { ...add(this.right.step(state.punchHand ? how : 'fists', notes, state.punchHand ? s : idle, dt), 0, 0), moves: this.right.parts.m };
      extras.push({ ...add(mirrored(this.left.step(state.punchHand ? 'fists' : how, notes, state.punchHand ? idle : s, dt)), 0, 0), moves: this.left.parts.m, mirror: true });
    } else if (spec.akimbo) {
      const side = (h, k) => { const shot = time - this.fired[k]; return { p: h.step(name, notes, { ...s, shot }, dt), kick: Math.exp(-9 * shot) }; };
      const a = side(this.right, 0), b = side(this.left, 1), flash = state.muzzle;
      pose = { ...add(a.p, a.kick, state.akimboLeft ? 0 : flash), moves: this.right.parts.m };
      extras.push({ ...add(mirrored(b.p), b.kick, state.akimboLeft ? flash : 0), moves: this.left.parts.m, mirror: true });
    } else {
      pose = { ...add(this.right.step(name, notes, s, dt), weapon.kick, state.muzzle), moves: this.right.parts.m };
    }
    const k = moveCurve(state.kickT, MOVES.kick.seconds);
    if (k > 0) {
      // The weapon goes down and out of the way of the leg coming up.
      for (const p of [pose, ...extras]) { p.y -= 0.10 * k; p.x += (p.mirror ? -0.06 : 0.06) * k; }
      extras.push({ weapon: 'boot', mesh: 'boot', x: -0.03, y: -0.50 + 0.30 * k, z: -0.25 - 0.40 * k, pitch: -0.25 + 0.40 * k, yaw: 0.10, roll: 0, muzzle: 0 });
    }
    // Neither its hardness nor its cover comes all at once.
    this.suit[0] = suit ? 1 : 0;
    [suit && suit.armor && !suit.cloak, suit && suit.cloak].forEach((on, k) => { this.suit[k + 1] += Math.max(-3 * dt, Math.min(3 * dt, (on ? 1 : 0) - this.suit[k + 1])); });
    pose.suit = this.suit;
    pose.extras = extras;
    this.last = pose;
    return pose;
  }

  /**
   * Where the muzzle is that one sees, in the eye's terms and for a world seen
   * through its own lens, or null for something that has none.
   *
   * @param {number} side -1 for the left one of two
   * @param {number} fov of the world, radians from top to bottom
   */
  muzzle(side, fov) {
    const p = side < 0 && this.last ? this.last.extras.find((e) => e.mirror) : this.last, at = p && this.rack.flash(p.mesh);
    if (!at || at[2] < -10) return null;
    const v = seen(facing(p), p, [p.mirror ? -at[0] : at[0], at[1], at[2]]), k = Math.tan(fov / 2) / LENS;
    return v[2] < -0.05 ? [v[0] * k, v[1] * k, v[2]] : null;
  }
}
