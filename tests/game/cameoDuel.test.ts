// @vitest-environment jsdom
// #249 (owner, 2026-12-26): the Scrapper, the Blaze Master and the Frost Master
// caught at work can be shot. What they lose there does not follow them into
// the arena; brought down all the same, that was the boss fight: nobody comes
// in the arena, and the weapon lesson and the beam-out behind it are open.
//
// The real missions, built headlessly, shot at with the real shots.
import { afterEach, describe, expect, it, vi } from 'vitest'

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
import { storyQuest, tutorialQuest } from '@/game/data/quests'
import { SECTOR_BY_ID } from '@/game/data/regions'
import { createInput, consumeEdges } from '@/game/engine/input'
import { hud } from '@/game/state/hud'
import { profile } from '@/game/state/profile'
import { hudEvents } from '@/game/state/hud'
import { CELL } from '@/game/world/levelGen'
import { roomAt } from '@/game/sim/lessons'
import type { CameoBody } from '@/game/sim/cameoDuel'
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
  enemies: Enemy[]
  player: Mission['player']
  combat: Mission['combat']
  system: CombatSystem
  map: Mission['map']
  doors: Array<{ id: number; to: number; x: number; z: number; y: number; open: number; locked: boolean; held: boolean; mesh: { boss: boolean } }>
  exitWeapon: string | null
  bossStarted: boolean
  shatter: { live?: number } | null
  cameoDuel: { hp: number }
  life: { cameoBody: CameoBody | null } | null
  climb: { cameo: CameoBody | null } | null
  objects: Mission['objects']
  arcCameo: Mission['arcCameo']
  update(dt: number, first: boolean): void
  enter(): void
  dispose(): void
}
type Which = 'scrapyard' | 'blaze' | 'cryo'
const BOSS: Record<Which, string> = { scrapyard: 'scrapper', blaze: 'blazeMaster', cryo: 'frostMaster' }
let live: Open | null = null
afterEach(() => { live?.dispose(); live = null })

const build = async (w: Which) => {
  profile.world.bosses.length = 0
  const input = createInput()
  const q = w === 'scrapyard' ? tutorialQuest(7919) : storyQuest(SECTOR_BY_ID[w], 6, 7919)
  const m = (await Mission.create(setupFromQuest(q, null), input)) as unknown as Open
  live = m
  m.combat.hp = m.combat.maxHp = 1e7
  m.enter()
  const step = (s: number): void => {
    for (let n = Math.round(s / STEP); n > 0; n--) { m.update(STEP, true); consumeEdges(input) }
  }
  for (let n = 0; n < 60 * 30 && hud.phase !== 'play'; n++) step(STEP)
  const cameo = (): CameoBody | null => m.life?.cameoBody ?? m.climb?.cameo ?? null
  /** Flux on open floor `d` m from him, in his room. */
  const near = (d = 5): void => {
    const c = cameo()!
    const room = roomAt(m.map, c.x, c.z)
    for (let a = 0; a < 64; a++) {
      const x = c.x + Math.sin(a * 0.4) * d
      const z = c.z + Math.cos(a * 0.4) * d
      if (roomAt(m.map, x, z) !== room) continue
      m.player.x = m.player.px = x
      m.player.z = m.player.pz = z
      m.player.y = m.player.py = c.y
      m.player.yaw = Math.atan2(-(c.x - x), -(c.z - z))
      return
    }
    throw new Error('no floor by him')
  }
  /** One shot of `dmg` at his middle, flown until it lands. */
  const shoot = (dmg: number): void => {
    const c = cameo()!
    const p = m.player
    const y = c.y + 1.5
    const l = Math.hypot(c.x - p.x, c.z - p.z)
    m.system.spawnPlayerShot('charge2', p.x + (c.x - p.x) / l * 0.8, y, p.z + (c.z - p.z) / l * 0.8, (c.x - p.x) / l, 0, (c.z - p.z) / l, dmg, false, null)
    step(0.4)
  }
  return { m, step, cameo, near, shoot }
}

