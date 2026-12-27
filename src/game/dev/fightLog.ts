import type { Enemy } from '../sim/world'
import type { PlayerStats } from '../sim/stats'
import { CHARGE_L2, PERFECT_DELAY, chargeMul } from '../sim/stats'
import { HARMLESS } from '../sim/rush'
import { hud } from '../state/hud'
import { flow } from '../flow'
import { profile } from '../state/profile'
import { botHook } from '../bot/hook'
import { fightHook, type FightSink } from './hook'
import type { FightRow } from './fightRow'
import { keepFight, sendFights } from './fightFile'

declare const APP_VERSION: string

/**
 * DEV ONLY: how each boss fight is played, one row a fight, sent to the dev
 * server (`tools/fights/plugin.mjs`), which appends it to
 * `tests/boss-fights.csv` for `/fight-analysis`.
 *
 * A fight runs from the moment the boss can be hurt (its entrance over) till
 * it falls. Its clock is the world's own: menus, freeze-frames and the time
 * Flux lies knocked out do not count. A knock-out does not end it while the
 * boss keeps the damage done; a boss whole again is a new fight.
 */

/** What the log reads of a mission. */
export interface FightWorld {
  setup: { sector: string; enemyLevel: number; tutorial?: boolean }
  boss: Enemy | null
  enemies: Enemy[]
  combat: { hp: number; maxHp: number; dead: boolean; iframes: number }
  stats: PlayerStats
  input: { device: string }
  finale: { state: string; parts: Array<{ hp: number; max: number }> } | null
}

/** After its strike an attack may still land (a wave, a shot in the air) for this long (s). */
export const ATTACK_TAIL = 1.5
/** From the giant's release to the last of it. */
const GIANT_TAIL = 2.5
/** Between two shots of a player who wastes no time (s, on top of the charge). */
const SHOT_GAP = 0.3

type Outcome = 'dodged' | 'block' | 'parry' | 'hit'
const RANK: Record<Outcome, number> = { dodged: 0, parry: 1, block: 2, hit: 3 }

interface Fight {
  row: FightRow
  foes: Enemy[]
  giant: FightWorld['finale']
  hp: number
  max: number
  ally: number
  flux: number
  was: string[]
  open: { t: number; ends: number; out: Outcome } | null
  dead: boolean
}

const alive = (e: Enemy): boolean => e.state !== 'dead'
const fights = (e: Enemy): boolean => alive(e) && e.awake && !e.offstage && e.state !== 'idle' && e.state !== 'alert'
const round = (n: number, d = 1): number => Math.round(n * 10 ** d) / 10 ** d

