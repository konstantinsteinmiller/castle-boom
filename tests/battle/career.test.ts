// @vitest-environment jsdom
// The first castles as they are really fought (`BattleMode`, not the paper
// model of `balance.test.ts`, which once called a wall a gentle slope).
import { expect, it, vi } from 'vitest'
vi.mock('@/game/engine/renderer', async () => (await import('./headless')).fakeRenderer())
import { aimLikeAPlayer, begin, fakeCanvas, playThrough } from './headless'
import { mulberry32 } from '@/game/world/rng'
import { castlePlan } from '@/game/data/castles'
import { payFor } from '@/game/data/pay'
import { UPGRADES, noLevels, upgradePrice } from '@/game/data/upgrades'

const career = async (off: number, guard01: number, castles: number): Promise<number[]> => {
  fakeCanvas()
  const rng = mulberry32(11)
  vi.spyOn(Math, 'random').mockImplementation(mulberry32(5))
  const lv = noLevels(), out: number[] = []
  let coins = 0
  for (let n = 1, lost = 0; n <= castles;) {
    const { m, ended } = await begin(castlePlan(n, lost), lv)
    playThrough(m, ended, { aim: aimLikeAPlayer(off, rng), guard01 })
    m.dispose()
    coins += payFor(ended[0]!, lv)
    for (;;) {
      const u = UPGRADES.filter(u => lv[u.id] < u.max).sort((a, b) => upgradePrice(a.id, lv[a.id]) - upgradePrice(b.id, lv[b.id]))[0]!
      if (upgradePrice(u.id, lv[u.id]) > coins) break
      coins -= upgradePrice(u.id, lv[u.id])
      lv[u.id]++
    }
    if (ended[0]!.won) { out.push(lost + 1); lost = 0; n++ } else if (++lost > 7) throw new Error(`stuck at castle ${n}`)
  }
  vi.restoreAllMocks()
  return out
}

it('aims badly and never shoots a shot down: wins the first castle at once, and gets past every other', async () => {
  const tries = await career(3.5, 0, 6)
  expect(tries[0]).toBe(1)
  expect(Math.max(...tries)).toBeLessThanOrEqual(5)
}, 40_000)

it('aims fairly and shoots some down: the first three at once, then it takes a second try here and there', async () => {
  const tries = await career(2, 0.4, 6)
  expect(tries.slice(0, 3)).toEqual([1, 1, 1])
  expect(tries.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(13)
}, 40_000)
