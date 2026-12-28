import type { Enemy, World } from './world'
import { hasLineOfSight, isSolidAt } from '../world/nav'
import { HARMLESS } from './rush'
import { PLAYER_R } from './constants'
import { PlayStyle } from './playStyle'
import { BAND_EXPERT, LEAD_ABOVE, LEARN_ABOVE, SKILL_START, SkillMeter, WARN_LEAST, bandMul, bossWarnMul, leadShare, learns, mobPauseMul, pauseMul, speedMul, warnMul, type Answer } from './skill'

/**
 * ─── What the machines know about the player ─────────────────────────────────
 *
 * The live skill score (`skill.ts`) and what follows from it, one object a
 * mission (`World.foresight`):
 *
 *  - it feeds the score: which attacks were really going to hit him and what he
 *    made of them, which aimed shots struck;
 *  - it sets every machine's and boss's **pace** (`tune`): the pause between its
 *    attacks and its walking speed, on a copy of its own numbers (`Enemy.pace`);
 *    ordinary machines give a player in trouble much longer breaks than bosses do;
 *  - above 60 it says **where he is going** (`aimAt`, `aimYaw`), so leaps, lobs,
 *    marks, rushes and shots go there and not to where he stood;
 *  - above 80 bosses and mini-bosses keep a shorter distance (`closer`), and hurry
 *    after him when he is out of it (`hurry`), and step in as they wind up (`stepIn`);
 *  - it cuts the **warning** short: a mini-boss's, and from 50 on a boss's (`warned`);
 *  - above 80 it has **learned his ways**: to which side he gets away from an
 *    attack, how early before the blow he slides, and which of a boss's attacks he
 *    handles worst. Marks go to his usual side, wind-ups change their length,
 *    bosses pick what works.
 *
 * What a mark says stays true: it lies where the blow lands from the moment it
 * appears, and a ring still closes on the strike. A world without it (tests, the
 * balance sim) plays exactly as built.
 */

/** His way is looked at over this long (s), and never led further than this (s, m). */
const VEL_S = 0.22
const LEAD_S = 1.1
const LEAD_M = 4.2
/** A step further than this is a teleport (m). */
const JUMP = 2.5
/** One answer to a machine's attack per this long (s): a burst of three is one dodge. */
const ONCE = 0.6
/** A contact this fresh means the attack was not dodged (s). */
const FRESH = 0.45
/** His habits: what one more move leaves of the older ones, how many it takes, and
 *  how much of them must go one way before it counts as a habit. */
const FORGET = 0.88
const HABIT_MIN = 4
const HABIT_SHARE = 0.5
/** A move away shorter than this is none (m). */
const STAYED = 0.7
/** How he moved is read this long after the wind-up's end (s). */
const SETTLE = 0.45
/** Machines go for his usual side this often, else for where he is going. */
const HABIT_USE = 0.65
/** Wind-ups of a machine that has learned his timing: at least, at most. */
const HOLD = [0.92, 1.28] as const
/** Machines this near count as fighting him (m). */
const NEAR = 22
/** One this near he ought to turn to (m); it is before his sights within this angle
 *  (its cosine, 30°), or right on top of him (m). Since the last attack: this long (s). */
const TURN_NEAR = 16
const SIGHTS = 0.866
const ON_TOP = 2
const AFTER_HIM = 2
/** Blows without a mark on the floor: dodged when he stood in reach (m) as they were wound up. */
const BLOWS: ReadonlySet<string> = new Set(['combo', 'slash', 'slam'])
const BLOW_REACH = 3.4
/** Wind-ups whose mark on the floor already counts down: their length stays. */
const MARKED: ReadonlySet<string> = new Set(['leap', 'stomp', 'lob', 'erupt', 'ram', 'dash', 'lock', 'slam', 'lobFallback'])

type Side = 'left' | 'right' | 'away' | 'in' | 'stay'
interface Habit { w: number; side: number; back: number }
interface Watched { state: string; attack: string; t0: number; x: number; z: number; near: boolean; due: number; hurt: boolean; answered: number }

/** What it reads of the mission. */
export interface ForesightWorld {
  time: number
  player: { x: number; z: number; yaw?: number }
  combat: { hp: number; maxHp: number; dead: boolean; slideT: number; iframes: number }
  enemies: Enemy[]
}

const angDiff = (a: number, b: number): number => {
  const d = (a - b) % (Math.PI * 2)
  return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d
}

export interface Spot { x: number; z: number }
const _spot: Spot = { x: 0, z: 0 }

