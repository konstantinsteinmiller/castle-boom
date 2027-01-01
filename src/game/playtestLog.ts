// ─── Playtest events ────────────────────────────────────────────────────────
//
// Where players quit, which castles they lose at and how long a battle takes.
//
// Two outlets, neither load-bearing:
//   1. `track()` (`use/useAnalytics.ts`), every build: the in-memory ring QA
//      reads on a device (`window.__analytics` on localhost), plus the host's
//      generic event sink if it has one.
//   2. `PokiSDK.measure()`, Poki builds: its table shows ONE row per
//      (category, what) with Started / Completed / Failed counts. So a castle is
//      a real funnel row (start, then complete or fail), everything else a
//      milestone (start + complete together), and numbers travel as BUCKETED
//      labels. Labels never contain "/" or "^", carry at most two runs of
//      digits, and stay the same across versions, or the funnels break.
//
// Never throws, never awaits.

import { track } from '@/use/useAnalytics'
import { isPageHidden } from '@/use/useGamePause'
import { pokiMeasure } from '@/utils/pokiPlugin'
import { isPoki } from '@/use/useUser'
import type { BattleResult } from './battle/hud'
import type { UpgradeId } from './data/upgrades'

/** One number per label: `u10s` = under 10 s, `60s+` = 60 s or more. */
const upTo = (v: number, edges: number[], unit: string): string => {
  for (const e of edges) if (v < e) return `u${e}${unit}`
  return `${edges[edges.length - 1]}${unit}+`
}
export const timeBucket = (seconds: number): string => upTo(seconds / 60, [1, 2, 3, 5, 8, 12], 'm')
export const inputBucket = (seconds: number): string => upTo(seconds, [2, 5, 10, 20, 40], 's')
export const loadBucket = (seconds: number): string => upTo(seconds, [3, 5, 8, 12, 20, 40], 's')
/** Seconds of play (page visible) that get a row of their own. */
export const ALIVE_AT: readonly number[] = [10, 30, 60, 120, 180, 300, 600, 900, 1200, 1800]

const session = { ended: false, played: 0, next: 0 }
let current: { castle: number; at: number; fired: boolean } | null = null

const measure = (category: string, what: string, action: string): void => {
  if (!isPoki) return
  try { pokiMeasure(category, what, action) } catch { /* never load-bearing */ }
}
/** A milestone row: how many sessions got here. */
const milestone = (category: string, what: string): void => {
  measure(category, what, 'start')
  measure(category, what, 'complete')
}

const now = (): number => performance.now() / 1000

export const battleStart = (castle: number): void => {
  current = { castle, at: now(), fired: false }
  track('battle_start', { castle })
  measure('castle', `c${castle}`, 'start')
}

/** The player's first shot of a battle: how long they looked on. */
export const firstShot = (): void => {
  if (!current || current.fired) return
  current.fired = true
  const seconds = now() - current.at
  track('first_shot', { castle: current.castle, seconds })
  if (current.castle === 1) milestone('first-shot', inputBucket(seconds))
}

export const battleEnd = (r: BattleResult, seconds: number): void => {
  current = null
  track('battle_end', { castle: r.castle, won: r.won, stars: r.stars, volleys: r.volleys, shotDown: r.shotDown, broken: r.broken, seconds })
  measure('castle', `c${r.castle}`, r.won ? 'complete' : 'fail')
  milestone('battle-time', `c${r.castle}-${r.won ? 'won' : 'lost'}-${timeBucket(seconds)}`)
}

/** Two players begin a round (a battle left for it is neither won nor lost). */
export const duelStart = (castle: number): void => {
  current = null
  track('duel', { castle })
  milestone('duel', `c${castle}`)
}

export const bought = (id: UpgradeId, level: number): void => {
  track('upgrade', { id, level })
  milestone('upgrade', id)
}

/** An ad break before a castle. */
export const breakBefore = (castle: number): void => {
  track('break', { castle })
  milestone('break', `c${castle}`)
}

/** The loader is gone. */
export const bootLoaded = (seconds: number): void => {
  track('boot_loaded', { seconds })
  milestone('boot', loadBucket(seconds))
}

/** Play time, while the page is visible. */
export const alive = (seconds: number): void => {
  session.played += seconds
  while (session.next < ALIVE_AT.length && session.played >= ALIVE_AT[session.next]!) milestone('alive', `s${ALIVE_AT[session.next++]!}`)
}

/** The page goes: where. Once per page. */
export const sessionEnd = (where: string, castle: number): void => {
  if (session.ended) return
  session.ended = true
  track('session_end', { where: current ? 'battle' : where, castle })
  milestone('quit', `c${castle}-${current ? 'battle' : where}`)
}

let installed = false
export const installPlaytestLog = (where: () => string, castle: () => number): void => {
  if (installed || typeof window === 'undefined') return
  installed = true
  const end = (): void => { try { sessionEnd(where(), castle()) } catch { /* never load-bearing */ } }
  const STEP = 5
  setInterval(() => { if (!isPageHidden()) alive(STEP) }, STEP * 1000)
  // `pagehide` counts as a Page-Visibility "similar" API where that is banned.
  if (import.meta.env.VITE_APP_PLAYGAMA !== 'true' && import.meta.env.VITE_APP_GAMESNACKS !== 'true') {
    window.addEventListener('pagehide', end)
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') end() })
  }
}

/** Test seam. */
export const __resetPlaytestLog = (): void => {
  Object.assign(session, { ended: false, played: 0, next: 0 })
  current = null
}
