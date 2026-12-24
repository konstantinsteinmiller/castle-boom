import type { MASTER_BONES } from './masterBones'

/**
 * Dr. Vex's skeleton: bone, parent, offset from the parent, its turn at rest.
 * The pod drawn in code (`vexMk1.ts`) and the sculpted one (`sculpted.ts`,
 * tools/blender/vex_mk1.py) hang on the same bones, so `poseVex` moves both.
 */

type V3 = [number, number, number]

/** The hull ellipsoid's radii (x, y, z). */
export const HULL: V3 = [1.0, 0.68, 0.88]
/** How far the armour plates stand off the hull. */
export const PLATE = 0.05

/** A point on the hull grown by `grow` (three's sphere angles: `th` from the
 *  top, `ph` π/2 = the front). */
export const on = (th: number, ph: number, grow: number): V3 => [
  -(HULL[0] + grow) * Math.cos(ph) * Math.sin(th),
  (HULL[1] + grow) * Math.cos(th),
  (HULL[2] + grow) * Math.sin(ph) * Math.sin(th)
]

/** The carapace: four plates round the back and sides, `GAP_F` of azimuth
 *  left open either side of the face, `GAP` between plates. */
export const GAP_F = 0.5
export const GAP = 0.07
export const LEN_U = (2 * Math.PI - 2 * GAP_F - 3 * GAP) / 4
/** Plate 0 (his left flank, toward the front) tears loose in phase 2: it
 *  hangs off its top edge, on its own bone at that hinge. */
export const TORN_PH = Math.PI / 2 + GAP_F + LEN_U / 2
export const HINGE = on(0.21 * Math.PI, TORN_PH, PLATE)
/** Where its wound is: the opening the plate leaves, on the hull. */
export const WOUND = on(0.33 * Math.PI, TORN_PH, 0.04)

/** Where the phase-2 crack runs: the faceplate's forehead. */
export const CRACK_AT: V3 = [0.12, 0.46, 0.84]
/** Smoke puffs over the phase-2 wound. */
export const PUFFS = 3
/** The finger bones of a claw (three, 120° apart round the wrist, one in front). */
export const FINGERS = 3
/** The hover thrusters (x, z). */
export const UNDER: Array<[number, number]> = [[-0.3, 0.25], [0.3, 0.25], [-0.3, -0.25], [0.3, -0.25]]

type Row = readonly [name: string, parent: string | null, p: Readonly<V3>, r?: Readonly<V3>]
const sides = (f: (sd: -1 | 1, t: 'L' | 'R') => Row[]): Row[] => [...f(-1, 'L'), ...f(1, 'R')]
const times = (n: number, f: (i: number) => Row): Row[] => Array.from({ length: n }, (_, i) => f(i))

export const VEX_BONES: typeof MASTER_BONES = [
  ['body', null, [0, 0, 0]],
  ['dome', 'body', [0, 0.62, 0]],
  ['pilot', 'dome', [0, 0.3, 0.03]],
  ['handL', 'dome', [-0.27, 0.2, 0.06]],
  ['handR', 'dome', [0.27, 0.2, 0.06]],
  ['beacon', 'dome', [0, 0.6, 0]],
  ['clawL', 'body', [-0.86, -0.05, 0.12]],
  ['clawR', 'body', [0.86, -0.05, 0.12]],
  ['muzzleL', 'clawL', [0, -0.76, 0.04]],
  ['muzzleR', 'clawR', [0, -0.78, 0.04]],
  ...sides((_sd, t) => times(FINGERS, i => [`pin${t}${i}`, `claw${t}`, [0, -0.5, 0.04], [0, (i / FINGERS) * Math.PI * 2, 0]])),
  ['cannon', 'body', [0, -0.5, 0.52]],
  ['orb', 'cannon', [0, 0, 0.36]],
  ['mortar', 'body', [0, 0.44, -0.6], [-0.55, 0, 0]],
  ['antL', 'body', [-0.42, 0.55, -0.35], [-0.2, 0, 0.3]],
  ['antR', 'body', [0.42, 0.55, -0.35], [-0.2, 0, -0.3]],
  ['core', 'body', [0, -0.7, 0]],
  ['lobL', 'mortar', [-0.13, 0.4, 0]],
  ['lobR', 'mortar', [0.13, 0.4, 0]],
  ['tipL', 'antL', [0, 0.5, 0]],
  ['tipR', 'antR', [0, 0.5, 0]],
  // Phase 2: the torn plate, the wound's sparks and smoke, a cracked face,
  // two alarm sirens, Vex fuming
  ['plate', 'body', HINGE],
  ['spark', 'body', WOUND],
  ['crack', 'body', CRACK_AT],
  ['sirenL', 'body', [-0.55, 0.53, 0.25]],
  ['sirenR', 'body', [0.55, 0.53, 0.25]],
  ['lampL', 'sirenL', [0, 0.045, 0]],
  ['lampR', 'sirenR', [0, 0.045, 0]],
  ['fume', 'pilot', [0.13, 0.12, 0.06]],
  ...times(PUFFS, i => [`puff${i}`, 'body', WOUND]),
  ...UNDER.map(([x, z], i): Row => [`jet${i}`, 'body', [x, -0.76, z]]),
  ...sides((sd, t) => [[`jetB${t}`, 'body', [sd * 0.36, -0.12, -0.91], [Math.PI / 2, 0, 0]]])
]
