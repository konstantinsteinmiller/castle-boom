import type { Color, Group } from 'three'
import type { Enemy, World } from '../world'
import type { Rig } from '../../models/kit'
import type { Room } from '../../world/levelGen'
import { ANYWHERE } from '../attackReach'
import type { MiniBossBehaviour, MiniBossSpec } from './types'
import {
  buildSawGyro, poseSawGyro, newGyroPose, buildSawBlade, poseSawBlade, GYRO_COLORS, GYRO_SCALE, GYRO_CORE_Y, type GyroPose
} from '../../models/miniBoss/sawGyro'
import { faceTo, moveBody, carryBody, distToPlayer, keepInRoom, roomBox, floorLayer, teleRing, near, ease, TAU, sprung, toPillar, type PoseVel } from './kit'
import { chill } from '../constants'
import { closer, hurry, warned } from '../foresight'
import { fxLayer, alignFx } from './worldFx'
import { GyroHeat, LANES, halfEllipse, straight, wayAt, type Way } from '../../fx/gyroHeat'
import { TELE_ORANGE } from '../../fx/markers'
import { figureRig } from '../../models/figureRigs'
import { pushHud } from '../../state/hud'

/**
 * ─── The Saw Gyro (Rotor Run) ────────────────────────────────────────────────
 *
 * A battle top. Where the Rotor Master fights from the air with drones and
 * downdrafts, this one owns the floor: it spins, bounces and throws saws.
 *
 *  - RICOCHET (red: get off its path). It leans back on its point and spins
 *    up (RICO_TELE) — a rising whine, sparks pouring off its teeth, its
 *    shots TINKing off the blur — while its path is drawn on the floor: the
 *    run to the first wall and the bounce off it. Then it shoots off along
 *    it at RICO_SPEED and caroms round the room, each new leg drawn as it
 *    bounces. A full charge shot breaks the spin (a guard break).
 *  - DIZZY: after a big ricochet (RICO_BOUNCES walls) it runs down and
 *    wobbles round on its point, the petals on its crown fall open and its
 *    gyro core is bare (DIZZY_T) — the punish window (a stun: hits there
 *    count extra, the core is its weak spot).
 *  - SAW BLADES (red). It squats and its skirt flares (BLADE_TELE) while
 *    two lanes — three from half health — are drawn on the floor from it;
 *    then it flings a saw blade down each, rolling to the wall.
 *  - WHIRL (orange: block, or step out of its way). It rides loops at him:
 *    half an ellipse from where it is to just past him, the next one back,
 *    each on the floor before it is on it (the first for WHIRL_TELE, the
 *    others from the middle of the one before). It runs so hard that nothing
 *    stuns it meanwhile (`steady`): a shot hurts, a perfect block saves him,
 *    neither stops it.
 *
 * Its entrance: it drops from above spinning, lands with a shock ring and
 * spins up (INTRO_T).
 */

export const INTRO_T = 2.3
const INTRO_DROP = 0.55
/** The ricochet: wind-up (s), speed (m/s), the walls it caroms off before it
 *  runs down (more from half health), the dizzy spell after (s). */
export const RICO_TELE = 1.15
export const RICO_SPEED = 16.25
export const RICO_BOUNCES = 3
export const DIZZY_T = 2.4
const RICO_MAX_T = 4.5
/** The blades: wind-up (s), speed (m/s), lane spread (rad), reach (m). */
export const BLADE_TELE = 0.95
export const BLADE_SPEED = 9
const BLADE_SPREAD = 0.42
const BLADE_R = 0.5
const BLADE_GAP = 0.14
const LANE_W = 0.9
/** The whirl: wind-up (s), speed (m/s), how many half ellipses it rides (more
 *  from half health), how far past him one ends (m), the shortest (m). */
export const WHIRL_TELE = 0.95
export const WHIRL_SPEED = 8.5
export const WHIRL_ARCS = 4
export const WHIRL_PAST = 3
const WHIRL_MIN = 4.5
const RED = '#ff2d3f'

type Attack = 'ricochet' | 'blades' | 'whirl'

export interface SawBlade {
  x: number
  z: number
  ax: number
  az: number
  len: number
  /** Distance rolled (m), the delay before it goes (s). */
  run: number
  wait: number
  live: boolean
  hit: boolean
  /** Sent back by a perfect block: it rolls home, cyan sparks off it. */
  back: boolean
  rig: Rig
  way: Way
}

/** A way drawn on the floor this tick. */
interface Shown { way: Way; half: number; show: number; run: number; cuts: boolean; tint: Color | string }

