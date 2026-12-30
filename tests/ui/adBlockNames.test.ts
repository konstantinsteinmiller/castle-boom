import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// An ad blocker hides elements by their NAME, on every site: EasyList's
// `##.ad-label` took the label (and the FREE badge) off the defeat screen's
// yellow buttons, for uBlock Origin and AdBlock players only (playtest
// 2026-12-25). Nothing in the game is named like an ad.
const ROOT = join(__dirname, '../../src')

const vueFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap(n => {
    const p = join(dir, n)
    return statSync(p).isDirectory() ? vueFiles(p) : p.endsWith('.vue') ? [p] : []
  })

/** The classes and ids a component's template gives its elements. */
const names = (src: string): string[] => {
  const pug = (src.match(/<template[^>]*>([\s\S]*)<\/template>/)?.[1] ?? '').replace(/^\s*\/\/.*$/gm, '')
  return [
    // `span.ad-label(…)`, `.ads`, `div#ad-box`
    ...[...pug.matchAll(/^\s*([a-zA-Z][\w-]*)?((?:[.#][a-zA-Z][\w-]*)+)/gm)].flatMap(m => m[2]!.split(/[.#]/).filter(Boolean)),
    // `class="…"`, `:class="{ … }"`, `id="…"`
    ...[...pug.matchAll(/(?:class|id)="([^"]*)"/g)].flatMap(m => m[1]!.match(/[a-zA-Z][\w-]*/g) ?? [])
  ]
}
/** Names a blocker's general rules hide: ad-…, ads-…, …-ad, …-ads, advert…, sponsor…, banner-ad… */
const ADLIKE = /^(ads?|adv|adverts?|advertis\w*|sponsor\w*)([-_].*)?$|[-_](ads?|adverts?|advertis\w*|sponsor\w*)$|^(banner|top|side)[-_]?ads?/i

describe('nothing on screen is named like an ad', () => {
  it('knows the name that emptied the yellow buttons', () => {
    for (const n of ['ad-label', 'ads', 'ad_box', 'top-ad', 'banner-ad', 'sponsored']) expect(ADLIKE.test(n), n).toBe(true)
    for (const n of ['offer-label', 'reward-ad-badge', 'add-row', 'pad', 'load', 'badge', 'shadow']) expect(ADLIKE.test(n), n).toBe(false)
  })

  it('in any component', () => {
    const files = vueFiles(ROOT)
    expect(files.length).toBeGreaterThan(35)
    const bad = files.flatMap(f => [...new Set(names(readFileSync(f, 'utf8')))].filter(n => ADLIKE.test(n)).map(n => `${f.slice(ROOT.length + 1)}: ${n}`))
    expect(bad).toEqual([])
  })
})
