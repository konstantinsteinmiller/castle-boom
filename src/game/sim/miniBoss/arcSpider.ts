import { Vector3, type Group } from 'three'
import { TELE_RED } from '../../fx/teleRing'
import type { Enemy, World } from '../world'
import type { Room } from '../../world/levelGen'
import { firstInReach, ANYWHERE } from '../attackReach'
import type { MiniBossBehaviour, MiniBossSpec } from './types'
import { buildArcSpider, poseArcSpider, newSpiderPose, SPIDER_COLORS, spiderCadence, spiderPace, type SpiderPose } from '../../models/miniBoss/arcSpider'
import { figureRig } from '../../models/figureRigs'
import { BALLS, PYLON_R, PYLON_TOP, SpiderVolt, WEBS } from '../../fx/spiderVolt'
import { faceTo, moveBody, distToPlayer, keepInRoom, inRoom, roomBox, teleRing, near, ease, floorLayer, segDist, eyeAt, sprung, type PoseVel } from './kit'
import { aimAt, warned } from '../foresight'
import { PLAYER_R } from '../constants'
import { pushHud } from '../../state/hud'

/**
 * ─── The Arc Spider (Volt) ───────────────────────────────────────────────────
 *
 * A spider drone that keeps to the walls and fights with the floor between
 * them — nothing like the Volt Master's bolt-throwing android. It scuttles
 * round the room's edge, sideways, always facing Flux. Three moves, each
 * with a big wind-up, the coil flaring and the ring over it, the area drawn
 * on the floor before anything hurts:
 *
 *  - PYLONS (red). It rears up on its hind legs, the coil curled under it
 *    (PYLON_TELE), while rings mark where its pylons will land: either side
 *    of Flux, across his path (from half health a third beyond him). The
 *    pylons drop in, the lines between them flicker on the floor for
 *    ARC_WARN — then the lightning is live along them for ARC_LIVE, and
 *    the pylons sink away.
 *  - WEB SPIT (red: out of the rings). It sinks low, fangs wide, the coil pumping
 *    (WEB_TELE), rings on the floor where the blobs will land (on Flux and
 *    beside him); then it spits them in an arc. Each leaves a web for
 *    WEB_LIFE that slows Flux to WEB_SLOW while he stands in it.
 *  - SKITTER DASH (red). Its legs drum the floor (DASH_TELE) while a lane of
 *    rings runs from it along the room's edge past Flux; then it dashes the
 *    lane at DASH_SPEED. Anyone by the wall is in its way.
 *
 * All of it is drawn by `fx/spiderVolt.ts`: the pylons are its own coil, the
 * lightning the Volt Master's, the webs spun thread by thread. In its dash its
 * scythes strike sparks off the floor.
 *
 * Its entrance: it lowers itself from the ceiling on a glowing thread, then
 * rears up crackling (`INTRO_T`; hits TINK off it meanwhile).
 */

export const INTRO_T = 2.6
const INTRO_DROP = 1.3
const INTRO_H = 6
/** The pylons: wind-up (s), the lines' warning and live time (s), their
 *  reach (m), the tick of their hurt (s), how far either side of Flux they land (m). */
export const PYLON_TELE = 1.0
export const ARC_WARN = 0.9
export const ARC_LIVE = 1.3
export const ARC_R = 0.45
const ARC_TICK = 0.35
const PYLON_SPREAD = 3.4
const ARC_Y = 0.55
/** The pylons fall the last of its wind-up (s) and sink away after (s). */
const DROP_S = 0.24
const SINK_S = 0.4
/** The web: wind-up (s), the blobs' flight (s), the splash (m), the web (m, s, × walk). */
export const WEB_TELE = 0.8
export const WEB_FLY = 0.75
const WEB_HIT_R = 1.1
export const WEB_R = 1.6
export const WEB_LIFE = 5
export const WEB_SLOW = 0.45
/** A web is spun in this long (s). */
const SPIN_S = 0.3
/** The dash: wind-up (s), speed (m/s), the lane along the edge (m). */
export const DASH_TELE = 0.75
export const DASH_SPEED = 13
const DASH_MIN = 6
const DASH_PAST = 3.5

type Attack = 'pylons' | 'web' | 'dash'

interface Web { x: number; z: number; t: number; slot: number }
interface Blob { x: number; z: number; sx: number; sz: number; t: number; slot: number }