export interface GyroMem {
  /** Its sprung pose channels' velocities (`kit.ts` `sprung`). */
  vel: PoseVel
  pose: GyroPose
  attack: Attack | ''
  /** The ricochet's heading (unit) and the walls it has struck. */
  vx: number
  vz: number
  bounces: number
  blades: SawBlade[]
  /** The way it is on (a leg of the ricochet, a half of the whirl's
   *  ellipses), how far along it is (0..1), and the one after it. */
  way: Way | null
  run: number
  next: Way | null
  /** Halves of an ellipse still to ride after this one. */
  arcs: number
  /** What lies on the floor (one per lane of `GyroHeat`). */
  ways: Array<Shown | null>
  /** Its heat on the floor and round it (none without a scene: the tests). */
  hot: GyroHeat | null
  floor: Group | null
  drawn: number
  phase2: boolean
  side: number
  spin: number
  layer: Group | null
  burst: boolean
}

const fy = (e: Enemy): number => e.floor ?? 0

const ensureFx = (w: World, e: Enemy, m: GyroMem): void => {
  if (!m.hot && e.root.parent) {
    m.floor = floorLayer(e, m.floor)
    m.hot = new GyroHeat(fy(e))
    m.floor.add(m.hot.root)
  }
  if (m.layer) return
  m.layer = fxLayer(e)
  for (let k = 0; k < 3; k++) {
    const rig = buildSawBlade()
    rig.root.visible = false
    m.layer.add(rig.root)
    m.blades.push({ x: 0, z: 0, ax: 0, az: 1, len: 0, run: 0, wait: 0, live: false, hit: false, back: false, rig, way: straight(0, 0, 0, 1) })
  }
}

/** Way `k` lies on the floor this tick. */
const show = (m: GyroMem, k: number, way: Way | null, half: number, clear: number, run = 0, cuts = false, tint: Color | string = RED): void => {
  if (way) m.ways[k] = { way, half, show: clear, run, cuts, tint }
}

/** From (x, z) along (ax, az) to the edge of `box`: the distance and which
 *  wall (true: an x wall, so the bounce flips ax). */
export const toWall = (box: readonly [number, number, number, number], x: number, z: number, ax: number, az: number): { t: number; xWall: boolean } => {
  const [x0, z0, x1, z1] = box
  const tx = ax > 1e-6 ? (x1 - x) / ax : ax < -1e-6 ? (x0 - x) / ax : Infinity
  const tz = az > 1e-6 ? (z1 - z) / az : az < -1e-6 ? (z0 - z) / az : Infinity
  return tx < tz ? { t: Math.max(0, tx), xWall: true } : { t: Math.max(0, tz), xWall: false }
}

/** Where along a half of the whirl's ellipses the pillar is looked for. */
const CLOSE = [0.12, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1]

const rideBox = (e: Enemy, room: Room) => roomBox(room, e.def.radius + 0.15)

/** A leg of the ricochet from (x, z) along (ax, az): how long until a wall or
 *  the cover pillar stops it, and which way it goes from there. */
const leg = (w: World, e: Enemy, room: Room, x: number, z: number, ax: number, az: number): { t: number; ax: number; az: number } => {
  const a = toWall(rideBox(e, room), x, z, ax, az)
  const p = toPillar(w.map, x, z, ax, az, e.def.radius)
  if (p.t >= a.t) return { t: a.t, ax: a.xWall ? -ax : ax, az: a.xWall ? az : -az }
  const into = 2 * (ax * p.nx + az * p.nz)
  return { t: p.t, ax: ax - into * p.nx, az: az - into * p.nz }
}

/** Draw the ricochet's path from where it stands: this leg to the wall or the
 *  pillar, and the leg after the bounce. */
const drawPath = (w: World, e: Enemy, m: GyroMem, room: Room): void => {
  const a = leg(w, e, room, e.x, e.z, m.vx, m.vz)
  const hx = e.x + m.vx * a.t
  const hz = e.z + m.vz * a.t
  m.way = straight(e.x, e.z, hx, hz)
  m.run = 0
  const b = leg(w, e, room, hx, hz, a.ax, a.az)
  m.next = straight(hx, hz, hx + a.ax * Math.min(b.t, 7), hz + a.az * Math.min(b.t, 7))
}

/** Half an ellipse from (x, z) that runs right over where Flux stands and ends
 *  well past him, round the side it goes (the other where a wall is in the way
 *  there), inside its room and clear of the cover pillar. With him close by
 *  against a wall or behind the pillar it swings back out into the room
 *  instead, and comes at him from there. */
