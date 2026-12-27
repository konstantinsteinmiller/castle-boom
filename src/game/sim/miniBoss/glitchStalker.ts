import { Vector3, type Group } from 'three'
import type { Enemy, World } from '../world'
import type { Rig } from '../../models/kit'
import type { Room } from '../../world/levelGen'
import { ANYWHERE } from '../attackReach'
import type { MiniBossBehaviour, MiniBossSpec } from './types'
import {
  buildGlitchStalker, poseGlitchStalker, newStalkerPose, twinStalker, rollStalker, BLADE_TIP, STALKER_COLORS, type StalkerPose
} from '../../models/miniBoss/glitchStalker'
import { faceTo, moveBody, distToPlayer, keepInRoom, inRoom, roomBox, floorLayer, teleRing, near, ease, TAU, eyeAt, sprung, type PoseVel } from './kit'
import { aimAt, aimYaw, closer, hurry, warned } from '../foresight'
import { fxLayer, alignFx } from './worldFx'
import { figureRig } from '../../models/figureRigs'
import { LASERS, StalkerNeon, type Laser } from '../../fx/stalkerNeon'
import { TELE_ORANGE } from '../../fx/markers'
import { setHoloTime } from '../../fx/holoMaterial'
import { PLAYER_R, EYE_H } from '../constants'
import { pushHud } from '../../state/hud'

/**
 * ─── The Glitch Stalker (Blackout Boulevard) ─────────────────────────────────
 *
 * A Glow Stalker grown tall and gone wrong: it fights by NOT BEING WHERE
 * IT SEEMS — where the Neon Master throws blades and dashes, this one
 * blinks, splits and fills the floor with laser lines, and it is never still
 * on its one wheel. Five moves:
 *
 *  - BLINK STRIKE (red: get out of the ring). It folds its blades and
 *    crouches, glitching (BLINK_TELE), while a red ring marks the floor next
 *    to Flux — the spot it will come back at; then it thins to a sliver
 *    and is gone (BLINK_GONE; shots fly through where it stood) and
 *    reappears on the ring with its blades swept through it.
 *  - DECOYS (orange). Blades flung wide, cape flaring (DECOY_TELE): two
 *    holograms slide out of it; then all three flicker and SHUFFLE. The
 *    holograms are see-through and flicker, have no outline and no shadow;
 *    the real one keeps its solid outline and its shadow. Each hologram
 *    raises its blade (DECOY_AIM, glowing at the tip) before it fires a weak
 *    shot, and pops on one hit; they fade after DECOY_LIFE.
 *  - LASER GRID (red). Both blades overhead, visor blazing (GRID_TELE):
 *    lines across the room light up dim on the floor; then they fire one
 *    after another, sweeping away from it across the room — stand between
 *    two. From half health the lines cross both ways: stand in a square.
 *
 *  - CIRCLE (orange: block it, dash out). It rides rings round Flux, close and
 *    fast, and time and again cuts in at him with both blades: the spot is
 *    marked and the ring over it fills first (CUT_TELE). The ring comes along
 *    when he walks (RING_FOLLOW); a dash leaves it behind (RING_SLACK). A cut
 *    he dodges, one he blocks perfectly (it is stunned) or RING_LIFE ends it
 *    too. Then it skids to a stop, an opening, and does something else.
 *  - RAM (orange: block or sidestep). While its holograms are out: it rolls
 *    back a little, the line it will take on the floor (RAM_TELE), and drives
 *    down it, blades first: a light blow.
 *
 * It opens with a blink or the grid, then the decoys; the circle after those.
 *
 * Its entrance: it flickers into being out of static (INTRO_T).
 *
 * The static it comes and goes in, the light of its blades and the laser grid
 * are `fx/stalkerNeon.ts`.
 */

export const INTRO_T = 2.4
/** The blink: wind-up (s), time gone (s), the ring's reach (m). */
export const BLINK_TELE = 0.95
export const BLINK_GONE = 0.45
export const SLASH_R = 2.1
/** The decoys: wind-up (s), how many, how long they stand (s), a decoy's
 *  wind-up before each shot (s), the time between its shots (s), its body. */
export const DECOY_TELE = 0.9
export const DECOYS = 2
export const DECOY_LIFE = 8
export const DECOY_AIM = 0.7
const DECOY_EVERY = 2.3
const DECOY_R = 0.65
/** A hologram's drawn height, its raised blade's tip (m). */
const DECOY_TOP = 2.6
const DECOY_SHOT_SPEED = 11
/** The grid: wind-up (s), the lines' spacing (m), half width (m), the time
 *  between lines firing (s) and how long each burns (s). */
export const GRID_TELE = 1.1
export const GRID_GAP = 3
export const GRID_HALF = 0.32
const GRID_STEP = 0.22
const GRID_ON = 0.3

/** The circle: how far out it rides (m), how fast (m/s), how long before the
 *  first cut and between them (s), a cut's wind-up (s) and reach (m), from how
 *  near it cuts (m), how long it cuts (s). */
export const RING_R = 3.1
const RING_SPEED = 6.8
const RING_FIRST = 0.75
const RING_EVERY = 0.95
export const CUT_TELE = 0.65
export const CUT_R = 1.9
const CUT_FROM = 1.5
const CUT_S = 0.3
/** Its middle follows Flux this fast (m/s: more than he walks, far less than
 *  he dashes); left this far behind (m), he is out of it. */
export const RING_FOLLOW = 5.6
export const RING_SLACK = 2
/** It rides no longer than this (s; owner, 2026-12-24). */
export const RING_LIFE = 8
/** The ram: wind-up (s), how fast it rolls back and drives (m/s), how far past
 *  Flux and at most (m), how near it hits (m, body to body). */
