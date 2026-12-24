import type { V3 } from './kit'

/**
 * The skeletons of those who are no boss: bone, parent, offset from the
 * parent. The model drawn in code and the sculpted one (tools/blender/) stand
 * on the same bones, so one set of poses moves both.
 */
export type BoneList = ReadonlyArray<readonly [name: string, parent: string | null, p: Readonly<V3>, turn?: Readonly<V3>]>

/** Flux, and every body built on his (the Shade's). */
export const HERO_BONES: BoneList = [
  ['hips', null, [0, 0.51, 0]],
  ['spine', 'hips', [0, 0.1, 0]],
  ['chest', 'spine', [0, 0.14, 0]],
  ['head', 'chest', [0, 0.21, 0]],
  ['shoulderL', 'chest', [-0.235, 0.07, 0]],
  ['elbowL', 'shoulderL', [0, -0.17, 0]],
  ['shoulderR', 'chest', [0.235, 0.07, 0]],
  ['elbowR', 'shoulderR', [0, -0.17, 0]],
  ['hipL', 'hips', [-0.125, -0.05, 0]],
  ['kneeL', 'hipL', [0, -0.16, 0]],
  ['hipR', 'hips', [0.125, -0.05, 0]],
  ['kneeR', 'hipR', [0, -0.16, 0]],
  // The sculpted one's boots turn on these
  ['ankleL', 'kneeL', [0, -0.18, 0]],
  ['ankleR', 'kneeR', [0, -0.18, 0]]
]

/** The Crimson, the foreign red hero (`rival.ts`). */
export const RIVAL_BONES: BoneList = [
  ['hips', null, [0, 1.08, 0]],
  ['spine', 'hips', [0, 0.1, 0]],
  ['chest', 'spine', [0, 0.2, 0]],
  ['neck', 'chest', [0, 0.28, 0]],
  ['head', 'neck', [0, 0.04, 0]],
  ['tail0', 'neck', [0, 0.24, -0.2]],
  ['tail1', 'tail0', [0, -0.2, -0.02]],
  ['tail2', 'tail1', [0, -0.2, -0.01]],
  ['tail3', 'tail2', [0, -0.19, 0]],
  ['pack', 'chest', [0, 0.13, -0.19]],
  ['flameL', 'pack', [-0.085, -0.15, -0.03]],
  ['flameR', 'pack', [0.085, -0.15, -0.03]],
  ['shoulderL', 'chest', [-0.33, 0.19, 0]],
  ['elbowL', 'shoulderL', [0, -0.29, 0]],
  ['ward', 'elbowL', [0, -0.26, 0.02]],
  ['shoulderR', 'chest', [0.33, 0.19, 0]],
  ['elbowR', 'shoulderR', [0, -0.29, 0]],
  ['muzzle', 'elbowR', [0.035, -0.56, 0]],
  ['hipL', 'hips', [-0.135, -0.07, 0]],
  ['kneeL', 'hipL', [-0.008, -0.45, 0]],
  ['ankleL', 'kneeL', [0, -0.44, 0]],
  ['hipR', 'hips', [0.135, -0.07, 0]],
  ['kneeR', 'hipR', [0.008, -0.45, 0]],
  ['ankleR', 'kneeR', [0, -0.44, 0]],
  // The shoulder plates of the sculpted one: they follow half of what an arm does
  ['padL', 'chest', [-0.33, 0.19, 0]],
  ['padR', 'chest', [0.33, 0.19, 0]]
]

/** The Icebreaker Brute: the Guardroid's bones (`enemies.ts` `bruteParts`), what it
 *  carries, and two pairs only the sculpted one has: ankles, and shoulder
 *  plates that follow part of what an arm does. */
export const BRUTE_BONES: BoneList = [
  ['hips', null, [0, 1, 0]],
  ['chest', 'hips', [0, 0.38, 0]],
  ['head', 'chest', [0, 0.48, 0.06]],
  ['shoulderL', 'chest', [-0.62, 0.22, 0]],
  ['elbowL', 'shoulderL', [0, -0.42, 0]],
  ['shoulderR', 'chest', [0.62, 0.22, 0]],
  ['elbowR', 'shoulderR', [0, -0.42, 0]],
  ['hipL', 'hips', [-0.22, -0.08, 0]],
  ['kneeL', 'hipL', [0, -0.42, 0]],
  ['hipR', 'hips', [0.22, -0.08, 0]],
  ['kneeR', 'hipR', [0, -0.42, 0]],
  ['boulder', 'chest', [0, 1.38, 0.12]],
  ['shield', 'chest', [0, -0.05, 0.78]],
  ['ankleL', 'kneeL', [0, -0.34, 0]],
  ['ankleR', 'kneeR', [0, -0.34, 0]],
  ['padL', 'chest', [-0.62, 0.22, 0]],
  ['padR', 'chest', [0.62, 0.22, 0]]
]

