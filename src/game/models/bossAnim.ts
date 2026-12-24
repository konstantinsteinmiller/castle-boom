import { Euler, Quaternion, Vector3 } from 'three'
import { pose, nudge, type Rig } from './kit'
import type { BossId } from './bosses'
import { BOSS_GAIT, TAU, frac, gaitAmp, smoothstep, type EnemyMotion } from './motion'
import { plantFeet } from './plantFeet'
import { legL, legR, gaitDir, gaitLegs } from './gait'
import { newSpring, springTo, newPulse, firePulse, stepPulse, turnToward, clamp, stepResponse, type Spring, type Pulse } from './spring'

/**
 * ─── The humanoid bosses' motion layer, v2 (#183) ────────────────────────────
 *
 * The first motion layer (`models/bosses.ts`) gave the Masters and the
 * Scrapper a ready stance, a planted-foot walk and taunts, but every attack
 * still wound up the same crouch and struck the same two-arm thrust, the
 * strike's first frame snapped from the wind-up, a recovery was a linear
 * 0.25 s fade, a leap landed stiff and a blink popped. This layer keeps the
 * base (stance, breath, gait, taunts) and drives everything above it with
 * damped springs (`models/spring.ts`), stepped with the sim (`stepBossAnim`,
 * after every `updateBoss` tick) and read by the pose (`poseMasterAnim`):
 *
 *  - STYLES: every pattern belongs to a family (`ATTACK_STYLE`) with its own
 *    wind-up pose, its own pose held through the attack, and its own accent
 *    on each release (`step` ticking over: a shot, a wave, a swing). A volley
 *    coils and fires arm after arm, a slam raises both fists overhead and
 *    drives them into the floor, a ring burst gathers hunched and flings the
 *    arms wide, a dash crouches like a sprinter and slashes, a charge drops
 *    a shoulder, a leap crouches deep, a dive spreads its arms, a blink
 *    folds in and fades out, a spin opens both arms wide.
 *  - WEIGHTS on springs: wind-up, hold, strike, airborne, dizzy, death. A
 *    snapping target is crossed in a few frames with a little overshoot and a
 *    settle; the recovery flows back to the stance.
 *  - KICKS: velocity impulses that ring out by themselves — a shot's recoil,
 *    a landing's squash (with the root squashed for real), a hit's flinch, a
 *    footfall's dip.
 *  - SECONDARY motion: a lean into every acceleration with the arms trailing
 *    it, the head locked on Flux at a servo's capped turn rate (it keeps
 *    the gaze while the chest twists into a coil), servo micro-saccades at
 *    rest (quick, exact, sprung — not jitter), and the hips set from the legs
 *    so a crouch keeps the soles on the floor.
 *
 * View only: it reads the boss (a `BossAnimSource`, the `Enemy` fits) and
 * never writes it, so every hit, telegraph and attack frame is where it was.
 * Allocation-free per frame (module scratch, springs made once).
 */

// ─── Styles ──────────────────────────────────────────────────────────────────

export type BossStyle = 'shoot' | 'lob' | 'slam' | 'nova' | 'channel' | 'rush' | 'ram' | 'leap' | 'dive' | 'blink' | 'burrow' | 'spin' | 'bore'

/** Every Master pattern's family (`sim/bosses.ts` PATTERN, plus the roar). */
export const ATTACK_STYLE: Readonly<Record<string, BossStyle>> = {
  iceVolley: 'shoot', iceVolleyBig: 'shoot', neonVolley: 'shoot', flameBurst: 'shoot', featherFan: 'shoot',
  featherStorm: 'shoot', chainBolt: 'shoot', orbStorm: 'shoot', bubbleVolley: 'shoot', magnetMissiles: 'shoot',
  polarStorm: 'shoot', droneSwarm: 'shoot', rotorStorm: 'shoot', bladeBoomerang: 'shoot',
  scrapToss: 'lob', lobBarrage: 'lob', drillBombs: 'lob', freezeFloor: 'lob',
  fireWave: 'slam', tidalWave: 'slam', tornado: 'slam', laserGrid: 'slam', quake: 'slam',
  flameRing: 'nova', voltRing: 'nova', roar: 'nova',
  whirlpool: 'channel', polePull: 'channel', downdraft: 'channel',
  charge: 'ram', dashSlash: 'rush', magnetPunch: 'rush',
  stomp: 'leap', leapSlam: 'leap', dive: 'dive', blink: 'blink', burrow: 'burrow',
  chargedBlast: 'channel', homingSalvo: 'shoot',
  // #211 the second-stage attacks
  whirlwind: 'ram', fireTornado: 'leap', absoluteZero: 'nova', shortCircuit: 'blink', razorCyclone: 'channel', scrapStorm: 'channel',
  decoyBurrow: 'burrow', floodRise: 'channel', afterimage: 'rush', spinLunge: 'spin', whirlwindDash: 'spin', shadowCopies: 'blink', carpetBomb: 'dive', boreFlight: 'bore', medley: 'shoot', coreSweep: 'channel'
}

export const styleOf = (attack: string): BossStyle => ATTACK_STYLE[attack] ?? 'shoot'

// ─── State ───────────────────────────────────────────────────────────────────

/** What the layer reads of the boss (the `Enemy` record fits). */
export interface BossAnimSource {
  state: string
  st: number
  attack: string
  step: number
  teleDur: number
  x: number
  z: number
  px: number
  pz: number
  y: number
  py: number
  yaw: number
  flash: number
  deathT: number
  buried?: boolean
}

/** A foot on the floor: held to one spot (world) while the other swings, so a
 *  turn or a change of direction never drags it. `ex, ez`: how far that is from
 *  where the gait alone would have it (rig units, body frame). */
export interface Sole { on: boolean; x: number; z: number; ex: number; ez: number }

export interface BossAnim {
  /** The family of the attack under way (kept through the recovery). */
  style: BossStyle
  /** The attack's own name. */
  attack: string
  /** Which arm the last release came from: 1 = R, −1 = L… */
  arm: number
  /** …and the held pose's lead, crossfading after it (1 = R, −1 = L). */
  side: Spring
  /** Weights 0..1 (springs; they overshoot a little and settle). */
  wind: Spring
  hold: Spring
  strike: Spring
  air: Spring
  daze: Spring
  /** A long arm's lift off the floor, 0..1 (`carryArm`), and what its pose asks for. */
  liftL: Spring
  liftR: Spring
  lowL: number
  lowR: number
  death: Spring
  /** Pulses (peak ≈ 1 when fired, ring back to 0). */
  recoil: Pulse
  land: Pulse
  /** A hit runs through the body: the head whips first, the chest follows,
   *  the arms trail; a heavy one also staggers it (hips back, knees give). */
  flinch: Pulse
  whip: Pulse
  flail: Pulse
  stagger: Pulse
  bounce: Pulse
  pop: Pulse
  /** Lean into the acceleration (rad-ish, + = forward / toward +X). */
  leanF: Spring
  leanS: Spring
  /** Sideways and half sideways: the hips and feet turned into the walk (rad). */
  into: Spring
  /** The gaze (rad, body frame): yaw and pitch toward Flux. */
  headY: Spring
  headX: Spring
  look: number
  /** Servo micro-saccades: the head's tiny exact re-aims at rest. */
  svY: Spring
  svX: Spring
  svToY: number
  svToX: number
  svT: number
  /** Vertical speed, smoothed (m/s): the airborne pose's stretch → tuck → reach. */
  vy: Spring
  /** Dive: the whole body pitched along it (rad). */
  pitch: Spring
  /** Where the last hit came from (body frame: ahead, +X, the twist), eased
   *  when another lands before the first has rung out. */
  hf: number
  hs: number
  ht: number
  /** Hits seen (`EnemyMotion.hitN`; −1: none yet), and how fast they come. */
  hits: number
  heat: number
  /** Which foot gives ground in a stagger: 1 = R, −1 = L. */
  hfoot: number
  /** A shove moves the boss in one tick; the drawn body slides there: what is
   *  left of it (m, world), the tick before, and where its last tick ended. */
  ox: number
  oz: number
  pox: number
  poz: number
  lx: number
  lz: number
  /** Where the body is drawn this frame (`syncBossVisual`): its feet hold on to the floor there. */
  at: { x: number; z: number; yaw: number }
  soleL: Sole
  soleR: Sole
  /** The pose's clock at the last frame. */
  pt: number
  // ── Timers and edges ──
  /** s since the melee swing (−1: none). */
  strikeT: number
  /** s since the blink's swap (−1: none). */
  blinkT: number
  /** s since the burrow's burst up (−1: none). */
  riseT: number
  /** 0..1: how far it has phased out (blink). */
  fade: number
  /** m below the floor (burrow; less than 0: up in the air). */
  sink: number
  /** The Drill Master head first (`HEAD FIRST` below): how far he has tipped
   *  over about his middle, which is `mid` m up (rad; π: upside down), how far
   *  he has turned about his own length (rad), and the weight of the pose. */
  flip: number
  mid: number
  roll: number
  bore: Spring
  /** Squash (−) / stretch (+) of the whole body. */
  sq: number
  pstate: string
  pstep: number
  pvx: number
  pvz: number
  high: boolean
  pfoot: boolean
  rng: number
}

