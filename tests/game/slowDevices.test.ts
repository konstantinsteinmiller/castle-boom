import { afterEach, describe, expect, it, vi } from 'vitest'
import { Scene } from 'three'
import { AMBUSH_AT, CRASH_AT, CRASH_LEN, ENCORE_SHIP_IN, SHIP_AT, TutorialOpening } from '@/game/sim/tutorialOpening'
import { setBareTier } from '@/game/engine/bareTier'
import { noteIntroPace, setDeviceTier, setSlowIntro, SLOW_INTRO_FPS, tutorialShipOn } from '@/game/engine/sceneTier'
import { COVERED_SLICE_MS, createBuildSlicer, createFrameSlicer, createSlicer, setSlicePace, setSliceRoom, SLOW_SLICE_MAX } from '@/game/engine/slicer'

/**
 * The first seconds on a slow device (Poki recordings, 2026-12-26): no warship
 * over the tutorial (owner's wish), and a build that is not held up by a scene
 * nobody sees.
 */
const frames = (fps: number, n = 60): number[] => Array.from({ length: n }, () => 1000 / fps)
afterEach(() => { setBareTier(false); setDeviceTier(null); setSlowIntro(false); setSliceRoom(false); setSlicePace(0); vi.restoreAllMocks() })

describe('no warship on slow devices', () => {
  const play = (before?: () => void) => {
    const scene = new Scene()
    const sfx = vi.fn()
    const laugh = vi.fn()
    const op = new TutorialOpening(scene, { emit() {}, sparks() {}, flash() {}, orbBurst() {} } as never, sfx, laugh)
    before?.()
    const o = op as unknown as { ship: { visible: boolean; children: unknown[] }; holo: unknown; ambushDue: boolean }
    const c = { x: 0, y: 1.6, z: 0, yaw: 0 }
    let seen = false
    const at: number[] = []
    let t = 0
    const run = (s: number): void => {
      for (let n = 0; n < s * 60; n++) {
        op.update(1 / 60, c)
        t += 1 / 60
        if (op.needsDrop) op.planDrop([[4, 2, 4], [6, 2, 4]], c)
        if (o.ambushDue) { at.push(t); op.ambushDone() }
        seen ||= o.ship.visible && !!(o.ship as unknown as { parent: unknown }).parent
      }
    }
    return { op, o, scene, sfx, laugh, run, at, seen: () => seen, count: (n: string) => sfx.mock.calls.filter(a => a[0] === n).length }
  }

  it('a weak device: never seen, neither at the start nor over the Crossing hall; the drones come on time, one still crashes', () => {
    setDeviceTier('weak')
    const g = play()
    expect(g.o.ship.children).toHaveLength(0)
    expect(g.o.holo).toBeNull()
    g.run(CRASH_AT + CRASH_LEN + 2)
    expect(g.at).toHaveLength(1)
    expect(Math.abs(g.at[0]! - AMBUSH_AT)).toBeLessThan(0.05)
    expect(g.op.shipAway).toBe(true)
    g.op.encore()
    g.run(ENCORE_SHIP_IN + (CRASH_AT - SHIP_AT) + CRASH_LEN + 20)
    expect(g.seen()).toBe(false)
    expect(g.laugh).not.toHaveBeenCalled()
    expect([g.count('vexGlitch'), g.count('explode')]).toEqual([0, 2])
    g.op.dispose()
  })

  it('a device strong by name whose intro crawled: built with the ship, flown without', () => {
    setDeviceTier('strong')
    const g = play(() => noteIntroPace(frames(12)))
    g.run(CRASH_AT + 40)
    expect(g.seen()).toBe(false)
    expect(g.at).toHaveLength(1)
    expect(g.o.holo).toBeNull()
    g.op.dispose()
  })

  it('the weakest settings: an empty sky, no wounded drone either', () => {
    setBareTier(true)
    const g = play()
    g.run(CRASH_AT + CRASH_LEN + 2)
    g.op.encore()
    g.run(ENCORE_SHIP_IN + (CRASH_AT - SHIP_AT) + CRASH_LEN + 20)
    expect(g.seen()).toBe(false)
    expect(g.at).toHaveLength(1)
    expect([g.count('vexGlitch'), g.count('explode'), g.count('alert')]).toEqual([0, 0, 0])
    g.op.dispose()
  })

  it('found out while the ship flies: it is gone that step, and the drones are in exactly once', () => {
    for (const s of [0.4, 1.5, 3, 6]) {
      setBareTier(false)
      setDeviceTier('strong')
      const g = play()
      g.run(SHIP_AT + s)
      setBareTier(true)
      g.run(0.05)
      expect((g.o.ship as unknown as { parent: unknown }).parent, String(s)).toBeNull()
      expect(g.o.holo).toBeNull()
      g.op.encore()
      g.run(40)
      expect(g.at, String(s)).toHaveLength(1)
      expect(g.laugh).not.toHaveBeenCalled()
      g.op.dispose()
    }
  })

  it('a strong device keeps it', () => {
    setDeviceTier('strong')
    const g = play(() => noteIntroPace(frames(60)))
    g.run(CRASH_AT)
    expect(g.seen()).toBe(true)
    g.op.dispose()
  })

  it('the intro speaks only when enough of it was seen, and by its median', () => {
    setDeviceTier('strong')
    noteIntroPace(frames(5, 4))
    expect(tutorialShipOn()).toBe(true)
    noteIntroPace([...frames(60, 40), ...frames(4, 10)])
    expect(tutorialShipOn()).toBe(true)
    noteIntroPace(frames(SLOW_INTRO_FPS - 2))
    expect(tutorialShipOn()).toBe(false)
  })
})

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
