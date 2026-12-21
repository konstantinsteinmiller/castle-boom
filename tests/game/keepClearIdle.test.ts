// keepClear's wall test (2026-12-21 slippage round): a machine that has not
// moved since it was last found clear is checked again only KEEP_CLEAR_IDLE
// later; one that moved is checked the same step.
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/game/fx/markers', async () => {
  const { Mesh, Group } = await import('three')
  return { makeBlobShadow: () => new Mesh(), makeTeleRing: () => new Group(), setTeleRing: () => {} }
})
vi.mock('@/game/world/textures', async (orig) => {
  const { Texture } = await import('three')
  return { ...(await orig<object>()), levelAtlas: () => new Texture(), glowTexture: () => new Texture(), ringTexture: () => new Texture() }
})

import { createEnemy, keepClear, KEEP_CLEAR_IDLE } from '@/game/sim/enemies'
import { createNav, isSolidCell, resolveCircle } from '@/game/world/nav'
import { CELL, generateMap } from '@/game/world/levelGen'
import type { World } from '@/game/sim/world'

describe('keepClear on a machine that stands still', () => {
  it('skips the wall test until it moves or KEEP_CLEAR_IDLE has passed', () => {
    const map = generateMap(7, 1, 'scrapyard')
    const nav = createNav(map)
    // A floor cell with a wall cell to its east.
    let fi = -1, fj = -1
    for (let j = 1; j < map.h - 1 && fi < 0; j++) for (let i = 1; i < map.w - 1; i++) {
      if (!isSolidCell(nav, i, j) && isSolidCell(nav, i + 1, j)) { fi = i; fj = j; break }
    }
    expect(fi).toBeGreaterThan(0)
    const e = createEnemy('trooper', 1, (fi + 0.5) * CELL, (fj + 0.5) * CELL, 0)
    const w = { map, nav, enemies: [e], time: 10 } as unknown as World
    keepClear(w, e)
    expect(e.clearT).toBe(10)
    // Pushed into the wall without its x/z changing as far as the cache knows
    // is impossible: so move it there and see it is pushed out the same step.
    e.x = (fi + 1) * CELL + e.def.radius * 0.5
    keepClear(w, e)
    const [rx] = resolveCircle(nav, e.x, e.z, e.def.radius)
    expect(Math.abs(rx - e.x)).toBeLessThan(1e-6)
    // Unmoved, a moment later: the cache answers (the stamp stays).
    const stamp = e.clearT!
    w.time += KEEP_CLEAR_IDLE / 2
    keepClear(w, e)
    expect(e.clearT).toBe(stamp)
    // Unmoved, past KEEP_CLEAR_IDLE: tested again.
    w.time += KEEP_CLEAR_IDLE
    keepClear(w, e)
    expect(e.clearT).toBe(w.time)
  })
})
