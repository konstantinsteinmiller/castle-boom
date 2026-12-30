// @vitest-environment jsdom
// The rows a playtest is read by: one funnel row a castle, buckets instead of
// numbers, labels the portal accepts and that never change between versions.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ rows: [] as [string, string, string][] }))
vi.mock('@/utils/pokiPlugin', () => ({ pokiMeasure: (c: string, w: string, a: string) => { h.rows.push([c, w, a]) } }))
vi.mock('@/use/useUser', async (o) => ({ ...(await o<object>()), isPoki: true }))

import * as log from '@/game/playtestLog'
import { UPGRADES } from '@/game/data/upgrades'

const result = (castle: number, won: boolean) => ({ won, castle, stars: won ? 2 : 0, volleys: 5, felled: 1, shotDown: 2, fort01: 0.5, broken: 1 })
const of = (c: string) => h.rows.filter(r => r[0] === c).map(r => `${r[1]} ${r[2]}`)
beforeEach(() => { h.rows.length = 0; log.__resetPlaytestLog() })

describe('the playtest rows', () => {
  it('a castle starts, and is completed or failed', () => {
    log.battleStart(3); log.battleEnd(result(3, true), 95)
    log.battleStart(4); log.battleEnd(result(4, false), 30)
    expect(of('castle')).toEqual(['c3 start', 'c3 complete', 'c4 start', 'c4 fail'])
    expect(of('battle-time')).toContain('c3-won-u2m complete')
  })

  it('the first shot of the first castle once, however often is fired', () => {
    log.battleStart(1); log.firstShot(); log.firstShot()
    expect(of('first-shot')).toHaveLength(2) // (start and complete)
  })

  it('names where a player quits, once', () => {
    log.battleStart(2)
    log.sessionEnd('results', 2)
    log.sessionEnd('results', 2)
    expect(of('quit')).toEqual(['c2-battle start', 'c2-battle complete'])
  })

  it('play time in steps', () => {
    for (let s = 0; s < 65; s += 5) log.alive(5)
    expect(of('alive').filter(r => r.endsWith('start'))).toEqual(['s10 start', 's30 start', 's60 start'])
  })

  it('every label: no "/" or "^", at most two numbers', () => {
    for (let n = 1; n <= 30; n++) for (const sec of [0, 59, 60, 119, 200, 400, 5000]) { log.battleStart(n); log.firstShot(); log.battleEnd(result(n, sec % 2 === 0), sec); log.breakBefore(n) }
    for (const s of [0, 3, 9, 100]) log.bootLoaded(s)
    for (const u of UPGRADES) log.bought(u.id, 3)
    for (const [c, w] of h.rows) {
      expect(`${c}${w}`).toMatch(/^[a-zA-Z0-9+-]+$/)
      expect((w.match(/\d+/g) ?? []).length, w).toBeLessThanOrEqual(2)
    }
  })
})