export interface SpiderMem {
  /** Its sprung pose channels' velocities (`kit.ts` `sprung`). */
  vel: PoseVel
  pose: SpiderPose
  attack: Attack | ''
  /** The pylons' spots this attack, and the lines (pairs of indices). */
  pylons: Array<[number, number]>
  lines: Array<[number, number]>
  ticks: number
  blobs: Blob[]
  webs: Web[]
  /** The dash's path (x, z, …) and how far along it it has run (m). */
  path: number[]
  ran: number
  pathLen: number
  /** Where it heads along the edge (±1), flipped now and then. */
  side: number
  sinceDash: number
  /** Which way it looked a tick ago. */
  yaw: number
  phase2: boolean
  landed: boolean
  /** Its pylons are there; how far they have sunk since (−1: not going). */
  up: boolean
  going: number
  layer: Group | null
  /** Its lightning and webs as they are drawn (made at its entrance; none without a scene). */
  volt: SpiderVolt | null
  drawn: number
}

const fy = (e: Enemy): number => e.floor ?? 0

// ── The room's edge as a loop: a point by its distance round it, and back ──

const edgeBox = (e: Enemy, room: Room) => roomBox(room, e.def.radius + 0.3)

/** The point `t` m round the room's edge (from its x0, z0 corner, clockwise in x then z). */
const edgeAt = (b: [number, number, number, number], t: number): [number, number] => {
  const [x0, z0, x1, z1] = b
  const w = x1 - x0
  const h = z1 - z0
  const per = 2 * (w + h)
  let s = ((t % per) + per) % per
  if (s < w) return [x0 + s, z0]
  s -= w
  if (s < h) return [x1, z0 + s]
  s -= h
  if (s < w) return [x1 - s, z1]
  s -= w
  return [x0, z1 - s]
}

/** How far round the edge the point nearest (x, z) lies. */
const edgeOf = (b: [number, number, number, number], x: number, z: number): number => {
  const [x0, z0, x1, z1] = b
  const w = x1 - x0
  const h = z1 - z0
  const cx = Math.min(x1, Math.max(x0, x))
  const cz = Math.min(z1, Math.max(z0, z))
  // The nearest side.
  const d = [cz - z0, x1 - cx, z1 - cz, cx - x0]
  const k = d.indexOf(Math.min(...d))
  if (k === 0) return cx - x0
  if (k === 1) return w + (cz - z0)
  if (k === 2) return w + h + (x1 - cx)
  return 2 * w + h + (z1 - cz)
}

const perimeter = (b: [number, number, number, number]): number => 2 * (b[2] - b[0] + b[3] - b[1])

/** The shorter way round from a to b (signed m). */
const edgeDelta = (per: number, a: number, b: number): number => {
  let d = (b - a) % per
  if (d > per / 2) d -= per
  if (d < -per / 2) d += per
  return d
}

// ── What it is drawn with ──

/** What it is drawn with; none without a scene round it (the tests). */
const makeVolt = (e: Enemy, m: SpiderMem): SpiderVolt | null => {
  if (!e.root.parent) return null
  m.layer = floorLayer(e, m.layer)
  const v = new SpiderVolt(e.rig)
  m.layer.add(v.root)
  return v
}

const _v = new Vector3()
/** The lens at the end of its coil, where it is drawn. */
const lensOf = (e: Enemy): Vector3 => e.rig.bones.abdomen!.localToWorld(_v.set(0, 0.05, -0.98))

/** How far each move reaches when it starts (m; `sim/attackReach.ts`, #180). */
export const SPIDER_REACH: Record<Attack, number> = {
  // Pylons and webs land round him; the dash runs the room's edge past him.
  pylons: ANYWHERE, web: ANYWHERE, dash: ANYWHERE
}

const pick = (e: Enemy, m: SpiderMem, d: number): Attack | null => {
  // A dash at least every fourth attack: it keeps moving round the room.
  if (m.sinceDash >= 3) return 'dash'
  const r = Math.random()
  let a: Attack = d > 8 ? (r < 0.5 ? 'pylons' : r < 0.8 ? 'web' : 'dash') : r < 0.35 ? 'pylons' : r < 0.7 ? 'web' : 'dash'
  if (a === m.attack && e.step >= 1) a = a === 'pylons' ? 'web' : a === 'web' ? 'dash' : 'pylons'
  return firstInReach(SPIDER_REACH, d, a, 'web', 'pylons', 'dash')
}