export const planArc = (w: World, e: Enemy, m: { side: number }, room: Room, x: number, z: number): Way => {
  const [x0, z0, x1, z1] = rideBox(e, room)
  const posts = w.map.pillars.filter(p => !p.gone && p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1)
  const clear = (px: number, pz: number): boolean => posts.every(p => Math.hypot(px - p.x, pz - p.z) >= p.r + e.def.radius)
  const into = (px: number, pz: number): [number, number] => [Math.min(x1, Math.max(x0, px)), Math.min(z1, Math.max(z0, pz))]
  /** A way `long` m long that comes by what stands `d` m off at angle `to`. */
  const bend = (to: number, d: number, long: number): Way | null => {
    for (const k of [1, 0.7, 0.4]) {
      const out = k * Math.min(2.8, Math.max(1.3, 0.3 * long))
      // Where along it that is: as far from its start
      let lo = 0
      let hi = 1
      for (let n = 0; n < 20; n++) {
        const s = (lo + hi) / 2
        if (Math.hypot((long * (1 - Math.cos(Math.PI * s))) / 2, out * Math.sin(Math.PI * s)) < d) lo = s
        else hi = s
      }
      const off = Math.atan2(out * Math.sin(Math.PI * lo), (long * (1 - Math.cos(Math.PI * lo))) / 2)
      for (const side of [m.side, -m.side]) {
        const a = to + off * Math.sign(side)
        const way = halfEllipse(x, z, x + Math.sin(a) * long, z + Math.cos(a) * long, out * Math.sign(side))
        const fits = [0.15, 0.3, 0.5, 0.7, 0.85, 1].every((s) => {
          const [px, pz] = wayAt(way, s)
          return px >= x0 - 0.01 && px <= x1 + 0.01 && pz >= z0 - 0.01 && pz <= z1 + 0.01
        }) && (!posts.length || CLOSE.every(s => clear(...wayAt(way, s))))
        if (fits) { m.side = side; return way }
      }
    }
    return null
  }
  const [tx, tz] = into(w.player.x, w.player.z)
  const d = Math.hypot(tx - x, tz - z)
  const to = d < 0.3 ? e.yaw : Math.atan2(tx - x, tz - z)
  for (const past of [WHIRL_PAST, 2.3, 1.2, 0]) {
    const long = Math.max(d + past, past === WHIRL_PAST ? WHIRL_MIN : 3)
    const way = bend(to, Math.max(0.3, d), long)
    if (way) return way
  }
  if (d > 3 && toPillar(w.map, x, z, (tx - x) / d, (tz - z) / d, e.def.radius).t >= d) return straight(x, z, tx, tz)
  // Out towards the middle of its room
  const back = Math.atan2((x0 + x1) / 2 - x, (z0 + z1) / 2 - z)
  for (let k = 0; k < 24; k++) {
    const turn = (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 0.26
    const way = bend(back + turn, WHIRL_MIN, WHIRL_MIN)
    if (way) return way
  }
  return straight(x, z, ...into(x + Math.sin(back) * WHIRL_MIN, z + Math.cos(back) * WHIRL_MIN))
}

/** On along its half of an ellipse for a tick: true at its end. */
const rideArc = (w: World, e: Enemy, m: GyroMem, v: number, dt: number): boolean => {
  v *= chill(e)
  const way = m.way!
  const a = Math.PI * m.run
  const bent = way.vx !== 0 || way.vz !== 0
  const per = bent ? Math.PI * Math.hypot(way.ux * Math.sin(a) + way.vx * Math.cos(a), way.uz * Math.sin(a) + way.vz * Math.cos(a)) : way.len
  m.run = Math.min(1, m.run + (v * dt) / Math.max(0.5, per))
  const [x, z] = wayAt(way, m.run)
  // (Shouldered aside by him it slides round and back onto its line, never through)
  const off = Math.hypot(x - e.x, z - e.z)
  const step = Math.min(1, (v * 1.45 * dt) / Math.max(1e-6, off))
  const got = carryBody(w, e, (x - e.x) * step, (z - e.z) * step)
  return m.run >= 1 || (got < 0.3 && m.run > 0.05)
}

/** How far each move reaches when it starts (m; `sim/attackReach.ts`, #180). */
export const GYRO_REACH: Record<Attack, number> = {
  // It ricochets at him wall to wall; the blades fly till they hit something;
  // the whirl's ways are laid to where he is.
  ricochet: ANYWHERE, blades: ANYWHERE, whirl: ANYWHERE
}

const pick = (m: GyroMem, d: number): Attack => {
  // Never the same twice; from afar rather the ricochet, close by the others
  const odds: Array<[Attack, number]> = [['ricochet', d > 7 ? 0.5 : d < 4 ? 0.28 : 0.38], ['blades', 0.3], ['whirl', 0.36]]
  const left = odds.filter(([a]) => a !== m.attack)
  let q = Math.random() * left.reduce((s, o) => s + o[1], 0)
  return left.find(([, o]) => (q -= o) <= 0)?.[0] ?? left[0]![0]
}

/** It starts attack `a` (the boss lab starts them by name). */
export const beginGyro = (w: World, e: Enemy, m: GyroMem, a: Attack, room: Room): void => {
  ensureFx(w, e, m)
  e.step = a === m.attack ? e.step + 1 : 0
  m.attack = a
  e.attack = a
  e.state = 'tele'
  e.st = 0
  e.hitPlayer = false
  // Red is the body itself coming; a blade is a projectile: any shield takes it
  e.teleRed = a === 'ricochet'
  const tempo = m.phase2 ? 0.88 : 1
  const dx = w.player.x - e.x
  const dz = w.player.z - e.z
  const d = Math.hypot(dx, dz) || 1
  if (a === 'ricochet') {
    e.teleDur = warned(w, e, RICO_TELE * tempo)
    m.vx = dx / d
    m.vz = dz / d
    m.bounces = 0
    drawPath(w, e, m, room)
    w.sfx('charge2', e.x, e.z)
  } else if (a === 'whirl') {
    e.teleDur = warned(w, e, WHIRL_TELE * tempo)
    m.arcs = WHIRL_ARCS - 1 + (m.phase2 ? 2 : 0)
    if (Math.random() < 0.5) m.side = -m.side
    m.way = planArc(w, e, m, room, e.x, e.z)
    m.next = null
    m.run = 0
    w.sfx('charge2', e.x, e.z)
  } else {
    e.teleDur = warned(w, e, BLADE_TELE * tempo)
    const n = m.phase2 ? 3 : 2
    const to = Math.atan2(dx, dz)
    const box = roomBox(room, 0.4)
    m.blades.forEach((b, k) => {
      b.live = false
      b.rig.root.visible = false
      if (k >= n) { b.len = 0; return }
      // Two lanes either side of him; three: one straight at him as well.
      const off = n === 2 ? (k === 0 ? -0.5 : 0.5) : k - 1
      const a = to + off * BLADE_SPREAD
      b.ax = Math.sin(a)
      b.az = Math.cos(a)
      b.x = e.x + b.ax * (e.def.radius + 0.2)
      b.z = e.z + b.az * (e.def.radius + 0.2)
      b.len = toWall(box, b.x, b.z, b.ax, b.az).t
      b.run = 0
      b.wait = k * BLADE_GAP
      b.hit = false
      b.back = false
      b.way = straight(b.x, b.z, b.x + b.ax * b.len, b.z + b.az * b.len)
    })
    w.sfx('trapClick', e.x, e.z)
  }
}

/** The blades roll down their lanes, cutting into the floor; a lane goes with its blade, the cut cools. */
const tickBlades = (w: World, e: Enemy, m: GyroMem, dt: number): boolean => {
  let any = false
  const y0 = fy(e)
  for (const [k, b] of m.blades.entries()) {
    if (!b.live) continue
    if (b.wait > 0) { b.wait -= dt; any = true; show(m, k, b.way, LANE_W / 2, 0.8, 0, false, TELE_ORANGE); continue }
    if (b.back) {
      // Home again along its own cut, into the machine that threw it
      b.run -= BLADE_SPEED * 1.5 * dt
      const x = b.x + b.ax * b.run
      const z = b.z + b.az * b.run
      const struck = Math.hypot(e.x - x, e.z - z) < e.def.radius + BLADE_R
      if (struck || b.run <= 0) {
        b.live = false
        b.rig.root.visible = false
        w.fx.sparks(x, y0 + 0.5, z, '#7ff4ff', 16, 7, 0.2)
        if (struck) w.strikeBack?.(e, Math.round(e.dmg * 0.7), x, y0 + 0.6, z)
        continue
      }
      any = true
      if (Math.random() < 0.6) w.fx.emit({ x, y: y0 + 0.05, z, vy: 2, color: '#7ff4ff', size: 0.2, sizeEnd: 0.02, life: 0.25, gravity: 8 })
      continue
    }
    b.run += BLADE_SPEED * dt
    if (b.run >= b.len) {
      b.live = false
      b.rig.root.visible = false
      const ex = b.x + b.ax * b.len
      const ez = b.z + b.az * b.len
      w.fx.sparks(ex, y0 + 0.4, ez, '#ffe07a', 14, 6, 0.18)
      m.hot?.lane(k, b.way, LANE_W / 2, 0.02, 1, true)
      w.sfx('bonk', ex, ez)
      continue
    }
    any = true
    show(m, k, b.way, LANE_W / 2, 0.75, b.run / b.len, true, TELE_ORANGE)
    const x = b.x + b.ax * b.run
    const z = b.z + b.az * b.run
    if (Math.random() < 0.5) w.fx.emit({ x, y: y0 + 0.05, z, vy: 2, color: '#ffcf4a', size: 0.18, sizeEnd: 0.02, life: 0.25, gravity: 8 })
    if (!b.hit && near(w, x, z, BLADE_R)) {
      b.hit = true
      // (From where it came, not where it is: touching him it may already be past his middle)
      const r = w.hitPlayer(e, Math.round(e.dmg * 0.7), { blockable: true, fromX: x - b.ax * 2, fromZ: z - b.az * 2, kind: 'shot' })
      if (r === 'parry') b.back = true
      else if (r === 'block') {
        // It breaks on the shield
        b.live = false
        b.rig.root.visible = false
        w.fx.sparks(x, y0 + 0.5, z, '#ffe07a', 14, 6, 0.18)
        w.sfx('bonk', x, z)
      }
    }
  }
  return any
}

export const SAW_GYRO_AI: MiniBossBehaviour<GyroMem> = {
  init: () => ({
    pose: newGyroPose(), vel: {}, attack: '', vx: 0, vz: 1, bounces: 0, blades: [], phase2: false, side: 1, spin: 4,
    way: null, run: 0, next: null, arcs: 0, ways: new Array<Shown | null>(LANES).fill(null), hot: null, floor: null, drawn: -1,
    layer: null, burst: false
  }),

  dress(w, e, m) {
    ensureFx(w, e, m)
  },

  intro(w, e, m, _room, dt) {
    ensureFx(w, e, m)
    const p = m.pose
    const y0 = fy(e)
    // Down from above, spinning…
    const k = Math.min(1, e.st / INTRO_DROP)
    e.y = 7 * (1 - k) * (1 - k)
    m.spin = ease(m.spin, e.st < INTRO_DROP ? 10 : e.st < INTRO_T - 0.6 ? 26 : 12, 3, dt)
    if (k >= 1 && !m.burst) {
      m.burst = true
      if (m.hot) m.hot.ring(e.x, e.z, 3.4)
      else w.shocks.spawn(e.x, y0 + 0.06, e.z, 3.4, GYRO_COLORS.hot, 0.5)
      w.fx.sparks(e.x, y0 + 0.4, e.z, '#ffe07a', 26, 9, 0.22)
      w.shake(0.35)
      w.sfx('stomp', e.x, e.z)
      w.sfx('charge3', e.x, e.z)
    }
    // …then it spins up where it landed, sparks off its skirt.
    const rev = e.st > INTRO_DROP + 0.2 && e.st < INTRO_T - 0.5 ? 1 : 0
    p.spinUp = sprung(p.spinUp, m.vel, 'spinUp', rev * 0.6, 6, dt)
    p.heat = ease(p.heat, 1 + rev, 6, dt)
    if (rev && Math.random() < 0.6) {
      const a = Math.random() * TAU
      w.fx.emit({ x: e.x + Math.sin(a) * 1.25, y: y0 + 0.75, z: e.z + Math.cos(a) * 1.25, vx: Math.cos(a) * 5, vy: 1.5, vz: -Math.sin(a) * 5, color: '#ffd24a', size: 0.16, sizeEnd: 0.02, life: 0.3, gravity: 8 })
    }
    faceTo(e, w.player.x, w.player.z, 4, dt)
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
    if (!m.phase2 && e.hp < e.maxHp * 0.5) {
      m.phase2 = true
      pushHud({ t: 'flash', color: GYRO_COLORS.hot, strength: 0.25 })
    }
    let spinUp = 0
    let flare = 0
    let rush = 0
    let heat = 1
    let spin = 9
    let sway = 1
    m.ways.fill(null)
    switch (e.state) {
      case 'engage': {
        // It drifts round him at mid range, humming.
        faceTo(e, w.player.x, w.player.z, 4, dt)
        const nx = (e.x - w.player.x) / (d || 1)
        const nz = (e.z - w.player.z) / (d || 1)
        let mx = -nz * m.side * 0.9
        let mz = nx * m.side * 0.9
        if (d > 7.5 * closer(e)) { mx -= nx; mz -= nz } else if (d < 4.5 * closer(e)) { mx += nx; mz += nz }
        const ml = Math.hypot(mx, mz) || 1
        const sp = hurry(e, e.def.speed, d, 7.5 * closer(e))
        if (moveBody(w, e, (mx / ml) * sp * dt, (mz / ml) * sp * dt) < 0.3) m.side = -m.side
        if (Math.random() < dt * 0.25) m.side = -m.side
        e.cd -= dt
        const a = e.cd <= 0 ? pick(m, d) : null
        if (a) beginGyro(w, e, m, a, room)
        break
      }
      case 'tele': {
        const k = Math.min(1, e.st / e.teleDur)
        teleRing(e, k, m.attack !== 'whirl', 1.7)
        heat = 1 + 1.4 * k
        if (m.attack === 'ricochet') {
          spinUp = Math.min(1, k * 1.5)
          spin = 9 + 30 * k
          const lit = 0.35 + 0.5 * k + (k > 0.75 ? 0.15 * Math.sin(e.st * 40) : 0)
          show(m, 0, m.way, e.def.radius, lit)
          show(m, 1, m.next, e.def.radius, lit * 0.55)
          faceTo(e, e.x + m.vx, e.z + m.vz, 6, dt)
          // Sparks pour off the teeth, more and more.
          for (let n = 0; n < 1 + Math.floor(3 * k); n++) {
            const a = Math.random() * TAU
            w.fx.emit({ x: e.x + Math.sin(a) * 1.3, y: y0 + 0.72, z: e.z + Math.cos(a) * 1.3, vx: Math.cos(a) * 6, vy: 1 + Math.random() * 2, vz: -Math.sin(a) * 6, color: Math.random() < 0.5 ? '#ffd24a' : '#ff7a2a', size: 0.18, sizeEnd: 0.02, life: 0.35, gravity: 8 })
          }
          if (e.st >= e.teleDur * 0.55 && e.st - dt < e.teleDur * 0.55) w.sfx('charge3', e.x, e.z)
        } else if (m.attack === 'whirl') {
          // It winds itself up on the spot, leaning the way it will go
          spin = 9 + 34 * k
          spinUp = 0.45 * k
          heat = 1 + 2 * k
          show(m, 0, m.way, e.def.radius, 0.35 + 0.5 * k + (k > 0.75 ? 0.15 * Math.sin(e.st * 40) : 0), 0, false, TELE_ORANGE)
          faceTo(e, w.player.x, w.player.z, 5, dt)
        } else {
          flare = Math.min(1, k * 1.7)
          spin = 9 + 14 * k
          for (const [n, b] of m.blades.entries()) if (b.len > 0) show(m, n, b.way, LANE_W / 2, 0.35 + 0.5 * k + (k > 0.75 ? 0.12 * Math.sin(e.st * 40) : 0), 0, false, TELE_ORANGE)
          faceTo(e, w.player.x, w.player.z, 3, dt)
        }
        if (e.st >= e.teleDur) {
          e.state = 'act'
          e.st = 0
          e.ring.visible = false
          if (m.attack !== 'blades') w.sfx('dash', e.x, e.z)
          else {
            for (const b of m.blades) b.live = b.len > 0
            w.sfx('bladeWhoosh', e.x, e.z)
          }
        }
        break
      }
      case 'act': {
        if (m.attack === 'ricochet') {
          rush = 1
          sway = 0
          spin = 40
          heat = 2.2
          const box = rideBox(e, room)
          const frac = moveBody(w, e, m.vx * RICO_SPEED * dt, m.vz * RICO_SPEED * dt)
          m.run = Math.min(1, m.run + (RICO_SPEED * dt * frac) / Math.max(0.1, m.way?.len ?? 1))
          const [x0, z0, x1, z1] = box
          const hitX = (e.x <= x0 + 0.02 && m.vx < 0) || (e.x >= x1 - 0.02 && m.vx > 0)
          const hitZ = (e.z <= z0 + 0.02 && m.vz < 0) || (e.z >= z1 - 0.02 && m.vz > 0)
          keepInRoom(e, room)
          if (Math.random() < 0.8) w.fx.emit({ x: e.x, y: y0 + 0.05, z: e.z, vy: 2.5, color: '#ffcf4a', size: 0.22, sizeEnd: 0.02, life: 0.3, gravity: 8 })
          if (!e.hitPlayer && near(w, e.x, e.z, e.def.radius + 0.1)) {
            e.hitPlayer = true
            // A perfect block stops the ricochet cold: the parry stuns it (#172).
            if (w.hitPlayer(e, Math.round(e.dmg * 1.2), { blockable: false, parryable: true, fromX: e.x, fromZ: e.z, kind: 'melee' }) === 'parry') {
              break
            }
          }
          // (A hair before it touches: moving on it would slide round the pillar)
          const post = toPillar(w.map, e.x, e.z, m.vx, m.vz, e.def.radius)
          const hitPost = !hitX && !hitZ && post.t < RICO_SPEED * dt
          if (hitX || hitZ || hitPost || (frac < 0.35 && e.st > 0.05)) {
            // A wall or the pillar: off it, sparks, a thud.
            if (hitX) m.vx = -m.vx
            if (hitZ) m.vz = -m.vz
            if (hitPost) {
              const into = 2 * (m.vx * post.nx + m.vz * post.nz)
              m.vx -= into * post.nx
              m.vz -= into * post.nz
            } else if (!hitX && !hitZ) { m.vx = -m.vx; m.vz = -m.vz }
            m.bounces++
            w.fx.sparks(e.x, y0 + 0.7, e.z, '#ffe07a', 20, 8, 0.2)
            w.fx.flash(e.x, y0 + 0.8, e.z, '#ffb44a', 2.4, 0.12)
            m.hot?.ring(e.x, e.z, 2.2)
            w.shake(0.25)
            w.sfx('bonk', e.x, e.z)
            if (m.bounces >= RICO_BOUNCES + (m.phase2 ? 1 : 0)) {
              // Run down against the last wall: dizzy, its core bare.
              e.state = 'stun'
              e.st = 0
              e.stunT = DIZZY_T
              pushHud({ t: 'text', x: e.x, y: y0 + 2.4, z: e.z, key: 'combat.dizzy', color: '#ffe07a' })
              break
            }
            e.hitPlayer = false
            drawPath(w, e, m, room)
          }
          show(m, 0, m.way, e.def.radius, 0.85, m.run)
          show(m, 1, m.next, e.def.radius, 0.45)
          if (e.st > RICO_MAX_T) { e.state = 'recover'; e.st = 0 }
        } else if (m.attack === 'whirl') {
          spin = 44
          rush = 0.25
          heat = 2.6
          faceTo(e, w.player.x, w.player.z, 7, dt)
          const done = rideArc(w, e, m, WHIRL_SPEED * (m.phase2 ? 1.12 : 1), dt)
          keepInRoom(e, room)
          // From the middle of this one the next lies there, to where he is now
          if (!m.next && m.arcs > 0 && m.run >= 0.5) m.next = planArc(w, e, m, room, ...wayAt(m.way!, 1))
          if (Math.random() < 0.8) w.fx.emit({ x: e.x, y: y0 + 0.05, z: e.z, vx: (Math.random() - 0.5) * 3, vy: 2.5, vz: (Math.random() - 0.5) * 3, color: '#ffcf4a', size: 0.2, sizeEnd: 0.02, life: 0.3, gravity: 8 })
          // (Nothing stops it, a perfect block neither: that one only saves him)
          // Once a pass: it has to leave him before it can catch him again
          if (e.hitPlayer) e.hitPlayer = near(w, e.x, e.z, e.def.radius + 0.35)
          else if (near(w, e.x, e.z, e.def.radius + 0.05)) {
            e.hitPlayer = true
            w.hitPlayer(e, Math.round(e.dmg * 0.6), { blockable: true, fromX: e.x, fromZ: e.z, kind: 'melee' })
          }
          if (done) {
            if (m.arcs <= 0) {
              e.state = 'recover'
              e.st = 0
              break
            }
            m.arcs--
            m.way = m.next ?? planArc(w, e, m, room, e.x, e.z)
            m.next = null
            m.run = 0
            w.sfx('dash', e.x, e.z)
          }
          show(m, 0, m.way, e.def.radius, 0.85, m.run, false, TELE_ORANGE)
          show(m, 1, m.next, e.def.radius, 0.6, 0, false, TELE_ORANGE)
        } else {
          flare = 1 - Math.min(1, e.st / 0.4)
          if (!tickBlades(w, e, m, dt) && e.st > 0.3) { e.state = 'recover'; e.st = 0 }
        }
        break
      }
      case 'recover': {
        faceTo(e, w.player.x, w.player.z, 3, dt)
        spin = 6
        if (e.st > (m.phase2 ? 0.6 : 0.85)) {
          e.state = 'engage'
          e.st = 0
          e.cd = e.def.cooldown * (m.phase2 ? 0.75 : 1) * (0.8 + Math.random() * 0.4)
        }
        break
      }
    }
    keepInRoom(e, room)
    if (m.hot) {
      m.ways.forEach((q, k) => { if (q) m.hot!.lane(k, q.way, q.half, q.show, q.run, q.cuts, q.tint) })
      const v = dt > 0 ? Math.hypot(e.x - e.px, e.z - e.pz) / dt : 0
      m.hot.groove(e.x, e.z, e.state === 'act' && m.attack !== 'blades' ? 1 : Math.min(0.35, v / 9))
    }
    // It leans the way it runs, as a top does
    const [mx, mz] = dt > 0 ? [(e.x - e.px) / dt, (e.z - e.pz) / dt] : [0, 0]
    const hard = Math.min(1, Math.hypot(mx, mz) / WHIRL_SPEED) * sway / Math.max(0.001, Math.hypot(mx, mz))
    p.leanZ = sprung(p.leanZ, m.vel, 'leanZ', (mx * Math.sin(e.yaw) + mz * Math.cos(e.yaw)) * hard, 8, dt)
    p.leanX = sprung(p.leanX, m.vel, 'leanX', (mx * Math.cos(e.yaw) - mz * Math.sin(e.yaw)) * hard, 8, dt)
    m.spin = ease(m.spin, spin, 4, dt)
    p.spinUp = sprung(p.spinUp, m.vel, 'spinUp', spinUp, 10, dt)
    p.flare = sprung(p.flare, m.vel, 'flare', flare, 12, dt)
    p.rush = sprung(p.rush, m.vel, 'rush', rush, 10, dt)
    p.heat = ease(p.heat, heat, 8, dt)
  },

  dying(w, e, m, dt) {
    const p = m.pose
    for (const b of m.blades) { b.live = false; b.rig.root.visible = false }
    p.dying = Math.min(1, e.deathT / 1.1)
    p.dizzy = ease(p.dizzy, 1, 6, dt)
    p.heat = ease(p.heat, 2.4, 6, dt)
    m.spin = ease(m.spin, 0, 2, dt)
    if (Math.random() < dt * 16) {
      const a = Math.random() * TAU
      w.fx.orbBurst(e.x + Math.sin(a) * 0.8, fy(e) + 0.5 + Math.random() * 1.2, e.z + Math.cos(a) * 0.8, Math.random() < 0.5 ? GYRO_COLORS.hot : GYRO_COLORS.core, 0.6)
      w.shake(0.1)
    }
  },

  pose(e, m, time) {
    const p = m.pose
    const dt = Math.min(0.1, Math.max(0, time - p.time))
    p.time = time
    // The spin (and its dizzy run-down, a stun the framework runs).
    const dizzy = e.state === 'stun' ? 1 : 0
    p.dizzy = e.state === 'dead' ? p.dizzy : ease(p.dizzy, dizzy, dizzy ? 6 : 3, dt)
    // (Out of the dizzy run-down it spins back up, not at once.)
    p.spinRate = ease(p.spinRate, e.state === 'stun' ? 3 : m.spin, 5, dt)
    const rate = p.spinRate
    p.spinA = (p.spinA + rate * dt) % TAU
    p.sawA = (p.sawA + rate * 1.6 * dt) % TAU
    poseSawGyro(e.rig, p)
    if (m.hot) {
      const { x, z } = e.root.position
      m.hot.whirl(x, z, e.offstage || e.state === 'dead' ? 0 : Math.min(1, Math.max(p.spinUp, p.rush * 0.85, e.state === 'act' && m.attack === 'whirl' ? 0.8 : 0)))
      m.hot.update(m.drawn < 0 ? 0 : Math.max(0, Math.min(0.1, time - m.drawn)))
      m.drawn = time
    }
    if (!m.layer) return
    alignFx(e, m.layer)
    for (const b of m.blades) {
      if (!b.live || b.wait > 0) { b.rig.root.visible = false; continue }
      b.rig.root.visible = true
      b.rig.root.position.set(b.x + b.ax * b.run, 0, b.z + b.az * b.run)
      b.rig.root.rotation.y = Math.atan2(b.ax, b.az)
      poseSawBlade(b.rig, b.run / 0.42)
    }
  },

  clear(_w, e, m) {
    m.ways.fill(null)
    m.hot?.clear()
    // A stun or its death stops the blades where they are: they break up.
    for (const b of m.blades) {
      b.live = false
      b.rig.root.visible = false
    }
    if (e.state === 'dead') m.spin = 0
  },

  // Spinning up and mid-ricochet, its whirling skirt turns every shot (a
  // full charge breaks it like any guard: a stun).
  guarded(e, m) {
    return m.attack === 'ricochet' && (e.state === 'tele' || e.state === 'act')
  },

  // Nothing stuns it out of its whirl.
  steady(e, m) {
    return m.attack === 'whirl' && (e.state === 'tele' || e.state === 'act')
  },

  // Dizzy, its core spits
  reeling(w, e, _m, dt) {
    if (Math.random() < dt * 14) {
      const a = Math.random() * TAU
      w.fx.emit({ x: e.x + Math.sin(a) * 0.25, y: fy(e) + GYRO_CORE_Y * GYRO_SCALE, z: e.z + Math.cos(a) * 0.25, vx: Math.sin(a) * 2, vy: 2 + Math.random() * 2, vz: Math.cos(a) * 2, color: Math.random() < 0.6 ? GYRO_COLORS.core : '#ffffff', size: 0.16, sizeEnd: 0.02, life: 0.45, gravity: 7 })
    }
  }
}

export const SAW_GYRO: MiniBossSpec<GyroMem> = {
  id: 'sawGyro',
  sector: 'rotor',
  nameKey: 'miniboss.sawGyro',
  guardHint: 'miniboss.guard.sawGyro',
  reach: GYRO_REACH,
  def: {
    kind: 'miniboss', hp: 590, dmg: 18, speed: 3, radius: 1.2, hitR: 1.3, aimY: 1.0, fly: 0,
    aggro: 30, range: [4.5, 7.5], xp: 175, bolts: [26, 40], cooldown: 1.125, tele: RICO_TELE, unblockable: true, armor: 1,
    // The gyro core on its crown.
    weak: { part: 'core', up: GYRO_CORE_Y * GYRO_SCALE, fwd: 0, side: 0, r: 0.4 },
    color: GYRO_COLORS.hot
  },
  build: () => figureRig('sawGyro') ?? buildSawGyro(),
  behaviour: SAW_GYRO_AI
}
