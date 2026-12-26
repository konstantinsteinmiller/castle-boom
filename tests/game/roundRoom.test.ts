// @vitest-environment jsdom
// The round hall of the tutorial (#236): its wall, what it holds in, and the
// way to its platforms and prizes.
import { afterEach, describe, expect, it, vi } from 'vitest'
vi.mock('@/game/audio/sfx', () => ({ sfx: () => {} }))
vi.mock('@/game/world/textures', async (orig) => {
  const { Texture } = await import('three')
  return { ...(await orig<object>()), levelAtlas: () => new Texture() }
})
import { generateWakeUpCall, DUEL, TUTORIAL_DUEL_CHEST } from '@/game/world/stages/tutorial'
import { createNav, findPath, floorAt, hasLineOfSight, isSolidAt, moveBody, moveCircle } from '@/game/world/nav'
import { behindCurve, curvePieces, DOOR_HEAD, inRoundRoom, ROUND_SIDES, ROUND_WALL } from '@/game/world/roundRoom'
import { buildClimbLevel } from '@/game/world/climbMesh'
import { THEMES } from '@/game/world/themes'
import { buildCityscape, SHOW_S } from '@/game/world/cityscape'
import { setDeviceTier, setLiteDecor } from '@/game/engine/sceneTier'
import { BufferGeometry, Mesh, Raycaster, Vector3 } from 'three'
import { coplanarPairs } from './coplanar'
import { CELL, Cell, cellCenter } from '@/game/world/levelGen'
import { terrainBetween } from '@/game/sim/leap'
import type { World } from '@/game/sim/world'

const map = generateWakeUpCall(1)
const nav = createNav(map)
const q = map.round![0]!
const room = map.rooms[q.room]!
const t = map.terrain!

