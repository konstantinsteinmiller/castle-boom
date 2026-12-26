import type { GameIconName } from '@/components/icons/iconNames'
import type { Affix, AffixId } from '@/game/data/items'
import type { StatKey } from '@/game/data/itemCompare'
import { formatPercent } from '@/utils/localeNumber'

export const SLOT_ICON: Record<string, GameIconName> = {
  buster: 'buster', helmet: 'helmet', chest: 'armor', boots: 'boots', chip: 'chip', chip1: 'chip', chip2: 'chip'
}

const PERCENT: AffixId[] = ['crit', 'critDmg', 'bolts', 'chargeSpeed', 'pelletDmg', 'chargeDmg', 'moveSpeed', 'special', 'regen', 'magnet']

/** "+12 max health", "+4.5% critical chance" — number formatted here, text
 *  translated (`affix.<id>` takes the signed value as `{v}`). */
export const formatAffix = (t: (k: string, p?: Record<string, unknown>) => string, a: Affix, locale = 'en'): string => {
  const pct = PERCENT.includes(a.id)
  const v = pct ? formatPercent(a.v, locale) : `${Math.round(a.v)}`
  return t(`affix.${a.id}`, { v: `+${v}` })
}

type T = (k: string, p?: Record<string, unknown>) => string

/** A stat's bare name ("Damage", "critical chance"), out of its affix line. */
export const statName = (t: T, key: StatKey): string =>
  key === 'damage' || key === 'armor' ? t(`gear.${key}`) : t(`affix.${key}`, { v: '' }).replace(/\s+/g, ' ').trim()

/** Two values of one stat, before and after an upgrade, and the gain between
 *  them: with as many decimals as it takes for the two to differ. */
export const formatGain = (key: StatKey, from: number, to: number, locale = 'en'): { from: string; to: string; gain: string } => {
  const pct = PERCENT.includes(key as AffixId)
  const show = (v: number, d: number): string => {
    if (!pct) return `${Math.round(v)}`
    return new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: d, numberingSystem: 'latn' }).format(v)
  }
  let d = 1
  while (pct && d < 3 && (show(from, d) === show(to, d) || show(to - from, d) === show(0, d))) d++
  return { from: show(from, d), to: show(to, d), gain: `+${show(to - from, d)}` }
}

/** The icon beside a stat. */
export const STAT_ICON: Partial<Record<StatKey, GameIconName>> = { damage: 'buster', armor: 'armor' }

/** A stat CHANGE, signed: "+3 armor", "−2% critical chance". The main stats
 *  read as their affix twins (`affix.armor`, `affix.damage`). */
export const formatStatDelta = (t: (k: string, p?: Record<string, unknown>) => string, key: StatKey, delta: number, locale = 'en'): string => {
  const pct = PERCENT.includes(key as AffixId)
  const m = Math.abs(delta)
  const v = pct ? formatPercent(m, locale) : `${Math.round(m)}`
  return t(`affix.${key}`, { v: `${delta > 0 ? '+' : '−'}${v}` })
}