/** Start an attack (exported for the boss lab). */
export const beginSpider = (w: World, e: Enemy, m: SpiderMem, a: Attack, room: Room): void => {
  e.step = a === m.attack ? e.step + 1 : 0
  m.sinceDash = a === 'dash' ? 0 : m.sinceDash + 1
  m.attack = a
  e.attack = a
  e.state = 'tele'
  e.st = 0
  e.hitPlayer = false
  m.ticks = 0
  if (m.up) {
    m.going = -1
    m.up = false
    m.volt?.hidePylons()
  }
  // (The web is an area too: no perfect block catches it)
  e.teleRed = true
  const tempo = m.phase2 ? 0.88 : 1
  const px = w.player.x
  const pz = w.player.z
  const dx = px - e.x
  const dz = pz - e.z
  const d = Math.hypot(dx, dz) || 1
  const ux = dx / d
  const uz = dz / d
  if (a === 'pylons') {
    e.teleDur = warned(w, e, PYLON_TELE * tempo)
    // Either side of him, across his path; from half health a third beyond him.
    m.pylons = [
      inRoom(room, px - uz * PYLON_SPREAD, pz + ux * PYLON_SPREAD, 0.9),
      inRoom(room, px + uz * PYLON_SPREAD, pz - ux * PYLON_SPREAD, 0.9)
    ]
    m.lines = [[0, 1]]
    if (m.phase2) {
      m.pylons.push(inRoom(room, px + ux * 3.6, pz + uz * 3.6, 0.9))
      m.lines.push([1, 2], [2, 0])
    }
    for (const [x, z] of m.pylons) w.markers.spawn(x, z, 0.7, e.teleDur + 0.1, e)
    w.sfx('alert', e.x, e.z)
  } else if (a === 'web') {
    e.teleDur = warned(w, e, WEB_TELE * tempo)
    const at = aimAt(w, e, e.teleDur + WEB_FLY)
    // On him, and beside him across his path.
    const n = m.phase2 ? 3 : 2
    m.blobs.length = 0
    for (let k = 0; k < n; k++) {
      const off = k === 0 ? 0 : (k === 1 ? 1 : -1) * 2.6
      const [x, z] = inRoom(room, at.x - uz * off, at.z + ux * off, 0.8)
      m.blobs.push({ x, z, sx: e.x, sz: e.z, t: -1, slot: k })
      w.markers.spawn(x, z, WEB_HIT_R, e.teleDur + WEB_FLY, e)
    }
    w.sfx('trapHiss', e.x, e.z)
  } else {
    e.teleDur = warned(w, e, DASH_TELE * tempo)
    // From where it stands to the edge, then round the edge past him.
    const b = edgeBox(e, room)
    const per = perimeter(b)
    const t0 = edgeOf(b, e.x, e.z)
    const toHim = edgeDelta(per, t0, edgeOf(b, px, pz))
    const dir = toHim >= 0 ? 1 : -1
    const len = Math.min(per * 0.6, Math.max(DASH_MIN, Math.abs(toHim) + DASH_PAST))
    m.path = [e.x, e.z]
    for (let s = 0; s <= len; s += 0.5) m.path.push(...edgeAt(b, t0 + dir * s))
    m.ran = 0
    m.pathLen = 0
    for (let k = 2; k < m.path.length; k += 2) m.pathLen += Math.hypot(m.path[k]! - m.path[k - 2]!, m.path[k + 1]! - m.path[k - 1]!)
    // Its lane, a straight at a time.
    const at = (k: number): [number, number] => [m.path[k]!, m.path[k + 1]!]
    let from = 0
    for (let k = 2; k < m.path.length; k += 2) {
      const [ax, az] = at(k - 2)
      const [bx, bz] = at(k)
      const [cx, cz] = k + 2 < m.path.length ? at(k + 2) : [NaN, NaN]
      const turn = Math.abs((bx - ax) * (cz - bz) - (bz - az) * (cx - bx))
      if (turn < 1e-3) continue
      const [fx, fz] = at(from)
      from = k
      if (Math.hypot(bx - fx, bz - fz) < 0.6) continue
      const run = 0.2 + (k / m.path.length) * (len / DASH_SPEED)
      w.markers.lane(fx, fz, bx, bz, 0.9, e.teleDur + run, e, TELE_RED, { hold: run })
    }
    w.sfx('trapClick', e.x, e.z)
  }
}

