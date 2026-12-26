// The skyline as one draw call, its hidden triangles left out (2026-12-21):
// the side of a tower turned away from the level is dropped (no lens in the
// level ever faces it), and on a walled map what stands below the walls' top
// is drawn only while the lens is above the walls.

import { describe, expect, it } from 'vitest'
import { BoxGeometry, CylinderGeometry, Float32BufferAttribute, InstancedMesh, Mesh, type BufferGeometry, Box3, PerspectiveCamera, Vector3 } from 'three'
import { generateMap, WALL_H } from '@/game/world/levelGen'
import { generateStage } from '@/game/world/stages'
import { THEMES } from '@/game/world/themes'
import { buildCityscape, mergeSkyline } from '@/game/world/cityscape'

/** A geometry with the city's attributes (colour, aW). */
const cityfy = (g: BufferGeometry): BufferGeometry => {
  g.deleteAttribute('uv')
  g.setAttribute('color', new Float32BufferAttribute(new Float32Array(g.attributes.position!.count * 3).fill(1), 3))
  g.setAttribute('aW', new Float32BufferAttribute(new Float32Array(g.attributes.position!.count * 2), 2))
  return g
}
const box = (x: number, y: number, z: number, h = 1): BufferGeometry => cityfy(new BoxGeometry(1, h, 1).translate(x, y, z))

