// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'

vi.mock('virtual:asset-overrides', () => ({ default: { sfx: [], music: [], textures: [] } }))

import { getSong, makeOut, warmSong } from '@/game/audio/songs'
import { songsAhead } from '@/game/audio/music'

// The hall a song is played in is a quarter of a million samples. It is worked
// off in slices ahead of time, so a song starting mid-fight (the boss's, as he
// lands) does not stall the frame.

const RATE = 8000
const fakeCtx = () => {
  const buffers: Float32Array[][] = []
  const halls: unknown[] = []
  const node = (): Record<string, unknown> => new Proxy({ gain: { value: 1 }, frequency: { value: 0 }, Q: { value: 0 }, pan: { value: 0 } } as Record<string, unknown>, {
    get: (t, k: string) => t[k] ?? ((x: unknown) => x)
  })
  return {
    buffers, halls, sampleRate: RATE, currentTime: 0,
    createBuffer: (ch: number, length: number, sampleRate: number) => {
      const d = Array.from({ length: ch }, () => new Float32Array(length))
      buffers.push(d)
      return { length, sampleRate, getChannelData: (c: number) => d[c]! }
    },
    createGain: node, createConvolver: () => { const n = node(); halls.push(n); return n }, createBiquadFilter: node, createStereoPanner: node
  }
}
type Ctx = ReturnType<typeof fakeCtx>
const asCtx = (c: Ctx): BaseAudioContext => c as unknown as BaseAudioContext
/** Every channel of the song, so the hall is asked for. */
const start = (c: Ctx): void => {
  const song = getSong('boss')
  const o = makeOut(asCtx(c), c.createGain() as unknown as AudioNode, song)
  for (const name of Object.keys(song.chans)) o.ch(name)
}
const hall = (c: Ctx): Float32Array[] => c.buffers.find(b => b.length === 2)!

describe('songs prepared ahead', () => {
  it('the hall made in slices is the one made in one go, and is not made again', () => {
    const cold = fakeCtx()
    start(cold)
    const warm = fakeCtx()
    let calls = 0
    while (!warmSong(asCtx(warm), getSong('boss'), 0)) calls++
    expect(calls).toBeGreaterThan(20)
    const made = warm.buffers.length
    expect(warm.halls.length).toBe(1)
    start(warm)
    start(warm)
    expect(warm.halls.length).toBe(1)
    expect(warm.buffers.length).toBe(made)
    expect(hall(warm)).toEqual(hall(cold))
    expect(Math.max(...hall(cold)[1]!)).toBeGreaterThan(0.05)
  })

  it('a song that starts half prepared gets the whole hall', () => {
    const cold = fakeCtx()
    start(cold)
    const half = fakeCtx()
    for (let i = 0; i < 10; i++) warmSong(asCtx(half), getSong('boss'), 0)
    start(half)
    expect(hall(half)).toEqual(hall(cold))
  })

  it('prepares the boss song on a mission, and the next in the rotation everywhere', () => {
    expect(songsAhead('blaze', 0)).toEqual(['boss', 'drift'])
    expect(songsAhead('hub', 1)).toEqual(['circuit'])
    expect(songsAhead('boss', 0)).toEqual([])
    expect(songsAhead(null, 0)).toEqual([])
  })
})
