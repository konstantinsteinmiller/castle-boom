// Every plain door in four draw calls (2026-12-21): one skinned body, its
// outline and its glow, and one mesh of lamps, for all of them. Each door
// still opens, judders, colours its lamp and hides with its rooms.

import { describe, expect, it } from 'vitest'
import { Color, Group, Mesh, SkinnedMesh, Vector3, type Object3D } from 'three'
import { buildDoor, DOOR_PART } from '@/game/models/props'
import { batchDoors } from '@/game/models/doorBatch'
import { THEMES } from '@/game/world/themes'

const place = (x: number, z: number, turn: boolean) => {
  const d = buildDoor(THEMES.scrapyard, false)
  d.root.position.set(x, 0, z)
  d.root.rotation.y = turn ? Math.PI / 2 : 0
  return d
}

/** Vertex i of a skinned mesh where it is drawn now. */
const drawnAt = (scene: Object3D, m: SkinnedMesh, i: number): Vector3 => {
  scene.updateMatrixWorld(true)
  m.skeleton.update()
  const v = new Vector3().fromBufferAttribute(m.geometry.attributes.position as never, i)
  return m.applyBoneTransform(i, v)
}

describe('the batched doors', () => {
  it('draws every plain door in four meshes, leaves a door in its own livery alone, and keeps each door where it stood', () => {
    const scene = new Group()
    const doors = [place(3, 0, false), place(12, 9, true), place(-6, 4, false)]
    // A training door (its own livery and beacons) keeps its own meshes.
    const boss = buildDoor(THEMES.scrapyard, false, 1, false, true)
    for (const d of [...doors, boss]) scene.add(d.root)
    // Each door's halves where they stand: the toon body's indexed vertices.
    const before = doors.map(d => {
      d.root.updateMatrixWorld(true)
      const m = d.panels[0]!.children.find(c => ((c as Mesh).material as { isMeshToonMaterial?: boolean })?.isMeshToonMaterial) as Mesh
      const g = m.geometry
      const c = new Vector3()
      for (let k = 0; k < g.index!.count; k++) c.add(new Vector3().fromBufferAttribute(g.attributes.position as never, g.index!.getX(k)).applyMatrix4(m.matrixWorld))
      return c.divideScalar(g.index!.count)
    })
    const batch = batchDoors([...doors, boss])!
    scene.add(batch.root)
    const meshes = batch.root.children as Mesh[]
    expect(meshes.length).toBe(4)
    expect(meshes.filter(m => (m as SkinnedMesh).isSkinnedMesh).length).toBe(3)
    // The plain doors' halves and lamps left their own groups; the training door kept its.
    for (const d of doors) {
      let own = 0
      d.root.traverse(o => { if ((o as Mesh).isMesh) own++ })
      expect(own).toBe(0)
    }
    let bossOwn = 0
    boss.root.traverse(o => { if ((o as Mesh).isMesh) bossOwn++ })
    expect(bossOwn).toBeGreaterThan(0)
    // What door n draws stands where its halves stood.
    const body = meshes.find(m => (m as SkinnedMesh).isSkinnedMesh && m.renderOrder === 0 && (m.material as { isMeshToonMaterial?: boolean }).isMeshToonMaterial) as SkinnedMesh
    doors.forEach((_, n) => {
      doors.forEach((d, k) => { d.root.visible = k === n })
      batch.sync()
      const g = body.geometry
      const c = new Vector3()
      for (let k = 0; k < g.drawRange.count; k++) c.add(drawnAt(scene, body, g.index!.getX(k)))
      c.divideScalar(g.drawRange.count)
      expect(c.distanceTo(before[n]!), `door ${n}`).toBeLessThan(1e-3)
      // Culled by the shown door's bounds alone: around it, not around the others.
      for (const m of meshes) {
        const b = (m as SkinnedMesh).isSkinnedMesh ? (m as SkinnedMesh).boundingSphere! : m.geometry.boundingSphere!
        expect(m.frustumCulled).toBe(true)
        // (the lamps' bounds hold the lamp above the door, not its halves)
        const at = (m as SkinnedMesh).isSkinnedMesh ? before[n]! : b.center
        expect(b.center.distanceTo(before[n]!)).toBeLessThan(3)
        expect(b.containsPoint(at)).toBe(true)
        before.forEach((p, k) => { if (k !== n) expect(b.containsPoint(p), `door ${k} in door ${n}'s bounds`).toBe(false) })
      }
    })
    doors.forEach(d => { d.root.visible = false })
    batch.sync()
    for (const m of meshes) expect(m.geometry.drawRange.count).toBe(0)
    // Nothing shown: bounds no camera can see.
    expect((meshes[0] as SkinnedMesh).boundingSphere!.center.y).toBeLessThan(-1e5)
  })

  it('parts, lifts and squashes each door on its own, and colours its own lamp', () => {
    const scene = new Group()
    const doors = [place(0, 0, false), place(9, 0, true)]
    for (const d of doors) scene.add(d.root)
    const batch = batchDoors(doors)!
    scene.add(batch.root)
    const body = batch.root.children.find(m => (m as SkinnedMesh).isSkinnedMesh && m.renderOrder === 0 && ((m as Mesh).material as { isMeshToonMaterial?: boolean }).isMeshToonMaterial) as SkinnedMesh
    const si = body.geometry.attributes.skinIndex!
    const of = (bone: number): number => { for (let i = 0; i < si.count; i++) if (si.getX(i) === bone) return i; return -1 }
    const left0 = drawnAt(scene, body, of(0)), right0 = drawnAt(scene, body, of(1)), other0 = drawnAt(scene, body, of(2))
    doors[0]!.part(1)
    expect(drawnAt(scene, body, of(0)).x - left0.x).toBeCloseTo(-DOOR_PART, 4)
    expect(drawnAt(scene, body, of(1)).x - right0.x).toBeCloseTo(DOOR_PART, 4)
    // The other door has not moved.
    expect(drawnAt(scene, body, of(2)).distanceTo(other0)).toBeLessThan(1e-5)
    // The opening pose: the panels group lifted (and squashed) carries its halves.
    const pn = doors[0]!.panels[0]!
    pn.position.y = 2
    pn.scale.y = 0.5
    const lifted = drawnAt(scene, body, of(0))
    // (the door stands at y 0: its group's pose maps y to 2 + 0.5 y)
    expect(lifted.y).toBeCloseTo(2 + 0.5 * left0.y, 4)
    // Lamps: door 1 turns cyan, door 0 stays as it was.
    const lamps = batch.root.children.find(m => !(m as SkinnedMesh).isSkinnedMesh) as Mesh
    const col = lamps.geometry.attributes.color!
    const c0 = [col.getX(0), col.getY(0), col.getZ(0)]
    doors[1]!.lampMat.color.set('#00ffff')
    batch.sync()
    const cyan = new Color('#00ffff')
    const last = col.count - 1
    expect([col.getX(last), col.getY(last), col.getZ(last)]).toEqual([cyan.r, cyan.g, cyan.b])
    expect([col.getX(0), col.getY(0), col.getZ(0)]).toEqual(c0)
  })
})

describe('a door whose halves still morph (challenge and training doors, the legacy arm)', () => {
  it('slides its halves aside by DOOR_PART, never pulls them toward the floor', () => {
    for (const d of [buildDoor(THEMES.scrapyard, false), buildDoor(THEMES.scrapyard, false, 1, false, true)]) {
      d.panels[0]!.traverse(o => {
        const m = o as Mesh
        if (!m.isMesh || !m.geometry.morphAttributes.position) return
        expect(m.geometry.morphTargetsRelative).toBe(true)
      })
    }
  })
})
