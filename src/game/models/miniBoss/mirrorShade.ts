import { Color, Group, Vector3, type ShaderMaterial } from 'three'
import { animateHeroHop, animateHeroWalk, HERO_MUZZLE_X, HERO_MUZZLE_Y } from '../hero'
import { nudge, pose, poseAdd, type Rig } from '../kit'
import { JOG_BOB, JOG_GAIT, type EnemyMotion } from '../motion'
import { buildShadeGunner } from '../newFoes'
import { outlineMat } from '../toon'

/**
 * Flux's own Shade with Flux's own cannon (`sim/miniBoss/mirrorShade.ts`): the
 * Shade's black body on Flux's bones, no saber. It runs, slides, blocks and
 * fires with Flux's moves; the wind-ups are bigger than his, to be read across
 * a room. The only machine with a red outline: black on the black Fortress it
 * was hard to find.
 */

export const MIRROR_COLORS = { eye: '#ff2a3a', plasma: '#ff5a4a', smoke: '#1a1420', edge: '#ff3a50' }
/** A touch bigger than he is. */
export const MIRROR_SCALE = 1.15

export interface MirrorPose {
  /** The cannon at its target, its pitch (rad, up positive). */
  aim: number
  pitch: number
  charge: number
  recoil: number
  guard: number
  slide: number
  crouch: number
}
export const newMirrorPose = (): MirrorPose => ({ aim: 0, pitch: 0, charge: 0, recoil: 0, guard: 0, slide: 0, crouch: 0 })

/** The rig in a group of its own size (the framework squashes the root). */
export const buildMirrorShade = (): Rig => {
  const rig = buildShadeGunner()
  if (rig.outline) rig.outline.material = outlineMat((rig.outline.material as ShaderMaterial).uniforms.uThickness!.value as number, new Color(MIRROR_COLORS.edge), true)
  const root = new Group()
  root.scale.setScalar(MIRROR_SCALE)
  root.add(rig.root)
  return { ...rig, root, height: rig.height * MIRROR_SCALE }
}

export const poseMirrorShade = (rig: Rig, p: MirrorPose, m: EnemyMotion, t: number): void => {
  const shake = Math.sin(t * 61) * 0.012 * p.charge
  if (p.crouch > 0.02) animateHeroHop(rig, p.crouch, 0, t)
  else animateHeroWalk(rig, m, t, JOG_GAIT, JOG_BOB)
  if (p.slide > 0.02) {
    // Flux's slide: down on one leg, the other out ahead, leaning back
    const u = p.slide
    nudge(rig, 'hips', 0, -0.2 * u, 0)
    pose(rig, 'hips', -0.5 * u, 0, 0)
    pose(rig, 'hipL', -1.35 * u, 0, -0.1)
    pose(rig, 'kneeL', 0.25 * u, 0, 0)
    pose(rig, 'hipR', -1.0 * u, 0, 0.1)
    pose(rig, 'kneeR', 1.9 * u, 0, 0)
    poseAdd(rig, 'spine', 0.2 * u, 0, 0)
  }
  const hold = Math.max(p.aim, p.charge)
  if (hold > 0.02) {
    // The whole body turns behind the barrel; the off hand braces a charge
    nudge(rig, 'hips', shake, -0.05 * p.charge, -0.04 * p.recoil)
    poseAdd(rig, 'chest', -0.12 * p.recoil, 0.22 * hold, 0)
    poseAdd(rig, 'head', 0, -0.2 * hold, 0)
    pose(rig, 'shoulderR', (-Math.PI / 2 - p.pitch) * hold + 0.4 * p.recoil, -0.18 * hold, 0.3 * (1 - hold))
    pose(rig, 'elbowR', -0.35 * (1 - hold) + 0.2 * p.recoil, 0, 0)
    if (p.charge > 0.02) {
      pose(rig, 'shoulderL', -1.25 * p.charge, 0.55 * p.charge, -0.18)
      pose(rig, 'elbowL', -0.3 - 0.75 * p.charge, 0, 0)
    }
  }
  if (p.guard > 0.02) {
    const u = p.guard
    pose(rig, 'shoulderL', -1.35 * u, 0.45 * u, -0.18)
    pose(rig, 'elbowL', -0.3 - 1.0 * u, 0, 0)
    poseAdd(rig, 'spine', 0.12 * u, -0.15 * u, 0)
  }
}

/** The cannon's mouth, in the world, as it is posed now. */
export const mirrorMuzzle = (rig: Rig, out: Vector3): Vector3 => {
  const arm = rig.bones.elbowR!
  arm.updateWorldMatrix(true, false)
  return out.set(HERO_MUZZLE_X, HERO_MUZZLE_Y, 0).applyMatrix4(arm.matrixWorld)
}
