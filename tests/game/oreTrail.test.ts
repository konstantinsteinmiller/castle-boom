// @vitest-environment jsdom
// The Blaze Refinery's hanging ore trail and the forge at its end (#254): the
// wagons go over every room to the Blaze Master and tip into his forge; lava
// runs down two of his walls into open cells nobody has to cross.

import { describe, expect, it, vi } from 'vitest'
import { Group, InstancedMesh, Matrix4, Scene, Vector3, type Mesh } from 'three'
import { generateMeltdown } from '@/game/world/stages/blaze'
import { createNav, floorAt, groundAt, moveCircle } from '@/game/world/nav'
import { CELL, Cell, cellCenter, pitKindOf, type MapData } from '@/game/world/levelGen'
import { WAGON_DROP, oreTrail, trailAt, GATE_L } from '@/game/world/oreTrail'
import { forgeParts, trailFrame, Wagons } from '@/game/models/stageProps/oreTrail'
import { OreTrailFeature, WAGON_GAP, WAGON_V } from '@/game/sim/stages/oreTrail'
import { THEMES } from '@/game/world/themes'
import type { ClimbBody, ClimbHost } from '@/game/sim/climb'
import { merge } from '@/game/models/kit'
import { coplanarPairs } from './coplanar'

const MAPS = [1, 2, 3, 4, 5, 6, 7, 8].map(generateMeltdown)
const arenaOf = (m: MapData) => m.rooms.find(r => r.role === 'boss')!
const mapOf = (mirrored: boolean): MapData => MAPS.find(m => (m.terrain!.forge!.nx < 0) === mirrored)!

const rig = (map: MapData) => {
  const nav = createNav(map)
  const scene = new Scene()
  const cap = new Group()
  const host = { nav, map, scene, theme: THEMES.blaze, enemies: [], fx: { sparks: vi.fn(), emit: vi.fn() }, sfx: vi.fn(), propParent: () => cap } as unknown as ClimbHost
  const f = new OreTrailFeature(host, map.terrain!)
  const a = arenaOf(map)
  const p = { x: cellCenter(a.x0 + 3), z: cellCenter(a.z0 + 3), y: 0, vx: 0, vz: 0 } as unknown as ClimbBody
  let t = 0
  const go = (s: number): void => { for (let k = 0; k < s * 30; k++) f.update(1 / 30, (t += 1 / 30), p, true) }
  const wagons = (): Vector3[] => {
    const m = new Matrix4()
    const out: Vector3[] = []
    for (const o of scene.children) {
      if (!(o instanceof InstancedMesh) || o.renderOrder === -1 || !o.visible) continue
      for (let k = 0; k < o.count; k++) { o.getMatrixAt(k, m); out.push(new Vector3().setFromMatrixPosition(m)) }
    }
    return out
  }
  return { nav, scene, cap, host, f, go, wagons, a }
}

