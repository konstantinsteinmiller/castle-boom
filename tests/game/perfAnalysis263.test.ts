import { describe, it, expect } from 'vitest'
import { Group, Mesh, BoxGeometry, MeshBasicMaterial, Scene, Bone, Skeleton, SkinnedMesh, Float32BufferAttribute, Uint16BufferAttribute } from 'three'
import { updateVisibleWorld } from '@/game/engine/visibleMatrices'
import { DoubleSide } from 'three'
import { classifyRenderer } from '@/use/deviceProfile'
import { VexHologram, HOLO_FOR } from '@/game/fx/vexHologram'
import { buildDoor } from '@/game/models/props'
import { toonVC, glowVC } from '@/game/models/toon'
import { THEMES } from '@/game/world/themes'
import { setDeviceTier } from '@/game/engine/sceneTier'
import { buildScrapPup, posePup, PUP_WEAK_EVERY } from '@/game/models/scrapPup'

/**
 * #perf-Analysis (2026-12-19, Fit test 2.6.3 at a 39 fps median): the fixes
 * measured on a weak phone profile, pinned so they cannot slide back.
 */
describe('#perf-Analysis 2.6.3', () => {
  it('world matrices: a hidden object is skipped, and is right again the frame it shows', () => {
    const scene = new Scene()
    const parent = new Group()
    const child = new Mesh(new BoxGeometry(), new MeshBasicMaterial())
    child.position.set(0, 1, 0)
    parent.add(child)
    scene.add(parent)
    updateVisibleWorld(scene)
    expect(child.matrixWorld.elements[13]).toBe(1)
    // Hidden, then its parent moves: not updated while hidden…
    parent.visible = false
    parent.position.set(5, 0, 0)
    updateVisibleWorld(scene)
    expect(child.matrixWorld.elements[12]).toBe(0)
    // …and right the frame it shows again.
    parent.visible = true
    updateVisibleWorld(scene)
    expect(child.matrixWorld.elements[12]).toBe(5)
    expect(child.matrixWorld.elements[13]).toBe(1)
    // A child moved while its parent stood still and it was hidden.
    child.visible = false
    child.position.set(0, 3, 0)
    updateVisibleWorld(scene)
    child.visible = true
    updateVisibleWorld(scene)
    expect(child.matrixWorld.elements[13]).toBe(3)
  })

  it('a see-through double-sided material is drawn in one pass (no program look-up per pass)', () => {
    const scene = new Scene()
    const glow = new MeshBasicMaterial({ transparent: true, side: DoubleSide })
    const solid = new MeshBasicMaterial({ side: DoubleSide })
    const hiddenGlow = new MeshBasicMaterial({ transparent: true, side: DoubleSide })
    const hidden = new Mesh(new BoxGeometry(), hiddenGlow)
    hidden.visible = false
    scene.add(new Mesh(new BoxGeometry(), glow), new Mesh(new BoxGeometry(), solid), hidden)
    updateVisibleWorld(scene)
    expect(glow.forceSinglePass).toBe(true)
    expect(solid.forceSinglePass).toBe(false)
    // Set the frame it shows, not before.
    expect(hiddenGlow.forceSinglePass).toBe(false)
    hidden.visible = true
    updateVisibleWorld(scene)
    expect(hiddenGlow.forceSinglePass).toBe(true)
  })

  it('world matrices: a skinned mesh keeps its own update (its bind inverse follows it)', () => {
    const g = new BoxGeometry()
    const n = g.attributes.position!.count
    g.setAttribute('skinIndex', new Uint16BufferAttribute(new Uint16Array(n * 4), 4))
    g.setAttribute('skinWeight', new Float32BufferAttribute(new Float32Array(n * 4).fill(0.25), 4))
    const bone = new Bone()
    const sm = new SkinnedMesh(g, new MeshBasicMaterial())
    sm.add(bone)
    sm.bind(new Skeleton([bone]))
    const scene = new Scene()
    scene.add(sm)
    sm.position.set(2, 0, 0)
    updateVisibleWorld(scene)
    expect(sm.matrixWorld.elements[12]).toBe(2)
    expect(sm.bindMatrixInverse.elements[12]).toBe(-2)
  })

  it('old Mali GPUs (G71, G72, G68) are weak; the G610, G710 and G76 are not', () => {
    for (const g of ['ANGLE (ARM, Mali-G72 MP3, OpenGL ES 3.2)', 'Mali-G71 MP2', 'Mali-G68 MC4', 'Mali-G52 MC2', 'Mali-G57 MC2'])
      expect(classifyRenderer(g), g).toBe('weak')
    for (const g of ['Mali-G610 MC6', 'Mali-G710 MC10', 'Mali-G715', 'Mali-G76 MP10', 'Adreno (TM) 730'])
      expect(classifyRenderer(g), g).toBe('normal')
  })

  it("Vex's hologram is up for HOLO_FOR seconds at most, however long the ship hangs there", () => {
    const scene = new Scene()
    const holo = new VexHologram(scene)
    const ship = new Group()
    scene.add(ship)
    const root = (holo as unknown as { root: Group }).root
    holo.step(0.1, ship, 1, 0, 0, 10)
    expect(root.visible).toBe(true)
    for (let t = 0; t < HOLO_FOR + 1; t += 0.1) holo.step(0.1, ship, 1, 0, 0, 10)
    expect(root.visible).toBe(false)
    holo.dispose()
  })

  it("Vex's hologram on a weak or medium device: a lighter build, no depth pass", () => {
    const count = (t: 'weak' | 'medium' | 'strong') => {
      setDeviceTier(t)
      const holo = new VexHologram(new Scene())
      let tris = 0
      let skinned = 0
      ;(holo as unknown as { root: Group }).root.traverse((o) => {
        const m = o as Mesh
        if (!m.isMesh) return
        if ((m as unknown as SkinnedMesh).isSkinnedMesh) skinned++
        const g = m.geometry
        tris += (g.index ? g.index.count : g.attributes.position!.count) / 3
      })
      holo.dispose()
      return { tris, skinned }
    }
    const strong = count('strong')
    const medium = count('medium')
    const weak = count('weak')
    setDeviceTier(null)
    expect(strong.skinned - medium.skinned).toBe(1)
    expect(weak).toEqual(medium)
    expect(medium.tris).toBeLessThan(strong.tris * 0.6)
  })

  it("a door's sliding halves draw with materials of their own (no program switch against the level's)", () => {
    const d = buildDoor(THEMES.scrapyard, false)
    const mats = new Set<unknown>()
    d.root.traverse((o) => {
      const m = o as Mesh
      if (m.isMesh && m.geometry.morphAttributes.position) mats.add(m.material)
    })
    expect(mats.size).toBeGreaterThan(0)
    expect(mats.has(toonVC())).toBe(false)
    expect(mats.has(glowVC())).toBe(false)
  })

  it("the pup's chains: redrawn only once they have run on, and on a weak device at most 30 times a second", () => {
    for (const tier of ['strong', 'weak'] as const) {
      setDeviceTier(tier)
      const r = buildScrapPup()
      expect(r.every).toBe(tier === 'weak' ? PUP_WEAK_EVERY : 0)
      let draws = 0
      const real = r.setTreads
      r.setTreads = (a, b) => { draws++; real(a, b) }
      // Standing: never redrawn after the first pose.
      for (let i = 0; i <= 60; i++) posePup(r, i / 60, 0, 0, 0)
      expect(draws).toBe(0)
      // Driving a second at 60 Hz.
      for (let i = 61; i <= 120; i++) posePup(r, i / 60, 3, 0, 0)
      if (tier === 'strong') expect(draws).toBe(60)
      else { expect(draws).toBeGreaterThanOrEqual(29); expect(draws).toBeLessThanOrEqual(31) }
      r.dispose()
    }
    setDeviceTier(null)
  })
})
