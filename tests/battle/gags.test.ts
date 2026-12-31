// @vitest-environment jsdom
// Why this castle has to go: the king's bubble before the first battle, the gunner's after the last.
import { existsSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('@/game/engine/renderer', async () => (await import('./headless')).fakeRenderer())
import { mount } from '@vue/test-utils'
import { fakeCanvas, begin } from './headless'
import { mulberry32 } from '@/game/world/rng'
import { hud, link } from '@/game/battle/hud'
import { GAGS, GAG_AT, GAG_FOR, gagArt, gagFor, gags } from '@/game/battle/gags'
import { castlePlan } from '@/game/data/castles'
import type { BattleMode } from '@/game/battle/mode'
import GagBubble from '@/components/battle/GagBubble.vue'

type Inner = { o: { quick: boolean }; phase: string; intro: () => void; win: () => void }
beforeEach(() => { fakeCanvas(); gags.on = true; vi.spyOn(Math, 'random').mockImplementation(mulberry32(3)) })
afterEach(() => { gags.on = false; hud.gag = ''; vi.restoreAllMocks() })
const DT = 1 / 60
/** What the bubble showed until a phase came, and how long that took. */
const watch = (m: BattleMode, done: () => boolean, most = 30) => {
  const seen = new Set<string>()
  let t = 0, shown = 0
  while (!done() && t < most) { m.render(0, DT); t += DT; if (hud.gag) { seen.add(`${hud.gag}${hud.gagPaid ? '-paid' : ''}`); shown += DT } }
  return { seen: [...seen], t, shown }
}
/** The first look at a castle (the test's battles begin with the second). */
const first = async (n: number) => {
  const { BattleMode: Mode } = await import('@/game/battle/mode')
  const enter = vi.spyOn(Mode.prototype, 'enter').mockImplementation(() => {})
  const { m, ended } = await begin(castlePlan(n))
  enter.mockRestore()
  ;(m as unknown as Inner).o.quick = false
  m.enter()
  return { m, ended }
}

describe('the king has it coming', () => {
  it('every gag has its two pictures, and neighbours never share one', () => {
    for (const g of GAGS) for (const paid of [false, true]) {
      expect(existsSync(`src/assets/gags/${g}${paid ? '-paid' : ''}.webp`), g).toBe(true)
      expect(gagArt(g, paid)).toContain(g)
    }
    for (let n = 1; n < 30; n++) expect(gagFor(n)).not.toBe(gagFor(n + 1))
    expect(gagFor(1)).toBe('donkey')
  })

  it('he boasts once in the flight up to him, for less than two seconds, and the battle begins about a second later than without', async () => {
    const { m } = await first(2)
    const r = watch(m, () => hud.phase === 'aim')
    expect(r.seen).toEqual(['food'])
    expect(r.shown).toBeLessThan(2)
    expect(r.t).toBeLessThan(GAG_AT + GAG_FOR + 2.5)
    expect(hud.gag).toBe('')
    m.dispose()
  }, 30_000)

  it('a tap skips it', async () => {
    const { m } = await first(2)
    watch(m, () => hud.gag !== '')
    m.fire()
    expect(hud.phase).toBe('aim')
    expect(hud.gag).toBe('')
    m.dispose()
  }, 30_000)

  it('he pays when his castle is down, on the second look too; the boast is not repeated there', async () => {
    const { m, ended } = await begin(castlePlan(2))
    expect(watch(m, () => hud.phase === 'aim').seen).toEqual([])
    ;(m as unknown as Inner).win()
    expect(watch(m, () => ended.length > 0).seen).toEqual(['food-paid'])
    m.dispose()
    expect(hud.gag).toBe('')
  }, 30_000)

  it('without the flag there is none', async () => {
    gags.on = false
    const { m, ended } = await first(2)
    expect(watch(m, () => hud.phase === 'aim').seen).toEqual([])
    ;(m as unknown as Inner).win()
    expect(watch(m, () => ended.length > 0).seen).toEqual([])
    m.dispose()
  }, 30_000)

  it('the bubble shows the picture and is nothing a screen reader has to read', async () => {
    const w = mount(GagBubble)
    expect(link.gagEl).toBe(w.element)
    expect(w.find('img').exists()).toBe(false)
    hud.gagPaid = true
    hud.gag = 'cake'
    await w.vm.$nextTick()
    expect(w.find('img').attributes('src')).toContain('cake-paid')
    expect(w.attributes('aria-hidden')).toBe('true')
    w.unmount()
    expect(link.gagEl).toBeNull()
  })
})
