import type { BattleResult } from '../battle/hud'
import { PAYS, castlePlan } from './castles'
import { statOf, type Levels } from './upgrades'

/** The most a lost battle pays, as a share of the castle's coins. */
export const LOST_SHARE = 0.5

/** Coins for a battle: all of them for a castle that is down, a part for what was broken of one that stands. */
export const payFor = (r: Pick<BattleResult, 'won' | 'castle' | 'broken' | 'difficulty'>, levels: Levels): number =>
  Math.round(castlePlan(r.castle).coins * PAYS[r.difficulty] * statOf('loot', levels.loot) / 100 * (r.won ? 1 : LOST_SHARE * Math.min(1, Math.max(0, r.broken))))

/** Fame, the leaderboard's score: it only ever grows, a little on a defeat too. */
export const fameFor = (r: Pick<BattleResult, 'won' | 'castle' | 'broken' | 'stars' | 'difficulty'>): number =>
  Math.round(r.castle * PAYS[r.difficulty] / PAYS.medium * (r.won ? 100 + 25 * r.stars : 30 * Math.min(1, Math.max(0, r.broken))))
