import { NG_FOLLOW_CD } from './ngPlus'
import { bossCanStart } from './attackReach'
import { HARMLESS, SHOTS, aimRush, arrives, rushRing, toFlux } from './rush'
import { STEP_PAST, aimAt, aimYaw, closer, hurry, stepIn, warned } from './foresight'
import { Color, Group, SRGBColorSpace, Vector3 } from 'three'
import { TELE_ORANGE, TELE_RED } from '../fx/teleRing'
import { makeBossShield, setBossShield } from '../fx/bossShield'
import { refloor, walkLevel } from './leap'
import { apart, clearArc, keepFooting, landAt, roundabout, uneven } from './bossGround'
import type { Enemy, World } from './world'
import { BOSSES, type BossDef } from '../data/bosses'
import { buildBossRig, poseBoss, type BossId } from '../models/bosses'
import { newMotion } from '../models/motion'
import { newBossAnim, stepBossAnim, HOP_AT, DIG_AT, LAUNCH_AT } from '../models/bossAnim'
import { makeTeleRing, setTeleRing, makeBlobShadow } from '../fx/markers'
import { FROST_SPEED } from '../fx/frostWave'
import { elementWave } from '../fx/groundWave'
import { sweepHalf } from '../fx/vexWave'
import { VEX_GUN, vexGun } from './vexGuns'
import { spray } from '../fx/tideWave'
import { BLADE_OUT, NEON_PINK, NEON_VIOLET } from '../fx/neonWave'
import { scaleDmg, scaleHp } from '../data/enemies'
import { moveCircle, hasLineOfSight, isSolidAt } from '../world/nav'
import type { Pillar } from '../world/levelGen'
import { CELL, cellCenter, type Room } from '../world/levelGen'
import { PARRY_WINDOW, stepMotion, keepOffPlayer } from './enemies'
import { PLAYER_R, EYE_H, chill } from './constants'
import { pushHud } from '../state/hud'

/**
 * ─── Core Master AI ──────────────────────────────────────────────────────────
 *
 * Bosses share the enemy record but run their own loop: an intro (drop in,
 * name card, the energy bar filling segment by segment), then a pattern
 * picker — never the same pattern twice in a row — over a small set of attack
 * primitives (volleys, lobs, leaps, dashes, floor waves, shock rings, homing
 * orbs, blinks, beams). At half health the master roars (invulnerable for a
 * beat, a shock ring bursts out) and unlocks its phase-2 patterns and a
 * shorter cooldown.
 */

/** A Core Master's entrance (s): untouchable until it ends, the name card up
 *  until then (`hud.titleHeld`). 2.4 until 2026-12-14: the card had gone at
 *  2.2 s of real time and a shot let go as it went TINKed off. */
export const BOSS_INTRO_T = 2

let nextBossId = 100000

export const createBoss = (id: BossId, level: number, x: number, z: number, room: number, rig = buildBossRig(id)): Enemy => {
  const def = BOSSES[id]
  const root = new Group()
  root.add(rig.root)
  rig.root.scale.setScalar(def.scale)
  const hp = scaleHp(def.hp, level)
  const eid = nextBossId++
  const e: Enemy = {
    id: eid, kind: 'brute', def, level, elite: false, boss: true, element: def.element,
    // Animation channels: advanced after every tick (`updateBoss`), read by
    // `poseBoss` (the humanoid bosses' idle, gait and eased acts)
    mo: newMotion(eid),
    nameKey: `boss.${id}`,
    x, z, y: 0, px: x, pz: z, py: 0, yaw: 0, vx: 0, vz: 0,
    hp, maxHp: hp, dmg: scaleDmg(def.dmg, level), room, awake: false, state: 'idle', st: 0, cd: 1.2,
    attack: '', step: 0, teleDur: def.tele, teleRed: false, guard: 0, aim: 0, stunT: 0, stunN: 0, stunAge: 99, stunImmune: 0, flash: 0,
    path: null, pathT: 0, walk: 0, anim: 0, a: 0, b: 0, tx: 0, tz: 0, sx: 0, sz: 0, hitPlayer: false,
    rig, root, shadow: makeBlobShadow(def.radius * 1.2), ring: makeTeleRing(), deathT: 0,
    guardBreakT: 0, hurtAt: -10, bossId: id, phase2: false, burnT: 0, burnDps: 0, frozenT: 0, lastWeapon: '',
    // Not in the arena until its entrance: seen through the open shutter,
    // it stood on the floor, then snapped up and dropped in.
    offstage: true
  }
  // (From the start: its shader is built behind the loading screen)
  addShield(e)
  return e
}

const bdef = (e: Enemy): BossDef => e.def as BossDef

const angDiff = (a: number, b: number): number => {
  let d = a - b
  while (d > Math.PI) d -= Math.PI * 2
  while (d < -Math.PI) d += Math.PI * 2
  return d
}

const faceTo = (e: Enemy, x: number, z: number, rate: number, dt: number): void => {
  const want = Math.atan2(x - e.x, z - e.z)
  e.yaw += Math.max(-rate * dt, Math.min(rate * dt, angDiff(want, e.yaw)))
}

const _o: [number, number] = [0, 0]
/** Move against the walls, frozen at half the pace (`chill`); the share of the move it made. */
const step = (w: World, e: Enemy, dx: number, dz: number): number => {
  const k = chill(e)
  return leapTo(w, e, dx * k, dz * k)
}
/** The same for a jump's arc, which no ice slows. */
const leapTo = (w: World, e: Enemy, dx: number, dz: number): number => {
  const want = Math.hypot(dx, dz)
  if (want < 1e-6) return 1
  if (uneven(w, e)) return walkLevel(w, e, dx, dz)
  moveCircle(w.nav, e.x, e.z, dx, dz, e.def.radius, _o)
  const got = Math.hypot(_o[0] - e.x, _o[1] - e.z)
  e.x = _o[0]
  e.z = _o[1]
  return got / want
}

/** Pattern metadata: telegraph length and whether the ring is red. */
const PATTERN: Record<string, { tele: number; red: boolean }> = {
  charge: { tele: 0.9, red: true },
  scrapToss: { tele: 0.7, red: true },
  stomp: { tele: 0.8, red: true },
  magnetPunch: { tele: 1.0, red: false },
  fireWave: { tele: 0.7, red: true },
  flameBurst: { tele: 0.6, red: false },
  leapSlam: { tele: 0.8, red: true },
  flameRing: { tele: 1.0, red: true },
  iceVolley: { tele: 0.55, red: false },
  iceVolleyBig: { tele: 0.6, red: false },
  freezeFloor: { tele: 0.6, red: true },
  dashSlash: { tele: 0.55, red: false },
  chainBolt: { tele: 0.9, red: false },
  orbStorm: { tele: 0.8, red: false },
  blink: { tele: 0.35, red: false },
  voltRing: { tele: 0.9, red: true },
  featherFan: { tele: 0.6, red: false },
  tornado: { tele: 0.8, red: true },
  dive: { tele: 0.9, red: false },
  featherStorm: { tele: 0.8, red: false },
  lobBarrage: { tele: 0.8, red: true },
  magnetMissiles: { tele: 0.7, red: false },
  polePull: { tele: 0.9, red: true },
  polarStorm: { tele: 0.8, red: false },
  burrow: { tele: 1.05, red: true },
  drillBombs: { tele: 0.7, red: true },
  quake: { tele: 0.9, red: true },
  tidalWave: { tele: 0.8, red: true },
  bubbleVolley: { tele: 0.6, red: false },
  whirlpool: { tele: 1.0, red: true },
  bladeBoomerang: { tele: 0.6, red: false },
  neonVolley: { tele: 0.55, red: false },
  laserGrid: { tele: 0.9, red: true },
  spinLunge: { tele: 0.55, red: false },
  whirlwindDash: { tele: 0.75, red: true },
  boreFlight: { tele: 0.85, red: true },
  shadowCopies: { tele: 0.6, red: false },
  droneSwarm: { tele: 0.6, red: false },
  downdraft: { tele: 0.8, red: true },
  rotorStorm: { tele: 0.8, red: false },
  // #188 Every Master's two charged attacks (`bossSpecial`)
  chargedBlast: { tele: 0.35, red: true },
  homingSalvo: { tele: 0.7, red: false },
  // #211 Each Master's second-stage attack
  whirlwind: { tele: 0.9, red: true },
  fireTornado: { tele: 0.9, red: true },
  absoluteZero: { tele: 0.9, red: true },
  shortCircuit: { tele: 0.7, red: false },
  razorCyclone: { tele: 0.8, red: false },
  scrapStorm: { tele: 0.9, red: false },
  decoyBurrow: { tele: 1.05, red: true },
  floodRise: { tele: 1.2, red: true },
  afterimage: { tele: 0.9, red: false },
  carpetBomb: { tele: 1.0, red: true },
  medley: { tele: 0.9, red: false },
  coreSweep: { tele: 1.2, red: true }
}

/**
 * #188 The charged blast: the Master stops in a shield bubble (untouchable,
 * shots TINK off it) for BLAST_CHARGE s while the ring on the floor fills —
 * then it bursts, BLAST_DMG × its damage on anyone inside its `blast.r`.
 * A slide takes none of it, a raised shield three quarters: running clear is
 * the way out. The
 * tutorial's Master charges BLAST_ONBOARD × longer.
 */
export const BLAST_CHARGE = 3
export const BLAST_ONBOARD = 1.5
export const BLAST_DMG = 1.8
/** How fast an elemental blast runs out over its ring (m/s). */
export const BLAST_WAVE = 14
/** The homing salvo's missiles: their spacing (s) and damage (× the Master's). */
const SALVO_GAP = 0.22
/** The share of the widest launch its turn can still bring onto him
 *  (an arc of its turning radius through him) that a salvo goes out at. */
const SALVO_ARC = 0.8
const SALVO_DMG = 0.9

/**
 * #188 Which charged attack the Master's `n`-th attack is (counting from 1),
 * or null for one of its own patterns: the blast every `blast.every`-th, the
 * homing salvo every `homing.every`-th (from the third on; on a clash the
 * blast wins). Every Master's homing cadence is slower than any one of its
 * own patterns comes up, so the cone volleys stay the common shot. The
 * tutorial's Master (`onboard`) keeps both for phase 2. A Master with
 * others in their place (`def.special`, the Neon Master) has those.
 */
/** #188 The blast is only committed with Flux this far into its ring
 *  (× `blast.r`): no blast is ever started that cannot reach him. */
export const BLAST_COMMIT = 0.85
export const blastCommitR = (def: BossDef): number => def.blast.r * BLAST_COMMIT
export const blastReaches = (def: BossDef, d: number): boolean => d <= blastCommitR(def)

export const bossSpecial = (def: BossDef, n: number, phase2: boolean, onboard: boolean): string | null => {
  if (onboard && !phase2) return null
  if (n % def.blast.every === 0) return def.special?.blast ?? 'chargedBlast'
  if (n % def.homing.every === 3) return def.special?.homing ?? 'homingSalvo'
  return null
}

/** The Rotor Master's downdraft: it blows Flux away (m/s, s). */
const DOWNDRAFT_S = 4.4
const DOWNDRAFT_T = 1.6

/** The Tide Master's whirlpool: its pull (m/s, s) and the ring at its end. */
const WHIRL_S = 3.8
const WHIRL_T = 2.2

/** The Drill Master's burrow: how long it tunnels after Flux (s), how fast
 *  (m/s), the warning before it bursts up (s, the marker) and its reach (m). */
const BURROW_T = 1.5
const BURROW_SPEED = 6.5
const BURROW_WARN = 0.7
const BURROW_R = 2.3

/** The Drill Master flies at Flux drill first: how fast (m/s), how far past him
 *  and at most (m), how far ahead of his middle the drill is and how wide he is
 *  (m), how long before he goes the line is set (s). */
const BORE_V = 16
const BORE_PAST = 3
const BORE_MAX = 13
export const BORE_TIP = 1.35
const BORE_WIDE = 0.6
const BORE_LOCK = 0.2

/** The Magnet Master's Pole Pull: how long it drags, how hard (m/s — under
 *  Flux's walk, so walking away holds him and a slide breaks free), and the
 *  reach of its clamp at the end. */
const POLE_PULL_T = 1.8
const POLE_PULL_S = 3.4
const POLE_CLAMP_R = 2.4

// ─── #211: each Master's second-stage attack ────────────────────────────────

/** Below half health the new attack takes this share of the picks (the first
 *  after the roar is always it), never twice in a row. */
const FRESH_SHARE = 0.4
/** After the roar (or a landing), the new attack starts within this long (s). */
const FRESH_FIRST_CD = 0.25
/** Seconds before an attack may come again (Absolute Zero is rare by design). */
const FRESH_COOLDOWN: Record<string, number> = { absoluteZero: 20, shadowCopies: 16 }
const lastUse = new WeakMap<Enemy, Record<string, number>>()

/** The Scrapper's whirlwind: its speed (m/s; faster than a walk), how fast it
 *  can turn after Flux (rad/s), the blades' reach and how long it hunts (s). */
const WIND_V = 5.5
const WIND_TURN = 1.5
const WIND_R = 2.4
const WIND_SPIN = 16
/** The Scrapyard Master's charge throws up scrap this often (s). */
const KICK_S = 0.17
const WIND_T = 4
/** The Blaze Master's fire tornado: the climb, the whirl and a burst's gap (s), its drift (m/s). */
const TORNADO_RISE = 0.6
const TORNADO_SPIN = 4.8
const TORNADO_TICK = 0.6
const TORNADO_DRIFT = 2.2
/** Absolute Zero: how long it freezes Flux (s). */
const FREEZE_S = 3
/** The Volt Master's short circuit: hops, their gap (s) and how near it lands (m). */
const HOPS = 3
const HOP_GAP = 0.45
const HOP_NEAR = 3.2
/** The Tide Master's flood: the wait (s) and how long it stands (s), Flux's walk in it. */
const FLOOD_WAIT = 1.0
const FLOOD_S = 4
const FLOOD_SLOW = 0.6
/** How far round a cover pillar the floor stays dry (m). */
const FLOOD_DRY = 2
/** The Neon Master's afterimages: dashes, their gap (s), the blink's distance (m). */
const GHOSTS = 3
const GHOST_GAP = 0.6
const GHOST_FROM = 7
/** His lunge: two full turns over this long (s), how fast it starts off (m/s)
 *  and how near it stops (m). */
export const LUNGE_T = 0.5
const LUNGE_V = 21
const LUNGE_STOP = 1.6
/** His dash down a line: four times as fast as the Scrapper's whirlwind, spinning
 *  twice as fast; how far past Flux it goes and how far at most (m); the last
 *  of its wind-up it no longer aims (s): the line he sees is the line he takes. */
export const DASH_V = WIND_V * 4
export const DASH_SPIN = WIND_SPIN * 2
const DASH_PAST = 4.5
const DASH_MAX = 14
const DASH_LOCK = 0.2
/** Out of the dark: how far off he stands (m), and what he winds up there. */
const DARK_FROM = 7
/** …and how long at most before he strikes (s; the lights are down for 5). */
const SHADOW_WAIT = 4
const DARK_BAND = [5.5, 8.5] as const
const DARK_PICKS = ['whirlwindDash', 'spinLunge'] as const
/** Until when he stands off in it (`World.time`), waiting to strike. */
const darkQ = new WeakMap<Enemy, number>()
/** The Rotor Master's carpet: bombs a strip, spacing (m), strips' offset (m). */
const CARPET_N = 8
const CARPET_STEP = 2.6
const CARPET_LANE = 5.5
/** Vex's Core sweep: its turn (s) and the beam's length (m). */
const SWEEP_T = 3.5
const SWEEP_LEN = 14

