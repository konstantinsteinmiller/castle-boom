import type { Group } from 'three'
import type { Enemy, World } from '../world'
import type { Room } from '../../world/levelGen'
import { firstInReach, ANYWHERE } from '../attackReach'
import type { MiniBossBehaviour, MiniBossSpec } from './types'
import {
  buildSentinelPrototype, poseSentinel, newSentinelPose, SENTINEL_COLORS, SENTINEL_SCALE, COG_R, RING_R, RING_Y, EYE_Y, EYE_FWD,
  type SentinelPose
} from '../../models/miniBoss/sentinelPrototype'
import { faceTo, moveBody, distToPlayer, keepInRoom, inRoom, roomBox, floorLayer, teleRing, ease, angDiff, TAU, sprung, type PoseVel } from './kit'
import { aimAt, closer, hurry, warned } from '../foresight'
import { SentinelFire } from '../../fx/sentinelFire'
import { sentinelTube } from '../sentinelTube'
import { figureRig } from '../../models/figureRigs'
import { toWall } from './sawGyro'
import { PLAYER_R } from '../constants'
import { pushHud } from '../../state/hud'
import { hasLineOfSight } from '../../world/nav'

/**
 * ─── The Sentinel Prototype (the Fortress) ───────────────────────────────────
 *
 * Vex's security sentinel: slow, heavy and walled in by its own shield
 * drones. Where Vex himself flies and throws every element, this one holds
 * its ground on treads and makes Flux work the angles.
 *
 *  - SHIELD DRONES (always). Three drones circle it on a ring, each behind
 *    a hex shield: a shot from a drone's side is caught by the drone
 *    (DRONE_ARC either side of it). Shoot a drone to break it — DRONE_HP
 *    quick shots, or any charged one — and it comes back DRONE_BACK later.
 *    All three down at once overloads it: a stun.
 *  - MORTAR BARRAGE (red). The hull rocks back and the pod swings up, its
 *    tubes glowing (MORTAR_TELE), while every landing ring of the barrage is
 *    already marked on the floor: volleys of three that creep across the
 *    room through where Flux stands. Then the shells go up, a volley at a
 *    time, and land in their rings.
 *  - BEAM SWEEP (red). The turret leans in and the eye swells white-hot
 *    (BEAM_TELE) while the arc it will sweep lies on the floor, a bright
 *    line at the edge it starts from; then the beam sweeps the arc. A wall
 *    or a post between them stops it (it never reaches through cover), and
 *    a slide passes under it.
 *  - SEEKERS (orange). The pod tips half up, its mouths glowing
 *    (SEEK_TELE), and lets go of one slow missile a tube. They come after
 *    Flux until they burn out (SEEK_LIFE), while it goes on fighting: not
 *    to be shot down or sidestepped, only slid through or blocked (a
 *    perfect block takes all of it, and does not send it back). A wall or a
 *    post stops them. No new ones while the last can still be about.
 *
 * Its entrance: it drops in with a crash, then boots — the eye lights and
 * the drones fly out to their ring one by one (INTRO_T).
 */

export const INTRO_T = 2.6
const INTRO_DROP = 0.5
/** The drones: how far either side of each its shield reaches (rad), its
 *  hits, its time to come back (s), the ring's turn (rad/s). */
export const DRONE_ARC = 0.5
export const DRONE_HP = 3
export const DRONE_BACK = 9
export const RING_SPIN = 0.65
const OVERLOAD_STUN = 1.8
/** The mortar: wind-up (s), volleys, the gap between them (s), the shells'
 *  flight (s) and blast (m — the shell's own, `combat.ts`). */
export const MORTAR_TELE = 1.05
export const MORTAR_VOLLEYS = 3
export const MORTAR_GAP = 0.5
export const MORTAR_FLIGHT = 1.0
export const MORTAR_R = 1.9
/** The beam: wind-up (s), the sweep (s), its arc (rad), reach (m), half width (m). */
export const BEAM_TELE = 1.2
export const BEAM_SWEEP = 1.5
export const BEAM_ARC = 2.1
export const BEAM_RANGE = 11
const BEAM_HALF = 0.35

/** The seekers: wind-up (s), how many (one a tube), the gap between them (s),
 *  their pace (m/s: Flux walks 4.7), how long they last (s), their share of
 *  its damage. */
