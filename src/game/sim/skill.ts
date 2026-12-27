/**
 * ─── How good the player is, live ────────────────────────────────────────────
 *
 * A score from 0 to 100, kept up to date shot by shot and attack by attack
 * while he plays, in every build (`dev/fightStats.ts` judges a finished boss
 * fight for `/fight-analysis`; this one steers the game). Four parts, each an
 * average that forgets: the last dozen things he did count, last week's do not.
 *
 *  - **defence** (40): what became of attacks that were going to hit him. Really
 *    dodged or perfectly blocked 1, blocked 0.6, hit 0. An attack that would have
 *    missed anyway says nothing.
 *  - **aim** (25): shots aimed at a machine or a boss (inside a narrow window
 *    round it) that struck. A charged one weighs three times a quick one. One who
 *    is attacked and cannot bring any machine before his sights (a trackpad, a
 *    thumb that does not get round) aims at nothing: that counts against it too.
 *  - **health** (20): how little he loses while he is fought.
 *  - **timing** (15): perfect releases among the charged shots.
 *
 * What it steers (`Foresight` puts it on the machines):
 *
 *  | score | pause between attacks | walking speed | aim |
 *  | ≤ 10  | +20 %, a machine ×2.6 | −10 %        | where he stands |
 *  | 50    | as built              | as built      | where he stands |
 *  | > 60  | shorter               | faster        | where he is going |
 *  | > 80  | shorter               | faster        | …and how he usually gets away |
 *  | ≥ 90  | −20 %                 | +20 %         | |
 *
 * A challenge room's mini-boss also gives him less warning: 10 % less at 20 to
 * 40, 40 % less from 80 on (`warnMul`). A boss does from 50 on: 10 % less there,
 * 30 % at 80, 40 % from 90 (`bossWarnMul`).
 *
 * Health and damage are not its business: `adaptive.ts` and `bossTempo.ts` go on
 * doing those. Pure; pinned by `tests/game/skill.test.ts`.
 */

/** A player nobody knows yet. */
export const SKILL_START = 50
/** Above this machines lead him; above that they learn his ways. */
export const LEAD_ABOVE = 60
export const LEARN_ABOVE = 80
/** The scores at which the tempo is as slow, and as quick, as it gets. */
export const SKILL_WEAK = 10
export const SKILL_EXPERT = 90
/** Time between attacks and walking speed at the two ends. */
export const PAUSE_WEAK = 1.2
export const PAUSE_EXPERT = 0.8
export const SPEED_WEAK = 0.9
export const SPEED_EXPERT = 1.2

const clamp = (n: number): number => Math.max(0, Math.min(1, n))
const between = (skill: number, weak: number, expert: number): number =>
  skill >= SKILL_START
    ? 1 + (expert - 1) * clamp((skill - SKILL_START) / (SKILL_EXPERT - SKILL_START))
    : 1 + (weak - 1) * clamp((SKILL_START - skill) / (SKILL_START - SKILL_WEAK))

const along = (points: ReadonlyArray<readonly [number, number]>, skill: number): number => {
  let was = points[0]!
  if (skill <= was[0]) return was[1]
  for (const p of points) {
    if (skill <= p[0]) return p[0] === was[0] ? p[1] : was[1] + (p[1] - was[1]) * (skill - was[0]) / (p[0] - was[0])
    was = p
  }
  return was[1]
}

/** Time between two attacks of a boss or mini-boss, against its own number. */
export const pauseMul = (skill: number): number => between(skill, PAUSE_WEAK, PAUSE_EXPERT)
/** …of an ordinary machine: many of them come at once, so a player who is in real
 *  trouble gets far longer breaks from them than from a boss: [score, ×], straight between.
 *  (The pause is about 40 % of a machine's round; walking up, winding up and striking
 *  are the rest. ×2.6 makes it two thirds longer from attack to attack.) */
