import { chill } from './constants'
import type { Enemy, World } from './world'
import { hasLineOfSight, findPath } from '../world/nav'
import { STEP_PAST, aimAt, aimYaw, closer, rest, stepIn, warned } from './foresight'
import { clearArc, roundabout } from './bossGround'
import { landBefore, leapRise, startLeap, stepLeap, terrainBetween, walkLevel } from './leap'

/**
 * ─── The Twin Masters (Fortress, Twin hall; #238) ───────────────────────────
 *
 * Blaze and Frost at their own size, hunting Flux together. They strafe at
 * range and throw their own weapons, one winding up a beat after the other.
 * Out of their reach he is only for a moment: up on a platform, behind
 * something, or run off from one of them, that one leaps after him. The spot it
 * comes down on is marked from its crouch on (red: get out, the shield takes
 * its share); from there it opens with its strong volley. Whichever is
 * nearer goes; the other holds the floor below him.
 */

/** Flux on another height than it this long (s): it crouches to leap. */
export const APART_WAIT = 0.35
/** …out of its sight, or this far off (m), for this long (s): it leaps too. */
const LOST_WAIT = 1.2
export const TWIN_FAR = 10
export const LEAP_TELE = 0.55
/** In the air (s), least and most. */
const LEAP_FLY: readonly [number, number] = [0.5, 0.75]
/** It comes down this far from him (m); what the landing strikes round it (m). */
const LEAP_GAP = 1.75
export const SLAM_R = 2.7
const SLAM_DMG = 1.35
/** From the landing to its strong volley (s). */
const STRONG_TELE = 0.55
/** Between two leaps of its own (s); chasing him up or down, less. */
const LEAP_CD = 5
const CHASE_CD = 1.4
/** The second one starts its own wind-up this long after the first (s). */
const STAGGER = 0.4

export interface TwinMem { apart: number; lost: number; cd: number; strong: boolean; stuck: number; path: Array<[number, number]> | null; pathT: number }

const fresh = (): TwinMem => ({ apart: 0, lost: 0, cd: 0, strong: false, stuck: 0, path: null, pathT: 0 })

const enter = (e: Enemy, s: Enemy['state']): void => { e.state = s; e.st = 0 }

