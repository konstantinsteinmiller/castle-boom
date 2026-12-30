import { afterEach, describe, expect, it, vi } from 'vitest'
import { COVERED_SLICE_MS, createBuildSlicer, createFrameSlicer, createSlicer, setSlicePace, setSliceRoom, SLOW_SLICE_MAX } from '@/game/engine/slicer'

/** A build is never held up by a scene nobody sees, and never holds up one somebody does. */
afterEach(() => { setSliceRoom(false); setSlicePace(0); vi.restoreAllMocks() })

describe('the build under a loading screen', () => {
  it('takes longer turns while the screen hides the game, and only then', () => {
    let now = 0
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    const slice = createBuildSlicer(12)
    now = 11
    expect(slice()).toBeUndefined()
    setSliceRoom(true)
    now = COVERED_SLICE_MS - 1
    expect(slice()).toBeUndefined()
    now = COVERED_SLICE_MS
    expect(slice()).toBeInstanceOf(Promise)
    setSliceRoom(false)
    expect(slice()).toBeInstanceOf(Promise)
  })

  it('behind a scene that crawls it takes its share of the slow frames; a room built in play never does', () => {
    let now = 0
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    const build = createBuildSlicer(12)
    const inPlay = createSlicer(2)
    setSlicePace(16.7)
    now = 12
    expect(build()).toBeInstanceOf(Promise)
    setSlicePace(100)
    now = 49
    expect(build()).toBeUndefined()
    expect(inPlay()).toBeInstanceOf(Promise)
    setSlicePace(900)
    now = SLOW_SLICE_MAX - 1
    expect(build()).toBeUndefined()
    now = SLOW_SLICE_MAX
    expect(build()).toBeInstanceOf(Promise)
  })

  it('a room built while he plays gets one turn a picture, not several in a row', async () => {
    let now = 0
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    let paint: (() => void) | null = null
    vi.stubGlobal('requestAnimationFrame', (f: () => void) => { paint = f; return 1 })
    const slice = createFrameSlicer(4)
    now = 3
    expect(slice()).toBeUndefined()
    now = 4
    let on = false
    void (slice() as Promise<void>).then(() => { on = true })
    await new Promise(r => setTimeout(r, 30))
    expect(on).toBe(false)
    paint!()
    await new Promise(r => setTimeout(r, 30))
    expect(on).toBe(true)
    expect(slice()).toBeUndefined()
    vi.unstubAllGlobals()
  })
})
