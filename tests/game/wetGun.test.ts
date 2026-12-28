// @vitest-environment jsdom
// The arm cannon under water (Tidewater Locks): no shot, no charge; out of it, all as ever.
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
import { storyQuest } from '@/game/data/quests'
import { SECTOR_BY_ID } from '@/game/data/regions'
import { consumeEdges, createInput } from '@/game/engine/input'
import { profile } from '@/game/state/profile'
import { groundAt } from '@/game/world/nav'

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

describe('the arm cannon under water', () => {
  it('a press only bubbles, a charge is lost; over the surface he shoots, and a charge held on starts anew', async () => {
    seedRandom(5)
    const s = SECTOR_BY_ID.tide
    profile.level = s.levels[0]
    const input = createInput()
    const m = await Mission.create(setupFromQuest(storyQuest(s, profile.level, 5), null), input)
    m.enter()
    const said: string[] = []
    const say = m.atlas!.say.bind(m.atlas!)
    m.atlas!.say = ((l: string, ...a: unknown[]) => { said.push(l); return (say as (...q: unknown[]) => unknown)(l, ...a) }) as typeof m.atlas.say
    const lock = m.map.terrain!.water!.find(z => z.valve)!
    const x = (lock.i0 + lock.i1 + 1) / 2 * 3
    const z = (lock.j0 + lock.j1 + 1) / 2 * 3
    const p = m.player
    const inner = m as unknown as { gunUnder(): boolean; shots: Array<{ team?: string }>; quickShot(...a: unknown[]): unknown; fireCharged(...a: unknown[]): unknown }
    let shots = 0
    for (const k of ['quickShot', 'fireCharged'] as const) {
      const f = inner[k].bind(m)
      inner[k] = (...a: unknown[]) => { shots++; return f(...a) }
    }
    const tick = (sec: number, y: number): void => {
      for (let t = 0; t < sec; t += STEP) {
        p.x = p.px = x; p.z = p.pz = z; p.y = p.py = y; p.vx = p.vz = p.vy = 0
        m.combat.hp = m.combat.maxHp
        m.combat.hurtT = 0
        m.update(STEP, true)
        consumeEdges(input)
      }
    }
    const down = groundAt(m.map, x, z)
    tick(5, down)
    expect(inner.gunUnder()).toBe(true)
    input.firePressed = true
    input.fireHeld = true
    tick(1.5, down)
    expect(m.combat.charging).toBe(false)
    input.fireHeld = false
    input.fireReleased = true
    tick(0.5, down)
    expect(shots).toBe(0)
    expect(said).toContain('hint.tide.gun')
    // Held as he comes up: the charge starts there, and goes off
    input.firePressed = true
    input.fireHeld = true
    tick(0.3, down)
    tick(1.2, lock.hi + 0.1)
    expect(inner.gunUnder()).toBe(false)
    expect(m.combat.charging).toBe(true)
    input.fireHeld = false
    input.fireReleased = true
    tick(0.4, lock.hi + 0.1)
    expect(shots).toBeGreaterThan(0)
    m.dispose()
  }, 60000)
})
