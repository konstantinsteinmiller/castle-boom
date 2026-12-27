import type { FightRow } from './fightRow'

/**
 * What the boss was like at one moment of a recorded fight, one line of
 * `tests/boss-fights-samples.csv`: as the fight began, every `SAMPLE_S`
 * seconds of play, as its second half began and at the end. `started_at` and
 * `boss` say which fight. '' = this boss has no such number.
 */
export const SAMPLE_S = 5

type Num = number | ''
export interface FightSample {
  started_at: string
  boss: string
  /** Simulated seconds of play since the fight began. */
  t_s: number
  at: 'start' | 'beat' | 'half' | 'end'
  boss_hp: number
  boss_max_hp: number
  /** 2 below half health. */
  phase: number
  /** What it was doing, and its latest attack. */
  state: string
  attack: string
  /** The live skill score the boss plays to (0..100). */
  skill: Num
  /** Its own pause between attacks and walking speed as built, what the score makes of them (×), and both now. */
  pause_base_s: Num
  pause_mul: Num
  pause_s: Num
  speed_base: Num
  speed_mul: Num
  speed: Num
  /** The pause it really took last (its phase and the dice in it). */
  last_pause_s: Num
  /** The length of its latest wind-up. */
  warning_s: Num
  /** The distance it wants to keep (m), and what the score makes of its own (×). */
  keeps_from: Num
  keeps_to: Num
  distance_mul: Num
  /** Its real distance to Flux on average since the last sample (m). */
  distance: Num
  damage: number
  /** The share of a hit's damage it takes. */
  takes: Num
  leads: 'yes' | 'no'
  learns: 'yes' | 'no'
  /** Other machines fighting at its side. */
  helpers: number
  player_hp: number
  player_max_hp: number
  /** Since the last sample. */
  attacks: number
  hits_taken: number
  damage_dealt: number
  damage_taken: number
}

export const SAMPLE_COLUMNS: ReadonlyArray<readonly [keyof FightSample, 'text' | 'num']> = [
  ['started_at', 'text'], ['boss', 'text'], ['t_s', 'num'], ['at', 'text'], ['boss_hp', 'num'], ['boss_max_hp', 'num'], ['phase', 'num'], ['state', 'text'], ['attack', 'text'],
  ['skill', 'num'], ['pause_base_s', 'num'], ['pause_mul', 'num'], ['pause_s', 'num'], ['speed_base', 'num'], ['speed_mul', 'num'], ['speed', 'num'],
  ['last_pause_s', 'num'], ['warning_s', 'num'], ['keeps_from', 'num'], ['keeps_to', 'num'], ['distance_mul', 'num'], ['distance', 'num'],
  ['damage', 'num'], ['takes', 'num'], ['leads', 'text'], ['learns', 'text'], ['helpers', 'num'], ['player_hp', 'num'], ['player_max_hp', 'num'],
  ['attacks', 'num'], ['hits_taken', 'num'], ['damage_dealt', 'num'], ['damage_taken', 'num']
]

/** The samples of one fight, in order. */
export const samplesOf = (all: readonly FightSample[], r: Pick<FightRow, 'started_at' | 'boss'>): FightSample[] =>
  all.filter(s => s.started_at === r.started_at && s.boss === r.boss).sort((a, b) => a.t_s - b.t_s)
