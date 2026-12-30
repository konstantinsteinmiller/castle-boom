import { INFINITY, INF_MS, INF_SAMPLES, INF_STREAK_STEP } from './glyphGeometry'
import { restAfter } from '@/use/hintRest'

/**
 * ─── Moving a wordless hint without repainting the HUD ───────────────────────
 *
 * The hints used to be SMIL films. Their clock restyled, laid out and painted
 * the HUD on every frame, and went on under `display: none`: the largest
 * single cost on a weak phone (3.3.0 playtest: 16 fps, 20 without them). A CSS
 * animation is not free either: while the game draws every frame, the page
 * recomputes the style of every animated element in every one.
 *
 * So the films are played here, by hand: the finger is a layer of its own
 * that only changes its transform (the graphics chip moves it), a value is
 * written only when it has visibly changed, and a hint nobody sees is not
 * played at all.
 */

export const reducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** Where the finger is at time `t` (ms): its offset from the resting point. */
export const infinityAt = (t: number): readonly [number, number] => {
  const f = ((t % INF_MS) / INF_MS) * INF_SAMPLES
  const i = Math.floor(f) % INF_SAMPLES
  const [x0, y0] = INFINITY.ride[i]!
  const [x1, y1] = INFINITY.ride[i + 1]!
  const k = f - Math.floor(f)
  return [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k]
}
/** The streak's dash offset at `t`, in steps whose jump hides under the
 *  fingertip: it is painted about ten times a second, not sixty. */
export const streakAt = (t: number): number => {
  const i = Math.floor((((t % INF_MS) / INF_MS) * INF_SAMPLES) / INF_STREAK_STEP) * INF_STREAK_STEP
  return INFINITY.dashOffsets[Math.min(INF_SAMPLES, i + INF_STREAK_STEP / 2)]!
}

/**
 * Sets the ∞ glyph in motion: `hand` is a box as large as the glyph (its
 * translate is in per cent, so no size is ever read), `streak` the lit path.
 * Returns what stops it and puts both back to rest. A weak device's rides for
 * whole rounds within five seconds and rests (`use/hintRest.ts`).
 */
export const rideInfinity = (hand: HTMLElement | SVGElement | null, streak: SVGElement | null): (() => void) => {
  if (!hand || !streak || reducedMotion() || typeof requestAnimationFrame !== 'function') return () => {}
  const t0 = performance.now()
  const last = Math.floor(restAfter() / INF_MS) * INF_MS
  let raf = 0
  let lit = NaN
  const rest = (): void => {
    cancelAnimationFrame(raf)
    hand.style.transform = ''
    streak.setAttribute('stroke-dashoffset', String(INFINITY.dashRest))
  }
  const frame = (now: number): void => {
    const t = Math.max(0, now - t0)
    if (t >= last) { rest(); return }
    raf = requestAnimationFrame(frame)
    const [x, y] = infinityAt(t)
    hand.style.transform = `translate(${((x / INFINITY.w) * 100).toFixed(2)}%, ${((y / INFINITY.h) * 100).toFixed(2)}%)`
    const s = streakAt(t)
    if (s !== lit) { lit = s; streak.setAttribute('stroke-dashoffset', String(s)) }
  }
  raf = requestAnimationFrame(frame)
  return rest
}
