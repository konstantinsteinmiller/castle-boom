import type { V3 } from './kit'
import { LEG, legWay } from './spiderLegs'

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

/** The Ice Golem: the Brute's, and a jaw to breathe frost through. */
export const ICE_BONES: BoneList = [...BRUTE_BONES, ['jaw', 'head', [0, 0.03, 0.02]]]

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

/** The Lodestone Golem: the crate's bones, its scrap on six of their own; only
 *  the sculpted one has a head, shoulder blocks and ankles that move. */
export const LODE_BONES: BoneList = [
  ['root', null, [0, 0, 0]],
  ['body', 'root', [0, 1.15, 0]],
  ['visor', 'body', [0, 0.14, 0.5]],
  ...([[-1, 'L'], [1, 'R']] as const).flatMap(([s, t]): BoneList => [
    [`shoulder${t}`, 'body', [s * 0.76, 0.24, 0]],
    [`elbow${t}`, `shoulder${t}`, [0, -0.42, 0]],
    [`hand${t}`, `elbow${t}`, [0, -0.4, 0]],
    [`hip${t}`, 'body', [s * 0.3, -0.45, 0.02]],
    [`knee${t}`, `hip${t}`, [0, -0.32, 0]]
  ]),
  ...Array.from({ length: 6 }, (_, k): BoneList[number] => {
    const a = (k / 6) * Math.PI * 2
    return [`scrap${k}`, 'root', [Math.sin(a) * 1.35, 1.8, Math.cos(a) * 1.35]]
  }),
  ['head', 'body', [0, 0.34, 0.02]],
  ['padL', 'body', [-0.76, 0.24, 0]],
  ['padR', 'body', [0.76, 0.24, 0]],
  ['ankleL', 'kneeL', [0, -0.24, 0]],
  ['ankleR', 'kneeR', [0, -0.24, 0]]
]

/** The Burrow Wyrm's body segments, head to tail; each one's radius (m); the
 *  way from the head to the first, and between two (m). */
export const WYRM_SEGS = 8
export const wyrmSegR = (i: number): number => 0.5 - (0.24 * i) / (WYRM_SEGS - 1)
export const WYRM_NECK = 0.78
export const WYRM_GAP = 0.6

/** The Burrow Wyrm: every segment off the root (the fight lays them along the
 *  way the head has gone); only the sculpted one has a lower jaw, and its two
 *  hooks go with that. */
export const WYRM_BONES: BoneList = [
  ['root', null, [0, 0, 0]],
  ['head', 'root', [0, 0.5, 0]],
  ['drill', 'head', [0, 0, 0.42]],
  ['jaw', 'head', [0, -0.16, -0.12]],
  ['jawL', 'jaw', [-0.4, 0.06, 0.46]],
  ['jawR', 'jaw', [0.4, 0.06, 0.46]],
  ...Array.from({ length: WYRM_SEGS }, (_, i): BoneList[number] => [`seg${i}`, 'root', [0, wyrmSegR(i), -(WYRM_NECK + i * WYRM_GAP)]])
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

/** The Puffer Matriarch: her body's radius at build size (m), the little ones
 *  round her, how deep a spine's root sits in her skin (m). */
export const MATRIARCH_R = 0.95
export const MATRIARCH_ESCORTS = 3
export const SPINE_ROOT = 0.06

/** Her spines [yaw, pitch]: rings of them round the body, clear of the crown and the face. */
export const PUFFER_SPINES: ReadonlyArray<readonly [number, number]> = ([[-0.75, 9], [-0.25, 13], [0.25, 13], [0.7, 10]] as const).flatMap(([pitch, n]) =>
  Array.from({ length: n }, (_, k) => [(k / n) * Math.PI * 2 + pitch * 0.7, pitch] as const)
    // Not over her face (the eyes and the lips).
    .filter(([yaw]) => !(Math.abs(Math.atan2(Math.sin(yaw), Math.cos(yaw))) < 0.75 && pitch > -0.5)))

/** A spine's outward direction (unit, in the body's frame): the normal of
 *  her skin where it is rooted. */
export const spineDir = (yaw: number, pitch: number): [number, number, number] =>
  [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)]

