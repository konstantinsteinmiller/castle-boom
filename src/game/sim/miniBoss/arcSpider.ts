import { Quaternion, Vector3, type Group } from 'three'
import { TELE_ORANGE, TELE_RED } from '../../fx/teleRing'
import type { Enemy, World } from '../world'
import { roofAt, type Room } from '../../world/levelGen'
import { firstInReach, ANYWHERE } from '../attackReach'
import type { MiniBossBehaviour, MiniBossSpec } from './types'
import { buildArcSpider, poseArcSpider, newSpiderPose, SPIDER_COLORS, spiderCadence, spiderPace, type SpiderPose } from '../../models/miniBoss/arcSpider'
import { figureRig } from '../../models/figureRigs'
import { BALLS, PYLON_R, PYLON_TOP, SpiderVolt, THREADS, WEBS } from '../../fx/spiderVolt'
import { faceTo, moveBody, carryBody, distToPlayer, keepInRoom, inRoom, roomBox, teleRing, near, ease, floorLayer, segDist, eyeAt, runIn, sprung, toPillar, type PoseVel } from './kit'
import { aimAt, aimYaw, warned } from '../foresight'
import { hasLineOfSight } from '../../world/nav'
import { PLAYER_R, chill } from '../constants'
import { pushHud } from '../../state/hud'
import { createEnemy } from '../enemies'
import { hallOf, layWay, OFF, restSpot, standing, stepWay, upOf, type Hall, type Spot, type Way } from './spiderWalls'

/**
 * ─── The Arc Spider (Volt) ───────────────────────────────────────────────────
 *
 * A spider drone that keeps to the walls and fights with the floor between
 * them — nothing like the Volt Master's bolt-throwing android. It scuttles
 * round the room's edge, sideways, always facing Flux. Five moves, each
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
 *  - REEL (orange: block it, #253). It sinks low, a lane before it (REEL_TELE),
 *    and shoots its thread down it: caught, Flux is hauled in to its fangs
 *    (REEL_HAUL: a second chance for the shield, or a slide) and bitten. A
 *    shield cuts the thread; the pillar stops it.
 *  - UP THE WALLS (owner, 2026-12-28). Its hall has walls three times as high as
 *    any other and a ceiling (`world/spiderHall.ts`). Hurt a little, it races up a
 *    wall and hides under the roof, out of reach of his blade and his shield:
 *    from there it only shoots, bolts into red rings and webs, REST_SHOTS a time,
 *    then scuttles on to another place. Up there nothing stuns it, and it does
 *    not come down by itself: it has to lose HANG_FALL of its health. Then it
 *    drops out of the roof and lies there, stunned for HANG_STUN.
 *  - BROOD (harmless itself). Up the wall again, but only to let two or three
 *    little crawlers down on glowing threads (each can be shot on its way), then
 *    it walks down by another wall.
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

/** The reel: its wind-up (s), how far the thread flies (m) and how fast (m/s),
 *  half its lane's width (m), its sting; then the haul (s, m/s), and the bite (of its damage). */
export const REEL_TELE = 0.95
export const REEL_R = 13
const REEL_V = 30
const REEL_HALF = 0.4
const REEL_STING = 0.2
export const REEL_HAUL = 0.8
const REEL_PULL = 10
const REEL_BITE = 1.25
/** Up the walls: from this share of its health on, its wind-up (s), how fast it
 *  runs up there (m/s), the share of its health that brings it down, the stun then (s),
 *  and how many attacks on the floor lie between two climbs at least. */
export const HANG_AT = 0.85
export const HANG_TELE = 0.85
export const HANG_V = 11
export const HANG_FALL = 0.2
export const HANG_STUN = 3
export const HANG_REST = 4
/** (Not for its last bit of health: nobody ends the fight looking for it) */
const HANG_LAST = 0.12
/** At a place up there: before its first shot (s), what it shoots, between two (s), before it moves on (s). */
const REST_FIRST = 0.45
export const REST_SHOTS = 2
const REST_EVERY = 1.55
const REST_ON = 0.35
/** The bolts: their rings' warning (s), how many in each volley, their reach (m) and hurt (of its damage). */
export const HANG_WARN = 0.95
const HANG_BOLTS: readonly [number, number] = [3, 4]
export const HANG_BOLT_R = 1.35
const HANG_BOLT_DMG = 0.6
/** The dust its fall throws up (m; it hurts nobody). */
const FALL_R = 2.9
/** It falls this fast at the floor (m/s²: how quickly it gets there). */
const FALL_G = 42
/** The brood: how many come down (from half health one more), how many live at once, how fast
 *  they are let down (m/s), and how many attacks lie between two broods. */
export const BROOD = 2
export const BROOD_MAX = 4
const BROOD_V = 6
/** (It never waits for them longer than this, s) */
const BROOD_WAIT = 4
export const BROOD_REST = 5
const BROOD_COLORS = { main: '#3a4666', deep: '#1b2032', accent: SPIDER_COLORS.coil, eye: SPIDER_COLORS.eye, metal: SPIDER_COLORS.copper }

