import type { Fight } from './fight'
import type { Machine } from './logic'

/**
 * The mini-game's stage and how the two move on it: no DOM, no GL, so that `loaderGame.test.ts` can walk through every moment and prove
 * that nothing ever leaves the picture. Lengths are the figures' metres, times seconds.
 */
/** The picture: its height, its width as a share of that (every place it is mounted in has the same shape), how high the feet stand in it. */
export const VIEW = 2.12
export const WIDE = 2
export const FEET = 0.066
/** The camera: how far off, how much it looks down, how far it sways round the two (and a little more with a hit). */
export const FAR = 8.2
export const PITCH = 0.15
export const SWAY = 0.13
export const JOLT = 0.07
/** The height the camera turns about. */
export const PIVOT = 0.7

export const HERO_X = -1.12
export const MACHINE_X = 1
/** The ink round a figure. */
export const LINE = 0.012

/** What `tools/loader-figures/export.mjs` says of Flux's cannon: its mouth, raised, from where he stands. The test holds it to the figure. */
export const MUZZLE = [0.369, 0.725, 0.47] as const
/** Flux's poses in his figure: the breath, then these. */
export const AIM = 3
export const BRACE = 4
export const KICK = [5, 6] as const

/** The cannon's way up; a tap's shot, a charged one (half as fast again) from the cannon to the machine; how long a machine takes to go. */
export const RAISE = 0.08
export const FLY = [0.15, 0.1] as const
export const DYING = 0.62

/** The two that hover: how high; and the height a shot meets each of them at. */
export const LIFT: Partial<Record<Machine, number>> = { drone: 0.5, hornet: 0.55 }
export const HEART: Record<Machine, number> = { drone: 0.92, hardhat: 0.5, hornet: 0.88, mole: 0.55, guardroid: 0.85, golem: 0.95 }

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

/** What Flux goes for now: a pose (-1: the breath), how fast (a share a second), and how far a shot has pushed him back. */
export const heroAt = (f: Fight): { pose: number, rate: number, x: number } => {
  const since = f.t - f.shotAt, big = +f.shotBig
  const pose = since < 0.05 + big * 0.03 ? KICK[big]! : f.up <= 0 || (f.up < 1 && f.hold < 0 && !f.owed.length) ? -1 : f.hold >= 0 && f.t - f.hold > 0.14 ? BRACE : AIM
  return { pose, rate: pose === KICK[big] ? 70 : pose === AIM ? 32 : pose === BRACE ? 13 : 8, x: HERO_X - (since < 0.3 ? (0.05 + 0.05 * big) * Math.sin(clamp(since / 0.05) * 1.57) * (1 - ease((since - 0.05) / 0.25)) : 0) }
}

/** The machine now: where, how big, thrown back by a hit, white from it, going. */
export const machineMove = (f: Fight): { x: number, y: number, size: number, lean: number, white: number, alpha: number, back: number } => {
  const hurt = f.t - f.hitAt, dead = f.t - f.deadAt, lift = LIFT[f.kind]
  const back = hurt < 0.35 ? (f.hitBig ? 1 : 0.6) * Math.sin(clamp(hurt / 0.06) * 1.57) * (1 - ease((hurt - 0.06) / 0.29)) : 0
  // It goes down where it stands: toppled over it would leave the picture.
  const fall = f.hp <= 0 ? ease(dead / 0.4) : 0
  return {
    x: MACHINE_X + back * 0.1, y: lift ? (lift + Math.sin(f.t * 2.6) * 0.035) * (1 - fall * 0.5) : 0,
    size: (1 - (1 - clamp((f.t - f.bornAt) / 0.3)) ** 3) * (1 - fall * 0.45), lean: -back * 0.13 - fall * 0.3,
    white: hurt < 0.1 ? 1 - hurt / 0.1 : 0, alpha: f.hp <= 0 ? 1 - clamp((dead - 0.16) / 0.3) : 1, back
  }
}

/** The camera's turn and the shake of a hit. */
export const cameraAt = (f: Fight, back: number, calm: boolean): [number, number] => {
  const hurt = f.t - f.hitAt
  return calm ? [0, 0] : [Math.sin(f.t * 0.7) * SWAY + back * JOLT, hurt < 0.18 ? Math.sin(hurt * 90) * (1 - hurt / 0.18) * (f.hitBig ? 0.03 : 0.015) : 0]
}

/** A shot on its way (0 at the cannon, 1 at the machine's heart, a little past it where nobody is left), and how much of it is there. */
export const shotAt = (f: Fight, s: { at: number, big: boolean }, cam: number, shake: number): { x: number, y: number, turn: number, alpha: number } => {
  const k = (f.t - s.at) / FLY[+s.big]!
  const [x0, y0] = project(HERO_X + MUZZLE[0], MUZZLE[1], MUZZLE[2], cam, shake)
  const [x1, y1] = project(MACHINE_X - 0.2, HEART[f.kind], 0, cam, shake)
  return { x: x0 + (x1 - x0) * k, y: y0 + (y1 - y0) * k, turn: Math.atan2(y1 - y0, x1 - x0), alpha: k < 1 ? 1 : 1 - clamp((k - 1) / 0.35) }
}

/** The bolts and nuts a dead machine pops into: the `i`th of so many, `d` seconds after. */
export const BOLTS = 12
export const boltAt = (f: Fight, i: number, d: number): { x: number, y: number, turn: number, r: number } => {
  // (Its own dice: the same pop every time for the same machine.)
  const a = Math.sin((i + 1) * 12.9898 + f.n * 4.1) * 43758.5453, u = a - Math.floor(a)
  const way = (i / (BOLTS - 1) - 0.5) * 2
  return {
    x: MACHINE_X - 0.05 + way * (0.55 + u * 0.25) * (1 - (1 - clamp(d / DYING)) ** 2), y: Math.max(0, HEART[f.kind] + (1.5 + u * 0.9) * d - 4.6 * d * d),
    turn: u * 6 + way * d * 12, r: (0.07 + 0.035 * u) * (1 - ease((d - 0.46) / 0.16))
  }
}
