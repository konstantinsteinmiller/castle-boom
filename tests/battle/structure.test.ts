import { describe, expect, it } from 'vitest'
import { Structure, U, capHeight } from '@/game/battle/structure'
import { Chunk } from '@/game/battle/chunks'
import { throwAt, flightTime, GRAVITY_CHECK } from './helpers'
import { castleOf, fortOf } from '@/game/battle/building'
import { FORT_STEPS, castlePlan, fortPlan, strengthAt } from '@/game/data/castles'

const tower = (h: number) => new Structure([[h]], 100)

describe('what holds a castle up', () => {
  it('stands as drawn, with nothing loose', () => {
    for (let n = 1; n <= 40; n++) {
      const p = castlePlan(n, 0, 'hard')
      const s = castleOf(p)
      expect(s.unheld(), `castle ${n}`).toHaveLength(0)
      expect(s.overloaded(), `castle ${n}`).toHaveLength(0)
      expect(new Set(p.heights.map(r => r.length)).size, `castle ${n}: rows of one width`).toBe(1)
      for (const q of p.shooters) {
        const h = p.heights[q.j]![q.i]!
        for (let j = 0; j < q.j; j++) expect(p.heights[j]![q.i]!, `castle ${n}: a shooter sees the fort`).toBeLessThanOrEqual(h)
        expect(p.roofs.some(r => r[0] === q.i && r[1] === q.j)).toBe(false)
      }
      expect(new Set(p.shooters.map(q => `${q.i},${q.j}`)).size).toBe(p.shooters.length)
    }
  })

  it('a tower whose foot is gone comes down in one piece', () => {
    const s = tower(5)
    s.hurt(s.get(0, 0, 0)!, 1e3)
    const loose = s.loosen()
    expect(loose).toHaveLength(1)
    expect(loose[0]).toHaveLength(4)
    expect(s.standing).toBe(0)
  })

  it('a column hangs on neighbours that stand, not on air', () => {
    const s = new Structure([[4, 4]], 100)
    s.hurt(s.get(0, 0, 0)!, 1e3)
    expect(s.unheld()).toHaveLength(0)
    const tall = new Structure([[8, 3]], 100)
    tall.hurt(tall.get(0, 0, 0)!, 1e3)
    expect(tall.unheld()).toHaveLength(7)
  })

  it('a weakened foot gives way under a tall tower and holds a low one', () => {
    const hi = tower(9)
    hi.hurt(hi.get(0, 0, 0)!, 80)
    expect(hi.overloaded()).toHaveLength(1)
    const lo = tower(3)
    lo.hurt(lo.get(0, 0, 0)!, 80)
    expect(lo.overloaded()).toHaveLength(0)
  })

  it('a blast takes most where it goes off, and nothing past its reach', () => {
    const s = new Structure([[3, 3, 3, 3]], 100)
    const c = s.get(1, 0, 1)!
    const hits = s.blast(s.cx(c), s.cy(c), 0, 60, 3.4)
    const by = new Map(hits.map(h => [h.cell, h.damage]))
    expect(by.get(c)).toBe(60)
    expect(by.get(s.get(1, 0, 2)!)!).toBeLessThan(60)
    expect(by.get(s.get(1, 0, 2)!)!).toBeGreaterThan(5)
    expect(by.has(s.get(3, 0, 1)!)).toBe(false)
  })

  it('a shot meets the front first, and the row behind through a hole', () => {
    const s = new Structure([[3], [3]], 100)
    const first = s.strike(0, 6, 30, 0, 6, -30)!
    expect(first.cell.j).toBe(0)
    expect(first.z).toBeCloseTo(0, 0)
    s.hurt(first.cell, 1e3)
    expect(s.strike(0, 6, 30, 0, 6, -30)!.cell.j).toBe(1)
  })

  it('the fort looks the other way, and is hit from its front too', () => {
    const f = new Structure([[3, 2, 3]], 100, 0, 60, -1)
    expect(f.strike(0, 6, 0, 0, 6, 90)!.cell.i).toBe(1)
    expect(f.cz({ j: 0 })).toBe(60 + U / 2)
  })
})

describe('the castles and the fort', () => {
  it('no two of the first twelve have one shape, and the later ones differ from their neighbours', () => {
    const shape = (n: number) => JSON.stringify([castlePlan(n).heights, castlePlan(n).gaps])
    expect(new Set(Array.from({ length: 12 }, (_, n) => shape(n + 1))).size).toBe(12)
    for (let n = 13; n < 40; n++) expect(shape(n)).not.toBe(shape(n + 1))
  })

  it('the lower half of a later castle takes more, and more with every castle', () => {
    const p = castlePlan(8), q = castlePlan(12), tall = 10
    expect(strengthAt(p, 0, tall)).toBeGreaterThan(p.hp * 1.4)
    expect(strengthAt(p, tall / 2, tall)).toBe(p.hp)
    expect(strengthAt(q, 0, tall) / q.hp).toBeGreaterThan(strengthAt(p, 0, tall) / p.hp)
    expect(strengthAt(castlePlan(2), 0, tall)).toBe(castlePlan(2).hp)
    const s = castleOf(p)
    expect(s.cells.find(c => c.k === 0 && p.heights[c.j]![c.i]! > 6)!.max).toBeGreaterThan(s.cells.reduce((a, c) => c.k > a.k ? c : a).max)
  })

  it('each step makes the fort bigger, and it stands with the gun in its middle', () => {
    let was = 0
    for (let step = 0; step <= FORT_STEPS; step++) {
      const p = fortPlan(step), s = new Structure(p.heights, 100, 0, 60, -1)
      expect(s.wide % 2, `step ${step}`).toBe(0)
      expect(s.unheld(), `step ${step}`).toHaveLength(0)
      expect(s.overloaded(), `step ${step}`).toHaveLength(0)
      for (const i of [s.wide / 2 - 1, s.wide / 2]) {
        expect(s.columnHeight(i, 0)).toBe(2)
        expect(p.heights[1]?.[i] ?? 0).toBe(0)
      }
      expect(s.cells.length, `step ${step}`).toBeGreaterThan(was)
      was = s.cells.length
    }
  })
})

