// @vitest-environment jsdom
// The round hall's crane (#257): inside the hall, no hole in its wall, and a
// supply crate every 15 s while the Crimson fights the hound there.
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
import { tutorialQuest } from '@/game/data/quests'
import { SECTOR_BY_ID } from '@/game/data/regions'
import { createInput } from '@/game/engine/input'
import { profile } from '@/game/state/profile'
import { groundAt, isSolidAt } from '@/game/world/nav'
import { DUEL_CRATE_EVERY, DUEL_CRATE_FIRST, DUEL_CRATES } from '@/game/sim/mission'
import { buildGantryCrane } from '@/game/models/gantryCrane'
import { planDecor } from '@/game/world/decor'
import { generateWakeUpCall } from '@/game/world/stages/tutorial'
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

type Inner = {
  roomCranes: RoomCrane[]
  objects: { crates: Array<{ supply?: boolean; broken?: boolean; x: number; y: number; z: number }> }
}

describe('the crane inside the round hall (#257)', () => {
  const map = generateWakeUpCall(1)
  const q = map.round![0]!
  const c = planDecor(map, 'scrapyard').cranes.find(o => o.room === q.room)!
  /** The hall's half length at `v` off its middle line. */
  const half = (v: number): number => (q.z1 - q.z0) / 2 + Math.sqrt(q.r ** 2 - v ** 2)

  it('hangs under the walls\' tops, its rails from wall to wall', () => {
    expect(c.inside).toBeCloseTo(half(0))
    expect(c.y + 2).toBeLessThan(map.terrain!.wallTop[q.room]!)
    const v = (c.x1 - c.x0) / 2
    const end = (c.z1 - c.z0) / 2 + 0.2
    // Both edges of each rail end in the wall, not through it (it is over 0.5 m thick)
    expect(end).toBeGreaterThan(half(v - 0.11))
    expect(end).toBeLessThan(half(v + 0.31) + 0.75)
  })

  it('costs no draw more than any crane, and few triangles', () => {
    const count = (feeder: boolean): { draws: number; tris: number } => {
      const g = buildGantryCrane(25.9, 14.2, 'none', undefined, true, true, feeder ? { u: -12.5, depth: 2.6 } : undefined)
      let draws = 0
      let tris = 0
      g.root.traverse(o => {
        const m = o as unknown as { isMesh?: boolean; geometry?: { index: { count: number } | null; attributes: { position: { count: number } } } }
        if (!m.isMesh) return
        draws++
        tris += (m.geometry!.index?.count ?? m.geometry!.attributes.position.count) / 3
      })
      return { draws, tris }
    }
    const [plain, fed] = [count(false), count(true)]
    console.log('crane', plain, 'with its feeder', fed)
    expect(fed.draws).toBe(plain.draws)
    expect(fed.tris - plain.tris).toBeLessThan(700)
  })

  it.each([1, 2])('sets a crate down every 15 s of the duel, on open floor near Flux, and takes the next from its feeder (seed %i)', async seed => {
    seedRandom(seed)
    profile.level = SECTOR_BY_ID.scrapyard.levels[0]
    const m = await Mission.create(setupFromQuest(tutorialQuest(seed), null), createInput())
    seedRandom(seed)
    m.enter()
    const { roomCranes, objects } = m as unknown as Inner
    const run = m.crimson!
    const cr = roomCranes.find(o => o.spot.inside)!
    const p = m.player
    const drops: number[] = []
    let t = 0
    const put = (x: number, z: number): void => {
      p.x = p.px = x
      p.z = p.pz = z
      p.y = p.py = groundAt(m.map, x, z)
      p.vx = p.vz = 0
    }
    const tick = (s: number, each?: () => void): void => { for (let k = 0; k < s; k += STEP) { each?.(); m.combat.hp = m.combat.maxHp; m.update(STEP, true) } }
    tick(6)
    // The hound will not go down: a long fight
    const e = run.foes[0]!
    const stand = (): void => { put(q.x, (q.z0 + q.z1) / 2 + 6); if (e.hp < e.maxHp * 0.6) e.hp = e.maxHp * 0.6 }
    put(q.x, (q.z0 + q.z1) / 2 + 6)
    let seen = 0
    let popped = 0
    let had = cr.canDrop
    tick(56, () => {
      stand()
      if (run.t >= 0) t += STEP
      // A crate is on the hook again only at the feeder
      if (!had && cr.canDrop && Math.abs(cr.hookAt().z - (q.z0 + q.z1) / 2) < 11) popped++
      had = cr.canDrop
      const s = objects.crates.filter(o => o.supply)
      if (s.length > seen) {
        seen = s.length
        drops.push(t)
        const at = s[s.length - 1]!
        expect(m.map.room[Math.floor(at.z / 3) * m.map.w + Math.floor(at.x / 3)]).toBe(q.room)
        expect(isSolidAt({ ...m.nav, props: [] } as typeof m.nav, at.x, at.z)).toBe(false)
        expect(Math.hypot(at.x - p.x, at.z - p.z)).toBeLessThan(9)
        if (seen === 1) at.broken = true
      }
    })
    console.log('crates at', drops.map(d => d.toFixed(1)).join(' '))
    expect(popped).toBe(0)
    // The first, then every 15 s; three stand unopened at most
    expect(drops[0]!).toBeGreaterThan(DUEL_CRATE_FIRST)
    expect(drops[0]!).toBeLessThan(DUEL_CRATE_FIRST + 4)
    for (let k = 1; k < drops.length; k++) expect(Math.abs(drops[k]! - drops[k - 1]! - DUEL_CRATE_EVERY)).toBeLessThan(1)
    expect(drops.length).toBe(4)
    expect(objects.crates.filter(o => o.supply && !o.broken).length).toBeLessThanOrEqual(DUEL_CRATES)
    m.dispose()
  }, 60000)
})