const _dry = new Color('#9dffc2')

/** The cover pillar standing between (ax, az) and (bx, bz), if any. */
const pillarBetween = (w: World, ax: number, az: number, bx: number, bz: number): Pillar | null => {
  const dx = bx - ax
  const dz = bz - az
  const l2 = dx * dx + dz * dz || 1
  for (const c of w.map.pillars) {
    if (c.gone) continue
    const t = Math.max(0, Math.min(1, ((c.x - ax) * dx + (c.z - az) * dz) / l2))
    if (Math.hypot(ax + dx * t - c.x, az + dz * t - c.z) < c.r + 0.35) return c
  }
  return null
}

/** Whether (x, z) is inside `room`'s cells. */
const inRoom = (room: Room | null, x: number, z: number): boolean =>
  !room || (x >= room.x0 * 3 && x < (room.x0 + room.w) * 3 && z >= room.z0 * 3 && z < (room.z0 + room.h) * 3)

/** A free spot `r` m from Flux, near bearing `a` (from him), in the room. */
const spotNear = (w: World, room: Room | null, a: number, r: number): [number, number] | null => {
  const p = w.player
  for (let k = 0; k < 9; k++) {
    const aa = a + Math.ceil(k / 2) * 0.45 * (k % 2 ? 1 : -1)
    const x = p.x + Math.sin(aa) * r
    const z = p.z + Math.cos(aa) * r
    if (inRoom(room, x, z) && !isSolidAt(w.nav, x, z)) return [x, z]
  }
  return null
}

/**
 * How a boss keeps its distance: a short walk at a time, toward Flux, away
 * from him, round him, or half sideways (in and round at once), always facing
 * him. `r` + is toward him, `l` round him; the walk eases from one into the next.
 */
interface Feet { r: number; l: number; left: number; vx: number; vz: number; seed: number; last: number }
const feetQ = new WeakMap<Enemy, Feet>()
/** The walks: [toward him, round him, how often]. */
export const BOSS_WALKS: ReadonlyArray<readonly [r: number, l: number, often: number]> = [
  [1, 0, 1], [-1, 0, 1], [0.7, 0.7, 2], [-0.7, 0.7, 2], [0, 1, 2]
]
/** Round him no faster than this (rad/s): close up, a full stride sideways
 *  would spin it on the spot, its feet dragged along. */
const ROUND_RATE = 0.8
/** Backwards it is slower. */
const BACK_SPEED = 0.8

const bossWalk = (w: World, e: Enemy, d: number, lo: number, hi: number, pressing: boolean, dt: number): void => {
  let f = feetQ.get(e)
  if (!f) feetQ.set(e, f = { r: 0, l: 1, left: 0, vx: 0, vz: 0, seed: (Math.imul(e.id + 1, 2654435761) >>> 0) || 1, last: -1 })
  // (Its own dice: a walk never changes what the fight rolls.)
  const roll = (): number => (f.seed = (Math.imul(f.seed, 1664525) + 1013904223) >>> 0) / 4294967296
  // Back from an attack it starts from a stand
  if (e.st <= dt * 1.5) f.vx = f.vz = f.left = 0
  f.left -= dt
  if (f.left <= 0) {
    // Near an edge of its band it does not walk out over it
    const q = (d - lo) / Math.max(0.1, hi - lo)
    const fits = (k: number): boolean => k !== f.last && !(BOSS_WALKS[k]![0] > 0 && q < 0.3) && !(BOSS_WALKS[k]![0] < 0 && q > 0.7)
    let sum = 0
    BOSS_WALKS.forEach((v, k) => { if (fits(k)) sum += v[2] })
    let at = roll() * sum
    const k = BOSS_WALKS.findIndex((v, i) => fits(i) && (at -= v[2]) <= 0)
    f.last = k < 0 ? 4 : k
    const [r, l] = BOSS_WALKS[f.last]!
    f.r = r
    f.l = l * (roll() < 0.5 ? -1 : 1)
    f.left = 0.8 + 0.8 * roll()
  }
  // Out of its band, or with an attack due that does not reach: back in, whatever it was up to
  let r = f.r
  let l = f.l
  if (d > hi || (pressing && d > lo)) { r = 1; l *= 0.6 } else if (d < lo) { r = -1; l *= 0.6 }
  const v = hurry(e, e.def.speed * (r < -0.3 ? BACK_SPEED : 1), d, hi)
  const n = Math.hypot(r, l) || 1
  l *= Math.min(1, (ROUND_RATE * d * n) / Math.max(0.01, v * Math.abs(l)))
  const tx = (w.player.x - e.x) / (d || 1)
  const tz = (w.player.z - e.z) / (d || 1)
  const k = Math.min(1, dt * 7)
  f.vx += (((tx * r + tz * l) / n) * v - f.vx) * k
  f.vz += (((tz * r - tx * l) / n) * v - f.vz) * k
  // Against a wall: the other way round, and off it
  if (step(w, e, f.vx * dt, f.vz * dt) < 0.4 && f.left > 0.15 && Math.hypot(f.vx, f.vz) > 0.5) {
    f.l = -f.l || 1
    f.r = d > (lo + hi) / 2 ? 0.7 : 0
    f.left = Math.max(f.left, 0.6)
    f.vx *= 0.3
    f.vz *= 0.3
  }
}

/** The scrap the Magnet Master flings: where each piece starts. */
interface Scrap { x: number; y: number; z: number; over?: boolean }
const scrapQ = new WeakMap<Enemy, Scrap[]>()
/** The lumps' turns: the first after this long, then one every (s)… */
export const SCRAP_FIRST = 0.5
export const SCRAP_GAP = 0.4
/** …and one that would fly through the Master is lifted over his horns in
 *  its last moments (s), to be thrown from up there (m, at his scale 1.35). */
const SCRAP_LIFT = 0.45
export const SCRAP_OVER = 3.75
/** How near its flight may pass his middle (m). */
const SCRAP_CLEAR = 1.7

/** Where lump `k` hangs now, into `out`. (The way to Flux is looked at once,
 *  as its turn comes up.) */
const scrapAt = (e: Enemy, c: Scrap, k: number, px: number, pz: number, out: [number, number, number]): [number, number, number] => {
  const rise = Math.min(1, e.st / 0.45)
  out[0] = c.x
  out[1] = c.y + 0.35 + 0.85 * rise * (2 - rise)
  out[2] = c.z
  const u = Math.min(1, (e.st - (SCRAP_FIRST + k * SCRAP_GAP - SCRAP_LIFT)) / SCRAP_LIFT)
  if (u < 0) return out
  if (c.over === undefined) {
    const dx = px - c.x
    const dz = pz - c.z
    const t = Math.max(0, Math.min(1, ((e.x - c.x) * dx + (e.z - c.z) * dz) / Math.max(1e-6, dx * dx + dz * dz)))
    c.over = Math.hypot(c.x + dx * t - e.x, c.z + dz * t - e.z) < SCRAP_CLEAR
  }
  if (c.over) {
    // Up first, then across
    const v = Math.min(1, u * 1.7)
    const go = u * u * (3 - 2 * u)
    const l = Math.hypot(px - e.x, pz - e.z) || 1
    out[0] += (e.x + ((px - e.x) / l) * 0.5 - out[0]) * go * u
    out[1] += (SCRAP_OVER - out[1]) * v * (2 - v)
    out[2] += (e.z + ((pz - e.z) / l) * 0.5 - out[2]) * go * u
  }
  return out
}
const _scrap: [number, number, number] = [0, 0, 0]
/** The Drill Master's decoy trails. */
const decoyQ = new WeakMap<Enemy, Array<{ x: number; z: number }>>()
/** Vex's medley: the attacks still to run (`n` the one running, `gap` the pause before the next). */
const medleyQ = new WeakMap<Enemy, { ids: string[]; n: number; gap: number }>()
/** What the Medley may chain: quick, no stun on the user, none that needs cover or a long wait. */
const MEDLEY_POOL = ['shortCircuit', 'razorCyclone', 'carpetBomb', 'afterimage', 'scrapStorm']

/** The attack that is new in this stage (#211), whether or not it can start now.
 *  (The tutorial's Scrapper has it too: it is the same Master, and the first
 *  fight is where a player meets it.) */
const freshId = (e: Enemy): string | null => {
  const stage = e.bossStage ?? 0
  return e.bossId === 'vexMk1' ? (stage === 1 ? 'medley' : stage >= 2 ? 'coreSweep' : null) : e.phase2 ? bdef(e).stage2 : null
}

/** Long enough since it last came (`FRESH_COOLDOWN`). */
const rested = (w: World, e: Enemy, id: string): boolean => {
  const cd = FRESH_COOLDOWN[id]
  return !cd || w.time - (lastUse.get(e)?.[id] ?? -999) >= cd
}

/** The attack that is new in this stage (#211), when it can start now. */
const freshAttack = (w: World, e: Enemy, d: number): string | null => {
  const id = freshId(e)
  if (!id || !bossCanStart(w, e.x, e.z, id, d)) return null
  return rested(w, e, id) ? id : null
}

// ─── Intro / phase control (called by the mission) ──────────────────────────

/** How far above its own height (a flyer's hover) a boss starts its entrance:
 *  above the 4.2 m walls, out of a player's view from the door. */
const DROP_H = 9

/** The entrance: the boss arrives from above the walls (its first appearance)
 *  and lands with a shock ring. The previous pose is the top too, so the
 *  first drawn frame does not blend up from the floor. */
export const startBossIntro = (e: Enemy): void => {
  e.offstage = false
  e.awake = true
  e.state = 'alert'
  e.st = 0
  e.y = bdef(e).fly + DROP_H
  e.py = e.y
  e.px = e.x
  e.pz = e.z
}

/** One boss tick: the AI, then the motion channels (models/motion.ts) from
 *  what the body actually did — the AI below has many early returns — and
 *  the motion layer's springs (models/bossAnim.ts), which only read it. */
export const updateBoss = (w: World, e: Enemy, dt: number, room: Room | null): void => {
  e.mo.pyaw = e.yaw
  bossTick(w, e, dt, room)
  const a = (e.mo.boss ??= newBossAnim(e.id))
  const def = bdef(e)
  const headH = e.rig.height * def.scale * 0.85
  const tall = (e.rig.height + (e.rig.crown ?? 0)) * def.scale
  if (e.state === 'dead') {
    // Its death throes: it buckles, folds over, its servos jerking
    stepBossAnim(a, e, e.mo, def.fly, headH, w.player.x, w.player.z, dt, tall)
    return
  }
  // Out of Flux's body, whatever moved it (a leap landing on his spot)
  // (…but the Neon Master's dash and the Drill Master's flight go straight through where he stands)
  if (!(e.state === 'act' && (e.attack === 'whirlwindDash' || (e.attack === 'boreFlight' && e.step < 2)))) keepOffPlayer(w, e)
  stepMotion(e, dt)
  stepBossAnim(a, e, e.mo, def.fly, headH, w.player.x, w.player.z, dt, tall)
}

/** Dust kicked out round a landing (deterministic: no dice, so the fight
 *  that follows rolls the same). */
/** The air the Rotor Master's head rotor throws down (`fx/rotorWave.ts`): said every tick he climbs, hovers or blows. */
const blowDown = (w: World, e: Enemy): void => {
  if (e.bossId === 'rotorMaster') w.rotor?.down(e.x, e.z, e.y + 1.88 * bdef(e).scale)
}

const landDust = (w: World, x: number, z: number, r: number, y = 0): void => {
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2 + 0.26
    const sp = 3.2 + (k % 3) * 0.9
    w.fx.emit({
      x: x + Math.sin(a) * r, y: y + 0.15, z: z + Math.cos(a) * r, vx: Math.sin(a) * sp, vy: 0.9 + (k % 2) * 0.6, vz: Math.cos(a) * sp,
      color: k % 2 ? '#b9a993' : '#8f8375', size: 0.75, sizeEnd: 1.5, life: 0.55, drag: 2.4
    })
  }
}

/** What a boss leaves free between its body and Flux's as it walks (m). */
const TOES = 0.7
/** The near edge of the band it keeps from this player, `past` m inside it, but never on his toes (m). */
const nearest = (e: Enemy, past = 0): number => {
  const def = bdef(e)
  return Math.max(Math.min(def.range[0], def.radius + PLAYER_R + TOES), def.range[0] * closer(e) - past)
}
/** Wind-ups on the spot: he bores himself in, takes off, or his missiles' turn is measured from here. */
const ROOTED: ReadonlySet<string> = new Set(['burrow', 'decoyBurrow', 'boreFlight', 'homingSalvo', 'blink', 'roar'])

/** Down onto a spot picked as he winds up. */
const LEAPS: ReadonlySet<string> = new Set(['stomp', 'leapSlam', 'dive'])
/** How high each goes over the straight line from floor to floor, `k` of the way along (m). */
const RISE: Readonly<Record<string, (k: number) => number>> = {
  stomp: k => Math.sin(k * Math.PI) * 3.8,
  leapSlam: k => Math.sin(k * Math.PI) * 3.4,
  dive: k => 4 * (1 - k) + 0.6 * k
}
/** The leap of his that he knows, if any (what he goes round for: `roundabout`). */
const riseOf = (e: Enemy): ((k: number) => number) | null => {
  const id = bdef(e).patterns.find(a => LEAPS.has(a))
  return id ? RISE[id]! : null
}
/** …and that he can start now: nothing stands in its arc (#256: he never jumps through a pillar or a dock). */
const leapOpen = (w: World, e: Enemy, a: string): boolean => {
  if (!LEAPS.has(a) || (!uneven(w, e) && !w.map.pillars.some(p => !p.gone))) return true
  const to = landAt(w, e, w.player.x, w.player.z)
  if (apart(w, e) && Math.abs(to.y - (w.player.y ?? 0)) > 0.9) return false
  return clearArc(w, e.def.radius, e.x, e.floor ?? 0, e.z, to.x, to.y, to.z, RISE[a]!)
}
/** What runs along the floor: no use against one who stands on another level. */
const FLOOR_BOUND: ReadonlySet<string> = new Set([
  'charge', 'dashSlash', 'magnetPunch', 'burrow', 'decoyBurrow', 'polePull', 'whirlpool', 'flameRing', 'voltRing', 'fireWave', 'tidalWave',
  'laserGrid', 'spinLunge', 'whirlwindDash', 'boreFlight', 'whirlwind', 'floodRise', 'afterimage', 'freezeFloor', 'chargedBlast'
])
/** Flux on another level: this often he comes up (or down) after him, when he can. */
const AFTER_HIM = 0.6
/** The floor his leap comes down on. */
const landQ = new WeakMap<Enemy, number>()
/** One step of a leap from floor to floor: `k` of its way (1: he is down). */
const arcTo = (w: World, e: Enemy, k: number, rise: number): void => {
  const y0 = e.floor ?? 0
  const y1 = landQ.get(e) ?? y0
  if (uneven(w, e)) {
    // (Its arc was looked at before he set off: no wall or dock stops him now)
    e.x = e.sx + (e.tx - e.sx) * k
    e.z = e.sz + (e.tz - e.sz) * k
    e.y = (y1 - y0) * k + rise
    if (k >= 1) refloor(e, y1)
    return
  }
  leapTo(w, e, e.sx + (e.tx - e.sx) * k - e.x, e.sz + (e.tz - e.sz) * k - e.z)
  e.y = rise
}

