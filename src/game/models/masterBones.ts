import type { V3 } from './kit'

/**
 * The Core Masters' skeleton (Flux's proportions ×1.35): bone, parent, offset
 * from the parent. The drawn-in-code Masters (`bosses.ts`) and the sculpted
 * ones (`sculpted.ts`, tools/blender/) stand on the same bones, so one
 * set of poses moves them all.
 */
export const MASTER_BONES: ReadonlyArray<readonly [name: string, parent: string | null, p: Readonly<V3>, turn?: Readonly<V3>]> = [
  ['hips', null, [0, 0.62, 0]],
  ['spine', 'hips', [0, 0.1, 0]],
  ['chest', 'spine', [0, 0.16, 0]],
  ['head', 'chest', [0, 0.22, 0]],
  ['shoulderL', 'chest', [-0.28, 0.08, 0]],
  ['elbowL', 'shoulderL', [0, -0.2, 0]],
  ['shoulderR', 'chest', [0.28, 0.08, 0]],
  ['elbowR', 'shoulderR', [0, -0.2, 0]],
  ['hipL', 'hips', [-0.11, -0.05, 0]],
  ['kneeL', 'hipL', [0, -0.22, 0]],
  ['hipR', 'hips', [0.11, -0.05, 0]],
  ['kneeR', 'hipR', [0, -0.22, 0]],
  // The boots turn on these (`plantFeet.ts`)
  ['footL', 'kneeL', [0, -0.225, 0]],
  ['footR', 'kneeR', [0, -0.225, 0]]
]

/** The Scrapyard Master's: a barrel on two legs, with no waist of its own. */
export const SCRAPPER_BONES: typeof MASTER_BONES = [
  ['hips', null, [0, 1.14, 0]],
  ['chest', 'hips', [0, 0.4, 0]],
  ['head', 'chest', [0, 0.55, 0.12]],
  ['shoulderL', 'chest', [-0.72, 0.28, 0]],
  ['elbowL', 'shoulderL', [0, -0.5, 0]],
  ['shoulderR', 'chest', [0.72, 0.28, 0]],
  ['elbowR', 'shoulderR', [0, -0.5, 0]],
  ['hipL', 'hips', [-0.28, -0.1, 0]],
  ['kneeL', 'hipL', [0, -0.42, 0]],
  ['footL', 'kneeL', [0, -0.44, 0]],
  ['hipR', 'hips', [0.28, -0.1, 0]],
  ['kneeR', 'hipR', [0, -0.42, 0]],
  ['footR', 'kneeR', [0, -0.44, 0]]
]