describe('the trail', () => {
  it('goes from the depot over every room on the way into the arena, in both hands', () => {
    expect(new Set(MAPS.map(m => m.terrain!.forge!.nx)).size).toBe(2)
    for (const m of MAPS) {
      const o = oreTrail(m)!
      expect(o.rooms.map(r => r.room)).toEqual(Array.from({ length: arenaOf(m).id + 1 }, (_, k) => k))
      for (const r of o.rooms) {
        const q = m.rooms[r.room]!
        // (Its last stretch runs on over the passage, as far as the door)
        const way = m.doors.find(d => d.from === r.room && d.to === r.room + 1)
        const onWay = (x: number, z: number): boolean => !!way && (way.axis === 'x'
          ? Math.abs(z - cellCenter(way.j)) < 0.01 && Math.abs(x - cellCenter(way.i)) < CELL * 1.5 + 0.01
          : Math.abs(x - cellCenter(way.i)) < 0.01 && Math.abs(z - cellCenter(way.j)) < CELL * 1.5 + 0.01)
        for (const [x, , z] of r.pts) {
          if (onWay(x, z)) continue
          expect(x).toBeGreaterThan(q.x0 * CELL - 0.01)
          expect(x).toBeLessThan((q.x0 + q.w) * CELL + 0.01)
          expect(z).toBeGreaterThan(q.z0 * CELL - 0.01)
          expect(z).toBeLessThan((q.z0 + q.h) * CELL + 0.01)
        }
        expect(r.mouths).toHaveLength(2)
      }
    }
  })

  it('leaves each room over the very door he takes next', () => {
    for (const m of MAPS.slice(0, 3)) for (const r of oreTrail(m)!.rooms.slice(0, -1)) {
      const d = m.doors.find(q => q.from === r.room && q.to === r.room + 1)!
      const [x, , z] = r.pts[r.pts.length - 1]!
      if (d.axis === 'x') expect(z).toBeCloseTo(cellCenter(d.j))
      else expect(x).toBeCloseTo(cellCenter(d.i))
    }
  })

  it('is one line: every room takes it up where the one before lets go', () => {
    for (const m of MAPS) {
      const o = oreTrail(m)!
      for (const [n, r] of o.rooms.entries()) {
        const q = o.rooms[n + 1]
        if (!q) { expect(o.len).toBeCloseTo(r.s0 + r.len); continue }
        const [a, a1, b, b1] = [r.pts[r.pts.length - 1]!, r.pts[r.pts.length - 2]!, q.pts[0]!, q.pts[1]!]
        for (const k of [0, 1, 2] as const) expect(b[k], `room ${r.room}`).toBeCloseTo(a[k], 5)
        expect(q.s0).toBeCloseTo(r.s0 + r.len, 5)
        // Straight on and level through the door
        const [u, v] = [[a[0] - a1[0], a[2] - a1[2]], [b1[0] - b[0], b1[2] - b[2]]] as [[number, number], [number, number]]
        expect((u[0] * v[0] + u[1] * v[1]) / Math.hypot(...u) / Math.hypot(...v)).toBeCloseTo(1, 5)
        expect(a[1]).toBeCloseTo(a1[1], 5)
        let s = 0
        for (let k = 1; k < q.pts.length && s < GATE_L; k++) {
          s += Math.hypot(q.pts[k]![0] - q.pts[k - 1]![0], q.pts[k]![2] - q.pts[k - 1]![2])
          if (s < GATE_L) expect(q.pts[k]![1], `room ${q.room}`).toBeCloseTo(a[1], 5)
        }
      }
    }
  })

  it('a wagon goes out of sight only inside the box on a door', () => {
    const w = new Wagons(1, 1, new Group())
    const g = (w as unknown as { sets: { whole: InstancedMesh[] } }).sets.whole[0]!.geometry
    g.computeBoundingBox()
    const half = Math.max(g.boundingBox!.max.z, -g.boundingBox!.min.z)
    for (const m of MAPS.slice(0, 3)) for (const [n, r] of oreTrail(m)!.rooms.entries()) {
      if (n) { expect(r.from).toBeGreaterThanOrEqual(half); expect(r.from + half).toBeLessThan(GATE_L) }
      if (n < oreTrail(m)!.rooms.length - 1) { expect(r.len - r.to).toBeGreaterThanOrEqual(half); expect(r.len - r.to + half).toBeLessThan(GATE_L) }
    }
    w.dispose()
  })

  it('hangs clear of floors, hammers and the climbs\' towers', () => {
    for (const m of MAPS) {
      const t = m.terrain!
      for (const r of oreTrail(m)!.rooms) for (const [x, y, z] of r.pts) {
        const g = groundAt(m, x, z)
        // (A jump with his head under a tub still fits)
        if (g > -Infinity) expect(y - WAGON_DROP - g, `room ${r.room}`).toBeGreaterThan(3)
        for (const c of t.crushers) if (Math.hypot(cellCenter(c.i) - x, cellCenter(c.j) - z) < 2) expect(y - WAGON_DROP).toBeGreaterThan(c.y + 5.6)
      }
    }
  })
})