/** Begin `pick`'s wind-up now (the picker below; the boss lab's buttons). */
export const startBossAttack = (w: World, e: Enemy, pick: string): void => {
  const meta = PATTERN[pick] ?? { tele: 0.8, red: false }
  if (FRESH_COOLDOWN[pick]) {
    const u = lastUse.get(e) ?? {}
    u[pick] = w.time
    lastUse.set(e, u)
  }
  e.attack = pick
  // (Of a player who always slides at the same beat, none knows it any more)
  e.teleDur = warned(w, e, meta.tele * (e.phase2 ? 0.85 : 1) * (e.tempo ?? 1)) * (w.foresight?.hold() ?? 1)
  e.teleRed = meta.red
  e.state = 'tele'
  e.st = 0
  e.step = 0
  e.hitPlayer = false
  // Aim now: leaps/lobs commit to where the player stands at the wind-up (a
  // good one: to where he is going)
  const at = LEAPS.has(pick) ? aimAt(w, e, e.teleDur + (pick === 'dive' ? DIVE_T : 0.72)) : w.player
  e.tx = at.x
  e.tz = at.z
  if (LEAPS.has(pick) && uneven(w, e)) {
    // Down where he fits, on Flux's own floor; what stands in the way of where Flux is going does not count: he leaps at where he is
    let to = landAt(w, e, at.x, at.z)
    if (!clearArc(w, e.def.radius, e.x, e.floor ?? 0, e.z, to.x, to.y, to.z, RISE[pick]!)) to = landAt(w, e, w.player.x, w.player.z)
    e.tx = to.x
    e.tz = to.z
    landQ.set(e, to.y)
    // (No lane runs from one floor to the other: the ground he comes down on)
    if (pick === 'dive' && Math.abs(to.y - (e.floor ?? 0)) > 0.3) w.markers.spawn(to.x, to.z, DIVE_REACH, e.teleDur + DIVE_T, e, TELE_ORANGE, { kind: 'block' })
  }
  if (pick === 'stomp' || pick === 'leapSlam') w.markers.spawn(e.tx, e.tz, 2.8, e.teleDur + 0.75, e)
}

const bossTick = (w: World, e: Enemy, dt: number, room: Room | null): void => {
  e.px = e.x
  e.pz = e.z
  e.py = e.y
  e.st += dt
  e.anim += dt
  e.flash = Math.max(0, e.flash - dt * 8)
  if (e.state === 'dead') {
    e.deathT += dt
    // A ripple of explosions across the body before the big pop
    if (e.deathT < 1.6 && Math.random() < dt * 14) {
      const s = bdef(e).scale
      w.fx.orbBurst(e.x + (Math.random() - 0.5) * 1.4 * s, e.y + Math.random() * 2 * s, e.z + (Math.random() - 0.5) * 1.4 * s, bdef(e).color, 0.6)
      w.shake(0.12)
    }
    return
  }
  const d = Math.hypot(w.player.x - e.x, w.player.z - e.z)
  const def = bdef(e)
  const fly = def.fly
  if (e.state !== 'act' && e.state !== 'alert') keepFooting(w, e, dt)

  if (e.state === 'idle') return
  if (e.state === 'alert') {
    // Intro: drop in from above, land with a shock ring.
    const k = Math.min(1, e.st / 0.8)
    e.y = fly + (1 - k * k) * DROP_H
    if (k >= 1 && e.a === 0) {
      e.a = 1
      w.shocks.spawn(e.x, 0.05, e.z, 4, def.color, 0.5)
      w.fx.sparks(e.x, 0.3, e.z, def.color, 24, 8, 0.24)
      if (fly === 0) landDust(w, e.x, e.z, 0.9 * def.scale)
      w.shake(0.5)
      w.sfx('stomp', e.x, e.z)
    }
    faceTo(e, w.player.x, w.player.z, 6, dt)
    if (e.st >= BOSS_INTRO_T + (e.beatHold ?? 0)) {
      e.beatHold = 0
      e.state = 'engage'
      e.st = 0
      e.a = 0
      e.cd = 0.8
    }
    return
  }
  // The bubble only ever holds through its own charge (#188)
  if (e.bossShield && (e.state !== 'act' || e.attack !== 'chargedBlast')) e.bossShield = 0
  e.stunAge += dt
  e.stunImmune = Math.max(0, e.stunImmune - dt)
  if (e.state === 'stun') {
    e.stunT -= dt
    e.y += (fly - e.y) * Math.min(1, dt * 6)
    if (e.stunT <= 0) {
      e.state = 'engage'
      e.st = 0
      e.cd = Math.max(e.cd, 0.4)
    }
    return
  }
  // Phase 2: roar (invulnerable beat) + ring burst
  if (!e.phase2 && e.hp < e.maxHp * 0.5 && (e.state === 'engage' || e.state === 'recover')) {
    e.phase2 = true
    e.newSeen = false
    e.state = 'act'
    e.attack = 'roar'
    e.st = 0
    e.ring.visible = false
    pushHud({ t: 'flash', color: def.color, strength: 0.35 })
    w.sfx('bossIntro', e.x, e.z)
    return
  }

  switch (e.state) {
    case 'engage': {
      e.y += (fly + Math.sin(e.anim * 2) * (fly > 0 ? 0.25 : 0) - e.y) * Math.min(1, dt * 4)
      faceTo(e, w.player.x, w.player.z, 5, dt)
      // Hidden in the dark he set (the Neon Master): off to one side, then
      // out of it at Flux
      const dark = darkQ.get(e)
      if (dark !== undefined) {
        const picks = [...DARK_PICKS, ...(e.phase2 ? ['afterimage'] : [])].filter(a => bossCanStart(w, e.x, e.z, a, d))
        if (w.time < dark) {
          bossWalk(w, e, d, DARK_BAND[0], DARK_BAND[1], e.cd <= 0 && !picks.length, dt)
          e.cd -= dt
          if (e.cd > 0 || !picks.length) break
          darkQ.delete(e)
          startBossAttack(w, e, picks[Math.floor(Math.random() * picks.length)]!)
          break
        }
        darkQ.delete(e)
      }
      // The next attack is its charged blast (#188): it walks in until Flux
      // is well inside the ring before it commits (`blastReaches`).
      const next = bossSpecial(def, (e.bossN ?? 0) + 1, e.phase2, !!e.onboard)
      const blastDue = next === 'chargedBlast'
      // Hold mid range on its feet (closer while its blast waits)
      // An expert it keeps closer to, but never on his toes
      const share = closer(e)
      const near = nearest(e)
      const far = Math.max(Math.min(def.range[1], near + 1), def.range[1] * share)
      const lo = blastDue ? 0 : near
      const hi = blastDue ? Math.min(far, blastCommitR(def) * 0.8) : far
      // (Round a pillar or a dock that hides Flux, or stands in the way of a leap up to him)
      if (e.def.speed > 0 && !roundabout(w, e, room, riseOf(e), dt)) bossWalk(w, e, d, lo, hi, e.cd <= 0, dt)
      e.cd -= dt
      // Every few attacks a charged one (#188). A blast only when he is
      // inside its ring: out of it, it stays due (the count waits) and an
      // ordinary pattern comes meanwhile, which does not count either.
      // (So does whatever comes in its place, or the salvo's, until it reaches.)
      const other = apart(w, e)
      const waits = !!next && !(blastDue ? blastReaches(def, d) && !other && !(uneven(w, e) && (e.floor ?? 0) > 0.5) : bossCanStart(w, e.x, e.z, next, d))
      const special = e.cd <= 0 && !waits ? next : null
      // Only a pattern that reaches him from here (#180): none does, and it
      // keeps closing in (the strafe above walks it into its band).
      const pool = e.cd <= 0 && !special ? (e.phase2 ? [...def.patterns, ...def.patterns2] : def.patterns).filter(a => bossCanStart(w, e.x, e.z, a, d) && rested(w, e, a) && leapOpen(w, e, a) && !(other && FLOOR_BOUND.has(a)) && !(def.away && d < def.away.from && def.away.ids.includes(a))) : []
      // #211 The attack new to this stage: first after the roar, then often.
      const fresh = !special && e.cd <= 0 ? freshAttack(w, e, d) : null
      const wantFresh = !!fresh && (!e.newSeen || (Math.random() < FRESH_SHARE && e.attack !== fresh))
      if (special || wantFresh || pool.length) {
        let pick = special ?? (wantFresh ? fresh! : w.foresight ? w.foresight.pick(pool) : pool[Math.floor(Math.random() * pool.length)]!)
        if (!special && !wantFresh && pick === e.attack && pool.length > 1) pick = pool[(pool.indexOf(pick) + 1) % pool.length]!
        // (Flux gone up, or down: after him)
        const after = other && !special ? pool.filter(a => LEAPS.has(a)) : []
        if (after.length && Math.random() < AFTER_HIM) pick = after[0]!
        if (pick === fresh) {
          e.newSeen = true
        }
        if (!waits) e.bossN = (e.bossN ?? 0) + 1
        startBossAttack(w, e, pick)
      }
      break
    }
    case 'tele': {
      const locked = (e.attack === 'whirlwindDash' && e.st > e.teleDur - DASH_LOCK) || (e.attack === 'boreFlight' && e.st > e.teleDur - BORE_LOCK)
      if (!locked) faceTo(e, w.player.x, w.player.z, e.attack === 'charge' || e.attack === 'dashSlash' ? 3 : 7, dt)
      // An expert's boss comes a step nearer first (its lane is laid anew every tick)
      if (e.def.speed > 0 && !ROOTED.has(e.attack)) {
        const v = stepIn(e, e.def.speed, d, nearest(e, STEP_PAST)) * dt
        if (v > 0) step(w, e, (w.player.x - e.x) / d * v, (w.player.z - e.z) / d * v)
      }
      // (The line he will take, on the floor)
      if (e.attack === 'whirlwindDash') w.neon?.lane(e.x, e.z, e.yaw, runway(w, e, d), BLADE_OUT, e.st / e.teleDur)
      if (e.attack === 'dive' || e.attack === 'carpetBomb') {
        e.y += (4 - e.y) * Math.min(1, dt * 3)
        blowDown(w, e)
      } else if (e.attack === 'downdraft') blowDown(w, e)
      if (e.bossId === 'drillMaster') headFirst(w, e, e.st / e.teleDur, dt)
      layLane(w, e, d)
      const eta = bossEta(e, d)
      if (eta !== null) rushRing(e, eta, PARRY_WINDOW, 1.4 * def.scale)
      else if (HARMLESS.has(e.attack) && !e.teleRed) e.ring.visible = false
      else setTeleRing(e.ring, e.st / e.teleDur, e.teleRed, SHOTS.has(e.attack) ? 0 : Math.min(0.5, PARRY_WINDOW / e.teleDur), 1.4 * def.scale)
      if (e.st >= e.teleDur) {
        e.state = 'act'
        e.st = 0
        e.step = 0
        e.a = 0
        e.b = 0
        e.sx = e.x
        e.sz = e.z
        e.ring.visible = false
      }
      break
    }
    case 'act':
      if (runPattern(w, e, dt, d, room)) {
        e.state = 'recover'
        e.st = 0
      }
      break
    case 'recover': {
      e.y += (fly - e.y) * Math.min(1, dt * 5)
      faceTo(e, w.player.x, w.player.z, 4, dt)
      if (e.st > (e.phase2 ? 0.45 : 0.7)) {
        e.state = 'engage'
        e.st = 0
        e.cd = def.cooldown * (e.phase2 ? 0.7 : 1) * (0.8 + Math.random() * 0.4) * (e.tempo ?? 1)
        // New Game+: now and then the next attack comes straight away.
        if (e.followUp && Math.random() < e.followUp) e.cd = Math.min(e.cd, NG_FOLLOW_CD)
        // The roar is over and the new attack has not been seen: it comes now.
        if (!e.newSeen && freshId(e)) e.cd = Math.min(e.cd, FRESH_FIRST_CD)
      }
      break
    }
  }
  if (e.state !== 'tele') e.ring.visible = false
  // A blow that rushes in: its ring closes as he arrives, not as he sets off
  if (e.state === 'act') {
    const eta = bossEta(e, Math.hypot(w.player.x - e.x, w.player.z - e.z))
    if (eta !== null) rushRing(e, eta, PARRY_WINDOW, 1.4 * def.scale)
  }
}

/** His rushes: how fast (m/s), how long at most (s), how near they stop and how
 *  far the blow at the end reaches (m). The lane reads the same numbers. */
const CHARGE_V = 13
const CHARGE_T = 1.6
const CHARGE_HIT = 0.2
const SLASH_V = 17
const SLASH_T = 0.55
const SLASH_STOP = 1.9
const SLASH_REACH = 2.6
const PUNCH_V = 10
const PUNCH_T = 0.5
const PUNCH_STOP = 2.6
const PUNCH_REACH = 3.2
const DIVE_T = 0.45
const DIVE_REACH = 2.4
const GHOST_V = 18
const GHOST_T = 0.45

/** Seconds until a rush a block takes is there, once it goes (null: no such rush). */
const bossEta = (e: Enemy, d: number): number | null => {
  const act = e.state === 'act'
  if (act && e.step > 0 && e.attack !== 'spinLunge') return null
  switch (e.attack) {
    case 'dashSlash': return Math.min(act ? SLASH_T - e.st : SLASH_T, Math.max(0, d - SLASH_STOP) / SLASH_V)
    case 'magnetPunch': return Math.min(act ? PUNCH_T - e.st : PUNCH_T, Math.max(0, d - PUNCH_STOP) / PUNCH_V)
    case 'dive': return act ? DIVE_T - e.st : DIVE_T
    case 'spinLunge': return act && e.st >= LUNGE_T ? 0 : arrives(d, BLADE_OUT, LUNGE_V * 0.8)
  }
  return null
}

/** Whose blast is marked in red, not in his own colour: it is the colour of his
 *  floor (the tide's water, the drill's rock, the magnet's strips). */
const RED_BLAST: ReadonlySet<string> = new Set(['tideMaster', 'drillMaster', 'magnetMaster'])

/** The way his rush will take, on the floor: laid while he winds up, and
 *  carried along by those that go after Flux (`k` 1: he is on it). */
