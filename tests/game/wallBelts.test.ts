// @vitest-environment jsdom
// The conveyors along the walls (#259): crates and scrap ride through the first
// two rooms, the wheel hall and the golem room, and along the arena's far wall.
// No wall is open for them, each room draws only its own run, and a load shot
// down pays a bolt.

import { afterEach, describe, expect, it, vi } from 'vitest'
vi.mock('@/game/world/textures', async (orig) => {
  const { Texture } = await import('three')
  return { ...(await orig<object>()), levelAtlas: () => new Texture() }
})
import { Group, InstancedMesh, Matrix4, Vector3, type Mesh } from 'three'
import { generateWakeUpCall } from '@/game/world/stages/tutorial'
import { createNav, floorAt, hasLineOfSight, moveBody, moveCircle } from '@/game/world/nav'
import { CELL, Cell, cellCenter } from '@/game/world/levelGen'
import { mirrorX } from '@/game/world/stages/builder'
import { LOAD_R, WALL_BELT_HALF, WALL_BELT_OFF, WALL_BELT_TOP, WALL_BELT_V, WALL_BELT_GAP, loadAt, runCells, runLines } from '@/game/world/wallBelts'
import { CRATE_BOLTS, PAID, SCRAP_BOLTS, WallBeltFeature } from '@/game/sim/stages/wallBelts'
import { beltCrate, beltScrap, wallBeltFrame } from '@/game/models/stageProps/wallBelt'
import { planDecor, wallThingFaces } from '@/game/world/decor'
import { THEMES } from '@/game/world/themes'
import { PLAYER_R } from '@/game/sim/constants'
import type { ClimbBody, ClimbHost } from '@/game/sim/climb'
import type { Enemy, Shot } from '@/game/sim/world'
import { coplanarPairs } from './coplanar'
import { setBareTier } from '@/game/engine/bareTier'
import { buildClimbLevel } from '@/game/world/climbMesh'

const map = generateWakeUpCall(1)
const belts = map.terrain!.wallBelts!
const roomOf = (x: number, z: number): number => map.room[Math.floor(z / CELL) * map.w + Math.floor(x / CELL)]!

const rig = () => {
  const nav = createNav(map)
  const groups = map.rooms.map(() => new Group())
  const bolts: number[] = []
  const enemies: Enemy[] = []
  const host = {
    nav, map, theme: THEMES.scrapyard, enemies, fx: { sparks: vi.fn(), emit: vi.fn() }, sfx: vi.fn(),
    propParent: (x: number, z: number) => groups[roomOf(x, z)]!,
    spawnPickup: (_k: string, v: number) => { bolts.push(v) }
  } as unknown as ClimbHost
  const f = new WallBeltFeature(host, map.terrain!)
  const p = { x: 4, z: 18, y: 0, vx: 0, vz: 0 } as unknown as ClimbBody
  const go = (s: number, playing = true): void => { for (let t = 0; t < s; t += 1 / 30) f.update(1 / 30, t, p, playing) }
  const shot = (x: number, y: number, z: number): boolean => f.shot({ px: x, py: y, pz: z + 0.3, x, y, z, radius: 0.12 } as unknown as Shot)
  /** Every load drawn in a room now. */
  const loads = (room: number): Vector3[] => {
    const out: Vector3[] = []
    const m = new Matrix4()
    groups[room]!.traverse(o => {
      if (!(o instanceof InstancedMesh) || o.renderOrder === -1) return
      for (let k = 0; k < o.count; k++) { o.getMatrixAt(k, m); out.push(new Vector3().setFromMatrixPosition(m)) }
    })
    return out
  }
  return { nav, f, p, go, shot, loads, groups, bolts, enemies }
}

