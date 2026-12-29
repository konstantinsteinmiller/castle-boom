// @vitest-environment jsdom
// The 2.6.6 slippage round (2026-12-21, perf-optimizations.md): backfill gated
// on fights with its door search kept per room, unseen machines slow on the
// medium tier too, and the objective card fed a new object only on a change.
import { describe, expect, it, vi } from 'vitest'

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
const done = vi.hoisted(() => ({ finishes: [] as boolean[] }))
vi.mock('@/game/flow', async (orig) => ({
  ...(await orig<typeof import('@/game/flow')>()),
  finishMission: async (success: boolean) => { done.finishes.push(success) },
  retryFromSnapshot: async () => {}
}))
vi.mock('@/game/state/profile', async (orig) => ({
  ...(await orig<typeof import('@/game/state/profile')>()),
  writeSnapshot: () => {},
  saveProfile: () => {}
}))

import { CELL } from '@/game/world/levelGen'
import { Mission, setupFromQuest } from '@/game/sim/mission'
import { storyQuest, tutorialQuest } from '@/game/data/quests'
import { SECTOR_BY_ID } from '@/game/data/regions'
import { createInput, consumeEdges } from '@/game/engine/input'
import { hud } from '@/game/state/hud'
import { profile } from '@/game/state/profile'

// No 2D canvas in jsdom: every texture paints into a context that takes anything.
const ctx: unknown = new Proxy(function () {}, {
  get: (_t, k) => (k === 'width' || k === 'height' ? 1 : k === 'data' ? new Uint8ClampedArray(4 * 256 * 256) : k === Symbol.toPrimitive ? () => 0 : ctx),
  set: () => true,
  apply: () => ctx
})
;(globalThis as unknown as { Path2D: unknown }).Path2D = class { constructor() { return ctx as object } }
;(HTMLCanvasElement.prototype as unknown as { getContext: () => unknown }).getContext = () => ctx


import { setDeviceTier } from '@/game/engine/sceneTier'
import { mayStop } from '@/game/sim/enemies'
import type { Enemy } from '@/game/sim/world'
import { CELL } from '@/game/world/levelGen'

type M = {
  update(dt: number, first: boolean): void; enter(): void
  player: { x: number; z: number; px: number; pz: number }
  level: { pending?: Set<number> }
  backfillBusy: boolean; playT: number; backfillGap: number; fightT: number
  stepBackfill(dt: number): void; roomHops(from: number): number[]; roomAtXZ(x: number, z: number): number
  aiSlow: boolean
}
const make = async (): Promise<M> => {
  const m = (await Mission.create(setupFromQuest(tutorialQuest(), null), createInput())) as unknown as M
  m.enter()
  for (let i = 0; i < 300; i++) m.update(1 / 60, true)
  hud.phase = 'play'
  return m
}

describe('the backfill', () => {
  it('builds no room further on during a fight, and searches the doors once per room', async () => {
    const m = await make()
    const pend = m.level.pending!
    expect(pend.size).toBeGreaterThan(0)
    // Only rooms two doors on or more: the next door's room waits for no one.
    const hops = m.roomHops(m.roomAtXZ(m.player.x, m.player.z))
    for (const r of [...pend]) if ((hops[r] ?? Infinity) <= 1) pend.delete(r)
    expect(pend.size).toBeGreaterThan(0)
    const spy = vi.spyOn(m, 'roomHops')
    m.backfillBusy = false
    m.playT = 100
    m.backfillGap = 0
    m.fightT = 1
    for (let i = 0; i < 5; i++) m.stepBackfill(1 / 60)
    expect(m.backfillBusy).toBe(false)
    expect(spy.mock.calls.length).toBeLessThanOrEqual(1)
    m.fightT = 0
    m.backfillGap = 0
    m.stepBackfill(1 / 60)
    expect(m.backfillBusy).toBe(true)
    expect(spy.mock.calls.length).toBeLessThanOrEqual(1)
  }, 120_000)
})

describe('unseen machines think at 12 Hz', () => {
  it('on weak and medium devices, not on strong ones', async () => {
    try {
      for (const [tier, slow] of [['weak', true], ['medium', true], ['strong', false]] as const) {
        setDeviceTier(tier)
        const m = (await Mission.create(setupFromQuest(tutorialQuest(), null), createInput())) as unknown as M
        expect(m.aiSlow, tier).toBe(slow)
      }
    } finally { setDeviceTier(null) }
  }, 120_000)
})

describe('machines more than a room away', () => {
  it.each([['weak', true], ['medium', true], ['strong', false]] as const)('on a %s device stand still: %s', async (tier, still) => {
    setDeviceTier(tier)
    try {
      const m = (await make()) as unknown as M & {
        enemies: Enemy[]; ownerAt(x: number, z: number): number
        map: { doors: Array<{ i: number; j: number; from: number }>; cell: ArrayLike<number>; room: ArrayLike<number>; w: number }
      }
      // A corridor counts to the room before its door.
      const lanes = m.map.doors.filter(d => m.map.room[d.j * m.map.w + d.i]! < 0)
      expect(lanes.length).toBeGreaterThan(3)
      for (const d of lanes) expect(m.ownerAt((d.i + 0.5) * CELL, (d.j + 0.5) * CELL)).toBe(d.from)
      const hops = m.roomHops(m.ownerAt(m.player.x, m.player.z))
      const far = m.enemies.filter(e => (hops[m.ownerAt(e.x, e.z)] ?? 0) >= 2 && e.def.speed > 0 && mayStop(e, 99, false) && !e.golem && !e.hold)
      expect(far.length).toBeGreaterThan(2)
      for (const e of far) { e.awake = true; e.state = 'engage' }
      const at = far.map(e => [e.x, e.z])
      for (let i = 0; i < 60; i++) m.update(1 / 60, true)
      const moved = far.filter((e, i) => Math.hypot(e.x - at[i]![0]!, e.z - at[i]![1]!) > 0.05).length
      if (still) expect(moved).toBe(0)
      else expect(moved).toBeGreaterThan(0)
    } finally { setDeviceTier(null) }
  }, 120_000)
})

describe('the objective card', () => {
  it('gets a new params object only when a param changed', async () => {
    const m = await make()
    const first = hud.objectiveParams
    for (let i = 0; i < 30; i++) m.update(1 / 60, true)
    expect(hud.objectiveParams).toBe(first)
  }, 120_000)
})
