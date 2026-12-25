import { Color } from 'three'
import type { EnemyColors } from './enemies'
import type { SculptData } from './sculpted'
import { repainted } from './wardenPaint'

/**
 * ─── The sculpted Bulwark in other colours ──────────────────────────────────
 *
 * An elite's trim is gold, an elemental one wears its element, its shield's
 * energy too. A piece's name starts with the colour it takes
 * (tools/blender/bulwark.py): main:, deep:, accent:, eye: or pane:; steel and
 * black stay. A new colour goes under the shading that is painted on it.
 */

/** What each was painted in, where neither light nor shade falls on it. */
const PAINTED = { main: new Color('#d0261a'), deep: new Color('#5e1713'), accent: new Color('#fb920a') }
const WHITE = new Color('#ffffff')
/** How bright its energy is where it is neither rim nor glare. */
const MID = 0.36
const lum = (c: Color): number => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b
const chroma = (c: Color): number => Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b)

export const paintBulwark = (d: SculptData, c: EnemyColors, base: EnemyColors): SculptData => {
  const own = (k: keyof EnemyColors): Color | null => (c[k] === base[k] ? null : new Color(c[k]))
  const to = { main: own('main'), deep: own('deep'), accent: own('accent'), eye: own('eye') }
  // Its energy keeps its red-orange, unless the whole machine wears an element:
  // then from its dark tone over its brightest true colour (ice's accent is white) to white
  const pane = to.main ? new Color(chroma(new Color(c.accent)) > 0.3 ? c.accent : c.main) : null
  const deep = new Color(c.deep)
  if (!to.main && !to.deep && !to.accent && !to.eye) return d
  return repainted(d, (name) => {
    const role = name.split(':')[0]!
    if (role === 'pane') {
      return pane && ((q) => {
        const l = lum(q)
        if (l < MID) q.copy(deep).lerp(pane, Math.max(0, l - 0.08) / (MID - 0.08))
        else q.copy(pane).lerp(WHITE, Math.min(1, (l - MID) / (0.88 - MID)) * 0.85)
      })
    }
    if (role === 'eye') {
      const hue = to.eye
      // Dim at its rim, its own colour, white where it burns white (the blue in it says how hot)
      return hue && ((q) => {
        const hot = Math.min(1, q.b / 0.75)
        q.copy(hue).multiplyScalar(0.45 + 0.55 * Math.min(1, lum(q) / 0.35)).lerp(WHITE, hot * 0.8)
      })
    }
    const from = PAINTED[role as keyof typeof PAINTED]
    const hue = from && to[role as keyof typeof PAINTED]
    return hue && ((q) => {
      // (its shine by how much light that is, not by how many times its own: the dark one's is small)
      const l = lum(q)
      const k = l / lum(from)
      q.copy(hue).multiplyScalar(0.3 + 0.7 * Math.min(1.3, k)).lerp(WHITE, Math.min(0.4, Math.max(0, l - lum(from)) * 0.8))
    })
  })
}