export class Foresight {
  readonly meter: SkillMeter
  /** In which way he fights (his Shade in the Fortress takes after him). */
  readonly style: PlayStyle
  /** The mission with the lessons: a lesson's machine must aim at him, so nobody
   *  leads, learns or closes in there. Pauses and speeds follow him all the same. */
  private readonly lessons: boolean
  /** …and he has never finished it: that goes for its boss too. */
  private readonly first: boolean
  private vx = 0
  private vz = 0
  private lastX = NaN
  private lastZ = NaN
  private hp = -1
  /** When a machine last wound up or struck at him. */
  private hotAt = -9
  private wasDead = false
  private slid = false
  private slidAt = -9
  private now = 0
  private contactAt = -9
  private tuned = NaN
  private readonly seen = new WeakMap<Enemy, Watched>()
  private readonly habits: Record<Side, Habit>
  /** Share of a wind-up gone as he slides: its mean and spread, and how many were seen. */
  private readonly timing = { n: 0, mean: 0, dev: 1 }
  /** A boss's attacks: how he fared (0 dodged … 1 hit) and how often it came. */
  private readonly fared = new Map<string, { n: number; bad: number }>()

  constructor(saved?: unknown, opts: { lessons?: boolean; first?: boolean; style?: unknown } = {}) {
    this.meter = new SkillMeter(saved)
    this.style = new PlayStyle(opts.style)
    this.lessons = !!opts.lessons
    this.first = !!opts.first
    const none = (): Habit => ({ w: 0, side: 0, back: 0 })
    this.habits = { left: none(), right: none(), away: none(), in: none(), stay: none() }
  }

  /** The score the machines go by. */
  get skill(): number {
    return this.meter.score
  }

  /** Bosses (or the machines) may aim ahead, learn his ways and close in here. */
  private reads(boss: boolean): boolean {
    return !this.lessons || (boss && !this.first)
  }

  get learned(): boolean {
    return learns(this.skill)
  }

  /** For the fight log (`dev/fightLog.ts`): what a boss (or a machine) does with it now. */
  knows(boss: boolean): { leads: boolean; learns: boolean } {
    const r = this.reads(boss)
    return { leads: r && leadShare(this.skill) > 0, learns: r && this.learned }
  }

  // ─── Pace ──────────────────────────────────────────────────────────────────

  /** `e`'s pause and walking speed at the score of now. */
  private tune(e: Enemy, pause: number, speed: number, band: number): void {
    if (!e.pace) {
      if (pause === 1 && speed === 1) return
      // A copy: the numbers of its kind are everybody's.
      e.pace = { speed: e.def.speed, cooldown: e.def.cooldown, pause: 1, band: 1 }
      e.def = { ...e.def }
    }
    e.pace.pause = pause
    e.pace.band = e.boss || e.challenge || e.kind === 'echo' ? band : 1
    e.def.speed = e.pace.speed * speed
    e.def.cooldown = e.pace.cooldown * pause
  }

  /** How long a mini-boss winds up, where it is `s` as built. */
  warn(s: number): number {
    return this.lessons ? s : Math.max(Math.min(s, WARN_LEAST), s * warnMul(this.skill))
  }

  /** …and a boss. */
  warnBoss(s: number): number {
    return this.reads(true) ? Math.max(Math.min(s, WARN_LEAST), s * bossWarnMul(this.skill)) : s
  }

  // ─── What he does ──────────────────────────────────────────────────────────

