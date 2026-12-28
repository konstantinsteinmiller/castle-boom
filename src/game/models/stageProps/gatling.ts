import { Color, Group, Mesh, MeshBasicMaterial, type BufferGeometry } from 'three'
import { merge, paint, rbox, rcyl, torus, xform } from '../kit'
import { toonVC, outlineMat } from '../toon'

/**
 * The gun of the Sky Docks' gallery (`sim/stages/gatling.ts`): six barrels on
 * a yoke that swings after Flux, two drums at its sides, and behind the
 * barrels, big enough to read across the room, a ring of twelve lamps. Green,
 * they are the time left until it fires again and go out one by one; all of
 * them red, it winds up or fires. Four draws and two outlines, built once.
 */

export const LAMPS = 12
/** The barrels' axis over its floor, and how far before its middle they end (m). */
export const GUN_Y = 2.3
export const GUN_LONG = 1.75

export interface GatlingMesh {
  root: Group
  /** Turns about its foot after Flux. */
  yoke: Group
  /** Tips up and down (about the barrels' axis). */
  head: Group
  barrels: Group
  /** `n` of the lamps lit (0..LAMPS), in green or red; `hot`: 0..1, the muzzles' glow. */
  show(n: number, red: boolean, hot: number): void
}

const STEEL = '#3b4557'
const DARK = '#252c3a'
const PLATE = '#dfe6f2'
const STRIPE = '#ffb22a'
const GO = new Color('#3dffa0')
const STOP = new Color('#ff3b3b')
const COLD = new Color('#39465c')
const HOT = new Color('#ffb060')

let footGeo: BufferGeometry | null = null
let headGeo: BufferGeometry | null = null
let barrelGeo: BufferGeometry | null = null
let lampGeo: BufferGeometry | null = null
let tipGeo: BufferGeometry | null = null

const RING_R = 1.12

/** The lamps again on a small board, for whoever stands behind a cover (+Z is its front). */
export interface GunSign {
  root: Group
  show(n: number, red: boolean): void
}

let boardGeo: BufferGeometry | null = null
let dotGeo: BufferGeometry | null = null

export const buildGunSign = (): GunSign => {
  boardGeo ??= merge([
    xform(paint(rbox(0.98, 0.5, 0.1, 0.06, 4, 2), DARK), [0, 0, 0.05]),
    xform(paint(rbox(0.98, 0.06, 0.13, 0.02, 4, 2), STRIPE), [0, 0.27, 0.06])
  ])
  // Two rows of six, from the top left
  dotGeo ??= merge(Array.from({ length: LAMPS }, (_, k) =>
    xform(paint(rbox(0.11, 0.14, 0.05, 0.03, 4, 2), '#ffffff'), [-0.375 + (k % 6) * 0.15, k < 6 ? 0.1 : -0.1, 0.12])))
  const root = new Group()
  root.add(new Mesh(boardGeo, toonVC()))
  const o = new Mesh(boardGeo, outlineMat(0.02))
  o.renderOrder = -1
  const mat = new MeshBasicMaterial({ color: GO.clone() })
  const g = dotGeo.clone()
  const per = (g.index ? g.index.count : g.attributes.position!.count) / LAMPS
  const dots = new Mesh(g, mat)
  root.add(o, dots)
  return {
    root,
    show(n, red) {
      dots.visible = n > 0
      g.setDrawRange(0, Math.max(0, Math.min(LAMPS, n)) * per)
      mat.color.copy(red ? STOP : GO)
    }
  }
}

export const buildGatling = (): GatlingMesh => {
  footGeo ??= merge([
    xform(paint(rcyl(1.05, 0.34, 0.1, 16), STEEL), [0, 0.17, 0]),
    xform(paint(torus(0.98, 0.07, 6, 28), STRIPE), [0, 0.36, 0], [Math.PI / 2, 0, 0]),
    xform(paint(rcyl(0.46, 1.1, 0.1, 14), DARK), [0, 0.86, 0])
  ])
  headGeo ??= merge([
    // The body, its cheeks and the drums
    xform(paint(rbox(0.92, 0.86, 1.3, 0.16, 6, 3), PLATE), [0, 0, -0.35]),
    xform(paint(rbox(0.98, 0.2, 0.5, 0.05, 4, 2), STRIPE), [0, 0.2, 0.02]),
    xform(paint(rcyl(0.42, 0.52, 0.08, 14), STEEL), [0.72, -0.08, -0.4], [0, 0, Math.PI / 2]),
    xform(paint(rcyl(0.42, 0.52, 0.08, 14), STEEL), [-0.72, -0.08, -0.4], [0, 0, Math.PI / 2]),
    // The lamps' dark band
    xform(paint(torus(RING_R, 0.15, 8, 36), DARK), [0, 0.1, -0.1])
  ])
  barrelGeo ??= merge([
    ...Array.from({ length: 6 }, (_, k) => {
      const a = (k / 6) * Math.PI * 2
      return xform(paint(rcyl(0.085, 1.5, 0.02, 8), STEEL), [Math.sin(a) * 0.23, Math.cos(a) * 0.23, 0.95], [Math.PI / 2, 0, 0])
    }),
    xform(paint(rcyl(0.36, 0.14, 0.04, 14), DARK), [0, 0, 0.62], [Math.PI / 2, 0, 0]),
    xform(paint(rcyl(0.36, 0.12, 0.04, 14), STRIPE), [0, 0, 1.42], [Math.PI / 2, 0, 0])
  ])
  tipGeo ??= merge(Array.from({ length: 6 }, (_, k) => {
    const a = (k / 6) * Math.PI * 2
    return xform(paint(rcyl(0.06, 0.03, 0.01, 8), '#ffffff'), [Math.sin(a) * 0.23, Math.cos(a) * 0.23, GUN_LONG - 0.02], [Math.PI / 2, 0, 0])
  }))
  // One lamp after another, clockwise from the top (the draw range cuts them off)
  lampGeo ??= merge(Array.from({ length: LAMPS }, (_, k) => {
    const a = ((k + 0.5) / LAMPS) * Math.PI * 2
    return xform(paint(rbox(0.4, 0.17, 0.12, 0.05, 4, 2), '#ffffff'), [Math.sin(a) * RING_R, 0.1 + Math.cos(a) * RING_R, 0.05], [0, 0, -a])
  }))
  const solid = (g: BufferGeometry, to: Group): void => {
    to.add(new Mesh(g, toonVC()))
    const o = new Mesh(g, outlineMat(0.03))
    o.renderOrder = -1
    to.add(o)
  }
  const root = new Group()
  const yoke = new Group()
  const head = new Group()
  const barrels = new Group()
  solid(footGeo, root)
  head.position.y = GUN_Y
  yoke.add(head)
  root.add(yoke)
  solid(headGeo, head)
  solid(barrelGeo, barrels)
  head.add(barrels)
  const tips = new MeshBasicMaterial({ color: COLD.clone() })
  barrels.add(new Mesh(tipGeo, tips))
  const lamps = new MeshBasicMaterial({ color: STOP.clone() })
  // (Its own range over the shared buffers)
  const g = lampGeo.clone()
  const per = (g.index ? g.index.count : g.attributes.position!.count) / LAMPS
  const ring = new Mesh(g, lamps)
  head.add(ring)
  return {
    root, yoke, head, barrels,
    show(n, red, hot) {
      ring.visible = n > 0
      g.setDrawRange(0, Math.max(0, Math.min(LAMPS, n)) * per)
      lamps.color.copy(red ? STOP : GO)
      tips.color.copy(COLD).lerp(HOT, hot)
    }
  }
}
