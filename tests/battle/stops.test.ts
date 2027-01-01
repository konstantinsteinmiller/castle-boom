// @vitest-environment jsdom
// They shoot our balls down: in about half of the volleys, never more than a quarter of one.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('@/game/engine/renderer', async () => (await import('./headless')).fakeRenderer())
import { begin, fakeCanvas } from './headless'
import { castlePlan } from '@/game/data/castles'
import { noLevels } from '@/game/data/upgrades'
import { mostStops, stopsFor } from '@/game/battle/rules'
import { mulberry32 } from '@/game/world/rng'
import { hud } from '@/game/battle/hud'
import type { BattleMode } from '@/game/battle/mode'

const DT = 1 / 60
type Inner = { stops: Set<number>; shooters: { out: boolean }[]; volley: number }
const inside = (m: BattleMode): Inner => m as unknown as Inner
const until = (m: BattleMode, done: () => boolean, most = 60): void => { for (let t = 0; !done() && t < most; t += DT) m.render(0, DT) }

beforeEach(() => { fakeCanvas(); vi.spyOn(Math, 'random').mockImplementation(mulberry32(5)) })
afterEach(() => { vi.restoreAllMocks() })

describe('how many', () => {
  it('at most a quarter of the volley, and one where a quarter is less than one', () => {
    expect([3, 4, 5, 7, 8, 10, 12].map(mostStops)).toEqual([1, 1, 1, 1, 2, 2, 3])
  })
  it('in half of the volleys, and then any number up to the most', () => {
    const rng = mulberry32(1), seen = new Map<number, number>()
    for (let n = 0; n < 20_000; n++) { const k = stopsFor(12, rng(), rng()); seen.set(k, (seen.get(k) ?? 0) + 1) }
    expect([...seen.keys()].sort()).toEqual([0, 1, 2, 3])
    expect(seen.get(0)! / 20_000).toBeGreaterThan(0.48)
    expect(seen.get(0)! / 20_000).toBeLessThan(0.52)
  })
})

describe('in battle', () => {
  const volleys = async (n: number, balls: number, each: (m: BattleMode) => void, count = 8) => {
    const { m, ended } = await begin(castlePlan(n), { ...noLevels(), balls, walls: 25, guard: 3 })
    const got: number[] = []
    for (let k = 0; k < count && !ended.length; k++) {
      until(m, () => hud.phase === 'aim' || ended.length > 0)
      if (ended.length) break
      // (Beside the castle: nobody falls, and it lasts.)
      m.setAim(-0.94, 0.86)
      each(m)
      until(m, () => false, 0.4)
      const was = hud.stoppedId
      m.fire()
      until(m, () => hud.phase === 'enemy' || hud.phase === 'aim' || ended.length > 0)
      got.push(hud.stoppedId - was)
    }
    m.dispose()
    return got
  }

  it('what was picked is shot down, the last ball of a volley never', async () => {
    const got = await volleys(4, 7, () => {}, 12)
    expect(Math.max(...got)).toBeGreaterThan(0)
    expect(Math.max(...got)).toBeLessThanOrEqual(mostStops(10))
    expect(got.filter(n => n === 0).length).toBeGreaterThan(0)
  }, 60_000)

  it('a player\'s very first volley is left alone', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.1)
    expect((await volleys(1, 0, () => {}, 2))[0]).toBe(0)
  })

  it('with nobody left on the walls nobody shoots', async () => {
    const got = await volleys(4, 7, m => { for (const s of inside(m).shooters) s.out = true }, 1)
    expect(got).toEqual([0])
  })
})
