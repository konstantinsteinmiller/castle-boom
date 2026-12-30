// The sky dome of weak and very weak devices (owner, 2026-12-30): far fewer
// triangles, the same picture.
import { afterEach, describe, expect, it } from 'vitest'
import { BufferGeometry, Color, Mesh, Vector3 } from 'three'
import { buildSky, SKY_R } from '@/game/world/levelMesh'
import { THEMES } from '@/game/world/themes'
import { setDeviceTier, type DeviceTier } from '@/game/engine/sceneTier'

afterEach(() => setDeviceTier(null))
const sky = (theme: (typeof THEMES)[keyof typeof THEMES], tier: DeviceTier): BufferGeometry => {
  setDeviceTier(tier)
  return (buildSky(theme) as Mesh).geometry
}
/** The colour (sRGB, 0-255) the dome shows in direction `d`, seen from its middle, and how far off it is. */
const seen = (g: BufferGeometry, d: Vector3): { rgb: number[]; far: number } => {
  const pos = g.getAttribute('position'), col = g.getAttribute('color'), ix = g.index!
  const v = [new Vector3(), new Vector3(), new Vector3()], n = new Vector3(), e = new Vector3()
  for (let t = 0; t < ix.count; t += 3) {
    for (let k = 0; k < 3; k++) v[k]!.fromBufferAttribute(pos, ix.getX(t + k))
    // Weights of the three corners along the ray (Cramer)
    const det = v[0]!.dot(n.crossVectors(v[1]!, v[2]!))
    if (Math.abs(det) < 1) continue
    const w = [d.dot(e.crossVectors(v[1]!, v[2]!)) / det, d.dot(e.crossVectors(v[2]!, v[0]!)) / det, d.dot(e.crossVectors(v[0]!, v[1]!)) / det]
    if (w.some(x => x < -1e-9)) continue
    const sum = w[0]! + w[1]! + w[2]!
    const c = new Color(0, 0, 0)
    for (let k = 0; k < 3; k++) {
      const i = ix.getX(t + k)
      c.r += col.getX(i) * w[k]! / sum
      c.g += col.getY(i) * w[k]! / sum
      c.b += col.getZ(i) * w[k]! / sum
    }
    c.convertLinearToSRGB()
    return { rgb: [c.r * 255, c.g * 255, c.b * 255], far: 1 / sum }
  }
  throw new Error('a hole in the sky')
}

describe('the sky of weak devices', () => {
  it('has 200 triangles instead of 720', () => {
    const count = (t: DeviceTier): number => sky(THEMES.scrapyard, t).index!.count / 3
    expect([count('weak'), count('medium'), count('strong')]).toEqual([200, 720, 720])
  })

  it.each(Object.keys(THEMES) as Array<keyof typeof THEMES>)('looks the same in %s, without a hole, behind everything', (id) => {
    const full = sky(THEMES[id], 'strong'), lean = sky(THEMES[id], 'weak')
    let worst = 0, near = Infinity
    const d = new Vector3()
    for (let el = -88; el <= 88; el += 4) for (let az = 1; az < 80; az += 6) {
      const e = el * Math.PI / 180, a = az * Math.PI / 180
      d.set(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e))
      const o = seen(full, d), l = seen(lean, d)
      near = Math.min(near, l.far)
      for (let k = 0; k < 3; k++) worst = Math.max(worst, Math.abs(o.rgb[k]! - l.rgb[k]!))
    }
    expect(worst).toBeLessThan(2.6)
    expect(near).toBeGreaterThan(SKY_R * 0.75)
  })
})
