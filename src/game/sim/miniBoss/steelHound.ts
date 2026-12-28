import { Color, Group, Mesh, Vector3 } from 'three'
import { TELE_ORANGE, TELE_RED } from '../../fx/teleRing'
import { FloorTell } from '../../fx/floorTell'
import type { Enemy, World } from '../world'
import type { Room } from '../../world/levelGen'
import { firstInReach, ANYWHERE } from '../attackReach'
import type { MiniBossBehaviour, MiniBossSpec } from './types'
import {
  buildSteelHound, poseSteelHound, newHoundPose, houndMouth, houndPaw, houndStack, HOUND_BOUND, HOUND_COLORS, HOUND_GAIT, type HoundPose
} from '../../models/miniBoss/steelHound'
import { FireRing } from '../../fx/fireRing'
import { BREATH_JET, EmberRain, GroundFire, PuffJet, STACK_SMOKE } from '../../fx/houndFire'
import { figureRig } from '../../models/figureRigs'
import type { Particles } from '../../fx/particles'
import { angDiff, faceTo, moveBody, sweepAside, distToPlayer, keepInRoom, inRoom, roomBox, runIn, teleRing, inCone, near, ease, sprung, floorLayer, toPillar, type PoseVel } from './kit'
import { aimAt, aimYaw, closer, hurry, warned } from '../foresight'
import { PLAYER_R, chill } from '../constants'
import { clearArc, roundabout } from '../bossGround'
import { feetY, landBefore, levelRun, startLeap, stepLeap, terrainBetween, leapRise } from '../leap'
import { groundAt, hasLineOfSight } from '../../world/nav'
import { pushHud } from '../../state/hud'

/**
 * ─── The Steel Hound (Blaze) — the reference mini-boss ──────────────────────
 *
 * A furnace hound that fights like an animal, not like the Blaze Master's
 * fire-slinging android: it circles, crouches and lunges, breathes fire and,
 * once hurt, howls the sky down. Three attacks, each telegraphed for a
 * beat with a big pose, the glow flaring and the ring over it, and its area
 * drawn on the floor before anything lands:
 *
 *  - LUNGE (red: dodge it). It crouches low, hind legs coiled, a lane of
 *    red markers on the floor ahead of it (LUNGE_TELE); then it dashes the
 *    lane at LUNGE_SPEED and leaves a burning trail where it ran (TRAIL_LIFE)
 *    that hurts to stand in. A wall stops it short (a thud, a short daze).
 *  - FLAME BREATH (orange: block it, parry at the white flash). It throws
 *    its head back and draws in (BREATH_TELE) while a cone fills in on the
 *    floor in front of it; its aim follows Flux for most of the wind-up,
 *    then locks; then the cone burns for BREATH_T.
 *  - HOWL (from half health; red). Head to the sky, jaw open (HOWL_TELE);
 *    then EMBERS red rings drop onto the floor — one on Flux, the rest
 *    round him — and the embers fall into them EMBER_FALL later.
 *  - FIREBALLS (orange: block them; a perfect block sends one back). It rears
 *    its head, a ball of fire growing between its teeth (SPIT_TELE), and spits:
 *    one, from half health three, each at where he is as it leaves.
 *  - THE HUNT (from two thirds of its health; red, #253). It howls and a ring of
 *    fire runs round Flux (HUNT_R): he is shut in with it outside. It races
 *    round the ring, out of the light, stops, crouches for HUNT_AIM on a red
 *    lane right through him, and tears through the flames, HUNT_DASHES times
 *    from another side each; then it stands panting for HUNT_PANT, wide open.
 *    What helps: a step off the lane, a perfect block, or the room's pillar
 *    between them: it runs its skull into that, and the hunt is over.
 *  - POUNCE (orange: block it, parry it, or slide out from under it). Flux up
 *    on a platform, or gone behind one: within two seconds it is there. It
 *    gathers itself, its eyes on him, leaps in one arc and bites as it lands.
 *    No spot of its room is out of its reach, and it comes down the same way.
 *
 * Its entrance: it bursts up through the floor in a fountain of sparks and
 * howls (`INTRO_T`; hits TINK off it meanwhile).
 */

const INTRO_RISE = 0.9
export const INTRO_T = 2.5
/** The lunge: wind-up (s), dash speed (m/s), longest dash (s), the trail. */
export const LUNGE_TELE = 1.05
export const LUNGE_SPEED = 14
const LUNGE_MAX_T = 0.85
export const TRAIL_LIFE = 3
const TRAIL_STEP = 0.4
const TRAIL_R = 0.7
const TRAIL_HIT_CD = 0.7
/** The breath: wind-up (s; the aim locks for its last BREATH_LOCK), length
 *  (s), the cone (m, rad) and the time between its burns (s). */
export const BREATH_TELE = 1.15
const BREATH_LOCK = 0.35
export const BREATH_T = 1.2
export const BREATH_RANGE = 6.5
export const BREATH_HALF = 0.5
const BREATH_TICK = 0.3
/** Further off than this it closes in as it circles: well inside its breath's
 *  reach. From outside it all it can do is lunge, and a lunge from there misses
 *  one who keeps moving. */
const CLOSE_IN = 6.8
/** The fireballs: wind-up (s), how many (phase 1, 2), the time between two (s),
 *  their speed (m/s: slow enough to see one come and time the shield). */
export const SPIT_TELE = 0.95
export const SPIT_N: readonly [number, number] = [1, 3]
const SPIT_EVERY = 0.42
export const SPIT_SPEED = 9.5
const SPIT_REACH = 15
const SPIT_DMG = 0.7
/** The howl: wind-up (s), the embers, their fall (s) and reach (m). */
export const HOWL_TELE = 0.7
const HOWL_T = 1.7
export const EMBERS = 5
export const EMBER_FALL = 1.35
export const EMBER_R = 1.3
const EMBER_H = 7
/** It digs its paws in after a lunge: how long it slides (s), from what speed (m/s). */
const SKID_T = 0.26
const SKID_SPEED = 6
/** How far off its prey it walks as it circles (rad): its body along its way, its head on him. */
const STALK = 1.1

/** The pounce: Flux out of its walk's reach this long (s) and it winds up; the
 *  wind-up (its spot follows him until the last POUNCE_LOCK), its flight
 *  (s, by the distance), how far its jaws reach before its body (m), and
 *  what the bite takes (of its damage). */
export const POUNCE_WAIT = 0.35
export const POUNCE_TELE = 0.85
const POUNCE_LOCK = 0.12
export const POUNCE_FLY: readonly [number, number] = [0.46, 0.68]
const POUNCE_MAX = 15
/** From its take-off to its bite (s), about. */
const BITE_IN = 0.5
export const BITE_REACH = 0.55
export const BITE_DMG = 1.6
const BITE_R = 1.5

/** The hunt: from this share of its health, its howl (s), the ring's radius and
 *  how far outside it it runs (m), how fast (m/s) and how long between two
 *  dashes (s), each dash's wind-up (s), its speed (m/s) and how far beyond him
 *  it goes (m), how many of them (the last: under a third of its health), what
 *  its fires leave of a dash's trail (s), the ring's burn (of its damage), and its pant (s). */
export const HUNT_AT = 0.67
export const HUNT_TELE = 1.35
export const HUNT_R = 5.2
const HUNT_OUT = 1.5
const HUNT_RUN = 9.5
const HUNT_RUN_T = 0.85
export const HUNT_AIM = 0.72
export const HUNT_SPEED = 16
const HUNT_PAST = 4.5
export const HUNT_DASHES: readonly [number, number] = [3, 4]
const HUNT_TRAIL = 1.3
const HUNT_BURN = 0.4
const HUNT_PANT = 1.9