/** The Puffer Matriarch: a bone to every spine, at its root. (The drawn one's
 *  spine bones are turned along the spine; these are not: a pose only scales them.) */
export const PUFFER_BONES: BoneList = [
  ['root', null, [0, 0, 0]],
  ['body', 'root', [0, 0, 0]],
  ['crown', 'body', [0, MATRIARCH_R * 0.86, -0.05]],
  ['lips', 'body', [0, -0.18, MATRIARCH_R * 0.95]],
  ['finL', 'body', [-MATRIARCH_R * 0.95, -0.05, -0.05]],
  ['finR', 'body', [MATRIARCH_R * 0.95, -0.05, -0.05]],
  ['tail', 'body', [0, 0.02, -MATRIARCH_R * 0.95]],
  ...Array.from({ length: MATRIARCH_ESCORTS }, (_, k): BoneList[number] => {
    const a = (k / MATRIARCH_ESCORTS) * Math.PI * 2
    return [`esc${k}`, 'root', [Math.sin(a) * 1.65, 0, Math.cos(a) * 1.65]]
  }),
  ...PUFFER_SPINES.map(([yaw, pitch], i): BoneList[number] => {
    const [x, y, z] = spineDir(yaw, pitch)
    const r = MATRIARCH_R - SPINE_ROOT
    return [`sp${i}`, 'body', [x * r, y * r, z * r]]
  })
]

/** The Glitch Stalker. Only the sculpted one has hips that stay on the wheel's
 *  axle, a waist between them and the chest, shoulder plates that follow part of
 *  what an arm does, and pixels come loose. */
export const STALKER_WHEEL = 0.4
export const STALKER_BONES: BoneList = [
  ['root', null, [0, 0, 0]],
  ['body', 'root', [0, 0.82, 0]],
  ['head', 'body', [0, 1.12, 0.2]],
  ['visor', 'head', [0, 0.02, 0.25]],
  ['wheel', 'root', [0, STALKER_WHEEL, 0]],
  ['cape0', 'body', [0, 0.92, -0.3]],
  ['cape1', 'cape0', [0, -0.42, -0.04]],
  ['cape2', 'cape1', [0, -0.4, -0.04]],
  ...([[-1, 'L'], [1, 'R']] as const).flatMap(([s, t]): BoneList => [
    [`arm${t}`, 'body', [s * 0.42, 0.82, 0.02]],
    [`fore${t}`, `arm${t}`, [0, -0.48, 0.04]]
  ]),
  ['hips', 'root', [0, STALKER_WHEEL, 0]],
  ['waist0', 'root', [0, 1.085, 0]],
  ['waist1', 'root', [0, 1.185, 0.012]],
  ['padL', 'body', [-0.42, 0.82, 0.02]],
  ['padR', 'body', [0.42, 0.82, 0.02]],
  ['bits', 'body', [0, 0.6, -0.2]]
]

/** The Saw Gyro. The hull (`spin`) and the saw ring (`skirt`) whirl, the belt
 *  with the face on it (`body`) looks at Flux. Only the sculpted one has a point
 *  that slides into its collar, an eye and a brow that move, a second gimbal ring
 *  and five petals (the drawn one's are three, nearer the middle). */
