import { PerspectiveCamera, Scene, WebGLRenderTarget, MeshBasicMaterial } from 'three'
import { getRenderer, resizeRenderer, fovForAspect } from './renderer'
import { sampleOutlineFrame } from './outlineWatch'
import { initBareTier, sampleBareFrame } from './bareWatch'
import { logicHz } from './paceWatch'
import { sampleLadderFrame, initQualityLadder } from './qualityLadder'
import { setSlicePace, setSliceRoom } from './slicer'
import { perfFlag } from '@/use/perfVariants'
import { frameStart, frameEnd, phaseStart, phaseEnd, isPerfProbeEnabled } from '@/use/usePerfProbe'

/** Probe runs only: publish the last frame's draw calls and triangles. */
const COUNT_DRAWS = isPerfProbeEnabled()
/** Baseline arm (`?perf=cover-legacy`): the scene drawn on under a loading screen that hides it. */
const COVER_LEGACY = perfFlag('cover-legacy')

/**
 * ─── The game loop ───────────────────────────────────────────────────────────
 *
 * ONE requestAnimationFrame for the whole game. Logic runs on a fixed step of
 * 60 Hz (30 on a phone too slow for it; deterministic enough for replays and snapshot resumes, and immune to
 * 120/144 Hz displays speeding the game up); rendering runs every frame and
 * interpolates between the last two logic states.
 *
 * The loop only RUNS while gameplay wants it AND the platform/ad/modal gate
 * allows it (`setSuspended`). A suspended loop cancels its RAF outright — a
 * portal's pause event must stop the loop, not merely skip work inside it.
 */

export interface GameMode {
  scene: Scene
  camera: PerspectiveCamera
  /** One fixed logic step. `first` is true for the first step of a frame
   *  (one-shot input edges are consumed there). */
  update(dt: number, first: boolean): void
  /** Draw. `alpha` ∈ [0,1) interpolates between logic steps; `dt` is the real
   *  frame time (camera look, UI-side animation). */
  render(alpha: number, dt: number): void
  resize?(w: number, h: number): void
  /** Plays the same at 30 steps a second (`paceWatch.ts`). */
  readonly slowSteps?: boolean
  /** Takes a slow frame's whole time in one step (it cuts up by itself what
   *  must move finely): `update` runs at most once a picture. */
  readonly oneStep?: boolean
  /** The loop stops (true: a pause, a modal, an ad, a hidden tab) or runs
   *  again (false). Told before the last frame drawn while stopped. */
  held?(on: boolean): void
  /** Called once when the mode becomes the live one (`setMode`). Modes can be
   *  built in the background, so start-of-mode effects belong here. */
  enter?(): void
  dispose(): void
}

/** The step of the logic: 60 a second, or 30 where a weak device was measured
 *  under 30 fps (`paceWatch.ts`) and the mode can play at it. At most a tenth
 *  of a second a frame either way (at 60: 5 steps, 83 ms). */
const STEP = 1 / 60
const MAX_STEPS = 5
const SLOW_STEP = 1 / 30
const SLOW_MAX_STEPS = 3

/** Where the picture stands in the last update: `rest` (steps) after its end
 *  less one step, as ever, however many steps' time (`n`) it took at once. */
export const pictureShareOf = (rest: number, n: number): number => 1 - (1 - rest) / n

let ladderReady = false

class GameApp {
  mode: GameMode | null = null
  private raf = 0
  private last = 0
  private acc = 0
  private wants = false
  private suspended = false
  private covered = false
  /** How many steps' time the last `update` took in one go (`oneStep`). */
  private lastSteps = 1
  private container: HTMLElement | null = null
  private ro: ResizeObserver | null = null
  /** Rolling frame stats for the perf meter. */
  frameMs = 16.7
  width = 1
  height = 1

  attach(container: HTMLElement): void {
    // The rung of the quality ladder this device ended on last time, before
    // any level is built (its decoration depends on it).
    if (!ladderReady) { ladderReady = true; initQualityLadder(); initBareTier() }
    const r = getRenderer()
    this.container = container
    container.appendChild(r.domElement)
    this.ro?.disconnect()
    this.ro = new ResizeObserver(() => this.resize())
    this.ro.observe(container)
    this.resize()
  }

  detach(): void {
    this.ro?.disconnect()
    this.ro = null
    const r = getRenderer()
    if (r.domElement.parentElement) r.domElement.parentElement.removeChild(r.domElement)
    this.container = null
  }

  resize(): void {
    const el = this.container
    const w = el ? el.clientWidth : window.innerWidth
    const h = el ? el.clientHeight : window.innerHeight
    // A zero-size viewport (Playables resize-to-zero, a collapsed iframe)
    // must not produce a NaN projection.
    this.width = Math.max(1, w)
    this.height = Math.max(1, h)
    if (this.mode) {
      resizeRenderer(this.mode.camera, this.width, this.height)
      this.mode.resize?.(this.width, this.height)
    } else {
      getRenderer().setSize(this.width, this.height, false)
    }
  }

  setMode(mode: GameMode | null): void {
    if (COUNT_DRAWS) performance.mark("app:setMode")
    if (this.mode && this.mode !== mode) this.mode.dispose()
    this.mode = mode
    this.setCovered(false)
    if (mode) {
      mode.camera.aspect = this.width / this.height
      mode.camera.fov = fovForAspect(mode.camera.aspect)
      mode.camera.updateProjectionMatrix()
      this.resize()
      mode.enter?.()
    }
    this.acc = 0
  }

  /** Gameplay wants the loop (a mode is active and not ended). */
  setWanted(on: boolean): void {
    this.wants = on
    this.sync()
  }