const layLane = (w: World, e: Enemy, d: number, k = Math.min(1, e.st / e.teleDur)): void => {
  const to = toFlux(w, e)
  switch (e.attack) {
    case 'charge':
      return aimRush(w, e, aimYaw(w, e, CHARGE_V, e.x, e.z, true), CHARGE_V * CHARGE_T, e.def.radius + CHARGE_HIT, k)
    case 'whirlwind':
      return aimRush(w, e, to, d + WIND_R, WIND_R, k)
    case 'boreFlight':
      return aimRush(w, e, e.yaw, Math.min(BORE_MAX, d + BORE_PAST), BORE_WIDE, k, false, BORE_TIP)
    case 'dashSlash':
      return aimRush(w, e, to, Math.min(Math.max(0, d - SLASH_STOP), SLASH_V * SLASH_T), 0.7, k, true, SLASH_REACH, 1.9)
    case 'magnetPunch':
      return aimRush(w, e, to, Math.min(Math.max(0, d - PUNCH_STOP), PUNCH_V * PUNCH_T), 0.9, k, true, PUNCH_REACH, 2.2)
    case 'spinLunge':
      return aimRush(w, e, to, Math.min(Math.max(0, d - LUNGE_STOP), LUNGE_V * LUNGE_T * 0.7), BLADE_OUT, k, true)
    case 'afterimage':
      // (Only from where he blinks in: `runOne`)
      if (k >= 1) aimRush(w, e, to, Math.min(Math.max(0, d - SLASH_STOP), GHOST_V * GHOST_T), 0.7, k, true, SLASH_REACH, 1.9)
      return
    case 'dive': {
      // Down onto the spot he picked as he began: wide where he lands
      if (uneven(w, e) && Math.abs((landQ.get(e) ?? 0) - (e.floor ?? 0)) > 0.3) return
      const far = Math.hypot(e.tx - e.x, e.tz - e.z)
      return aimRush(w, e, far > 0.5 ? Math.atan2(e.tx - e.x, e.tz - e.z) : e.yaw, far, 0.8, k, true, DIVE_REACH, 2.2)
    }
  }
}

// ─── Patterns ────────────────────────────────────────────────────────────────

/** Fire a fan of `n` shots over `spread` radians toward the player. */
const volley = (w: World, e: Enemy, n: number, spread: number, speed: number, dmgMul: number, y = 1.2): void => {
  const base = aimYaw(w, e, speed)
  const s = bdef(e).scale
  // Dr. Vex's leave the gun that throws them, for the same places
  const far = Math.hypot(w.player.x - e.x, w.player.z - e.z)
  const gun = far > 2.5 ? vexGun(e, VEX_GUN[e.attack as keyof typeof VEX_GUN]) : null
  if (gun) w.fx.flash(gun.x, gun.y, gun.z, e.attack === 'iceVolley' ? '#8fdcff' : '#ff8a3a', 1.1, 0.12)
  for (let k = 0; k < n; k++) {
    const a = base + (n === 1 ? 0 : (k / (n - 1) - 0.5) * spread)
    if (gun) {
      w.fireEnemyShot(e, gun.x, gun.y, gun.z, e.x + Math.sin(a) * far - gun.x, EYE_H - 0.45 - gun.y, e.z + Math.cos(a) * far - gun.z, speed, Math.round(e.dmg * dmgMul))
      continue
    }
    w.fireEnemyShot(e, e.x + Math.sin(a) * 0.8 * s, y * s, e.z + Math.cos(a) * 0.8 * s, Math.sin(a), (EYE_H - 0.45 - y * s) / 14, Math.cos(a), speed, Math.round(e.dmg * dmgMul))
  }
  w.sfx('enemyShot', e.x, e.z)
}

/** Leap to (tx, tz) over `dur`; returns true on landing (with ring + AoE). */
const leap = (w: World, e: Enemy, dur: number, height: number, color: string): boolean => {
  const k = Math.min(1, e.st / dur)
  arcTo(w, e, k, Math.sin(k * Math.PI) * height + bdef(e).fly)
  if (k >= 1) {
    const y = e.floor ?? 0
    w.shocks.spawn(e.x, y + 0.05, e.z, 3.2, color, 0.45)
    w.fx.sparks(e.x, y + 0.3, e.z, color, 20, 8, 0.24)
    landDust(w, e.x, e.z, 0.8 * bdef(e).scale, y)
    if (e.bossId === 'scrapper') w.scrap?.burst(e.x, 0.6, e.z, 2.3)
    w.shake(0.5)
    w.sfx('stomp', e.x, e.z)
    if (Math.hypot(w.player.x - e.x, w.player.z - e.z) < 2.8 + PLAYER_R) {
      w.hitPlayer(e, Math.round(e.dmg * 1.3), { blockable: false, fromX: e.x, fromZ: e.z, kind: 'aoe' })
    }
    return true
  }
  return false
}

const melee = (w: World, e: Enemy, reach: number, dmgMul: number): void => {
  const d = Math.hypot(w.player.x - e.x, w.player.z - e.z)
  const ang = Math.abs(angDiff(Math.atan2(w.player.x - e.x, w.player.z - e.z), e.yaw))
  w.sfx('punch', e.x, e.z)
  if (d < reach + PLAYER_R && ang < 1.2) {
    w.hitPlayer(e, Math.round(e.dmg * dmgMul), { blockable: true, fromX: e.x, fromZ: e.z, kind: 'melee' })
  }
}

/** How far the Neon Master's dash goes from here (m): past Flux, no further than the wall. */
const runway = (w: World, e: Enemy, d: number): number => {
  const long = Math.min(DASH_MAX, d + DASH_PAST)
  for (let r = 1; r < long; r += 0.5) if (isSolidAt(w.nav, e.x + Math.sin(e.yaw) * r, e.z + Math.cos(e.yaw) * r)) return r
  return long
}

/** Earth thrown up where the Drill Master leaves the floor, or lands on it. */
const kickEarth = (w: World, x: number, z: number, size: number): void => {
  if (w.drill) w.drill.burst(x, 0.1, z, size)
  else landDust(w, x, z, 0.9)
}

/** The Drill Master's wind-ups that end head first: earth thrown off the hop,
 *  the hole his drill bores, what flies out of it round and round. */
const headFirst = (w: World, e: Enemy, k: number, dt: number): void => {
  const was = k - dt / e.teleDur
  const over = (at: number): boolean => k >= at && was < at
  if (e.attack === 'boreFlight') {
    if (over(LAUNCH_AT)) w.sfx('gust', e.x, e.z)
    return
  }
  if (e.attack !== 'burrow' && e.attack !== 'decoyBurrow') return
  if (over(HOP_AT)) kickEarth(w, e.x, e.z, 0.6)
  if (over(DIG_AT)) {
    w.sfx('stomp', e.x, e.z)
    w.shake(0.25)
    w.drill?.burst(e.x, 0.1, e.z, 1)
  }
  if (k < DIG_AT) return
  // (The last of it as he is gone: `burrow`)
  w.drill?.dig(e, e.x, e.z, Math.min(0.99, (k - DIG_AT) / (1 - DIG_AT)))
  for (let i = 0; i < 2; i++) {
    const a = e.st * 26 + i * Math.PI
    w.fx.emit({
      x: e.x + Math.sin(a) * 0.4, y: 0.15, z: e.z + Math.cos(a) * 0.4, vx: Math.sin(a + 0.9) * 3.4, vy: 3 + Math.random() * 2.5, vz: Math.cos(a + 0.9) * 3.4,
      color: Math.random() < 0.5 ? '#6f5034' : '#b08a5c', size: 0.32, sizeEnd: 0.08, life: 0.6, gravity: 10
    })
  }
}

/** His blades, out to both sides, cut whoever is inside their circle: once an
 *  attack. True: a perfect block has stopped him. */
const bladeCircle = (w: World, e: Enemy, mul: number, blockable: boolean): boolean => {
  if (e.hitPlayer || Math.hypot(w.player.x - e.x, w.player.z - e.z) > BLADE_OUT + PLAYER_R) return false
  e.hitPlayer = true
  return w.hitPlayer(e, Math.round(e.dmg * mul), { blockable, parryable: true, fromX: e.x, fromZ: e.z, kind: 'melee' }) === 'parry'
}

/** Scratch for the blast ring's colour (no allocation per blast). */
const _blastCol = new Color()
const _hsl = { h: 0, s: 0, l: 0 }
/** A Master's colour for his charged blast's mark and shield: his own, a pale
 *  one (ice, volt) deepened, or it is lost on a pale floor. */
const blastColor = (color: string): Color => {
  _blastCol.set(color).getHSL(_hsl, SRGBColorSpace)
  return _hsl.l > 0.66 ? _blastCol.setHSL(_hsl.h, Math.max(0.9, _hsl.s), 0.6, SRGBColorSpace) : _blastCol
}

const _hand = new Vector3()
/** The ball of lightning his right hand is, under the elbow (rig units). */
const VOLT_HAND = 0.27

const lightning = (w: World, e: Enemy, ay: number, bx: number, by: number, bz: number, color: string): void => {
  const ax = e.x
  const az = e.z
  // The Volt Master's is a real bolt (`fx/voltWave.ts`), with sparks where it lands
  if (w.volt) {
    // (Dr. Vex's leaves the tips of his antennas, in turn)
    const tip = e.bossId === 'vexMk1' ? e.rig.bones[e.step % 2 ? 'tipL' : 'tipR'] : undefined
    const arm = tip ?? e.rig.bones.elbowR
    const down = tip ? 0 : VOLT_HAND
    if (arm) {
      e.root.updateMatrixWorld(true)
      arm.localToWorld(_hand.set(0, -down, 0))
    } else _hand.set(ax, ay, az)
    // (Up to just before him: on, it would run through his eyes)
    const k = Math.max(0.3, 1 - 0.8 / Math.max(0.1, Math.hypot(bx - _hand.x, bz - _hand.z)))
    w.volt.strike(_hand.x, _hand.y, _hand.z, _hand.x + (bx - _hand.x) * k, _hand.y + (by - _hand.y) * k, _hand.z + (bz - _hand.z) * k, arm ?? null, down)
    w.fx.sparks(bx, by, bz, '#a8ecff', 10, 5, 0.2)
    return
  }
  const n = Math.max(6, Math.round(Math.hypot(bx - ax, bz - az) * 2.5))
  for (let k = 0; k <= n; k++) {
    const t = k / n
    const j = k === 0 || k === n ? 0 : 0.35
    w.fx.emit({
      x: ax + (bx - ax) * t + (Math.random() - 0.5) * j, y: ay + (by - ay) * t + (Math.random() - 0.5) * j,
      z: az + (bz - az) * t + (Math.random() - 0.5) * j, color, size: 0.35, sizeEnd: 0.1, life: 0.2
    })
  }
}

/** Run the current pattern; return true when it is finished. Vex's medley
 *  (#211) runs two others one after the other under its own name. */
const runPattern = (w: World, e: Enemy, dt: number, d: number, room: Room | null): boolean => {
  const q = medleyQ.get(e)
  // A medley cut short (stunned, parried) leaves its queue behind: another attack now owns the boss.
  if (q && e.attack !== 'medley' && !q.ids.includes(e.attack)) medleyQ.delete(e)
  if (!q || !medleyQ.has(e)) return runOne(w, e, dt, d, room)
  if (q.gap > 0) {
    q.gap -= dt
    if (q.gap <= 0) {
      e.attack = q.ids[q.n]!
      e.st = 0
      e.step = 0
      e.a = 0
      e.b = 0
      e.hitPlayer = false
    }
    return false
  }
  if (!runOne(w, e, dt, d, room)) return false
  q.n++
  if (q.n >= q.ids.length) {
    medleyQ.delete(e)
    e.attack = 'medley'
    return true
  }
  q.gap = 0.6
  return false
}

