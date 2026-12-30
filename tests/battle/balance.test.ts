// Is it winnable, and does it stay a game? A player on paper (`play.ts`) goes
// through the castles and spends their coins on whatever is cheapest.
import { describe, expect, it } from 'vitest'
import type { Difficulties } from '@/utils/enums'
import { DIFFICULTIES } from '@/utils/enums'
import { castlePlan, shootersAt, togetherAt } from '@/game/data/castles'
import { payFor } from '@/game/data/pay'
import { UPGRADES, noLevels, upgradePrice } from '@/game/data/upgrades'
import { playOut } from './play'

const career = (skill: number, castles: number, d: Difficulties = 'medium', small = false) => {
  const lv = noLevels()
  let coins = 0, played = 0
  const out: { tries: number; volleys: number; fort01: number }[] = []
  for (let n = 1; n <= castles; n++) {
    for (let tries = 1; ; tries++) {
      const p = castlePlan(n, tries - 1, d, small)
      const r = playOut(p, lv, skill, ++played * 31 + n)
      coins += payFor({ difficulty: d, won: r.won, castle: n, broken: Math.min(1, r.broken) }, lv)
      for (;;) {
        const u = UPGRADES.filter(u => lv[u.id] < u.max).sort((a, b) => upgradePrice(a.id, lv[a.id]) - upgradePrice(b.id, lv[b.id]))[0]
        if (!u || upgradePrice(u.id, lv[u.id]) > coins) break
        coins -= upgradePrice(u.id, lv[u.id])
        lv[u.id]++
      }
      if (r.won) { out.push({ tries, volleys: r.volleys, fort01: r.fort01 }); break }
      if (tries > 12) throw new Error(`stuck at castle ${n} (skill ${skill})`)
    }
  }
  return out
}

describe('the difficulty', () => {
  it('more shoot with every castle, more of them at once, and harder means more of both', () => {
    for (const d of DIFFICULTIES) {
      for (let n = 1; n < 30; n++) {
        expect(shootersAt(n + 1, d)).toBeGreaterThanOrEqual(shootersAt(n, d))
        expect(togetherAt(n + 1, d)).toBeGreaterThanOrEqual(togetherAt(n, d))
      }
    }
    // Slowly on medium, fast on hard
    expect([1, 5, 9].map(n => togetherAt(n, 'medium'))).toEqual([1, 3, 4])
    expect([1, 5, 9].map(n => togetherAt(n, 'hard'))).toEqual([2, 6, 8])
    for (const n of [2, 6, 12]) {
      expect(togetherAt(n, 'easy')).toBeLessThan(togetherAt(n, 'medium') + 1)
      expect(togetherAt(n, 'medium')).toBeLessThan(togetherAt(n, 'hard'))
      expect(castlePlan(n, 0, 'medium').shooters.length).toBeLessThan(castlePlan(n, 0, 'hard').shooters.length)
    }
  })
  it('all three magics: fire from the first castle, ice from the third', () => {
    expect(castlePlan(1).shooters.map(s => s.kind)).toContain('fire')
    expect(castlePlan(2).shooters.map(s => s.kind)).not.toContain('ice')
    for (let n = 3; n < 20; n++) expect(new Set(castlePlan(n).shooters.map(s => s.kind)).size, `castle ${n}`).toBe(3)
  })
  it.each(DIFFICULTIES)('%s can be won to the twentieth castle by somebody who aims fairly', (d) => {
    const c = career(0.6, 20, d)
    expect(Math.max(...c.map(x => x.tries))).toBeLessThanOrEqual(d === 'hard' ? 12 : 8)
  })
})

describe('the balance', () => {
  it('a player who hardly aims wins the first castle at the first go, and is never stuck', () => {
    const c = career(0.25, 20)
    expect(c[0]!.tries).toBe(1)
    expect(Math.max(...c.map(x => x.tries))).toBeLessThanOrEqual(12)
  })
  it('a good player loses now and then, but rarely', () => {
    const c = career(0.8, 20)
    const lost = c.reduce((a, x) => a + x.tries - 1, 0)
    expect(lost).toBeLessThan(20)
    expect(c.slice(0, 3).every(x => x.tries === 1)).toBe(true)
  })
  it('the first castles fall fast; the later ones are long clashes, but they end', () => {
    const c = career(0.6, 15)
    for (const x of c.slice(0, 4)) expect(x.volleys).toBeLessThanOrEqual(12)
    for (const x of c) expect(x.volleys).toBeLessThanOrEqual(34)
  })
  it('a castle that has won before hits softer each time, never less than two fifths', () => {
    const b = [0, 1, 2, 3, 20].map(l => castlePlan(6, l).bite)
    for (let k = 1; k < b.length; k++) expect(b[k]).toBeLessThan(b[k - 1]!)
    expect(b[4]! / b[0]!).toBeCloseTo(0.4, 1)
  })
})