// Pulses: [hz, zeta, push (s)]. Each swells from rest over its push.
const RECOIL: readonly [number, number, number] = [6, 0.45, 0.06]
const LAND: readonly [number, number, number] = [3.4, 0.5, 0.11]
const FLINCH: readonly [number, number, number] = [3.6, 0.42, 0.09]
const WHIP: readonly [number, number, number] = [5.6, 0.4, 0.06]
const FLAIL: readonly [number, number, number] = [2.7, 0.4, 0.12]
const STAGGER: readonly [number, number, number] = [1.9, 0.6, 0.18]
const BOUNCE: readonly [number, number, number] = [5, 0.6, 0.06]
const POP: readonly [number, number, number] = [4.2, 0.5, 0.09]
const pulse = (k: readonly [number, number, number]): Pulse => newPulse(k[0], k[1], k[2])

export const newBossAnim = (seed = 1): BossAnim => ({
  style: 'shoot', attack: '', arm: -1, side: newSpring(1),
  wind: newSpring(), hold: newSpring(), strike: newSpring(), air: newSpring(), daze: newSpring(), death: newSpring(),
  liftL: newSpring(), liftR: newSpring(), lowL: 0, lowR: 0,
  recoil: pulse(RECOIL), land: pulse(LAND), flinch: pulse(FLINCH), whip: pulse(WHIP), flail: pulse(FLAIL), stagger: pulse(STAGGER), bounce: pulse(BOUNCE), pop: pulse(POP),
  leanF: newSpring(), leanS: newSpring(), into: newSpring(), headY: newSpring(), headX: newSpring(), look: 0,
  svY: newSpring(), svX: newSpring(), svToY: 0, svToX: 0, svT: 0.6,
  vy: newSpring(), pitch: newSpring(), hf: 1, hs: 0, ht: 0, hits: -1, heat: 0, hfoot: 1,
  ox: 0, oz: 0, pox: 0, poz: 0, lx: 0, lz: 0, at: { x: 0, z: 0, yaw: 0 },
  soleL: { on: false, x: 0, z: 0, ex: 0, ez: 0 }, soleR: { on: false, x: 0, z: 0, ex: 0, ez: 0 }, pt: 0,
  strikeT: -1, blinkT: -1, riseT: -1, fade: 0, sink: 0, flip: 0, mid: 1.3, roll: 0, bore: newSpring(), sq: 0,
  pstate: '', pstep: 0, pvx: 0, pvz: 0, high: false, pfoot: true,
  rng: (Math.imul(seed | 0, 2246822519) >>> 0) || 7
})

const rnd = (a: BossAnim): number => {
  a.rng = (Math.imul(a.rng, 1664525) + 1013904223) >>> 0
  return a.rng / 4294967296
}

/** How fast each style snaps into its held pose at the release (Hz; the
 *  wider the arc from its wind-up, the lower, so no limb outruns a frame). */
const HOLD_HZ: Record<BossStyle, number> = {
  shoot: 5.5, lob: 4.2, slam: 4.6, nova: 5, channel: 4, rush: 5, ram: 5, leap: 4.2, dive: 3.4, blink: 3.6, burrow: 4, spin: 5, bore: 5
}
/** How long a melee swing holds its strike pose before it flows back (s). */
const STRIKE_HOLD = 0.16
/** The head's servo: top turn rate (rad/s) and its reach either way (rad). */
export const HEAD_RATE = 5.5
export const HEAD_REACH = 0.75
/** A longer jump than this between two ticks (m) is no shove. */
const SHOVE_MAX = 0.6
// ── HEAD FIRST: the Drill Master behind the drill on his helmet (owner, 2026-12-23) ──
//
// He burrows by a hop, tipping over in the air, and bores himself into the floor
// upside down, turning fast about his own length; he comes up out of it the same
// way, drill first. And he flies at Flux level, turning the same.
/** Shares of the burrow's wind-up: he leaves the floor, his drill meets it again. */
export const HOP_AT = 0.3
export const DIG_AT = 0.6
/** How high he hops (m), and coming up out of the floor. */
const HOP_UP = 0.8
const RISE_UP = 0.75
/** How long he is in the air as he comes up (s). */
const RISE_S = 0.5
/** How fast he turns (rad/s). */
export const BORE_SPIN = 26
/** Share of the flight's wind-up at which he leaves the floor, how far over he lies then (rad: a little nose down), how much higher (m). */
export const LAUNCH_AT = 0.7
const LEVEL = 1.6
const LEVEL_UP = 0.12

/** The wind-up's weight across the telegraph: most of the pose early (the
 *  read), then a slow deepening coil to the release. */
export const windCurve = (k: number): number => 0.82 * smoothstep(0, 0.42, k) + 0.18 * smoothstep(0.42, 1, k)

/** One tick of the layer, after the boss AI and `stepMotion`. `fly` is the
 *  boss's hover height, `px, pz` where Flux stands, `headH` the head's height
 *  above its feet, `tall` all of him with what stands on his head (m). Reads `e`, never writes it. */
