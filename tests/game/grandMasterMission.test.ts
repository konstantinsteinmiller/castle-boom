// @vitest-environment jsdom
// The Fortress's finale in the real mission, built headlessly (2026-12-25):
// drawn and sculpted, the way in and the retry.

import { afterAll, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'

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
import { figureRig, useFigureRig } from '@/game/models/figureRigs'
import { figuresReady } from '@/game/models/bossModels'
import { setDeviceTier } from '@/game/engine/sceneTier'
import type { GrandMaster } from '@/game/sim/grandMaster'
import type { MissionSnapshot } from '@/game/state/profile'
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
  boss: Enemy
  finale: GrandMaster
  enemies: Enemy[]
  combat: Mission['combat']
  system: CombatSystem
  bossStarted: boolean
  cpSnap: MissionSnapshot | null
  shatterEnemy: (...a: unknown[]) => void
  onPlayerDown(): void
  revive(): void
  respawnNow(): void
  update(dt: number, first: boolean): void
  enter(): void
  dispose(): void
}
const quest = storyQuest(SECTOR_BY_ID.fortress, 31, 0)
const open = async (snap: MissionSnapshot | null): Promise<[Open, (s: number, done?: () => boolean) => void]> => {
  const input = createInput()
  const m = (await Mission.create(setupFromQuest(quest, snap), input)) as unknown as Open
  m.enter()
  return [m, (s, done) => {
    for (let n = Math.round(s / STEP); n > 0 && !done?.(); n--) {
      m.combat.hp = m.combat.maxHp
      m.update(STEP, true)
      consumeEdges(input)
    }
  }]
}

describe('the Grand Master Bot in Vex Fortress', () => {
  afterAll(() => { useFigureRig('grandMaster', null); setDeviceTier(null); vi.unstubAllGlobals() })

  it.each(['drawn', 'sculpted'] as const)('is put together once Vex has fallen (his empty bar gone), and stands whole again on a retry, with no Vex bursting before it (%s)', async (how) => {
    if (how === 'sculpted') {
      setDeviceTier('strong')
      vi.stubGlobal('fetch', vi.fn(async () => {
        const f = readFileSync('src/assets/models/figures/grandMaster.bin')
        return { ok: true, arrayBuffer: async () => f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) } as unknown as Response
      }))
      await figuresReady(['grandMaster'])
      expect(figureRig('grandMaster')).not.toBeNull()
    }
    const [m, step] = await open(null)
    const sculpt = (g: GrandMaster) => (g as unknown as { sculpt: unknown }).sculpt
    expect(!!sculpt(m.finale)).toBe(how === 'sculpted')
    step(30, () => hud.phase === 'play')
    m.bossStarted = true
    hud.bossName = m.boss.nameKey
    hud.bossHp01 = 0.07
    m.system.killEnemy(m.boss)
    expect(m.finale.state).toBe('intro')
    step(3)
    expect(hud.bossHp01).toBe(0)
    expect(hud.bossName).toBe('')
    step(25, () => m.finale.state === 'fight')
    expect(m.finale.state).toBe('fight')
    expect(hud.bossName).toBe('boss.grandMaster')
    step(0.5)
    expect(hud.bossHp01).toBe(1)
    const cp = m.cpSnap!
    expect(cp).toBeTruthy()

    // The retry: a mission of its own
    const [again, go] = await open(JSON.parse(JSON.stringify(cp)) as MissionSnapshot)
    const burst = vi.spyOn(again, 'shatterEnemy')
    expect(again.finale.state).toBe('fight')
    expect(again.finale.parts.every(p => !p.gone && p.hp === p.max)).toBe(true)
    expect(!!sculpt(again.finale)).toBe(how === 'sculpted')
    go(3)
    expect(burst).not.toHaveBeenCalled()
    expect(again.boss.root.visible).toBe(false)

    // Down with its arms and feet broken off, and flying
    const g = again.finale
    const lose = (ids: string[]) => { for (const p of g.parts) if (ids.includes(p.id)) (g as unknown as { breakPart(p: unknown): void }).breakPart(p) }
    const gone = () => g.parts.filter(p => p.gone).map(p => p.id).sort()
    lose(['armL', 'armR'])
    lose(['footL', 'footR'])
    go(3)
    expect(g.wingsOut).toBe(1)
    // Back on the spot (an ad, a gel): what is broken stays broken
    again.onPlayerDown()
    again.revive()
    go(0.5)
    expect(gone()).toEqual(['armL', 'armR', 'footL', 'footR'])
    // From the checkpoint, the countdown run out: whole, and on its feet
    again.onPlayerDown()
    again.respawnNow()
    go(0.5)
    expect(gone()).toEqual([])
    expect(g.parts.every(p => p.hp === p.max && p.root.visible && p.root.rotation.z === 0 && p.root.position.y === 0)).toBe(true)
    expect(g.wingsOut).toBe(0)
    expect(g.root.position.y).toBe(0)
    expect(hud.bossHp01).toBe(1)
    // And it comes apart again as before
    lose(['armL', 'armR'])
    go(2)
    expect(g.parts.find(p => p.id === 'armL')!.root.visible).toBe(false)
  }, 60000)
})