const STAGES: Which[] = ['scrapyard', 'blaze', 'cryo']

describe('a Master caught at work', () => {
  it.each(STAGES)('%s: takes the shots, shows his bar, and gets away; the fight starts at full health', async (w) => {
    const { m, step, cameo, near, shoot } = await build(w)
    expect(cameo()!.boss).toBe(BOSS[w])
    expect(m.boss.bossId).toBe(BOSS[w])
    near()
    step(0.1)
    const full = m.boss.maxHp
    shoot(20)
    expect(m.cameoDuel.hp).toBeGreaterThan(0)
    expect(m.cameoDuel.hp).toBeLessThan(full)
    expect(hud.bossName).toBe(m.boss.nameKey)
    expect(hud.bossHp01).toBeCloseTo(m.cameoDuel.hp / full, 5)
    expect(m.boss.hp).toBe(full)
    step(12)
    expect(cameo()).toBeNull()
    expect(hud.bossName).toBe('')
    expect(m.cameoDuel.hp).toBe(-1)
    expect([m.boss.hp, m.boss.state === 'dead', m.exitWeapon]).toEqual([full, false, null])
  }, 60000)

  it.each(STAGES)('%s: brought down, he is beaten: no boss in the arena, his weapon won, the lesson room open', async (w) => {
    const { m, step, cameo, near, shoot } = await build(w)
    near()
    step(0.1)
    const xp = profile.hero.xp + profile.level * 1e6
    const room = roomAt(m.map, cameo()!.x, cameo()!.z)
    shoot(m.boss.maxHp * 20)
    expect(cameo()).toBeNull()
    expect(m.boss.state).toBe('dead')
    expect(m.boss.root.visible).toBe(false)
    expect(m.exitWeapon).not.toBeNull()
    expect(profile.hero.weapons).toContain(m.exitWeapon)
    expect(m.objects.objective.done).toBe(true)
    expect(profile.hero.xp + profile.level * 1e6).toBeGreaterThan(xp)
    // Nobody of the room is left waiting for him (the spy camera always holds).
    expect(m.enemies.some(e => e.room === room && !e.fixture && (e as { hold?: boolean }).hold)).toBe(false)
    step(3)
    expect(hud.bossName).toBe('')
    // To the arena: the shutter opens by itself, nobody drops in.
    const d = m.doors.find(q => q.mesh.boss)!
    const at = m.map.doors.find(q => q.id === d.id)!
    d.held = false
    const di = at.axis === 'x' ? at.dir : 0
    const dj = at.axis === 'z' ? at.dir : 0
    const go = (k: number): void => {
      m.player.x = m.player.px = d.x + di * k * CELL
      m.player.z = m.player.pz = d.z + dj * k * CELL
      m.player.y = m.player.py = d.y
    }
    go(-0.8)
    hudEvents.length = 0
    step(1.5)
    expect(d.locked).toBe(false)
    expect(d.open).toBeGreaterThan(0.9)
    expect(hudEvents.some(e => (e as { key?: string }).key === 'mission.bossDoor')).toBe(false)
    go(1.6)
    step(2)
    expect(m.bossStarted).toBe(false)
    expect(m.boss.root.visible).toBe(false)
    expect(hud.bossName).toBe('')
    // …and the way on to the weapon lesson is free.
    expect(m.doors.find(q => q.id === m.map.doors[m.map.exit!.door]!.id)!.locked).toBe(false)
  }, 60000)

  it('blaze: the Thunder Arc, which flies no shot, finds him too, and only in front', async () => {
    const { m, step, near } = await build('blaze')
    near()
    step(0.1)
    expect(m.arcCameo(18, 30, 'thunderArc', '#fff')).not.toBeNull()
    expect(m.cameoDuel.hp).toBeLessThan(m.boss.maxHp)
    m.player.yaw += Math.PI
    expect(m.arcCameo(18, 30, 'thunderArc', '#fff')).toBeNull()
  }, 60000)
})
