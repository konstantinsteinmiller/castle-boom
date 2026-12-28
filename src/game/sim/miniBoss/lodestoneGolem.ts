import { Vector3, type Group } from 'three'
import type { Enemy, World } from '../world'
import type { Room } from '../../world/levelGen'
import { hasLineOfSight } from '../../world/nav'
import { TELE_ORANGE } from '../../fx/teleRing'
import { PLAYER_R } from '../constants'
import { firstInReach, ANYWHERE } from '../attackReach'
import type { MiniBossBehaviour, MiniBossSpec } from './types'
import {
  buildLodestoneGolem, poseLodestoneGolem, newLodePose, lodePace, LODE_STRIDE, LODE_COLORS, LODE_SCALE, LODE_SCRAP, LODE_HAND_UP, type LodePose
} from '../../models/miniBoss/lodestoneGolem'
import { figureRig } from '../../models/figureRigs'
import { GolemField } from '../../fx/golemField'
import { TAU, faceTo, floorLayer, moveBody, distToPlayer, keepInRoom, inRoom, teleRing, near, ease, sprung, type PoseVel } from './kit'
import { aimAt, closer, hurry, warned } from '../foresight'
import { pushHud } from '../../state/hud'

/**
 * ─── The Lodestone Golem (Magnet Works) ──────────────────────────────────────
 *
 * A crate golem grown huge and magnetised: polar plates on its flanks,
 * horseshoe magnets for hands, a cloud of scrap orbiting it. It never
 * throws punches or homing horseshoes like the Magnet Master; it works the
 * FIELD — it hauls Flux in, knocks him away, and hurls its own scrap.
 *
 *  - PULL then SLAM (red: get out or slide). Both magnets swing up at Flux
 *    and red and blue field lines run into it across the floor from him
 *    (PULL_TELE); then the field drags him toward it for PULL_T at PULL_S —
 *    under his walk, so running away holds him and a slide breaks free. It
 *    heaves both magnets overhead at once (SLAM_TELE) while a red disc shows
 *    the reach of what comes next, and slams them down: a shockwave ring
 *    runs out across the floor to SLAM_R (slide through it, or be outside).
 *  - FLING (red: leave the marked spots). Its right arm winds back over its
 *    shoulder and the scrap bunches above the hand (FLING_TELE) while a red
 *    ring marks Flux's spot (and one either side); then the pieces fly, one
 *    after another, and crash down in the rings. A thrown piece is gone for
 *    SCRAP_REGROW s before the field gathers a new one.
 *
 *  - MORTAR (red: run, #253). Both magnets heaved overhead, the scrap round it
 *    shoots up out of sight, a red disc MORTAR_R wide lies under Flux
 *    (MORTAR_TELE); then scrap rains down all over it for MORTAR_T. Who gets
 *    out at once is hit once at most; who stays is hit again and again.
 *  - FLIP (orange: block it, slide through it or stand behind the pillar;
 *    from two thirds of its health, #253). Its arms flung wide, the poles
 *    swapping (FLIP_TELE), it claps them together: a wave of its field runs
 *    out, and where it passes Flux up is down for him: he walks the other way
 *    for FLIP_T s (a quarter of that behind his shield). The mortar follows.
 *
 * Under half health it pulls harder and flings five. Its entrance: crouched
 * dark in the middle of the room, it switches on — plates flare, the scrap
 * spirals in out of the corners to orbit it — and it stamps.
 */

export const INTRO_T = 2.4
/** The pull: wind-up (s), length (s), speed (m/s, under Flux's 4.7 walk),
 *  the field's reach drawn on the floor (m). */
export const PULL_TELE = 1.1
export const PULL_T = 1.6
export const PULL_S = 2.9
const PULL_FIELD = 9
/** The slam: wind-up (s), the shockwave's speed (m/s) and reach (m). */
export const SLAM_TELE = 0.8
export const SLAM_SPEED = 8
export const SLAM_R = 6
/** The fling: wind-up (s), the gap between pieces (s), their flight (s), the
 *  marked ring (m), how long a thrown piece is gone (s). */
export const FLING_TELE = 0.95
const FLING_GAP = 0.18
export const FLING_FLIGHT = 0.75
export const SCRAP_R = 1.25
const SCRAP_REGROW = 4.5
const SCRAP_ARC = 3.2

/** The mortar (#253): wind-up (s), the disc (m), how long it rains (s), how
 *  often it hurts who stands in it (s) and by what share of its damage. */
