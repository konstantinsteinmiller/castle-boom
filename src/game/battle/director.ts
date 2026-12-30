import type { PerspectiveCamera } from 'three'

/**
 * ─── Who holds the camera ────────────────────────────────────────────────────
 *
 * A shot is a function of its own time: where the camera stands, what it looks
 * at, how wide. `go` moves over from wherever the camera is, or cuts (`blend` 0).
 * `lens` turns an angle meant for a landscape screen into this screen's own.
 */
export interface Pose { px: number; py: number; pz: number; lx: number; ly: number; lz: number; fov: number }
export type Shot = (t: number, out: Pose) => void

const pose = (): Pose => ({ px: 0, py: 20, pz: 90, lx: 0, ly: 10, lz: 0, fov: 45 })
const KEYS = ['px', 'py', 'pz', 'lx', 'ly', 'lz', 'fov'] as const

export const smooth = (t: number): number => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k) }
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t

/** Vertical angle for a screen: as given from 3:2 up, wider the more upright it is. */
export const lens = (fov: number, aspect: number): number => {
  if (aspect >= 1.5) return fov
  const t = Math.tan(fov * Math.PI / 360)
  return Math.min(84, Math.atan(t * Math.pow(1.5 / Math.max(0.4, aspect), 0.42)) * 360 / Math.PI)
}

export class Director {
  private shot: Shot | null = null
  private t = 0
  private blend = 0
  private blendT = 0
  private readonly from = pose()
  private readonly to = pose()
  readonly now = pose()
  private trauma = 0
  private clock = 0

  constructor(private readonly cam: PerspectiveCamera, private readonly calm: boolean) {}

  go(shot: Shot, blend = 0.8): void {
    Object.assign(this.from, this.now)
    this.shot = shot
    this.t = 0
    this.blend = blend
    this.blendT = 0
  }

  /** The picture jolts: 0.2 a shot fired, 1 a tower coming down. */
  kick(a: number): void { this.trauma = Math.min(1, this.trauma + a * (this.calm ? 0.25 : 1)) }

  update(dt: number, aspect: number): void {
    this.clock += dt
    if (this.shot) {
      this.t += dt
      this.blendT += dt
      this.shot(this.t, this.to)
      const k = this.blend > 0 ? smooth(this.blendT / this.blend) : 1
      for (const c of KEYS) this.now[c] = mix(this.from[c], this.to[c], k)
    }
    this.trauma = Math.max(0, this.trauma - dt * 1.5)
    const p = this.now, s = this.trauma * this.trauma, c = this.clock
    const far = Math.min(1, Math.hypot(p.px - p.lx, p.py - p.ly, p.pz - p.lz) / 60)
    const n = (a: number, b: number): number => Math.sin(c * a) * 0.6 + Math.sin(c * b + 1.3) * 0.4
    this.cam.position.set(p.px + n(47, 71) * s * 0.7 * far, p.py + n(53, 83) * s * 0.7 * far, p.pz)
    this.cam.lookAt(p.lx + n(41, 67) * s * 0.9, p.ly + n(59, 79) * s * 0.9, p.lz)
    this.cam.rotateZ(n(37, 61) * s * 0.02)
    if (Math.abs(this.cam.fov - p.fov) > 0.001 || this.cam.aspect !== aspect) {
      this.cam.fov = p.fov
      this.cam.aspect = aspect
      this.cam.updateProjectionMatrix()
    }
    this.cam.updateMatrixWorld()
  }
}
