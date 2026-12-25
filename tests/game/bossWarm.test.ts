// The boss on the graphics card before his door opens (src/game/sim/bossWarm.ts),
// and kept there: a cameo's or a portrait's rig must not free the geometry it
// shares with him (`dropGeometry`).
import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { BoxGeometry, Group, HemisphereLight, Mesh, PerspectiveCamera, Scene, type WebGLRenderer } from 'three'
import { compileAhead } from '@/game/engine/compileAhead'
import { ShockRings } from '@/game/fx/markers'
import { bossDrawables, drawAlone } from '@/game/sim/bossWarm'
import { buildSculptedRig, parseSculpt } from '@/game/models/sculpted'
import { dropGeometry } from '@/game/models/kit'
import { buildBossRig } from '@/game/models/bosses'

const sculpt = () => {
  const b = readFileSync('src/assets/models/blaze-master.bin')
  return parseSculpt(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)
}

describe('a sculpt is shared', () => {
  it('a rig that is done with leaves the sculpt, and frees what is its own', () => {
    const d = sculpt()
    const gone: string[] = []
    d.body.addEventListener('dispose', () => gone.push('body'))
    d.hull.addEventListener('dispose', () => gone.push('hull'))
    const cameo = buildSculptedRig(d)
    const crate = new Mesh(new BoxGeometry())
    crate.geometry.addEventListener('dispose', () => gone.push('crate'))
    cameo.root.add(crate)
    dropGeometry(cameo.root)
    expect(gone).toEqual(['crate'])
  })

  it('a boss drawn in code is freed whole', () => {
    const rig = buildBossRig('blazeMaster')
    const gone = vi.fn()
    rig.mesh.geometry.addEventListener('dispose', gone)
    dropGeometry(rig.root)
    expect(gone).toHaveBeenCalled()
  })
})

describe('drawn once off screen', () => {
  const stage = () => {
    const scene = new Scene()
    const sun = new HemisphereLight()
    const boss = new Group()
    const body = new Mesh(new BoxGeometry(1, 1, 1, 9, 9, 9))
    const blade = new Mesh(new BoxGeometry())
    body.add(blade)
    boss.add(body)
    boss.visible = false
    blade.visible = false
    const room = new Mesh(new BoxGeometry())
    scene.add(sun, boss, room)
    return { scene, sun, boss, body, blade, room }
  }

  it('each geometry once, the biggest first', () => {
    const { boss, body, blade } = stage()
    const twin = new Mesh(blade.geometry)
    boss.add(twin)
    expect(bossDrawables([boss, null, undefined])).toEqual([body, blade])
  })

  it('only the one asked for is seen, under the lights, and every flag comes back', () => {
    const { scene, sun, boss, body, blade, room } = stage()
    blade.layers.mask = 0
    const cam = new PerspectiveCamera()
    const seen = (): Mesh[] => {
      const out: Mesh[] = []
      scene.traverseVisible((o) => { if ((o as Mesh).isMesh && o.layers.test(cam.layers)) out.push(o as Mesh) })
      return out
    }
    for (const o of [body, blade]) {
      let during: Mesh[] = []
      expect(drawAlone(scene, o, cam, () => { during = seen(); expect(sun.visible).toBe(true); expect(o.frustumCulled).toBe(false) })).toBe(true)
      expect(during).toEqual([o])
    }
    expect([boss.visible, body.visible, blade.visible, room.visible]).toEqual([false, true, false, true])
    expect([body.layers.mask, blade.layers.mask, room.layers.mask]).toEqual([1, 0, 1])
    expect(body.frustumCulled).toBe(true)
  })

  it('puts them back when the draw throws, and skips what has left the scene', () => {
    const { scene, boss, body, room } = stage()
    const cam = new PerspectiveCamera()
    expect(() => drawAlone(scene, body, cam, () => { throw new Error('lost') })).toThrow('lost')
    expect([boss.visible, room.visible]).toEqual([false, true])
    boss.removeFromParent()
    const draw = vi.fn()
    expect(drawAlone(scene, body, cam, draw)).toBe(false)
    expect(draw).not.toHaveBeenCalled()
  })
})

describe('shaders before something new is seen', () => {
  const renderer = (target: unknown = null) => {
    const list: Array<{ isReady: () => boolean; getUniforms: ReturnType<typeof vi.fn> }> = [{ isReady: () => true, getUniforms: vi.fn() }]
    const compile = vi.fn(() => { for (let i = 0; i < 2; i++) { let n = 0; list.push({ isReady: () => ++n > 2, getUniforms: vi.fn() }) } })
    return { r: { info: { programs: list }, compile, getRenderTarget: () => target } as unknown as WebGLRenderer, list, compile }
  }
  const frames = () => vi.stubGlobal('requestAnimationFrame', (f: () => void) => setTimeout(f, 0))

  it('links them, waits for the driver, and pays the first use of the new ones only', async () => {
    frames()
    const { r, list } = renderer()
    expect(await compileAhead(r, new Group(), new PerspectiveCamera(), new Scene())).toBe(2)
    expect(list.map(p => p.getUniforms.mock.calls.length)).toEqual([0, 1, 1])
    vi.unstubAllGlobals()
  })

  it('does nothing inside an off-screen draw (it would link the wrong variant), and stops with the mission', async () => {
    frames()
    const off = renderer({})
    expect(await compileAhead(off.r, new Group(), new PerspectiveCamera(), new Scene())).toBe(0)
    expect(off.compile).not.toHaveBeenCalled()
    const gone = renderer()
    await compileAhead(gone.r, new Group(), new PerspectiveCamera(), new Scene(), () => true)
    expect(gone.list.every(p => !p.getUniforms.mock.calls.length)).toBe(true)
    vi.unstubAllGlobals()
  })

  it('a ring is in the scene from the start, unseen, and the first one spawned is that one', () => {
    const rings = new ShockRings()
    expect(rings.root.children.map(c => c.visible)).toEqual([false])
    rings.spawn(0, 0, 0, 1, '#fff')
    expect(rings.root.children.map(c => c.visible)).toEqual([true])
    rings.spawn(0, 0, 0, 1, '#fff')
    expect(rings.root.children).toHaveLength(2)
  })
})