/** Local time with its offset: 2026-12-27T16:05:12+01:00. */
export const localIso = (d: Date): string => {
  const p = (n: number): string => String(Math.abs(n)).padStart(2, '0')
  const off = -d.getTimezoneOffset()
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}${off < 0 ? '-' : '+'}${p(Math.trunc(off / 60))}:${p(off % 60)}`
}

/** A steady stream of perfect full charges with this gear, per second. */
export const possibleDps = (s: PlayerStats): number =>
  s.busterDmg * s.chargeDmgMul * chargeMul(2, true, false, s.critMul) / (CHARGE_L2 * s.chargeTimeMul + PERFECT_DELAY + SHOT_GAP)

export class FightLog implements FightSink {
  private f: Fight | null = null
  private of: FightWorld | null = null

  constructor(private readonly save: (row: FightRow) => void, private readonly now: () => Date = () => new Date()) {}

  /** The fight that is on in `m`, if any: whom, and under what name. */
  private find(m: FightWorld): Pick<Fight, 'foes' | 'giant'> & { id: string; kind: FightRow['kind'] } | null {
    if (m.finale?.state === 'fight') return { id: 'grandMaster', kind: 'boss', foes: [], giant: m.finale }
    if (m.boss && fights(m.boss)) return { id: m.boss.bossId ?? 'boss', kind: 'boss', foes: [m.boss], giant: null }
    const twin = m.enemies.find(e => e.kind === 'echo' && fights(e))
    if (twin) return { id: 'twinMasters', kind: 'mini-boss', foes: m.enemies.filter(e => e.kind === 'echo' && e.room === twin.room && alive(e)), giant: null }
    // (The tutorial's Steel Hound is the Crimson's fight, a show.)
    const mini = m.setup.tutorial ? undefined : m.enemies.find(e => e.challenge && fights(e))
    if (mini) return { id: mini.gate ? `${mini.challenge!.spec.id} (gate)` : mini.challenge!.spec.id, kind: 'mini-boss', foes: [mini], giant: null }
    return null
  }

  private hpOf(f: Pick<Fight, 'foes' | 'giant'>): number {
    return f.giant ? f.giant.parts.reduce((s, p) => s + Math.max(0, p.hp), 0) : f.foes.reduce((s, e) => s + (alive(e) ? Math.max(0, e.hp) : 0), 0)
  }

  private begin(m: FightWorld): void {
    const who = this.find(m)
    if (!who) return
    const hp = this.hpOf(who)
    const max = who.giant ? who.giant.parts.reduce((s, p) => s + p.max, 0) : who.foes.reduce((s, e) => s + e.maxHp, 0)
    if (hp <= 0 || max <= 0) return
    this.of = m
    this.f = {
      foes: who.foes, giant: who.giant, hp, max, ally: 0, flux: m.combat.hp, was: who.foes.map(e => e.state), open: null, dead: false,
      row: {
        started_at: localIso(this.now()), boss: who.id, kind: who.kind, sector: m.setup.sector, level: m.setup.enemyLevel, result: 'left', duration_s: 0,
        dodges: 0, blocks: 0, parries: 0, dps: 0, perfect_shots: 0, charged_shots: 0, quick_shots: 0, specials: 0, slides: 0, hits_taken: 0,
        damage_dealt: 0, damage_taken: 0, attacks_blocked: 0, attacks_parried: 0, attacks_hit: 0, downs: 0, gels: 0,
        boss_max_hp: Math.round(max), boss_hp_start: round(hp / max, 3), boss_hp_end: 0, player_level: profile.level, player_max_hp: m.combat.maxHp,
        possible_dps: round(possibleDps(m.stats)), device: m.input.device, cheats: 'no', version: APP_VERSION
      }
    }
  }

  step(mission: unknown, dt: number): void {
    const m = mission as FightWorld
    if (botHook.driver) { this.f = null; return }
    if (this.f && this.of !== m) this.close('left')
    if (!this.f) {
      if (hud.phase === 'play') this.begin(m)
      return
    }
    const f = this.f
    const r = f.row
    // What it lost since the last step
    const raw = f.giant ? this.hpOf(f) : f.foes.reduce((s, e) => s + (alive(e) ? e.hp : Math.min(0, e.hp)), 0)
    const hp = this.hpOf(f)
    // Whole again (the Grand Master, after a knock-out): that fight was lost.
    if (hp >= f.max * 0.999 && f.hp < f.max * 0.95) { this.close('lost'); return }
    // Only a cheat takes several health bars at one blow, or hours of i-frames
    if (f.hp - raw > f.max * 2 || m.combat.iframes > 60) r.cheats = 'yes'
    r.damage_dealt += Math.max(0, f.hp - hp - f.ally)
    f.ally = 0
    f.hp = hp
    r.damage_taken += Math.max(0, f.flux - Math.max(0, m.combat.hp))
    f.flux = Math.max(0, m.combat.hp)
    if (m.combat.dead && !f.dead) r.downs++
    f.dead = m.combat.dead
    if (hud.phase === 'play' && !flow.modal && !m.combat.dead) r.duration_s += dt
    this.watch(f, dt)
    const won = f.giant ? f.giant.state !== 'fight' : f.foes.every(e => !alive(e))
    if (won) this.close('won')
  }

  /** Its attacks: one opens as its wind-up turns into the strike. */
  private watch(f: Fight, dt: number): void {
    const o = f.open
    f.foes.forEach((e, i) => {
      if (e.state === 'act' && f.was[i] === 'tele' && !HARMLESS.has(e.attack)) this.openAttack(Infinity)
      // The strike is over: its tail
      else if (f.open && e.state !== 'act' && f.was[i] === 'act' && f.open.ends === Infinity) f.open.ends = f.open.t + ATTACK_TAIL
      f.was[i] = e.state
    })
    if (o && f.open === o) {
      o.t += dt
      if (o.t >= o.ends) this.shutAttack()
    }
  }

  private openAttack(ends: number): void {
    if (!this.f) return
    this.shutAttack()
    this.f.open = { t: 0, ends, out: 'dodged' }
  }

  private shutAttack(): void {
    const f = this.f
    if (!f?.open) return
    const o = f.open.out
    if (o === 'hit') f.row.attacks_hit++
    else if (o === 'block') f.row.attacks_blocked++
    else if (o === 'parry') f.row.attacks_parried++
    else f.row.dodges++
    f.open = null
  }

  attack(): void {
    if (this.f?.giant) this.openAttack(GIANT_TAIL)
  }

  hit(result: 'hit' | 'block' | 'parry' | 'miss', by: unknown): void {
    const f = this.f
    if (!f || result === 'miss') return
    if (result === 'hit') f.row.hits_taken++
    else if (result === 'block') f.row.blocks++
    else f.row.parries++
    // The boss's own, or what it left burning (no machine behind it)
    if (f.open && (!by || f.giant || f.foes.includes(by as Enemy)) && RANK[result] > RANK[f.open.out]) f.open.out = result
  }

  shot(kind: 'quick' | 'charged' | 'perfect' | 'special'): void {
    const r = this.f?.row
    if (!r) return
    if (kind === 'quick') r.quick_shots++
    else if (kind === 'charged') r.charged_shots++
    else if (kind === 'perfect') r.perfect_shots++
    else r.specials++
  }

  slide(): void { if (this.f) this.f.row.slides++ }
  gel(): void { if (this.f) this.f.row.gels++ }
  ally(foe: unknown, hp: number): void { if (this.f?.foes.includes(foe as Enemy)) this.f.ally += hp }

  end(mission: unknown): void {
    if (this.f && this.of && this.of === mission) this.close(this.of.combat.dead ? 'lost' : 'left')
  }

  /** The page goes: whatever is on is written down. */
  leave(): void { if (this.of) this.end(this.of) }

  private close(result: FightRow['result']): void {
    const f = this.f!
    // An attack cut short by the fall itself touched nobody and dodged nothing.
    if (f.open && f.open.out !== 'dodged') this.shutAttack()
    this.f = null
    this.of = null
    const r = f.row
    r.result = result
    r.dps = round(r.duration_s > 0 ? r.damage_dealt / r.duration_s : 0)
    r.duration_s = round(r.duration_s)
    r.damage_dealt = Math.round(r.damage_dealt)
    r.damage_taken = Math.round(r.damage_taken)
    r.boss_hp_end = result === 'won' ? 0 : round(f.hp / f.max, 3)
    // Walked in and out: no fight.
    if (r.duration_s < 1) return
    this.save(r)
  }
}

/** Only fights played by hand: no test browser, no bot. */
export const playedByHand = (): boolean =>
  localStorage.getItem('dev:fightTest') === '1' || !(navigator.webdriver || /Headless/.test(navigator.userAgent))

export const installFightLog = (): void => {
  if (fightHook.log || !playedByHand()) return
  const log = new FightLog(row => { keepFight(row); void sendFights() })
  fightHook.log = log
  addEventListener('pagehide', () => log.leave())
  void sendFights()
}