export const MOB_PAUSE: ReadonlyArray<readonly [number, number]> = [[10, 2.6], [20, 2.1], [35, 1.4], [SKILL_START, 1]]
export const mobPauseMul = (skill: number): number => (skill >= SKILL_START ? pauseMul(skill) : along(MOB_PAUSE, skill))
/** …and its walking speed. */
export const speedMul = (skill: number): number => between(skill, SPEED_WEAK, SPEED_EXPERT)
/** How much of his way a machine aims ahead (0: at where he stands). */
export const leadShare = (skill: number): number => skill > LEAD_ABOVE ? 0.5 + 0.5 * clamp((skill - LEAD_ABOVE) / (LEARN_ABOVE - LEAD_ABOVE)) : 0
/** The distance a boss keeps from an expert, against its own: from LEARN_ABOVE
 *  on it comes closer, for a better hit, all of it at SKILL_EXPERT. */
export const BAND_EXPERT = 0.7
export const bandMul = (skill: number): number => 1 + (BAND_EXPERT - 1) * clamp((skill - LEARN_ABOVE) / (SKILL_EXPERT - LEARN_ABOVE))
export const learns = (skill: number): boolean => skill > LEARN_ABOVE

/** A mini-boss's wind-up, against its own: [score, share], straight between. */
export const WARN: ReadonlyArray<readonly [number, number]> = [[10, 1], [20, 0.9], [40, 0.9], [80, 0.6]]
export const warnMul = (skill: number): number => along(WARN, skill)
/** …and a boss's: as built for whoever is still learning, then ever shorter. */
export const BOSS_WARN: ReadonlyArray<readonly [number, number]> = [[45, 1], [SKILL_START, 0.9], [80, 0.7], [90, 0.6]]
export const bossWarnMul = (skill: number): number => along(BOSS_WARN, skill)
/** …but never shorter than a player needs to see it and press (s). */
export const WARN_LEAST = 0.45

export type PartId = 'defence' | 'aim' | 'health' | 'timing'
export const PART_IDS: readonly PartId[] = ['defence', 'aim', 'health', 'timing']
export const PART_POINTS: Readonly<Record<PartId, number>> = { defence: 40, aim: 25, health: 20, timing: 15 }
/** What one thing he did moves its part by: about a dozen of them make a new picture. */
const RATE: Readonly<Record<PartId, number>> = { defence: 0.09, aim: 0.05, health: 0.1, timing: 0.1 }

/** Hitting this share of the shots he aims is no feat, that share is full marks. */
const AIM_FROM = 0.4
const AIM_FULL = 0.9
/** Perfect among the charged shots: full marks. */
const TIMING_FULL = 0.75
/** What a part's running average earns (0..1), and back. The average runs over the
 *  plain share (of hits, of perfect releases); only its marks are bent and
 *  clamped, so the order of hits and misses does not matter. */
const marks = (id: PartId, x: number): number =>
  clamp(id === 'aim' ? (x - AIM_FROM) / (AIM_FULL - AIM_FROM) : id === 'timing' ? x / TIMING_FULL : x)
const shareOf = (id: PartId, m: number): number =>
  id === 'aim' ? AIM_FROM + m * (AIM_FULL - AIM_FROM) : id === 'timing' ? m * TIMING_FULL : m
/** A charged shot says this much more than a quick one, and one the lock-on aimed for him this much less. */
export const CHARGED_WEIGHT = 3
export const ASSISTED_WEIGHT = 0.5
/** Attacked for this long (s) with no machine near his sights: he cannot turn to them, as bad as a missed shot of this weight. */
export const LOST_S = 3.5
const LOST_WEIGHT = 2
/** Every HEALTH_BEAT s of being fought are judged: this share of his bar lost in one scores nothing. */
export const HEALTH_BEAT = 10
const HEALTH_LOST = 0.25
/** A knock-out takes this share off every part. */
const DOWN_MUL = 0.85