export const MORTAR_TELE = 1.1
export const MORTAR_R = 4.6
export const MORTAR_T = 1.5
export const MORTAR_TICK = 0.3
export const MORTAR_DMG = 0.55
/** A lump is this long in the air (s), another comes every (s). */
const FALL_S = 0.5
const LUMP_GAP = 0.042
/** The flip: from this share of its health, its wind-up (s), how far the wave
 *  runs (m) and how fast (m/s), how long Flux walks the wrong way (s), what of
 *  that is left behind a shield, and its sting. */
export const FLIP_AT = 0.67
export const FLIP_TELE = 1
export const FLIP_R = 11
const FLIP_V = 16
export const FLIP_T = 3
export const FLIP_BLOCKED = 0.25
const FLIP_DMG = 0.35

export type GolemAttack = 'pull' | 'slam' | 'fling' | 'mortar' | 'flip'
type Attack = GolemAttack

interface Chunk {
  /** orbit → gather (over its hand) → fly → gone (regrowing) → orbit; `up`: shot up for the mortar, then gone. */
  st: 'orbit' | 'gather' | 'fly' | 'gone' | 'up'
  t: number
  /** Flight: from (world), to (world, the floor), its order in the volley. */
  fx: number
  fy: number
  fz: number
  tx: number
  tz: number
  n: number
}

export interface LodeMem {
  /** Its sprung pose channels' velocities (`kit.ts` `sprung`). */
  vel: PoseVel
  pose: LodePose
  attack: Attack | ''
  chunks: Chunk[]
  /** The fling's marked spots. */
  spots: Array<{ x: number; z: number }>
  /** Pieces launched so far in this fling. */
  thrown: number
  /** The mortar: its disc, the lumps let go and those in the air, the hurts it dealt. */
  target: { x: number; z: number }
  lumps: number
  falling: Array<{ x: number; z: number; t: number }>
  ticks: number
  /** Attacks since the last mortar, the last flip, the last fling; the first flip is done. */
  sinceMortar: number
  sinceFlip: number
  sinceFling: number
  flipped: boolean
  /** The flip's wave has passed Flux. */
  waved: boolean
  /** This slam's magnets are in the floor. */
  struck: boolean
  phase2: boolean
  /** What it is drawn with, in the scene beside it, and when last. */
  layer: Group | null
  field: GolemField | null
  drawn: number
  /** The pull's field over the floor right now (the tests read it). */
  fieldOn: boolean
  stamped: boolean
  side: number
  /** Its bearing the frame before (how fast it turns). */
  yaw: number
}

const fy = (e: Enemy): number => e.floor ?? 0

/** What it is drawn with; none without a scene round it (the tests). */
const makeField = (w: World, e: Enemy, m: LodeMem): GolemField | null => {
  if (!e.root.parent) return null
  m.layer = floorLayer(e, m.layer)
  const f = new GolemField(w.fx, fy(e))
  m.layer.add(f.root)
  e.wave = f.wave
  return f
}

/** The field runs into it from where Flux stands: `k` 0..1, how strong. */
const drawField = (w: World, e: Enemy, m: LodeMem, k: number): void => {
  m.field?.wave.pull(e.x, e.z, w.player.x, w.player.z, k)
  m.fieldOn = true
}

const ready = (m: LodeMem): number => m.chunks.filter(c => c.st === 'orbit').length

/** How far each move reaches when it starts (m; `sim/attackReach.ts`, #180). */
export const LODE_REACH: Record<Attack, number> = {
  // The field it draws: he is dragged PULL_S × PULL_T in, then the slam's ring.
  pull: PULL_FIELD,
  slam: SLAM_R + PLAYER_R,
  // Scrap thrown onto marked spots round him.
  fling: ANYWHERE,
  mortar: ANYWHERE,
  flip: FLIP_R
}

const pick = (e: Enemy, m: LodeMem, d: number): Attack | null => {
  const want = m.phase2 ? 5 : 3
  // Hurt: it turns his world round, soon and then every so often
  if (e.hp < e.maxHp * FLIP_AT && d < FLIP_R - 0.5 && (!m.flipped || m.sinceFlip >= 4 || (m.sinceFlip >= 2 && Math.random() < 0.3))) return 'flip'
  if (m.sinceFling >= 3 && ready(m) >= want) return 'fling'
  if (m.sinceMortar >= 4 || (m.sinceMortar >= 2 && Math.random() < 0.35)) return 'mortar'
  // Close: it hauls him in; far, it throws (if it has the scrap for it).
  let a: Attack = Math.random() < (d > 7 ? 0.3 : d < 4 ? 0.7 : 0.5) ? 'pull' : 'fling'
  if (a === 'fling' && ready(m) < Math.min(3, want)) a = 'pull'
  // Never the same attack three times running.
  else if (a === m.attack && e.step >= 1) a = a === 'pull' ? 'fling' : 'pull'
  if (a === 'fling' && ready(m) === 0) a = 'pull'
  return ready(m) > 0 ? firstInReach(LODE_REACH, d, a, 'fling') : firstInReach(LODE_REACH, d, a)
}

