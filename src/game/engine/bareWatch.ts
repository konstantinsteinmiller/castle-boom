import { deviceClass } from '@/use/deviceProfile'
import { setLevelInkVisible, setOutlinesVisible } from '../models/toon'
import * as playtest from '../playtestLog'
import { barePinned, bareTier, setBareTier } from './bareTier'
import { paceFloor, paceLift } from './paceWatch'

/**
 * ─── Who goes bare (`bareTier.ts`), found out in the first seconds ───────────
 *
 * From the moment Flux lands: a second to settle, then windows of 2 s. Two in
 * a row under 20 fps (their median frame) in the first 15 s, and the device
 * gets the weakest settings at once, all of them. Checked against 108 recorded
 * sessions: it finds 20 of the 23 that stayed under 20 fps, about 5 s after
 * landing. After those 15 s it takes 10 s in a row: a busy room is no verdict.
 *
 * One that then runs at 45 and more for about 15 s was no weak device but a busy one
 * (another program, a level still settling in): it gets its picture and its
 * city back, and is left alone for the session.
 */
export const BARE_FPS = 20
export const BARE_SETTLE_MS = 1000
export const BARE_WINDOW_MS = 2000
export const BARE_WINDOWS = 2
/** This long after landing the verdict is quick; later it takes `BARE_LATE_WINDOWS`. */
export const BARE_EARLY_MS = 15000
export const BARE_LATE_WINDOWS = 5
/** Bare and still this fast for `LIFT_WINDOWS` in a row: a false alarm. */
export const LIFT_FPS = 45
export const LIFT_WINDOWS = 7

const forcedOutlines = ((): boolean => {
  try { return new URLSearchParams(window.location.search).has('outlines') } catch { return false }
})()

let playing = false
/** Play time since the landing (ms). */
let since = 0
let sampled = 0
let inRow = 0
/** Taken back once: no more of it this session. */
let lifted = false
const samples: number[] = []

const restart = (): void => { samples.length = 0; sampled = 0 }

/** What changes on the spot; the rest asks `bareTier()` by itself. */
const strip = (): void => {
  paceFloor()
  if (!forcedOutlines) { setOutlinesVisible(false); setLevelInkVisible(false) }
}

/** At boot, before the first level is built: the week's verdict still stands. */
export const initBareTier = (): void => { if (bareTier()) strip() }

/** Flux has landed in a level: the quick 15 s start. */
export const armBareWatch = (): void => { since = 0; inRow = 0; restart() }

/** Flux is in play (true) or not: a cutscene, a pause, a menu (false). */
export const barePlaying = (v: boolean): void => {
  if (v === playing) return
  playing = v
  restart()
}

/** Every frame, with its interval (ms). */
export const sampleBareFrame = (ms: number): void => {
  if (!playing || lifted || barePinned() || !(ms > 0) || ms >= 2000) return
  since += ms
  if (since < BARE_SETTLE_MS) return
  samples.push(ms)
  sampled += ms
  if (sampled < BARE_WINDOW_MS) return
  samples.sort((a, b) => a - b)
  const fps = 1000 / samples[samples.length >> 1]!
  restart()
  if (bareTier()) {
    inRow = fps >= LIFT_FPS ? inRow + 1 : 0
    if (inRow < LIFT_WINDOWS) return
    lifted = true
    setBareTier(false)
    paceLift()
    if (!forcedOutlines) setOutlinesVisible(true)
    playtest.bareTier('lifted', fps)
    return
  }
  inRow = fps < BARE_FPS ? inRow + 1 : 0
  if (inRow < (since <= BARE_EARLY_MS + BARE_SETTLE_MS ? BARE_WINDOWS : BARE_LATE_WINDOWS)) return
  inRow = 0
  setBareTier(true)
  strip()
  playtest.bareTier(deviceClass() === 'weak' ? 'weak' : 'other', fps)
}

/** Test seam. */
export const __resetBareWatch = (): void => { playing = false; lifted = false; armBareWatch() }