export type HoundAttack = 'hunt' | 'lunge' | 'breath' | 'howl' | 'pounce' | 'fireball'
type Attack = HoundAttack

export interface HoundMem {
  /** Its sprung pose channels' velocities (`kit.ts` `sprung`). */
  vel: PoseVel
  pose: HoundPose
  attack: Attack | ''
  /** The attack's aim (unit) and the dash's length (m). */
  ax: number
  az: number
  len: number
  /** The breath's burns so far; the last trail point; the trail's own hit cooldown. */
  ticks: number
  lastX: number
  lastZ: number
  trailCd: number
  trail: Array<{ x: number; z: number; t: number }>
  embers: Array<{ x: number; z: number; t: number }>
  /** Attacks since the last howl (phase 2 howls every few). */
  sinceHowl: number
  /** How long Flux has been out of its walk's reach (s); its jaws have shut (s ago; −1: not yet). */
  apart: number
  bitten: number
  /** Its next attack is this one (the tutorial's duel, `sim/crimsonRooms.ts`);
   *  `scripted`: it spits fire only then. */
  want: Attack | ''
  scripted: boolean
  /** The hunt: its ring (alight: `on`, `lit` of it so far, 0..1), where along it it
   *  is (rad), what it is at, the dashes done; attacks since the last one. */
  hunt: { on: boolean; lit: number; x: number; z: number; a: number; at: 'howl' | 'run' | 'aim' | 'dash'; n: number; post: boolean }
  sinceHunt: number
  hunted: boolean
  /** Half health crossed: the howl joins the pool, the first one at once. */
  phase2: boolean
  /** The floor cone of the breath (a child of its root, built on first use). */
  cone: Mesh | null
  mark: FloorTell | null
  /** The intro's sparks are out. */
  burst: boolean
  /** Where it strafes (±1), flipped now and then. */
  side: number
  /** Its fire, smoke and embers (made at its entrance), and what they were last given. */
  fire: HoundFire | null
  fx: Pick<Particles, 'emit'> | null
  drawn: number
  beat: number
  yaw: number
}

/** What burns on it and round it, drawn from its bones as they are posed. */
interface HoundFire { layer: Group; breath: PuffJet; smoke: [PuffJet, PuffJet]; ground: GroundFire; ring: FireRing; embers: EmberRain }

/** The floor height under it (the climb's rooms stand at a height). */
const fy = (e: Enemy): number => e.floor ?? 0

const CONE_COLOR = new Color('#ff8a2a')

const makeFire = (e: Enemy): HoundFire | null => {
  // (No scene round it: the tests.)
  if (!e.root.parent) return null
  const f: HoundFire = {
    layer: floorLayer(e, null), breath: new PuffJet(BREATH_JET), smoke: [new PuffJet(STACK_SMOKE, 1, 11), new PuffJet(STACK_SMOKE, 1, 13)],
    ground: new GroundFire(), ring: new FireRing(), embers: new EmberRain(EMBERS)
  }
  f.layer.add(f.breath.points, f.smoke[0].points, f.smoke[1].points, f.ground.points, f.ring.mesh, f.embers.root)
  return f
}

const _at = new Vector3()
const _way = new Vector3()
const PAWS = ['FL', 'FR', 'HL', 'HR'] as const
/** Where its casing blows open as it dies (its body's frame): breast, back, flanks. */
const VENTS = [[0, -0.05, 0.85], [0, 0.42, -0.1], [0.42, 0, -0.13], [-0.42, 0, -0.13], [0, 0.35, 0.3]] as const

/** Sparks its claws strike from the floor. */
const clawSparks = (e: Enemy, m: HoundMem, paw: typeof PAWS[number], n: number): void => {
  houndPaw(e.rig, paw, _at)
  for (let k = 0; k < n; k++) {
    m.fx?.emit({
      x: _at.x, y: fy(e) + 0.05, z: _at.z, vx: -Math.sin(e.yaw) * (2 + Math.random() * 3) + (Math.random() - 0.5) * 2.5, vy: 1.2 + Math.random() * 2.4, vz: -Math.cos(e.yaw) * (2 + Math.random() * 3) + (Math.random() - 0.5) * 2.5,
      color: Math.random() < 0.5 ? '#ffd27a' : '#ff8a2a', size: 0.13 + Math.random() * 0.08, sizeEnd: 0.02, life: 0.22 + Math.random() * 0.2, gravity: 9, drag: 1.5
    })
  }
}

/** All of its fire for this frame, from its bones as they stand now. */
const drawFire = (e: Enemy, m: HoundMem, dt: number, was: number): void => {
  const f = m.fire
  if (!f) return
  const p = m.pose
  const y0 = fy(e)
  const alive = e.state !== 'dead' && !e.offstage
  const chance = (perS: number): boolean => Math.random() < perS * dt
  // (The mission lifts its root onto its floor only after this: read the bones from up there)
  e.root.position.y += y0
  e.root.updateMatrixWorld(true)
  e.root.position.y -= y0
  // The breath: a lick of flame between its teeth as it draws in, then the jet
  const act = e.state === 'act' && m.attack === 'breath'
  houndMouth(e.rig, _at, _way)
  f.breath.update(dt, _at, _way, act ? 1 : 0, y0)
  if (alive && !act && p.inhale > 0.25) {
    // The furnace draws the air in through its jaws, sparks and all
    for (let k = 0; k < 2; k++) {
      if (!chance(55 * p.inhale)) continue
      const a = Math.random() * Math.PI * 2
      const r = 0.5 + Math.random() * 0.7
      const x = _way.x * 0.9 + Math.cos(a) * r * _way.z
      const y = _way.y * 0.9 + Math.sin(a) * r
      const z = _way.z * 0.9 - Math.cos(a) * r * _way.x
      m.fx?.emit({ x: _at.x + x, y: _at.y + y, z: _at.z + z, vx: -x * 4, vy: -y * 4, vz: -z * 4, color: Math.random() < 0.5 ? '#ffd27a' : '#ff8a2a', size: 0.1, sizeEnd: 0.2, life: 0.23 })
    }
    if (chance(30 * p.inhale)) m.fx?.emit({ x: _at.x, y: _at.y, z: _at.z, vx: _way.x, vy: 0.9, vz: _way.z, color: '#ff8a2a', size: 0.18 + 0.3 * p.inhale, sizeEnd: 0.05, life: 0.22 })
  }
  if (act && chance(45)) {
    // Burning flecks thrown out with it
    const v = 8 + Math.random() * 6
    m.fx?.emit({ x: _at.x, y: _at.y, z: _at.z, vx: (_way.x + (Math.random() - 0.5) * 0.5) * v, vy: (_way.y + Math.random() * 0.3) * v, vz: (_way.z + (Math.random() - 0.5) * 0.5) * v, color: '#ffe08a', size: 0.12, sizeEnd: 0.03, life: 0.6, gravity: 7, drag: 1 })
  }
  // The stacks: a wisp at rest, belching with the heat; sparks at the top of a tell
  // (Burst apart it is as hot as it ever was, but it has no stacks any more)
  const out = !!e.offstage || !!e.shattered || (e.state === 'dead' && e.deathT > 1)
  const hot = out ? 0 : Math.max(0, Math.min(1, (p.heat - 1) / 1.2))
  for (const [k, side] of [[0, -1], [1, 1]] as const) {
    houndStack(e.rig, side, _at, _way)
    f.smoke[k].update(dt, _at, _way, out ? 0 : 0.4 + 0.6 * hot, y0)
    if (hot > 0.25 && chance(16 * hot)) m.fx?.emit({ x: _at.x, y: _at.y, z: _at.z, vx: _way.x * 2 + (Math.random() - 0.5) * 1.6, vy: 3 + Math.random() * 3, vz: _way.z * 2 + (Math.random() - 0.5) * 1.6, color: Math.random() < 0.6 ? '#ffb03a' : '#ff6a1a', size: 0.14, sizeEnd: 0.03, life: 0.7, gravity: 6, drag: 0.8 })
  }
  // Its claws on the floor: each push and landing of a bound, and as it slides
  if (p.lunge > 0.5) {
    if (Math.floor(p.bound - 0.1) > Math.floor(was - 0.1)) for (const q of ['HL', 'HR'] as const) clawSparks(e, m, q, 7)
    if (Math.floor(p.bound - 0.5) > Math.floor(was - 0.5)) for (const q of ['FL', 'FR'] as const) clawSparks(e, m, q, 5)
  }
  if (e.state === 'recover' && m.attack === 'lunge' && e.st < SKID_T) for (const q of PAWS) if (chance(50)) clawSparks(e, m, q, 2)
  f.ground.update(dt)
  f.ring.update(dt)
  // The embers, each on its own slant into its ring
  f.embers.begin(m.pose.time)
  for (const [k, b] of m.embers.entries()) {
    const u = Math.min(1, b.t / EMBER_FALL)
    const up = EMBER_H * (1 - u * u)
    const a = k * 2.4
    _way.set(Math.sin(a) * 0.3, -1, Math.cos(a) * 0.3).normalize()
    f.embers.put(b.x - Math.sin(a) * 0.3 * up, y0 + 0.15 + up, b.z - Math.cos(a) * 0.3 * up, _way, b.t * 7 + k, 1.25)
  }
  f.embers.end()
}

