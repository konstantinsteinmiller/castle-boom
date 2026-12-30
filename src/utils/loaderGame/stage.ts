import type { Fight } from './fight'
import type { Foe } from './logic'

/**
 * The mini-game's stage and how the two move on it: no DOM, no GL, so that `loaderGame.test.ts` can walk through every moment and prove
 * that nothing ever leaves the picture. Lengths are the figures' metres, times seconds.
 */
/** The picture: its height, its width as a share of that (every place it is mounted in has the same shape), how high the feet stand in it. */
export const VIEW = 2.12
export const WIDE = 2
export const FEET = 0.095
/** The camera: how far off, how much it looks down, how far it sways round the two (and a little more with a hit). */
export const FAR = 8.2
export const PITCH = 0.15
export const SWAY = 0.13
export const JOLT = 0.07
/** The height the camera turns about. */
export const PIVOT = 0.7

export const HERO_X = -1.05
export const FOE_X = 1.2
/** The ink round a figure. */
export const LINE = 0.012

/** How big a tap's ball is, and a charged one: the mouth they come out of is 0.15 wide on either side. */
export const BALL = [0.135, 0.19] as const
/** The gunner's poses in his figure: the breath, then these. */
export const AIM = 3
export const BRACE = 4
export const KICK = [5, 6] as const
/** A foe's: the breath, then struck, doubled over, struck down. */
export const STRUCK = 3
export const BENT = 4
export const DOWN = 5

/** How soon the gun is laid; a tap's shot, a charged one (half as fast again) from the gun to the foe; how long a foe takes to go. */
export const RAISE = 0.08
export const FLY = [0.15, 0.1] as const
export const DYING = 0.62

/** The height a shot meets each of them at. */
export const HEART: Record<Foe, number> = { keep: 0.9, mage: 0.72, cannoneer: 0.72, king: 0.78 }

export const clamp = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v)
export const ease = (v: number): number => { const t = clamp(v); return t * t * (3 - 2 * t) }

/** A point of the stage as the picture shows it, in the same metres (the shader's own sum, for the flat shapes). */
export const project = (x: number, y: number, z: number, cam: number, shake: number): [number, number] => {
  const c = Math.cos(cam), s = Math.sin(cam), cp = Math.cos(PITCH), sp = Math.sin(PITCH)
  const x1 = x * c + z * s, z1 = z * c - x * s, y1 = y - PIVOT
  const mid = VIEW * (0.5 - FEET)
  const k = FAR / (FAR - (y1 * sp + z1 * cp))
  return [(x1 + shake) * k, (y1 * cp - z1 * sp + PIVOT - mid) * k + mid]
}

/** The idle breath: two of its three poses, and the way between them. */
export const breath = (t: number): [number, number, number] => { const p = (t / 0.67) % 3, i = Math.floor(p); return [i, (i + 1) % 3, ease(p - i)] }

/** What the gunner goes for now: a pose (-1: the breath), how fast (a share a second), and how far a shot has pushed gun and man back. */
export const heroAt = (f: Fight): { pose: number, rate: number, x: number } => {
  const since = f.t - f.shotAt, big = +f.shotBig
  const pose = since < 0.05 + big * 0.03 ? KICK[big]! : f.up <= 0 || (f.up < 1 && f.hold < 0 && !f.owed.length) ? -1 : f.hold >= 0 && f.t - f.hold > 0.14 ? BRACE : AIM
  return { pose, rate: pose === KICK[big] ? 70 : pose === AIM ? (since < 0.6 ? 14 : 30) : pose === BRACE ? 13 : 7, x: HERO_X - (since < 0.3 ? (0.05 + 0.05 * big) * Math.sin(clamp(since / 0.05) * 1.57) * (1 - ease((since - 0.05) / 0.25)) : 0) }
}

/** How far a foe is out of his breath: a pose, how much of it, and the one after it. A blow throws him back at once, doubles him over, lets him up again;
 *  the last one takes him off his feet. */
