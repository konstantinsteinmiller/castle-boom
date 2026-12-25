import { Color, ExtrudeGeometry, Shape, Vector2, type BufferGeometry } from 'three'
import { RigBuilder, sph, ell, torus, rcyl, rcone, rbox, lathe, pose, nudge, scaleBone, stripUv, type Rig } from '../kit'
import { GYRO_CORE_Y } from '../figureBones'
import { newPhase, phaseAt, type Phase } from '../spring'

/**
 * ─── The Saw Gyro (the Rotor Run's challenge mini-boss) ──────────────────────
 *
 * A battle top: a hazard-yellow hull that spins on a steel point, a skirt of
 * saw teeth round its waist with a red-hot rim, and on its crown the gyro
 * core — a cyan sphere in a spinning gimbal, closed under three armour
 * petals. A visor ring that does not spin carries its one long eye, so it
 * always looks at Flux while the rest of it whirls.
 *
 * Its tells (`GyroPose`), all big:
 *  - SPIN-UP (the ricochet): it leans back on its point, the skirt blurring
 *    faster and faster (`spinUp`), sparks pouring off the teeth;
 *  - LAUNCH (the saw blades): it squats, the skirt flaring wide (`flare`);
 *  - DIZZY (after a big ricochet): it wobbles round on its point like a top
 *    running down (`dizzy`) and the petals fall open — the core is bare.
 * The glow (rim, core, eye) follows `heat`.
 *
 * `buildSawBlade` is one of the blades it throws (`sim/miniBoss/sawGyro.ts`
 * rolls them along their lanes).
 *
 * Proportions in metres at scale 1: ~1.85 m tall, the skirt 2.4 m across.
 */

export const GYRO_COLORS = {
  hull: '#e8a62a',
  dark: '#2c2d34',
  steel: '#b9c1cc',
  band: '#1c1d23',
  hot: '#ff5a2a',
  core: '#5ff0ff',
  eye: '#fff07a'
}

export interface GyroPose {
  /** The wobble's precession and the gimbal's turn (integrated: their
   *  rates change with the dizziness and the heat, their angles never jump). */
  prec: Phase
  gimbal: Phase
  /** The spin's rate (rad/s), eased after the AI's. */
  spinRate: number
  /** The hull's and the skirt's turn (radians; the AI spins them). */
  spinA: number
  sawA: number
  /** The ricochet's wind-up: leaning back, the skirt blurring. */
  spinUp: number
  /** The blades' wind-up: squat, skirt flared. */
  flare: number
  /** Dizzy after a big ricochet: wobbling round, the petals open. */
  dizzy: number
  /** Mid-ricochet: tipped into its run. */
  rush: number
  /** Leaning the way it runs (−1..1: to its side, forwards). */
  leanX: number
  leanZ: number
  heat: number
  dying: number
  time: number
}

export const newGyroPose = (): GyroPose => ({ prec: newPhase(), gimbal: newPhase(), spinRate: 4, spinA: 0, sawA: 0, spinUp: 0, flare: 0, dizzy: 0, rush: 0, leanX: 0, leanZ: 0, heat: 1, dying: 0, time: 0 })

export const GYRO_SCALE = 1.1

export { GYRO_CORE_Y }

export const buildSawGyro = (c = GYRO_COLORS): Rig => {
  const rig = sawGyroParts(c).build({ outline: 0.022, height: 1.85 * GYRO_SCALE })
  rig.root.scale.setScalar(GYRO_SCALE)
  return rig
}

