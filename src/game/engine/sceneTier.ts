// ─── Lighter scenes for weak and mid-range devices (2026-12-04) ─────────────
//
// Measured on a throttled weak-phone profile (PERF-LEDGER): a mission frame is
// bound by triangles, most of them purely decorative level parts (window
// trims, wall caps, storey bands, baseboards, wall pipes, pilasters, light
// strips, set-dressing props) and the cartoon outlines drawn round them.
//
// - `liteDecor()`: build levels WITHOUT that decoration. On for a weak device
//   (weak GPU, little RAM, few cores: desktop or touch) and for a mid-range
//   touch device (<= 4 cores or <= 4 GB reported). Everything a player reads
//   stays: floors, walls, ledge lips, ladders, spikes, cover pillars, doors.
//   `?decor=off|on` forces it.
// - The outline watchdog (`outlineWatch.ts`) drops the outlines on a weak
//   device still under 15 fps with that done.

import { deviceClass } from '@/use/deviceProfile'
import { sceneQuality } from './quality'
import { touchFirst } from './input'
import { perfFlag } from '@/use/perfVariants'
import { bareTier } from './bareTier'

const param = (name: string): string | null => {
  try { return new URLSearchParams(window.location.search).get(name) } catch { return null }
}

/** A touch device that reports mid-range hardware (Chrome-only numbers; an
 *  iPhone reports neither and is not counted). */
const midTouch = (): boolean => {
  if (typeof navigator === 'undefined' || !touchFirst()) return false
  const nav = navigator as Navigator & { deviceMemory?: number }
  const fewCores = typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency <= 4
  const smallRam = typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 4
  return fewCores || smallRam
}

let lite: boolean | null = null
export const liteDecor = (): boolean => {
  if (bareTier()) return true
  if (lite !== null) return lite
  const q = param('decor')
  if (q === 'off') return (lite = true)
  if (q === 'on') return (lite = false)
  if (typeof window === 'undefined') return (lite = false)
  return (lite = deviceClass() === 'weak' || midTouch())
}
/** Test seam. */
export const setLiteDecor = (v: boolean | null): void => { lite = v }

/**
 * The device's tier for show pieces (#perf-Analysis 2026-12-20):
 * - `weak`: a weak GPU, tiny RAM or two cores (`deviceClass`);
 * - `medium`: lite decor or the low scenery on a device that is not weak
 *   (a mid-range phone, an iPhone);
 * - `strong`: everything else.
 * `?tier=weak|medium|strong` pins it (`bare`: `bareTier.ts`).
 */
export type DeviceTier = 'weak' | 'medium' | 'strong'
let tier: DeviceTier | null = null
export const deviceTier = (): DeviceTier => {
  // (The weakest settings are the weak tier's and then some: `bareTier.ts`)
  if (bareTier()) return 'weak'
  if (tier) return tier
  const q = param('tier')
  if (q === 'weak' || q === 'medium' || q === 'strong') return (tier = q)
  if (typeof window === 'undefined') return (tier = 'strong')
  let weak = false
  try { weak = deviceClass() === 'weak' } catch { /* no WebGL to ask */ }
  if (weak) return (tier = 'weak')
  return (tier = liteDecor() || sceneQuality() === 'low' ? 'medium' : 'strong')
}
/** Test seam. */
export const setDeviceTier = (v: DeviceTier | null): void => { tier = v }

/**
 * The intro ran slower than this (median, fps): the device is slow whatever
 * its GPU is called. A laptop's Iris Xe on a 2x screen, "strong" by name,
 * showed the first level at 12-18 fps (Poki, 2026-12-26).
 */
export const SLOW_INTRO_FPS = 24
/** Fewer frames than this say nothing (a film skipped at once). */
const INTRO_FRAMES_MIN = 12
let slowIntro = false
/** The intro is over: its frame times (ms). Returns whether it was slow. */
export const noteIntroPace = (ms: readonly number[]): boolean => {
  if (ms.length < INTRO_FRAMES_MIN) return slowIntro
  const a = [...ms].sort((x, y) => x - y)
  slowIntro = 1000 / a[a.length >> 1]! < SLOW_INTRO_FPS
  return slowIntro
}
/** Test seam. */
export const setSlowIntro = (v: boolean): void => { slowIntro = v }

/**
 * Dr. Vex's warship over the tutorial (owner, 2026-12-26: none of it on weak
 * devices): not on a weak device, nor on one whose intro just ran slowly, nor
 * on the weakest settings (`bareTier.ts`), found out while it flies. The
 * drones it would drop beam in instead. `?perf=ship-weak-legacy`: always.
 */
const SHIP_WEAK_LEGACY = perfFlag('ship-weak-legacy')
export const tutorialShipOn = (): boolean => !bareTier() && (SHIP_WEAK_LEGACY || (deviceTier() !== 'weak' && !slowIntro))

/**
 * The red hero's duel with a Steel Hound in the tutorial's round hall (#236):
 * behind VITE_APP_FIGHT_SHOW_OFF, on every device (a weak one with the light
 * models, `models/bossModels.ts`).
 */
export const fightShowOn = (): boolean => import.meta.env.VITE_APP_FIGHT_SHOW_OFF === 'true'
