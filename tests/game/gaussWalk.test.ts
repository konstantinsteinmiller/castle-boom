// The ending's Gauss steps out of her thawed capsule and walks toward the
// camera. She used to glide there with her legs frozen (the root moved, the
// rig stood still): her feet slid the whole 1.9 m. Now she walks on the
// planted-foot gait: whichever foot is on the floor stays where it was put.

import { describe, expect, it } from 'vitest'
import { Vector3 } from 'three'
import { buildGauss, poseGauss, newGaussPose, GAUSS_GAIT } from '@/game/models/gauss'
import { legL, legR } from '@/game/models/gait'
import { STEP_FROM, STEP_TO, STEP_TO_AT, gaussWalk, type GaussWalk } from '@/game/story/endingScript'

/** The sole on each leg's line, 0.40 under the knee bone (the floor at rest):
 *  the point the gait keeps planted. (The shoe's toe, 3.5 cm ahead, rocks
 *  heel to toe with the shin, as a foot does.) */
const SOLE = new Vector3(0, -0.4, 0)

/** Walks her through the step out (60 fps) and measures how far each planted sole slides. */
const walkOut = (legs: boolean) => {
  const rig = buildGauss()
  const gp = newGaussPose()
  const w: GaussWalk = { x: 0, z: 0, yaw: 0, dist: 0, walk: 0, fwd: 1, side: 0, stride: 0 }
  const was = { L: null as Vector3 | null, R: null as Vector3 | null }
  let slip = 0
  let lowest = Infinity
  let highest = -Infinity
  let strideMax = 0
  for (let t = STEP_FROM; t <= STEP_TO + 1e-9; t += 1 / 60) {
    gaussWalk(t, w, GAUSS_GAIT)
    gp.walk = legs ? w.walk : 0
    gp.stride = w.stride
    gp.fwd = w.fwd
    gp.side = w.side
    poseGauss(rig, gp, t)
    rig.root.position.set(w.x, 0, w.z)
    rig.root.rotation.y = w.yaw
    rig.root.updateMatrixWorld(true)
    const stance = { L: legL.stance, R: legR.stance }
    for (const side of ['L', 'R'] as const) {
      const p = SOLE.clone().applyMatrix4(rig.bones[`knee${side}`]!.matrixWorld)
      if (legs ? stance[side] : true) {
        const prev = was[side]
        if (prev) slip += Math.hypot(p.x - prev.x, p.z - prev.z) / 2
        was[side] = p
        if (w.walk > 0) {
          lowest = Math.min(lowest, p.y)
          highest = Math.max(highest, p.y)
        }
      } else {
        was[side] = null
      }
    }
    strideMax = Math.max(strideMax, Math.abs(legL.th))
  }
  return { slip, lowest, highest, strideMax, dist: Math.hypot(...STEP_TO_AT) }
}

describe('Gauss walks out of her capsule', () => {
  it('her planted foot slides under 10 % of the way she walks (frozen legs: all of it)', () => {
    const frozen = walkOut(false)
    expect(frozen.slip / frozen.dist).toBeGreaterThan(0.9)
    const walked = walkOut(true)
    expect(walked.slip / walked.dist).toBeLessThan(0.1)
  })

  it('takes real steps: the legs swing, and a planted sole stays on the floor', () => {
    const r = walkOut(true)
    expect(r.strideMax).toBeGreaterThan(0.25)
    expect(r.lowest).toBeGreaterThan(-0.02)
    expect(r.highest).toBeLessThan(0.02)
  })

  it('faces where she walks, then turns to the camera as she stops', () => {
    const w: GaussWalk = { x: 0, z: 0, yaw: 0, dist: 0, walk: 0, fwd: 1, side: 0, stride: 0 }
    gaussWalk((STEP_FROM + STEP_TO) / 2, w, GAUSS_GAIT)
    expect(w.fwd).toBeGreaterThan(0.99)
    gaussWalk(STEP_TO, w, GAUSS_GAIT)
    expect(w.walk).toBe(0)
    expect(w.yaw).toBeCloseTo(0.4, 5)
    expect(w.x).toBeCloseTo(STEP_TO_AT[0], 5)
  })
})
