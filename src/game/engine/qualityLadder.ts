// ─── The quality ladder (every device, 2026-12-17) ──────────────────────────
//
// The 2.6.2 analysis (tutorial-level-perf-data.md, fix 3): the median Poki
// player is on a weak laptop or a mid phone, and only "weak, under 15 fps"
// had a fallback (`outlineWatch.ts`). This watches every device while Flux
// plays: the median frame over 4 s windows of play (a window restarts on a
// room entry, so a door's hitch is not counted), and under 50 fps it steps
// down one rung:
//
//   1. Room outlines only in Flux's own room (`Mission.updateRoomCulling`),
//      and every level built from here on without its pure decoration
//      (`liteDecor`).
//   2. No cartoon outlines at all — only while the window runs under 35 fps
//      (owner, 2026-12-21: the outlines are the game's look; a device that
//      holds 35 fps over a 5 s window keeps them, rung 1 is as far as it goes).
//
// A rung that did not lift the next window by 8 % is taken back and the
// ladder stops there for the session: a display capped at 30 Hz (a phone's
// power saving) is not a slow GPU, and must not lose its outlines for it.
// A rung that helped is remembered on the device, so a returning player
// starts on it. The pixel ratio is never on this ladder: the render rule is
// never to draw below the display's own ratio.
//
// `?perf=ladder-legacy` turns it off (the 2.6.2 baseline arm).
// `?quality=0|1|2` forces a rung (and stops the ladder).

import { perfFlag } from '@/use/perfVariants'
import { setOutlinesVisible } from '../models/toon'
import { setLiteDecor } from './sceneTier'
import { outlinesDroppedByWatch } from './outlineWatch'

export const LADDER_LEGACY = perfFlag('ladder-legacy')
/** Under this median frame rate a window steps down. */
export const LADDER_MIN_FPS = 50
/** A rung must lift the next window's median by this much, or it is undone. */
export const LADDER_GAIN = 1.08
export const LADDER_TOP = 2
/** The outlines (rung 2) go only under this median frame rate. */
export const OUTLINE_KEEP_FPS = 35
const WINDOW_MS = 5000
// v2 (2026-12-21): a rung 2 remembered under the old rule (outlines off under
// 50 fps) is not trusted; the device starts on rung 1 at most and is judged again.
const KEY = 'megadroid.quality2'
const OLD_KEY = 'megadroid.quality'

const param = (name: string): string | null => {
  try { return new URLSearchParams(window.location.search).get(name) } catch { return null }
}

const forced = ((): number | null => {
  const q = param('quality')
  if (q === null) return null
  const n = Number(q)
  return Number.isInteger(n) && n >= 0 && n <= LADDER_TOP ? n : null
})()
const forcedOutlines = param('outlines') === 'on' || param('outlines') === 'off'
const forcedDecor = param('decor') === 'on' || param('decor') === 'off'

const load = (): number => {
  if (forced !== null) return forced
  if (LADDER_LEGACY) return 0
  try {
    const n = Number(localStorage.getItem(KEY) ?? Math.min(1, Number(localStorage.getItem(OLD_KEY) ?? 0)))
    return Number.isInteger(n) && n >= 0 && n <= LADDER_TOP ? n : 0
  } catch { return 0 }
}
const save = (n: number): void => {
  try { localStorage.setItem(KEY, String(n)) } catch { /* private mode: this session only */ }
}

let step = 0
/** Done for this session: a rung was undone, the top was reached, or forced. */
let settled = forced !== null || LADDER_LEGACY
let playing = false
const samples: number[] = []
let sampled = 0
/** The window's median before the last rung, while the next one judges it. */
let judging: number | null = null

const apply = (n: number): void => {
  const was = step
  step = n
  if (!forcedDecor) setLiteDecor(n >= 1 ? true : null)
  if (forcedOutlines || outlinesDroppedByWatch()) return
  if (n >= 2 && was < 2) setOutlinesVisible(false)
  else if (n < 2 && was >= 2) setOutlinesVisible(true)
}

/** The rung in force (0: everything drawn). */
export const qualityStep = (): number => step

/** The median frame rate of a window of frame intervals (ms). Pure. */
export const windowFps = (intervals: readonly number[]): number => {
  if (!intervals.length) return 0
  const a = [...intervals].sort((x, y) => x - y)
  return 1000 / a[Math.floor(a.length / 2)]!
}

/**
 * The ladder's next move after a window at `fps`: 'down' a rung, 'undo' the
 * last one (it did not help), 'keep' it (it helped: remember it), or 'hold'.
 * Pure, for tests.
 */
export const ladderVerdict = (fps: number, at: number, before: number | null): 'down' | 'undo' | 'keep' | 'hold' => {
  if (before !== null) return fps >= before * LADDER_GAIN ? 'keep' : 'undo'
  if (fps < LADDER_MIN_FPS && at < LADDER_TOP - 1) return 'down'
  if (fps < OUTLINE_KEEP_FPS && at === LADDER_TOP - 1) return 'down'
  return 'hold'
}

const restart = (): void => { samples.length = 0; sampled = 0 }

/** Flux is in play (true) or not: a cutscene, a pause, a menu (false). */
export const ladderPlaying = (on: boolean): void => {
  if (on === playing) return
  playing = on
  restart()
}

/** Flux walked into another room: the window starts again past the door. */
export const ladderRoomEntry = (): void => { restart() }

/** Every frame, with its interval (ms). One branch while settled or idle. */
export const sampleLadderFrame = (ms: number): void => {
  if (settled || !playing) return
  if (ms > 0 && ms < 500) { samples.push(ms); sampled += ms }
  if (sampled < WINDOW_MS) return
  const fps = windowFps(samples)
  restart()
  const v = ladderVerdict(fps, step, judging)
  if (v === 'down') {
    judging = fps
    apply(step + 1)
  } else if (v === 'undo') {
    judging = null
    apply(step - 1)
    save(step)
    settled = true
  } else if (v === 'keep') {
    judging = null
    save(step)
    if (step >= LADDER_TOP) settled = true
  }
}

/** At boot: the rung this device ended on last time. */
export const initQualityLadder = (): void => {
  const n = load()
  if (n > 0) apply(n)
}

/** Test seam. */
export const __resetQualityLadder = (n = 0): void => {
  step = n
  settled = false
  playing = false
  judging = null
  restart()
}
