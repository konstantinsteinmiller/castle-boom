import { Group, Object3D, Quaternion, Vector3 } from 'three'
import { TELE_RED } from '../../fx/teleRing'
import type { Enemy, World } from '../world'
import type { Room } from '../../world/levelGen'
import { PLAYER_R, chill } from '../constants'
import { firstInReach, ANYWHERE } from '../reach'
import type { MiniBossBehaviour, MiniBossSpec } from './types'
import { buildIcebreakerBrute, poseIcebreakerBrute, newBrutePose, BRUTE_STRIDE, ICEBREAKER_COLORS, ICEBREAKER_SCALE, type BrutePose } from '../../models/miniBoss/icebreakerBrute'
import { stone, paint, staticProp, type Rig } from '../../models/kit'
import { figureRig } from '../../models/figureRigs'
import { toonVC, glowVC } from '../../models/toon'
import { faceTo, moveBody, distToPlayer, keepInRoom, inRoom, inCone, teleRing, near, ease, sweepAside, roomBox, runIn, angDiff, floorLayer, eyeAt, sprung, toPillar, type PoseVel } from './kit'
import { aimAt, aimYaw, hurry, warned } from '../foresight'
import { pushHud } from '../../state/hud'
import { sceneQuality } from '../../engine/quality'
import { snow } from '../../fx/frostWave'
import { BlackIce } from '../../fx/blackIce'
import { BruteIce, CRYSTAL_R, CRYSTAL_TOP, boulderOf } from '../../fx/bruteIce'
import { PuffJet, type JetLook } from '../../fx/houndFire'
import { FloorTell } from '../../fx/floorTell'
import { groundAt } from '../../world/nav'

/**
 * ─── The Icebreaker Brute (Cryo) ─────────────────────────────────────────────
 *
 * The Guardroid grown huge and iced over: a slow, heavy wall of a machine,
 * nothing like the Frost Master's quick android. It lumbers at Flux and
 * fights with the floor and its armour. Five moves, each with a big
 * wind-up, the frost glow flaring and the ring over it, the area drawn on
 * the floor before anything lands:
 *
 *  - ICE SPIKES (red: dodge sideways). Both fists high over its head, leaning
 *    back (SLAM_TELE), while a lane of red rings runs along the floor from it
 *    toward Flux; then it slams the floor and a line of ice spikes bursts up
 *    along the lane, front to back at SPIKE_SPEED. From half health: three
 *    lanes in a fan.
 *  - ICE BOULDER (red). It tears a boulder out of the floor and lifts it over
 *    its head (BOULDER_TELE); halfway through, the landing ring goes down
 *    where Flux stands; then it hurls it in a high arc (BOULDER_FLY) into the
 *    ring.
 *  - ICE SHIELD (no damage: a stance). It plants its feet and raises a slab
 *    of ice in front of its chest (SHIELD_TELE), then holds it for SHIELD_T,
 *    pushing slowly at Flux and turning after him slowly enough to be
 *    out-walked: every shot from the front TINKs off (`guarded`). Its frost
 *    core — the weak spot — is on its back: walk round it. A full charge
 *    breaks the shield like any guard (and stuns it): it falls into its slabs.
 *
 *  - ICE BREATH (red: out of the cone; up close, #253). The Ice Golem's, below.
 *  - BLACK ICE (from two thirds of its health; red, #253). It beats the floor
 *    with both fists and the whole room freezes over: Flux's feet slide
 *    (`World.icePlayer`), and now the slow one is quick. RINK_RUNS times it
 *    gathers itself (RINK_AIM) on a red lane right through him to the far wall
 *    and skates it, faster and faster, until it runs into that wall: there it
 *    stands dazed (RINK_DAZE), its core turned to the room. The room's pillar
 *    in its way, and it is stunned for longer, the ice gone.
 *
 * All of it is the Frost Master's ice (`fx/bruteIce.ts`): the same cut spikes
 * and snow, shards and frost where it strikes; the boulder that flies is the
 * one it lifted.
 *
 * THE ICE GOLEM (`sim/iceGolem.ts`, an ordinary machine of the same stage) is
 * its wild cousin and fights with this very module (`BruteMem.wild`): the same
 * moves bar the black ice, on whatever ledge it stands, and first of all:
 *
 *  - ICE BREATH (red: out of the cone). It throws its head back and draws the
 *    cold in (FROST_TELE) while a cone fills in on the floor, following him until
 *    it locks; then frost pours out of its jaws for FROST_T: hurts and chills.
 *
 * Its entrance: it drops from the ceiling in a burst of frost, then beats
 * its fists overhead (`INTRO_T`; hits TINK off it meanwhile).
 */

export const INTRO_T = 2.6
const INTRO_DROP = 0.55
const INTRO_H = 7
/** The slam: wind-up (s), the lane (m), its spikes' run (m/s), their life (s). */
export const SLAM_TELE = 1.1
export const SPIKE_RANGE = 11
export const SPIKE_HALF = 0.85
export const SPIKE_SPEED = 12
const SPIKE_STEP = 0.9
const SPIKE_LIFE = 1.1
/** The tallest spike's drawn column: its base's radius and its tip's height (m). */
export const SPIKE_R = CRYSTAL_R
export const SPIKE_TOP = CRYSTAL_TOP
/** Spikes every SPIKE_STEP of a lane, and round the boulder's landing (half on a weak device). */
const SPIKES = 5
const CROWN = 14
/** The fan of lanes from half health (rad apart). */
const FAN = 0.38
/** The boulder: wind-up (s; the ring goes down at BOULDER_MARK of it),
 *  flight (s), the blast (m) and its arc's top over the floor (m). */
export const BOULDER_TELE = 1.05
const BOULDER_MARK = 0.45
export const BOULDER_FLY = 1.05
export const BOULDER_R = 1.6
const BOULDER_ARC = 6
/** The boulder's drawn radius, bumps and all (m). */
export const ROCK_R = 0.5 * ICEBREAKER_SCALE * 1.25
/** The shield: raising it (s), holding it (s), the arc it covers either side
 *  of its facing (rad), its turn (rad/s) and push (m/s) while it holds. */