export const stepBossAnim = (a: BossAnim, e: BossAnimSource, m: EnemyMotion, fly: number, headH: number, px: number, pz: number, dt: number, tall = headH / 0.85): void => {
  if (dt <= 0) return
  const s = e.state
  const tele = s === 'tele'
  const act = s === 'act'
  const dead = s === 'dead'
  const entered = s !== a.pstate
  if (tele || act) {
    a.style = styleOf(e.attack)
    a.attack = e.attack
  }
  const style = a.style
  if (entered && (tele || act)) a.pstep = 0
  // Every volley opens from the cocked R arm
  if (entered && tele) a.arm = -1
  // ── Releases: the AI's own step ticking over (a shot, a wave, a swing) ──
  if (act && e.step > a.pstep) {
    if (style === 'shoot' || style === 'lob') {
      a.arm = -a.arm
      firePulse(a.recoil)
    } else if (style === 'slam' || style === 'nova' || style === 'channel') {
      firePulse(a.recoil)
    } else if (style === 'rush' && e.step === 1) {
      a.strikeT = 0
    } else if (style === 'dive' && e.step === 1) {
      firePulse(a.land)
      a.high = false
    } else if (style === 'blink' && e.step === 1) {
      a.blinkT = 0
    } else if (style === 'burrow' && e.step === 2) {
      a.riseT = 0
    }
  }
  a.pstep = act ? e.step : 0
  if (a.strikeT >= 0) a.strikeT += dt
  if (a.strikeT > 1) a.strikeT = -1
  // ── Wind-up, hold, strike ──
  const k = tele ? Math.min(1, e.st / Math.max(0.05, e.teleDur)) : 0
  // Out of the wind-up slowly: at the release the held pose takes over from
  // it (a crossfade at the hold's own speed), not the stance from both.
  springTo(a.wind, tele ? windCurve(k) : 0, tele ? 5 : 2.4, tele ? 0.72 : 0.95, dt)
  // (A leap's act is its flight: the airborne weight below. A dive holds
  // until the impact.)
  const holding = act && style !== 'leap' && !(style === 'dive' && e.step >= 1) && !(style === 'bore' && e.step >= 2) && !(style === 'burrow' && a.riseT > RISE_S * 0.7)
  springTo(a.hold, holding ? 1 : 0, holding ? HOLD_HZ[style] : 2.7, holding ? 0.5 : 0.72, dt)
  // A volley's held pose leads with the arm that fired last (crossfaded)
  springTo(a.side, style === 'shoot' ? a.arm : 1, 6, 0.75, dt)
  const striking = a.strikeT >= 0 && a.strikeT < STRIKE_HOLD
  springTo(a.strike, striking ? 1 : 0, striking ? 5 : 3, striking ? 0.5 : 0.7, dt)
  // ── Airborne (leaps, the dive, the entrance's drop) and landings ──
  const vy = (e.y - e.py) / dt
  springTo(a.vy, clamp(vy, -14, 14), 6, 0.9, dt)
  // (After the dive's impact it sinks the last half metre standing.)
  const up = e.y > fly + 0.5 && !(act && style === 'dive' && e.step >= 1)
  const airborne = !dead && s !== 'stun' && (up || (act && style === 'leap') || (act && style === 'dive' && e.step === 0))
  springTo(a.air, airborne ? 1 : 0, airborne ? 4.2 : 4.2, 0.72, dt)
  if (up) a.high = true
  else if (a.high && e.y <= fly + 0.12) {
    a.high = false
    firePulse(a.land)
  }
  if (act && style === 'leap' && entered) firePulse(a.pop)
  springTo(a.pitch, act && style === 'dive' && e.step === 0 ? 0.9 : 0, 3, 0.7, dt)
  // ── Dizzy, death ──
  springTo(a.daze, s === 'stun' ? 1 : 0, 4, 0.7, dt)
  springTo(a.liftL, a.lowL, 9, 1, dt)
  springTo(a.liftR, a.lowR, 9, 1, dt)
  springTo(a.death, dead ? 1 : 0, 1.5, 0.55, dt)
  // ── A hit: thrown the way the shot flew, by how hard it was ──
  a.pox = a.ox
  a.poz = a.oz
  if (a.hits < 0) a.hits = m.hitN
  a.heat = Math.max(0, a.heat - dt * 3)
  if (m.hitN !== a.hits) {
    a.hits = m.hitN
    const jx = e.px - a.lx
    const jz = e.pz - a.lz
    if (Math.hypot(jx, jz) < SHOVE_MAX) {
      a.ox -= jx
      a.oz -= jz
      a.pox -= jx
      a.poz -= jz
    }
    if (!dead) {
      // In the middle of an attack it holds its line, so the tell stays
      // readable; under rapid fire it leans into the hail.
      const k = (0.4 + 0.6 * m.hitK) * (m.hitBlock ? 0.45 : 1) * (tele || act ? 0.65 : s === 'stun' ? 0.7 : 1) / (1 + 0.6 * a.heat)
      a.heat += 1
      if (Math.abs(a.flinch.x) + Math.abs(a.flail.x) + Math.abs(a.stagger.x) < 0.06) {
        a.hf = m.hitFront
        a.hs = m.hitSide
        a.ht = m.hitTwist
      }
      firePulse(a.whip, k)
      firePulse(a.flinch, k)
      firePulse(a.flail, k)
      if (m.hitK > 0.5 && !m.hitBlock && !tele && !act) {
        firePulse(a.stagger, m.hitK)
        a.hfoot = m.hitTwist > 0 ? 1 : -1
      }
    }
  }
  const turn = Math.min(1, dt * 14)
  a.hf += (m.hitFront - a.hf) * turn
  a.hs += (m.hitSide - a.hs) * turn
  a.ht += (m.hitTwist - a.ht) * turn
  const settle = Math.exp(-dt * 9)
  a.ox *= settle
  a.oz *= settle
  a.lx = e.x
  a.lz = e.z
  // ── Footfalls: a dip on each heel strike (L at u = 0, R at u = ½), by
  //    how hard it walks ──
  const foot = frac(m.stride / TAU) < 0.5
  if (foot !== a.pfoot && m.walk > 0.15 && m.dash < 0.5) firePulse(a.bounce, -Math.min(1, m.walk))
  a.pfoot = foot
  // ── The pulses ring out ──
  stepPulse(a.recoil, dt)
  stepPulse(a.land, dt)
  stepPulse(a.flinch, dt)
  stepPulse(a.whip, dt)
  stepPulse(a.flail, dt)
  stepPulse(a.stagger, dt)
  stepPulse(a.bounce, dt)
  stepPulse(a.pop, dt)
  // ── Lean into the acceleration (body frame), the arms trailing it. The
  //    velocity is smoothed first, so a start or a stop leans for a beat
  //    instead of one tick; a blink moves it without a velocity at all. ──
  let vx = (e.x - e.px) / dt
  let vz = (e.z - e.pz) / dt
  if (Math.hypot(vx, vz) > 40) {
    vx = a.pvx
    vz = a.pvz
  }
  const kv = Math.min(1, dt * 9)
  const nvx = a.pvx + (vx - a.pvx) * kv
  const nvz = a.pvz + (vz - a.pvz) * kv
  const ax = (nvx - a.pvx) / dt
  const az = (nvz - a.pvz) / dt
  a.pvx = nvx
  a.pvz = nvz
  const sy = Math.sin(e.yaw)
  const cy = Math.cos(e.yaw)
  const fwdA = ax * sy + az * cy
  const sideA = ax * cy - az * sy
  springTo(a.leanF, clamp(fwdA * 0.018, -0.3, 0.3), 2.2, 0.62, dt)
  springTo(a.leanS, clamp(sideA * 0.018, -0.24, 0.24), 2.2, 0.62, dt)
  // ── The hips turn into a walk to the side (backing off: the other way, so it
  //    backs along its feet) ──
  springTo(a.into, m.side * (-0.6 + 1.4 * smoothstep(-0.5, -0.1, m.fwd)) * gaitAmp(m.walk) * (1 - m.dash), 1.7, 0.85, dt)
  // ── The gaze: locked on Flux, at a servo's top speed, then a sprung settle ──
  const dx = px - e.x
  const dz = pz - e.z
  const d = Math.hypot(dx, dz)
  let rel = Math.atan2(dx, dz) - e.yaw
  rel = Math.atan2(Math.sin(rel), Math.cos(rel))
  a.look = turnToward(a.look, clamp(rel, -HEAD_REACH, HEAD_REACH), HEAD_RATE, dt)
  springTo(a.headY, a.look, 4.5, 0.6, dt)
  // Pitch: down to his eyes when he is close (Flux's eye ≈ 1.1 m)
  springTo(a.headX, clamp(Math.atan2(headH + (e.y - fly) - 1.1, Math.max(1, d)) * 0.7, -0.15, 0.35), 3, 0.75, dt)
  // ── Servo micro-saccades: a new tiny aim now and then, snapped to exactly ──
  a.svT -= dt
  if (a.svT <= 0) {
    a.svT = 0.7 + 1.9 * rnd(a)
    a.svToY = (rnd(a) * 2 - 1) * 0.07
    a.svToX = (rnd(a) * 2 - 1) * 0.045
  }
  springTo(a.svY, a.svToY, 8, 0.65, dt)
  springTo(a.svX, a.svToX, 8, 0.65, dt)
  // ── Blink: phase out through the last of the wind-up, back in after the swap ──
  if (tele && style === 'blink') {
    a.fade = smoothstep(0.3, 0.97, k)
    a.blinkT = -1
  } else if (act && style === 'blink' && e.step === 0) {
    // (The tick between the telegraph's end and the swap: still gone.)
    a.fade = 1
  } else if (a.blinkT >= 0) {
    // (Gone on the swap's own tick; it forms from the next.)
    a.fade = Math.max(0, 1 - stepResponse(a.blinkT, 2.6, 0.55))
    a.blinkT += dt
    if (a.blinkT > 1.4) {
      a.blinkT = -1
      a.fade = 0
    }
  } else a.fade = 0
  // ── Head first: the hop, the bore into the floor, the burst up out of it, the flight ──
  a.mid = tall / 2
  if (a.riseT >= 0) a.riseT += dt
  let bored = false
  if (tele && style === 'burrow') {
    const u = clamp((k - HOP_AT) / (DIG_AT - HOP_AT), 0, 1)
    const q = clamp((k - DIG_AT) / (1 - DIG_AT), 0, 1)
    if (k < HOP_AT) a.roll = 0
    else a.roll += BORE_SPIN * smoothstep(HOP_AT, DIG_AT, k) * dt
    a.flip = Math.PI * smoothstep(HOP_AT + 0.02, DIG_AT - 0.03, k)
    // (Slowly while the drill bites, then down with it)
    a.sink = -HOP_UP * 4 * u * (1 - u) + (tall + 0.2) * q * (0.45 + 0.55 * q)
    a.riseT = -1
    bored = k > HOP_AT
  } else if (e.buried || (act && style === 'burrow' && e.step === 0)) {
    // (…and the tick between the wind-up's end and the first of the dig)
    a.flip = Math.PI
    a.sink = tall + 0.2
    bored = true
  } else if (a.riseT >= 0) {
    // Drill first out of the floor, over the top and down on his feet
    const g = ((Math.sqrt(2 * (tall + RISE_UP)) + Math.sqrt(2 * RISE_UP)) / RISE_S) ** 2
    const t = a.riseT
    a.flip = 0
    a.sink = t < RISE_S ? tall - Math.sqrt(2 * g * (tall + RISE_UP)) * t + 0.5 * g * t * t : 0
    a.roll = TAU * 2 * (1 - (1 - Math.min(1, t / (RISE_S * 1.15))) ** 1.6)
    if (t > RISE_S * 0.92 && t - dt <= RISE_S * 0.92) firePulse(a.land)
    if (t > RISE_S * 1.15) {
      a.riseT = -1
      a.roll = 0
    }
    bored = t < RISE_S * 0.6
  } else if (style === 'bore' && ((tele && k > LAUNCH_AT) || (act && e.step < 2))) {
    const up = act ? 1 : smoothstep(LAUNCH_AT, 1, k)
    a.flip += (LEVEL * up - a.flip) * Math.min(1, dt * 24)
    a.sink = -LEVEL_UP * up
    a.roll += BORE_SPIN * (0.3 + 0.7 * up) * dt
    bored = true
  } else if (a.flip !== 0 || a.roll !== 0 || a.sink !== 0) {
    // Out of it, however it ended: legs under him, the turn finished
    const was = a.flip
    const q = Math.exp(-dt * 11)
    a.flip = a.flip * q < 0.01 ? 0 : a.flip * q
    a.sink = Math.abs(a.sink * q) < 0.005 ? 0 : a.sink * q
    a.roll %= TAU
    a.roll = a.roll > 0 ? a.roll + Math.max(3, (TAU - a.roll) * 9) * dt : 0
    if (a.roll >= TAU) a.roll = 0
    if (was > 0.5 && a.flip <= 0.5) firePulse(a.land)
  }
  springTo(a.bore, bored ? 1 : 0, bored ? 5.5 : 3.6, 0.9, dt)
  // ── The whole body's squash (landing) and stretch (take-off, the burst up) ──
  a.sq = -0.11 * a.land.x + 0.1 * a.pop.x + (a.riseT >= 0 ? 0.12 * (1 - smoothstep(0, 0.35, a.riseT)) : 0)
  a.pstate = s
}

