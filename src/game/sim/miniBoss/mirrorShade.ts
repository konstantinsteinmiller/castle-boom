import type { Enemy, Shot, World } from '../world'
import type { Room } from '../../world/levelGen'
import type { MiniBossBehaviour, MiniBossSpec } from './types'
import { ANYWHERE } from '../attackReach'
import { buildMirrorShade, mirrorMuzzle, newMirrorPose, poseMirrorShade, MIRROR_COLORS, MIRROR_SCALE, type MirrorPose } from '../../models/miniBoss/mirrorShade'
import { buildBarrier, type BarrierFx } from '../../models/barrier'
import { ChargePlasma } from '../../fx/plasma'
import { JOG_GAIT, TAU, cycleLen, swingA } from '../../models/motion'
import { STYLE_START, type Style } from '../playStyle'
import { WARN_LEAST } from '../skill'
import { roundabout, seesFlux } from '../bossGround'
import { EYE_H } from '../constants'
import { angDiff, distToPlayer, ease, faceTo, floorLayer, moveBody, runIn, sprung, teleRing, type PoseVel } from './kit'

/**
 * ─── Flux's own Shade (Vex Fortress, #251) ──────────────────────────────────
 *
 * Right behind the Beach a Shade with Flux's cannon waits, and fights the way
 * the player does. What it takes from him:
 *
 *  - his STYLE (`playStyle.ts`): the distance he keeps, how much he charges and
 *    how quickly he fires, how he runs across a line, to which side and how
 *    often he turns, slide or shield;
 *  - his SKILL as the fight begins (`skill.ts`): it dodges and blocks as often as
 *    he does, and aims as well as he does;
 *  - what he does NOW: it moves to the same side as he does a beat later, like a
 *    mirror, and every other time it answers with the kind of shot he just fired.
 *
 * So it is as good as he was when he came in. The moment he fights better than
 * that (`edge`: attacks dodged and shots landed in here against his record), it
 * loses its nerve: it answers fewer shots, its breaks get longer. Playing better
 * than before wins easily.
 *
 * Two attacks, both Flux's: a BURST of three quick shots and a CHARGED shot down
 * a marked line. While it winds one up it does not defend itself: that is the
 * opening. Its slide lets shots through as his does, its shield turns them away
 * until a full charge breaks it.
 */

export const INTRO_T = 1.9
export const BURST_TELE = 0.7
export const CHARGE_TELE = 1.15
const BURST_N = 3
const BURST_GAP = 0.13
const BURST_V = 17
const CHARGE_V = 23
/** It has made up its mind where the big one goes, this share of the wind-up. */
const LOCK_AT = 0.72
const LANE_HALF = 0.5
const LANE = 24
/** The slide: how long, how fast, how much of it shots pass through. */
export const SLIDE_T = 0.42
const SLIDE_V = 9.5
const SLIDE_FREE = 0.34
const GUARD_T = 0.75
/** After one answer to a shot it needs this long for the next (s). */
export const ANSWER_CD = 1.1
/** It sees a shot coming this long before it is there (s), if it passes this near (m). */
const SEES_IT = 0.42
const NEAR_MISS = 1.0
/** The share of shots it answers, for a player who never defends himself and one who always does. */
export const ANSWERS = [0.08, 0.7] as const
/** How far off it aims for one who never hits (rad). */
const SHAKY = 0.13
/** It walks to his side this long after he does (s). */
const LAG = 0.35

type Attack = 'burst' | 'charged'

/** What it knows of him, from the moment the fight begins. */
export interface Record0 { style: Style; defence: number; aim: number; counts: { def: number; n: number; hit: number; shots: number } }

export interface MirrorMem {
  me: Record0
  attack: Attack | ''
  pose: MirrorPose
  vel: PoseVel
  shots: number
  /** The big shot's line. */
  yaw: number
  /** Round him: + to its own right. */
  side: number
  sideT: number
  hisT: number
  slideT: number
  slideX: number
  slideZ: number
  guardT: number
  answerCd: number
  /** Better (+) or worse (−) than his record, −0.4..1. */
  edge: number
  lookT: number
  /** The last shots of his, what kind (true: charged). */
  his: boolean[]
  seen: WeakMap<Shot, { life: number; judged: boolean }>
  charge: ChargePlasma | null
  shield: BarrierFx | null
  drawn: number
}

const RECOVER: Record<Attack, number> = { burst: 0.45, charged: 0.8 }
const fy = (e: Enemy): number => e.floor ?? 0