  /** One step of the world. `playing`: he is in control. */
  step(w: ForesightWorld, dt: number, playing: boolean): void {
    this.now = w.time
    const p = w.player
    const dx = p.x - this.lastX
    const dz = p.z - this.lastZ
    this.lastX = p.x
    this.lastZ = p.z
    if (!(Math.hypot(dx, dz) < JUMP) || dt <= 0) this.vx = this.vz = 0
    else {
      const k = Math.min(1, dt / VEL_S)
      this.vx += (dx / dt - this.vx) * k
      this.vz += (dz / dt - this.vz) * k
    }
    const c = w.combat
    const lost = this.hp < 0 ? 0 : Math.max(0, this.hp - Math.max(0, c.hp)) / Math.max(1, c.maxHp)
    this.hp = Math.max(0, c.hp)
    if (c.dead && !this.wasDead && playing) this.meter.down()
    this.wasDead = c.dead
    const slides = c.slideT > 0 && !this.slid
    this.slid = c.slideT > 0
    if (this.slid) this.slidAt = this.now
    if (!playing || c.dead) return

    const score = Math.round(this.skill)
    const fresh = score !== this.tuned
    this.tuned = score
    const pause = pauseMul(score)
    const mob = mobPauseMul(score)
    const speed = speedMul(score)
    const band = this.reads(true) ? bandMul(score) : 1
    let fought = false
    // (Ahead of him is (−sin, −cos) of his yaw)
    const sin = Math.sin(p.yaw ?? 0)
    const cos = Math.cos(p.yaw ?? 0)
    let faced = false
    let near: Enemy | null = null
    let nd = NEAR
    for (const e of w.enemies) {
      if (e.state === 'dead') continue
      // (A Twin Master is an 'echo' before it has its memory)
      const own = e.boss || e.mini || e.challenge || e.kind === 'echo' ? pause : mob
      if (fresh || !!e.pace !== (score !== SKILL_START) || (e.pace && e.pace.pause !== own)) this.tune(e, own, speed, band)
      if (!e.awake || e.offstage || e.dormant || e.harmless || e.prey) continue
      const d = Math.hypot(p.x - e.x, p.z - e.z)
      if (d < nd) { nd = d; near = e }
      if (d < NEAR && (e.state === 'tele' || e.state === 'act')) {
        fought = true
        if (d < TURN_NEAR) this.hotAt = this.now
      }
      if (d < ON_TOP || (d < TURN_NEAR && (p.x - e.x) * sin + (p.z - e.z) * cos > d * SIGHTS)) faced = true
      this.watch(e, p, d, slides)
    }
    if (fought || lost > 0) this.meter.fought(dt, lost)
    // (To his right as he faces it)
    if (near && this.now - this.hotAt < AFTER_HIM) this.style.fought(dt, nd, (this.vz * (near.x - p.x) - this.vx * (near.z - p.z)) / Math.max(0.1, nd))
    if (p.yaw !== undefined && this.now - this.hotAt < AFTER_HIM) this.meter.facing(dt, faced)
  }

  private of(e: Enemy): Watched {
    let s = this.seen.get(e)
    if (!s) this.seen.set(e, s = { state: '', attack: '', t0: 0, x: 0, z: 0, near: false, due: -1, hurt: false, answered: -9 })
    return s
  }

  /** One machine's attack from its wind-up to a beat after its blow. */
  private watch(e: Enemy, p: Spot, d: number, slides: boolean): void {
    const s = this.of(e)
    const winding = e.state === 'tele' && !HARMLESS.has(e.attack)
    if (winding && (s.state !== 'tele' || s.attack !== e.attack || e.st < 0.02)) {
      s.t0 = this.now
      s.x = p.x
      s.z = p.z
      s.near = d < BLOW_REACH && BLOWS.has(e.attack)
      s.due = d < NEAR ? this.now + e.teleDur + SETTLE : -1
      s.hurt = false
      // The enemy's own length (a mark's or a boss's is settled where it is laid)
      if (!e.boss && !e.challenge && !MARKED.has(e.attack) && this.reads(false) && this.learned) e.teleDur *= this.hold()
    }
    if (slides && winding && d < NEAR) this.slideAt(e.st / Math.max(0.1, e.teleDur))
    // A blow he stood in reach of came to nothing
    if (s.near && s.state === 'act' && e.state !== 'act') {
      s.near = false
      if (e.state !== 'stun') this.dodged(e)
    }
    if (s.due >= 0 && this.now >= s.due) {
      this.habit(e, s, p)
      if (e.boss) this.fare(s.attack || e.attack, s.hurt)
      s.due = -1
    }
    s.state = e.state
    if (winding) s.attack = e.attack
  }

  /** The way he took out of `e`'s attack: to its left or right, away from it or in. */
  private habit(e: Enemy, s: Watched, p: Spot): void {
    const l = Math.hypot(s.x - e.x, s.z - e.z) || 1
    const ux = (s.x - e.x) / l
    const uz = (s.z - e.z) / l
    const mx = p.x - s.x
    const mz = p.z - s.z
    const back = mx * ux + mz * uz
    const side = mx * uz - mz * ux
    const t = Math.max(0.3, this.now - s.t0)
    const which: Side = Math.hypot(mx, mz) < STAYED ? 'stay' : Math.abs(side) >= Math.abs(back) ? (side > 0 ? 'right' : 'left') : back > 0 ? 'away' : 'in'
    for (const h of Object.values(this.habits)) h.w *= FORGET
    const h = this.habits[which]
    h.w += 1
    h.side += (side / t - h.side) / h.w
    h.back += (back / t - h.back) / h.w
  }