describe('the wagons', () => {
  it('hang in the rooms drawn, on the rail, and nowhere else', () => {
    const r = rig(MAPS[0]!)
    const vis = new Uint8Array(MAPS[0]!.rooms.length)
    vis[1] = 1
    r.f.cull(vis)
    r.go(20)
    const at = r.wagons()
    expect(at.length).toBeGreaterThan(2)
    for (const v of at) {
      const [i, j] = [Math.floor(v.x / CELL), Math.floor(v.z / CELL)]
      const k = j * MAPS[0]!.w + i
      expect(MAPS[0]!.cell[k] === Cell.Room ? MAPS[0]!.room[k] : 1).toBe(1)
    }
    vis[1] = 0
    r.f.cull(vis)
    r.go(0.1)
    expect(r.wagons()).toHaveLength(0)
  })

  it('come one behind the other at a steady pace toward the next door', () => {
    const o = oreTrail(MAPS[0]!)!
    const [a, b] = [{ x: 0, y: 0, z: 0, yaw: 0 }, { x: 0, y: 0, z: 0, yaw: 0 }]
    const r = o.rooms[1]!
    expect(trailAt(r, r.s0 + 5, a)).toBe(true)
    expect(trailAt(r, r.s0 + 5 + WAGON_V, b)).toBe(true)
    expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeCloseTo(WAGON_V, 1)
    expect(trailAt(r, r.s0 + r.len + 1.5, a)).toBe(false)
    expect(WAGON_GAP / WAGON_V).toBeLessThan(10)
  })

  it('each tips over the forge\'s bed and leaves empty', () => {
    const r = rig(mapOf(false))
    const vis = new Uint8Array(r.host.map.rooms.length)
    vis[r.a.id] = 1
    r.f.cull(vis)
    const tub = r.scene.children.filter(o => (o as Mesh).isMesh && o.renderOrder !== -1)[2] as InstancedMesh
    const f = r.host.map.terrain!.forge!
    const m = new Matrix4()
    let low = 1
    for (let n = 0; n < WAGON_GAP / WAGON_V * 30; n++) {
      r.go(1 / 30)
      if (!tub.visible) continue
      tub.getMatrixAt(0, m)
      const up = m.elements[5]!
      if (up < low) { low = up; expect(Math.hypot(m.elements[12]! - f.x, m.elements[14]! - f.z)).toBeLessThan(2) }
    }
    // Past level: everything falls out
    expect(low).toBeLessThan(-0.4)
    expect(r.host.sfx).toHaveBeenCalled()
  })
})