// ─── Pose channels ───────────────────────────────────────────────────────────

const HY = 0
const SP = 1
const CX = 2
const CY = 3
const CZ = 4
const CN = 5
const NX = 6
const NY = 7
const NZ = 8
const LX = 9
const LY = 10
const LZ = 11
const LE = 12
const RX = 13
const RY = 14
const RZ = 15
const RE = 16
const GLX = 17
const GLZ = 18
const GRX = 19
const GRZ = 20
const KL = 21
const KR = 22
/** The pelvis: its shift (m) and turn (rad), and the way the feet point. An
 *  attack's key pose always brings them home. */
const PX = 23
const PZ = 24
const PP = 25
const PW = 26
const PR = 27
const FY = 28
const N = 29

type Ch = 'hy' | 'sp' | 'cx' | 'cy' | 'cz' | 'cn' | 'nx' | 'ny' | 'nz' | 'lx' | 'ly' | 'lz' | 'le' | 'rx' | 'ry' | 'rz' | 're' |
  'glx' | 'glz' | 'grx' | 'grz' | 'kl' | 'kr'
const INDEX: Record<Ch, number> = {
  hy: HY, sp: SP, cx: CX, cy: CY, cz: CZ, cn: CN, nx: NX, ny: NY, nz: NZ, lx: LX, ly: LY, lz: LZ, le: LE,
  rx: RX, ry: RY, rz: RZ, re: RE, glx: GLX, glz: GLZ, grx: GRX, grz: GRZ, kl: KL, kr: KR
}

/** A key pose: the channels it sets (`m`), and their values. */
interface Key { v: Float64Array; m: Uint8Array }

const key = (d: Partial<Record<Ch, number>>): Key => {
  const k: Key = { v: new Float64Array(N), m: new Uint8Array(N) }
  k.m.fill(1, PX, N)
  for (const [c, x] of Object.entries(d) as Array<[Ch, number]>) {
    k.v[INDEX[c]] = x
    k.m[INDEX[c]] = 1
  }
  return k
}

/** `src` with L and R swapped (the other arm leads). */
const mirrorInto = (src: Key, dst: Key): Key => {
  const v = src.v
  const o = dst.v
  for (let i = 0; i < N; i++) {
    o[i] = v[i]!
    dst.m[i] = src.m[i]!
  }
  const swap = (a: number, b: number, sg: number): void => {
    o[a] = v[b]! * sg
    o[b] = v[a]! * sg
    const ma = src.m[a]!
    dst.m[a] = src.m[b]!
    dst.m[b] = ma
  }
  swap(LX, RX, 1)
  swap(LY, RY, -1)
  swap(LZ, RZ, -1)
  swap(LE, RE, 1)
  swap(GLX, GRX, 1)
  swap(GLZ, GRZ, -1)
  swap(KL, KR, 1)
  o[CY] = -v[CY]!
  o[CZ] = -v[CZ]!
  o[CN] = -v[CN]!
  o[NY] = -v[NY]!
  o[NZ] = -v[NZ]!
  return dst
}

/** The pose being built (module scratch). */
const P = new Float64Array(N)
const _mir = key({})

const mixKey = (k: Key, w: number): void => {
  if (w === 0) return
  const v = k.v
  const m = k.m
  for (let i = 0; i < N; i++) if (m[i]) P[i] = P[i]! + (v[i]! - P[i]!) * w
}

// ─── The key poses (the R arm leading; `mirrorInto` for the L) ──────────────
//
// Absolute joint offsets from the bind pose (rad; shoulder x − = forward and
// up, z out = − on the L, elbow − = bent; chest x + = hunched, y + = its front
// turned to its R; hip x − = thigh forward, knee + = bent). The hips' height
// is not a key: it is set from the legs (`plant`) so a crouch keeps its soles
// on the floor. The head's yaw is not in them either: the gaze holds on Flux
// whatever the chest does.