describe('the round hall', () => {
  it('has half as much floor again as the salvage bay had (6 × 7 cells)', () => {
    expect(q.room).toBe(2)
    const area = Math.PI * q.r ** 2 + 2 * q.r * (q.z1 - q.z0)
    expect(area / (42 * CELL * CELL)).toBeGreaterThan(1.45)
    expect(area / (42 * CELL * CELL)).toBeLessThan(1.65)
    expect([room.x0, room.z0, room.w, room.h]).toEqual([DUEL.x0, DUEL.z0, DUEL.w, DUEL.h])
  })

  it('its wall runs whole from door to door, inside its cells, facing in', () => {
    const pieces = curvePieces(q)
    for (const p of pieces) {
      const m = [(p.ax + p.bx) / 2, (p.az + p.bz) / 2] as const
      const cz = Math.max(q.z0, Math.min(q.z1, m[1]))
      expect((q.x - m[0]) * p.nx + (cz - m[1]) * p.nz).toBeGreaterThan(0)
      // The room's side of it is floor; behind it lies the flat top, out to the cells' edge
      const k = Math.floor((m[1] + p.nz * 0.3) / CELL) * map.w + Math.floor((m[0] + p.nx * 0.3) / CELL)
      expect(map.room[k]).toBe(q.room)
      for (const [x, z] of [p.oa, p.ob]) expect(Math.hypot(x - q.x, z - (z < q.z0 ? q.z0 : z > q.z1 ? q.z1 : z))).toBeGreaterThanOrEqual(q.r - 0.01)
    }
    // Every bearing from the middle ends on it, but the straight stretch and the two doorways
    for (let a = 0; a < 360; a += 3) {
      const [dx, dz] = [Math.cos(a * Math.PI / 180), Math.sin(a * Math.PI / 180)]
      for (const [cz, side] of [[q.z0, -1], [q.z1, 1]] as const) {
        if (dz * side <= 0.02) continue
        const x = q.x + dx * q.r
        const z = cz + dz * q.r
        if (q.doors.some(d => Math.abs(d.z - z) < CELL / 2 + 0.2 && Math.abs(d.x - x) < 2)) continue
        const near = Math.min(...pieces.map(p => {
          const l = Math.hypot(p.bx - p.ax, p.bz - p.az)
          const s = Math.max(0, Math.min(1, ((x - p.ax) * (p.bx - p.ax) + (z - p.az) * (p.bz - p.az)) / l / l))
          return Math.hypot(x - p.ax - (p.bx - p.ax) * s, z - p.az - (p.bz - p.az) * s)
        }))
        expect(near, `${a}°`).toBeLessThan(0.25)
      }
    }
  })

  it('holds every body in, from any side, and ends sight and shots', () => {
    const out: [number, number] = [0, 0]
    for (let a = 0; a < 360; a += 7) {
      const [dx, dz] = [Math.cos(a * Math.PI / 180), Math.sin(a * Math.PI / 180)]
      let [x, z] = [q.x + dx * 6, (dz < 0 ? q.z0 : q.z1) + dz * 6]
      let [bx, bz] = [x, z]
      for (let k = 0; k < 80; k++) {
        moveCircle(nav, x, z, dx * 0.2, dz * 0.2, 0.45, out)
        ;[x, z] = out
        moveBody(nav, bx, bz, 3, dx * 0.2, dz * 0.2, 0.45, out)
        ;[bx, bz] = out
      }
      for (const [px, pz] of [[x, z], [bx, bz]] as const) {
        const inDoor = q.doors.some(d => Math.abs(d.z - pz) < CELL / 2 && Math.abs(d.x - px) < 9)
        if (!inDoor) expect(behindCurve(map, px, pz), `${a}°`).toBe(false)
      }
    }
    expect(isSolidAt(nav, 16.4 * CELL, 2.4 * CELL)).toBe(true)
    expect(hasLineOfSight(nav, q.x, q.z0, 16.4 * CELL, 2.4 * CELL)).toBe(false)
  })

  it('the walk through it, door to door, is open; no spot of its cast lies behind the wall or on a platform', () => {
    const path = findPath(nav, cellCenter(14), cellCenter(4), cellCenter(26), cellCenter(4), 3000, 1, true)
    expect(path).not.toBeNull()
    for (const [i, j] of room.spots) {
      expect(isSolidAt(nav, cellCenter(i), cellCenter(j))).toBe(false)
      expect(t.floor[j * map.w + i]).toBe(0)
    }
    for (const c of t.checkpoints.filter(c => c.room === 2)) for (const k of c.cells) expect(map.cell[k]).toBe(Cell.Room)
  })

  it('three platforms, a ladder and two wall-kicks up; health, energy and a chest on them, seen from the door', () => {
    const ways = t.ladders.filter(l => map.room[l.j * map.w + l.i] === 2)
    expect(ways.map(l => !!l.kick).sort()).toEqual([false, true, true])
    for (const l of ways) {
      expect(floorAt(nav, cellCenter(l.i), cellCenter(l.j))).toBe(l.y0)
      expect(t.floor[(l.j + l.dj) * map.w + l.i + l.di]).toBe(l.y1)
      expect(l.branch && l.side).toBe(true)
      // A body has room to stand on its top and at its foot
      expect(isSolidAt(nav, cellCenter(l.i), cellCenter(l.j))).toBe(false)
      expect(isSolidAt(nav, cellCenter(l.i + l.di), cellCenter(l.j + l.dj))).toBe(false)
    }
    const chest = t.chests!.find(c => c.room === 2)!
    expect(chest.loot!.key).toBe(TUTORIAL_DUEL_CHEST)
    const things = [...t.rewards.filter(r => r.room === 2), { ...chest, kind: 'chest' }]
    expect(things.map(r => r.kind).sort()).toEqual(['chest', 'hp', 'we'])
    const eye = [16.7 * CELL, cellCenter(4)] as const
    for (const r of things) {
      expect(floorAt(nav, r.x, r.z)).toBe(r.y)
      expect(r.y).toBeGreaterThan(1)
      expect(behindCurve(map, r.x, r.z + 0.5)).toBe(false)
      expect(hasLineOfSight(nav, ...eye, r.x, r.z), r.kind).toBe(true)
      expect(terrainBetween({ map } as World, eye[0], 0.9, eye[1], r.x, r.y - 0.1, r.z), r.kind).toBe(false)
    }
  })
})

