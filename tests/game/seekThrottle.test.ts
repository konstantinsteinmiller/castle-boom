import { describe, expect, it, vi } from 'vitest'

// A machine that cannot reach Flux searched the whole map for a way on every
// step: the nineteen sprites and drones of Blaze's hidden run did, left behind
// by a Flux who had gone on, and a slow phone fell to 5 fps (#261, 2026-12-29).
const { count } = vi.hoisted(() => ({ count: { n: 0, none: 0 } }))
vi.mock('@/game/world/nav', async (orig) => {
  const nav = await orig<typeof import('@/game/world/nav')>()
  return {
    ...nav,
    findPath: (...a: Parameters<typeof nav.findPath>) => {
      count.n++
      const p = nav.findPath(...a)
      if (!p) count.none++
      return p
    }
  }
})
vi.mock('@/game/fx/markers', async () => {
  const { Mesh, Group } = await import('three')
  return { makeBlobShadow: () => new Mesh(), makeTeleRing: () => new Group(), setTeleRing: () => {} }
})
vi.mock('@/game/world/textures', async (orig) => {
  const { Texture } = await import('three')
  return { ...(await orig<object>()), levelAtlas: () => new Texture(), glowTexture: () => new Texture(), ringTexture: () => new Texture() }
})

import { createEnemy, updateEnemy, wake } from '@/game/sim/enemies'
import { createNav } from '@/game/world/nav'
import { generateStage } from '@/game/world/stages'
import type { World } from '@/game/sim/world'

const noop = (): void => {}

describe('a machine with no way to Flux', () => {
  it('looks for one at most every 0.7 s', () => {
    const map = generateStage('blaze', 1)
    const f = map.terrain!.foes.filter(o => o.role === 'ground').at(-1)!
    const e = createEnemy('brute', 1, f.x, f.z, f.room)
    e.floor = f.y
    const w = {
      map, nav: createNav(map), time: 0, player: { x: map.start.x, z: map.start.z, y: 0, yaw: 0, pitch: 0 },
      combat: { iframes: 1e9, charging: false, charge: 0 }, enemies: [e],
      fx: { sparks: noop, emit: noop, orbBurst: noop, flash: noop, riseRing: noop },
      markers: { spawn: noop, lane: noop, aim: noop, keep: noop }, shocks: { spawn: noop, spawnLinear: noop },
      fireEnemyShot: noop, lobShell: noop, spawnWave: noop, spawnRing: noop, fireOrb: noop, pull: noop, slowPlayer: noop,
      hitPlayer: () => 'miss', shake: noop, sfx: noop
    } as unknown as World
    wake(w, e)
    const secs = 6
    for (let k = 0; k < secs * 60; k++) {
      w.time += 1 / 60
      e.awake = true
      e.drowseT = 0
      updateEnemy(w, e, 1 / 60)
    }
    expect(count.none).toBeGreaterThan(1)
    expect(count.n).toBeLessThanOrEqual(Math.ceil(secs / 0.7) + 2)
  })
})
