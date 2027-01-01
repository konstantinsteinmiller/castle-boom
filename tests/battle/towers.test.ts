// @vitest-environment jsdom
// Castles are groups of towers on feet of their own: the first one falls early, but never by one ball.
import { beforeAll, describe, expect, it, vi } from 'vitest'
vi.mock('@/game/engine/renderer', async () => (await import('./headless')).fakeRenderer())
import { fakeCanvas } from './headless'
import { castlePlan, type CastlePlan } from '@/game/data/castles'
import { Building, castleOf, lookOf, type AnyPart } from '@/game/battle/building'
import { models, part, type PartId } from '@/game/battle/kit'
import { statOf } from '@/game/data/upgrades'
import type { Cell, Structure } from '@/game/battle/structure'

beforeAll(() => { fakeCanvas(); models.painted = true })
const plans = (most: number): [string, CastlePlan][] => [false, true].flatMap(small => Array.from({ length: most }, (_, n) => [`${small ? 'small ' : ''}castle ${n + 1}`, castlePlan(n + 1, 0, 'medium', small)] as [string, CastlePlan]))
const storeys = (p: Cell[]): number => p.filter(c => !c.cap).length

/** Breaks a column at one height from the front on, until a tower comes down: how many storeys had to go. */
const fell = (s: Structure, i: number, k: number): { broke: number; down: number } | null => {
  for (let j = 0, broke = 0; j < s.deep; j++) {
    const c = s.get(i, j, k)
    if (!c) continue
    s.remove(c, 'gone'); broke++
    const down = s.unheld().length
    if (down >= 4) return { broke, down }
  }
  return null
}

describe('towers', () => {
  it('in every castle at least two come down when no more than two storeys under them are gone', () => {
    for (const [name, p] of plans(40)) {
      const early = new Set<number>()
      for (let i = 0; i < p.heights[0]!.length; i++) for (let k = 0; k < 5; k++) {
        const r = fell(castleOf(p), i, k)
        if (r && r.broke <= 2) early.add(i)
      }
      expect(early.size, name).toBeGreaterThanOrEqual(2)
    }
  })
  it('one ball never brings one down: wherever it hits, next to nothing falls', () => {
    for (const [name, p] of plans(14)) {
      const s = castleOf(p), power = statOf('powder', 0), reach = statOf('shell', 0)
      for (const spot of s.cells) {
        const t = castleOf(p), hits = t.blast(t.cx(spot), t.cy(spot), t.cz(spot), power, reach)
        // (A low wall may have a hole.)
        for (const h of hits) if (h.killed && !h.cell.cap) expect(p.heights[h.cell.j]![h.cell.i]!, name).toBeLessThanOrEqual(3)
        // And what creaks after it gives way
        for (let more = true; more;) {
          for (const piece of t.loosen()) expect(storeys(piece), `${name} ${spot.i},${spot.j},${spot.k}`).toBeLessThanOrEqual(2)
          const over = t.overloaded()
          for (const c of over) t.remove(c, 'gone')
          more = over.length > 0
        }
      }
    }
  })
  it('they stand straight: every storey over the one below', () => {
    for (const [, p] of plans(20)) { const s = castleOf(p); for (const c of s.cells) expect(s.cellAt(s.cx({ i: c.i }), s.cy(c), s.cz(c))).toBe(c) }
  })
  it('on a weak device no castle costs more than 12,000 triangles', () => {
    for (let n = 1; n <= 30; n++) {
      const p = castlePlan(n, 0, 'medium', true), need = new Map<AnyPart, number>()
      Building.need(castleOf(p), lookOf(p), need, true)
      // (A room is drawn only once its wall is open.)
      const all = [...need].filter(([id]) => id !== 'banner' && !id.startsWith('room')).reduce((a, [id, k]) => a + k * part(id as PartId, true).getIndex()!.count / 3, 0)
      expect(all, `castle ${n}`).toBeLessThan(12_000)
    }
  })
})