export const RAM_TELE = 0.8
const RAM_BACK = 3.4
const RAM_SPEED = 15
const RAM_PAST = 2.2
const RAM_MAX = 12
const RAM_HIT = 0.2

type Attack = 'blink' | 'decoys' | 'grid' | 'circle' | 'ram'

export interface Decoy {
  x: number
  z: number
  yaw: number
  /** Its age (s), the clock to its next shot (s), its side round Flux. */
  t: number
  fire: number
  side: number
  alive: boolean
  /** Flux's eye is inside it (he walked into the hologram): not drawn. */
  close: boolean
  /** Popped: the time it has been breaking up (s). */
  popT: number
  rig: Rig
  mats: ReturnType<typeof twinStalker>['mats']
  pose: StalkerPose
}

export interface GridLine extends Laser {
  /** Along x (the line's z is fixed) or along z. */
  alongX: boolean
  at: number
}

export interface StalkerMem {
  /** Its sprung pose channels' velocities (`kit.ts` `sprung`). */
  vel: PoseVel
  pose: StalkerPose
  attack: Attack | ''
  /** Where the blink comes back (the ring), and whether it is gone now. */
  bx: number
  bz: number
  gone: boolean
  decoys: Decoy[]
  grid: GridLine[]
  phase2: boolean
  side: number
  /** The world fx layer (`worldFx.ts`): its holograms, built at its entrance. */
  layer: Group | null
  /** Its light, in the scene beside it (none without a scene: the tests), and when last drawn. */
  floor: Group | null
  neon: StalkerNeon | null
  drawn: number
  /** The split's wind-up: how far its holograms have slid out of it (0..1), and the way it faced Flux. */
  peel: number
  peelYaw: number
  /** Attacks since the decoys last came out, and whether they ever have. */
  sinceDecoys: number
  split: boolean
  /** It has ridden its ring since then. */
  ridden: boolean
  /** The grid's turn, or the blink's. */
  gridNext: boolean
  /** The ring it rides: its middle, where on it it is (rad), when the next cut winds up (s), whether that is marked, whether Flux has got out (dashed off, or dodged a cut), how long since it turned back (s, down to 0), how long it has ridden (s). */
  cx: number
  cz: number
  a: number
  cutAt: number
  marked: boolean
  out: boolean
  turned: number
  ridT: number
  /** The ram's line on the floor, and how much of it is driven (m). */
  ram: { x: number; z: number; yaw: number; long: number; gone: number } | null
}

const fy = (e: Enemy): number => e.floor ?? 0

/** Its holograms and its light, built once (at its entrance, out of sight of the fight). */
const ensureFx = (w: World, e: Enemy, m: StalkerMem): void => {
  if (!m.neon && e.root.parent) {
    m.floor = floorLayer(e, m.floor)
    m.neon = new StalkerNeon(w.fx, fy(e), SLASH_R, GRID_HALF, GRID_ON)
    m.floor.add(m.neon.root)
  }
  if (m.layer) return
  m.layer = fxLayer(e)
  for (let k = 0; k < DECOYS; k++) {
    const { rig, mats } = twinStalker(e.rig)
    rig.root.visible = false
    m.layer.add(rig.root)
    m.decoys.push({ x: 0, z: 0, yaw: 0, t: 0, fire: 0, side: k === 0 ? -1 : 1, alive: false, close: false, popT: 9, rig, mats, pose: newStalkerPose(1.7 + k * 2.9) })
  }
}

const liveDecoys = (m: StalkerMem): number => m.decoys.filter(d => d.alive).length

/** How far each move reaches when it starts (m; `sim/attackReach.ts`, #180). */
export const STALKER_REACH: Record<Attack, number> = {
  // It blinks in beside him; decoys shoot; the grid covers the room.
  blink: ANYWHERE, decoys: ANYWHERE, grid: ANYWHERE,
  // (it rides up to him; its line ends at RAM_MAX)
  circle: ANYWHERE, ram: RAM_MAX - 1
}

const pick = (m: StalkerMem, d: number): Attack | null => {
  // Among its holograms it drives at him; a blink now and then
  if (liveDecoys(m) > 0) return d <= STALKER_REACH.ram && (m.attack !== 'ram' || Math.random() < 0.75) ? 'ram' : 'blink'
  if (m.sinceDecoys >= 2) return 'decoys'
  // Between two splits it rides one ring, before or after a blink or a grid
  // (none before its first decoys: it shows what it can one by one)
  if (m.split && !m.ridden && (m.sinceDecoys >= 1 || Math.random() < 0.6)) return 'circle'
  // The blink and the grid take turns
  m.gridNext = !m.gridNext
  return m.gridNext ? 'blink' : 'grid'
}

/** The grid's lines: across the room, spaced GRID_GAP from a random start,
 *  firing in order away from it (both ways from half health). */
const layGrid = (e: Enemy, m: StalkerMem, room: Room): void => {
  const [x0, z0, x1, z1] = roomBox(room, 0)
  m.grid.length = 0
  const axes: boolean[] = m.phase2 ? [true, false] : [Math.random() < 0.5]
  for (const alongX of axes) {
    // Lines along x stand at fixed z, swept from its side across.
    const lo = alongX ? z0 : x0
    const hi = alongX ? z1 : x1
    const mine = alongX ? e.z : e.x
    const off = 0.8 + Math.random() * (GRID_GAP - 1.6)
    const ats: number[] = []
    for (let a = lo + off; a < hi - 0.3; a += GRID_GAP) ats.push(a)
    ats.sort((p, q) => Math.abs(p - mine) - Math.abs(q - mine))
    ats.forEach((at, k) => {
      if (m.grid.length >= LASERS) return
      m.grid.push({ alongX, at, fireAt: k * GRID_STEP, ...(alongX ? { x0, z0: at, x1, z1: at } : { x0: at, z0, x1: at, z1 }) })
    })
  }
  m.neon?.lay(m.grid)
}