type Attack = 'pylons' | 'web' | 'dash' | 'reel' | 'hang' | 'brood'

interface Web { x: number; z: number; t: number; slot: number }
interface Blob { x: number; z: number; sx: number; sz: number; sy: number; t: number; slot: number }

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
  /** The reel: its lane (unit, m), what it is at, how far the thread is out (m), Flux on it (it has flown). */
  reel: { ax: number; az: number; len: number; at: 'shoot' | 'haul' | 'bite'; out: number }
  /** Up its walls: what it is at (`no`: on the floor), the places it has been to,
   *  the shots there, the time there (s), its health as it went up, its fall's speed. */
  hang: { at: 'no' | 'run' | 'rest' | 'fall'; n: number; shots: number; t: number; hp: number; v: number }
  hall: Hall | null
  way: Way | null
  /** Where it stands up there, and how (`q`: as the world sees it). */
  spot: Spot
  q: Quaternion
  up: Vector3
  /** The web it is about to spit from up there (s left; −1: none). */
  spit: number
  brood: Enemy[]
  bolts: Array<{ x: number; z: number; t: number }>
  sinceHang: number
  sinceReel: number
  sinceBrood: number
  /** Attacks since the last web, and since the last pylons. */
  ago: { web: number; pylons: number }
  hung: boolean
  /** Which way it looked a tick ago. */
  yaw: number
  phase2: boolean
  landed: boolean
  /** Its pylons are there; how far they have sunk since (−1: not going). */
  stands: boolean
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
  pylons: ANYWHERE, web: ANYWHERE, dash: ANYWHERE,
  // The thread's length; from its walls it shoots anywhere, and its brood finds him.
  reel: REEL_R, hang: ANYWHERE, brood: ANYWHERE
}

const broodUp = (m: SpiderMem): number => m.brood.reduce((n, o) => n + (o.state !== 'dead' && o.hp > 0 ? 1 : 0), 0)

const pick = (e: Enemy, m: SpiderMem, d: number): Attack | null => {
  // Hurt, it takes to its walls: at once, then every so often
  if (e.hp < e.maxHp * HANG_AT && e.hp > e.maxHp * HANG_LAST && (!m.hung || m.sinceHang >= HANG_REST)) return 'hang'
  if (m.sinceBrood >= BROOD_REST && m.sinceHang >= 1 && broodUp(m) <= 1) return 'brood'
  // A dash at least every fourth attack: it keeps moving round the room.
  if (m.sinceDash >= 3) return 'dash'
  if (d > 3 && d < REEL_R - 1 && (m.sinceReel >= 4 || (m.sinceReel >= 1 && Math.random() < 0.3))) return 'reel'
  // Nothing it can do is left out for long
  for (const a of ['web', 'pylons'] as const) if (m.ago[a] >= 5) return a
  const r = Math.random()
  let a: Attack = d > 8 ? (r < 0.5 ? 'pylons' : r < 0.8 ? 'web' : 'dash') : r < 0.35 ? 'pylons' : r < 0.7 ? 'web' : 'dash'
  if (a === m.attack && e.step >= 1) a = a === 'pylons' ? 'web' : a === 'web' ? 'dash' : 'pylons'
  return firstInReach(SPIDER_REACH, d, a, 'web', 'pylons', 'dash')
}