export const beginGolem = (w: World, e: Enemy, m: LodeMem, a: Attack, room: Room): void => {
  e.step = a === m.attack ? e.step + 1 : 0
  m.attack = a
  m.sinceMortar = a === 'mortar' ? 0 : m.sinceMortar + 1
  m.sinceFlip = a === 'flip' ? 0 : m.sinceFlip + 1
  m.sinceFling = a === 'fling' ? 0 : m.sinceFling + 1
  e.attack = a
  e.state = 'tele'
  e.st = 0
  e.hitPlayer = false
  e.teleRed = true
  if (a === 'pull') {
    e.teleDur = warned(w, e, PULL_TELE)
    w.sfx('alert', e.x, e.z)
  } else if (a === 'slam') {
    e.teleDur = warned(w, e, SLAM_TELE)
    m.struck = false
    // The reach of the shockwave, on the floor for the heave and the wave.
    w.markers.spawn(e.x, e.z, SLAM_R, e.teleDur + SLAM_R / SLAM_SPEED, e)
    w.sfx('charge2', e.x, e.z)
  } else if (a === 'mortar') {
    e.teleDur = warned(w, e, MORTAR_TELE)
    const { x, z } = aimAt(w, e, e.teleDur * 0.6)
    const [tx, tz] = inRoom(room, x, z, 1.2)
    m.target = { x: tx, z: tz }
    m.lumps = m.ticks = 0
    m.falling = []
    w.markers.spawn(tx, tz, MORTAR_R, e.teleDur + MORTAR_T, e, undefined, { hold: MORTAR_T })
    // Half its scrap goes up for it
    let up = 3
    for (const c of m.chunks) if (up > 0 && c.st === 'orbit') { c.st = 'up'; c.t = -e.teleDur * 0.35; up-- }
    w.sfx('charge1', e.x, e.z)
  } else if (a === 'flip') {
    e.teleDur = warned(w, e, FLIP_TELE)
    e.teleRed = false
    m.flipped = true
    m.waved = false
    w.markers.spawn(e.x, e.z, FLIP_R, e.teleDur + FLIP_R / FLIP_V, e, TELE_ORANGE, { kind: 'block', hold: FLIP_R / FLIP_V, blast: true })
    w.sfx('charge2', e.x, e.z)
  } else {
    e.teleDur = warned(w, e, FLING_TELE)
    const { x: ax, z: az } = aimAt(w, e, e.teleDur + FLING_FLIGHT)
    m.thrown = 0
    // Flux's spot and one either side of it (under half health, two more
    // beyond those), marked now: the marks do not follow him.
    const n = Math.min(ready(m), m.phase2 ? 5 : 3)
    const dx = w.player.x - e.x
    const dz = w.player.z - e.z
    const l = Math.hypot(dx, dz) || 1
    const sx = -dz / l
    const sz = dx / l
    m.spots = []
    const offs = [0, -2.3, 2.3, -4.4, 4.4]
    for (let k = 0; k < n; k++) {
      const [x, z] = inRoom(room, ax + sx * offs[k]!, az + sz * offs[k]!, 0.8)
      m.spots.push({ x, z })
      w.markers.spawn(x, z, SCRAP_R, e.teleDur + k * FLING_GAP + FLING_FLIGHT, e)
    }
    // The pieces it will throw leave their orbit for its hand.
    let left = n
    for (const c of m.chunks) if (left > 0 && c.st === 'orbit') { c.st = 'gather'; c.t = 0; left-- }
    w.sfx('charge1', e.x, e.z)
  }
}

/** Its feet's phase at most (rad/s). */
const STEP_MAX = 20

/** Which way it goes, as it sees it, and how fast it turns: what its feet do. */
const stride = (e: Enemy, m: LodeMem, dt: number): void => {
  const p = m.pose
  const turned = Math.atan2(Math.sin(e.yaw - m.yaw), Math.cos(e.yaw - m.yaw))
  m.yaw = e.yaw
  if (dt <= 0) return
  const vx = (e.x - e.px) / dt
  const vz = (e.z - e.pz) / dt
  p.vx = ease(p.vx, vx * Math.cos(e.yaw) - vz * Math.sin(e.yaw), 12, dt)
  p.vz = ease(p.vz, vx * Math.sin(e.yaw) + vz * Math.cos(e.yaw), 12, dt)
  p.turn = ease(p.turn, turned / dt, 12, dt)
  p.step += Math.min(STEP_MAX, LODE_STRIDE * lodePace(p)) * dt
}

