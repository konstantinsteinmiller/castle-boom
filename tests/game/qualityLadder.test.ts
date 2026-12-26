import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ladderVerdict, windowFps, sampleLadderFrame, ladderPlaying, ladderRoomEntry, qualityStep,
  __resetQualityLadder, initQualityLadder, ladderHeadStart, LADDER_MIN_FPS, LADDER_TOP, OUTLINE_KEEP_FPS, WEAK_OUTLINE_KEEP_FPS
} from '@/game/engine/qualityLadder'
import * as profile from '@/use/deviceProfile'
import { liteDecor, setLiteDecor } from '@/game/engine/sceneTier'
import { outlineMat, setOutlinesVisible } from '@/game/models/toon'

// Fix 3 of the 2.6.2 analysis: every device steps down while it runs under
// 50 fps, keeps a rung only if it helped, and never touches the pixel ratio.
const feed = (ms: number, total = 5100): void => { for (let t = 0; t < total; t += ms) sampleLadderFrame(ms) }

describe('the quality ladder', () => {
  const store = new Map<string, string>()
  beforeEach(() => {
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, String(v)) },
      removeItem: (k: string) => { store.delete(k) },
      clear: () => { store.clear() }
    })
  })
  afterEach(() => { __resetQualityLadder(); setLiteDecor(null); setOutlinesVisible(true); store.clear(); vi.unstubAllGlobals() })

  it('a slow intro starts the first level on the first rung, unremembered; a device settled or further down stays', () => {
    __resetQualityLadder()
    setLiteDecor(null)
    ladderHeadStart()
    expect(qualityStep()).toBe(1)
    expect(liteDecor()).toBe(true)
    expect(store.size).toBe(0)
    __resetQualityLadder(2)
    ladderHeadStart()
    expect(qualityStep()).toBe(2)
  })

  it('the verdict: down under 50 fps, keep a rung that lifted 8 %, undo one that did not', () => {
    expect(ladderVerdict(LADDER_MIN_FPS - 1, 0, null)).toBe('down')
    expect(ladderVerdict(LADDER_MIN_FPS + 1, 0, null)).toBe('hold')
    expect(ladderVerdict(30, LADDER_TOP, null)).toBe('hold')
    // The outlines (rung 2) go only under 35 fps.
    expect(ladderVerdict(OUTLINE_KEEP_FPS + 1, 1, null)).toBe('hold')
    expect(ladderVerdict(OUTLINE_KEEP_FPS - 1, 1, null)).toBe('down')
    expect(ladderVerdict(40, 1, 35)).toBe('keep')
    expect(ladderVerdict(31, 1, 30)).toBe('undo')
    expect(windowFps([10, 20, 30])).toBeCloseTo(50)
  })

  it('a fast device never moves', () => {
    __resetQualityLadder()
    ladderPlaying(true)
    feed(16.7, 20_000)
    expect(qualityStep()).toBe(0)
  })

  it('a slow GPU steps down, keeps the rung that helped and remembers it', () => {
    __resetQualityLadder()
    ladderPlaying(true)
    feed(30) // 33 fps
    expect(qualityStep()).toBe(1)
    expect(liteDecor()).toBe(true)
    feed(24) // 42 fps: +25 %, kept
    expect(localStorage.getItem('megadroid.quality3')).toBe('1')
    feed(24, 20_000) // under 50 but over 35: the outlines stay (owner, 2026-12-21)
    expect(qualityStep()).toBe(1)
    expect(outlineMat(0.0123).visible).toBe(true)
  })

  it('a device under 35 fps on rung 1 loses the outlines, keeps that if it helped', () => {
    __resetQualityLadder()
    ladderPlaying(true)
    feed(40) // 25 fps
    feed(34) // 29 fps: +18 %, kept rung 1
    expect(qualityStep()).toBe(1)
    feed(34) // still under 35: the outlines go
    expect(qualityStep()).toBe(2)
    expect(outlineMat(0.0123).visible).toBe(false)
    feed(25) // kept, the top
    expect(localStorage.getItem('megadroid.quality3')).toBe('2')
  })

  it('a weak device keeps its outlines above 20 fps, and forgets a rung 2 it got at 35', () => {
    const cls = vi.spyOn(profile, 'deviceClass').mockReturnValue('weak')
    localStorage.setItem('megadroid.quality2', '2')
    __resetQualityLadder()
    initQualityLadder()
    expect(qualityStep()).toBe(1)
    ladderPlaying(true)
    feed(1000 / (WEAK_OUTLINE_KEEP_FPS + 2), 20_000)
    expect(qualityStep()).toBe(1)
    expect(outlineMat(0.0123).visible).toBe(true)
    __resetQualityLadder(1)
    ladderPlaying(true)
    feed(1000 / (WEAK_OUTLINE_KEEP_FPS - 2))
    expect(qualityStep()).toBe(2)
    expect(outlineMat(0.0123).visible).toBe(false)
    cls.mockRestore()
  })

  it('any other device keeps what it learned at 35 fps', () => {
    localStorage.setItem('megadroid.quality2', '2')
    __resetQualityLadder()
    initQualityLadder()
    expect(qualityStep()).toBe(2)
  })

  it('a rung 2 remembered under the old 50 fps rule starts on rung 1 instead', () => {
    localStorage.setItem('megadroid.quality', '2')
    __resetQualityLadder()
    initQualityLadder()
    expect(qualityStep()).toBe(1)
    expect(outlineMat(0.0123).visible).toBe(true)
  })

  it('a display capped at 30 Hz takes its rung back and stops', () => {
    __resetQualityLadder()
    ladderPlaying(true)
    feed(33.3)
    expect(qualityStep()).toBe(1)
    feed(33.3) // no gain
    expect(qualityStep()).toBe(0)
    expect(localStorage.getItem('megadroid.quality3')).toBe('0')
    feed(33.3, 20_000)
    expect(qualityStep()).toBe(0)
  })

  it('counts only play, and a room entry starts the window again', () => {
    __resetQualityLadder()
    ladderPlaying(false)
    feed(40, 20_000)
    expect(qualityStep()).toBe(0)
    ladderPlaying(true)
    feed(40, 4000)
    ladderRoomEntry()
    feed(40, 4000)
    expect(qualityStep()).toBe(0)
    feed(40, 1200)
    expect(qualityStep()).toBe(1)
  })
})
