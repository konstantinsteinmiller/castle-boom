// The recorded music: two pieces that loop inside their own margins, the closing
// pieces over a lowered track, and a late file that nobody wants any more.
import { beforeEach, describe, expect, it, vi } from 'vitest'

interface Src { buffer: unknown; loop: boolean; loopStart: number; loopEnd: number; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; connect: (n: unknown) => unknown; to?: unknown; onended?: () => void }
const g = vi.hoisted(() => ({ srcs: [] as unknown[], gains: [] as unknown[], graph: null as unknown, clock: { currentTime: 10, state: 'running' } as Record<string, unknown>, fetched: [] as string[] }))
const param = () => ({ value: 1, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn(), cancelScheduledValues: vi.fn() })
vi.mock('@/game/audio/engine', () => ({ audio: () => g.graph, audioAllowed: () => g.graph !== null }))
vi.mock('@/game/engine/sceneTier', () => ({ deviceTier: () => 'weak' }))
vi.mock('@/use/useAssets', () => ({ registerOneShotSource: vi.fn() }))
vi.mock('@/game/assets/overrides', () => ({ MUSIC_FILES: new Map(['play', 'boss', 'victory', 'defeat'].map(n => [n, `${n}.mp3`])) }))

const { LEAD_S, LOOP_S, __resetMusic, currentMusic, loadStings, playJingle, playMusic, stopMusic } = await import('@/game/audio/music')
const settle = async () => { for (let i = 0; i < 12; i++) await Promise.resolve() }
const srcs = () => g.srcs as Src[]
const rates: number[] = []

beforeEach(() => {
  __resetMusic()
  g.srcs.length = 0; g.gains.length = 0; g.fetched.length = 0
  g.clock = {
    currentTime: 10, state: 'running',
    createBufferSource: () => { const s: Src = { buffer: null, loop: false, loopStart: 0, loopEnd: 0, start: vi.fn(), stop: vi.fn(), connect: (n) => { s.to = n; return n } }; g.srcs.push(s); return s },
    createGain: () => { const n = { gain: param(), connect: (d: unknown) => d, disconnect: vi.fn() }; g.gains.push(n); return n }
  }
  g.graph = { ctx: g.clock, music: 'music bus', sting: 'sting bus', sfx: 'sfx bus' }
  vi.stubGlobal('window', Object.assign(new EventTarget(), { OfflineAudioContext: class { constructor(_c: number, _l: number, rate: number) { rates.push(rate) } decodeAudioData(d: unknown, ok: (b: unknown) => void) { ok({ of: d, duration: 8 }) } } }))
  vi.stubGlobal('fetch', vi.fn((u: string) => { g.fetched.push(u); return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(u) }) }))
})

describe('a piece', () => {
  it('loops sample-exact inside the margins of its file, at a lower rate on a weak phone', async () => {
    playMusic('play'); await settle()
    const [s] = srcs()
    expect(s).toMatchObject({ loop: true, loopStart: LEAD_S, loopEnd: LEAD_S + LOOP_S })
    expect(s!.start).toHaveBeenCalledWith(expect.any(Number), LEAD_S)
    expect(rates[0]).toBe(32000)
  })

  it('asked for again it goes on untouched', async () => {
    playMusic('play'); await settle(); playMusic('play'); await settle()
    expect(srcs()).toHaveLength(1)
    expect(g.fetched).toEqual(['play.mp3'])
  })

  it('after a pause it goes on where it stopped', async () => {
    playMusic('play'); await settle()
    g.clock.currentTime = 10.03 + 75
    stopMusic(0.1)
    expect(currentMusic()).toBeNull()
    playMusic('play'); await settle()
    expect(srcs()[1]!.start.mock.calls[0]![1]).toBeCloseTo(LEAD_S + 15, 3)
  })

  it('the king takes over: the old piece fades, one plays', async () => {
    playMusic('play'); await settle(); playMusic('boss'); await settle()
    expect(srcs()[0]!.stop).toHaveBeenCalled()
    expect(currentMusic()).toBe('boss')
  })

  it('a file that lands after the music was stopped starts nothing', async () => {
    playMusic('play'); stopMusic(); await settle()
    expect(srcs()).toHaveLength(0)
  })

  it('before the first gesture nothing sounds; the gesture starts it', async () => {
    const graph = g.graph
    g.graph = null
    playMusic('play'); await settle()
    expect(srcs()).toHaveLength(0)
    g.graph = graph
    window.dispatchEvent(new Event('pointerup')); await settle()
    expect(srcs()).toHaveLength(1)
  })
})

describe('a closing piece', () => {
  it('plays once on its own bus, with the track down under it and back after it', async () => {
    playMusic('play'); loadStings(); await settle()
    playJingle('victory'); await settle()
    const s = srcs()[1]!
    expect(s.loop).toBe(false)
    const track = (g.gains[0] as { gain: ReturnType<typeof param> }).gain
    const ramps = track.exponentialRampToValueAtTime.mock.calls.slice(-2)
    expect(ramps[0]![0]).toBeLessThan(0.001)
    expect(ramps[1]![0]).toBeGreaterThan(1)
    expect(currentMusic()).toBe('play')
  })
})