/** The scrap's own clock: flights landing, thrown pieces growing back. */
const tickScrap = (w: World, e: Enemy, m: LodeMem, dt: number): void => {
  const y0 = fy(e)
  for (const c of m.chunks) {
    c.t += dt
    if (c.st === 'gone' && c.t >= SCRAP_REGROW) { c.st = 'orbit'; c.t = 0 }
    if (c.st === 'up' && c.t >= UP_S) { c.st = 'gone'; c.t = 0 }
    if (c.st !== 'fly' || c.t < FLING_FLIGHT) continue
    c.st = 'gone'
    c.t = 0
    w.shocks.spawn(c.tx, y0 + 0.06, c.tz, SCRAP_R, LODE_COLORS.glowN, 0.35)
    w.fx.sparks(c.tx, y0 + 0.3, c.tz, '#ffe07a', 12, 6, 0.2)
    m.field?.burst(c.tx, y0 + 0.35, c.tz, 1.15)
    w.sfx('bonk', c.tx, c.tz)
    if (e.state !== 'dead' && near(w, c.tx, c.tz, SCRAP_R)) {
      w.hitPlayer(e, Math.round(e.dmg * 0.8), { blockable: false, fromX: c.tx, fromZ: c.tz, kind: 'aoe', lob: true })
    }
  }
}

/** A piece shot up for the mortar is out of sight after this long (s). */
const UP_S = 0.55

/** The barrage, `t` s after its first lump was let go: more of them, all over
 *  the disc and every few at Flux, and those that land. */
const rain = (w: World, e: Enemy, m: LodeMem, t: number, dt: number): void => {
  const { x, z } = m.target
  while (m.lumps * LUMP_GAP <= t && m.lumps * LUMP_GAP < MORTAR_T) {
    const n = m.lumps++
    const a = n * 2.39996
    const r = MORTAR_R * 0.92 * Math.sqrt(((n * 7) % 27 + 0.5) / 27)
    let [tx, tz] = [x + Math.sin(a) * r, z + Math.cos(a) * r]
    if (n % 5 === 2 && near(w, x, z, MORTAR_R - 0.5)) [tx, tz] = [w.player.x, w.player.z]
    const [lx, lz] = inRoom(e.challenge!.room, tx, tz, 0.4)
    m.falling.push({ x: lx, z: lz, t: FALL_S })
    m.field?.drop(lx, lz, FALL_S, 0.8 + 0.5 * ((n * 0.37) % 1))
  }
  for (let k = m.falling.length - 1; k >= 0; k--) {
    const q = m.falling[k]!
    if ((q.t -= dt) > 0) continue
    m.falling.splice(k, 1)
    w.fx.sparks(q.x, fy(e) + 0.25, q.z, '#ffe07a', 5, 5, 0.18)
    if (k % 2 === 0) m.field?.burst(q.x, fy(e) + 0.3, q.z, 0.85)
  }
}

/** Throw the next gathered piece at the next marked spot. */
const launch = (w: World, e: Enemy, m: LodeMem): void => {
  const spot = m.spots[m.thrown]
  const c = m.chunks.find(q => q.st === 'gather')
  m.thrown++
  if (!spot || !c) return
  const s = LODE_SCALE
  const sy = Math.sin(e.yaw)
  const cy = Math.cos(e.yaw)
  const [hx, hy, hz] = LODE_HAND_UP
  c.st = 'fly'
  c.t = 0
  c.fx = e.x + (hx * cy + hz * sy) * s
  c.fy = fy(e) + hy * s
  c.fz = e.z + (-hx * sy + hz * cy) * s
  c.tx = spot.x
  c.tz = spot.z
  w.sfx('lob', e.x, e.z)
}

const _v = new Vector3()

/** Both magnets go into the floor, this long after it lets them fall (s): it splinters. */
const STRIKE_AT = 0.1
const strike = (e: Enemy, m: LodeMem): void => {
  m.struck = true
  for (const s of [-1, 1]) {
    const a = e.yaw + s * 0.62
    m.field?.burst(e.x + Math.sin(a) * 1.8, fy(e) + 0.15, e.z + Math.cos(a) * 1.8, 0.8)
  }
}

/** How far behind a thrown piece its lines reach, of its flight. */
const TRAIL = 0.24

/** The lines its scrap hangs on: to its core as the field wakes, to its hand
 *  as it gathers, along its way as it flies. */