export const SHIELD_TELE = 0.7
export const SHIELD_T = 5
export const SHIELD_ARC = 1.3
const SHIELD_TURN = 1.0
const SHIELD_WALK = 0.9

/** The Ice Golem's breath: wind-up (s; the aim locks for its last FROST_LOCK), how
 *  long it blows (s), the cone's length (m) and half its angle (rad), a bite
 *  every FROST_TICK (s) of FROST_DMG, and the chill it leaves (walk ×, s). */
export const FROST_TELE = 1.1
const FROST_LOCK = 0.35
export const FROST_T = 1.2
export const FROST_RANGE = 6.5
export const FROST_HALF = 0.48
const FROST_TICK = 0.4
const FROST_DMG = 0.4
export const FROST_SLOW = 0.5
const FROST_SLOW_T = 1.4
/** The Steel Hound's jet (`fx/houndFire.ts`), of frost: paler, heavier, it sinks. */
const FROST_JET: JetLook = { n: 130, life: 0.62, size: [0.2, 1.2], speed: 15, drag: 2.1, rise: -0.7, wide: [0.42, 0.14], hot: '#dcf7ff', cool: '#58b8f0', cover: 0.7, thick: 0.9 }
/** The black ice: from this share of its health, its wind-up (s), how often it
 *  skates (the second: under a third of its health), each time's wind-up (s),
 *  the speed it starts with, its push and its top speed (m/s, m/s², m/s), what
 *  it does to who stands there (of its damage), how long the wall dazes it, and the pillar (s). */
export const RINK_AT = 0.67
export const RINK_TELE = 1.35
export const RINK_RUNS: readonly [number, number] = [3, 4]
export const RINK_AIM = 0.85
const RINK_V: readonly [number, number, number] = [5, 22, 14.5]
const RINK_DMG = 1.25
export const RINK_DAZE = 1.35
export const RINK_STUN = 2.4
/** What stands higher or lower than this off its floor is out of its reach (m). */
const LEVEL = 1.7

type Attack = 'slam' | 'boulder' | 'shield' | 'breath' | 'rink'
export type WildAttack = Exclude<Attack, 'rink'>

/** What makes a Brute an Ice Golem. */
export interface Wild {
  /** The size its rig is drawn at. */
  size: number
  /** From half health it slams in a fan and hurries (a champion, an elite). */
  grim: boolean
}

/** `tall`, `wide`: of the tallest; `lx`, `lz`: the way it leans. */
interface Spike { x: number; z: number; t: number; tall: number; wide: number; lx: number; lz: number; obj: Object3D }
interface Lane { ax: number; az: number; len: number; hit: boolean; next: number }

export interface BruteMem {
  /** Its sprung pose channels' velocities (`kit.ts` `sprung`). */
  vel: PoseVel
  pose: BrutePose
  attack: Attack | ''
  /** Its breath: the frost as drawn, its cone on the floor, the bites of this one so far. */
  frost: { jet: PuffJet | null; mark: FloorTell | null; ticks: number }
  /** Its black ice: there, as drawn; what it is at on it, how often it has skated, the lane it is on. */
  rink: { on: boolean; ice: BlackIce | null; at: 'beat' | 'aim' | 'skate' | 'daze'; n: number; ax: number; az: number; len: number; ran: number; post: boolean }
  sinceRink: number
  rinked: boolean
  lanes: Lane[]
  /** The spikes' front, run along every lane (m). */
  front: number
  spikes: Spike[]
  /** The boulder: its target, its flight time so far (−1: none in the air). */
  bx: number
  bz: number
  bt: number
  marked: boolean
  rock: Object3D | null
  /** The shield is up: shots from the front TINK. */
  shieldUp: boolean
  sinceShield: number
  phase2: boolean
  landed: boolean
  layer: Group | null
  /** Its ice as it is drawn (made at its entrance; none without a scene). */
  ice: BruteIce | null
  drawn: number
  /** An Ice Golem (null: the Brute of the challenge room). */
  wild: Wild | null
}

const fy = (e: Enemy): number => e.floor ?? 0

/** The boulder to throw: the one it lifts (drawn in code: a stone like it). */
const makeRock = (rig: Rig): Object3D =>
  boulderOf(rig) ?? staticProp([paint(stone(0.5 * ICEBREAKER_SCALE, 7), ICEBREAKER_COLORS.ice)], [], toonVC(), glowVC(), 0.02)

const makeIce = (e: Enemy, m: BruteMem): BruteIce | null => {
  // (No scene round it: the tests.)
  if (!e.root.parent) return null
  m.layer = floorLayer(e, m.layer)
  const ice = new BruteIce(e.rig)
  m.layer.add(ice.root)
  m.layer.add((m.frost.jet ??= new PuffJet(FROST_JET, (m.wild?.size ?? ICEBREAKER_SCALE) / 1.2, 17)).points)
  if (!m.wild) m.layer.add((m.rink.ice ??= new BlackIce()).mesh)
  return ice
}

const _p = new Vector3()

/** Snow thrown up round (x, z), `n` puffs of it. */
const puffs = (w: World, x: number, y: number, z: number, r: number, n: number): void => {
  for (let k = 0; k < n; k++) {
    const a = Math.random() * Math.PI * 2
    const [s, c] = [Math.sin(a), Math.cos(a)]
    snow(w.fx, x + s * r * Math.random(), y + 0.2 + Math.random() * 0.5, z + c * r * Math.random(), s * 3.5, c * 3.5, k % 3 === 0)
  }
}

/** How far each move reaches when it starts (m; `sim/attackReach.ts`, #180). */
export const BRUTE_REACH: Record<Attack, number> = {
  // The spikes run out along the floor to SPIKE_RANGE.
  slam: SPIKE_RANGE + PLAYER_R,
  // The boulder is thrown onto his spot; the shield is a stance.
  boulder: ANYWHERE, shield: ANYWHERE,
  // Its cone (his body counts in `inCone`); the ice is all over the room.
  breath: FROST_RANGE + PLAYER_R, rink: ANYWHERE
}

/** …and the Ice Golem's. */
export const ICE_GOLEM_REACH: Record<WildAttack, number> = BRUTE_REACH

/** Flux is on its level: what runs over its floor can touch him. */
const level = (w: World, e: Enemy, m: BruteMem): boolean => !m.wild || Math.abs((w.player.y ?? 0) - fy(e)) < LEVEL