describe('where the belts run', () => {
  it('one through the first two rooms, one through the wheel hall and the golem room, one in the arena', () => {
    expect(belts.map(b => b.runs.map(r => r.room))).toEqual([[0, 1], [8, 9], [12]])
    for (const b of belts) for (const r of b.runs) {
      const [mx, mz] = [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2]
      expect(roomOf(mx, mz)).toBe(r.room)
      // Along a wall: a step beyond it there is none of the room
      expect(roomOf(mx + b.wall[0] * CELL, mz + b.wall[1] * CELL)).not.toBe(r.room)
    }
  })

  it('goes on in one line behind the wall, and leaves the Charge room by the wall on the left', () => {
    for (const b of belts) for (const r of b.runs) expect(Math.min(Math.abs(r.x0 - b.runs[0]!.x0), Math.abs(r.z0 - b.runs[0]!.z0))).toBeLessThan(1e-6)
    // He comes in heading east: his left is north
    expect(belts[0]!.out).toBe(true)
    expect(belts[0]!.wall).toEqual([0, -1])
    expect(belts[0]!.runs[1]!.x1).toBeLessThan((map.rooms[1]!.x0 + map.rooms[1]!.w - 1) * CELL)
  })

  it('keeps off every door, checkpoint, capsule and lesson spot, and paths go round it', () => {
    const cells = new Set(belts.flatMap(b => b.runs.flatMap(r => runCells(r).map(([i, j]) => j * map.w + i))))
    for (const k of cells) {
      expect(map.cell[k]).toBe(Cell.Room)
      expect(map.navBlock[k]).toBe(1)
    }
    for (const d of map.doors) for (let j = d.j - 1; j <= d.j + 1; j++) for (let i = d.i - 1; i <= d.i + 1; i++) expect(cells.has(j * map.w + i)).toBe(false)
    for (const c of map.terrain!.checkpoints) for (const k of c.cells) expect(cells.has(k)).toBe(false)
    for (const r of map.terrain!.rewards) expect(cells.has(Math.floor(r.z / CELL) * map.w + Math.floor(r.x / CELL))).toBe(false)
    for (const r of map.rooms) for (const [i, j] of r.spots) expect(cells.has(j * map.w + i)).toBe(false)
  })

  it('hangs nothing else on its walls', () => {
    const faces = wallThingFaces(map.terrain!, map.w)
    for (const b of belts) for (const r of b.runs) for (const [i, j] of runCells(r)) expect(faces.has(`${j * map.w + i}:${b.wall[0]},${b.wall[1]}`)).toBe(true)
    for (const p of planDecor(map, 'scrapyard').props) for (const b of belts) for (const r of b.runs) {
      if (p.room !== r.room) continue
      const [dx, dz] = [r.x1 - r.x0, r.z1 - r.z0]
      const u = Math.max(0, Math.min(1, ((p.x - r.x0) * dx + (p.z - r.z0) * dz) / (dx * dx + dz * dz)))
      expect(Math.hypot(r.x0 + dx * u - p.x, r.z0 + dz * u - p.z)).toBeGreaterThan(WALL_BELT_HALF + 0.6)
    }
  })

  it('turns over with a mirrored level', () => {
    const m = mirrorX(map)
    const b = m.terrain!.wallBelts![1]!
    expect(b.wall).toEqual([1, 0])
    const r = b.runs[0]!
    expect(m.room[Math.floor((r.z0 + 1) / CELL) * m.w + Math.floor(r.x0 / CELL)]).toBe(8)
  })
})

describe('the loads', () => {
  it('about five pass a spot in ten seconds', () => {
    expect(10 * WALL_BELT_V / WALL_BELT_GAP).toBeCloseTo(5)
  })

  it('are drawn in their own room only, never between two', () => {
    const r = rig()
    for (let n = 0; n < 40; n++) {
      r.go(0.4)
      for (const b of belts) for (const q of b.runs) {
        const at = r.loads(q.room)
        expect(at.length).toBeGreaterThan(1)
        const box = map.rooms[q.room]!
        for (const v of at) {
          expect(v.x).toBeGreaterThan(box.x0 * CELL - LOAD_R - 0.01)
          expect(v.x).toBeLessThan((box.x0 + box.w) * CELL + LOAD_R + 0.01)
          expect(v.z).toBeGreaterThan(box.z0 * CELL - LOAD_R - 0.01)
          expect(v.z).toBeLessThan((box.z0 + box.h) * CELL + LOAD_R + 0.01)
        }
      }
    }
  })

  it('a run nobody sees is not worked out', () => {
    const r = rig()
    r.f.cull(new Uint8Array(map.rooms.length))
    const was = r.loads(8).map(v => v.z)
    r.go(1)
    expect(r.loads(8).map(v => v.z)).toEqual(was)
    r.f.cull(new Uint8Array(map.rooms.length).fill(1))
    r.go(0.1)
    expect(r.loads(8).map(v => v.z)).not.toEqual(was)
  })

  it('a load shot down pays one bolt, and the belt pays for only so many', () => {
    const r = rig()
    r.go(1)
    const seen = new Set<number>()
    let broken = 0
    for (let n = 0; n < 60 && broken < PAID + 4; n++) {
      const v = r.loads(8)[0]
      if (!v) { r.go(0.5); continue }
      const was = r.bolts.length
      const many = r.loads(8).length
      if (!r.shot(v.x, v.y + 0.34, v.z)) { r.go(0.5); continue }
      r.go(0.04)
      expect(r.loads(8).length).toBe(many - 1)
      seen.add(r.bolts.length - was)
      broken++
      r.go(0.5)
    }
    expect([CRATE_BOLTS, SCRAP_BOLTS]).toEqual([1, 1])
    expect([...seen].sort()).toEqual([0, 1])
    expect(r.bolts.length).toBeLessThanOrEqual(PAID * CRATE_BOLTS)
  })

  it('leaves the lock-on to the machines while one stands', () => {
    const r = rig()
    r.go(1)
    const v = r.loads(8).find(q => Math.abs(q.z - 82) < 6)!
    const from: [number, number, number] = [v.x + 9, 1.5, v.z]
    const l = Math.hypot(9, v.y + 0.34 - 1.5)
    const aim = () => r.f.aimAt(...from, -9 / l, (v.y + 0.34 - 1.5) / l, 0, 0.2)
    expect(aim()).toBeTruthy()
    r.enemies.push({ room: 8, state: 'idle' } as unknown as Enemy)
    expect(aim()).toBeNull()
  })
})