/** The pylons where they stand (`down` 0..1: on their way out of the air, `sunk`
 *  0..1: into the floor) and the lines between them: none, the warning, or live. */
const drawPylons = (w: World, e: Enemy, m: SpiderMem, down: number, sunk: number, line: 'none' | 'warn' | 'live'): void => {
  const v = m.volt
  if (!v) return
  const y0 = fy(e)
  v.hidePylons()
  m.pylons.forEach(([x, z], k) => {
    const p = v.pylon(k, x, y0, z, down, sunk)
    // Not drawn while Flux's eye is over its lens (he walked into it).
    if (eyeAt(w, x, z, PYLON_R, y0, y0 + PYLON_TOP)) p.visible = false
  })
  if (line === 'none') return
  m.lines.forEach(([i, j], k) => {
    const [ax, az] = m.pylons[i]!
    const [bx, bz] = m.pylons[j]!
    v.fence(k, ax, az, bx, bz, y0, line === 'live' ? 1 : 0, ARC_R)
  })
}

/** Its attack is over (or broken off): the lines die, the pylons sink away. */
const dropPylons = (w: World, e: Enemy, m: SpiderMem): void => {
  if (!m.up || m.going >= 0) return
  m.going = 0
  drawPylons(w, e, m, 1, 0, 'none')
}
const sinkPylons = (w: World, e: Enemy, m: SpiderMem, dt: number): void => {
  if (m.going < 0) return
  m.going += dt / SINK_S
  if (m.going < 1) return drawPylons(w, e, m, 1, m.going * m.going, 'none')
  m.going = -1
  m.up = false
  m.volt?.hidePylons()
}

/** The blobs in the air and the webs on the floor: they outlive the attack. */
const tickHazards = (w: World, e: Enemy, m: SpiderMem, dt: number): void => {
  const y0 = fy(e)
  let slowed = false
  for (let k = m.webs.length - 1; k >= 0; k--) {
    const wb = m.webs[k]!
    wb.t += dt
    if (wb.t >= WEB_LIFE) {
      m.volt?.hideWeb(wb.slot)
      m.webs.splice(k, 1)
      continue
    }
    m.volt?.web(wb.slot, wb.x, y0, wb.z, WEB_R, Math.min(1, wb.t / SPIN_S), Math.min(1, (WEB_LIFE - wb.t) / 0.7))
    if (!slowed && e.state !== 'dead' && near(w, wb.x, wb.z, WEB_R - PLAYER_R)) slowed = true
  }
  if (slowed) {
    w.slowPlayer?.(WEB_SLOW, 0.15)
    if (Math.random() < dt * 8) w.fx.emit({ x: w.player.x, y: y0 + 0.2, z: w.player.z, vy: 0.6, color: '#bff4ff', size: 0.3, sizeEnd: 0.05, life: 0.5 })
  }
  for (let k = m.blobs.length - 1; k >= 0; k--) {
    const b = m.blobs[k]!
    if (b.t < 0) continue
    b.t += dt
    const f = b.t / WEB_FLY
    if (f < 1) {
      const [x, y, z] = [b.sx + (b.x - b.sx) * f, y0 + 1.1 + 3.2 * f * (1 - f) * 4 * 0.5 - 0.9 * f, b.sz + (b.z - b.sz) * f]
      // (Its last metre comes down through the eye of a Flux who stayed: not drawn there)
      m.volt?.ball(b.slot, eyeAt(w, x, z, 0.25, y - 0.25, y + 0.25) ? null : [x, y, z], b.t * 9 + b.slot)
      if (Math.random() < 0.6) w.fx.emit({ x, y, z, vx: Math.random() - 0.5, vy: Math.random() - 0.5, vz: Math.random() - 0.5, color: '#bff4ff', size: 0.16, sizeEnd: 0.04, life: 0.35 })
      continue
    }
    m.volt?.ball(b.slot, null)
    m.blobs.splice(k, 1)
    w.fx.sparks(b.x, y0 + 0.2, b.z, '#bff4ff', 12, 4, 0.18)
    w.sfx('lob', b.x, b.z)
    if (e.state !== 'dead' && near(w, b.x, b.z, WEB_HIT_R)) {
      w.hitPlayer(e, Math.round(e.dmg * 0.4), { blockable: false, fromX: b.x, fromZ: b.z, kind: 'aoe', lob: true })
    }
    // The web it leaves.
    if (m.webs.length >= WEBS) m.webs.shift()
    let slot = 0
    while (m.webs.some(q => q.slot === slot)) slot++
    m.webs.push({ x: b.x, z: b.z, t: 0, slot })
  }
}

