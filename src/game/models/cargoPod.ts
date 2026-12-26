import { Group, Mesh, type BufferGeometry, type Material } from 'three'
import { ell, merge, rbox, rcyl, sph, tagOutlinePull, torus, paint, xform, type V3 } from './kit'
import { outlineMat } from './toon'
import { POD_SEEN } from './podSeen'

/**
 * ─── Vex's cargo pod (Event-Analysis 2.1.3) ─────────────────────────────────
 *
 * Dropped from Vex's ship in the first seconds, it comes down at the round
 * hall's north wall: a dark hull in Vex's red, its back to the wall, its front
 * split open on a burning core where the flame capsule waits, a lid thrown
 * onto the floor beside it, and a beacon on its back blinking red over a
 * column of smoke that is seen from the first rooms.
 *
 * Its own frame: the wall behind it stands at z = −POD_BACK, +z is the room;
 * y = 0 the floor. (Owner, 2026-12-26: it stood nose-deep in the wall, a
 * scorched plate round the breach; the hall's wall is round since #236, and
 * the plate and a fin came through it in splinters. It stands clear now.)
 * Nothing lies in a plane with anything else, nor with the floor: the lid's
 * underside is LID_LIFT over it (`tests/game/cargoPod.test.ts`).
 *
 * `podSeen.ts` says which triangles a player can ever see: the hull's back
 * and belly, what lies inside another part and the core's far half are left
 * out (`buildCargoPod`).
 */

/** From the hull's middle back to the wall (m): nothing of it reaches that far. */
export const POD_BACK = 1.35
export const LID_LIFT = 0.05
/** The beacon on its back, and where the smoke leaves it (local). */
export const POD_BEACON: V3 = [0.15, 2.45, 0.05]
export const POD_SMOKE: V3 = [0, 2.2, 0.3]
/** Where the capsule floats, in the split hull's mouth (local). */
export const POD_MOUTH: V3 = [0, 0, 1.7]
/** The ink line's weight (m). */
export const POD_INK = 0.03

const HULL = '#2a2f45'
const PLATE = '#4a1e2a'
const RED = '#c8243a'

export const cargoPodParts = (): { toon: BufferGeometry[]; glow: BufferGeometry[]; beacon: BufferGeometry } => {
  const p = (g: BufferGeometry, hex: string, at: V3, r: V3 = [0, 0, 0]): BufferGeometry => xform(paint(g, hex), at, r)
  const toon = [
    // The hull, tipped up.
    p(ell(1.0, 1.25, 1.05, 18, 12), HULL, [0, 1.15, 0.25], [-0.35, 0, 0]),
    // Its red band and plated spine.
    p(torus(1.0, 0.08, 6, 26), RED, [0, 1.15, 0.25], [Math.PI / 2 - 0.35, 0, 0]),
    p(rbox(0.36, 0.22, 1.5, 0.3), PLATE, [0, 2.15, 0.15], [-0.35, 0, 0]),
    // Fins splayed at its back end.
    ...[-1, 1].map(s => p(rbox(0.12, 0.9, 0.7, 0.2), PLATE, [s * 0.95, 0.75, 0.9], [0.2, 0, s * 0.5])),
    // The beacon's mast.
    p(rcyl(0.04, 0.4, 0.01, 8), '#7f8ba3', [POD_BEACON[0], POD_BEACON[1] - 0.22, POD_BEACON[2]]),
    // The lid, thrown off onto the floor beside it.
    p(rbox(1.3, 0.16, 1.1, 0.3), HULL, [1.45, LID_LIFT + 0.08, 1.15], [0, 0.6, 0.04]),
    p(rbox(1.0, 0.06, 0.16, 0.3), RED, [1.45, LID_LIFT + 0.19, 1.15], [0, 0.6, 0.04])
  ]
  const glow = [
    // The burning core breaking out of its front.
    p(sph(0.55, 14, 10), '#ff7a2a', [0, 0.95, 0.95]),
    p(sph(0.32, 12, 8), '#ffd27a', [0, 0.95, 1.2])
  ]
  const beacon = p(sph(0.16, 12, 8), '#ff3048', POD_BEACON)
  return { toon, glow, beacon }
}

/** Triangle `n`'s bit in one of `POD_SEEN`'s hex strings. */
export const podSees = (mask: string, n: number): boolean => ((parseInt(mask[n >> 2]!, 16) >> (n & 3)) & 1) === 1

/** The same vertices, only the triangles of `mask`. */
const only = (g: BufferGeometry, mask: string): BufferGeometry => {
  const out = g.clone()
  const all = g.index!.array
  const keep: number[] = []
  for (let k = 0; k < all.length; k += 3) if (podSees(mask, k / 3)) keep.push(all[k]!, all[k + 1]!, all[k + 2]!)
  out.setIndex(keep)
  return out
}

/** The pod as it stands in the hall, and its beacon's geometry. `whole`: every
 *  triangle, hidden ones too (`podSeen.ts` is worked out from it). */
export const podGeometry = (whole = false): { body: BufferGeometry; ink: BufferGeometry; glow: BufferGeometry; beacon: BufferGeometry } => {
  const parts = cargoPodParts()
  for (const t of parts.toon) tagOutlinePull(t, POD_INK)
  const toon = merge(parts.toon)
  const glow = merge(parts.glow)
  if (whole) return { body: toon, ink: toon, glow, beacon: parts.beacon }
  return { body: only(toon, POD_SEEN.body), ink: only(toon, POD_SEEN.ink), glow: only(glow, POD_SEEN.glow), beacon: parts.beacon }
}

export const buildCargoPod = (material: Material, glowMaterial: Material, beaconMaterial: Material): { root: Group; beacon: Mesh } => {
  const g = podGeometry()
  const root = new Group()
  const ink = new Mesh(g.ink, outlineMat(POD_INK))
  ink.renderOrder = -1
  const beacon = new Mesh(g.beacon, beaconMaterial)
  root.add(new Mesh(g.body, material), ink, new Mesh(g.glow, glowMaterial), beacon)
  return { root, beacon }
}