const runOne = (w: World, e: Enemy, dt: number, d: number, room: Room | null): boolean => {
  const def = bdef(e)
  const s = def.scale
  const p = w.player
  switch (e.attack) {
    case 'roar': {
      if (e.step === 0) {
        e.step = 1
        w.spawnRing(e, e.x, e.z, 10, 12, Math.round(e.dmg * 0.9), def.color)
        w.shake(0.6)
      }
      e.flash = 0.6 + Math.sin(e.st * 30) * 0.4
      const over = e.st > 1.3 + (e.beatHold ?? 0)
      if (over) e.beatHold = 0
      return over
    }
    case 'charge': {
      if (e.step === 0) {
        const yaw = aimYaw(w, e, CHARGE_V, e.x, e.z, true)
        e.tx = Math.sin(yaw)
        e.tz = Math.cos(yaw)
        e.step = 1
        w.sfx('dash', e.x, e.z)
      }
      const frac = step(w, e, e.tx * CHARGE_V * dt, e.tz * CHARGE_V * dt)
      w.markers.keep(e)
      // What lies in his way flies up behind him
      if (Math.floor(e.st / KICK_S) !== Math.floor((e.st - dt) / KICK_S)) w.scrap?.burst(e.x - e.tx, 0.15, e.z - e.tz, 1.15)
      if (!e.hitPlayer && d < e.def.radius + PLAYER_R + CHARGE_HIT) {
        e.hitPlayer = true
        // A perfect block stops the charge cold: the parry stuns the boss (#172).
        if (w.hitPlayer(e, Math.round(e.dmg * 1.2), { blockable: false, parryable: true, fromX: e.x, fromZ: e.z, kind: 'melee' }) === 'parry') return false
      }
      if (frac < 0.4 && e.st > 0.1) {
        w.fx.sparks(e.x + e.tx, 1, e.z + e.tz, '#ffe07a', 20, 7)
        w.scrap?.burst(e.x + e.tx * 0.8, 1.3, e.z + e.tz * 0.8, 1.4)
        w.shake(0.35)
        w.sfx('bonk', e.x, e.z)
        e.state = 'stun'
        e.stunT = 1.7
        e.st = 0
        pushHud({ t: 'text', x: e.x, y: 2.8, z: e.z, key: 'combat.dizzy', color: '#ffe07a' })
        return false
      }
      return e.st > CHARGE_T
    }
    case 'scrapToss':
    case 'lobBarrage': {
      const n = e.attack === 'lobBarrage' ? 5 : 3
      const due = e.step * 0.15
      if (e.step < n && e.st >= due) {
        const ang = Math.atan2(p.x - e.x, p.z - e.z) + Math.PI / 2
        const off = (e.step - (n - 1) / 2) * 2.2
        const at = aimAt(w, e, 1, true)
        const tx = at.x + Math.sin(ang) * off
        const tz = at.z + Math.cos(ang) * off
        w.markers.spawn(tx, tz, 1.9, 1.05)
        w.lobShell(e, tx, tz, 1.0, Math.round(e.dmg * 0.9))
        w.sfx('lob', e.x, e.z)
        e.step++
      }
      return e.st > n * 0.15 + 0.3
    }
    case 'stomp':
      return leap(w, e, 0.75, 3.8, def.color)
    case 'leapSlam': {
      if (e.step === 0 && leap(w, e, 0.7, 3.4, def.color)) {
        e.step = 1
        w.spawnRing(e, e.x, e.z, 8, 8, Math.round(e.dmg * 0.8), def.color)
      }
      return e.step === 1 && e.st > 0.9
    }
    case 'magnetPunch': {
      if (e.step === 0) {
        // Lunge in, then swing
        const dx = p.x - e.x
        const dz = p.z - e.z
        const l = Math.hypot(dx, dz) || 1
        layLane(w, e, l, 1)
        if (l > PUNCH_STOP) step(w, e, (dx / l) * PUNCH_V * dt, (dz / l) * PUNCH_V * dt)
        if (l <= PUNCH_STOP || e.st > PUNCH_T) {
          e.step = 1
          melee(w, e, PUNCH_REACH, 1.4)
          w.scrap?.burst(e.x + Math.sin(e.yaw) * 1.9, 0.3, e.z + Math.cos(e.yaw) * 1.9, 1)
        }
        return false
      }
      return e.st > 0.8
    }
    case 'droneSwarm':
    case 'rotorStorm': {
      // Little drones that home on Flux: five (a storm: two waves and a ring).
      const storm = e.attack === 'rotorStorm'
      const n = storm ? 10 : 5
      if (e.step < n && e.st >= e.step * 0.12 + (storm && e.step >= 5 ? 0.6 : 0)) {
        const a = Math.atan2(p.x - e.x, p.z - e.z) + ((e.step % 5) - 2) * 0.5
        w.fireOrb(e, e.x + Math.sin(a) * s, 1.8 * s, e.z + Math.cos(a) * s, 5.8, Math.round(e.dmg * 0.65))
        if (storm && e.step === 4) w.spawnRing(e, e.x, e.z, 8, 9, Math.round(e.dmg * 0.8), '#b8ff5a')
        e.step++
      }
      return e.st > n * 0.12 + (storm ? 1.1 : 0.4)
    }
    case 'downdraft': {
      // The fans roar: Flux is blown back across the arena, a gust wave
      // with him to slide under.
      if (e.step === 0) {
        e.step = 1
        w.pull?.(e.x, e.z, -DOWNDRAFT_S, DOWNDRAFT_T)
        const a = Math.atan2(p.x - e.x, p.z - e.z)
        w.spawnWave(e, e.x + Math.sin(a), e.z + Math.cos(a), Math.sin(a), Math.cos(a), 8, 1.2, 22, Math.round(e.dmg * 0.9), '#ffe9a0')
        w.sfx('gust', e.x, e.z)
      }
      if (e.st < DOWNDRAFT_T) blowDown(w, e)
      if (!w.rotor && Math.random() < 0.7) {
        const a = Math.atan2(p.x - e.x, p.z - e.z) + (Math.random() - 0.5)
        w.fx.emit({ x: e.x + Math.sin(a) * 1.5, y: 0.4 + Math.random() * 1.8, z: e.z + Math.cos(a) * 1.5, vx: Math.sin(a) * 9, vz: Math.cos(a) * 9, color: '#ffffff', size: 0.3, sizeEnd: 0.05, life: 0.45 })
      }
      return e.st > DOWNDRAFT_T
    }
    case 'bladeBoomerang': {
      // Out past Flux, and back the same way: dodge it twice (or block).
      if (e.step === 0) {
        e.step = 1
        const dx = p.x - e.x
        const dz = p.z - e.z
        const l = Math.hypot(dx, dz) || 1
        e.tx = e.x + (dx / l) * (l + 4)
        e.tz = e.z + (dz / l) * (l + 4)
        w.fireEnemyShot(e, e.x + (dx / l) * s, 1.2 * s, e.z + (dz / l) * s, dx / l, 0, dz / l, 15, Math.round(e.dmg * 0.85))
        w.sfx('dash', e.x, e.z)
      }
      if (e.step === 1 && e.st >= 0.75) {
        e.step = 2
        const dx = e.x - e.tx
        const dz = e.z - e.tz
        const l = Math.hypot(dx, dz) || 1
        w.fireEnemyShot(e, e.tx, 1.2 * s, e.tz, dx / l, 0, dz / l, 15, Math.round(e.dmg * 0.85))
      }
      return e.st > 1.3
    }
    case 'neonVolley':
      if (e.step < 2 && e.st >= e.step * 0.35) {
        volley(w, e, 5, 1.1, 13, 0.7)
        e.step++
      }
      return e.st > 0.9
    case 'laserGrid': {
      // Rings out from the Master, and a cross of waves along the floor.
      if (e.step < 3 && e.st >= e.step * 0.5) {
        if (e.step === 1) {
          for (let k = 0; k < 4; k++) {
            const a = (k * Math.PI) / 2 + Math.atan2(p.x - e.x, p.z - e.z)
            w.spawnWave(e, e.x + Math.sin(a), e.z + Math.cos(a), Math.sin(a), Math.cos(a), 7, 1.0, 20, Math.round(e.dmg * 0.9), '#ff3fd2')
          }
        } else w.spawnRing(e, e.x, e.z, 8, 10, Math.round(e.dmg * 0.85), '#3ff4ff')
        e.step++
      }
      return e.st > 1.6
    }
    case 'spinLunge': {
      // Straight at him in two full turns, blades out: block it, or be gone.
      if (e.step === 0) {
        e.step = 1
        e.a = Math.atan2(p.x - e.x, p.z - e.z)
        e.b = 0
        w.sfx('dash', e.x, e.z)
      }
      const k = Math.min(1, e.st / LUNGE_T)
      if (k < 1 || e.b < 1) {
        // He keeps after him a little; the turns ease out as he lands facing him
        e.a += Math.max(-2 * dt, Math.min(2 * dt, angDiff(Math.atan2(p.x - e.x, p.z - e.z), e.a)))
        const v = LUNGE_V * (1 - 0.6 * k)
        if (d > LUNGE_STOP) step(w, e, Math.sin(e.a) * Math.min(v * dt, d - LUNGE_STOP), Math.cos(e.a) * Math.min(v * dt, d - LUNGE_STOP))
        e.b = k * (2 - k) * 0.45 + k * 0.55
        e.yaw = e.a + e.b * Math.PI * 4
        w.neon?.spin()
        if (k < 1) {
          w.markers.keep(e)
          bladeCircle(w, e, 1.15, true)
          return false
        }
        e.b = 1
        e.yaw = e.a
      }
      return e.st > LUNGE_T + 0.3
    }
    case 'whirlwindDash': {
      // Down the line on the floor, spinning: only out of it, or a perfect
      // block. Into a wall, he is dizzy, as the Scrapper is.
      if (e.step === 0) {
        e.step = 1
        e.a = e.yaw
        e.b = Math.min(DASH_MAX, d + DASH_PAST)
        w.sfx('dash', e.x, e.z)
        w.sfx('gust', e.x, e.z)
      }
      if (e.b > 0) {
        const got = step(w, e, Math.sin(e.a) * DASH_V * dt, Math.cos(e.a) * DASH_V * dt)
        e.b -= DASH_V * dt
        e.yaw += DASH_SPIN * dt
        w.neon?.spin()
        w.fx.emit({ x: e.x, y: 0.3, z: e.z, vy: 1.2, color: Math.random() < 0.5 ? NEON_PINK : NEON_VIOLET, size: 0.5, sizeEnd: 0.05, life: 0.35 })
        if (bladeCircle(w, e, 1.25, false)) return false
        if (got < 0.4) {
          w.fx.sparks(e.x + Math.sin(e.a), 1, e.z + Math.cos(e.a), def.color, 20, 7)
          w.shake(0.35)
          w.sfx('bonk', e.x, e.z)
          e.state = 'stun'
          e.stunT = 1.4
          e.st = 0
          pushHud({ t: 'text', x: e.x, y: 2.8, z: e.z, key: 'combat.dizzy', color: '#ffe07a' })
          return false
        }
        // He comes out of it facing Flux again
        if (e.b <= 0) {
          e.yaw = e.a + Math.PI
          e.sx = e.st
        }
        return false
      }
      return e.st > e.sx + 0.15
    }
    case 'boreFlight': {
      // Off his feet and straight at Flux, drill first, turning about his own
      // length: out of the line, or a perfect block. Into a wall, he is dizzy.
      if (e.step === 0) {
        e.step = 1
        e.a = e.yaw
        e.b = Math.min(BORE_MAX, d + BORE_PAST)
        w.sfx('dash', e.x, e.z)
        kickEarth(w, e.x - Math.sin(e.a) * 0.5, e.z - Math.cos(e.a) * 0.5, 0.9)
      }
      if (e.step === 1) {
        const sx = Math.sin(e.a)
        const sz = Math.cos(e.a)
        const got = step(w, e, sx * BORE_V * dt, sz * BORE_V * dt)
        e.b -= BORE_V * dt
        w.markers.keep(e)
        const y = def.aimY + 0.15
        w.drill?.bore(e, e.x, y, e.z, e.a)
        if (Math.random() < 0.6) w.fx.emit({ x: e.x + sx * BORE_TIP, y, z: e.z + sz * BORE_TIP, vx: (Math.random() - 0.5) * 5 - sx * 3, vy: (Math.random() - 0.3) * 4, vz: (Math.random() - 0.5) * 5 - sz * 3, color: '#ffd35a', size: 0.16, sizeEnd: 0.04, life: 0.3 })
        const ahead = (p.x - e.x) * sx + (p.z - e.z) * sz
        const aside = Math.abs((p.x - e.x) * sz - (p.z - e.z) * sx)
        if (!e.hitPlayer && ahead > -0.6 && ahead < BORE_TIP + PLAYER_R && aside < BORE_WIDE + PLAYER_R) {
          e.hitPlayer = true
          const r = w.hitPlayer(e, Math.round(e.dmg * 1.35), { blockable: false, parryable: true, fromX: e.x, fromZ: e.z, kind: 'melee' })
          if (r === 'parry') return false
          // Struck home: he drops off in front of him instead of flying on
          if (r !== 'miss') e.b = 0
        }
        if (e.b > 0 && (got < 0.4 || isSolidAt(w.nav, e.x + sx * BORE_TIP, e.z + sz * BORE_TIP))) {
          w.fx.sparks(e.x + sx * BORE_TIP, y, e.z + sz * BORE_TIP, '#ffd35a', 26, 8)
          w.drill?.burst(e.x + sx * BORE_TIP * 0.8, y, e.z + sz * BORE_TIP * 0.8, 1.2)
          w.shake(0.4)
          w.sfx('bonk', e.x, e.z)
          e.state = 'stun'
          e.stunT = 1.7
          e.st = 0
          pushHud({ t: 'text', x: e.x, y: 2.8, z: e.z, key: 'combat.dizzy', color: '#ffe07a' })
          return false
        }
        if (e.b <= 0) {
          e.step = 2
          e.sx = e.st
          kickEarth(w, e.x + sx * 0.3, e.z + sz * 0.3, 0.7)
          w.shake(0.2)
          w.sfx('stomp', e.x, e.z)
        }
        return false
      }
      return e.st > e.sx + 0.5
    }
    case 'shadowCopies': {
      // The lights go down and he is three: his copies run at Flux and cut
      // through him without a scratch (`sim/shadowCopies.ts`), he himself is
      // off to one side in the dark, winding up.
      if (e.step === 0) {
        e.step = 1
        w.shadows?.split(e)
        w.fx.riseRing(e.x, 0.2, e.z, def.color, 0.8, 14)
        const side = Math.random() < 0.5 ? -1 : 1
        const spot = spotNear(w, room, Math.atan2(e.x - p.x, e.z - p.z) + side * 0.8, DARK_FROM)
        if (spot) {
          e.x = e.px = spot[0]
          e.z = e.pz = spot[1]
        }
        // (Unseen: no turn of his body)
        e.yaw = e.mo.pyaw = Math.atan2(p.x - e.x, p.z - e.z)
        w.fx.riseRing(e.x, 0.2, e.z, NEON_VIOLET, 0.8, 14)
        darkQ.set(e, w.time + SHADOW_WAIT)
        w.sfx('alert', e.x, e.z)
      }
      return e.st > 0.45
    }
    case 'tidalWave': {
      // Two walls of water along the floor, a beat apart: slide under.
      if (e.step < 2 && e.st >= e.step * 0.6) {
        const a = aimYaw(w, e, 7.5) + (e.step === 0 ? -0.12 : 0.12)
        w.spawnWave(e, e.x + Math.sin(a) * 1.2, e.z + Math.cos(a) * 1.2, Math.sin(a), Math.cos(a), 7.5, 1.3, 24, Math.round(e.dmg * 1.05), '#5fd2ff')
        w.sfx('dash', e.x, e.z)
        e.step++
      }
      return e.st > 1.5
    }
    case 'bubbleVolley': {
      // Slow bubbles that drift after Flux: four, a fan.
      if (e.step < 4 && e.st >= e.step * 0.14) {
        const a = Math.atan2(p.x - e.x, p.z - e.z) + (e.step - 1.5) * 0.4
        w.fireOrb(e, e.x + Math.sin(a) * s, 1.4 * s, e.z + Math.cos(a) * s, 4.6, Math.round(e.dmg * 0.75))
        e.step++
      }
      return e.st > 0.9
    }
    case 'whirlpool': {
      // The arena swirls round the Master: Flux is drawn in; at the end a
      // ring bursts out from it.
      if (e.step === 0) {
        e.step = 1
        w.pull?.(e.x, e.z, WHIRL_S, WHIRL_T)
        w.sfx('alert', e.x, e.z)
      }
      if (e.st < WHIRL_T) w.tide?.swirl(e.x, e.z)
      if (!w.tide && Math.random() < 0.7) {
        const a = e.st * 6 + Math.random() * 6.28
        const r = 1.5 + Math.random() * 4
        w.fx.emit({ x: e.x + Math.cos(a) * r, y: 0.2, z: e.z + Math.sin(a) * r, vx: -Math.sin(a) * 3, vz: Math.cos(a) * 3, color: Math.random() < 0.5 ? '#5fd2ff' : '#bff0ff', size: 0.35, sizeEnd: 0.05, life: 0.5 })
      }
      if (e.step === 1 && e.st >= WHIRL_T) {
        e.step = 2
        w.spawnRing(e, e.x, e.z, 9, 9, Math.round(e.dmg * 0.9), '#5fd2ff')
      }
      return e.st > WHIRL_T + 0.5
    }
    case 'fireWave':
    case 'tornado': {
      const n = e.attack === 'fireWave' ? (e.phase2 ? 3 : 1) : 2
      const due = e.step * (e.attack === 'tornado' ? 0.55 : 0.12)
      if (e.step < n && e.st >= due) {
        const base = aimYaw(w, e, e.attack === 'fireWave' ? 9 : 6.5)
        const a = e.attack === 'tornado' ? base + (e.step === 0 ? -0.15 : 0.15) : base + (n === 1 ? 0 : (e.step - 1) * 0.45)
        const color = e.attack === 'fireWave' ? '#ff7a2a' : '#bffff2'
        w.spawnWave(e, e.x + Math.sin(a) * 1.2, e.z + Math.cos(a) * 1.2, Math.sin(a), Math.cos(a),
          e.attack === 'fireWave' ? 9 : 6.5, e.attack === 'fireWave' ? 1.4 : 0.95, 24, Math.round(e.dmg * 1.1), color)
        w.sfx('dash', e.x, e.z)
        e.step++
      }
      return e.st > n * 0.5 + 0.2
    }
    case 'flameBurst':
      if (e.step === 0) { volley(w, e, 5, 1.0, 11, 0.8); e.step = 1 }
      return e.st > 0.4
    case 'flameRing': {
      const due = e.step * 0.55
      if (e.step < 2 && e.st >= due) {
        w.spawnRing(e, e.x, e.z, 7, 9, Math.round(e.dmg * 0.9), '#ff7a2a')
        e.step++
      }
      return e.st > 1.3
    }
    case 'iceVolley':
    case 'iceVolleyBig': {
      const n = e.attack === 'iceVolley' ? 3 : 5
      if (e.step < n && e.st >= e.step * 0.12) {
        volley(w, e, 1, 0, 17, 0.75)
        e.step++
      }
      return e.st > n * 0.12 + 0.2
    }
    case 'freezeFloor': {
      if (e.step === 0) {
        e.step = 1
        const { x: ax, z: az } = aimAt(w, e, 0.95)
        const pts: Array<[number, number]> = [[ax, az], [ax + 2.4, az + 1.2], [ax - 2.2, az - 1.4]]
        for (const [x, z] of pts) {
          w.markers.spawn(x, z, 1.6, 1.0)
          w.lobShell(e, x, z, 0.95, Math.round(e.dmg * 0.9))
        }
      }
      return e.st > 1.1
    }
    case 'dashSlash': {
      if (e.step === 0) {
        const dx = p.x - e.x
        const dz = p.z - e.z
        const l = Math.hypot(dx, dz) || 1
        layLane(w, e, l, 1)
        if (l > SLASH_STOP) step(w, e, (dx / l) * SLASH_V * dt, (dz / l) * SLASH_V * dt)
        // (The Tide Master throws up water)
        if (e.bossId === 'tideMaster') for (let k = 0; k < 2; k++) spray(w.fx, e.x + (Math.random() - 0.5) * s, e.z + (Math.random() - 0.5) * s, (-dx / l) * 4, (-dz / l) * 4, w.tide?.waterline)
        else if (Math.random() < 0.7) w.fx.emit({ x: e.x, y: 0.8 * s, z: e.z, color: def.color, size: 0.9, sizeEnd: 0.1, life: 0.25 })
        if (l <= SLASH_STOP || e.st > SLASH_T) {
          e.step = 1
          melee(w, e, SLASH_REACH, 1.1)
          if (e.bossId === 'neonMaster') w.neon?.slash(e.x, 0.95 * s, e.z, e.yaw, 1, NEON_VIOLET)
        }
        return false
      }
      return e.st > 0.7
    }
    case 'chainBolt': {
      if (e.step === 0) {
        e.step = 1
        lightning(w, e, e.y + def.aimY * s, p.x, EYE_H - 0.4, p.z, '#fff27a')
        w.sfx('crit', e.x, e.z)
        if (hasLineOfSight(w.nav, e.x, e.z, p.x, p.z)) {
          w.hitPlayer(e, Math.round(e.dmg * 1.1), { blockable: true, fromX: e.x, fromZ: e.z, kind: 'shot' })
        }
      }
      return e.st > 0.35
    }
    case 'orbStorm': {
      if (e.step < 4 && e.st >= e.step * 0.15) {
        const a = Math.atan2(p.x - e.x, p.z - e.z) + (e.step - 1.5) * 0.5
        const gun = d > 2.5 ? vexGun(e, VEX_GUN.orbStorm) : null
        if (gun) w.fx.flash(gun.x, gun.y, gun.z, '#8fe9ff', 1.2, 0.12)
        if (gun) w.fireOrb(e, gun.x + Math.sin(a) * 0.35, gun.y, gun.z + Math.cos(a) * 0.35, 5.5, Math.round(e.dmg * 0.8))
        else w.fireOrb(e, e.x + Math.sin(a) * s, 1.6 * s, e.z + Math.cos(a) * s, 5.5, Math.round(e.dmg * 0.8))
        e.step++
      }
      return e.st > 0.8
    }
    case 'blink': {
      if (e.step === 0) {
        e.step = 1
        w.fx.riseRing(e.x, 0.2, e.z, def.color, 0.9, 16)
        // Reappear somewhere in the room 5–9 m from the player
        if (room) {
          for (let tries = 0; tries < 12; tries++) {
            const i = room.x0 + Math.floor(Math.random() * room.w)
            const j = room.z0 + Math.floor(Math.random() * room.h)
            const x = cellCenter(i)
            const z = cellCenter(j)
            const dd = Math.hypot(x - p.x, z - p.z)
            if (dd > 5 && dd < 10 && !isSolidAt(w.nav, x, z)) {
              e.x = e.px = x
              e.z = e.pz = z
              break
            }
          }
        }
        w.fx.riseRing(e.x, 0.2, e.z, def.color, 0.9, 16)
        w.sfx('beamIn', e.x, e.z)
        e.cd = 0.15
      }
      return e.st > 0.25
    }
    case 'voltRing': {
      const due = e.step * 0.6
      if (e.step < 2 && e.st >= due) {
        w.spawnRing(e, e.x, e.z, 8, 10, Math.round(e.dmg * 0.9), '#fff27a')
        // Dr. Vex's comes down off his antennas
        for (const [k, bone] of (e.bossId === 'vexMk1' && w.volt ? ['tipL', 'tipR'] : []).entries()) {
          const at = vexGun(e, bone)
          const a = e.yaw + (k ? 1 : -1) * 1.9
          if (at) w.volt!.strike(at.x, at.y, at.z, e.x + Math.sin(a) * 1.7, 0.05, e.z + Math.cos(a) * 1.7, e.rig.bones[bone] ?? null)
        }
        e.step++
      }
      return e.st > 1.4
    }
    case 'featherFan':
      if (e.step === 0) { volley(w, e, 7, 1.4, 12, 0.7); e.step = 1 }
      return e.st > 0.4
    case 'featherStorm': {
      if (e.step < 3 && e.st >= e.step * 0.3) {
        volley(w, e, 5, 1.2, 12, 0.65)
        e.step++
      }
      return e.st > 1.0
    }
    case 'magnetMissiles':
    case 'polarStorm': {
      // Horseshoes that home: three (a storm: two rounds of four with a
      // ring between).
      const storm = e.attack === 'polarStorm'
      const n = storm ? 8 : 3
      const gap = 0.18
      if (e.step < n && e.st >= e.step * gap + (storm && e.step >= 4 ? 0.5 : 0)) {
        const a = Math.atan2(p.x - e.x, p.z - e.z) + ((e.step % 4) - 1.5) * 0.45
        w.fireOrb(e, e.x + Math.sin(a) * s, 1.5 * s, e.z + Math.cos(a) * s, 6.2, Math.round(e.dmg * 0.8))
        if (storm && e.step === 3) w.spawnRing(e, e.x, e.z, 8, 9, Math.round(e.dmg * 0.8), '#5a8cff')
        e.step++
      }
      return e.st > n * gap + (storm ? 0.9 : 0.3)
    }
    case 'polePull': {
      // The poles light, the floor between hums: Flux is dragged in. At the
      // end the clamp shuts on whoever is close.
      if (e.step === 0) {
        e.step = 1
        w.pull?.(e.x, e.z, POLE_PULL_S, POLE_PULL_T)
        w.sfx('alert', e.x, e.z)
      }
      // (His field, drawn; without one: motes on their way in.)
      if (e.st < POLE_PULL_T) w.magnet?.pull(e.x, e.z, p.x, p.z)
      if (!w.magnet && Math.random() < 0.6) {
        const k = Math.random()
        const red = Math.random() < 0.5
        w.fx.emit({ x: e.x + (p.x - e.x) * k, y: 0.3 + Math.random() * 1.6, z: e.z + (p.z - e.z) * k, vx: (e.x - p.x) * 0.6, vz: (e.z - p.z) * 0.6, color: red ? '#ff4a5e' : '#5a8cff', size: 0.25, sizeEnd: 0.04, life: 0.35 })
      }
      if (e.step === 1 && e.st >= POLE_PULL_T) {
        e.step = 2
        const wave = elementWave(w, e)
        if (wave) wave.cast(e.x, e.z, POLE_CLAMP_R, 9)
        else w.shocks.spawn(e.x, 0.05, e.z, POLE_CLAMP_R, def.color, 0.35)
        w.sfx('punch', e.x, e.z)
        if (d < POLE_CLAMP_R + PLAYER_R) w.hitPlayer(e, Math.round(e.dmg * 1.3), { blockable: true, fromX: e.x, fromZ: e.z, kind: 'melee' })
      }
      return e.st > POLE_PULL_T + 0.35
    }
    case 'burrow':
    case 'decoyBurrow': {
      // #211 The decoy burrow: two false dust trails run after Flux from the same spot; only the real one bursts up (its ring marks it).
      const decoy = e.attack === 'decoyBurrow'
      const BT = decoy ? BURROW_T + 0.5 : BURROW_T
      // Down into the floor (untouchable), a dust trail chasing Flux; the
      // marker shows where it will burst up, then it does.
      if (e.step === 0) {
        e.step = 1
        e.a = 0
        e.buried = true
        w.drill?.dig(e, e.x, e.z, 1)
        w.fx.sparks(e.x, 0.3, e.z, '#8a6a52', 20, 6, 0.3)
        w.sfx('stomp', e.x, e.z)
        if (decoy) decoyQ.set(e, [{ x: e.x, z: e.z }, { x: e.x, z: e.z }])
      }
      if (e.step === 1) {
        const fakes = decoy ? decoyQ.get(e) : undefined
        if (fakes) {
          for (let k = 0; k < fakes.length; k++) {
            const f = fakes[k]!
            const a = k * 2.4 + 1.1 + e.st * 1.2
            const gx = p.x + Math.cos(a) * 3.5 - f.x
            const gz = p.z + Math.sin(a) * 3.5 - f.z
            const gl = Math.hypot(gx, gz) || 1
            f.x += (gx / gl) * BURROW_SPEED * dt
            f.z += (gz / gl) * BURROW_SPEED * dt
            w.drill?.mound(f, f.x, f.z)
            if (Math.random() < 0.7) w.fx.emit({ x: f.x + (Math.random() - 0.5) * 1.2, y: 0.1, z: f.z + (Math.random() - 0.5) * 1.2, vy: 1.5 + Math.random() * 1.5, color: Math.random() < 0.5 ? '#8a6a52' : '#c9b08a', size: 0.5, sizeEnd: 0.1, life: 0.55, gravity: 3 })
          }
        }
        // (Once the ring is on the floor he comes up in it, wherever Flux goes)
        const dx = (e.a ? e.tx : p.x) - e.x
        const dz = (e.a ? e.tz : p.z) - e.z
        const l = Math.hypot(dx, dz)
        if (l > 0.3) step(w, e, (dx / l) * BURROW_SPEED * dt, (dz / l) * BURROW_SPEED * dt)
        w.drill?.mound(e, e.x, e.z)
        if (Math.random() < 0.7) w.fx.emit({ x: e.x + (Math.random() - 0.5) * 1.2, y: 0.1, z: e.z + (Math.random() - 0.5) * 1.2, vy: 1.5 + Math.random() * 1.5, color: Math.random() < 0.5 ? '#8a6a52' : '#c9b08a', size: 0.5, sizeEnd: 0.1, life: 0.55, gravity: 3 })
        const warn = warned(w, e, BURROW_WARN)
        if (e.st >= BT - warn && e.a === 0) {
          e.a = 1
          // (Right at Flux's feet, or as far towards him as he gets by then)
          const run = Math.min(Math.max(0, l - def.radius - PLAYER_R - 0.1), BURROW_SPEED * warn * 0.8)
          e.tx = e.x + (l > 0.01 ? (dx / l) * run : 0)
          e.tz = e.z + (l > 0.01 ? (dz / l) * run : 0)
          w.markers.spawn(e.tx, e.tz, BURROW_R, warn + 0.2, e)
        }
        if (e.st >= BT) {
          e.step = 2
          e.a = 0
          e.buried = false
          for (const f of fakes ?? []) {
            w.fx.sparks(f.x, 0.4, f.z, '#8a6a52', 14, 5, 0.25)
            w.drill?.burst(f.x, 0.1, f.z, 0.8)
            w.sfx('stomp', f.x, f.z)
          }
          // Out of a hole like the one he went down by
          w.drill?.hole(e.x, e.z)
          w.drill?.burst(e.x, 0.1, e.z, 1.3)
          w.shocks.spawn(e.x, 0.05, e.z, BURROW_R + 0.6, def.color, 0.45)
          w.fx.sparks(e.x, 0.5, e.z, '#ffd35a', 26, 9, 0.28)
          w.shake(0.5)
          w.sfx('stomp', e.x, e.z)
          if (d < BURROW_R + PLAYER_R) w.hitPlayer(e, Math.round(e.dmg * 1.3), { blockable: false, fromX: e.x, fromZ: e.z, kind: 'aoe' })
        }
        return false
      }
      return e.st > BT + 0.5
    }
    case 'drillBombs': {
      // Two bombs lobbed either side of Flux, then one at him.
      const n = 3
      if (e.step < n && e.st >= e.step * 0.22) {
        const ang = Math.atan2(p.x - e.x, p.z - e.z) + Math.PI / 2
        const off = e.step === 2 ? 0 : (e.step === 0 ? -2.4 : 2.4)
        const at = aimAt(w, e, 1, e.step < 2)
        const tx = at.x + Math.sin(ang) * off
        const tz = at.z + Math.cos(ang) * off
        w.markers.spawn(tx, tz, 1.9, 1.05)
        w.lobShell(e, tx, tz, 1.0, Math.round(e.dmg * 0.95))
        w.sfx('lob', e.x, e.z)
        e.step++
      }
      return e.st > n * 0.22 + 0.4
    }
    case 'quake': {
      // The mine shakes: two rings, and rock falls round Flux.
      if (e.step < 2 && e.st >= e.step * 0.7) {
        w.spawnRing(e, e.x, e.z, 8, 10, Math.round(e.dmg * 0.85), '#ffc21a')
        w.shake(0.45)
        if (e.step === 0) {
          for (let k = 0; k < 4; k++) {
            const a = Math.random() * Math.PI * 2
            const r = 1.5 + Math.random() * 3
            const tx = p.x + Math.cos(a) * r
            const tz = p.z + Math.sin(a) * r
            w.markers.spawn(tx, tz, 1.6, 1.2)
            w.lobShell(e, tx, tz, 1.1, Math.round(e.dmg * 0.8))
          }
        }
        e.step++
      }
      return e.st > 1.7
    }
    case 'whirlwind': {
      // #211 The Scrapper hunts Flux in a spin of blades, faster than a walk but slow to turn: a sidestep does not lose it, a slide through it or a perfect block does. Into a wall, it is dizzy.
      if (e.step === 0) {
        e.step = 1
        e.a = Math.atan2(p.x - e.x, p.z - e.z)
        e.b = 0
        w.sfx('dash', e.x, e.z)
      }
      const want = Math.atan2(p.x - e.x, p.z - e.z)
      e.a += Math.max(-WIND_TURN * dt, Math.min(WIND_TURN * dt, angDiff(want, e.a)))
      const sp = Math.min(WIND_V, 2.5 + e.st * 3.5)
      const got = step(w, e, Math.sin(e.a) * sp * dt, Math.cos(e.a) * sp * dt)
      e.yaw += WIND_SPIN * dt
      // His blades' reach goes with him
      w.markers.aim(e, e.x, e.z, 0, 1, { r: WIND_R, calm: true })
      w.scrap?.whirl(e.x, e.z)
      if (Math.random() < (w.scrap ? 0.3 : 0.9)) {
        const a = Math.random() * Math.PI * 2
        w.fx.emit({ x: e.x + Math.sin(a) * WIND_R * 0.9, y: 0.4 + Math.random() * 1.4, z: e.z + Math.cos(a) * WIND_R * 0.9, vx: Math.cos(a) * 4, vz: -Math.sin(a) * 4, color: Math.random() < 0.5 ? '#ffe07a' : '#d8dde6', size: 0.4, sizeEnd: 0.08, life: 0.3 })
      }
      e.b -= dt
      if (e.b <= 0 && d < WIND_R + PLAYER_R) {
        e.b = 1
        if (w.hitPlayer(e, Math.round(e.dmg * 1.2), { blockable: false, parryable: true, fromX: e.x, fromZ: e.z, kind: 'melee' }) === 'parry') return false
      }
      if (got < 0.35 && e.st > 0.5) {
        w.fx.sparks(e.x + Math.sin(e.a), 1, e.z + Math.cos(e.a), '#ffe07a', 20, 7)
        w.scrap?.burst(e.x + Math.sin(e.a), 1.3, e.z + Math.cos(e.a), 1.4)
        w.shake(0.35)
        w.sfx('bonk', e.x, e.z)
        e.state = 'stun'
        e.stunT = 1.4
        e.st = 0
        pushHud({ t: 'text', x: e.x, y: 2.8, z: e.z, key: 'combat.dizzy', color: '#ffe07a' })
        return false
      }
      return e.st > WIND_T
    }
    case 'fireTornado': {
      // #211 The Blaze Master leaps up and whirls toward Flux, throwing fire in eight spokes every beat (a turn on each), every third beat one aimed at him; it ends in a slam and a breather.
      if (e.step === 0) {
        e.step = 1
        w.sfx('dash', e.x, e.z)
      }
      const t = e.st - TORNADO_RISE
      if (t < 0) {
        e.y += (3 - e.y) * Math.min(1, dt * 8)
        return false
      }
      if (t < TORNADO_SPIN) {
        e.y += (3 - e.y) * Math.min(1, dt * 6)
        if (d > 1.5) step(w, e, ((p.x - e.x) / d) * TORNADO_DRIFT * dt, ((p.z - e.z) / d) * TORNADO_DRIFT * dt)
        e.yaw += 14 * dt
        if (t >= e.a * TORNADO_TICK) {
          const k = e.a
          e.a++
          for (let n = 0; n < 8; n++) {
            const a = k * 0.39 + (n * Math.PI) / 4
            w.spawnWave(e, e.x + Math.sin(a) * 1.2, e.z + Math.cos(a) * 1.2, Math.sin(a), Math.cos(a), 6, 0.7, 13, Math.round(e.dmg * 0.7), '#ff7a2a')
          }
          if ((k + 1) % 3 === 0) {
            const a = Math.atan2(p.x - e.x, p.z - e.z)
            w.spawnWave(e, e.x + Math.sin(a) * 1.2, e.z + Math.cos(a) * 1.2, Math.sin(a), Math.cos(a), 8.5, 0.9, 16, Math.round(e.dmg * 0.9), '#ffd24a')
          }
          w.sfx('dash', e.x, e.z)
        }
        return false
      }
      if (e.step === 1) {
        e.step = 2
        e.y = def.fly
        w.spawnRing(e, e.x, e.z, 8, 6, Math.round(e.dmg * 0.9), '#ff7a2a')
        landDust(w, e.x, e.z, 1.2)
        w.shake(0.5)
        w.sfx('stomp', e.x, e.z)
        e.state = 'stun'
        e.stunT = 1.2
        e.st = 0
      }
      return false
    }
    case 'absoluteZero': {
      // #211 The Frost Master's cold snap: the whole room, in sight of it. A pillar between them takes the hit (and a crack), nothing else saves Flux; frozen for FREEZE_S s, a hit breaks the ice.
      if (e.step === 0) {
        e.step = 1
        // The frost wave runs out from him over the whole room, and bites where its front is.
        const far = room ? Math.hypot(Math.max(e.x - room.x0 * CELL, (room.x0 + room.w) * CELL - e.x), Math.max(e.z - room.z0 * CELL, (room.z0 + room.h) * CELL - e.z)) : 16
        w.frost?.cast(e.x, e.z, far)
        w.fx.orbBurst(e.x, 1.4 * s, e.z, '#8fdcff', 1.6)
        w.sfx('freeze', e.x, e.z)
        pushHud({ t: 'flash', color: '#bff3ff', strength: 0.3 })
        w.shake(0.5)
        w.sfx('explode', e.x, e.z)
      }
      if (e.step === 1 && e.st >= Math.min(1.5, d / FROST_SPEED)) {
        e.step = 2
        const cover = pillarBetween(w, e.x, e.z, p.x, p.z)
        if (cover) {
          w.crackPillar?.(cover.x, cover.z)
          w.fx.sparks(cover.x, 1.4, cover.z, '#bff3ff', 18, 5, 0.25)
        } else if (w.hitPlayer(e, Math.round(e.dmg * 0.6), { blockable: false, fromX: e.x, fromZ: e.z, kind: 'aoe', blast: true }) !== 'parry') {
          w.freezePlayer?.(FREEZE_S)
        }
      }
      return e.st > 1.6
    }
    case 'shortCircuit': {
      // #211 The Volt Master blinks in beside Flux three times, a small arc from each landing: hard to dodge, easy to block, and it ends next to him.
      if (e.step < HOPS && e.st >= e.step * HOP_GAP) {
        const k = e.step
        const spot = spotNear(w, room, Math.atan2(e.x - p.x, e.z - p.z) + [0, 2.1, -2.1][k]!, HOP_NEAR)
        w.fx.riseRing(e.x, 0.2, e.z, def.color, 0.8, 14)
        if (spot) {
          e.x = e.px = spot[0]
          e.z = e.pz = spot[1]
        }
        e.yaw = Math.atan2(p.x - e.x, p.z - e.z)
        w.fx.riseRing(e.x, 0.2, e.z, def.color, 0.8, 14)
        w.sfx('beamIn', e.x, e.z)
        lightning(w, e, e.y + def.aimY * s, p.x, EYE_H - 0.4, p.z, '#fff27a')
        w.sfx('crit', e.x, e.z)
        w.hitPlayer(e, Math.round(e.dmg * 0.35), { blockable: true, fromX: e.x, fromZ: e.z, kind: 'shot' })
        e.step++
      }
      return e.st > HOPS * HOP_GAP + 0.3
    }
    case 'razorCyclone': {
      // #211 The Gale Master spins up three blades, then flings them: they curve after Flux (a block takes them, a late slide breaks the lock).
      if (e.st < 1) {
        e.yaw += 12 * dt
        w.wind?.orbit(e.x, (e.floor ?? 0) + 1.2 * s, e.z, 2.4, e.st * 9, e.st)
        for (let k = 0; k < 3 && !w.wind; k++) {
          const a = e.st * 9 + k * 2.094
          w.fx.emit({ x: e.x + Math.sin(a) * 2.8, y: 1.2 * s, z: e.z + Math.cos(a) * 2.8, color: '#b8ff5a', size: 0.7, sizeEnd: 0.2, life: 0.16 })
        }
        return false
      }
      if (e.step === 0) {
        e.step = 1
        const base = Math.atan2(p.x - e.x, p.z - e.z)
        for (let k = 0; k < 3; k++) {
          const a = base + (k - 1) * 0.9
          if (w.fireMissile) w.fireMissile(e, e.x + Math.sin(a) * s, (e.floor ?? 0) + 1.4 * s, e.z + Math.cos(a) * s, Math.sin(a), Math.cos(a), 10, 1.5, Math.round(e.dmg * 0.9), '#b8ff5a')
        }
        if (!w.fireMissile) volley(w, e, 3, 1.8, 11, 0.9)
        w.sfx('enemyShot', e.x, e.z)
      }
      return e.st > 1.5
    }
    case 'scrapStorm': {
      // #211 The Magnet Master rips the arena's crates and barrels off the floor (scrap from the walls when there are none) and hurls them at Flux, one after another.
      if (e.step === 0) {
        e.step = 1
        const list: Scrap[] = [...(w.takeArenaCrates?.() ?? [])]
        const r = room
        const corners: Array<[number, number]> = r
          ? [[(r.x0 + 1.5) * 3, (r.z0 + 1.5) * 3], [(r.x0 + r.w - 1.5) * 3, (r.z0 + 1.5) * 3], [(r.x0 + 1.5) * 3, (r.z0 + r.h - 1.5) * 3], [(r.x0 + r.w - 1.5) * 3, (r.z0 + r.h - 1.5) * 3]]
          : [[e.x - 6, e.z], [e.x + 6, e.z], [e.x, e.z - 6]]
        for (let k = 0; list.length < 3 && k < corners.length; k++) list.push({ x: corners[k]![0], y: 0, z: corners[k]![1] })
        scrapQ.set(e, list)
        for (const c of list) w.fx.sparks(c.x, c.y + 1, c.z, '#8fb0ff', 12, 4, 0.2)
        w.sfx('alert', e.x, e.z)
      }
      const list = scrapQ.get(e) ?? []
      // What he has not thrown yet hangs in his field, rising off the floor.
      for (let k = e.b; w.magnet && k < list.length; k++) {
        const c = list[k]!
        const [lx, ly, lz] = scrapAt(e, c, k, p.x, p.z, _scrap)
        w.magnet.hold(k, e.x, 1.25 * s, e.z, lx, ly + 0.05 * Math.sin(e.st * 5 + k), lz, 1.6, e.st * 6)
      }
      if (e.b < list.length && e.st >= SCRAP_FIRST + e.b * SCRAP_GAP) {
        const [x, y, z] = scrapAt(e, list[e.b]!, e.b, p.x, p.z, _scrap)
        const at = aimAt(w, e, Math.hypot(p.x - x, p.z - z) / 10)
        const dx = at.x - x
        const dz = at.z - z
        const dy = (p.y ?? 0) + EYE_H - 0.45 - y

        w.fireEnemyShot(e, x, y, z, dx, dy, dz, 10, Math.round(e.dmg))
        w.fx.sparks(x, y, z, '#8fb0ff', 10, 5, 0.2)
        w.sfx('enemyShot', x, z)
        e.b++
      }
      return e.st > SCRAP_FIRST + Math.max(3, list.length) * SCRAP_GAP + 0.5
    }
    case 'floodRise': {
      // #211 The Tide Master floods the floor for FLOOD_S s: Flux wades (slow) everywhere but beside a cover pillar, and the Master presses in, a bubble every beat.
      if (e.step === 0) {
        e.step = 1
        w.sfx('gust', e.x, e.z)
        w.shake(0.4)
        pushHud({ t: 'flash', color: '#5fd2ff', strength: 0.2 })
        for (const c of w.map.pillars) if (!c.gone) w.markers.spawn(c.x, c.z, FLOOD_DRY, FLOOD_WAIT + FLOOD_S, null, _dry, { kind: 'safe' })
      }
      // The water comes up while he calls it, and stands over the whole room
      if (w.tide && e.st < FLOOD_WAIT + FLOOD_S) {
        const up = Math.min(1, e.st / FLOOD_WAIT)
        w.tide.flood(room ? { x0: room.x0 * 3, z0: room.z0 * 3, w: room.w * 3, h: room.h * 3 } : { x0: e.x - 15, z0: e.z - 15, w: 30, h: 30 }, up * up * (3 - 2 * up), w.map.pillars, FLOOD_DRY)
      }
      if (room && Math.random() < (w.tide ? 0.35 : 0.9)) {
        w.fx.emit({ x: (room.x0 + Math.random() * room.w) * 3, y: 0.1, z: (room.z0 + Math.random() * room.h) * 3, vy: 1.2, color: Math.random() < 0.5 ? '#5fd2ff' : '#bff0ff', size: 0.5, sizeEnd: 0.1, life: 0.5 })
      }
      const t = e.st - FLOOD_WAIT
      if (t >= 0 && t < FLOOD_S) {
        let dry = false
        for (const c of w.map.pillars) if (!c.gone && Math.hypot(c.x - p.x, c.z - p.z) < FLOOD_DRY) dry = true
        if (!dry) w.slowPlayer?.(FLOOD_SLOW, 0.2)
        if (d > 2.5) step(w, e, ((p.x - e.x) / d) * def.speed * 1.4 * dt, ((p.z - e.z) / d) * def.speed * 1.4 * dt)
        if (t >= e.a * 1.4 && e.a < 3) {
          e.a++
          const a = Math.atan2(p.x - e.x, p.z - e.z)
          w.fireOrb(e, e.x + Math.sin(a) * s, 1.4 * s, e.z + Math.cos(a) * s, 4.6, Math.round(e.dmg * 0.75))
        }
      }
      return e.st > FLOOD_WAIT + FLOOD_S + 0.3
    }
    case 'afterimage': {
      // #211 The Neon Master blinks in on three sides and dashes at Flux each time: two afterimages that sting, then the real cut.
      if (e.step < GHOSTS) {
        const k = e.step
        if (e.a === 0 && e.st >= k * GHOST_GAP) {
          e.a = 1
          e.b = 0
          const spot = spotNear(w, room, Math.atan2(e.x - p.x, e.z - p.z) + [0, 2.3, -2.3][k]!, GHOST_FROM)
          w.fx.riseRing(e.x, 0.2, e.z, def.color, 0.8, 14)
          if (spot) {
            e.x = e.px = spot[0]
            e.z = e.pz = spot[1]
          }
          e.yaw = Math.atan2(p.x - e.x, p.z - e.z)
          w.fx.riseRing(e.x, 0.2, e.z, def.color, 0.8, 14)
          w.sfx('dash', e.x, e.z)
        }
        if (e.a === 1) {
          e.b += dt
          const dd = Math.hypot(p.x - e.x, p.z - e.z) || 1
          layLane(w, e, dd, 1)
          if (dd > SLASH_STOP) step(w, e, ((p.x - e.x) / dd) * GHOST_V * dt, ((p.z - e.z) / dd) * GHOST_V * dt)
          if (Math.random() < 0.8) w.fx.emit({ x: e.x, y: 0.8 * s, z: e.z, color: def.color, size: 0.9, sizeEnd: 0.1, life: 0.25 })
          if (dd <= SLASH_STOP || e.b > GHOST_T) {
            melee(w, e, SLASH_REACH, k < GHOSTS - 1 ? 0.4 : 1.2)
            w.neon?.slash(e.x, 0.95 * s, e.z, e.yaw, k % 2 ? -1 : 1, k % 2 ? NEON_PINK : NEON_VIOLET)
            e.a = 0
            e.step++
          }
        }
        return false
      }
      return e.st > (GHOSTS - 1) * GHOST_GAP + 0.9
    }
    case 'carpetBomb': {
      // #211 The Rotor Master climbs and carpets three strips across the arena over Flux; each bomb is marked a second ahead.
      if (e.step === 0) {
        e.step = 1
        e.tx = (p.x - e.x) / (d || 1)
        e.tz = (p.z - e.z) / (d || 1)
        const at = aimAt(w, e, 1.2)
        e.sx = at.x
        e.sz = at.z
        w.sfx('gust', e.x, e.z)
      }
      e.y += (4 - e.y) * Math.min(1, dt * 3)
      blowDown(w, e)
      if (e.b < CARPET_N && e.st >= e.b * 0.11) {
        const along = (e.b - (CARPET_N - 1) / 2) * CARPET_STEP
        for (const lane of [-CARPET_LANE, 0, CARPET_LANE]) {
          const x = e.sx + e.tx * along - e.tz * lane
          const z = e.sz + e.tz * along + e.tx * lane
          w.markers.spawn(x, z, 1.3, 1.0)
          w.lobShell(e, x, z, 1.0, Math.round(e.dmg * 0.9))
        }
        w.sfx('lob', e.x, e.z)
        e.b++
      }
      return e.st > CARPET_N * 0.11 + 1.2
    }
    case 'medley': {
      // #211 Vex chains two of the Masters' new attacks (see `runPattern`).
      const ids = [...MEDLEY_POOL]
      const first = ids.splice(Math.floor(Math.random() * ids.length), 1)[0]!
      const second = ids[Math.floor(Math.random() * ids.length)]!
      medleyQ.set(e, { ids: [first, second], n: 0, gap: 0 })
      e.attack = first
      e.st = 0
      e.step = 0
      e.a = 0
      e.b = 0
      return false
    }
    case 'coreSweep': {
      // #211 A beam from the Core sweeps all the way round the ring: a line on the floor shows where it starts, then a slide through it (or standing out of its reach) is the answer.
      if (e.step === 0) {
        e.step = 1
        e.c0 = Math.atan2(p.x - e.x, p.z - e.z)
        w.sfx('alert', e.x, e.z)
      }
      const dir = (e.bossN ?? 0) % 2 ? 1 : -1
      const t = e.st - 0.6
      const ang = (e.c0 ?? 0) + dir * Math.max(0, t / SWEEP_T) * Math.PI * 2
      const live = t >= 0 && t < SWEEP_T
      if (w.vexWave && e.st < 0.6 + SWEEP_T) {
        const at = vexGun(e, 'core')
        w.vexWave.beam(at?.x ?? e.x, at ? at.y - 0.12 : e.y - 0.8, at?.z ?? e.z, e.x, e.z, ang, SWEEP_LEN, live ? 1 : Math.min(0.999, e.st / 0.6))
      } else if (e.st < 0.6 + SWEEP_T) {
        const n = Math.round(SWEEP_LEN * 1.2)
        for (let k = 1; k <= n; k++) {
          const r = (k / n) * SWEEP_LEN
          w.fx.emit({ x: e.x + Math.sin(ang) * r, y: 0.3 + (live ? 0.6 : 0), z: e.z + Math.cos(ang) * r, color: live ? '#ff4a5e' : '#ffb0b8', size: live ? 0.5 : 0.25, sizeEnd: 0.05, life: 0.12 })
        }
      }
      if (live && !e.hitPlayer && d < SWEEP_LEN && Math.abs(angDiff(Math.atan2(p.x - e.x, p.z - e.z), ang)) < sweepHalf(d)) {
        e.hitPlayer = true
        w.hitPlayer(e, Math.round(e.dmg * 1.1), { blockable: false, fromX: e.x, fromZ: e.z, kind: 'aoe', proj: true })
      }
      return e.st > 0.6 + SWEEP_T + 0.3
    }
    case 'chargedBlast': {
      // #188 It stops in its bubble, energy drawn in off the floor as the
      // ring fills; then the burst. Only out of the ring is safe.
      if (e.step === 0) e.blastT = warned(w, e, BLAST_CHARGE * (e.onboard ? BLAST_ONBOARD : 1))
      const charge = e.blastT ?? BLAST_CHARGE
      const r = def.blast.r
      if (e.step === 0) {
        e.step = 1
        e.bossShield = charge
        // (The Tide Master's blue is lost on his own water, the Drill Master's brown on his rock)
        w.markers.spawn(e.x, e.z, r, charge, e, RED_BLAST.has(e.bossId ?? '') ? TELE_RED : blastColor(def.color), { blast: true })
        pushHud({ t: 'text', x: e.x, y: e.y + topOf(e) + 0.9, z: e.z, key: 'combat.getClear', color: def.color, danger: true })
        w.sfx('alert', e.x, e.z)
      }
      if (e.step === 1) {
        e.bossShield = Math.max(0, charge - e.st)
        if (Math.random() < 0.8) {
          const a = Math.random() * Math.PI * 2
          const rr = r * (0.55 + Math.random() * 0.45)
          w.fx.emit({ x: e.x + Math.sin(a) * rr, y: 0.25 + Math.random() * 1.4, z: e.z + Math.cos(a) * rr, vx: -Math.sin(a) * rr * 1.6, vz: -Math.cos(a) * rr * 1.6, color: def.color, size: 0.4, sizeEnd: 0.05, life: 0.55 })
        }
        // A throb that quickens toward the burst
        e.flash = 0.3 + 0.3 * Math.sin(e.st * (6 + e.st * 7))
        if (e.st >= charge) {
          e.step = 2
          e.bossShield = 0
          // The Frost Master's bursts as his ice, the Blaze Master's as his
          // fire, the Volt Master's as lightning, the Gale Master's as wind, the Magnet Master's as his field, the Tide Master's as a breaker, the Scrapyard Master's as scrap, the Rotor Master's as his wash, over the whole ring; the others' as light
          const wave = elementWave(w, e)
          if (wave) wave.cast(e.x, e.z, r, BLAST_WAVE)
          else w.shocks.spawn(e.x, 0.05, e.z, r, def.color, 0.5)
          e.hitPlayer = false
          w.fx.orbBurst(e.x, 1.2 * s, e.z, def.color, wave ? 1.4 : 2.2)
          w.fx.sparks(e.x, 0.6, e.z, def.color, 30, 11, 0.3)
          if (def.fly === 0 && !wave) landDust(w, e.x, e.z, r * 0.6)
          pushHud({ t: 'flash', color: def.color, strength: 0.3 })
          w.shake(0.75)
          w.sfx('explode', e.x, e.z)
        } else return false
      }
      // It bites where it is: all at once, or as the wave's front gets to him
      // (behind the front the ring is safe again)
      const front = elementWave(w, e) ? (e.st - charge) * BLAST_WAVE : e.st - charge < dt ? r + PLAYER_R : -9
      if (!e.hitPlayer && d < r + PLAYER_R && d <= front && (d > front - 1.5 || !elementWave(w, e))) {
        e.hitPlayer = true
        w.hitPlayer(e, Math.round(e.dmg * BLAST_DMG), { blockable: false, fromX: e.x, fromZ: e.z, kind: 'aoe', blast: true })
      }
      return e.st > charge + 0.6
    }
    case 'homingSalvo': {
      // #188 Missiles launched wide either side, curving in after Flux:
      // block them (the shield takes all of it), or slide through one late
      // to break its lock.
      const H = def.homing
      if (e.step < H.n && e.st >= e.step * SALVO_GAP) {
        const side = e.step % 2 ? 1 : -1
        // Never wider than its turn can bring it round onto him: launched
        // 0.9 rad off at close range (inside its turning circle), a missile
        // looped past a Flux who stood still until it burnt out — the Drill
        // Master's (8.5 m/s, 2 rad/s) at its usual 4-5 m never once hit.
        const reach = Math.max(0, Math.hypot(p.x - e.x, p.z - e.z) - s) / (2 * H.speed / H.turn)
        const wide = Math.min(0.9 + 0.25 * Math.floor(e.step / 2), SALVO_ARC * Math.asin(Math.min(1, reach)))
        const a = Math.atan2(p.x - e.x, p.z - e.z) + side * wide
        // (Dr. Vex's rockets go off the claw on that side)
        const gun = vexGun(e, side > 0 ? 'muzzleR' : 'muzzleL')
        if (gun) w.fx.flash(gun.x, gun.y, gun.z, '#ff6a4a', 1.1, 0.12)
        w.fireMissile?.(e, gun?.x ?? e.x + Math.sin(a) * s, gun?.y ?? (e.floor ?? 0) + 1.6 * s, gun?.z ?? e.z + Math.cos(a) * s, Math.sin(a), Math.cos(a), H.speed, H.turn, Math.round(e.dmg * SALVO_DMG), def.color)
        w.sfx('enemyShot', e.x, e.z)
        e.step++
      }
      return e.st > H.n * SALVO_GAP + 0.4
    }
    case 'dive': {
      if (e.step === 0) {
        const k = Math.min(1, e.st / DIVE_T)
        w.markers.keep(e)
        // (Dr. Vex's pod hangs as far under its middle as over it: its nose stops short of the floor)
        arcTo(w, e, k, 4 * (1 - k) + (e.bossId === 'vexMk1' ? VEX_DIVE_Y : 0.6) * k)
        if (k >= 1) {
          e.step = 1
          const y = e.floor ?? 0
          melee(w, e, DIVE_REACH, 1.25)
          const wave = e.bossId === 'galeMaster' || e.bossId === 'rotorMaster' || e.bossId === 'vexMk1' ? elementWave(w, e) : null
          if (wave) wave.cast(e.x, e.z, 2.6, 10, y)
          else w.shocks.spawn(e.x, y + 0.05, e.z, 2.6, def.color, 0.35)
          // (The Rotor Master's wash is dust already)
          if (e.bossId !== 'rotorMaster' || !wave) landDust(w, e.x, e.z, 0.7 * s, y)
          w.shake(0.35)
        }
        return false
      }
      e.y += (def.fly - e.y) * Math.min(1, dt * 4)
      return e.st > 0.6
    }
  }
  return true
}