/** A bolt out of its coil into the floor, up to `r` m off. */
const shortOut = (e: Enemy, m: SpiderMem, r: number): void => {
  if (!m.volt) return
  const at = lensOf(e)
  const a = Math.random() * Math.PI * 2
  const d = r * (0.4 + 0.6 * Math.random())
  m.volt.strike(at.x, at.y, at.z, at.x + Math.sin(a) * d, fy(e) + 0.04, at.z + Math.cos(a) * d, fy(e))
}

const FEET = ['foot0L', 'foot0R', 'foot1L', 'foot1R', 'foot2L', 'foot2R'] as const
/** Its scythes strike sparks off the floor it races over, thrown out behind it. */
const scrape = (w: World, e: Enemy, dt: number): void => {
  if (dt <= 0) return
  const [vx, vz] = [(e.x - e.px) / dt, (e.z - e.pz) / dt]
  for (const id of FEET) {
    const f = e.rig.bones[id]
    if (!f || Math.random() > 0.55) continue
    _v.setFromMatrixPosition(f.matrixWorld)
    if (_v.y > fy(e) + 0.16) continue
    for (let k = 0; k < 2; k++) {
      w.fx.emit({
        x: _v.x, y: fy(e) + 0.05, z: _v.z, vx: -vx * 0.3 + (Math.random() - 0.5) * 3, vy: 1.4 + Math.random() * 2.6, vz: -vz * 0.3 + (Math.random() - 0.5) * 3,
        color: Math.random() < 0.6 ? '#ffd98a' : SPIDER_COLORS.coil, size: 0.13, sizeEnd: 0.02, life: 0.25 + Math.random() * 0.25, gravity: 11
      })
    }
  }
}

/** Its feet's phase at most (rad/s). */
const STEP_MAX = 34

const stride = (e: Enemy, m: SpiderMem, dt: number): void => {
  const moved = Math.hypot(e.x - e.px, e.z - e.pz)
  const sp = dt > 0 ? moved / dt : 0
  const p = m.pose
  p.run = ease(p.run, Math.min(1, sp / 3.5), 12, dt)
  // Which way it goes, as it sees it, and how fast it turns: what its feet do
  const turned = Math.atan2(Math.sin(e.yaw - m.yaw), Math.cos(e.yaw - m.yaw))
  m.yaw = e.yaw
  if (dt > 0) {
    const vx = (e.x - e.px) / dt
    const vz = (e.z - e.pz) / dt
    p.vx = ease(p.vx, vx * Math.cos(e.yaw) - vz * Math.sin(e.yaw), 14, dt)
    p.vz = ease(p.vz, vx * Math.sin(e.yaw) + vz * Math.cos(e.yaw), 14, dt)
    p.turn = ease(p.turn, turned / dt, 14, dt)
  }
  p.phase += moved * 4.2
  // (Never so fast that a step is over between two frames)
  const pace = spiderPace(p)
  p.step += Math.min(STEP_MAX, spiderCadence(pace) * pace) * dt
}

