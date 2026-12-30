// @vitest-environment jsdom
// The tutorial without cranes on weak and very weak devices (owner,
// 2026-12-30): what they would bring stands on the floor from the start.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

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
import { setDeviceTier, type DeviceTier } from '@/game/engine/sceneTier'
import { planWalkthrough } from '@/game/sim/walkthrough'
import { planDecor } from '@/game/world/decor'
import { generateWakeUpCall } from '@/game/world/stages/tutorial'
import type { Enemy } from '@/game/sim/enemies'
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
beforeEach(() => { localStorage.clear(); setDeviceTier(null) })
afterEach(() => setDeviceTier(null))


interface Inner {
  roomCranes: RoomCrane[]
  craneShow: unknown
  golemDrop: unknown
  enemies: Enemy[]
  objects: { crates: Array<{ kind: string; supply?: boolean; broken?: boolean; x: number; y: number; z: number }> }
}
const start = async (tier: DeviceTier, seed = 1): Promise<{ m: Mission; i: Inner }> => {
  setDeviceTier(tier)
  seedRandom(seed)
  profile.level = SECTOR_BY_ID.scrapyard.levels[0]
  const m = await Mission.create(setupFromQuest(tutorialQuest(seed), null), createInput())
  return { m, i: m as unknown as Inner }
}
const roomOf = (m: Mission, o: { x: number; z: number }): number => m.map.room[Math.floor(o.z / 3) * m.map.w + Math.floor(o.x / 3)]!

describe('the tutorial without cranes', () => {
  it.each([1, 2, 3])('on a weak device: no crane, its crates and the golem on the floor from the start (seed %i)', async (seed) => {
    const { m, i } = await start('weak', seed)
    expect(i.roomCranes).toHaveLength(0)
    // The first room's supply crate, where the crane would set it down
    const show = m.map.craneShow!
    const s = i.objects.crates.filter(c => c.supply)
    expect(s).toHaveLength(1)
    expect([s[0]!.x, s[0]!.z]).toEqual([...show.to])
    expect(s[0]!.y).toBeCloseTo(groundAt(m.map, s[0]!.x, s[0]!.z))
    expect(i.craneShow).toBeNull()
    // The lesson's crate, in the room its door belongs to, on open floor
    const g = planWalkthrough(m.map).gates.find(o => o.steps.includes('crate'))!
    const l = i.objects.crates.filter(c => c.kind === 'crate' && !c.supply && roomOf(m, c) === g.room)
    expect(l).toHaveLength(1)
    expect(isSolidAt({ ...m.nav, props: [] } as typeof m.nav, l[0]!.x, l[0]!.z)).toBe(false)
    // Asked for again as Flux walks in: still the one
    m.lessons.dropCrate(g.room, g.door)
    expect(i.objects.crates.filter(c => c.kind === 'crate' && !c.supply && roomOf(m, c) === g.room)).toHaveLength(1)
    // The golem stands in its hall as a machine, not held up anywhere
    expect(i.golemDrop).toBeNull()
    const e = i.enemies.find(o => o.callsDrone && o.golem)!
    expect([e.dormant, e.offstage ?? false, e.hang]).toEqual([false, false, undefined])
    m.dispose()
  }, 60000)

  it.each(['medium', 'strong'] as const)('keeps them on a %s device', async (tier) => {
    const { m, i } = await start(tier)
    expect(i.roomCranes.length).toBeGreaterThanOrEqual(5)
    expect(i.objects.crates.filter(c => c.supply)).toHaveLength(0)
    expect(i.craneShow).not.toBeNull()
    expect(i.golemDrop).not.toBeNull()
    m.dispose()
  }, 60000)

  it('leaves the other levels\' cranes alone', () => {
    setDeviceTier('weak')
    expect(planDecor(generateWakeUpCall(5), 'scrapyard').cranes).toHaveLength(0)
    expect(planDecor(generateWakeUpCall(5), 'magnet').cranes.length).toBeGreaterThan(0)
  })
})