const tally = (w: World): Record0['counts'] => {
  const c = w.foresight?.meter.counts
  if (!c) return { def: 0, n: 0, hit: 0, shots: 0 }
  const hit = c.quickHit + c.chargedHit * 2
  return {
    def: c.dodges + c.parries + c.blocks * 0.6, n: c.dodges + c.parries + c.blocks + c.hits,
    hit, shots: hit + c.quickMissed + c.chargedMissed * 2
  }
}

/** The player as he comes in. */
export const recordOf = (w: World): Record0 => {
  const f = w.foresight
  return {
    style: { ...(f?.style.is ?? STYLE_START) },
    defence: f?.meter.parts.defence ?? 0.5,
    aim: f?.meter.parts.aim ?? 0.65,
    counts: tally(w)
  }
}

/** How much better he does in here than his record. */
export const edgeOf = (me: Record0, now: Record0['counts']): number => {
  const n = now.n - me.counts.n
  const s = now.shots - me.counts.shots
  // (The first few say little)
  const def = n ? ((now.def - me.counts.def) / n - me.defence) * Math.min(1, n / 5) : 0
  const aim = s ? ((now.hit - me.counts.hit) / s - me.aim) * Math.min(1, s / 8) : 0
  return Math.max(-0.4, Math.min(1, def * 1.6 + aim * 1.4))
}

/** The share of his shots it answers now. */
export const answers = (m: Pick<MirrorMem, 'me' | 'edge'>): number =>
  (ANSWERS[0] + (ANSWERS[1] - ANSWERS[0]) * m.me.defence) * Math.max(0.15, 1 - Math.max(0, m.edge) * 1.3)

/** Its next attack: every other time what he just did, else what he usually does. */
export const choose = (m: Pick<MirrorMem, 'me' | 'his'>): Attack => {
  const last = m.his[m.his.length - 1]
  if (last !== undefined && Math.random() < 0.5) return last ? 'charged' : 'burst'
  return Math.random() < Math.max(0.15, Math.min(0.75, m.me.style.charged)) ? 'charged' : 'burst'
}

const ensure = (e: Enemy, m: MirrorMem): void => {
  if (m.charge || !e.root.parent) return
  m.charge = new ChargePlasma()
  m.shield = buildBarrier({ free: 0.85 })
  floorLayer(e, null)
  e.root.parent.add(m.charge.root, m.shield.root)
}

const begin = (w: World, e: Enemy, m: MirrorMem, a: Attack): void => {
  e.step = a === m.attack ? e.step + 1 : 0
  m.attack = a
  e.attack = a
  e.state = 'tele'
  e.st = 0
  e.hitPlayer = false
  e.teleRed = false
  m.shots = 0
  m.yaw = Math.atan2(w.player.x - e.x, w.player.z - e.z)
  // (His own record sets the pace, not the score of the moment: no shorter warning)
  e.teleDur = Math.max(WARN_LEAST, a === 'burst' ? BURST_TELE : CHARGE_TELE)
  w.sfx('alert', e.x, e.z)
}

/** One of its shots, from the cannon's height, `off` rad beside him. */
const fire = (w: World, e: Enemy, yaw: number, v: number, dmg: number): void => {
  const [s, c] = [Math.sin(yaw), Math.cos(yaw)]
  const y = 0.92 * MIRROR_SCALE
  // (Out of its right arm)
  const [x, z] = [e.x + s * 0.55 - c * 0.24, e.z + c * 0.55 + s * 0.24]
  const d = Math.max(1, Math.hypot(w.player.x - x, w.player.z - z))
  const aim = Math.atan2(e.x + s * d - x, e.z + c * d - z)
  w.fireEnemyShot(e, x, y, z, Math.sin(aim), (EYE_H - 0.45 - y) / d, Math.cos(aim), v, Math.max(1, Math.round(dmg)))
  w.fx.sparks(x, fy(e) + y, z, MIRROR_COLORS.plasma, 5, 4, 0.12)
}

const wobble = (m: MirrorMem): number => (Math.random() - 0.5) * 2 * SHAKY * (1 - m.me.aim) * (1 + Math.max(0, m.edge))

