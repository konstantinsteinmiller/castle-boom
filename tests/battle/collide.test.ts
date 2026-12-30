import { describe, expect, it } from 'vitest'
import { Chunk } from '@/game/battle/chunks'
import { collide, overlapOf } from '@/game/battle/collide'
import { Structure, U, type Cell } from '@/game/battle/structure'

/** Two towers of `h` storeys with `gap` columns between them, their feet shot away, each leaning towards the other. */
const pair = (h: number, gap = 1): { s: Structure, a: Chunk, b: Chunk } => {
  const s = new Structure([[h, ...Array.from({ length: gap }, () => 0), h]], 100)
  for (const i of [0, gap + 1]) s.hurt(s.get(i, 0, 0)!, 1e3)
  const [a, b] = s.loosen()
  return { s, a: new Chunk(s, a!, { x: 0, z: s.cz({ j: 0 }) }, 0.9), b: new Chunk(s, b!, { x: 0, z: s.cz({ j: 0 }) }, 0.9) }
}
const run = (chunks: Chunk[], physics: boolean, each: () => void): { t: number, broke: Cell[], knocks: number } => {
  const broke: Cell[] = []
  let t = 0, knocks = 0
  for (; t < 12 && chunks.some(c => !c.done); t += 1 / 60) {
    for (const c of chunks) if (!c.done) broke.push(...c.step(1 / 60).map(b => b.cell))
    if (physics) knocks += collide(chunks).length
    each()
  }
  return { t, broke, knocks }
}

describe('pieces that fall at once', () => {
  it('two towers leaning at each other meet and do not pass through', () => {
    const worst = [false, true].map((physics) => {
      const { a, b } = pair(9)
      let deep = 0
      const r = run([a, b], physics, () => { if (!a.done && !b.done) deep = Math.max(deep, overlapOf(a, b)) })
      expect(r.t).toBeLessThan(7)
      expect(new Set(r.broke).size).toBe(16)
      if (physics) expect(r.knocks).toBeGreaterThan(0)
      return deep
    })
    // (Without it they do: else this proves nothing.)
    expect(worst[0]).toBeGreaterThan(1)
    expect(worst[1]).toBeLessThan(0.45)
  })

  it('a blow moves the lighter one more, and what both have together stays', () => {
    const s = new Structure([[9, 0, 3]], 100)
    s.hurt(s.get(0, 0, 0)!, 1e3); s.hurt(s.get(2, 0, 0)!, 1e3)
    const [big, small] = s.loosen().map(p => new Chunk(s, p, null, 0.5))
    const at = [0, 2 * U, s.cz({ j: 0 })] as const, n = [1, 0, 0] as const
    const total = () => [0, 1, 2].map(k => big!.speedAt(big!.middle())[k]! * big!.mass + small!.speedAt(small!.middle())[k]! * small!.mass)
    const was = total(), v = [big!, small!].map(c => c.speedAt(c.middle())[0])
    big!.push(at, n, -5); small!.push(at, n, 5)
    total().forEach((p, k) => expect(p).toBeCloseTo(was[k]!, 6))
    expect(Math.abs(small!.speedAt(small!.middle())[0] - v[1]!)).toBeGreaterThan(2 * Math.abs(big!.speedAt(big!.middle())[0] - v[0]!))
  })

  it('a piece that leans on a standing tower slides down its side', () => {
    const s = new Structure([[8, 8]], 100)
    s.hurt(s.get(0, 0, 0)!, 1e3)
    // (Cut free of its neighbour, as after a long fight.)
    const cells = s.cells.filter(c => c.i === 0 && c.k > 0)
    for (const c of cells) s.remove(c, 'falls')
    const c = new Chunk(s, cells, { x: s.cx({ i: 1 }), z: s.cz({ j: 0 }) }, 1)
    let in1 = -Infinity
    const r = run([c], true, () => { for (const o of c.cells) { const p = c.where(o); if (p.y > U / 2 && p.y < 8 * U) in1 = Math.max(in1, p.x - s.cx({ i: 0 })) } })
    expect(r.t).toBeLessThan(7)
    expect(in1).toBeLessThan(0.5)
  })

  it('nothing hangs in the air for ever', () => {
    for (const h of [3, 5, 8, 12]) for (const gap of [1, 2, 3]) {
      const { a, b } = pair(h, gap)
      expect(run([a, b], true, () => {}).t, `${h} storeys, ${gap} apart`).toBeLessThan(8)
    }
  })
})
