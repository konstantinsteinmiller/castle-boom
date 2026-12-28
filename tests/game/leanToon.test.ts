import { describe, expect, it, vi } from 'vitest'
import { MeshToonMaterial, ShaderLib, SRGBColorSpace, NoColorSpace, Texture } from 'three'

/**
 * A weak device's toon light (`models/leanToon.ts`): the angles to the lights
 * are worked out per corner, and a flat textured face's whole colour is.
 */
const load = async (weak: boolean, gpu = 'Mali-G52') => {
  vi.resetModules()
  vi.doMock('@/use/deviceProfile', () => ({ deviceClass: () => (weak ? 'weak' : 'normal'), deviceRenderer: () => gpu }))
  return import('@/game/models/leanToon')
}
const source = () => ({ vertexShader: ShaderLib.toon.vertexShader, fragmentShader: ShaderLib.toon.fragmentShader })

describe('the lean toon light', () => {
  it('is for weak devices only', async () => {
    const strong = await load(false)
    expect(strong.toonMaterial({})).not.toBeInstanceOf(strong.LeanToonMaterial)
    const weak = await load(true)
    expect(weak.toonMaterial({})).toBeInstanceOf(weak.LeanToonMaterial)
    expect((weak.toonMaterial({}) as MeshToonMaterial).isMeshToonMaterial).toBe(true)
  })

  it('stays on every copy: the second scene\'s, the doors\' twins', async () => {
    const { toonMaterial, flatToonMaterial } = await load(true)
    for (const m of [toonMaterial({ vertexColors: true }), flatToonMaterial({ map: new Texture() })]) {
      const c = m.clone()
      expect(c.customProgramCacheKey()).toBe(m.customProgramCacheKey())
      expect(c.type).toBe('MeshToonMaterial')
      expect(c.vertexColors).toBe(m.vertexColors)
    }
    expect(toonMaterial({}).customProgramCacheKey()).not.toBe(flatToonMaterial({ map: new Texture() }).customProgramCacheKey())
  })

  it('takes the light loops out of the pixel and puts the angles in the corner (three\'s chunks still match)', async () => {
    const { leanShaders, leanFlatShaders } = await load(true)
    const s = source()
    leanShaders(s)
    expect(s.fragmentShader).not.toMatch(/<lights_fragment|<normal_fragment|normalize/)
    expect(s.vertexShader).toContain('vLean')
    // What a material can still do: glow (the hit flash), fog, a texture.
    for (const c of ['emissive', '<fog_fragment>', '<map_fragment>', '<colorspace_fragment>']) expect(s.fragmentShader).toContain(c)
    const f = source()
    leanFlatShaders(f)
    expect(f.fragmentShader).not.toMatch(/<lights|<colorspace|pow|normalize/)
    expect(f.vertexShader).toContain('vShade')
    // A three.js that drops a chunk must not ship a dark level.
    expect(() => leanShaders({ vertexShader: '', fragmentShader: '' })).toThrow(/no longer has/)
  })

  it('an Intel laptop keeps the light in the pixel for its walls (measured slower there)', async () => {
    const { flatToonMaterial, LeanToonMaterial } = await load(true, 'ANGLE (Intel, Intel(R) UHD Graphics 620)')
    expect(flatToonMaterial({ map: new Texture() })).toBeInstanceOf(LeanToonMaterial)
  })

  it('reads the level\'s texture as stored, and leaves the original alone', async () => {
    const { flatToonMaterial } = await load(true)
    const map = new Texture()
    map.colorSpace = SRGBColorSpace
    const m = flatToonMaterial({ vertexColors: true, map })
    expect(m.map).not.toBe(map)
    expect(m.map!.colorSpace).toBe(NoColorSpace)
    expect(map.colorSpace).toBe(SRGBColorSpace)
  })

  it('multiplying in the screen\'s gamma gives the same colour, to under two steps of 255', () => {
    const toS = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)
    const toL = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    for (let a = 0; a <= 1.2; a += 0.01) {
      for (let t = 40; t <= 255; t += 5) {
        const real = toS(a * toL(t / 255))
        if (real < 12 / 255) continue
        const lean = a ** (1 / 2.4) * (t / 255 + 0.055) - 0.055
        expect(Math.abs(lean - real) * 255).toBeLessThan(2)
      }
    }
  })
})