/** His shots in flight: each new one is noted, and answered once if it is going to hit. */
const watchShot = (w: World, e: Enemy, m: MirrorMem, s: Shot): void => {
  let q = m.seen.get(s)
  if (!q || s.life > q.life + 0.05) {
    m.seen.set(s, q = { life: s.life, judged: false })
    m.his.push(s.kind !== 'pellet')
    if (m.his.length > 6) m.his.shift()
  }
  q.life = s.life
  if (q.judged || e.state !== 'engage' || m.answerCd > 0 || m.slideT > 0 || m.guardT > 0) return
  const v2 = s.vx * s.vx + s.vz * s.vz
  if (v2 < 1) return
  const [dx, dz] = [e.x - s.x, e.z - s.z]
  const t = (dx * s.vx + dz * s.vz) / v2
  if (t < 0 || t > SEES_IT) return
  if (Math.hypot(dx - s.vx * t, dz - s.vz * t) > NEAR_MISS) return
  q.judged = true
  if (Math.random() > answers(m)) return
  m.answerCd = ANSWER_CD
  if (Math.random() < Math.max(0.1, Math.min(0.9, m.me.style.slide))) {
    // Across the shot's line, to the side it is running to
    const l = Math.sqrt(v2)
    m.slideT = SLIDE_T
    m.slideX = (s.vz / l) * m.side
    m.slideZ = (-s.vx / l) * m.side
    w.sfx('dash', e.x, e.z)
  } else {
    m.guardT = GUARD_T
    w.sfx('energy', e.x, e.z)
  }
}

/** Round him at his own distance, a beat behind his own steps. */
const move = (w: World, e: Enemy, m: MirrorMem, dt: number, pace: number): void => {
  const p = w.player
  const d = Math.max(0.01, distToPlayer(w, e))
  const [ux, uz] = [(p.x - e.x) / d, (p.z - e.z) / d]
  // His way across the line between them: like a mirror it goes to the same side of the room
  const his = (p.vx ?? 0) * uz - (p.vz ?? 0) * ux
  m.hisT = Math.abs(his) > 1.4 ? m.hisT + dt : 0
  m.sideT -= dt
  if (m.hisT > LAG) {
    m.side = his > 0 ? 1 : -1
    m.sideT = 0.6
  } else if (m.sideT <= 0) {
    // His habit: how often he turns, and which way round he likes to go
    m.side = Math.random() < 0.5 + m.me.style.side * 0.35 ? -1 : 1
    m.sideT = (0.6 + Math.random() * 0.8) / Math.max(0.35, Math.min(1.6, m.me.style.turns + 0.2))
  }
  const want = Math.max(3.5, Math.min(11, m.me.style.dist))
  const off = d - want
  const along = Math.abs(off) < 0.7 ? 0 : Math.max(-1, Math.min(1, off / 1.5))
  const across = m.hisT > LAG ? 1 : 0.35 + 0.65 * m.me.style.strafe
  const [mx, mz] = [ux * along + uz * m.side * across, uz * along - ux * m.side * across]
  const l = Math.max(1, Math.hypot(mx, mz))
  const v = e.def.speed * pace * dt / l
  if (moveBody(w, e, mx * v, mz * v) < 0.35 && m.hisT <= LAG) {
    m.side = -m.side
    m.sideT = 0.9
  }
}

/** Its legs: the way it went this step. */
const stepLegs = (e: Enemy, dt: number): void => {
  const mo = e.mo
  const [dx, dz] = [e.x - e.px, e.z - e.pz]
  const far = Math.hypot(dx, dz)
  const v = Math.min(8, far / Math.max(1e-4, dt))
  mo.speed = ease(mo.speed, v, 12, dt)
  mo.walk = Math.min(1, mo.speed / 4.2)
  if (far > 1e-4) {
    const [s, c] = [Math.sin(e.yaw), Math.cos(e.yaw)]
    mo.fwd = ease(mo.fwd, (dx * s + dz * c) / far, 12, dt)
    mo.side = ease(mo.side, (dx * c - dz * s) / far, 12, dt)
  }
  mo.pstride = mo.stride
  mo.stride += TAU * mo.speed * dt / Math.max(0.3, cycleLen(JOG_GAIT, swingA(JOG_GAIT, Math.max(0.3, mo.walk), mo.side)))
}

const drop = (e: Enemy, m: MirrorMem): void => {
  m.guardT = m.slideT = 0
  if (m.charge) m.charge.root.visible = false
  e.ring.visible = false
}

