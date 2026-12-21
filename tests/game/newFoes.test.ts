// @vitest-environment jsdom
// The Shade and the Bulwark (owner, 2026-12-21): a black Flux with a laser
// saber that leaps in and slashes (blockable for a fifth, a perfect block
// stuns it), and a red guard droid that fires one shot an attack and parries
// half of Flux's shots back at him (three in four charged ones) — never a
// special weapon's, never from up close.
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/game/audio/sfx', () => ({ sfx: () => {} }))
vi.mock('@/game/fx/markers', async () => {
  const { Mesh, Group } = await import('three')
  return { makeBlobShadow: () => new Mesh(), makeTeleRing: () => new Group(), setTeleRing: () => {}, ShockRings: class {}, TargetArrow: class {} }
})
vi.mock('@/game/world/textures', async (orig) => {
  const { Texture } = await import('three')
  return { ...(await orig<object>()), glowTexture: () => new Texture(), ringTexture: () => new Texture() }
})

import {
  createEnemy, updateEnemy, syncEnemyVisual, bulwarkParries, BULWARK_CLOSE, BULWARK_PARRY, BULWARK_PARRY_CHARGED,
  SHADE_LEAP_MIN, SHADE_REACH
} from '@/game/sim/enemies'
import { BLOCK_CUT } from '@/game/sim/combat'
import { ENEMY_REACH } from '@/game/sim/attackReach'
import { createNav } from '@/game/world/nav'
import { CELL, type MapData, type Room } from '@/game/world/levelGen'
import type { Enemy, World } from '@/game/sim/world'
import { buildEnemyRig, BASE_COLORS } from '@/game/models/enemies'
import en from '@/i18n/locales/en'

const DT = 1 / 60
const W = 40
const ROOM = { id: 0, x0: 2, z0: 2, w: 36, h: 36, depth: 0, parent: -1, children: [], role: 'fight', door: -1, cells: [] } as unknown as Room
const stubs = (): unknown => new Proxy({}, { get: () => () => {} })

type Hit = { e: Enemy; dmg: number; o: { blockable: boolean; kind: string } }
const world = (answer: 'hit' | 'parry' = 'hit') => {
  const cell = new Uint8Array(W * W).fill(1)
  const map = { w: W, h: W, cell, pillars: [], room: new Int16Array(W * W), navBlock: new Uint8Array(W * W), rooms: [ROOM] } as unknown as MapData
  const hits: Hit[] = []
  const shots: number[] = []
  const noop = (): void => {}
  const w = {
    map, nav: createNav(map), time: 0,
    // Mid-cell: a line along a cell edge clips the corner posts (`hasLineOfSight`).
    player: { x: 20.5 * CELL, z: 20.5 * CELL, y: 0, yaw: 0, pitch: 0 },
    combat: { iframes: 1e9 } as World['combat'],
    enemies: [] as Enemy[],
    fx: stubs(), markers: { spawn: noop }, shocks: stubs(),
    fireEnemyShot: (_e: Enemy, ..._a: number[]) => { shots.push(w.time) },
    lobShell: noop, spawnWave: noop, spawnRing: noop, fireOrb: noop, pull: noop, slowPlayer: noop,
    spawnEnemy: noop, shake: noop, sfx: noop,
    // Mission.hitPlayer's parry stuns a melee attacker: the stub does the same.
    hitPlayer: (e: Enemy, dmg: number, o: Hit['o']) => {
      hits.push({ e, dmg, o })
      if (answer === 'parry') { e.state = 'stun'; e.st = 0; e.stunT = 1.6 }
      return answer
    }
  } as unknown as World
  return { w, hits, shots }
}

const foe = (w: World, kind: 'shade' | 'bulwark', x: number, z: number): Enemy => {
  const e = createEnemy(kind, 5, x, z, 0)
  e.awake = true
  e.state = 'engage'
  e.cd = 0
  e.yaw = Math.atan2(w.player.x - x, w.player.z - z)
  w.enemies.push(e)
  return e
}

const run = (w: World, e: Enemy, s: number, each?: () => void): void => {
  for (let t = 0; t < s; t += DT) {
    w.time += DT
    updateEnemy(w, e, DT)
    each?.()
  }
}

