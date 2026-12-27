// @vitest-environment jsdom
// The Volt Master's little clones (owner, 2026-12-27): three as his fight begins,
// three more below 60 % of his health. A tenth of his damage, from a distance, never
// long in one place, and one full charge is enough for each, however strong Flux is.
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/game/audio/sfx', () => ({ sfx: () => {} }))
vi.mock('@/game/world/textures', async (orig) => {
  const { Texture } = await import('three')
  return { ...(await orig<object>()), glowTexture: () => new Texture(), ringTexture: () => new Texture() }
})

import { Scene, Vector3, type Mesh, type SkinnedMesh } from 'three'
import { Mission } from '@/game/sim/mission'
import { createBoss } from '@/game/sim/bosses'
import { BOSSES } from '@/game/data/bosses'
import { CombatSystem } from '@/game/sim/combat'
import { createEnemy, syncEnemyVisual, updateEnemy, voltlingFade, VOLTLING_CLOSE, VOLTLING_SCALE } from '@/game/sim/enemies'
import { fullShot, SECOND_AT, VOLTLINGS } from '@/game/sim/voltlings'
import { BOSS_WEAK, ENEMY_WEAK } from '@/game/data/weakspots'
import { bossModelsReady } from '@/game/models/bossModels'
import { useHdRig, useSmallRig } from '@/game/models/bosses'
import { setDeviceTier } from '@/game/engine/sceneTier'
import { createNav, hasLineOfSight, isSolidAt } from '@/game/world/nav'
import { CELL } from '@/game/world/levelGen'
import { generateWakeUpCall } from '@/game/world/stages/tutorial'
import { roomAt } from '@/game/sim/lessons'
import type { Enemy, World } from '@/game/sim/world'

const DT = 1 / 60
const noop = (): void => {}
const stubs = (): unknown => new Proxy({}, { get: () => noop })
const map = generateWakeUpCall(1)
const nav = createNav(map)
const room = map.rooms.find(r => r.role === 'boss')!
const [CX, CZ] = [(room.x0 + room.w / 2) * CELL, (room.z0 + room.h / 2) * CELL]

const rig = (state = 'engage') => {
  const enemies: Enemy[] = []
  const boss = createBoss('voltMaster', 6, CX, CZ - 3, room.id)
  boss.state = state as Enemy['state']
  boss.offstage = false
  const m = Object.assign(Object.create(Mission.prototype) as Record<string, unknown>, {
    map, nav, enemies, player: { x: CX, y: 0, z: CZ + 5 }, time: 0, voltWaves: 0,
    boss, bossStarted: true, bossRoom: room, stats: { busterDmg: 14, chargeDmgMul: 1.3 },
    setup: { enemyLevel: 6 }, fx: stubs(), sfx: noop,
    addEnemy: (e: Enemy) => { enemies.push(e) }
  }) as unknown as { stepVoltlings(): void }
  const shots: Array<{ d: number; dmg: number; far: number }> = []
  const w = {
    map, nav, time: 0, enemies, player: { x: CX, z: CZ + 5, y: 0, yaw: 0, pitch: 0 },
    combat: { hp: 100, maxHp: 100, dead: false, slideT: 0, iframes: 0 },
    fx: stubs(), markers: stubs(), shocks: stubs(), sfx: noop, shake: noop, hitPlayer: () => 'miss',
    fireEnemyShot: (_e: Enemy, x: number, _y: number, z: number, _dx: number, _dy: number, _dz: number, _v: number, dmg: number) => {
      shots.push({ d: Math.hypot(x - w.player.x, z - w.player.z), dmg, far: w.time })
    }
  } as unknown as World
  const run = (s: number, each?: () => void): void => {
    for (let t = 0; t < s; t += DT) {
      w.time += DT
      for (const e of enemies) updateEnemy(w, e, DT)
      each?.()
    }
  }
  return { m, w, boss, enemies, shots, run }
}

afterEach(() => { vi.unstubAllGlobals(); useSmallRig('voltMaster', null); useHdRig('voltMaster', null); setDeviceTier(null) })

describe('when they come', () => {
  it('none in his entrance, three as he fights, three more below 60 %, once each', () => {
    for (const s of ['idle', 'alert']) {
      const r = rig(s)
      r.m.stepVoltlings()
      expect(r.enemies.length).toBe(0)
    }
    const { m, boss, enemies } = rig()
    const many = (): void => { for (let k = 0; k < 5; k++) m.stepVoltlings() }
    many()
    expect(enemies.map(e => e.kind)).toEqual(Array(VOLTLINGS).fill('voltling'))
    boss.hp = boss.maxHp * SECOND_AT
    many()
    expect(enemies.length).toBe(VOLTLINGS)
    boss.hp = boss.maxHp * SECOND_AT - 1
    many()
    boss.hp = 1
    many()
    expect(enemies.length).toBe(VOLTLINGS * 2)
    for (const e of enemies) {
      expect(roomAt(map, e.x, e.z)).toBe(room.id)
      expect(isSolidAt(nav, e.x, e.z)).toBe(false)
      expect(Math.hypot(e.x - boss.x, e.z - boss.z)).toBeGreaterThan(1.2)
    }
  })

  it('in one blow from full to under 60 %: all six, and never another Master', () => {
    const { m, boss, enemies } = rig()
    boss.hp = 5
    for (let k = 0; k < 5; k++) m.stepVoltlings()
    expect(enemies.length).toBe(VOLTLINGS * 2)
    const other = rig()
    other.boss.bossId = 'frostMaster'
    other.m.stepVoltlings()
    expect(other.enemies.length).toBe(0)
  })
})

