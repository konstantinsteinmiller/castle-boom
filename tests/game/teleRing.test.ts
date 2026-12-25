import { describe, it, expect } from 'vitest'
import type { Color, Mesh, ShaderMaterial } from 'three'
import { TELE_ORANGE, TELE_RED, TELE_WHITE, makeTeleRing, setTeleRing } from '@/game/fx/markers'

const u = (r: ReturnType<typeof makeTeleRing>) => ((r as Mesh).material as ShaderMaterial).uniforms
const color = (r: ReturnType<typeof makeTeleRing>): string => (u(r).uColor!.value as Color).getHexString()

describe('the tell over an attacking machine', () => {
  it('orange can be blocked, white in the last moment only, red never turns white', () => {
    const r = makeTeleRing()
    expect(r.visible).toBe(false)
    for (let k = 0; k <= 1; k += 0.05) {
      setTeleRing(r, k, false, 0.2, 1)
      expect(color(r), `orange ${k}`).toBe((k >= 0.8 ? TELE_WHITE : TELE_ORANGE).getHexString())
      expect(u(r).uHit!.value >= 0).toBe(k >= 0.8)
      setTeleRing(r, k, true, 0.2, 1)
      expect(color(r), `red ${k}`).toBe(TELE_RED.getHexString())
      expect(u(r).uHit!.value).toBe(-1)
    }
    expect(r.visible).toBe(true)
  })

  it('red has a shape of its own, not only a colour', () => {
    const r = makeTeleRing()
    setTeleRing(r, 0.5, true, 0.2, 1)
    expect(u(r).uRed!.value).toBe(1)
    setTeleRing(r, 0.5, false, 0.2, 1)
    expect(u(r).uRed!.value).toBe(0)
  })

  it('it closes on its mark at the impact, the quad always wide enough for it', () => {
    const r = makeTeleRing()
    let last = Infinity
    for (let k = 0; k <= 1.001; k += 0.1) {
      setTeleRing(r, k, true, 0.2, 1.4)
      const half = u(r).uHalf!.value as number
      expect(half).toBeLessThan(last)
      expect(half).toBeGreaterThan(1 + (1 - Math.min(1, k)) * 1.8 + 0.2)
      last = half
    }
    setTeleRing(r, 7, true, 0.2, 1)
    expect(u(r).uK!.value).toBe(1)
  })
})
