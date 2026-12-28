/**
 * ─── A HUD that is quiet while nothing happens ───────────────────────────────
 *
 * Anything the page changes in a frame costs a weak phone a style pass, a
 * paint and a new layer list (perf 2026-12-27: more than drawing the 3D
 * scene). So an overlay that is not on is not there at all (`display: none`:
 * no layer, no blending over the canvas), and nothing is written twice.
 */

/** Below this an overlay is off. */
const OFF = 0.004

/** Fades one element: its opacity in steps of 1/200, gone at 0. */
export const fader = (): ((el: HTMLElement | SVGElement | null, v: number) => boolean) => {
  let last = NaN
  let of: unknown = null
  return (el, v) => {
    if (!el) return false
    if (of !== el) { of = el; last = NaN }
    const o = v < OFF ? 0 : Math.min(1, Math.round(v * 200) / 200)
    if (o === last) return o > 0
    if (o === 0 || !(last > 0)) el.style.display = o === 0 ? 'none' : ''
    if (o > 0) el.style.opacity = String(o)
    last = o
    return o > 0
  }
}

/** Writes a value through `put` only when it is a new one. */
export const once = <T extends string | number>(put: (v: T) => void): ((v: T) => void) => {
  let last: T | undefined
  return (v) => {
    if (v === last) return
    last = v
    put(v)
  }
}

/**
 * The size of a frame that follows something: it is LAID OUT in steps of 12 %
 * (a new width is a new layout of the page), and `scale` makes up the rest,
 * at most 6 % either way, so its line weight does not visibly change.
 */
export const SIZE_STEP = 1.12
export const steppedSize = (size: number): { box: number; scale: number } => {
  const box = Math.round(SIZE_STEP ** Math.round(Math.log(size) / Math.log(SIZE_STEP)))
  return { box, scale: size / box }
}
