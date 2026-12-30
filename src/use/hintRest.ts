import { deviceClass } from './deviceProfile'

/**
 * ─── Endless HUD animations rest after five seconds (owner, 2026-12-30) ──────
 *
 * On a weak or very weak device every running animation costs a share of every
 * picture, on the page and on the graphics chip. A hint is read in its first
 * seconds, so whatever loops without an end (a pulsing ring, a tapping finger,
 * a beating bar) plays for at most this long there, ends with a whole round and
 * stands in its resting pose. One that comes up again starts again.
 *
 * It is done in one place, by the browser's own "an animation has started":
 * a new endless animation is caught without its author thinking of it. The
 * pose at rest is the element's plain style, the one reduced motion shows too.
 * What a script moves asks `restAfter()` (`components/hud/glyphMotion.ts`).
 */
export const REST_AFTER_MS = 5000

const weak = (): boolean => { try { return deviceClass() === 'weak' } catch { return false } }
/** How long an endless hint may move here (ms). */
export const restAfter = (): number => (weak() ? REST_AFTER_MS : Infinity)

/** Whole rounds of `dur` ms that fit, `alternate` ones in pairs (there and
 *  back); 0: not even one does. */
export const roundsWithin = (dur: number, delay = 0, alternate = false, limit = REST_AFTER_MS): number => {
  if (!(dur > 0)) return 0
  const n = Math.floor((limit - Math.max(0, delay)) / dur + 1e-6)
  return alternate ? n - (n % 2) : Math.max(0, n)
}

/** The HUD, what lies over it, and any input glyph. Not the loading screens
 *  (they must be seen to live) nor the result cards. */
const SCOPE = '.hud-layer, .glyph, .controls-panel, .atlas-say, .exit-skip, .relock'

const onStart = (e: Event): void => {
  const ev = e as AnimationEvent
  const el = ev.target
  if (!(el instanceof Element) || typeof el.getAnimations !== 'function' || !el.closest(SCOPE)) return
  const pseudo = ev.pseudoElement || null
  for (const a of el.getAnimations({ subtree: !!pseudo })) {
    const fx = a.effect as KeyframeEffect | null
    if (!fx || fx.target !== el || (fx.pseudoElement ?? null) !== pseudo) continue
    if ((a as CSSAnimation).animationName !== ev.animationName) continue
    const t = fx.getTiming()
    if (t.iterations !== Infinity) continue
    const n = roundsWithin(Number(t.duration), t.delay, String(t.direction).startsWith('alternate'))
    if (n > 0) fx.updateTiming({ iterations: n })
    // Longer than the limit (a slow turn): it stands where it is by then.
    else setTimeout(() => { if (a.playState === 'running') a.pause() }, REST_AFTER_MS)
  }
}

/** Watch everything inside `root`; returns what ends it. Strong devices: nothing. */
export const restEndless = (root: HTMLElement | null): (() => void) => {
  if (!root || !weak()) return () => {}
  root.addEventListener('animationstart', onStart, true)
  return () => root.removeEventListener('animationstart', onStart, true)
}