// ─── Visual sync ─────────────────────────────────────────────────────────────

/** How low the middle of Dr. Vex's pod comes in his dive (m). */
const VEX_DIVE_Y = 1.12

/** From his root to the top of his head (m), with `crown` of what stands on it.
 *  A pod that hovers has its root in its middle, not at its feet. */
const topOf = (e: Enemy, crown = 1): number =>
  (e.rig.height * (bdef(e).fly ? 0.55 : 1) + (e.rig.crown ?? 0) * crown) * bdef(e).scale

export const syncBossVisual = (e: Enemy, alpha: number): void => {
  // (A hit's shove since its last tick, and what is left of the ones before:
  // the drawn body slides there instead of jumping.)
  const b = e.mo.boss
  const shoved = !!b && b.hits >= 0 && b.hits !== e.mo.hitN
  const x = e.px + ((shoved ? b.lx : e.x) - e.px) * alpha + (b ? b.pox + (b.ox - b.pox) * alpha : 0)
  const z = e.pz + ((shoved ? b.lz : e.z) - e.pz) * alpha + (b ? b.poz + (b.oz - b.poz) * alpha : 0)
  const y = e.py + (e.y - e.py) * alpha
  e.root.position.set(x, y, z)
  e.root.rotation.y = e.yaw
  if (b) Object.assign(b.at, { x, z, yaw: e.yaw })
  e.shadow.position.set(x, 0.02, z)
  e.shadow.scale.setScalar(e.def.radius * 1.2 * Math.max(0.4, 1 - y * 0.08))
  glowUp(e, e.flash * 0.5)
  const id = e.bossId!
  const m = e.mo
  const a = m.boss
  if (e.state === 'dead') {
    const k = Math.min(1, e.deathT / 1.6)
    e.root.visible = !e.shattered && e.deathT < 1.7
    e.shadow.visible = e.root.visible
    e.root.rotation.z = Math.sin(e.deathT * 30) * 0.05 * k
    // The motion layer plays its death throes (without it the last pose holds)
    if (a) {
      m.phase = m.pstride + (m.stride - m.pstride) * alpha
      poseBoss(e.rig, id, e.anim, 'stun', 0, m, e)
      placeRoot(e)
    }
    return
  }
  const act = e.state === 'tele' ? 'tele'
    : e.state === 'act' ? (e.y > (bdef(e).fly + 0.5) ? 'air' : 'attack')
      : e.state === 'stun' ? 'stun'
        : e.walk > 0.2 ? 'walk' : 'idle'
  const k = e.state === 'tele' ? Math.min(1, e.st / e.teleDur) : e.state === 'act' ? Math.min(1, e.st / 0.25) : 0
  // The motion layer: the gait phase interpolated to this frame like the
  // position; the humanoid bosses blend it with their act poses (Vex: hover,
  // and the boss as his cue: the coming pattern's weapon, phase-2 damage)
  m.phase = m.pstride + (m.stride - m.pstride) * alpha
  poseBoss(e.rig, id, e.anim, act, k, m, e)
  if (a) placeRoot(e)
  syncShield(e)
  // (Half way up his fire, if he burns: clear of the crest, and still in view
  // from arm's length, where it times the parry)
  if (e.ring.visible) e.ring.position.set(x, y + Math.max(0.2, topOf(e, 0.5) - Math.max(0, a?.sink ?? 0)) + 0.6, z)
}