export const SEEK_TELE = 1.0
export const SEEK_N = 4
export const SEEK_GAP = 0.4
export const SEEK_SPEED = 3.3
export const SEEK_LIFE = 10
const SEEK_DMG = 0.6
/** How far up the pod swings for them (`SentinelPose.mortar`). */
const SEEK_POD = 0.6

type Attack = 'mortar' | 'beam' | 'seekers'

export interface SentinelMem {
  /** Its sprung pose channels' velocities (`kit.ts` `sprung`). */
  vel: PoseVel
  /** s left of a volley's push on the hull's kick. */
  kickT: number
  pose: SentinelPose
  attack: Attack | ''
  /** The drones' ring's turn (world yaw of drone 0), each drone's hits left
   *  (0: broken) and its time to come back (s). */
  ringA: number
  droneHp: [number, number, number]
  droneBack: [number, number, number]
  /** The turret's aim (world yaw). */
  aim: number
  /** The mortar's targets, by volley. */
  shells: Array<{ x: number; z: number; v: number; fired: boolean }>
  /** The beam's sweep (world yaws) and where it is now. */
  a0: number
  a1: number
  beamA: number
  beamLen: number
  /** Seekers let go this time, and when the last of them have burnt out (`World.time`). */
  sent: number
  seekEnd: number
  phase2: boolean
  side: number
  /** How clearly its beam's arc lies on the floor this tick (0: not). */
  lie: number
  floor: Group | null
  /** Its fire (none without a scene: the tests), and when that was last drawn. */
  fire: SentinelFire | null
  drawn: number
  boot: number
}

const fy = (e: Enemy): number => e.floor ?? 0
const S = SENTINEL_SCALE

const ensureFx = (e: Enemy, m: SentinelMem): void => {
  if (m.fire || !e.root.parent) return
  const f = new SentinelFire(fy(e))
  m.floor = floorLayer(e, m.floor)
  m.floor.add(f.root)
  m.fire = f
  // Its shells leave a hole where they land
  e.spill = (x, _y, z, size) => f.crater(x, z, size)
}

const hideTele = (m: SentinelMem): void => {
  m.lie = 0
  m.fire?.clear()
}

/** A drone's world place (its middle). */
const droneAt = (e: Enemy, m: SentinelMem, k: number): [number, number] => {
  const a = m.ringA + (k / 3) * TAU
  return [e.x + Math.sin(a) * RING_R * S, e.z + Math.cos(a) * RING_R * S]
}

/** How far each move reaches when it starts (m; `sim/attackReach.ts`, #180). */
export const SENTINEL_REACH: Record<Attack, number> = {
  // Shells onto his spot; the beam sweeps out to BEAM_RANGE.
  mortar: ANYWHERE,
  beam: BEAM_RANGE + PLAYER_R,
  // They come after him wherever he is.
  seekers: ANYWHERE
}

/** Fire (`hot`: a tongue of it) and `n` puffs of smoke out of a tube. */
const puff = (w: World, from: { x: number; y: number; z: number }, way: { x: number; y: number; z: number }, n: number, hot = false): void => {
  w.fx.flash(from.x, from.y, from.z, '#ff9a4a', 0.8, 0.12)
  const { x, y, z } = from
  if (hot) for (let k = 1; k < 4; k++) w.fx.emit({ x: x + way.x * k * 0.16, y: y + way.y * k * 0.16, z: z + way.z * k * 0.16, vx: way.x * 4, vy: way.y * 4, vz: way.z * 4, color: k < 2 ? '#ffd27a' : '#ff7a2a', size: 0.42 - 0.06 * k, sizeEnd: 0.05, life: 0.16 })
  for (let k = 0; k < n; k++) w.fx.emit({ x, y, z, vx: (Math.random() - 0.5) * 1.6 - way.x, vy: Math.random() * 0.8, vz: (Math.random() - 0.5) * 1.6 - way.z, color: '#8a8492', size: 0.3, sizeEnd: 0.75, life: 0.6 })
}

