import { pose, type Rig } from './kit'
import { RUN_BETA, TAU, frac, legAt, swingA, type EnemyMotion, type GaitSpec, type LegSample } from './motion'

/**
 * ─── The planted-foot gait on a hip/knee rig ─────────────────────────────────
 *
 * Shared by the machines (models/enemies.ts) and the humanoid bosses
 * (models/bosses.ts). `gaitLegs` samples both legs at the frame's stride phase
 * (m.phase, advanced by distance in the sim); the pose helpers then turn that
 * into hip/knee rotations and the hips' drop. Module scratch, no allocations:
 * call `gaitLegs` first, then read `legL`, `legR`, `gaitDir` or pose.
 */

export const legL: LegSample = { th: 0, knee: 0, stance: true }
export const legR: LegSample = { th: 0, knee: 0, stance: false }
/** Unit travel direction in the body frame (f: +Z, s: +X), the swing
 *  amplitude, and the outward bias that keeps side-steps apart. */
export const gaitDir = { f: 1, s: 0, a: 0, bias: 0 }

/** Both legs at the frame's stride phase. `wk` = gaitAmp(m.walk). */
export const gaitLegs = (g: GaitSpec, m: EnemyMotion, wk: number): void => {
  // The smoothed direction shrinks toward zero while it turns round (a
  // backpedal); its length scales the swing, so the unit direction can flip
  // while the legs are near neutral instead of snapping them across.
  const mag = Math.hypot(m.fwd, m.side)
  gaitDir.f = mag > 1e-6 ? m.fwd / mag : 1
  gaitDir.s = mag > 1e-6 ? m.side / mag : 0
  gaitDir.a = swingA(g, m.walk, gaitDir.s) * Math.min(1, mag) * (1 - m.dash)
  // Side-steps: each foot sweeps OUTWARD of its own hip (step, close, step),
  // so the legs never cross whatever the amplitude.
  gaitDir.bias = gaitDir.a * Math.abs(gaitDir.s)
  const sA = Math.sin(gaitDir.a)
  const u = frac(m.phase / TAU)
  // A shorter step lifts the foot less, and a side-step is a low shuffle
  const knee = g.knee * Math.min(wk, gaitDir.a / g.A) * (1 - 0.5 * Math.abs(gaitDir.s))
  legAt(u, sA, g.beta, knee, legL)
  legAt(frac(u + 0.5), sA, g.beta, knee, legR)
}

/** Hips drop that keeps the stance sole on the floor (inverted pendulum). */
export const stanceDrop = (g: GaitSpec): number => {
  const st = legL.stance ? legL : legR
  const out = st === legR ? gaitDir.bias : -gaitDir.bias
  return g.L * (1 - Math.cos(Math.hypot(st.th * gaitDir.f, st.th * gaitDir.s + out)))
}

/** The run's body: how far it sinks onto the planted leg, how high it flies
 *  off it, how high a foot swings through under it (shares of the leg). */
const RUN_DIP = 0.1
const RUN_HOP = 0.055
const RUN_LIFT = 0.5

/** One running leg at cycle position `u`, the hips `h` over the floor: the
 *  foot is placed first (flat on the floor while it stands), the hip and the
 *  knee bend to reach it. Blended into `out` by `k`. */
const runLeg = (u: number, h: number, x: number, L: number, thigh: number, k: number, out: LegSample): void => {
  const stance = u < RUN_BETA
  const s = (u - RUN_BETA) / (1 - RUN_BETA)
  const z = stance ? x * (1 - (2 * u) / RUN_BETA) : -x * Math.cos(Math.PI * s)
  // (The heel comes up behind him first, then the knee swings it through)
  const y = stance ? 0 : RUN_LIFT * L * Math.sin(Math.PI * s) * (1.25 - 0.6 * s)
  const shin = L - thigh
  const d = Math.max(Math.abs(thigh - shin) + 0.02, Math.min(L * 0.999, Math.hypot(z, h - y)))
  const knee = Math.PI - Math.acos((thigh * thigh + shin * shin - d * d) / (2 * thigh * shin))
  const hip = Math.atan2(z, h - y) + Math.acos((thigh * thigh + d * d - shin * shin) / (2 * thigh * d))
  out.th += (hip - out.th) * k
  out.knee += (knee - out.knee) * k
  if (k > 0.5) out.stance = stance
}

/**
 * The run over the walk `gaitLegs` just sampled, by `m.run`: a foot comes down
 * `reach` m ahead of the hips and stays where it is while they pass over it;
 * between two steps both are off the ground. `L`: hip → sole (or the ankle of
 * boots kept flat). Returns the hips' drop, in place of `stanceDrop`'s.
 */
export const runLegs = (g: GaitSpec, m: EnemyMotion, reach: number, thigh: number): number => {
  const walk = stanceDrop(g)
  if (m.run < 1e-3) return walk
  const { L } = g
  const u = frac(m.phase / TAU)
  // Two steps a cycle, the hips alike in both
  const v = frac(2 * u) / (2 * RUN_BETA)
  const f = (frac(2 * u) - 2 * RUN_BETA) / (1 - 2 * RUN_BETA)
  const h = Math.min(0.82 * L, Math.sqrt(Math.max(0.2 * L * L, 0.985 * L * L - reach * reach))) +
    (v < 1 ? -RUN_DIP * L * Math.sin(Math.PI * v) : RUN_HOP * L * 4 * f * (1 - f))
  runLeg(u, h, reach, L, thigh, m.run, legL)
  runLeg(frac(u + 0.5), h, reach, L, thigh, m.run, legR)
  return walk + (L - h - walk) * m.run
}

/** Leg rotations from `gaitLegs`, plus a static bend (soft knees). */
export const poseLegs = (rig: Rig, hipBend = 0, kneeBend = 0): void => {
  const f = gaitDir.f
  const s = gaitDir.s
  pose(rig, 'hipL', -legL.th * f + hipBend, 0, legL.th * s - gaitDir.bias)
  pose(rig, 'hipR', -legR.th * f + hipBend, 0, legR.th * s + gaitDir.bias)
  pose(rig, 'kneeL', legL.knee + kneeBend, 0, 0)
  pose(rig, 'kneeR', legR.knee + kneeBend, 0, 0)
}