/** The charged blast's shield (#188, `fx/bossShield.ts`), round his body. */
const addShield = (e: Enemy): void => {
  const def = bdef(e)
  const sm = makeBossShield(`#${blastColor(def.color).getHexString()}`)
  const h = e.rig.height * def.scale
  sm.scale.setScalar(Math.max(h * 0.62, def.radius * 1.5))
  // (A hoverer's root is his middle, not his feet)
  sm.position.y = def.fly ? 0.1 : h * 0.5
  sm.visible = false
  e.root.add(sm)
  e.shieldMesh = sm
}
const syncShield = (e: Enemy): void => {
  const left = e.bossShield ?? 0
  if (left > 0 && !e.shieldMesh) addShield(e)
  const sm = e.shieldMesh
  if (!sm) return
  sm.visible = left > 0
  if (left > 0) setBossShield(sm, 1 - left / (e.blastT ?? BLAST_CHARGE), e.anim)
}

/**
 * The motion layer's whole-body moves (models/bossAnim.ts), on the boss's two
 * groups: the squash of a landing and the stretch of a take-off (the outer
 * group, scaled from the feet), the blink's phase-out (thinned to a line of
 * light and gone for the swap), the burrow's depth and the dive's pitch (the
 * rig inside it). Hit volumes are the sim's, never these.
 */
