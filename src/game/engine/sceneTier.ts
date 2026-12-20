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
 * `?tier=weak|medium|strong` pins it.
 */
export type DeviceTier = 'weak' | 'medium' | 'strong'
let tier: DeviceTier | null = null
export const deviceTier = (): DeviceTier => {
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
 * The salvage bay's window onto the red hero's fight (#221): behind
 * VITE_APP_FIGHT_SHOW_OFF, and never on a weak device, which gets the plain
 * wall (owner, 2026-12-20: strong devices keep the show).
 */
export const fightShowOn = (): boolean =>
  import.meta.env.VITE_APP_FIGHT_SHOW_OFF === 'true' && deviceTier() !== 'weak'
