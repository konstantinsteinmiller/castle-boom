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

/** Its lever: at its right hand, a step before it, as it faces the bed. */
export const leverSpot = (c: CameoSpec): { x: number; z: number; face: number } => {
  const face = Math.atan2(c.bed.x - c.x, c.bed.z - c.z)
  // A rig faces +z; its right hand is its +x: (cos, −sin) turned by `face`.
  const rx = Math.cos(face)
  const rz = -Math.sin(face)
  return { x: c.x + Math.sin(face) * 0.75 + rx * 0.55, z: c.z + Math.cos(face) * 0.75 + rz * 0.55, face }
}