/** Its next cut from the ring: `ride` s more, then the wind-up. */
const windCut = (w: World, e: Enemy, m: StalkerMem, ride: number): void => {
  m.cutAt = ride * (m.phase2 ? 0.85 : 1)
  m.marked = false
  e.state = 'tele'
  e.st = 0
  e.hitPlayer = false
  e.teleDur = m.cutAt + warned(w, e, CUT_TELE)
}

/** Where its ring lies: round Flux where there is room for it, else in front
 *  of him (he has his back to a wall). */
const ringMid = (e: Enemy, m: StalkerMem, room: Room): [number, number] => {
  const [x0, z0, x1, z1] = roomBox(room, 0)
  return inRoom(room, m.cx, m.cz, Math.min(RING_R + e.def.radius + 0.2, (x1 - x0) / 2 - 0.1, (z1 - z0) / 2 - 0.1))
}
/** Its place on the ring is where it stands. */
const onRing = (e: Enemy, m: StalkerMem, room: Room): void => {
  const [qx, qz] = ringMid(e, m, room)
  m.a = Math.atan2(e.x - qx, e.z - qz)
}

/** One tick on its ring round Flux, `into` 0..1 of the way to the spot it cuts from. */
const rideRing = (w: World, e: Enemy, m: StalkerMem, room: Room, into: number, dt: number): void => {
  const { x: px, z: pz } = w.player
  // The ring's middle comes after him; a dash leaves it behind
  const lag = Math.hypot(px - m.cx, pz - m.cz)
  if (lag > RING_SLACK) m.out = true
  const step = Math.min(1, (RING_FOLLOW * dt) / (lag || 1))
  m.cx += (px - m.cx) * step
  m.cz += (pz - m.cz) * step
  const fast = RING_SPEED * (m.phase2 ? 1.12 : 1)
  const [qx, qz] = ringMid(e, m, room)
  let tx = qx + Math.sin(m.a) * RING_R
  let tz = qz + Math.cos(m.a) * RING_R
  // (its place on the ring waits for it while it drives up)
  if (Math.hypot(tx - e.x, tz - e.z) < 1.6) m.a += (m.side * fast * dt) / RING_R
  // Never through him
  if (Math.hypot(tx - px, tz - pz) < 2.1) {
    const [vx, vz] = [tx - px + (qx - px) * 0.5, tz - pz + (qz - pz) * 0.5]
    const l = Math.hypot(vx, vz) || 1
    tx = px + (vx / l) * 2.1
    tz = pz + (vz / l) * 2.1
  }
  tx += (m.bx - tx) * into
  tz += (m.bz - tz) * into
  const [dx, dz] = [tx - e.x, tz - e.z]
  const l = Math.hypot(dx, dz)
  const go = Math.min(1, ((into > 0 ? 11 : fast + 2.5) * dt) / (l || 1))
  m.turned = Math.max(0, m.turned - dt)
  // Held up by a pillar: the other way round
  if (l > 0.05 && moveBody(w, e, dx * go, dz * go) < 0.3 && m.turned <= 0 && into === 0) {
    m.side = -m.side
    m.turned = 0.7
    onRing(e, m, room)
  }
  faceTo(e, px, pz, 9, dt)
}

/** Flux is out of its ring: it skids to a stop, open, and thinks of something else. */
const shakeOff = (w: World, e: Enemy, m: StalkerMem): void => {
  m.out = false
  e.state = 'recover'
  e.st = 0
  e.ring.visible = false
  w.fx.sparks(e.x, fy(e) + 0.15, e.z, STALKER_COLORS.cyan, 14, 5, 0.18)
}

/** The ram's line: at Flux, some way past him, as far as the room goes. */
const layRam = (w: World, e: Enemy, room: Room): NonNullable<StalkerMem['ram']> => {
  const yaw = aimYaw(w, e, distToPlayer(w, e) / Math.max(0.5, e.teleDur))
  const [s, c] = [Math.sin(yaw), Math.cos(yaw)]
  const [x0, z0, x1, z1] = roomBox(room, e.def.radius + 0.15)
  const wall = Math.min(Math.abs(s) > 1e-3 ? ((s > 0 ? x1 : x0) - e.x) / s : Infinity, Math.abs(c) > 1e-3 ? ((c > 0 ? z1 : z0) - e.z) / c : Infinity)
  return { x: e.x, z: e.z, yaw, long: Math.max(1, Math.min(RAM_MAX, distToPlayer(w, e) + RAM_PAST, wall)), gone: 0 }
}

