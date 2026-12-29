import { describe, expect, it } from 'vitest'
import { Color, Mesh, type BufferAttribute, type ShaderMaterial, type Vector3 } from 'three'
import { BANK_MOST } from '@/game/fx/flameCone'
import { buildVents, FIRE_LOOK, type VentAt } from '@/game/models/stageProps/vents'
import { generateStage } from '@/game/world/stages'
import { THEMES } from '@/game/world/themes'

// The Blaze Master's room drew every fire jet by itself, three to five draws
// each (owner, 2026-12-29): a room's jets are one bank of four draws.
const AT: VentAt[] = [{ x: 3, y: 1, z: 6, dx: 1, dz: 0 }, { x: 24, y: 1, z: 9, dx: -1, dz: 0 }, { x: 12, y: 0, z: 12, dx: 0, dz: 0 }, { x: 15, y: 1, z: 3, dx: 0, dz: 1 }]

describe('a room of fire vents', () => {
  it('is four draws, and each jet and lamp its own', () => {
    const b = buildVents(THEMES.blaze, FIRE_LOOK, null as never, AT)
    const meshes: Mesh[] = []
    b.root.traverse(o => { if (o instanceof Mesh) meshes.push(o) })
    expect(meshes).toHaveLength(4)
    const fire = meshes.find(m => (m.material as ShaderMaterial).uniforms?.uBurn)!
    const burn = (fire.material as ShaderMaterial).uniforms.uBurn!.value as Vector3[]
    b.tick(0)
    expect(fire.visible).toBe(false)
    b.vents[2]!.fire(1)
    b.tick(1)
    expect(fire.visible).toBe(true)
    expect(burn.map(v => v.x).slice(0, 4)).toEqual([0, 0, 1, 0])

    // Every flame's corners lie along its own jet, from its mouth on
    const [pos, root, axis, which] = ['position', 'aRoot', 'aAxis', 'aFlame'].map(n => fire.geometry.getAttribute(n) as BufferAttribute) as [BufferAttribute, BufferAttribute, BufferAttribute, BufferAttribute]
    const far = AT.map(() => 0)
    for (let i = 0; i < pos.count; i++) {
      const k = which.getX(i)
      const v = AT[k]!
      const up = (pos.getX(i) - root.getX(i)) * axis.getX(i) + (pos.getY(i) - root.getY(i)) * axis.getY(i) + (pos.getZ(i) - root.getZ(i)) * axis.getZ(i)
      expect(up).toBeGreaterThan(-1e-4)
      expect([axis.getX(i), axis.getZ(i)]).toEqual([v.dx, v.dz])
      far[k] = Math.max(far[k]!, up)
    }
    for (const d of far) expect(d).toBeGreaterThan(3)

    const lamps = meshes.find(m => m !== fire && !(m.material as ShaderMaterial).uniforms && m.geometry.getAttribute('position').count < 400)!
    const tint = lamps.geometry.getAttribute('color') as BufferAttribute
    b.vents[1]!.lamp(new Color(1, 0, 0))
    let red = 0
    for (let i = 0; i < tint.count; i++) if (tint.getX(i) === 1 && tint.getY(i) === 0) red++
    expect(red).toBeGreaterThan(0)
    expect(red).toBeLessThan(tint.count / 2)
  })

  it('holds every room of every level', () => {
    for (const s of ['blaze', 'fortress'] as const) {
      const by = new Map<number, number>()
      for (const v of generateStage(s, 1).terrain?.vents ?? []) if (v.kind === 'fire') by.set(v.room, (by.get(v.room) ?? 0) + 1)
      expect(by.size).toBeGreaterThan(0)
      for (const n of by.values()) expect(n).toBeLessThanOrEqual(BANK_MOST)
    }
  })
})