export type Answer = 'dodge' | 'parry' | 'block' | 'hit'
const ANSWER: Readonly<Record<Answer, number>> = { dodge: 1, parry: 1, block: 0.6, hit: 0 }

export interface SkillCounts { dodges: number; parries: number; blocks: number; hits: number; quickHit: number; quickMissed: number; chargedHit: number; chargedMissed: number; perfect: number }

export class SkillMeter {
  /** Each part's running average, 0..1 (`marks` makes points of it). */
  readonly parts: Record<PartId, number>
  /** This mission's tally, for the readout and tests. */
  readonly counts: SkillCounts = { dodges: 0, parries: 0, blocks: 0, hits: 0, quickHit: 0, quickMissed: 0, chargedHit: 0, chargedMissed: 0, perfect: 0 }
  /** Something moved it since `save()`. */
  changed = false
  private foughtT = 0
  private lostT = 0
  private lost = 0

  /** `saved`: the four parts in percent, as `save()` gave them (anything else: a stranger). */
  constructor(saved?: unknown) {
    const ok = Array.isArray(saved) && saved.length === PART_IDS.length && saved.every(n => typeof n === 'number' && Number.isFinite(n))
    this.parts = Object.fromEntries(PART_IDS.map((id, i) => [id, shareOf(id, ok ? clamp((saved as number[])[i]! / 100) : SKILL_START / 100)])) as Record<PartId, number>
  }

  get score(): number {
    return PART_IDS.reduce((s, id) => s + PART_POINTS[id] * marks(id, this.parts[id]), 0)
  }

  save(): number[] {
    this.changed = false
    return PART_IDS.map(id => Math.round(marks(id, this.parts[id]) * 100))
  }

  private note(id: PartId, x: number, weight = 1): void {
    this.parts[id] += (clamp(x) - this.parts[id]) * Math.min(0.5, RATE[id] * weight)
    this.changed = true
  }

  /** What he made of an attack that was going to hit him. */
  attack(a: Answer): void {
    this.note('defence', ANSWER[a])
    this.counts[a === 'hit' ? 'hits' : a === 'parry' ? 'parries' : a === 'block' ? 'blocks' : 'dodges']++
  }

  /** A shot he aimed at a machine, and whether it struck. `assisted`: the lock-on aimed it. */
  shot(charged: boolean, landed: boolean, assisted = false): void {
    this.note('aim', landed ? 1 : 0, (charged ? CHARGED_WEIGHT : 1) * (assisted ? ASSISTED_WEIGHT : 1))
    this.counts[charged ? (landed ? 'chargedHit' : 'chargedMissed') : landed ? 'quickHit' : 'quickMissed']++
  }

  /** `dt` s in which machines were after him; `faced`: one of them was before his sights. */
  facing(dt: number, faced: boolean): void {
    this.lostT = Math.max(0, this.lostT + (faced ? -2 * dt : dt))
    if (this.lostT < LOST_S) return
    this.lostT = 0
    this.note('aim', 0, LOST_WEIGHT)
  }

  /** A charged shot at a machine left the buster: let go in the perfect moment?
   *  (`overload`: held on for the full overload, a choice, not a slip) */
  release(perfect: boolean, overload = false): void {
    if (overload && !perfect) return
    this.note('timing', perfect ? 1 : 0)
    if (perfect) this.counts.perfect++
  }

  /** `dt` s of being fought, in which he lost `lost` (a share of his health bar). */
  fought(dt: number, lost: number): void {
    this.foughtT += dt
    this.lost += Math.max(0, lost)
    if (this.foughtT < HEALTH_BEAT) return
    this.note('health', 1 - this.lost / HEALTH_LOST)
    this.foughtT = 0
    this.lost = 0
  }

  down(): void {
    for (const id of PART_IDS) this.parts[id] = shareOf(id, marks(id, this.parts[id]) * DOWN_MUL)
    this.changed = true
  }
}
