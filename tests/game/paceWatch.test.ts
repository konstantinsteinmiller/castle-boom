// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { pictureMargins } from '@/game/engine/smallPlayfield'

/**
 * What a weak device gives up when it cannot hold 30 fps, in order: half the
 * logic steps, then (a phone) a smaller picture. Never the sharpness.
 */
const load = async (o: { weak?: boolean; touch?: boolean } = {}) => {
  vi.resetModules()
  const outlines = vi.fn()
  vi.doMock('@/use/deviceProfile', () => ({ deviceClass: () => (o.weak === false ? 'normal' : 'weak'), deviceRenderer: () => 'Mali-G52' }))
  vi.doMock('@/game/engine/input', () => ({ touchFirst: () => o.touch !== false }))
  vi.doMock('@/game/models/toon', () => ({ setOutlinesVisible: outlines, setLevelInkVisible: () => {} }))
  const pace = await import('@/game/engine/paceWatch')
  const watch = await import('@/game/engine/outlineWatch')
  /** `s` seconds of play at whatever frame rate `fps` says. */
  const play = (fps: () => number, s = 20) => { for (let t = 0; t < s * 1000;) { const ms = 1000 / fps(); t += ms; watch.sampleOutlineFrame(ms) } }
  return { ...pace, ...watch, play, outlines }
}

describe('a weak device under 30 fps', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => { vi.useRealTimers(); vi.doUnmock('@/use/deviceProfile'); vi.doUnmock('@/game/engine/input'); vi.doUnmock('@/game/models/toon') })

  it('a phone at 40, or held at 30 by its display, keeps everything', async () => {
    for (const fps of [40, 30]) {
      const w = await load()
      w.armOutlineWatch()
      w.play(() => fps)
      expect([w.logicHz(), w.pictureShare.value], String(fps)).toEqual([60, 1])
    }
  })

  it('half the logic steps first; enough, and the picture stays whole', async () => {
    const w = await load()
    w.armOutlineWatch()
    w.play(() => (w.logicHz() === 30 ? 32 : 24))
    expect([w.logicHz(), w.pictureShare.value]).toEqual([30, 1])
  })

  it('then 90 %, then 80 %, and no further', async () => {
    const w = await load()
    w.armOutlineWatch()
    const seen: number[] = []
    w.play(() => { if (seen.at(-1) !== w.pictureShare.value) seen.push(w.pictureShare.value); return 17 / w.pictureShare.value ** 2 }, 40)
    expect(seen).toEqual([1, 0.9, 0.8])
    const ok = await load()
    ok.__resetPace({ hz: 60, share: 1 })
    ok.armOutlineWatch()
    ok.play(() => 25 / ok.pictureShare.value ** 2, 40)
    expect(ok.pictureShare.value).toBe(0.9)
  })

  it('a smaller picture that does not help is taken back: that phone waits for its processor', async () => {
    const w = await load()
    w.armOutlineWatch()
    w.play(() => 20, 40)
    expect([w.logicHz(), w.pictureShare.value]).toEqual([30, 1])
  })

  it('slow only while the level settles in: the picture grows back', async () => {
    const w = await load()
    w.armOutlineWatch()
    let t = 0
    w.play(() => { const f = t < 10 ? 18 + t : 50; t += 1 / f; return f }, 60)
    expect(w.pictureShare.value).toBe(1)
    expect((await load()).pictureShare.value).toBe(1)
  })

  it('grown and too slow again: back to the smaller one, once', async () => {
    const w = await load()
    w.__resetPace({ hz: 30, share: 0.9 })
    w.armOutlineWatch()
    const seen: number[] = []
    w.play(() => { if (seen.at(-1) !== w.pictureShare.value) seen.push(w.pictureShare.value); return w.pictureShare.value === 1 ? 26 : 39 }, 60)
    expect(seen).toEqual([0.9, 1, 0.9])
    expect((await load()).pictureShare.value).toBe(0.9)
  })

  it('a laptop keeps its whole picture', async () => {
    const w = await load({ touch: false })
    w.armOutlineWatch()
    w.play(() => 20, 40)
    expect([w.logicHz(), w.pictureShare.value]).toEqual([30, 1])
  })

  it('a strong device is never measured', async () => {
    const w = await load({ weak: false })
    w.armOutlineWatch()
    w.play(() => 12, 40)
    expect([w.logicHz(), w.pictureShare.value]).toEqual([60, 1])
    expect(w.outlines).not.toHaveBeenCalled()
  })

  it('the outlines go last, still under 15', async () => {
    const w = await load()
    w.armOutlineWatch()
    let smallest = 1
    w.outlines.mockImplementation(() => { smallest = w.pictureShare.value })
    w.play(() => 8 / w.pictureShare.value ** 2, 40)
    expect(w.outlines).toHaveBeenCalledWith(false)
    expect(smallest).toBe(0.8)
  })

  it('starts the next visit where it ended, for a week', async () => {
    const w = await load()
    w.armOutlineWatch()
    w.play(() => 25 / w.pictureShare.value ** 2, 40)
    const next = await load()
    expect([next.logicHz(), next.pictureShare.value]).toEqual([30, 0.9])
    vi.useFakeTimers({ now: Date.now() + 8 * 24 * 3600 * 1000 })
    const later = await load()
    expect([later.logicHz(), later.pictureShare.value]).toEqual([60, 1])
  })
})

describe('the smaller picture', () => {
  it('stands in the middle, on whole pixels (a stretched canvas is a soft one)', () => {
    for (const [w, h] of [[873, 393], [393, 873], [360, 640], [1280, 800]] as const) {
      for (const s of [0.9, 0.8]) {
        const m = pictureMargins(w, h, s)
        expect(Number.isInteger(m.x) && Number.isInteger(m.y)).toBe(true)
        expect((w - 2 * m.x) / w).toBeCloseTo(s, 2)
        expect((h - 2 * m.y) / h).toBeCloseTo(s, 2)
      }
    }
  })
})