export const ARC_SPIDER_AI: MiniBossBehaviour<SpiderMem> = {
  init: () => ({
    pose: newSpiderPose(), vel: {}, attack: '', pylons: [], lines: [], ticks: 0, blobs: [], webs: [], path: [], ran: 0, pathLen: 0, side: 1, sinceDash: 1, yaw: 0,
    phase2: false, landed: false, up: false, going: -1, layer: null, volt: null, drawn: -1
  }),

  dress(_w, e, m) {
    m.volt ??= makeVolt(e, m)
  },

  intro(w, e, m, _room, dt) {
    const p = m.pose
    const y0 = fy(e)
    // Down from the ceiling on its thread…
    const k = Math.min(1, e.st / INTRO_DROP)
    e.y = INTRO_H * (1 - k) * (1 - k * 0.3)
    m.volt ??= makeVolt(e, m)
    if (m.volt) {
      // (It lets go of it once it stands)
      const on = k < 1 ? 1 : Math.max(0, 1 - (e.st - INTRO_DROP) / 0.25)
      const at = lensOf(e)
      m.volt.thread(at.x, at.y, at.z, y0 + INTRO_H + 6, on)
    }
    if (k >= 1 && !m.landed) {
      m.landed = true
      w.shocks.spawn(e.x, y0 + 0.06, e.z, 3, SPIDER_COLORS.coil, 0.5)
      w.sfx('stomp', e.x, e.z)
    }
    faceTo(e, w.player.x, w.player.z, 4, dt)
    // …then it rears up, the coil crackling.
    const rear = e.st > INTRO_DROP + 0.2 && e.st < INTRO_T - 0.3 ? 1 : 0
    if (rear && p.rear < 0.05) w.sfx('thunder', e.x, e.z)
    if (rear && Math.random() < 0.5) w.fx.sparks(e.x, y0 + 1.2, e.z, SPIDER_COLORS.coil, 3, 5, 0.12)
    if (rear && Math.random() < dt * 9) shortOut(e, m, 1.6)
    p.rear = sprung(p.rear, m.vel, 'rear', rear, 8, dt)
    p.heat = ease(p.heat, 1 + rear * 1.3, 6, dt)
    if (e.st >= INTRO_T) {
      e.y = 0
      return true
    }
    return false
  },

  fight(w, e, m, room, dt) {
    const p = m.pose
    const d = distToPlayer(w, e)
    m.volt ??= makeVolt(e, m)
    tickHazards(w, e, m, dt)
    sinkPylons(w, e, m, dt)
    if (!m.phase2 && e.hp < e.maxHp * 0.5) {
      m.phase2 = true
      pushHud({ t: 'flash', color: SPIDER_COLORS.coil, strength: 0.25 })
    }
    let rear = 0
    let crouch = 0
    let spit = 0
    let drum = 0
    let dash = 0
    let heat = 1
    switch (e.state) {
      case 'engage': {
        // Round the edge, sideways, facing him: a quarter of the room away.
        faceTo(e, w.player.x, w.player.z, 5, dt)
        const b = edgeBox(e, room)
        const per = perimeter(b)
        const t = edgeOf(b, e.x, e.z)
        const [ex, ez] = edgeAt(b, t)
        const sp = e.def.speed * (m.phase2 ? 1.2 : 1)
        const off = Math.hypot(ex - e.x, ez - e.z)
        if (off > 0.5) {
          moveBody(w, e, ((ex - e.x) / off) * sp * dt, ((ez - e.z) / off) * sp * dt)
        } else {
          const goal = edgeOf(b, w.player.x, w.player.z) + m.side * per * 0.25
          const dl = edgeDelta(per, t, goal)
          if (Math.abs(dl) > 0.4) {
            const [nx, nz] = edgeAt(b, t + Math.sign(dl) * 0.6)
            const l = Math.hypot(nx - e.x, nz - e.z) || 1
            if (moveBody(w, e, ((nx - e.x) / l) * sp * dt, ((nz - e.z) / l) * sp * dt) < 0.3) m.side = -m.side
          }
          if (Math.random() < dt * 0.2) m.side = -m.side
        }
        e.cd -= dt
        const a = e.cd <= 0 ? pick(e, m, d) : null
        if (a) beginSpider(w, e, m, a, room)
        break
      }
      case 'tele': {
        const k = Math.min(1, e.st / e.teleDur)
        teleRing(e, k, e.teleRed, 1.5)
        heat = 1 + 1.4 * k
        if (m.attack === 'pylons') {
          rear = Math.min(1, k * 1.8)
          faceTo(e, w.player.x, w.player.z, 3, dt)
          // They fall, and stand as the wind-up ends.
          const fall = 1 - (e.teleDur - e.st) / DROP_S
          if (fall > 0) {
            m.up = true
            drawPylons(w, e, m, Math.min(1, fall * fall), 0, 'none')
          }
        } else if (m.attack === 'web') {
          crouch = Math.min(1, k * 1.8)
          faceTo(e, m.blobs[0]!.x, m.blobs[0]!.z, 5, dt)
        } else {
          drum = Math.min(1, k * 2.5)
          faceTo(e, m.path[2]! + (m.path[4]! - m.path[2]!) * 3, m.path[3]! + (m.path[5]! - m.path[3]!) * 3, 6, dt)
        }
        if (e.st >= e.teleDur) {
          e.state = 'act'
          e.st = 0
          e.ring.visible = false
          if (m.attack === 'pylons') {
            const y0 = fy(e)
            for (const [x, z] of m.pylons) {
              w.shocks.spawn(x, y0 + 0.06, z, 1, SPIDER_COLORS.coil, 0.3)
              w.fx.sparks(x, y0 + 0.2, z, SPIDER_COLORS.coil, 10, 5, 0.15)
            }
            // The lines on the floor, for the warning.
            for (const [i, j] of m.lines) {
              const [ax, az] = m.pylons[i]!
              const [bx, bz] = m.pylons[j]!
              w.markers.lane(ax, az, bx, bz, ARC_R + 0.05, ARC_WARN)
            }
            w.sfx('beamIn', e.x, e.z)
          } else if (m.attack === 'web') {
            for (const b of m.blobs) {
              b.t = 0
              b.sx = e.x + Math.sin(e.yaw) * 0.9
              b.sz = e.z + Math.cos(e.yaw) * 0.9
            }
            w.sfx('lob', e.x, e.z)
          } else w.sfx('dash', e.x, e.z)
        }
        break
      }
      case 'act': {
        if (m.attack === 'pylons') {
          rear = Math.max(0, 1 - e.st * 3)
          heat = 2
          const live = e.st >= ARC_WARN
          m.up = true
          drawPylons(w, e, m, 1, 0, live ? 'live' : 'warn')
          if (live) {
            if (m.ticks === 0) {
              w.sfx('thunder', e.x, e.z)
              // Out of its coil into each of them: now they burn.
              if (m.volt) {
                const at = lensOf(e)
                for (const [x, z] of m.pylons) m.volt.strike(at.x, at.y, at.z, x, fy(e) + PYLON_TOP - 0.1, z, fy(e))
              }
            }
            const tick = Math.floor((e.st - ARC_WARN) / ARC_TICK)
            const y0 = fy(e)
            for (const [i, j] of m.lines) {
              const [ax, az] = m.pylons[i]!
              const [bx, bz] = m.pylons[j]!
              const f = Math.random()
              if (Math.random() < 0.6) w.fx.sparks(ax + (bx - ax) * f, y0 + ARC_Y, az + (bz - az) * f, SPIDER_COLORS.coil, 2, 3, 0.1)
            }
            if (tick >= m.ticks) {
              m.ticks = tick + 1
              const hit = m.lines.some(([i, j]) => segDist(w.player.x, w.player.z, m.pylons[i]![0], m.pylons[i]![1], m.pylons[j]![0], m.pylons[j]![1]) < ARC_R + PLAYER_R)
              if (hit) w.hitPlayer(e, Math.round(e.dmg * 0.5), { blockable: false, fromX: e.x, fromZ: e.z, kind: 'aoe' })
            }
          }
          if (e.st >= ARC_WARN + ARC_LIVE) {
            dropPylons(w, e, m)
            e.state = 'recover'
            e.st = 0
          }
        } else if (m.attack === 'web') {
          spit = Math.max(0, 1 - e.st * 2.5)
          crouch = Math.max(0, 0.5 - e.st)
          heat = 1.8
          if (e.st >= 0.5) { e.state = 'recover'; e.st = 0 }
        } else {
          dash = 1
          heat = 2
          // Along its lane at full tilt.
          m.ran += DASH_SPEED * dt
          let acc = 0
          let tx = m.path[m.path.length - 2]!
          let tz = m.path[m.path.length - 1]!
          for (let k = 2; k < m.path.length; k += 2) {
            const seg = Math.hypot(m.path[k]! - m.path[k - 2]!, m.path[k + 1]! - m.path[k - 1]!)
            if (acc + seg >= m.ran) {
              const f = seg > 1e-6 ? (m.ran - acc) / seg : 1
              tx = m.path[k - 2]! + (m.path[k]! - m.path[k - 2]!) * f
              tz = m.path[k - 1]! + (m.path[k + 1]! - m.path[k - 1]!) * f
              break
            }
            acc += seg
          }
          const mx = tx - e.x
          const mz = tz - e.z
          const ml = Math.hypot(mx, mz)
          if (ml > 1e-4) faceTo(e, tx, tz, 14, dt)
          const frac = moveBody(w, e, mx, mz)
          scrape(w, e, dt)
          if (!e.hitPlayer && distToPlayer(w, e) < e.def.radius + PLAYER_R + 0.2) {
            e.hitPlayer = true
            // A perfect block stops the dash cold: the parry stuns it (#172).
            if (w.hitPlayer(e, Math.round(e.dmg * 1.1), { blockable: false, parryable: true, fromX: e.x, fromZ: e.z, kind: 'melee' }) === 'parry') break
          }
          if (m.ran >= m.pathLen || (frac < 0.3 && ml > 0.05 && e.st > 0.1)) { e.state = 'recover'; e.st = 0 }
        }
        break
      }
      case 'recover': {
        // A shiver of its legs, the coil dimmed: its opening.
        faceTo(e, w.player.x, w.player.z, 3, dt)
        heat = 0.7
        if (e.st > (m.phase2 ? 0.7 : 0.95)) {
          e.state = 'engage'
          e.st = 0
          e.cd = e.def.cooldown * (m.phase2 ? 0.75 : 1) * (0.8 + Math.random() * 0.4)
        }
        break
      }
    }
    keepInRoom(e, room)
    stride(e, m, dt)
    p.rear = sprung(p.rear, m.vel, 'rear', rear, 10, dt)
    p.crouch = sprung(p.crouch, m.vel, 'crouch', crouch, 12, dt)
    p.spit = sprung(p.spit, m.vel, 'spit', spit, 14, dt)
    p.drum = sprung(p.drum, m.vel, 'drum', drum, 12, dt)
    p.dash = sprung(p.dash, m.vel, 'dash', dash, 14, dt)
    p.heat = ease(p.heat, heat, 8, dt)
  },

  dying(w, e, m, dt) {
    const p = m.pose
    tickHazards(w, e, m, dt)
    sinkPylons(w, e, m, dt)
    p.dying = Math.min(1, e.deathT / 1.1)
    p.rear = sprung(p.rear, m.vel, 'rear', 0, 8, dt)
    p.crouch = sprung(p.crouch, m.vel, 'crouch', 0, 8, dt)
    p.drum = sprung(p.drum, m.vel, 'drum', 0, 8, dt)
    p.dash = sprung(p.dash, m.vel, 'dash', 0, 8, dt)
    p.heat = ease(p.heat, 2.4, 6, dt)
    // Its coil shorts out in bursts.
    if (Math.random() < dt * 16) {
      const a = Math.random() * Math.PI * 2
      w.fx.orbBurst(e.x + Math.sin(a) * 0.7, fy(e) + 0.7 + Math.random() * 0.6, e.z + Math.cos(a) * 0.7, SPIDER_COLORS.coil, 0.7)
      shortOut(e, m, 2.2)
      w.shake(0.08)
    }
  },

  pose(e, m, time) {
    const dt = m.drawn < 0 ? 0 : Math.max(0, Math.min(0.1, time - m.drawn))
    m.drawn = time
    m.pose.time = time
    poseArcSpider(e.rig, m.pose)
    m.volt?.update(dt)
  },

  reeling(w, e, m, dt) {
    sinkPylons(w, e, m, dt)
  },

  clear(w, e, m) {
    dropPylons(w, e, m)
    // A blob still in the air when it is stunned falls short: none lands.
    m.blobs.length = 0
    for (let k = 0; k < BALLS; k++) m.volt?.ball(k, null)
    if (e.state === 'dead') {
      for (const wb of m.webs) m.volt?.hideWeb(wb.slot)
      m.webs.length = 0
    }
  }
}

export const ARC_SPIDER: MiniBossSpec<SpiderMem> = {
  id: 'arcSpider',
  sector: 'volt',
  nameKey: 'miniboss.arcSpider',
  reach: SPIDER_REACH,
  def: {
    kind: 'miniboss', hp: 460, dmg: 16, speed: 4.2, radius: 1.3, hitR: 1.35, aimY: 1.1, fly: 0,
    aggro: 30, range: [4, 10], xp: 165, bolts: [26, 38], cooldown: 1.125, tele: PYLON_TELE, unblockable: true, armor: 1,
    // The coil's glowing tail end.
    weak: { part: 'tail', up: 1.15, fwd: -1.45, side: 0, r: 0.4 },
    color: SPIDER_COLORS.coil
  },
  build: () => figureRig('arcSpider') ?? buildArcSpider(),
  behaviour: ARC_SPIDER_AI
}