  /** His usual way out of an attack, if he has one (m/s to its right, and away from it). */
  usual(): { which: Side; side: number; back: number } | null {
    let sum = 0
    let best: Side = 'stay'
    for (const k of Object.keys(this.habits) as Side[]) {
      sum += this.habits[k].w
      if (this.habits[k].w > this.habits[best].w) best = k
    }
    const h = this.habits[best]
    return sum >= HABIT_MIN && h.w / sum >= HABIT_SHARE ? { which: best, side: h.side, back: h.back } : null
  }

  private slideAt(k: number): void {
    const t = this.timing
    t.n++
    const a = Math.max(0.15, 1 / t.n)
    t.dev += (Math.abs(k - t.mean) - t.dev) * a
    t.mean += (k - t.mean) * a
  }

  /** A wind-up's length for one who slides at the same beat every time (×). */
  hold(): number {
    if (!this.reads(true) || !this.learned || this.timing.n < HABIT_MIN || this.timing.dev > 0.22) return 1
    return HOLD[0] + Math.random() * (HOLD[1] - HOLD[0])
  }

  private fare(attack: string, hurt: boolean): void {
    const f = this.fared.get(attack) ?? { n: 0, bad: 0 }
    f.n++
    f.bad += ((hurt ? 1 : 0) - f.bad) * Math.max(0.25, 1 / f.n)
    this.fared.set(attack, f)
  }

  /** Which of a boss's attacks comes next: any, or rather what he handles worst. */
  pick(pool: readonly string[]): string {
    const roll = Math.random()
    if (!this.reads(true) || !this.learned) return pool[Math.floor(roll * pool.length)]!
    const weight = (a: string): number => {
      const f = this.fared.get(a)
      return !f ? 1 : 0.6 + 1.8 * f.bad
    }
    let at = roll * pool.reduce((s, a) => s + weight(a), 0)
    for (const a of pool) if ((at -= weight(a)) <= 0) return a
    return pool[pool.length - 1]!
  }

  // ─── What became of an attack ──────────────────────────────────────────────

  /** `Mission.hitPlayer`'s verdict. `slidThrough`: a miss only because he was sliding. */
  answer(r: 'hit' | 'block' | 'parry' | 'miss', by: Enemy | null, slidThrough: boolean): void {
    if (!by || by.harmless) return
    if (r === 'miss') {
      if (slidThrough) this.dodged(by)
      return
    }
    this.contactAt = this.now
    const s = this.of(by)
    s.near = false
    if (r === 'hit') s.hurt = true
    this.note(by, r)
  }

  /** An attack of `by` that was going to hit him went past. */
  dodged(by: Enemy | null): void {
    if (!by || by.harmless || by.prey || this.now - this.contactAt < FRESH) return
    this.note(by, 'dodge')
  }

  private note(by: Enemy, a: Answer): void {
    const s = this.of(by)
    if (this.now - s.answered < ONCE) return
    s.answered = this.now
    this.meter.attack(a)
    if (a === 'block' || a === 'parry') this.style.defended(false)
    else if (a === 'dodge' && this.now - this.slidAt < 1) this.style.defended(true)
  }

  // ─── Where to aim ──────────────────────────────────────────────────────────

  /**
   * Where he will be `after` s from now, as far as `e` can tell: in sight of
   * where he stands, on floor. `steady`: asked every tick (a lane that follows
   * him), so without the habits, which are a fresh guess each time.
   */
  spot(w: World, e: Enemy, after: number, steady: boolean): Spot {
    const p = w.player
    const share = leadShare(this.skill)
    if (share <= 0 || !this.reads(!!e.boss)) return p
    const t = Math.min(LEAD_S, Math.max(0, after))
    let mx = this.vx * share
    let mz = this.vz * share
    if (!steady && this.learned) {
      const u = this.usual()
      if (u && Math.random() < HABIT_USE) {
        const l = Math.hypot(p.x - e.x, p.z - e.z) || 1
        const ux = (p.x - e.x) / l
        const uz = (p.z - e.z) / l
        mx = ux * u.back + uz * u.side
        mz = uz * u.back - ux * u.side
      }
    }
    const far = Math.hypot(mx, mz) * t
    if (far < 0.05) return p
    const k = Math.min(1, LEAD_M / far) * t
    // Not into a wall or past one: he will not be there either
    for (let f = 1; f > 0.05; f -= 0.2) {
      const x = p.x + mx * k * f
      const z = p.z + mz * k * f
      if (isSolidAt(w.nav, x, z) || !hasLineOfSight(w.nav, p.x, p.z, x, z)) continue
      _spot.x = x
      _spot.z = z
      return _spot
    }
    return p
  }

