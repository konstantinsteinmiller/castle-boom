import type { Quaternion, Vector3 } from 'three'
import type { Rig } from './kit'

/**
 * Follow-through for a rig posed by plain functions: call it after the pose,
 * and each joint swings after it, the outer ones later, so a body moves as one
 * and nothing snaps. `rates` (1/s) per bone, `rest` for the others; Infinity
 * keeps a bone on its pose (legs that must hold the floor). `dt` 0, or more
 * than a third of a second: it takes the pose at once.
 */
export const followPose = (rig: Rig, dt: number, rates: Record<string, number>, rest: number): void => {
  const was = (rig.root.userData.was ??= {}) as Record<string, Quaternion>
  const at = (rig.root.userData.wasAt ??= (rig.bones.hips ?? rig.bones.body)!.position.clone()) as Vector3
  const cut = dt <= 0 || dt > 0.34
  for (const name in rig.bones) {
    const q = rig.bones[name]!.quaternion
    const w = (was[name] ??= q.clone())
    const rate = rates[name] ?? rest
    if (!cut && rate !== Infinity) q.copy(w.slerp(q, 1 - Math.exp(-dt * rate)))
    else w.copy(q)
  }
  const hips = (rig.bones.hips ?? rig.bones.body)!.position
  const rate = rates.hips ?? rest
  if (!cut && rate !== Infinity) hips.copy(at.lerp(hips, 1 - Math.exp(-dt * rate)))
  else at.copy(hips)
}
