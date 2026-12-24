import { CanvasTexture, LinearFilter, SRGBColorSpace, type MeshBasicMaterial } from 'three'
import { perfFlag } from '@/use/perfVariants'
import { deviceTier, liteDecor, type DeviceTier } from '@/game/engine/sceneTier'

/**
 * ─── The lesson boards' drawing surface, per device tier (2.6.4 playtests) ──
 *
 * The 2.6.4 playtests: a Mali-G57 phone fell to 4–5 fps for 10–30 s in every
 * room with an animated board, and an Adreno 610 to 7–8 fps (it quit there).
 * Each board painted a 1024 × 640 canvas and uploaded it, mipmaps and all, 12
 * times a second on those devices. Now:
 *
 * - strong: 1024 × 640, 12 redraws a second, mipmapped (as sharp as before);
 * - medium: 512 × 320, 6 redraws a second, no mipmaps;
 * - weak: the same 512 × 320 at 6 Hz, but each of the loop's frames is
 *   painted and uploaded ONCE, the first time the loop reaches it, and kept as
 *   its own texture; from the second loop on the board only swaps textures
 *   (no canvas work, no upload). Freed when Flux leaves the board's room.
 *
 * The boards keep drawing in the stage's own 1024 × 640 coordinates: the
 * context carries the scale.
 *
 * `?perf=screens-legacy` keeps the old surface (1024 × 640, 24 Hz, 12 on lite).
 */

/** The stage (canvas px at full size). */
export const TEX_W = 1024
export const TEX_H = 640

export const SCREENS_LEGACY = perfFlag('screens-legacy')

export interface ScreenPlan {
  /** Canvas size ÷ the stage's. */
  scale: number
  /** Redraws (or frame steps) a second. */
  hz: number
  /** Mipmaps on the board's texture. */
  mips: boolean
  /** Keep each loop frame as its own texture (paint and upload once). */
  cache: boolean
}

/** The plan for a tier (pure, tests). */
export const screenPlanFor = (tier: DeviceTier, legacy = false, lite = false): ScreenPlan =>
  legacy
    ? { scale: 1, hz: lite ? 12 : 24, mips: true, cache: false }
    : tier === 'strong'
      ? { scale: 1, hz: 12, mips: true, cache: false }
      : { scale: 0.5, hz: 6, mips: false, cache: tier === 'weak' }

let planned: ScreenPlan | null = null
export const screenPlan = (): ScreenPlan => (planned ??= screenPlanFor(deviceTier(), SCREENS_LEGACY, liteDecor()))
/** Tests: forget the cached plan. */
export const resetScreenPlan = (): void => { planned = null }

/** Frames in one cached loop: the plan's rate over the loop, at least one. */
export const loopFrames = (loop: number, hz: number): number => Math.max(1, Math.round(loop * hz))

/** Which cached frame plays at clock `t` (pure, tests). */
export const frameAt = (t: number, loop: number, n: number): number =>
  Math.floor(((((t % loop) + loop) % loop) / loop) * n) % n

/** A canvas for the stage at the plan's scale, its context scaled so the
 *  drawing code keeps the stage's coordinates. */
export const stageCanvas = (plan: ScreenPlan): { c: HTMLCanvasElement; g: CanvasRenderingContext2D | null } => {
  const c = document.createElement('canvas')
  c.width = Math.round(TEX_W * plan.scale)
  c.height = Math.round(TEX_H * plan.scale)
  const g = c.getContext('2d')
  g?.setTransform(plan.scale, 0, 0, plan.scale, 0, 0)
  return { c, g }
}

const dressTexture = (t: CanvasTexture, plan: ScreenPlan): void => {
  t.colorSpace = SRGBColorSpace
  if (!plan.mips) {
    t.generateMipmaps = false
    t.minFilter = LinearFilter
  }
}

export class ScreenSurface {
  readonly plan = screenPlan()
  readonly canvas: HTMLCanvasElement
  readonly g: CanvasRenderingContext2D | null
  readonly tex: CanvasTexture
  private mat: MeshBasicMaterial | null = null
  private frames: CanvasTexture[] = []
  private clock = 0
  private since = Infinity
  /** Canvas paints and texture uploads so far (tests, probes). */
  paints = 0
  /** The time the board draws its idle motion by (bobbing, pulses): the
   *  running clock, or on the weak tier the frame's own loop time, so a
   *  cached loop repeats without a seam. */
  time = 0

  /** `loop`: the board's loop (s); `paint(u)`: draw loop time `u` on `g`. */
  constructor(private readonly loop: number, private readonly paint: (u: number) => void) {
    const { c, g } = stageCanvas(this.plan)
    this.canvas = c
    this.g = g
    this.tex = new CanvasTexture(c)
    dressTexture(this.tex, this.plan)
  }

  /** The material that shows the board (its map is swapped on weak). */
  bind(mat: MeshBasicMaterial): void { this.mat = mat }

  /** Paint loop time `u` now (the board's first frame). */
  paintNow(u: number, time = u): void {
    this.time = time
    this.paint(u)
    this.paints++
    this.tex.needsUpdate = true
  }

  /** One step; `live` while Flux is in the board's room and it is on screen.
   *  Otherwise its loop holds still and nothing is painted or uploaded. */
  step(dt: number, live: boolean): void {
    if (!live) return
    this.clock += dt
    this.since += dt
    if (this.since < 1 / this.plan.hz) return
    this.since = 0
    if (!this.plan.cache) {
      this.paintNow(this.clock % this.loop, this.clock)
      return
    }
    const n = loopFrames(this.loop, this.plan.hz)
    const k = frameAt(this.clock, this.loop, n)
    let t = this.frames[k]
    if (!t) {
      this.time = (k / n) * this.loop
      this.paint(this.time)
      this.paints++
      const c = document.createElement('canvas')
      c.width = this.canvas.width
      c.height = this.canvas.height
      c.getContext('2d')?.drawImage(this.canvas, 0, 0)
      t = new CanvasTexture(c)
      dressTexture(t, this.plan)
      this.frames[k] = t
    }
    if (this.mat && this.mat.map !== t) this.mat.map = t
  }

  /** Go on from loop time `u` at the next step. */
  seek(u: number): void {
    this.clock = u
    this.since = Infinity
  }

  /** The drawing changed (the device's buttons): redraw on the next step and
   *  forget the cached frames. */
  invalidate(): void {
    this.since = Infinity
    this.release()
  }

  /** Free the cached frames (Flux left the board's room). */
  release(): void {
    if (!this.frames.length) return
    if (this.mat) this.mat.map = this.tex
    for (const t of this.frames) t?.dispose()
    this.frames = []
  }

  /** Cached frame textures held now (tests). */
  get cached(): number { return this.frames.filter(Boolean).length }

  dispose(): void {
    this.release()
    this.tex.dispose()
  }
}
