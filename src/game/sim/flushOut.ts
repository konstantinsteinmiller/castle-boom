import { aimAt } from './foresight'
import { seesFlux } from './bossGround'
import type { Enemy, World } from './world'

/**
 * ─── Nobody sits a fight out (#256) ─────────────────────────────────────────
 *
 * Flux behind a pillar, or behind a platform: after HIDE_AFTER s out of a
 * mini-boss's sight it shells him over whatever he hides behind. Three come
 * down one after the other, on him, before him and beside him, each marked on
 * the floor for its whole flight; then a pause, and again until it sees him.
 * Extra to its own attacks, on the mission's clock: a wind-up it is in goes on.
 * (The Core Masters' own is `bossArena.ts`: they are enraged.)
 */

/** Out of its sight this long (s): the first shell flies. */
export const HIDE_AFTER = 2.4
/** Three to a volley, this far apart (s), in the air this long (s); then this long nothing. */
export const SHELLS = 3
export const SHELL_GAP = 0.45
export const SHELL_FLIGHT = 1.2
export const SHELL_REST = 2.4
/** What one strikes (m), and its share of the machine's blow. */
export const SHELL_R = 1.9
const SHELL_DMG = 0.75
/** How far from him the second and the third come down (m). */
const SPREAD = 2.4

interface Hide { blind: number; n: number; t: number }
const hideQ = new WeakMap<Enemy, Hide>()

const BUSY: ReadonlySet<string> = new Set(['engage', 'tele', 'act', 'recover'])

export const flushOut = (w: World, e: Enemy, dt: number): void => {
  if (!BUSY.has(e.state) || e.prey || e.offstage || e.leap || e.buried) return
  let q = hideQ.get(e)
  if (!q) hideQ.set(e, q = { blind: 0, n: 0, t: 0 })
  if (seesFlux(w, e.x, (e.floor ?? 0) + e.y, e.z)) {
    q.blind = Math.max(0, q.blind - dt * 3)
    if (q.blind < HIDE_AFTER * 0.5) q.n = 0
    return
  }
  q.blind = Math.min(HIDE_AFTER + 0.5, q.blind + dt)
  q.t -= dt
  if (q.blind < HIDE_AFTER || q.t > 0) return
  const at = aimAt(w, e, SHELL_FLIGHT)
  // (On him; across the way it looks at him, to one side and to the other)
  const a = Math.atan2(w.player.x - e.x, w.player.z - e.z) + Math.PI / 2
  const off = q.n === 0 ? 0 : q.n === 1 ? SPREAD : -SPREAD
  const [x, z] = [at.x + Math.sin(a) * off, at.z + Math.cos(a) * off]
  w.markers.spawn(x, z, SHELL_R, SHELL_FLIGHT)
  w.lobShell(e, x, z, SHELL_FLIGHT, Math.max(1, Math.round(e.dmg * SHELL_DMG)))
  w.sfx('lob', e.x, e.z)
  q.n = (q.n + 1) % SHELLS
  q.t = q.n ? SHELL_GAP : SHELL_REST
}