export const MIRROR_AI: MiniBossBehaviour<MirrorMem> = {
  init: () => ({
    me: { style: { ...STYLE_START }, defence: 0.5, aim: 0.65, counts: { def: 0, n: 0, hit: 0, shots: 0 } },
    attack: '', pose: newMirrorPose(), vel: {}, shots: 0, yaw: 0, side: 1, sideT: 0, hisT: 0, slideT: 0, slideX: 0, slideZ: 0,
    guardT: 0, answerCd: 0, edge: 0, lookT: 0, his: [], seen: new WeakMap(), charge: null, shield: null, drawn: 0
  }),

  dress: (_w, e, m) => ensure(e, m),

  intro(w, e, m, _room, dt) {
    ensure(e, m)
    if (e.st <= dt * 1.5) {
      m.me = recordOf(w)
      w.sfx('vexGlitch', e.x, e.z)
    }
    faceTo(e, w.player.x, w.player.z, 6, dt)
    // Up out of its own dark on the floor
    e.y = -1.75 * Math.max(0, 1 - e.st / 0.8) ** 2
    if (e.st < 0.9 && Math.random() < dt * 40) {
      const a = Math.random() * TAU
      w.fx.emit({ x: e.x + Math.sin(a) * 0.6, y: fy(e) + 0.1, z: e.z + Math.cos(a) * 0.6, vx: 0, vy: 1.6, vz: 0, color: MIRROR_COLORS.smoke, size: 0.5, sizeEnd: 0.05, life: 0.6 })
    }
    stepLegs(e, dt)
    if (e.st < INTRO_T) return false
    e.y = 0
    return true
  },

  fight(w: World, e: Enemy, m: MirrorMem, room: Room, dt: number) {
    m.answerCd -= dt
    m.guardT = Math.max(0, m.guardT - dt)
    m.lookT -= dt
    if (m.lookT <= 0) {
      m.lookT = 0.5
      m.edge = edgeOf(m.me, tally(w))
    }
    const p = w.player
    if (m.slideT > 0) {
      m.slideT -= dt
      const v = SLIDE_V * Math.min(1, m.slideT / 0.12) * dt
      moveBody(w, e, m.slideX * v, m.slideZ * v)
      faceTo(e, p.x, p.z, 5, dt)
    } else if (e.state === 'engage') {
      faceTo(e, p.x, p.z, 8, dt)
      const sees = seesFlux(w, e.x, fy(e), e.z)
      if (sees || !roundabout(w, e, room, null, dt)) move(w, e, m, dt, m.guardT > 0 ? 0.45 : 1)
      e.cd -= dt
      if (e.cd <= 0 && sees && m.guardT <= 0) begin(w, e, m, choose(m))
    } else if (e.state === 'tele') {
      const k = Math.min(1, e.st / e.teleDur)
      teleRing(e, k, false, 0.75)
      if (e.attack === 'burst') {
        faceTo(e, p.x, p.z, 9, dt)
        move(w, e, m, dt, 0.55)
      } else {
        if (k < LOCK_AT) {
          const to = Math.atan2(p.x - e.x, p.z - e.z)
          m.yaw += Math.max(-3.2 * dt, Math.min(3.2 * dt, angDiff(to, m.yaw)))
        }
        faceTo(e, e.x + Math.sin(m.yaw) * 4, e.z + Math.cos(m.yaw) * 4, 14, dt)
        const [s, c] = [Math.sin(m.yaw), Math.cos(m.yaw)]
        w.markers.aim(e, e.x + s * 0.6, e.z + c * 0.6, m.yaw, k, { kind: 'block', half: LANE_HALF, long: Math.max(1, runIn(room, e.x, e.z, s, c, LANE, 0) - 0.6) })
      }
      if (e.st < e.teleDur) return stepLegs(e, dt)
      e.state = 'act'
      e.st = 0
      e.ring.visible = false
    } else if (e.state === 'act') {
      if (e.attack === 'burst') {
        faceTo(e, p.x, p.z, 6, dt)
        while (m.shots < BURST_N && e.st >= m.shots * BURST_GAP) {
          m.shots++
          m.pose.recoil = 1
          fire(w, e, Math.atan2(p.x - e.x, p.z - e.z) + wobble(m), BURST_V, e.dmg * 0.5)
          w.sfx('enemyShot', e.x, e.z)
        }
      } else if (!m.shots) {
        m.shots = 1
        m.pose.recoil = 1.6
        fire(w, e, m.yaw, CHARGE_V, e.dmg * 1.3)
        w.sfx('chargeShot', e.x, e.z)
        w.shake(0.12)
      }
      if (e.st > (e.attack === 'burst' ? BURST_N * BURST_GAP : 0.25)) {
        e.state = 'recover'
        e.st = 0
      }
    } else if (e.state === 'recover' && e.st > RECOVER[m.attack || 'burst'] * (1 + Math.max(0, m.edge) * 0.8)) {
      e.state = 'engage'
      e.st = 0
      // As quick on the trigger as he is, slower once he has its measure
      const rate = Math.max(0.75, Math.min(1.25, 1.35 - m.me.style.rate * 0.22))
      e.cd = e.def.cooldown * rate * (1 + Math.max(0, m.edge) * 0.9) * (0.85 + Math.random() * 0.3)
    }
    stepLegs(e, dt)
  },

  dying(_w, e, m, dt) {
    drop(e, m)
    stepLegs(e, dt)
  },

  pose(e, m, time) {
    const dt = Math.min(0.05, Math.max(0, time - m.drawn))
    m.drawn = time
    const q = m.pose
    const tele = e.state === 'tele'
    const k = tele ? Math.min(1, e.st / e.teleDur) : 0
    const act = tele || e.state === 'act'
    q.aim = sprung(q.aim, m.vel, 'aim', act ? 1 : e.state === 'recover' ? 0.35 : 0, 16, dt)
    q.charge = ease(q.charge, tele && e.attack === 'charged' ? 0.35 + 0.65 * k : 0, 14, dt)
    q.recoil = Math.max(0, q.recoil - dt * 5.5)
    q.guard = ease(q.guard, m.guardT > 0 ? 1 : 0, 20, dt)
    q.slide = ease(q.slide, m.slideT > 0.08 ? 1 : 0, 18, dt)
    q.crouch = ease(q.crouch, e.state === 'stun' ? 0.8 : e.state === 'dead' ? 1 : e.state === 'alert' && e.st > 0.8 && e.st < 1.1 ? 0.7 : 0, 12, dt)
    e.mo.phase = e.mo.stride
    poseMirrorShade(e.rig, q, e.mo, time)
    const on = e.root.visible && !e.offstage
    if (m.charge) {
      if (tele && on) {
        // (Up, and bigger, for the big one)
        const big = e.attack === 'charged'
        m.charge.pose({ level: big && k > 0.6 ? 2 : 1, toL1: Math.min(1, k * 3), toL2: big ? Math.min(1, k / 0.6) : 0, toL3: 0, perfect: false, late: false }, dt, big ? 2.1 : 1.1)
        // (Its body is set on its floor after this)
        mirrorMuzzle(e.rig, m.charge.root.position).y += fy(e)
        m.charge.root.rotation.y = e.yaw
      } else m.charge.root.visible = false
    }
    if (m.shield) {
      m.shield.root.position.set(e.root.position.x + Math.sin(e.yaw) * 0.5, e.root.position.y + fy(e) + 0.95, e.root.position.z + Math.cos(e.yaw) * 0.5)
      m.shield.root.rotation.y = e.yaw + Math.PI
      m.shield.update(dt, on && m.guardT > 0 && e.state !== 'dead', 1, time)
    }
  },

  clear: (_w, e, m) => drop(e, m),

  guarded(e, m, fromX, fromZ) {
    if (m.guardT <= 0 || e.state !== 'engage') return false
    const on = Math.abs(angDiff(Math.atan2(fromX - e.x, fromZ - e.z), e.yaw)) < 1.2
    if (on) m.shield?.impact('block')
    return on
  },

  shot(w, e, m, s) {
    watchShot(w, e, m, s)
    return m.slideT > SLIDE_T - SLIDE_FREE ? 'pass' : undefined
  }
}

export const MIRROR_SHADE: MiniBossSpec<MirrorMem> = {
  id: 'mirrorShade',
  sector: 'fortress',
  nameKey: 'miniboss.mirrorShade',
  reach: { burst: ANYWHERE, charged: ANYWHERE },
  def: {
    kind: 'miniboss', hp: 300, dmg: 17, speed: 4.3, radius: 0.5, hitR: 0.68, aimY: 0.95, fly: 0,
    aggro: 30, range: [4, 9], xp: 150, bolts: [20, 32], cooldown: 1.15, tele: BURST_TELE, unblockable: false, armor: 1,
    weak: { part: 'head', up: 1.22 * MIRROR_SCALE, fwd: 0.04, side: 0, r: 0.27 },
    color: MIRROR_COLORS.plasma
  },
  build: buildMirrorShade,
  behaviour: MIRROR_AI
}