/** Volley: draw and coil — the lead hand sighting ahead, the cannon cocked at the hip. */
const SHOOT_W = key({
  cx: 0.12, cy: 0.42, sp: 0.05, nx: -0.05,
  lx: -1.25, ly: 0.1, lz: -0.12, le: -0.35,
  rx: -0.35, ry: 0.35, rz: 0.4, re: -1.6,
  glx: -0.32, glz: -0.06, grx: 0.28, grz: 0.08, kl: 0.38, kr: 0.42
})
/** …then both arms levelled at him through the volley. */
const SHOOT_H = key({
  cx: -0.06, cy: -0.12, sp: -0.03, nx: 0.02,
  lx: -1.42, ly: 0.05, lz: -0.14, le: -0.12,
  rx: -1.58, ry: -0.05, rz: 0.1, re: -0.06,
  glx: -0.3, glz: -0.08, grx: 0.26, grz: 0.08, kl: 0.3, kr: 0.36
})
/** Lob: the throwing hand cocked behind its head, the other pointing up the arc. */
const LOB_W = key({
  cx: -0.2, cy: 0.3, sp: -0.06, nx: -0.22,
  lx: -1.6, ly: 0, lz: -0.3, le: -0.1,
  rx: -2.6, ry: 0.2, rz: 0.25, re: -1.7,
  glx: -0.4, glz: -0.08, grx: 0.32, grz: 0.08, kl: 0.25, kr: 0.5
})
/** …and the follow-through, across and down. */
const LOB_H = key({
  cx: 0.3, cy: -0.3, sp: 0.08, nx: -0.1,
  lx: 0.2, ly: 0, lz: -0.3, le: -0.45,
  rx: -1.3, ry: -0.45, rz: -0.05, re: -0.2,
  glx: -0.42, glz: -0.08, grx: 0.36, grz: 0.08, kl: 0.42, kr: 0.3
})
/** Floor wave: both fists overhead, arched back, up on its toes… */
const SLAM_W = key({
  hy: 0.025, cx: -0.3, cy: 0, sp: -0.12, nx: -0.25,
  lx: -2.7, ly: 0.2, lz: -0.44, le: -0.55,
  rx: -2.7, ry: -0.2, rz: 0.44, re: -0.55,
  glx: 0.02, glz: -0.12, grx: 0.02, grz: 0.12, kl: 0.05, kr: 0.05
})
/** …driven down into the floor. */
const SLAM_H = key({
  hy: 0, cx: 0.58, cy: 0, sp: 0.18, nx: -0.42,
  lx: -0.75, ly: 0.25, lz: -0.2, le: -0.12,
  rx: -0.75, ry: -0.25, rz: 0.2, re: -0.12,
  glx: -0.62, glz: -0.15, grx: -0.62, grz: 0.15, kl: 1.05, kr: 1.05
})
/** Ring burst: gathered in, arms crossed, hunched… */
const NOVA_W = key({
  cx: 0.38, cy: 0, sp: 0.1, nx: 0.3,
  lx: -1.3, ly: 0.85, lz: 0.05, le: -1.45,
  rx: -1.3, ry: -0.85, rz: -0.05, re: -1.45,
  glx: -0.45, glz: -0.1, grx: -0.45, grz: 0.1, kl: 0.85, kr: 0.85
})
/** …flung wide open, head back. */
const NOVA_H = key({
  hy: 0.015, cx: -0.32, cy: 0, sp: -0.12, nx: -0.3,
  lx: -0.5, ly: -0.2, lz: -1.35, le: -0.1,
  rx: -0.5, ry: 0.2, rz: 1.35, re: -0.1,
  glx: 0.05, glz: -0.2, grx: 0.05, grz: 0.2, kl: 0.06, kr: 0.06
})
/** Pull / blow: the arms raised out in front, braced wide… */
const CHANNEL_W = key({
  cx: -0.08, cy: 0, sp: -0.02, nx: -0.05,
  lx: -1.2, ly: -0.3, lz: -0.5, le: -0.45,
  rx: -1.2, ry: 0.3, rz: 0.5, re: -0.45,
  glx: -0.3, glz: -0.16, grx: 0.15, grz: 0.16, kl: 0.5, kr: 0.35
})
/** …straining, hands clawed, drawing the arena round it while it runs. */
const CHANNEL_H = key({
  cx: 0.14, cy: 0, sp: 0.04, nx: -0.08,
  lx: -1.4, ly: 0.1, lz: -0.7, le: -0.7,
  rx: -1.4, ry: -0.1, rz: 0.7, re: -0.7,
  glx: -0.34, glz: -0.18, grx: 0.2, grz: 0.18, kl: 0.55, kr: 0.4
})
/** Dash: a sprinter's crouch, the striking arm cocked back… */
const RUSH_W = key({
  cx: 0.52, cy: 0.3, sp: 0.12, nx: -0.42,
  lx: -0.95, ly: 0.3, lz: -0.15, le: -1.1,
  rx: 0.75, ry: 0.15, rz: 0.32, re: -1.25,
  glx: -0.8, glz: -0.05, grx: 0.45, grz: 0.05, kl: 1.3, kr: 0.75
})
/** …low through the dash, arms swept back… */
const RUSH_H = key({
  cx: 0.6, cy: 0.18, sp: 0.1, nx: -0.5,
  lx: 0.55, ly: 0, lz: -0.3, le: -0.35,
  rx: 0.55, ry: 0.1, rz: 0.3, re: -0.55,
  glx: -1.05, glz: -0.05, grx: 0.75, grz: 0.05, kl: 1.15, kr: 0.3
})
/** …and the slash across. */
const RUSH_S = key({
  cx: 0.32, cy: -0.55, sp: 0.06, nx: -0.2,
  lx: 0.45, ly: 0, lz: -0.35, le: -0.5,
  rx: -1.35, ry: -0.7, rz: -0.12, re: -0.12,
  glx: -0.7, glz: -0.08, grx: 0.5, grz: 0.08, kl: 0.8, kr: 0.45
})
/** Charge: a shoulder dropped, the forearm across as a ram… */
const RAM_W = key({
  cx: 0.55, cy: -0.42, sp: 0.12, nx: -0.45,
  lx: -0.88, ly: 0.46, lz: -0.14, le: -1.22,
  rx: 0.55, ry: 0, rz: 0.3, re: -0.9,
  glx: -0.85, glz: -0.05, grx: 0.5, grz: 0.06, kl: 1.3, kr: 0.8
})
/** …and held low into it at full tilt. */
const RAM_H = key({
  cx: 0.62, cy: -0.48, sp: 0.14, nx: -0.55,
  lx: -0.98, ly: 0.48, lz: -0.14, le: -1.26,
  rx: 0.7, ry: 0, rz: 0.3, re: -0.8,
  glx: -0.95, glz: -0.05, grx: 0.65, grz: 0.06, kl: 1.2, kr: 0.45
})
/** Leap: a deep crouch, both arms swung back. */
const LEAP_W = key({
  cx: 0.55, cy: 0, sp: 0.15, nx: -0.45,
  lx: 0.6, ly: 0, lz: -0.22, le: -0.35,
  rx: 0.6, ry: 0, rz: 0.22, re: -0.35,
  glx: -0.95, glz: -0.08, grx: -0.95, grz: 0.08, kl: 1.6, kr: 1.6
})
/** Airborne: stretched out rising, tucked at the top, legs reaching falling. */
const STRETCH = key({
  cx: -0.18, cy: 0, sp: -0.08, nx: -0.2,
  lx: -2.2, ly: 0, lz: -0.25, le: -0.15,
  rx: -2.2, ry: 0, rz: 0.25, re: -0.15,
  glx: 0.15, glz: -0.04, grx: 0.25, grz: 0.04, kl: 0.15, kr: 0.25
})
const TUCK = key({
  cx: 0.15, cy: 0, sp: 0.05, nx: 0.05,
  lx: -2.0, ly: 0, lz: -0.35, le: -0.6,
  rx: -2.0, ry: 0, rz: 0.35, re: -0.6,
  glx: -1.0, glz: -0.08, grx: -0.85, grz: 0.08, kl: 1.4, kr: 1.3
})
const REACH = key({
  cx: 0.08, cy: 0, sp: 0.02, nx: 0.25,
  lx: -1.2, ly: 0, lz: -0.75, le: -0.3,
  rx: -1.2, ry: 0, rz: 0.75, re: -0.3,
  glx: -0.35, glz: -0.1, grx: -0.2, grz: 0.1, kl: 0.45, kr: 0.35
})
/** Dive: rising with the arms spread like wings… */
const DIVE_W = key({
  cx: -0.2, cy: 0, sp: -0.08, nx: -0.12,
  lx: -0.35, ly: -0.3, lz: -1.45, le: -0.08,
  rx: -0.35, ry: 0.3, rz: 1.45, re: -0.08,
  glx: 0.2, glz: -0.03, grx: 0.32, grz: 0.03, kl: 0.35, kr: 0.45
})
/** …then down head first, arms ahead (the body pitched along it: `pitch`). */
const DIVE_H = key({
  cx: 0.25, cy: 0, sp: 0.05, nx: -0.55,
  lx: -2.95, ly: 0, lz: -0.42, le: -0.05,
  rx: -2.95, ry: 0, rz: 0.42, re: -0.05,
  glx: 0.35, glz: -0.03, grx: 0.5, grz: 0.03, kl: 0.25, kr: 0.4
})
/** Blink: folded in, head bowed, phasing out… */
const BLINK_W = key({
  cx: 0.3, cy: 0, sp: 0.05, nx: 0.42,
  lx: -1.45, ly: 0.95, lz: 0.08, le: -1.7,
  rx: -1.45, ry: -0.95, rz: -0.08, re: -1.7,
  glx: -0.12, glz: 0.04, grx: -0.12, grz: -0.04, kl: 0.2, kr: 0.2
})
/** …and snapping open as it forms again. */
const BLINK_H = key({
  cx: -0.2, cy: 0, sp: -0.05, nx: -0.15,
  lx: -0.7, ly: -0.2, lz: -0.75, le: -0.35,
  rx: -0.7, ry: 0.2, rz: 0.75, re: -0.35,
  glx: -0.1, glz: -0.1, grx: 0.05, grz: 0.1, kl: 0.25, kr: 0.15
})
/** Burrow: a deep crouch to hop from, both drills held out wide. */
const BURROW_W = key({
  cx: 0.5, cy: 0, sp: 0.12, nx: 0.1,
  lx: 0.3, ly: 0, lz: -1.1, le: -0.5,
  rx: 0.3, ry: 0, rz: 1.1, re: -0.5,
  glx: -0.95, glz: -0.1, grx: -0.95, grz: 0.1, kl: 1.65, kr: 1.65
})
/** The flight's wind-up: down behind the drill on his head, it points at Flux; one foot back to push off with. */
const BORE_W = key({
  cx: 0.8, cy: 0, sp: 0.2, nx: 0.35,
  lx: 0.75, ly: 0, lz: -0.7, le: -0.3,
  rx: 0.75, ry: 0, rz: 0.7, re: -0.3,
  glx: -1.1, glz: -0.06, grx: 0.45, grz: 0.06, kl: 1.6, kr: 0.75
})
/** Head first: one straight line from the drill to his soles, the arms back along him. */
const BORE_H = key({
  hy: 0, cx: 0, cy: 0, cz: 0, sp: 0, nx: 0, ny: 0, nz: 0,
  lx: 0.2, ly: 0, lz: -0.42, le: -0.12,
  rx: 0.2, ry: 0, rz: 0.42, re: -0.12,
  glx: 0.05, glz: 0.01, grx: 0.05, grz: -0.01, kl: 0.06, kr: 0.06
})
/** Spin: wound up against the turn, low, both arms swung to the one side… */
const SPIN_W = key({
  hy: 0, cx: 0.34, cy: 0.4, sp: 0.1, nx: -0.28,
  lx: -1.2, ly: -0.5, lz: 0.1, le: -0.5,
  rx: 0.2, ry: 0.2, rz: 1.0, re: -0.3,
  glx: -0.75, glz: -0.12, grx: 0.3, grz: 0.14, kl: 1.15, kr: 0.8
})
/** …then both blades straight out, level, on one leg's drive through the turns. */
const SPIN_H = key({
  hy: 0, cx: 0.16, cy: 0, cz: 0, sp: 0.06, nx: -0.14,
  lx: -0.12, ly: 0, lz: -1.5, le: -0.04,
  rx: -0.12, ry: 0, rz: 1.5, re: -0.04,
  glx: -0.45, glz: -0.1, grx: 0.22, grz: 0.1, kl: 0.7, kr: 0.5
})
/** Dizzy: slumped on buckling knees (its wobble is added). */
const STUN = key({
  cx: 0.35, cy: 0, cz: 0, sp: 0.1, nx: 0.3,
  lx: 0.3, ly: 0, lz: -0.6, le: -0.3,
  rx: 0.3, ry: 0, rz: 0.6, re: -0.3,
  glx: -0.4, glz: -0.08, grx: -0.3, grz: 0.08, kl: 0.65, kr: 0.55
})
/** Death: down on its knees, folded over, arms hanging. */
const DEATH = key({
  cx: 0.75, cy: 0, cz: 0, sp: 0.25, nx: 0.65, nz: 0.15,
  lx: 0.25, ly: 0, lz: -0.3, le: -0.25,
  rx: 0.1, ry: 0, rz: 0.45, re: -0.6,
  glx: -1.15, glz: -0.15, grx: -0.85, grz: 0.15, kl: 1.9, kr: 1.6
})

const WIND: Record<BossStyle, Key> = {
  shoot: SHOOT_W, lob: LOB_W, slam: SLAM_W, nova: NOVA_W, channel: CHANNEL_W, rush: RUSH_W, ram: RAM_W,
  leap: LEAP_W, dive: DIVE_W, blink: BLINK_W, burrow: BURROW_W, spin: SPIN_W, bore: BORE_W
}
const HOLD: Record<BossStyle, Key> = {
  shoot: SHOOT_H, lob: LOB_H, slam: SLAM_H, nova: NOVA_H, channel: CHANNEL_H, rush: RUSH_H, ram: RAM_H,
  leap: STRETCH, dive: DIVE_H, blink: BLINK_H, burrow: BORE_H, spin: SPIN_H, bore: BORE_H
}

/** A style's wind-up and held key poses (the R arm leading). Test seam. */
export const styleKeys = (s: BossStyle): { wind: Float64Array; hold: Float64Array } => ({ wind: WIND[s].v, hold: HOLD[s].v })

