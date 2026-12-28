// @vitest-environment jsdom
// The Ice Lance freezes a machine for 3 s: it walks and dashes at half its pace,
// bosses too (owner, 2026-12-29). A jump keeps its arc and its time, a teleport
// its spot, a wind-up its length. What is made of cold cannot be frozen at all.
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/game/world/textures', async (orig) => {
  const { Texture } = await import('three')
  return { ...(await orig<object>()), glowTexture: () => new Texture(), ringTexture: () => new Texture() }
})

import { Group, Scene } from 'three'
import { CombatSystem, type CombatHost } from '@/game/sim/combat'
import { createBoss, updateBoss } from '@/game/sim/bosses'
import { createEnemy, updateEnemy } from '@/game/sim/enemies'
import { createMiniBoss } from '@/game/sim/miniBosses'
import { moveBody } from '@/game/sim/miniBoss/kit'
import { MINI_BOSSES } from '@/game/sim/miniBoss/registry'
import { FREEZE_MOVE, chill } from '@/game/sim/constants'
import { createNav } from '@/game/world/nav'
import { CELL, type MapData, type Room } from '@/game/world/levelGen'
import type { EnemyKind } from '@/game/models/enemies'
import type { Enemy, World } from '@/game/sim/world'

const DT = 1 / 60
const N = 20
const ROOM = { id: 0, x0: 1, z0: 1, w: 18, h: 18, depth: 0, parent: -1, children: [], role: 'combat', door: -1, cells: [] } as unknown as Room
const MID = 10 * CELL

const arena = (e: Enemy, x: number, z: number) => {
  const map = { w: N, h: N, cell: new Uint8Array(N * N).fill(1), pillars: [], room: new Int16Array(N * N), rooms: [ROOM] } as unknown as MapData
  const stub = (): void => {}
  const any = (): unknown => new Proxy({}, { get: () => stub })
  return {
    scene: new Scene(), map, nav: createNav(map), time: 0, player: { x, z, y: 0, yaw: 0, pitch: 0 }, enemies: [e],
    combat: { iframes: 1e9 }, fx: any(), markers: any(), shocks: any(), stats: { critChance: 0, critMul: 1.5, piercing: false }, hitStop: 0,
    sfx: stub, shake: stub, onDeflect: stub, onEnemyKilled: stub, fireEnemyShot: stub, lobShell: stub, spawnWave: stub, spawnRing: stub, fireOrb: stub,
    pull: stub, spawnEnemy: stub, hitPlayer: () => 'miss'
  } as unknown as World & CombatHost
}
const make = (kind: EnemyKind): Enemy => {
  const e = createEnemy(kind, 5, MID, MID, 0, {})
  new Group().add(e.root)
  e.awake = true
  e.state = 'engage'
  e.floor = 0
  e.cd = 99
  return e
}
const spec = (id: string) => Object.values(MINI_BOSSES).find(m => m.id === id)!
/** How far it gets in `s` seconds after `begin`, warm and frozen. */
const both = (run: (frozen: number) => number): number => run(9) / run(0)