export const GYRO_CORE_Y = 1.52
export const GYRO_PETALS = 5
export const GYRO_BONES: BoneList = [
  ['root', null, [0, 0, 0]],
  ['body', 'root', [0, 0.02, 0]],
  ['spin', 'body', [0, 0, 0]],
  ['skirt', 'body', [0, 0.66, 0]],
  ['core', 'body', [0, GYRO_CORE_Y, 0]],
  ['gimbal', 'core', [0, 0, 0]],
  ['gimbal2', 'core', [0, 0, 0]],
  ['tip', 'body', [0, 0, 0]],
  ['eye', 'body', [0, 0.955, 0.9]],
  ['brow', 'body', [0, 1.08, 0.86]],
  ...Array.from({ length: GYRO_PETALS }, (_, k): BoneList[number] => {
    const a = ((k + 0.5) / GYRO_PETALS) * Math.PI * 2
    return [`petal${k}`, 'body', [Math.sin(a) * 0.372, 1.385, Math.cos(a) * 0.372], [0, a, 0]]
  })
]

/** The Sentinel Prototype's (`tools/blender/sentinel_prototype.py`): the drawn
 *  one's hull, turret, eye, pod and drones where they are, and of its own a brow,
 *  five wheels a side, and treads that run: of the links there are the front bend
 *  (`beltF`), the run on the floor (`beltB`) and the back bend (`beltR`), each
 *  moved on by less than a link and back again (the guard hides the rest). */
export const SENTINEL_LINK = 0.157
export const SENTINEL_BEND = 0.3
export const SENTINEL_WHEEL_R = [0.3, 0.17, 0.17, 0.17, 0.3] as const
const AXLE = 0.7065
export const SENTINEL_BONES: BoneList = [
  ['root', null, [0, 0, 0]],
  ['hull', 'root', [0, 0.95, 0]],
  ['turret', 'hull', [0, 0.62, 0.02]],
  ['eye', 'turret', [0, 0.05, 0.48]],
  ['brow', 'turret', [0, 0.27, 0.4]],
  ['mortar', 'hull', [0, 1.19, -0.74]],
  ['ring', 'root', [0, 1.35, 0]],
  ...([[-1, 'L'], [1, 'R']] as const).flatMap(([s, t]): BoneList[number][] => [
    [`tread${t}`, 'root', [s * 0.82, 0.36, 0]],
    [`beltF${t}`, `tread${t}`, [0, 0, AXLE]],
    [`beltB${t}`, `tread${t}`, [0, 0, 0]],
    [`beltR${t}`, `tread${t}`, [0, 0, -AXLE]],
    ...([[-AXLE, 0], [-0.34, -0.13], [0, -0.13], [0.34, -0.13], [AXLE, 0]] as const).map(([z, y], i): BoneList[number] => [`wheel${t}${i}`, `tread${t}`, [0, y, z]])
  ]),
  ...[0, 1, 2].map((k): BoneList[number] => {
    const a = (k / 3) * Math.PI * 2
    return [`drone${k}`, 'ring', [Math.sin(a) * 1.75, 0, Math.cos(a) * 1.75], [0, a, 0]]
  })
]

/** The Warden: the drawn one's body, shutters and gun, and of the sculpted
 *  one's own the two halves of the shell on its back (its drones climb out of
 *  there) and six legs (`spiderLegs.ts`). */
export const WARDEN_BONES: BoneList = [
  ['body', null, [0, LEG.body, 0]],
  ['shutL', 'body', [-0.02, 0, 0.3]],
  ['shutR', 'body', [0.02, 0, 0.3]],
  ['gun', 'body', [0, 0.32, 0.2]],
  ['sacL', 'body', [-0.16, -0.02, -0.66]],
  ['sacR', 'body', [0.16, -0.02, -0.66]],
  ...[0, 1, 2, 3, 4, 5].flatMap((k): BoneList[number][] => {
    const a = legWay(k)
    return [
      [`leg${k}`, 'body', [Math.sin(a) * LEG.hip, LEG.hipY, Math.cos(a) * LEG.hip], [0, a, 0]],
      [`shin${k}`, `leg${k}`, [0, LEG.kneeY, LEG.knee - LEG.hip]]
    ]
  })
]