/** How far a lane of spikes from it along (ax, az) runs: to the wall, and (on a
 *  ledge) to its edge or the foot of a step. */
const laneRun = (w: World, e: Enemy, m: BruteMem, room: Room, ax: number, az: number): number => {
  let len = 1.2
  while (len < SPIKE_RANGE) {
    const tx = e.x + ax * (len + SPIKE_STEP)
    const tz = e.z + az * (len + SPIKE_STEP)
    const [x, z] = inRoom(room, tx, tz, 0.4)
    if (Math.hypot(x - tx, z - tz) > 0.05) break
    if (m.wild && Math.abs(groundAt(w.map, tx, tz) - fy(e)) > 0.3) break
    len += SPIKE_STEP
  }
  return len
}

/** The Ice Golem's next move: its breath up close, never spikes that end before they reach him. */
const pickWild = (w: World, e: Enemy, m: BruteMem, d: number, room: Room): WildAttack | null => {
  if (m.sinceShield >= 3) return 'shield'
  const close = d <= FROST_RANGE
  const r = Math.random()
  let a: WildAttack = close ? (r < 0.5 ? 'breath' : r < 0.8 ? 'slam' : 'boulder') : r < 0.45 ? 'slam' : 'boulder'
  if (a === m.attack && e.step >= 1) a = a === 'boulder' ? (close ? 'breath' : 'slam') : 'boulder'
  if (a === 'slam' && laneRun(w, e, m, room, (w.player.x - e.x) / (d || 1), (w.player.z - e.z) / (d || 1)) < Math.min(d, SPIKE_RANGE) - 0.6) a = close ? 'breath' : 'boulder'
  return firstInReach(ICE_GOLEM_REACH, d, a, 'boulder')
}

const pick = (e: Enemy, m: BruteMem, d: number): Attack | null => {
  if (m.sinceShield >= (m.phase2 ? 2 : 3)) return 'shield'
  // Hurt, it takes the floor from under him: at once, then every so often
  if (e.hp < e.maxHp * RINK_AT && (!m.rinked || m.sinceRink >= 4)) return 'rink'
  if (m.attack !== 'breath' && d < FROST_RANGE - 0.4 && Math.random() < 0.42) return 'breath'
  let a: Attack = Math.random() < (d > 6.5 ? 0.35 : 0.65) ? 'slam' : 'boulder'
  if (a === m.attack && e.step >= 1) a = a === 'slam' ? 'boulder' : 'slam'
  return firstInReach(BRUTE_REACH, d, a, a === 'slam' ? 'boulder' : 'slam')
}

/** Start a move (its AI; the boss lab picks one by name). */
export const beginBrute = (w: World, e: Enemy, m: BruteMem, a: Attack, room: Room): void => {
  m.sinceRink = a === 'rink' ? 0 : m.sinceRink + 1
  e.step = a === m.attack ? e.step + 1 : 0
  m.attack = a
  e.attack = a
  e.state = 'tele'
  e.st = 0
  e.hitPlayer = false
  e.teleRed = a !== 'shield'
  const tempo = m.phase2 ? 0.9 : 1
  if (a === 'slam') {
    e.teleDur = warned(w, e, SLAM_TELE * tempo)
    // Aim now: the lanes are drawn and do not follow him.
    const yaw = Math.atan2(w.player.x - e.x, w.player.z - e.z)
    m.lanes.length = 0
    const fan = m.phase2 ? [-FAN, 0, FAN] : [0]
    for (const da of fan) {
      const ax = Math.sin(yaw + da)
      const az = Math.cos(yaw + da)
      // The lane runs to the wall at most.
      const len = laneRun(w, e, m, room, ax, az)
      // (A side lane of an Ice Golem's fan that has no floor to run on)
      if (da && m.wild && len < 2) continue
      m.lanes.push({ ax, az, len, hit: false, next: 1.2 })
      const life = e.teleDur + len / SPIKE_SPEED + 0.15
      w.markers.lane(e.x + ax, e.z + az, e.x + ax * len, e.z + az * len, SPIKE_HALF, life, null, TELE_RED, { hold: life - e.teleDur })
    }
    w.sfx('alert', e.x, e.z)
  } else if (a === 'boulder') {
    e.teleDur = warned(w, e, BOULDER_TELE * tempo)
    m.marked = false
    m.pose.noRock = false
    w.sfx('stomp', e.x, e.z)
    // Torn out of the floor
    const [x, z] = [e.x + Math.sin(e.yaw) * 1.3, e.z + Math.cos(e.yaw) * 1.3]
    m.ice?.burst(x, fy(e) + 0.2, z, 0.9, fy(e))
    m.ice?.rime(x, fy(e), z, 1.3)
    puffs(w, x, fy(e), z, 0.8, 8)
  } else if (a === 'breath') {
    e.teleDur = warned(w, e, FROST_TELE)
    const q = m.frost
    q.ticks = 0
    if (!q.mark) {
      // (On its root, which no size of its rig scales: the cone is metres)
      q.mark = new FloorTell().cone(FROST_RANGE, FROST_HALF, 0.6).look('danger', TELE_RED)
      q.mark.mesh.position.y = 0.05
      e.root.add(q.mark.mesh)
    }
    w.sfx('trapHiss', e.x, e.z)
  } else if (a === 'rink') {
    e.teleDur = RINK_TELE
    m.rinked = true
    Object.assign(m.rink, { at: 'beat', n: 0 })
    pushHud({ t: 'flash', color: ICEBREAKER_COLORS.frost, strength: 0.3 })
    w.sfx('charge1', e.x, e.z)
  } else {
    e.teleDur = warned(w, e, SHIELD_TELE)
    m.pose.noShield = false
    m.sinceShield = 0
    w.sfx('trapHiss', e.x, e.z)
  }
}