describe('the forge arena', () => {
  it('lava runs down into open cells with the melt in sight', () => {
    for (const m of MAPS) {
      const t = m.terrain!
      const f = t.forge!
      const a = arenaOf(m)
      expect(f.room).toBe(a.id)
      expect(pitKindOf(t, a.id)).toBe('lava')
      expect(t.pitBottom[a.id]).toBeCloseTo(-0.8)
      for (const q of f.falls) expect(t.pit[Math.floor((q.z + q.nz) / CELL) * m.w + Math.floor((q.x + q.nx) / CELL)]).toBe(1)
      let open = 0
      for (let k = 0; k < t.pit.length; k++) if (t.pit[k] && m.room[k] === a.id) open++
      expect(open).toBe(6)
    }
  })

  it('no open cell at a door, a jet or the middle, and the floor stays in one piece', () => {
    for (const m of MAPS) {
      const t = m.terrain!
      const a = arenaOf(m)
      const at = (i: number, j: number): boolean => i >= a.x0 && j >= a.z0 && i < a.x0 + a.w && j < a.z0 + a.h
      const shut = (i: number, j: number): boolean => t.pit[j * m.w + i] === 1 || (i === Math.floor(t.forge!.x / CELL) && j === Math.floor(t.forge!.z / CELL))
      for (const d of m.doors) for (let j = d.j - 2; j <= d.j + 2; j++) for (let i = d.i - 2; i <= d.i + 2; i++) if (at(i, j) && Math.abs(i - d.i) + Math.abs(j - d.j) < 3) expect(shut(i, j)).toBe(false)
      for (const v of t.vents) if (at(v.i, v.j)) expect(shut(v.i, v.j)).toBe(false)
      for (let j = 2; j < 5; j++) for (let i = 2; i < 5; i++) expect(shut(a.x0 + i, a.z0 + j)).toBe(false)
      const seen = new Set<string>()
      const todo: Array<[number, number]> = [[a.x0 + 3, a.z0 + 3]]
      while (todo.length) {
        const [i, j] = todo.pop()!
        if (!at(i, j) || shut(i, j) || seen.has(`${i},${j}`)) continue
        seen.add(`${i},${j}`)
        todo.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1])
      }
      expect(seen.size).toBe(49 - 6 - 1)
    }
  })

  it('machines slide round an open cell and round the bed; Flux may fall in', () => {
    const r = rig(mapOf(true))
    const t = r.host.map.terrain!
    const a = r.a
    const out: [number, number] = [0, 0]
    for (let j = a.z0 + 1; j < a.z0 + a.h - 1; j++) for (let i = a.x0 + 1; i < a.x0 + a.w - 1; i++) {
      if (!t.pit[j * r.host.map.w + i]) continue
      // Straight at it, a little off its middle: he comes past it
      let [x, z] = [cellCenter(i), cellCenter(j) + CELL * 1.5]
      if (floorAt(r.nav, x, z, 0) < -1) continue
      for (let n = 0; n < 160; n++) {
        moveCircle(r.nav, x, z, 0.02, -0.06, 0.7, out)
        ;[x, z] = out
        expect(Math.hypot(x - cellCenter(i), z - cellCenter(j))).toBeGreaterThan(CELL / 2)
      }
      expect(z).toBeLessThan(cellCenter(j))
    }
    const f = t.forge!
    moveCircle(r.nav, f.x + f.nx * 5, f.z, -f.nx * 6, 0, 0.7, out)
    expect(Math.abs(out[0] - f.x)).toBeGreaterThan(1.3)
  })
})

describe('what it costs', () => {
  it('no two faces in one plane, under 1000 triangles a room', () => {
    const n = (g: { index: { count: number } | null }): number => g.index!.count / 3
    for (const mirrored of [false, true]) {
      const m = mapOf(mirrored)
      for (const r of oreTrail(m)!.rooms) {
        const parts = trailFrame(r)
        expect(coplanarPairs(parts), `room ${r.room}`).toEqual([])
        expect(parts.reduce((s, g) => s + n(g), 0)).toBeLessThan(1000)
      }
      // Nor do the two halves of a box on a door meet in one plane
      const all = oreTrail(m)!.rooms
      for (let n = 1; n < all.length; n++) {
        // (They meet edge to edge: a few millimetres on, rounding is no overlap)
        const on = all[n]!.mouths.find(q => q.gate === 0)!
        const next = trailFrame(all[n]!).map(g => g.translate(on.nx * 0.005, 0, on.nz * 0.005))
        expect(coplanarPairs([...trailFrame(all[n - 1]!), ...next]), `door ${n}`).toEqual([])
      }
      const p = forgeParts(m.terrain!.forge!, 0, -7.7)
      // All that is molten in one draw: the bed's top and the falls merge
      expect(merge(p.lava).attributes.fall!.count).toBeGreaterThan(200)
      expect(coplanarPairs([...p.toon, ...p.glow])).toEqual([])
    }
  })

  it('all wagons are two draws, two more pairs while one tips, and a wagon under 900 triangles', () => {
    const r = rig(mapOf(false))
    r.f.cull(new Uint8Array(r.host.map.rooms.length).fill(1))
    r.go(12)
    expect(r.scene.children.filter(o => o.visible).length).toBeLessThanOrEqual(6)
    expect((r.scene.children[0] as Mesh).geometry.index!.count / 3).toBeLessThan(900)
    // The falls are part of the room's lava, no draw of their own
    expect(r.cap.children).toHaveLength(0)
    r.f.dispose()
    expect(r.scene.children).toHaveLength(0)
  })
})