export const sawGyroParts = (c = GYRO_COLORS): RigBuilder => {
  const b = new RigBuilder()
  b.bone('root', null, [0, 0, 0])
    // The pivot is its point on the floor: it tips and wobbles round it.
    .bone('body', 'root', [0, 0.02, 0])
    .bone('spin', 'body', [0, 0, 0])
    .bone('skirt', 'body', [0, 0.66, 0])
    .bone('core', 'body', [0, GYRO_CORE_Y, 0])
    .bone('gimbal', 'core', [0, 0, 0])
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2
    b.bone(`petal${k}`, 'body', [Math.sin(a) * 0.14, 1.36, Math.cos(a) * 0.14], [0, a, 0])
  }

  // ── The hull: a top's profile, point to crown, spinning ──
  b.part('spin', lathe([[0, 0], [0.07, 0.04], [0.28, 0.3], [0.58, 0.56], [0.76, 0.76], [0.8, 0.92], [0.72, 1.12], [0.52, 1.28], [0.3, 1.36], [0.16, 1.4], [0, 1.41]], 24), c.hull)
  // The steel point it spins on.
  b.part('spin', rcone(0.02, 0.12, 0.22, 0.01, 12), c.steel, { p: [0, 0.1, 0] })
  // Hazard bands round the hull, and its bolts (they show it spinning).
  b.part('spin', torus(0.66, 0.045, 8, 28), c.band, { p: [0, 0.58, 0], r: [Math.PI / 2, 0, 0] })
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2
    b.part('spin', rbox(0.16, 0.2, 0.08, 0.4), k % 2 ? c.band : c.dark, { p: [Math.sin(a) * 0.8, 0.86, Math.cos(a) * 0.8], r: [0, a, 0] })
  }
  b.part('spin', torus(0.42, 0.04, 8, 24), c.dark, { p: [0, 1.31, 0], r: [Math.PI / 2, 0, 0] })

  // ── The visor ring: it does not spin; the long eye looks at Flux ──
  b.part('body', torus(0.79, 0.06, 8, 32), c.dark, { p: [0, 1.04, 0], r: [Math.PI / 2, 0, 0] })
  b.part('body', rbox(0.62, 0.12, 0.12, 0.5), c.dark, { p: [0, 1.04, 0.8] })
  b.part('body', rbox(0.5, 0.07, 0.06, 0.5), c.eye, { p: [0, 1.04, 0.87], glow: true, outline: false })

  // ── The saw skirt: a steel disc, teeth round its rim, a red-hot edge ──
  b.part('skirt', rcyl(1.08, 0.08, 0.03, 40, 2), c.steel)
  b.part('skirt', torus(1.0, 0.03, 6, 48), c.hot, { p: [0, 0.055, 0], r: [Math.PI / 2, 0, 0], glow: true, outline: false })
  for (let k = 0; k < 18; k++) {
    const a = (k / 18) * Math.PI * 2
    // A tooth: a short cone pointing out and raked forward (the way it spins):
    // its axis turned from up to +x, then round to its place on the rim.
    b.part('skirt', rcone(0.08, 0.008, 0.22, 0.006, 6), c.steel, {
      p: [Math.sin(a) * 1.13, 0, Math.cos(a) * 1.13], r: [0, a - Math.PI / 2 + 0.5, -Math.PI / 2], outline: false
    })
  }

  // ── The crown: the gyro core in its gimbal, under three petals ──
  b.part('core', sph(0.24, 16, 12), c.core, { glow: true, outline: false })
  b.part('gimbal', torus(0.25, 0.02, 6, 28), c.steel)
  b.part('gimbal', torus(0.24, 0.018, 6, 28), c.steel, { r: [Math.PI / 2, 0, 0] })
  for (let k = 0; k < 3; k++) {
    // A shell tile wrapped round the core: from over its top down past its
    // side to the hull, its inner face clear of the core (no part inside
    // another's face); shut, the three hide it but for a glint at the top.
    b.part(`petal${k}`, ell(0.32, 0.05, 0.34, 14, 8), c.hull, { p: [0, 0.24, 0.18], r: [0.9, 0, 0] })
    b.part(`petal${k}`, ell(0.05, 0.03, 0.24, 8, 6), c.band, { p: [0, 0.268, 0.215], r: [0.9, 0, 0] })
  }
  return b
}

/** A saw blade on edge (its axle along x), its teeth hooked the way it rolls. */
const hooked = (r: number, tip: number, thick: number): BufferGeometry => {
  const n = 14
  const pts: Vector2[] = []
  for (let k = 0; k < n; k++) {
    for (const [at, out] of [[0, 0], [0.35, 0.3], [0.7, 0.72], [1.02, 1], [0.93, 0.45]] as const) {
      const a = ((k + at) / n) * Math.PI * 2
      const q = r + (tip - r) * out
      pts.push(new Vector2(-Math.sin(a) * q, Math.cos(a) * q))
    }
  }
  const g = stripUv(new ExtrudeGeometry(new Shape(pts), { depth: thick, bevelEnabled: false }))
  g.translate(0, 0, -thick / 2)
  g.rotateY(Math.PI / 2)
  g.setIndex(Array.from({ length: g.attributes.position!.count }, (_, i) => i))
  return g
}

