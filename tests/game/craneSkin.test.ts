// The room crane as one skinned mesh and its outline (2026-12-21: two draw
// calls instead of ten): its moving parts are bones, and every vertex follows
// its own part rigidly as the bridge rolls, the trolley runs and the hook
// drops.

import { describe, expect, it } from 'vitest'
import { Mesh, SkinnedMesh, Vector3 } from 'three'
import { buildGantryCrane } from '@/game/models/gantryCrane'

const skinned = (root: import('three').Object3D): SkinnedMesh[] => {
  const out: SkinnedMesh[] = []
  root.traverse(o => { if ((o as SkinnedMesh).isSkinnedMesh) out.push(o as SkinnedMesh) })
  return out
}

/** Vertex i of a skinned mesh where it is drawn now, in world space. */
const drawnAt = (m: SkinnedMesh, i: number): Vector3 => {
  m.parent!.updateMatrixWorld(true)
  m.skeleton.update()
  const v = new Vector3().fromBufferAttribute(m.geometry.attributes.position as never, i)
  m.applyBoneTransform(i, v)
  return v.applyMatrix4(m.matrixWorld)
}

describe('the room crane, skinned', () => {
  it('draws as one body and one outline (plus its beacon), the cable without an outline', () => {
    const c = buildGantryCrane(9, 6, 'none', { minus: [-3, 3], plus: [-3, 3] })
    const sk = skinned(c.root)
    expect(sk.length).toBe(2)
    let plain = 0
    c.root.traverse(o => { if ((o as Mesh).isMesh && !(o as SkinnedMesh).isSkinnedMesh) plain++ })
    expect(plain).toBe(1)
    const [body, line] = sk[0]!.renderOrder === -1 ? [sk[1]!, sk[0]!] : [sk[0]!, sk[1]!]
    expect(line.geometry.index!.count).toBeLessThan(body.geometry.index!.count)
    expect(line.geometry.attributes.position).toBe(body.geometry.attributes.position)
  })

  it('every part follows its bone: rails stay, the bridge rolls, the trolley runs, the hook drops with its tip', () => {
    const c = buildGantryCrane(9, 6, 'none')
    c.root.position.set(20, 5, -7)
    c.root.rotation.y = -Math.PI / 2
    c.root.updateMatrixWorld(true)
    const body = skinned(c.root).find(m => m.renderOrder !== -1)!
    const idx = body.geometry.attributes.skinIndex!
    const firstOf = (bone: number): number => { for (let i = 0; i < idx.count; i++) if (idx.getX(i) === bone) return i; return -1 }
    const rail = firstOf(0), bridge = firstOf(1), hook = firstOf(4)
    const tip = (): Vector3 => { c.root.updateMatrixWorld(true); return c.hookTip.getWorldPosition(new Vector3()) }
    const r0 = drawnAt(body, rail), b0 = drawnAt(body, bridge)
    const hookOff = drawnAt(body, hook).sub(tip())
    c.at(2, 1.2)
    c.setDrop(3.5)
    // Rails: unmoved. Bridge: 2 m along the rails (the root's local x, turned
    // onto world z here). Hook: still the same offset from the tip it carries.
    expect(drawnAt(body, rail).distanceTo(r0)).toBeLessThan(1e-4)
    const db = drawnAt(body, bridge).sub(b0)
    expect(db.length()).toBeCloseTo(2, 3)
    expect(Math.abs(db.z)).toBeCloseTo(2, 3)
    expect(drawnAt(body, hook).sub(tip()).distanceTo(hookOff)).toBeLessThan(1e-4)
    expect(tip().y).toBeLessThan(5 + 0.9 - 3.5 + 0.01)
  })
})
