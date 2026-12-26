import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LIGHT_MODELS_FPS, __resetLightModels, lightModels, modelWatchOpen, noteModelWindow } from '@/game/engine/lightModels'
import { __resetQualityLadder, ladderPlaying, sampleLadderFrame } from '@/game/engine/qualityLadder'
import { setDeviceTier, setLiteDecor } from '@/game/engine/sceneTier'
import { setOutlinesVisible } from '@/game/models/toon'

// Owner, 2026-12-23: the light models for medium devices that struggle to
// reach 35 fps, not only for weak ones.
const store = new Map<string, string>()
const KEY = 'megadroid.lightModels'
const feed = (ms: number, total = 5100): void => { for (let t = 0; t < total; t += ms) sampleLadderFrame(ms) }

beforeEach(() => {
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, String(v)) },
    removeItem: (k: string) => { store.delete(k) },
    clear: () => { store.clear() }
  })
  __resetLightModels()
  __resetQualityLadder()
  setLiteDecor(false)
})
afterEach(() => {
  __resetLightModels(); __resetQualityLadder(); setDeviceTier(null); setLiteDecor(null); setOutlinesVisible(true)
  store.clear(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.resetModules()
})

describe('who gets the light models', () => {
  it('a weak device always, with nothing to measure', () => {
    setDeviceTier('weak')
    expect(lightModels()).toBe(true)
    expect(modelWatchOpen()).toBe(false)
  })

  it('a medium one only after two windows in a row under 35 fps', () => {
    setDeviceTier('medium')
    expect(lightModels()).toBe(false)
    noteModelWindow(LIGHT_MODELS_FPS - 1)
    noteModelWindow(LIGHT_MODELS_FPS + 1)
    noteModelWindow(LIGHT_MODELS_FPS - 1)
    expect(lightModels()).toBe(false)
    noteModelWindow(LIGHT_MODELS_FPS - 1)
    expect(lightModels()).toBe(true)
    expect(modelWatchOpen()).toBe(false)
  })

  it('a strong one keeps the full ones, unless it is so slow that its decoration went', () => {
    setDeviceTier('strong')
    noteModelWindow(30)
    noteModelWindow(30)
    expect(lightModels()).toBe(false)
    setLiteDecor(true)
    expect(lightModels()).toBe(true)
  })

  it('is remembered on the device for a week, then measured anew', () => {
    vi.useFakeTimers()
    setDeviceTier('medium')
    noteModelWindow(30)
    noteModelWindow(30)
    expect(store.has(KEY)).toBe(true)
    __resetLightModels()
    vi.setSystemTime(Date.now() + 6 * 24 * 3600 * 1000)
    expect(lightModels()).toBe(true)
    __resetLightModels()
    vi.setSystemTime(Date.now() + 2 * 24 * 3600 * 1000)
    expect(lightModels()).toBe(false)
    expect(modelWatchOpen()).toBe(true)
  })

  it('goes on measuring after the quality ladder has settled, and only in play', () => {
    setDeviceTier('medium')
    ladderPlaying(false)
    feed(33.3, 20_000)
    expect(store.has(KEY)).toBe(false)
    ladderPlaying(true)
    feed(33.3) // the ladder: down a rung
    feed(22, 15_000) // 45 fps: helped, kept
    expect(store.has(KEY)).toBe(false)
    feed(33.3) // a harder level: 30 fps again
    feed(33.3)
    expect(store.has(KEY)).toBe(true)
  })
})

describe('the boss a device gets', () => {
  it('the full sculpt at first, the light one the next time he is fetched once it struggles; never fetched twice', async () => {
    vi.resetModules()
    const asked: string[] = []
    vi.doMock('@/game/models/hdFiles', () => ({ SCULPTS: { rotorMaster: 'full.bin' }, LITE_SCULPTS: { rotorMaster: 'lite.bin' }, SMALL_SCULPTS: {}, FACES: {} }))
    vi.doMock('@/game/models/sculpted', () => ({ loadSculpt: async (u: string) => { asked.push(u); return u }, buildSculptedRig: (d: string) => ({ from: d }) }))
    const tier = await import('@/game/engine/sceneTier')
    const L = await import('@/game/engine/lightModels')
    const B = await import('@/game/models/bosses')
    const { loadHdBosses } = await import('@/game/models/hdBosses')
    tier.setDeviceTier('medium')
    await loadHdBosses(['rotorMaster'])
    await loadHdBosses(['rotorMaster'])
    expect(asked).toEqual(['full.bin'])
    L.noteModelWindow(30)
    L.noteModelWindow(30)
    expect(B.buildBossRig('rotorMaster')).toEqual({ from: 'full.bin' })
    await loadHdBosses(['rotorMaster'])
    await loadHdBosses(['rotorMaster'])
    expect(asked).toEqual(['full.bin', 'lite.bin'])
    expect(B.buildBossRig('rotorMaster')).toEqual({ from: 'lite.bin' })
    vi.doUnmock('@/game/models/hdFiles')
    vi.doUnmock('@/game/models/sculpted')
  })
})

// #3d-light-2: the same rule for the enemies and the mini-bosses.
describe('the enemies and mini-bosses a device gets', () => {
  it('full at first, light once a medium device struggles, the Shade its own light one', async () => {
    vi.resetModules()
    const asked: string[] = []
    const ids = ['stalker', 'bulwark', 'warden', 'iceGolem', 'arcSpider', 'sawGyro'] as const
    const of = (dir: string, names: readonly string[]) => Object.fromEntries(names.map(n => [n, `${dir}/${n}`]))
    vi.doMock('@/game/models/hdFiles', () => ({ SCULPTS: {}, LITE_SCULPTS: {}, SMALL_SCULPTS: {}, FACES: {}, FIGURE_SCULPTS: of('full', [...ids, 'flux']), LITE_FIGURES: of('lite', [...ids, 'flux', 'shade']) }))
    vi.doMock('@/game/models/sculpted', () => ({ loadSculpt: async (u: string) => { asked.push(u); return u }, buildSculptedRig: (d: string) => ({ from: d }) }))
    const tier = await import('@/game/engine/sceneTier')
    const L = await import('@/game/engine/lightModels')
    const { loadFigures } = await import('@/game/models/hdBosses')
    tier.setDeviceTier('medium')
    await loadFigures([...ids, 'shade'])
    expect(asked.sort()).toEqual([...ids.map(i => `full/${i}`), 'full/flux'].sort())
    asked.length = 0
    L.noteModelWindow(30)
    L.noteModelWindow(30)
    await loadFigures([...ids, 'shade'])
    await loadFigures([...ids, 'shade'])
    expect(asked.sort()).toEqual([...ids.map(i => `lite/${i}`), 'lite/shade'].sort())
    vi.doUnmock('@/game/models/hdFiles')
    vi.doUnmock('@/game/models/sculpted')
  })
})
