// @vitest-environment jsdom
// No two faces in one plane anywhere: they would tear and flicker (z-fighting).
// Every part alone, whole castles as they are put together, and the land.
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { Matrix4, type BufferGeometry, type InstancedMesh, type Mesh } from 'three'
vi.mock('@/game/engine/renderer', async () => (await import('./headless')).fakeRenderer())
import { fakeCanvas } from './headless'
import { coplanarPairs } from '../game/coplanar'
import { Building, Kit, castleOf, fortLook, fortOf, lookOf, type AnyPart, type Look } from '@/game/battle/building'
import { FORT_STEPS, castlePlan, fortPlan } from '@/game/data/castles'
import { Debris } from '@/game/battle/debris'
import { PARTS, isBig, models, type PartId } from '@/game/battle/kit'
import { Land } from '@/game/battle/land'
import { Structure, U } from '@/game/battle/structure'

beforeAll(() => { fakeCanvas() })

/** One geometry a piece: what is a face of its own within a part. */
const instances = (m: InstancedMesh): BufferGeometry[] => {
  const out: BufferGeometry[] = []
  const at = new Matrix4()
  for (let i = 0; i < m.count; i++) {
    m.getMatrixAt(i, at)
    if (Math.abs(at.determinant()) < 1e-6) continue
    const g = m.geometry.clone()
    g.applyMatrix4(at)
    g.name = m.name
    out.push(g)
  }
  return out
}
const build = (s: Structure, look: Look, lean = false) => {
  const need = new Map<AnyPart, number>([['brick', 10]])
  Building.need(s, look, need, lean)
  need.delete('banner')
  const kit = new Kit(need, null, lean)
  new Building(kit, s, look, new Debris(20, () => [s], lean), 0.5)
  kit.cull()
  const parts: { id: string; g: BufferGeometry }[] = []
  for (const id of Object.keys(PARTS) as PartId[]) {
    const pool = kit.pool(id)
    if (pool) for (const g of instances(pool.mesh)) parts.push({ id, g })
  }
  return parts
}
/** One example of each pair of parts that share a plane. */
const report = (parts: { id: string; g: BufferGeometry }[]) => {
  const by = new Map<string, string>()
  for (const b of coplanarPairs(parts.map(p => p.g))) {
    const pair = [parts[b.a]!.id, parts[b.b]!.id].sort().join(' × ')
    if (!by.has(pair)) by.set(pair, `${pair} near ${b.at.toArray().map(v => v.toFixed(2))}`)
  }
  return [...by.values()]
}

// Both kits: the plain one and the painted one (VITE_APP_NEW_CASTLE_MODELS)
describe.each([['plain', false], ['painted', true]] as const)('no faces in one plane, %s blocks', (_, painted) => {
  beforeAll(() => { models.painted = painted })

  it('a small castle, storeys and steps', () => {
    const parts = build(new Structure([[2, 3, 2], [3, 4, 3]], 100, 0, 0, 1, [], [[1, 0, 'roof']]), { color: '#ee4a5a', seed: 1 })
    expect(parts.length).toBeGreaterThan(60)
    expect(report(parts)).toEqual([])
  })

  // Every wall, top, roof, room and bridge there is, as the castles are drawn
  it.each(Array.from({ length: 12 }, (_, n) => n + 1))('castle %i', (n) => {
    const p = castlePlan(n)
    expect(report(build(castleOf(p), lookOf(p)))).toEqual([])
  }, 30_000)

  it.each([0, 3, FORT_STEPS])('the fort, step %i', (step) => {
    const p = fortPlan(step)
    expect(report(build(fortOf(p, 0), fortLook(p)))).toEqual([])
  }, 30_000)

  // As weak devices have them
  it.each(Array.from({ length: 18 }, (_, n) => n + 1))('small castle %i', (n) => {
    const p = castlePlan(n, 0, 'medium', true)
    expect(report(build(castleOf(p), lookOf(p), true))).toEqual([])
  }, 30_000)
  it('the fort on weak devices', () => {
    expect(isBig(true)).toBe(painted)
    const p = fortPlan(FORT_STEPS)
    expect(report(build(fortOf(p, 0), fortLook(p), true))).toEqual([])
  }, 30_000)

  it.each(['ballGeometry', 'gun'])('%s', async (what) => {
    const c = await import('@/game/battle/cannon')
    const g = what === 'gun' ? new c.Swivel().root : null
    const parts: { id: string; g: BufferGeometry }[] = []
    g?.updateMatrixWorld(true)
    g?.traverse((o) => { const m = o as Mesh; if (m.isMesh) { const q = m.geometry.clone(); q.applyMatrix4(m.matrixWorld); parts.push({ id: 'part' + parts.length, g: q }) } })
    if (!g) parts.push({ id: 'ball', g: c.ballGeometry() })
    expect(report(parts)).toEqual([])
  })

  it('the land: nothing lies in the ground\'s plane', () => {
    const land = new Land('meadow', 2, true, 9 * U / 2)
    land.root.updateMatrixWorld(true)
    const parts: { id: string; g: BufferGeometry }[] = []
    land.root.traverse((o) => {
      const m = o as Mesh
      if (!m.isMesh || m.name === 'sky') return
      const g = m.geometry.clone()
      g.applyMatrix4(m.matrixWorld)
      parts.push({ id: m.name || m.geometry.type, g })
    })
    expect(parts.length).toBeGreaterThan(1)
    expect(report(parts)).toEqual([])
  })
})
