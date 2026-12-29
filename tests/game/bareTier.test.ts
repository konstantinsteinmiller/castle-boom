// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The weakest settings (owner, 2026-12-29): a device under 20 fps in the first
 * seconds of play gets all of them at once, keeps them for a week, and gets
 * its picture back if it was only busy.
 */
const load = async (o: { weak?: boolean; url?: string } = {}) => {
  vi.resetModules()
  window.history.replaceState(null, '', o.url ?? '/')
  const outlines = vi.fn()
  const ink = vi.fn()
  const sent = vi.fn()
  vi.doMock('@/use/deviceProfile', () => ({ deviceClass: () => (o.weak === false ? 'normal' : 'weak'), deviceRenderer: () => '', isAppleTouch: () => false }))
  vi.doMock('@/game/engine/input', () => ({ touchFirst: () => true }))
  vi.doMock('@/game/models/toon', () => ({ setOutlinesVisible: outlines, setLevelInkVisible: ink }))
  vi.doMock('@/game/playtestLog', () => ({ bareTier: sent }))
  const pace = await import('@/game/engine/paceWatch')
  const tier = await import('@/game/engine/bareTier')
  const watch = await import('@/game/engine/bareWatch')
  const outlineWatch = await import('@/game/engine/outlineWatch')
  const ladder = await import('@/game/engine/qualityLadder')
  const scene = await import('@/game/engine/sceneTier')
  const trim = await import('@/game/engine/trimWatch')
  const { sceneQuality } = await import('@/game/engine/quality')
  /** `s` seconds of play at `fps`, as `app.ts` feeds them; when it went bare (s), or -1. */
  const play = (fps: number, s: number): number => {
    let at = -1
    for (let t = 0; t < s * 1000;) {
      const ms = 1000 / fps
      t += ms
      watch.sampleBareFrame(ms)
      outlineWatch.sampleOutlineFrame(ms)
      ladder.sampleLadderFrame(ms)
      if (at < 0 && tier.bareTier()) at = t / 1000
    }
    return at
  }
  const land = (): void => { watch.armBareWatch(); watch.barePlaying(true); ladder.ladderPlaying(true); outlineWatch.armOutlineWatch() }
  return { ...pace, ...tier, ...watch, ...scene, ...trim, sceneQuality, outlines, ink, sent, play, land }
}

beforeEach(() => localStorage.clear())
afterEach(() => {
  vi.useRealTimers()
  for (const m of ['@/use/deviceProfile', '@/game/engine/input', '@/game/models/toon', '@/game/playtestLog']) vi.doUnmock(m)
  window.history.replaceState(null, '', '/')
})

describe('the verdict', () => {
  it('under 20 fps: everything at once, within 6 s of landing, whatever the GPU is called', async () => {
    for (const weak of [true, false]) {
      const w = await load({ weak })
      w.land()
      const at = w.play(12, 10)
      expect(at, String(weak)).toBeGreaterThan(3)
      expect(at, String(weak)).toBeLessThan(6)
      expect([w.logicHz(), w.pictureShare.value]).toEqual([30, 0.8])
      expect(w.outlines).toHaveBeenLastCalledWith(false)
      expect(w.ink).toHaveBeenLastCalledWith(false)
      expect([w.deviceTier(), w.liteDecor(), w.trimFits(), w.tutorialShipOn()]).toEqual(['weak', true, false, false])
      expect(w.sent.mock.calls).toEqual([[weak ? 'weak' : 'other', expect.closeTo(12, 1)]])
      localStorage.clear()
    }
  })

  it('at 3 fps too, where a window is only a handful of frames', async () => {
    const w = await load()
    w.land()
    expect(w.play(3, 12)).toBeLessThan(8)
  })

  it('from 20 fps on nothing of it, nor for one slow stretch', async () => {
    const w = await load()
    w.land()
    expect(w.play(21, 30)).toBe(-1)
    w.land()
    w.play(8, 3)
    w.play(40, 4)
    w.play(8, 2)
    w.play(40, 20)
    expect(w.bareTier()).toBe(false)
  })

  it('later in a level a busy room is no verdict; ten slow seconds are', async () => {
    const w = await load()
    w.land()
    w.play(40, 30)
    expect(w.play(15, 6)).toBe(-1)
    w.play(40, 4)
    expect(w.play(15, 14)).toBeGreaterThan(8)
  })

  it('a cutscene, a pause or a hidden tab counts for nothing', async () => {
    const w = await load()
    w.land()
    w.barePlaying(false)
    expect(w.play(5, 30)).toBe(-1)
    w.barePlaying(true)
    for (let n = 0; n < 20; n++) w.sampleBareFrame(5000)
    expect(w.bareTier()).toBe(false)
  })

  it('the steps before it do not take anything back once it is on', async () => {
    const w = await load()
    w.land()
    w.play(12, 60)
    expect([w.logicHz(), w.pictureShare.value]).toEqual([30, 0.8])
    expect(w.outlines).not.toHaveBeenCalledWith(true)
  })
})

describe('kept', () => {
  it('for a week: the next visit starts with it, then it is measured anew', async () => {
    const w = await load({ weak: false })
    w.land()
    w.play(10, 10)
    const next = await load({ weak: false })
    next.initBareTier()
    expect(next.bareTier()).toBe(true)
    expect(next.outlines).toHaveBeenLastCalledWith(false)
    expect([next.sceneQuality(), next.pictureShare.value]).toEqual(['low', 0.8])
    vi.useFakeTimers({ now: Date.now() + 8 * 24 * 3600 * 1000 })
    expect((await load()).bareTier()).toBe(false)
  })

  it('a device that was only busy gets its picture back, once, and is left alone', async () => {
    const w = await load({ weak: false })
    w.land()
    w.play(10, 10)
    w.play(35, 60)
    expect(w.bareTier()).toBe(true)
    w.play(60, 20)
    expect([w.bareTier(), w.logicHz(), w.pictureShare.value]).toEqual([false, 60, 1])
    expect(w.outlines).toHaveBeenLastCalledWith(true)
    w.land()
    expect(w.play(10, 20)).toBe(-1)
    expect((await load()).bareTier()).toBe(false)
  })
})

it('?tier= pins it, either way', async () => {
  const on = await load({ url: '/?tier=bare' })
  expect([on.bareTier(), on.deviceTier()]).toEqual([true, 'weak'])
  const off = await load({ url: '/?tier=weak' })
  off.land()
  expect(off.play(8, 20)).toBe(-1)
})
