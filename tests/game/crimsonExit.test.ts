// @vitest-environment jsdom
// The Crimson's way out (`sim/crimsonExit.ts`): over the wall, never through it.
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/game/audio/sfx', () => ({ sfx: () => {} }))
vi.mock('@/use/useAds', () => ({ showMidgameAd: async () => {} }))
vi.mock('@/use/useAdGate', () => ({ canShowInterstitial: () => false, markInterstitialShown: () => {} }))
vi.mock('@/use/useCrazyGames', () => ({ triggerHappytime: () => {} }))
vi.mock('@/game/engine/app', () => ({ app: { setMode: () => {}, setWanted: () => {} } }))
vi.mock('@/game/engine/renderer', async (orig) => {
  const f: unknown = new Proxy(function () {}, {
    get: (_t, k) => (k === Symbol.toPrimitive ? () => 1 : k === 'then' ? undefined : f), apply: () => f, set: () => true
  })
  return { ...(await orig<object>()), getRenderer: () => f, hasRenderer: () => false }
})
vi.mock('@/game/flow', async (orig) => ({ ...(await orig<typeof import('@/game/flow')>()), finishMission: async () => {}, retryFromSnapshot: async () => {} }))
vi.mock('@/game/state/profile', async (orig) => ({ ...(await orig<typeof import('@/game/state/profile')>()), writeSnapshot: () => {}, saveProfile: () => {} }))

import { Mission, setupFromQuest } from '@/game/sim/mission'
import { storyQuest, tutorialQuest } from '@/game/data/quests'
import { SECTOR_BY_ID } from '@/game/data/regions'
import { createInput } from '@/game/engine/input'
import { profile } from '@/game/state/profile'
import { CELL, WALL_H } from '@/game/world/levelGen'
import { groundAt, isSolidAt } from '@/game/world/nav'
import { rimLeap, leapAt, rimSpot } from '@/game/sim/crimsonExit'
import type { RoomCrane } from '@/game/sim/roomCrane'

const ctx: unknown = new Proxy(function () {}, {
  get: (_t, k) => (k === 'width' || k === 'height' ? 1 : k === 'data' ? new Uint8ClampedArray(4 * 256 * 256) : k === Symbol.toPrimitive ? () => 0 : ctx),
  set: () => true,
  apply: () => ctx
})
;(globalThis as unknown as { Path2D: unknown }).Path2D = class { constructor() { return ctx as object } }
;(HTMLCanvasElement.prototype as unknown as { getContext: () => unknown }).getContext = () => ctx

const STEP = 1 / 60
const seedRandom = (seed: number): void => {
  let a = seed >>> 0
  Math.random = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), a | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
beforeEach(() => { localStorage.clear() })

const open = async (sector: 'tutorial' | 'blaze' | 'fortress'): Promise<Mission> => {
  seedRandom(3)
  const s = SECTOR_BY_ID[sector === 'tutorial' ? 'scrapyard' : sector]
  profile.level = s.levels[0]
  const m = await Mission.create(setupFromQuest(sector === 'tutorial' ? tutorialQuest() : storyQuest(s, profile.level, 3), null), createInput())
  m.enter()
  return m
}

describe('the leap onto the rim', () => {
  it('is over the wall before it reaches it, and lands on it, near or far', () => {
    for (const h of [3, 4.2, 8, 12]) {
      for (const d of [1.45, 2, 4, 9, 20]) {
        const l = rimLeap(h, d)
        const at = { u: 0, h: 0 }
        for (let t = 0; t <= l.dur; t += STEP) {
          leapAt(l, t, at)
          if (at.u * d > d - 0.3 - 0.45) expect(at.h, `${h} m up, ${d} m off, at ${t.toFixed(2)} s`).toBeGreaterThan(h - 0.05)
        }
        leapAt(l, l.dur, at)
        expect(at.u).toBeCloseTo(1, 5)
        expect(at.h).toBeCloseTo(h, 5)
      }
    }
  })
})

describe('off over the wall', () => {
  it.each(['tutorial', 'blaze', 'fortress'] as const)('%s: from every spot he fights on, no step of it is in a wall, a floor or the crane', async sector => {
    const m = await open(sector)
    const run = m.crimson!
    const he = run.he
    const room = m.map.rooms[run.room]!
    const top = m.map.terrain?.wallTop[room.id] ?? WALL_H
    const cranes = (m as unknown as { roomCranes: RoomCrane[] }).roomCranes
    const p = m.player
    p.x = (room.x0 + room.w / 2) * CELL
    p.z = (room.z0 + room.h / 2) * CELL
    let none = 0
    for (const [n, q] of he.perches.entries()) {
      if (!rimSpot(m as never, room, q.x, q.y, q.z, cranes)) none++
      // (Six of them flown whole)
      if (n % Math.ceil(he.perches.length / 6)) continue
      he.stand(n)
      he.bow()
      const seen = new Set<string>()
      for (let t = 0; t < 9 && he.here; t += STEP) {
        he.update(STEP)
        seen.add(he.mode)
        if (!he.here) break
        // His feet, and his body's middle a hand's width round
        for (const [dx, dz] of [[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]] as const) {
          if (he.y < top - 0.08 && he.mode !== 'off') expect(isSolidAt(m.nav, he.x + dx, he.z + dz), `${sector} ${n} ${he.mode} at ${he.y.toFixed(1)} m`).toBe(false)
        }
        if (he.mode === 'up') expect(he.y).toBeGreaterThan(groundAt(m.map, he.x, he.z) - 0.05)
      }
      expect(he.here, 'gone').toBe(false)
      expect([...seen]).toEqual(expect.arrayContaining(['bow', 'up']))
    }
    // Nearly everywhere there is a wall to leap to; else he goes straight up
    expect(none / he.perches.length).toBeLessThan(0.1)
    m.dispose()
  }, 60000)
})