// ─── Legs → hips ─────────────────────────────────────────────────────────────

/** Hip → knee, knee → ankle, ankle → sole (rig units): the Masters share
 *  Flux's proportions. The boots stay level (`plantFeet`), so the leg that
 *  swings ends at the ankle. */
const LEG: Record<'master' | 'scrapper', readonly [number, number, number]> = { master: [0.22, 0.225, 0.11], scrapper: [0.42, 0.44, 0.18] }

/** How far below the hip a leg reaches with this hip and knee bend. */
const reachOf = (l1: number, l2: number, hx: number, hz: number, kn: number): number =>
  (l1 * Math.cos(hx) + l2 * Math.cos(hx + kn)) * Math.cos(hz)

const _he = new Euler()
/** The pelvis's turn, and the way the feet point (its inverse while they are placed). */
const _hq = new Quaternion()
const _fq = new Quaternion()
const _lq = new Quaternion()
const _j = new Vector3()
/** A leg's hip angles from `foot`. */
const _leg = { x: 0, z: 0 }

/** The knee giving under the weight: just after the footfall (`q` 0..1 through the stance). */
const give = (q: number): number => (q > 0 && q < 0.7 ? Math.sin((Math.PI * q) / 0.7) ** 2 : 0)

/**
 * Hip angles that put the sole where the gait wants it, with the knee bent by
 * `kn` and the pelvis shifted and turned (`P`, `_hq`). `fz`, `fx`: the sole's
 * offset along the feet and across, in leg lengths; `ex, ez`: moved by this (rig units, body frame).
 */
const foot = (rig: Rig, hip: 'hipL' | 'hipR', l1: number, l2: number, fz: number, fx: number, kn: number, ex: number, ez: number): void => {
  const rest = rig.rest[hip]!.p
  // How far the pelvis has carried this hip joint from where it stands
  _j.set(rest.x, rest.y, rest.z).applyQuaternion(_hq)
  _j.set(rest.x - _j.x - P[PX]! + ex, 0, rest.z - _j.z - P[PZ]! + ez).applyQuaternion(_fq)
  const x = fx * (l1 + l2) + _j.x
  const z = fz * (l1 + l2) + _j.z
  // The bent leg: `p` down, `q` behind
  const p = l1 + l2 * Math.cos(kn)
  const q = l2 * Math.sin(kn)
  _leg.z = Math.asin(clamp(x / p, -0.8, 0.8))
  const d = p * Math.cos(_leg.z)
  _leg.x = -Math.asin(clamp(z / Math.hypot(d, q), -0.95, 0.95)) - Math.atan2(q, d)
}

/** The furthest a held foot trails the gait before it is let go along (rig units). */
const HOLD_MAX = 0.24

/**
 * Hold a standing foot to its spot. `q`: how far through its stance it is (over
 * 1: it swings), `fz, fx`: where the gait puts it from its hip joint's rest
 * `rest`, along and across the feet, which point `into` the walk.
 */
const keepSole = (s: Sole, at: BossAnim['at'], scale: number, q: number, beta: number, step: number, rest: Vector3, fz: number, fx: number, into: number, dt: number): void => {
  const c = Math.cos(into)
  const n = Math.sin(into)
  const bx = rest.x + fx * c + fz * n
  const bz = rest.z - fx * n + fz * c
  const cy = Math.cos(at.yaw)
  const sy = Math.sin(at.yaw)
  if (q < 1 && step > 0.12) {
    if (!s.on) {
      s.on = true
      const x = bx + s.ex
      const z = bz + s.ez
      s.x = at.x + (x * cy + z * sy) * scale
      s.z = at.z + (z * cy - x * sy) * scale
    }
    const wx = (s.x - at.x) / scale
    const wz = (s.z - at.z) / scale
    s.ex = wx * cy - wz * sy - bx
    s.ez = wx * sy + wz * cy - bz
    const l = Math.hypot(s.ex, s.ez)
    if (l > HOLD_MAX) {
      // Too far behind: it comes along (somewhere else entirely, a blink: at once)
      const k = l > 1.2 ? 0 : HOLD_MAX / l
      s.ex *= k
      s.ez *= k
      s.on = false
    }
  } else {
    // Lifted, it finds its way back before it comes down; standing still, soon
    s.on = false
    const left = ((1 / beta) - q) / (1 / beta - 1)
    const k = q >= 1 && step > 0.12 ? Math.max(0, 1 - dt * (6 + 8 * (1 - left))) : Math.exp(-dt * 7)
    s.ex *= k
    s.ez *= k
  }
}

/** How far the pelvis's turn lifts a hip joint (`_hq`). */
const jointY = (rig: Rig, hip: 'hipL' | 'hipR'): number => {
  const rest = rig.rest[hip]!.p
  return _j.set(rest.x, rest.y, rest.z).applyQuaternion(_hq).y - rest.y
}

const leg = (rig: Rig, hip: 'hipL' | 'hipR', x: number, z: number): void => {
  const b = rig.bones[hip]
  if (b) b.quaternion.copy(rig.rest[hip]!.q).multiply(_fq).multiply(_lq.setFromEuler(_he.set(x, 0, z)))
}

// ─── The pose ────────────────────────────────────────────────────────────────

/** The taunt's offsets (`models/bosses.ts` fills them; `fe` is its envelope). */
export interface Taunt {
  fe: number
  lX: number
  lY: number
  lE: number
  rX: number
  rY: number
  rE: number
  hX: number
  hY: number
  hZ: number
  cY: number
  cZ: number
  buzz: number
}

/** An arm's rest: shoulder [rx, ry, rz] + elbow rx for the L arm (R mirrors ry, rz). */
export interface ArmRest { x: number; y: number; z: number; elbow: number }

/**
 * The Masters' and the Scrapper's pose with the v2 layer. `tn` is the taunt's
 * offsets for this frame, `R` the arms' rest. The root's own motion (squash,
 * the blink's fade, the burrow's depth, the dive's pitch) is on `a` for the
 * sim to put on the boss's groups (`syncBossVisual`).
 */
/** Elbow to the tip of what a Master carries for a hand, where that is longer
 *  than the arm hangs high (rig units): the Tide Master's lances, the Neon Master's
 *  blades. (The Rotor Master's end higher, but his propellers are wide: carried
 *  the same way they turn clear of his legs.) */
const LONG_ARMS: Partial<Record<BossId, number>> = { tideMaster: 0.716, neonMaster: 0.68, rotorMaster: 0.78, drillMaster: 0.545 }
/** How far out from the shoulder such an arm is carried (rad): propellers need more room than a blade. */
const ARM_OUT: Partial<Record<BossId, number>> = { rotorMaster: 0.8, drillMaster: 0.62 }
/** How far each arm is turned out of a pose that would press what it carries
 *  into him (rad): the Drill Master's drills are as thick as his arm is long. */
const ARM_CLEAR: Partial<Record<BossId, Partial<Record<BossStyle, number>>>> = {
  drillMaster: { lob: 0.42, ram: 0.34, nova: 0.2, shoot: 0.34, slam: 0.16, channel: 0.12 }
}
/** The elbow's most bend for it, and the tip's height (as posed) from which it
 *  begins and at which it is all there. */
const ARM_BEND = [1.05, 0.44, -0.1] as const
const ARM_UP = { L: ['elbowL', 'shoulderL', 'chest', 'spine', 'hips'], R: ['elbowR', 'shoulderR', 'chest', 'spine', 'hips'] } as const
const _tip = new Vector3()

/** How high the tip of a long arm is over the rig's floor. */
const tipHeight = (rig: Rig, side: 'L' | 'R', long: number): number => {
  _tip.set(0, -long, 0)
  for (const n of ARM_UP[side]) {
    const b = rig.bones[n]!
    _tip.applyQuaternion(b.quaternion).add(b.position)
  }
  return _tip.y
}

/** A long arm that hangs is carried outside the leg, and its elbow bends the
 *  more the lower its tip would come: it never rests in the floor. Through a
 *  spring, so a fast swing does not jerk (`ground` 0: in the air, free). */
const carryArm = (rig: Rig, side: 'L' | 'R', long: number, wide: number, x: number, y: number, z: number, e: number, ground: number, a: BossAnim, spread: number): void => {
  const out = side === 'L' ? -1 : 1
  const low = (1 - smoothstep(ARM_BEND[2], ARM_BEND[1], tipHeight(rig, side, long))) * ground
  if (side === 'L') a.lowL = low
  else a.lowR = low
  const k = side === 'L' ? a.liftL.x : a.liftR.x
  if (k < 1e-4 && spread < 1e-4) return
  pose(rig, side === 'L' ? 'shoulderL' : 'shoulderR', x, y, z + (Math.max(z * out, wide) * out - z) * Math.min(1, Math.max(k * 1.6, spread)))
  pose(rig, side === 'L' ? 'elbowL' : 'elbowR', e - ARM_BEND[0] * k, 0, 0)
}