export const foePose = (f: Fight): { from: number, to: number, k: number, much: number } => {
  const hurt = f.t - f.hitAt, up = f.hitBig ? 0.75 : 0.5
  if (f.hp <= 0) return { from: STRUCK, to: DOWN, k: ease((f.t - f.deadAt - 0.03) / 0.2), much: ease((f.t - f.deadAt) / 0.05) }
  return { from: STRUCK, to: BENT, k: ease((hurt - 0.07) / 0.16), much: hurt < up ? Math.min(ease(hurt / 0.05), 1 - ease((hurt - up * 0.45) / (up * 0.55))) * (f.hitBig ? 1 : 0.8) : 0 }
}

/** The foe now: where, how big, thrown back by a hit, white from it, going. */
export const foeMove = (f: Fight): { x: number, y: number, size: number, lean: number, white: number, alpha: number, back: number } => {
  const hurt = f.t - f.hitAt, dead = f.t - f.deadAt
  const back = hurt < 0.35 ? (f.hitBig ? 1 : 0.6) * Math.sin(clamp(hurt / 0.06) * 1.57) * (1 - ease((hurt - 0.06) / 0.29)) : 0
  // It goes down where it stands: toppled over it would leave the picture.
  const fall = f.hp <= 0 ? ease(dead / 0.4) : 0
  return {
    x: FOE_X + back * 0.1, y: 0,
    size: (1 - (1 - clamp((f.t - f.bornAt) / 0.3)) ** 3) * (1 - fall * 0.45), lean: -back * (f.kind === 'keep' ? 0.13 : 0.04) - fall * (f.kind === 'keep' ? 0.3 : 0.1),
    white: hurt < 0.1 ? 1 - hurt / 0.1 : 0, alpha: f.hp <= 0 ? 1 - clamp((dead - 0.16) / 0.3) : 1, back
  }
}

/** The camera's turn and the shake of a hit. */
export const cameraAt = (f: Fight, back: number, calm: boolean): [number, number] => {
  const hurt = f.t - f.hitAt
  return calm ? [0, 0] : [Math.sin(f.t * 0.7) * SWAY + back * JOLT, hurt < 0.18 ? Math.sin(hurt * 90) * (1 - hurt / 0.18) * (f.hitBig ? 0.03 : 0.015) : 0]
}

/** A shot on its way (0 at the gun's mouth, where it was when it fired; 1 at the foe's heart, a little past it where nobody is left), and how much of it is there. */
export const shotAt = (f: Fight, s: { at: number, big: boolean, from: readonly [number, number, number] }, cam: number, shake: number): { x: number, y: number, turn: number, alpha: number } => {
  const k = (f.t - s.at) / FLY[+s.big]!
  const [x0, y0] = project(...s.from, cam, shake)
  const [x1, y1] = project(FOE_X - 0.2, HEART[f.kind], 0, cam, shake)
  return { x: x0 + (x1 - x0) * k, y: y0 + (y1 - y0) * k, turn: Math.atan2(y1 - y0, x1 - x0), alpha: k < 1 ? 1 : 1 - clamp((k - 1) / 0.35) }
}

/** The bricks and coins a beaten foe pops into: the `i`th of so many, `d` seconds after. */
export const BITS = 12
export const bitAt = (f: Fight, i: number, d: number): { x: number, y: number, turn: number, r: number } => {
  // (Its own dice: the same pop every time for the same foe.)
  const a = Math.sin((i + 1) * 12.9898 + f.n * 4.1) * 43758.5453, u = a - Math.floor(a)
  const way = (i / (BITS - 1) - 0.5) * 2
  return {
    x: FOE_X - 0.05 + way * (0.55 + u * 0.25) * (1 - (1 - clamp(d / DYING)) ** 2), y: Math.max(0, HEART[f.kind] + (1.5 + u * 0.9) * d - 4.6 * d * d),
    turn: u * 6 + way * d * 12, r: (0.07 + 0.035 * u) * (1 - ease((d - 0.46) / 0.16))
  }
}
