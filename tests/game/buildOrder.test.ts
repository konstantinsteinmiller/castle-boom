// The tutorial's later rooms are built while he plays: the one he can see
// comes first, or it pops up in front of him (owner, 2026-12-28: "the arena
// walls also pop-in too late").

import { describe, expect, it } from 'vitest'
import { generateWakeUpCall } from '@/game/world/stages/tutorial'
import { roomSight } from '@/game/world/roomSight'
import { cellOwners } from '@/game/world/levelMesh'
import { buildRank, nextToBuild } from '@/game/world/buildOrder'
import { THEMES } from '@/game/world/themes'
import type { MapData } from '@/game/world/levelGen'

const hopsFrom = (m: MapData, at: number): number[] => {
  const d = m.rooms.map(() => Infinity)
  d[at] = 0
  const q = [at]
  while (q.length) {
    const r = q.shift()!
    for (const e of m.doors) for (const [a, b] of [[e.from, e.to], [e.to, e.from]] as const) {
      if (a === r && d[b]! === Infinity) { d[b] = d[r]! + 1; q.push(b) }
    }
  }
  return d
}

describe('the order rooms are built in', () => {
  it('in sight or next door, then a room further on, then by doors', () => {
    const hops = [0, 1, 2, 3, 4, 5]
    const sight = [[4], [5], [], [], [], []]
    expect([1, 4, 2, 5, 3].map(r => buildRank(r, hops, sight, 0))).toEqual([1, 1, 2, 2, 3])
    expect(nextToBuild([5, 3, 2, 4], hops, sight, 0)).toBe(4)
    expect(nextToBuild([5, 3, 2], hops, sight, 0)).toBe(2)
    expect(nextToBuild([5, 3], hops, sight, 0)).toBe(5)
    expect(nextToBuild([], hops, sight, 0)).toBe(-1)
  })

  it('on his way through the tutorial each room is there before it can be seen, one built a room even in a fight', () => {
    const m = generateWakeUpCall(1)
    const sight = roomSight(m, cellOwners(m), { far: THEMES.scrapyard.fogFar + 6 })
    const boss = m.rooms.find(r => r.role === 'boss')!.id
    const pend = new Set(m.rooms.map(r => r.id))
    const build = (at: number, most: number): void => {
      const hops = hopsFrom(m, at)
      for (;;) {
        const r = nextToBuild(pend, hops, sight, at)
        if (r < 0 || buildRank(r, hops, sight, at) > most) return
        pend.delete(r)
      }
    }
    // Behind the loading screen (`Mission.ensureLanding`), then what a fight lets through
    build(0, 2)
    for (let at = 0; at < boss; at++) {
      for (const r of [at, at + 1, ...sight[at]!]) expect(pend.has(r), `room ${r} from ${at}`).toBe(false)
      build(at, 2)
    }
    expect(pend.has(boss)).toBe(false)
  })
})
