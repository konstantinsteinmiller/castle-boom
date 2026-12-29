// @vitest-environment jsdom
// Low walls Flux cannot walk through (owner, 2026-12-29): a drawbridge's guard
// rails, the sides and gates of every ride's cart, the switches riding on the belts.
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/game/world/textures', async (orig) => {
  const { Texture } = await import('three')
  return { ...(await orig<object>()), levelAtlas: () => new Texture(), glowTexture: () => new Texture(), ringTexture: () => new Texture() }
})
import { Group, Scene } from 'three'
import { CELL, cellCenter, type MapData } from '@/game/world/levelGen'
import { createNav, findPath, moveBody, smoothPath, walkableLine, type Nav } from '@/game/world/nav'
import { generateStage } from '@/game/world/stages'
import { generateWakeUpCall } from '@/game/world/stages/tutorial'
import { THEMES } from '@/game/world/themes'
import { DrawbridgeFeature } from '@/game/sim/stages/drawbridge'
import { RailFeature } from '@/game/sim/stages/rail'
import { PLAYER_R } from '@/game/sim/constants'
import type { ClimbBody, ClimbHost } from '@/game/sim/climb'

const DT = 1 / 60
const rig = (map: MapData, theme: keyof typeof THEMES): { nav: Nav; host: ClimbHost; p: ClimbBody; walk: (dx: number, dz: number, s?: number, each?: () => void) => void } => {
  const nav = createNav(map)
  const props = new Group()
  const host = {
    nav, map, theme: THEMES[theme], enemyLevel: 1, enemies: [], scene: new Scene(), level: { owner: map.room },
    fx: { riseRing: vi.fn(), sparks: vi.fn(), emit: vi.fn() }, sfx: vi.fn(), shake: vi.fn(), say: vi.fn(), propParent: () => props
  } as unknown as ClimbHost
  const p = { x: 0, y: 0, z: 0, vx: 0, vz: 0, vy: 0, ground: true, ladder: -1, plat: -1, path: null } as unknown as ClimbBody
  const out: [number, number] = [0, 0]
  const walk = (dx: number, dz: number, s = 2, each?: () => void): void => {
    for (let t = 0; t < s; t += DT) { each?.(); moveBody(nav, p.x, p.z, p.y, dx * 11 * DT, dz * 11 * DT, PLAYER_R, out); p.x = out[0]; p.z = out[1] }
  }
  return { nav, host, p, walk }
}

describe('a drawbridge', () => {
  it('holds him between its rails, sliding too, and lets him along it', () => {
    const map = generateWakeUpCall(1)
    const r = rig(map, 'scrapyard')
    const f = new DrawbridgeFeature(r.host, map.terrain!)
    for (const b of f.bridges) {
      const [dx, dz] = [b.def.di, b.def.dj]
      // In: no rail in the air over the pit
      expect(b.rails.map(q => q.on)).toEqual([false, false])
      b.p = 0.999
      for (const h of f.halls) h.down = true
      b.cleared = true
      f.update(0.1, 0, r.p, true)
      expect(b.rails.map(q => q.on)).toEqual([true, true])
      for (const side of [-1, 1]) {
        Object.assign(r.p, { x: b.x + dx * 4, z: b.z + dz * 4, y: b.def.y })
        r.walk(dz * side, dx * side)
        const off = Math.abs((r.p.x - b.x) * dz + (r.p.z - b.z) * dx)
        // (His eye stays more than half a metre off the rail)
        expect(off).toBeLessThan(CELL / 2 - PLAYER_R - 0.2)
        expect(off).toBeGreaterThan(0.4)
        r.walk(dx, dz, 0.4)
        expect((r.p.x - b.x) * dx + (r.p.z - b.z) * dz).toBeGreaterThan(8)
      }
      // Down in the pit under it nothing holds him
      Object.assign(r.p, { x: b.x + dx * 4, z: b.z + dz * 4, y: b.def.y - 4 })
      r.walk(dz, dx, 0.2)
      expect(Math.abs((r.p.x - b.x) * dz + (r.p.z - b.z) * dx)).toBeGreaterThan(1.5)
    }
  })
})

