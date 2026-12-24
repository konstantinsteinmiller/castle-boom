import type { CameoSpec } from './levelGen'

/**
 * #225/#226: where a Master cameo's pieces stand (pure). Shared by the sim
 * (`sim/stages/masterCameo.ts`) and the set dressing, which keeps its cells
 * bare (`world/decor.ts`).
 */

/** The crates in their queue, this far apart (m); a crate is 1.15 m. */
export const CAMEO_QUEUE_GAP = 1.6
/** The crates: one on the bed, two waiting. */
export const CAMEO_CRATES = 3

/** The crates' places: the bed's, then the queue's. */
export const crateSpots = (c: CameoSpec): Array<[number, number]> =>
  Array.from({ length: CAMEO_CRATES }, (_, n) => [c.bed.x + c.queue.dx * CAMEO_QUEUE_GAP * n, c.bed.z + c.queue.dz * CAMEO_QUEUE_GAP * n])

/** The lever, from where the Master stands as it faces the bed (m): so far to
 *  the side of its working hand and ahead of it; its pivot's height, its
 *  length to the bar, and how far over it leans (radians, + away from him)
 *  at rest and pulled. */
export const MASTER_LEVER = { side: 0.46, ahead: 0.6, pivot: 0.3, len: 0.86, rest: 0.15, pulled: -0.32 } as const

export const leverLean = (k: number): number => MASTER_LEVER.rest + (MASTER_LEVER.pulled - MASTER_LEVER.rest) * k
/** Its bar's height and how far ahead of the Master it is, pulled by k 0..1 (m). */
export const leverTip = (k: number): [y: number, z: number] => {
  const a = leverLean(k)
  return [MASTER_LEVER.pivot + Math.cos(a) * MASTER_LEVER.len, MASTER_LEVER.ahead + Math.sin(a) * MASTER_LEVER.len]
}

/** Its lever: at its working hand, a step before it, as it faces the bed. */
export const leverSpot = (c: CameoSpec): { x: number; z: number; face: number } => {
  const face = Math.atan2(c.bed.x - c.x, c.bed.z - c.z)
  // A rig faces +z; its working hand is on its −x: (−cos, sin) turned by `face`.
  const { side, ahead } = MASTER_LEVER
  return { x: c.x + Math.sin(face) * ahead - Math.cos(face) * side, z: c.z + Math.cos(face) * ahead + Math.sin(face) * side, face }
}
