import { Euler, Quaternion, Vector3 } from 'three'
import type { Rig } from './kit'
import { gaitAmp, type EnemyMotion } from './motion'

/**
 * The six legs of the sculpted Warden: hips on its body, blades of shins whose
 * points stay where they stand. Every pose says where the feet are and the
 * legs reach for them, so the body can bob, rear up and drop without a foot
 * sliding (`figureBones.ts` WARDEN_BONES has the measures).
 */

/** Which way each leg points (rad off straight ahead, + to its left bones'
 *  side mirrored): front, middle, back; first the left three, then the right. */
export const LEG_WAY = [0.62, 1.5, 2.42] as const
/** Hip, knee and foot out from the middle (m), and how high the hip sits on
 *  the body, the knee over the hip, the body over the floor. */
export const LEG = { hip: 0.5, hipY: -0.12, knee: 0.8, kneeY: 0.3, foot: 0.98, body: 0.9 } as const

const UP = Math.hypot(LEG.knee - LEG.hip, LEG.kneeY)
const UP_A = Math.atan2(LEG.kneeY, LEG.knee - LEG.hip)
const HIP_H = LEG.body + LEG.hipY
const DOWN = Math.hypot(LEG.foot - LEG.knee, HIP_H + LEG.kneeY)
const DOWN_A = Math.atan2(-(HIP_H + LEG.kneeY), LEG.foot - LEG.knee)

/** Leg `k`'s (0–5) angle round the body: 0 straight ahead (+z), + toward +x. */
export const legWay = (k: number): number => (k < 3 ? -1 : 1) * LEG_WAY[k % 3]!

/** How far a foot goes from where it is set down to where it is lifted (m). */
const STRIDE = 0.34
const _v = new Vector3()
const _q = new Quaternion()
const _e = new Euler(0, 0, 0, 'YXZ')
const smooth = (u: number): number => u * u * (3 - 2 * u)

/** `reared` 0..1: the front pair up over its head; `slam` 0..1: driven into
 *  the floor ahead of it. The body stands as it is posed already. */
export const poseSpiderLegs = (rig: Rig, m: EnemyMotion | undefined, reared: number, slam: number): void => {
  const body = rig.bones.body
  if (!body || !rig.bones.leg0) return
  _q.copy(body.quaternion).invert()
  const walk = m ? gaitAmp(m.walk) : 0
  const spin = m ? Math.max(-1, Math.min(1, m.turn / 1.4)) : 0
  for (let k = 0; k < 6; k++) {
    const way = legWay(k)
    const [sx, cz] = [Math.sin(way), Math.cos(way)]
    let [x, y, z] = [sx * LEG.foot, 0, cz * LEG.foot]
    // Three feet stand while the other three go
    const u = (((m?.phase ?? 0) / (Math.PI * 2) + (k % 2 ? 0.5 : 0)) % 1 + 1) % 1
    const at = u < 0.5 ? 0.5 - u * 2 : smooth(u * 2 - 1) - 0.5
    const up = u < 0.5 ? 0 : Math.sin((u * 2 - 1) * Math.PI)
    if (walk > 0) {
      // Along the way it walks, or round it as it turns
      const go = 1 - Math.abs(spin) * 0.6
      x += STRIDE * walk * at * (go * m!.side + spin * cz)
      z += STRIDE * walk * at * (go * m!.fwd - spin * sx)
      y += 0.17 * walk * up
    }
    if (k % 3 === 0) {
      x += (sx * 0.72 - x) * reared
      z += (1.02 - z) * reared
      y += (1.5 - y) * reared
      x += (sx * 0.95 - x) * slam
      z += (1.2 - z) * slam
      y += (0 - y) * slam
    }
    _v.set(x, y, z).sub(body.position).applyQuaternion(_q)
    _v.x -= sx * LEG.hip
    _v.y -= LEG.hipY
    _v.z -= cz * LEG.hip
    const yaw = Math.atan2(_v.x, _v.z)
    const r = Math.hypot(_v.x, _v.z)
    const d = Math.max(DOWN - UP + 0.02, Math.min(DOWN + UP - 0.02, Math.hypot(r, _v.y)))
    const a = Math.atan2(_v.y, r) + Math.acos(Math.max(-1, Math.min(1, (UP * UP + d * d - DOWN * DOWN) / (2 * UP * d))))
    const ty = Math.sin(Math.atan2(_v.y, r)) * d - Math.sin(a) * UP
    const tr = Math.cos(Math.atan2(_v.y, r)) * d - Math.cos(a) * UP
    rig.bones[`leg${k}`]!.quaternion.setFromEuler(_e.set(-(a - UP_A), yaw, 0))
    rig.bones[`shin${k}`]!.quaternion.setFromEuler(_e.set(-(Math.atan2(ty, tr) - DOWN_A - (a - UP_A)), 0, 0))
  }
}
