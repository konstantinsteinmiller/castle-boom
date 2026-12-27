// The marks on the floor (`fx/floorTell.ts`, `fx/markers.ts`): every attack
// area in one pen. The outline is the true reach, the mark fills by the time
// the strike lands and stays full while it lasts, a lane lies where it is
// said, and one draw makes one mark.
import { describe, expect, it } from 'vitest'
import { Color, type Mesh, type ShaderMaterial } from 'three'
import { FloorRing, FloorTell } from '@/game/fx/floorTell'
import { FloorMarkers, ShockRings } from '@/game/fx/markers'
import { TELE_ORANGE, TELE_RED } from '@/game/fx/teleRing'
import { runIn } from '@/game/sim/miniBoss/kit'
import type { Room } from '@/game/world/levelGen'

const u = (m: Mesh) => (m.material as ShaderMaterial).uniforms
const shown = (f: FloorMarkers) => f.root.children.filter(c => c.visible) as Mesh[]

describe('a mark on the floor', () => {
  it('says its true reach, with room round it for the ink alone', () => {
    const t = new FloorTell()
    t.disc(1.9)
    expect(u(t.mesh).uShape!.value[0]).toBe(1.9)
    expect(u(t.mesh).uBox!.value[0]).toBeGreaterThan(1.9)
    expect(u(t.mesh).uBox!.value[0]).toBeLessThan(2.05)
    // A cone lies ahead of it (+z), as wide as its far edge; a half circle or more, all round.
    t.cone(6, 0.5)
    expect(u(t.mesh).uBox!.value[0]).toBeCloseTo(6 * Math.sin(0.5), 0)
    expect(u(t.mesh).uBox!.value[1]).toBeGreaterThan(-0.2)
    t.cone(6, 2)
    expect(u(t.mesh).uBox!.value[1]).toBeLessThan(-6)
    // A lane as wide as its wider end.
    t.lane(8, 0.4, 1.2)
    expect(u(t.mesh).uBox!.value[0]).toBeGreaterThan(1.2)
    expect(u(t.mesh).uBox!.value[2]).toBeGreaterThan(8)
  })

  it('is a decal: nothing of it writes depth, and it covers more than it adds (a pale floor)', () => {
    for (const m of [new FloorTell().mesh, new FloorRing().mesh]) {
      expect(m.material.depthWrite).toBe(false)
      expect(m.material.transparent).toBe(true)
      expect(m.material.polygonOffset).toBe(true)
      expect(m.material.premultipliedAlpha || m.material.blendSrc).toBeTruthy()
      expect(m.visible).toBe(false)
    }
  })

  it('marks share one program: no shader is built in a fight', () => {
    const a = new FloorTell().disc(1).mesh.material
    const b = new FloorTell().lane(4, 1).mesh.material
    expect(a.fragmentShader).toBe(b.fragmentShader)
    expect(a.vertexShader).toBe(b.vertexShader)
  })
})

