// @vitest-environment jsdom
// The Sentinel Prototype's fire: drawn only while there is something to see,
// each kind one draw, the arc and the beam where the sim has them.
import { describe, expect, it } from 'vitest'
import { Scene, Vector3, type Mesh, type ShaderMaterial, type Vector4 } from 'three'
import { BREAKS, CRATERS, SentinelFire } from '@/game/fx/sentinelFire'

const DT = 1 / 60
const make = (floor = 0) => {
  const f = new SentinelFire(floor)
  new Scene().add(f.root)
  const drawn = (): Mesh[] => {
    const out: Mesh[] = []
    f.root.traverseVisible((o) => { if ((o as Mesh).isMesh) out.push(o as Mesh) })
    return out
  }
  const run = (s: number, each?: () => void): void => { for (let t = 0; t < s; t += DT) { each?.(); f.update(DT) } }
  return { f, drawn, run }
}

describe('the Sentinel\'s fire', () => {
  it('is drawn twice unseen to compile, then not at all until it is needed', () => {
    const { f, drawn } = make()
    f.update(DT)
    expect(f.warming).toBe(true)
    expect(drawn()).toHaveLength(5)
    f.update(DT)
    expect(f.warming).toBe(false)
    expect(drawn()).toHaveLength(0)
  })

  it('points the beam from its eye to the floor where it strikes, and burns a line there that cools', () => {
    const { f, drawn, run } = make(2)
    run(0.1)
    let a = 0
    run(0.5, () => { a += 0.03; f.ray(5, 3.9, 5, 5 + Math.sin(a) * 9, 5 + Math.cos(a) * 9) })
    expect(f.lit.ray).toBe(true)
    expect(f.lit.burn).toBeGreaterThan(0.9)
    f.root.updateMatrixWorld(true)
    const beam = drawn().find(m => m.renderOrder === 7)!
    const long = (beam.material as ShaderMaterial).uniforms.uLong!.value as number
    const end = beam.localToWorld(new Vector3(0, 0, long))
    expect(end.x).toBeCloseTo(5 + Math.sin(a) * 9, 3)
    expect(end.y).toBeCloseTo(2.05, 3)
    expect(end.z).toBeCloseTo(5 + Math.cos(a) * 9, 3)
    // Off: gone at once, the line glows on for a while
    run(0.3)
    expect(f.lit.ray).toBe(false)
    expect(f.lit.burn).toBeGreaterThan(0)
    run(2)
    expect(drawn()).toHaveLength(0)
  })

  it('keeps the arc while it is said, and lets go of it', () => {
    const { f, drawn, run } = make()
    run(0.1)
    f.arc(3, 4, 0.5, -2.1, 11, 0.8, 0.5)
    expect(drawn()).toHaveLength(1)
    expect(drawn()[0]!.position.toArray()).toEqual([3, 0, 4])
    f.clear()
    expect(drawn()).toHaveLength(0)
  })

  it('takes a whole barrage\'s craters and three breaking shields in two draws, all gone by themselves', () => {
    const { f, drawn, run } = make()
    run(0.1)
    for (let k = 0; k < CRATERS + 3; k++) f.crater(k, 0)
    for (let k = 0; k < BREAKS; k++) f.splinter(0, 1, 0, k)
    expect(f.lit.craters).toBe(CRATERS)
    expect(f.lit.splinters).toBe(BREAKS)
    expect(drawn()).toHaveLength(2)
    // (The oldest ones give way)
    const holes = (drawn().find(m => m.renderOrder === 1)!.material as ShaderMaterial).uniforms.uHole!.value as Vector4[]
    expect(holes.map(h => h.x).sort((a, b) => a - b)[0]).toBe(3)
    run(1.5)
    expect(f.lit.splinters).toBe(0)
    run(3)
    expect(drawn()).toHaveLength(0)
  })
})