describe('frozen: half the pace, for all of them', () => {
  it('is one share for ordinary machines and bosses, and none for the dead', () => {
    expect(FREEZE_MOVE).toBe(0.5)
    expect([chill({ frozenT: 1, state: 'engage' }), chill({ frozenT: 0, state: 'engage' }), chill({ frozenT: 1, state: 'dead' })]).toEqual([0.5, 1, 1])
  })

  it.each(['trooper', 'hornet', 'brute'] as EnemyKind[])('%s: walks (or flies) half as far', (kind) => {
    expect(both((frozen) => {
      const e = make(kind)
      const w = arena(e, MID, MID + 25)
      for (let i = 0; i < 60; i++) { e.frozenT = frozen; w.time += DT; e.cd = 99; updateEnemy(w, e, DT) }
      return Math.hypot(e.x - MID, e.z - MID)
    })).toBeCloseTo(0.5, 1)
  })

  it('a dash is half as fast: the Shade down its lane, in twice the time', () => {
    const time = (frozen: number): [number, number] => {
      const e = make('shade')
      const w = arena(e, MID, MID + 8)
      updateEnemy(w, e, DT)
      Object.assign(e, { attack: 'dash', state: 'act', st: 0, tx: 0, tz: 1, sx: e.x, sz: e.z })
      e.shade!.run = 6
      const from = e.z
      let t = 0
      while (e.state === 'act' && t < 5) { e.frozenT = frozen; updateEnemy(w, e, DT); t += DT }
      return [t, e.z - from]
    }
    const warm = time(0), cold = time(9)
    expect(cold[0] / warm[0]).toBeCloseTo(2, 0)
    expect(cold[1]).toBeCloseTo(warm[1], 0)
  })

  it('a jump is not: the Stomper lands on its mark, on time', () => {
    const leap = (frozen: number): [number, number, number] => {
      const e = make('hopper')
      const w = arena(e, MID, MID + 7)
      Object.assign(e, { state: 'act', st: 0, sx: e.x, sz: e.z, tx: MID, tz: MID + 6 })
      let t = 0, top = 0
      while (e.state === 'act' && t < 5) { e.frozenT = frozen; updateEnemy(w, e, DT); t += DT; top = Math.max(top, e.y) }
      return [t, e.z, top]
    }
    const warm = leap(0), cold = leap(9)
    expect(cold[0]).toBeCloseTo(warm[0], 5)
    expect(cold[1]).toBeCloseTo(warm[1], 1)
    expect(cold[2]).toBeCloseTo(warm[2], 5)
  })

  it('a wind-up keeps its length', () => {
    const wind = (frozen: number): number => {
      const e = make('trooper')
      const w = arena(e, MID, MID + 6)
      Object.assign(e, { state: 'tele', st: 0, attack: 'shot', teleDur: 0.7 })
      let t = 0
      while (e.state === 'tele' && t < 3) { e.frozenT = frozen; updateEnemy(w, e, DT); t += DT }
      return t
    }
    expect(wind(9)).toBeCloseTo(wind(0), 5)
  })

  it('a boss walks in half as fast; a mini-boss moves half as far', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.3)
    const share = both((frozen) => {
      const e = createBoss('blazeMaster', 1, MID, MID, 0)
      Object.assign(e, { state: 'engage', cd: 99, offstage: false, id: 7 })
      const w = arena(e, MID, MID + 24)
      let far = 0
      for (let i = 0; i < 30; i++) { const [x, z] = [e.x, e.z]; e.frozenT = frozen; e.cd = 99; w.time += DT; updateBoss(w, e, DT, ROOM); far += Math.hypot(e.x - x, e.z - z) }
      return far
    })
    vi.restoreAllMocks()
    expect(share).toBeCloseTo(0.5, 1)
    const h = createMiniBoss(spec('steelHound'), 5, MID, MID, ROOM)
    const w = arena(h, MID, MID + 9)
    h.frozenT = 1
    expect(moveBody(w, h, 0, 1)).toBeCloseTo(1)
    expect(h.z - MID).toBeCloseTo(0.5)
  })
})

describe('what is made of cold', () => {
  const lance = { kind: 'special', weapon: 'iceLance', element: 'ice', dmg: 5, freeze: 3, burn: 0, crit: false, px: MID, pz: MID + 5, x: MID, y: 1.2, z: MID + 1, color: '#fff' }
  const struck = (e: Enemy): number => {
    e.hp = e.maxHp = 1000
    e.awake = true
    e.offstage = false
    new Group().add(e.root)
    const sys = new CombatSystem(arena(e, MID, MID + 5))
    ;(sys as unknown as { hitEnemyWithShot: (e: Enemy, s: object) => void }).hitEnemyWithShot(e, lance)
    expect(e.hp, 'it still hurts').toBeLessThan(1000)
    return e.frozenT
  }
  const boss = (id: 'frostMaster' | 'blazeMaster'): Enemy => Object.assign(createBoss(id, 1, MID, MID, 0), { state: 'engage' as const })
  const mini = (id: string): Enemy => Object.assign(createMiniBoss(spec(id), 5, MID, MID, ROOM), { state: 'engage' as const })

  it('cannot be frozen: the Frost Master, the Icebreaker Brute, the Ice Golem', () => {
    expect([struck(boss('frostMaster')), struck(mini('icebreakerBrute')), struck(make('iceGolem'))]).toEqual([0, 0, 0])
  })
  it('everything else can', () => {
    expect([struck(boss('blazeMaster')), struck(mini('steelHound')), struck(make('trooper'))]).toEqual([3, 3, 3])
  })
})
