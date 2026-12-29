import { perfFlag } from '@/use/perfVariants'
import { bareTier } from './bareTier'

/**
 * ─── Who keeps a light build's wall trim ─────────────────────────────────────
 *
 * A light build draws about 40 % of the wall decoration (`world/wallTrim.ts`)
 * on a device that runs above 25 fps WITH it (owner, 2026-12-25). Judged by
 * the outline watchdog's first 3 s of play on a weak device, and by the
 * quality ladder's windows of play on every light build: two in a row at 25 or
 * less, one slow one is a busy room.
 *
 * Too slow: it is hidden at once, and for a week the device builds its levels
 * without it, so a slow one does not pay for building it either. Then it is
 * measured anew.
 *
 * `?perf=trim-legacy` builds none (the baseline arm); `?perf=trim-keep` keeps
 * it whatever the frame rate.
 */
export const TRIM_MIN_FPS = 25
/** Windows in a row at or under it. */
export const TRIM_WINDOWS = 2
const KEPT_MS = 7 * 24 * 3600 * 1000
const KEY = 'megadroid.bareWalls'

const LEGACY = perfFlag('trim-legacy')
const PINNED = perfFlag('trim-keep')

const remembered = (): boolean => {
  try {
    const age = Date.now() - Number(localStorage.getItem(KEY) ?? NaN)
    return age >= 0 && age < KEPT_MS
  } catch { return false }
}

let slow: boolean | null = null
let inRow = 0

/** Does this device draw (and build) its light walls' trim? */
export const trimFits = (): boolean => !LEGACY && !bareTier() && (PINNED || !(slow ??= remembered()))

/** Is there still something to find out? */
export const trimWatchOpen = (): boolean => !PINNED && trimFits()

const drop = (): void => {
  slow = true
  try { localStorage.setItem(KEY, String(Date.now())) } catch { /* private mode: this session only */ }
}

/** The first seconds of play ran at `fps` (their median). */
export const noteTrimStart = (fps: number): void => { if (trimWatchOpen() && !(fps > TRIM_MIN_FPS)) drop() }

/** A window of play on a light build ran at `fps` (its median). */
export const noteTrimWindow = (fps: number): void => {
  if (!trimWatchOpen()) return
  inRow = fps > TRIM_MIN_FPS ? 0 : inRow + 1
  if (inRow >= TRIM_WINDOWS) drop()
}

/** Test seam. */
export const __resetTrimWatch = (): void => { slow = null; inRow = 0 }