describe('the belt under him', () => {
  const run = belts[1]!.runs[0]!
  const z = (run.z0 + run.z1) / 2

  it('stands in the way of him and of machines, and hides nothing', () => {
    const { nav } = rig()
    const out: [number, number] = [0, 0]
    const from = run.x0 + 6
    moveBody(nav, from, z, 0, -10, 0, PLAYER_R, out)
    expect(out[0]).toBeCloseTo(run.x0 + WALL_BELT_HALF + PLAYER_R, 1)
    moveCircle(nav, from, z, -10, 0, 0.6, out)
    expect(out[0]).toBeCloseTo(run.x0 + WALL_BELT_HALF + 0.6, 1)
    expect(hasLineOfSight(nav, from, z, run.x0 - WALL_BELT_OFF + 0.2, z)).toBe(true)
  })

  it('carries him once he has jumped on, and what runs into him bursts', () => {
    const r = rig()
    expect(floorAt(r.nav, run.x0, z, 1)).toBeCloseTo(WALL_BELT_TOP)
    r.p.x = run.x0
    r.p.z = z
    r.p.y = WALL_BELT_TOP
    r.go(0.1)
    const plat = r.nav.plats!.find(q => q.x0 < run.x0 && q.x1 > run.x0 && q.z0 < z && q.z1 > z)!
    expect(plat.dz * 30).toBeCloseTo(WALL_BELT_V)
    r.go(4)
    expect(r.bolts.length).toBeGreaterThan(1)
  })
})

describe('what it costs', () => {
  it('no two faces in one plane, no load inside the walls\' curtain frames, few triangles', () => {
    const n = (g: { index: { count: number } | null }): number => g.index!.count / 3
    for (const b of belts) runLines(b).forEach((l, k) => {
      const parts = wallBeltFrame(b, l, k === b.runs.length - 1)
      expect(coplanarPairs(parts)).toEqual([])
      expect(parts.reduce((s, g) => s + n(g), 0)).toBeLessThan(1000)
    })
    expect(n(beltCrate())).toBeLessThan(230)
    expect(n(beltScrap())).toBeLessThan(330)
  })

  it('five draws a room at most, and none of it at the scene\'s root', () => {
    const r = rig()
    for (const b of belts) for (const q of b.runs) {
      let draws = 0
      r.groups[q.room]!.traverse(o => { if ((o as Mesh).isMesh) draws++ })
      expect(draws).toBe(5)
    }
  })

  it('a load is out of sight in the wall before it is gone', () => {
    const at = { x: 0, z: 0 }
    const b = belts[0]!
    const l = runLines(b)[0]!
    expect(loadAt(b, l, false, l.len + LOAD_R - 0.01, at)).toBe(true)
    expect(at.x - LOAD_R).toBeGreaterThan(l.run.x1 - 0.02)
    expect(loadAt(b, l, false, l.len + LOAD_R + 0.01, at)).toBe(false)
    expect(cellCenter(0)).toBe(CELL / 2)
  })
})

describe('on the weakest settings (`engine/bareTier.ts`)', () => {
  afterEach(() => setBareTier(false))
  const drawn = (lv: Awaited<ReturnType<typeof buildClimbLevel>>, r: number): number => {
    let n = 0
    lv.rooms[r]!.traverse(o => {
      const g = (o as Mesh).geometry
      if (g?.index) n += Math.min(g.index.count, g.drawRange.start + g.drawRange.count) / 3
    })
    return n
  }

  it('none is built: no load, no frame, nothing to stand on', async () => {
    const full = await buildClimbLevel(map, THEMES.scrapyard)
    setBareTier(true)
    const w = rig()
    expect([w.nav.plats?.length ?? 0, w.loads(0).length]).toEqual([0, 0])
    w.go(3)
    expect(w.shot(...([10, WALL_BELT_TOP + 0.34, 4] as const))).toBe(false)
    const bare = await buildClimbLevel(map, THEMES.scrapyard)
    for (const r of [0, 1]) expect(drawn(bare, r), String(r)).toBeLessThan(drawn(full, r))
  }, 30000)

  it('found out while they run: loads, tops, frames and floors go at once', async () => {
    const w = rig()
    w.go(2)
    expect(w.loads(0).length).toBeGreaterThan(0)
    const slabs = w.nav.slabs.filter(s => s.active).length
    const lv = await buildClimbLevel(map, THEMES.scrapyard)
    const before = [0, 1].map(r => drawn(lv, r))
    setBareTier(true)
    lv.hideBelts!()
    w.go(0.1)
    expect(w.nav.plats).toHaveLength(0)
    expect(w.nav.slabs.filter(s => s.active).length).toBe(slabs - 5)
    for (const g of w.groups) g.traverseVisible(o => expect(o instanceof InstancedMesh || o.name === 'wallBelt').toBe(false))
    ;[0, 1].forEach((r, n) => expect(drawn(lv, r)).toBeLessThan(before[n]!))
    expect(w.f.save()).toEqual([])
  }, 30000)
})
