// @vitest-environment jsdom
// A Warden's crawlers in the real mission, built headlessly (2026-12-24): they
// were put to sleep on every step, by the rule that keeps the Store room's
// drones in their room, and stood where they had landed for good.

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
vi.mock('@/game/flow', async (orig) => ({
  ...(await orig<typeof import('@/game/flow')>()),
  finishMission: async () => {}
}))
vi.mock('@/game/state/profile', async (orig) => ({
  ...(await orig<typeof import('@/game/state/profile')>()),
  writeSnapshot: () => {}
}))

import { Mission, setupFromQuest } from '@/game/sim/mission'
import { storyQuest } from '@/game/data/quests'
import { SECTOR_BY_ID } from '@/game/data/regions'
import { createInput, consumeEdges } from '@/game/engine/input'
import { hud } from '@/game/state/hud'
import type { Enemy } from '@/game/sim/world'
import type { CombatSystem } from '@/game/sim/combat'

// No 2D canvas in jsdom: every texture paints into a context that takes anything.
const ctx: unknown = new Proxy(function () {}, {
  get: (_t, k) => (k === 'width' || k === 'height' ? 1 : k === 'data' ? new Uint8ClampedArray(4 * 256 * 256) : k === Symbol.toPrimitive ? () => 0 : ctx),
  set: () => true,
  apply: () => ctx
})
;(globalThis as unknown as { Path2D: unknown }).Path2D = class { constructor() { return ctx as object } }
;(HTMLCanvasElement.prototype as unknown as { getContext: () => unknown }).getContext = () => ctx

const STEP = 1 / 60

interface Open {
  enemies: Enemy[]
  player: Mission['player']
  combat: Mission['combat']
  system: CombatSystem
  update(dt: number, first: boolean): void
  enter(): void
}

describe('a Warden\'s crawlers in Vex Fortress', () => {
  it('go after Flux and leap, and fall with their Warden', async () => {
    const input = createInput()
    const m = (await Mission.create(setupFromQuest(storyQuest(SECTOR_BY_ID.fortress, 31, 0), null), input)) as unknown as Open
    m.combat.hp = m.combat.maxHp = 1e7
    m.enter()
    const step = (s: number, done?: () => boolean): void => {
      for (let n = Math.round(s / STEP); n > 0 && !done?.(); n--) {
        m.update(STEP, true)
        consumeEdges(input)
      }
    }
    step(30, () => hud.phase === 'play')
    const e = m.enemies.find(o => o.kind === 'warden')!
    // The two of them alone, on the Warden's own floor
    for (const o of m.enemies) if (o !== e) o.offstage = true
    const p = m.player
    const from = { x: e.x, z: e.z }
    Object.assign(e, { awake: true, state: 'engage', st: 0, cd: 0, step: 1 })
    const stand = (): void => { p.x = p.px = from.x + 5; p.z = p.pz = from.z }
    const mites = (): Enemy[] => m.enemies.filter(o => o.kind === 'mite')
    const did = new Set<string>()
    step(14, () => {
      stand()
      for (const o of mites()) did.add(`${o.state} ${o.attack}`)
      return did.has('act bite')
    })
    expect(mites().length).toBeGreaterThan(0)
    expect([...did].some(k => k.startsWith('alert') || k.startsWith('idle'))).toBe(false)
    expect(did).toContain('act bite')
    m.system.killEnemy(e)
    expect(mites().every(o => o.state === 'dead')).toBe(true)
  }, 60000)
})