/** The Steel Hound: thigh, shin and paw to a leg, a tail of three. */
export const HOUND_BONES: BoneList = [
  ['root', null, [0, 0, 0]],
  ['body', 'root', [0, 1.02, 0]],
  ['neck', 'body', [0, 0.18, 0.62]],
  ['head', 'neck', [0, 0.26, 0.3]],
  ['jaw', 'head', [0, -0.14, 0.04]],
  // Its back bends here: the rump tucks under and drives at a gallop
  ['rump', 'body', [0, 0.04, -0.34]],
  ['tail0', 'rump', [0, 0.12, -0.4]],
  ['tail1', 'tail0', [0, 0, -0.34]],
  ['tail2', 'tail1', [0, 0, -0.32]],
  // A dog's legs. In front the elbow points back and the forearm stands
  // straight; behind, the knee points forward, the hock back, and it stands on
  // a short upright foot over its toes.
  ...([[-1, 'L'], [1, 'R']] as const).flatMap(([s, t]): BoneList => [
    [`thighF${t}`, 'body', [s * 0.36, -0.08, 0.5]],
    [`shinF${t}`, `thighF${t}`, [0, -0.34, -0.13]],
    [`pawF${t}`, `shinF${t}`, [0, -0.48, 0.05]],
    [`thighH${t}`, 'rump', [s * 0.36, -0.12, -0.16]],
    [`shinH${t}`, `thighH${t}`, [0, -0.31, 0.17]],
    [`hockH${t}`, `shinH${t}`, [0, -0.31, -0.24]],
    [`pawH${t}`, `hockH${t}`, [0, -0.2, 0]]
  ])
]

/** The Arc Spider's legs: where each hip sits on the thorax (its right side; the
 *  left mirrors it) and how far it fans forward (+) or back (−) from straight
 *  out (rad). The last pair only the sculpted one has: it fights with it. */
export const SPIDER_LEGS: ReadonlyArray<{ x: number; y: number; z: number; fan: number }> = [
  { x: 0.36, y: -0.02, z: 0.3, fan: 0.75 },
  { x: 0.36, y: -0.02, z: 0.02, fan: 0.08 },
  { x: 0.36, y: -0.02, z: -0.26, fan: -0.65 },
  { x: 0.23, y: -0.13, z: 0.43, fan: 1 }
]
/** Hip → knee (up and out), knee → a joint in the shin → foot (down and out), in the leg's own plane. */
export const SPIDER_FEMUR: Readonly<V3> = [0.62, 0.52, 0]
export const SPIDER_SHIN: Readonly<V3> = [0.46, -0.17, 0]
export const SPIDER_FOOT: Readonly<V3> = [0.32, -1.2, 0]

export const SPIDER_BONES: BoneList = [
  ['root', null, [0, 0, 0]],
  ['body', 'root', [0, 0.85, 0]],
  ['head', 'body', [0, 0.02, 0.42]],
  ['abdomen', 'body', [0, 0.1, -0.42]],
  ...([[-1, 'L'], [1, 'R']] as const).flatMap(([s, t]): BoneList => [
    [`fang${t}`, 'head', [s * 0.1, -0.1, 0.22]],
    ...SPIDER_LEGS.flatMap(({ x, y, z, fan }, i): BoneList => [
      [`hip${i}${t}`, 'body', [s * x, y, z], [0, -s * fan, 0]],
      [`knee${i}${t}`, `hip${i}${t}`, [s * SPIDER_FEMUR[0], SPIDER_FEMUR[1], 0]],
      [`shin${i}${t}`, `knee${i}${t}`, [s * SPIDER_SHIN[0], SPIDER_SHIN[1], 0]],
      [`foot${i}${t}`, `shin${i}${t}`, [s * SPIDER_FOOT[0], SPIDER_FOOT[1], 0]]
    ])
  ])
]
