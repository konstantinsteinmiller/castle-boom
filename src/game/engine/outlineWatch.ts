// ─── Outline watchdog (weak devices) ────────────────────────────────────────
//
// Weak devices under 30 fps once Flux has landed get the steps of
// `paceWatch.ts`, each measured again; still under 15, no outlines.
//
// The cartoon outlines draw every outlined part a second time. On a weak
// device that, after those steps, the lighter shapes and the bare levels,
// still runs under 15 fps once Flux has landed, they are switched off for the
// rest of the session (user decision 2026-12-04). Decided once, from the
// median frame over the first ~3 s of play, so it never flickers on and off.
// `?outlines=off|on` forces it.
//
// The bare walls' ink lines (`world/wallInk.ts`) go by the same measurement,
// but need more: they stay only above 20 fps (owner, 2026-12-23); the wall trim
// stays above 25 (`trimWatch.ts`).

import { deviceClass } from '@/use/deviceProfile'
import { setLevelInkVisible, setOutlinesVisible } from '../models/toon'
import { bareTier } from './bareTier'
import { touchFirst } from './input'
import { paceStep } from './paceWatch'
import { noteTrimStart } from './trimWatch'

export const OUTLINE_MIN_FPS = 15
/** The walls' ink stays above this median frame rate. */
export const LEVEL_INK_MIN_FPS = 20
const SAMPLE_MS = 3000
/** After a step, the frames of the change itself are not counted. */
const SETTLE_MS = 400

const forced = ((): 'off' | 'on' | null => {
  try {
    const v = new URLSearchParams(window.location.search).get('outlines')
    return v === 'off' || v === 'on' ? v : null
  } catch { return null }
})()

let armed = false
let settle = 0
let decided = forced !== null
const samples: number[] = []
let sampled = 0

if (forced === 'off') setOutlinesVisible(false)

/** Flux has landed: start sampling (weak devices only, once per session). */
export const armOutlineWatch = (): void => {
  if (decided || armed || deviceClass() !== 'weak') return
  armed = true
  samples.length = 0
  sampled = 0
}

const medianFps = (intervals: readonly number[]): number => {
  if (!intervals.length) return Infinity
  const a = [...intervals].sort((x, y) => x - y)
  return 1000 / a[Math.floor(a.length / 2)]!
}
/** The verdict over a set of frame intervals (ms). Pure, for tests. */
export const outlinesTooSlow = (intervals: readonly number[]): boolean => medianFps(intervals) < OUTLINE_MIN_FPS
export const levelInkFits = (intervals: readonly number[]): boolean => medianFps(intervals) > LEVEL_INK_MIN_FPS

/** Every frame, with its interval (ms). Costs one branch until armed. */
export const sampleOutlineFrame = (ms: number): void => {
  if (!armed) return
  // The weakest settings have taken it all already (`bareWatch.ts`).
  if (bareTier()) { armed = false; decided = true; return }
  if (settle > 0) { settle -= Math.max(0, ms); return }
  if (ms > 0 && ms < 2000) { samples.push(ms); sampled += ms }
  if (sampled < SAMPLE_MS) return
  armed = false
  setLevelInkVisible(levelInkFits(samples))
  noteTrimStart(medianFps(samples))
  if (paceStep(medianFps(samples), touchFirst())) {
    armed = true
    settle = SETTLE_MS
    samples.length = 0
    sampled = 0
    return
  }
  decided = true
  if (!outlinesTooSlow(samples)) return
  dropped = true
  setOutlinesVisible(false)
}

let dropped = false
/** This watchdog switched the outlines off (the quality ladder leaves them). */
export const outlinesDroppedByWatch = (): boolean => dropped

/** Test seam. */
export const __resetOutlineWatch = (): void => { dropped = false; armed = false; settle = 0; decided = forced !== null; samples.length = 0; sampled = 0 }
