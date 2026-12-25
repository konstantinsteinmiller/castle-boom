// @vitest-environment jsdom
// The ride meter: how many of a ride's machines (Volt's maglev cart, the Rotor
// Run's quadcopter) a modest player shoots down before they fall behind, and
// what the ride costs him in health. The real mission, headless.
//
//   RIDE=volt npx vitest run tests/bot/ride.test.ts --disable-console-intercept
//   RIDE=rotor RIDE_SEEDS=3 RIDE_LIST=1 npx vitest run tests/bot/ride.test.ts
//
// The player: the sector's lowest level, a second-tier blaster and armour of it, a
// slow hand (RIDE_TURN rad/s, a beat to pick the next target), never blocks,
// no special weapon. RIDE_FIRE=tap: quick shots only; else he charges at a
// guard and at whatever a few taps would not bring down.
// Without RIDE this file does nothing.

import { afterAll, describe, expect, it, vi } from 'vitest'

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

import { Mission, setupFromQuest } from '@/game/sim/mission'
import { storyQuest, tutorialQuest } from '@/game/data/quests'
import { SECTOR_BY_ID } from '@/game/data/regions'
import { createInput, consumeEdges } from '@/game/engine/input'
import { hud } from '@/game/state/hud'
import { profile } from '@/game/state/profile'
import { rollItem } from '@/game/data/items'
import { botHook } from '@/game/bot/hook'
import { Ctx } from '@/game/bot/ctx'
import type { BotMission } from '@/game/bot/view'
import type { Enemy } from '@/game/sim/world'
import type { RailFeature } from '@/game/sim/stages/rail'
import { cellCenter } from '@/game/world/levelGen'
import { hasLineOfSight } from '@/game/world/nav'

// No 2D canvas in jsdom: every texture paints into a context that takes anything.
const ctx: unknown = new Proxy(function () {}, {
  get: (_t, k) => (k === 'width' || k === 'height' ? 1 : k === 'data' ? new Uint8ClampedArray(4 * 256 * 256) : k === Symbol.toPrimitive ? () => 0 : ctx),
  set: () => true,
  apply: () => ctx
})
;(globalThis as unknown as { Path2D: unknown }).Path2D = class { constructor() { return ctx as object } }
;(HTMLCanvasElement.prototype as unknown as { getContext: () => unknown }).getContext = () => ctx

const which = process.env.RIDE
const TURN = Number(process.env.RIDE_TURN ?? 3.2)
const REACT = 0.35
const TAP = 0.24
const HOLD = 1.35
const tapsOnly = process.env.RIDE_FIRE === 'tap'
const STEP = 1 / 60

