import { Color } from 'three'
import type { EnemyColors } from './enemies'
import type { SculptData } from './sculpted'
import { repainted } from './wardenPaint'

/**
 * ─── The sculpted Glow Stalker in other colours ─────────────────────────────
 *
 * A piece's name starts with the colour it takes (tools/blender/stalker.py):
 * main: and deep: are its plating, accent: and eye: all that glows; steel,
 * black and white stay. A new colour goes under the shading painted on it.
 */
const PAINTED = { main: new Color('#1a1932'), deep: new Color('#100f20') }
const WHITE = new Color('#ffffff')
const lum = (c: Color): number => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b

export const paintStalker = (d: SculptData, c: EnemyColors, base: EnemyColors): SculptData => {
  const own = (k: keyof EnemyColors): Color | null => (c[k] === base[k] ? null : new Color(c[k]))
  const to = { main: own('main'), deep: own('deep'), accent: own('accent'), eye: own('eye') }
  if (!to.main && !to.deep && !to.accent && !to.eye) return d
  return repainted(d, (name) => {
    const role = name.split(':')[0]!
    if (role === 'accent' || role === 'eye') {
      const hue = to[role]
      // Dim at its rim, its own colour, white where it burns white
      return hue && ((q) => {
        const hot = Math.max(0, Math.min(1, (Math.min(q.r, q.g, q.b) - 0.05) / 0.8))
        q.copy(hue).multiplyScalar(0.3 + 0.7 * Math.min(1, Math.max(q.r, q.b))).lerp(WHITE, hot * 0.85)
      })
    }
    const from = PAINTED[role as keyof typeof PAINTED]
    const hue = from && to[role as keyof typeof PAINTED]
    return hue && ((q) => {
      const l = lum(q)
      q.copy(hue).multiplyScalar(0.3 + 0.7 * Math.min(1.3, l / lum(from))).lerp(WHITE, Math.min(0.4, Math.max(0, l - lum(from)) * 0.8))
    })
  })
}
