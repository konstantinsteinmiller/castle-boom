// @vitest-environment jsdom
// The valley's city (`models/diorama.ts`), cut from flat faces: what it may
// cost, and that every debrief hologram floats clear of what stands under it
// (owner, 2026-12-25: each of them stood in a tower).
import { describe, expect, it } from 'vitest'
import { Mesh, Vector3, type InstancedMesh } from 'three'
import { buildDiorama, disposeDiorama } from '@/game/models/diorama'
import { bar, block, column, crag, cupola, gem, hoop, windows, type Part } from '@/game/models/cityKit'
import { SECTORS } from '@/game/data/regions'

const count = (d: ReturnType<typeof buildDiorama>): number => {
  let n = 0
  d.root.traverse((o) => {
    const m = o as InstancedMesh
    if (m.isMesh) n += (m.geometry.index?.count ?? m.geometry.getAttribute('position').count) / 3 * (m.isInstancedMesh ? m.count : 1)
  })
  return n
}

describe('the city from above', () => {
  // It was 183k, 118k and 75k of rounded boxes and spheres.
  it('keeps to its triangles', () => {
    for (const [o, most] of [[{}, 60e3], [{ low: true }, 35e3], [{ holo: true }, 30e3]] as const) {
      const d = buildDiorama(o)
      expect(count(d), JSON.stringify(o)).toBeLessThan(most)
      disposeDiorama(d)
    }
  })

  it('nothing in a sector stands higher than it says, so a hologram over it is clear', () => {
    for (const o of [{}, { low: true }]) {
      const d = buildDiorama(o)
      d.root.updateMatrixWorld(true)
      const v = new Vector3()
      for (const s of SECTORS) {
        const at = d.sectorPos(s.id)
        const top = d.sectorTop(s.id)
        expect(top, s.id).toBeGreaterThan(1.5)
        let high = 0
        d.root.traverse((q) => {
          const m = q as Mesh
          // (Not the airships, that drift about their docks, nor the signal's rings)
          if (!m.isMesh || m.parent !== d.root || (m.material as { transparent: boolean }).transparent) return
          const p = m.geometry.getAttribute('position')
          for (let k = 0; k < p.count; k++) {
            v.fromBufferAttribute(p, k).applyMatrix4(m.matrixWorld)
            if (Math.hypot(v.x - at.x, v.z - at.z) < 1.1) high = Math.max(high, v.y)
          }
        })
        // (The debrief floats him 0.75 m over it; the Spire's own tip lamp is 0.4 tall)
        expect(high, s.id).toBeLessThan(top + 0.5)
      }
      disposeDiorama(d)
    }
  })

  it('its parts are closed and face outwards', () => {
    const out = (p: Part, cx: number, cy: number, cz: number): void => {
      for (let k = 0; k < p.idx.length; k += 3) {
        const [a, b, c] = [0, 1, 2].map(q => new Vector3().fromArray(p.pos, p.idx[k + q]! * 3)) as [Vector3, Vector3, Vector3]
        const n = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a))
        if (n.length() < 1e-9) continue
        expect(n.dot(a.clone().add(b).add(c).divideScalar(3).sub(new Vector3(cx, cy, cz)))).toBeGreaterThan(-1e-6)
      }
    }
    out(block(1, 2, 1, 0.7, 0.2), 0, 1, 0)
    out(windows(1, 2, 1, 3), 0, 1, 0)
    out(column(8, 1, 0.5, 2), 0, 1, 0)
    out(column(5, 1, 0, 2), 0, 0.5, 0)
    out(cupola(10, 3, 1), 0, 0.2, 0)
    out(gem(0.3), 0, 0, 0)
    // (Rock has hollows, but nowhere hangs over)
    for (let seed = 0; seed < 80; seed++) {
      const p = crag(seed, 2, 3, 6 + seed % 4)
      for (let k = 1; k < p.nor.length; k += 3) expect(p.nor[k]).toBeGreaterThan(0)
    }
    out(bar([0, 0, 0], [0, 3, 0], 0.2), 0, 1.5, 0)
    out(bar([0, 0, 0], [2, 1, 1], 0.2), 1, 0.5, 0.5)
    expect(hoop(8, 1, 0.1, 0.1).idx.length / 3).toBe(48)
  })
})