describe('the pool of marks', () => {
  it('a rush\'s lane follows its aim, lies still through the run, and goes with its machine', () => {
    const f = new FloorMarkers()
    const who = {}
    for (let k = 0; k < 6; k++) { f.aim(who, 0, 0, k * 0.1, k / 6, { long: 5 + k, half: 0.8 }); f.update(1 / 60, k / 60) }
    expect(shown(f)).toHaveLength(1)
    const m = shown(f)[0]!
    expect(m.rotation.y).toBeCloseTo(0.5)
    expect(u(m).uShape!.value[0]).toBe(10)
    for (let k = 0; k < 20; k++) { f.keep(who); f.update(1 / 60, 1) }
    expect(m.rotation.y).toBeCloseTo(0.5)
    expect(u(m).uK!.value).toBe(1)
    // Nobody speaks for it any more: gone, softly
    for (let k = 0; k < 8; k++) f.update(1 / 60, 2)
    expect(m.visible).toBe(true)
    for (let k = 0; k < 20; k++) f.update(1 / 60, 2)
    expect(m.visible).toBe(false)
  })

  it('lies on top of a thin plate it reaches (magnet strips hid the Magnet Master\'s)', () => {
    const f = new FloorMarkers()
    f.plate = (x0, z0, x1, z1) => (x1 > 4 && x0 < 6 && z1 > -1 && z0 < 1 ? 0.095 : 0)
    f.lane(0, 0, 8, 0, 0.8, 1)
    f.lane(0, 9, 8, 9, 0.8, 1)
    f.spawn(-6, 0, 2, 1)
    f.spawn(2.5, 0, 2, 1)
    f.update(1 / 60, 0)
    expect(shown(f).map(m => m.position.y > 0.095)).toEqual([true, false, false, true])
    expect(shown(f)[0]!.renderOrder).toBeGreaterThan(shown(f)[1]!.renderOrder)
  })

  it('red says get out, orange says it can be blocked, a dry spot says come here', () => {
    const f = new FloorMarkers()
    f.spawn(0, 0, 1, 1)
    f.spawn(3, 0, 1, 1, null, TELE_ORANGE)
    f.spawn(6, 0, 1, 1, null, new Color('#9dffc2'), { kind: 'safe' })
    expect(shown(f).map(m => u(m).uKind!.value)).toEqual([0, 1, 2])
    expect(u(shown(f)[0]!).uColor!.value.getHex()).toBe(TELE_RED.getHex())
  })

  it('is full when the strike lands, and stays full while it lasts', () => {
    const f = new FloorMarkers()
    f.lane(1, 2, 1, 8, 0.9, 2, null, TELE_RED, { hold: 0.5 })
    const m = shown(f)[0]!
    for (let i = 0; i < 75; i++) f.update(0.01, i * 0.01)
    expect(u(m).uK!.value).toBeCloseTo(0.5, 2)
    for (let i = 0; i < 80; i++) f.update(0.01, i * 0.01)
    expect(u(m).uK!.value).toBe(1)
    expect(m.visible).toBe(true)
    for (let i = 0; i < 50; i++) f.update(0.01, i * 0.01)
    expect(f.live).toBe(0)
    expect(m.visible).toBe(false)
  })

  it('a lane starts where it is said and runs to its end, at the floor half way down', () => {
    const f = new FloorMarkers()
    f.floorY = (x) => (x > 4 ? 3 : -40)
    f.lane(2, 1, 8, 1, 0.5, 1)
    const m = shown(f)[0]!
    expect([m.position.x, m.position.z]).toEqual([2, 1])
    expect(m.position.y).toBeCloseTo(3.03, 5)
    // +z turned by its yaw points down the lane.
    expect(Math.sin(m.rotation.y)).toBeCloseTo(1, 5)
    expect(u(m).uShape!.value[0]).toBeCloseTo(6, 5)
  })

  it('ten lanes and discs are ten draws, and are used again', () => {
    const f = new FloorMarkers()
    for (let k = 0; k < 5; k++) { f.spawn(k, 0, 1, 0.5); f.lane(k, 0, k, 5, 0.4, 0.5) }
    expect(shown(f)).toHaveLength(10)
    f.update(1, 1)
    const n = f.root.children.length
    for (let k = 0; k < 10; k++) f.spawn(k, 0, 1, 0.5)
    expect(f.root.children).toHaveLength(n)
  })
})

describe('a ring that hurts', () => {
  it('is drawn where it is: its front runs out at the pace said', () => {
    const s = new ShockRings()
    s.spawnLinear(0, 0, 6, 12, '#ff5a3a')
    for (let i = 0; i < 50; i++) s.update(0.02)
    const m = s.root.children[0] as Mesh
    expect(u(m).uR!.value).toBeCloseTo(6, 5)
    expect(u(m).uHazard!.value).toBe(1)
    s.spawn(0, 0, 0, 2, '#ffffff')
    expect(u(s.root.children[1] as Mesh).uHazard!.value).toBe(0)
  })
})

describe('a lane in a room', () => {
  const room = { x0: 0, z0: 0, w: 5, h: 5 } as Room // 15 m a side
  it('ends at the wall, or where the move does', () => {
    expect(runIn(room, 7.5, 7.5, 1, 0, 3, 0.5)).toBe(3)
    const far = runIn(room, 7.5, 7.5, 1, 0, 30, 0.5)
    expect(far).toBeGreaterThan(5)
    expect(far).toBeLessThanOrEqual(7.01)
    expect(runIn(room, 7.5, 7.5, Math.SQRT1_2, Math.SQRT1_2, 30, 0.5)).toBeCloseTo(far * Math.SQRT2, 5)
  })
})
