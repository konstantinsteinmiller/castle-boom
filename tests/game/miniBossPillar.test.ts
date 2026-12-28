// @vitest-environment jsdom
// Every challenge room has a pillar to hide behind (#253): no mini-boss may
// stand, land or come up inside it, whatever it is doing.

import { describe, expect, it, vi } from 'vitest'

vi.mock('@/game/world/textures', async (orig) => {
  const { Texture } = await import('three')
  return { ...(await orig<object>()), glowTexture: () => new Texture(), ringTexture: () => new Texture() }
})

import { generateStage } from '@/game/world/stages'
import { cellCenter, CELL } from '@/game/world/levelGen'
import { createNav, groundAt } from '@/game/world/nav'
import { createMiniBoss, startMiniBoss, updateMiniBoss } from '@/game/sim/miniBosses'
import { MINI_BOSSES } from '@/game/sim/miniBoss/registry'
import type { World } from '@/game/sim/world'
import { mulberry32 } from '@/game/world/rng'

/** A cover pillar's top over its floor (m). */
const PILLAR_TOP = 3.2
const SECTORS = Object.keys(MINI_BOSSES) as Array<keyof typeof MINI_BOSSES>

describe('the pillar in the challenge room', () => {
  it.each(SECTORS)('%s: its mini-boss never stands inside it', (sector) => {
    const inside: Record<string, number> = {}
    let ticks = 0
    for (const seed of [1, 2]) {
      const map = generateStage(sector, 1)
      const ch = map.challenge!
      const room = map.rooms[ch.room]!
      const posts = map.pillars.filter(p => p.x > room.x0 * CELL && p.x < (room.x0 + room.w) * CELL && p.z > room.z0 * CELL && p.z < (room.z0 + room.h) * CELL)
      expect(posts.length).toBeGreaterThan(0)
      const post = posts[0]!
      const e = createMiniBoss(MINI_BOSSES[sector], 8, cellCenter(ch.at[0]), cellCenter(ch.at[1]), room)
      e.floor = groundAt(map, e.x, e.z)
      // Whatever effect it asks for is there and does nothing
      const nothing: unknown = new Proxy(() => {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : nothing), apply: () => undefined })
      const w = {
        map, nav: createNav(map), time: 0, player: { x: 0, z: 0, y: e.floor, vx: 0, vz: 0, yaw: 0, pitch: 0 }, combat: { iframes: 0 }, enemies: [e],
        fx: nothing, markers: nothing, shocks: nothing, shots: nothing, frost: nothing, fire: nothing, volt: nothing, wind: nothing,
        shake: () => {}, sfx: () => {}, pull: () => {}, hitPlayer: () => 'hit', icePlayer: () => {}, invertPlayer: () => {}, playerShielding: () => false,
        spawnShot: () => {}, damageEnemy: () => {}, spawnRing: () => {}, fireEnemyShot: () => {}, lobShell: () => {}, spawnEnemy: () => null
      } as unknown as World
      const dice = vi.spyOn(Math, 'random').mockImplementation(mulberry32(seed))
      startMiniBoss(e)
      for (let k = 0; k < 60 * 50; k++) {
        w.time += 1 / 60
        if (k === 60 * 18) e.hp = e.maxHp * 0.6
        // Flux circles close round the pillar: it has to come near it
        w.player.x = post.x + Math.cos(w.time * 0.5) * (post.r + 1.6)
        w.player.z = post.z + Math.sin(w.time * 0.5) * (post.r + 1.6)
        updateMiniBoss(w, e, 1 / 60)
        ticks++
        // (Over its top she may be: the Arc Spider under her ceiling, or falling from it)
        if (e.y < PILLAR_TOP && posts.some(p => Math.hypot(e.x - p.x, e.z - p.z) < p.r + 0.2)) inside[`${e.attack}/${e.state}`] = (inside[`${e.attack}/${e.state}`] ?? 0) + 1
      }
      dice.mockRestore()
    }
    expect(inside, `of ${ticks}`).toEqual({})
  })
})