export const beginStalker = (w: World, e: Enemy, m: StalkerMem, a: Attack, room: Room): void => {
  e.step = a === m.attack ? e.step + 1 : 0
  m.attack = a
  e.attack = a
  e.state = 'tele'
  e.st = 0
  e.hitPlayer = false
  const tempo = m.phase2 ? 0.85 : 1
  e.teleRed = a === 'blink' || a === 'grid'
  if (a === 'blink') {
    e.teleDur = warned(w, e, BLINK_TELE * tempo)
    const to = aimAt(w, e, e.teleDur + BLINK_GONE)
    // The ring: beside Flux, on the far side from it (it comes at him from
    // where he is not looking), inside the room.
    const away = Math.atan2(w.player.x - e.x, w.player.z - e.z) + (Math.random() - 0.5) * 1.6
    const [x, z] = inRoom(room, to.x + Math.sin(away) * 1.3, to.z + Math.cos(away) * 1.3, 1.2)
    m.bx = x
    m.bz = z
    w.markers.spawn(x, z, SLASH_R, e.teleDur + BLINK_GONE + 0.05, e)
    w.sfx('vexGlitch', e.x, e.z)
  } else if (a === 'decoys') {
    e.teleDur = warned(w, e, DECOY_TELE * tempo)
    m.sinceDecoys = 0
    m.split = true
    m.ridden = false
    w.sfx('vexGlitch', e.x, e.z)
  } else if (a === 'circle') {
    Object.assign(m, { cx: w.player.x, cz: w.player.z, out: false, turned: 0, ridT: 0, ridden: true })
    onRing(e, m, room)
    windCut(w, e, m, RING_FIRST)
    w.sfx('vexGlitch', e.x, e.z)
  } else if (a === 'ram') {
    e.teleDur = warned(w, e, RAM_TELE * tempo)
    m.ram = null
    w.sfx('alert', e.x, e.z)
  } else {
    e.teleDur = warned(w, e, GRID_TELE * tempo)
    layGrid(e, m, room)
    w.sfx('alert', e.x, e.z)
  }
}

/** The decoys come out: two holograms beside it, then all three shuffle. */
const splitOff = (w: World, e: Enemy, m: StalkerMem, room: Room): void => {
  const to = Math.atan2(w.player.x - e.x, w.player.z - e.z)
  const spots: Array<[number, number]> = [[e.x, e.z]]
  for (const s of [-1, 1]) {
    spots.push(inRoom(room, e.x + Math.sin(to + s * Math.PI / 2) * 3.2, e.z + Math.cos(to + s * Math.PI / 2) * 3.2, 1))
  }
  // The shuffle: the real one takes any of the three spots.
  const real = Math.floor(Math.random() * 3)
  const y0 = fy(e)
  for (const [x, z] of spots) {
    w.fx.sparks(x, y0 + 1.2, z, STALKER_COLORS.cyan, m.neon ? 6 : 14, 6, 0.2)
    // All three stand in static while they change places
    m.neon?.rift(x, z, false, 0.55)
  }
  const [rx, rz] = spots[real]!
  e.x = e.px = rx
  e.z = e.pz = rz
  let k = 0
  spots.forEach(([x, z], i) => {
    if (i === real) return
    const d = m.decoys[k++]
    if (!d) return
    d.x = x
    d.z = z
    d.yaw = to
    d.t = 0
    d.alive = true
    d.close = false
    d.popT = 9
    // The two fire a beat apart, never together, never at once.
    d.fire = DECOY_AIM + 0.9 + k * 1.1
    d.rig.root.visible = true
  })
  w.sfx('beamIn', e.x, e.z)
}

const popDecoy = (w: World, e: Enemy, m: StalkerMem, d: Decoy): void => {
  d.alive = false
  d.popT = 0
  if (m.neon) m.neon.rift(d.x, d.z, false)
  else w.fx.orbBurst(d.x, fy(e) + 1.2, d.z, STALKER_COLORS.cyan, 0.8)
  w.fx.sparks(d.x, fy(e) + 1.2, d.z, STALKER_COLORS.magenta, 16, 6, 0.2)
  w.sfx('vexGlitch', d.x, d.z)
}

/** The holograms: they circle Flux, raise a blade and fire, fade at the end. */
const tickDecoys = (w: World, e: Enemy, m: StalkerMem, room: Room, dt: number): void => {
  const y0 = fy(e)
  for (const d of m.decoys) {
    if (!d.alive) {
      d.popT += dt
      continue
    }
    d.t += dt
    if (d.t >= DECOY_LIFE) {
      popDecoy(w, e, m, d)
      continue
    }
    const dx = w.player.x - d.x
    const dz = w.player.z - d.z
    const dist = Math.hypot(dx, dz) || 1
    d.yaw = Math.atan2(dx, dz)
    // A slow circle round him, as the real one does.
    const sp = 2.2 * dt
    let mx = (-dz / dist) * d.side * sp
    let mz = (dx / dist) * d.side * sp
    if (dist < 4) { mx -= (dx / dist) * sp; mz -= (dz / dist) * sp }
    const [nx, nz] = inRoom(room, d.x + mx, d.z + mz, 1)
    rollStalker(d.pose, nx - d.x, nz - d.z, d.yaw, dt)
    d.x = nx
    d.z = nz
    d.close = eyeAt(w, d.x, d.z, DECOY_R, y0, y0 + DECOY_TOP)
    d.fire -= dt
    d.pose.aim = ease(d.pose.aim, d.fire < DECOY_AIM ? 1 : 0, 10, dt)
    if (d.fire < DECOY_AIM && Math.random() < 0.6) {
      // The blade's tip gathers light: the shot is coming.
      const tip = d.rig.bones.foreR!.localToWorld(_tip.set(...BLADE_TIP))
      w.fx.emit({ x: tip.x, y: tip.y, z: tip.z, color: STALKER_COLORS.magenta, size: 0.3 + 0.5 * (1 - d.fire / DECOY_AIM), sizeEnd: 0.05, life: 0.12 })
    }
    if (d.fire <= 0) {
      d.fire = DECOY_EVERY
      const sx = d.x + Math.sin(d.yaw) * 0.6
      const sz = d.z + Math.cos(d.yaw) * 0.6
      const l = Math.hypot(w.player.x - sx, w.player.z - sz) || 1
      // From its blade down to his middle (the height the shot test hits
      // him at): flown level at 1.5 m it skimmed his head and missed him
      // the moment he stepped aside. In world heights (a climb's floor too).
      const sy = y0 + 1.5
      const dy = ((w.player.y ?? 0) + EYE_H - 0.45 - sy) / Math.max(1, l)
      w.fireEnemyShot(e, sx, sy, sz, (w.player.x - sx) / l, dy, (w.player.z - sz) / l, DECOY_SHOT_SPEED, Math.round(e.dmg * 0.3), true)
      w.sfx('enemyShot', d.x, d.z)
    }
  }
}

