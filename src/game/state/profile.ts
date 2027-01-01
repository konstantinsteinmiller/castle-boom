import { reactive, toRaw, watch } from 'vue'
import { getState, setStates } from '@/use/useGameState'
import { saveDataVersion } from '@/use/useSaveStatus'
import { markResetPending } from './resetMarker'
import { BATTLES_KEY, CASTLE_KEY, COINS_KEY, DRAGON_KEY, RESET_AT_KEY, STATS_KEY, TUTORIAL_KEY, UPGRADES_KEY } from '@/keys'
import { UPGRADES, UPGRADE_BY_ID, noLevels, upgradePrice, type Levels, type UpgradeId } from '../data/upgrades'
import { comeBack, dayOf, dragon, dragonFrom, feed, hatch, noDragon, type DragonSave, type Food } from '../data/dragon'

/**
 * ─── The player's progress ───────────────────────────────────────────────────
 *
 * One reactive object the screens bind to. It is written into the one
 * `castle_boom_state` blob as a handful of `cb_*` fields (`src/keys.ts`) at
 * CHECKPOINTS (a battle's end, a purchase, a lesson learned), never per frame.
 * Every field has a default and `loadProfile` fills in what is missing, so a
 * partial save always loads as a whole one.
 */

export interface StatsSave {
  /** The leaderboard's score (`data/pay.ts`): only ever grows. */
  fame: number
  stars: number
  volleys: number
  /** Shooters knocked off their walls, enemy shots shot down. */
  felled: number
  shotDown: number
  /** The longest rally (`battle/rally.ts`). */
  rally: number
  lost: number
  /** Defeats at the castle to fight next. */
  lostHere: number
  playSeconds: number
}

export interface Profile {
  /** The castle to fight next: all before it are down. */
  castle: number
  battles: number
  coins: number
  upgrades: Levels
  stats: StatsSave
  /** One-time flags (true), and how often each lesson's move was made. */
  tips: Record<string, true | number>
  dragon: DragonSave
}

const defaults = (): Profile => ({
  castle: 1, battles: 0, coins: 0, upgrades: noLevels(),
  stats: { fame: 0, stars: 0, volleys: 0, felled: 0, shotDown: 0, rally: 0, lost: 0, lostHere: 0, playSeconds: 0 },
  tips: {},
  dragon: noDragon()
})

export const profile = reactive<Profile>(defaults())

/** A copy: the blob and the profile never share an object. */
const plain = <T>(v: T): T => JSON.parse(JSON.stringify(toRaw(v))) as T
const whole = (key: string, least: number): number => {
  const n = Number(getState<unknown>(key, least))
  return Number.isFinite(n) ? Math.max(least, Math.floor(n)) : least
}
const obj = <T extends object>(key: string, base: T): T => {
  const v = getState<unknown>(key, null)
  return v && typeof v === 'object' && !Array.isArray(v) ? { ...base, ...plain(v as T) } : base
}

export const loadProfile = (): void => {
  const d = defaults()
  profile.castle = whole(CASTLE_KEY, 1)
  profile.battles = whole(BATTLES_KEY, 0)
  profile.coins = whole(COINS_KEY, 0)
  const up = obj<Partial<Levels>>(UPGRADES_KEY, {})
  // Whoever fought before the volley grew with the workshop had five balls, and keeps them.
  if (up.balls === undefined && profile.battles > 0) up.balls = 2
  for (const u of UPGRADES) up[u.id] = Math.max(0, Math.min(u.max, Math.floor(Number(up[u.id]) || 0)))
  profile.upgrades = { ...d.upgrades, ...up }
  const stats = obj(STATS_KEY, d.stats)
  for (const k of Object.keys(d.stats) as (keyof StatsSave)[]) stats[k] = Math.max(0, Number(stats[k]) || 0)
  profile.stats = stats
  profile.tips = obj(TUTORIAL_KEY, d.tips)
  profile.dragon = dragonFrom(getState<unknown>(DRAGON_KEY, null))
  dragonDay()
}

/** Set by `resetProgress`: nothing more is written until the reload it precedes. */
let resetLocked = false