describe('a piece on its way down', () => {
  it('ends, breaks every module once, and hurts what it lands on', () => {
    const s = new Structure([[2, 9]], 100)
    const mid = s.get(1, 0, 3)!
    s.hurt(mid, 1e3)
    const [piece] = s.loosen()
    const ch = new Chunk(s, piece!, { x: s.cx({ i: 0 }), z: s.cz({ j: 0 }) }, 0.5)
    const broke = new Set<number>()
    let onto = 0
    let t = 0
    for (; t < 10 && !ch.done; t += 1 / 60) {
      for (const c of ch.step(1 / 60)) {
        expect(broke.has(c.cell.id)).toBe(false)
        broke.add(c.cell.id)
        if (c.onto) onto++
      }
    }
    expect(ch.done).toBe(true)
    expect(broke.size).toBe(piece!.length)
    expect(onto).toBeGreaterThan(0)
    expect(t).toBeLessThan(6)
  })
})

describe('a throw', () => {
  it('is where it aimed when its time is up', () => {
    const a = { x: 2, y: 9, z: 70 }, b = { x: -7, y: 18, z: 0 }
    const t = flightTime(70)
    const v = throwAt(a, b, t)
    expect(a.x + v.x * t).toBeCloseTo(b.x)
    expect(a.y + v.y * t - 0.5 * GRAVITY_CHECK * t * t).toBeCloseTo(b.y)
    expect(a.z + v.z * t).toBeCloseTo(b.z)
  })
})

describe('roofs', () => {
  const KINDS = ['roof', 'cone', 'dome', 'gable'] as const
  const roofed = (kind: typeof KINDS[number], h = 3) => new Structure([[h]], 100, 0, 0, 1, [], [[0, 0, kind]])

  it.each(KINDS)('a ball meets a %s, and passes over and beside it', (kind) => {
    const s = roofed(kind), foot = 3 * U
    for (const y of [0.5, 1.5, 3, capHeight(kind) - 1.5]) expect(s.strike(0, foot + y, 30, 0, foot + y, -30)?.cell, `${y} up`).toBe(s.caps[0])
    expect(s.strike(0, foot + capHeight(kind) + 0.6, 30, 0, foot + capHeight(kind) + 0.6, -30)).toBeNull()
    expect(s.strike(3.7, foot + 1, 30, 3.7, foot + 1, -30)).toBeNull()
    // Beside the point, where the slope has left the corner free
    expect(s.strike(2.4, foot + capHeight(kind) - 1, 30, 2.4, foot + capHeight(kind) - 1, -30)).toBeNull()
  })

  it('a square hit takes it off, the tower stands', () => {
    const s = roofed('cone')
    const at = s.strike(0, 3 * U + 3, 30, 0, 3 * U + 3, -30)!
    const hit = s.blast(at.x, at.y, at.z, 80, 3.6).find(h => h.cell.cap)!
    expect(hit.killed).toBe(true)
    expect(s.standing).toBe(3)
    expect(s.share).toBe(1)
    expect(s.strike(0, 3 * U + 3, 30, 0, 3 * U + 3, -30)).toBeNull()
  })

  it('it comes down with its tower, alone where its storey was shot away, and whole till it lands', () => {
    const s = roofed('cone', 5)
    s.hurt(s.get(0, 0, 0)!, 1e3)
    expect(s.loosen().map(p => p.length)).toEqual([5])
    const t = roofed('dome')
    t.hurt(t.get(0, 0, 2)!, 1e3)
    const pieces = t.loosen()
    expect(pieces).toEqual([[t.caps[0]]])
    const c = new Chunk(t, pieces[0]!, null, 0.5)
    let landed = null
    for (let n = 0; n < 200 && !landed; n++) landed = c.step(1 / 60)[0] ?? null
    expect(landed!.onto).toBe(t.get(0, 0, 1))
  })

  it('every roof of every castle and fort is there to be hit', () => {
    for (let n = 1; n <= 40; n++) { const p = castlePlan(n); expect(castleOf(p).caps, `castle ${n}`).toHaveLength(p.roofs.length) }
    for (let n = 0; n <= FORT_STEPS; n++) { const p = fortPlan(n); expect(fortOf(p, 60).caps).toHaveLength(p.roofs.length) }
  })
})