describe('its walls, so tall that nothing outside need be drawn (2026-12-26)', () => {
  afterEach(() => { setDeviceTier(null); setLiteDecor(null) })

  it('stand a storey over every room round it', () => {
    expect(t.wallTop[2]).toBe(ROUND_WALL)
    expect(Math.max(...t.wallTop.filter((_, r) => r !== 2))).toBeLessThan(ROUND_WALL - 3)
    expect(inRoundRoom(map, q.x, q.z0)).toBe(true)
    // The corridor the hall owns lies outside: the sky is open over it
    expect(inRoundRoom(map, cellCenter(24), cellCenter(4))).toBe(false)
    expect(inRoundRoom(map, cellCenter(15), cellCenter(4))).toBe(false)
  })

  it('is a drum of 32 flat sides: the curve, two doorways, the straight cells', () => {
    const pieces = curvePieces(q)
    expect(pieces.length + q.doors.length + 2 * Math.round((q.z1 - q.z0) / CELL)).toBe(ROUND_SIDES)
    // All about as wide as a cell of wall
    for (const p of pieces) expect(Math.abs(Math.hypot(p.bx - p.ax, p.bz - p.az) - CELL)).toBeLessThan(0.5)
  })

  it.each([['strong', false], ['medium', false], ['weak', true]] as const)('%s: closed all round and over the doorways, its outside faces apart', async (tier, lite) => {
    setDeviceTier(tier)
    setLiteDecor(lite)
    const lv = await buildClimbLevel(map, THEMES.scrapyard)
    lv.root.updateMatrixWorld(true)
    const shell = lv.shells![2]!.children[0] as Mesh
    const all = shell.geometry.index!.count
    lv.showOutside!(false)
    const inside = shell.geometry.drawRange.count
    expect(inside).toBeLessThan(all)
    // From the middle, at every bearing and up to a metre under the top, a wall
    const ray = new Raycaster()
    for (let a = 0; a < 360; a += 5) {
      for (const y of [DOOR_HEAD + 0.2, 6, 8.5, ROUND_WALL - 0.4]) {
        const d = new Vector3(Math.cos(a * Math.PI / 180), 0, Math.sin(a * Math.PI / 180))
        ray.set(new Vector3(q.x, y, 18), d)
        expect(ray.intersectObject(shell).length, `${a}° ${y} m`).toBeGreaterThan(0)
      }
    }
    // …and over each doorway straight on
    for (const s of q.doors) {
      ray.set(new Vector3(q.x, 5, s.z), new Vector3(Math.sign(s.x - q.x), 0, 0))
      expect(ray.intersectObject(shell)[0]!.distance).toBeCloseTo(q.r, 1)
      // No slit where it meets the walls beside it, seen from the middle…
      for (let z = s.z - 2.2; z <= s.z + 2.2; z += 0.02) {
        const eye = new Vector3(q.x, 1.6, 18)
        for (const y of [6.5, 11]) {
          ray.set(eye, new Vector3(s.x, y, z).sub(eye).normalize())
          expect(ray.intersectObject(shell).length, `inside z ${z.toFixed(2)} y ${y}`).toBeGreaterThan(0)
        }
      }
    }
    lv.showOutside!(true)
    // …and none from outside over the corridor's lower walls
    for (const s of q.doors) {
      const out = Math.sign(s.x - q.x)
      for (let z = s.z - 2.2; z <= s.z + 2.2; z += 0.02) for (const y of [5.3, 8, 11.5]) {
        ray.set(new Vector3(s.x + out * 6, y, z), new Vector3(-out, 0, 0))
        expect(ray.intersectObject(shell)[0]?.distance ?? 99, `outside z ${z.toFixed(2)} y ${y}`).toBeLessThan(6)
      }
    }
    // No two of its faces in one plane (each drawn in by a millimetre: a shared edge is none)
    const quads: BufferGeometry[] = []
    const ix = shell.geometry.index!
    const at = shell.geometry.getAttribute('position')
    for (let i = 0; i < ix.count; i += 6) {
      const v = Array.from({ length: 6 }, (_, n) => new Vector3().fromBufferAttribute(at, ix.getX(i + n)))
      const mid = v.reduce((m, p) => m.addScaledVector(p, 1 / 6), new Vector3())
      quads.push(new BufferGeometry().setFromPoints(v.map(p => p.addScaledVector(mid.clone().sub(p).normalize(), 1e-3))))
    }
    expect(coplanarPairs(quads).map(p => p.at.toArray().map(v => Math.round(v * 100) / 100).join(' '))).toEqual([])
    expect(shell.geometry.drawRange.count).toBe(Infinity)
    // The panels over a doorway start and end where the wall's beside it do
    const facing = shell.geometry.getAttribute('normal')
    const joints = (x: number, z: number): number[] => [...new Set(Array.from({ length: inside }, (_, i) => ix.getX(i))
      // (Not the corridor's own walls, which end in the same corner)
      .filter(i => Math.abs(facing.getX(i)) > 0.9).map(i => new Vector3().fromBufferAttribute(at, i))
      .filter(p => Math.abs(p.x - x) < 0.01 && Math.abs(p.z - z) < 0.01 && p.y > DOOR_HEAD - 0.5).map(p => Math.round(p.y * 100) / 100))].sort((m, n) => m - n)
    for (const s of q.doors) expect(joints(s.x, s.z + CELL / 2)).toEqual([4, 8, 12])
    // The whole drum: what stands in it (pillars, ladders, the shaft) is all its decoration
    const decor = lv.rooms[2]!.children.find(c => c instanceof Mesh) as Mesh
    expect(all / 3).toBeLessThan(1000)
    expect(decor.geometry.index!.count / 3).toBeLessThan(6000)
  }, 60000)

  it('the city sinks away, is not drawn or hit meanwhile, and comes back', async () => {
    const city = await buildCityscape(map, THEMES.scrapyard, undefined, 'low')
    let time = 0
    const run = (s: number): void => { for (const end = time + s; time < end;) city.update(time += 1 / 60) }
    run(1)
    expect(city.root.visible).toBe(true)
    city.setShown(false)
    run(SHOW_S / 2)
    expect(city.root.visible).toBe(true)
    run(SHOW_S)
    expect(city.root.visible).toBe(false)
    expect(city.lure(0, 5, 0, 0, 1, 0, 500)).toBe(false)
    expect(city.shotHits(0, 40, 0, 500, new Vector3())).toBe(false)
    city.setShown(true)
    run(SHOW_S * 1.5)
    expect(city.root.visible).toBe(true)
    city.dispose()
  }, 60000)
})
