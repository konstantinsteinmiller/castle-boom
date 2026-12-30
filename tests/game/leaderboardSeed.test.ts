import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fameFor } from '@/game/data/pay'
import { rankFromDist } from '@/use/leaderboardSnapshot'
// Plain Node, imported as-is: tests are not part of a tsconfig project.
import {
  buildSeed, MAX_CASTLE, SURVIVAL, TOTAL, survival, fameOf, fameToReach
} from '../../scripts/leaderboard-seed.mjs'

/**
 * ─── The modelled board for the builds that cannot post (Poki, Yandex,
 *     Playgama) ──────────────────────────────────────────────────────────────
 *
 * It is the WHOLE board on those builds, for the life of the build, so its
 * shape is a design decision and the numbers are pinned here. Regenerate with
 * `pnpm leaderboard:seed` after changing the curve or the game's fame, and
 * expect this file to say so.
 */

interface Seed {
  source: string
  total: number
  entries: unknown[]
  dist: [number, number][]
}

const seed = JSON.parse(
  readFileSync(resolve(__dirname, '../../data/leaderboard-seed.json'), 'utf-8')
) as Seed

const atLeast = (fame: number): number =>
  seed.dist.filter(([s]) => s >= fame).reduce((a, [, n]) => a + n, 0)

describe('the seeded board', () => {
  it('is exactly what the generator produces (byte-reproducible)', () => {
    expect(JSON.parse(JSON.stringify(buildSeed()))).toEqual(seed)
  })

  it('copies the game\'s fame faithfully (drift guard)', () => {
    // The generator is plain Node and cannot import the game, so its curve is
    // a COPY. Retuning `pay.ts` without regenerating fails here.
    for (const n of [1, 2, 7, 30, MAX_CASTLE]) expect(fameOf(n), `castle ${n}`).toBe(fameFor({ won: true, difficulty: 'medium', castle: n, broken: 1, stars: 2 }))
  })

  it('says it is modelled, and publishes no rows (no invented players)', () => {
    expect(seed.source).toBe('seeded:retention-curve')
    expect(seed.entries).toEqual([])
  })

  it('is a well-formed histogram of exactly TOTAL players', () => {
    expect(seed.total).toBe(TOTAL)
    expect(seed.dist.reduce((a, [, n]) => a + n, 0)).toBe(TOTAL)
    for (let i = 0; i < seed.dist.length; i++) {
      const [score, n] = seed.dist[i]
      expect(Number.isInteger(score) && score >= 0).toBe(true)
      expect(n).toBeGreaterThan(0)
      if (i > 0) expect(score).toBeLessThan(seed.dist[i - 1][0])
    }
  })

  it('holds the stated retention curve, castle by castle', () => {
    // Within 1.5 points: the draw is random within a castle.
    for (const [castle, share] of SURVIVAL as [number, number][]) {
      if (castle < 2 || castle > MAX_CASTLE) continue
      expect(atLeast(fameToReach(castle)) / seed.total, `reached castle ${castle}`).toBeCloseTo(share, 1)
    }
    expect(survival(MAX_CASTLE + 1)).toBe(0)
  })

  it('is measured in FAME, the quantity the game posts — not castles', () => {
    // The trap this guards: a board built from castle numbers and ranked
    // against fame tells every player they are #1.
    const top = seed.dist[0]![0]
    expect(top).toBeGreaterThanOrEqual(fameToReach(MAX_CASTLE) * 0.98)
    expect(top).toBeLessThan(100_000_000)
    const rank = (fame: number) => rankFromDist(seed.dist, fame)
    expect(rank(0)).toBeGreaterThan(seed.total * 0.8)
    expect(rank(fameToReach(13))).toBeLessThan(seed.total * 0.15)
    expect(rank(1e7)).toBe(1)
  })
})