  /** For the readout. */
  describe(): string {
    const s = this.skill
    const reads = this.reads(true)
    const less = reads ? bossWarnMul(s) : 1
    const pace = `skill ${Math.round(s)} · pause ×${pauseMul(s).toFixed(2)}${mobPauseMul(s) > pauseMul(s) ? ` (machines ×${mobPauseMul(s).toFixed(2)})` : ''} · speed ×${speedMul(s).toFixed(2)}${less < 1 ? ` · boss warning ×${less.toFixed(2)}` : ''}`
    if (!reads) return s > LEAD_ABOVE ? `${pace} · first mission: no leading` : pace
    const u = this.learned ? this.usual() : null
    return `${pace}${bandMul(s) < 1 ? ` · distance ×${bandMul(s).toFixed(2)}` : ''}${leadShare(s) > 0 ? ' · leads' : ''}${s > LEARN_ABOVE ? ` · learns${u ? ` (${u.which})` : ''}` : ''}`
  }
}

/** Where `e` aims an attack that strikes `after` s from now (at him, unless the
 *  player is good). The spot is a scratch: read it at once. */
export const aimAt = (w: World, e: Enemy, after: number, steady = false): Spot =>
  !w.foresight || e.prey ? w.player : w.foresight.spot(w, e, after, steady)

/** The bearing of a shot (or a rush) at `speed` m/s from (x, z). */
export const aimYaw = (w: World, e: Enemy, speed: number, x = e.x, z = e.z, steady = false): number => {
  const p = w.player
  const straight = Math.atan2(p.x - x, p.z - z)
  if (!w.foresight || e.prey) return straight
  const at = aimAt(w, e, Math.max(0, Math.hypot(p.x - x, p.z - z) - PLAYER_R) / Math.max(0.5, speed), steady)
  // Up close his way past it swings the bearing round: at most a good step ahead
  const off = angDiff(Math.atan2(at.x - x, at.z - z), straight)
  return straight + Math.max(-0.6, Math.min(0.6, off))
}

/** A boss's or challenge mini-boss's wind-up of `s` s for this player. */
export const warned = (w: World, e: Enemy, s: number): number =>
  !w.foresight || e.prey ? s : e.challenge ? w.foresight.warn(s) : e.boss || e.kind === 'echo' ? w.foresight.warnBoss(s) : s

/** The share of its distance to him a boss or mini-boss keeps. */
export const closer = (e: Enemy): number => e.pace?.band ?? 1

/** An expert's boss that has fallen behind hurries after him: this much faster,
 *  all of it this far (m) out of its band, and never quicker than this (m/s): a slide still gets away. */
export const RUSH = 1.6
export const RUSH_OVER = 1.5
export const RUSH_TOP = 6
/** Its speed `v` on the way in, `d` from him where it wants to be `far` at most. */
export const hurry = (e: Enemy, v: number, d: number, far: number): number => {
  const share = (1 - closer(e)) / (1 - BAND_EXPERT)
  if (share <= 0 || d <= far) return v
  return Math.max(v, Math.min(RUSH_TOP, v * (1 + (RUSH - 1) * share * Math.min(1, (d - far) / RUSH_OVER))))
}

/** An expert's boss comes a step nearer in this first share of its wind-up; then it stands and strikes. */
export const STEP_SHARE = 0.6
/** …up to this far inside the distance it keeps as it walks (m). */
export const STEP_PAST = 1
/** How fast (m/s; 0: it stays), from its walking speed `v`, `d` from him where it goes no nearer than `near`. */
export const stepIn = (e: Enemy, v: number, d: number, near: number): number => {
  const share = (1 - closer(e)) / (1 - BAND_EXPERT)
  const k = e.st / Math.max(0.1, e.teleDur)
  if (share <= 0 || e.state !== 'tele' || e.prey || k >= STEP_SHARE || d <= near) return 0
  return Math.min(RUSH_TOP, v * RUSH) * share * Math.min(1, k * 8, (STEP_SHARE - k) * 8, (d - near) * 3)
}

/** What a pause of its own (not its `def.cooldown`) is multiplied by. */
export const rest = (e: Enemy): number => e.pace?.pause ?? 1