const pick = (w: World, e: Enemy, m: SentinelMem, d: number): Attack | null => {
  if (w.time >= m.seekEnd && m.attack && m.attack !== 'seekers' && Math.random() < 0.6) return 'seekers'
  const wantMortar = d > 7 ? 0.65 : d < 4.5 ? 0.3 : 0.5
  let a: Attack = Math.random() < wantMortar ? 'mortar' : 'beam'
  if (a === m.attack && e.step >= 1) a = a === 'mortar' ? 'beam' : 'mortar'
  return firstInReach(SENTINEL_REACH, d, a, a === 'mortar' ? 'beam' : 'mortar')
}

/** It starts attack `a` (the boss lab starts them by name). */
export const beginSentinel = (w: World, e: Enemy, m: SentinelMem, a: Attack, room: Room): void => {
  ensureFx(e, m)
  hideTele(m)
  e.step = a === m.attack ? e.step + 1 : 0
  m.attack = a
  e.attack = a
  e.state = 'tele'
  e.st = 0
  e.hitPlayer = false
  e.teleRed = a !== 'seekers'
  const tempo = m.phase2 ? 0.88 : 1
  let dx = w.player.x - e.x
  let dz = w.player.z - e.z
  let d = Math.hypot(dx, dz) || 1
  const to = Math.atan2(dx, dz)
  if (a === 'seekers') {
    e.teleDur = warned(w, e, SEEK_TELE * tempo)
    m.sent = 0
    w.sfx('alert', e.x, e.z)
  } else if (a === 'mortar') {
    e.teleDur = warned(w, e, MORTAR_TELE * tempo)
    const at = aimAt(w, e, e.teleDur + MORTAR_GAP + MORTAR_FLIGHT)
    dx = at.x - e.x
    dz = at.z - e.z
    d = Math.hypot(dx, dz) || 1
    // The barrage creeps along the line through him: three across each
    // volley, the middle volley on him. Every ring is down from the start.
    m.shells.length = 0
    const volleys = MORTAR_VOLLEYS + (m.phase2 ? 1 : 0)
    const ux = dx / d
    const uz = dz / d
    for (let v = 0; v < volleys; v++) {
      const along = d + (v - 1) * 3.2
      for (const off of [-2.6, 0, 2.6]) {
        const [x, z] = inRoom(room, e.x + ux * along - uz * off, e.z + uz * along + ux * off, 0.9)
        m.shells.push({ x, z, v, fired: false })
        w.markers.spawn(x, z, MORTAR_R, e.teleDur + v * MORTAR_GAP + MORTAR_FLIGHT, e)
      }
    }
    w.sfx('alert', e.x, e.z)
  } else {
    e.teleDur = warned(w, e, BEAM_TELE * tempo)
    // The arc: centred on him, swept from one side or the other.
    const dir = Math.random() < 0.5 ? 1 : -1
    m.a0 = to - dir * BEAM_ARC / 2
    m.a1 = to + dir * BEAM_ARC / 2
    m.beamA = m.a0
    w.sfx('charge2', e.x, e.z)
  }
}

/** How far a ray from (x, z) along the unit (dx, dz) runs, `r` at most,
 *  before it meets a cover pillar (`MapData.pillars`): the beam stops there,
 *  as its hit does (`inBeam`). */
export const toCover = (w: World, x: number, z: number, dx: number, dz: number, r: number): number => {
  let best = r
  for (const p of w.nav.map.pillars) {
    if (p.gone) continue
    const fx = p.x - x
    const fz = p.z - z
    const along = fx * dx + fz * dz
    if (along <= 0) continue
    const off2 = fx * fx + fz * fz - along * along
    if (off2 >= p.r * p.r) continue
    best = Math.min(best, Math.max(0, along - Math.sqrt(p.r * p.r - off2)))
  }
  return best
}

/** Flux is in the beam this tick: within its width somewhere between the
 *  angle it was at and the one it is at now, in reach, nothing between. */
const inBeam = (w: World, e: Enemy, from: number, to: number): boolean => {
  const dx = w.player.x - e.x
  const dz = w.player.z - e.z
  const d = Math.hypot(dx, dz)
  if (d > BEAM_RANGE + PLAYER_R) return false
  const a = Math.atan2(dx, dz)
  const half = Math.atan2(BEAM_HALF + PLAYER_R, Math.max(0.5, d))
  const mid = (from + to) / 2
  const span = Math.abs(angDiff(to, from)) / 2
  if (Math.abs(angDiff(a, mid)) > span + half) return false
  return hasLineOfSight(w.nav, e.x, e.z, w.player.x, w.player.z)
}