/** Write the whole progress (a checkpoint): one debounced write of the blob. */
export const saveProfile = (): void => {
  if (resetLocked) return
  setStates({
    [CASTLE_KEY]: profile.castle,
    [BATTLES_KEY]: profile.battles,
    [COINS_KEY]: profile.coins,
    [UPGRADES_KEY]: plain(profile.upgrades),
    [STATS_KEY]: plain(profile.stats),
    [TUTORIAL_KEY]: plain(profile.tips),
    // (Without the flag there is nothing to write, and what is there stays.)
    ...(profile.dragon.step ? { [DRAGON_KEY]: plain(profile.dragon) } : {})
  })
}

/**
 * Start over from the first castle (Options → Reset progress). Only the
 * PROGRESS goes: settings, keys and the leaderboard identity stay. Saved at
 * once; the caller flushes it to the cloud and reloads.
 */
export const resetProgress = (opts: { at?: number; lock?: boolean } = {}): void => {
  const at = opts.at ?? Date.now()
  Object.assign(profile, defaults())
  // The stamp is what makes the wipe win the next merge against the cloud's old
  // run (`SaveMergePolicy.decideMerge`): a score of 0 would lose every one.
  setStates({ [RESET_AT_KEY]: at, [DRAGON_KEY]: plain(profile.dragon) })
  saveProfile()
  // The note for the reload (`resetMarker.ts`): boot wipes again if the portal's
  // cloud still answers with the old run.
  if (opts.at === undefined) markResetPending(at)
  // A battle still alive behind the Options must not write its old run back.
  if (opts.lock !== false) resetLocked = true
}

let loaded = false
/** Load once, and again whenever a cloud hydrate lands new data. */
export const initProfile = (): void => {
  if (loaded) return
  loaded = true
  loadProfile()
  watch(saveDataVersion, () => loadProfile())
}

// ─── The workshop ────────────────────────────────────────────────────────────

/** What the next level costs, or null at the top. */
export const priceOf = (id: UpgradeId): number | null =>
  profile.upgrades[id] >= UPGRADE_BY_ID[id].max ? null : upgradePrice(id, profile.upgrades[id])

export const canBuy = (id: UpgradeId): boolean => {
  const p = priceOf(id)
  return p !== null && p <= profile.coins
}

export const buyUpgrade = (id: UpgradeId): boolean => {
  const p = priceOf(id)
  if (p === null || p > profile.coins) return false
  profile.coins -= p
  profile.upgrades[id]++
  saveProfile()
  return true
}

// ─── The dragon ──────────────────────────────────────────────────────────────

/** A new day the player is back on: he has grown a step. Asked on every load and before every battle. */
export const dragonDay = (now = new Date()): boolean => {
  if (!dragon.on || !comeBack(profile.dragon, dayOf(now))) return false
  saveProfile()
  return true
}
/** How far he has come (or the step the address pins, for a look). */
export const dragonStep = (): number => dragon.on ? dragon.pinned || profile.dragon.step : 0
/** Out of the egg he comes. */
export const dragonHatches = (now = new Date()): void => { hatch(profile.dragon, dayOf(now)) }
export const feedDragon = (food: Food): boolean => {
  if (!feed(profile.dragon, food)) return false
  saveProfile()
  return true
}
/** The player has seen how far he has grown. */
export const dragonSeen = (): void => {
  if (profile.dragon.seen >= profile.dragon.step) return
  profile.dragon.seen = profile.dragon.step
  saveProfile()
}

// ─── Flags ───────────────────────────────────────────────────────────────────

/** One more time the player made a lesson's move. */
export const countTip = (id: string): number => {
  const n = (Number(profile.tips[id]) || 0) + 1
  profile.tips[id] = n
  return n
}

/** The leaderboard's score. */
export const lifetimeFame = (): number => Math.round(profile.stats.fame)

/** A dev cheat was used on this save (`game/cheats.ts`): it posts no score any more. */
export const markCheated = (): void => { profile.tips.cheated = true }
export const isCheatedSave = (): boolean => profile.tips.cheated === true
