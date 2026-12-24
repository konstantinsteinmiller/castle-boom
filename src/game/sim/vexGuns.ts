import { Vector3 } from 'three'
import type { Enemy } from './world'

/**
 * Where Dr. Vex's shots leave him: flames out of his left claw, ice out of the
 * right one, orbs out of the cannon under his chin, shells out of the mortars
 * on his back, rockets off both claws. Null for everyone else.
 */
export const VEX_GUN = { flameBurst: 'muzzleL', iceVolley: 'muzzleR', orbStorm: 'orb' } as const

const _at = new Vector3()

/** This bone of his in the world (shared vector), as he is posed now. */
export const vexGun = (e: Enemy, bone: string | undefined): Vector3 | null => {
  const b = bone && e.bossId === 'vexMk1' ? e.rig.bones[bone] : undefined
  if (!b) return null
  e.root.updateMatrixWorld(true)
  // (Drawn a moment behind where he is)
  b.getWorldPosition(_at).sub(e.root.position)
  return _at.set(_at.x + e.x, _at.y + e.y + (e.floor ?? 0), _at.z + e.z)
}