/** The drones: the ring turns; a broken one counts down to its return. */
const tickDrones = (w: World, e: Enemy, m: SentinelMem, dt: number): void => {
  m.ringA = (m.ringA + RING_SPIN * (m.phase2 ? 1.3 : 1) * dt) % TAU
  for (let k = 0; k < 3; k++) {
    if (m.droneHp[k]! > 0) continue
    m.droneBack[k] = m.droneBack[k]! - dt
    if (m.droneBack[k]! <= 0) {
      m.droneHp[k] = DRONE_HP
      const [x, z] = droneAt(e, m, k)
      w.fx.flash(x, fy(e) + RING_Y * S, z, SENTINEL_COLORS.shield, 1.4, 0.2)
      w.sfx('beamIn', x, z)
    }
  }
}

export const SENTINEL_AI: MiniBossBehaviour<SentinelMem> = {
  init: () => ({
    pose: newSentinelPose(), vel: {}, kickT: 0, attack: '', ringA: 0, droneHp: [DRONE_HP, DRONE_HP, DRONE_HP], droneBack: [0, 0, 0], aim: 0,
    shells: [], sent: 0, seekEnd: 0, a0: 0, a1: 0, beamA: 0, beamLen: BEAM_RANGE, phase2: false, side: 1, lie: 0, floor: null, fire: null, drawn: -1, boot: 0
  }),

  dress(_w, e, m) {
    ensureFx(e, m)
  },

  intro(w, e, m, _room, dt) {
    ensureFx(e, m)
    const p = m.pose
    const y0 = fy(e)
    // A crash from above…
    const k = Math.min(1, e.st / INTRO_DROP)
    e.y = 6 * (1 - k) * (1 - k)
    if (k >= 1 && m.boot === 0) {
      m.boot = 1
      w.shocks.spawn(e.x, y0 + 0.06, e.z, 3.6, SENTINEL_COLORS.vex, 0.55)
      w.fx.sparks(e.x, y0 + 0.4, e.z, '#d8c8ff', 24, 8, 0.24)
      w.shake(0.45)
      w.sfx('stomp', e.x, e.z)
    }
    m.aim = e.yaw
    faceTo(e, w.player.x, w.player.z, 1.5, dt)
    // …then it boots: the eye lights, the drones fly out one by one.
    const boot = Math.max(0, e.st - INTRO_DROP - 0.3)
    p.heat = ease(p.heat, boot > 0 ? 1.8 : 0.3, 4, dt)
    for (let n = 0; n < 3; n++) {
      const t = boot - n * 0.45
      const was = p.drones[n]!
      p.drones[n] = Math.max(0, Math.min(1, t / 0.35))
      if (was === 0 && p.drones[n]! > 0) w.sfx('droneArrive', e.x, e.z)
    }
    m.ringA = (m.ringA + RING_SPIN * 2 * dt) % TAU
    if (e.st > INTRO_DROP + 0.3 && e.st - dt <= INTRO_DROP + 0.3) w.sfx('bootUp', e.x, e.z)
    if (e.st >= INTRO_T) {
      e.y = 0
      return true
    }
    return false
  },

  fight(w, e, m, room, dt) {
    const p = m.pose
    const d = distToPlayer(w, e)
    const y0 = fy(e)
    tickDrones(w, e, m, dt)
    if (!m.phase2 && e.hp < e.maxHp * 0.5) {
      m.phase2 = true
      pushHud({ t: 'flash', color: SENTINEL_COLORS.vex, strength: 0.25 })
    }
    let mortar = 0
    let charge = 0
    let beam = 0
    let heat = 1
    const to = Math.atan2(w.player.x - e.x, w.player.z - e.z)
    let aimTo = to
    let aimRate = 2.5
    switch (e.state) {
      case 'engage': {
        // It rolls to hold him at range, turning its whole hull slowly.
        faceTo(e, w.player.x, w.player.z, 1.4, dt)
        const fx = Math.sin(e.yaw)
        const fz = Math.cos(e.yaw)
        const want = d > 9 * closer(e) ? 1 : d < 5.5 * closer(e) ? -1 : 0
        const sp = hurry(e, e.def.speed, d, 9 * closer(e)) * want * dt
        if (sp !== 0) moveBody(w, e, fx * sp, fz * sp)
        e.cd -= dt
        const a = e.cd <= 0 ? pick(w, e, m, d) : null
        if (a) beginSentinel(w, e, m, a, room)
        break
      }
      case 'tele': {
        const k = Math.min(1, e.st / e.teleDur)
        teleRing(e, k, e.teleRed, 1.9)
        heat = 1 + 1.3 * k
        faceTo(e, w.player.x, w.player.z, 0.8, dt)
        if (m.attack !== 'beam') {
          mortar = Math.min(1, k * 1.8) * (m.attack === 'seekers' ? SEEK_POD : 1)
          // The tubes' mouths smoke and glow.
          if (Math.random() < 0.55 * k) {
            const { from } = sentinelTube(e, Math.floor(Math.random() * 4))
            w.fx.emit({ x: from.x, y: from.y, z: from.z, vy: 1.3, color: Math.random() < 0.5 ? '#ff8a4a' : '#7a7482', size: 0.2, sizeEnd: 0.5, life: 0.5 })
          }
        } else {
          charge = Math.min(1, k * 1.5)
          aimTo = m.a0
          aimRate = 4
          m.lie = 0.55 + 0.45 * k
          m.fire?.arc(e.x, e.z, m.a0, m.a1 - m.a0, BEAM_RANGE, m.lie + (k > 0.75 ? 0.12 * Math.sin(e.st * 40) : 0), k)
          // The eye draws light in.
          if (Math.random() < 0.7) {
            const ex = e.x + Math.sin(m.aim) * EYE_FWD * S
            const ez = e.z + Math.cos(m.aim) * EYE_FWD * S
            const a = Math.random() * TAU
            w.fx.emit({ x: ex + Math.sin(a) * 0.9, y: y0 + EYE_Y * S + Math.cos(a) * 0.6, z: ez + Math.cos(a) * 0.9, vx: -Math.sin(a) * 2.6, vy: -Math.cos(a) * 1.8, vz: -Math.cos(a) * 2.6, color: '#ffd0d6', size: 0.2, sizeEnd: 0.05, life: 0.3 })
          }
        }
        if (e.st >= e.teleDur) {
          e.state = 'act'
          e.st = 0
          e.ring.visible = false
          if (m.attack === 'beam') {
            m.beamA = m.a0
            w.sfx('flameJet', e.x, e.z)
          }
        }
        break
      }
      case 'act': {
        if (m.attack === 'seekers') {
          mortar = SEEK_POD
          heat = 1.8
          if (m.sent < SEEK_N && e.st >= m.sent * SEEK_GAP) {
            const { from, way } = sentinelTube(e, m.sent++)
            w.fireSeeker?.(e, from.x, from.y, from.z, way.x, way.y, way.z, SEEK_SPEED * (m.phase2 ? 1.15 : 1), SEEK_LIFE, Math.round(e.dmg * SEEK_DMG))
            puff(w, from, way, 4)
            m.seekEnd = w.time + SEEK_LIFE
            m.kickT = 0.04
            w.sfx('enemyShot', e.x, e.z)
          }
          if (e.st >= SEEK_N * SEEK_GAP + 0.2) { e.state = 'recover'; e.st = 0 }
        } else if (m.attack === 'mortar') {
          mortar = 1
          heat = 1.8
          let volley = false
          for (const s of m.shells) {
            if (s.fired || e.st < s.v * MORTAR_GAP) continue
            s.fired = true
            volley = true
            w.lobShell(e, s.x, s.z, MORTAR_FLIGHT, Math.round(e.dmg * 0.75))
          }
          if (volley) {
            // Each volley bucks the hull (a short push on its spring).
            m.kickT = 0.07
            // Fire and smoke out of all four tubes
            for (let k = 0; k < 4; k++) {
              const { from, way } = sentinelTube(e, k)
              puff(w, from, way, 3, true)
            }
            w.sfx('lob', e.x, e.z)
          }
          const last = m.shells.reduce((t, s) => Math.max(t, s.v), 0)
          if (e.st >= last * MORTAR_GAP + MORTAR_FLIGHT + 0.1) { e.state = 'recover'; e.st = 0 }
        } else {
          beam = 1
          heat = 2.3
          const k = Math.min(1, e.st / BEAM_SWEEP)
          const was = m.beamA
          m.beamA = m.a0 + (m.a1 - m.a0) * (k * k * (3 - 2 * k))
          aimTo = m.beamA
          aimRate = 50
          m.lie = 1
          m.fire?.arc(e.x, e.z, m.a0, m.a1 - m.a0, BEAM_RANGE, 1, 1, Math.max(0.002, (m.beamA - m.a0) / (m.a1 - m.a0)))
          if (!e.hitPlayer && inBeam(w, e, was, m.beamA)) {
            e.hitPlayer = true
            w.hitPlayer(e, Math.round(e.dmg * 1.1), { blockable: false, fromX: e.x, fromZ: e.z, kind: 'aoe', proj: true })
          }
          // Where it strikes the wall or the floor at its end: sparks.
          const r = toCover(w, e.x, e.z, Math.sin(m.beamA), Math.cos(m.beamA), Math.min(BEAM_RANGE, toWall(roomBox(room, 0.2), e.x, e.z, Math.sin(m.beamA), Math.cos(m.beamA)).t))
          m.beamLen = r
          w.fx.sparks(e.x + Math.sin(m.beamA) * r, y0 + 0.12, e.z + Math.cos(m.beamA) * r, Math.random() < 0.5 ? '#ffb0b8' : '#ffb24a', 2, 5, 0.14)
          if (k >= 1) { hideTele(m); e.state = 'recover'; e.st = 0 }
        }
        break
      }
      case 'recover': {
        // Venting heat: its opening.
        faceTo(e, w.player.x, w.player.z, 1, dt)
        if (Math.random() < 0.3) w.fx.emit({ x: e.x, y: y0 + 2.2, z: e.z, vy: 1.4, color: '#9aa0b0', size: 0.4, sizeEnd: 0.9, life: 0.6 })
        if (e.st > (m.phase2 ? 0.8 : 1.05)) {
          e.state = 'engage'
          e.st = 0
          e.cd = e.def.cooldown * (m.phase2 ? 0.75 : 1) * (0.8 + Math.random() * 0.4)
        }
        break
      }
    }
    if (e.state !== 'tele' && e.state !== 'act') hideTele(m)
    m.aim += Math.max(-aimRate * dt, Math.min(aimRate * dt, angDiff(aimTo, m.aim)))
    keepInRoom(e, room)
    // Its treads: forwards or back as it goes, one against the other as it turns
    p.roll += ((e.x - e.px) * Math.sin(e.yaw) + (e.z - e.pz) * Math.cos(e.yaw)) / S / COG_R
    p.skid += (angDiff(e.yaw, e.mo.pyaw) * 0.82) / COG_R
    for (let k = 0; k < 3; k++) p.drones[k] = ease(p.drones[k]!, m.droneHp[k]! > 0 ? 1 : 0, 8, dt)
    p.mortar = sprung(p.mortar, m.vel, 'mortar', mortar, 8, dt)
    m.kickT -= dt
    p.kick = sprung(p.kick, m.vel, 'kick', m.kickT > 0 ? 1.2 : 0, 20, dt, 0.45)
    p.charge = sprung(p.charge, m.vel, 'charge', charge, 10, dt)
    p.beam = sprung(p.beam, m.vel, 'beam', beam, 14, dt)
    p.heat = ease(p.heat, heat, 8, dt)
  },

  dying(w, e, m, dt) {
    const p = m.pose
    hideTele(m)
    p.dying = Math.min(1, e.deathT / 1.1)
    p.heat = ease(p.heat, 2.4, 6, dt)
    if (Math.random() < dt * 16) {
      const a = Math.random() * TAU
      w.fx.orbBurst(e.x + Math.sin(a) * 0.9, fy(e) + 0.6 + Math.random() * 1.6, e.z + Math.cos(a) * 0.9, Math.random() < 0.5 ? SENTINEL_COLORS.vex : SENTINEL_COLORS.eye, 0.7)
      w.shake(0.12)
    }
  },

  pose(e, m, time) {
    const p = m.pose
    p.time = time
    p.turret = angDiff(m.aim, e.yaw)
    p.ring = angDiff(m.ringA, e.yaw)
    poseSentinel(e.rig, p)
    const f = m.fire
    if (!f) return
    if (e.state === 'act' && m.attack === 'beam') {
      // Out of its eye, down to the floor where it strikes
      const [sx, cz] = [Math.sin(m.beamA), Math.cos(m.beamA)]
      const { x, z } = e.root.position
      f.ray(x + sx * EYE_FWD * S, fy(e) + EYE_Y * S, z + cz * EYE_FWD * S, x + sx * Math.max(1.4, m.beamLen), z + cz * Math.max(1.4, m.beamLen))
    }
    f.update(m.drawn < 0 ? 0 : Math.max(0, Math.min(0.1, time - m.drawn)))
    m.drawn = time
  },

  clear(_w, _e, m) {
    hideTele(m)
  },

  // A shot crossing the drones' ring on a live drone's side: the drone takes it.
  shot(w, e, m, s) {
    const y0 = fy(e)
    const dx = s.x - e.x
    const dz = s.z - e.z
    const r = Math.hypot(dx, dz)
    const R = RING_R * S
    if (r > R + 0.55 || r < R - 0.6) return
    if (Math.abs(s.y - (y0 + RING_Y * S)) > 0.8) return
    const a = Math.atan2(dx, dz)
    for (let k = 0; k < 3; k++) {
      if (m.droneHp[k]! <= 0) continue
      if (Math.abs(angDiff(a, m.ringA + (k / 3) * TAU)) > DRONE_ARC) continue
      const charged = s.kind !== 'pellet'
      m.droneHp[k] = charged ? 0 : m.droneHp[k]! - 1
      w.fx.sparks(s.x, s.y, s.z, SENTINEL_COLORS.shield, 10, 5, 0.16)
      if (m.droneHp[k]! > 0) {
        pushHud({ t: 'text', x: s.x, y: s.y + 0.3, z: s.z, key: 'combat.tink', color: '#bff0ff' })
        w.sfx('tink', s.x, s.z)
        return 'catch'
      }
      // Broken: it drops out of the ring, back after a while.
      m.droneBack[k] = DRONE_BACK * (m.phase2 ? 0.8 : 1)
      const [x, z] = droneAt(e, m, k)
      w.fx.orbBurst(x, y0 + RING_Y * S, z, SENTINEL_COLORS.shield, 0.6)
      m.fire?.splinter(x + Math.sin(m.ringA + (k / 3) * TAU) * 0.4 * S, y0 + RING_Y * S, z + Math.cos(m.ringA + (k / 3) * TAU) * 0.4 * S, m.ringA + (k / 3) * TAU)
      w.sfx('guardBreak', x, z)
      if (m.droneHp.every(h => h <= 0) && e.state !== 'stun' && e.state !== 'dead') {
        // All three down: it overloads.
        hideTele(m)
        e.state = 'stun'
        e.st = 0
        e.stunT = OVERLOAD_STUN
        e.ring.visible = false
        pushHud({ t: 'text', x: e.x, y: y0 + 2.8, z: e.z, key: 'combat.dizzy', color: '#ffe07a' })
      }
      return 'catch'
    }
  }
}

export const SENTINEL_PROTOTYPE: MiniBossSpec<SentinelMem> = {
  id: 'sentinelPrototype',
  sector: 'fortress',
  nameKey: 'miniboss.sentinelPrototype',
  reach: SENTINEL_REACH,
  def: {
    kind: 'miniboss', hp: 630, dmg: 19, speed: 1.8, radius: 1.3, hitR: 1.35, aimY: 1.25, fly: 0,
    aggro: 30, range: [5.5, 9], xp: 190, bolts: [28, 44], cooldown: 1.275, tele: BEAM_TELE, unblockable: true, armor: 1,
    // Its beam-emitter eye.
    weak: { part: 'head', up: EYE_Y * S, fwd: EYE_FWD * S, side: 0, r: 0.26 },
    color: SENTINEL_COLORS.vex
  },
  build: () => figureRig('sentinelPrototype') ?? buildSentinelPrototype(),
  behaviour: SENTINEL_AI
}
