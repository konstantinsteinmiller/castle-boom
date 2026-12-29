import { CircleGeometry, Color, Group, Mesh, MeshBasicMaterial, PlaneGeometry, RingGeometry, type BufferGeometry } from 'three'
import { bbox, rcyl, stripUv, topDisc, torus, xform, paint, merge } from '../kit'
import { toonVC, outlineMat } from '../toon'

/**
 * ─── A plate on a wall to shoot ──────────────────────────────────────────────
 *
 * Light switches, crusher levers and polarity panels are one thing to the
 * player, so they look like one: a bolted housing, a dark dish, and round it
 * the three arcs that mean "here" in every mark of the game
 * (`fx/floorTell.ts`), lit in the colour of what it does now. The sign in the
 * dish says which kind it is: `power` for a switch, `magnet` for a rail's pull,
 * `turn` (two arrows chasing each other) for belts it turns round.
 */
export type TargetSign = 'power' | 'magnet' | 'turn'

const HOUSING = '#6b7389'
const DISH = '#191c2b'
const BOLT = '#c9d0e0'
const NORTH = '#ff4a5e'
const SOUTH = '#4f86ff'
const PALE = '#eef2fb'

const TAU = Math.PI * 2
const arc = (r: number, thick: number, from: number, len: number, seg: number): BufferGeometry =>
  // (Unlit, and looked at from the front: flat)
  xform(stripUv(new RingGeometry(r - thick, r + thick, seg, 1, 0, len)), [0, 0, 0], [0, 0, from])

const cache = new Map<TargetSign, { body: BufferGeometry; lit: BufferGeometry }>()

const geoOf = (sign: TargetSign): { body: BufferGeometry; lit: BufferGeometry } => {
  let g = cache.get(sign)
  if (g) return g
  const body: BufferGeometry[] = [
    xform(paint(bbox(1.08, 1.08, 0.12, 0.05), HOUSING), [0, 0, 0.04]),
    xform(paint(topDisc(0.47, 0.06, 16, 0.025), DISH), [0, 0, 0.09], [Math.PI / 2, 0, 0]),
    ...([[-1, -1], [1, -1], [-1, 1], [1, 1]] as const).map(([x, y]) =>
      xform(paint(topDisc(0.055, 0.04, 6, 0.02), BOLT), [x * 0.43, y * 0.43, 0.095], [Math.PI / 2, 0, 0]))
  ]
  const lit: BufferGeometry[] = [0, 1, 2].map(k => xform(arc(0.39, 0.038, Math.PI / 2 + 0.2 + (k * TAU) / 3, TAU / 3 - 0.4, 9), [0, 0, 0.165]))
  if (sign === 'power') {
    // A power sign: a ring open at the top, a bar through the gap
    lit.push(xform(arc(0.17, 0.034, Math.PI / 2 + 0.62, TAU - 1.24, 14), [0, -0.02, 0.165]))
    lit.push(xform(stripUv(new PlaneGeometry(0.066, 0.21)), [0, 0.13, 0.168]))
  } else if (sign === 'turn') {
    for (const k of [0, 1]) {
      const from = k * Math.PI + 0.62
      const len = Math.PI - 1.05
      lit.push(xform(arc(0.19, 0.036, from, len, 9), [0, 0, 0.165]))
      // The head at the arc's end, along its way round
      const a = from + len + 0.16
      lit.push(xform(stripUv(new CircleGeometry(0.12, 3)), [Math.cos(a) * 0.19, Math.sin(a) * 0.19, 0.168], [0, 0, a + Math.PI / 2]))
    }
  } else {
    // A horseshoe: one leg red, one blue, pale tips
    const z = 0.18
    body.push(
      xform(paint(torus(0.13, 0.055, 8, 8, Math.PI / 2), SOUTH), [0, 0.03, z]),
      xform(paint(torus(0.13, 0.055, 8, 8, Math.PI / 2), NORTH), [0, 0.03, z], [0, 0, Math.PI / 2]),
      xform(paint(rcyl(0.055, 0.12, 0.005, 10, 1), SOUTH), [0.13, -0.03, z]),
      xform(paint(rcyl(0.055, 0.12, 0.005, 10, 1), NORTH), [-0.13, -0.03, z]),
      xform(paint(rcyl(0.056, 0.08, 0.012, 10, 1), PALE), [0.13, -0.13, z]),
      xform(paint(rcyl(0.056, 0.08, 0.012, 10, 1), PALE), [-0.13, -0.13, z])
    )
  }
  g = { body: merge(body), lit: merge(lit.map(q => paint(q, '#ffffff'))) }
  cache.set(sign, g)
  return g
}

export interface WallTarget {
  root: Group
  /** The arcs' light (and a switch's sign). */
  ring: MeshBasicMaterial
}

/** One facing +Z (the caller turns it into the room). */
export const buildWallTarget = (sign: TargetSign, color: string): WallTarget => {
  const geo = geoOf(sign)
  const root = new Group()
  root.add(new Mesh(geo.body, toonVC()))
  const o = new Mesh(geo.body, outlineMat(0.022))
  o.renderOrder = -1
  root.add(o)
  const ring = new MeshBasicMaterial({ color: new Color(color), toneMapped: false })
  root.add(new Mesh(geo.lit, ring))
  return { root, ring }
}