describe.each(['blaze', 'drill', 'volt', 'rotor'] as const)('the cart in %s', sector => {
  const boot = () => {
    const map = generateStage(sector, 1)
    const r = rig(map, sector)
    const f = new RailFeature(r.host, map.terrain!.rails![0]!)
    /** From `d` m off its middle toward it, along (1) or across (0) it. */
    const from = (a: number, c: number): void => { Object.assign(r.p, { x: f.x + f.dirX * a + f.dirZ * c, z: f.z + f.dirZ * a - f.dirX * c, y: sector === 'rotor' && Math.hypot(a, c) < 1 ? f.y : map.terrain!.floor[Math.floor(f.z / CELL) * map.w + Math.floor(f.x / CELL)]! }) }
    const at = (): [number, number] => [(r.p.x - f.x) * f.dirX + (r.p.z - f.z) * f.dirZ, (r.p.x - f.x) * f.dirZ - (r.p.z - f.z) * f.dirX]
    return { ...r, map, f, from, at }
  }
  it('waits with the gate at its back open, and lets him in nowhere else', () => {
    const { f, from, at, walk, nav, p } = boot()
    for (const [a, c] of [[0, 2.2], [0, -2.2], [2.2, 0]] as const) {
      from(a, c)
      walk(-(f.dirX * a + f.dirZ * c) / 2.2, -(f.dirZ * a - f.dirX * c) / 2.2)
      expect(Math.max(...at().map(Math.abs)), `${a},${c}`).toBeGreaterThan(1.7)
      f.update(DT, 0, p, true)
      expect(f.state).toBe('wait')
    }
    from(-2.2, 0.2)
    walk(f.dirX, f.dirZ, 0.2)
    expect(Math.abs(at()[0])).toBeLessThan(0.6)
    // And the trail, the taps and the machines go round to it
    for (const [a, c] of [[0, CELL], [0, -CELL]] as const) {
      from(a, c)
      const path = findPath(nav, p.x, p.z, f.x, f.z)
      expect(path).not.toBeNull()
      const pts = smoothPath(nav, p.x, p.z, path!)
      const [x, z] = pts.length > 1 ? pts[pts.length - 2]! : [p.x, p.z]
      expect((x - f.x) * f.dirX + (z - f.z) * f.dirZ, `${a},${c}`).toBeLessThan(-2)
      expect(walkableLine(nav, p.x, p.z, f.x, f.z)).toBe(false)
    }
  })

  it('shuts behind him, holds him in, and opens ahead at the end', () => {
    const { f, from, at, walk, p } = boot()
    from(0, 0)
    p.y = f.y
    // Boarding: the gate comes up, and he does not get out backwards any more
    for (let t = 0; t < 0.35; t += DT) f.update(DT, t, p, true)
    expect(f.state).toBe('board')
    walk(-f.dirX, -f.dirZ, 0.5)
    expect(at()[0]).toBeGreaterThan(-0.6)
    for (let t = 0; t < 0.6; t += DT) f.update(DT, t, p, true)
    expect(f.state).toBe('ride')
    expect(f.walls.some(w => w.on)).toBe(false)
    const out: [number, number] = [0, 0]
    for (let t = 0; t < 200 && (f.state as string) !== 'done'; t += DT) { f.update(DT, t, p, true); if (f.carry(p, out, DT)) { p.x = out[0]; p.z = out[1] } }
    expect(f.state).toBe('done')
    walk(f.dirX, f.dirZ, 0.05)
    expect(at()[0]).toBeLessThan(0.65)
    for (let t = 0; t < 0.4; t += DT) f.update(DT, t, p, true)
    for (const s of [-1, 1]) { p.x = f.x; p.z = f.z; walk(f.dirZ * s, -f.dirX * s, 0.5); expect(Math.abs(at()[1])).toBeLessThan(0.6) }
    p.x = f.x
    p.z = f.z
    walk(-f.dirX, -f.dirZ, 0.5)
    expect(at()[0]).toBeGreaterThan(-0.65)
    walk(f.dirX, f.dirZ, 0.5)
    expect(at()[0]).toBeGreaterThan(1.9)
    // Back home it stands open again
    f.reset()
    expect(f.walls.map(w => w.on)).toEqual([true, true, false, true])
  })
})
