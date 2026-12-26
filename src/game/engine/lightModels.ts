import { perfFlag } from '@/use/perfVariants'
import { deviceTier, liteDecor } from './sceneTier'

/**
 * ─── Who gets the light models ───────────────────────────────────────────────
 *
 * A machine with a sculpt has two: the full one and a light one (about 40 % of
 * its triangles). A weak device always gets the light one. A medium device
 * gets it once it has been seen to struggle (owner, 2026-12-23): the median
 * frame of two windows of play running (`qualityLadder.ts` cuts them) stayed
 * under 35 fps. A strong device keeps the full one, but one that is so slow
 * that the quality ladder has already taken its decoration counts as medium.
 *
 * The verdict is remembered on the device for a week, then measured anew (a
 * phone in power saving runs at 30 whatever it draws). It takes effect the
 * next time a model is fetched, the next level or the retry: nobody is
 * swapped in front of the player.
 *
 * Any model with a light version may ask `lightModels()`: the bosses, the
 * mini-bosses, every sculpted enemy, Flux and the Shade do
 * (`models/hdBosses.ts`, `newFoes.ts`).
 *
 * `?perf=models-light` / `models-full` pins it.
 */
export const LIGHT_MODELS_FPS = 35
/** Windows in a row under it. One slow one is a busy room. */
export const LIGHT_MODELS_WINDOWS = 2
const KEPT_MS = 7 * 24 * 3600 * 1000
const KEY = 'megadroid.lightModels'

const PIN_LIGHT = perfFlag('models-light')
const PIN_FULL = perfFlag('models-full')

const remembered = (): boolean => {
  try {
    const age = Date.now() - Number(localStorage.getItem(KEY) ?? NaN)
    return age >= 0 && age < KEPT_MS
  } catch { return false }
}

let struggles: boolean | null = null
let slow = 0

/** Is the measuring still open? (Nothing to find out on a weak device, or once found.) */
export const modelWatchOpen = (): boolean => {
  if (PIN_LIGHT || PIN_FULL) return false
  return !(struggles ??= remembered()) && deviceTier() !== 'weak'
}

/** A window of play ran at `fps` (its median). */
export const noteModelWindow = (fps: number): void => {
  if (!modelWatchOpen()) return
  slow = fps < LIGHT_MODELS_FPS ? slow + 1 : 0
  if (slow < LIGHT_MODELS_WINDOWS) return
  struggles = true
  try { localStorage.setItem(KEY, String(Date.now())) } catch { /* private mode: this session only */ }
}

/** Does this device get the light models? */
export const lightModels = (): boolean => {
  if (PIN_LIGHT) return true
  if (PIN_FULL) return false
  const tier = deviceTier()
  if (tier === 'weak') return true
  // (The ladder's first rung takes the decoration: a strong one that needed it is medium.)
  return (tier === 'medium' || liteDecor()) && (struggles ??= remembered())
}

/** Test seam. */
export const __resetLightModels = (): void => { struggles = null; slow = 0 }