/** One of its saw blades: a toothed disc on edge, a hot rim, rolling on `spin`. */
export const sawBladeParts = (c = GYRO_COLORS): RigBuilder => {
  const b = new RigBuilder()
  b.bone('root', null, [0, 0, 0]).bone('spin', 'root', [0, 0.42, 0])
  // Hooked teeth as on its ring, a red-hot edge standing out past the steel
  b.part('spin', hooked(0.315, 0.455, 0.05), c.steel, { outline: false })
  b.part('spin', hooked(0.34, 0.485, 0.022), c.hot, { glow: true, outline: false })
  b.part('spin', rcyl(0.27, 0.075, 0.012, 24, 2), c.dark, { r: [0, 0, Math.PI / 2], outline: false })
  b.part('spin', torus(0.2, 0.018, 6, 24), c.hot, { p: [0.036, 0, 0], r: [0, Math.PI / 2, 0], glow: true, outline: false })
  b.part('spin', torus(0.2, 0.018, 6, 24), c.hot, { p: [-0.036, 0, 0], r: [0, Math.PI / 2, 0], glow: true, outline: false })
  b.part('spin', sph(0.085, 10, 8), c.steel)
  return b
}

export const buildSawBlade = (c = GYRO_COLORS): Rig => sawBladeParts(c).build({ outline: 0.018, height: 0.84 })

const _heat = new Color()

export const poseSawGyro = (rig: Rig, p: GyroPose): void => {
  const T = p.time
  // The wobble: a top running down circles its tilt round its point.
  const prec = phaseAt(p.prec, T, 4 + 4 * p.dizzy)
  // (Dizzy, its core swings ~0.25 m off its axis: still inside the weak spot.)
  const tilt = 0.03 + 0.14 * p.dizzy + 0.12 * p.dying
  pose(rig, 'body', -0.28 * p.spinUp + 0.22 * p.rush + 0.2 * p.leanZ + Math.sin(prec) * tilt, 0, Math.cos(prec) * tilt - 0.2 * p.leanX)
  // The squat: the crown drops and the skirt flares.
  nudge(rig, 'body', 0, -0.12 * p.flare - 0.1 * p.dying, 0)
  pose(rig, 'spin', 0, p.spinA, 0)
  pose(rig, 'skirt', 0, p.sawA, 0)
  scaleBone(rig, 'skirt', 1 + 0.16 * p.flare + 0.05 * p.spinUp, 1, 1 + 0.16 * p.flare + 0.05 * p.spinUp)
  pose(rig, 'gimbal', phaseAt(p.gimbal, T, 2 + 6 * p.heat), T * 1.3, 0)
  // The petals: shut, fluttering in the spin-up, wide open when dizzy.
  const sculpt = !!rig.bones.tip
  for (let k = 0; rig.bones[`petal${k}`]; k++) {
    // (The sculpt's are taller: they lean out less, no two alike)
    const open = (sculpt ? 0.86 + 0.14 * Math.sin(k * 2.4) : 1.25) * p.dizzy + 0.08 * p.spinUp * Math.sin(T * 40 + k) + 0.6 * p.dying
    pose(rig, `petal${k}`, open, 0, 0)
  }
  if (sculpt) {
    // Its point: up into the collar as it squats, not into the floor
    pose(rig, 'tip', 0, p.sawA, 0)
    nudge(rig, 'tip', 0, 0.12 * p.flare + 0.1 * p.dying, 0)
    pose(rig, 'gimbal2', T * -1.7, 0, phaseAt(p.gimbal, T, 2 + 6 * p.heat) * -0.7)
    // The face: it frowns down on a wind-up and in its run; dizzy, its brow
    // slides up askew and the eye flutters; now and then it blinks
    const cross = Math.min(1, p.spinUp + p.flare + p.rush)
    const blink = Math.max(0, 1 - Math.abs((T % 3.7) - 0.09) / 0.09) * (1 - cross)
    const flutter = p.dizzy * (0.35 + 0.25 * Math.sin(T * 13) * Math.sin(T * 5.3))
    scaleBone(rig, 'eye', 1, Math.max(0.08, (1 - 0.92 * blink) * (1 - 0.18 * cross) * (1 - flutter) * (1 - 0.9 * p.dying)), 1)
    nudge(rig, 'brow', 0, 0.04 * p.dizzy - 0.028 * cross - 0.03 * blink - 0.02 * p.dying, 0)
    pose(rig, 'brow', 0, 0, 0.07 * p.dizzy * Math.sin(T * 4.1))
  }
  scaleBone(rig, 'core', 1 + 0.18 * p.dizzy * (0.5 + 0.5 * Math.sin(T * 8)))
  const flick = 1 + 0.15 * Math.sin(T * 29) * Math.min(1, p.heat - 1)
  const k = Math.max(0.25, p.heat * flick * (1 - 0.7 * p.dying))
  _heat.setRGB(k, k, k)
  rig.glowMaterial.color.copy(_heat)
}

export const poseSawBlade = (rig: Rig, roll: number): void => {
  pose(rig, 'spin', roll, 0, 0)
}