/** The room freezes over from under its fists. */
const freeze = (w: World, e: Enemy, m: BruteMem, room: Room): void => {
  const y0 = fy(e)
  const [x, z] = [e.x + Math.sin(e.yaw) * 1.4, e.z + Math.cos(e.yaw) * 1.4]
  m.rink.on = true
  m.rink.ice?.spread(x, y0, z, roomBox(room, 0.02))
  m.ice?.burst(x, y0 + 0.2, z, 1.6, y0)
  puffs(w, x, y0, z, 1.6, 18)
  w.shocks.spawn(x, y0 + 0.06, z, 4.5, ICEBREAKER_COLORS.frost, 0.5)
  w.shake(0.5)
  w.sfx('stomp', e.x, e.z)
  w.sfx('freeze', e.x, e.z)
}

/** The ice goes. */
const thaw = (m: BruteMem): void => {
  if (!m.rink.on) return
  m.rink.on = false
  m.rink.ice?.thaw()
}

/** How long it skates a lane of `len` m (s). */
const skateTime = (len: number): number => {
  const [v0, a, v1] = RINK_V
  const t = (v1 - v0) / a
  const s = v0 * t + (a * t * t) / 2
  return len < s ? (Math.sqrt(v0 * v0 + 2 * a * len) - v0) / a : t + (len - s) / v1
}

/** Its next lane over the ice: right through him, to the wall behind him. */
const rinkAim = (w: World, e: Enemy, m: BruteMem, room: Room): void => {
  const q = m.rink
  e.state = 'tele'
  e.st = 0
  e.hitPlayer = false
  e.teleDur = warned(w, e, RINK_AIM)
  e.teleRed = true
  const d = distToPlayer(w, e)
  const yaw = aimYaw(w, e, (e.teleDur + skateTime(d)) * 0.6)
  Object.assign(q, { at: 'aim', ax: Math.sin(yaw), az: Math.cos(yaw), ran: 0 })
  q.len = runIn(room, e.x, e.z, q.ax, q.az, 60, e.def.radius + 0.2)
  // The pillar in its way ends it there (one it only brushes does not)
  q.post = toPillar(w.map, e.x, e.z, q.ax, q.az, e.def.radius * 0.75).t < q.len
  if (q.post) q.len = toPillar(w.map, e.x, e.z, q.ax, q.az, e.def.radius).t
  const hold = skateTime(q.len)
  w.markers.lane(e.x + q.ax * 0.6, e.z + q.az * 0.6, e.x + q.ax * (q.len + 1), e.z + q.az * (q.len + 1), 1.2, e.teleDur + hold, e, TELE_RED, { hold })
  w.sfx('alert', e.x, e.z)
}

const dropShield = (m: BruteMem): void => {
  m.shieldUp = false
}

const few = (n: number): number => (sceneQuality() === 'low' ? Math.ceil(n / 2) : n)

/** A spike bursts up at (x, z), leaning the way (lx, lz) (unit). */
const spike = (m: BruteMem, x: number, y: number, z: number, lx: number, lz: number, tall: number): void => {
  const obj = new Object3D()
  obj.position.set(x, y, z)
  obj.scale.y = 0.01
  // Its own turn first, then it leans
  const lean = 0.2 + Math.random() * 0.12
  obj.rotation.set(lz * lean, Math.random() * 6, -lx * lean, 'XZY')
  m.spikes.push({ x, z, t: 0, tall, wide: 0.55 + Math.random() * 0.4, lx, lz, obj })
}

/** The front at `s` m of a lane: spikes across it, tallest in the middle, and snow. */
const spikeRow = (w: World, e: Enemy, m: BruteMem, l: Lane, s: number): void => {
  const n = few(SPIKES)
  for (let k = 0; k < n; k++) {
    const u = n > 1 ? (k / (n - 1)) * 2 - 1 : 0
    const across = u * (SPIKE_HALF - 0.15) + (Math.random() - 0.5) * 0.2
    const along = s + (Math.random() - 0.5) * SPIKE_STEP * 0.8
    const x = e.x + l.ax * along + l.az * across
    const z = e.z + l.az * along - l.ax * across
    spike(m, x, fy(e), z, l.ax, l.az, (0.5 + Math.random() * 0.5) * (1 - 0.35 * Math.abs(u)))
    snow(w.fx, x, fy(e) + 0.2 + Math.random() * 0.9, z, l.ax * 5, l.az * 5, k % 3 === 0)
  }
}

/** The shield falls into its slabs where it stands. */
const breakShield = (w: World, e: Enemy, m: BruteMem): void => {
  if (!m.shieldUp) return
  dropShield(m)
  const slabs = !!m.ice?.shatter(e.rig.bones.shield!, e.yaw, fy(e))
  if (slabs) m.pose.noShield = true
  if (!m.ice) return
  m.ice.burst(e.x + Math.sin(e.yaw) * 1.3, fy(e) + 1.7, e.z + Math.cos(e.yaw) * 1.3, 1.2, fy(e))
  puffs(w, e.x + Math.sin(e.yaw) * 1.3, fy(e) + 1, e.z + Math.cos(e.yaw) * 1.3, 0.8, 10)
}

