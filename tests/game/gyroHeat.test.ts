// @vitest-environment jsdom
// The Saw Gyro's heat: drawn only while there is something to see, all its
// ways one draw, what the shader draws where the sim runs it.
import { describe, expect, it } from 'vitest'
import { Scene, type Mesh, type ShaderMaterial, type Vector4 } from 'three'
import { GyroHeat, halfEllipse, straight, wayAt } from '@/game/fx/gyroHeat'
import { FloorTrack } from '@/game/fx/floorTrack'

const DT = 1 / 60
const make = (floor = 0) => {
  const h = new GyroHeat(floor)
  new Scene().add(h.root)
  const drawn = (): Mesh[] => {
    const out: Mesh[] = []
    h.root.traverseVisible((o) => { if ((o as Mesh).isMesh) out.push(o as Mesh) })
    return out
  }
  return { h, drawn, run: (s: number) => { for (let t = 0; t < s; t += DT) h.update(DT) } }
}

describe('a way over the floor', () => {
  it('runs from its start to its end, an ellipse\'s half round one side', () => {
    const w = halfEllipse(1, 2, 7, 2, 2)
    expect(wayAt(w, 0)).toEqual([expect.closeTo(1), expect.closeTo(2)])
    expect(wayAt(w, 1)).toEqual([expect.closeTo(7), expect.closeTo(2)])
    expect(wayAt(w, 0.5)).toEqual([expect.closeTo(4), expect.closeTo(4)])
    // Every point of it on the ellipse
    for (const s of [0.1, 0.3, 0.8]) {
      const [x, z] = wayAt(w, s)
      expect(((x - 4) / 3) ** 2 + ((z - 2) / 2) ** 2).toBeCloseTo(1)
    }
    let long = 0
    for (let k = 0; k < 400; k++) long += Math.hypot(wayAt(w, (k + 1) / 400)[0] - wayAt(w, k / 400)[0], wayAt(w, (k + 1) / 400)[1] - wayAt(w, k / 400)[1])
    expect(w.len).toBeCloseTo(long, 1)
    expect(wayAt(straight(0, 0, 0, 8), 0.25)).toEqual([expect.closeTo(0), expect.closeTo(2)])
  })
})

describe('the Saw Gyro\'s heat', () => {
  it('is drawn twice unseen to compile, then not at all until it is needed', () => {
    const { h, drawn } = make()
    expect(h.warming).toBe(true)
    h.update(DT)
    expect(drawn().length).toBe(5)
    h.update(DT)
    expect(h.warming).toBe(false)
    expect(drawn().length).toBe(0)
  })

  it('draws three ways at once; unsaid they go, a cut cools first', () => {
    const { h, drawn, run } = make()
    run(0.1)
    for (let t = 0; t < 0.5; t += DT) {
      h.lane(0, straight(0, 0, 0, 8), 0.45, 0.8, t, true)
      h.lane(1, halfEllipse(0, 0, 6, 0, 2), 1, 0.8)
      h.lane(2, straight(3, 0, 3, 8), 0.45, 0.5)
      h.update(DT)
    }
    expect(drawn().length).toBe(1)
    expect(h.lanes).toBe(3)
    run(0.2)
    expect(h.lanes).toBe(1)
    run(1)
    expect(h.lanes).toBe(0)
    expect(drawn().length).toBe(0)
  })

  it('cuts a groove where it runs, that cools; and rings run out and go', () => {
    const { h, drawn, run } = make()
    run(0.1)
    for (let k = 0; k < 60; k++) { h.groove(k * 0.2, 0, 1); h.update(DT) }
    expect(h.grooved).toBeGreaterThan(0.9)
    h.ring(2, 0, 3)
    h.ring(4, 0, 2.2)
    h.ring(6, 0, 2.2)
    expect(h.ringing).toBe(2)
    h.whirl(2, 0, 1)
    expect(h.blowing).toBe(true)
    let tris = 0
    for (const m of drawn()) tris += m.geometry.index!.count / 3
    expect(tris).toBeLessThan(1500)
    h.whirl(2, 0, 0)
    run(2)
    expect(drawn().length).toBe(0)
  })

  it('goes at once when it is stunned, but for what is cut', () => {
    const { h, run } = make()
    run(0.1)
    h.lane(0, straight(0, 0, 0, 8), 0.45, 0.8, 0.5, true)
    h.lane(1, straight(3, 0, 3, 8), 0.45, 0.8)
    h.whirl(0, 0, 1)
    h.clear()
    expect(h.lanes).toBe(1)
    expect(h.blowing).toBe(false)
  })

  it('lies over its own floor, and uploads nothing per frame', () => {
    const { h, drawn, run } = make(3)
    run(0.1)
    expect(h.root.position.y).toBe(3)
    h.lane(0, straight(0, 0, 0, 8), 0.45, 0.8)
    const m = drawn()[0]!
    const was = Object.values(m.geometry.attributes).map(a => (a as { version: number }).version)
    h.lane(0, straight(1, 0, 5, 8), 0.45, 0.8)
    h.update(DT)
    expect(Object.values(m.geometry.attributes).map(a => (a as { version: number }).version)).toEqual(was)
    expect(((m.material as ShaderMaterial).uniforms.uMid!.value as Vector4[])[0]!.x).toBe(3)
  })
})

describe('a track on the floor', () => {
  it('starts anew somewhere else, and is gone when it has gone out', () => {
    const t = new FloorTrack({ points: 12, gap: 0.3, life: 1, half: 0.2 }, 'void main() { gl_FragColor = vec4(1.0); }')
    for (let k = 0; k < 20; k++) t.say(k * 0.1, 0, 1)
    expect(t.lit).toBe(1)
    t.say(20, 0, 0)
    expect(t.lit).toBe(0)
    t.update(0.1)
    expect(t.mesh.visible).toBe(false)
  })
})