const lines = (e: Enemy, m: LodeMem, wake: number): void => {
  const f = m.field!
  const s = LODE_SCALE
  const [cy, sy] = [Math.cos(e.yaw), Math.sin(e.yaw)]
  const { x: rx, y: ry, z: rz } = e.root.position
  // From pole to pole as they swap, over its head
  if (e.attack === 'flip' && e.state === 'tele') {
    e.rig.bones.handL!.getWorldPosition(_v)
    const [ax, ay, az] = [_v.x, _v.y, _v.z]
    e.rig.bones.handR!.getWorldPosition(_v)
    const k = Math.min(1, e.st / e.teleDur)
    for (const n of [0, 1, 2]) f.tether(n, ax, ay, az, _v.x, _v.y, _v.z, Math.min(1, k * 2), 0.5 + 0.9 * n * k)
  }
  for (const c of m.chunks) {
    if (c.st === 'fly') {
      const k = Math.min(1, c.t / FLING_FLIGHT)
      const from = Math.max(0, k - TRAIL)
      const at = (q: number): [number, number, number] => [c.fx + (c.tx - c.fx) * q, c.fy + (fy(e) + 0.25 - c.fy) * q + SCRAP_ARC * 4 * q * (1 - q), c.fz + (c.tz - c.fz) * q]
      f.tether(c.n, ...at(from), ...at(k), 1, SCRAP_ARC * (k - from) ** 2)
      continue
    }
    const waking = e.state === 'alert' && wake > 0 && wake < 1
    if (c.st !== 'gather' && !waking) continue
    const p = m.pose.scrap[c.n]!
    const [x, y, z] = [rx + (p.x * cy + p.z * sy) * s, ry + p.y * s, rz + (-p.x * sy + p.z * cy) * s]
    if (waking) f.tether(c.n, rx, ry + 1.2 * s, rz, x, y, z, Math.min(1, wake * 6, (1 - wake) * 3), 0.6)
    else {
      e.rig.bones.handR!.getWorldPosition(_v)
      f.tether(c.n, _v.x, _v.y, _v.z, x, y, z, Math.min(1, c.t / 0.25), 0.12)
    }
  }
}

