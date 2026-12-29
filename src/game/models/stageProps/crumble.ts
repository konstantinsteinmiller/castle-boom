import { Group, Mesh, type BufferGeometry } from 'three'
import { bbox, plate as slab, topDisc, xform, paint, merge } from '../kit'
import { block } from '../beam'
import { toonVC, outlineMat } from '../toon'
import { CELL } from '../../world/levelGen'
import { PlateMark, skirt, HAZARD } from './plate'

/**
 * A crumbling platform (`sim/stages/crumble.ts`): a worn steel plate on two
 * rusty girders with a hazard-striped skirt, bolted corners, and on its top the
 * mark every trap has (`plate.ts`): a striped rim, teeth pointing in, cracks.
 * It reads as "this one will not hold" before it is ever stood on; stood on,
 * the mark closes in from the rim, full as it lets go. Then it breaks in two
 * across the crack and the halves tumble apart.
 *
 * One cell by default; `w`, `d` in cells. The geometry is shared per size.
 */
interface Geo { whole: BufferGeometry; halves: [BufferGeometry, BufferGeometry] }
const cache = new Map<string, Geo>()

const PLATE = '#8d95a6'
const TOP = '#565d72'
const BOLT = '#d5dbe8'
const GIRDER = '#7a4a34'

export const CRUMBLE_THICK = 0.42

/** One plate from x0 to x1 (m), `sz` deep, its top at y = 0, bolts at `ends`, a girder under each of `beams`. */
const plate = (x0: number, x1: number, sz: number, ends: readonly number[], beams: readonly number[]): BufferGeometry[] => {
  const sx = x1 - x0
  const cx = (x0 + x1) / 2
  return [
    xform(paint(bbox(sx, CRUMBLE_THICK, sz, 0.05), PLATE), [cx, -CRUMBLE_THICK / 2, 0]),
    xform(block(sx - 0.34, 0.05, sz - 0.34, 0.1, TOP, 'Y'), [cx, 0.005, 0]),
    xform(skirt(sx / 2 + 0.012, sz / 2 + 0.012, -0.31, -0.12), [cx, 0, 0]),
    ...ends.flatMap(x => [-1, 1].map(s => xform(paint(topDisc(0.085, 0.07, 6), BOLT), [x, -0.025, s * (sz / 2 - 0.16)]))),
    ...beams.map(x => slab(0.26, 0.34, sz * 0.86, GIRDER, [x, -CRUMBLE_THICK - 0.14, 0], 'xXyzZ'))
  ]
}

const geoOf = (w: number, d: number): Geo => {
  const key = `${w}x${d}`
  let g = cache.get(key)
  if (!g) {
    const hx = (w * CELL - 0.12) / 2
    const sz = d * CELL - 0.12
    const [e, b] = [hx - 0.16, hx * 0.6]
    g = {
      whole: merge(plate(-hx, hx, sz, [-e, e], [-b, b])),
      halves: [merge(plate(-hx, -0.03, sz, [-e], [-b])), merge(plate(0.03, hx, sz, [e], [b]))]
    }
    cache.set(key, g)
  }
  return g
}

const inked = (geo: BufferGeometry): Mesh => {
  const m = new Mesh(geo, toonVC())
  const o = new Mesh(geo, outlineMat(0.03))
  o.renderOrder = -1
  m.add(o)
  return m
}

export interface CrumbleMesh {
  root: Group
  mark: PlateMark
  /** Whole (`t` 0) or broken, `t` s after it let go: the halves drop and turn away from the crack. */
  fall(t: number): void
}

export const buildCrumble = (w = 1, d = 1): CrumbleMesh => {
  const geo = geoOf(w, d)
  const root = new Group()
  const whole = inked(geo.whole)
  root.add(whole)
  const halves = geo.halves.map(inked)
  const mark = new PlateMark('trap', w * CELL - 0.34, d * CELL - 0.34, HAZARD)
  mark.mesh.position.y = 0.045
  root.add(mark.mesh)
  for (const h of halves) { h.visible = false; root.add(h) }
  return {
    root, mark,
    fall(t) {
      const broken = t > 0
      whole.visible = mark.mesh.visible = !broken
      halves.forEach((h, n) => {
        h.visible = broken
        if (!broken) return
        const s = n ? 1 : -1
        // The crack's side goes first; one half a beat after the other
        const q = Math.max(0, t - n * 0.07)
        h.position.set(s * (0.25 * q + 0.5 * q * q), -6 * q * q, 0)
        h.rotation.set(0.35 * q * s, 0.2 * q, s * Math.min(1.5, 0.5 * q + 1.6 * q * q))
      })
    }
  }
}