const makeCone = (m: HoundMem, e: Enemy): Mesh => {
  m.mark = new FloorTell().cone(BREATH_RANGE, BREATH_HALF, 0.5).look('danger', TELE_RED)
  m.mark.mesh.position.y = 0.05
  e.root.add(m.mark.mesh)
  return m.mark.mesh
}

/** How far each move reaches when it starts (m; `sim/attackReach.ts`, #180). */
export const HOUND_REACH: Record<Attack, number> = {
  // The longest dash, and its body at the end of it.
  lunge: LUNGE_SPEED * LUNGE_MAX_T + 1.1,
  // The cone (his body counts in `inCone`); it does not step in to breathe.
  breath: BREATH_RANGE + PLAYER_R,
  howl: ANYWHERE,
  hunt: ANYWHERE,
  pounce: POUNCE_MAX,
  fireball: SPIT_REACH
}

/** Flux is where it cannot walk to him: on another height, or behind something of the room's. */
const outOfReach = (w: World, e: Enemy): boolean => {
  const p = w.player
  const y = p.y ?? 0
  const g = groundAt(w.map, p.x, p.z)
  if (Number.isFinite(g) && Math.abs(g - fy(e)) > 0.6) return true
  return !hasLineOfSight(w.nav, e.x, e.z, p.x, p.z) || terrainBetween(w, e.x, fy(e), e.z, p.x, Math.min(y, fy(e) + 1), p.z)
}

const pick = (w: World, e: Enemy, m: HoundMem, d: number): Attack | null => {
  // Hurt, it hunts: at once, then every so often (never the tutorial's one, nor one of the machines')
  if (!m.scripted && !e.lone && e.hp < e.maxHp * HUNT_AT && (!m.hunted || m.sinceHunt >= 4)) return 'hunt'
  if (m.phase2 && m.sinceHowl >= 3) return 'howl'
  if (m.phase2 && d > 6 && d < POUNCE_MAX && Math.random() < 0.3 && pounceOpen(w, e)) return 'pounce'
  if (!m.scripted && m.attack !== 'fireball' && d > 4 && d < SPIT_REACH && Math.random() < 0.27) return 'fireball'
  // Far or at mid range: rather a lunge; near: it breathes fire.
  const wantLunge = d > 7 ? 0.75 : d < 4.5 ? 0.25 : 0.85
  let a: Attack = Math.random() < wantLunge ? 'lunge' : 'breath'
  // Never the same attack three times running.
  if (a === m.attack && e.step >= 1) a = a === 'lunge' ? 'breath' : 'lunge'
  // No room to run (up on a platform, one in the way): it breathes, or jumps
  if (a === 'lunge' && w.map.terrain) {
    const l = d || 1
    if (levelRun(w, e, (w.player.x - e.x) / l, (w.player.z - e.z) / l, d) < Math.min(d, 4) - 0.8) a = d < HOUND_REACH.breath ? 'breath' : pounceOpen(w, e) ? 'pounce' : 'fireball'
  }
  if (a === 'pounce') return a
  // Only a move that lands from here (#180): at 15 m the breath would burn
  // the air. When none reaches, it runs in (`engage` closes past 8 m).
  return firstInReach(HOUND_REACH, d, a, a === 'lunge' ? 'breath' : 'lunge')
}

export const beginHound = (w: World, e: Enemy, m: HoundMem, a: Attack, room: Room): void => {
  e.step = a === m.attack ? e.step + 1 : 0
  m.attack = a
  e.attack = a
  e.state = 'tele'
  e.st = 0
  e.hitPlayer = false
  m.ticks = 0
  const red = a === 'lunge' || a === 'howl' || a === 'hunt'
  m.sinceHunt = a === 'hunt' ? 0 : m.sinceHunt + 1
  e.teleRed = red
  const tempo = m.phase2 ? 0.85 : 1
  if (a === 'lunge') {
    e.teleDur = warned(w, e, LUNGE_TELE * tempo)
    // Aim now: the lane is drawn and does not follow him.
    const d = distToPlayer(w, e) || 1
    const yaw = aimYaw(w, e, d / (e.teleDur + d / LUNGE_SPEED))
    m.ax = Math.sin(yaw)
    m.az = Math.cos(yaw)
    m.len = Math.min(LUNGE_SPEED * LUNGE_MAX_T, Math.max(5, d + 3))
    // The lane, inside the room, for the wind-up and the dash.
    const run = runIn(room, e.x, e.z, m.ax, m.az, m.len, 0.6)
    w.markers.lane(e.x + m.ax * 0.5, e.z + m.az * 0.5, e.x + m.ax * (run + 0.5), e.z + m.az * (run + 0.5), 0.95, e.teleDur + 0.25, e, TELE_RED, { hold: 0.25 })
    w.sfx('alert', e.x, e.z)
  } else if (a === 'breath') {
    e.teleDur = warned(w, e, BREATH_TELE * tempo)
    m.cone ??= makeCone(m, e)
    w.sfx('trapHiss', e.x, e.z)
  } else if (a === 'fireball') {
    e.teleDur = warned(w, e, SPIT_TELE * tempo)
    w.sfx('growl', e.x, e.z)
  } else if (a === 'pounce') {
    e.teleDur = warned(w, e, POUNCE_TELE * tempo)
    m.bitten = -1
    w.sfx('growl', e.x, e.z)
  } else if (a === 'hunt') {
    e.teleDur = HUNT_TELE
    m.hunted = true
    // The ring lies round him wherever he stands: by a wall, the wall shuts it
    const [x, z] = inRoom(room, w.player.x, w.player.z, 3.2)
    Object.assign(m.hunt, { on: true, lit: 0, x, z, a: Math.atan2(e.x - x, e.z - z), at: 'howl', n: 0 })
    m.fire?.ring.lay(x, fy(e), z, HUNT_R, m.hunt.a, roomBox(room, 0.1))
    pushHud({ t: 'flash', color: '#ff5a1a', strength: 0.3 })
    w.sfx('howl', e.x, e.z)
  } else {
    e.teleDur = warned(w, e, HOWL_TELE)
    m.sinceHowl = 0
  }
}

