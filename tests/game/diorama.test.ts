// The valley model behind the intro and the endings (models/diorama.ts).
// (Owner, 2026-12-26) "there are several skyscrapers clipping through the
// mountains": more than half of the outer ones stood in a hill or a peak.
import { describe, expect, it, vi } from 'vitest'
import { Raycaster, Vector3 } from 'three'
import { buildDiorama } from '@/game/models/diorama'

vi.mock('@/game/world/textures', async (orig) => {
  const { Texture } = await import('three')
  return { ...(await orig<object>()), glowTexture: () => new Texture(), ringTexture: () => new Texture() }
})

describe('the skyscrapers round the valley', () => {
  it.each([[false, 84], [true, 32]])('stand on flat ground, none in a mountain (low %s)', (low, n) => {
    const d = buildDiorama({ low })
    expect(d.skyline).toHaveLength(n)
    const body = d.root.children[0]!
    body.updateMatrixWorld(true)
    const ray = new Raycaster()
    const down = new Vector3(0, -1, 0)
    const bad: string[] = []
    for (const [x, z, w] of d.skyline) {
      // Straight down all round its foot: the ground, no slope.
      for (let k = 0; k < 6; k++) {
        const a = k * Math.PI / 3
        ray.set(new Vector3(x + Math.cos(a) * w * 0.78, 40, z + Math.sin(a) * w * 0.78), down)
        const y = ray.intersectObject(body, false)[0]?.point.y ?? 0
        if (y > 0.35) bad.push(`${x.toFixed(1)}, ${z.toFixed(1)}: ${y.toFixed(2)}`)
      }
    }
    expect(bad).toEqual([])
  })
})