export const poseMasterAnim = (rig: Rig, id: BossId, t: number, m: EnemyMotion, a: BossAnim, R: ArmRest, tn: Taunt): void => {
  const g = BOSS_GAIT[id]!
  const T = t * m.tempo
  const wk = gaitAmp(m.walk)
  const still = 1 - wk
  gaitLegs(g, m, wk)
  const u = frac(m.phase / TAU)
  const f = gaitDir.f
  const s = gaitDir.s
  const fe = tn.fe
  const [l1, l2, l3] = id === 'scrapper' ? LEG.scrapper : LEG.master
  // ── Base: the ready stance, breath, weight shift, gait, taunt ──
  //
  // The whole body walks, from the pelvis up: it turns with the leading leg,
  // drops on the swinging side and rides over the standing foot; the
  // shoulders answer the other way, the arms trail the shoulders. The soles
  // are placed first and the legs bent to reach them (`foot`), so none of it
  // drags a planted foot.
  const br = Math.sin(T * 2.0)
  const sh = Math.sin(T * 0.5 + 0.9)
  const step = wk * Math.min(1, gaitDir.a / (g.A * 0.6))
  const ph = TAU * u
  // The travel's shares, through zero as it turns round (the unit `f`, `s` flip)
  const way = Math.min(1, Math.hypot(m.fwd, m.side))
  const F = f * way
  const S = s * way
  const as = Math.abs(S)
  const size = (l1 + l2 + l3) / 0.555
  // L ahead 1 … R ahead −1; over the L foot 1 … over the R −1
  const ahead = Math.cos(ph) * step
  const over = Math.sin(ph) * step
  // The shoulders and the arms, each a beat behind the legs
  const chestLag = Math.cos(ph - 0.35) * step
  const armLag = Math.cos(ph - 0.6) * step * F
  // Two footfalls a stride
  const beat = Math.cos(2 * ph - 0.5) * step
  // The hips and feet turn into the walk; the chest stays on Flux
  const into = a.into.x
  // Hit: hips thrown the way the shot flew, over feet that stay
  const fl = a.flinch.x
  const sg = a.stagger.x
  const thrown = 0.045 * fl + 0.075 * sg
  P[PX] = (0.02 * sh * still - 0.032 * over * (1 - 0.6 * as) - thrown * a.hs) * size
  P[PZ] = (0.02 * F * wk - thrown * a.hf) * size
  P[PP] = 0.05 * F * step - 0.1 * fl * a.hf
  P[PW] = into + 0.2 * ahead * F + 0.2 * fl * a.ht
  P[PR] = -0.1 * over + 0.05 * sh * still - 0.07 * S * wk + 0.08 * fl * a.hs
  P[FY] = into
  const twist = 0.17 * chestLag * F
  // (A spin is no turn to lean into)
  const turning = m.turn * (a.style === 'spin' ? clamp(1 - a.wind.x - a.hold.x, 0, 1) : 1)
  const lead = clamp(0.1 * turning, -0.3, 0.3)
  const breathArm = 0.03 * br * still
  P[HY] = tn.buzz * fe
  P[SP] = 0.03 * br + 0.06 * F * wk + 0.03 * beat
  P[CN] = 0
  P[CX] = 0.04 + 0.09 * wk * F - 0.02 * wk + 0.02 * br * still + 0.045 * beat
  P[CY] = -P[PW] - twist + tn.cY * fe - clamp(0.05 * turning, -0.18, 0.18)
  P[CZ] = -1.6 * P[PR] - 0.13 * S * wk + tn.cZ * fe
  P[NX] = -0.04 - 0.7 * (0.1 * F * wk + 0.045 * beat) + tn.hX * fe
  P[NY] = lead + tn.hY * fe
  P[NZ] = -0.6 * (P[CZ] + P[PR]) + tn.hZ * fe
  // Arms: each swings against its own leg, the elbow folding as it comes
  // forward; sideways they open a little instead, for balance
  const open = (0.1 * as + 0.05 * beat) * wk
  P[LX] = R.x + 0.5 * armLag + breathArm + 0.05 * beat + tn.lX * fe
  P[LY] = R.y - 0.12 * armLag + tn.lY * fe
  P[LZ] = R.z - open + 0.1 * S * over
  P[LE] = R.elbow + 0.26 * armLag - 0.12 * wk + tn.lE * fe
  P[RX] = R.x - 0.5 * armLag + breathArm + 0.05 * beat + tn.rX * fe
  P[RY] = -R.y - 0.12 * armLag + tn.rY * fe
  P[RZ] = -R.z + open + 0.1 * S * over
  P[RE] = R.elbow - 0.26 * armLag - 0.12 * wk + tn.rE * fe
  // The soles, where the gait has them, and legs bent to stand on them: soft
  // knees at rest, giving under the weight after each footfall
  const kn = 0.2 + 0.03 * br * still + 0.06 * wk + 0.34 * Math.max(0, sg)
  const ff = f * Math.cos(into) + s * Math.sin(into)
  const fs = s * Math.cos(into) - f * Math.sin(into)
  const bias = 0.8 * gaitDir.a * Math.abs(fs)
  const lift = 1 + 0.5 * as
  const giveL = kn + legL.knee * lift + 0.3 * step * give(u / g.beta)
  const giveR = kn + legR.knee * lift + 0.3 * step * give(frac(u + 0.5) / g.beta)
  const back = 0.16 * Math.max(0, sg) * size
  const footL = a.hfoot < 0 ? back : 0
  const footR = a.hfoot > 0 ? back : 0
  _hq.setFromEuler(_he.set(P[PP]!, P[PW]!, P[PR]!))
  _fq.setFromEuler(_he.set(0, -P[FY]!, 0))
  const dt = clamp(t - a.pt, 0, 0.1)
  a.pt = t
  const scale = rig.root.scale.x
  keepSole(a.soleL, a.at, scale, u / g.beta, g.beta, step, rig.rest.hipL!.p, (l1 + l2) * Math.sin(legL.th) * ff, (l1 + l2) * (Math.sin(legL.th) * fs - Math.sin(bias)), into, dt)
  foot(rig, 'hipL', l1, l2, Math.sin(legL.th) * ff, Math.sin(legL.th) * fs - Math.sin(bias), giveL + footL * 2.2, a.soleL.ex, a.soleL.ez - footL)
  P[GLX] = _leg.x
  P[GLZ] = _leg.z
  P[KL] = giveL + footL * 2.2
  keepSole(a.soleR, a.at, scale, frac(u + 0.5) / g.beta, g.beta, step, rig.rest.hipR!.p, (l1 + l2) * Math.sin(legR.th) * ff, (l1 + l2) * (Math.sin(legR.th) * fs + Math.sin(bias)), into, dt)
  foot(rig, 'hipR', l1, l2, Math.sin(legR.th) * ff, Math.sin(legR.th) * fs + Math.sin(bias), giveR + footR * 2.2, a.soleR.ex, a.soleR.ez - footR)
  P[GRX] = _leg.x
  P[GRZ] = _leg.z
  P[KR] = giveR + footR * 2.2
  // ── The attack: wind-up, held pose, strike ──
  const st = a.style
  const lead1 = a.arm > 0
  const ram = st === 'ram'
  const wind = a.wind.x
  const hold = a.hold.x
  mixKey(WIND[st], wind)
  // A volley's held pose leads with the arm that fired last, crossfaded
  const sideL = clamp((1 - a.side.x) / 2, 0, 1)
  if (sideL > 0.001) {
    mirrorInto(HOLD[st], _mir)
    const h = HOLD[st].v
    const o = _mir.v
    for (let i = 0; i < N; i++) o[i] = h[i]! + (o[i]! - h[i]!) * sideL
    mixKey(_mir, hold)
  } else mixKey(HOLD[st], hold)
  if (st === 'rush') mixKey(RUSH_S, a.strike.x)
  // The wind-up's coil hums as it deepens (a servo under load)
  const hum = Math.sin(t * 41) * 0.022 * smoothstep(0.6, 1, wind) * (st === 'nova' || st === 'channel' || st === 'slam' ? 1.6 : 1)
  P[LX] += hum
  P[RX] -= hum
  P[CX] += hum * 0.4
  // A channel strains; a charge pounds along
  if (st === 'channel') {
    // Hands working in turn (a slow swirl), a strained tremor, the torso turning with it
    const sw = Math.sin(t * 3.2)
    P[LX] += (0.28 * sw + Math.sin(t * 38) * 0.03) * hold
    P[RX] += (-0.28 * sw + Math.sin(t * 38 + 1.3) * 0.03) * hold
    P[CY] += Math.sin(t * 3.2 - 0.6) * 0.16 * hold
  } else if (ram) P[HY] += Math.abs(Math.sin(t * 11)) * 0.012 * hold
  // Each release: the arm that fired (or both) kicks and rings back
  const rc = a.recoil.x
  if (rc !== 0) {
    const lob = st === 'lob'
    const both = st === 'slam' || st === 'nova' || st === 'channel'
    const fx = lob ? -0.5 : st === 'slam' ? 0.18 : 0.5
    const fe2 = lob ? 0 : -0.55
    if (both) {
      P[LX] += fx * rc
      P[RX] += fx * rc
      P[CX] += (st === 'slam' ? 0.14 : -0.1) * rc
      P[KL] += 0.22 * rc * (st === 'slam' ? 1 : 0)
      P[KR] += 0.22 * rc * (st === 'slam' ? 1 : 0)
      P[LZ] -= (st === 'nova' ? 0.22 : 0) * rc
      P[RZ] += (st === 'nova' ? 0.22 : 0) * rc
    } else if (lead1) {
      P[RX] += fx * rc
      P[RE] += fe2 * rc
      P[LX] += 0.08 * rc
      P[CY] -= 0.1 * rc
    } else {
      P[LX] += fx * rc
      P[LE] += fe2 * rc
      P[RX] += 0.08 * rc
      P[CY] += 0.1 * rc
    }
    if (!both) P[CX] += (lob ? 0.1 : -0.06) * rc
  }
  const clear = ARM_CLEAR[id]?.[st]
  if (clear) {
    const k = clear * clamp(Math.max(wind, hold), 0, 1)
    P[LZ] -= k
    P[RZ] += k
    // (nor folded onto the shoulder pad)
    P[LE] = Math.max(P[LE]!, -1.2)
    P[RE] = Math.max(P[RE]!, -1.2)
  }
  // ── Head first: held through all of it, the wind-up's last part included ──
  const bore = clamp(a.bore.x, 0, 1)
  mixKey(BORE_H, bore)
  // ── Airborne: stretched rising, tucked at the top, reaching down to land ──
  const air = a.air.x
  if (air > 0.001) {
    // (A dive's flight is its held pose.)
    if (st !== 'dive') {
      // Tucked, then stretched rising or reaching down falling, by its speed
      const vyN = clamp(a.vy.x / 7, -1, 1)
      const up = Math.max(0, vyN)
      const dn = Math.max(0, -vyN)
      const o = _mir.v
      for (let i = 0; i < N; i++) {
        _mir.m[i] = TUCK.m[i]!
        const v = TUCK.v[i]! + (STRETCH.v[i]! - TUCK.v[i]!) * up
        o[i] = v + (REACH.v[i]! - v) * dn
      }
      mixKey(_mir, air)
    }
  }
  // The landing: knees give, arms out for balance, then it rises out of it
  const ld = a.land.x
  P[GLX] -= 0.55 * ld
  P[GRX] -= 0.55 * ld
  P[KL] += 1.0 * ld
  P[KR] += 1.0 * ld
  P[CX] += 0.38 * ld
  P[SP] += 0.1 * ld
  P[NX] -= 0.2 * ld
  P[LX] += 0.3 * ld
  P[RX] += 0.3 * ld
  P[LZ] -= 0.45 * ld
  P[RZ] += 0.45 * ld
  // ── Lean into the acceleration; the arms trail it ──
  const lf = a.leanF.x
  const ls = a.leanS.x
  P[CX] += 0.75 * lf
  P[SP] += 0.25 * lf
  P[CZ] -= 0.55 * ls
  P[LX] += 0.8 * lf
  P[RX] += 0.8 * lf
  P[LZ] -= 0.35 * Math.max(0, ls)
  P[RZ] -= 0.35 * Math.min(0, ls)
  // Footfalls: a dip and a nod on each heel strike
  P[CX] -= 0.05 * a.bounce.x
  P[NX] -= 0.04 * a.bounce.x
  P[LZ] += 0.05 * a.bounce.x
  P[RZ] -= 0.05 * a.bounce.x
  // ── Dizzy (its wobble and a servo glitch), death ──
  const dz = a.daze.x
  if (dz > 0.001) {
    mixKey(STUN, dz)
    const gl = frac(Math.sin(Math.floor(t * 6) * 78.233) * 43758.5) > 0.8 ? 1 : 0
    P[CY] += Math.sin(t * 8) * 0.2 * dz
    P[CZ] += Math.sin(t * 5.3) * 0.08 * dz
    P[NY] += Math.sin(t * 9) * 0.4 * dz
    P[NZ] += gl * 0.22 * dz * Math.sin(t * 60)
  }
  const de = a.death.x
  if (de > 0.001) {
    mixKey(DEATH, Math.min(1, de))
    // Servos failing: jerks on a broken rhythm
    const j = Math.max(0, Math.sin(t * 29) * Math.sin(t * 7.3) - 0.55) * 1.6 * Math.min(1, de)
    P[NX] -= j * 0.35
    P[RX] -= j * 0.5
    P[LE] -= j * 0.4
    P[CY] += j * 0.15
  }
  // ── The hit: the head whips, the chest is thrown after it and twists off
  //    the side that was struck, the arms trail and fly open ──
  const wh = a.whip.x
  const fa = a.flail.x
  P[CX] -= 0.34 * fl * a.hf - 0.12 * sg
  P[SP] -= 0.12 * fl * a.hf
  P[CY] += 0.34 * fl * a.ht
  P[CZ] += 0.2 * fl * a.hs
  P[NX] -= 0.34 * wh * a.hf
  P[NZ] += 0.26 * wh * a.hs
  P[LX] += (-0.3 * a.hf - 0.45 * a.ht) * fa
  P[RX] += (-0.3 * a.hf + 0.45 * a.ht) * fa
  P[LZ] -= 0.4 * fa
  P[RZ] += 0.4 * fa
  P[LE] -= 0.3 * fa
  P[RE] -= 0.3 * fa
  // ── The gaze: on Flux whatever the chest does (dizzy and dying: it drifts) ──
  //    (spinning: it turns with him, no eye holds on through that)
  const track = Math.max(0, 1 - dz) * Math.max(0, 1 - de) * (st === 'spin' ? clamp(1 - hold, 0, 1) : 1) * (1 - bore)
  const calm = Math.max(0, 1 - wind) * Math.max(0, 1 - hold) * track
  P[NY] += (a.headY.x - 0.85 * (P[CY]! + P[PW]!)) * track + a.svY.x * calm
  P[NX] += a.headX.x * track * (1 - 0.6 * air) + a.svX.x * calm
  // ── The hips from the legs: the lower sole on the floor (airborne: free) ──
  _hq.setFromEuler(_he.set(P[PP]!, P[PW]!, P[PR]!))
  const reach = Math.max(
    reachOf(l1, l2, P[GLX]!, P[GLZ]!, P[KL]!) - jointY(rig, 'hipL'),
    reachOf(l1, l2, P[GRX]!, P[GRZ]!, P[KR]!) - jointY(rig, 'hipR')
  )
  const ground = (1 - clamp(air, 0, 1)) * (1 - bore)
  const hipsY = P[HY]! - (l1 + l2 - reach) * ground + Math.sin(t * 2.2) * 0.012 * (1 - ground) * (1 - bore)
  // ── Write the rig ──
  nudge(rig, 'hips', P[PX]!, hipsY, P[PZ]!)
  pose(rig, 'hips', P[PP]!, P[PW]!, P[PR]!)
  pose(rig, 'spine', P[SP]!, 0, 0)
  nudge(rig, 'chest', P[CN]!, 0, 0)
  pose(rig, 'chest', P[CX]!, P[CY]!, P[CZ]!)
  pose(rig, 'head', P[NX]!, P[NY]!, P[NZ]!)
  pose(rig, 'shoulderL', P[LX]!, P[LY]!, P[LZ]!)
  pose(rig, 'shoulderR', P[RX]!, P[RY]!, P[RZ]!)
  pose(rig, 'elbowL', P[LE]!, 0, 0)
  pose(rig, 'elbowR', P[RE]!, 0, 0)
  const long = LONG_ARMS[id]
  if (long) {
    const wide = ARM_OUT[id] ?? 0.52
    // (A propeller is wide wherever the forearm points: as he walks, a knee
    // comes up under it. Not in a wind-up or an attack, that is the arms' own.)
    const spread = ARM_OUT[id] ? wk * clamp(1 - Math.abs(a.wind.x) - Math.abs(a.hold.x), 0, 1) * ground : 0
    carryArm(rig, 'L', long, wide, P[LX]!, P[LY]!, P[LZ]!, P[LE]!, ground, a, spread)
    carryArm(rig, 'R', long, wide, P[RX]!, P[RY]!, P[RZ]!, P[RE]!, ground, a, spread)
  }
  // The legs hang from the pelvis but do not turn with it: undone, then the
  // way the feet point, then the leg's own swing
  _fq.setFromEuler(_he.set(0, P[FY]!, 0)).premultiply(_hq.invert())
  leg(rig, 'hipL', P[GLX]!, P[GLZ]!)
  leg(rig, 'hipR', P[GRX]!, P[GRZ]!)
  pose(rig, 'kneeL', P[KL]!, 0, 0)
  pose(rig, 'kneeR', P[KR]!, 0, 0)
  plantFeet(rig, ground, Math.max(0, P[HY]!))
}

/** The view's weights for Dr. Vex's own pose (`models/vexMk1.ts`), from the
 *  same springs: his telegraph, the release's jolt, the aim, the dive, the daze. */
export interface VexBlend { tele: number; kick: number; aim: number; dive: number; daze: number }

const _vex: VexBlend = { tele: 0, kick: 0, aim: 0, dive: 0, daze: 0 }

/** Dr. Vex's weights for the frame (module scratch). */
export const vexBlend = (a: BossAnim): VexBlend => {
  _vex.tele = a.wind.x
  // (Not below 0: his muzzles' charge scales with it.)
  _vex.kick = Math.max(0, a.recoil.x)
  _vex.aim = Math.max(a.wind.x, a.hold.x * 0.85)
  _vex.dive = a.air.x
  _vex.daze = Math.max(a.daze.x, a.death.x)
  return _vex
}