/** A flash of light on the whole body. White would turn the Neon Master's
 *  black armour grey: his is his own pink. */
const glowUp = (e: Enemy, k: number): void => {
  if (e.bossId === 'neonMaster') e.rig.material.emissive.setRGB(k * 1.25, k * 0.16, k * 0.95)
  else e.rig.material.emissive.setScalar(k)
}

const placeRoot = (e: Enemy): void => {
  const a = e.mo.boss!
  const fade = e.bossId === 'vexMk1' ? 0 : a.fade
  const sq = a.sq
  const wide = (1 - 0.5 * sq) * (1 - 0.94 * fade)
  e.root.scale.set(wide, (1 + sq) * (1 + 0.35 * fade), wide)
  const r = e.rig.root
  // (Head first, he tips over about his middle and turns about his own length)
  r.position.y = a.mid - a.sink - a.mid * Math.cos(a.flip)
  r.position.z = -a.mid * Math.sin(a.flip)
  // (Dr. Vex hovers: a hit rocks the whole pod.)
  const pod = e.bossId === 'vexMk1' ? a.flinch.x : 0
  r.rotation.x = a.pitch.x + a.flip - 0.2 * pod * a.hf
  r.rotation.y = a.roll
  r.rotation.z = 0.22 * pod * a.hs
  r.visible = fade < 0.97
  if (fade > 0) glowUp(e, Math.max(e.flash * 0.5, fade * 0.9))
  if (a.sink > 0) e.shadow.scale.multiplyScalar(Math.max(0.2, 1 - a.sink / 3))
}

export const bossRoomOf = (rooms: Room[]): Room | null => rooms.find(r => r.role === 'boss') ?? null
