/**
 * ─── The ending, "First Free Morning" (#102): the script ─────────────────────
 *
 * After the Grand Master falls (and its results), the outro: about a minute
 * and a half of film, then the credits, then an end card on the sunrise with
 * "Start New Game+". Pure data and functions of time, like `introScript.ts`,
 * so a test can step it without a GPU. `EndingMode` (`story/ending.ts`) plays
 * it; `EndingLayer.vue` shows the captions, the credits and the card.
 *
 *   valley   0–16    Vex's red signal still on the valley; then a white ring
 *                    rolls out from the Spire and the relays come home, one by
 *                    one, in their own colours
 *   lab     16–40    the ice lets go of Gauss's capsule; she steps out; Pip
 *                    and Atlas
 *   sunrise 40–60    the valley at dawn, the camera drifting
 *   credits 60–96    the roll, over the sunrise
 *   card    96–      the end card (the film idles behind it)
 *
 * A caption holds CAPTION_HOLD s (long enough to read in any language, the
 * playbook's ~6–7 s a beat); a tap anywhere advances to the next one, and Skip
 * (always visible) goes straight to the card.
 */

export type EndingShot = 'valley' | 'lab' | 'sunrise'

export const LAB_FROM = 16
export const SUNRISE_FROM = 40
export const CREDITS_FROM = 60
export const CARD_FROM = 96
/** The white ring's roll across the valley (s). */
export const FREE_FROM = 4
export const FREE_TO = 12
/** The capsule: its frost melts, its glass slides down, Gauss steps out. */
export const THAW_FROM = 17
export const THAW_TO = 22
export const OPEN_FROM = 22
export const OPEN_TO = 25
export const STEP_FROM = 25
export const STEP_TO = 28

export const CAPTION_HOLD = 6.5

export type Speaker = '' | 'atlas' | 'gauss' | 'pip'

export interface Caption {
  at: number
  key: string
  speaker: Speaker
}

/** The lines, in order (keys under `ending.`). */
export const CAPTIONS: readonly Caption[] = [
  { at: 1.5, key: 'fall', speaker: 'pip' },
  { at: 9, key: 'relays', speaker: 'pip' },
  { at: 18, key: 'thaw', speaker: 'pip' },
  { at: 27, key: 'gauss', speaker: 'gauss' },
  { at: 33.5, key: 'atlas', speaker: 'atlas' },
  { at: 42, key: 'morning', speaker: 'pip' },
  { at: 50, key: 'spark', speaker: 'gauss' }
]

export const shotAt = (t: number): EndingShot => (t < LAB_FROM ? 'valley' : t < SUNRISE_FROM ? 'lab' : 'sunrise')

/** The caption showing at `t`, or null between lines. */
export const captionAt = (t: number): Caption | null => {
  for (let n = CAPTIONS.length - 1; n >= 0; n--) {
    const c = CAPTIONS[n]!
    if (t >= c.at) return t < c.at + CAPTION_HOLD ? c : null
  }
  return null
}

/** A tap: the time of the next caption (or the credits after the last). */
export const nextBeat = (t: number): number => {
  for (const c of CAPTIONS) if (c.at > t + 0.05) return c.at
  return Math.max(t, CREDITS_FROM)
}

export const clamp01 = (x: number): number => Math.max(0, Math.min(1, x))
export const ramp = (a: number, b: number, t: number): number => clamp01((t - a) / (b - a))

const smooth01 = (x: number): number => { const k = clamp01(x); return k * k * (3 - 2 * k) }

/** Where Gauss walks to from her capsule (bay frame, m: x toward Flux's capsule, z toward the teleporter). */
export const STEP_TO_AT: readonly [number, number] = [1.3, 1.4]
/** Which way she faces when she stops (rad from the bay's +z, toward +x): toward the camera. */
export const STEP_END_YAW = 0.4

/** Her gait (kept in step with `models/gauss.ts`'s `GAUSS_GAIT`, which the
 *  rig poses with): the stride phase is integrated against it here. */