const seedRandom = (seed: number): void => {
  let a = seed >>> 0
  Math.random = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Row { kind: string; part: number; hp: number; dead: boolean; seen: number }

describe.skipIf(!which)('the ride meter', () => {
  afterAll(() => { botHook.driver = null })

  it(`${which}: shot down in time, and the health it costs`, async () => {
    const sum = { 1: [0, 0], 2: [0, 0] } as Record<number, [number, number]>
    for (let seed = 1; seed <= Number(process.env.RIDE_SEEDS ?? 4); seed++) {
      seedRandom(seed)
      const sector = SECTOR_BY_ID[which as keyof typeof SECTOR_BY_ID]
      profile.level = Number(process.env.RIDE_LEVEL ?? sector.levels[0])
      for (const slot of ['buster', 'helmet', 'chest', 'boots'] as const) {
        const it = rollItem(77 + seed, profile.level, { rarity: 'tuned', slot })
        profile.inv.items.push(it)
        profile.inv.equipped[slot] = it.id
      }
      const quest = storyQuest(sector, profile.level, seed)
      const input = createInput()
      const m = (await Mission.create(setupFromQuest(quest, null), input)) as unknown as BotMission & {
        update(dt: number, first: boolean): void; enter(): void
        climb: { features: unknown[] }; combat: { hp: number; maxHp: number; dead: boolean }
      }
      m.enter()
      const c = new Ctx(m as never)
      const rail = m.climb.features.find(f => (f as object).constructor.name === 'RailFeature') as RailFeature
      const by: Record<string, number> = {}
      const hit = (m as unknown as { hitPlayer(e: Enemy | null, ...a: unknown[]): string }).hitPlayer.bind(m)
      ;(m as unknown as { hitPlayer: unknown }).hitPlayer = (e: Enemy | null, ...a: unknown[]) => {
        const was = m.combat.hp
        const out = hit(e, ...a)
        const k = e ? (e.burst ? 'burst' : e.kind) : 'other'
        if (m.combat.hp < was) by[k] = (by[k] ?? 0) + Math.round((was - m.combat.hp) / m.combat.maxHp * 100)
        return out
      }
      let time = 0
      const tick = () => { m.update(STEP, true); consumeEdges(input); time += STEP }
      while (hud.phase !== 'play' && time < 30) tick()
      const rows = new Map<number, Row>()
      let hurt = 0
      let hp = m.combat.hp
      let target: Enemy | null = null
      let since = 0
      let tap = 0
      let held = 0
      let tapHit = 40
      let deaths = 0
      /** Machines he gave up on for a while: nothing he fired at them landed. */
      const later = new Map<number, number>()
      let vain = 0
      const hits: number[] = []
      const start = rail.def.boardAt
      while (rail.state !== 'done' && time < 160) {
        if (rail.state === 'wait' || rail.state === 'board') {
          m.player.x = cellCenter(start.i)
          m.player.z = cellCenter(start.j)
          m.player.y = rail.y
        }
        // Health lost, then topped up: the ride's whole bill, not one life's.
        if (m.combat.hp < hp - 1e-3 && rail.state === 'ride') hurt += hp - m.combat.hp
        if (m.combat.dead) deaths++
        m.combat.hp = m.combat.maxHp
        hp = m.combat.hp
        if (rail.state === 'ride') {
          const p = m.player
          const part = rail.s < rail.length * (rail.def.calm?.from ?? 0.5) ? 1 : 2
          const onRide = (e: Enemy) => m.map.terrain!.sections[e.room] === 'rail'
          const near = m.enemies.filter(e => onRide(e) && !e.offstage && e.state !== 'dead' &&
            Math.hypot(e.x - p.x, e.z - p.z) < 26 && (later.get(e.id) ?? 0) < time && hasLineOfSight(m.nav, p.x, p.z, e.x, e.z))
          for (const e of near) {
            const r = rows.get(e.id) ?? { kind: e.burst ? 'burst' : e.kind, part: e.burst || e.kind === 'hardhat' || e.kind === 'trooper' ? 2 : part, hp: e.maxHp, dead: false, seen: 0 }
            r.seen += STEP
            rows.set(e.id, r)
          }
          for (const e of m.enemies) if (e.state === 'dead' && !e.offstage) { const r = rows.get(e.id); if (r) r.dead = true }
          since += STEP
          if (!target || target.state === 'dead' || target.offstage || !near.includes(target)) {
            // The nearest one ahead first, then whoever is left.
            const cost = (e: Enemy) => Math.hypot(e.x - p.x, e.z - p.z) - 6 * Math.sign((e.x - p.x) * rail.dirX + (e.z - p.z) * rail.dirZ)
            target = near.sort((a, b) => cost(a) - cost(b))[0] ?? null
            since = 0
            vain = 0
          }
          vain += STEP
          if (target && vain > 3) { later.set(target.id, time + 4); target = null }
          if (target) {
            // Lead it by the shot's flight and the cart's own way.
            const d = Math.hypot(target.x - p.x, target.z - p.z)
            const yaw = Math.atan2(-(target.x - p.x), -(target.z - p.z))
            const off = Math.atan2(Math.sin(yaw - p.yaw), Math.cos(yaw - p.yaw))
            p.yaw += Math.max(-TURN * STEP, Math.min(TURN * STEP, off))
            const ty = (target.floor ?? 0) + target.y + target.def.aimY
            p.pitch = Math.atan2(ty - (p.y + 1.55), Math.max(0.5, d))
            c.syncEye()
            tap += STEP
            const on = since > REACT && Math.abs(off) < 0.08
            const charge = !tapsOnly && (target.guard > 0.3 || target.hp > tapHit * 3.5)
            // A hit in between can cost him the charge: he starts over.
            if (held > 0.2 && !m.combat.charging) held = 0
            if (held > 0 || (charge && on)) {
              // A held shot: let go on target once it is full.
              if (held === 0) input.firePressed = true
              held += STEP
              input.fireHeld = true
              if (held >= HOLD && on) { held = 0; tap = 0; input.fireHeld = false; input.fireReleased = true }
            } else if (on && tap >= TAP) { tap = 0; input.firePressed = true; input.fireHeld = true } else if (input.fireHeld) { input.fireHeld = false; input.fireReleased = true }
          } else if (held > 0) { held += STEP; input.fireHeld = true }
        }
        const hp0 = target?.hp ?? 0
        tick()
        if (target && target.hp < hp0) vain = 0
        if (target && held === 0 && target.hp < hp0 && target.hp > 0) { tapHit = hp0 - target.hp; hits.push(tapHit) }
      }
      const all = [...rows.values()]
      const tell = (part: number) => {
        const a = all.filter(r => r.part === part)
        sum[part]![0] += a.filter(r => r.dead).length
        sum[part]![1] += a.length
        return `part ${part}: ${a.filter(r => r.dead).length}/${a.length}`
      }
      console.log(`[ride] ${which} seed ${seed} lv ${profile.level}: ${tell(1)}, ${tell(2)}; ${time.toFixed(0)} s, hurt ${(hurt / m.combat.maxHp * 100).toFixed(0)} % of full health ${JSON.stringify(by)}, tap ${Math.max(0, ...hits.slice(0, 8))}, state ${rail.state}, deaths ${deaths}`)
      if (process.env.RIDE_LIST) console.log(all.map(r => `   p${r.part} ${r.kind} hp ${r.hp} ${r.dead ? 'DOWN' : 'left'} seen ${r.seen.toFixed(1)} s`).join('\n'))
      expect(rail.state).toBe('done')
    }
    console.log(`[ride] ${which} all: part 1 ${sum[1]!.join('/')}, part 2 ${sum[2]!.join('/')}`)
  }, 600_000)
})
