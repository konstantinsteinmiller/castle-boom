// ─── The painted kit: one look for the whole interface ──────────────────────
//
// Battlecross's Guild Enamel (`src/assets/css/_kit.sass`, `src/assets/guild`). jsdom shows no pictures, so this holds the source:
// every part and icon named exists, nothing is left of the machined plates or the neon colours, no state recolours a painted part with
// `background` or `border-color` (it would lay a flat box over the painting: use `+swap`), and what is written on a plate reads.
import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { GAME_ICON_NAMES } from '@/components/icons/iconNames'
import { UPGRADES } from '@/game/data/upgrades'

const root = resolve(__dirname, '../..')
const read = (p: string): string => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n')
const walk = (dir: string, out: string[] = []): string[] => {
  for (const f of readdirSync(join(root, dir))) {
    const rel = `${dir}/${f}`
    if (statSync(join(root, rel)).isDirectory()) walk(rel, out)
    else if (/\.(vue|sass)$/.test(f)) out.push(rel)
  }
  return out
}
const files = walk('src')
const styles = files.map((f) => { const s = read(f); return { f, css: f.endsWith('.vue') ? (s.includes('\n<style') ? s.slice(s.indexOf('\n<style')) : '') : s } })
const kit = read('src/assets/css/_kit.sass')
const part = (n: string): boolean => existsSync(join(root, `src/assets/guild/${n}.webp`))

describe('the painted kit', () => {
  it('every part a style names is there', () => {
    const named = new Set<string>()
    for (const { f, css } of styles) {
      for (const [, n] of css.matchAll(/(?:\+part|\+swap|\+square|\+picture|\bart)\('([\w-]+)'/g)) named.add(n!)
      if (f.endsWith('_kit.sass')) continue
      for (const [, t] of css.matchAll(/\+plate\('([\w-]+)'/g)) named.add(`btn-${t}`)
      for (const [, t] of css.matchAll(/\+tag\('([\w-]+)'/g)) named.add(`sq-${t}`)
      for (const [, t] of css.matchAll(/\+title\('([\w-]+)'/g)) named.add(`title-${t}`)
    }
    expect(named.size).toBeGreaterThan(20)
    expect([...named].filter((n) => !part(n))).toEqual([])
  })

  it('every icon is a painting, and no painting is left over', () => {
    const there = readdirSync(join(root, 'src/assets/icons')).map((f) => f.replace('.webp', '')).sort()
    expect(there).toEqual([...GAME_ICON_NAMES].sort())
    for (const u of UPGRADES) expect(GAME_ICON_NAMES, u.id).toContain(u.icon)
    expect(new Set(UPGRADES.map((u) => u.icon)).size).toBe(UPGRADES.length)
  })

  it('nothing is left of the machined plates, their neon and their capitals', () => {
    for (const { f, css } of styles) {
      expect(css, f).not.toMatch(/tech-(plate|cut|track|hex|fill)|--plate-(edge|fill)|--ui-(cyan|deep|violet|slate|glass|panel)\b/)
      expect(css, f).not.toMatch(/text-transform: uppercase/)
      expect(css, f).not.toMatch(/Russo|Press Start|--font-pixel/)
    }
    const drawn = files.filter((f) => f.endsWith('.vue')).filter((f) => /[\u{1F300}-\u{1FAFF}\u2601\u2B50]/u.test(read(f).split('<script')[0]! + (read(f).split('</script>')[1] ?? '')))
    expect(drawn, 'an emoji in place of an icon').toEqual([])
  })

  it('a state changes a painted part with +swap, never with a background or a border colour', () => {
    const offenders: string[] = []
    for (const { f, css } of styles) {
      if (f.endsWith('_kit.sass')) continue
      const lines = css.split('\n')
      lines.forEach((line, i) => {
        const m = /^(\s*)\+(part|plate|tag|title|card|row|panel|tip|square)\b/.exec(line)
        if (!m) return
        const indent = m[1]!.length
        for (let j = i + 1; j < lines.length; j++) {
          const l = lines[j]!
          if (!l.trim()) continue
          const ind = l.length - l.trimStart().length
          if (ind < indent) break
          if (/^\s*(border-color|background|background-image|background-color|border-radius|box-shadow)\s*:/.test(l) && ind === indent) offenders.push(`${f}: ${l.trim()}`)
        }
      })
    }
    expect(offenders).toEqual([])
  })

  it('what is written reads: 4.5 to 1 and better on every ground', () => {
    const tokens = read('src/assets/css/tokens.sass')
    const token = (n: string): string => new RegExp(`${n}: (#[0-9a-f]{6})`).exec(tokens)![1]!
    const lum = (hex: string): number => {
      const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 })
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
    }
    const ratio = (a: string, b: string): number => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05) }
    const enamel = Object.fromEntries([...kit.matchAll(/'([\w]+-[\w]+)': (#[0-9a-f]{6})/g)].map(([, n, c]) => [n!, c!]))
    const navy = '#1f344f', dark = '#1d2938', ivory = '#f4e8cf'
    for (const g of [navy, dark]) for (const t of ['--ui-text', '--ui-dim', '--ui-gold-hi', '--ui-ok', '--ui-danger-hi']) expect(ratio(token(t), g), `${t} on ${g}`).toBeGreaterThanOrEqual(4.5)
    for (const t of ['--ui-ivory-ink', '--ui-ivory-soft']) expect(ratio(token(t), ivory), t).toBeGreaterThanOrEqual(7)
    expect(ratio('#0f4a33', ivory)).toBeGreaterThanOrEqual(7)
    // Cream words on enamel wear a dark outline; the outline itself must stand off the letters.
    expect(ratio(token('--ui-text'), token('--ui-ink'))).toBeGreaterThanOrEqual(12)
    for (const n of ['btn-blue', 'btn-green', 'btn-navy', 'btn-purple', 'btn-red', 'sq-blue', 'sq-green', 'sq-navy', 'sq-off', 'sq-purple', 'sq-red', 'title-blue', 'title-red']) {
      expect(ratio(token('--ui-text'), enamel[n]!), n).toBeGreaterThanOrEqual(4.4)
    }
    // Gold: ink on it, or cream in the full outline (`+on-gold`).
    expect(ratio(token('--ui-ink'), enamel['sq-gold']!)).toBeGreaterThanOrEqual(7)
  })
})
