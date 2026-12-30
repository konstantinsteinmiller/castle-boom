import type { DemoAnim } from './glyphGeometry'
import { INFINITY, INF_MS, INF_SAMPLES, INF_STREAK_STEP } from './glyphGeometry'
import { deviceClass } from '@/use/deviceProfile'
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

/** Between two pictures of a film (ms): a weak device draws it on twos. */
const FILM_MS = 80
const weak = (): boolean => { try { return deviceClass() === 'weak' } catch { return false } }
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

// ── The charge demo's film ───────────────────────────────────────────────────

/** One animated value, ready to sample: its times (s) and its values. */
interface Track {
  el: Element
  attr: string
  times: number[]
  values: number[][] | string[]
  discrete: boolean
  /** The least change worth painting. */
  grain: number
  last: string
}

/** The least visible change per attribute, in the drawing's own units. */
const GRAIN: Record<string, number> = { opacity: 0.04, 'stroke-dashoffset': 1, scale: 0.02 }

/** What an element plays: `{ r: track, translate: track, … }`. */
export type Film = Partial<Record<string, DemoAnim>>

/** The value of a track at `t`, as the attribute's text. */
const valueAt = (tr: Track, t: number): string => {
  const ks = tr.times
  let i = 0
  while (i < ks.length - 1 && ks[i + 1]! <= t) i++
  if (tr.discrete) return (tr.values as string[])[i]!
  const a = (tr.values as number[][])[i]!
  const b = (tr.values as number[][])[Math.min(i + 1, ks.length - 1)]!
  const span = (ks[i + 1] ?? ks[i]!) - ks[i]!
  const k = span > 0 ? Math.min(1, (t - ks[i]!) / span) : 0
  return a.map((v, q) => {
    const x = v + (b[q]! - v) * k
    return +(Math.round(x / tr.grain) * tr.grain).toFixed(3)
  }).join(' ')
}

/** Plays the films of a drawing's elements; `v-film` hands them in. */
export class FilmPlayer {
  private readonly tracks = new Map<Element, Track[]>()
  private t = 0
  private shown = -Infinity
  private readonly pace = weak() ? FILM_MS / 1000 : 0
  /** `once`: hold the last picture at the end instead of starting again. */
  constructor(private readonly dur: number, private readonly once = false) {}

  add(el: Element, film: Film): void {
    this.tracks.set(el, Object.entries(film).flatMap(([attr, a]) => a
      ? [{
        el, attr, discrete: a.calcMode === 'discrete', last: '',
        grain: GRAIN[attr] ?? 0.5,
        times: a.keyTimes.split(';').map(k => Number(k) * this.dur),
        values: a.calcMode === 'discrete' ? a.values.split(';') : a.values.split(';').map(v => v.split(' ').map(Number))
      }]
      : []))
  }

  drop(el: Element): void { this.tracks.delete(el) }

  /** From the first picture. */
  rewind(): void { this.t = 0; this.shown = -Infinity; this.paint() }

  step(dt: number): void {
    if (this.once && this.t >= this.dur) return
    this.t += dt
    if (this.once) this.t = Math.min(this.t, this.dur)
    else if (this.t >= this.dur) { this.t %= this.dur; this.shown = -Infinity }
    if (this.t - this.shown < this.pace && !(this.once && this.t >= this.dur)) return
    this.paint()
  }

  private paint(): void {
    this.shown = this.t
    for (const list of this.tracks.values()) {
      for (const tr of list) {
        const v = valueAt(tr, this.t)
        if (v === tr.last) continue
        tr.last = v
        if (tr.attr === 'translate' || tr.attr === 'scale') tr.el.setAttribute('transform', `${tr.attr}(${v})`)
        else tr.el.setAttribute(tr.attr, v)
      }
    }
  }
}