describe('what they are', () => {
  it('a tenth of his damage, the health of one full charge of his', () => {
    const { m, boss, enemies } = rig()
    boss.dmg = 37
    m.stepVoltlings()
    for (const e of enemies) {
      expect(e.dmg).toBe(4)
      expect(e.hp).toBe(fullShot({ busterDmg: 14, chargeDmgMul: 1.3 }))
    }
    expect(fullShot({ busterDmg: 28, chargeDmgMul: 1.3 })).toBeCloseTo(enemies[0]!.hp * 2, -1)
  })

  it('one full charge kills it, even after Flux grew or shrank; a quick shot or half a charge does its own damage', () => {
    const { m, w, enemies } = rig()
    m.stepVoltlings()
    Object.assign(w, { scene: new Scene(), hitStop: 0, onEnemyKilled: noop, onPickup: noop, stats: { critChance: 0, critMul: 1.5, busterDmg: 14, chargeDmgMul: 1, boltMul: 1, magnetMul: 1, parryBonus: 0 } })
    const sys = new CombatSystem(w as never)
    const hit = (e: Enemy, dmg: number, charge: number): void => {
      sys.damageEnemy(e, dmg, { crit: false, charge, fromX: w.player.x, fromZ: w.player.z, x: e.x, y: 0.6, z: e.z, color: '#fff' })
    }
    const [a, b] = enemies as [Enemy, Enemy]
    a.state = b.state = 'engage'
    const full = a.hp
    hit(a, Math.round(full * 0.6), 2)
    expect(a.hp).toBeLessThanOrEqual(0)
    hit(b, 3, 0)
    expect(b.hp).toBe(full - 3)
    hit(b, 6, 1)
    expect(b.hp).toBeLessThan(full - 3)
    expect(b.hp).toBeGreaterThan(0)
  })

  it('knee high beside him, its head where the weak spot is, drawn and sculpted', async () => {
    const size = (): { top: number; head: number; low: number } => {
      const e = createEnemy('voltling', 1, 0, 0, 0)
      e.state = 'engage'
      for (let k = 0; k < 30; k++) { e.st += DT; e.anim += DT; syncEnemyVisual(e, 1, DT, k * DT) }
      e.root.updateMatrixWorld(true)
      const mesh = e.rig.mesh as Mesh | SkinnedMesh
      const v = new Vector3()
      let [low, top] = [9, -9]
      for (let i = 0; i < mesh.geometry.attributes.position!.count; i++) {
        mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld)
        low = Math.min(low, v.y)
        top = Math.max(top, v.y)
      }
      return { top, low, head: e.rig.bones.head!.getWorldPosition(v).y }
    }
    const sizes = [size()]
    setDeviceTier('strong')
    vi.stubGlobal('fetch', async (url: string) => {
      const b = readFileSync(`src/assets/models/${url.includes('small') ? 'small/' : ''}volt-master.bin`)
      return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }
    })
    await bossModelsReady(['voltMaster'], 8000, true)
    sizes.push(size())
    // (Where it is on him, at its size)
    expect(ENEMY_WEAK.voltling.up).toBeCloseTo(BOSS_WEAK.voltMaster.up * VOLTLING_SCALE / BOSSES.voltMaster.scale, 1)
    for (const s of sizes) {
      expect(ENEMY_WEAK.voltling.up - s.head).toBeGreaterThan(0.05)
      expect(ENEMY_WEAK.voltling.up).toBeLessThan(s.top)
      expect(s.top).toBeGreaterThan(0.9)
      expect(s.top).toBeLessThan(1.45)
      expect(Math.abs(s.low)).toBeLessThan(0.12)
    }
  })
})

describe('how they fight', () => {
  it('from a distance, at most two at once, and never long in one place', () => {
    const { m, w, enemies, shots, run } = rig()
    m.stepVoltlings()
    let hops = 0
    let near = 0
    let n = 0
    let most = 0
    const was = new Map<Enemy, string>()
    run(40, () => {
      most = Math.max(most, enemies.filter(e => e.state === 'tele').length)
      for (const e of enemies) {
        n++
        if (Math.hypot(e.x - w.player.x, e.z - w.player.z) < VOLTLING_CLOSE) near++
        if (e.attack === 'blink' && e.state === 'act' && was.get(e) !== 'act') hops++
        was.set(e, e.state)
        expect(roomAt(map, e.x, e.z)).toBe(room.id)
        expect(voltlingFade(e)).toBeGreaterThanOrEqual(0)
      }
    })
    expect(most).toBeLessThanOrEqual(2)
    expect(shots.length).toBeGreaterThan(12)
    expect(hops).toBeGreaterThan(9)
    expect(near / n).toBeLessThan(0.05)
    expect(Math.min(...shots.map(s => s.d))).toBeGreaterThan(3.5)
  })

  it('walked up to, one is gone again within a second or two, to where it sees him', () => {
    const { m, w, enemies, run } = rig()
    m.stepVoltlings()
    enemies.length = 1
    const e = enemies[0]!
    run(1)
    for (let k = 0; k < 4; k++) {
      w.player.x = e.x + 1.5
      w.player.z = e.z
      if (isSolidAt(nav, w.player.x, w.player.z)) w.player.x = e.x - 1.5
      run(3.2)
      expect(Math.hypot(e.x - w.player.x, e.z - w.player.z)).toBeGreaterThan(VOLTLING_CLOSE - 0.6)
      expect(hasLineOfSight(nav, e.x, e.z, w.player.x, w.player.z)).toBe(true)
    }
  })
})
