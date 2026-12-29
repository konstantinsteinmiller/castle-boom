import { Color, Group, Mesh, MeshBasicMaterial, type BufferGeometry } from 'three'
import { bbox, merge, openPost, paint, plate, rcyl, sph, xform } from '../kit'
import { PlateMark, skirt } from './plate'
import { toonVC, outlineMat } from '../toon'

/**
 * ─── The drawbridge (#215, `sim/stages/drawbridge.ts`) ───────────────────────
 *
 * A deck in telescoping sections that slides out of a tower's side over a
 * pit, then locks: a steel slab with a hazard-striped skirt, low guard
 * rails and arrows across it (`plate.ts`). Local frame: the hinge line is x = 0 (the tower's face), the deck
 * runs along +x, its top at y = 0. Retracted, every section is stacked INSIDE
 * the tower (x in −len..0, lower than its top, so nothing of it shows); out,
 * section k lies at x = len·k .. len·(k+1). The tower's own signal lamp shows
 * red until the bridge is out, green after.
 */

const DARK = '#2a2d36'
const STEEL = '#8c96a8'
const IRON = '#3a3f4a'
export const LAMP_OFF = '#ff4a3a'
export const LAMP_ON = '#5dff7a'

/** The deck's thickness and width (m). */
const THICK = 0.3
const WIDTH = 2.8
/** The guard rails: their middle this far off the deck's, their inner face, and their top over it (m). */
const RAIL_AT = WIDTH / 2 - 0.12
export const RAIL_IN = RAIL_AT - 0.05
export const RAIL_TOP = 0.66
/** Retracted, a section's top lies this far under the tower's top (m). */
const SUNK = 0.22

export interface DrawbridgeMesh {
  /** The tower's signal lamp, standing on its top by the deck's first cell. */
  root: Group
  /** The deck's sections: hidden while it is folded away. Same frame as `root`. */
  deck: Group
  /** 0 retracted .. 1 out. */
  set(p: number): void
  lamp: MeshBasicMaterial
}

const toon = (geos: BufferGeometry[]): Mesh => {
  const g = merge(geos)
  const m = new Mesh(g, toonVC())
  const o = new Mesh(g, outlineMat(0.03))
  o.renderOrder = -1
  m.add(o)
  return m
}

const smooth = (t: number): number => t * t * (3 - 2 * t)

/** `n` sections of `len` metres each; the lamp on the `side` (±1: local z)
 *  of the deck's start, against the tower's wall. `sink`: how far under the
 *  top a retracted section waits (a deck at floor level, with no tower to
 *  hide in, waits deep enough that its rails stay under the floor and rises
 *  out of the pit's lip as it comes). */
export const buildDrawbridge = (n: number, len: number, side: 1 | -1 = 1, sink = SUNK): DrawbridgeMesh => {
  const root = new Group()
  const deck = new Group()
  const sections: Group[] = []
  for (let k = 0; k < n; k++) {
    const s = new Group()
    const parts: BufferGeometry[] = [
      xform(paint(bbox(len - 0.04, THICK, WIDTH, 0.05), STEEL), [0, -THICK / 2, 0]),
      skirt((len - 0.04) / 2 + 0.012, WIDTH / 2 + 0.012, -THICK + 0.06, -0.06)
    ]
    // Kerbs and low guard rails along both sides.
    for (const z of [-1, 1]) {
      parts.push(plate(len - 0.1, 0.1, 0.2, DARK, [0, 0.02, z * (WIDTH / 2 - 0.12)], 'xXYzZ'))
      parts.push(xform(paint(openPost(0.07, len - 0.43, 0.07), IRON), [0, 0.62, z * RAIL_AT], [0, 0, Math.PI / 2]))
      for (const x of [-1, 1]) parts.push(xform(paint(openPost(0.09, 0.6, 0.09), IRON), [x * (len / 2 - 0.3), 0.32, z * RAIL_AT]))
    }
    // Cross ribs under the deck.
    parts.push(plate(0.16, 0.12, WIDTH - 0.3, IRON, [0, -THICK - 0.04, 0], 'xXyzZ'))
    s.add(toon(parts))
    const mark = new PlateMark('move', len - 0.1, WIDTH - 0.5, LAMP_ON).way(1, 0, 0).set(0, 0)
    mark.mesh.position.y = 0.02
    s.add(mark.mesh)
    deck.add(s)
    sections.push(s)
  }
  // The tower's signal lamp: a post on its top, against its wall.
  const lamp = new MeshBasicMaterial({ color: new Color(LAMP_OFF), toneMapped: false })
  const lz = side * (WIDTH / 2 - 0.1)
  root.add(toon([xform(paint(rcyl(0.1, 0.9, 0.03, 8, 2), DARK), [-0.9, 0.45, lz])]))
  root.add(new Mesh(xform(sph(0.2, 10, 8), [-0.9, 1.0, lz]), lamp))

  const set = (p: number): void => {
    for (let k = 0; k < n; k++) {
      // The outermost section leaves first.
      const e = smooth(Math.min(1, Math.max(0, p * n - (n - 1 - k))))
      const out = len * (k + 0.5)
      const sunk = -len / 2
      const s = sections[k]!
      s.position.x = sunk + (out - sunk) * e
      s.position.y = -(sink + 0.04 * k) * (1 - e)
      // Fully retracted, nothing of it is drawn: it is inside the tower.
      s.visible = e > 0.001
    }
    deck.visible = p > 0.001
  }
  set(0)
  return { root, deck, set, lamp }
}
