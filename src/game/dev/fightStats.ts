import { STAT_COLUMNS, type FightRow } from './fightRow'
import { SAMPLE_COLUMNS, type FightSample } from './fightSample'
export { STAT_COLUMNS, type FightRow } from './fightRow'

/** Pure: the CSV and what the numbers say about the player (`/fight-analysis`). */

const cell = (v: string | number): string => {
  const s = String(v)
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
export const csvHead = (): string => STAT_COLUMNS.map(c => c[0]).join(',')
export const toCsv = (r: FightRow): string => STAT_COLUMNS.map(([k]) => cell(r[k])).join(',')

const splitLine = (line: string): string[] => {
  const out: string[] = []
  let cur = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!
    if (quoted) {
      if (c !== '"') cur += c
      else if (line[i + 1] === '"') { cur += '"'; i++ } else quoted = false
    } else if (c === '"') quoted = true
    else if (c === ',') { out.push(cur); cur = '' } else cur += c
  }
  out.push(cur)
  return out
}

/** Read by the head line's names, so an older file still loads. `none`: what an empty number is. */
const parse = (text: string, columns: ReadonlyArray<readonly [string, 'text' | 'num']>, none: 0 | ''): Array<Record<string, string | number>> => {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim())
  const head = lines.length ? splitLine(lines[0]!) : []
  return lines.slice(1).map(l => {
    const v = splitLine(l)
    const row: Record<string, string | number> = {}
    for (const [k, kind] of columns) {
      const at = head.indexOf(k)
      const raw = at < 0 ? '' : v[at] ?? ''
      row[k] = kind !== 'num' ? raw : raw === '' ? none : Number(raw) || 0
    }
    return row
  }).filter(r => r.boss && r.started_at)
}
export const parseCsv = (text: string): FightRow[] => parse(text, STAT_COLUMNS, 0) as unknown as FightRow[]
export const parseSamples = (text: string): FightSample[] => parse(text, SAMPLE_COLUMNS, '') as unknown as FightSample[]

// ─── Skilled or not ──────────────────────────────────────────────────────────

const clamp = (n: number): number => Math.max(0, Math.min(1, n))
const ratio = (a: number, b: number): number => (b > 0 ? a / b : 0)

export type PartId = 'defence' | 'health' | 'timing' | 'pace'
export interface Part { id: PartId; name: string; points: number; max: number; fact: string }
export interface Verdict { score: number; tier: Tier; skilled: boolean; parts: Part[]; minus: Array<{ what: string; points: number }> }
export type Tier = 'Beginner' | 'Learning' | 'Skilled' | 'Expert'

/** From this score on a player counts as skilled. */
export const SKILLED_AT = 60
export const tierOf = (score: number): Tier => score >= 80 ? 'Expert' : score >= SKILLED_AT ? 'Skilled' : score >= 40 ? 'Learning' : 'Beginner'

/** What full marks take. */
export const FULL = {
  /** Share of the boss's attacks answered (dodged or parried 1, blocked 0.6). */
  defence: 0.9,
  /** Perfect among the charged shots. */
  timing: 0.75,
  /** Damage per second against a steady stream of perfect full charges. */
  pace: 0.7
} as const
/** Losing his whole health bar this many times over in a fight scores nothing. */
export const HEALTH_LOST = 1.5

const pct = (n: number): string => `${Math.round(n * 100)} %`

/** Attacks that came out, each counted once. */
export const attacksOf = (r: FightRow): number => r.dodges + r.attacks_blocked + r.attacks_parried + r.attacks_hit

export const evaluate = (r: FightRow): Verdict => {
  const n = attacksOf(r)
  const answered = ratio(r.dodges + r.attacks_parried + 0.6 * r.attacks_blocked, n)
  const lost = ratio(r.damage_taken, r.player_max_hp)
  const charged = r.charged_shots + r.perfect_shots
  const perfect = ratio(r.perfect_shots, charged)
  const pace = ratio(r.dps, r.possible_dps)
  // Too few charged shots prove no timing: under five count for less.
  const sure = clamp(charged / 5)
  const parts: Part[] = [
    { id: 'defence', name: 'Defence', max: 35, points: 35 * clamp(answered / FULL.defence), fact: n ? `${r.dodges} dodged, ${r.attacks_blocked} blocked, ${r.attacks_parried} parried of ${n} attacks` : 'no attack came out' },
    { id: 'health', name: 'Staying healthy', max: 20, points: 20 * clamp(1 - lost / HEALTH_LOST), fact: `lost ${pct(lost)} of a full health bar` },
    { id: 'timing', name: 'Charge timing', max: 25, points: 25 * clamp(perfect / FULL.timing) * sure, fact: charged ? `${r.perfect_shots} of ${charged} charged shots perfect` : 'no charged shot' },
    { id: 'pace', name: 'Damage pace', max: 20, points: 20 * clamp(pace / FULL.pace), fact: `${pct(pace)} of what perfect charges alone would deal` }
  ]
  const minus = [
    { what: 'knocked out', points: Math.min(30, 15 * r.downs) },
    { what: 'health gel used', points: Math.min(10, 5 * r.gels) }
  ].filter(m => m.points > 0)
  let score = parts.reduce((s, p) => s + p.points, 0) - minus.reduce((s, m) => s + m.points, 0)
  // A fight not won is no proof of skill, however well it went.
  if (r.result !== 'won') score = Math.min(score, SKILLED_AT - 1)
  score = Math.round(Math.max(0, Math.min(100, score)))
  return { score, tier: tierOf(score), skilled: score >= SKILLED_AT, parts, minus }
}

/** Fights that say something about the player: fought out, no cheats. */
export const counts = (r: FightRow): boolean => r.cheats !== 'yes' && r.result !== 'left' && r.duration_s >= 5

/** How many of the latest fights the verdict on the player rests on, and how many it needs. */
export const VERDICT_OF = 10
export const VERDICT_MIN = 3

export interface PlayerVerdict { fights: number; score: number; tier: Tier; skilled: boolean; sure: boolean; parts: Part[]; best: Part; worst: Part }
/** The player, from the latest fights (`rows` in any order); null with none. */
export const judge = (rows: readonly FightRow[]): PlayerVerdict | null => {
  const last = rows.filter(counts).sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at)).slice(0, VERDICT_OF).map(evaluate)
  if (!last.length) return null
  const mean = (f: (v: Verdict) => number): number => last.reduce((s, v) => s + f(v), 0) / last.length
  const score = Math.round(mean(v => v.score))
  const parts = last[0]!.parts.map((p, i) => ({ ...p, points: mean(v => v.parts[i]!.points), fact: '' }))
  const by = [...parts].sort((a, b) => b.points / b.max - a.points / a.max)
  return { fights: last.length, score, tier: tierOf(score), skilled: score >= SKILLED_AT, sure: last.length >= VERDICT_MIN, parts, best: by[0]!, worst: by[by.length - 1]! }
}