  /** Platform / ad / modal gate. */
  setSuspended(on: boolean): void {
    this.suspended = on
    this.sync()
  }

  /**
   * A loading screen hides the whole canvas (true): nothing is drawn under it,
   * and the build behind it gets the time (`setSliceRoom`). On a phone at
   * 200 ms a frame the intro's last picture, drawn over and over unseen, took
   * most of the wait for the first level (Poki, 2026-12-26). The next mode is
   * drawn from its first frame on.
   */
  setCovered(on: boolean): void {
    if (COVER_LEGACY) return
    this.covered = on
    setSliceRoom(on)
  }

  get running(): boolean {
    return this.raf !== 0
  }

  private sync(): void {
    const run = this.wants && !this.suspended
    if (run && this.raf === 0) {
      this.last = performance.now()
      this.acc = 0
      this.mode?.held?.(false)
      this.raf = requestAnimationFrame(this.frame)
    } else if (!run && this.raf !== 0) {
      cancelAnimationFrame(this.raf)
      this.raf = 0
      // Draw one last frame so a paused screen is not stale mid-transition.
      this.mode?.held?.(true)
      this.mode?.render(0, 0)
    }
  }

  /** Render once without advancing (used while suspended / for thumbnails). */
  renderOnce(): void {
    this.mode?.render(0, 0)
  }

  private frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame)
    const dtMs = now - this.last
    this.last = now
    this.frameMs = this.frameMs * 0.9 + dtMs * 0.1
    if (!COVER_LEGACY) setSlicePace(this.frameMs)
    const dt = Math.min(0.1, Math.max(0, dtMs / 1000))
    const mode = this.mode
    if (!mode) return
    // Perf seam (`?perfprobe=1`, see PERF-LEDGER.md): a const-false no-op in
    // every player's session.
    frameStart(now)
    sampleBareFrame(dtMs)
    sampleOutlineFrame(dtMs)
    sampleLadderFrame(dtMs)
    this.acc += dt
    let n = 0
    phaseStart('step')
    const slow = mode.slowSteps === true && logicHz() === 30
    const step = slow ? SLOW_STEP : STEP
    const most = slow ? SLOW_MAX_STEPS : MAX_STEPS
    if (mode.oneStep) {
      // What nobody sees between two pictures is worked out once, not two or
      // three times over (owner, 2026-12-30).
      n = Math.min(most, Math.floor(this.acc / step + 1e-9))
      if (n > 0) {
        mode.update(n * step, true)
        this.acc = Math.max(0, this.acc - n * step)
        this.lastSteps = n
      }
    } else {
      while (this.acc >= step && n < most) {
        mode.update(step, n === 0)
        this.acc -= step
        n++
      }
      this.lastSteps = 1
    }
    phaseEnd('step')
    if (n === most) this.acc = 0
    if (this.covered) { frameEnd(); return }
    phaseStart('draw')
    if (COUNT_DRAWS) getRenderer().info.reset()
    mode.render(pictureShareOf(this.acc / step, this.lastSteps), dt)
    if (COUNT_DRAWS) {
      const i = getRenderer().info.render
      const w = window as unknown as Record<string, unknown>
      w.__draws = { calls: i.calls, triangles: i.triangles }
      // Programs linked after boot, with when: a mid-play compile shows here.
      const progs = getRenderer().info.programs?.length ?? 0
      const log = (w.__progLog ??= []) as Array<[number, number]>
      if (!log.length || log[log.length - 1]![1] !== progs) {
        log.push([Math.round(performance.now()), progs])
        const seen = (w.__progSeen ??= new Set()) as Set<unknown>
        const fresh = (w.__progNew ??= []) as unknown[]
        for (const p of getRenderer().info.programs ?? []) {
          if (seen.has(p)) continue
          seen.add(p)
          fresh.push([Math.round(performance.now()), (p as { cacheKey?: string }).cacheKey, whoUses(mode, p)])
        }
      }
      w.__perfMode = mode
      w.__renderer = getRenderer()
      w.__three ??= { WebGLRenderTarget, MeshBasicMaterial }
    }
    phaseEnd('draw')
    frameEnd()
  }
}

/** Perf seam: which meshes draw with program `p` (their names up the tree,
 *  and the material's uniforms), so a mid-play compile can be named. */
const whoUses = (mode: GameMode, p: unknown): string[] => {
  const scene = (mode as { scene?: Scene }).scene
  if (!scene) return []
  const props = (getRenderer() as unknown as { properties: { get(o: object): { currentProgram?: unknown } } }).properties
  const out: string[] = []
  scene.traverse(o => {
    const mats = (o as { material?: object | object[] }).material
    if (!mats || out.length >= 4) return
    for (const m of Array.isArray(mats) ? mats : [mats]) {
      if (props.get(m).currentProgram !== p) continue
      const path: string[] = []
      for (let x: typeof o | null = o; x && path.length < 5; x = x.parent) path.push(x.name || x.type)
      const u = Object.keys((m as { uniforms?: object }).uniforms ?? {}).slice(0, 8).join('+')
      const g = (o as { geometry?: { attributes?: { position?: { count: number } } } }).geometry
      const c = (m as { color?: { getHexString(): string } }).color?.getHexString() ?? ''
      const bones = (o as { skeleton?: { bones: unknown[] } }).skeleton?.bones.length ?? 0
      out.push(`${path.join('<')} [${(m as { type: string }).type}${u ? ' ' + u : ''}] v${g?.attributes?.position?.count ?? 0} #${c} b${bones}`)
    }
  })
  return out
}

export const app = new GameApp()

export const newScene = (): Scene => new Scene()