/** One ball of fire out of its jaws, at where he is now. */
const spit = (w: World, e: Enemy): void => {
  const p = w.player
  // (As it stands posed; its root is on its own floor's level here)
  e.root.updateMatrixWorld(true)
  houndMouth(e.rig, _at, _way)
  // (No scene, no matrices: the tests' hound stands at the middle of the world)
  if (Math.hypot(_at.x - e.x, _at.z - e.z) > 2.5) _at.set(e.x + Math.sin(e.yaw) * 1.3, 1.1, e.z + Math.cos(e.yaw) * 1.3)
  const y = Math.max(0.7, Math.min(1.6, _at.y > fy(e) + 0.4 && fy(e) > 0.5 ? _at.y - fy(e) : _at.y))
  const dx = p.x - _at.x
  const dz = p.z - _at.z
  w.fireEnemyShot(e, _at.x, y, _at.z, dx, 1.1 - y, dz, SPIT_SPEED, Math.round(e.dmg * SPIT_DMG))
  w.fx.sparks(_at.x, fy(e) + y, _at.z, '#ffb03a', 10, 5, 0.18)
  w.sfx('flameJet', e.x, e.z)
}

/** Embers rain round Flux: one on him, the rest within a few metres. */
const rainEmbers = (w: World, e: Enemy, m: HoundMem, room: Room): void => {
  const { x: ax, z: az } = aimAt(w, e, EMBER_FALL)
  for (let k = 0; k < EMBERS; k++) {
    const a = (k / EMBERS) * Math.PI * 2 + Math.random() * 0.8
    const r = k === 0 ? 0 : 2.2 + Math.random() * 2
    const [x, z] = inRoom(room, ax + Math.sin(a) * r, az + Math.cos(a) * r, 0.8)
    m.embers.push({ x, z, t: 0 })
    w.markers.spawn(x, z, EMBER_R, EMBER_FALL)
  }
}

/** The spot of the hunt's ring `r` m out at angle `a`, kept off the walls. */
const ringSpot = (room: Room, m: HoundMem, a: number, r: number, pad: number): [number, number] =>
  inRoom(room, m.hunt.x + Math.sin(a) * r, m.hunt.z + Math.cos(a) * r, pad)

/** The ring catches fire from where the hound stands, both ways round (`k` 0..1). */
const lightRing = (w: World, e: Enemy, m: HoundMem, room: Room, k: number): void => {
  m.hunt.lit = Math.min(1, k)
  m.fire?.ring.lit(m.hunt.lit)
  if (m.hunt.lit >= 1) return
  // Sparks where it is catching
  for (const s of [-1, 1]) {
    const [x, z] = ringSpot(room, m, m.hunt.a + s * Math.PI * m.hunt.lit, HUNT_R, 0.3)
    w.fx.sparks(x, fy(e) + 0.3, z, '#ffd27a', 1, 4, 0.16)
  }
}

/** The hunt is over, or broken off: its ring dies down. */
const endHunt = (m: HoundMem): void => {
  if (!m.hunt.on) return
  m.hunt.on = false
  m.fire?.ring.douse()
}

/** It has him before it: the next dash, its lane right through him. */
const huntAim = (w: World, e: Enemy, m: HoundMem, room: Room): void => {
  e.state = 'tele'
  e.st = 0
  e.hitPlayer = false
  e.teleDur = warned(w, e, HUNT_AIM)
  m.hunt.at = 'aim'
  const d = distToPlayer(w, e) || 1
  const yaw = aimYaw(w, e, (e.teleDur + d / HUNT_SPEED) * 0.7)
  m.ax = Math.sin(yaw)
  m.az = Math.cos(yaw)
  m.len = runIn(room, e.x, e.z, m.ax, m.az, d + HUNT_PAST, e.def.radius + 0.25)
  // The pillar in its way ends it there (one it only brushes does not)
  m.hunt.post = toPillar(w.map, e.x, e.z, m.ax, m.az, e.def.radius * 0.75).t < m.len
  if (m.hunt.post) m.len = toPillar(w.map, e.x, e.z, m.ax, m.az, e.def.radius).t
  const hold = m.len / HUNT_SPEED
  w.markers.lane(e.x + m.ax * 0.5, e.z + m.az * 0.5, e.x + m.ax * (m.len + 0.5), e.z + m.az * (m.len + 0.5), 1, e.teleDur + hold, e, TELE_RED, { hold })
  w.sfx('growl', e.x, e.z)
}

/** The fx and hurts that outlive an attack: the burning trail, falling embers. */
const tickHazards = (w: World, e: Enemy, m: HoundMem, dt: number): void => {
  const y0 = fy(e)
  m.trailCd = Math.max(0, m.trailCd - dt)
  // Out through the ring: it burns
  const h = m.hunt
  if (h.on && h.at !== 'howl' && m.trailCd <= 0 && e.state !== 'dead' && Math.abs(Math.hypot(w.player.x - h.x, w.player.z - h.z) - HUNT_R) < 0.55) {
    m.trailCd = TRAIL_HIT_CD
    const [x, z] = [w.player.x + (w.player.x - h.x) * 0.1, w.player.z + (w.player.z - h.z) * 0.1]
    w.hitPlayer(e, Math.round(e.dmg * HUNT_BURN), { blockable: false, fromX: x, fromZ: z, kind: 'aoe', hazard: 'fire' })
  }
  for (let k = m.trail.length - 1; k >= 0; k--) {
    const p = m.trail[k]!
    p.t += dt
    if (p.t >= TRAIL_LIFE) { m.trail.splice(k, 1); continue }
    // (The flames themselves: `GroundFire`.) Now and then a spark climbs off it
    if (Math.random() < dt * 1.6) w.fx.emit({ x: p.x + (Math.random() - 0.5) * 0.7, y: y0 + 0.5, z: p.z + (Math.random() - 0.5) * 0.7, vy: 1.6 + Math.random() * 1.2, color: '#ffcf4a', size: 0.1, sizeEnd: 0.03, life: 0.8 })
    if (m.trailCd <= 0 && e.state !== 'dead' && near(w, p.x, p.z, TRAIL_R)) {
      m.trailCd = TRAIL_HIT_CD
      w.hitPlayer(e, Math.round(e.dmg * 0.35), { blockable: false, fromX: p.x, fromZ: p.z, kind: 'aoe', hazard: 'fire' })
    }
  }
  for (let k = m.embers.length - 1; k >= 0; k--) {
    const b = m.embers[k]!
    b.t += dt
    if (b.t < EMBER_FALL) continue
    m.embers.splice(k, 1)
    // It bursts: fire flung out over its ring, and a spot that burns on a moment
    w.shocks.spawn(b.x, y0 + 0.06, b.z, EMBER_R, '#ff7a2a', 0.4)
    w.fx.sparks(b.x, y0 + 0.3, b.z, '#ffb03a', 14, 6, 0.2)
    for (let n = 0; n < 12; n++) {
      const a = (n / 12) * Math.PI * 2 + Math.random() * 0.4
      const v = 2.4 + Math.random() * 2
      w.fx.emit({ x: b.x, y: y0 + 0.25, z: b.z, vx: Math.sin(a) * v, vy: 1.4 + Math.random() * 2.2, vz: Math.cos(a) * v, color: n % 3 ? '#ff7a2a' : '#ffb03a', size: 0.7, sizeEnd: 0.12, life: 0.38, drag: 1.5 })
    }
    m.fire?.ground.light(b.x, y0, b.z, 1.1)
    w.sfx('explode', b.x, b.z)
    if (e.state !== 'dead' && near(w, b.x, b.z, EMBER_R)) {
      w.hitPlayer(e, Math.round(e.dmg * 0.8), { blockable: false, fromX: b.x, fromZ: b.z, kind: 'aoe', lob: true, hazard: 'fire' })
    }
  }
}

