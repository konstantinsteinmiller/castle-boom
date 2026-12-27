/** One boss fight as the CSV holds it (`tests/boss-fights.csv`). */
export interface FightRow {
  /** Local time with its offset, ISO 8601: when the boss could first be hurt. */
  started_at: string
  boss: string
  kind: 'boss' | 'mini-boss'
  sector: string
  level: number
  result: 'won' | 'lost' | 'left'
  /** Simulated seconds of play: no menus, no freeze-frames, no time knocked out. */
  duration_s: number
  /** Boss attacks that never touched Flux. */
  dodges: number
  /** Hits caught on the shield, and those caught in the perfect moment. */
  blocks: number
  parries: number
  /** Damage dealt per second (Flux's own, not the Crimson's). */
  dps: number
  perfect_shots: number
  /** Charged shots that were not perfect. */
  charged_shots: number
  quick_shots: number
  specials: number
  slides: number
  hits_taken: number
  damage_dealt: number
  damage_taken: number
  /** Boss attacks by what became of each (an attack may land several hits). */
  attacks_blocked: number
  attacks_parried: number
  attacks_hit: number
  downs: number
  gels: number
  boss_max_hp: number
  /** The boss's health left as the fight began and ended (0..1). */
  boss_hp_start: number
  boss_hp_end: number
  player_level: number
  player_max_hp: number
  /** What a steady stream of perfect full charges deals a second with this gear. */
  possible_dps: number
  device: string
  cheats: 'yes' | 'no'
  version: string
}

export const STAT_COLUMNS: ReadonlyArray<readonly [keyof FightRow, 'text' | 'num']> = [
  ['started_at', 'text'], ['boss', 'text'], ['kind', 'text'], ['sector', 'text'], ['level', 'num'], ['result', 'text'], ['duration_s', 'num'],
  ['dodges', 'num'], ['blocks', 'num'], ['parries', 'num'], ['dps', 'num'], ['perfect_shots', 'num'], ['charged_shots', 'num'], ['quick_shots', 'num'],
  ['specials', 'num'], ['slides', 'num'], ['hits_taken', 'num'], ['damage_dealt', 'num'], ['damage_taken', 'num'],
  ['attacks_blocked', 'num'], ['attacks_parried', 'num'], ['attacks_hit', 'num'], ['downs', 'num'], ['gels', 'num'],
  ['boss_max_hp', 'num'], ['boss_hp_start', 'num'], ['boss_hp_end', 'num'], ['player_level', 'num'], ['player_max_hp', 'num'], ['possible_dps', 'num'],
  ['device', 'text'], ['cheats', 'text'], ['version', 'text']
]
