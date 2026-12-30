/**
 * ─── How people move ─────────────────────────────────────────────────────────
 *
 * Every move is a few poses in time, written the way one would act them: weight
 * first, then the chest, then the hands. Units are the figure's own metres (it is
 * 1.29 tall); hands are placed from the middle of the belt (shoulders at x ±0.225,
 * y 0.325, an arm reaches 0.26), x is out from the body on either side, feet on
 * the ground. Angles in radians; +x leans forward, +y turns to the figure's R side.
 */

/** [x, y, z, a, b, c, elbow out]: a b c turn the L hand; for the R hand they are the way what it holds points. */
type Hand = readonly [number, number, number, number?, number?, number?, number?]
/** [x, lift, z, toes out, tip] */
type Foot = readonly [number, number, number, number?, number?]
type V3 = readonly [number, number, number]

export interface Pose {
  /** The hips' shift, and turn. */
  hips?: V3
  hipsR?: V3
  chest?: V3
  head?: V3
  R?: Hand
  L?: Hand
  footR?: Foot
  footL?: Foot
  /** Raised (+) or drawn together (-). */
  brow?: number
  /** Open: 0..1. */
  mouth?: number
}

export const CHANNELS = [
  'hx', 'hy', 'hz', 'hrx', 'hry', 'hrz', 'trx', 'try', 'trz', 'nrx', 'nry', 'nrz',
  'Rx', 'Ry', 'Rz', 'Rrx', 'Rry', 'Rrz', 'Rel', 'Lx', 'Ly', 'Lz', 'Lrx', 'Lry', 'Lrz', 'Lel',
  'RFx', 'RFy', 'RFz', 'RFw', 'RFp', 'LFx', 'LFy', 'LFz', 'LFw', 'LFp', 'brow', 'mouth'
] as const
export type Channel = typeof CHANNELS[number]
export const CH = Object.fromEntries(CHANNELS.map((c, n) => [c, n])) as Record<Channel, number>

/** How much sooner (+) a part of the body moves than the pose says: hips, then chest, then hands. */
export const LEAD: readonly number[] = CHANNELS.map(c =>
  /^h/.test(c) ? 0.03 : /^t/.test(c) ? 0 : /^n/.test(c) ? 0.02 : /^[RL]r/.test(c) ? -0.07 : /^[RL](x|y|z|el)$/.test(c) ? -0.045 : 0)

export interface Key { readonly t: number; readonly v: Float32Array }
export interface Move { readonly name: string; readonly dur: number; readonly loop: boolean; readonly keys: readonly Key[] }

/** Easy on both feet: what every pose is a change of. */
export const STAND: Required<Pose> = {
  hips: [0, -0.012, 0], hipsR: [0, 0, 0], chest: [0.02, 0, 0], head: [0, 0, 0],
  R: [0.31, 0.075, 0.05, 0, 0, 0, 0], L: [0.31, 0.075, 0.04, -0.15, 0, 0, 0],
  footR: [0.12, 0, 0.02, 0.3, 0], footL: [0.12, 0, -0.02, 0.3, 0], brow: 0, mouth: 0
}

const flat = (p: Pose, over: Required<Pose>): Float32Array => {
  const v = new Float32Array(CHANNELS.length)
  const w = (at: number, a: readonly (number | undefined)[], n: number, d: readonly (number | undefined)[]) => {
    for (let k = 0; k < n; k++) v[at + k] = a[k] ?? d[k] ?? 0
  }
  w(CH.hx, p.hips ?? over.hips, 3, over.hips)
  w(CH.hrx, p.hipsR ?? over.hipsR, 3, over.hipsR)
  w(CH.trx, p.chest ?? over.chest, 3, over.chest)
  w(CH.nrx, p.head ?? over.head, 3, over.head)
  w(CH.Rx, p.R ?? over.R, 7, over.R)
  w(CH.Lx, p.L ?? over.L, 7, over.L)
  w(CH.RFx, p.footR ?? over.footR, 5, over.footR)
  w(CH.LFx, p.footL ?? over.footL, 5, over.footL)
  v[CH.brow] = p.brow ?? over.brow
  v[CH.mouth] = p.mouth ?? over.mouth
  return v
}

/** `base`: what the poses leave unsaid. A loop ends where it began. */
const move = (name: string, loop: boolean, base: Pose, keys: readonly (readonly [number, Pose])[]): Move => {
  const over = { ...STAND, ...base } as Required<Pose>
  const list = keys.map(([t, p]) => ({ t, v: flat(p, over) }))
  if (loop) list.push({ t: list.pop()!.t, v: list[0]!.v })
  return { name, dur: list[list.length - 1]!.t, loop, keys: list }
}

// ─── Held poses the moves share ──────────────────────────────────────────────

/** The linstock stood upright on the ground, the hand round its shaft. */
const STAFF: Hand = [0.33, 0.2, 0.15, 0.08, 1, 0.12, 0.1]
const ON_HIP: Hand = [0.285, 0.1, 0.045, 0.2, 0.6, -0.5, 0.75]
const R_HIP: Hand = [0.285, 0.1, 0.045, 0, 0, 0, 0.75]
const GUNNER: Pose = { R: STAFF, L: [0.31, 0.075, 0.04], chest: [0.02, 0, 0] }

