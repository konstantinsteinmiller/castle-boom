import { Quaternion, Vector3 } from 'three'
import type { Rig } from './kit'

/**
 * ─── Boots flat on the floor ─────────────────────────────────────────────────
 *
 * For a rig with ankles: the Core Masters, the Scrapyard Master and his little
 * clones (boots as long as their shins). Run after any of their poses: each boot is turned level
 * whatever hip and knee do, then the hips are set so that the lowest thing
 * under them (a sole's corner, a knee one is down on) touches the floor.
 */

/** Ankle → the sole's corners, and how far under the knee joint its guard reaches. */
export interface Sole { down: number; toe: number; heel: number; side: number; knee: number }
export const SCRAPPER_SOLE: Sole = { down: 0.18, toe: 0.405, heel: -0.235, side: 0.2, knee: 0.15 }
export const MASTER_SOLE: Sole = { down: 0.11, toe: 0.228, heel: -0.12, side: 0.108, knee: 0.09 }
/** The Bulwark's: hip to ankle 0.55. */
export const BULWARK_SOLE: Sole = { down: 0.11, toe: 0.205, heel: -0.125, side: 0.115, knee: 0.1 }
/** The furthest an ankle bends (rad): past it the boot tips with the shin. */
export const ANKLE_MAX = 1.05

const qh = new Quaternion()
const qa = new Quaternion()
const qf = new Quaternion()
const at = new Vector3()
const v = new Vector3()
const UP = new Vector3(0, 1, 0)
const NONE = new Quaternion()

/** `ground`: 1 standing … 0 in the air (the ankles hang loose, the hips are
 *  left where the pose has them). `lift`: the hips this much higher (m). */
export const plantFeet = (rig: Rig, ground = 1, lift = 0): void => {
  const hips = rig.bones.hips
  if (!hips || !rig.bones.footL) return
  // (The Scrapper is a barrel: no waist.)
  const sole = rig.bones.pane ? BULWARK_SOLE : rig.bones.spine ? MASTER_SOLE : SCRAPPER_SOLE
  let low = 0
  for (const t of ['L', 'R'] as const) {
    const hip = rig.bones[`hip${t}`]!
    const knee = rig.bones[`knee${t}`]!
    const foot = rig.bones[`foot${t}`]!
    at.copy(hip.position).applyQuaternion(hips.quaternion)
    qh.copy(hips.quaternion).multiply(hip.quaternion)
    at.add(v.copy(knee.position).applyQuaternion(qh))
    low = Math.min(low, at.y - sole.knee)
    qa.copy(qh).multiply(knee.quaternion)
    at.add(v.copy(foot.position).applyQuaternion(qa))
    // Level, still pointing where the leg points
    v.set(1, 0, 0).applyQuaternion(qa)
    qf.setFromAxisAngle(UP, Math.atan2(-v.z, v.x)).premultiply(qh.copy(qa).invert())
    const bend = 2 * Math.acos(Math.min(1, Math.abs(qf.w)))
    foot.quaternion.copy(NONE).slerp(qf, Math.min(1, ANKLE_MAX / Math.max(1e-6, bend)) * (0.35 + 0.65 * ground))
    qa.multiply(foot.quaternion)
    for (const x of [-sole.side, sole.side]) {
      for (const z of [sole.toe, sole.heel]) low = Math.min(low, at.y + v.set(x, -sole.down, z).applyQuaternion(qa).y)
    }
  }
  hips.position.y += (lift - low - hips.position.y) * ground
}
