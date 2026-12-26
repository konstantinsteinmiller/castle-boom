// The round hall of the tutorial (#236): its wall, what it holds in, and the
// way to its platforms and prizes.
import { describe, expect, it, vi } from 'vitest'
vi.mock('@/game/audio/sfx', () => ({ sfx: () => {} }))
import { generateWakeUpCall, DUEL, TUTORIAL_DUEL_CHEST } from '@/game/world/stages/tutorial'
import { createNav, findPath, floorAt, hasLineOfSight, isSolidAt, moveBody, moveCircle } from '@/game/world/nav'
import { behindCurve, curvePieces } from '@/game/world/roundRoom'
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