/** Its gait follows the floor it covered, and which way it went against its
 *  facing; turning on the spot it steps round. */
const stride = (e: Enemy, m: HoundMem, dt: number): void => {
  const p = m.pose
  const dx = e.x - e.px
  const dz = e.z - e.pz
  const moved = Math.hypot(dx, dz)
  const sp = dt > 0 ? moved / dt : 0
  const round = dt > 0 ? angDiff(e.yaw, m.yaw) / dt : 0
  m.yaw = e.yaw
  const spin = Math.min(1, Math.abs(round) / 3)
  p.run = ease(p.run, Math.max(Math.min(1, sp / 2.2), 0.35 * spin), 9, dt)
  if (sp > 0.3) {
    p.fwd = ease(p.fwd, (dx * Math.sin(e.yaw) + dz * Math.cos(e.yaw)) / moved, 10, dt)
    p.side = ease(p.side, (dx * Math.cos(e.yaw) - dz * Math.sin(e.yaw)) / moved, 10, dt)
  } else p.fwd = ease(p.fwd, 0.15, 6, dt)
  if (m.attack === 'pounce' && e.state === 'act') return
  if ((m.attack === 'lunge' || m.attack === 'hunt') && e.state === 'act') p.bound += moved / HOUND_BOUND
  else p.phase += moved * HOUND_GAIT + spin * 5 * dt
  p.turn = ease(p.turn, Math.max(-1, Math.min(1, round / 4)), 7, dt)
}

/** Off: one arc onto the spot right before him, its fore paws first. */
/** Nothing stands in a pounce from here: no pillar, no platform (it goes round it first, #256). */
const pounceOpen = (w: World, e: Enemy): boolean => {
  const y = fy(e)
  const to = landBefore(w, e, w.player.x, w.player.z, e.def.radius + PLAYER_R + BITE_REACH * 0.4)
  const h = leapRise(y, to.y, Math.hypot(to.x - e.x, to.z - e.z))
  return clearArc(w, e.def.radius, e.x, y, e.z, to.x, to.y, to.z, k => 4 * h * k * (1 - k))
}
/** About the arc of a pounce up to a platform (`roundabout`). */
const POUNCE_ARC = (k: number): number => 4 * 2.9 * k * (1 - k)

const takeOff = (w: World, e: Enemy, m: HoundMem): void => {
  const to = landBefore(w, e, m.ax, m.az, e.def.radius + PLAYER_R + BITE_REACH * 0.4)
  const d = Math.hypot(to.x - e.x, to.z - e.z)
  const dur = Math.min(POUNCE_FLY[1], Math.max(POUNCE_FLY[0], 0.3 + d * 0.035 + Math.abs(to.y - fy(e)) * 0.03))
  startLeap(e, to.x, to.z, to.y, dur)
  // The ring he is in fills as it flies, and is full as the jaws shut
  w.markers.spawn(m.ax, m.az, BITE_R, dur, e, TELE_ORANGE, { kind: 'block' })
  w.sfx('jump', e.x, e.z)
  w.sfx('dash', e.x, e.z)
  w.fx.sparks(e.x, fy(e) + 0.1, e.z, '#ffb03a', 12, 5, 0.18)
}

/** Its jaws, once a leap: they shut on whoever is before them. */
const jaws = (w: World, e: Enemy, m: HoundMem): void => {
  const p = w.player
  const y = p.y ?? 0
  if (Math.hypot(p.x - e.x, p.z - e.z) > e.def.radius + PLAYER_R + BITE_REACH || Math.abs(feetY(e) - y) > 1.5) return
  m.bitten = 0
  e.hitPlayer = true
  const got = w.hitPlayer(e, Math.round(e.dmg * BITE_DMG), { blockable: true, fromX: e.x, fromZ: e.z, kind: 'melee' })
  if (got === 'miss') { m.bitten = -1; return }
  w.sfx('bite', e.x, e.z)
  if (got === 'hit') w.shake(0.35)
  const l = Math.hypot(p.x - e.x, p.z - e.z) || 1
  w.fx.sparks(p.x + ((e.x - p.x) / l) * 0.5, y + 1.2, p.z + ((e.z - p.z) / l) * 0.5, got === 'hit' ? '#ffb03a' : '#bff6ff', 14, 6, 0.18)
}

const landed = (w: World, e: Enemy): void => {
  const y = fy(e)
  w.sfx('stomp', e.x, e.z)
  w.shake(0.2)
  w.shocks.spawn(e.x, y + 0.06, e.z, 2.2, '#ff9a3a', 0.4)
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2
    w.fx.emit({ x: e.x + Math.sin(a) * 0.8, y: y + 0.1, z: e.z + Math.cos(a) * 0.8, vx: Math.sin(a) * 3, vy: 0.7, vz: Math.cos(a) * 3, color: '#b8a890', size: 0.3, sizeEnd: 0.6, life: 0.4, drag: 3 })
  }
}

