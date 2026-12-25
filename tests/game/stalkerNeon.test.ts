// @vitest-environment jsdom
// The Glitch Stalker's light: drawn only while there is something to see, its
// grid one draw however many lines, nothing uploaded, over its own floor.
import { describe, expect, it } from 'vitest'
import { Scene, type Mesh, type ShaderMaterial, type Vector4 } from 'three'
import { LASERS, StalkerNeon, type Laser } from '@/game/fx/stalkerNeon'

const DT = 1 / 60
const make = (floor = 0) => {
  const seen: Array<{ y: number }> = []
  const n = new StalkerNeon({ emit: (o: { y: number }) => { seen.push(o) } } as never, floor, 2.1, 0.32, 0.3)
  const scene = new Scene()
  scene.add(n.root)
  const drawn = (): Mesh[] => {
    const out: Mesh[] = []
    n.root.traverseVisible((o) => { if ((o as Mesh).isMesh) out.push(o as Mesh) })
    return out
  }
  return { n, seen, drawn, run: (s: number) => { for (let t = 0; t < s; t += DT) n.update(DT) } }
}
const line = (k: number): Laser => ({ x0: 0, z0: k * 3, x1: 18, z1: k * 3, fireAt: k * 0.22 })

describe('the Glitch Stalker\'s light', () => {
  it('is drawn twice unseen to compile, then not at all until it is needed', () => {
    const { n, drawn } = make()
    expect(n.warming).toBe(true)
    n.update(DT)
    expect(drawn().length).toBeGreaterThan(5)
    n.update(DT)
    expect(n.warming).toBe(false)
    expect(drawn().length).toBe(0)
  })

  it('stands in static, strikes, and it all goes by itself', () => {
    const { n, drawn, run } = make()
    run(0.1)
    n.rift(1, 1, true)
    n.strike(1, 1, 0)
    run(0.1)
    expect(n.rifted).toBe(1)
    expect(n.wave.front).toBeGreaterThan(0)
    expect(n.wave.slashes).toBe(2)
    let tris = 0
    for (const m of drawn()) tris += (m.geometry.index?.count ?? m.geometry.attributes.position!.count) / 3
    expect(tris).toBeLessThan(4000)
    run(3)
    expect(drawn().length).toBe(0)
  })

  it('draws its whole grid at once, lets it burn out, and a stun takes it away at once', () => {
    const { n, drawn, run } = make()
    run(0.1)
    n.lay([0, 1, 2, 3].map(line))
    for (let t = 0; t < 1; t += DT) { n.lasers(t, -1); n.update(DT) }
    expect(drawn().length).toBe(1)
    const u = (drawn()[0]!.material as ShaderMaterial).uniforms
    expect((u.uLine!.value as Vector4[]).filter(l => l.z > 0).length).toBe(4)
    expect((u.uLine!.value as Vector4[]).length).toBe(LASERS)
    for (let t = 0; t < 0.96; t += DT) { n.lasers(1, t); n.update(DT) }
    // The sim is done with it: what it burnt goes on for a moment
    run(0.3)
    expect(n.lit).toBe(true)
    run(1)
    expect(n.lit).toBe(false)
    n.lasers(0.5, -1)
    n.clear()
    expect(drawn().length).toBe(0)
  })

  it('draws the wheel\'s track where it rode, a new one after a blink, and lets it fade', () => {
    const { n, drawn, run } = make()
    run(0.1)
    for (let k = 0; k < 60; k++) { n.track(k * 0.11, 0, 1); n.update(DT) }
    expect(drawn().length).toBe(1)
    const at = ((drawn()[0]!.material as ShaderMaterial).uniforms.uAt!.value as Array<{ x: number; y: number; z: number }>)
    expect(at[0]!.x).toBeCloseTo(59 * 0.11, 5)
    for (let k = 1; k < 12; k++) expect(at[k]!.x).toBeLessThan(at[k - 1]!.x)
    n.track(40, 40, 0)
    for (const q of at) expect([q.x, q.y, q.z]).toEqual([40, 40, 0])
    run(2)
    expect(n.tracked).toBe(0)
    expect(drawn().length).toBe(0)
  })

  it('lies over the floor of its own room', () => {
    const { n, seen, run } = make(6)
    run(0.1)
    expect(n.root.position.y).toBe(6)
    n.strike(0, 0, 0)
    run(0.2)
    expect(seen.length).toBeGreaterThan(0)
    for (const s of seen) expect(s.y).toBeGreaterThan(6)
  })
})
