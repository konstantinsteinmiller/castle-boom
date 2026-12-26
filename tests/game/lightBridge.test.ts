// Glacier Run's bridges of light (#244): a flying switch over each gap lights its
// bridge for a few seconds; enough to cross at a walk, too wide without it.
import { describe, expect, it } from 'vitest'
import { Group, Scene } from 'three'
import { CELL, cellCenter, type MapData } from '@/game/world/levelGen'
import { createNav, findPath } from '@/game/world/nav'
import { generateGlacier } from '@/game/world/stages/cryo'
import { ClimbRun, type ClimbBody } from '@/game/sim/climb'
import { FLICKER, flyAt, NeonFeature } from '@/game/sim/stages/neon'
import { buildFlySwitch } from '@/game/models/stageProps/neon'
import { WALK_SPEED } from '@/game/sim/constants'
import { THEMES } from '@/game/world/themes'
import { SECTOR_BY_ID } from '@/game/data/regions'
import type { AtlasLine } from '@/game/sim/atlas'
import type { Shot } from '@/game/sim/world'
import { levelBlueprint } from './slideHelp'

const DT = 1 / 60
const { hostFor, body } = levelBlueprint(THEMES.cryo, SECTOR_BY_ID.cryo.encounters, () => new Scene(), () => new Group())

const rig = (map: MapData, x: number, z: number) => {
  const host = hostFor(map)
  const said: AtlasLine[] = []
  host.say = (l) => { said.push(l) }
  const run = new ClimbRun(host, 1)
  const f = run.features.find((q): q is NeonFeature => q instanceof NeonFeature)!
  const p: ClimbBody = body(x, z, 9)
  let t = 0
  const step = (sx = 0, sz = 0) => {
    t += DT
    run.update(DT, t, p, true)
    p.vx = sx * WALK_SPEED
    p.vz = sz * WALK_SPEED
    const out: [number, number] = [p.x, p.z]
    run.stepBody(p, out, sx, sz, DT, false)
    p.x = out[0]
    p.z = out[1]
  }
  /** A quick shot through where the switch is now. */
  const hit = (n: number) => {
    const s = f.flyers[n]!
    return f.shot({ px: s.x - 1, py: s.y, pz: s.z, x: s.x + 1, y: s.y, z: s.z, radius: 0.12 } as Shot)
  }
  return { host, run, f, p, step, hit, said }
}

describe('the rooms', () => {
  it('two rooms between the Frost lane and the Pillar hall: one gap, then two; every gap too wide to leap', () => {
    for (const seed of [0, 3, 8]) {
      const m = generateGlacier(seed)
      const t = m.terrain!
      expect(t.sections.slice(2, 6)).toEqual(['frost', 'islands', 'islands', 'ice'])
      expect(t.neon!.map(b => [b.room, b.fly, b.on, b.w])).toEqual([[3, 0, 4, 3], [4, 1, 3, 3], [4, 2, 3, 3]])
      expect(t.flySwitches!.map(s => s.room)).toEqual([3, 4, 4])
      const nav = createNav(m)
      const at = (room: number, w: number) => { const r = m.rooms[room]!; return [cellCenter(r.x0 + w), cellCenter(r.z0 + 2)] as const }
      for (const room of [3, 4]) {
        const [ax, az] = at(room, 1)
        const [bx, bz] = at(room, 11)
        expect(findPath(nav, ax, az, bx, bz, 6000, 1, true), `seed ${seed}`).not.toBeNull()
        expect(findPath(nav, ax, az, bx, bz, 6000, 1, false), `seed ${seed}`).toBeNull()
      }
    }
  })

  it('each switch stays over its gap, in reach of a shot from both sides, and never faster than a man can lead', () => {
    const m = generateGlacier(1)
    const t = m.terrain!
    t.flySwitches!.forEach((s, n) => {
      const b = t.neon!.find(q => q.fly === n)!
      const a = { x: 0, y: 0, z: 0 }
      const c = { x: 0, y: 0, z: 0 }
      for (let k = 0; k < s.loop * 60; k++) {
        flyAt(s, k / 60, a)
        flyAt(s, (k + 1) / 60, c)
        expect(a.x).toBeGreaterThan(b.i * CELL)
        expect(a.x).toBeLessThan((b.i + b.w) * CELL)
        expect(m.room[Math.floor(a.z / CELL) * m.w + Math.floor(a.x / CELL)]).toBe(s.room)
        expect(a.y - b.y).toBeGreaterThan(1.8)
        expect(Math.hypot(c.x - a.x, c.z - a.z) * 60).toBeLessThan(11)
      }
    })
  })
})

describe('a bridge of light', () => {
  const m = generateGlacier(0)
  const t = m.terrain!
  it('is dark until its own switch is hit, then holds its seconds, and stutters before it goes', () => {
    const r = rig(m, cellCenter(31), cellCenter(4))
    r.step()
    expect(r.f.bridges.map(b => b.lit)).toEqual([false, false, false])
    expect(r.said).toContain('hint.cryo.flySwitch')
    // A shot past it does nothing.
    const s = r.f.flyers[0]!
    expect(r.f.shot({ px: s.x - 1, py: s.y - 2, pz: s.z, x: s.x + 1, y: s.y - 2, z: s.z, radius: 0.12 } as Shot)).toBe(false)
    expect(r.hit(0)).toBe(true)
    r.step()
    expect(r.f.bridges.map(b => b.lit)).toEqual([true, false, false])
    let lit = 0
    let stutter = 0
    while (r.f.bridges[0]!.lit && lit < 10) { r.step(); lit += DT; if (r.f.bridges[0]!.mesh.u.glitch.value > 0) stutter += DT }
    expect(lit).toBeCloseTo(t.neon![0]!.on!, 1)
    expect(stutter).toBeGreaterThan(FLICKER * 0.8)
    expect(r.f.bridges[0]!.plat.top).toBeLessThan(-1000)
    // Hit again while it is lit, it is wound up again.
    r.hit(0)
    for (let k = 0; k < 120; k++) r.step()
    r.hit(0)
    for (let k = 0; k < 200; k++) r.step()
    expect(r.f.bridges[0]!.lit).toBe(true)
  })

  it('holds long enough to cross at a walk from a standing start, with time to spare for the first', () => {
    t.neon!.forEach((b, n) => {
      const back = n > 0
      const z = cellCenter(b.j)
      const from = back ? (b.i + b.w) * CELL + 0.6 : b.i * CELL - 0.6
      const r = rig(m, from, z)
      r.step()
      r.hit(n)
      // Half a second to see it and set off
      for (let k = 0; k < 30; k++) r.step()
      const over = back ? b.i * CELL - 0.4 : (b.i + b.w) * CELL + 0.4
      let left = -1
      for (let k = 0; k < 60 * 4 && left < 0; k++) {
        r.step(back ? -1 : 1, 0)
        expect(r.p.y, `bridge ${n}`).toBeGreaterThan(8.5)
        if (back ? r.p.x < over : r.p.x > over) left = r.f.bridges[n]!.left
      }
      expect(left, `bridge ${n}`).toBeGreaterThan(n ? 0.2 : 1.2)
    })
  })

  it('its switch is one body with a rotor, shared by all of them', () => {
    const a = buildFlySwitch('#4fdcff')
    const b = buildFlySwitch('#4fdcff')
    expect(a.rotor.geometry).toBe(b.rotor.geometry)
    expect(a.root.children.length).toBeLessThanOrEqual(6)
  })
})
