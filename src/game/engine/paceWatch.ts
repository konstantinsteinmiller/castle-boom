import { shallowRef } from 'vue'
import { perfFlag } from '@/use/perfVariants'

/**
 * ─── What a weak device gives up when it cannot hold 30 fps ──────────────────
 *
 * Measured by the outline watchdog's 3 s windows after Flux lands, on weak
 * devices only, in this order:
 *
 *   1. The game's logic at 30 steps a second instead of 60. Drawing stays
 *      interpolated. At 14 fps it computed 4 to 5 steps for every picture.
 *   2. A phone: the picture at 90 % of the screen, then 80 %, with a frame
 *      round it (`GameScene.vue`). Every pixel stays a pixel of the display:
 *      smaller, never softer (this replaced the 2x pixel cap of 2026-12-05).
 *
 * A picture that got smaller without lifting the frame rate by 6 % is taken
 * back: that phone waits for its processor, not its graphics chip. One with
 * clear room above 30 fps grows again, a step at a time, as long as it holds:
 * a level still settling in must not cost a phone its full picture. The result
 * is kept on the device for a week, then measured anew.
 *
 * `?logic=30|60` and `?playfield=90|80|full` pin either for QA.
 */

/** At or above this median a device is left alone: a display capped at 30 Hz
 *  (a phone's power saving) is not a slow device. */
export const PACE_MIN_FPS = 29
/** A smaller picture must lift the frame rate by this much, or it goes. */
export const PACE_GAIN = 1.06
/** From here a smaller picture may grow a step (23-27 % more pixels). */
export const PACE_ROOM_FPS = 38
export const PICTURE_SHARES = [1, 0.9, 0.8] as const

const KEPT_MS = 7 * 24 * 3600 * 1000
const KEY = 'megadroid.pace'
const LEGACY = perfFlag('pace-legacy')

const param = (name: string): string | null => {
  try { return new URLSearchParams(window.location.search).get(name) } catch { return null }
}
const pinnedHz = ((): 30 | 60 | null => {
  const v = param('logic')
  return v === '30' ? 30 : v === '60' || LEGACY ? 60 : null
})()
const pinnedShare = ((): number | null => {
  const v = param('playfield')
  return v === '90' ? 0.9 : v === '80' ? 0.8 : v === 'full' || LEGACY ? 1 : null
})()

export interface Pace { hz: 30 | 60; share: number }

const load = (): Pace => {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { at?: number; hz?: number; share?: number } | null
    const age = Date.now() - Number(o?.at ?? NaN)
    if (o && age >= 0 && age < KEPT_MS) {
      return { hz: o.hz === 30 ? 30 : 60, share: (PICTURE_SHARES as readonly number[]).includes(o.share!) ? o.share! : 1 }
    }
  } catch { /* private mode, or not ours */ }
  return { hz: 60, share: 1 }
}

const kept = load()
let hz: 30 | 60 = pinnedHz ?? kept.hz
/** The picture's share of the screen, each way (1: all of it). */
export const pictureShare = shallowRef(pinnedShare ?? kept.share)
/** Logic steps a second, for a mode that can play at either (`app.ts`). */
export const logicHz = (): 30 | 60 => hz

/** The window's median before the last smaller picture, while this one judges it. */
let before: number | null = null
/** The picture just grew a step: this window says whether it holds. */
let growing = false
/** The picture's size is decided: no more of it this session. */
let shareSettled = pinnedShare !== null

const save = (): void => {
  try { localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), hz, share: pictureShare.value })) } catch { /* this session only */ }
}

/**
 * The verdict after a window of play at `fps`; `phone`: may its picture get
 * smaller? Returns whether something changed and should be measured again.
 */
export const paceStep = (fps: number, phone: boolean): boolean => {
  const at = (PICTURE_SHARES as readonly number[]).indexOf(pictureShare.value)
  if (before !== null) {
    const helped = fps >= before * PACE_GAIN
    before = null
    if (!helped) {
      shareSettled = true
      pictureShare.value = PICTURE_SHARES[at - 1]!
      save()
      return false
    }
    save()
  }
  if (growing) {
    growing = false
    if (fps < PACE_MIN_FPS) {
      shareSettled = true
      pictureShare.value = PICTURE_SHARES[at + 1]!
      save()
      return false
    }
    save()
  }
  if (fps >= PACE_MIN_FPS) {
    if (shareSettled || at <= 0 || fps < PACE_ROOM_FPS) return false
    growing = true
    pictureShare.value = PICTURE_SHARES[at - 1]!
    return true
  }
  if (hz === 60 && pinnedHz === null) {
    hz = 30
    save()
    return true
  }
  if (!phone || shareSettled || at < 0 || at >= PICTURE_SHARES.length - 1) return false
  before = fps
  pictureShare.value = PICTURE_SHARES[at + 1]!
  return true
}

/** The weakest settings (`bareWatch.ts`): all of it at once, not measured step by step. */
export const paceFloor = (): void => {
  hz = pinnedHz ?? 30
  pictureShare.value = pinnedShare ?? PICTURE_SHARES[PICTURE_SHARES.length - 1]!
  before = null
  growing = false
  shareSettled = true
  save()
}
/** They were not needed after all: everything back. */
export const paceLift = (): void => {
  hz = pinnedHz ?? 60
  pictureShare.value = pinnedShare ?? 1
  save()
}

/** Test seam. */
export const __resetPace = (p: Pace = load()): void => {
  hz = p.hz
  pictureShare.value = p.share
  before = null
  growing = false
  shareSettled = false
}