export const LODESTONE_GOLEM_AI: MiniBossBehaviour<LodeMem> = {
  init: () => ({
    pose: newLodePose(), vel: {}, attack: '', spots: [], thrown: 0, struck: false, phase2: false, layer: null, field: null, drawn: -1, fieldOn: false, stamped: false, side: 1, yaw: 0,
    target: { x: 0, z: 0 }, lumps: 0, falling: [], ticks: 0, sinceMortar: 0, sinceFlip: 0, sinceFling: 0, flipped: false, waved: false,
    chunks: Array.from({ length: LODE_SCRAP }, (_, n) => ({ st: 'orbit' as const, t: 0, fx: 0, fy: 0, fz: 0, tx: 0, tz: 0, n }))
  }),

  dress(w, e, m) {
    m.field ??= makeField(w, e, m)
  },

  intro(w, e, m, _room, dt) {
    const p = m.pose
    m.field ??= makeField(w, e, m)
    faceTo(e, w.player.x, w.player.z, 2, dt)
    // Crouched dark; it switches on at 0.8 s (the scrap spirals in, `pose`), stamps at 1.9 s.
    const on = e.st > 0.8 ? 1 : 0
    if (on && p.sleep > 0.98) {
      w.sfx('energy', e.x, e.z)
      pushHud({ t: 'flash', color: LODE_COLORS.south, strength: 0.15 })
    }
    p.sleep = on ? ease(p.sleep, 0, 3, dt) : 1
    p.heat = ease(p.heat, on ? 2 : 0.3, 4, dt)
    if (e.st > 1.9 && !m.stamped) {
      m.stamped = true
      w.shocks.spawn(e.x, fy(e) + 0.06, e.z, 3.5, LODE_COLORS.glowS, 0.5)
      m.field?.burst(e.x + Math.sin(e.yaw) * 0.9, fy(e) + 0.15, e.z + Math.cos(e.yaw) * 0.9, 0.9)
      w.shake(0.35)
      w.sfx('stomp', e.x, e.z)
    }
    p.slam = sprung(p.slam, m.vel, 'slam', e.st > 1.75 && e.st < 2.2 ? 1 : 0, 10, dt)
    m.yaw = e.yaw
    if (e.st >= INTRO_T) {
      p.sleep = 0
      return true
    }
    return false
  },

  fight(w, e, m, room, dt) {
    const p = m.pose
    m.field ??= makeField(w, e, m)
    e.wave = m.field?.wave // (the lab hands a field on to its next one)
    const d = distToPlayer(w, e)
    tickScrap(w, e, m, dt)
    if (!m.phase2 && e.hp < e.maxHp * 0.5) {
      m.phase2 = true
      pushHud({ t: 'flash', color: LODE_COLORS.north, strength: 0.25 })
    }
    let pull = 0
    let drag = 0
    let heave = 0
    let slam = 0
    let wind = 0
    let thr = 0
    let flip = 0
    let heat = 1
    let walk = 0
    switch (e.state) {
      case 'engage': {
        // A slow, heavy advance to mid range, edging round him.
        faceTo(e, w.player.x, w.player.z, 2.2, dt)
        const nx = (e.x - w.player.x) / (d || 1)
        const nz = (e.z - w.player.z) / (d || 1)
        let mx = -nz * m.side * 0.5
        let mz = nx * m.side * 0.5
        if (d > 6.5 * closer(e)) { mx -= nx; mz -= nz } else if (d < 3.5 * closer(e)) { mx += nx * 0.7; mz += nz * 0.7 }
        const ml = Math.hypot(mx, mz) || 1
        const sp = hurry(e, e.def.speed * (m.phase2 ? 1.15 : 1), d, 6.5 * closer(e))
        const got = moveBody(w, e, (mx / ml) * sp * dt, (mz / ml) * sp * dt)
        if (got < 0.3) m.side = -m.side
        walk = 1
        e.cd -= dt
        const a = e.cd <= 0 ? pick(e, m, d) : null
        if (a) beginGolem(w, e, m, a, room)
        break
      }
      case 'tele': {
        const k = Math.min(1, e.st / e.teleDur)
        teleRing(e, k, e.teleRed, 1.8)
        heat = 1 + 1.4 * k
        if (m.attack === 'pull') {
          pull = Math.min(1, k * 2)
          faceTo(e, w.player.x, w.player.z, 3, dt)
          drawField(w, e, m, 0.3 + 0.4 * k)
        } else if (m.attack === 'slam') {
          heave = Math.min(1, k * 1.8)
          // The pull's lean lets go as the arms go up.
          pull = Math.max(0, 1 - k * 3)
        } else if (m.attack === 'mortar') {
          heave = Math.min(1, k * 2)
          drag = k
          faceTo(e, m.target.x, m.target.z, 2.4, dt)
          rain(w, e, m, e.st - (e.teleDur - FALL_S), dt)
        } else if (m.attack === 'flip') {
          flip = Math.min(1, k * 1.8)
          heat = 1 + 2 * k * (0.6 + 0.4 * Math.sin(e.st * 24))
          faceTo(e, w.player.x, w.player.z, 3, dt)
        } else {
          wind = Math.min(1, k * 1.8)
          faceTo(e, w.player.x, w.player.z, 2.4, dt)
        }
        if (e.st >= e.teleDur) {
          e.state = 'act'
          e.st = 0
          e.ring.visible = false
          if (m.attack === 'pull') {
            w.pull?.(e.x, e.z, PULL_S * (m.phase2 ? 1.15 : 1), PULL_T)
            w.sfx('energy', e.x, e.z)
          } else if (m.attack === 'slam') {
            w.spawnRing(e, e.x, e.z, SLAM_SPEED, SLAM_R, Math.round(e.dmg * 1.1), LODE_COLORS.glowS)
            w.fx.sparks(e.x, fy(e) + 0.3, e.z, '#ffe07a', 22, 8, 0.25)
            w.shake(0.5)
            w.sfx('stomp', e.x, e.z)
          } else if (m.attack === 'flip') {
            m.field?.wave.cast(e.x, e.z, FLIP_R, FLIP_V)
            w.fx.sparks(e.x + Math.sin(e.yaw) * 1.6, fy(e) + 1.9, e.z + Math.cos(e.yaw) * 1.6, '#ffffff', 18, 7, 0.22)
            w.shake(0.3)
            w.sfx('energy', e.x, e.z)
            w.sfx('bonk', e.x, e.z)
          }
        }
        break
      }
      case 'act': {
        if (m.attack === 'pull') {
          pull = 1
          drag = 1
          heat = 2.2
          faceTo(e, w.player.x, w.player.z, 2, dt)
          drawField(w, e, m, 1)
          // The drag ends in the slam's heave, no pause between.
          if (e.st >= PULL_T) {
            m.fieldOn = false
            beginGolem(w, e, m, 'slam', room)
          }
        } else if (m.attack === 'slam') {
          slam = 1
          heat = 2
          if (!m.struck && e.st >= STRIKE_AT) strike(e, m)
          if (e.st >= SLAM_R / SLAM_SPEED + 0.1) { e.state = 'recover'; e.st = 0 }
        } else if (m.attack === 'mortar') {
          heave = 1
          drag = 1
          heat = 2.2
          rain(w, e, m, FALL_S + e.st, dt)
          if (m.ticks * MORTAR_TICK + 0.05 <= e.st && m.ticks * MORTAR_TICK < MORTAR_T - 0.01) {
            m.ticks++
            const { x, z } = m.target
            w.shake(0.2)
            w.sfx(m.ticks % 2 ? 'explode' : 'bonk', x, z)
            // (From right over him: a pillar shelters nobody from above)
            if (near(w, x, z, MORTAR_R)) w.hitPlayer(e, Math.round(e.dmg * MORTAR_DMG), { blockable: false, fromX: w.player.x, fromZ: w.player.z + 0.01, kind: 'aoe', lob: true, quick: MORTAR_TICK - 0.05 })
          }
          if (e.st >= MORTAR_T + 0.1) { e.state = 'recover'; e.st = 0 }
        } else if (m.attack === 'flip') {
          // The clap, and the wave running out from it
          pull = e.st < 0.55 ? 1 : 0
          heat = 2.2
          if (!m.waved && e.st * FLIP_V >= d - PLAYER_R) {
            m.waved = true
            if (d < FLIP_R + PLAYER_R && hasLineOfSight(w.nav, e.x, e.z, w.player.x, w.player.z)) {
              const got = w.hitPlayer(e, Math.round(e.dmg * FLIP_DMG), { blockable: true, fromX: e.x, fromZ: e.z, kind: 'shot' })
              if (got === 'hit') w.invertPlayer?.(FLIP_T)
              else if (got === 'block') w.invertPlayer?.(FLIP_T * FLIP_BLOCKED)
            }
          }
          // Straight on: the sky comes down while he still walks the wrong way.
          if (e.st >= FLIP_R / FLIP_V) beginGolem(w, e, m, 'mortar', room)
        } else {
          // One piece after another, each to its ring; over when the last has landed.
          thr = 1
          heat = 1.8
          while (m.thrown < m.spots.length && e.st >= m.thrown * FLING_GAP) launch(w, e, m)
          if (e.st >= (m.spots.length - 1) * FLING_GAP + FLING_FLIGHT + 0.05) {
            for (const c of m.chunks) if (c.st === 'gather') c.st = 'orbit'
            e.state = 'recover'
            e.st = 0
          }
        }
        break
      }
      case 'recover': {
        // Spent: it straightens slowly, its back turning last (its opening).
        faceTo(e, w.player.x, w.player.z, 1.2, dt)
        heat = 0.7
        if (e.st > (m.phase2 ? 0.8 : 1.05)) {
          e.state = 'engage'
          e.st = 0
          e.cd = e.def.cooldown * (m.phase2 ? 0.75 : 1) * (0.8 + Math.random() * 0.4)
        }
        break
      }
    }
    if (!(e.state === 'tele' && m.attack === 'pull') && !(e.state === 'act' && m.attack === 'pull')) m.fieldOn = false
    keepInRoom(e, room)
    const moved = Math.hypot(e.x - e.px, e.z - e.pz)
    p.walk = ease(p.walk, walk * Math.min(1, moved / Math.max(1e-4, dt) / 1.5), 8, dt)
    p.phase += moved * 2.6
    stride(e, m, dt)
    p.pull = sprung(p.pull, m.vel, 'pull', pull, 10, dt)
    p.drag = sprung(p.drag, m.vel, 'drag', drag, 10, dt)
    p.heave = sprung(p.heave, m.vel, 'heave', heave, 10, dt)
    p.slam = sprung(p.slam, m.vel, 'slam', slam, 18, dt)
    p.wind = sprung(p.wind, m.vel, 'wind', wind, 9, dt)
    p.throw = sprung(p.throw, m.vel, 'throw', thr, 14, dt)
    p.flip = sprung(p.flip, m.vel, 'flip', flip, 11, dt)
    p.heat = ease(p.heat, heat, 8, dt)
  },

  dying(w, e, m, dt) {
    const p = m.pose
    tickScrap(w, e, m, dt)
    p.dying = Math.min(1, e.deathT / 1.1)
    for (const k of ['pull', 'drag', 'heave', 'slam', 'wind', 'throw', 'flip'] as const) p[k] = sprung(p[k], m.vel, k, 0, 8, dt)
    p.walk = ease(p.walk, 0, 8, dt)
    for (const k of ['vx', 'vz', 'turn'] as const) p[k] = ease(p[k], 0, 12, dt)
    p.heat = ease(p.heat, 0.4 + Math.random() * 2, 12, dt)
    // The field fails: the scrap drops (pose), the plates spit sparks.
    if (Math.random() < dt * 14) {
      const s = Math.random() < 0.5 ? -1 : 1
      const a = e.yaw + (s * Math.PI) / 2
      w.fx.sparks(e.x + Math.sin(a) * 0.95, fy(e) + 1.6 + Math.random() * 0.4, e.z + Math.cos(a) * 0.95, s < 0 ? LODE_COLORS.glowN : LODE_COLORS.glowS, 8, 5, 0.2)
      w.shake(0.08)
    }
  },

  pose(e, m, time) {
    const p = m.pose
    p.time = time
    // The scrap: orbiting (spiralling in from the corners at its entrance),
    // gathered over its hand, in flight (world → its own frame), regrowing,
    // dropping as it dies.
    const s = LODE_SCALE
    const rx = e.root.position.x
    // (Its root is lifted onto its room's floor after this)
    const ry = e.root.position.y + fy(e)
    const rz = e.root.position.z
    const cy = Math.cos(e.yaw)
    const sy = Math.sin(e.yaw)
    const wake = e.state === 'alert' ? Math.min(1, Math.max(0, (e.st - 0.8) / 1.1)) : 1
    for (const c of m.chunks) {
      const sp = p.scrap[c.n]!
      const a = time * 0.9 + (c.n / LODE_SCRAP) * TAU
      const r = 1.35 + 0.55 * p.flip + (1 - wake) * (1 - wake) * 4.5
      let x = Math.sin(a) * r
      let y = 1.8 + 0.18 * Math.sin(time * 1.7 + c.n * 1.3) - (1 - wake) * 1.2
      let z = Math.cos(a) * r
      let size = 1
      if (c.st === 'gather') {
        const k = Math.min(1, c.t / 0.35)
        const [hx, hy, hz] = LODE_HAND_UP
        const o = c.n * 2.1
        x += (hx + Math.sin(o) * 0.25 - x) * k
        y += (hy + Math.cos(o) * 0.18 - y) * k
        z += (hz + Math.cos(o) * 0.25 - z) * k
      } else if (c.st === 'fly') {
        const k = Math.min(1, c.t / FLING_FLIGHT)
        const wx = c.fx + (c.tx - c.fx) * k - rx
        const wy = c.fy + (fy(e) + 0.25 - c.fy) * k + SCRAP_ARC * 4 * k * (1 - k) - ry
        const wz = c.fz + (c.tz - c.fz) * k - rz
        x = (wx * cy - wz * sy) / s
        y = wy / s
        z = (wx * sy + wz * cy) / s
        size = 1.25
      } else if (c.st === 'up') {
        // Down a little, then straight up and away
        const k = Math.max(0, c.t) / UP_S
        y += -0.25 * Math.min(1, Math.max(0, 1 + c.t * 3)) + 11 * k * k
        x *= 1 - 0.4 * k
        z *= 1 - 0.4 * k
      } else if (c.st === 'gone') {
        size = Math.max(0, Math.min(1, (c.t - (SCRAP_REGROW - 0.6)) / 0.6))
      }
      if (e.state === 'dead') {
        y = Math.max(0.12, y - e.deathT * e.deathT * 5)
      }
      // A piece not grown back yet waits shrunk inside the crate.
      const f = Math.min(1, size * 3)
      sp.x = x * f
      sp.y = 1.15 + (y - 1.15) * f
      sp.z = z * f
      sp.s = size
      sp.spin = time * (1.3 + (c.n % 3) * 0.6) + c.n
    }
    poseLodestoneGolem(e.rig, p)
    const dt = m.drawn < 0 ? 0 : Math.max(0, Math.min(0.25, time - m.drawn))
    m.drawn = time
    if (!m.field) return
    if (e.state !== 'dead') lines(e, m, wake)
    m.field.update(dt)
  },

  clear(_w, e, m) {
    m.fieldOn = false
    m.falling = []
    if (e.state === 'dead') m.field?.clear()
    // A stun or its death mid-fling: the field drops. The pieces in its hand
    // fall back into orbit, the ones in the air fizzle out harmlessly.
    for (const c of m.chunks) {
      if (c.st === 'gather') c.st = 'orbit'
      else if (c.st === 'fly' || c.st === 'up') { c.st = 'gone'; c.t = 0 }
    }
  }
}

export const LODESTONE_GOLEM: MiniBossSpec<LodeMem> = {
  id: 'lodestoneGolem',
  sector: 'magnet',
  nameKey: 'miniboss.lodestoneGolem',
  reach: LODE_REACH,
  def: {
    kind: 'miniboss', hp: 504, dmg: 17, speed: 2.2, radius: 1.15, hitR: 1.35, aimY: 1.6, fly: 0,
    aggro: 30, range: [3.5, 6.5], xp: 165, bolts: [26, 40], cooldown: 1.2, tele: PULL_TELE, unblockable: true, armor: 1,
    // Its core, in the socket on its back.
    weak: { part: 'back', up: 1.21 * LODE_SCALE, fwd: -0.55 * LODE_SCALE, side: 0, r: 0.3 },
    color: LODE_COLORS.south
  },
  build: () => figureRig('lodestoneGolem') ?? buildLodestoneGolem(),
  behaviour: LODESTONE_GOLEM_AI
}
