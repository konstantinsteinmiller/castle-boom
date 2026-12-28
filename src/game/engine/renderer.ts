import {
  WebGLRenderer, SRGBColorSpace, NoToneMapping, PerspectiveCamera, type Material
} from 'three'
import { deviceClass } from '@/use/deviceProfile'
import { perfFlag } from '@/use/perfVariants'
import { watchContextLoss } from './glContext'

/**
 * The one WebGL renderer, owned by a module singleton rather than by the
 * scene component.
 *
 * The loader (`useAssets.preloadAssets` → `boot.primeGame`) has to build the
 * first scene and compile its shaders WHILE the splash is up, and that is only
 * possible if the renderer exists before `GameScene.vue` mounts. So the canvas
 * is created here, detached, and the scene component simply adopts it into
 * its container when it mounts.
 */
let renderer: WebGLRenderer | null = null

/**
 * The canvas's pixel ratio: always the display's own, on every device. A phone
 * too slow for all of its pixels gets a smaller picture, not a softer one
 * (`paceWatch.ts`). Never below 1.
 */
export const pixelRatioFor = (deviceRatio: number): number => Math.max(1, deviceRatio || 1)
const nativeRatio = (): number => pixelRatioFor(window.devicePixelRatio)

const PROGSORT_LEGACY = perfFlag('progsort-legacy')
type SortItem = { id: number; groupOrder: number; renderOrder: number; z: number; material: Material & { id: number } }

export const getRenderer = (): WebGLRenderer => {
  if (renderer) return renderer
  const canvas = document.createElement('canvas')
  canvas.className = 'game-canvas'
  watchContextLoss(canvas)
  const dpr = nativeRatio()
  renderer = new WebGLRenderer({
    canvas,
    // MSAA only where it is cheap and visible: at DPR ≥ 1.5 the outlines are
    // already smooth, and on a weak GPU the extra samples cost real frames.
    antialias: dpr < 1.5 && deviceClass() !== 'weak',
    alpha: false,
    powerPreference: 'high-performance',
    stencil: false,
    preserveDrawingBuffer: false
  })
  // The info-log reads after every link are synchronous: each new program
  // stalls the main thread until the GPU has compiled it. Dev keeps them
  // (shader errors are worth seeing); a build does not pay for them.
  renderer.debug.checkShaderErrors = !import.meta.env.PROD
  renderer.setPixelRatio(dpr)
  renderer.outputColorSpace = SRGBColorSpace
  renderer.toneMapping = NoToneMapping
  renderer.autoClear = false
  renderer.shadowMap.enabled = false
  renderer.info.autoReset = false
  // Opaque draws grouped by shader program before material: many materials
  // share one program (every toon clone), and three's own order (material
  // first) switched programs on about every second draw, each switch
  // re-uploading the camera and lights (#perf-Analysis 2026-12-20).
  // `?perf=progsort-legacy`: three's order.
  if (!PROGSORT_LEGACY) {
    const props = renderer.properties
    const progOf = (m: Material): number => (props.get(m) as { currentProgram?: { id: number } }).currentProgram?.id ?? 0
    renderer.setOpaqueSort((a: SortItem, b: SortItem) =>
      a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || progOf(a.material) - progOf(b.material) ||
      a.material.id - b.material.id || a.z - b.z || a.id - b.id)
  }
  const w = Math.max(1, window.innerWidth)
  const h = Math.max(1, window.innerHeight)
  renderer.setSize(w, h, false)
  return renderer
}

export const hasRenderer = (): boolean => renderer !== null

/**
 * Vertical FOV that keeps the HORIZONTAL field of view playable in portrait.
 *
 * A fixed 70° vertical FOV on a 9:19.5 phone leaves ~35° horizontally — a
 * tunnel in which an enemy one step to the side is off-screen. Blades solves
 * this by widening in portrait; we pin the horizontal FOV to at least 62° and
 * cap the vertical at 92° so it never fish-eyes.
 */
export const fovForAspect = (aspect: number): number => {
  const minHorizontal = 64 * Math.PI / 180
  const maxHorizontal = 92 * Math.PI / 180
  const baseVertical = 60
  const vFromMinH = 2 * Math.atan(Math.tan(minHorizontal / 2) / Math.max(0.2, aspect)) * 180 / Math.PI
  // On ultra-wide screens cap the HORIZONTAL fov too, or the edges fish-eye.
  const vFromMaxH = 2 * Math.atan(Math.tan(maxHorizontal / 2) / Math.max(0.2, aspect)) * 180 / Math.PI
  return Math.min(96, Math.max(baseVertical, vFromMinH), Math.max(40, vFromMaxH))
}

export const resizeRenderer = (camera: PerspectiveCamera, w: number, h: number): void => {
  const r = getRenderer()
  const width = Math.max(1, Math.floor(w))
  const height = Math.max(1, Math.floor(h))
  // Browser zoom or a move to another screen changes the ratio after boot.
  const dpr = nativeRatio()
  if (r.getPixelRatio() !== dpr) r.setPixelRatio(dpr)
  r.setSize(width, height, false)
  camera.aspect = width / height
  camera.fov = fovForAspect(camera.aspect)
  camera.updateProjectionMatrix()
}