/** The spikes up and the boulder in flight: they outlive the attack. */
const tickHazards = (w: World, e: Enemy, m: BruteMem, dt: number): void => {
  const y0 = fy(e)
  if (m.rink.on && e.state !== 'dead') {
    w.icePlayer?.(0.12)
    // Frost off his feet as he slides
    const v = Math.hypot(w.player.vx ?? 0, w.player.vz ?? 0)
    if (v > 2 && Math.random() < dt * 14) w.fx.emit({ x: w.player.x, y: y0 + 0.1, z: w.player.z, vy: 0.6, color: '#e8f8ff', size: 0.3, sizeEnd: 0.7, life: 0.4, drag: 2 })
  }
  if (m.ice) {
    m.ice.eyeX = w.player.x
    m.ice.eyeZ = w.player.z
  }
  for (let k = m.spikes.length - 1; k >= 0; k--) {
    const s = m.spikes[k]!
    s.t += dt
    if (s.t >= SPIKE_LIFE) {
      m.spikes.splice(k, 1)
      continue
    }
    // Up in a snap, down at the end.
    const up = Math.min(1, s.t / 0.1) * Math.min(1, (SPIKE_LIFE - s.t) / 0.25)
    s.obj.scale.set(s.wide, Math.max(0.01, up * s.tall), s.wide)
    // One bursting up under Flux is not drawn: from inside, it is a flat pane
    // across a third of the view (the hit is the lane's, not its).
    s.obj.visible = !eyeAt(w, s.x + s.lx * 0.2, s.z + s.lz * 0.2, SPIKE_R + 0.22, y0, y0 + SPIKE_TOP * up * s.tall)
  }
  if (m.bt < 0) return
  m.bt += dt
  const f = Math.min(1, m.bt / BOULDER_FLY)
  const r = m.rock
  if (r) r.visible = f < 1
  if (f < 1) {
    if (r) {
      const sx = r.userData.sx as number
      const sz = r.userData.sz as number
      const sy = r.userData.sy as number
      r.position.set(sx + (m.bx - sx) * f, y0 + sy * (1 - f) + 0.5 + BOULDER_ARC * 4 * f * (1 - f), sz + (m.bz - sz) * f)
      // (It tumbles on from how it was held)
      r.rotation.set(f * 5, f * 3, 0)
      r.quaternion.multiply(r.userData.q as Quaternion)
      if (Math.random() < 0.6) snow(w.fx, r.position.x + (Math.random() - 0.5) * 0.8, r.position.y - 0.3, r.position.z + (Math.random() - 0.5) * 0.8, 0, 0, Math.random() < 0.3)
      // Its last metre comes down through the eye of a Flux who stayed in
      // the ring: not drawn there (the blast still lands).
      if (eyeAt(w, r.position.x, r.position.z, ROCK_R, r.position.y - ROCK_R, r.position.y + ROCK_R)) r.visible = false
    }
    if (Math.random() < 0.5) w.fx.emit({ x: m.bx + (Math.random() - 0.5), y: y0 + 0.2, z: m.bz + (Math.random() - 0.5), vy: 1, color: ICEBREAKER_COLORS.frost, size: 0.25, sizeEnd: 0.05, life: 0.4 })
    return
  }
  m.bt = -1
  w.shocks.spawn(m.bx, y0 + 0.06, m.bz, BOULDER_R, ICEBREAKER_COLORS.frost, 0.45)
  // It bursts: a crown of spikes round it, its shards, frost on the floor
  const n = few(CROWN)
  for (let k = 0; k < n; k++) {
    const a = ((k + Math.random() * 0.6) / n) * Math.PI * 2
    const d = BOULDER_R * (k % 2 ? 0.45 : 0.82)
    spike(m, m.bx + Math.sin(a) * d, y0, m.bz + Math.cos(a) * d, Math.sin(a), Math.cos(a), 0.4 + Math.random() * 0.35)
  }
  m.ice?.burst(m.bx, y0 + 0.5, m.bz, 1.4, y0)
  m.ice?.rime(m.bx, y0, m.bz, BOULDER_R * 1.35)
  puffs(w, m.bx, y0, m.bz, BOULDER_R, 16)
  w.shake(0.3)
  w.sfx('explode', m.bx, m.bz)
  if (e.state !== 'dead' && level(w, e, m) && near(w, m.bx, m.bz, BOULDER_R)) {
    w.hitPlayer(e, e.dmg, { blockable: false, fromX: m.bx, fromZ: m.bz, kind: 'aoe', lob: true })
  }
}

const stride = (e: Enemy, m: BruteMem, dt: number): void => {
  const moved = Math.hypot(e.x - e.px, e.z - e.pz)
  const sp = dt > 0 ? moved / dt : 0
  const glides = m.attack === 'rink' && m.rink.at === 'skate'
  m.pose.walk = ease(m.pose.walk, glides ? 0 : Math.min(1, sp / 1.8), 8, dt)
  if (glides) return
  // (A smaller one takes more steps for the same way)
  m.pose.phase += moved * BRUTE_STRIDE * (m.wild ? ICEBREAKER_SCALE / m.wild.size : 1)
}

const _way = new Vector3()
/** The frost it blows, from its jaws as they are posed. */
const drawFrost = (e: Enemy, m: BruteMem, jet: PuffJet, dt: number): void => {
  const on = e.state === 'act' && m.attack === 'breath'
  // (The mission lifts its root onto its floor only after this: read the bone from up there)
  e.root.position.y += fy(e)
  e.root.updateMatrixWorld(true)
  e.root.position.y -= fy(e)
  const h = e.rig.bones.head!
  _p.set(0, 0.02, 0.3).applyMatrix4(h.matrixWorld)
  // Down its cone, whatever its head does: from its mouth to his feet at the far end
  _way.set(Math.sin(e.yaw), -(_p.y - fy(e) - 0.7) / FROST_RANGE, Math.cos(e.yaw)).normalize()
  jet.update(dt, _p, _way, on ? 1 : 0, fy(e))
}