export const STEEL_HOUND_AI: MiniBossBehaviour<HoundMem> = {
  init: () => ({
    pose: newHoundPose(), vel: {}, attack: '', ax: 0, az: 1, len: 0, ticks: 0, lastX: 0, lastZ: 0, trailCd: 0,
    trail: [], embers: [], sinceHowl: 0, hunt: { on: false, lit: 0, x: 0, z: 0, a: 0, at: 'howl', n: 0, post: false }, sinceHunt: 0, hunted: false, apart: 0, bitten: -1, want: '', scripted: false, phase2: false, cone: null, mark: null, burst: false, side: 1, fire: null, fx: null, drawn: -1, beat: 0, yaw: 0
  }),

  dress(_w, e, m) {
    m.fire ??= makeFire(e)
    m.cone ??= makeCone(m, e)
  },

  intro(w, e, m, _room, dt) {
    const p = m.pose
    const y0 = fy(e)
    m.fx = w.fx
    m.fire ??= makeFire(e)
    m.yaw = e.yaw
    // Up through the floor in a fountain of sparks…
    const k = Math.min(1, e.st / INTRO_RISE)
    e.y = -1.9 * (1 - k) * (1 - k)
    if (!m.burst) {
      m.burst = true
      w.shocks.spawn(e.x, y0 + 0.06, e.z, 3.2, '#ff7a2a', 0.6)
      w.sfx('stomp', e.x, e.z)
      // The floor burns round the hole it comes out of
      for (let n = 0; n < 9; n++) m.fire?.ground.light(e.x + Math.sin(n * 0.7) * 1.55, y0, e.z + Math.cos(n * 0.7) * 1.55, 1.5)
    }
    // Clawing its way up, then shaking itself out as it stands
    p.lunge = ease(p.lunge, k < 0.8 ? 0.6 : 0, 9, dt)
    p.bound = 0.15 + 0.35 * k
    p.brake = sprung(p.brake, m.vel, 'brake', k > 0.75 && e.st < INTRO_RISE + 0.2 ? 0.8 : 0, 11, dt)
    if (k < 1 && Math.random() < 0.7) {
      w.fx.emit({ x: e.x + (Math.random() - 0.5) * 2, y: y0 + 0.1, z: e.z + (Math.random() - 0.5) * 2, vy: 5 + Math.random() * 4, color: '#ffb03a', size: 0.4, sizeEnd: 0.05, life: 0.7, gravity: 6 })
    }
    faceTo(e, w.player.x, w.player.z, 4, dt)
    m.yaw = e.yaw
    // …then the howl, head to the sky.
    const howl = e.st > INTRO_RISE + 0.2 && e.st < INTRO_T - 0.25 ? 1 : 0
    if (howl && p.howl < 0.05) w.sfx('howl', e.x, e.z)
    p.howl = sprung(p.howl, m.vel, 'howl', howl, 8, dt)
    p.heat = ease(p.heat, 1 + howl * 1.2, 6, dt)
    if (e.st >= INTRO_T) {
      e.y = 0
      return true
    }
    return false
  },

  fight(w, e, m, room, dt) {
    const p = m.pose
    const d = distToPlayer(w, e)
    m.fx = w.fx
    m.fire ??= makeFire(e)
    tickHazards(w, e, m, dt)
    if (!m.phase2 && e.hp < e.maxHp * 0.5) {
      m.phase2 = true
      m.sinceHowl = 99
      pushHud({ t: 'flash', color: '#ff7a2a', strength: 0.25 })
    }
    let crouch = 0
    let lunge = 0
    let inhale = 0
    let breath = 0
    let howl = 0
    let heat = 1
    let brake = 0
    let bite = 0
    let snap = 0
    m.apart = outOfReach(w, e) ? m.apart + dt : 0
    // Out of its walk's reach: it drops what it is at (bar a lunge under way) and goes after him
    const after = m.apart > POUNCE_WAIT && d < POUNCE_MAX && !e.leap && pounceOpen(w, e)
    if (after && m.attack !== 'pounce' &&
      ((e.state === 'tele' && m.attack !== 'howl' && m.attack !== 'hunt') || (e.state === 'act' && (m.attack === 'breath' || (m.attack === 'howl' && e.st > 0.6))) || (e.state === 'recover' && e.st > 0.15))) {
      w.markers.cancelIf(o => o === e)
      if (m.cone) m.cone.visible = false
      beginHound(w, e, m, 'pounce', room)
    }
    // Its eyes stay on him, however its body goes
    let look = Math.max(-1.25, Math.min(1.25, angDiff(Math.atan2(w.player.x - e.x, w.player.z - e.z), e.yaw)))
    switch (e.state) {
      case 'engage': {
        // Circle him at mid range, closing in when he backs off.
        const nx = (e.x - w.player.x) / (d || 1)
        const nz = (e.z - w.player.z) / (d || 1)
        let mx = -nz * m.side * 0.8
        let mz = nx * m.side * 0.8
        if (d > CLOSE_IN * closer(e)) { mx -= nx; mz -= nz } else if (d < 4 * closer(e)) { mx += nx * 0.8; mz += nz * 0.8 }
        const ml = Math.hypot(mx, mz) || 1
        const sp = hurry(e, e.def.speed * (m.phase2 ? 1.15 : 1), d, CLOSE_IN * closer(e))
        // It walks the way it goes, like a wolf round its prey, never quite turning its back
        const him = Math.atan2(w.player.x - e.x, w.player.z - e.z)
        const way = sp > 0 ? him + Math.max(-STALK, Math.min(STALK, angDiff(Math.atan2(mx, mz), him))) : him
        faceTo(e, e.x + Math.sin(way), e.z + Math.cos(way), 4.2, dt)
        // (A pillar or a platform in the way of its eyes or its pounce: round that first)
        if (!e.prey && !after && roundabout(w, e, room, POUNCE_ARC, dt)) m.side = 1
        else if (moveBody(w, e, (mx / ml) * sp * dt, (mz / ml) * sp * dt) < 0.3) m.side = -m.side
        if (Math.random() < dt * 0.25) m.side = -m.side
        e.cd -= dt
        // Out of its walk's reach: after him, whatever it was waiting for
        const a = m.want || (after ? 'pounce' : e.cd <= 0 ? pick(w, e, m, d) : null)
        m.want = ''
        if (a) beginHound(w, e, m, a, room)
        break
      }
      case 'tele': {
        const k = Math.min(1, e.st / e.teleDur)
        // (The pounce's ring runs on through its flight: it closes as the jaws do)
        teleRing(e, m.attack === 'pounce' ? e.st / (e.teleDur + BITE_IN) : k, e.teleRed, 1.6)
        heat = 1 + 1.4 * k
        if (m.attack === 'lunge') {
          crouch = Math.min(1, k * 2.2)
          // It turns along its lane, never after him: the lane is the truth.
          faceTo(e, e.x + m.ax, e.z + m.az, 8, dt)
        } else if (m.attack === 'breath') {
          // Its head comes down onto him just before the fire leaves it
          const down = e.teleDur - e.st < 0.16
          inhale = down ? 0 : Math.min(1, k * 1.6)
          breath = down ? 1 : 0
          // Aim follows him until the lock, then holds.
          if (e.teleDur - e.st > BREATH_LOCK) faceTo(e, w.player.x, w.player.z, k < 0.4 ? 4.5 : 2.4, dt)
          m.mark!.set(k, w.time)
        } else if (m.attack === 'fireball') {
          const down = e.teleDur - e.st < 0.14
          inhale = down ? 0 : Math.min(1, k * 1.8)
          breath = down ? 1 : 0
          faceTo(e, w.player.x, w.player.z, 6, dt)
        } else if (m.attack === 'pounce') {
          crouch = Math.min(1, k * 1.8)
          bite = k > 0.55 ? 0.3 : 0
          // Its spot follows him until it is off
          if (e.teleDur - e.st > POUNCE_LOCK) {
            faceTo(e, w.player.x, w.player.z, 7, dt)
            m.ax = w.player.x
            m.az = w.player.z
          }
        } else if (m.attack === 'hunt' && m.hunt.at === 'aim') {
          crouch = Math.min(1, k * 2.4)
          heat = 1.4 + 1.2 * k
          faceTo(e, e.x + m.ax, e.z + m.az, 10, dt)
        } else {
          if (m.attack === 'hunt') lightRing(w, e, m, room, k * 1.15)
          howl = Math.min(1, k * 1.5)
          faceTo(e, w.player.x, w.player.z, 3, dt)
        }
        if (e.st >= e.teleDur) {
          e.state = 'act'
          e.st = 0
          e.ring.visible = false
          m.lastX = e.x
          m.lastZ = e.z
          p.bound = 0
          if (m.attack === 'lunge') w.sfx('dash', e.x, e.z)
          else if (m.attack === 'breath') w.sfx('flameJet', e.x, e.z)
          else if (m.attack === 'pounce') takeOff(w, e, m)
          else if (m.attack === 'hunt') {
            m.hunt.at = m.hunt.at === 'aim' ? 'dash' : 'run'
            w.sfx('dash', e.x, e.z)
          }
          else {
            w.sfx('howl', e.x, e.z)
            rainEmbers(w, e, m, room)
          }
        }
        break
      }
      case 'act': {
        if (m.attack === 'hunt' && m.hunt.at === 'run') {
          // Round the ring, outside the flames, its eyes on him
          lunge = 0.8
          heat = 1.5
          const h = m.hunt
          h.a += (m.side * HUNT_RUN * dt) / (HUNT_R + HUNT_OUT)
          const [tx, tz] = ringSpot(room, m, h.a, HUNT_R + HUNT_OUT, e.def.radius + 0.35)
          const [mx, mz] = [tx - e.x, tz - e.z]
          const l = Math.hypot(mx, mz) || 1
          const go = Math.min(l, HUNT_RUN * 1.25 * dt)
          faceTo(e, tx, tz, 12, dt)
          if (moveBody(w, e, (mx / l) * go, (mz / l) * go) < 0.3 && l > 0.5) m.side = -m.side
          if (Math.random() < dt * 30) w.fx.emit({ x: e.x, y: fy(e) + 0.3, z: e.z, vx: Math.random() - 0.5, vy: 1.5, vz: Math.random() - 0.5, color: '#ff8a2a', size: 0.16, sizeEnd: 0.03, life: 0.5 })
          // (Never from right beside him: he would have no time to see it)
          if (e.st > HUNT_RUN_T && (d > 3.6 || e.st > HUNT_RUN_T + 0.8)) huntAim(w, e, m, room)
        } else if (m.attack === 'hunt' && m.hunt.at === 'dash') {
          lunge = 1
          heat = 2.2
          look = 0
          // (Its way is counted by its clock: frozen, that runs slower too)
          e.st -= dt * (1 - chill(e))
          const step = Math.min(HUNT_SPEED * dt, Math.max(0, m.len - (e.st - dt) * HUNT_SPEED))
          const frac = moveBody(w, e, m.ax * step, m.az * step)
          while (Math.hypot(e.x - m.lastX, e.z - m.lastZ) >= TRAIL_STEP * 1.5) {
            const l = Math.hypot(e.x - m.lastX, e.z - m.lastZ)
            m.lastX += ((e.x - m.lastX) / l) * TRAIL_STEP * 1.5
            m.lastZ += ((e.z - m.lastZ) / l) * TRAIL_STEP * 1.5
            m.trail.push({ x: m.lastX, z: m.lastZ, t: TRAIL_LIFE - HUNT_TRAIL })
            m.fire?.ground.light(m.lastX, fy(e), m.lastZ, HUNT_TRAIL)
          }
          // Through the flames: it takes some of them with it
          if (Math.abs(Math.hypot(e.x - m.hunt.x, e.z - m.hunt.z) - HUNT_R) < 0.4) w.fx.sparks(e.x, fy(e) + 0.7, e.z, '#ffd27a', 8, 7, 0.2)
          if (!e.hitPlayer && distToPlayer(w, e) < e.def.radius + PLAYER_R + 0.25) {
            e.hitPlayer = true
            if (w.hitPlayer(e, Math.round(e.dmg * 1.2), { blockable: false, parryable: true, fromX: e.x, fromZ: e.z, kind: 'melee' }) === 'parry') break
          }
          // The pillar between them: head first into it, and the hunt is over
          if (e.hitPlayer) sweepAside(w, e, m.ax, m.az)
          const done = e.st * HUNT_SPEED >= m.len
          if ((done && m.hunt.post) || (frac < 0.35 && e.st > 0.08 && step > HUNT_SPEED * dt * 0.9)) {
            w.fx.sparks(e.x + m.ax, fy(e) + 0.8, e.z + m.az, '#ffe07a', 24, 8)
            w.shake(0.4)
            w.sfx('bonk', e.x, e.z)
            endHunt(m)
            e.state = 'stun'
            e.st = 0
            e.stunT = 2
            pushHud({ t: 'text', x: e.x, y: fy(e) + 2.4, z: e.z, key: 'combat.dizzy', color: '#ffe07a' })
            break
          }
          if (done) {
            m.hunt.n++
            e.st = 0
            if (m.hunt.n < HUNT_DASHES[e.hp < e.maxHp / 3 ? 1 : 0]) {
              m.hunt.at = 'run'
              m.hunt.a = Math.atan2(e.x - m.hunt.x, e.z - m.hunt.z)
              if (Math.random() < 0.5) m.side = -m.side
            } else {
              endHunt(m)
              e.state = 'recover'
            }
          }
        } else if (m.attack === 'lunge') {
          lunge = 1
          heat = 2
          look = 0
          e.st -= dt * (1 - chill(e))
          const frac = moveBody(w, e, m.ax * LUNGE_SPEED * dt, m.az * LUNGE_SPEED * dt)
          keepInRoom(e, room)
          // The trail: a burning patch every TRAIL_STEP m of its path.
          while (Math.hypot(e.x - m.lastX, e.z - m.lastZ) >= TRAIL_STEP) {
            const l = Math.hypot(e.x - m.lastX, e.z - m.lastZ)
            m.lastX += ((e.x - m.lastX) / l) * TRAIL_STEP
            m.lastZ += ((e.z - m.lastZ) / l) * TRAIL_STEP
            m.trail.push({ x: m.lastX, z: m.lastZ, t: 0 })
            m.fire?.ground.light(m.lastX, fy(e), m.lastZ, TRAIL_LIFE)
          }
          if (!e.hitPlayer && distToPlayer(w, e) < e.def.radius + PLAYER_R + 0.25) {
            e.hitPlayer = true
            // A perfect block stops the lunge cold: the parry stuns it (#172).
            if (w.hitPlayer(e, Math.round(e.dmg * 1.3), { blockable: false, parryable: true, fromX: e.x, fromZ: e.z, kind: 'melee' }) === 'parry') break
          }
          const done = e.st * LUNGE_SPEED >= m.len
          // A wall stops it short: a thud and a short daze (its opening).
          if (frac < 0.35 && e.st > 0.08) {
            w.fx.sparks(e.x + m.ax, fy(e) + 0.8, e.z + m.az, '#ffe07a', 18, 7)
            w.shake(0.3)
            w.sfx('bonk', e.x, e.z)
            e.state = 'stun'
            e.st = 0
            e.stunT = 1.3
            pushHud({ t: 'text', x: e.x, y: fy(e) + 2.4, z: e.z, key: 'combat.dizzy', color: '#ffe07a' })
            break
          }
          if (done) { e.state = 'recover'; e.st = 0 }
        } else if (m.attack === 'breath') {
          breath = 1
          heat = 2.3
          const c = m.cone!
          // (The fire itself leaves its mouth: `drawFire`; this is its light on the floor.)
          m.mark!.set(1, w.time, 0.8)
          look = 0
          const tick = Math.floor(e.st / BREATH_TICK)
          if (tick >= m.ticks) {
            m.ticks = tick + 1
            if (inCone(w, e.x, e.z, e.yaw, BREATH_RANGE, BREATH_HALF)) {
              w.hitPlayer(e, Math.round(e.dmg * 0.45), { blockable: true, fromX: e.x, fromZ: e.z, kind: 'melee', hazard: 'fire' })
            }
          }
          if (e.st >= BREATH_T) {
            c.visible = false
            e.state = 'recover'
            e.st = 0
          }
        } else if (m.attack === 'fireball') {
          const n = e.lone || m.scripted ? 1 : SPIT_N[m.phase2 ? 1 : 0]
          heat = 2
          faceTo(e, w.player.x, w.player.z, 5, dt)
          // Its head snaps forward with each one, and back for the next
          const since = e.st - (m.ticks - 1) * SPIT_EVERY
          breath = m.ticks && since < 0.16 ? 1 : 0
          inhale = !breath && m.ticks < n ? 0.8 : 0
          if (m.ticks < n && e.st >= m.ticks * SPIT_EVERY) { m.ticks++; spit(w, e) }
          if (e.st >= (n - 1) * SPIT_EVERY + 0.35) { e.state = 'recover'; e.st = 0 }
        } else if (m.attack === 'pounce') {
          const u = e.leap ? e.leap.t / e.leap.dur : 1
          if (e.leap && m.bitten < 0) teleRing(e, Math.min(1, (e.teleDur + BITE_IN * (u / 0.88)) / (e.teleDur + BITE_IN)), false, 1.6)
          else e.ring.visible = false
          lunge = 1
          heat = 1.9
          p.bound = 0.12 + 0.3 * u
          look = 0
          // Its jaws open as it comes down on him, and shut as they reach him
          if (m.bitten < 0) bite = u > 0.3 ? 1 : 0.4
          else { m.bitten += dt; snap = 1 }
          faceTo(e, w.player.x, w.player.z, 9, dt)
          const down = stepLeap(e, dt)
          if (m.bitten < 0 && u > 0.45) jaws(w, e, m)
          if (e.state !== 'act') break
          if (down) {
            landed(w, e)
            if (m.bitten < 0) jaws(w, e, m)
            if (e.state !== 'act') break
            e.state = 'recover'
            e.st = 0
          }
        } else {
          howl = e.st < HOWL_T - 0.3 ? 1 : 0
          heat = 1.8
          if (e.st >= HOWL_T) { e.state = 'recover'; e.st = 0 }
        }
        break
      }
      case 'recover': {
        // It digs its paws in and slides to a stop; then a pant: its opening to punish.
        const slide = m.attack === 'lunge' || m.attack === 'hunt' ? 1 - e.st / SKID_T : 0
        if (slide > 0) {
          brake = 1
          moveBody(w, e, m.ax * SKID_SPEED * slide * dt, m.az * SKID_SPEED * slide * dt)
        } else faceTo(e, w.player.x, w.player.z, 3, dt)
        if (m.attack === 'pounce') {
          // It tears at what it holds; a leap into nothing leaves it open the longer
          if (m.bitten >= 0 && e.st < 0.3) snap = 1
          brake = m.bitten < 0 && e.st < 0.5 ? 0.8 : 0
        }
        // Run out: its head hangs, its flanks heave
        if (m.attack === 'hunt' && slide <= 0) { crouch = 0.3 + 0.18 * Math.sin(e.st * 11); heat = 0.8; look = 0 }
        const wait = m.attack === 'hunt' ? HUNT_PANT : m.attack === 'pounce' ? (m.bitten < 0 ? 1.25 : 0.7) : m.phase2 ? 0.6 : 0.85
        if (e.st > (m.apart > POUNCE_WAIT && m.attack !== 'pounce' ? Math.min(wait, 0.3) : wait)) {
          e.state = 'engage'
          e.st = 0
          e.cd = e.def.cooldown * (m.phase2 ? 0.7 : 1) * (0.8 + Math.random() * 0.4)
          m.sinceHowl++
        }
        break
      }
    }
    if (e.state !== 'tele' && !(e.state === 'act' && m.attack === 'breath') && m.cone) m.cone.visible = false
    if (!e.leap) keepInRoom(e, room)
    stride(e, m, dt)
    p.bite = sprung(p.bite, m.vel, 'bite', bite, 15, dt)
    p.snap = ease(p.snap, snap, snap ? 40 : 12, dt)
    p.crouch = sprung(p.crouch, m.vel, 'crouch', crouch, 12, dt)
    p.lunge = sprung(p.lunge, m.vel, 'lunge', lunge, lunge ? 13 : 9, dt)
    p.brake = sprung(p.brake, m.vel, 'brake', brake, 13, dt)
    p.flinch = sprung(p.flinch, m.vel, 'flinch', e.flash > 0.45 ? 1 : 0, 14, dt)
    p.look = ease(p.look, look, 6, dt)
    p.inhale = sprung(p.inhale, m.vel, 'inhale', inhale, 10, dt)
    p.breath = sprung(p.breath, m.vel, 'breath', breath, 12, dt)
    p.howl = sprung(p.howl, m.vel, 'howl', howl, 8, dt)
    p.heat = ease(p.heat, heat, 8, dt)
  },

  dying(w, e, m, dt) {
    const p = m.pose
    m.fx = w.fx
    endHunt(m)
    tickHazards(w, e, m, dt)
    if (m.cone) m.cone.visible = false
    p.dying = Math.min(1, e.deathT / 1.1)
    p.crouch = sprung(p.crouch, m.vel, 'crouch', 0, 8, dt)
    p.lunge = sprung(p.lunge, m.vel, 'lunge', 0, 8, dt)
    p.breath = sprung(p.breath, m.vel, 'breath', 0, 8, dt)
    p.howl = sprung(p.howl, m.vel, 'howl', 0, 8, dt)
    p.brake = sprung(p.brake, m.vel, 'brake', 0, 8, dt)
    p.inhale = sprung(p.inhale, m.vel, 'inhale', 0, 8, dt)
    p.run = ease(p.run, 0, 8, dt)
    p.look = ease(p.look, 0, 6, dt)
    p.daze = ease(p.daze, 0, 8, dt)
    p.heat = ease(p.heat, 2.4, 6, dt)
    // Its furnace bursts: vents blowing out one after another.
    if (Math.random() < dt * 16) {
      const v = VENTS[Math.floor(Math.random() * VENTS.length)]!
      e.root.updateMatrixWorld(true)
      _at.set(v[0], v[1], v[2]).applyMatrix4(e.rig.bones.body!.matrixWorld)
      w.fx.orbBurst(_at.x, _at.y, _at.z, HOUND_COLORS.molten, 0.7)
      w.shake(0.1)
    }
  },

  pose(e, m, time) {
    const p = m.pose
    const dt = m.drawn < 0 ? 0 : Math.max(0, Math.min(0.1, time - m.drawn))
    m.drawn = time
    if (e.state === 'stun') {
      // Whatever it was at is over: it hangs its head and reels
      for (const k of ['crouch', 'lunge', 'inhale', 'breath', 'howl', 'brake', 'run', 'look', 'turn', 'flinch', 'bite', 'snap'] as const) p[k] = ease(p[k], 0, 9, dt)
      p.heat = ease(p.heat, 0.7, 5, dt)
    }
    p.daze = ease(p.daze, e.state === 'stun' && e.stunT > 0.25 ? 1 : 0, 7, dt)
    p.time = time
    poseSteelHound(e.rig, p)
    drawFire(e, m, dt, m.beat)
    m.beat = p.bound
  },

  // (stunned, it reels by itself)
  reels: true,

  clear(_w, _e, m) {
    endHunt(m)
    if (m.cone) m.cone.visible = false
  }
}

export const STEEL_HOUND: MiniBossSpec<HoundMem> = {
  id: 'steelHound',
  sector: 'blaze',
  nameKey: 'miniboss.steelHound',
  reach: HOUND_REACH,
  def: {
    kind: 'miniboss', hp: 1050, dmg: 15, speed: 3.4, radius: 1.1, hitR: 1.3, aimY: 1.1, fly: 0,
    aggro: 30, range: [4, 8], xp: 150, bolts: [24, 36], cooldown: 1.125, tele: LUNGE_TELE, unblockable: true, armor: 1,
    // Its molten core, glowing through the grille on its back.
    weak: { part: 'core', up: 1.63, fwd: -0.11, side: 0, r: 0.38 },
    color: HOUND_COLORS.molten
  },
  build: () => figureRig('steelHound') ?? buildSteelHound(),
  behaviour: STEEL_HOUND_AI
}