/** Start an attack (exported for the boss lab). */
export const beginSpider = (w: World, e: Enemy, m: SpiderMem, a: Attack, room: Room): void => {
  e.step = a === m.attack ? e.step + 1 : 0
  m.sinceDash = a === 'dash' ? 0 : m.sinceDash + 1
  m.sinceHang = a === 'hang' ? 0 : m.sinceHang + 1
  m.ago.web = a === 'web' ? 0 : m.ago.web + 1
  m.ago.pylons = a === 'pylons' ? 0 : m.ago.pylons + 1
  m.sinceReel = a === 'reel' ? 0 : m.sinceReel + 1
  m.sinceBrood = a === 'brood' ? 0 : m.sinceBrood + 1
  m.attack = a
  e.attack = a
  e.state = 'tele'
  e.st = 0
  e.hitPlayer = false
  m.ticks = 0
  if (m.stands) {
    m.going = -1
    m.stands = false
    m.volt?.hidePylons()
  }
  // (The web is an area too: no perfect block catches it)
  e.teleRed = a !== 'reel' && a !== 'hang' && a !== 'brood'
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
      m.blobs.push({ x, z, sx: e.x, sz: e.z, sy: 1.1, t: -1, slot: k })
      w.markers.spawn(x, z, WEB_HIT_R, e.teleDur + WEB_FLY, e)
    }
    w.sfx('trapHiss', e.x, e.z)
  } else if (a === 'reel') {
    e.teleDur = warned(w, e, REEL_TELE * tempo)
    const yaw = aimYaw(w, e, (e.teleDur + d / REEL_V) * 0.6)
    const [ax, az] = [Math.sin(yaw), Math.cos(yaw)]
    // To the wall, or the pillar on its way
    const len = Math.max(1.6, Math.min(runIn(room, e.x, e.z, ax, az, REEL_R, 0.3), toPillar(w.map, e.x, e.z, ax, az, 0).t))
    m.reel = { ax, az, len, at: 'shoot', out: 0 }
    const hold = len / REEL_V
    w.markers.lane(e.x + ax, e.z + az, e.x + ax * len, e.z + az * len, REEL_HALF + 0.1, e.teleDur + hold, e, TELE_ORANGE, { kind: 'block', hold })
    w.sfx('trapHiss', e.x, e.z)
  } else if (a === 'hang' || a === 'brood') {
    e.teleDur = warned(w, e, HANG_TELE)
    if (a === 'hang') m.hung = true
    m.hang = { at: 'no', n: 0, shots: 0, t: 0, hp: e.hp, v: 0 }
    pushHud({ t: 'flash', color: SPIDER_COLORS.coil, strength: 0.3 })
    w.sfx('charge2', e.x, e.z)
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
  if (!m.stands || m.going >= 0) return
  m.going = 0
  drawPylons(w, e, m, 1, 0, 'none')
}
const sinkPylons = (w: World, e: Enemy, m: SpiderMem, dt: number): void => {
  if (m.going < 0) return
  m.going += dt / SINK_S
  if (m.going < 1) return drawPylons(w, e, m, 1, m.going * m.going, 'none')
  m.going = -1
  m.stands = false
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
      const [x, y, z] = [b.sx + (b.x - b.sx) * f, y0 + b.sy + (0.2 - b.sy) * f + (b.sy > 2 ? 2 : 6.4) * f * (1 - f), b.sz + (b.z - b.sz) * f]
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

/** Rings under him and round him: a bolt comes down into each. */
const callBolts = (w: World, e: Enemy, m: SpiderMem, room: Room): void => {
  const at = aimAt(w, e, HANG_WARN * 0.8)
  const n = HANG_BOLTS[e.hp < e.maxHp / 3 ? 1 : 0]
  const turn = Math.random() * Math.PI * 2
  for (let k = 0; k < n; k++) {
    const a = turn + (k / Math.max(1, n - 1)) * Math.PI * 2
    const r = k === 0 ? 0 : 3.1 + Math.random() * 0.8
    const [x, z] = inRoom(room, at.x + Math.sin(a) * r, at.z + Math.cos(a) * r, 0.9)
    m.bolts.push({ x, z, t: HANG_WARN })
    w.markers.spawn(x, z, HANG_BOLT_R, HANG_WARN, e)
  }
  w.sfx('trapClick', e.x, e.z)
}

/** The bolts as their rings are full. */
const tickBolts = (w: World, e: Enemy, m: SpiderMem, dt: number): void => {
  const y0 = fy(e)
  let struck = false
  for (let k = m.bolts.length - 1; k >= 0; k--) {
    const b = m.bolts[k]!
    if ((b.t -= dt) > 0) continue
    m.bolts.splice(k, 1)
    if (m.volt) {
      const at = lensOf(e)
      m.volt.strike(at.x, at.y, at.z, b.x, y0 + 0.05, b.z, y0)
    }
    w.shocks.spawn(b.x, y0 + 0.06, b.z, HANG_BOLT_R, SPIDER_COLORS.coil, 0.35)
    w.fx.sparks(b.x, y0 + 0.25, b.z, '#e8fbff', 14, 7, 0.18)
    w.fx.orbBurst(b.x, y0 + 0.4, b.z, SPIDER_COLORS.coil, 0.6)
    if (!struck) { w.sfx('thunder', b.x, b.z); w.shake(0.22) }
    struck = true
    if (near(w, b.x, b.z, HANG_BOLT_R)) w.hitPlayer(e, Math.round(e.dmg * HANG_BOLT_DMG), { blockable: false, fromX: b.x, fromZ: b.z, kind: 'aoe', lob: true })
  }
}

/** Its thread out along the floor, `s` m of it (or on to where Flux hangs on it). */
const drawReel = (w: World, e: Enemy, m: SpiderMem, s: number, live: number): void => {
  if (!m.volt) return
  const q = m.reel
  const y = fy(e) + 0.95
  const [x, z] = [e.x + Math.sin(e.yaw) * 1.3, e.z + Math.cos(e.yaw) * 1.3]
  if (q.at === 'shoot') return m.volt.cord(x, y, z, e.x + q.ax * s, y, e.z + q.az * s, s > 1.4 ? 1 : 0, live)
  // (It ends before his chest, not in his eye)
  const [dx, dz] = [x - w.player.x, z - w.player.z]
  const d = Math.hypot(dx, dz) || 1
  m.volt.cord(x, y, z, w.player.x + (dx / d) * 0.7, y - 0.05, w.player.z + (dz / d) * 0.7, d > 1 ? 1 : 0, live)
}

/** Whatever it had on its thread is loose, and it is on no thread itself. */
const letGo = (m: SpiderMem): void => {
  m.bolts.length = 0
  m.hang.at = 'no'
  m.way = null
  m.spit = -1
  m.volt?.cord(0, 0, 0, 0, 0, 0, 0)
}

/** It turns to stand with `up` over it, its head along `fwd`. */
const _q = new Quaternion()
const _f = new Vector3()
const _u = new Vector3()
const _at = new Vector3()
/** Never faster than this (rad/s). */
const TURN = 14
const turnTo = (m: SpiderMem, up: Vector3, fwd: Vector3, rate: number, dt: number): void => {
  const far = m.q.angleTo(standing(_q, up, fwd))
  if (far > 1e-4) m.q.rotateTowards(_q, Math.min(far * Math.min(1, rate * dt), TURN * dt))
  m.up.copy(up)
}
/** On its feet on the floor again, the way it faces. */
const upright = (e: Enemy, m: SpiderMem, rate: number, dt: number): void => {
  turnTo(m, _u.set(0, 1, 0), _f.set(Math.sin(e.yaw), 0, Math.cos(e.yaw)), rate, dt)
}
const flat = (e: Enemy, m: SpiderMem): boolean => {
  _u.set(0, 1, 0).applyQuaternion(m.q)
  return e.y <= 0 && _u.y > 0.9998
}

/** Its weak spot goes with it (`data/weakspots.ts`). */
const turnSpot = (e: Enemy, m: SpiderMem): void => {
  if (flat(e, m)) { e.mo.spot = null; return }
  const k = ARC_SPIDER.def.weak
  _f.set(k.side, k.up - OFF, k.fwd).applyQuaternion(m.q)
  const s = (e.mo.spot ??= { x: 0, y: 0, z: 0 })
  s.x = _f.x
  s.y = _f.y + OFF
  s.z = _f.z
}

/** Its hall, once it is in it. */
const hallIn = (w: World, e: Enemy, m: SpiderMem, room: Room): Hall => (m.hall ??= hallOf(room, fy(e), roofAt(w.map, e.x, e.z)))

/** Off to `to`: over the floor, up a wall, along the ceiling. */
const setOff = (w: World, e: Enemy, m: SpiderMem, h: Hall, to: Spot): void => {
  m.way = layWay(h, w.map, m.spot, to, w.player.x, w.player.z)
  m.spot = to
  m.hang.at = 'run'
  m.hang.t = 0
  w.sfx('dash', e.x, e.z)
}

/** What it shoots from up there: bolts, or a web when few lie about. */
const shootDown = (w: World, e: Enemy, m: SpiderMem, room: Room): void => {
  if (m.hang.shots === 1 || m.webs.length > 2 || m.blobs.length) return callBolts(w, e, m, room)
  const at = aimAt(w, e, WEB_TELE + WEB_FLY)
  const turn = Math.random() * Math.PI * 2
  for (let k = 0; k < (m.phase2 ? 3 : 2); k++) {
    const r = k === 0 ? 0 : 3
    const [x, z] = inRoom(room, at.x + Math.sin(turn + k * Math.PI) * r, at.z + Math.cos(turn + k * Math.PI) * r, 0.8)
    m.blobs.push({ x, z, sx: e.x, sz: e.z, sy: e.y + OFF, t: -1, slot: k })
    w.markers.spawn(x, z, WEB_HIT_R, WEB_TELE + WEB_FLY, e)
  }
  m.spit = WEB_TELE
  w.sfx('trapHiss', e.x, e.z)
}

/** Two or three crawlers down round Flux, on threads out of its coil. */
const letDown = (w: World, e: Enemy, m: SpiderMem, room: Room): void => {
  m.brood = m.brood.filter(o => o.state !== 'dead' && o.hp > 0)
  if (!w.addEnemy) return
  const n = Math.min(BROOD + (m.phase2 ? 1 : 0), BROOD_MAX - m.brood.length)
  const turn = Math.random() * Math.PI * 2
  for (let k = 0; k < n; k++) {
    const a = turn + (k / n) * Math.PI * 2
    let [x, z] = inRoom(room, w.player.x + Math.sin(a) * 4, w.player.z + Math.cos(a) * 4, 0.9)
    for (const p of w.map.pillars) {
      const [dx, dz] = [x - p.x, z - p.z]
      const d = Math.hypot(dx, dz) || 1
      if (d < p.r + 0.6) { x = p.x + (dx / d) * (p.r + 0.7); z = p.z + (dz / d) * (p.r + 0.7) }
    }
    const o = createEnemy('mite', e.level, x, z, e.room, { colors: BROOD_COLORS })
    o.floor = e.floor
    o.optional = true
    o.rebuilt = true
    o.awake = true
    o.yaw = Math.atan2(w.player.x - x, w.player.z - z)
    // Out from under it, down to its place
    o.x = o.px = o.sx = e.x + (x - e.x) * 0.15
    o.z = o.pz = o.sz = e.z + (z - e.z) * 0.15
    o.hopY = o.y = o.py = Math.max(0.6, e.y - 0.2)
    o.hopT = Math.max(0.9, o.hopY / BROOD_V)
    o.tx = x
    o.tz = z
    o.attack = 'hop'
    o.state = 'act'
    o.st = 0
    m.brood.push(o)
    w.addEnemy(o)
  }
  w.sfx('droneArrive', e.x, e.z)
}

/** The threads they hang on, until they are down; and where its bolts will come
 *  down, a thin line to each from its coil: he looks up at it, not at the rings round his feet. */
const drawBrood = (e: Enemy, m: SpiderMem): void => {
  if (!m.volt) return
  let k = 0
  for (const o of m.brood) {
    if (k >= THREADS || o.state !== 'act' || !o.hopT || o.hp <= 0) continue
    const at = lensOf(e)
    m.volt.dangle(k++, at.x, at.y, at.z, o.x, fy(o) + o.y + 0.35, o.z, 1)
  }
  if (m.hang.at === 'rest') {
    for (const b of m.bolts) {
      if (k >= THREADS) break
      const at = lensOf(e)
      const near = 1 - b.t / HANG_WARN
      m.volt.dangle(k++, at.x, at.y, at.z, b.x, fy(e) + 0.05, b.z, 0.12 + 0.5 * near * near)
    }
  }
  for (; k < THREADS; k++) m.volt.dangle(k, 0, 0, 0, 0, 0, 0, 0)
}

/** They go out with it. */
const dropBrood = (w: World, m: SpiderMem): void => {
  for (const o of m.brood) {
    if (o.state === 'dead') continue
    o.hp = 0
    o.state = 'dead'
    o.deathT = 0
    o.ring.visible = false
    w.fx.orbBurst(o.x, fy(o) + o.y + 0.2, o.z, SPIDER_COLORS.coil, 0.5)
  }
  m.brood.length = 0
}

/** A tick up there: on its way, or at its place, shooting. */
const climb = (w: World, e: Enemy, m: SpiderMem, room: Room, dt: number): { crouch: number; spit: number; heat: number } => {
  const h = m.hang
  const hall = hallIn(w, e, m, room)
  h.t += dt
  faceTo(e, w.player.x, w.player.z, 4, dt)
  if (h.at === 'run' && m.way) {
    const there = stepWay(m.way, Math.min(HANG_V, 3 + h.t * 26) * dt * chill(e), _at, _u, _f)
    e.x = _at.x
    e.y = Math.max(0, _at.y - OFF)
    e.z = _at.z
    turnTo(m, _u, _f, 13, dt)
    if (Math.random() < 0.5) scratch(w, e, m)
    if (there) {
      m.way = null
      h.t = 0
      if (m.spot.on === 'floor') {
        e.y = 0
        h.at = 'no'
        e.state = 'recover'
        e.st = 0
      } else {
        h.at = 'rest'
        h.shots = 0
        w.sfx('trapClick', e.x, e.z)
      }
    }
    return { crouch: 0, spit: 0, heat: 1.3 }
  }
  // At its place, its head toward him
  upOf(m.spot.on, _u)
  _f.set(w.player.x - e.x, (w.player.y ?? 0) + 1 - (fy(e) + e.y + OFF), w.player.z - e.z)
  turnTo(m, _u, _f, 6, dt)
  if (m.attack === 'brood') {
    if (h.shots === 0 && h.t > REST_FIRST) {
      h.shots = 1
      letDown(w, e, m, room)
    }
    // They are down (or shot): down it comes itself, away from him
    if (h.shots && h.t > REST_FIRST + 0.5 && (h.t > BROOD_WAIT || !m.brood.some(o => o.hopT && o.state === 'act'))) {
      const [x, z] = inRoom(room, 2 * (hall.box[0] + hall.box[2]) / 2 - w.player.x, hall.box[1] + hall.box[3] - w.player.z, e.def.radius + 0.4)
      setOff(w, e, m, hall, { x, y: OFF, z, on: 'floor' })
    }
    return { crouch: h.shots ? 0.3 : 0.9, spit: 0, heat: 2 }
  }
  if (h.shots < REST_SHOTS && h.t > REST_FIRST + h.shots * REST_EVERY) {
    h.shots++
    shootDown(w, e, m, room)
  }
  if (h.shots >= REST_SHOTS && !m.bolts.length && m.spit < 0 && h.t > REST_FIRST + (REST_SHOTS - 1) * REST_EVERY + HANG_WARN + REST_ON) {
    h.n++
    setOff(w, e, m, hall, restSpot(hall, w.map, m.spot, w.player.x, w.player.z, h.n))
  }
  const near = m.bolts.some(b => b.t < 0.4)
  return { crouch: m.spit >= 0 ? 1 : near ? 0.6 : 0, spit: near ? 0.7 : 0, heat: near || m.spit >= 0 ? 2.6 : 1.6 }
}

/** Down to the floor, however it came to let go; true as it lands. */
const fall = (w: World, e: Enemy, m: SpiderMem, dt: number): boolean => {
  if (e.y <= 0) return false
  m.hang.v += FALL_G * dt
  e.y = Math.max(0, e.y - m.hang.v * dt)
  // (Beside the pillar, never on it)
  for (const p of w.map.pillars) {
    const [dx, dz] = [e.x - p.x, e.z - p.z]
    const d = Math.hypot(dx, dz) || 1
    const far = p.r + e.def.radius + 0.1
    if (p.gone || d >= far) continue
    const go = e.y > 0 ? Math.min(far - d, 7 * dt) : far - d
    e.x += (dx / d) * go
    e.z += (dz / d) * go
  }
  if (e.y > 0) return false
  m.hang.v = 0
  const y0 = fy(e)
  w.shocks.spawn(e.x, y0 + 0.06, e.z, FALL_R, SPIDER_COLORS.coil, 0.5)
  w.fx.sparks(e.x, y0 + 0.3, e.z, SPIDER_COLORS.coil, 26, 8, 0.2)
  w.fx.orbBurst(e.x, y0 + 0.6, e.z, SPIDER_COLORS.coil, 1)
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * Math.PI * 2
    w.fx.emit({ x: e.x + Math.sin(a), y: y0 + 0.12, z: e.z + Math.cos(a), vx: Math.sin(a) * 5, vy: 0.8, vz: Math.cos(a) * 5, color: '#9fb4c8', size: 0.35, sizeEnd: 0.8, life: 0.5, drag: 3 })
  }
  w.shake(0.5)
  w.sfx('stomp', e.x, e.z)
  return true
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

/** …and off a wall it runs up. */
const scratch = (w: World, e: Enemy, m: SpiderMem): void => {
  const f = e.rig.bones[FEET[Math.floor(Math.random() * FEET.length)]!]
  if (!f || !m.volt) return
  _v.setFromMatrixPosition(f.matrixWorld)
  const k = (): number => (Math.random() - 0.5) * 2
  w.fx.emit({
    x: _v.x, y: _v.y, z: _v.z, vx: m.up.x * 2 + k(), vy: m.up.y * 2 + k(), vz: m.up.z * 2 + k(),
    color: Math.random() < 0.6 ? '#ffd98a' : SPIDER_COLORS.coil, size: 0.13, sizeEnd: 0.02, life: 0.3 + Math.random() * 0.25, gravity: 11
  })
}

/** Its feet's phase at most (rad/s). */
const STEP_MAX = 34

const stride = (e: Enemy, m: SpiderMem, dt: number): void => {
  const moved = Math.hypot(e.x - e.px, e.y - e.py, e.z - e.pz)
  const sp = dt > 0 ? moved / dt : 0
  const p = m.pose
  p.run = ease(p.run, Math.min(1, sp / 3.5), 12, dt)
  // Which way it goes, as it sees it, and how fast it turns: what its feet do
  const turned = Math.atan2(Math.sin(e.yaw - m.yaw), Math.cos(e.yaw - m.yaw))
  m.yaw = e.yaw
  if (dt > 0) {
    // (Up a wall: along it)
    _v.set((e.x - e.px) / dt, m.way ? (e.y - e.py) / dt : 0, (e.z - e.pz) / dt).applyQuaternion(_q.copy(m.q).invert())
    p.vx = ease(p.vx, _v.x, 14, dt)
    p.vz = ease(p.vz, _v.z, 14, dt)
    p.turn = ease(p.turn, m.hang.at === 'no' ? turned / dt : 0, 14, dt)
  }
  p.phase += moved * 4.2
  // (Never so fast that a step is over between two frames)
  const pace = spiderPace(p)
  p.step += Math.min(STEP_MAX, spiderCadence(pace) * pace) * dt
}

export const ARC_SPIDER_AI: MiniBossBehaviour<SpiderMem> = {
  init: () => ({
    pose: newSpiderPose(), vel: {}, attack: '', pylons: [], lines: [], ticks: 0, blobs: [], webs: [], path: [], ran: 0, pathLen: 0, side: 1, sinceDash: 1, yaw: 0,
    reel: { ax: 0, az: 1, len: 0, at: 'shoot', out: 0 }, hang: { at: 'no', n: 0, shots: 0, t: 0, hp: 0, v: 0 }, hall: null, way: null, spot: { x: 0, y: OFF, z: 0, on: 'floor' }, q: new Quaternion(), up: new Vector3(0, 1, 0), spit: -1, brood: [],
    bolts: [], sinceHang: 0, sinceReel: 0, sinceBrood: 0, ago: { web: 0, pylons: 0 }, hung: false,
    phase2: false, landed: false, stands: false, going: -1, layer: null, volt: null, drawn: -1
  }),

  dress(_w, e, m) {
    m.volt ??= makeVolt(e, m)
  },

  intro(w, e, m, room, dt) {
    const p = m.pose
    const y0 = fy(e)
    const hall = hallIn(w, e, m, room)
    const from = hall.roof ? hall.top - 0.6 : INTRO_H
    // Down from the ceiling on its thread…
    const k = Math.min(1, e.st / INTRO_DROP)
    e.y = from * (1 - k) * (1 - k * 0.3)
    m.volt ??= makeVolt(e, m)
    if (m.volt) {
      // (It lets go of it once it stands)
      const on = k < 1 ? 1 : Math.max(0, 1 - (e.st - INTRO_DROP) / 0.25)
      const at = lensOf(e)
      m.volt.thread(at.x, at.y, at.z, hall.roof ? y0 + hall.top + OFF : y0 + INTRO_H + 6, on)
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
    upright(e, m, 60, dt)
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
    if (m.hang.at === 'no') fall(w, e, m, dt)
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
            m.stands = true
            drawPylons(w, e, m, Math.min(1, fall * fall), 0, 'none')
          }
        } else if (m.attack === 'web') {
          crouch = Math.min(1, k * 1.8)
          faceTo(e, m.blobs[0]!.x, m.blobs[0]!.z, 5, dt)
        } else if (m.attack === 'reel') {
          crouch = Math.min(1, k * 2)
          if (m.reel.at === 'haul') {
            // Hand over hand; its fangs come up as he comes near
            crouch = 1
            drum = 0.5
            heat = 2
            faceTo(e, w.player.x, w.player.z, 8, dt)
            drawReel(w, e, m, 0, 0.7)
            if (d < e.def.radius + PLAYER_R + 0.5 && e.st > 0.32) e.st = Math.max(e.st, e.teleDur - 0.24)
          } else faceTo(e, e.x + m.reel.ax, e.z + m.reel.az, 8, dt)
        } else if (m.attack === 'hang' || m.attack === 'brood') {
          rear = Math.min(1, k * 1.8)
          faceTo(e, w.player.x, w.player.z, 3, dt)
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
          } else if (m.attack === 'reel') {
            if (m.reel.at === 'haul') m.reel.at = 'bite'
            else w.sfx('gust', e.x, e.z)
          } else if (m.attack === 'hang' || m.attack === 'brood') {
            const h = hallIn(w, e, m, room)
            m.spot = { x: e.x, y: OFF, z: e.z, on: 'floor' }
            setOff(w, e, m, h, restSpot(h, w.map, m.spot, w.player.x, w.player.z, 0))
          } else w.sfx('dash', e.x, e.z)
        }
        break
      }
      case 'act': {
        if (m.attack === 'pylons') {
          rear = Math.max(0, 1 - e.st * 3)
          heat = 2
          const live = e.st >= ARC_WARN
          m.stands = true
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
        } else if (m.attack === 'reel' && m.reel.at === 'shoot') {
          const q = m.reel
          spit = 1
          heat = 2
          q.out = Math.min(q.len, q.out + REEL_V * dt)
          drawReel(w, e, m, q.out, 0)
          const [px, pz] = [w.player.x - e.x, w.player.z - e.z]
          const along = px * q.ax + pz * q.az
          if (along > 0.4 && along < q.out + PLAYER_R && Math.abs(px * q.az - pz * q.ax) < REEL_HALF + PLAYER_R && hasLineOfSight(w.nav, e.x, e.z, w.player.x, w.player.z)) {
            const got = w.hitPlayer(e, Math.round(e.dmg * REEL_STING), { blockable: true, fromX: e.x, fromZ: e.z, kind: 'shot', quick: 0.2 })
            if (got === 'hit') {
              // On the thread: it hauls him in
              const secs = Math.min(REEL_HAUL, Math.max(0.6, d / REEL_PULL))
              w.pull?.(e.x, e.z, REEL_PULL, secs)
              q.at = 'haul'
              e.state = 'tele'
              e.st = 0
              e.teleDur = secs
              e.teleRed = false
              w.sfx('energy', e.x, e.z)
              break
            }
            if (got !== 'miss') {
              // Cut on his shield: the end of it lashes back at it
              w.fx.sparks(e.x + q.ax * along, fy(e) + 1, e.z + q.az * along, '#e8fbff', 16, 6, 0.16)
              m.volt?.cord(0, 0, 0, 0, 0, 0, 0)
              e.state = 'recover'
              e.st = -0.35
              break
            }
          }
          if (q.out >= q.len && e.st > 0.25) {
            m.volt?.cord(0, 0, 0, 0, 0, 0, 0)
            e.state = 'recover'
            e.st = 0
          }
        } else if (m.attack === 'reel') {
          spit = 1
          heat = 2.2
          if (!e.hitPlayer) {
            e.hitPlayer = true
            m.volt?.cord(0, 0, 0, 0, 0, 0, 0)
            if (d < e.def.radius + PLAYER_R + 1.1) {
              const got = w.hitPlayer(e, Math.round(e.dmg * REEL_BITE), { blockable: true, fromX: e.x, fromZ: e.z, kind: 'melee' })
              w.sfx('bite', e.x, e.z)
              if (got === 'hit') w.shake(0.35)
              if (e.state !== 'act') break
            }
          }
          if (e.st > 0.4) { e.state = 'recover'; e.st = 0 }
        } else if (m.attack === 'hang' || m.attack === 'brood') {
          const c = climb(w, e, m, room, dt)
          crouch = c.crouch
          spit = c.spit
          heat = c.heat
        } else {
          dash = 1
          heat = 2
          // Along its lane at full tilt.
          m.ran += DASH_SPEED * dt * chill(e)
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
          const frac = carryBody(w, e, mx, mz)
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
        if (e.st < 0) { crouch = 0.8; heat = 0.5 }
        if (e.st > (m.phase2 ? 0.7 : 0.95)) {
          e.state = 'engage'
          e.st = 0
          e.cd = e.def.cooldown * (m.phase2 ? 0.75 : 1) * (0.8 + Math.random() * 0.4)
        }
        break
      }
    }
    tickBolts(w, e, m, dt)
    if (m.spit >= 0 && (m.spit -= dt) < 0) {
      // From its jaws, wherever it clings
      for (const b of m.blobs) if (b.t < 0) Object.assign(b, { t: 0, sx: e.x, sz: e.z, sy: e.y + OFF })
      w.sfx('lob', e.x, e.z)
    }
    drawBrood(e, m)
    // Hurt enough up there: its feet let go
    const up = m.hang.at === 'run' || m.hang.at === 'rest'
    if (up && m.hang.hp - e.hp >= e.maxHp * HANG_FALL) {
      w.markers.cancelIf(o => o === e)
      w.fx.sparks(e.x, fy(e) + e.y + OFF, e.z, '#ffffff', 22, 7, 0.2)
      w.sfx('guardCrack', e.x, e.z)
      pushHud({ t: 'text', x: e.x, y: fy(e) + e.y + 0.6, z: e.z, key: 'combat.dizzy', color: '#ffe07a' })
      letGo(m)
      m.hang.v = 0
      e.state = 'stun'
      e.st = 0
      // (On the floor all of it)
      e.stunT = HANG_STUN + Math.sqrt((2 * e.y) / FALL_G)
      e.stunAge = 0
    }
    if (m.hang.at === 'no' && e.state !== 'stun') upright(e, m, 12, dt)
    turnSpot(e, m)
    if (m.hang.at === 'no') keepInRoom(e, room)
    stride(e, m, dt)
    p.rear = sprung(p.rear, m.vel, 'rear', rear, 10, dt)
    p.crouch = sprung(p.crouch, m.vel, 'crouch', crouch, 12, dt)
    p.spit = sprung(p.spit, m.vel, 'spit', spit, 14, dt)
    p.drum = sprung(p.drum, m.vel, 'drum', drum, 12, dt)
    p.dash = sprung(p.dash, m.vel, 'dash', dash, 14, dt)
    p.hang = ease(p.hang, 0, 8, dt)
    p.heat = ease(p.heat, heat, 8, dt)
  },

  dying(w, e, m, dt) {
    const p = m.pose
    tickHazards(w, e, m, dt)
    sinkPylons(w, e, m, dt)
    fall(w, e, m, dt)
    dropBrood(w, m)
    drawBrood(e, m)
    upright(e, m, 7, dt)
    e.mo.spot = null
    p.hang = ease(p.hang, 0, 8, dt)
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
    m.pose.mid = OFF
    m.pose.tilt.setFromAxisAngle(_u.set(0, 1, 0), -e.yaw).multiply(m.q)
    poseArcSpider(e.rig, m.pose)
    m.volt?.update(dt)
  },

  reeling(w, e, m, dt) {
    sinkPylons(w, e, m, dt)
    fall(w, e, m, dt)
    // (Turning over as it comes down)
    upright(e, m, 7, dt)
    turnSpot(e, m)
    drawBrood(e, m)
    m.pose.hang = ease(m.pose.hang, e.y > 0 ? 1 : 0, 9, dt)
    m.pose.crouch = ease(m.pose.crouch, e.y > 0 ? 0 : 0.8, 7, dt)
  },

  // On its walls nothing stuns it: only what brings it down
  steady: (_e, m) => m.hang.at === 'run' || m.hang.at === 'rest',
  offFloor: (_e, m) => m.hang.at === 'run' || m.hang.at === 'rest',

  clear(w, e, m) {
    dropPylons(w, e, m)
    letGo(m)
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