/** The grid's lines: dim while it winds up, lit in their turn. */
const tickGrid = (w: World, e: Enemy, m: StalkerMem, k: number, act: number, dt: number): void => {
  // The wind-up: dim, pulsing faster as it nears.
  m.neon?.lasers(k, act)
  if (act < 0) return
  for (const g of m.grid) {
    const on = act >= g.fireAt && act < g.fireAt + GRID_ON
    if (on) {
      if (act - dt < g.fireAt) {
        const [x, z] = g.alongX ? [w.player.x, g.at] : [g.at, w.player.z]
        w.fx.sparks(x, fy(e) + 0.2, z, STALKER_COLORS.magenta, 6, 4, 0.16)
      }
      if (!e.hitPlayer && Math.abs((g.alongX ? w.player.z : w.player.x) - g.at) < GRID_HALF + PLAYER_R) {
        e.hitPlayer = true
        const fx = g.alongX ? w.player.x : g.at
        const fz = g.alongX ? g.at : w.player.z
        w.hitPlayer(e, Math.round(e.dmg * 0.9), { blockable: false, fromX: fx, fromZ: fz, kind: 'aoe' })
      }
    }
  }
}

/** When static stands round it in its entrance (s; the last ones draw it together). */
const RIFTS_IN = [0.02, 0.42, 0.95] as const
const _tip = new Vector3()
const ease01 = (k: number): number => k * k * (3 - 2 * k)

/** A hologram on its way out of it, faint, before it stands by itself (shots go
 *  through it); or, in its light's first two frames, under the floor: drawn
 *  once, so the split compiles nothing. */
const slideOut = (e: Enemy, m: StalkerMem, d: Decoy, time: number): void => {
  const a = m.peelYaw + d.side * Math.PI / 2
  const r = 3.2 * m.peel
  d.rig.root.visible = !d.close || !m.peel
  d.rig.root.position.set(e.root.position.x + Math.sin(a) * r, m.peel ? 0 : -50, e.root.position.z + Math.cos(a) * r)
  d.rig.root.rotation.y = e.yaw
  Object.assign(d.pose, m.pose, { seed: d.pose.seed, time, glitch: 0.8 })
  poseGlitchStalker(d.rig, d.pose)
  setHoloTime(time)
  const flick = Math.sin(time * 41 + d.pose.seed * 5) > 0.4 ? 0.5 : 1
  d.mats[0].alpha = 0.75 * flick * Math.min(1, m.peel * 4)
  d.mats[1].alpha = 1.4 * flick * Math.min(1, m.peel * 4)
}

