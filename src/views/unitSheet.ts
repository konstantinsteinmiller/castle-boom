import { BOSSES } from '@/game/data/bosses'
import { ENEMIES, scaleDmg, scaleHp, scaleXp, type EnemyDef } from '@/game/data/enemies'
import { SECTORS } from '@/game/data/regions'
import { WEAPONS } from '@/game/data/weapons'
import { refPower, STAGE_GATEKEEPER_HP, STAGE_GATE_HP } from '@/game/sim/adaptive'
import { GATE_BASE_HP } from '@/game/sim/gateBoss'
import { GM_HP_MUL } from '@/game/sim/grandMasterTune'
import { MINI_BOSSES } from '@/game/sim/miniBoss/registry'
import { baseStats, chargeMul } from '@/game/sim/stats'
import type { BossId } from '@/game/models/bosses'

/**
 * The stat sheet of every boss, mini-boss and machine for the boss lab: read
 * from the tables the game itself fights with, so it is never out of date. A
 * row's `hp` is what it has at a level for a Flux with that level's plain
 * buster; one geared past it meets a tougher boss (`bossHpMul`).
 */
export type UnitKind = 'boss' | 'mini-boss' | 'machine'
export interface UnitRow {
  id: string
  kind: UnitKind
  def: EnemyDef
  /** The levels it is met at in the story ([0, 0]: anywhere). */
  levels: [number, number]
  /** Its health and damage at a level. */
  hp(level: number): number
  dmg(level: number): number
  weakTo: string
  note: string
}

const row = (id: string, kind: UnitKind, def: EnemyDef, levels: [number, number], o: { mul?: number; base?: number; weakTo?: string | null; note?: string } = {}): UnitRow => ({
  id, kind, def, levels, weakTo: o.weakTo ?? '', note: o.note ?? '',
  hp: l => Math.round(scaleHp(o.base ?? def.hp, l) * (o.mul ?? 1)),
  dmg: l => scaleDmg(def.dmg, l)
})

const FORT = SECTORS.find(s => s.id === 'fortress')!.levels

export const UNITS: readonly UnitRow[] = [
  ...SECTORS.map(s => {
    const d = BOSSES[s.boss as BossId]
    return row(d.id, 'boss', d, s.levels, { weakTo: d.weakTo && WEAPONS[d.weakTo].id })
  }),
  row('grandMaster', 'boss', BOSSES.vexMk1, FORT, { mul: GM_HP_MUL, note: 'all six parts together' }),
  ...SECTORS.flatMap(s => {
    if (s.id === 'scrapyard') return []
    const m = MINI_BOSSES[s.id]
    return [row(m.id, 'mini-boss', m.def, s.levels)]
  }),
  row('sentinelPrototype (gate)', 'mini-boss', MINI_BOSSES.fortress.def, FORT, { base: GATE_BASE_HP, mul: STAGE_GATEKEEPER_HP.fortress, note: 'holds the Fortress gate' }),
  row('echo', 'mini-boss', ENEMIES.echo, FORT, { mul: STAGE_GATE_HP.fortress, note: 'each of the Twin Masters' }),
  ...Object.values(ENEMIES).filter(d => d.kind !== 'miniboss' && d.kind !== 'echo' && d.kind !== 'gatekeeper').map(d => row(d.kind, 'machine', d, [0, 0]))
]

/** The one the lab shows: by its id there; none for the two heroes. */
export const unitOf = (id: string): UnitRow | null => UNITS.find(u => u.id === id) ?? null

/** Perfect full charges with the plain buster of `level` till it falls, none of them on its weak spot. */
export const shotsToBeat = (u: UnitRow, level: number): number =>
  Math.ceil(u.hp(level) / (refPower(level) * chargeMul(2, true, false, baseStats().critMul) * u.def.armor))

const pct = (n: number): string => `${Math.round(n * 100)} %`
/** What the lab lists for one of them at `level`, line by line. */
export const sheetLines = (u: UnitRow, level: number): Array<[label: string, value: string]> => [
  ['health', u.hp(level).toLocaleString('en-US')],
  ['damage of a hit', String(u.dmg(level))],
  ['perfect full charges to beat it', String(shotsToBeat(u, level))],
  ['speed', `${u.def.speed} m/s`],
  ['damage it takes', pct(u.def.armor)],
  ['pause between attacks', `${u.def.cooldown} s`],
  ['usual warning', `${u.def.tele} s`],
  ['keeps', `${u.def.range[0]}–${u.def.range[1]} m away`],
  ['weak to', u.weakTo || '–'],
  ['pays', `${scaleXp(u.def.xp, level)} XP, ${u.def.bolts[0]}–${u.def.bolts[1]} bolts`],
  ...(u.levels[1] ? [['met at levels', `${u.levels[0]}–${u.levels[1]}`] as [string, string]] : []),
  ...(u.note ? [['note', u.note] as [string, string]] : [])
]