describe('the skyline, merged and culled', () => {
  it('drops the faces no lens over the level ever sees, keeps the rest, and sorts what the walls hide last', () => {
    // A tall box 50 m east of a 10 m level, and a low one 50 m west.
    const view = { cx: 0, cz: 0, r: 10, y0: 0, y1: 20 }
    const { geo, seen, high, dropped } = mergeSkyline([box(50, 15, 0, 30)], [box(-50, 1, 0, 2)], view, WALL_H)
    // East box: its west face (toward the level) and its north and south
    // faces (seen from the disc's sides) stay; its east face, its roof (30 m
    // up, over every lens) and its bottom go. West box (a light, under the
    // walls' top): its east, north and south faces and its roof (under
    // lenses up to 20 m) are "high", drawn only while the lens is above the
    // walls; its west face and its bottom go.
    expect(dropped / 2).toBe(3 + 2)
    expect(seen / 6).toBe(3)
    expect(high / 6).toBe(4)
    expect(geo.drawRange.count).toBe(seen)
    // The light carries the glow mark the body shader reads.
    const aw = geo.attributes.aW!
    let marked = 0
    for (let i = 0; i < aw.count; i++) if (aw.getY(i) === 2) marked++
    expect(marked).toBe(24)
  })

  it('never drops a triangle some lens in the view faces (random towers, lenses sampled over the disc and band)', () => {
    let s = 12345
    const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296)
    const parts = (): BufferGeometry[] => {
      s = 12345
      const out: BufferGeometry[] = []
      for (let i = 0; i < 40; i++) {
        const a = r() * Math.PI * 2
        const d = 60 + r() * 120
        const g = r() < 0.5 ? new BoxGeometry(4 + r() * 8, 10 + r() * 80, 4 + r() * 8) : new CylinderGeometry(2 + r() * 3, 3 + r() * 5, 10 + r() * 80, 6 + Math.floor(r() * 10))
        g.rotateY(r() * 6).rotateX((r() - 0.5) * 0.4).translate(Math.cos(a) * d, 20 + r() * 30, Math.sin(a) * d)
        out.push(cityfy(g))
      }
      return out
    }
    const view = { cx: 0, cz: 0, r: 30, y0: -3, y1: 45 }
    const cut = mergeSkyline(parts(), [], view, null)
    const all = mergeSkyline(parts(), [], null, null)
    const kept = new Set<string>()
    const ki = cut.geo.index!
    for (let t = 0; t < ki.count; t += 3) kept.add(`${ki.getX(t)},${ki.getX(t + 1)},${ki.getX(t + 2)}`)
    const lenses: Array<[number, number, number]> = []
    for (let i = 0; i < 400; i++) {
      const a = r() * Math.PI * 2
      const d = Math.sqrt(r()) * view.r
      lenses.push([Math.cos(a) * d, view.y0 + r() * (view.y1 - view.y0), Math.sin(a) * d])
    }
    const p = all.geo.attributes.position!
    const ai = all.geo.index!
    let faced = 0
    for (let t = 0; t < ai.count; t += 3) {
      const a = ai.getX(t), b = ai.getX(t + 1), c = ai.getX(t + 2)
      const ux = p.getX(b) - p.getX(a), uy = p.getY(b) - p.getY(a), uz = p.getZ(b) - p.getZ(a)
      const vx = p.getX(c) - p.getX(a), vy = p.getY(c) - p.getY(a), vz = p.getZ(c) - p.getZ(a)
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
      const seen = lenses.some(([x, y, z]) => nx * (x - p.getX(a)) + ny * (y - p.getY(a)) + nz * (z - p.getZ(a)) > 1e-6)
      if (!seen) continue
      faced++
      expect(kept.has(`${a},${b},${c}`)).toBe(true)
    }
    expect(faced).toBeGreaterThan(100)
    // And it did cut: a good share of the towers' faces look away.
    expect(cut.dropped).toBeGreaterThan(ai.count / 3 * 0.2)
  })

  it('is one draw call (two with the far band), drawn after the level, and shows what the walls hide only to a lens above them', async () => {
    const walled = generateMap({ seed: 7, rooms: 8, boss: true })
    for (const [q, weak, meshes] of [['full', false, 2], ['low', false, 1], ['low', true, 1]] as const) {
      const c = await buildCityscape(walled, THEMES.scrapyard, undefined, q, weak)
      c.stream(Infinity)
      const sky: Mesh[] = []
      c.root.traverse((o) => { if ((o as Mesh).geometry && !(o instanceof InstancedMesh)) sky.push(o as Mesh) })
      expect(sky.length).toBe(meshes)
      for (const m of sky) {
        expect(m.name).toBe('skyline')
        expect(m.renderOrder).toBe(1)
      }
      c.update(1, { x: 0, y: 1.4, z: 0 })
      const low = sky.reduce((a, m) => a + m.geometry.drawRange.count, 0)
      c.update(2, { x: 0, y: WALL_H + 1, z: 0 })
      const high = sky.reduce((a, m) => a + m.geometry.drawRange.count, 0)
      expect(high).toBeGreaterThan(low)
      expect(high).toBe(sky.reduce((a, m) => a + m.geometry.index!.count, 0))
      c.dispose()
    }
    // A terrain map (open edges, high floors): nothing is held back.
    const stage = await buildCityscape(generateStage('blaze', 3), THEMES.blaze, undefined, 'full', false)
    stage.stream(Infinity)
    stage.update(1, { x: 0, y: 1.4, z: 0 })
    stage.root.traverse((o) => {
      // (Listed twice over, `sliceSkyline`)
      if (o.name === 'skyline') expect((o as Mesh).geometry.drawRange.count).toBe((o as Mesh).geometry.index!.count / 2)
    })
    stage.dispose()
  })

  it('draws the slices a camera looks at, whichever way it turns: every triangle in view, far fewer than all', async () => {
    const stage = await buildCityscape(generateStage('blaze', 3), THEMES.blaze, undefined, 'full', false)
    stage.stream(Infinity)
    const sky: Mesh[] = []
    stage.root.traverse((o) => { if (o.name === 'skyline') sky.push(o as Mesh) })
    expect(sky.length).toBeGreaterThan(0)
    const cam = new PerspectiveCamera(60, 16 / 9, 0.1, 5000)
    cam.rotation.order = 'YXZ'
    const mid = new Box3().setFromObject(sky[0]!).getCenter(new Vector3())
    const v = new Vector3()
    let drawn = 0
    let whole = 0
    for (let k = 0; k < 24; k++) {
      cam.position.set(mid.x + (k % 5 - 2) * 9, 1.5, mid.z + (k % 3 - 1) * 14)
      cam.rotation.set([0, 0.4, 1.2, -0.3][k % 4]!, k * Math.PI / 12, 0)
      cam.updateMatrixWorld()
      for (const m of sky) {
        m.updateMatrixWorld()
        m.onBeforeRender(null as never, null as never, cam, null as never, null as never, null as never)
        const g = m.geometry
        const pos = g.getAttribute('position')
        const n = g.index!.count / 2
        const from = g.drawRange.start
        const to = from + g.drawRange.count
        expect(to).toBeLessThanOrEqual(n * 2)
        expect(g.drawRange.count).toBeLessThanOrEqual(n)
        if (k % 4 === 0) { drawn += g.drawRange.count; whole += n }
        // Any corner on screen: its triangle is in the run (in one of its two places)
        let missed = 0
        for (let i = 0; i < n; i++) {
          v.fromBufferAttribute(pos, g.index!.getX(i))
          // (The ground's middle lies under the level)
          if (Math.hypot(v.x - mid.x, v.z - mid.z) < 3) continue
          v.project(cam)
          if (v.z > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) continue
          if (!((i >= from && i < to) || (i + n >= from && i + n < to))) missed++
        }
        expect(missed).toBe(0)
      }
    }
    expect(drawn / whole).toBeLessThan(0.55)
    stage.dispose()
  }, 30000)
})