export const GLITCH_STALKER_AI: MiniBossBehaviour<StalkerMem> = {
  init: () => ({
    pose: newStalkerPose(), vel: {}, attack: '', bx: 0, bz: 0, gone: false, decoys: [], grid: [], phase2: false, side: 1,
    layer: null, floor: null, neon: null, drawn: -1, peel: 0, peelYaw: 0, sinceDecoys: 1, split: false, ridden: false, gridNext: Math.random() < 0.5,
    cx: 0, cz: 0, a: 0, cutAt: 0, marked: false, out: false, turned: 0, ridT: 0, ram: null
  }),

  dress(w, e, m) {
    ensureFx(w, e, m)
  },

  intro(w, e, m, _room, dt) {
    ensureFx(w, e, m)
    const p = m.pose
    const y0 = fy(e)
    faceTo(e, w.player.x, w.player.z, 4, dt)
    // Out of static: it flickers in and out, more in than out, then holds.
    const k = Math.min(1, e.st / 1.5)
    p.glitch = ease(p.glitch, e.st < 1.8 ? 1 : 0, 6, dt)
    e.rig.root.visible = k >= 1 || Math.random() < 0.25 + 0.75 * k
    if (k < 1 && Math.random() < 0.8) {
      w.fx.emit({ x: e.x + (Math.random() - 0.5) * 1.4, y: y0 + Math.random() * 2.4, z: e.z + (Math.random() - 0.5) * 1.4, color: Math.random() < 0.5 ? STALKER_COLORS.cyan : STALKER_COLORS.magenta, size: 0.25, sizeEnd: 0.05, life: 0.3 })
    }
    // (columns of it, one after another, the last one drawing together)
    if (m.neon) for (const at of RIFTS_IN) if (e.st >= at && e.st - dt < at) m.neon.rift(e.x, e.z, at > 0.9, 0.55)
    if (e.st > 1.5 && e.st - dt <= 1.5) {
      w.sfx('vexGlitch', e.x, e.z)
      m.neon?.wave.cast(e.x, e.z, SLASH_R, 6)
    }
    // Then the blades snap out wide: a pose.
    p.split = sprung(p.split, m.vel, 'split', e.st > 1.6 && e.st < INTRO_T - 0.3 ? 1 : 0, 8, dt)
    p.heat = ease(p.heat, 1 + p.split, 6, dt)
    if (e.st >= INTRO_T) {
      e.rig.root.visible = true
      return true
    }
    return false
  },

  fight(w, e, m, room, dt) {
    const p = m.pose
    const d = distToPlayer(w, e)
    ensureFx(w, e, m)
    m.peel = 0
    tickDecoys(w, e, m, room, dt)
    if (!m.phase2 && e.hp < e.maxHp * 0.5) {
      m.phase2 = true
      pushHud({ t: 'flash', color: STALKER_COLORS.magenta, strength: 0.25 })
    }
    let blink = 0
    let split = 0
    let grid = 0
    let slash = 0
    let glitch = 0
    let heat = 1
    let ram = 0
    let aim = 0
    let bank = 0
    switch (e.state) {
      case 'engage': {
        // Skate round him at mid range.
        faceTo(e, w.player.x, w.player.z, 5, dt)
        const nx = (e.x - w.player.x) / (d || 1)
        const nz = (e.z - w.player.z) / (d || 1)
        let mx = -nz * m.side
        let mz = nx * m.side
        if (d > 8 * closer(e)) { mx -= nx; mz -= nz } else if (d < 4.5 * closer(e)) { mx += nx; mz += nz }
        const ml = Math.hypot(mx, mz) || 1
        const sp = hurry(e, e.def.speed * (m.phase2 ? 1.15 : 1), d, 8 * closer(e))
        if (moveBody(w, e, (mx / ml) * sp * dt, (mz / ml) * sp * dt) < 0.3) m.side = -m.side
        if (Math.random() < dt * 0.3) m.side = -m.side
        e.cd -= dt
        const a = e.cd <= 0 ? pick(m, d) : null
        if (a) beginStalker(w, e, m, a, room)
        break
      }
      case 'tele': {
        if (m.attack === 'circle') {
          // Round and round him; then the spot is marked, a blade goes up and it cuts in
          m.ridT += dt
          // (no cut any more that would not be over in time: it rides on to the end)
          if (!m.marked && m.ridT > RING_LIFE - (e.teleDur - m.cutAt) - CUT_S) {
            const cut = e.teleDur - m.cutAt
            m.cutAt = e.st
            e.teleDur = e.st + cut
          }
          const into = Math.max(0, (e.st - m.cutAt) / (e.teleDur - m.cutAt))
          bank = 1 - into * 0.6
          heat = 1.3 + into
          rideRing(w, e, m, room, m.marked ? Math.min(1, into * into * 1.15) : 0, dt)
          if ((m.out || m.ridT >= RING_LIFE) && !m.marked) {
            shakeOff(w, e, m)
            break
          }
          if (into > 0) {
            if (!m.marked) {
              m.marked = true
              const at = Math.atan2(e.x - w.player.x, e.z - w.player.z) + m.side * 1.1
              const [x, z] = inRoom(room, w.player.x + Math.sin(at) * CUT_FROM, w.player.z + Math.cos(at) * CUT_FROM, e.def.radius + 0.2)
              m.bx = x
              m.bz = z
              w.markers.spawn(x, z, CUT_R, e.teleDur - m.cutAt + 0.05, e, TELE_ORANGE)
              w.sfx('alert', e.x, e.z)
            }
            aim = 1
            teleRing(e, Math.min(1, into), false, 1.4)
          }
          if (e.st >= e.teleDur) {
            e.state = 'act'
            e.st = 0
            e.ring.visible = false
            m.neon?.cut(e.x, e.z, e.yaw)
            w.sfx('bladeWhoosh', e.x, e.z)
            // Out of its mark, or slid through it: dodged, and that shakes it off
            e.hitPlayer = near(w, m.bx, m.bz, CUT_R)
            if (!e.hitPlayer || w.hitPlayer(e, Math.round(e.dmg * 0.5), { blockable: true, parryable: true, fromX: e.x, fromZ: e.z, kind: 'melee' }) === 'miss') m.out = true
          }
          break
        }
        const k = Math.min(1, e.st / e.teleDur)
        teleRing(e, k, e.teleRed, 1.4)
        heat = 1 + 1.4 * k
        if (m.attack === 'ram') {
          // Back off him a little; from half way the line is laid and stays
          ram = -1
          if (k < 0.62 || !m.ram) {
            faceTo(e, w.player.x, w.player.z, 9, dt)
            moveBody(w, e, -Math.sin(e.yaw) * RAM_BACK * dt, -Math.cos(e.yaw) * RAM_BACK * dt)
            keepInRoom(e, room)
            m.ram = layRam(w, e, room)
          } else faceTo(e, m.ram.x + Math.sin(m.ram.yaw) * 9, m.ram.z + Math.cos(m.ram.yaw) * 9, 9, dt)
        } else if (m.attack === 'blink') {
          blink = Math.min(1, k * 1.8)
          glitch = k
          faceTo(e, m.bx, m.bz, 6, dt)
        } else if (m.attack === 'decoys') {
          split = Math.min(1, k * 1.6)
          glitch = 0.4 + 0.6 * k
          faceTo(e, w.player.x, w.player.z, 3, dt)
          // The holograms peel off it, left and right (`pose` draws them on their way).
          m.peel = ease01(k)
          m.peelYaw = Math.atan2(w.player.x - e.x, w.player.z - e.z)
          if (Math.random() < 0.8) {
            const a = e.yaw + (Math.random() < 0.5 ? -1 : 1) * Math.PI / 2
            const r = 3.2 * k
            w.fx.emit({ x: e.x + Math.sin(a) * r, y: fy(e) + 0.4 + Math.random() * 1.8, z: e.z + Math.cos(a) * r, color: STALKER_COLORS.cyan, size: 0.35, sizeEnd: 0.05, life: 0.25 })
          }
        } else {
          grid = Math.min(1, k * 1.6)
          tickGrid(w, e, m, k, -1, dt)
          faceTo(e, w.player.x, w.player.z, 3, dt)
        }
        if (e.st >= e.teleDur) {
          e.state = 'act'
          e.st = 0
          e.ring.visible = false
          if (m.attack === 'blink') {
            // Gone: its body is already on the ring (its shadow shows there),
            // the model hidden until it strikes.
            m.gone = true
            e.rig.root.visible = false
            w.fx.sparks(e.x, fy(e) + 1.2, e.z, STALKER_COLORS.cyan, m.neon ? 8 : 18, 7, 0.2)
            // It falls apart into static here, and static draws together there
            m.neon?.rift(e.x, e.z, false)
            m.neon?.rift(m.bx, m.bz, true, BLINK_GONE + 0.05)
            w.sfx('beamOut', e.x, e.z)
            e.x = e.px = m.bx
            e.z = e.pz = m.bz
          } else if (m.attack === 'decoys') splitOff(w, e, m, room)
          else if (m.attack === 'ram') w.sfx('bladeWhoosh', e.x, e.z)
          else w.sfx('thunder', e.x, e.z)
        }
        break
      }
      case 'act': {
        if (m.attack === 'circle') {
          // Past him with both blades, and back out onto the ring
          m.ridT += dt
          slash = 1
          heat = 2
          bank = 0.5
          onRing(e, m, room)
          rideRing(w, e, m, room, 0, dt)
          if (e.st >= CUT_S) {
            if (m.out) shakeOff(w, e, m)
            else windCut(w, e, m, RING_EVERY)
          }
        } else if (m.attack === 'ram') {
          const r = m.ram
          ram = 1
          heat = 2
          const go = r ? Math.min(r.long - r.gone, RAM_SPEED * dt) : 0
          const made = r ? moveBody(w, e, Math.sin(r.yaw) * go, Math.cos(r.yaw) * go) : 0
          if (r) r.gone += go
          if (r && !e.hitPlayer && distToPlayer(w, e) < e.def.radius + PLAYER_R + RAM_HIT) {
            e.hitPlayer = true
            m.neon?.cut(e.x, e.z, e.yaw)
            if (w.hitPlayer(e, Math.round(e.dmg * 0.45), { blockable: true, parryable: true, fromX: e.x, fromZ: e.z, kind: 'melee' }) === 'parry') {
              m.ram = null
              break
            }
          }
          if (!r || r.gone >= r.long - 0.01 || made < 0.3) {
            m.ram = null
            e.state = 'recover'
            e.st = 0
          }
        } else if (m.attack === 'blink') {
          if (m.gone) {
            blink = 2
            if (e.st >= BLINK_GONE) {
              // Back, on the ring, blades through it.
              m.gone = false
              e.x = m.bx
              e.z = m.bz
              e.px = e.x
              e.pz = e.z
              keepInRoom(e, room)
              faceTo(e, w.player.x, w.player.z, 100, 1)
              e.rig.root.visible = true
              if (m.neon) m.neon.strike(e.x, e.z, e.yaw)
              else w.shocks.spawn(e.x, fy(e) + 0.06, e.z, SLASH_R, STALKER_COLORS.magenta, 0.3)
              w.sfx('bladeWhoosh', e.x, e.z)
              if (near(w, e.x, e.z, SLASH_R)) {
                e.hitPlayer = true
                // A perfect block stops the blink's slash cold: the parry stuns it (#189).
                if (w.hitPlayer(e, Math.round(e.dmg * 1.15), { blockable: false, parryable: true, fromX: e.x, fromZ: e.z, kind: 'melee' }) === 'parry') break
              }
              e.st = 0
            }
          } else {
            slash = 1
            heat = 2
            if (e.st > 0.35) { e.state = 'recover'; e.st = 0 }
          }
        } else if (m.attack === 'decoys') {
          split = 1 - Math.min(1, e.st / 0.35)
          glitch = 1 - e.st / 0.35
          if (e.st > 0.35) { e.state = 'recover'; e.st = 0 }
        } else {
          grid = 1
          heat = 2.2
          tickGrid(w, e, m, 1, e.st, dt)
          const last = m.grid.reduce((t, g) => Math.max(t, g.fireAt), 0)
          if (e.st >= last + GRID_ON) {
            // (what it burnt into the floor goes by itself)
            m.grid.length = 0
            e.state = 'recover'
            e.st = 0
          }
        }
        break
      }
      case 'recover': {
        // A glitchy stagger: its opening.
        glitch = 0.5
        faceTo(e, w.player.x, w.player.z, 3, dt)
        // (its holograms leave him no rest)
        if (e.st > (m.attack === 'ram' ? 0.4 : m.phase2 ? 0.65 : 0.9)) {
          e.state = 'engage'
          e.st = 0
          e.cd = e.def.cooldown * (m.phase2 ? 0.75 : 1) * (0.8 + Math.random() * 0.4) * (liveDecoys(m) > 0 ? 0.45 : 1)
          // (what it does among them does not count: they do not come out again at once)
          if (liveDecoys(m) === 0 && m.attack !== 'ram' && m.attack !== 'decoys') m.sinceDecoys++
        }
        break
      }
    }
    keepInRoom(e, room)
    const moved = Math.hypot(e.x - e.px, e.z - e.pz)
    if (moved < 2) {
      p.glide = ease(p.glide, Math.min(1, dt > 0 ? moved / dt / 4 : 0), 8, dt)
      rollStalker(p, e.x - e.px, e.z - e.pz, e.yaw, dt)
    }
    if (m.neon && !m.gone && dt > 0) {
      const hard = m.attack === 'circle' || m.attack === 'ram'
      m.neon.track(e.x, e.z, moved > 2 ? 0 : hard ? Math.min(1, moved / dt / 5) : Math.min(0.5, moved / dt / 9))
      const r = m.ram
      if (r) m.neon.wave.lane(r.x, r.z, r.yaw, r.long + 0.6, e.def.radius, e.state === 'act' ? 1 : e.st / e.teleDur)
    }
    p.ram = sprung(p.ram, m.vel, 'ram', ram, 12, dt)
    p.bank = ease(p.bank, bank, 6, dt)
    p.aim = ease(p.aim, aim, 10, dt)
    p.blink = ease(p.blink, blink, 12, dt)
    p.split = sprung(p.split, m.vel, 'split', split, 10, dt)
    p.grid = sprung(p.grid, m.vel, 'grid', grid, 10, dt)
    p.slash = sprung(p.slash, m.vel, 'slash', slash, 16, dt)
    p.glitch = ease(p.glitch, glitch, 10, dt)
    p.heat = ease(p.heat, heat, 8, dt)
  },

  dying(w, e, m, dt) {
    const p = m.pose
    if (m.gone) { m.gone = false; e.rig.root.visible = true }
    for (const d of m.decoys) if (d.alive) popDecoy(w, e, m, d)
    m.grid.length = 0
    m.peel = 0
    p.dying = Math.min(1, e.deathT / 1.1)
    p.glitch = 1
    p.heat = ease(p.heat, 2.4, 6, dt)
    // It comes apart in static.
    if (Math.random() < dt * 14) {
      const a = Math.random() * TAU
      w.fx.orbBurst(e.x + Math.sin(a) * 0.5, fy(e) + 0.6 + Math.random() * 1.4, e.z + Math.cos(a) * 0.5, Math.random() < 0.5 ? STALKER_COLORS.cyan : STALKER_COLORS.magenta, 0.6)
      w.shake(0.08)
      if (Math.random() < 0.4) m.neon?.rift(e.x, e.z, false)
    }
  },

  pose(e, m, time) {
    m.pose.time = time
    poseGlitchStalker(e.rig, m.pose)
    const dt = m.drawn < 0 ? 0 : Math.max(0, Math.min(0.1, time - m.drawn))
    m.drawn = time
    m.neon?.update(dt)
    if (!m.layer) return
    alignFx(e, m.layer)
    for (const d of m.decoys) {
      if (!d.alive && (m.neon?.warming || m.peel > 0)) {
        slideOut(e, m, d, time)
        continue
      }
      // A popped hologram breaks up in a quick flicker, then goes.
      const fading = !d.alive && d.popT < 0.25
      d.rig.root.visible = (d.alive && !d.close) || fading
      if (!d.rig.root.visible) continue
      d.rig.root.position.set(d.x, 0, d.z)
      d.rig.root.rotation.y = d.yaw
      d.pose.time = time
      d.pose.glitch = fading ? 1 : 0.35
      d.pose.glide = 0.4
      d.pose.heat = 1.3 + d.pose.aim
      poseGlitchStalker(d.rig, d.pose)
      const flick = Math.sin(time * 37 + d.pose.seed * 5) > 0.75 ? 0.45 : 1
      const fade = d.alive ? Math.min(1, d.t / 0.3, (DECOY_LIFE - d.t) / 0.5) : 1 - d.popT / 0.25
      setHoloTime(time)
      d.mats[0].alpha = 1.1 * flick * fade
      d.mats[1].alpha = 2.2 * flick * fade
    }
  },

  clear(_w, e, m) {
    m.grid.length = 0
    m.peel = 0
    m.ram = null
    m.neon?.clear()
    if (m.gone) {
      m.gone = false
      e.rig.root.visible = true
    }
    if (e.state === 'dead') for (const d of m.decoys) { d.alive = false; d.rig.root.visible = false }
  },

  shot(w, e, m, s) {
    if (m.gone) return 'pass'
    const y0 = fy(e)
    for (const d of m.decoys) {
      if (!d.alive) continue
      if (s.y < y0 + 0.1 || s.y > y0 + 2.5) continue
      if (Math.hypot(s.x - d.x, s.z - d.z) > DECOY_R + s.radius) continue
      popDecoy(w, e, m, d)
      return 'catch'
    }
  }
}

export const GLITCH_STALKER: MiniBossSpec<StalkerMem> = {
  id: 'glitchStalker',
  sector: 'neon',
  nameKey: 'miniboss.glitchStalker',
  reach: STALKER_REACH,
  def: {
    kind: 'miniboss', hp: 560, dmg: 18, speed: 5, radius: 0.75, hitR: 0.95, aimY: 1.35, fly: 0,
    aggro: 30, range: [4.5, 8], xp: 170, bolts: [26, 40], cooldown: 1.125, tele: BLINK_TELE, unblockable: true, armor: 1,
    // Its scanline visor.
    weak: { part: 'head', up: 1.9, fwd: 0.58, side: 0, r: 0.3 },
    color: STALKER_COLORS.magenta
  },
  build: () => figureRig('glitchStalker') ?? buildGlitchStalker(),
  behaviour: GLITCH_STALKER_AI
}