export const ICEBREAKER_AI: MiniBossBehaviour<BruteMem> = {
  init: () => ({
    ice: null, drawn: -1, wild: null, frost: { jet: null, mark: null, ticks: 0 },
    rink: { on: false, ice: null, at: 'beat', n: 0, ax: 0, az: 1, len: 0, ran: 0, post: false }, sinceRink: 0, rinked: false,
    pose: newBrutePose(), vel: {}, attack: '', lanes: [], front: 0, spikes: [], bx: 0, bz: 0, bt: -1, marked: false, rock: null,
    shieldUp: false, sinceShield: 1, phase2: false, landed: false, layer: null
  }),

  dress(_w, e, m) {
    m.ice ??= makeIce(e, m)
  },

  intro(w, e, m, _room, dt) {
    const p = m.pose
    const y0 = fy(e)
    m.ice ??= makeIce(e, m)
    // Down from the ceiling…
    const k = Math.min(1, e.st / INTRO_DROP)
    e.y = INTRO_H * (1 - k * k)
    if (k >= 1 && !m.landed) {
      m.landed = true
      w.shocks.spawn(e.x, y0 + 0.06, e.z, 3.6, ICEBREAKER_COLORS.frost, 0.6)
      m.ice?.burst(e.x, y0 + 0.3, e.z, 1.6, y0)
      m.ice?.rime(e.x, y0, e.z, 3)
      puffs(w, e.x, y0, e.z, 2.2, 18)
      w.shake(0.45)
      w.sfx('stomp', e.x, e.z)
    }
    faceTo(e, w.player.x, w.player.z, 3, dt)
    // …a crouch from the landing, then both fists overhead, beaten twice.
    const land = m.landed ? Math.max(0, 1 - (e.st - INTRO_DROP) / 0.35) : 0
    const beat = e.st > INTRO_DROP + 0.45 && e.st < INTRO_T - 0.3 ? 1 : 0
    p.slam = sprung(p.slam, m.vel, 'slam', land, 14, dt)
    p.raise = sprung(p.raise, m.vel, 'raise', beat * (0.75 + 0.25 * Math.sin(e.st * 9)), 10, dt)
    p.heat = ease(p.heat, 1 + beat * 1.2, 6, dt)
    if (beat && Math.sin(e.st * 9) > 0.97 && Math.random() < dt * 12) w.sfx('punch', e.x, e.z)
    if (e.st >= INTRO_T) {
      e.y = 0
      return true
    }
    return false
  },

  fight(w, e, m, room, dt) {
    const p = m.pose
    const d = distToPlayer(w, e)
    m.ice ??= makeIce(e, m)
    tickHazards(w, e, m, dt)
    if (!m.phase2 && e.hp < e.maxHp * 0.5 && (!m.wild || m.wild.grim)) {
      m.phase2 = true
      if (!m.wild) pushHud({ t: 'flash', color: ICEBREAKER_COLORS.frost, strength: 0.25 })
    }
    let raise = 0
    let slam = 0
    let lift = 0
    let hurl = 0
    let shield = 0
    let inhale = 0
    let breath = 0
    let skate = 0
    let daze = 0
    let heat = 1
    switch (e.state) {
      case 'engage': {
        // A slow, heavy advance; it stops at arm's length.
        faceTo(e, w.player.x, w.player.z, 2.6, dt)
        if (d > 3.2) {
          const sp = hurry(e, e.def.speed * (m.phase2 ? 1.15 : 1), d, e.def.range[1])
          moveBody(w, e, Math.sin(e.yaw) * sp * dt, Math.cos(e.yaw) * sp * dt)
        }
        e.cd -= dt
        const a = e.cd <= 0 ? (m.wild ? pickWild(w, e, m, d, room) : pick(e, m, d)) : null
        if (a) beginBrute(w, e, m, a, room)
        break
      }
      case 'tele': {
        const k = Math.min(1, e.st / e.teleDur)
        teleRing(e, k, e.teleRed, 2)
        heat = 1 + 1.4 * k
        if (m.attack === 'slam') {
          raise = Math.min(1, k * 1.8)
          faceTo(e, e.x + m.lanes[Math.floor(m.lanes.length / 2)]!.ax, e.z + m.lanes[Math.floor(m.lanes.length / 2)]!.az, 6, dt)
        } else if (m.attack === 'boulder') {
          lift = Math.min(1, k * 1.7)
          faceTo(e, w.player.x, w.player.z, 2.5, dt)
          // Halfway up: the landing ring goes down where he stands.
          if (!m.marked && k >= BOULDER_MARK) {
            m.marked = true
            const to = aimAt(w, e, e.teleDur * (1 - BOULDER_MARK) + BOULDER_FLY)
            const [x, z] = inRoom(room, to.x, to.z, 0.8)
            m.bx = x
            m.bz = z
            w.markers.spawn(x, z, BOULDER_R, e.teleDur * (1 - BOULDER_MARK) + BOULDER_FLY, e)
          }
        } else if (m.attack === 'breath') {
          // Its head comes down onto him just before the frost leaves it
          const down = e.teleDur - e.st < 0.16
          inhale = down ? 0 : Math.min(1, k * 1.6)
          breath = down ? 1 : 0
          // Its aim follows him until the lock, then holds.
          if (e.teleDur - e.st > FROST_LOCK) faceTo(e, w.player.x, w.player.z, k < 0.4 ? 4 : 2.2, dt)
          m.frost.mark!.set(k, w.time)
        } else if (m.attack === 'rink') {
          if (m.rink.at === 'aim') {
            // It leans into its lane, a foot scraping the ice behind it
            skate = 0.55 * Math.min(1, k * 2)
            faceTo(e, e.x + m.rink.ax, e.z + m.rink.az, 9, dt)
            if (Math.random() < dt * 30) snow(w.fx, e.x - Math.sin(e.yaw), fy(e) + 0.15, e.z - Math.cos(e.yaw), -Math.sin(e.yaw) * 4, -Math.cos(e.yaw) * 4, Math.random() < 0.4)
          } else {
            raise = Math.min(1, k * 1.7)
            faceTo(e, w.player.x, w.player.z, 2, dt)
          }
        } else {
          shield = Math.min(1, k * 1.5)
          faceTo(e, w.player.x, w.player.z, 3, dt)
        }
        if (e.st >= e.teleDur) {
          e.state = 'act'
          e.st = 0
          e.ring.visible = false
          if (m.attack === 'slam') {
            m.front = 1.2
            w.shocks.spawn(e.x, fy(e) + 0.06, e.z, 2.6, ICEBREAKER_COLORS.frost, 0.4)
            // The floor cracks under its fists
            const [x, z] = [e.x + Math.sin(e.yaw) * 1.4, e.z + Math.cos(e.yaw) * 1.4]
            m.ice?.burst(x, fy(e) + 0.2, z, 1.1, fy(e))
            m.ice?.rime(x, fy(e), z, 1.8)
            puffs(w, x, fy(e), z, 1, 10)
            w.shake(0.35)
            w.sfx('stomp', e.x, e.z)
          } else if (m.attack === 'boulder') {
            // Into the air, from over its head.
            m.layer = floorLayer(e, m.layer)
            if (!m.rock) {
              m.rock = makeRock(e.rig)
              m.layer.add(m.rock)
            }
            // (Its own is out of its hands: the same one flies.)
            m.pose.noRock = true
            const held = e.rig.bones.boulder!
            const seen = !!m.ice
            _p.set(e.x, fy(e) + 4.1, e.z)
            if (seen) _p.setFromMatrixPosition(held.matrixWorld)
            Object.assign(m.rock.userData, { sx: _p.x, sy: _p.y - fy(e) - 0.5, sz: _p.z, q: seen ? held.getWorldQuaternion(new Quaternion()) : new Quaternion() })
            m.bt = 0
            // In the air: its ring stays to the landing.
            w.markers.release(e, m.bx, m.bz)
            w.sfx('dash', e.x, e.z)
          } else if (m.attack === 'breath') {
            w.sfx('flameJet', e.x, e.z)
            w.sfx('freeze', e.x, e.z)
          } else if (m.attack === 'rink') {
            if (m.rink.at === 'beat') freeze(w, e, m, room)
            else {
              m.rink.at = 'skate'
              w.sfx('dash', e.x, e.z)
            }
          } else {
            m.shieldUp = true
            w.sfx('freeze', e.x, e.z)
            puffs(w, e.x + Math.sin(e.yaw) * 1.3, fy(e) + 0.8, e.z + Math.cos(e.yaw) * 1.3, 0.9, 10)
          }
        }
        break
      }
      case 'act': {
        if (m.attack === 'slam') {
          slam = 1
          heat = 2
          m.front += SPIKE_SPEED * dt
          let left = false
          for (const l of m.lanes) {
            while (l.next <= Math.min(m.front, l.len)) {
              spikeRow(w, e, m, l, l.next)
              l.next += SPIKE_STEP
            }
            if (l.next <= l.len) left = true
            // The front passes him: hit, once a lane, if he stands in it.
            if (!l.hit && !e.hitPlayer) {
              const along = (w.player.x - e.x) * l.ax + (w.player.z - e.z) * l.az
              const across = Math.abs((w.player.x - e.x) * l.az - (w.player.z - e.z) * l.ax)
              if (level(w, e, m) && along > 0.8 && along <= Math.min(m.front, l.len + 0.4) && along > m.front - 1.6 && across < SPIKE_HALF + 0.35) {
                l.hit = true
                e.hitPlayer = true
                w.hitPlayer(e, Math.round(e.dmg * 1.1), { blockable: false, fromX: e.x + l.ax * along, fromZ: e.z + l.az * along, kind: 'aoe' })
              }
            }
          }
          if (!left && e.st > 0.3) { e.state = 'recover'; e.st = 0 }
        } else if (m.attack === 'boulder') {
          lift = 1
          hurl = Math.min(1, e.st / 0.15)
          heat = 1.6
          if (e.st >= 0.5) { e.state = 'recover'; e.st = 0 }
        } else if (m.attack === 'breath') {
          const q = m.frost
          breath = 1
          heat = 2.2
          q.mark!.set(1, w.time, 0.8)
          const tick = Math.floor(e.st / FROST_TICK)
          if (tick >= q.ticks) {
            q.ticks = tick + 1
            if (level(w, e, m) && inCone(w, e.x, e.z, e.yaw, FROST_RANGE, FROST_HALF)) {
              const got = w.hitPlayer(e, Math.round(e.dmg * FROST_DMG), { blockable: false, fromX: e.x, fromZ: e.z, kind: 'aoe' })
              if (got === 'hit') w.slowPlayer?.(FROST_SLOW, FROST_SLOW_T)
            }
          }
          if (e.st >= FROST_T) { e.state = 'recover'; e.st = 0 }
        } else if (m.attack === 'rink' && m.rink.at === 'beat') {
          slam = 1
          heat = 2.2
          if (e.st > 0.75) rinkAim(w, e, m, room)
        } else if (m.attack === 'rink') {
          const q = m.rink
          skate = 1
          heat = 2
          const v = Math.min(RINK_V[2], RINK_V[0] + RINK_V[1] * e.st)
          const step = Math.min(v * dt, q.len - q.ran)
          q.ran += step * chill(e)
          const frac = moveBody(w, e, q.ax * step, q.az * step)
          // Its skates throw the ice up on both sides
          for (const s of [-1, 1]) {
            if (Math.random() < 0.6) snow(w.fx, e.x + q.az * s * 0.7, fy(e) + 0.15, e.z - q.ax * s * 0.7, q.az * s * 3 - q.ax * 3, -q.ax * s * 3 - q.az * 3, Math.random() < 0.35)
          }
          if (!e.hitPlayer && distToPlayer(w, e) < e.def.radius + PLAYER_R + 0.25) {
            e.hitPlayer = true
            // (A perfect block stops it cold, and stuns it: `clear` ends the ice)
            if (w.hitPlayer(e, Math.round(e.dmg * RINK_DMG), { blockable: false, parryable: true, fromX: e.x, fromZ: e.z, kind: 'melee' }) === 'parry') break
          }
          if (e.hitPlayer) sweepAside(w, e, q.ax, q.az)
          const done = q.ran >= q.len - 1e-3
          const post = (done && q.post) || (frac < 0.35 && step > v * dt * 0.9 && e.st > 0.08)
          if (post || done) {
            const [x, z] = [e.x + q.ax * 1.2, e.z + q.az * 1.2]
            m.ice?.burst(x, fy(e) + 1.2, z, 1.5, fy(e))
            puffs(w, x, fy(e) + 0.4, z, 1, 14)
            w.shake(post ? 0.55 : 0.4)
            w.sfx('bonk', e.x, e.z)
            w.sfx('stomp', e.x, e.z)
            pushHud({ t: 'text', x: e.x, y: fy(e) + e.rig.height + 0.3, z: e.z, key: 'combat.dizzy', color: '#ffe07a' })
            q.n++
            e.st = 0
            if (post) {
              thaw(m)
              e.state = 'stun'
              e.stunT = RINK_STUN
            } else {
              q.at = 'daze'
              e.state = 'recover'
            }
          }
        } else {
          shield = 1
          heat = 1.5
          // Pushes at him behind the slab, turning slowly: he can walk round it.
          faceTo(e, w.player.x, w.player.z, SHIELD_TURN, dt)
          if (d > 2.6) moveBody(w, e, Math.sin(e.yaw) * SHIELD_WALK * dt, Math.cos(e.yaw) * SHIELD_WALK * dt)
          if (e.st >= SHIELD_T || !m.shieldUp) {
            breakShield(w, e, m)
            w.sfx('guardCrack', e.x, e.z)
            e.state = 'recover'
            e.st = 0
          }
        }
        break
      }
      case 'recover': {
        if (m.attack === 'rink') {
          // Its face to the wall, its back to the room
          daze = e.st < RINK_DAZE - 0.25 ? 1 : 0
          heat = 0.8
          const over = m.rink.n >= RINK_RUNS[e.hp < e.maxHp / 3 ? 1 : 0]
          if (over && e.st > RINK_DAZE * 0.6) thaw(m)
          if (e.st < RINK_DAZE) break
          if (!over) {
            rinkAim(w, e, m, room)
            break
          }
        }
        // Heavy and slow to come round: its opening.
        faceTo(e, w.player.x, w.player.z, 1.6, dt)
        slam = m.attack === 'slam' ? Math.max(0, 1 - e.st * 2) : 0
        if (e.st > (m.attack === 'shield' ? 1.2 : m.phase2 ? 0.8 : 1)) {
          e.state = 'engage'
          e.st = 0
          e.cd = e.def.cooldown * (m.phase2 ? 0.75 : 1) * (0.8 + Math.random() * 0.4)
          if (m.attack !== 'shield') m.sinceShield++
        }
        break
      }
    }
    if (m.frost.mark && !(m.attack === 'breath' && (e.state === 'tele' || e.state === 'act'))) m.frost.mark.mesh.visible = false
    keepInRoom(e, room)
    stride(e, m, dt)
    p.inhale = sprung(p.inhale, m.vel, 'inhale', inhale, 10, dt)
    p.breath = sprung(p.breath, m.vel, 'breath', breath, 12, dt)
    p.skate = sprung(p.skate, m.vel, 'skate', skate, 11, dt)
    p.daze = ease(p.daze, daze, 8, dt)
    p.raise = sprung(p.raise, m.vel, 'raise', raise, 10, dt)
    p.slam = sprung(p.slam, m.vel, 'slam', slam, 18, dt)
    p.lift = sprung(p.lift, m.vel, 'lift', lift, 10, dt)
    p.hurl = sprung(p.hurl, m.vel, 'hurl', hurl, 16, dt)
    p.shield = sprung(p.shield, m.vel, 'shield', m.shieldUp ? 1 : shield, 12, dt)
    p.heat = ease(p.heat, heat, 8, dt)
  },

  dying(w, e, m, dt) {
    const p = m.pose
    tickHazards(w, e, m, dt)
    breakShield(w, e, m)
    thaw(m)
    p.skate = ease(p.skate, 0, 8, dt)
    p.daze = ease(p.daze, 0, 8, dt)
    p.dying = Math.min(1, e.deathT / 1.1)
    p.raise = sprung(p.raise, m.vel, 'raise', 0, 8, dt)
    p.slam = sprung(p.slam, m.vel, 'slam', 0, 8, dt)
    p.lift = sprung(p.lift, m.vel, 'lift', 0, 8, dt)
    p.shield = sprung(p.shield, m.vel, 'shield', 0, 8, dt)
    p.heat = ease(p.heat, 2.4, 6, dt)
    // Its ice cracks off in bursts.
    if (Math.random() < dt * 7) {
      const a = Math.random() * Math.PI * 2
      const [x, y, z] = [e.x + Math.sin(a) * 0.8, fy(e) + 1 + Math.random() * 1.6, e.z + Math.cos(a) * 0.8]
      m.ice?.burst(x, y, z, 0.8, fy(e))
      puffs(w, x, y, z, 0.4, 5)
      w.shake(0.1)
    }
  },

  pose(e, m, time) {
    const p = m.pose
    const dt = m.drawn < 0 ? 0 : Math.max(0, Math.min(0.1, time - m.drawn))
    m.drawn = time
    // Whatever it was at is over: its arms sink while it reels
    p.daze = e.state === 'stun' ? ease(p.daze, e.stunT > 0.3 ? 1 : 0, 7, dt) : p.daze
    if (e.state === 'stun') for (const k of ['raise', 'slam', 'lift', 'hurl', 'shield', 'walk', 'inhale', 'breath', 'skate'] as const) p[k] = ease(p[k], 0, 7, dt)
    p.time = time
    poseIcebreakerBrute(e.rig, p)
    if (m.frost.jet) drawFrost(e, m, m.frost.jet, dt)
    m.rink.ice?.update(dt)
    if (!m.ice) return
    m.ice.begin()
    for (const s of m.spikes) if (s.obj.visible) m.ice.put(s.obj)
    m.ice.end()
    m.ice.update(dt)
  },

  reeling(w, e, m, dt) {
    tickHazards(w, e, m, dt)
  },

  clear(w, e, m) {
    if (m.frost.mark) m.frost.mark.mesh.visible = false
    thaw(m)
    // A stun drops the shield (a full charge broke it), and what it was lifting.
    breakShield(w, e, m)
    if (m.ice && m.attack === 'boulder' && !m.pose.noRock && m.pose.lift > 0.3) {
      m.pose.noRock = true
      _p.setFromMatrixPosition(e.rig.bones.boulder!.matrixWorld)
      m.ice.burst(_p.x, _p.y, _p.z, 1.5, fy(e))
    }
  },

  guarded(e, m, fromX, fromZ) {
    if (!m.shieldUp) return false
    return Math.abs(angDiff(Math.atan2(fromX - e.x, fromZ - e.z), e.yaw)) < SHIELD_ARC
  }
}

export const ICEBREAKER_BRUTE: MiniBossSpec<BruteMem> = {
  id: 'icebreakerBrute',
  sector: 'cryo',
  nameKey: 'miniboss.icebreakerBrute',
  guardHint: 'miniboss.guard.icebreakerBrute',
  reach: BRUTE_REACH,
  def: {
    kind: 'miniboss', hp: 440, dmg: 16, speed: 1.9, radius: 1.25, hitR: 1.5, aimY: 1.9, fly: 0,
    aggro: 30, range: [2, 7], xp: 160, bolts: [26, 38], cooldown: 1.2, tele: SLAM_TELE, unblockable: true, armor: 1,
    // The frost core on its back.
    weak: { part: 'back', up: 2.13, fwd: -0.6, side: 0, r: 0.34 },
    color: ICEBREAKER_COLORS.frost
  },
  build: () => figureRig('icebreakerBrute') ?? buildIcebreakerBrute(),
  behaviour: ICEBREAKER_AI
}
