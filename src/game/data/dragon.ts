import type { Build } from '../battle/dragon/rig'

/**
 * ─── The Hatchling (VITE_APP_DRAGON) ─────────────────────────────────────────
 *
 * The first castle that falls has an egg in its rubble. What hatches stays with the
 * gunner. He grows one step on every new day the player comes back (missed days cost
 * nothing: he never starves, shrinks or leaves), is grown out at step 7 and an elder at
 * step 20. Devastating blows fill his meter; full, he flies once along a line the
 * player draws and burns what lies under it. After every castle won he may eat one
 * thing from the rubble; what he ate most of shapes him. All the numbers are here, and
 * nothing of three.js.
 */

const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('dragon')
/** (`?dragon=on|off` pins it for a look, `?dragon=1`..`20` with a dragon of that step.) */
export const dragon = {
  on: asked ? asked !== 'off' : import.meta.env.VITE_APP_DRAGON === 'true',
  /** A step to look at, whatever the save says (0: the save's own). */
  pinned: Math.min(20, Math.max(0, Math.floor(Number(asked)) || 0))
}

/** Grown out, and as old as they get. */
export const GROWN = 7
export const ELDER = 20
/** The stages the menu names, by the step they begin at. */
export const STAGES = [{ id: 'hatchling', from: 1 }, { id: 'youngling', from: 3 }, { id: 'flier', from: 5 }, { id: 'grown', from: GROWN }, { id: 'veteran', from: 13 }, { id: 'elder', from: ELDER }] as const
export type StageId = (typeof STAGES)[number]['id']
export const stageOf = (step: number): StageId => [...STAGES].reverse().find(s => step >= s.from)?.id ?? 'hatchling'

export const FOODS = ['ice', 'iron', 'gold'] as const
export type Food = (typeof FOODS)[number]
/** So many meals of one kind and it shows in full. */
export const FULL_OF = 6

export interface DragonSave {
  /** 0: no dragon yet. */
  step: number
  /** The day of his last growth, as the player's own calendar has it (2026-12-31). */
  day: string
  /** How full his meter is (0..1): it goes with him from castle to castle. */
  meter: number
  ate: Record<Food, number>
  /** Meals waiting in the rubble. */
  meals: number
  /** The step the player has seen him at: a higher one is news. */
  seen: number
  /** The step a banner has told of. */
  told: number
}
export const noDragon = (): DragonSave => ({ step: 0, day: '', meter: 0, ate: { ice: 0, iron: 0, gold: 0 }, meals: 0, seen: 0, told: 0 })

const count = (v: unknown, most: number): number => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? Math.min(most, Math.max(0, n)) : 0 }
/** Whatever a save holds, made whole. */
export const dragonFrom = (v: unknown): DragonSave => {
  const s = (v && typeof v === 'object' && !Array.isArray(v) ? v : {}) as Partial<DragonSave>, step = count(s.step, ELDER)
  return {
    step, day: typeof s.day === 'string' && /^\d{4}-\d\d-\d\d$/.test(s.day) ? s.day : '', meter: Math.min(1, Math.max(0, Number(s.meter) || 0)),
    ate: { ice: count(s.ate?.ice, 999), iron: count(s.ate?.iron, 999), gold: count(s.ate?.gold, 999) }, meals: count(s.meals, MEALS_KEPT), seen: count(s.seen, ELDER), told: count(s.told, ELDER)
  }
}
export const MEALS_KEPT = 5

/** The player's own calendar day. */
export const dayOf = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Out of the egg. */
export const hatch = (s: DragonSave, today: string): void => { if (s.step) return; s.step = s.seen = s.told = 1; s.day = today }
/** The player is back: one step for a new day, never two at once. (A clock set back brings nothing.) */
export const comeBack = (s: DragonSave, today: string): boolean => {
  if (!s.step || s.step >= ELDER || (s.day && today <= s.day)) return false
  s.step++
  s.day = today
  return true
}
export const feed = (s: DragonSave, food: Food): boolean => {
  if (!s.step || s.meals < 1) return false
  s.meals--
  s.ate[food]++
  return true
}
/** What he is made of: the food he ate most, and how much it shows (0..1). */
export const madeOf = (s: Pick<DragonSave, 'ate'>): { food: Food | null; much: number } => {
  const best = [...FOODS].sort((a, b) => s.ate[b] - s.ate[a])[0]!, n = s.ate[best]
  return n ? { food: best, much: Math.min(1, n / FULL_OF) } : { food: null, much: 0 }
}