const face = (e: Enemy, x: number, z: number, rate: number, dt: number): void => {
  let d = Math.atan2(x - e.x, z - e.z) - e.yaw
  d = ((d + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI
  e.yaw += d * Math.min(1, rate * dt)
}

/** Toward (tx, tz) on its own floor, round what stands in the way. */
const go = (w: World, e: Enemy, m: TwinMem, tx: number, tz: number, speed: number, dt: number): number => {
  let gx = tx
  let gz = tz
  if (hasLineOfSight(w.nav, e.x, e.z, tx, tz) && m.stuck < 0.25) {
    m.path = null
    m.pathT = 0
  } else {
    m.pathT -= dt
    if (m.pathT <= 0) {
      m.path = findPath(w.nav, e.x, e.z, tx, tz, 700) ?? null
      m.pathT = 0.8
    }
    const p = m.path?.[0]
    if (p) {
      if (Math.hypot(p[0] - e.x, p[1] - e.z) < 0.7) m.path!.shift()
      const q = m.path![0]
      if (q) { gx = q[0]; gz = q[1] }
    }
  }
  const dx = gx - e.x
  const dz = gz - e.z
  const d = Math.hypot(dx, dz)
  if (d < 0.05) return 1
  const s = Math.min(speed * chill(e), d / dt) * dt
  const got = walkLevel(w, e, (dx / d) * s, (dz / d) * s)
  m.stuck = got < 0.3 ? m.stuck + dt : Math.max(0, m.stuck - dt * 0.5)
  return got
}

/** Its leap to `to` goes through nothing: no pillar, no platform, no wall. */
const clear = (w: World, e: Enemy, to: { x: number; z: number; y: number }): boolean => {
  const y = e.floor ?? 0
  const h = leapRise(y, to.y, Math.hypot(to.x - e.x, to.z - e.z))
  return clearArc(w, e.def.radius, e.x, y, e.z, to.x, to.y, to.z, k => 4 * h * k * (1 - k))
}
/** …to where Flux stands now. */
const open = (w: World, e: Enemy): boolean => clear(w, e, landBefore(w, e, w.player.x, w.player.z, LEAP_GAP))
/** About the arc of a leap up to a platform (it walks round until that is open). */
const ARC = (k: number): number => 4 * 2.9 * k * (1 - k)

const leapAt = (w: World, e: Enemy, m: TwinMem): void => {
  const p = w.player
  const tele = warned(w, e, LEAP_TELE)
  const at = aimAt(w, e, tele + LEAP_FLY[1])
  let to = landBefore(w, e, at.x, at.z, LEAP_GAP)
  if (!clear(w, e, to)) to = landBefore(w, e, p.x, p.z, LEAP_GAP)
  e.tx = to.x
  e.tz = to.z
  e.attack = 'leap'
  e.teleDur = tele
  e.teleRed = true
  m.strong = false
  enter(e, 'tele')
  w.markers.spawn(to.x, to.z, SLAM_R, tele + airTime(e), e)
  w.sfx('alert', e.x, e.z)
}

const airTime = (e: Enemy): number => Math.min(LEAP_FLY[1], LEAP_FLY[0] + Math.hypot(e.tx - e.x, e.tz - e.z) * 0.02)

const slam = (w: World, e: Enemy): void => {
  const p = w.player
  const y = e.floor ?? 0
  const col = e.echoOf === 'blazeMaster' ? '#ff8a3a' : '#9fe4ff'
  w.shocks.spawn(e.x, y + 0.06, e.z, SLAM_R + 0.5, col, 0.42)
  w.shake(0.3)
  w.sfx('stomp', e.x, e.z)
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2
    w.fx.emit({ x: e.x + Math.sin(a), y: y + 0.15, z: e.z + Math.cos(a), vx: Math.sin(a) * 4, vy: 1.6, vz: Math.cos(a) * 4, color: k % 2 ? col : '#ffffff', size: 0.34, sizeEnd: 0.05, life: 0.45, drag: 3 })
  }
  if (Math.hypot(p.x - e.x, p.z - e.z) < SLAM_R + 0.35 && Math.abs((p.y ?? 0) - y) < 1.2) {
    w.hitPlayer(e, Math.round(e.dmg * SLAM_DMG), { blockable: false, fromX: e.x, fromZ: e.z, kind: 'aoe' })
  }
}

const volley = (w: World, e: Enemy, strong: boolean): void => {
  const p = w.player
  const fire = e.echoOf === 'blazeMaster'
  const ang = aimYaw(w, e, fire ? 11 : 16)
  const n = (fire ? 5 : 3) + (strong ? 2 : 0)
  const fan = (fire ? 0.9 : 0.25) * (strong ? 1.5 : 1)
  for (let k = 0; k < n; k++) {
    const a = ang + (k / (n - 1) - 0.5) * fan
    w.fireEnemyShot(e, e.x + Math.sin(a) * 0.95, 1.7, e.z + Math.cos(a) * 0.95, Math.sin(a), 0, Math.cos(a), (fire ? 11 : 16) * (strong ? 1.1 : 1), Math.round(e.dmg * (fire ? 0.6 : 0.75)))
  }
  w.sfx('enemyShot', e.x, e.z)
}

const lob = (w: World, e: Enemy): void => {
  const { x: px, z: pz } = aimAt(w, e, 0.95)
  for (const [x, z] of [[px, pz], [px + 2.2, pz + 1.2], [px - 2, pz - 1.4]] as const) {
    w.markers.spawn(x, z, 1.6, 1.0)
    w.lobShell(e, x, z, 0.95, Math.round(e.dmg * 0.85))
  }
  w.sfx('lob', e.x, e.z)
}

/** One tick of a Master of the pair. `w`: the world as the one it hunts is the
 *  player in it (Flux, or the Crimson while he has its attention). */
export const fightTwin = (w: World, e: Enemy, dt: number, sees: boolean): void => {
  const m = e.twin ??= fresh()
  const p = w.player
  const def = e.def
  const y = e.floor ?? 0
  const py = p.y ?? 0
  const d = Math.hypot(p.x - e.x, p.z - e.z)
  const other = w.enemies.find(o => o !== e && o.kind === 'echo' && o.room === e.room && o.state !== 'dead') ?? null
  m.cd = Math.max(0, m.cd - dt)

  // Up and down after him, whatever it was at (bar its strong volley): whoever is
  // nearer, unless the other is there already
  const apart = Math.abs(py - y) > 0.9
  m.apart = apart ? m.apart + dt : 0
  const going = !!other && (!!other.leap || (other.state === 'tele' && other.attack === 'leap'))
  if (apart && !e.leap && !e.prey && !going && d < 24 && m.apart > APART_WAIT && m.cd <= LEAP_CD - CHASE_CD &&
    (e.state === 'engage' || e.state === 'recover' || (e.state === 'tele' && e.attack !== 'leap' && !m.strong))) {
    const there = !!other && !other.prey && py > y && Math.abs((other.floor ?? 0) - py) < 0.9
    const nearer = !other || !!other.prey || other.state === 'stun' || d <= Math.hypot(p.x - other.x, p.z - other.z) + 0.5 || m.apart > 0.7
    if (!there && nearer && open(w, e)) return leapAt(w, e, m)
  }

  if (e.state === 'engage') {
    const blind = !sees || terrainBetween(w, e.x, y + 0.6, e.z, p.x, py + 0.2, p.z)
    m.lost = blind || d > TWIN_FAR ? m.lost + dt : Math.max(0, m.lost - dt * 2)
    if (!e.prey && !going && d < 24 && !apart && m.lost > LOST_WAIT && m.cd <= 0 && open(w, e)) return leapAt(w, e, m)
    face(e, p.x, p.z, 5, dt)
    // Round him at its range, faster the further off he is
    e.a += dt * 0.55 * (e.id % 2 ? 1 : -1)
    const r = (def.range[0] + def.range[1]) / 2 * closer(e)
    const pace = def.speed * (d > def.range[1] * closer(e) + 1 ? 1.7 : 1)
    // (Something in the way of its eyes or its leap: round that first)
    if (!e.prey && !going && roundabout(w, e, w.map.rooms[e.room] ?? null, ARC, dt)) e.a = Math.atan2(e.z - p.z, e.x - p.x)
    else if (go(w, e, m, p.x + Math.cos(e.a) * r, p.z + Math.sin(e.a) * r, pace, dt) < 0.2) e.a += dt * 1.6 * (e.id % 2 ? 1 : -1)
    const busy = !!other && ((other.state === 'tele' && other.st < STAGGER) || !!other.leap)
    if (e.cd <= 0 && sees && !busy) {
      const red = !e.prey && e.step % 2 === 1
      m.strong = false
      // (At one who stands above or below it, always from the hand.)
      e.attack = red ? 'lob' : 'volley'
      e.teleDur = warned(w, e, def.tele * (other ? 1 : 0.75))
      e.teleRed = red
      enter(e, 'tele')
    }
  } else if (e.state === 'tele') {
    if (e.attack === 'leap') {
      face(e, e.tx, e.tz, 9, dt)
      if (e.st >= e.teleDur) {
        const fly = airTime(e)
        const to = landBefore(w, e, e.tx, e.tz, 0)
        startLeap(e, e.tx, e.tz, to.y, fly)
        enter(e, 'act')
        w.sfx('slide', e.x, e.z)
      }
      return
    }
    face(e, p.x, p.z, 7, dt)
    const v = apart ? 0 : stepIn(e, def.speed, d, def.range[0] * closer(e) - STEP_PAST)
    if (v > 0) go(w, e, m, p.x, p.z, v, dt)
    if (e.st < e.teleDur) return
    if (e.attack === 'volley') volley(w, e, m.strong)
    else lob(w, e)
    if (!m.strong) e.step++
    m.strong = false
    enter(e, 'recover')
  } else if (e.state === 'act') {
    if (!stepLeap(e, dt)) return
    slam(w, e)
    m.cd = LEAP_CD * rest(e)
    m.apart = m.lost = 0
    e.a = Math.atan2(e.z - p.z, e.x - p.x)
    // …and out of the landing its strongest
    e.attack = 'volley'
    e.teleDur = warned(w, e, STRONG_TELE)
    e.teleRed = false
    m.strong = true
    enter(e, 'tele')
  } else if (e.state === 'recover' && e.st > (other ? 0.55 : 0.35)) {
    e.cd = (e.prey ? 0.35 : def.cooldown * (other ? 1 : 0.6)) * (0.8 + Math.random() * 0.4)
    enter(e, 'engage')
  }
}
