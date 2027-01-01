/**
 * The interface in the film, while Poki's recorder is running: painted into a
 * see-through layer (`recPainter.ts`) over the battle's own canvas, which the
 * recorder streams by itself. Loaded only then, by `pokiRecording.ts`.
 */
import { BATTLE, pageMoves, paintPage, setPaintListInterval } from '@/utils/recPainter'

/** The interface is filmed this often at most: legible, not smooth (the battle under it is). */
const FASTEST = 1000 / 10
/** …and at least this often, whatever `pageMoves` thinks. */
const SURE = 2000
/** The most of the main thread the painting may take. */
const BUDGET = 0.04
/** The film is no larger than this on its long side; the layer need not be either. */
const LONG_SIDE = 1280

export interface Recorder {
  stop: () => void
  /** A new stream was asked for: it needs a picture at once. */
  again: () => void
}
export interface Film {
  live: () => boolean
  /** The battle's canvas is on the page: from now on it is filmed too. */
  withBattle: (c: HTMLCanvasElement) => void
  /** A new picture of the interface is ready. */
  send: () => void
}

export const startRecorder = (g: CanvasRenderingContext2D, film: Film): Recorder => {
  const canvas = g.canvas
  let frameW = 1, frameH = 1, k = 1
  let gap = FASTEST
  let cost = 0
  let last = -SURE
  let battle: Element | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false

  // The game's own pace: a device that struggles is filmed less often still.
  let pace = 1000 / 60
  let tick = 0
  let raf = 0
  const count = (t: number): void => {
    const dt = t - tick
    tick = t
    if (dt > 0 && dt < 1000) pace = pace * 0.95 + dt * 0.05
    raf = requestAnimationFrame(count)
  }

  const frame = (): void => {
    frameW = Math.max(1, window.innerWidth)
    frameH = Math.max(1, window.innerHeight)
    k = Math.min(1, LONG_SIDE / Math.max(frameW, frameH))
    const w = Math.round(frameW * k), h = Math.round(frameH * k)
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
  }

  const paint = (): void => {
    if (window.innerWidth !== frameW || window.innerHeight !== frameH) frame()
    const t0 = performance.now()
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, canvas.width, canvas.height)
    g.setTransform(k, 0, 0, k, 0, 0)
    paintPage(g, frameW, frameH)
    film.send()
    const ms = performance.now() - t0
    cost = cost ? cost * 0.8 + ms * 0.2 : ms
    gap = Math.min(SURE, Math.max(FASTEST, cost / BUDGET, pace > 1000 / 12 ? 1000 : pace > 1000 / 24 ? 400 : 0))
    setPaintListInterval(Math.min(4000, Math.max(400, gap * 5)))
  }

  const stop = (): void => {
    stopped = true
    clearTimeout(timer)
    cancelAnimationFrame(raf)
  }
  const loop = (): void => {
    if (stopped) return
    if (!film.live()) { stop(); return }
    timer = setTimeout(loop, gap)
    const c = document.querySelector<HTMLCanvasElement>(`canvas.${BATTLE}`)
    if (c && c !== battle) { battle = c; film.withBattle(c) }
    const now = performance.now()
    if (now - last < SURE && !pageMoves()) return
    last = now
    try { paint() } catch { /* the film never breaks the game */ }
  }
  frame()
  raf = requestAnimationFrame(count)
  loop()
  return { stop, again: () => { last = -SURE } }
}
