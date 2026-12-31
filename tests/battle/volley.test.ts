// @vitest-environment jsdom
// How many balls a volley has: three at first, up to ten, and what each more costs.
import { afterEach, describe, expect, it, vi } from 'vitest'
vi.mock('@/game/engine/renderer', async () => (await import('./headless')).fakeRenderer())
import { begin, fakeCanvas } from './headless'
import { hud } from '@/game/battle/hud'
import { SPREAD, gapFor } from '@/game/battle/rules'
import { castlePlan } from '@/game/data/castles'
import { payFor } from '@/game/data/pay'
import { FIRST_BALLS, MOST_BALLS, UPGRADE_BY_ID, noLevels, statOf, upgradePrice } from '@/game/data/upgrades'

afterEach(() => { vi.restoreAllMocks() })
const steps = UPGRADE_BY_ID.balls.max
const price = (k: number) => upgradePrice('balls', k)
const wins = (n: number) => payFor({ won: true, castle: n, broken: 1, difficulty: 'easy' }, noLevels())

describe('the volley', () => {
  it('three balls at first, ten at most, each step one more', () => {
    expect(statOf('balls', 0)).toBe(FIRST_BALLS)
    expect(statOf('balls', steps)).toBe(MOST_BALLS)
    for (let k = 0; k < steps; k++) expect(statOf('balls', k + 1)).toBe(statOf('balls', k) + 1)
  })
  it('each ball has a place of its own to land, all of them in one hole', () => {
    expect(SPREAD).toHaveLength(MOST_BALLS)
    for (const [n, a] of SPREAD.entries()) {
      expect(Math.hypot(a[0], a[1])).toBeLessThan(2.4)
      for (const b of SPREAD.slice(n + 1)) expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(0.6)
    }
  })
  it('a big one leaves the barrel faster: never much over a second', () => {
    expect(gapFor(3)).toBe(0.21)
    for (let n = FIRST_BALLS; n <= MOST_BALLS; n++) expect(gapFor(n) * (n - 1)).toBeLessThanOrEqual(1.26)
  })
  it.each([0, 2, steps])('step %i: just as many leave the barrel in the real battle', async (balls) => {
    fakeCanvas()
    const { m } = await begin(castlePlan(3), { ...noLevels(), balls })
    const mine = new Set<unknown>()
    let most = 0
    for (let t = 0; t < 12 && hud.phase !== 'watch'; t += 1 / 60) {
      if (hud.phase === 'intro') m.skip()
      if (hud.phase === 'aim') { expect(hud.balls).toBe(hud.ballsMax); m.fire() }
      m.render(0, 1 / 60)
      for (const b of (m as unknown as { balls: { mine: boolean }[] }).balls) if (b.mine) mine.add(b)
      most = Math.max(most, hud.ballsMax - hud.balls)
    }
    expect(mine.size).toBe(FIRST_BALLS + balls)
    expect(most).toBe(FIRST_BALLS + balls)
    expect(hud.balls).toBe(0)
    m.dispose()
  })
})

describe('what a ball costs', () => {
  it('the fourth is there after the first castle, the fifth after the second, even on easy', () => {
    expect(price(0)).toBeLessThan(wins(1))
    expect(price(0) + price(1)).toBeLessThan(wins(1) + wins(2))
  })
  it('from the sixth on one saves up: more than one castle brings by then, and each at least twice the last', () => {
    expect(price(2)).toBeGreaterThan(wins(6))
    for (let k = 3; k < steps; k++) expect(price(k)).toBeGreaterThanOrEqual(price(k - 1) * 2)
  })
})
