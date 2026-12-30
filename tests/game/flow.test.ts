// @vitest-environment jsdom
// What a battle's end does, in order: pay, save, then the results at once with
// no ad in front of them. The break plays when the next castle is built, never
// before the first few, and the leaderboards hear of every battle.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { drainAndResetModules, drainPersist, holdGameState } from '../stubs/drainPersist'
import type { BattleResult } from '@/game/battle/hud'

const h = vi.hoisted(() => ({ canShow: true, log: [] as string[], join: [] as number[], best: [] as number[] }))
vi.mock('@/use/useAds', async () => {
  const { isAdShowing } = await import('@/use/useGamePause')
  return {
    // As the real one: the gate goes up at once and drops at the end.
    showMidgameAd: async (): Promise<void> => { h.log.push('ad'); isAdShowing.value = true; await new Promise(r => setTimeout(r, 5)); isAdShowing.value = false }
  }
})
vi.mock('@/use/useAdGate', () => ({ canShowInterstitial: () => h.canShow, markInterstitialShown: () => { h.log.push('mark') } }))
vi.mock('@/use/useCrazyGames', () => ({ triggerHappytime: () => { h.log.push('happy') }, syncGameplayLifecycle: () => {} }))
vi.mock('@/use/usePortalLeaderboard', () => ({ joinPortalBoard: async (n: number) => { h.join.push(n) }, reportPortalBest: async (n: number) => { h.best.push(n) } }))
vi.mock('@/use/useLeaderboard', () => ({ reportRun: async () => {} }))
vi.mock('@/game/engine/app', () => ({ app: { setMode: () => { h.log.push('on') }, setWanted: () => {} } }))

const won = (castle = 1): BattleResult => ({ won: true, castle, difficulty: 'medium', stars: 2, volleys: 6, felled: 1, shotDown: 3, fort01: 0.6, broken: 1 })
const lost = (castle = 1): BattleResult => ({ ...won(castle), won: false, stars: 0, fort01: 0, broken: 0.5 })

const load = async () => {
  const m = await import('@/game/flow')
  const { profile, lifetimeFame } = await import('@/game/state/profile')
  const { isAdShowing } = await import('@/use/useGamePause')
  m.registerBattleFactory(async (n, quick) => { h.log.push(`built ${n}${quick ? ' quick' : ''}`); return {} as never })
  return { ...m, profile, lifetimeFame, isAdShowing }
}
beforeEach(async () => { drainAndResetModules(); await holdGameState(); h.canShow = true; h.log.length = h.join.length = h.best.length = 0 })
afterEach(() => { drainPersist(); vi.useRealTimers() })

describe('a battle\'s end', () => {
  it('a win pays, opens the next castle and shows the results, with no ad before them', async () => {
    const m = await load()
    await m.finishBattle(won())
    expect(m.profile).toMatchObject({ castle: 2, battles: 1 })
    expect(m.profile.coins).toBe(m.flow.results!.coins)
    expect(m.profile.coins).toBeGreaterThan(0)
    expect([m.flow.modal, m.flow.results!.next]).toEqual(['results', 2])
    expect(h.log).toEqual(['happy'])
  })

  it('a defeat keeps the castle, still pays for what was broken, and cheers nobody', async () => {
    const m = await load()
    await m.finishBattle(lost(3))
    expect(m.profile).toMatchObject({ castle: 1, battles: 1 })
    expect(m.profile.stats.lost).toBe(1)
    expect(m.profile.coins).toBeGreaterThan(0)
    expect(h.log).toEqual([])
    // The castle that won hits softer the next time, until it is down
    expect(m.profile.stats.lostHere).toBe(1)
    await m.finishBattle(won(1))
    expect(m.profile.stats).toMatchObject({ lost: 1, lostHere: 0 })
  })

  it('an old castle won again takes nothing back', async () => {
    const m = await load()
    m.profile.castle = 7
    await m.finishBattle(won(2))
    expect(m.profile.castle).toBe(7)
  })

  it('waits for an ad ANOTHER placement left up, but not forever', async () => {
    const m = await load()
    vi.useFakeTimers()
    m.isAdShowing.value = true
    const done = m.finishBattle(won())
    await vi.advanceTimersByTimeAsync(300)
    expect(m.flow.modal).toBe('')
    await vi.advanceTimersByTimeAsync(8200)
    await done
    expect(m.flow.modal).toBe('results')
  })

  it('the offer multiplies the battle\'s coins, and only those', async () => {
    const m = await load()
    m.profile.coins = 100
    await m.finishBattle(won())
    const paid = m.flow.results!.coins
    m.multiplyCoins(3)
    expect(m.profile.coins).toBe(100 + paid * 3)
    expect(m.flow.results!.coins).toBe(paid * 3)
  })
})

describe('on to the next castle', () => {
  it('no break in the first castles, even when one is due', async () => {
    const m = await load()
    for (let n = 1; n < m.FIRST_BREAK_CASTLE; n++) { m.profile.castle = n; await m.startBattle() }
    expect(h.log.filter(l => l === 'ad')).toEqual([])
  })

  it('later: the castle is built, then the break, then the battle is on', async () => {
    const m = await load()
    m.profile.castle = m.FIRST_BREAK_CASTLE
    await m.startBattle()
    expect(h.log).toEqual([`built ${m.FIRST_BREAK_CASTLE}`, 'mark', 'ad', 'on'])
    expect([m.flow.screen, m.flow.loading, m.isAdShowing.value]).toEqual(['battle', false, false])
  })

  it('a double tap builds one castle; the same castle again skips the flight round it', async () => {
    const m = await load()
    h.canShow = false
    await Promise.all([m.startBattle(), m.startBattle()])
    m.battleBegun(1)
    await m.startBattle()
    expect(h.log).toEqual(['built 1', 'on', 'built 1 quick', 'on'])
  })
})

describe('the leaderboards', () => {
  it('a row from the first visit on, and every battle reported: fame grows on a defeat too', async () => {
    const m = await load()
    await m.createBootBattle()
    expect(h.join).toEqual([0])
    await m.finishBattle(won())
    await m.finishBattle(lost())
    expect(h.best).toHaveLength(2)
    expect(h.best[1]!).toBeGreaterThan(h.best[0]!)
    expect(h.best[1]).toBe(m.lifetimeFame())
  })

  it('a cheated save posts nothing', async () => {
    const m = await load()
    m.profile.tips.cheated = true
    await m.finishBattle(won())
    expect(h.best).toEqual([])
  })
})
