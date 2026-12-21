import { cycleLen, newMotion, swingA, TAU, type EnemyMotion, type GaitSpec } from '../models/motion'

/**
 * ─── A scripted actor's legs ─────────────────────────────────────────────────
 *
 * A cameo (a Master caught at work, the Scrapper at its crates) is moved by
 * its script, not by the AI, so nothing stepped its legs: they swung on the
 * clock while the body slid, or stood still while it turned. This measures
 * the actor the way `stepMotion` measures a machine — the distance actually
 * covered, which way in its own frame, the turn — and advances the stride by
 * DISTANCE, so the feet stay planted whatever the script's speed curve. Its
 * `m` goes to the rig's pose (`poseBoss(…, m)`: the humanoid gait).
 */

/** Below this share of its top speed it is standing (as `stepMotion`). */
const WALK_DEAD = 0.05

export class CameoGait {
  readonly m: EnemyMotion
  private x = 0
  private z = 0
  private yaw = 0
  private placed = false

  /** `g` its legs (rig units), `top` its walking speed (m/s), `scale` the rig's drawn scale. */
  constructor(private readonly g: GaitSpec, private readonly top: number, private readonly scale: number, seed = 7) {
    this.m = newMotion(seed)
  }

  /** Put it somewhere without a step (a landing, the first frame). */
  place(x: number, z: number, yaw: number): void {
    this.x = x
    this.z = z
    this.yaw = yaw
    this.placed = true
  }

  /** It is at (x, z) facing `yaw` after `dt`: the legs follow. */
  step(x: number, z: number, yaw: number, dt: number): void {
    if (!this.placed) this.place(x, z, yaw)
    const m = this.m
    const g = this.g
    const dx = x - this.x
    const dz = z - this.z
    let dyaw = yaw - this.yaw
    while (dyaw > Math.PI) dyaw -= Math.PI * 2
    while (dyaw < -Math.PI) dyaw += Math.PI * 2
    this.place(x, z, yaw)
    if (dt <= 1e-6) return
    const ds = Math.hypot(dx, dz)
    const sy = Math.sin(yaw)
    const cy = Math.cos(yaw)
    // Turning on the spot shuffles the feet (half weight, as a machine's).
    const spd = ds / dt
    const turnSpd = (0.5 * Math.abs(dyaw) * g.hipW * this.scale) / dt
    const want = Math.max(0, Math.min(1, (Math.max(spd, turnSpd) / this.top - WALK_DEAD) / (1 - WALK_DEAD)))
    m.walk += (want - m.walk) * Math.min(1, dt * 8)
    if (want === 0 && m.walk < 1e-3) m.walk = 0
    if (ds > 1e-5) {
      const k = Math.min(1, dt * 10)
      m.fwd += ((dx * sy + dz * cy) / ds - m.fwd) * k
      m.side += ((dx * cy - dz * sy) / ds - m.side) * k
    }
    m.turn += (dyaw / dt - m.turn) * Math.min(1, dt * 6)
    const inst = Math.max(ds, Math.abs(dyaw) * g.hipW * this.scale) / dt
    m.speed += (inst - m.speed) * Math.min(1, dt * 20)
    if (inst === 0 && m.speed < 1e-3) m.speed = 0
    const mag = Math.hypot(m.fwd, m.side)
    const a = swingA(g, m.walk, mag > 1e-6 ? m.side / mag : 0) * Math.min(1, mag)
    m.pstride = m.stride
    m.stride += Math.min(0.55 * dt * 60, (TAU * m.speed * dt) / (cycleLen(g, a) * this.scale))
    m.phase = m.stride
  }

  /** Off the ground (a leap): the tuck eased in; 0 eases it back out. */
  air(want: number, dt: number): void {
    this.m.air += (want - this.m.air) * Math.min(1, dt * 12)
  }
}

/** A walk's ease (0..1 → 0..1): it speeds up over the first `r` of the way,
 *  keeps its pace, and slows to a stop over the last `r` (feet, not a slide). */
export const walkEase = (u: number, r = 0.2): number => {
  const v = Math.max(0, Math.min(1, u))
  // The pace that covers the whole way: ramps of r at half speed each.
  const vmax = 1 / (1 - r)
  if (v < r) return (vmax * v * v) / (2 * r)
  if (v > 1 - r) return 1 - (vmax * (1 - v) * (1 - v)) / (2 * r)
  return vmax * (v - r / 2)
}
