// @vitest-environment jsdom
// The debug readout (on every localhost, nowhere else): the game's own frame rate,
// triangles and draw calls, straight from the renderer.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, shallowMount, type VueWrapper } from '@vue/test-utils'

const info = { render: { calls: 0, triangles: 0 }, reset() { this.render.calls = this.render.triangles = 0 } }
vi.mock('@/game/engine/renderer', () => ({ hasRenderer: () => true, getRenderer: () => ({ info }) }))
vi.mock('@/game/engine/app', () => ({ app: { attach() {}, detach() {}, setMode() {}, setWanted() {}, setSuspended() {} } }))
// (Their painted pictures are nothing jsdom can load)
vi.mock('@/components/battle/BattleHud.vue', () => ({ default: { template: '<div/>' } }))
vi.mock('@/components/battle/HudWarm.vue', () => ({ default: { template: '<div/>' } }))
vi.mock('@/components/battle/BattleLoading.vue', () => ({ default: { template: '<div/>' } }))
vi.mock('@/game/boot', () => ({ adoptBootMode: async () => null, currentBattle: () => null }))
vi.mock('vue-i18n', async (orig) => ({ ...(await orig<object>()), useI18n: () => ({ t: (k: string) => k }) }))

let frames: FrameRequestCallback[] = []
let now = 0
let w: VueWrapper | null = null
/** `n` frames of `ms`, each drawing `calls` and `tris` (none: paused). */
const run = async (n: number, ms: number, calls: number, tris: number): Promise<void> => {
  for (let k = 0; k < n; k++) {
    info.render.calls += calls
    info.render.triangles += tris
    now += ms
    const due = frames
    frames = []
    for (const f of due) f(now)
  }
  await w!.vm.$nextTick()
}

describe('render stats', () => {
  beforeEach(() => {
    frames = []
    now = 0
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f))
    vi.stubGlobal('cancelAnimationFrame', () => { frames = [] })
    vi.spyOn(performance, 'now').mockImplementation(() => now)
  })
  afterEach(() => { w?.unmount(); w = null; vi.unstubAllGlobals(); vi.restoreAllMocks() })

  it('one frame\'s numbers, not a running sum; a pause keeps them and drops the rate', async () => {
    const { default: RenderStats } = await import('@/components/atoms/RenderStats.vue')
    info.render.calls = 9999
    w = mount(RenderStats)
    await run(30, 20, 84, 128862)
    expect(w.text()).toBe('50 fps128,862 tris84 calls▸')
    await run(60, 20, 0, 0)
    expect(w.text()).toBe('– fps128,862 tris84 calls▸')
    // A click opens what they are made of, and it stays open for the next visit
    await w.find('.line').trigger('click')
    expect(w.find('.kinds').exists()).toBe(true)
    expect(localStorage.getItem('drawList')).toBe('true')
    await w.find('.line').trigger('click')
    expect(w.find('.kinds').exists()).toBe(false)
    expect(localStorage.getItem('drawList')).toBeNull()
  })

  it.each([['localhost', true], ['127.0.0.1', true], ['games.poki.com', false], ['localhost.example.com', false]])('%s: shown %s, cheats or not', async (hostname, shown) => {
    vi.stubGlobal('location', { ...window.location, hostname, search: '', hash: '' })
    const { default: GameScene } = await import('@/views/GameScene.vue')
    w = shallowMount(GameScene)
    expect(w.findComponent({ name: 'RenderStats' }).exists()).toBe(shown)
  })
})