export interface WalkGait { L: number; A: number; beta: number; knee: number; hipW: number; side?: number }

export interface GaussWalk {
  /** Her place in the bay frame, from the capsule's centre (m). */
  x: number
  z: number
  /** Her facing (rad from the bay's +z toward +x). */
  yaw: number
  /** Metres walked so far (the stride phase follows it). */
  dist: number
  /** How much of a stride she takes, 0 standing … 0.6 full (`gaitAmp`). */
  walk: number
  /** Her travel in her own frame: forward and to her right (a unit vector). */
  fwd: number
  side: number
  /** The stride phase (rad, 2π per two steps). */
  stride: number
}

/**
 * Gauss's walk out of the thawed capsule (STEP_FROM → STEP_TO): a gentle start
 * and stop (15 % of the time each) round a steady pace, so the stride phase
 * (`dist`) and the legs slow with her and the feet stay planted. She turns
 * to walk where she goes, and turns back toward the camera as she stops.
 */
const HEADING = Math.atan2(STEP_TO_AT[0], STEP_TO_AT[1])
const LEN = Math.hypot(STEP_TO_AT[0], STEP_TO_AT[1])
const pathK = (e: number): number => (e < 0.15 ? (e * e) / 0.255 : e > 0.85 ? 1 - ((1 - e) * (1 - e)) / 0.255 : (e - 0.075) / 0.85)
const yawAt = (e: number): number => HEADING * smooth01(e / 0.2) + (STEP_END_YAW - HEADING) * smooth01((e - 0.8) / 0.2)
const walkAt = (e: number): number => (e > 0 && e < 1 ? 0.6 * Math.max(0.25, Math.min(1, e * 5, (1 - e) * 5)) : 0)
/** The metres a gait cycle covers at this walk and sideways share (`motion.ts`'s `cycleLen` of `swingA`). */
const cycleAt = (g: WalkGait, walk: number, side: number): number => {
  const a = g.A * Math.min(1, walk / 0.35) * (1 - (g.side ?? 0.65) * Math.min(1, Math.abs(side)))
  return Math.max(0.35 * (2 * g.L * Math.sin(g.A)) / g.beta, (2 * g.L * Math.sin(a)) / g.beta)
}
/** Steps of the stride integral over the whole walk (a pure function of `t`: a tap may jump the film). */
const STRIDE_STEPS = 240

/**
 * Gauss's walk out of the thawed capsule (STEP_FROM → STEP_TO): a gentle start
 * and stop (15 % of the time each) round a steady pace. She turns to walk
 * where she goes, and turns back toward the camera as she stops. The stride
 * phase is the integral of the ground covered (and the feet's shuffle round
 * a turn, `hipW` a radian) over the cycle length at the step she takes then,
 * so the shorter first and last steps keep their feet planted too.
 */
export const gaussWalk = (t: number, out: GaussWalk, g: WalkGait): GaussWalk => {
  const e = ramp(STEP_FROM, STEP_TO, t)
  const k = pathK(e)
  out.x = STEP_TO_AT[0] * k
  out.z = STEP_TO_AT[1] * k
  out.dist = LEN * k
  out.yaw = yawAt(e)
  out.walk = walkAt(e)
  out.fwd = Math.cos(HEADING - out.yaw)
  out.side = Math.sin(HEADING - out.yaw)
  let stride = 0
  const n = Math.ceil(STRIDE_STEPS * e)
  for (let i = 0; i < n; i++) {
    const a = (i / STRIDE_STEPS)
    const b = Math.min(e, (i + 1) / STRIDE_STEPS)
    const m = (a + b) / 2
    const ground = LEN * (pathK(b) - pathK(a)) + g.hipW * Math.abs(yawAt(b) - yawAt(a))
    stride += (ground * 2 * Math.PI) / cycleAt(g, Math.max(walkAt(m), 1e-3), Math.sin(HEADING - yawAt(m)))
  }
  out.stride = stride
  return out
}
