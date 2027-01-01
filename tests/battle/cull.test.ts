// @vitest-environment jsdom
import { PerspectiveCamera, type BufferGeometry } from 'three'
import { beforeAll, describe, expect, it, vi } from 'vitest'
vi.mock('@/game/engine/renderer', async () => (await import('./headless')).fakeRenderer())
import { fakeCanvas } from './headless'
import { Building, Kit, castleOf, fortLook, fortOf, lookOf, type AnyPart } from '@/game/battle/building'
import { Debris } from '@/game/battle/debris'
import { FORT_Z, Land } from '@/game/battle/land'
import { Sight } from '@/game/battle/sight'
import { U } from '@/game/battle/structure'
import { castlePlan, fortPlan } from '@/game/data/castles'

beforeAll(() => { fakeCanvas() })

const scene = () => {
  const plan = castlePlan(3), home = fortPlan(4)
  const s = castleOf(plan), f = fortOf(home, FORT_Z), look = lookOf(plan), mine = fortLook(home)
  const need = new Map<AnyPart, number>([['brick', 1500]])
  Building.need(s, look, need); Building.need(f, mine, need)
  need.delete('banner')
  const kit = new Kit(need, null), debris = new Debris(200, () => [s, f])
  const castle = new Building(kit, s, look, debris, 0.5)
  new Building(kit, f, mine, debris, 0.5)
  const pools = [...need.keys()].map(id => kit.pool(id)!)
  const drawn = () => pools.reduce((n, p) => n + p.mesh.count, 0)
  return { s, kit, castle, pools, drawn }
}
const from = (x: number, y: number, z: number, tx = 0, ty = 10, tz = 0): Sight => {
  const c = new PerspectiveCamera(45, 16 / 9, 0.5, 900)
  c.position.set(x, y, z); c.lookAt(tx, ty, tz)
  return new Sight().from(c)
}
const nz = (kit: Kit, id: AnyPart): number[] => { const m = kit.pool(id)!.mesh; return Array.from({ length: m.count }, (_, n) => Math.round(m.instanceMatrix.array[n * 16 + 10]!)) }

describe('only what the camera sees is drawn', () => {
  it('the fort behind the gun and the castle\'s closed back walls are left out', () => {
    const { kit, drawn } = scene()
    kit.cull()
    const all = drawn()
    expect(nz(kit, 'window')).toContain(-1)
    kit.cull(from(0, 14, FORT_Z - 6))
    // (Towers that stand apart show their sides.)
    expect(drawn()).toBeLessThan(all * 0.65)
    expect(kit.pool('stone')!.mesh.count + kit.pool('port')!.mesh.count).toBe(0)
    expect(nz(kit, 'window')).toContain(1)
    // Looking the other way: the fort, and no castle
    kit.cull(from(0, 14, FORT_Z - 30, 0, 6, FORT_Z))
    expect(kit.pool('window')!.mesh.count).toBe(0)
    expect(kit.pool('port')!.mesh.count).toBeGreaterThan(0)
  })

  it('from behind the castle its back walls are what is drawn', () => {
    const { kit } = scene()
    kit.cull(from(0, 14, -90))
    const n = (way: number): number => nz(kit, 'window').filter(z => z === way).length
    kit.cull()
    const front = n(1), back = n(-1)
    kit.cull(from(0, 14, -90))
    expect(n(-1)).toBe(back)
    // (But for those whose ledge shows past a free edge.)
    expect(n(1)).toBeLessThan(front / 2)
  })

  it('through a hole one sees the walls behind it', () => {
    const { s, kit, castle } = scene(), eye = from(0, 14, FORT_Z - 6)
    const backs = () => ['window', 'slit', 'iron', 'rock', 'plaster'].filter(id => kit.pool(id as AnyPart)).reduce((n, id) => n + nz(kit, id as AnyPart).filter(z => z === -1).length, 0)
    kit.cull(eye)
    const was = backs(), c = s.get((s.wide - 1) / 2, 0, 0)!
    castle.crack(c, s.cx(c), s.cy(c), s.cz(c) + U / 2, 3, 5)
    kit.cull(eye)
    expect(backs()).toBeGreaterThan(was)
  })

  it('all of it still throws a shadow', () => {
    const { kit, pools, drawn } = scene()
    kit.cull()
    const all = drawn()
    kit.cull(from(0, 14, FORT_Z - 6), true)
    const seen = drawn()
    expect(seen).toBeLessThan(all)
    const none = undefined as never
    for (const { mesh } of pools) mesh.onBeforeShadow(none, none, none, none, none, none, none)
    expect(drawn()).toBe(all)
    for (const { mesh } of pools) mesh.onAfterShadow(none, none, none, none, none, none, none)
    expect(drawn()).toBe(seen)
  })

  it('nothing is written while nothing changes', () => {
    const { kit, pools } = scene(), eye = from(0, 14, FORT_Z - 6)
    kit.cull(eye)
    const was = pools.map(p => p.mesh.instanceMatrix.version)
    kit.cull(eye)
    expect(pools.map(p => p.mesh.instanceMatrix.version)).toEqual(was)
  })

  it('rocks and trees out of the view are left out, and are back when they are in it', () => {
    const land = new Land('meadow', 2, true, 18)
    const geo = (land.root.children.find(o => o.name === 'stones') as unknown as { geometry: BufferGeometry }).geometry
    const all = geo.getIndex()!.count
    land.cull(from(0, 14, FORT_Z - 6), false)
    expect(geo.drawRange.count).toBeLessThan(all / 2)
    expect(geo.drawRange.count).toBeGreaterThan(0)
    land.cull(null, false)
    expect(geo.drawRange.count).toBe(all)
    expect(new Set(geo.getIndex()!.array).size).toBe(all)
  })
})
