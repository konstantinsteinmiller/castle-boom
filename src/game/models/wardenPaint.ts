import { BufferGeometry, Color, Float32BufferAttribute } from 'three'
import type { EnemyColors } from './enemies'
import type { SculptData } from './sculpted'

/**
 * ─── The sculpted Warden in other colours ───────────────────────────────────
 *
 * An elite's core burns gold, an elemental one wears its element. The sculpt
 * is painted black and red with its shading in the paint; which piece takes
 * which colour is told by its name (tools/blender/warden.py). A new colour
 * goes under the shading that is there.
 */

/** Left as they are: steel. (A shin's steel point goes with its black.) */
const STEEL = /^(belt|well|fang|barrel|recoil|knee)/
/** The eyes: `eye`. Whatever else glows is `accent`: the core, the slits, the mark on its back, the lamps. */
const EYES = /^eye/
/** The black steel where the light falls on it, and the red at full strength. */
const BLACK = new Color('#4a4f62')
const RED = new Color('#f0243c')
const WHITE = new Color('#ffffff')
const lum = (c: Color): number => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b

/** The same sculpt with its pieces' colours changed: `how` says for a piece
 *  what becomes of each colour in it, or nothing where it stays. */
export const repainted = (d: SculptData, how: (name: string, glow: boolean) => ((q: Color) => void) | null | undefined): SculptData => {
  const src = d.body
  const col = new Float32Array(src.attributes.color!.array as Float32Array)
  const idx = src.index!.array
  const lit = src.groups[0]!.count
  const q = new Color()
  const done = new Uint8Array(col.length / 3)
  let at = 0
  for (const [name, tris] of d.parts) {
    const turn = how(name, at >= lit)
    for (let k = at; turn && k < at + tris * 3; k++) {
      const i = idx[k]!
      if (done[i]) continue
      done[i] = 1
      turn(q.setRGB(col[i * 3]!, col[i * 3 + 1]!, col[i * 3 + 2]!))
      q.toArray(col, i * 3)
    }
    at += tris * 3
  }
  const body = new BufferGeometry()
  for (const k in src.attributes) body.setAttribute(k, src.attributes[k]!)
  body.setAttribute('color', new Float32BufferAttribute(col, 3))
  body.setIndex(src.index)
  for (const g of src.groups) body.addGroup(g.start, g.count, g.materialIndex)
  return { ...d, body }
}

export const paintWarden = (d: SculptData, c: EnemyColors, base: EnemyColors): SculptData => {
  const own = (k: keyof EnemyColors): Color | null => (c[k] === base[k] ? null : new Color(c[k]))
  const [main, deep, accent, eyes] = [own('main'), new Color(c.deep), own('accent'), own('eye')]
  if (!main && !accent && !eyes) return d
  return repainted(d, (name, glow) => {
    const to = glow ? (EYES.test(name) ? eyes : accent) : STEEL.test(name) ? null : main
    return to && ((q) => {
      if (glow) {
        // Dark at its rim, its own colour, towards white where the red went white
        const hot = Math.min(1, Math.max(0, (q.g - RED.g) / (1 - RED.g)))
        q.copy(to).multiplyScalar(Math.min(1, q.r / RED.r)).lerp(WHITE, hot * 0.8)
      } else {
        const l = lum(q) / lum(BLACK)
        q.copy(deep).lerp(to, Math.min(1, l)).multiplyScalar(0.35 + 0.65 * Math.min(1.3, l))
      }
    })
  })
}