/** The Bulwark: the drawn one's (the Shield Trooper's), and of the sculpted
 *  one's own the energy pane in its shield's frame and two ankles
 *  (`plantFeet.ts`). */
export const BULWARK_BONES: BoneList = [
  ['hips', null, [0, 0.72, 0]],
  ['chest', 'hips', [0, 0.26, 0]],
  ['head', 'chest', [0, 0.28, 0]],
  ['shoulderL', 'chest', [-0.3, 0.12, 0]],
  ['elbowL', 'shoulderL', [0, -0.24, 0]],
  ['pane', 'elbowL', [0.02, -0.18, 0.22]],
  ['shoulderR', 'chest', [0.3, 0.12, 0]],
  ['elbowR', 'shoulderR', [0, -0.24, 0]],
  ['hipL', 'hips', [-0.13, -0.06, 0]],
  ['kneeL', 'hipL', [0, -0.3, 0]],
  ['footL', 'kneeL', [0, -0.25, 0]],
  ['hipR', 'hips', [0.13, -0.06, 0]],
  ['kneeR', 'hipR', [0, -0.3, 0]],
  ['footR', 'kneeR', [0, -0.25, 0]]
]

/** The Glow Stalker: the drawn one's, and of the sculpted one's own its ears
 *  and its tail (`poseStalker`). */
export const NIGHT_BONES: BoneList = [
  ['body', null, [0, 0, 0]],
  ['head', 'body', [0, 1.05, 0.15]],
  ['armL', 'body', [-0.3, 0.85, 0]],
  ['armR', 'body', [0.3, 0.85, 0]],
  ['wheel', 'body', [0, 0.22, 0]],
  ['earL', 'head', [-0.185, 0.165, -0.1]],
  ['earR', 'head', [0.185, 0.165, -0.1]],
  ['tail', 'body', [0, 0.5, -0.19]]
]

/** The Grand Master Bot (`sim/grandMaster.ts`): every part twice, the part (it
 *  drops out of the sky, falls off) and in it the joint it moves round; the
 *  wings on the body's, each with five feathers. Only the sculpted one stands
 *  on them; the drawn one's joints are groups in the same places. */
const GM_JOINTS = { footL: [-1.6, 0, 0], footR: [1.6, 0, 0], body: [0, 3.5, 0], armL: [-2.9, 6.3, 0], armR: [2.9, 6.3, 0], head: [0, 6.85, 0] } as const
/** The right hip, and how high the knees are (m). */
export const GM_HIP = [1.32, 3.12] as const
export const GM_KNEE_Y = 2.3
/** Where feather `k` hangs under the wing's two spars. */
const gmFeather = (s: number, k: number): V3 => {
  const d = 0.9 + k * 1.1
  const [a, b] = [Math.min(d, 3.2), Math.max(0, d - 3.2)]
  return [s * (Math.cos(0.42) * a + Math.cos(0.2) * b), Math.sin(0.42) * a - Math.sin(0.2) * b, 0]
}
export const GM_BONES: BoneList = [
  ['giant', null, [0, 0, 0]],
  ...Object.entries(GM_JOINTS).flatMap(([id, at]): BoneList[number][] => [[`${id}Part`, 'giant', [0, 0, 0]], [id, `${id}Part`, at]]),
  ['wings', 'bodyPart', [0, 0, 0]],
  ...([[-1, 'L'], [1, 'R']] as const).flatMap(([s, t]): BoneList[number][] => [
    [`wing${t}`, 'wings', [s * 1.5, 6, -2.15]],
    ...[0, 1, 2, 3, 4].map((k): BoneList[number] => [`feather${t}${k}`, `wing${t}`, gmFeather(s, k)])
  ]),
  // Its thighs hang from the hips and follow the knees
  ['thighL', 'footLPart', [-GM_HIP[0], GM_HIP[1], 0]],
  ['thighR', 'footRPart', [GM_HIP[0], GM_HIP[1], 0]]
]