export const MOVES = {
  /** Weight from one leg to the other, a hand on the hip, eyes on the castle. */
  gunnerIdle: move('gunnerIdle', true, GUNNER, [
    [0, { hips: [0.022, -0.014, 0], hipsR: [0, 0.05, 0.05], chest: [0.02, -0.04, -0.07], head: [0, -0.05, 0.03], L: ON_HIP }],
    [1.5, { hips: [0.027, -0.018, 0.003], hipsR: [0, 0.07, 0.06], chest: [0.03, -0.1, -0.08], head: [0.03, -0.35, 0.03], L: ON_HIP }],
    [2.7, { hips: [0.024, -0.016, 0], hipsR: [0, 0.05, 0.05], chest: [0.02, 0.02, -0.07], head: [-0.04, 0.2, 0], L: ON_HIP }],
    [3.6, { hips: [0, -0.024, 0.004], hipsR: [0.02, 0, 0], chest: [0.05, 0, 0], head: [0.06, 0.05, 0], L: [0.31, 0.09, 0.07], footL: [0.12, 0.012, 0, 0.3, 0.15] }],
    [4.4, { hips: [-0.028, -0.014, 0], hipsR: [0, -0.05, -0.055], chest: [0.02, 0.05, 0.075], head: [0, 0.05, -0.03], L: [0.3, 0.075, 0.06], footL: [0.13, 0, 0.035, 0.36] }],
    [6.2, { hips: [-0.03, -0.018, 0.004], hipsR: [0, -0.07, -0.06], chest: [0.03, 0.1, 0.08], head: [0.02, 0.32, -0.04], L: [0.29, 0.08, 0.07], footL: [0.13, 0, 0.035, 0.36] }],
    [7.3, { hips: [0, -0.024, 0], hipsR: [0.02, 0, 0], chest: [0.04, 0, 0], head: [0.05, 0, 0], L: [0.32, 0.09, 0.05], footL: [0.12, 0.014, 0.01, 0.3, 0.18] }],
    [8.4, {}]
  ]),
  /** A hand over the eyes: what is left of it over there? */
  gunnerPeer: move('gunnerPeer', false, GUNNER, [
    [0, {}],
    [0.45, { hips: [0.01, -0.03, 0.01], chest: [0.12, 0, 0], L: [0.24, 0.3, 0.16, -0.4, 0, 0, 0.5] }],
    [0.8, { hips: [0.012, -0.022, 0.03], chest: [0.16, 0.12, 0], head: [-0.08, -0.05, 0.05], L: [0.12, 0.53, 0.16, -0.7, 0.3, 1.1, 0.9], footL: [0.12, 0, 0.07, 0.2] }],
    [1.7, { hips: [0.014, -0.024, 0.034], chest: [0.18, 0.2, 0], head: [-0.1, 0.16, 0.05], L: [0.12, 0.53, 0.16, -0.7, 0.3, 1.1, 0.9], footL: [0.12, 0, 0.07, 0.2] }],
    [2.5, { hips: [0.012, -0.022, 0.03], chest: [0.16, 0.06, 0], head: [-0.06, -0.12, 0.03], L: [0.12, 0.53, 0.16, -0.7, 0.3, 1.1, 0.9], footL: [0.12, 0, 0.07, 0.2] }],
    [3.1, { hips: [0, -0.02, 0.01], chest: [0.04, 0, 0], L: [0.3, 0.16, 0.1, -0.2], footL: [0.12, 0.012, 0.03, 0.3, 0.1] }],
    [3.5, {}]
  ]),
  /** Bent to the barrel, one eye shut, the free hand on the breech. */
  gunnerAim: move('gunnerAim', true, GUNNER, [
    [0, { hips: [-0.03, -0.05, -0.02], hipsR: [0.18, -0.3, 0], chest: [0.34, 0.12, -0.04], head: [-0.34, 0.14, 0.12], L: [0.12, 0.17, 0.27, -0.9, 0, 0, 0.35], footL: [0.12, 0, 0.12, 0.05], footR: [0.13, 0, -0.1, 0.6] }],
    [1.6, { hips: [-0.026, -0.056, -0.014], hipsR: [0.2, -0.32, 0], chest: [0.37, 0.14, -0.05], head: [-0.36, 0.13, 0.15], L: [0.12, 0.17, 0.27, -0.9, 0, 0, 0.35], footL: [0.12, 0, 0.12, 0.05], footR: [0.13, 0, -0.1, 0.6] }],
    [3.2, {}]
  ]),
  /** The volley: a lunge to the touch hole, five times fire, and off it. */
  gunnerFire: move('gunnerFire', false, GUNNER, [
    [0, { hips: [-0.02, -0.04, -0.03], hipsR: [0.1, -0.3, 0], chest: [0.1, 0.3, 0], head: [-0.1, 0.05, 0], R: [0.34, 0.42, -0.02, 0.1, 0.8, -0.6, 0.4], L: [0.2, 0.16, 0.2, -0.5, 0, 0, 0.4], footL: [0.12, 0, 0.12, 0.05], footR: [0.14, 0, -0.12, 0.6], brow: -1 }],
    [0.2, { hips: [0.01, -0.075, 0.05], hipsR: [0.22, 0.12, 0], chest: [0.36, -0.3, 0], head: [-0.4, 0.3, 0], R: [0.17, 0.24, 0.26, -0.35, -0.45, 0.85, 0.4], L: [0.33, 0.22, 0, -0.4, 0, 0, 0.8], footL: [0.12, 0, 0.15, 0.05], footR: [0.14, 0.004, -0.13, 0.6, 0.35], brow: -1, mouth: 0.8 }],
    [1.25, { hips: [0.01, -0.07, 0.045], hipsR: [0.2, 0.12, 0], chest: [0.33, -0.3, 0], head: [-0.38, 0.3, 0.04], R: [0.17, 0.25, 0.25, -0.35, -0.45, 0.85, 0.4], L: [0.34, 0.26, -0.02, -0.4, 0, 0, 0.8], footL: [0.12, 0, 0.15, 0.05], footR: [0.14, 0.004, -0.13, 0.6, 0.35], brow: -1, mouth: 0.8 }],
    [1.6, { hips: [0, -0.03, -0.04], hipsR: [-0.02, 0.05, 0], chest: [-0.06, 0, 0], head: [0.02, 0, 0], R: [0.35, 0.3, 0.1, 0.1, 0.7, 0.6, 0.3], L: [0.3, 0.2, 0.12], footL: [0.12, 0.02, 0.06, 0.2, -0.1], footR: [0.13, 0, -0.08, 0.5] }],
    [2.1, {}]
  ]),
  /** Both fists up, a hop, and another. */
  cheer: move('cheer', true, {}, [
    [0, { hips: [0, -0.07, 0], chest: [0.18, 0, 0], head: [-0.1, 0, 0], R: [0.3, 0.22, 0.14, 0, 0.9, 0.4, 0.3], L: [0.3, 0.22, 0.14, -0.8, 0, 0, 0.3], brow: 0.6, mouth: 0.3 }],
    [0.24, { hips: [0, 0.055, 0], chest: [-0.14, 0, 0], head: [-0.25, 0, 0], R: [0.3, 0.6, 0.03, 0.1, 1, -0.1, 0.3], L: [0.28, 0.58, 0.02, -2.6, 0, 0, 0.3], footR: [0.12, 0.05, 0, 0.3, 0.5], footL: [0.12, 0.05, 0, 0.3, 0.5], brow: 1, mouth: 1 }],
    [0.46, { hips: [0, -0.05, 0], chest: [0.06, 0.1, 0], head: [-0.15, 0, 0], R: [0.32, 0.5, 0.08, 0.2, 0.9, 0.4, 0.4], L: [0.32, 0.42, 0.1, -1.6, 0, 0, 0.4], brow: 1, mouth: 0.8 }],
    [0.72, { hips: [0.02, -0.01, 0], hipsR: [0, 0.12, 0.06], chest: [-0.06, 0.14, -0.08], head: [-0.2, -0.1, 0], R: [0.3, 0.6, 0.02, 0.1, 1, 0, 0.3], L: [0.31, 0.24, 0.14, -0.9, 0, 0, 0.5], brow: 1, mouth: 1 }],
    [0.95, { hips: [0.02, -0.04, 0], hipsR: [0, 0.05, 0.05], chest: [0.05, 0.05, -0.05], head: [-0.1, 0, 0], R: [0.32, 0.44, 0.09, 0.2, 0.9, 0.4, 0.4], L: [0.31, 0.22, 0.14, -0.9, 0, 0, 0.5], brow: 1, mouth: 0.7 }],
    [1.25, {}]
  ]),
  /** Shoulders down, a hand to the brow. */
  beaten: move('beaten', false, {}, [
    [0, {}],
    [0.5, { hips: [0, -0.05, -0.01], chest: [0.3, 0, 0], head: [0.3, 0, 0], brow: 0.6 }],
    [1.1, { hips: [0.01, -0.05, 0], hipsR: [0, 0, 0.03], chest: [0.34, 0.1, -0.05], head: [0.36, 0.1, 0.05], L: [0.08, 0.44, 0.17, -0.9, 0.3, 0.9, 0.5], R: [0.27, 0.06, 0.1, 0.1, -0.5, 0.9, 0], brow: 0.8 }],
    [1.9, { hips: [0.01, -0.055, 0], hipsR: [0, 0, 0.03], chest: [0.36, 0.1, -0.05], head: [0.4, -0.2, 0.05], L: [0.08, 0.43, 0.17, -0.9, 0.3, 0.9, 0.5], R: [0.27, 0.06, 0.1, 0.1, -0.5, 0.9, 0], brow: 0.8 }],
    [2.7, { hips: [0.01, -0.05, 0], hipsR: [0, 0, 0.03], chest: [0.35, 0.1, -0.05], head: [0.38, 0.15, 0.05], L: [0.08, 0.44, 0.17, -0.9, 0.3, 0.9, 0.5], R: [0.27, 0.06, 0.1, 0.1, -0.5, 0.9, 0], brow: 0.8 }]
  ]),
  /** Down behind the wall, arms over the head. */
  duck: move('duck', false, {}, [
    [0, {}],
    [0.16, { hips: [0, -0.13, -0.03], hipsR: [0.3, 0, 0], chest: [0.55, 0, 0], head: [0.35, 0, 0], R: [0.13, 0.5, 0.12, 0.6, 0.5, -0.3, 0.7], L: [0.13, 0.5, 0.12, -2, 0, -0.6, 0.7], footR: [0.14, 0, 0.05, 0.4], footL: [0.14, 0, -0.06, 0.4], brow: 1, mouth: 0.5 }],
    [0.9, { hips: [0, -0.135, -0.03], hipsR: [0.3, 0.05, 0], chest: [0.55, 0.06, 0], head: [0.3, -0.1, 0], R: [0.13, 0.5, 0.12, 0.6, 0.5, -0.3, 0.7], L: [0.13, 0.5, 0.12, -2, 0, -0.6, 0.7], footR: [0.14, 0, 0.05, 0.4], footL: [0.14, 0, -0.06, 0.4], brow: 1, mouth: 0.4 }],
    [1.35, { hips: [0, -0.06, 0], chest: [0.24, 0.2, 0], head: [-0.1, 0.3, 0], R: [0.28, 0.3, 0.12, 0.1, 0.9, 0.4, 0.4], L: [0.28, 0.26, 0.12, -0.9, 0, 0, 0.4], brow: 0.7 }],
    [1.8, {}]
  ]),

  // ─── Over there ───
  /** He tamps his foot, twirls a moustache end, looks the player up and down. */
  cannoneerIdle: move('cannoneerIdle', true, GUNNER, [
    [0, { hips: [-0.026, -0.014, 0], hipsR: [0, -0.06, -0.05], chest: [-0.02, 0.06, 0.07], head: [-0.05, 0, -0.02], L: ON_HIP }],
    [1.2, { hips: [-0.028, -0.016, 0], hipsR: [0, -0.06, -0.05], chest: [-0.03, 0.12, 0.07], head: [-0.02, -0.25, -0.02], L: ON_HIP, footR: [0.13, 0.03, 0.05, 0.35, -0.35] }],
    [1.4, { hips: [-0.028, -0.018, 0], hipsR: [0, -0.06, -0.05], chest: [-0.02, 0.12, 0.07], head: [0, -0.25, -0.02], L: ON_HIP, footR: [0.13, 0, 0.05, 0.35] }],
    [1.6, { hips: [-0.028, -0.016, 0], hipsR: [0, -0.06, -0.05], chest: [-0.03, 0.12, 0.07], head: [-0.02, -0.22, -0.02], L: ON_HIP, footR: [0.13, 0.03, 0.05, 0.35, -0.35] }],
    [1.8, { hips: [-0.028, -0.018, 0], hipsR: [0, -0.06, -0.05], chest: [-0.02, 0.1, 0.07], head: [0, -0.2, -0.02], L: ON_HIP, footR: [0.13, 0, 0.05, 0.35] }],
    [2.6, { hips: [0, -0.02, 0], chest: [0.04, 0, 0], head: [0.05, 0, 0], L: [0.26, 0.3, 0.14, -0.6, 0, 0, 0.5] }],
    [3.2, { hips: [0.024, -0.014, 0], hipsR: [0, 0.05, 0.05], chest: [0.02, -0.06, -0.07], head: [-0.06, 0.1, 0.1], L: [0.09, 0.45, 0.2, -1, 0.4, 0.7, 0.6], brow: 0.3 }],
    [3.6, { hips: [0.024, -0.014, 0], hipsR: [0, 0.05, 0.05], chest: [0.02, -0.06, -0.07], head: [-0.08, 0.13, 0.12], L: [0.12, 0.47, 0.19, -1.3, 0.4, 0.5, 0.6], brow: 0.5 }],
    [4, { hips: [0.024, -0.014, 0], hipsR: [0, 0.05, 0.05], chest: [0.02, -0.06, -0.07], head: [-0.06, 0.1, 0.1], L: [0.09, 0.45, 0.2, -1, 0.4, 0.7, 0.6], brow: 0.3 }],
    [4.9, { hips: [0.01, -0.02, 0], chest: [0.03, 0, -0.02], head: [0, -0.1, 0], L: [0.31, 0.1, 0.07] }],
    [6, {}]
  ]),
  /** Squints along the barrel, wets a thumb, nods. 1.6 s to the shot. */
  cannoneerAim: move('cannoneerAim', false, GUNNER, [
    [0, {}],
    [0.35, { hips: [-0.04, -0.07, 0], hipsR: [0.2, -0.3, 0], chest: [0.36, 0.1, 0], head: [-0.36, 0.15, 0.15], L: [0.12, 0.18, 0.26, -0.8, 0, 0, 0.4], footL: [0.12, 0, 0.12, 0.05], footR: [0.13, 0, -0.1, 0.6], brow: -1 }],
    [0.8, { hips: [-0.036, -0.078, 0.006], hipsR: [0.22, -0.32, 0], chest: [0.4, 0.12, 0], head: [-0.4, 0.14, 0.18], L: [0.12, 0.18, 0.26, -0.8, 0, 0, 0.4], footL: [0.12, 0, 0.12, 0.05], footR: [0.13, 0, -0.1, 0.6], brow: -1 }],
    [1.15, { hips: [-0.02, -0.035, -0.045], hipsR: [0.02, -0.3, 0], chest: [-0.06, 0.32, 0], head: [-0.04, 0, 0], R: [0.34, 0.48, -0.03, 0.1, 0.8, -0.6, 0.4], L: [0.24, 0.22, 0.18, -0.6, 0, 0, 0.5], footL: [0.12, 0, 0.12, 0.05], footR: [0.14, 0, -0.12, 0.6], brow: -1, mouth: 0.2 }],
    [1.42, { hips: [-0.02, -0.03, -0.055], hipsR: [0, -0.32, 0], chest: [-0.1, 0.36, 0], head: [0, 0, 0], R: [0.34, 0.52, -0.05, 0.1, 0.6, -0.8, 0.4], L: [0.25, 0.24, 0.17, -0.6, 0, 0, 0.5], footL: [0.12, 0, 0.12, 0.05], footR: [0.14, 0, -0.12, 0.6], brow: -1, mouth: 0.4 }],
    [1.6, { hips: [0.01, -0.08, 0.05], hipsR: [0.24, 0.1, 0], chest: [0.4, -0.3, 0], head: [-0.42, 0.3, 0], R: [0.17, 0.23, 0.26, -0.35, -0.45, 0.85, 0.4], L: [0.33, 0.24, 0, -0.5, 0, 0, 0.8], footL: [0.12, 0, 0.15, 0.05], footR: [0.14, 0.004, -0.13, 0.6, 0.35], brow: -1, mouth: 0.9 }]
  ]),
  /** The bang: turned away, a hand on the ear, then up to see where it went. */
  cannoneerShot: move('cannoneerShot', false, GUNNER, [
    [0, { hips: [0.01, -0.08, 0.05], hipsR: [0.24, 0.1, 0], chest: [0.4, -0.3, 0], head: [-0.42, 0.3, 0], R: [0.17, 0.23, 0.26, -0.35, -0.45, 0.85, 0.4], L: [0.33, 0.24, 0, -0.5, 0, 0, 0.8], footL: [0.12, 0, 0.15, 0.05], footR: [0.14, 0.004, -0.13, 0.6, 0.35], mouth: 0.9 }],
    [0.12, { hips: [0.02, -0.1, -0.05], hipsR: [0.05, 0.3, 0.05], chest: [0.24, 0.3, -0.1], head: [0.24, 0.5, 0.2], R: [0.34, 0.3, 0.1, 0.3, 0.9, 0.2, 0.5], L: [0.14, 0.52, 0.02, -1.8, 0, -0.8, 0.9], footL: [0.12, 0, 0.12, 0.05], footR: [0.14, 0, -0.13, 0.6], brow: -1 }],
    [0.5, { hips: [0.02, -0.09, -0.04], hipsR: [0.05, 0.3, 0.05], chest: [0.22, 0.28, -0.1], head: [0.2, 0.4, 0.2], R: [0.34, 0.28, 0.1, 0.3, 0.9, 0.2, 0.5], L: [0.14, 0.52, 0.02, -1.8, 0, -0.8, 0.9], footL: [0.12, 0, 0.12, 0.05], footR: [0.14, 0, -0.13, 0.6], brow: -0.5 }],
    [0.95, { hips: [0, -0.01, 0.03], chest: [0.12, 0, 0], head: [-0.18, 0, 0], L: [0.3, 0.16, 0.12], footL: [0.12, 0, 0.08, 0.2], footR: [0.13, 0.01, -0.05, 0.5, 0.2], brow: 0.8 }],
    [1.8, { hips: [0, -0.008, 0.034], chest: [0.12, 0.05, 0], head: [-0.2, 0.05, 0], L: [0.3, 0.15, 0.12], footL: [0.12, 0, 0.08, 0.2], footR: [0.13, 0.01, -0.05, 0.5, 0.2], brow: 0.8 }],
    [2.3, {}]
  ]),
  /** Hands on the belt, a laugh from the stomach. */
  laugh: move('laugh', false, {}, [
    [0, {}],
    [0.4, { hips: [0, -0.02, 0.02], hipsR: [-0.08, 0, 0], chest: [-0.16, 0, 0], head: [-0.3, 0, 0], R: R_HIP, L: ON_HIP, brow: 0.8, mouth: 0.9 }],
    [0.6, { hips: [0, -0.035, 0.015], hipsR: [-0.04, 0, 0], chest: [-0.04, 0, 0], head: [-0.2, 0, 0], R: R_HIP, L: ON_HIP, brow: 0.8, mouth: 0.4 }],
    [0.8, { hips: [0, -0.018, 0.02], hipsR: [-0.08, 0, 0], chest: [-0.17, 0.04, 0], head: [-0.32, 0, 0.04], R: R_HIP, L: ON_HIP, brow: 0.8, mouth: 0.95 }],
    [1, { hips: [0, -0.035, 0.015], hipsR: [-0.04, 0, 0], chest: [-0.04, 0.04, 0], head: [-0.2, 0, 0.04], R: R_HIP, L: ON_HIP, brow: 0.8, mouth: 0.4 }],
    [1.2, { hips: [0, -0.018, 0.02], hipsR: [-0.08, 0, 0], chest: [-0.17, -0.04, 0], head: [-0.32, 0, -0.04], R: R_HIP, L: ON_HIP, brow: 0.8, mouth: 0.95 }],
    [1.7, { hips: [0, -0.02, 0], chest: [0, 0, 0], R: R_HIP, L: ON_HIP, brow: 0.3, mouth: 0.1 }],
    [2.1, {}]
  ]),

  /** She leans on the staff, turns the free hand over and looks at the flame in it. */
  mageIdle: move('mageIdle', true, GUNNER, [
    [0, { hips: [0.028, -0.012, 0], hipsR: [0, 0.08, 0.06], chest: [0.02, -0.06, -0.09], head: [0, 0.05, 0.05], L: [0.28, 0.08, 0.06], footL: [0.11, 0, 0.04, 0.35] }],
    [1.6, { hips: [0.03, -0.016, 0], hipsR: [0, 0.09, 0.065], chest: [0.03, 0, -0.09], head: [0.03, -0.3, 0.06], L: [0.27, 0.09, 0.08], footL: [0.11, 0, 0.04, 0.35] }],
    [2.5, { hips: [0.02, -0.018, 0], hipsR: [0, 0.05, 0.04], chest: [0.06, 0.1, -0.06], head: [0.14, -0.32, 0.06], L: [0.22, 0.24, 0.2, -1.4, 0, -1.2, 0.2], footL: [0.11, 0, 0.04, 0.35] }],
    [3.6, { hips: [0.022, -0.02, 0], hipsR: [0, 0.05, 0.04], chest: [0.06, 0.12, -0.06], head: [0.16, -0.3, 0.1], L: [0.21, 0.27, 0.2, -1.4, 0.3, -1.5, 0.2], footL: [0.11, 0, 0.04, 0.35], brow: 0.3 }],
    [4.5, { hips: [0, -0.02, 0], chest: [0.03, 0, 0], head: [-0.03, 0, 0], L: [0.3, 0.14, 0.12], footL: [0.12, 0.01, 0.02, 0.3, 0.1] }],
    [5.4, { hips: [-0.026, -0.012, 0], hipsR: [0, -0.06, -0.055], chest: [0, 0.06, 0.08], head: [-0.05, 0.15, -0.05], L: ON_HIP }],
    [7, { hips: [-0.026, -0.016, 0], hipsR: [0, -0.06, -0.055], chest: [0.01, 0, 0.08], head: [-0.02, -0.12, -0.04], L: ON_HIP }],
    [8.2, {}]
  ]),
  /** The fire is drawn up out of the ground, over the head, back... 1.6 s to the throw. */
  mageCast: move('mageCast', false, GUNNER, [
    [0, {}],
    [0.4, { hips: [0, -0.05, 0], hipsR: [0.12, 0.15, 0], chest: [0.36, 0.2, 0], head: [0.1, 0, 0], R: [0.3, 0.1, 0.16, 0.1, 0.8, 0.7, 0.3], L: [0.24, 0.02, 0.18, -0.9, 0, -0.6, 0.3], footL: [0.11, 0, 0.05, 0.2], footR: [0.11, 0, -0.05, 0.5], brow: -1 }],
    [0.85, { hips: [0, -0.03, -0.01], hipsR: [0, 0.1, 0], chest: [0.02, 0.1, 0], head: [-0.24, 0, 0], R: [0.36, 0.42, 0.1, 0.1, 1, 0.2, 0.5], L: [0.33, 0.4, 0.12, -1.8, 0, -0.6, 0.5], footL: [0.11, 0, 0.05, 0.2], footR: [0.11, 0, -0.05, 0.5], brow: -0.6, mouth: 0.4 }],
    [1.25, { hips: [0.01, 0, -0.045], hipsR: [-0.1, 0.32, 0], chest: [-0.24, 0.3, 0], head: [-0.06, -0.4, 0], R: [0.28, 0.6, -0.03, 0.05, 0.75, -0.6, 0.3], L: [0.2, 0.58, 0.03, -2.5, 0, -0.4, 0.3], footL: [0.11, 0.03, 0.06, 0.15, -0.3], footR: [0.11, 0, -0.05, 0.5], brow: -1, mouth: 0.7 }],
    [1.48, { hips: [0.012, -0.012, -0.06], hipsR: [-0.12, 0.4, 0], chest: [-0.3, 0.36, 0], head: [-0.02, -0.5, 0], R: [0.28, 0.58, -0.07, 0.05, 0.6, -0.8, 0.3], L: [0.2, 0.57, 0, -2.6, 0, -0.4, 0.3], footL: [0.11, 0.04, 0.06, 0.15, -0.35], footR: [0.11, 0, -0.05, 0.5], brow: -1, mouth: 0.9 }],
    [1.6, { hips: [0, -0.05, 0.03], hipsR: [0.14, -0.1, 0], chest: [0.2, -0.2, 0], head: [-0.2, 0.1, 0], R: [0.2, 0.45, 0.2, -0.1, 0.9, 0.5, 0.3], L: [0.16, 0.42, 0.22, -1.4, 0, 0, 0.3], footL: [0.11, 0, 0.06, 0.1], footR: [0.11, 0.01, -0.05, 0.5, 0.4], brow: -1, mouth: 1 }]
  ]),
  mageThrown: move('mageThrown', false, GUNNER, [
    [0, { hips: [0, -0.05, 0.03], hipsR: [0.14, -0.1, 0], chest: [0.2, -0.2, 0], head: [-0.2, 0.1, 0], R: [0.2, 0.45, 0.2, -0.1, 0.9, 0.5, 0.3], L: [0.16, 0.42, 0.22, -1.4, 0, 0, 0.3], footL: [0.11, 0, 0.06, 0.1], footR: [0.11, 0.01, -0.05, 0.5, 0.4], mouth: 1 }],
    [0.16, { hips: [0, -0.05, 0.05], hipsR: [0.26, -0.3, 0], chest: [0.42, -0.4, 0], head: [-0.42, 0.4, 0], R: [0.22, 0.24, 0.27, -0.15, 0.05, 1, 0.3], L: [0.2, 0.2, 0.27, -0.7, 0, 0, 0.3], footL: [0.11, 0, 0.06, 0.1], footR: [0.11, 0.02, -0.05, 0.5, 0.6], mouth: 0.8, brow: -1 }],
    [0.6, { hips: [0, -0.045, 0.045], hipsR: [0.2, -0.25, 0], chest: [0.34, -0.35, 0], head: [-0.36, 0.3, 0], R: [0.26, 0.18, 0.24, -0.1, 0.3, 0.9, 0.3], L: [0.27, 0.16, 0.22, -0.6, 0, 0, 0.3], footL: [0.11, 0, 0.06, 0.1], footR: [0.11, 0.015, -0.05, 0.5, 0.5], mouth: 0.1, brow: -0.4 }],
    [1.2, { hips: [0, -0.02, 0.01], chest: [0.05, 0, 0], head: [-0.05, 0, 0], L: [0.31, 0.16, 0.1], footL: [0.12, 0.015, 0.07, 0.2, 0.1], footR: [0.13, 0, -0.05, 0.4] }],
    [1.7, {}]
  ]),

  /** Chest out, thumbs in the belt; now and then a finger at the player: that one! */
  kingIdle: move('kingIdle', true, { R: R_HIP, L: ON_HIP, chest: [-0.06, 0, 0] }, [
    [0, { hips: [0.02, -0.01, 0.01], hipsR: [-0.04, 0.05, 0.04], chest: [-0.07, -0.04, -0.05], head: [-0.08, 0, 0] }],
    [1.3, { hips: [0.022, -0.014, 0.01], hipsR: [-0.04, 0.05, 0.04], chest: [-0.06, 0.06, -0.05], head: [-0.04, 0.35, 0.02] }],
    [2.4, { hips: [-0.02, -0.012, 0.01], hipsR: [-0.04, -0.05, -0.04], chest: [-0.07, 0.02, 0.05], head: [-0.05, -0.3, 0] }],
    [3.1, { hips: [-0.01, -0.03, -0.01], hipsR: [0, -0.2, 0], chest: [0, -0.2, 0.02], head: [0, 0.25, 0], R: [0.3, 0.42, -0.02, 0, 0, 0, 0.6], brow: -0.8 }],
    [3.4, { hips: [0, -0.03, 0.035], hipsR: [0.06, 0.15, 0], chest: [0.12, 0.15, 0], head: [-0.12, -0.2, 0], R: [0.21, 0.36, 0.27, 0, 0, 0, 0.2], brow: -1, mouth: 0.9 }],
    [3.6, { hips: [0, -0.032, 0.03], hipsR: [0.06, 0.15, 0], chest: [0.1, 0.13, 0], head: [-0.1, -0.2, 0], R: [0.21, 0.32, 0.26, 0, 0, 0, 0.2], brow: -1, mouth: 0.3 }],
    [3.8, { hips: [0, -0.03, 0.035], hipsR: [0.06, 0.15, 0], chest: [0.12, 0.15, 0], head: [-0.12, -0.2, 0], R: [0.21, 0.37, 0.27, 0, 0, 0, 0.2], brow: -1, mouth: 0.9 }],
    [4.6, { hips: [0, -0.014, 0.01], chest: [-0.04, 0, 0], head: [-0.05, 0, 0] }],
    [6, {}]
  ]),
  /** Hands on the head, from one foot to the other. */
  panic: move('panic', true, {}, [
    [0, { hips: [-0.04, -0.04, 0], hipsR: [0, 0.1, -0.08], chest: [0.1, 0.15, 0.1], head: [-0.15, 0.4, 0.1], R: [0.17, 0.53, 0.05, 0, 0, 0, 0.9], L: [0.17, 0.53, 0.05, -2, 0, -0.8, 0.9], footR: [0.12, 0.05, 0.02, 0.3, 0.3], brow: 1, mouth: 0.9 }],
    [0.22, { hips: [0, -0.06, 0], chest: [0.14, 0, 0], head: [-0.1, 0, 0], R: [0.17, 0.52, 0.06, 0, 0, 0, 0.9], L: [0.17, 0.52, 0.06, -2, 0, -0.8, 0.9], brow: 1, mouth: 0.6 }],
    [0.42, { hips: [0.04, -0.04, 0], hipsR: [0, -0.1, 0.08], chest: [0.1, -0.15, -0.1], head: [-0.15, -0.4, -0.1], R: [0.17, 0.53, 0.05, 0, 0, 0, 0.9], L: [0.17, 0.53, 0.05, -2, 0, -0.8, 0.9], footL: [0.12, 0.05, 0.02, 0.3, 0.3], brow: 1, mouth: 0.9 }],
    [0.64, { hips: [0, -0.06, 0], chest: [0.14, 0, 0], head: [-0.1, 0, 0], R: [0.17, 0.52, 0.06, 0, 0, 0, 0.9], L: [0.17, 0.52, 0.06, -2, 0, -0.8, 0.9], brow: 1, mouth: 0.6 }],
    [0.84, {}]
  ]),
  /** Struck close by: thrown back a step, arms out for balance. */
  stagger: move('stagger', false, {}, [
    [0, {}],
    [0.14, { hips: [0.02, -0.06, -0.07], hipsR: [-0.16, 0.15, 0], chest: [-0.2, 0.2, 0.1], head: [0.2, 0, 0], R: [0.42, 0.42, 0.05, 0.5, 0.8, 0.2, 0.6], L: [0.42, 0.36, 0.08, -1, 0, 0, 0.6], footR: [0.13, 0.04, -0.08, 0.4, -0.3], footL: [0.13, 0, 0.06, 0.3], brow: 1, mouth: 0.9 }],
    [0.4, { hips: [-0.03, -0.075, -0.05], hipsR: [0.1, 0.1, 0], chest: [0.26, -0.1, -0.08], head: [-0.1, 0, 0], R: [0.43, 0.24, 0.1, 0.5, 0.8, 0.2, 0.6], L: [0.43, 0.3, 0.1, -0.6, 0, 0, 0.6], footR: [0.13, 0, -0.13, 0.5], footL: [0.13, 0, 0.06, 0.3], brow: 1, mouth: 0.4 }],
    [0.8, { hips: [0, -0.04, -0.02], chest: [0.12, 0.1, 0], head: [-0.05, 0.2, 0], R: [0.36, 0.2, 0.1, 0.5, 0.8, 0.2, 0], L: [0.36, 0.2, 0.1], footR: [0.13, 0.02, -0.06, 0.4, 0.2], brow: 0.8 }],
    [1.2, {}]
  ]),
  /** Hit: the blow folds him over his belly, he catches himself, a hand on the wound. */
  flinch: move('flinch', false, {}, [
    [0, {}],
    [0.1, { hips: [0.01, -0.05, -0.085], hipsR: [-0.05, 0.28, 0.04], chest: [-0.26, 0.34, 0.1], head: [0.4, 0.1, 0.1], R: [0.37, 0.32, 0.02, 0.16, 0.97, -0.12, 0.6], L: [0.33, 0.4, 0.14, -1.2, 0, -0.4, 0.7], footR: [0.13, 0, -0.06, 0.4], footL: [0.13, 0.05, 0.1, 0.2, -0.35], brow: 1, mouth: 1 }],
    [0.34, { hips: [-0.01, -0.095, -0.055], hipsR: [0.26, 0.12, 0], chest: [0.5, 0.06, -0.06], head: [0.1, -0.1, 0.06], R: [0.34, 0.27, 0.12, 0.12, 0.97, 0.1, 0.4], L: [0.07, 0.12, 0.2, -0.7, 0.3, 0.9, 0.7], footR: [0.13, 0, -0.12, 0.5], footL: [0.13, 0, 0.05, 0.3], brow: 0.9, mouth: 0.7 }],
    [0.7, { hips: [-0.02, -0.08, -0.03], hipsR: [0.2, 0.05, 0], chest: [0.42, -0.06, -0.05], head: [-0.05, 0.15, 0.05], R: [0.34, 0.18, 0.12, 0.2, 0.95, 0.12, 0.2], L: [0.07, 0.12, 0.2, -0.7, 0.3, 0.9, 0.7], footR: [0.13, 0, -0.1, 0.5], footL: [0.13, 0, 0.04, 0.3], brow: 0.9, mouth: 0.4 }],
    [1.1, { hips: [0, -0.03, 0], chest: [0.12, 0, 0], head: [0, 0, 0], brow: 0.5 }]
  ]),
  /** Hurt for good: bent over the wound, propped on what he holds, breathing hard. */
  wounded: move('wounded', true, {}, [
    [0, { hips: [-0.025, -0.1, -0.02], hipsR: [0.22, 0.1, -0.05], chest: [0.46, 0.02, 0.05], head: [0.12, -0.05, 0.05], R: [0.33, 0.2, 0.18, 0.05, 1, 0.12, 0.2], L: [0.06, 0.11, 0.2, -0.7, 0.3, 0.9, 0.7], footR: [0.14, 0, 0.05, 0.4], footL: [0.13, 0, -0.1, 0.4, 0.3], brow: 0.9, mouth: 0.5 }],
    [0.65, { hips: [-0.025, -0.115, -0.018], hipsR: [0.24, 0.1, -0.05], chest: [0.53, 0.02, 0.05], head: [0.2, -0.05, 0.05], R: [0.33, 0.21, 0.18, 0.05, 1, 0.12, 0.2], L: [0.06, 0.11, 0.2, -0.7, 0.3, 0.9, 0.7], footR: [0.14, 0, 0.05, 0.4], footL: [0.13, 0, -0.1, 0.4, 0.3], brow: 0.9, mouth: 0.15 }],
    [1.5, { hips: [-0.02, -0.095, -0.02], hipsR: [0.2, 0.08, -0.05], chest: [0.4, 0.06, 0.05], head: [-0.25, -0.2, 0.08], R: [0.33, 0.2, 0.18, 0.05, 1, 0.12, 0.2], L: [0.06, 0.11, 0.2, -0.7, 0.3, 0.9, 0.7], footR: [0.14, 0, 0.05, 0.4], footL: [0.13, 0, -0.1, 0.4, 0.3], brow: 0.6, mouth: 0.6 }],
    [2.3, {}]
  ]),
  /** Struck down: up off his feet, over backwards, arms thrown wide. */
  downed: move('downed', false, {}, [
    [0, {}],
    [0.14, { hips: [0, 0.03, -0.1], hipsR: [-0.4, 0.2, 0.05], chest: [-0.3, 0.2, 0.1], head: [0.5, 0, 0], R: [0.4, 0.42, 0.08, 0.16, 0.95, 0.2, 0.6], L: [0.42, 0.48, 0.1, -1.5, 0, 0, 0.6], footR: [0.14, 0.05, 0.08, 0.3, -0.5], footL: [0.14, 0.03, 0.12, 0.3, -0.4], brow: 1, mouth: 1 }],
    [0.4, { hips: [0, -0.1, -0.2], hipsR: [-0.85, 0.15, 0.08], chest: [-0.12, 0.1, 0.08], head: [0.45, 0.1, 0.1], R: [0.3, 0.42, 0.08, -0.08, 0.98, 0.16, 0.7], L: [0.36, 0.48, 0.1, -1.7, 0, 0, 0.7], footR: [0.16, 0.1, 0.16, 0.4, -0.7], footL: [0.15, 0.05, 0.12, 0.3, -0.6], brow: 1, mouth: 0.9 }],
    [0.75, { hips: [0, -0.3, -0.24], hipsR: [-1.2, 0.1, 0.05], chest: [0.05, 0, 0.05], head: [0.2, 0.1, 0.1], R: [0.45, 0.3, -0.04, 0.9, 0.2, -0.3, 0.6], L: [0.45, 0.32, 0, -1.2, 0, 0, 0.6], footR: [0.17, 0.02, 0.14, 0.5, -0.5], footL: [0.15, 0.01, 0.1, 0.4, -0.5], brow: 0.4, mouth: 0.4 }]
  ]),
  /** Nothing under the feet. */
  fall: move('fall', true, {}, [
    [0, { hips: [0, -0.02, 0], hipsR: [-0.2, 0, 0], chest: [-0.2, 0.2, 0.1], head: [0.1, 0.2, 0], R: [0.4, 0.5, 0.06, 0.5, 0.8, 0.3, 0.5], L: [0.42, 0.3, -0.05, -0.6, 0, 0, 0.5], footR: [0.16, 0.12, 0.12, 0.3, 0.5], footL: [0.16, 0.06, -0.14, 0.3, 0.7], brow: 1, mouth: 1 }],
    [0.17, { hips: [0, -0.02, 0], hipsR: [-0.2, 0.1, 0], chest: [-0.24, 0, 0], head: [0.1, 0, 0], R: [0.44, 0.34, -0.06, 0.5, 0.8, 0.3, 0.5], L: [0.42, 0.46, 0.08, -1.4, 0, 0, 0.5], footR: [0.16, 0.1, 0, 0.3, 0.6], footL: [0.16, 0.1, 0, 0.3, 0.6], brow: 1, mouth: 1 }],
    [0.34, { hips: [0, -0.02, 0], hipsR: [-0.2, 0, 0], chest: [-0.2, -0.2, -0.1], head: [0.1, -0.2, 0], R: [0.42, 0.3, -0.05, 0.5, 0.8, 0.3, 0.5], L: [0.4, 0.5, 0.06, -1.6, 0, 0, 0.5], footR: [0.16, 0.06, -0.14, 0.3, 0.7], footL: [0.16, 0.12, 0.12, 0.3, 0.5], brow: 1, mouth: 1 }],
    [0.51, { hips: [0, -0.02, 0], hipsR: [-0.2, -0.1, 0], chest: [-0.24, 0, 0], head: [0.1, 0, 0], R: [0.42, 0.46, 0.08, 0.5, 0.8, 0.3, 0.5], L: [0.44, 0.34, -0.06, -0.8, 0, 0, 0.5], footR: [0.16, 0.1, 0, 0.3, 0.6], footL: [0.16, 0.1, 0, 0.3, 0.6], brow: 1, mouth: 1 }],
    [0.68, {}]
  ])
} as const satisfies Record<string, Move>
export type MoveId = keyof typeof MOVES