describe('the Shade', () => {
  it('leaps in from range, landing in reach, never on him', () => {
    const { w } = world()
    const e = foe(w, 'shade', w.player.x - 8, w.player.z)
    let leapt = false
    let top = 0
    run(w, e, 2, () => {
      if (e.attack === 'leap' && e.state === 'act') leapt = true
      top = Math.max(top, e.y)
    })
    expect(leapt).toBe(true)
    expect(top).toBeGreaterThan(1)
    const d = Math.hypot(w.player.x - e.x, w.player.z - e.z)
    expect(d).toBeLessThan(SHADE_REACH + 0.6)
    expect(d).toBeGreaterThan(0.8)
    expect(e.y).toBe(0)
    expect(SHADE_LEAP_MIN).toBeLessThan(8)
  })

  it('slashes twice a run, each a blockable melee hit behind an orange ring', () => {
    const { w, hits } = world()
    const e = foe(w, 'shade', w.player.x - 1.8, w.player.z)
    let red = false
    run(w, e, 1.6, () => { if (e.state === 'tele' && e.teleRed) red = true })
    expect(red).toBe(false)
    expect(hits.length).toBe(2)
    for (const h of hits) expect(h.o).toMatchObject({ blockable: true, kind: 'melee' })
    // Blocked, a slash takes a fifth (the shield's cut for a blockable hit).
    expect(1 - BLOCK_CUT).toBeCloseTo(0.2)
  })

  it('a perfect block stuns it: the combo stops there', () => {
    const { w, hits } = world('parry')
    const e = foe(w, 'shade', w.player.x - 1.8, w.player.z)
    run(w, e, 1.2)
    expect(hits.length).toBe(1)
    expect(e.state).toBe('stun')
  })

  it('wears Flux\'s rig in black with a saber, and poses in every act', () => {
    const r = buildEnemyRig('shade', BASE_COLORS.shade)
    expect(r.bones.shoulderR).toBeDefined()
    expect(r.bones.head).toBeDefined()
    const { w } = world()
    const e = foe(w, 'shade', w.player.x - 8, w.player.z)
    run(w, e, 2.5, () => syncEnemyVisual(e, 1, w.time))
    expect(Number.isFinite(e.rig.root.scale.y)).toBe(true)
  })
})

describe('the Bulwark', () => {
  it('fires ONE shot an attack', () => {
    const { w, shots } = world()
    const e = foe(w, 'bulwark', w.player.x - 7, w.player.z)
    run(w, e, 1.4)
    expect(shots.length).toBe(1)
  })

  it('parries half the quick shots and three in four charged ones, from the front', () => {
    const { w } = world()
    const e = foe(w, 'bulwark', w.player.x - 7, w.player.z)
    const P = w.player
    expect(bulwarkParries(e, 0, false, P.x, P.z, P.x, P.z, BULWARK_PARRY - 0.01)).toBe(true)
    expect(bulwarkParries(e, 0, false, P.x, P.z, P.x, P.z, BULWARK_PARRY + 0.01)).toBe(false)
    expect(bulwarkParries(e, 1, false, P.x, P.z, P.x, P.z, BULWARK_PARRY_CHARGED - 0.01)).toBe(true)
    expect(bulwarkParries(e, 3, false, P.x, P.z, P.x, P.z, BULWARK_PARRY_CHARGED + 0.01)).toBe(false)
    expect(BULWARK_PARRY).toBe(0.5)
    expect(BULWARK_PARRY_CHARGED).toBe(0.75)
  })

  it('never parries a special weapon, a shot from behind, mid-shot, stunned, asleep, or from up close', () => {
    const { w } = world()
    const e = foe(w, 'bulwark', w.player.x - 7, w.player.z)
    const P = w.player
    expect(bulwarkParries(e, 0, true, P.x, P.z, P.x, P.z, 0)).toBe(false)
    expect(bulwarkParries(e, 0, false, e.x - 5, e.z, P.x, P.z, 0)).toBe(false)
    expect(bulwarkParries(e, 0, false, P.x, P.z, e.x + BULWARK_CLOSE - 0.2, e.z, 0)).toBe(false)
    e.state = 'act'
    expect(bulwarkParries(e, 0, false, P.x, P.z, P.x, P.z, 0)).toBe(false)
    e.state = 'stun'
    expect(bulwarkParries(e, 0, false, P.x, P.z, P.x, P.z, 0)).toBe(false)
    e.state = 'engage'
    e.awake = false
    expect(bulwarkParries(e, 0, false, P.x, P.z, P.x, P.z, 0)).toBe(false)
  })

  it('stands on the Shield Trooper\'s skeleton and poses with its shield up', () => {
    const r = buildEnemyRig('bulwark', BASE_COLORS.bulwark)
    for (const b of ['hips', 'chest', 'head', 'shoulderL', 'elbowL', 'shoulderR', 'elbowR', 'hipL', 'kneeL', 'hipR', 'kneeR']) expect(r.bones[b]).toBeDefined()
    const { w } = world()
    const e = foe(w, 'bulwark', w.player.x - 7, w.player.z)
    expect(e.guard).toBe(1)
    run(w, e, 1, () => syncEnemyVisual(e, 1, w.time))
  })
})

describe('both', () => {
  it('have their reach, names and plurals', () => {
    expect(ENEMY_REACH.shade?.slash).toBeGreaterThan(SHADE_REACH)
    expect(ENEMY_REACH.bulwark?.shot).toBe(Infinity)
    const L = en as unknown as { enemy: Record<string, string>; enemyPlural: Record<string, string> }
    for (const k of ['shade', 'bulwark']) {
      expect(L.enemy[k]).toBeTruthy()
      expect(L.enemyPlural[k]).toContain('|')
    }
  })
})
