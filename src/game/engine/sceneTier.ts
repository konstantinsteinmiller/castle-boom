import { deviceClass, isAppleTouch } from '@/use/deviceProfile'
import { touchFirst } from './touch'

/**
 * ─── How much there is to draw ───────────────────────────────────────────────
 *
 * Three tiers: fewer bricks fly, fewer puffs, a smaller shadow map or none.
 * The rules, the walls and what the player reads are the same on all of them,
 * and the picture is never drawn below the display's own pixels.
 *
 * The device's own word comes first (GPU name, RAM, cores), then what it really
 * manages: the median frame over windows of play. A strong tier that runs under
 * `LOW_FPS` goes one down, and is given back when that did not help (a display
 * capped at 30 Hz is not a slow device). The verdict is kept for a week.
 *
 * `?tier=weak|medium|strong` pins it.
 */
export type DeviceTier = 'weak' | 'medium' | 'strong'
const TIERS: readonly DeviceTier[] = ['weak', 'medium', 'strong']

/** Under this median a window steps down; under `POOR_FPS` the battle on screen gets lighter at once. */
export const LOW_FPS = 42
export const POOR_FPS = 26
/** The lower tier must lift the median by this much, or it is taken back. */
export const TIER_GAIN = 1.08
const WINDOW_MS = 4000
const KEPT_MS = 7 * 24 * 3600 * 1000
const KEY = 'castleboom.tier'

const param = (name: string): string | null => {
  try { return new URLSearchParams(window.location.search).get(name) } catch { return null }
}

const byDevice = (): DeviceTier => {
  if (typeof window === 'undefined') return 'strong'
  try { if (deviceClass() === 'weak') return 'weak' } catch { /* no WebGL to ask */ }
  const nav = navigator as Navigator & { deviceMemory?: number }
  const small = (typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency <= 4)
    || (typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 4)
  return isAppleTouch() || (touchFirst() && small) ? 'medium' : 'strong'
}

const remembered = (): DeviceTier | null => {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { at?: number; tier?: string } | null
    const age = Date.now() - Number(o?.at ?? NaN)
    return o && age >= 0 && age < KEPT_MS && TIERS.includes(o.tier as DeviceTier) ? o.tier as DeviceTier : null
  } catch { return null }
}
const remember = (t: DeviceTier): void => {
  try { localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), tier: t })) } catch { /* this session only */ }
}

let tier: DeviceTier | null = null
let settled = false
/** The median before the last step down, while the next battle judges it. */
let before: number | null = null

export const deviceTier = (): DeviceTier => {
  if (tier) return tier
  const q = param('tier')
  if (TIERS.includes(q as DeviceTier)) { settled = true; return (tier = q as DeviceTier) }
  const own = byDevice(), kept = remembered()
  tier = kept && TIERS.indexOf(kept) < TIERS.indexOf(own) ? kept : own
  if (tier === 'weak') settled = true
  return tier
}

/** What a window at `fps` says. Pure. */
export const tierVerdict = (fps: number, was: number | null): 'down' | 'undo' | 'keep' | 'hold' => {
  if (was !== null) return fps >= was * TIER_GAIN ? 'keep' : 'undo'
  return fps < LOW_FPS ? 'down' : 'hold'
}

const samples: number[] = []
let sampled = 0
/** The battle's own tier: a step down counts from the next battle on. */
let builtAs: DeviceTier | null = null
export const noteBuilt = (t: DeviceTier): void => { builtAs = t; samples.length = 0; sampled = 0 }

/** Every frame of play, with its interval (ms). True: too slow, lighten the scene now. */
export const sampleFrame = (ms: number): boolean => {
  if (settled || !builtAs || builtAs !== tier || ms <= 0 || ms > 500) return false
  samples.push(ms)
  sampled += ms
  if (sampled < WINDOW_MS) return false
  samples.sort((a, b) => a - b)
  const fps = 1000 / samples[samples.length >> 1]!
  samples.length = 0
  sampled = 0
  const v = tierVerdict(fps, before)
  const at = TIERS.indexOf(tier)
  if (v === 'down') {
    before = fps
    tier = TIERS[Math.max(0, at - 1)]!
    remember(tier)
    return fps < POOR_FPS
  }
  if (v === 'undo') { tier = TIERS[Math.min(2, at + 1)]!; before = null; settled = true; remember(tier) }
  if (v === 'keep') { before = null; settled = tier === 'weak' }
  return false
}

/**
 * Whether the sun throws shadows: `VITE_APP_SHADOWS=true`, and then on strong devices
 * only (they draw nearly every triangle a second time). `?shadows=on|off` shows either
 * on a strong one.
 */
export const shadowsOn = (t: DeviceTier): boolean => {
  const asked = param('shadows')
  return t === 'strong' && (asked ? asked === 'on' : import.meta.env.VITE_APP_SHADOWS === 'true')
}

/** Test seam. */
export const setDeviceTier = (v: DeviceTier | null): void => { tier = v; settled = false; before = null; builtAs = null; samples.length = 0; sampled = 0 }
