import type { GameIconName } from '@/components/icons/iconNames'
import { FORT_STEPS } from './castles'

/** ─── What coins buy ─── seven things, each a number the battle reads. */
export type UpgradeId = 'balls' | 'powder' | 'shell' | 'fort' | 'walls' | 'guard' | 'loot'

export interface Upgrade {
  readonly id: UpgradeId
  readonly icon: GameIconName
  readonly max: number
  readonly price: number
  readonly grow: number
  /** What each level costs, where that is no even climb. */
  readonly prices?: readonly number[]
}

/** Balls in one volley: with none bought, and at most. */
export const FIRST_BALLS = 3
export const MOST_BALLS = 10
/**
 * The fourth and the fifth are there within the first castles, so that something
 * new comes at once. From the sixth on each is what a player saves up for.
 */
const BALL_PRICES = [40, 80, 600, 1400, 3200, 7500, 17000] as const

export const UPGRADES: readonly Upgrade[] = [
  { id: 'balls', icon: 'volley', max: MOST_BALLS - FIRST_BALLS, price: 0, grow: 1, prices: BALL_PRICES },
  { id: 'powder', icon: 'powder', max: 40, price: 50, grow: 1.32 },
  { id: 'shell', icon: 'blast', max: 15, price: 80, grow: 1.5 },
  { id: 'fort', icon: 'bastion', max: FORT_STEPS, price: 110, grow: 1.95 },
  { id: 'walls', icon: 'walls', max: 25, price: 45, grow: 1.32 },
  { id: 'guard', icon: 'swivel', max: 5, price: 90, grow: 2.2 },
  { id: 'loot', icon: 'plunder', max: 20, price: 70, grow: 1.42 }
]
export const UPGRADE_BY_ID = Object.fromEntries(UPGRADES.map(u => [u.id, u])) as Record<UpgradeId, Upgrade>

export type Levels = Record<UpgradeId, number>
export const noLevels = (): Levels => ({ balls: 0, powder: 0, shell: 0, fort: 0, walls: 0, guard: 0, loot: 0 })

export const upgradePrice = (id: UpgradeId, level: number): number => {
  const u = UPGRADE_BY_ID[id]
  if (u.prices) return u.prices[Math.min(level, u.prices.length - 1)]!
  return Math.round(u.price * Math.pow(u.grow, level) / 5) * 5
}

/** What a level is worth in the battle, and what the workshop shows. */
export const statOf = (id: UpgradeId, level: number): number => {
  switch (id) {
    case 'balls': return FIRST_BALLS + level // balls in one volley
    case 'powder': return Math.round(80 * Math.pow(1.1, level)) // strength one ball takes
    case 'shell': return Math.round((3.6 + 0.14 * level) * 10) / 10 // reach of its blast
    case 'fort': return 100 + 25 * level // percent: what a bigger fort makes of its walls
    case 'walls': return Math.round(100 * Math.pow(1.11, level)) // the strength of its walls
    case 'guard': return 1 + level // small guns that shoot shots down
    case 'loot': return Math.round(100 + 12 * level) // percent of the coins
  }
}

/** What the whole fort can take. */
export const strengthOf = (l: Levels): number => Math.round(statOf('walls', l.walls) * statOf('fort', l.fort) / 100)
