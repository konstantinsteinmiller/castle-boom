// @vitest-environment jsdom
import { readFileSync, readdirSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { INF_MS } from '@/components/hud/glyphGeometry'
import { REST_AFTER_MS, restEndless, roundsWithin } from '@/use/hintRest'

/**
 * Nothing that keeps moving in the HUD may make the page lay itself out or
 * paint anew (owner, 2026-12-30): on a weak phone the hints alone cost a fifth
 * of every picture (trace 3.4.3). What loops may only shift, turn, scale or fade
 * a layer of its own, and on a weak device it rests after five seconds.
 */
const DIR = 'src/components/hud'
const files = readdirSync(DIR).filter(f => f.endsWith('.vue'))
const read = (f: string) => readFileSync(`${DIR}/${f}`, 'utf8').replace(/\r\n/g, '\n')
const shared = readFileSync('src/assets/css/index.sass', 'utf8').replace(/\r\n/g, '\n')
const all = files.map(f => ({ f, src: read(f) }))

/** What the graphics chip can do with a finished layer. */
const FREE = new Set(['transform', 'opacity', 'translate', 'scale', 'rotate', 'animation-timing-function'])
const framesOf = (src: string, name: string): string =>
  src.match(new RegExp(`@keyframes ${name}\\n((?:  .*\\n)+)`))?.[1] ?? shared.match(new RegExp(`@keyframes ${name}\\n((?:  .*\\n)+)`))?.[1] ?? ''
/** Endless animations: their rule's own selector and names. */
const endless = (src: string): Array<{ sel: string; names: string[] }> => {
  const css = src.slice(src.indexOf('<style')).split('\n')
  const out: Array<{ sel: string; names: string[] }> = []
  css.forEach((line, i) => {
    const m = /^(\s*)animation: (.*\binfinite\b.*)$/.exec(line)
    if (!m) return
    let j = i
    while (j > 0 && !(css[j]!.search(/\S/) < m[1]!.length && css[j]!.trim() && !css[j]!.trim().startsWith('//'))) j--
    out.push({ sel: css[j]!.trim(), names: m[2]!.split(/,\s*(?![^(]*\))/).map(a => a.trim().split(/\s+/)[0]!) })
  })
  return out
}

describe('what keeps moving in the HUD', () => {
  it('is found at all (the reader of the styles works)', () => {
    expect(all.reduce((n, { src }) => n + endless(src).length, 0)).toBeGreaterThan(40)
  })

  it.each(files)('%s: endless animations only shift, turn, scale or fade', (f) => {
    const src = read(f)
    for (const { sel, names } of endless(src)) {
      for (const name of names) {
        const kf = framesOf(src, name)
        expect(kf, `${sel}: @keyframes ${name}`).not.toBe('')
        for (const [, prop] of kf.matchAll(/^\s+([a-z-]+): /gm)) expect(FREE.has(prop!), `${sel}: ${name} animates ${prop}`).toBe(true)
      }
    }
  })

  it.each(files)('%s: never a part inside a drawing, always a layer of its own', (f) => {
    const src = read(f)
    const pug = src.slice(0, src.indexOf('</template>'))
    for (const { sel } of endless(src)) {
      for (const cls of sel.match(/\.[\w-]+/g) ?? []) {
        const inner = pug.match(new RegExp(`^\\s*(g|path|circle|rect|line|ellipse|text|polygon)((\\.[\\w-]+)*\\${cls})(?![\\w-])`, 'm'))
        // (A rule on `.act.demo-try` also names `.act`: only its last class counts.)
        if (sel.endsWith(cls)) expect(inner?.[0] ?? null, sel).toBeNull()
      }
    }
  })

  it.each(files)('%s: no transition on a size or a place, no size bound to a number that runs', (f) => {
    const src = read(f)
    for (const [line] of src.matchAll(/^\s+transition: .*$/gm)) {
      expect(line).not.toMatch(/\b(all|width|height|left|right|top|bottom|margin|padding|font-size)\b/)
    }
    // Marks that are set once: a boss's shares, the strip's ticks, the list's place.
    const still = ['bossMarks', '(i - 1) / 8', 'topPx']
    for (const [line] of src.matchAll(/^.*:style=.*\{ ?(width|height|left|right|top|bottom):.*$/gm)) {
      expect(still.some(s => line.includes(s)) || line.includes('hud.bossMarks'), line.trim()).toBe(true)
    }
  })
})

describe('five seconds on a weak device', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules() })

  it('fits whole rounds, there and back in pairs', () => {
    expect(REST_AFTER_MS).toBe(5000)
    expect(roundsWithin(1200)).toBe(4)
    expect(roundsWithin(2400)).toBe(2)
    expect(roundsWithin(900, 0, true)).toBe(4)
    expect(roundsWithin(1200, 600)).toBe(3)
    expect(roundsWithin(1200, -495)).toBe(4)
    // Too slow for one round: it is stopped where it is instead.
    expect(roundsWithin(14000)).toBe(0)
    expect(Math.floor(REST_AFTER_MS / INF_MS)).toBe(2)
  })

  const play = async (weak: boolean, cls = 'hud-layer') => {
    vi.resetModules()
    vi.doMock('@/use/deviceProfile', () => ({ deviceClass: () => (weak ? 'weak' : 'normal') }))
    const mod = await import('@/use/hintRest')
    const root = document.createElement('div')
    root.innerHTML = `<div class="${cls}"><i></i></div>`
    document.body.append(root)
    const el = root.querySelector('i')!
    const updateTiming = vi.fn()
    const anim = { animationName: 'pulse', playState: 'running', pause: vi.fn(), effect: { target: el, pseudoElement: null, getTiming: () => ({ iterations: Infinity, duration: 1100, delay: 0, direction: 'normal' }), updateTiming } }
    ;(el as unknown as { getAnimations: () => unknown[] }).getAnimations = () => [anim]
    const stop = mod.restEndless(root)
    const e = Object.assign(new Event('animationstart', { bubbles: true }), { animationName: 'pulse', pseudoElement: '' })
    el.dispatchEvent(e)
    stop()
    el.dispatchEvent(Object.assign(new Event('animationstart', { bubbles: true }), { animationName: 'pulse', pseudoElement: '' }))
    root.remove()
    vi.doUnmock('@/use/deviceProfile')
    return updateTiming
  }

  it('an endless animation that starts in the HUD gets its last round, on weak devices only', async () => {
    expect((await play(true)).mock.calls).toEqual([[{ iterations: 4 }]])
    expect((await play(false)).mock.calls).toEqual([])
    // The loading screen must be seen to live.
    expect((await play(true, 'mission-loading')).mock.calls).toEqual([])
  })

  it('the scene hands its root over', () => {
    expect(readFileSync('src/views/GameScene.vue', 'utf8')).toMatch(/restEndless\(sceneRoot\.value\)/)
    expect(restEndless(null)).toBeTypeOf('function')
  })
})
