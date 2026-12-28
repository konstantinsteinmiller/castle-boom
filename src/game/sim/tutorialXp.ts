import type { Enemy } from './world'

/**
 * ─── The first mission's XP ─────────────────────────────────────────────────
 *
 * Every machine pays its own XP the moment it falls, all of it, and nothing
 * else moves the bar (owner, 2026-12-27: placed top-ups and XP held back read
 * as fake — a Hardhat filled a quarter of the bar, the Guardroid after it
 * nothing). The amounts are laid out so the levels come where they should:
 *
 * - level 2 in the round hall (its Hardhat at the latest), level 3 around the
 *   Stomper yard and the Wheel hall, and at the Scrapper's door the bar is a
 *   little short of level 4 for a Flux who shot every machine on his way: the
 *   Scrapper is the level-up;
 * - the hidden way skips six rooms of lessons, so finding it pays
 *   `HIDDEN_WAY_XP` (once a save): with its machines, level 4 before the
 *   Scrapper;
 * - what cannot fight back or falls to one shot (spy cams, the reward drone,
 *   training drones) pays `EASY_XP`.
 *
 * A replay pays like any other mission. `tests/game/tutorialXp.test.ts`.
 */

/** A machine's XP in the first mission, over its kind's. */
export const FIRST_XP_MUL = 1.15
/** …and what falls to one shot, or stands off the way (the belt hall's deck,
 *  #255: only the hidden way gives level 4 before the Scrapper). */
export const EASY_XP = 5
/** Finding the hidden way. */
export const HIDDEN_WAY_XP = 220
/** `profile.world.seen` once it is paid. */
export const HIDDEN_WAY_KEY = 'xp:hiddenWay'
/** Bolts for the shutter opening with every machine on the way down. */
export const SWEEP_BONUS = 30

export const firstMissionXp = (e: Pick<Enemy, 'boss' | 'spyCam' | 'bonus' | 'harmless' | 'armored' | 'aloft'>, xp: number): number =>
  e.boss ? xp : e.aloft || e.spyCam || e.bonus || (e.harmless && !e.armored) ? Math.min(xp, EASY_XP) : Math.round(xp * FIRST_XP_MUL)