// ─── How he looks ────────────────────────────────────────────────────────────

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
/** How grown up (0 hatched, 1 at step 7), and how old beyond that (1 at step 20). */
export const youth = (step: number): number => Math.min(1, Math.max(0, (step - 1) / (GROWN - 1)))
export const years = (step: number): number => Math.min(1, Math.max(0, (step - GROWN) / (ELDER - GROWN)))
/** His proportions at a step: a hatchling is all head, eyes and belly; an elder is horn and wing. */
export const buildAt = (step: number): Build => {
  const y = youth(step), o = years(step), s = y * y * (3 - 2 * y)
  return {
    size: lerp(0.24, 1, y ** 1.25) * lerp(1, 1.6, o),
    head: lerp(1.95, 1, s) * lerp(1, 1.06, o), eye: lerp(1.6, 1, s), snout: lerp(0.54, 1, s),
    neck: lerp(0.56, 1, s) * lerp(1, 1.05, o), tail: lerp(0.52, 1, s) * lerp(1, 1.06, o),
    wing: lerp(0.62, 1, s) * lerp(1, 1.14, o), leg: lerp(1.12, 1, s) * lerp(1, 1.05, o), horn: lerp(0.22, 1, y) * lerp(1, 1.55, o)
  }
}
/** What each food dyes his skin, and how dark he has become with the years. */
export const DYES: Record<Food, string> = { ice: '#6fb4ff', iron: '#a9b2c4', gold: '#ffc23c' }
export const shadeAt = (step: number): number => lerp(lerp(1.22, 1, youth(step)), 0.72, years(step))

// ─── What he can do ──────────────────────────────────────────────────────────

/** How long a line one breath burns (metres; a module of a castle is 4). */
export const breathAt = (step: number): number => Math.round(lerp(lerp(8, 22, youth(step)), 40, years(step)))
/** How much of a storey's strength the fire takes where it passes: next to nothing at first, all of it from an elder. */
export const heatAt = (step: number, s: Pick<DragonSave, 'ate'> | null = null): number => {
  const m = s ? madeOf(s) : null
  return lerp(lerp(0.10, 0.60, youth(step)), 0.95, years(step)) * (m?.food === 'iron' ? 1 + 0.25 * m.much : 1)
}
/** How far beside the line it still burns (metres); frost spreads. */
export const wideAt = (step: number, s: Pick<DragonSave, 'ate'> | null = null): number => {
  const m = s ? madeOf(s) : null
  return lerp(lerp(1.5, 2.6, youth(step)), 3.6, years(step)) * (m?.food === 'ice' ? 1 + 0.3 * m.much : 1)
}
/** Fire goes on for so many turns, a storey higher each, and takes this share of what it took first. */
export const SMOULDERS = 2
export const SMOULDER = 0.45

/** A blow that counts: this much of the castle in one volley (share). */
export const DEVASTATING = 0.08
/** What the meter gets for a volley: more for each devastating one in a row. `lost`: the castle's share it broke. */
export const chargeFor = (lost: number, felled: number, combo: number, s: Pick<DragonSave, 'ate'> | null = null): number => {
  const m = s ? madeOf(s) : null
  const blow = lost >= DEVASTATING ? lost * 2.4 : lost * 0.8
  return (blow + felled * 0.08) * (1 + 0.25 * Math.min(4, Math.max(0, combo - 1))) * (m?.food === 'gold' ? 1 + 0.35 * m.much : 1)
}
