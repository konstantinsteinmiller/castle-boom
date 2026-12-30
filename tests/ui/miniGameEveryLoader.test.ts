// @vitest-environment jsdom
// The loading mini-game on EVERY load: the cold HTML load, the boot loader and
// the screen between two castles. It runs the moment its loader mounts, and a
// short screen shrinks it instead of hiding it.

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

const flow = vi.hoisted(() => ({ value: null as unknown }))
vi.mock('/images/ui/siege.webp', () => ({ default: '/siege.webp' }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (k: string) => k }) }))
vi.mock('@/game/flow', async () => {
  const { reactive } = await import('vue')
  flow.value = reactive({ loading: false, loadingCastle: 0, loadProgress: 0 })
  return { flow: flow.value }
})
vi.mock('@/game/engine/app', () => ({ app: { setCovered: () => {} } }))

import BattleLoading from '@/components/battle/BattleLoading.vue'

const read = (p: string): string => readFileSync(resolve(__dirname, '../..', p), 'utf8').replace(/\r\n/g, '\n')
const f = () => flow.value as { loading: boolean; loadingCastle: number }
const show = () => mount(BattleLoading, { global: { stubs: { Transition: false } } })

describe('the mini-game on every loader', () => {
  let run: ReturnType<typeof vi.fn>
  beforeEach(() => {
    run = vi.fn(() => () => {})
    ;(window as unknown as { __loaderGame: unknown }).__loaderGame = { mount: run }
  })
  afterEach(() => { f().loading = false })

  it('the screen between two castles runs it at once', () => {
    Object.assign(f(), { loading: true, loadingCastle: 4 })
    const w = show()
    const c = w.find('.mini-game')
    expect(c.exists()).toBe(true)
    expect(run).toHaveBeenCalledWith(c.element)
    w.unmount()
  })

  it('no loading, no mini-game', () => {
    const w = show()
    expect(w.find('.mini-game').exists()).toBe(false)
    expect(run).not.toHaveBeenCalled()
  })

  it('every loading screen hosts it, and is always mounted', () => {
    expect(read('src/components/atoms/FLogoProgress.vue')).toMatch(/\n {8}LoaderMiniGame\n/)
    expect(read('src/components/battle/BattleLoading.vue')).toMatch(/\n {8}LoaderMiniGame\n/)
    expect(read('src/views/GameScene.vue')).toMatch(/\n {4}BattleLoading\n/)
    expect(read('src/App.vue')).toMatch(/\n {4}FLogoProgress\n/)
    expect(read('src/game/flow.ts')).toMatch(/export const startBattle[\s\S]*?flow\.loading = true/)
  })

  it('the cold HTML load has it before any bundle', () => {
    const html = read('index.html')
    const splash = html.indexOf('<div id="static-splash">')
    expect(splash).toBeGreaterThan(0)
    expect(html.indexOf('<div class="s-mini" aria-hidden="true"></div>')).toBeGreaterThan(splash)
    const tag = html.indexOf('<!--loader-game-->')
    const bundle = html.indexOf('<script type="module" src=')
    expect(tag).toBeGreaterThan(splash)
    if (bundle > 0) expect(tag).toBeLessThan(bundle)
  })

  it('a weak device: its place is folded away on both sides', () => {
    expect(read('index.html')).toMatch(/\.no-play \.s-mini \{ display: none; \}/)
    expect(read('src/components/atoms/LoaderMiniGame.vue')).toMatch(/\n\.no-play \.mini-game\n {2}display: none/)
  })

  it('nothing on a loading screen but the bar and the game moves: no endless animation redrawn by the loading processor', () => {
    expect(read('index.html')).not.toMatch(/animation: [^;]*infinite/)
    for (const f of ['atoms/FLogoProgress', 'atoms/SplashBackdrop']) expect(read(`src/components/${f}.vue`), f).not.toMatch(/animation: [^\n]*infinite/)
  })

  it('a short screen shrinks it rather than hiding it; gone only with no room', () => {
    const html = read('index.html')
    const vue = read('src/components/atoms/LoaderMiniGame.vue')
    expect(html).not.toMatch(/max-height: 600px\)\s*\{[^}]*\.s-mini\s*\{\s*display: none/)
    expect(html).toMatch(/@media \(max-height: 600px\) \{[\s\S]*?\.s-mini \{ position: relative; left: auto; margin: 0; \}/)
    expect(html).toMatch(/@media \(max-height: 240px\) \{ \.s-mini \{ display: none; \} \}/)
    expect(vue).toMatch(/@media \(max-height: 600px\)\n {2}\.mini-game\n {4}position: relative\n {4}left: auto\n {4}margin: 0/)
    expect(vue).toMatch(/@media \(max-height: 240px\)\n {2}\.mini-game\n {4}display: none/)
    // The logo makes room the same way on both sides of the hand-over.
    expect(html).toMatch(/\.s-logo \{ width: min\(100%, 256px, 42vh\); \}/)
    expect(read('src/components/atoms/FLogoProgress.vue')).toMatch(/@media \(max-height: 600px\)\n {2}\.logo\n {4}width: min\(100%, 256px, 42vh\)/)
  })
})
