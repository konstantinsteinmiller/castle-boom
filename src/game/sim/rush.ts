import { setTeleRing } from '../fx/markers'
import { groundAt, isSolidAt, STEP_UP } from '../world/nav'
import { PLAYER_R } from './constants'
import type { Enemy, World } from './world'

/**
 * ─── The signs of a rush, a shot and a harmless move ─────────────────────────
 *
 * One home for what every machine's wind-up shows, so all of them speak the
 * same language (GDD, "The language of a fight"):
 *
 *  - a rush lays its lane on the floor (`aimRush`): red with teeth, or orange
 *    with guards when a block takes it. The lane is as long as the run really
 *    gets and as wide as the body hits; it follows Flux while the machine still
 *    aims and lies still once it goes;
 *  - the ring over a rush a block takes closes as the BODY arrives, not as it
 *    sets off (`rushRing`): white is the moment to block;
 *  - the ring over a shooter closes in orange and never turns white
 *    (`SHOTS`): the shot flashes white itself as it comes;
 *  - a move that hits nobody shows no ring at all (`HARMLESS`).
 */

/** Attacks that send something flying: it lands a while after the wind-up. */
export const SHOTS: ReadonlySet<string> = new Set([
  // the machines
  'spread', 'burst', 'shot', 'volley', 'pulse', 'cannon', 'throw',
  // the mini-bosses
  'seekers', 'spit', 'whirl', 'jet', 'jets', 'spikeRelease', 'charged',
  // the Core Masters
  'flameBurst', 'iceVolley', 'iceVolleyBig', 'orbStorm', 'featherFan', 'featherStorm', 'magnetMissiles', 'polarStorm', 'bubbleVolley',
  'bladeBoomerang', 'neonVolley', 'droneSwarm', 'rotorStorm', 'homingSalvo', 'razorCyclone', 'scrapStorm', 'medley', 'afterimage'
])

/** Moves that hit nobody: the pose and the sound are enough. */
export const HARMLESS: ReadonlySet<string> = new Set(['brood', 'hang', 'blink', 'shadowCopies', 'shield', 'summon', 'decoys'])

/** How far a body can run from `e` along (dx, dz), up to `max`: to a wall, a prop
 *  or a floor's edge (which stops no flyer). */
export const freeRun = (w: World, e: Enemy, dx: number, dz: number, max: number): number => {
  const flies = e.def.fly > 0
  const y = flies ? 0 : groundAt(w.map, e.x, e.z)
  const r = e.def.radius
  let s = 0
  while (s < max) {
    const n = Math.min(max, s + 0.3)
    for (const o of [-r, 0, r]) {
      const x = e.x + dx * (n + r) - dz * o
      const z = e.z + dz * (n + r) + dx * o
      if (isSolidAt(w.nav, x, z) || (!flies && Math.abs(groundAt(w.map, x, z) - y) > STEP_UP)) return s
    }
    s = n
  }
  return s
}

/** The lane starts this far ahead of the body's middle (m). */
const FROM = 0.5

/**
 * Lay (or move) the lane of a rush along `yaw`: a run of `run` m whose body
 * hits `half` m to each side and as far ahead (`end`: a blow at its end that
 * reaches further, `wide` m to each side there).
 */
export const aimRush = (w: World, e: Enemy, yaw: number, run: number, half: number, k: number, block = false, end = half, wide = half): void => {
  const dx = Math.sin(yaw)
  const dz = Math.cos(yaw)
  const long = freeRun(w, e, dx, dz, Math.max(0, run)) + end - FROM
  w.markers.aim(e, e.x + dx * FROM, e.z + dz * FROM, yaw, k, { long, half, halfEnd: wide, kind: block ? 'block' : 'danger' })
}

/** The bearing from `e` to Flux. */
export const toFlux = (w: World, e: Enemy): number => Math.atan2(w.player.x - e.x, w.player.z - e.z)

/** How long the closing ring of a rush runs in all (s). */
const whole = new WeakMap<Enemy, number>()

/**
 * The ring over a rush a block takes: `eta` s after it sets off it is there.
 * Called in the wind-up and through the run, it closes on the blow.
 */
export const rushRing = (e: Enemy, eta: number, window: number, size: number): void => {
  const t = Math.max(0, eta)
  const winding = e.state === 'tele'
  if (winding) whole.set(e, e.teleDur + t)
  const all = Math.max(0.1, whole.get(e) ?? t)
  const left = winding ? e.teleDur - e.st + t : t
  if (!winding && (t <= 0 || e.hitPlayer)) {
    e.ring.visible = false
    return
  }
  setTeleRing(e.ring, 1 - left / all, false, Math.min(0.5, window / all), size)
}

/** Seconds a body at `v` m/s needs until it touches Flux, `d` m off, hitting `reach` m round it. */
export const arrives = (d: number, reach: number, v: number): number => Math.max(0, d - reach - PLAYER_R) / v
